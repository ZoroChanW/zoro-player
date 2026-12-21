/* Zoro Player — lyrics. Source order is decided in Rust (get_lyrics): .lrc beside the file →
   embedded tag → local cache → LRCLIB. Here: LRC parsing, sheet with synced highlight, one-line display. */
(() => {
'use strict';
const Z = window.ZP;
if (!Z || !Z.invoke || !(window.__TAURI__ && window.__TAURI__.core)) return;
const { $, invoke, st, esc, toast } = Z;
const T = window.T;

let curRes = null;       // last lyrics result (for the editor)
let lines = [];          // [{t, text}] synced, or [{t:null,text}] plain
let synced = false, cur = -1, token = 0, userScrollUntil = 0;
const mem = new Map();   // path -> result

/* "[mm:ss.xx]" LRC → sorted [{t,text}] — multiple tags per line, [offset:], word tags <mm:ss.xx> removed */
function parseLRC(text) {
  const out = []; let off = 0;
  const off_m = /^\s*\[offset:\s*(-?\d+)\s*\]/im.exec(text); if (off_m) off = +off_m[1] / 1000;
  for (const raw of text.split(/\r?\n/)) {
    const tags = []; let rest = raw;
    for (;;) {
      const m = /^\s*\[(\d+):(\d{1,2})(?:[.:](\d{1,3}))?\]/.exec(rest);
      if (!m) break;
      const frac = m[3] ? +('0.' + m[3]) : 0;
      tags.push(+m[1] * 60 + +m[2] + frac);
      rest = rest.slice(m[0].length);
    }
    if (!tags.length) continue;
    const txt = rest.replace(/<\d+:\d{1,2}(?:[.:]\d{1,3})?>/g, '').trim();
    for (const t of tags) out.push({ t: Math.max(0, t - off), text: txt });
  }
  return out.sort((a, b) => a.t - b.t);
}
const parsePlain = text => text.replace(/\r\n?/g, '\n').split('\n').map(x => ({ t: null, text: x.replace(/\s+$/, '') }));
Z.parseLRC = parseLRC;

const box = () => $('#lyBox');
function msg(txt, retry) { setRetry(!!retry); const b = box(); if (b) { b.className = 'ly-box'; b.innerHTML = `<p class="ly-msg">${esc(txt)}</p>`; } lines = []; synced = false; cur = -1; setLine(''); emitLy();
  try { const t = st.lib[st.cur]; document.dispatchEvent(new CustomEvent('zp:lyricsdata', { detail: { path: t && t.path, lines: [] } })); } catch (_) {} }
function setRetry(show) { const r = $('#lyRetry'); if (r) r.hidden = !show; }
/* Phones: a CSS blur() over a full-screen image is far too heavy. Instead use a tiny (24px) copy of the cover that the
   browser upscales smoothly — the same soft look for free. */
let lrKey = '', lrVal = '';
function lowRes(url) {
  if (!document.documentElement.classList.contains('mobile')) return url;
  if (lrKey === url) return lrVal;
  const im = $('#coverImg');
  try {
    if (im && im.complete && im.naturalWidth) {
      const c = document.createElement('canvas'); c.width = c.height = 24;
      c.getContext('2d').drawImage(im, 0, 0, 24, 24);
      lrKey = url; lrVal = c.toDataURL('image/jpeg', .7); return lrVal;
    }
  } catch (_) {}
  return url;
}
function applyLook() {
  const b = box(), body = b && b.parentElement; if (!body) return;
  body.style.setProperty('--ly-size', ((Z.S && Z.S.lyricsSize) || 100) / 100);
  const on = !!(Z.S && Z.S.lyricsBg) && !!st.coverUrl;
  body.classList.toggle('bg-on', on);
  const bg = $('#lyBg'); const u = on ? `url("${lowRes(st.coverUrl)}")` : '';
  if (bg && bg.dataset.u !== u) { bg.dataset.u = u; bg.style.backgroundImage = u; }
}
setInterval(() => { if (!document.hidden) applyLook(); }, 1000);
function setInfo(txt) { const e = $('#lyInfo'); if (e) e.textContent = txt || ''; }
function emitLy(p, c, n) { document.dispatchEvent(new CustomEvent('zp:lyricline', { detail: { prev: p || '', cur: c || '', next: n || '' } })); }
function setLine(txt) {
  const e = $('#npLyric'); if (!e) return;
  const on = !!(Z.S && Z.S.lyricsLine) && !!txt;
  e.hidden = !on; e.textContent = on ? txt : '';
}

function render(res) {
  curRes = res;
  const b = box(); if (!b) return;
  if (res.instrumental) { msg(T('این آهنگ بی‌کلامه 🎵')); setInfo('instrumental'); return; }
  if (!res.text) { msg(T('متنی برای این آهنگ پیدا نشد.'), true); setInfo(''); return; }
  synced = !!res.synced;
  lines = synced ? parseLRC(res.text) : parsePlain(res.text);
  if (!lines.length) { msg(T('متنی برای این آهنگ پیدا نشد.'), true); return; }
  b.className = 'ly-box fresh' + (synced ? ' synced' : '');
  b.innerHTML = lines.map((l, i) => `<div class="ly-line" data-i="${i}" dir="auto">${l.text ? esc(l.text) : '&nbsp;'}</div>`).join('');
  b.scrollTop = 0; cur = -1; setRetry(false); applyLook();
  const src = { file: 'LRC file', tag: 'tag', cache: 'cache', lrclib: 'LRCLIB', custom: 'manual' }[res.source] || res.source;
  setInfo(`${synced ? 'synced' : 'plain'} · ${src}`);
  try { const t = st.lib[st.cur]; document.dispatchEvent(new CustomEvent('zp:lyricsdata', { detail: { path: t && t.path, lines: synced ? lines.map(l => [l.t, l.text]) : [] } })); } catch (_) {}
  tick(true);
}

async function load(refresh) {
  const t = st.lib[st.cur];
  const my = ++token; curRes = null;
  if (!t) { msg(T('آهنگی در حال پخش نیست.')); setInfo(''); return; }
  const key = t.path;
  if (!refresh && mem.has(key)) { render(mem.get(key)); return; }
  msg(T('در حال جستجوی متن…')); setInfo('');
  try {
    const res = await invoke('get_lyrics', {
      path: t.path, title: t.title || '', artist: t.artist || '', album: t.album || '',
      duration: t.duration || 0, online: !!(Z.S && Z.S.lyricsOnline), preferOnline: !!(Z.S && Z.S.lyricsPreferOnline), refresh: !!refresh,
    });
    if (my !== token) return;
    if (res.source !== 'none' || Z.S.lyricsOnline) mem.set(key, res);
    render(res);
  } catch (e) {
    if (my !== token) return;
    msg(T('اتصال به اینترنت برقرار نشد؛ بعداً دوباره امتحان کن.'), true);
  }
}

function findIdx(time) {   // last line with t <= time
  let lo = 0, hi = lines.length - 1, r = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (lines[m].t <= time) { r = m; lo = m + 1; } else hi = m - 1; }
  return r;
}
function tick(force) {
  if (!synced || !lines.length) return;
  const a = Z.audio; if (!a) return;
  const i = findIdx(a.currentTime + 0.15);
  if (i === cur && !force) return;
  cur = i;
  const b = box();
  if (b && b.closest('.sheet.open')) {
    const els = b.children;
    for (let k = 0; k < els.length; k++) els[k].className = 'ly-line' + (k === i ? ' cur' : (k === i + 1 || k === i - 1 ? ' near' : (k < i ? ' past' : '')));
    const el = els[i];
    if (el && Date.now() > userScrollUntil) b.scrollTo({ top: el.offsetTop - b.clientHeight / 2 + el.offsetHeight / 2, behavior: force ? 'auto' : 'smooth' });
  }
  setLine(i >= 0 ? lines[i].text : '');
  emitLy(i > 0 ? lines[i - 1].text : '', i >= 0 ? lines[i].text : '', i + 1 < lines.length ? lines[i + 1].text : '');
}

let raf = 0;
function loop() { tick(false); raf = requestAnimationFrame(loop); }
function startLoop() { if (!raf) raf = requestAnimationFrame(loop); }
document.addEventListener('visibilitychange', () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else startLoop(); });
setInterval(() => { if (document.hidden && lines.length && Z.audio && !Z.audio.paused) tick(false); }, 1000);

let deb = 0;
document.addEventListener('zp:track', () => { clearTimeout(deb); deb = setTimeout(() => load(false), 350); setLine(''); emitLy(); });
document.addEventListener('zp:sheet', e => { if (e.detail && e.detail.name === 'lyrics') { applyLook(); tick(true); } });

const bx = box();
if (bx) {
  const hold = () => { userScrollUntil = Date.now() + 4000; };
  bx.addEventListener('wheel', hold, { passive: true });
  bx.addEventListener('touchmove', hold, { passive: true });
  bx.addEventListener('click', e => {
    const el = e.target.closest('.ly-line'); if (!el || !synced) return;
    const l = lines[+el.dataset.i]; if (!l) return;
    Z.audio.currentTime = l.t; userScrollUntil = 0; tick(true);
  });
}
const rb = $('#lyRetry'); if (rb) rb.onclick = () => { mem.delete(st.lib[st.cur] && st.lib[st.cur].path); load(true); };
document.addEventListener('change', e => { if (e.target && e.target.dataset && e.target.dataset.set === 'lyricsOnline' && e.target.checked) load(false); });
document.addEventListener('change', e => { if (e.target && e.target.dataset && e.target.dataset.set === 'lyricsPreferOnline') { mem.clear(); load(false); } });

/* ───── manual editor ───── */
const ed = $('#lyEdit'), ta = $('#lyText');
const stampOf = t => { t = Math.max(0, t); const m = Math.floor(t / 60), s = t - m * 60; return `[${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}] `; };
const TAG_RE = /^\s*(\[\d+:\d{1,2}(?:[.:]\d{1,3})?\]\s*)+/;
function openEditor() {
  if (!st.lib[st.cur] || !ed) return;
  const has = curRes && curRes.text && !curRes.instrumental;
  ta.value = has ? curRes.text : '';
  $('#lyDelCustom').hidden = !(curRes && curRes.source === 'custom');
  ed.hidden = false; ta.focus(); ta.setSelectionRange(0, 0); ta.scrollTop = 0;
}
const closeEditor = () => { if (ed) ed.hidden = true; };
if (ed) {
  $('#lyEditBtn').onclick = openEditor;
  $('#lyCancel').onclick = closeEditor;
  $('#lyStamp').onclick = () => {
    const a = Z.audio; if (!a) return;
    const v = ta.value, pos = ta.selectionStart;
    let ls = v.lastIndexOf('\n', pos - 1) + 1, le = v.indexOf('\n', pos); if (le < 0) le = v.length;
    const line = v.slice(ls, le).replace(TAG_RE, '');
    const nl = stampOf(a.currentTime || 0) + line;
    const next = v.slice(0, ls) + nl + (le < v.length ? v.slice(le) : '\n');
    ta.value = next;
    const caret = Math.min(next.length, ls + nl.length + 1);
    ta.focus(); ta.setSelectionRange(caret, caret);
  };
  $('#lyUnstamp').onclick = () => { ta.value = ta.value.split('\n').map(l => l.replace(TAG_RE, '')).join('\n'); ta.focus(); };
  const persist = async (text, okMsg) => {
    const t = st.lib[st.cur]; if (!t) return;
    try {
      await invoke('save_custom_lyrics', { path: t.path, text });
      mem.delete(t.path); closeEditor(); toast(T(okMsg)); load(false);
    } catch (e) { toast(T('ذخیرهٔ متن ممکن نشد: {e}', { e: String(e) })); }
  };
  $('#lySave').onclick = () => persist(ta.value, 'متن آهنگ ذخیره شد');
  $('#lyDelCustom').onclick = () => persist('', 'متن دستی حذف شد');
  document.addEventListener('zp:track', closeEditor);
}
document.addEventListener('change', e => { if (e.target && e.target.dataset && /^lyrics(Line|Bg|Size)$/.test(e.target.dataset.set)) { tick(true); applyLook(); } });
document.addEventListener('input', e => { if (e.target && e.target.dataset && e.target.dataset.set === 'lyricsSize') setTimeout(applyLook, 0); });

startLoop();
if (st.cur >= 0) load(false);
})();
