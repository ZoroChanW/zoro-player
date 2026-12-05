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
  const a = Z.audio; if (!a) return;
  const d = a.duration; $('#miniBar').style.width = (d > 0 ? Math.min(100, a.currentTime / d * 100) : 0) + '%';
  if (st.cur >= 0 && mini.hidden) syncMini();
}, 400);
syncMini();
$('#miniOpen').addEventListener('click', goNow);
$('#miniPlay').addEventListener('click', () => $('#btnPlay').click());
$('#miniNext').addEventListener('click', () => $('#btnNext').click());
$('#miniPrev').addEventListener('click', () => $('#btnPrev').click());

/* ── full-screen player ── */
$('#npClose').addEventListener('click', () => { if (history.state && history.state.zp) history.back(); else setView('lib'); });
$$('#npActions button').forEach(b => b.addEventListener('click', () => { const g = b.dataset.go; Z.openSheet(g === 'eq' ? 'eq' : g); }));
// swipe down on the cover area closes the player
(() => {
  const s = $('#stage'); let y0 = null;
  s.addEventListener('touchstart', e => { y0 = e.touches[0].clientY; }, { passive: true });
  s.addEventListener('touchend', e => { if (y0 != null && e.changedTouches[0].clientY - y0 > 110) $('#npClose').click(); y0 = null; }, { passive: true });
})();
})();
