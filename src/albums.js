/* Albums view: every album as one cover tile, all its tracks together. Toggled from the tracks pane. */
(() => {
const Z = window.ZP; if (!Z) return;
const { st, store, esc, $ } = Z;
const T = window.T || ((s, v) => (v ? s.replace(/\{(\w+)\}/g, (_, k) => v[k]) : s));

const fmt = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${m}:${String(s % 60).padStart(2, '0')}`; };
const coll = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
let albums = [], dirty = true;
document.addEventListener('zp:lib', () => { dirty = true; });

function build() {
  const map = new Map();
  st.lib.forEach((t, i) => {
    const name = (t.album || '').trim(); if (!name || t.remote) return;
    const k = name.toLowerCase();
    let a = map.get(k); if (!a) map.set(k, a = { key: k, name, idxs: [], artists: new Map(), year: 0, dur: 0 });
    a.idxs.push(i); a.dur += t.duration || 0; if (t.year) a.year = a.year || t.year;
    const ar = (t.artist || '').trim(); if (ar) a.artists.set(ar, (a.artists.get(ar) || 0) + 1);
  });
  albums = [...map.values()].map(a => {
    const arts = [...a.artists.entries()].sort((x, y) => y[1] - x[1]);
    a.artist = arts.length > 2 ? T('هنرمندان مختلف') : arts.map(x => x[0]).join(' · ');
    return a;
  }).sort((x, y) => coll.compare(x.name, y.name));
  dirty = false;
}
function cover(el, a) {
  const paths = a.idxs.slice(0, 4).map(i => st.lib[i] && st.lib[i].path).filter(Boolean);
  (async () => { for (const p of paths) { const u = await Z.thumbGet(p); if (u) { if (el.isConnected) el.style.backgroundImage = `url("${u}")`; return; } } })();
}

/* one album browser inside any container: a cover grid, and a page per album with all its tracks */
function mount(host, getQ) {
  let open = null, active = false;
  const $$ = (s, r) => [...(r || host).querySelectorAll(s)];
  function renderGrid() {
    if (dirty) build();
    const f = (getQ() || '').trim().toLowerCase(), items = f ? albums.filter(a => (a.name + ' ' + a.artist).toLowerCase().includes(f)) : albums;
    if (!items.length) { host.innerHTML = `<p class="hint">${esc(albums.length ? T('نتیجه‌ای پیدا نشد.') : T('هیچ آهنگی آلبوم نداره. اسم آلبوم رو می‌تونی از «ویرایش نام و تگ‌ها» بذاری.'))}</p>`; return; }
    host.innerHTML = '<div class="al-grid">' + items.map(a => `<div class="al-card" data-k="${esc(a.key)}"><div class="al-cv"></div><div class="al-n">${esc(a.name)}</div><div class="al-a">${esc(a.artist)}${a.artist ? ' · ' : ''}${esc(T('{n} آهنگ', { n: a.idxs.length }))}</div></div>`).join('') + '</div>';
    const map = new Map(items.map(a => [a.key, a]));
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { io.unobserve(e.target); cover(e.target, map.get(e.target.parentNode.dataset.k)); } }), { rootMargin: '300px' });
    $$('.al-cv').forEach(c => io.observe(c));
  }
  function renderDetail() {
    if (dirty) build();
    const a = albums.find(x => x.key === open); if (!a) { open = null; return renderGrid(); }
    host.innerHTML = `<div class="al-head"><button class="tbtn" id="alBack">${esc(T('بازگشت'))}</button><div class="al-cv big"></div>
      <div class="al-info"><b>${esc(a.name)}</b><span>${esc(a.artist)}</span><small>${esc(T('{n} آهنگ', { n: a.idxs.length }))} · ${fmt(a.dur)}${a.year ? ' · ' + a.year : ''}</small>
      <div class="btn-row"><button class="tbtn" id="alPlay">${esc(T('پخش'))}</button><button class="tbtn" id="alShuf">${esc(T('تصادفی'))}</button></div></div></div>
      <div class="al-rows">${a.idxs.map((i, n) => { const t = st.lib[i]; return `<div class="al-row${i === st.cur ? ' on' : ''}" data-i="${i}"><b>${String(n + 1).padStart(2, '0')}</b><span>${esc(t.title)}${t.artist && t.artist !== a.artist ? `<small>${esc(t.artist)}</small>` : ''}</span><i>${fmt(t.duration)}</i></div>`; }).join('')}</div>`;
    cover($('.al-cv', host), a);
  }
  const render = () => { active = true; (open ? renderDetail : renderGrid)(); };
  host.addEventListener('click', e => {
    if (!active || !host.isConnected) return;
    const c = e.target.closest('.al-card');
    if (c) { open = c.dataset.k; renderDetail(); host.scrollTop = 0; return; }
    if (e.target.closest('#alBack')) { open = null; renderGrid(); return; }
    const a = albums.find(x => x.key === open); if (!a) return;
    if (e.target.closest('#alPlay')) { Z.playFrom(a.idxs[0], a.idxs); return; }
    if (e.target.closest('#alShuf')) { const sh = [...a.idxs].sort(() => Math.random() - .5); Z.playFrom(sh[0], sh); return; }
    const r = e.target.closest('.al-row'); if (r) Z.playFrom(+r.dataset.i, a.idxs);
  });
  const menu = (x, y, r) => { const a = albums.find(z => z.key === open); if (a && r) Z.showMenuAt(x, y, Z.trackMenuFor([+r.dataset.i], { base: a.idxs })); };
  host.addEventListener('contextmenu', e => { const r = e.target.closest('.al-row'); if (r) { e.preventDefault(); menu(e.clientX, e.clientY, r); } });
  let lp = 0;
  host.addEventListener('touchstart', e => { const r = e.target.closest('.al-row'); if (!r) return; const t = e.touches[0]; lp = setTimeout(() => { lp = -1; menu(t.clientX, t.clientY, r); }, 550); }, { passive: true });
  ['touchend', 'touchmove', 'touchcancel'].forEach(n => host.addEventListener(n, e => { if (lp > 0) clearTimeout(lp); if (n === 'touchend' && lp === -1) e.preventDefault(); lp = 0; }, { passive: false }));
  document.addEventListener('zp:track', () => { if (open) $$('.al-row').forEach(r => r.classList.toggle('on', +r.dataset.i === st.cur)); });
  return { render, home: () => { open = null; }, isOpen: () => !!open, stop: () => { active = false; } };
}

/* 1) phone: toggle in the tracks pane */
const view = $('#albumView'), list = $('#list'), btn = $('#albumsBtn'), search = $('#search');
if (view && btn && list) {
  const m = mount(view, () => (search ? search.value : ''));
  let on = !!store.get('albums', false);
  const render = () => { view.hidden = !on; list.hidden = on; btn.classList.toggle('on', on); if (on) m.render(); };
  Z.albumsRender = render;
  btn.addEventListener('click', () => { on = !on; m.home(); store.set('albums', on); render(); });
  if (search) search.addEventListener('input', () => { if (on && !m.isOpen()) m.render(); });
  document.addEventListener('zp:lib', () => { if (on) render(); });
  render();
}
/* 2) desktop library window: third view next to Grid / List */
const lvHost = $('#lvScroll');
if (lvHost) { const dm = mount(lvHost, () => (($('#lvSearch') || {}).value || '')); Z.lvAlbums = dm; }
})();
