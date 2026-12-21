/* Zoro Player — mobile shell: bottom navigation, mini player, full-screen "now playing", back button. */
(() => {
'use strict';
const root = document.documentElement;
if (!root.classList.contains('mobile')) return;
const Z = window.ZP; if (!Z) return;
const { $, $$, st } = Z;

// sheets live inside #stage on desktop; on mobile they must be free of its transform
$$('.sheet').forEach(x => document.body.appendChild(x));
// the full-screen player must sit above the bottom navigation: take it out of #main's stacking context
['#stage', '#npActions', '#playbar'].forEach(q => { const e = $(q); if (e) document.body.appendChild(e); });
const sheetEls = () => $$('.sheet');
const openSheetName = () => { const s = sheetEls().find(x => x.classList.contains('open')); return s ? s.id : null; };

/* ── view (library list vs full-screen player) + Android back button ── */
function setView(v) { root.dataset.view = v; }
setView('lib');
let depth = 0;
function push() { try { history.pushState({ zp: ++depth }, ''); } catch {} }
function goNow() { if (root.dataset.view === 'now') return; Z.closeSheets(); setView('now'); push(); }
function back() {
  if (openSheetName()) { Z.closeSheets(); return true; }
  if (root.dataset.view === 'now') { setView('lib'); return true; }
  return false;
}
window.addEventListener('popstate', () => { depth = Math.max(0, depth - 1); back(); refreshNav(); });
// closing from the UI (X / nav) should also consume the history entry we pushed — keep it simple: entries are harmless.
new MutationObserver(ms => {
  for (const m of ms) if (m.target.classList.contains('open') && !(m.oldValue || '').includes('open')) push();
  refreshNav();
}).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });

/* ── bottom navigation ── */
const SHEET_OF = { queue: 'queueSheet', settings: 'themeSheet' };
function curTab() { const b = $('.lib-tabs button.on'); return b ? b.dataset.tab : 'tracks'; }
function refreshNav() {
  const open = openSheetName();
  const active = open === 'queueSheet' ? 'queue' : open === 'themeSheet' ? 'settings' : open ? '' : curTab();
  $$('#botnav button').forEach(b => b.classList.toggle('on', b.dataset.nav === active));
}
$$('#botnav button').forEach(b => b.addEventListener('click', () => {
  const k = b.dataset.nav;
  setView('lib');
  if (SHEET_OF[k]) { if (openSheetName() === SHEET_OF[k]) Z.closeSheets(); else Z.openSheet(k === 'queue' ? 'queue' : 'theme'); }
  else { Z.closeSheets(); const t = $(`.lib-tabs button[data-tab="${k}"]`); if (t) t.click(); }
  setTimeout(refreshNav, 30);
}));
$$('.lib-tabs button').forEach(t => t.addEventListener('click', () => setTimeout(refreshNav, 30)));
refreshNav();

/* ── mini player ── */
const mini = $('#mini');
function syncMini() {
  const has = st.cur >= 0 && !!st.lib[st.cur];
  root.classList.toggle('has-track', has);
  mini.hidden = !has;
  if (!has) return;
  $('#miniTitle').textContent = $('#npTitle').textContent;
  $('#miniArtist').textContent = $('#npArtist').textContent;
  const ci = $('#coverImg'), mi = $('#miniCover');
  const show = ci && !ci.hidden && ci.getAttribute('src');
  mi.hidden = !show; if (show && mi.getAttribute('src') !== ci.getAttribute('src')) mi.src = ci.getAttribute('src');
}
const mo = new MutationObserver(syncMini);
[$('#npTitle'), $('#npArtist')].forEach(e => e && mo.observe(e, { childList: true, characterData: true, subtree: true }));
if ($('#coverImg')) mo.observe($('#coverImg'), { attributes: true, attributeFilter: ['src', 'hidden'] });
document.addEventListener('zp:track', syncMini);
document.addEventListener('zp:lib', syncMini);
setInterval(() => {
  if (document.hidden) return;
  const a = Z.audio; if (!a) return;
  const d = a.duration, pct = d > 0 ? Math.min(100, a.currentTime / d * 100) : 0; $('#miniBar').style.width = pct + '%';
  const rg = $('#miniRing'); if (rg) rg.style.strokeDashoffset = String(100 - pct);
  if (st.cur >= 0 && mini.hidden) syncMini();
}, 400);
syncMini();
$('#miniOpen').addEventListener('click', goNow);
$('#miniPlay').addEventListener('click', () => $('#btnPlay').click());
$('#miniNext').addEventListener('click', () => $('#btnNext').click());
$('#miniPrev').addEventListener('click', () => $('#btnPrev').click());

/* ── look options: rating above the title, cover as full-screen background, wave seek bar ── */
(() => {
  const rate = $('#npRate'), title = $('#npTitle');
  if (rate && title && title.parentNode) title.parentNode.insertBefore(rate, title);
  const ci = $('#coverImg');
  const setCov = () => { const s = ci && !ci.hidden && ci.getAttribute('src'); root.style.setProperty('--npcov', s ? `url("${s}")` : 'none'); };
  if (ci) { new MutationObserver(setCov).observe(ci, { attributes: true, attributeFilter: ['src', 'hidden'] }); setCov(); }
  // SoundCloud-style bar: a pseudo-waveform seeded by the track, drawn under the (transparent) range input
  const seek = $('#seek'); if (!seek) return;
  const wrap = document.createElement('div'); wrap.className = 'wv-wrap';
  seek.parentNode.insertBefore(wrap, seek); wrap.appendChild(seek);
  const cv = document.createElement('canvas'); cv.id = 'waveSeek'; wrap.insertBefore(cv, seek);
  const g = cv.getContext('2d'); let seed = '', hs = null, lastP = -1, lastW = 0;
  const heights = s => {
    let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    const rnd = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 1000) / 1000; };
    const out = []; let env = .5;
    for (let i = 0; i < 120; i++) { env = env * .7 + rnd() * .6; out.push(.18 + Math.min(1, env) * .82); }
    return out;
  };
  const cs = n => getComputedStyle(root).getPropertyValue(n).trim() || '#999';
  function drawWave(force) {
    if (root.dataset.mProg !== 'wave' || root.dataset.view !== 'now') return;
    const t = st.lib[st.cur], key = t ? t.path : ''; if (key !== seed || !hs) { seed = key; hs = heights(key); lastP = -1; }
    const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1, W = Math.round(r.width), Hh = Math.round(r.height);
    if (!W) return;
    const p = +seek.value / 1000;
    if (!force && p === lastP && W === lastW) return;
    lastP = p; lastW = W;
    if (cv.width !== W * dpr || cv.height !== Hh * dpr) { cv.width = W * dpr; cv.height = Hh * dpr; }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, Hh);
    const n = Math.floor(W / 4), acc = cs('--accent'), dim = 'rgba(160,160,160,.45)';
    for (let i = 0; i < n; i++) {
      const hh = Math.max(3, hs[Math.floor(i / n * hs.length)] * Hh * .92), x = i * 4 + 1;
      g.fillStyle = (i + .5) / n <= p ? acc : dim;
      g.fillRect(x, (Hh - hh) / 2, 2.4, hh);
    }
  }
  setInterval(() => { if (!document.hidden) drawWave(false); }, 250);
  seek.addEventListener('input', () => drawWave(false));
  document.addEventListener('zp:track', () => { lastP = -1; setTimeout(() => drawWave(true), 60); });
  new MutationObserver(() => drawWave(true)).observe(root, { attributes: true, attributeFilter: ['data-m-prog', 'data-view'] });
})();

/* ── full-screen player ── */
$('#npClose').addEventListener('click', () => { if (history.state && history.state.zp) history.back(); else setView('lib'); });
$$('#npActions button').forEach(b => b.addEventListener('click', () => { const g = b.dataset.go; Z.openSheet(g === 'eq' ? 'eq' : g); }));
// finger gestures (setting m_gest): swipe down closes the player, swipe left/right = next/previous, double-tap the cover = play/pause
(() => {
  const s = $('#stage'), mini = $('#mini'); let t0 = null, lastTap = 0;
  const gest = () => Z.S.m_gest !== false;
  const bad = e => e.target.closest && e.target.closest('input, select, textarea, .sheet, #playbar, #npActions, .np-rate');
  const start = e => { t0 = (e.touches.length === 1 && !bad(e)) ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() } : null; };
  s.addEventListener('touchstart', start, { passive: true });
  s.addEventListener('touchend', e => {
    if (!t0) return; const dx = e.changedTouches[0].clientX - t0.x, dy = e.changedTouches[0].clientY - t0.y, t = t0; t0 = null;
    if (dy > 110 && Math.abs(dx) < 90) { $('#npClose').click(); return; }
    if (!gest()) return;
    if (Math.abs(dx) > 70 && Math.abs(dy) < 60 && Date.now() - t.t < 600) { $(dx < 0 ? '#btnNext' : '#btnPrev').click(); return; }
    if (Math.abs(dx) < 12 && Math.abs(dy) < 12 && e.target.closest && e.target.closest('#cover, .cover-beat')) {
      const n = Date.now(); if (n - lastTap < 320) { $('#btnPlay').click(); lastTap = 0; } else lastTap = n;
    }
  }, { passive: true });
  mini.addEventListener('touchstart', start, { passive: true });
  mini.addEventListener('touchend', e => {
    if (!t0 || !gest()) { t0 = null; return; }
    const dx = e.changedTouches[0].clientX - t0.x, dy = e.changedTouches[0].clientY - t0.y; t0 = null;
    if (dy < -50 && Math.abs(dx) < 60) goNow();
    else if (Math.abs(dx) > 70 && Math.abs(dy) < 50) $(dx < 0 ? '#miniNext' : '#miniPrev').click();
  }, { passive: true });
  // the app must never zoom: block two-finger pinch
  document.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  ['gesturestart', 'gesturechange'].forEach(n => document.addEventListener(n, e => e.preventDefault()));
})();
})();
