/* Online playlists: share a playlist (public → listed in Explore, private → only by its code) and open other people's.
   Only links and text travel to the server (see /server); the app keeps working fully offline without it. */
(() => {
const Z = window.ZP; if (!Z) return;
const { store, toast, invoke, esc, $ } = Z;
const T = window.T || ((s, v) => (v ? s.replace(/\{(\w+)\}/g, (_, k) => v[k]) : s));
const DEFAULT_API = '';                      // ← the Worker URL after `wrangler deploy` (see server/README.md); users can also paste it in Explore
const api = () => (store.get('apiBase', '') || DEFAULT_API).replace(/\/+$/, '');
const shared = () => store.get('shared', {});          // { [playlistId]: { code, key } }
const call = async (method, path, body, key) => {
  if (!api()) throw new Error(T('سرور آنلاین هنوز تنظیم نشده'));
  const r = await fetch(api() + path, { method, headers: { 'content-type': 'application/json', ...(key ? { 'x-edit-key': key } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let j = {}; try { j = await r.json(); } catch {}
  if (!r.ok) throw new Error(j.error === 'not found' ? T('پلی‌لیستی با این کد پیدا نشد') : j.error === 'removed' ? T('این پلی‌لیست حذف شده') : (j.error || ('HTTP ' + r.status)));
  return j;
};
const copy = async txt => { try { await navigator.clipboard.writeText(txt); return true; } catch { return false; } };
const div = (html, cls) => { const d = document.createElement('div'); if (cls) d.className = cls; d.innerHTML = html; return d; };
const ago = ts => { const d = Math.max(0, Date.now() / 1000 - ts); return d < 3600 ? T('همین الان') : d < 86400 ? T('{n} ساعت پیش', { n: Math.floor(d / 3600) }) : T('{n} روز پیش', { n: Math.floor(d / 86400) }); };

/* ── share my playlist ── */
async function sharePlaylist(id) {
  const p = Z.plApi.byId(id); if (!p) return;
  const links = p.paths.map(x => Z.linksApi.get(x)).filter(Boolean);
  const skipped = p.paths.length - links.length;
  if (!links.length) { toast(T('فقط آهنگ‌های لینکی قابل اشتراک‌گذاری‌ان؛ این پلی‌لیست لینک نداره')); return; }
  const mine = shared()[id];
  const wrap = div(`<p class="hint">${esc(T('فقط لینک‌ها و اسم آهنگ‌ها آپلود می‌شه، نه خود فایل‌ها.'))}${skipped ? ' ' + esc(T('{n} آهنگ فایلی نادیده گرفته می‌شه.', { n: skipped })) : ''}</p>
    <label class="field">${esc(T('نام'))}<input id="shName" maxlength="60" value="${esc(p.name)}"></label>
    <label class="field">${esc(T('نام نمایشی شما (اختیاری)'))}<input id="shAuthor" maxlength="40" value="${esc(store.get('author', ''))}"></label>
    <label class="switch"><input type="checkbox" id="shPub" ${mine && mine.pub ? 'checked' : ''}><i></i><span>${esc(T('عمومی (توی اکسپلور دیده بشه)؛ اگه خاموش باشه فقط با کد باز می‌شه'))}</span></label>
    <div class="upd-status" id="shMsg"></div>`, 'lk-box');
  const msg = $('#shMsg', wrap), g = s => wrap.querySelector(s);
  const buttons = [{ label: T('بستن'), value: false }];
  if (mine) buttons.push({ label: T('حذف از آنلاین'), danger: true, value: false, act: async () => { try { await call('DELETE', '/p/' + mine.code, null, mine.key); } catch (e) { msg.textContent = e.message; return false; } const m = shared(); delete m[id]; store.set('shared', m); toast(T('از آنلاین حذف شد')); } });
  buttons.push({ label: mine ? T('به‌روزرسانی') : T('اشتراک‌گذاری'), primary: true, value: true, act: async () => {
    const body = { name: g('#shName').value, author: g('#shAuthor').value, public: g('#shPub').checked, tracks: links.map(({ url, kind, title, artist, album, cover, duration }) => ({ url, kind, title, artist, album, cover, duration })) };
    store.set('author', body.author);
    msg.textContent = T('در حال ارسال…');
    try {
      let code, key;
      if (mine) { await call('PUT', '/p/' + mine.code, body, mine.key); code = mine.code; key = mine.key; }
      else { const r = await call('POST', '/p', body); code = r.id; key = r.editKey; }
      const m = shared(); m[id] = { code, key, pub: body.public, name: body.name }; store.set('shared', m);
      await copy(code);
      toast(T('انجام شد. کد: {c} (کپی شد)', { c: code }));
    } catch (e) { msg.textContent = e.message; return false; }
  } });
  if (mine) wrap.insertBefore(div(`<div class="upd-row"><span>${esc(T('کد اشتراک'))}</span><b dir="ltr" style="letter-spacing:.15em">${esc(mine.code)}</b></div>`, 'upd-box'), wrap.firstChild);
  await Z.openModal({ title: T('اشتراک‌گذاری آنلاین'), body: wrap, buttons });
}
Z.sharePlaylist = sharePlaylist;

/* ── open someone's playlist ── */
async function openShared(code) {
  let d;
  try { d = await call('GET', '/p/' + encodeURIComponent(code.trim())); } catch (e) { toast(e.message); return; }
  const wrap = div(`<p class="hint">${esc(d.author ? T('از {a}', { a: d.author }) + ' · ' : '')}${esc(T('{n} آهنگ', { n: d.tracks.length }))}${d.descr ? ' · ' + esc(d.descr) : ''}</p>
    <div class="ex-tracks">${d.tracks.map((t, i) => `<div class="ex-tr"><b>${String(i + 1).padStart(2, '0')}</b><span>${esc(t.title)}<small>${esc(t.artist || t.kind)}</small></span></div>`).join('')}</div>`, 'lk-box');
  await Z.openModal({
    title: d.name, body: wrap, wide: true,
    buttons: [
      { label: T('بستن'), value: false },
      { label: T('گزارش'), value: false, act: async () => { try { await call('POST', '/p/' + d.id + '/report'); toast(T('گزارش ثبت شد')); } catch (e) { toast(e.message); } } },
      { label: T('ذخیره در پلی‌لیست‌های من'), value: true, act: async () => {
        await Z.linksApi.keep(d.tracks); const pl = Z.plApi.create(d.name, d.tracks.map(t => t.url)); toast(T('«{n}» ذخیره شد', { n: pl.name }));
      } },
      { label: T('پخش'), primary: true, value: true, act: async () => {
        const urls = await Z.linksApi.addTemp(d.tracks);
        const idx = urls.map(u => Z.st.idx.get(u)).filter(i => i != null);
        if (idx.length) Z.playFrom(idx[0], idx); else toast(T('پخش ممکن نشد'));
      } },
    ],
  });
}

/* ── Explore dialog ── */
async function openExplore() {
  const wrap = div('', 'lk-box ex');
  const paint = () => {
    const mine = Object.values(shared());
    wrap.innerHTML = `
      ${api() ? '' : `<div class="upd-box"><div class="upd-status">${esc(T('آدرس سرور آنلاین رو وارد کن (راهنما: پوشهٔ server توی ریپو).'))}</div><input id="exApi" dir="ltr" placeholder="https://….workers.dev" spellcheck="false"><div class="btn-row"><button class="btn" id="exApiSave">${esc(T('ذخیره'))}</button></div></div>`}
      <div class="ex-bar"><input id="exCode" dir="ltr" maxlength="12" placeholder="${esc(T('ورود با کد'))}" spellcheck="false" style="text-transform:uppercase"><button class="btn" id="exGo">${esc(T('باز کردن'))}</button></div>
      <div class="ex-bar"><input id="exQ" placeholder="${esc(T('جستجوی پلی‌لیست‌های عمومی…'))}"><button class="btn" id="exSearch">${esc(T('جستجو'))}</button></div>
      <div id="exList" class="ex-list"></div>
      ${mine.length ? `<h4>${esc(T('اشتراک‌های من'))}</h4>` + mine.map(m => `<div class="ex-row" data-c="${esc(m.code)}"><span>${esc(m.name)}<small dir="ltr">${esc(m.code)} · ${m.pub ? esc(T('عمومی')) : esc(T('خصوصی'))}</small></span><button class="btn" data-copy="${esc(m.code)}">${esc(T('کپی کد'))}</button></div>`).join('') : ''}`;
    const list = $('#exList', wrap);
    const load = async () => {
      if (!api()) return;
      list.textContent = T('در حال بارگذاری…');
      try {
        const r = await call('GET', '/explore?q=' + encodeURIComponent($('#exQ', wrap).value));
        list.innerHTML = r.items.length ? r.items.map(i => `<div class="ex-row" data-c="${esc(i.id)}"><span>${esc(i.name)}<small>${esc((i.author ? i.author + ' · ' : '') + T('{n} آهنگ', { n: i.n }) + ' · ' + ago(i.updated))}</small></span></div>`).join('') : esc(T('چیزی پیدا نشد'));
      } catch (e) { list.textContent = e.message; }
    };
    wrap.onclick = e => {
      const row = e.target.closest('.ex-row[data-c]'), cp = e.target.closest('[data-copy]');
      if (cp) { copy(cp.dataset.copy).then(() => toast(T('کد کپی شد'))); return; }
      if (e.target.id === 'exApiSave') { const v = $('#exApi', wrap).value.trim(); if (/^https?:\/\//.test(v)) { store.set('apiBase', v); paint(); } return; }
      if (e.target.id === 'exSearch') { load(); return; }
      if (e.target.id === 'exGo') { const c = $('#exCode', wrap).value; if (c.trim()) { Z.closeModal(false); openShared(c); } return; }
      if (row) { Z.closeModal(false); openShared(row.dataset.c); }
    };
    wrap.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') { if (e.target.id === 'exCode') $('#exGo', wrap).click(); else if (e.target.id === 'exQ') load(); } };
    load();
  };
  paint();
  await Z.openModal({ title: T('اکسپلور آنلاین'), body: wrap, wide: true, buttons: [{ label: T('بستن'), value: false }] });
}
Z.openExplore = openExplore;
const b = $('#btnExplore'); if (b) b.addEventListener('click', openExplore);
})();
