/* Zoro Player — Android: media notification / lock-screen controls (native MediaSession service via ZoroNative) */
(() => {
'use strict';
const N = window.ZoroNative;
const Z = window.ZP;
if (!N || !Z) return;
const { $, st } = Z;

/* commands coming from the notification / lock screen / headset */
let lastCmd = '', lastCmdAt = 0;
window.__zpMedia = cmd => {
  const a0 = Z.audio;
  const isPlaying = () => { const a = Z.audio; return !!(a && !a.paused); };   // the real state, not the (possibly stale) body class
  try { window.ZoroNative && ZoroNative.diagLog && ZoroNative.diagLog('js: got ' + cmd + ' (audioPlaying=' + isPlaying() + ', ' + document.visibilityState + ')'); } catch {}
  // the same play/pause/toggle can arrive twice (notification + media session + widget): ignore a repeat within 700 ms
  if (cmd === 'play' || cmd === 'pause' || cmd === 'toggle') {
    const now = Date.now();
    if (cmd === lastCmd && now - lastCmdAt < 700) { try { ZoroNative.diagLog('js: duplicate ' + cmd + ' ignored'); } catch {} return; }
    lastCmd = cmd; lastCmdAt = now;
  }
  const playing = isPlaying();
  if (cmd === 'play') { if (!playing) $('#btnPlay').click(); }
  else if (cmd === 'pause') { if (playing) $('#btnPlay').click(); }
  else if (cmd === 'fav') { const t = st.lib[st.cur]; if (t) { Z.stats.toggleFav([t.path]); soon(); } }
  else if (cmd === 'close') { if (playing) $('#btnPlay').click(); N.stopMedia(); }
  else if (cmd === 'toggle') $('#btnPlay').click();
  else if (cmd === 'shuffle') { const b = $('#btnShuffle'); if (b) b.click(); }
  else if (cmd === 'repeat') { const b = $('#btnRepeat'); if (b) b.click(); }
  else if (cmd === 'next') $('#btnNext').click();
  else if (cmd === 'prev') $('#btnPrev').click();
  else if (cmd.startsWith('seek:')) { const a = Z.audio; if (a) a.currentTime = (+cmd.slice(5)) / 1000; }
};

function coverB64() {
  try {
    const img = $('#coverImg');
    if (!img || img.hidden || !img.naturalWidth) return '';
    const c = document.createElement('canvas'); c.width = c.height = 320;
    const x = c.getContext('2d');
    const s = Math.min(img.naturalWidth, img.naturalHeight), sx = (img.naturalWidth - s) / 2, sy = (img.naturalHeight - s) / 2;
    x.drawImage(img, sx, sy, s, s, 0, 0, 320, 320);
    return c.toDataURL('image/jpeg', 0.82).split(',')[1] || '';
  } catch { return ''; }
}

let lastPath = null, sentCover = false, timer = 0;
function push(force) {
  const t = st.lib[st.cur];
  if (!t) return;
  const a = Z.audio;
  const playing = !!(a && !a.paused);
  if (t.path !== lastPath) { lastPath = t.path; sentCover = false; N.clearCover(); }
  let cv = '';
  if (!sentCover) { cv = coverB64(); if (cv) sentCover = true; }
  const dur = a && isFinite(a.duration) ? a.duration : (t.duration || 0);
  N.updateMedia(t.title || $('#npTitle').textContent || '', t.artist || '', playing,
    Math.round(((a && a.currentTime) || 0) * 1000), Math.round(dur * 1000), cv, !!(Z.stats && Z.stats.fav(t.path)));
  try { N.setWidgetModes && N.setWidgetModes(!!st.shuffle, st.repeat || 'off'); } catch {}
}
/* mirror the play queue (a window around the current track, in play order) so the native player can carry on when the app is closed */
let lastQSig = '';
function syncQueue() {
  if (!N.setQueue || !st.order.length || st.pos < 0) return;
  const sig = [st.cur, st.pos, st.order.length, st.repeat, st.shuffle].join('|');
  if (sig === lastQSig) return; lastQSig = sig;
  const start = Math.max(0, st.pos - 10);
  const items = [];
  for (const li of st.order.slice(start, start + 400)) {
    const t = st.lib[li]; if (!t) continue;
    items.push({ p: t.path, t: t.title || '', a: t.artist || '', al: t.album || '', d: Math.round((t.duration || 0) * 1000) });
  }
  try { N.setQueue(JSON.stringify(items), st.pos - start, st.repeat || 'off'); } catch {}
}
const soon = () => { clearTimeout(timer); timer = setTimeout(() => { push(); syncQueue(); }, 150); };

/* extras for the home-screen widgets: current lyric lines, progress tick, look */
document.addEventListener('zp:lyricsdata', e => { try { const d = e.detail; if (d && d.path && d.lines.length && N.setLyrics) N.setLyrics(d.path, JSON.stringify(d.lines)); } catch {} });
document.addEventListener('zp:lyricline', e => { try { const d = e.detail; N.setWidgetLyric && N.setWidgetLyric(d.prev, d.cur, d.next); } catch {} });
setInterval(() => {
  const a = Z.audio; if (!a || !N.setWidgetPos || !document.body.classList.contains('playing')) return;
  N.setWidgetPos(Math.round((a.currentTime || 0) * 1000), Math.round((isFinite(a.duration) ? a.duration : 0) * 1000), true);
}, 3000);
const pushStyle = () => { try { N.setWidgetStyle && N.setWidgetStyle((Z.S && Z.S.wTheme) || 'dark', (Z.S && Z.S.wOpacity) || 95); } catch {} };
document.addEventListener('zp:setting', e => { if (e.detail && (e.detail.k === 'wTheme' || e.detail.k === 'wOpacity')) pushStyle(); });
pushStyle();
document.documentElement.classList.add('zp-android');
{
  const text = () => { try { return N.diagRead(); } catch { return ''; } };
  const sh = $('#dbgShow'), cp = $('#dbgCopy'), cl = $('#dbgClear');
  if (sh) sh.onclick = () => {
    const ta = document.createElement('textarea'); ta.className = 'dbg-log'; ta.readOnly = true; ta.value = text() || '(خالی)';
    Z.openModal({ title: T('گزارش پخش'), body: ta, dismiss: true, buttons: [{ label: T('بستن'), value: null }] });
    setTimeout(() => { ta.scrollTop = ta.scrollHeight; }, 50);
  };
  if (cp) cp.onclick = async () => {
    const t = text();
    try { await navigator.clipboard.writeText(t); Z.toast(T('گزارش کپی شد')); }
    catch { sh.click(); Z.toast(T('کپی خودکار نشد؛ متن رو انتخاب و کپی کن')); }
  };
  if (cl) cl.onclick = () => { try { N.diagClear(); } catch {} Z.toast(T('گزارش پاک شد')); };
} { const d = $('#wgDesk'); if (d) d.remove(); }

/* ───── diagnostics: a small persistent log (Settings → Diagnostics) to debug background playback ───── */
const dlog = m => { try { N.diagLog && N.diagLog(m); } catch {} };
{
  const a0 = Z.audio, fmtT = t => (t || 0).toFixed(1);
  const op = HTMLMediaElement.prototype.play, opp = HTMLMediaElement.prototype.pause;
  const EVS = ['play', 'playing', 'pause', 'ended', 'error', 'stalled', 'waiting', 'emptied', 'seeking', 'seeked'];
  const spy = el => {                       // players are detached <audio> elements: events do not reach document, so listen on each one
    if (el.__zpdl) return; el.__zpdl = 1;
    EVS.forEach(ev => el.addEventListener(ev, () => dlog('audio ' + ev + ' t=' + fmtT(el.currentTime) + (ev === 'error' && el.error ? ' code=' + el.error.code : '') + (ev === 'pause' ? ' (ended=' + el.ended + ')' : ''))));
  };
  const who = () => ((new Error().stack || '').split('\n').slice(3, 6).map(l => l.trim().replace(/\(?(?:file|https?|tauri):[^)]*\//, '(')).join(' < '));
  HTMLMediaElement.prototype.play = function () {
    spy(this);
    const r = op.apply(this, arguments);
    if (r && r.catch) r.catch(e => dlog('audio.play() REJECTED: ' + (e && e.name) + ' — ' + (e && e.message)));
    return r;
  };
  HTMLMediaElement.prototype.pause = function () {      // who asked for the pause? (JS code path) — a pause with no caller came from the system
    spy(this);
    if (!this.paused) dlog('pause() called t=' + fmtT(this.currentTime) + ' by ' + who());
    return opp.apply(this, arguments);
  };
  try { (Z.players || []).forEach(p => p && p.el && spy(p.el)); } catch {}
  if (a0) spy(a0);
  document.addEventListener('visibilitychange', () => dlog('page ' + document.visibilityState));
  document.addEventListener('freeze', () => dlog('page FROZEN'));
  document.addEventListener('resume', () => dlog('page resumed'));
  let beat = Date.now();
  setInterval(() => {
    const now = Date.now(), gap = now - beat; beat = now;
    if (gap > 90000) dlog('timers were stalled for ' + Math.round(gap / 1000) + 's');
  }, 30000);
  dlog('page loaded, audio ' + (a0 ? 'ok' : 'missing'));
}
/* keep the page from being frozen while the app is in the background */
try { if (navigator.locks) navigator.locks.request('zp-keepalive', () => new Promise(() => {})); } catch {}

/* the app was closed while music played (the native player kept it going): take playback back from it */
if (N.nativeState) {
  let tries = 0;
  const iv = setInterval(async () => {
    tries++;
    let ns = ''; try { ns = N.nativeState(); } catch {}
    if (!ns) { if (tries > 8) clearInterval(iv); return; }
    if (!st.lib || !st.lib.length) { if (tries > 120) clearInterval(iv); return; }
    clearInterval(iv);
    try {
      const o = JSON.parse(ns), i = st.lib.findIndex(t => t.path === o.path);
      try { N.nativeRelease(); } catch {}   // stop the native player first, so the two never play at the same time
      if (i >= 0) await Z.playIndex(i, { autoplay: !!o.playing, startAt: (o.pos || 0) / 1000, rebuild: true });
    } catch (e) { dlog('handover failed: ' + e); try { N.nativeRelease(); } catch {} }
    try { N.nativeRelease(); } catch {}
    lastQSig = ''; syncQueue();
    dlog('handover from native player done');
  }, 500);
}

/* a widget button pressed while the app was closed: run it as soon as the library / last track is loaded */
if (N.hasPending) {
  let tries = 0;
  const iv = setInterval(() => {
    tries++;
    if (!N.hasPending()) { if (tries > 6) clearInterval(iv); return; }
    const ready = Z.audio && st.lib && st.lib.length && st.cur >= 0 && st.lib[st.cur];
    if (ready || tries > 80) { clearInterval(iv); const c = N.takePending(); if (c) setTimeout(() => window.__zpMedia(c), ready ? 400 : 0); }
  }, 400);
}

/* play / pause must reach the widget and the notification at once (the 150 ms timer is throttled while the app is in the background, which left the widget showing "playing" for a paused song) */
{
  const EV = ['play', 'playing', 'pause', 'ended'];
  const hook = el => { if (!el || el.__zpnm) return; el.__zpnm = 1; EV.forEach(ev => el.addEventListener(ev, () => { try { push(); } catch {} })); };
  try { (Z.players || []).forEach(p => p && p.el && hook(p.el)); } catch {}
  hook(Z.audio);
  ['#btnShuffle', '#btnRepeat'].forEach(sel => { const b = $(sel); if (b) b.addEventListener('click', () => setTimeout(() => { try { push(); } catch {} }, 0)); });
  let lastSent = '';
  setInterval(() => {                       // heartbeat: if the widget could be out of step with the audio, correct it
    const a = Z.audio; if (!a) return;
    const k = (!a.paused) + '|' + st.cur + '|' + st.shuffle + '|' + st.repeat;
    if (k !== lastSent) { lastSent = k; try { push(); } catch {} }
  }, 4000);
}
document.addEventListener('zp:track', soon);
document.addEventListener('zp:stats', soon);
document.addEventListener('seeked', soon, true);
document.addEventListener('durationchange', soon, true);
new MutationObserver(() => { try { push(); } catch {} soon(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
if ($('#coverImg')) new MutationObserver(() => { sentCover = false; soon(); }).observe($('#coverImg'), { attributes: true, attributeFilter: ['src', 'hidden'] });
$('#coverImg') && $('#coverImg').addEventListener('load', () => { sentCover = false; soon(); });
})();

(() => {
// (this block used to sit outside the function above, where `N` did not exist: the bar colours were never applied)
const N = window.ZoroNative, Z = window.ZP, $ = Z && Z.$;
if (!N || !Z) return;
const dlog = m => { try { N.diagLog && N.diagLog(m); } catch { /* ignore */ } };
/* status bar = the wallpaper colour at the top edge (so the app feels full-screen), navigation bar = --bg */
let lastBar = '';
const topCache = new Map();
function wallTop(url) {
  if (topCache.has(url)) return topCache.get(url);
  topCache.set(url, null);
  const im = new Image();
  im.onload = () => {
    try {
      const c = document.createElement('canvas'); c.width = 16; c.height = 4;
      const x = c.getContext('2d');
      x.drawImage(im, 0, 0, im.naturalWidth, Math.max(1, im.naturalHeight * 0.1), 0, 0, 16, 4);
      const d = x.getImageData(0, 0, 16, 4).data; let r = 0, g = 0, b = 0, n = d.length / 4;
      for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
      topCache.set(url, [r / n, g / n, b / n]); bars();
    } catch { /* tainted: keep --bg */ }
  };
  im.src = url;
  return null;
}
function rgbOf(css) { const m = (css || '').match(/\d+(\.\d+)?/g); return m ? m.slice(0, 3).map(Number) : null; }
const hexOf = c => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
function bars() {
  try {
    const probe = document.createElement('i'); probe.style.cssText = 'position:fixed;width:0;height:0;background:var(--bg);color:var(--accent)'; document.body.appendChild(probe);
    const cs = getComputedStyle(probe); const bg = rgbOf(cs.backgroundColor), ac = rgbOf(cs.color); probe.remove();
    if (!bg) return;
    let top = bg;
    const mode = document.body.dataset.bg, root = getComputedStyle(document.documentElement);
    const bright = parseFloat(root.getPropertyValue('--bgbright')) || 1;
    if (mode === 'aurora' && ac) top = bg.map((v, i) => v * .7 + ac[i] * .3 * bright);
    else {
      const layer = [$('#bgA'), $('#bgB')].find(l => l && l.classList.contains('show'));
      const m = layer && /url\(["']?([^"')]+)["']?\)/.exec(layer.style.backgroundImage || getComputedStyle(layer).backgroundImage);
      if (m) { const c = wallTop(m[1]); if (c) top = c.map(v => v * bright); }
    }
    // match what is really drawn right under the bar: the vignette darkens the top edge a little, and phone panels
    // are a see-through layer of --bg over the wallpaper
    if (mode !== 'solid' && mode !== 'gradient') {
      const vg = parseFloat(root.getPropertyValue('--vignette')) || 0;
      top = top.map(v => v * (1 - vg * 0.3));
      if (document.documentElement.classList.contains('mobile')) top = top.map((v, i) => v * .82 + bg[i] * .18);
    }
    const lum = (0.299 * top[0] + 0.587 * top[1] + 0.114 * top[2]) / 255;
    const key = hexOf(top) + hexOf(bg) + (lum < 0.5);
    if (key === lastBar) return; lastBar = key;
    // the page draws edge to edge on most phones, so also paint the status-bar strip from the page itself (the native colour is ignored on newer Android)
    let tint = document.getElementById('sbTint');
    if (!tint) { tint = document.createElement('div'); tint.id = 'sbTint'; document.body.appendChild(tint); }
    tint.style.background = hexOf(top); tint.style.setProperty('--sbc', hexOf(top));
    try { const pr = document.createElement('i'); pr.style.cssText = 'position:fixed;top:0;height:env(safe-area-inset-top,0px)'; document.body.appendChild(pr);
      dlog('bars: top ' + hexOf(top) + ' nav ' + hexOf(bg) + ' inset ' + pr.getBoundingClientRect().height + 'px innerH ' + innerHeight + ' screenH ' + screen.height + ' native ' + (N.setSystemBars2 ? 'v2' : 'v1')); pr.remove(); } catch { /* ignore */ }
    if (N.setSystemBars2) N.setSystemBars2(hexOf(top), hexOf(bg), lum < 0.5); else N.setSystemBars(hexOf(bg), lum < 0.5);
  } catch { /* ignore */ }
}
bars(); setInterval(() => { if (!document.hidden) bars(); }, 1500);
document.addEventListener('visibilitychange', () => { if (!document.hidden) bars(); });
})();
