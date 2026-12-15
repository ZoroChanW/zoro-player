/* Zoro Player — main window logic (vanilla JS, Tauri v2 globals) */
(() => {
'use strict';

const TAURI = window.__TAURI__;
const { invoke } = TAURI.core;
const { listen, emitTo } = TAURI.event;
const appWindow = TAURI.window.getCurrentWindow();

/* ═════════════════════════ helpers ═════════════════════════ */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const T = window.T;
const fa = n => Number(n).toLocaleString('en-US');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = s => {
  if (!isFinite(s) || s < 0) s = 0;
  s = Math.floor(s);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
};
const baseName = p => String(p).split(/[\\/]/).filter(Boolean).pop() || p;
const normPath = p => String(p).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
const inFolder = (path, folder) => normPath(path).startsWith(normPath(folder) + '/');
const dbToGain = db => Math.pow(10, db / 20);
const cssVar = n => getComputedStyle(document.body).getPropertyValue(n).trim();

const COLL = new Intl.Collator('fa');   // one shared collator (localeCompare(.., 'fa') builds a new one per call)
const store = {
  get(k, d) { try { const v = localStorage.getItem('zp.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { if (window.__zpNoFlush) return false; try { localStorage.setItem('zp.' + k, JSON.stringify(v)); return true; } catch (e) { console.warn('store', e); return false; } },
};

let toastTimer = 0;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
}

/* colour helpers */
const hex2rgb = h => { h = h.replace('#', ''); if (h.length === 3) h = [...h].map(c => c + c).join(''); const n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgb2hex = (r, g, b) => '#' + [r, g, b].map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
function rgb2hsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  let h = 0, s = 0; const l = (mx + mn) / 2;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn);
    switch (mx) { case r: h = (g - b) / d + (g < b ? 6 : 0); break; case g: h = (b - r) / d + 2; break; default: h = (r - g) / d + 4; }
    h /= 6;
  }
  return [h, s, l];
}
function hsl2rgb(h, s, l) {
  const f = (p, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < 1 / 2) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p; };
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  return [f(p, q, h + 1 / 3) * 255, f(p, q, h) * 255, f(p, q, h - 1 / 3) * 255];
}
function shiftHue(hex, deg) { const [r, g, b] = hex2rgb(hex); const [h, s, l] = rgb2hsl(r, g, b); return rgb2hex(...hsl2rgb((h + deg / 360 + 1) % 1, s, l)); }
function vivid(rgb) { const [h, s, l] = rgb2hsl(...rgb); return rgb2hex(...hsl2rgb(h, Math.max(s, .55), clamp(l, .52, .68))); }
function hashPalette(str) {
  let h = 7; for (const ch of str) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const hue = (h % 360) / 360;
  return { c1: rgb2hex(...hsl2rgb(hue, .72, .6)), c2: rgb2hex(...hsl2rgb((hue + .12) % 1, .72, .58)) };
}

/* ═════════════════════════ settings & themes ═════════════════════════ */
const DEF = {
  theme: 'mono', scheme: 'mono',
  bgMode: 'solid', bgBlur: 50, bgBright: 30, bgImage: '', bgVidType: '', grayscale: true,
  gradA: '#0a0a0a', gradB: '#262626', gradAngle: 160, solid: '#0a0a0a', vignette: 0,
  accentMode: 'custom', accent: '#e8e8e8',
  glass: 94, radius: 0, fontScale: 100, fontFamily: 'jetbrains',
  m_ctl: 'icons', m_prog: 'line', m_now: 'classic', m_inv: true, m_gest: true, m_lib: 'list', m_cols: 3, m_pl: 'cards',
  vizStyle: 'blocks', vizColor: 'accent', vizBars: 48, vizSens: 1,
  coverShape: 'square', coverSize: 300,
  wg_mini_auto: false, wg_mini_top: false, wg_mini_opacity: 96, wg_mini_scale: 1,
  wg_lyrics_auto: false, wg_lyrics_top: false, wg_lyrics_opacity: 96, wg_lyrics_scale: 1,
  wg_spectrum_auto: false, wg_spectrum_top: false, wg_spectrum_opacity: 96, wg_spectrum_scale: 1, wg_spectrum_style: 'bars',
  wg_wall_auto: false, wg_wall_opacity: 100, wg_wall_fontSize: 54, wg_wall_align: 'center', wg_wall_vpos: 'center', wg_wall_glow: 60,
  wg_wall_monitor: 0, wg_wall_embed: true, wg_wall_bg: 'wallpaper', wg_wall_bgDim: 35, wg_wall_bgBlur: 0, wg_wall_bgA: '#0b0b10', wg_wall_bgB: '#2a2a3c', wg_wall_bgAngle: 135,
  wg_wall_layout: 'stack', wg_wall_lines: 1, wg_wall_ctxScale: 55, wg_wall_ctxOpacity: 50, wg_wall_ctxBlur: 0, wg_wall_weight: 800, wg_wall_font: 'sans', wg_wall_spacing: 135, wg_wall_pad: 7, wg_wall_upper: false,
  wg_wall_colorMode: 'white', wg_wall_color: '#ffffff', wg_wall_karaoke: false, wg_wall_shadow: 55, wg_wall_anim: 'rise',
  wg_wall_meta: 'bottom', wg_wall_showCover: false, wg_wall_coverSize: 90, wg_wall_progress: false, wg_wall_viz: 'off', wg_wall_hidePaused: false,
  resume: true, trayClose: true, watch: true, gapless: true, xfade: 0, autoUpdate: true, lyricsOnline: true, lyricsLine: true, lyricsBg: true, rgMode: 'off', lyricsSize: 100, lyricsPreferOnline: false,
  wTheme: 'dark', wOpacity: 95,
};
const THEME_KEYS = ['scheme', 'bgMode', 'bgBlur', 'bgBright', 'gradA', 'gradB', 'gradAngle', 'solid', 'accentMode', 'accent', 'glass', 'radius', 'vignette', 'grayscale'];
const THEMES = {
  mono:      { g: 'minimal', label: 'Monochrome', sw: ['#e8e8e8', '#0a0a0a'], v: { scheme: 'mono', bgMode: 'solid', solid: '#0a0a0a', accentMode: 'custom', accent: '#e8e8e8', glass: 94, radius: 0, vignette: 0, grayscale: true } },
  paper:     { g: 'minimal', label: 'Paper', sw: ['#111111', '#ececec'], v: { scheme: 'paper', bgMode: 'solid', solid: '#ececec', accentMode: 'custom', accent: '#111111', glass: 100, radius: 0, vignette: 0, grayscale: true } },
  wallpaper: { g: 'minimal', label: 'Mono + کاور', sw: ['#bdbdbd', '#3a3a3a'], v: { scheme: 'mono', bgMode: 'cover', bgBlur: 50, bgBright: 26, gradA: '#0a0a0a', gradB: '#262626', accentMode: 'custom', accent: '#e8e8e8', glass: 78, radius: 0, vignette: 30, grayscale: true } },
  monocolor: { g: 'cover', label: 'Mono + کاور رنگی', sw: ['#e8e8e8', '#7a4a3a'], v: { scheme: 'mono', bgMode: 'cover', bgBlur: 50, bgBright: 30, accentMode: 'custom', accent: '#e8e8e8', glass: 78, radius: 0, vignette: 30, grayscale: false } },
  cover:     { g: 'cover', label: 'رنگ‌های کاور', sw: ['#ff7a45', '#2a1410'], v: { scheme: 'cover', bgMode: 'cover', bgBlur: 45, bgBright: 34, accentMode: 'auto', glass: 80, radius: 0, vignette: 30, grayscale: false } },
  coversolid:{ g: 'cover', label: 'رنگ کاور (ساده)', sw: ['#c084fc', '#1a1024'], v: { scheme: 'cover', bgMode: 'aurora', bgBlur: 50, bgBright: 40, accentMode: 'auto', glass: 90, radius: 0, vignette: 0, grayscale: false } },
  amber:     { g: 'colour', label: 'Amber', sw: ['#e0b060', '#0d0a05'], v: { scheme: 'amber', bgMode: 'solid', solid: '#0d0a05', accentMode: 'custom', accent: '#e0b060', glass: 96, radius: 0, vignette: 0, grayscale: false } },
  phosphor:  { g: 'colour', label: 'Phosphor', sw: ['#7fd69a', '#050b07'], v: { scheme: 'phosphor', bgMode: 'solid', solid: '#050b07', accentMode: 'custom', accent: '#7fd69a', glass: 96, radius: 0, vignette: 0, grayscale: false } },
};
for (const [k, label, col] of [['ocean', 'Ocean', '#6aa8e0'], ['rose', 'Rose', '#d98aa6'], ['forest', 'Forest', '#7bbf8a'], ['violet', 'Violet', '#a99be0'], ['sunset', 'Sunset', '#df9a6e'], ['red', 'Red', '#d46a6a']])
  THEMES[k] = { g: 'colour', label, sw: [col, tintBg(col)], v: { scheme: 'tint', bgMode: 'solid', solid: tintBg(col), accentMode: 'custom', accent: col, glass: 92, radius: 0, vignette: 0, grayscale: false } };
const FONTS = {
  jetbrains: ["'JetBrains Mono'", 'JetBrains Mono'], plex: ["'IBM Plex Mono'", 'IBM Plex Mono'], fira: ["'Fira Code'", 'Fira Code'],
  space: ["'Space Mono'", 'Space Mono'], source: ["'Source Code Pro'", 'Source Code Pro'],
  inter: ["'Inter'", 'Inter'], grotesk: ["'Space Grotesk'", 'Space Grotesk'],
};
const THEME_GROUPS = [['minimal', 'ساده'], ['cover', 'از روی کاور'], ['colour', 'رنگی']];
let S = Object.assign({}, DEF, store.get('settings', {}));
{ // the single desktop widget of older versions became the "mini" widget
  const o = store.get('settings', {});
  if (o.widgetAuto != null && o.wg_mini_auto == null) S.wg_mini_auto = !!o.widgetAuto;
  if (o.widgetTop != null && o.wg_mini_top == null) S.wg_mini_top = !!o.widgetTop;
  if (o.widgetOpacity != null && o.wg_mini_opacity == null) S.wg_mini_opacity = o.widgetOpacity;
  const op = store.get('widgetPos', null); if (op && !store.get('wpos_mini', null)) store.set('wpos_mini', op);
}

const st = {
  lib: [], idx: new Map(), cur: -1, order: [], pos: -1, base: [], plFilter: null,
  shuffle: !!store.get('shuffle', false),
  repeat: store.get('repeat', 'off'),
  search: '', sort: store.get('sort', 'path'), folderFilter: null,
  coverUrl: null, thumb: null,
  pal: store.get('pal', null) || { c1: '#a855f7', c2: '#ec4899' }, c1: '#a855f7', c2: '#ec4899',
  loadToken: 0, blobUrl: null, failStreak: 0, seeking: false, widgets: new Set(),
  vol: store.get('vol', 80), muted: false,
};
let folders = store.get('folders', []);
let files = store.get('files', []);
const excluded = new Set(store.get('excluded', []));     // tracks the user removed from the app

function saveSettings() { store.set('settings', S); syncTray(); syncWatch(); }
let trayOn = null;
function syncTray() {
  if (trayOn !== !!S.trayClose) { trayOn = !!S.trayClose; invoke('set_close_to_tray', { on: trayOn }).catch(() => {}); }
}
function trayLabels() {
  invoke('set_tray_labels', { labels: [T('نمایش Zoro Player'), T('پخش / توقف'), T('قبلی'), T('بعدی'), T('خروج')] }).catch(() => {});
}
function trayTip(t) { invoke('set_tray_tooltip', { text: t ? ((t.artist ? t.artist + ' — ' : '') + t.title).slice(0, 120) : 'Zoro Player' }).catch(() => {}); }

let bgKey = '', bgFlip = false;
function setBgLayer(url) {
  const a = $('#bgA'), b = $('#bgB');
  const next = bgFlip ? a : b, prev = bgFlip ? b : a;
  bgFlip = !bgFlip;
  if (url) { next.style.backgroundImage = `url("${url}")`; next.classList.add('show'); } else next.classList.remove('show');
  prev.classList.remove('show');
}
/* custom background image: kept in IndexedDB (a photo as data-URL does not fit in localStorage's ~5 MB, which also broke saving ALL settings) */
const bgDB = {
  open() { return new Promise((res, rej) => { const r = indexedDB.open('zp-bg', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); },
  async put(blob, key = 'bg') { const db = await this.open(); return new Promise((res, rej) => { const t = db.transaction('f', 'readwrite'); t.objectStore('f').put(blob, key); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); },
  async get(key = 'bg') { const db = await this.open(); return new Promise((res, rej) => { const r = db.transaction('f').objectStore('f').get(key); r.onsuccess = () => res(r.result || null); r.onerror = () => rej(r.error); }); },
  async del(key = 'bg') { const db = await this.open(); return new Promise(res => { const t = db.transaction('f', 'readwrite'); t.objectStore('f').delete(key); t.oncomplete = () => res(); t.onerror = () => res(); }); },
};
let bgObj = null, vidObj = null;
/* animated background (PC only): mp4 / webm play in a muted looping <video>; a GIF stays a plain <img> so it keeps animating */
async function loadBgVideo() {
  const v = $('#bgVid'), g = $('#bgGif'); if (!v || !g) return;
  v.pause(); v.removeAttribute('src'); g.removeAttribute('src');
  if (vidObj) { URL.revokeObjectURL(vidObj); vidObj = null; }
  if (S.bgMode !== 'video' || document.documentElement.classList.contains('mobile')) return;
  try {
    const b = await bgDB.get('vid'); if (!b) return;
    vidObj = URL.createObjectURL(b);
    if (S.bgVidType === 'gif') { g.src = vidObj; g.classList.add('show'); v.classList.remove('show'); }
    else { v.src = vidObj; v.classList.add('show'); g.classList.remove('show'); v.play().catch(() => {}); }
  } catch (e) { console.error(e); }
}
document.addEventListener('visibilitychange', () => {
  const v = $('#bgVid'); if (!v || !v.src) return;
  if (document.hidden) v.pause(); else if (S.bgMode === 'video') v.play().catch(() => {});
});
async function loadBgImage() {
  try {
    if (S.bgImage && S.bgImage.startsWith('data:')) {            // migrate old inline images
      const blob = await (await fetch(S.bgImage)).blob();
      await bgDB.put(blob); S.bgImage = 'idb'; saveSettings();
    }
    if (bgObj) { URL.revokeObjectURL(bgObj); bgObj = null; }
    if (S.bgImage === 'idb') { const b = await bgDB.get(); if (b) bgObj = URL.createObjectURL(b); else { S.bgImage = ''; saveSettings(); } }
  } catch (e) { console.error(e); }
  bgKey = ''; applyBackground();
}
function applyBackground() {
  if (document.body.dataset.bg !== S.bgMode) { document.body.dataset.bg = S.bgMode; loadBgVideo(); }
  const grad = `linear-gradient(${S.gradAngle}deg, ${S.gradA}, ${S.gradB})`;
  let url = null, base = grad;
  if (S.bgMode === 'cover') url = st.coverUrl;
  else if (S.bgMode === 'image') url = S.bgImage === 'idb' ? bgObj : (S.bgImage || null);
  else if (S.bgMode === 'solid') base = S.solid;
  else if (S.bgMode === 'aurora') base = '#07060d';
  const key = [S.bgMode, url, grad, S.solid].join('|');
  if (key === bgKey) return;
  bgKey = key;
  $('#bg').style.background = base;
  setBgLayer(url);
}

/* ── tinted schemes: the whole UI palette derived from one colour (a preset colour, or the playing cover) ── */
function hexHsv(hex) {
  const [r, g, b] = hex2rgb(hex).map(x => x / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, mx ? d / mx : 0, mx];
}
function hsvHex(h, s, v) {
  const f = n => { const k = (n + h / 60) % 6; const x = v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); return Math.round(x * 255).toString(16).padStart(2, '0'); };
  return '#' + f(5) + f(3) + f(1);
}
function tintVars(base) {
  const [h, s0] = hexHsv(base), s = Math.min(s0, .8);
  return {
    '--bg': hsvHex(h, Math.min(s, .7) * .9, .09), '--panel': hsvHex(h, Math.min(s, .7) * .8, .13),
    '--fg': hsvHex(h, Math.min(s, .3) * .5, .94), '--fg2': hsvHex(h, Math.min(s, .35) * .7, .68),
    '--fg3': hsvHex(h, Math.min(s, .4) * .8, .42), '--line': hsvHex(h, Math.min(s, .6) * .8, .27),
  };
}
function tintBg(hex) { return tintVars(hex)['--bg']; }
let tintKeys = [];
function applyTint() {
  const b = document.body.style;
  tintKeys.forEach(k => b.removeProperty(k)); tintKeys = [];
  if (S.scheme !== 'cover' && S.scheme !== 'tint') return;
  const v = tintVars(S.scheme === 'cover' ? st.pal.c1 : S.accent);
  for (const k in v) { b.setProperty(k, v[k]); tintKeys.push(k); }
}
function applyTheme() {
  const root = document.documentElement.style;
  const c1 = S.accentMode === 'auto' ? st.pal.c1 : S.accent;
  const c2 = S.accentMode === 'auto' ? st.pal.c2 : shiftHue(S.accent, 48);
  st.c1 = c1; st.c2 = c2;
  root.setProperty('--accent', c1);
  root.setProperty('--mono', `${(FONTS[S.fontFamily] || FONTS.jetbrains)[0]}, 'Vazirmatn', 'Cascadia Mono', Consolas, monospace`);
  root.setProperty('--accent2', c2);
  root.setProperty('--accent3', shiftHue(c1, -70));
  root.setProperty('--accent-rgb', hex2rgb(c1).join(','));
  root.setProperty('--glass', S.glass / 100);
  root.setProperty('--radius', S.radius + 'px');
  root.setProperty('--bgblur', S.bgBlur + 'px');
  root.setProperty('--bgbright', S.bgBright / 100);
  root.setProperty('--vignette', S.vignette / 100);
  root.setProperty('--cover-size', S.coverSize + 'px');
  root.fontSize = (15 * S.fontScale / 100) + 'px';
  root.setProperty('--sat', S.grayscale ? 0 : 1.35);
  root.setProperty('--gray', S.grayscale ? 1 : 0);
  document.body.dataset.scheme = S.scheme || 'mono';
  applyTint();
  document.body.dataset.cover = S.coverShape;
  applyBackground();
  queueWidgetPush();
}

/* ═════════════════════════ audio graph + equalizer ═════════════════════════ */
const EQ_FREQS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const EQ_LABELS = ['31', '62', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'];
const PRESETS = {
  'فلت':          [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  'بیس قوی':      [7, 6, 5, 3, 1, 0, 0, 0, 0, 0],
  'تربل':         [0, 0, 0, 0, 0, 1, 3, 5, 6, 7],
  'ووکال':        [-2, -2, -1, 1, 3, 4, 3, 1, 0, -1],
  'راک':          [5, 4, 2, -1, -2, -1, 2, 4, 5, 5],
  'پاپ':          [-1, 1, 3, 4, 3, 0, -1, -1, 1, 2],
  'جاز':          [3, 2, 1, 2, -2, -2, 0, 1, 2, 3],
  'کلاسیک':       [4, 3, 2, 1, -1, -1, 0, 2, 3, 4],
  'الکترونیک':    [5, 4, 1, 0, -2, 2, 1, 2, 4, 5],
  'هیپ‌هاپ':      [5, 5, 2, 3, -1, -1, 2, -1, 2, 3],
  'کم‌کردن بیس':  [-6, -5, -3, -1, 0, 0, 0, 0, 0, 0],
};
const EQ_DEFAULT = { on: true, gains: Array(10).fill(0), pre: 0, limiter: true };
let eq = Object.assign({}, EQ_DEFAULT, store.get('eq', {}));
if (!Array.isArray(eq.gains) || eq.gains.length !== 10) eq.gains = Array(10).fill(0);
let customPresets = store.get('eqCustom', {});

/* two players so the next track can be preloaded and overlapped (gapless / crossfade) */
const players = [0, 1].map(() => { const el = new Audio(); el.crossOrigin = 'anonymous'; el.preload = 'auto'; return { el, gain: null, url: null }; });
let audio = players[0].el;                      // the active element
const activePlayer = () => players.find(p => p.el === audio);
const idlePlayer = () => players.find(p => p.el !== audio);
let ctx, preamp, filters = [], curveFilters = [], analyser, limiter, master, freq, wave;

/* ReplayGain: per-player gain node (separate from the crossfade gain) */
const rgCache = new Map();
async function rgFor(path) {
  if (!rgCache.has(path)) { try { rgCache.set(path, await invoke('get_replaygain', { path })); } catch { rgCache.set(path, {}); } }
  return rgCache.get(path);
}
function rgLinear(g) {
  const mode = S.rgMode; if (mode === 'off' || !g) return 1;
  const db = mode === 'album' ? (g.album_gain ?? g.track_gain) : (g.track_gain ?? g.album_gain);
  if (db == null) return 1;
  let lin = Math.pow(10, db / 20);
  const peak = mode === 'album' ? (g.album_peak ?? g.track_peak) : (g.track_peak ?? g.album_peak);
  if (peak > 0) lin = Math.min(lin, 1 / peak);       // never clip
  return Math.min(lin, 4);
}
async function applyRG(p, path) {
  const g = S.rgMode === 'off' || /^https?:\/\//i.test(path) ? null : await rgFor(path);
  p.rgPath = path; p.rgLin = rgLinear(g);
  if (p.rg && ctx) p.rg.gain.setTargetAtTime(p.rgLin, ctx.currentTime, 0.01);
}
function reapplyRG() { players.forEach(p => { if (p.rgPath) applyRG(p, p.rgPath); }); }
document.addEventListener('change', e => { if (e.target && e.target.closest && e.target.closest('[data-set="rgMode"]')) setTimeout(reapplyRG, 0); });
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('[data-set="rgMode"] button')) setTimeout(reapplyRG, 0); });

function initAudio() {
  ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' });
  preamp = ctx.createGain();
  players.forEach(p => { p.gain = ctx.createGain(); p.rg = ctx.createGain(); p.rg.gain.value = p.rgLin || 1; ctx.createMediaElementSource(p.el).connect(p.rg); p.rg.connect(p.gain); p.gain.connect(preamp); });
  filters = EQ_FREQS.map((f, i) => {
    const b = ctx.createBiquadFilter();
    b.type = i === 0 ? 'lowshelf' : i === EQ_FREQS.length - 1 ? 'highshelf' : 'peaking';
    b.frequency.value = f;
    b.Q.value = 1.1;
    b.gain.value = 0;
    return b;
  });
  curveFilters = EQ_FREQS.map((f, i) => {            // detached copies, only used to draw the response curve
    const b = ctx.createBiquadFilter();
    b.type = filters[i].type; b.frequency.value = f; b.Q.value = 1.1;
    return b;
  });
  analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0.72;
  analyser.minDecibels = -90;
  analyser.maxDecibels = -12;
  limiter = ctx.createDynamicsCompressor();
  master = ctx.createGain();
  let node = preamp;
  [...filters, analyser, limiter, master].forEach(n => { node.connect(n); node = n; });
  master.connect(ctx.destination);
  freq = new Uint8Array(analyser.frequencyBinCount);
  wave = new Uint8Array(analyser.fftSize);
  applyEQ();
  applyVolume();
}
async function ensureCtx() { if (ctx && ctx.state !== 'running') { try { await ctx.resume(); } catch { /* ignore */ } } }

function applyEQ() {
  if (!ctx) return;
  const t = ctx.currentTime;
  filters.forEach((f, i) => f.gain.setTargetAtTime(eq.on ? eq.gains[i] : 0, t, 0.015));
  preamp.gain.setTargetAtTime(eq.on ? dbToGain(eq.pre) : 1, t, 0.015);
  if (eq.limiter) {
    limiter.threshold.value = -4; limiter.knee.value = 8; limiter.ratio.value = 12;
    limiter.attack.value = 0.003; limiter.release.value = 0.2;
  } else {
    limiter.threshold.value = 0; limiter.knee.value = 0; limiter.ratio.value = 1;
  }
}
let fadeMul = 1;                                   // sleep-timer fade-out multiplier (does not touch the saved volume)
function applyVolume() {
  if (!ctx) return;
  master.gain.setTargetAtTime(st.muted ? 0 : Math.pow(st.vol / 100, 2) * fadeMul, ctx.currentTime, 0.02);
  document.body.classList.toggle('muted', st.muted || st.vol === 0);
  $('#btnMute').textContent = (st.muted || st.vol === 0) ? 'mute' : 'vol';
  updateStatus();
}

let eqSaveTimer = 0;
function persistEQ() { clearTimeout(eqSaveTimer); eqSaveTimer = setTimeout(() => store.set('eq', eq), 250); }
let pickedPreset = '';
function matchPreset() {
  const pk = pickedPreset && (PRESETS[pickedPreset] || customPresets[pickedPreset]);
  if (pk && pk.every((v, i) => v === eq.gains[i])) return pickedPreset;
  const all = Object.assign({}, PRESETS, customPresets);
  for (const [name, g] of Object.entries(all)) if (g.every((v, i) => v === eq.gains[i])) return name;
  return '';
}
const bandEls = {};
function paintBand(key) {
  const el = bandEls[key]; if (!el) return;
  const v = key === 'pre' ? eq.pre : eq.gains[key];
  const pct = (v + 12) / 24 * 100;
  $('.vs-thumb', el).style.bottom = pct + '%';
  const fill = $('.vs-fill', el);
  if (v >= 0) { fill.style.bottom = '50%'; fill.style.height = (v / 24 * 100) + '%'; }
  else { fill.style.bottom = pct + '%'; fill.style.height = (-v / 24 * 100) + '%'; }
  $('.vs-val', el).textContent = (v > 0 ? '+' : '') + (Number.isInteger(v) ? v : v.toFixed(1));
}
function setBand(key, v) {
  v = clamp(v, -12, 12);
  if (key === 'pre') eq.pre = v; else eq.gains[key] = v;
  paintBand(key); applyEQ(); renderPresets(); drawEQCurve(); persistEQ();
}
function buildEQ() {
  const wrap = $('#eqBands');
  wrap.innerHTML = '';
  const defs = [{ key: 'pre', label: 'پری‌امپ' }, ...EQ_FREQS.map((f, i) => ({ key: i, label: EQ_LABELS[i] }))];
  defs.forEach(d => {
    const el = document.createElement('div');
    el.className = 'vs' + (d.key === 'pre' ? ' pre' : '');
    el.innerHTML = `<div class="vs-val">0</div><div class="vs-track"><div class="vs-rail"><div class="vs-zero"></div><div class="vs-fill"></div><div class="vs-thumb"></div></div></div><div class="vs-lab">${d.label}</div>`;
    wrap.appendChild(el);
    bandEls[d.key] = el;
    const track = $('.vs-track', el), rail = $('.vs-rail', el);
    const fromY = y => {
      const r = rail.getBoundingClientRect();
      const ratio = clamp(1 - (y - r.top) / r.height, 0, 1);
      let v = Math.round((ratio * 24 - 12) * 2) / 2;
      if (Math.abs(v) < 0.5) v = 0;
      setBand(d.key, v);
    };
    track.addEventListener('pointerdown', e => { track.setPointerCapture(e.pointerId); fromY(e.clientY); });
    track.addEventListener('pointermove', e => { if (track.hasPointerCapture(e.pointerId)) fromY(e.clientY); });
    el.addEventListener('dblclick', () => setBand(d.key, 0));
    el.addEventListener('wheel', e => {
      e.preventDefault();
      const cur = d.key === 'pre' ? eq.pre : eq.gains[d.key];
      setBand(d.key, cur + (e.deltaY < 0 ? 0.5 : -0.5));
    }, { passive: false });
    paintBand(d.key);
  });
}
function renderPresets() {
  const box = $('#eqPresets');
  const active = matchPreset();
  let html = '';
  for (const name of Object.keys(PRESETS)) html += `<button class="chip${name === active ? ' on' : ''}" data-preset="${esc(name)}">${esc(name)}</button>`;
  for (const name of Object.keys(customPresets)) html += `<button class="chip${name === active ? ' on' : ''}" data-preset="${esc(name)}">★ ${esc(name)}<span class="x" data-del="${esc(name)}">×</span></button>`;
  box.innerHTML = html;
}
function drawEQCurve() {
  const cv = $('#eqCurve');
  const r = cv.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const w = r.width, h = r.height;
  g.clearRect(0, 0, w, h);
  // grid
  g.strokeStyle = cssVar('--line'); g.lineWidth = 1;
  for (const db of [-12, -6, 0, 6, 12]) { const y = h / 2 - db / 15 * (h / 2); g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  for (const f of [100, 1000, 10000]) { const x = Math.log10(f / 20) / 3 * w; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  const N = 180, fr = new Float32Array(N), mag = new Float32Array(N), ph = new Float32Array(N), tot = new Float32Array(N).fill(1);
  for (let i = 0; i < N; i++) fr[i] = 20 * Math.pow(1000, i / (N - 1));
  if (curveFilters.length && eq.on) curveFilters.forEach((f, k) => { f.gain.value = eq.gains[k]; f.getFrequencyResponse(fr, mag, ph); for (let i = 0; i < N; i++) tot[i] *= mag[i]; });
  const pts = [];
  for (let i = 0; i < N; i++) {
    const db = clamp(20 * Math.log10(tot[i] || 1e-6), -15, 15);
    pts.push([i / (N - 1) * w, h / 2 - db / 15 * (h / 2)]);
  }
  g.beginPath(); g.moveTo(0, h / 2); pts.forEach(p => g.lineTo(p[0], p[1])); g.lineTo(w, h / 2); g.closePath();
  g.fillStyle = `rgba(${hex2rgb(st.c1).join(',')},.16)`; g.fill();
  g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]));
  g.strokeStyle = st.c1; g.lineWidth = 2; g.stroke();
}

/* ═════════════════════════ library ═════════════════════════ */
function sortIdx(idx, key) {
  const L = st.lib, loc = (a, b) => COLL.compare(a, b), last = '\uffff';
  const cmp = {
    title: (a, b) => loc(L[a].title, L[b].title),
    artist: (a, b) => loc(L[a].artist || last, L[b].artist || last) || loc(L[a].title, L[b].title),
    album: (a, b) => loc(L[a].album || last, L[b].album || last) || loc(L[a].title, L[b].title),
    duration: (a, b) => L[a].duration - L[b].duration,
  }[key];
  if (cmp) idx.sort(cmp);
  else if (window.ZP && ZP.stats && ZP.stats.sortKeys.includes(key)) idx.sort((a, b) => (ZP.stats.value(b, key) - ZP.stats.value(a, key)) || loc(L[a].title, L[b].title));
  return idx;
}
function getVisible(o) {
  const q = o && o.ignoreSearch ? '' : st.search.trim().toLowerCase();
  let idx;
  if (st.plFilter && window.ZP && ZP.getPlaylistPaths) idx = ZP.getPlaylistPaths(st.plFilter.id).map(p => st.idx.get(p)).filter(i => i != null);
  else idx = st.lib.map((_, i) => i);
  if (st.folderFilter) idx = idx.filter(i => inFolder(st.lib[i].path, st.folderFilter));
  if (q) idx = idx.filter(i => { const t = st.lib[i]; return (t.title + ' ' + t.artist + ' ' + t.album).toLowerCase().includes(q); });
  return sortIdx(idx, st.sort);
}
/* The track list is windowed: only the rows near the viewport exist in the DOM (a library of
   thousands of tracks used to create tens of thousands of nodes). Rows are single-line, so one
   measured height lets two spacers stand in for everything that is not rendered. */
const LIST_BUF = 24;
let listRowH = 0, listVis = [], listRa = 0, listRb = 0, listPaint = 0;
const listCols = () => (document.documentElement.classList.contains('mobile') && S.m_lib !== 'list' ? (+S.m_cols || 3) : 1);
function listRowHTML(i, n) {
  const t = st.lib[i];
  return `<div class="row${i === st.cur ? ' on' : ''}" data-i="${i}"><div class="idx"><span class="n">${String(n + 1).padStart(3, '0')}</span><span class="mk">&gt;</span></div><div class="meta"><div class="t">${esc(t.title)}</div><div class="a">${esc(t.artist || baseName(t.path))}</div></div><div class="d">${t.duration ? fmt(t.duration) : ''}</div></div>`;
}
function listCellHTML(i) {
  const t = st.lib[i];
  return `<div class="row cell${i === st.cur ? ' on' : ''}" data-i="${i}"><div class="cv" data-p="${esc(t.path)}"><i class="eq"><b></b><b></b><b></b><b></b></i></div><div class="cap"><b>${esc(t.title)}</b><small>${esc(t.artist || baseName(t.path))}</small></div></div>`;
}
/* library thumbnails for the cover/grid view: small, cached, loaded only for what is on screen */
const THUMBS = new Map(), thumbWant = new Set(), thumbQ = [];
let thumbBusy = 0;
function applyThumbs() {
  const els = $$('#list .cv'); thumbWant.clear();
  for (const el of els) {
    const p = el.dataset.p;
    if (THUMBS.has(p)) { const u = THUMBS.get(p); if (u && !el.style.backgroundImage) el.style.backgroundImage = `url("${u}")`; }
    else { thumbWant.add(p); const k = thumbQ.indexOf(p); if (k >= 0) thumbQ.splice(k, 1); thumbQ.unshift(p); }
  }
  pumpThumbs();
}
async function makeThumbUrl(path) {
  const buf = await invoke('read_thumb', { path });            // small JPEG made (and cached on disk) by the backend
  return buf && buf.byteLength ? URL.createObjectURL(new Blob([buf], { type: 'image/jpeg' })) : '';
}
/* thumbnail for any path (playlist collages, queue rows): cached in THUMBS, resolves '' when there is no cover */
const thumbPend = new Map();
function thumbGet(path) {
  if (THUMBS.has(path)) return Promise.resolve(THUMBS.get(path));
  if (thumbPend.has(path)) return thumbPend.get(path);
  const pr = makeThumbUrl(path).catch(() => '').then(u => { THUMBS.set(path, u); thumbPend.delete(path); return u; });
  thumbPend.set(path, pr); return pr;
}
async function pumpThumbs() {
  while (thumbBusy < 6 && thumbQ.length) {
    const p = thumbQ.pop();
    if (!thumbWant.has(p) || THUMBS.has(p)) continue;
    thumbBusy++;
    makeThumbUrl(p).catch(() => '').then(u => {
      THUMBS.set(p, u);
      if (THUMBS.size > 600) { const k = THUMBS.keys().next().value, o = THUMBS.get(k); if (o) URL.revokeObjectURL(o); THUMBS.delete(k); }
      thumbBusy--; applyThumbs();
    });
  }
}
function paintWindow(force) {
  const list = $('#list'), total = listVis.length, cols = listCols();
  if (!total) { if (list.innerHTML) list.innerHTML = ''; listRa = listRb = 0; return; }
  const vt = Math.ceil(total / cols);                    // virtual rows (a grid row holds `cols` tracks)
  const H = listRowH || (cols > 1 ? 150 : 28), vh = list.clientHeight || 800;
  const top = Math.min(list.scrollTop, Math.max(0, vt * H - vh));   // the list may have just become shorter (filter): do not trust a stale scrollTop
  const vs = Math.floor(top / H), ve = Math.ceil((top + vh) / H);
  if (!force && listRb > listRa && (listRa === 0 || vs >= listRa + 6) && (listRb >= vt || ve <= listRb - 6)) return;
  const buf = cols > 1 ? 6 : LIST_BUF;
  const a = Math.max(0, vs - buf), b = Math.min(vt, ve + buf);
  let html = `<div class="sp" style="height:${a * H}px"></div>`;
  if (cols > 1) {
    for (let r = a; r < b; r++) {
      html += '<div class="grow">';
      for (let n = r * cols; n < Math.min(total, (r + 1) * cols); n++) html += listCellHTML(listVis[n]);
      html += '</div>';
    }
  } else for (let n = a; n < b; n++) html += listRowHTML(listVis[n], n);
  html += `<div class="sp" style="height:${(vt - b) * H}px"></div>`;
  list.innerHTML = html; listRa = a; listRb = b;
  if (cols > 1) applyThumbs();
  if (force) {                                    // keep the spacers honest: use the real row height
    const r = list.querySelector(cols > 1 ? '.grow' : '.row');
    if (r) { const h = r.getBoundingClientRect().height; if (h > 8 && Math.abs(h - listRowH) > .4) { listRowH = h; paintWindow(true); } }
  }
}
function renderList() {
  const list = $('#list');
  const vis = getVisible();
  listVis = vis;
  paintWindow(true);
  $('#empty').hidden = st.lib.length > 0 || scanning;
  $('#cntTracks').textContent = st.lib.length ? fa(st.lib.length) : '';
  $('#cntFolders').textContent = folders.length + files.length ? fa(folders.length + (files.length ? 1 : 0)) : '';
  const chip = $('#filterChip');
  if (st.plFilter) { chip.hidden = false; chip.innerHTML = `<span>${esc(T('پلی‌لیست «{name}» — {n} آهنگ', { name: st.plFilter.name, n: fa(vis.length) }))}</span><button data-clear>×</button>`; }
  else if (st.folderFilter) { chip.hidden = false; chip.innerHTML = `<svg class="i" style="width:16px;height:16px"><use href="#i-folder"/></svg><span>${esc(T('فقط «{name}» — {n} آهنگ', { name: baseName(st.folderFilter), n: fa(vis.length) }))}</span><button data-clear>×</button>`; }
  else chip.hidden = true;
}
function updateActiveRow(scroll) {
  const list = $('#list');
  $$('#list .row.on').forEach(r => r.classList.remove('on'));
  let row = $(`#list .row[data-i="${st.cur}"]`);
  if (!row && scroll && listRowH) {          // current track is outside the rendered window: jump there
    const n = Math.floor(listVis.indexOf(st.cur) / listCols());
    if (n >= 0) { list.scrollTop = Math.max(0, n * listRowH - list.clientHeight / 2 + listRowH / 2); paintWindow(true); row = $(`#list .row[data-i="${st.cur}"]`); scroll = false; }
  }
  if (row) { row.classList.add('on'); if (scroll) row.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
}
(() => {
  const l = $('#list'); if (!l) return;
  l.addEventListener('scroll', () => { if (listPaint) return; listPaint = requestAnimationFrame(() => { listPaint = 0; paintWindow(false); }); }, { passive: true });
  if (window.ResizeObserver) new ResizeObserver(() => paintWindow(false)).observe(l);
})();
/* immediate sub-folders of a root that hold tracks (deeper levels are counted in their top-level sub-folder) */
function subFoldersOf(root) {
  const rs = root.split(/[\\/]+/).filter(Boolean).length, sep = root.includes('\\') ? '\\' : '/';
  const base = root.replace(/[\\/]+$/, '');
  const m = new Map();
  for (const t of st.lib) {
    if (!inFolder(t.path, root)) continue;
    const segs = t.path.split(/[\\/]+/).filter(Boolean);
    if (segs.length <= rs + 1) continue;
    const name = segs[rs];
    m.set(name, (m.get(name) || 0) + 1);
  }
  return [...m].sort((a, b) => COLL.compare(a[0], b[0])).map(([name, n]) => ({ name, n, path: base + sep + name }));
}
function renderFolders() {
  const box = $('#folderList');
  let html = '';
  folders.forEach((f, k) => {
    const n = st.lib.filter(t => inFolder(t.path, f)).length;
    if (IS_ANDROID && !n && st.lib.length) return;   // phone: the whole storage is searched, so folders without any song are just noise
    html += `<div class="folder-item${st.folderFilter === f ? ' on' : ''}" data-folder="${k}"><div class="fi"><svg class="i"><use href="#i-folder"/></svg></div><div class="fm"><div class="fn">${esc(baseName(f))}</div><div class="fp">${esc(f)}</div></div><div class="fc">${esc(T('{n} آهنگ', { n: fa(n) }))}</div><button class="rm" data-rm="${k}" title="حذف از برنامه"><svg class="i"><use href="#i-trash"/></svg></button></div>`;
    subFoldersOf(f).forEach(sf => {
      html += `<div class="folder-item sub${st.folderFilter === sf.path ? ' on' : ''}" data-subf="${esc(sf.path)}"><div class="fi"><svg class="i"><use href="#i-folder"/></svg></div><div class="fm"><div class="fn" data-no-i18n>${esc(sf.name)}</div></div><div class="fc">${esc(T('{n} آهنگ', { n: fa(sf.n) }))}</div></div>`;
    });
  });
  if (files.length) html += `<div class="folder-item" data-files="1"><div class="fi"><svg class="i"><use href="#i-file-add"/></svg></div><div class="fm"><div class="fn">فایل‌های جداگانه</div><div class="fp">${esc(T('{n} فایل', { n: fa(files.length) }))}</div></div><button class="rm" data-rmfiles="1" title="حذف همه"><svg class="i"><use href="#i-trash"/></svg></button></div>`;
  if (!html) html = '<p class="hint">هنوز پوشه‌ای اضافه نکردی.</p>';
  box.innerHTML = html;
}

let scanning = false;
function setScanning(v) { scanning = v; $('#scanning').classList.toggle('live', v && st.lib.length > 0); $('#scanning').hidden = !v; $('#empty').hidden = st.lib.length > 0 || v; }
let scanBusy = false, scanAgain = false, scanDone = Promise.resolve();
listen('zp-scan', e => { const el = $('#scanning'); if (el && !el.hidden && e.payload) el.dataset.p = ' ' + fa(e.payload.done) + ' / ' + fa(e.payload.total); });
/* tracks stream in while a scan runs (big Android libraries take a while): show them as they are found */
let scanLive = false, liveBuf = [], liveT = 0;
function flushLive() {
  liveT = 0;
  const add = liveBuf.splice(0).filter(t => t && t.path && !excluded.has(t.path) && !st.idx.has(t.path));
  if (!add.length) return;
  swapLib(st.lib.concat(add)); afterLibChange();
  $('#empty').hidden = true;
}
listen('zp-scan-log', e => { try { if (window.ZoroNative && ZoroNative.diagLog) ZoroNative.diagLog(String(e.payload)); } catch (_) {} });
let lastScanEvt = 0;
listen('zp-scan-batch', e => {
  lastScanEvt = Date.now();
  if (!scanLive || !Array.isArray(e.payload)) return;
  liveBuf.push(...e.payload);
  if (!liveT) liveT = setTimeout(flushLive, 450);        // coalesce: one list update per ~half second, not per batch
});
const opened = [];                                  // files opened from Explorer / "Open with" (this session only)
const allPaths = () => [...folders, ...files, ...opened];
/* Android: the file list comes from MediaStore (already indexed by the system), so no storage walk is needed.
   Returns null when that is not possible; the caller then walks the folders. */
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function scanFast(paths) {
  try {
    if (!IS_ANDROID || !window.ZoroNative || !ZoroNative.mediaStoreDump) return null;
    ZoroNative.mediaStoreDump();
    let r = '';
    for (let i = 0; i < 400 && !(r = ZoroNative.mediaStoreState()); i++) await sleep(50);
    const m = /^ok:(\d+):(.+)$/.exec(r);
    if (!m || !+m[1]) return null;
    const res = await invoke('scan_listed', { file: m[2], paths });
    return res && res.length ? res : null;                  // an empty answer may just mean "not indexed yet": walk instead
  } catch (e) { console.warn('mediastore scan', e); return null; }
}
// no permission to read the audio yet (first run): scanning would find nothing, the permission flow rescans once it is granted
function noAudioAccess() {
  try { return IS_ANDROID && !!ZoroNative.audioPermission && !ZoroNative.audioPermission() && !(ZoroNative.hasAllFilesAccess && ZoroNative.hasAllFilesAccess()); } catch { return false; }
}
const WALK_EVERY = 12 * 3600e3;                             // files MediaStore does not know (.nomedia, not indexed yet) are found by a full walk now and then
let extraTracks = () => [];                       // link tracks (links.js) are merged into every scan
async function rescan(opt = {}) {
  const paths = allPaths();
  syncWatch();
  if (!paths.length) { if (window.ZoroNative && ZoroNative.diagLog) ZoroNative.diagLog('rescan: no paths -> clear'); swapLib(extraTracks().filter(t => !excluded.has(t.path))); afterLibChange(); return; }
  if (scanBusy) { scanAgain = true; return scanDone; }      // wait for the scan that is already running
  scanBusy = true;
  let finish; scanDone = new Promise(r => { finish = r; });
  if (!opt.quiet) setScanning(true);
  scanLive = !opt.quiet || !st.lib.length || store.get('scanOk', true) === false;   // a scan that never finished: show its progress again
  store.set('scanOk', false); lastScanEvt = Date.now();
  try {
    const before = new Set(st.lib.map(t => t.path));
    let raw = null;
    if (noAudioAccess()) raw = [];
    else if (!opt.full) raw = await scanFast(paths);
    if (!raw) { raw = await invoke('scan_paths', { paths }); store.set('lastWalk', Date.now()); }
    else if (IS_ANDROID && Date.now() - store.get('lastWalk', 0) > WALK_EVERY) setTimeout(() => rescan({ quiet: true, full: true }), 8000);
    const tracks = raw.concat(extraTracks()).filter(t => !excluded.has(t.path));
    const added = tracks.filter(t => !before.has(t.path)).length;
    const gone = before.size - (tracks.length - added);
    store.set('scanOk', true);
    const sig = l => l.map(t => `${t.path}|${t.title}|${t.artist}|${t.album}|${Math.round(t.duration)}`).join('\n');
    const dlog = m => { try { if (window.ZoroNative && ZoroNative.diagLog) ZoroNative.diagLog('rescan: ' + m); } catch (_) {} };
    if (opt.quiet && sig(tracks) === sig(st.lib)) { /* nothing changed */ }
    else if (opt.quiet && !tracks.length && st.lib.length) {
      // a background rescan that finds nothing while we have tracks is a storage hiccup (Android re-mounts/renames
      // right after a tag edit): keep the list instead of wiping it and losing the current track
      dlog('empty result ignored (had ' + st.lib.length + ')');
    }
    else { dlog('swap ' + st.lib.length + ' -> ' + tracks.length + (opt.quiet ? ' quiet' : '')); swapLib(tracks); afterLibChange(); }
    if (opt.notify) {
      if (added) toast(T('{n} آهنگ جدید پیدا شد', { n: fa(added) }));
      else if (gone > 0) toast(T('{n} آهنگ از پوشه‌ها حذف شده بود', { n: fa(gone) }));
    }
  } catch (e) {
    console.error(e); toast(T('خطا در اسکن آهنگ‌ها: {e}', { e }));
  } finally {
    scanLive = false; clearTimeout(liveT); liveT = 0; liveBuf = [];
    scanBusy = false; if (!opt.quiet) setScanning(false); finish();
    if (scanAgain) { scanAgain = false; rescan({ quiet: true }); }
  }
}
// back from the background: if a scan seems stuck (no sign of life for a while), start it again; what was read is already cached
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !scanBusy || Date.now() - lastScanEvt < 90000) return;
  scanBusy = false; scanAgain = false; rescan({ quiet: true });
});
// Android has no folder watcher: when the app comes back to the front, look for new / removed files (a MediaStore re-scan costs a few ms)
let lastFgScan = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !IS_ANDROID || scanBusy || !st.lib.length || Date.now() - lastFgScan < 8000) return;
  lastFgScan = Date.now();
  rescan({ quiet: true, notify: true });
});
let watchKey = null;
function syncWatch() {
  const list = S.watch ? [...folders] : [];
  const k = JSON.stringify(list);
  if (k === watchKey) return;
  watchKey = k;
  invoke('watch_folders', { paths: list }).catch(e => console.error(e));
}
let fsTimer = 0;
listen('zp-fs-changed', () => { clearTimeout(fsTimer); fsTimer = setTimeout(() => rescan({ quiet: true, notify: true }), 600); });
function swapLib(newLib) {
  const old = st.lib, pathOf = i => (old[i] ? old[i].path : null);
  const curPath = pathOf(st.cur), orderPaths = st.order.map(pathOf), basePaths = st.base.map(pathOf);
  st.lib = newLib;
  st.idx = new Map(newLib.map((t, i) => [t.path, i]));
  const m = p => (p == null ? null : st.idx.get(p));
  st.cur = m(curPath) != null ? m(curPath) : -1;
  st.order = orderPaths.map(m).filter(i => i != null);
  st.base = basePaths.map(m).filter(i => i != null);
  st.pos = st.cur >= 0 ? st.order.indexOf(st.cur) : -1;
}
function afterLibChange() {
  if (!st.order.length && st.cur >= 0) rebuildOrder(st.cur);
  renderList(); renderFolders(); updateStatus();
  document.dispatchEvent(new CustomEvent('zp:lib'));
}
const IS_ANDROID = document.documentElement.classList.contains('android');
/* Android has no folder picker: scan the device's standard media folders (needs the audio permission) */
async function addDeviceMusic(quiet) {
  const roots = (await invoke('device_music_roots').catch(() => [])) || [];
  if (!roots.length) { if (!quiet) toast(T('پوشهٔ آهنگی روی گوشی پیدا نشد')); return 0; }
  if (!quiet) toast(T('در حال اسکن آهنگ‌ها…'));
  let added = false;
  roots.forEach(r => { if (!folders.some(f => normPath(f) === normPath(r))) { folders.push(r); added = true; } });
  if (added) store.set('folders', folders);
  await rescan({ quiet: !!quiet && st.lib.length > 0 });
  if (!quiet) toast(st.lib.length ? T('{n} آهنگ پیدا شد', { n: fa(st.lib.length) }) : T('آهنگی پیدا نشد؛ اجازهٔ دسترسی به آهنگ‌ها رو توی تنظیمات گوشی بده'));
  return st.lib.length;
}
async function addFolder() {
  if (IS_ANDROID) { await addDeviceMusic(false); return; }
  const p = await invoke('pick_folder');
  if (!p) return;
  if (!folders.some(f => normPath(f) === normPath(p))) { folders.push(p); store.set('folders', folders); }
  await rescan();
  const n = st.lib.filter(t => inFolder(t.path, p)).length;
  toast(n ? T('{n} آهنگ از «{name}» اضافه شد', { n: fa(n), name: baseName(p) }) : T('توی این پوشه آهنگ قابل‌پخشی پیدا نشد'));
}
async function addFiles() {
  const arr = await invoke('pick_files');
  if (!arr || !arr.length) return;
  arr.forEach(f => { if (!files.includes(f)) files.push(f); });
  store.set('files', files);
  await rescan();
  toast(T('{n} فایل اضافه شد', { n: fa(arr.length) }));
}
const AUDIO_RE = /\.(mp3|flac|wav|ogg|oga|opus|m4a|aac|weba|webm|wma|ape|wv|aif|aiff|aifc|caf|mka|mpc|tta)$/i;
/* double-click in Explorer / "Open with": play the file(s) right away */
let openBuf = [], openT = 0;
function queueOpen(paths) {
  openBuf.push(...paths); clearTimeout(openT);
  openT = setTimeout(() => { const p = openBuf; openBuf = []; openFromOS(p); }, 300);   // Explorer may start one process per selected file
}
async function openFromOS(paths) {
  const kinds = await invoke('path_kinds', { paths });
  const list = [], seen = new Set();
  kinds.forEach(k => { const n = normPath(k.path); if (!k.is_dir && AUDIO_RE.test(k.path) && !seen.has(n)) { seen.add(n); list.push(k.path); } });
  if (!list.length) { toast(T('این فایل قابل‌پخش نیست')); return; }
  if (list.some(p => excluded.delete(p))) store.set('excluded', [...excluded]);
  const find = p => st.lib.findIndex(t => normPath(t.path) === normPath(p));
  if (list.some(p => find(p) < 0)) {
    list.forEach(p => { if (find(p) < 0 && !opened.some(o => normPath(o) === normPath(p))) opened.push(p); });
    await rescan({ quiet: true });
    for (let n = 0; n < 40 && list.some(p => find(p) < 0); n++) await new Promise(r => setTimeout(r, 250));   // a scan may already be running
  }
  const idxs = list.map(find).filter(i => i >= 0);
  if (!idxs.length) { toast(T('این فایل قابل‌پخش نیست')); return; }
  await playFrom(idxs[0], idxs);
}
listen('zp-open', e => { if (Array.isArray(e.payload)) queueOpen(e.payload); });
async function addPaths(paths) {
  if (!paths.length) return;
  const kinds = await invoke('path_kinds', { paths });
  let added = 0;
  kinds.forEach(k => {
    if (k.is_dir) { if (!folders.some(f => normPath(f) === normPath(k.path))) { folders.push(k.path); added++; } }
    else if (AUDIO_RE.test(k.path) && !files.includes(k.path)) { files.push(k.path); added++; }
  });
  store.set('folders', folders); store.set('files', files);
  if (!added) { toast(T('چیز جدیدی برای اضافه‌کردن پیدا نشد')); return; }
  await rescan();
  toast(T('اضافه شد ✓'));
}

/* ═════════════════════════ queue / playback ═════════════════════════ */
function rebuildOrder(startIdx, base) {
  if (base) st.base = base.slice();
  let list = st.base.length ? st.base.slice() : getVisible();
  if (startIdx >= 0 && !list.includes(startIdx)) { list = st.lib.map((_, i) => i); st.base = list.slice(); }
  if (st.shuffle) {
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    if (startIdx >= 0) { const k = list.indexOf(startIdx); if (k > 0) [list[0], list[k]] = [list[k], list[0]]; }
  }
  st.order = list;
  st.pos = startIdx >= 0 ? list.indexOf(startIdx) : -1;
}
function nextIndex(auto) {
  if (!st.order.length) return -1;
  let p = st.pos + 1;
  if (p >= st.order.length) {
    if (st.repeat === 'all' || !auto) { rebuildOrder(-1); p = 0; } else return -1;
  }
  return st.order[p];
}
function prevIndex() {
  if (!st.order.length) return -1;
  let p = st.pos - 1;
  if (p < 0) p = st.order.length - 1;
  return st.order[p];
}
const curDur = () => (isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (st.lib[st.cur] ? st.lib[st.cur].duration : 0));
const MIME = { mp3: 'audio/mpeg', flac: 'audio/flac', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac', weba: 'audio/webm', webm: 'audio/webm' };
const isRiff = b => { const u = new Uint8Array(b, 0, Math.min(4, b.byteLength)); return u.length === 4 && u[0] === 82 && u[1] === 73 && u[2] === 70 && u[3] === 70; };
/* Streaming: plain files are played straight from disk through Tauri's asset protocol (range requests),
   so the whole file never sits in WebView memory. Formats that need decoding fall back to the Blob path. */
const toSrc = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.convertFileSrc;
// unique URL per load: WebView2 must never serve cached byte ranges of an older version of the file
let srcSeq = Date.now();
async function streamSrc(path) {
  if (!toSrc || /^https?:\/\//i.test(path)) return null;
  try { return (await invoke('prepare_stream', { path })) ? toSrc(path) + '?v=' + (++srcSeq) : null; } catch { return null; }
}
const mimeFor = p => MIME[(p.split('.').pop() || '').toLowerCase()] || 'audio/mpeg';

/* a track that lives on a music platform: Spotify plays through the connected account, the rest open in the browser/app */
async function playPlatform(t, autoplay) {
  document.body.classList.remove('loading');
  if (!autoplay) return;
  const tok = st.loadToken;
  try { audio.pause(); } catch {}
  if (window.ZP.playEmbed && (t.kind === 'youtube' || t.kind === 'soundcloud')) { document.body.classList.add('loading'); const ok = await window.ZP.playEmbed(t, true); document.body.classList.remove('loading'); if (ok) return; }
  if (t.kind === 'spotify' && window.ZP.spPlay) { const m = /track\/([A-Za-z0-9]+)/.exec(t.path); if (m && await window.ZP.spPlay('spotify:track:' + m[1])) return; }
  openExternal(t.path);
  toast(T('این لینک توی برنامهٔ خودش باز شد'));
}
function openExternal(url) {
  const N = window.ZoroNative;
  if (N && N.openLink) N.openLink(url); else invoke('open_url', { url }).catch(() => window.open(url, '_blank'));
}
async function playIndex(i, o = {}) {
  const { autoplay = true, startAt = 0, rebuild = false, base = null } = o;
  if (i < 0 || i >= st.lib.length) return;
  if (audio._emb && window.ZP.embedStop) window.ZP.embedStop();
  if (rebuild || st.order.indexOf(i) < 0) rebuildOrder(i, base || undefined);
  st.cur = i; st.pos = st.order.indexOf(i);
  resetFade(); clearPre();
  const token = ++st.loadToken;
  if (st.metaFn) { audio.removeEventListener('loadedmetadata', st.metaFn); st.metaFn = null; }   // a pending resume-seek must not hit the next track
  const t = st.lib[i];
  setNowPlaying(t);
  updateActiveRow(true);
  if (t.remote && t.kind !== 'direct') { loadCover(t, token); return playPlatform(t, autoplay); }
  loadCover(t, token);
  document.body.classList.add('loading');
  let stream = false;
  try {
    let url = (o.decoded || o.noStream) ? null : await streamSrc(t.path);
    if (token !== st.loadToken) return;
    stream = !!url;
    if (!url) {
      const buf = t.remote ? await invoke('link_fetch', { url: t.path }) : await invoke(o.decoded ? 'decode_audio' : 'read_audio', { path: t.path });
      if (token !== st.loadToken) return;
      url = URL.createObjectURL(new Blob([buf], { type: isRiff(buf) ? 'audio/wav' : mimeFor(t.path) }));
    }
    const old = st.blobUrl; st.blobUrl = stream ? null : url;
    activePlayer().url = stream ? null : url; pre.bad = -1;
    applyRG(activePlayer(), t.path);
    audio.src = url;
    if (old) URL.revokeObjectURL(old);
    audio.playbackRate = +$('#speed').value || 1;
    if (startAt > 0) {
      const fn = () => { st.metaFn = null; if (token === st.loadToken) audio.currentTime = startAt; };
      st.metaFn = fn; audio.addEventListener('loadedmetadata', fn, { once: true });
    }
    updateSeek(true);
    if (autoplay) { await ensureCtx(); await audio.play(); }
    st.failStreak = 0;
  } catch (e) {
    if (token !== st.loadToken || (e && e.name === 'AbortError')) return;
    console.error('play', e);
    if (stream && !o.noStream && e && e.name === 'NotSupportedError') { o.noStream = true; document.body.classList.remove('loading'); return playIndex(i, o); }   // stream refused: read the file instead
    if (!o.decoded && e && e.name === 'NotSupportedError') { o.decoded = true; document.body.classList.remove('loading'); return playIndex(i, o); }   // WebView refused it: decode in Rust
    if (String(e).includes('FFMPEG_MISSING')) { toast(T('برای پخش این فرمت (WMA / APE / WavPack…) فایل ffmpeg.exe لازمه؛ کنار برنامه بذارش.')); st.failStreak = 9; return; }
    toast(T('پخش این آهنگ ممکن نشد: {name}', { name: baseName(t.path) }));
    if (autoplay && ++st.failStreak < 5) { const n = nextIndex(true); if (n >= 0 && n !== i) setTimeout(() => { if (token === st.loadToken) playIndex(n); }, 500); }
  } finally {
    if (token === st.loadToken) document.body.classList.remove('loading');
  }
}
function next() { const n = nextIndex(false); if (n >= 0) playIndex(n); }
function prev() {
  if (audio.currentTime > 3) { audio.currentTime = 0; return; }
  const n = prevIndex(); if (n >= 0) playIndex(n);
}
async function togglePlay() {
  if (st.cur < 0) {
    if (!st.lib.length) { toast(T('اول یه پوشه آهنگ اضافه کن')); return; }
    const vis = getVisible();
    const start = st.shuffle ? vis[Math.floor(Math.random() * vis.length)] : vis[0];
    await playIndex(start, { rebuild: true, base: vis });
    return;
  }
  await ensureCtx();
  if (audio.paused) {
    if (!audio.src) await playIndex(st.cur);
    else { try { await audio.play(); } catch { /* ignore */ } }
  } else { finishFade(); audio.pause(); }
}
function seekRatio(r) { const d = curDur(); if (d) { audio.currentTime = clamp(r, 0, 1) * d; updateSeek(true); } }

function handleEnded() {
  if (window.ZP && ZP.sleep && ZP.sleep.consumeEnd && ZP.sleep.consumeEnd()) return;
  if (st.repeat === 'one') { audio.currentTime = 0; audio.play().catch(() => {}); return; }
  const n = nextIndex(true);
  if (n >= 0) playIndex(n);
  else { setPlaying(false); audio.currentTime = 0; updateSeek(true); }
}

/* ═════════════ gapless / crossfade ═════════════
   The next track is read into the idle <audio> while the current one plays; when the
   current one is about to end (or `xfade` seconds before it) the idle one is started and
   the two are mixed with equal-power gain curves. */
const pre = { idx: -1, player: null, ready: false, token: 0, bad: -1 };
const xf = { active: false, timer: 0 };
function releasePlayer(pl) {
  if (!pl || pl.el === audio) return;
  try { pl.el.pause(); } catch { /* ignore */ }
  pl.el.removeAttribute('src'); pl.el.load();
  if (pl.url) { URL.revokeObjectURL(pl.url); pl.url = null; }
}
function clearPre() {
  pre.token++;
  if (pre.player) releasePlayer(pre.player);
  pre.idx = -1; pre.player = null; pre.ready = false;
}
function finishFade() {
  if (xf.active) { clearTimeout(xf.timer); xf.active = false; releasePlayer(idlePlayer()); }
  if (ctx) { const now = ctx.currentTime; players.forEach(p => { p.gain.gain.cancelScheduledValues(now); p.gain.gain.setValueAtTime(p === activePlayer() ? 1 : 0, now); }); }
}
const resetFade = finishFade;
function peekNext() {
  if (st.repeat === 'one' || st.cur < 0 || !st.order.length) return -1;
  const p = st.pos + 1;
  if (p < st.order.length) return st.order[p];
  return st.repeat === 'all' && !st.shuffle ? st.order[0] : -1;
}
async function preloadNext() {
  if (audio._emb) return;
  const i = peekNext();
  if (i < 0 || i === st.cur || xf.active || pre.idx === i || pre.bad === i) return;
  clearPre();
  const pl = idlePlayer(), my = pre.token;
  pre.idx = i; pre.player = pl; pre.ready = false;
  try {
    const t = st.lib[i];
    if (t.remote && t.kind !== 'direct') { pre.bad = i; clearPre(); return; }
    let url = await streamSrc(t.path), blob = false;
    if (my !== pre.token) return;
    if (!url) {
      const buf = t.remote ? await invoke('link_fetch', { url: t.path }) : await invoke('read_audio', { path: t.path });
      if (my !== pre.token) return;
      url = URL.createObjectURL(new Blob([buf], { type: isRiff(buf) ? 'audio/wav' : mimeFor(t.path) })); blob = true;
    }
    applyRG(pl, t.path); pl.url = blob ? url : null; pl.el.src = url; pl.el.playbackRate = audio.playbackRate;
    if (ctx) pl.gain.gain.setValueAtTime(0, ctx.currentTime);
    await new Promise((res, rej) => {
      const ok = () => { pl.el.removeEventListener('error', bad); res(); };
      const bad = () => { pl.el.removeEventListener('canplay', ok); rej(new Error('preload')); };
      pl.el.addEventListener('canplay', ok, { once: true });
      pl.el.addEventListener('error', bad, { once: true });
      pl.el.load();
    });
    if (my !== pre.token) return;
    pre.ready = true;
  } catch (e) {
    if (my !== pre.token) return;
    pre.bad = i; clearPre();                       // fall back to the normal load-on-end path
  }
}
function transition(xs) {
  const i = pre.idx, pl = pre.player, oldPl = activePlayer();
  if (nextIndex(true) !== i) { clearPre(); return; }          // queue changed meanwhile
  st.cur = i; st.pos = st.order.indexOf(i);
  const token = ++st.loadToken, t = st.lib[i];
  const now = ctx.currentTime;
  [pl, oldPl].forEach(p => p.gain.gain.cancelScheduledValues(now));
  if (xs > 0) {
    const N = 64, up = new Float32Array(N), down = new Float32Array(N);
    for (let k = 0; k < N; k++) { up[k] = Math.sin(k / (N - 1) * Math.PI / 2); down[k] = Math.cos(k / (N - 1) * Math.PI / 2); }
    pl.gain.gain.setValueCurveAtTime(up, now, xs);
    oldPl.gain.gain.setValueCurveAtTime(down, now, xs);
  } else pl.gain.gain.setValueAtTime(1, now);
  audio = pl.el; st.blobUrl = pl.url; pre.bad = -1;
  pre.idx = -1; pre.player = null; pre.ready = false;
  xf.active = true;
  xf.timer = setTimeout(() => { xf.active = false; releasePlayer(oldPl); if (ctx) { oldPl.gain.gain.cancelScheduledValues(0); oldPl.gain.gain.value = 0; pl.gain.gain.cancelScheduledValues(0); pl.gain.gain.value = 1; } }, (xs > 0 ? xs : 0.4) * 1000 + 250);
  pl.el.play().catch(() => {});
  st.failStreak = 0;
  setNowPlaying(t); updateActiveRow(true); loadCover(t, token); updateSeek(true);
}
function xfTick() {
  if (!ctx || audio.paused || st.cur < 0 || xf.active) return;
  const xs0 = +S.xfade || 0;
  if (!S.gapless && xs0 <= 0) { if (pre.idx >= 0) clearPre(); return; }
  const dur = curDur(); if (!(dur > 0)) return;
  if (window.ZP && ZP.sleep && ZP.sleep.endPending) { if (pre.idx >= 0) clearPre(); return; }   // sleep timer "end of track": no gapless hand-over, let it end
  if (audio.currentTime > 1.5) preloadNext();
  if (!pre.ready || pre.idx !== peekNext()) return;
  const xs = Math.min(xs0, dur / 3), rem = (dur - audio.currentTime) / (audio.playbackRate || 1);
  if (rem <= (xs > 0 ? xs : 0.05)) transition(xs);
}
setInterval(xfTick, 40);

const playFrom = (i, base) => playIndex(i, { rebuild: true, base });

/* "play next" / "add to queue": the queue (st.order) never holds the same track twice */
function queueInsert(i, mode, quiet) {
  if (i < 0 || i >= st.lib.length) return;
  if (st.cur < 0 || !st.order.length) { playFrom(i, [i]); return; }
  if (i === st.cur) { if (!quiet) toast(T('همین آهنگ در حال پخشه')); return; }
  const k = st.order.indexOf(i);
  if (k >= 0) { st.order.splice(k, 1); if (k < st.pos) st.pos--; }
  st.order.splice(mode === 'next' ? st.pos + 1 : st.order.length, 0, i);
  if (!quiet) toast(mode === 'next' ? 'بعد از آهنگ فعلی پخش می‌شه' : 'به انتهای صف اضافه شد');
}

function stopAndClear() {
  st.loadToken++;
  finishFade(); clearPre();
  audio.pause(); audio.removeAttribute('src'); audio.load();
  if (st.blobUrl) { URL.revokeObjectURL(st.blobUrl); st.blobUrl = null; }
  st.cur = -1; st.pos = -1;
  $('#npTitle').textContent = T('آمادهٔ پخش');
  $('#npArtist').textContent = T('یه پوشه اضافه کن و از آهنگ‌هات لذت ببر');
  $('#npAlbum').textContent = '';
  document.title = 'Zoro Player';
  trayTip(null);
  const im = $('#coverImg'); im.hidden = true; im.removeAttribute('src');
  if (st.coverUrl) { URL.revokeObjectURL(st.coverUrl); st.coverUrl = null; }
  st.thumb = null; $('#ascii').textContent = '';
  document.body.classList.remove('loading');
  applyTheme(); updateSeek(true); setPlaying(false); updateStatus(); queueWidgetPush();
}

/* "remove from app": remembered in `excluded`, so rescans do not bring the track back */
async function removeFromLibrary(paths) {
  const set = new Set(paths);
  if (!set.size) return;
  paths.forEach(p => excluded.add(p));
  store.set('excluded', [...excluded]);
  const curPath = st.lib[st.cur] && st.lib[st.cur].path, curGone = !!curPath && set.has(curPath);
  const wasPlaying = !audio.paused;
  let nextPath = null;
  if (curGone) for (let k = st.pos + 1; k < st.order.length; k++) { const p = st.lib[st.order[k]].path; if (!set.has(p)) { nextPath = p; break; } }
  swapLib(st.lib.filter(t => !set.has(t.path)));
  if (curGone) { if (nextPath && st.idx.has(nextPath)) await playIndex(st.idx.get(nextPath), { autoplay: wasPlaying }); else stopAndClear(); }
  afterLibChange();
}
async function restoreExcluded() {
  excluded.clear(); store.set('excluded', []);
  await rescan();
}

/* a track's file/tags changed on disk: patch it in place (the path may have changed too) */
function updateTrack(oldPath, t) {
  const i = st.idx.get(oldPath);
  if (i == null) return;
  st.lib[i] = t; st.idx.delete(oldPath); st.idx.set(t.path, i);
  if (oldPath !== t.path) {
    files = files.map(f => (f === oldPath ? t.path : f)); store.set('files', files);
    if (excluded.has(oldPath)) { excluded.delete(oldPath); excluded.add(t.path); store.set('excluded', [...excluded]); }
    const last = store.get('last', null);
    if (last && last.path === oldPath) store.set('last', Object.assign({}, last, { path: t.path }));
  }
  if (i === st.cur) { setNowPlaying(t); queueWidgetPush(); }
  renderList(); renderFolders(); updateStatus();
  document.dispatchEvent(new CustomEvent('zp:lib'));
}
/* Drops our hold on a file that is about to be rewritten / renamed (tag editor). Returns a function
   that resumes playback of the (possibly renamed) track at the same position. */
function releaseFile(path) {
  clearPre();                                                  // a preloaded stream of that file would keep it open too
  const cur = st.lib[st.cur];
  if (!cur || cur.path !== path || !audio.src) return () => {};
  const pos = audio.currentTime || 0, playing = !audio.paused, idx = st.cur;
  finishFade();
  audio.pause(); audio.removeAttribute('src'); audio.load();
  return () => { if (st.cur === idx) playIndex(idx, { startAt: pos, autoplay: playing }); };
}
function reloadCover() { const t = st.lib[st.cur]; if (t) loadCover(t, st.loadToken); }

/* tmux-style status line */
function updateStatus() {
  const mode = st.cur < 0 ? 'STOP' : (audio.paused ? 'PAUSE' : 'PLAY');
  const t = st.lib[st.cur];
  const clock = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  $('#stMode').textContent = mode;
  $('#stInfo').textContent = `shuf:${st.shuffle ? 'on' : 'off'}  rep:${st.repeat}  eq:${eq.on ? 'on' : 'off'}  vol:${st.muted ? 'mute' : Math.round(st.vol) + '%'}  x${$('#speed').value}`;
  $('#stTrack').textContent = t ? ((t.artist ? t.artist + ' - ' : '') + t.title) : '';
  $('#stRight').textContent = `${st.lib.length} tracks | ${folders.length + (files.length ? 1 : 0)} src | ${clock}`;
}

/* now-playing UI + cover */
function setNowPlaying(t) {
  $('#npTitle').textContent = t.title;
  $('#npArtist').textContent = t.artist || T('هنرمند نامشخص');
  $('#npAlbum').textContent = t.album || '';
  document.title = (t.artist ? t.artist + ' — ' : '') + t.title;
  trayTip(t);
  updateStatus();
  document.dispatchEvent(new CustomEvent('zp:track'));
}
function sniffImage(buf) {
  const b = new Uint8Array(buf.slice ? buf.slice(0, 12) : buf);
  if (b[0] === 0x89 && b[1] === 0x50) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b[0] === 0x52 && b[1] === 0x49) return 'image/webp';
  if (b[0] === 0x47 && b[1] === 0x49) return 'image/gif';
  if (b[0] === 0x42 && b[1] === 0x4d) return 'image/bmp';
  return 'image/jpeg';
}
function extractPalette(img) {
  /* hue histogram over the *coloured* pixels only: a white/grey background (or a slightly tinted white) must never decide the accent */
  const N = 48, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, N, N);
  const d = g.getImageData(0, 0, N, N).data, BINS = 24;
  const w = new Array(BINS).fill(0), sr = new Array(BINS).fill(0), sg = new Array(BINS).fill(0), sb = new Array(BINS).fill(0);
  let chroma = 0, lum = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    const r = d[i], gg = d[i + 1], b = d[i + 2], [h, s, l] = rgb2hsl(r, gg, b);
    n++; lum += l;
    if (s < .22 || l < .14 || l > .9) continue;
    const wt = s * (1 - Math.abs(2 * l - 1) * .6), k = Math.min(BINS - 1, Math.floor(h * BINS));
    w[k] += wt; sr[k] += r * wt; sg[k] += gg * wt; sb[k] += b * wt; chroma += wt;
  }
  if (!n) return null;
  if (chroma / n < .025) {                       // (almost) greyscale cover: stay neutral instead of inventing a colour
    const l = clamp(lum / n, .62, .82);
    return { c1: rgb2hex(...hsl2rgb(0, 0, l)), c2: rgb2hex(...hsl2rgb(0, 0, clamp(l - .2, .35, .7))) };
  }
  const at = i => (i + BINS) % BINS, score = w.map((x, i) => x + .5 * (w[at(i - 1)] + w[at(i + 1)]));
  const top = skip => { let bi = -1; for (let i = 0; i < BINS; i++) { if (skip && Math.min((i - skip.i + BINS) % BINS, (skip.i - i + BINS) % BINS) < 3) continue; if (bi < 0 || score[i] > score[bi]) bi = i; } return bi; };
  const colour = i => { let R = 0, G = 0, B = 0, W = 0; for (const j of [at(i - 1), i, at(i + 1)]) { R += sr[j]; G += sg[j]; B += sb[j]; W += w[j]; } return W ? [R / W, G / W, B / W] : [128, 128, 128]; };
  const b1 = top(), c1 = vivid(colour(b1)), b2 = top({ i: b1 });
  return { c1, c2: b2 >= 0 && score[b2] > score[b1] * .25 ? vivid(colour(b2)) : shiftHue(c1, 45) };
}
function makeThumb(img) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  const s = Math.min(img.naturalWidth, img.naturalHeight) || 256;
  g.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, 256, 256);
  return c.toDataURL('image/jpeg', .82);
}
const ASCII_RAMP = ' .:-=+*#%@';
function asciiFrom(img) {
  const cols = 64, rows = 38;
  const c = document.createElement('canvas'); c.width = cols; c.height = rows;
  const g = c.getContext('2d', { willReadFrequently: true });
  const sq = Math.min(img.naturalWidth, img.naturalHeight) || 1;
  g.drawImage(img, (img.naturalWidth - sq) / 2, (img.naturalHeight - sq) / 2, sq, sq, 0, 0, cols, rows);
  const d = g.getImageData(0, 0, cols, rows).data;
  let out = '';
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = (y * cols + x) * 4;
      const l = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
      out += ASCII_RAMP[Math.min(ASCII_RAMP.length - 1, Math.floor(Math.pow(l, 0.9) * ASCII_RAMP.length))];
    }
    out += '\n';
  }
  return out;
}
function fitAscii() {
  const cv = $('#cover'), a = $('#ascii'), w = cv.clientWidth, h = cv.clientHeight;
  if (!w || !h) return;
  // measure the real glyph width of whatever font is in use and stretch the art to fill the whole cover
  a.style.fontSize = '100px'; a.style.lineHeight = '1';
  const w100 = a.scrollWidth;
  const fs = w100 > 0 && a.textContent ? 100 * w / w100 : w / (64 * 0.6);
  a.style.fontSize = fs + 'px'; a.style.lineHeight = (h / 38) + 'px';
}
async function loadCover(t, token) {
  let url = null, pal = null, thumb = null, ascii = '';
  if (t.remote) {
    if (token !== st.loadToken) return;
    const old = st.coverUrl; st.coverUrl = null; st.thumb = null;
    st.pal = hashPalette(t.title + t.artist); store.set('pal', st.pal);
    $('#ascii').textContent = ''; fitAscii();
    const im = $('#coverImg');
    if (t.cover) { im.src = t.cover; im.hidden = false; } else { im.removeAttribute('src'); im.hidden = true; }
    applyTheme(); drawEQCurve(); if (old) setTimeout(() => URL.revokeObjectURL(old), 1500);
    updateMediaSession(t); return;
  }
  try {
    const buf = await invoke('read_cover', { path: t.path });
    if (token !== st.loadToken) return;
    if (buf && buf.byteLength > 0) {
      url = URL.createObjectURL(new Blob([buf], { type: sniffImage(buf) }));
      const img = new Image(); img.src = url;
      await img.decode();
      pal = extractPalette(img); thumb = makeThumb(img); ascii = asciiFrom(img);
    }
  } catch (e) { console.warn('cover', e); url = url && (URL.revokeObjectURL(url), null); }
  if (token !== st.loadToken) { if (url) URL.revokeObjectURL(url); return; }
  const old = st.coverUrl;
  st.coverUrl = url; st.thumb = thumb;
  st.pal = pal || hashPalette(t.title + t.artist);
  store.set('pal', st.pal);                                       // so the next launch starts in the last cover's colours, not the default purple
  $('#ascii').textContent = ascii; fitAscii();
  const im = $('#coverImg');
  if (url) { im.src = url; im.hidden = false; } else { im.removeAttribute('src'); im.hidden = true; }
  applyTheme(); drawEQCurve();
  if (old) setTimeout(() => URL.revokeObjectURL(old), 1500);
  updateMediaSession(t);
  queueWidgetPush();
}
const NATIVE_SMTC = !!(window.__TAURI__ && window.__TAURI__.core);
function smtcState() {
  if (!NATIVE_SMTC) return;
  invoke('smtc_update', { kind: 'state', playing: !audio.paused, position: audio.currentTime || 0 }).catch(() => {});
}
function updateMediaSession(t) {
  if (NATIVE_SMTC) {
    invoke('smtc_update', { kind: 'meta', path: t.path, title: t.title, artist: t.artist || '', album: t.album || '', duration: curDur() || t.duration || 0 })
      .then(smtcState).catch(() => {});
    return;
  }
  if (!('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: t.title, artist: t.artist || '', album: t.album || '',
      artwork: st.thumb ? [{ src: st.thumb, sizes: '256x256', type: 'image/jpeg' }] : [],
    });
  } catch { /* ignore */ }
}

/* seek bar, volume etc. */
const seekEl = $('#seek'), tCur = $('#tCur'), tDur = $('#tDur');
function paintRange(el) { el.style.setProperty('--p', ((el.value - el.min) / (el.max - el.min) * 100) + '%'); }
let lastCur = '', lastDur = '';
function updateSeek(force) {
  if (st.seeking && !force) return;
  const dur = curDur(), c = audio.currentTime || 0;
  const v = dur ? Math.round(clamp(c / dur, 0, 1) * 1000) : 0;
  if (+seekEl.value !== v) { seekEl.value = v; paintRange(seekEl); }
  const a = fmt(c), b = fmt(dur);          // only touch the DOM when the shown text changes (this runs every frame)
  if (a !== lastCur) { lastCur = a; tCur.textContent = a; }
  if (b !== lastDur) { lastDur = b; tDur.textContent = b; }
}
function setPlaying(p) {
  document.body.classList.toggle('playing', p);
  if (NATIVE_SMTC) smtcState();
  else if ('mediaSession' in navigator) navigator.mediaSession.playbackState = p ? 'playing' : 'paused';
  updateStatus();
  queueWidgetPush();
}
function setShuffle(v) {
  st.shuffle = v; store.set('shuffle', v);
  $('#btnShuffle').classList.toggle('on', v);
  $('#btnShuffle .lbl').textContent = (v ? '[x]' : '[ ]') + ' shuf';
  rebuildOrder(st.cur); updateStatus();
}
function setRepeat(v) {
  st.repeat = v; store.set('repeat', v);
  document.body.dataset.repeat = v;
  $('#btnRepeat').classList.toggle('on', v !== 'off');
  $('#btnRepeat .lbl').textContent = (v === 'off' ? '[ ] rep' : '[x] rep:' + v);
  const ru = $('#btnRepeat use'); if (ru) ru.setAttribute('href', v === 'one' ? '#i-repeat-one' : '#i-repeat');
  updateStatus();
}
function setVolume(v) {
  st.vol = clamp(v, 0, 100); if (st.vol > 0) st.muted = false;
  $('#vol').value = st.vol; paintRange($('#vol')); $('#volOut').textContent = Math.round(st.vol);
  store.set('vol', st.vol); applyVolume();
}

/* ═════════════════════════ visualizer ═════════════════════════ */
const vc = $('#viz'), vx = vc.getContext('2d');
let vw = 0, vh = 0, raf = 0, frameNo = 0, hueShift = 0, energy = 0, beat = 0;
const bars = new Float32Array(128), peaks = new Float32Array(128);
function sizeViz() {
  const r = vc.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  vw = r.width; vh = r.height;
  vc.width = Math.round(vw * dpr); vc.height = Math.round(vh * dpr);
  vx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
new ResizeObserver(() => { sizeViz(); kick(); }).observe(vc);

function sample(playing) {
  const n = S.vizBars;
  if (playing) {
    analyser.getByteFrequencyData(freq);
    if (S.vizStyle === 'wave') analyser.getByteTimeDomainData(wave);
  } else if (S.vizStyle === 'wave') wave.fill(128);
  const binHz = ctx.sampleRate / analyser.fftSize;
  const f0 = 40, f1 = Math.min(16000, ctx.sampleRate / 2 - 100), ratio = f1 / f0;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    let v = 0;
    if (playing) {
      const a = Math.floor(f0 * Math.pow(ratio, i / n) / binHz);
      const b = Math.max(a + 1, Math.floor(f0 * Math.pow(ratio, (i + 1) / n) / binHz));
      let m = 0;
      for (let k = a; k < b && k < freq.length; k++) if (freq[k] > m) m = freq[k];
      v = Math.pow(m / 255, 1.35) * (0.8 + 0.7 * i / n) * S.vizSens;
    }
    v = Math.min(1.15, v);
    bars[i] += (v - bars[i]) * (v > bars[i] ? .62 : .14);
    peaks[i] = Math.max(peaks[i] - .007, bars[i]);
    sum += bars[i];
  }
  energy = sum / n;
  const bn = Math.max(2, Math.round(n * .08));
  let bass = 0; for (let i = 0; i < bn; i++) bass += bars[i];
  bass /= bn;
  beat += (bass - beat) * (bass > beat ? .5 : .12);
}
function rr(x, y, w, h) { vx.fillRect(x, y, w, h); }
const mix = (hex, a) => { const [r, g, b] = hex2rgb(hex); return `rgba(${r},${g},${b},${a})`; };
const barColor = (i, n, grad) => S.vizColor === 'rainbow' ? `hsl(${(i / n) * 300 + hueShift},80%,60%)` : grad;

const IS_MOBILE = () => document.documentElement.classList.contains('mobile');
/* bottom edge of the bar-style visualizers: on phones the stage bottom is hidden behind the controls, so sit just above the action row */
function vizBase(fallback) {
  if (!IS_MOBILE()) return fallback;
  const a = $('#npActions'), vr = vc.getBoundingClientRect();
  if (a) { const ar = a.getBoundingClientRect(); if (ar.height) return Math.max(80, Math.min(vh - 8, ar.top - vr.top - 10)); }
  return vh - 200;
}
const vizH = h => (IS_MOBILE() ? Math.min(h, vh * .2, 130) : h);
function drawBlocks() {            // cava-style segmented bars
  const n = S.vizBars, areaH = vizH(Math.min(vh * .27, 200)), base = vizBase(vh - 14), x0 = 18, step = (vw - 36) / n, bw = Math.max(3, step - 3);
  const ch = 6, gap = 2, rows = Math.max(3, Math.floor(areaH / (ch + gap)));
  for (let i = 0; i < n; i++) {
    const lit = Math.round(Math.min(1, bars[i]) * rows), x = x0 + i * step + (step - bw) / 2;
    for (let r = 0; r < lit; r++) {
      const t = r / rows;
      vx.fillStyle = S.vizColor === 'rainbow' ? `hsl(${(i / n) * 300 + hueShift},80%,${42 + t * 22}%)` : mix(st.c1, .3 + .7 * t);
      vx.fillRect(x, base - (r + 1) * (ch + gap) + gap, bw, ch);
    }
    const pr = Math.round(Math.min(1, peaks[i]) * rows);
    if (pr > lit && peaks[i] > .03) { vx.fillStyle = mix(st.c1, .95); vx.fillRect(x, base - pr * (ch + gap) + gap, bw, ch); }
  }
}
function drawBars() {
  const n = S.vizBars, areaH = vizH(Math.min(vh * .28, 210)), base = vizBase(vh - 16), x0 = 18, step = (vw - 36) / n, bw = Math.max(2, step * .7);
  const g = vx.createLinearGradient(0, base - areaH, 0, base); g.addColorStop(0, st.c1); g.addColorStop(1, mix(st.c1, .25));
  for (let i = 0; i < n; i++) {
    const h = Math.max(2, bars[i] * areaH), x = x0 + i * step + (step - bw) / 2;
    vx.fillStyle = barColor(i, n, g); vx.fillRect(x, base - h, bw, h);
  }
  vx.fillStyle = mix(st.c1, .9);
  for (let i = 0; i < n; i++) if (peaks[i] > .03) vx.fillRect(x0 + i * step + (step - bw) / 2, base - peaks[i] * areaH - 6, bw, 2);
}
function drawMirror() {
  const n = S.vizBars, areaH = vizH(Math.min(vh * .26, 190)), mid = vizBase(vh - 16) - areaH / 2, x0 = 18, step = (vw - 36) / n, bw = Math.max(2, step * .7);
  const g = vx.createLinearGradient(0, mid - areaH / 2, 0, mid + areaH / 2);
  g.addColorStop(0, mix(st.c1, .3)); g.addColorStop(.5, st.c1); g.addColorStop(1, mix(st.c1, .3));
  for (let i = 0; i < n; i++) {
    const h = Math.max(2, bars[i] * areaH), x = x0 + i * step + (step - bw) / 2;
    vx.fillStyle = barColor(i, n, g); vx.fillRect(x, mid - h / 2, bw, h);
  }
}
function drawWave() {
  const amp = vizH(Math.min(vh * .13, 90)), mid = vizBase(vh - 16) - amp, pts = 180, N = wave.length;
  const path = () => {
    vx.beginPath();
    for (let p = 0; p <= pts; p++) {
      const idx = Math.floor(p / pts * (N - 1));
      const v = ((wave[idx] - 128) / 128) * S.vizSens * 1.6;
      const x = 18 + p / pts * (vw - 36), y = mid + clamp(v, -1, 1) * amp;
      p ? vx.lineTo(x, y) : vx.moveTo(x, y);
    }
  };
  vx.lineJoin = 'miter';
  vx.strokeStyle = S.vizColor === 'rainbow' ? `hsl(${hueShift},80%,60%)` : st.c1; vx.lineWidth = 2; path(); vx.stroke();
}
/* phone visualizers: lighter, rounder, no hard "terminal" blocks */
const vcol = (i, n, t) => S.vizColor === 'rainbow' ? `hsl(${(i / n) * 300 + hueShift},80%,${50 + t * 12}%)` : mix(st.c1, .5 + .5 * t);
function drawRounded() {
  const n = Math.min(S.vizBars, 48), areaH = vizH(Math.min(vh * .3, 220)), base = vizBase(vh - 16), x0 = 18, step = (vw - 36) / n, bw = Math.max(4, step * .55);
  vx.lineCap = 'round'; vx.lineWidth = bw;
  for (let i = 0; i < n; i++) {
    const v = Math.min(1, bars[Math.floor(i * S.vizBars / n)] || 0), h = Math.max(0, v * areaH - bw), x = x0 + i * step + step / 2;
    vx.strokeStyle = vcol(i, n, v);
    vx.beginPath(); vx.moveTo(x, base - bw / 2); vx.lineTo(x, base - bw / 2 - h); vx.stroke();
  }
}
function drawDots() {
  const n = Math.min(S.vizBars, 32), areaH = vizH(Math.min(vh * .3, 220)), base = vizBase(vh - 16), x0 = 18, step = (vw - 36) / n;
  const r = Math.max(2, Math.min(step * .32, 6)), rows = Math.max(3, Math.floor(areaH / (r * 2.8)));
  for (let i = 0; i < n; i++) {
    const v = Math.min(1, bars[Math.floor(i * S.vizBars / n)] || 0), lit = Math.round(v * rows), x = x0 + i * step + step / 2;
    for (let k = 0; k < lit; k++) {
      vx.fillStyle = vcol(i, n, k / rows);
      vx.beginPath(); vx.arc(x, base - r - k * r * 2.8, r, 0, 6.2832); vx.fill();
    }
  }
}
function drawArea() {
  const n = Math.min(S.vizBars, 40), areaH = vizH(Math.min(vh * .3, 220)), base = vizBase(vh - 8), x0 = 6, step = (vw - 12) / (n - 1);
  const ys = []; for (let i = 0; i < n; i++) ys.push(base - Math.min(1, bars[Math.floor(i * S.vizBars / n)] || 0) * areaH);
  vx.beginPath(); vx.moveTo(x0, base);
  vx.lineTo(x0, ys[0]);
  for (let i = 1; i < n; i++) { const x = x0 + i * step, px = x0 + (i - 1) * step; vx.quadraticCurveTo(px, ys[i - 1], (px + x) / 2, (ys[i - 1] + ys[i]) / 2); }
  vx.lineTo(x0 + (n - 1) * step, ys[n - 1]); vx.lineTo(x0 + (n - 1) * step, base); vx.closePath();
  const g = vx.createLinearGradient(0, base - areaH, 0, base);
  g.addColorStop(0, S.vizColor === 'rainbow' ? `hsl(${hueShift},80%,60%)` : st.c1); g.addColorStop(1, 'transparent');
  vx.fillStyle = g; vx.fill();
}
function drawPulse() {
  const cr = $('#cover').getBoundingClientRect(), vr = vc.getBoundingClientRect();
  const cx = cr.left - vr.left + cr.width / 2, cy = cr.top - vr.top + cr.height / 2, R0 = cr.width * .55;
  let low = 0; for (let i = 0; i < 6; i++) low += bars[i]; low /= 6;
  vx.lineWidth = 2;
  for (let k = 0; k < 4; k++) {
    const t = (k + 1) / 4, v = Math.min(1, (bars[k * 6 + 2] || 0) * .8 + low * .4);
    vx.strokeStyle = S.vizColor === 'rainbow' ? `hsl(${hueShift + k * 40},80%,60%)` : mix(st.c1, .35 + .65 * t);
    vx.globalAlpha = .25 + .65 * (1 - t) + v * .1;
    vx.beginPath(); vx.arc(cx, cy, R0 + k * 14 + v * 26, 0, 6.2832); vx.stroke();
  }
  vx.globalAlpha = 1;
}
function drawCircle() {
  const cr = $('#cover').getBoundingClientRect(), vr = vc.getBoundingClientRect();
  const cx = cr.left - vr.left + cr.width / 2, cy = cr.top - vr.top + cr.height / 2;
  const R = cr.width * (S.coverShape === 'vinyl' ? .54 : .62) + 4;
  const N = Math.max(48, S.vizBars), half = N / 2, maxLen = Math.min(vw, vh) * .17;
  vx.lineCap = 'butt'; vx.lineWidth = Math.max(2, (2 * Math.PI * R / N) * .5);
  for (let i = 0; i < N; i++) {
    const k = i < half ? i : N - 1 - i;
    const v = bars[Math.min(127, Math.floor(k / half * S.vizBars * .9))] || 0;
    const a = (i / N) * Math.PI * 2 - Math.PI / 2, len = 4 + v * maxLen;
    vx.strokeStyle = S.vizColor === 'rainbow' ? `hsl(${(i / N) * 360 + hueShift},80%,60%)` : mix(st.c1, .45 + .55 * v);
    vx.beginPath();
    vx.moveTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
    vx.lineTo(cx + Math.cos(a) * (R + len), cy + Math.sin(a) * (R + len));
    vx.stroke();
  }
}
let lastBeat = '';
const coverBeatEl = $('#coverBeat');
function loop() {
  raf = 0;
  const playing = !audio.paused && !audio.ended;
  frameNo++;
  sample(playing);
  if (playing && S.vizColor === 'rainbow') hueShift = (hueShift + .4) % 360;
  vx.clearRect(0, 0, vw, vh);
  if (IS_MOBILE()) vc.style.opacity = (S.vizStyle === 'circle' || S.vizStyle === 'pulse') ? '' : '.9';
  switch (S.vizStyle) {
    case 'blocks': drawBlocks(); break;
    case 'bars': drawBars(); break;
    case 'mirror': drawMirror(); break;
    case 'wave': drawWave(); break;
    case 'circle': drawCircle(); break;
    case 'rounded': drawRounded(); break;
    case 'dots': drawDots(); break;
    case 'area': drawArea(); break;
    case 'pulse': drawPulse(); break;
    default: break;
  }
  const bs = (1 + beat * .05).toFixed(3);
  if (bs !== lastBeat) { lastBeat = bs; coverBeatEl.style.transform = `scale(${bs})`; }
  if (playing) updateSeek();
  if (st.widgets.size && frameNo % 2 === 0) {
    const n = S.vizBars, band = [];
    for (let k = 0; k < 48; k++) band.push(Math.round(clamp(bars[Math.floor(k * n / 48)], 0, 1) * 255));
    emitWidgets('zp-viz', () => band, S.wg_wall_viz !== 'off' ? ['mini', 'spectrum', 'wall'] : ['mini', 'spectrum']);
  }
  if (playing || energy > .004 || beat > .004) raf = requestAnimationFrame(loop);
}
function kick() { if (!raf) raf = requestAnimationFrame(loop); }

/* ═════════════════════════ desktop widgets ═════════════════════════
   kinds: mini (compact player), lyrics (live lyrics card), spectrum (visualizer card), wall (lyrics wallpaper).
   Every open widget is its own window `widget-<kind>`; settings live under S.wg_<kind>_<option>. */
const WG_KINDS = ['mini', 'lyrics', 'spectrum', 'wall'];
const WG_SIZE = { mini: [390, 160], lyrics: [430, 236], spectrum: [380, 214], wall: [0, 0] };
let wTimer = 0, wgLyrics = { path: '', lines: [] };
const wgOpt = (k, o) => S['wg_' + k + '_' + o];
function wgOpts(k) {
  const o = { opacity: wgOpt(k, 'opacity'), top: !!wgOpt(k, 'top'), scale: +wgOpt(k, 'scale') || 1 };
  if (k === 'spectrum') o.style = wgOpt(k, 'style');
  if (k === 'wall') Object.keys(S).forEach(n => { if (n.startsWith('wg_wall_')) o[n.slice(8)] = S[n]; });
  return o;
}
function widgetState(kind) {
  const t = st.lib[st.cur];
  return {
    title: t ? t.title : 'Zoro Player', artist: t ? (t.artist || '') : '',
    playing: !audio.paused, dur: curDur(), pos: audio.currentTime || 0,
    thumb: st.thumb, c1: st.c1, c2: st.c2, opts: wgOpts(kind),
    scheme: S.scheme, gray: !!S.grayscale, kind,
  };
}
/** sends an event to every open widget (optionally only to some kinds) */
function emitWidgets(ev, payload, only) {
  st.widgets.forEach(k => { if (!only || only.includes(k)) emitTo('widget-' + k, ev, payload(k)).catch(() => {}); });
}
function queueWidgetPush() {
  if (!st.widgets.size) return;
  clearTimeout(wTimer);
  wTimer = setTimeout(() => emitWidgets('zp-state', widgetState), 40);
}
function updateWidgetBtn() {
  $('#btnWidget').classList.toggle('on', st.widgets.size > 0);
  $$('[data-wg-toggle]').forEach(b => {
    const on = st.widgets.has(b.dataset.wgToggle);
    b.classList.toggle('on', on);
    b.textContent = T(on ? 'بستن' : 'باز کردن');
  });
}
async function openWidget(kind) {
  try {
    const p = store.get('wpos_' + kind, null), sc = +wgOpt(kind, 'scale') || 1, [w, h] = WG_SIZE[kind];
    await invoke('open_widget', { kind, x: p ? p.x : null, y: p ? p.y : null, w: Math.round(w * sc), h: Math.round(h * sc), onTop: !!wgOpt(kind, 'top'), monitor: kind === 'wall' ? (+S.wg_wall_monitor || 0) : null, embed: kind === 'wall' ? S.wg_wall_embed !== false : null });
    st.widgets.add(kind);
  } catch (e) { console.error(e); toast(T('باز کردن ویجت ممکن نشد: {e}', { e })); }
  updateWidgetBtn();
}
const wgClosing = new Set(), wgReopen = [], wgWait = {};
/* close the wallpaper widget, wait until its window is really gone (close is asynchronous), then open it again */
function reopenWall() {
  const gone = new Promise(res => { wgWait.wall = res; setTimeout(res, 2500); });
  closeWidget('wall').then(() => gone).then(() => { wgWait.wall = null; openWidget('wall'); });
}
async function closeWidget(kind) { wgClosing.add(kind); setTimeout(() => wgClosing.delete(kind), 2000); try { await invoke('close_widget', { kind }); } catch (e) { console.error(e); } st.widgets.delete(kind); updateWidgetBtn(); }
const toggleWidget = kind => (st.widgets.has(kind) ? closeWidget(kind) : openWidget(kind));
const WALL_PRESETS = {
  neon: { bg: 'aurora', bgDim: 25, layout: 'stack', lines: 1, fontSize: 64, weight: 800, colorMode: 'gradient', glow: 85, ctxScale: 45, ctxOpacity: 40, ctxBlur: 1, anim: 'zoom', align: 'center', vpos: 'center', meta: 'bottom', showCover: true, viz: 'mirror', karaoke: false, upper: false, font: 'sans' },
  minimal: { bg: 'wallpaper', bgDim: 20, layout: 'single', lines: 1, fontSize: 46, weight: 500, colorMode: 'white', glow: 0, shadow: 70, anim: 'fade', align: 'left', vpos: 'bottom', meta: 'off', showCover: false, viz: 'off', karaoke: false, progress: true, upper: false, font: 'sans', pad: 8 },
  cinema: { bg: 'wallpaper', bgDim: 45, layout: 'single', lines: 1, fontSize: 58, weight: 600, colorMode: 'white', glow: 10, shadow: 90, anim: 'fade', align: 'center', vpos: 'bottom', meta: 'off', showCover: false, viz: 'off', karaoke: false, progress: false, upper: false, font: 'serif', pad: 6 },
  scroll: { bg: 'cover', bgDim: 55, bgBlur: 40, layout: 'scroll', fontSize: 60, ctxScale: 62, ctxOpacity: 45, ctxBlur: 6, weight: 800, colorMode: 'white', glow: 15, shadow: 40, anim: 'none', align: 'left', vpos: 'center', meta: 'top', showCover: true, coverSize: 80, viz: 'off', karaoke: false, progress: false, upper: false, font: 'sans' },
  karaoke: { bg: 'gradient', bgDim: 0, bgA: '#0d0221', bgB: '#261447', layout: 'stack', lines: 2, fontSize: 66, weight: 800, colorMode: 'accent', glow: 50, ctxScale: 50, ctxOpacity: 35, anim: 'rise', align: 'center', vpos: 'center', meta: 'bottom', showCover: false, viz: 'off', karaoke: true, upper: false, font: 'sans' },
  terminal: { bg: 'solid', bgA: '#050805', bgDim: 0, layout: 'stack', lines: 2, fontSize: 34, weight: 400, colorMode: 'custom', color: '#7dff7a', glow: 55, shadow: 0, ctxScale: 80, ctxOpacity: 30, anim: 'none', align: 'left', vpos: 'center', meta: 'top', showCover: false, viz: 'bars', karaoke: false, progress: true, upper: true, font: 'mono', spacing: 150 },
};
function applyWallPreset(name) {
  const p = WALL_PRESETS[name]; if (!p) return;
  Object.entries(p).forEach(([k, v]) => { S['wg_wall_' + k] = v; });
  saveSettings(); syncSettingsUI(); queueWidgetPush();
}
function widgetSettingChanged(k, v) {
  if ((k === 'wg_wall_monitor' || k === 'wg_wall_embed') && st.widgets.has('wall')) { reopenWall(); return; }
  const m = /^wg_([a-z]+)_([A-Za-z]+)$/.exec(k); if (!m) return;
  const [, kind, opt] = m;
  if (opt === 'top') invoke('set_widget_pin', { kind, onTop: !!v }).catch(() => {});
  if (opt === 'scale' && st.widgets.has(kind)) { const [w, h] = WG_SIZE[kind], sc = +v || 1; invoke('set_widget_size', { kind, w: Math.round(w * sc), h: Math.round(h * sc) }).catch(() => {}); }
  queueWidgetPush();
}

/* ═════════════════════════ UI wiring ═════════════════════════ */
function openSheet(name) {
  const map = { eq: $('#eqSheet'), theme: $('#themeSheet'), lib: $('#libSheet'), queue: $('#queueSheet'), spotify: $('#spSheet'), lyrics: $('#lyricsSheet') };
  const btn = { eq: $('#btnEq'), theme: $('#btnTheme'), lib: $('#btnLib'), queue: $('#btnQueue'), spotify: $('#btnSpotify'), lyrics: $('#btnLyrics') };
  Object.keys(map).forEach(k => {
    const open = k === name && !map[k].classList.contains('open');
    map[k].classList.toggle('open', open);
    btn[k].classList.toggle('on', open);
    if (open && k === 'eq') requestAnimationFrame(drawEQCurve);
    if (open) document.dispatchEvent(new CustomEvent('zp:sheet', { detail: { name: k } }));
  });
}
/* self-heal: the track list must never stay blank while the library has tracks (re-render + re-sync the current track) */
function healList() {
  try {
    const l = $('#list');
    if (st.lib.length && l && !l.children.length && getVisible().length) { renderList(); if (window.ZoroNative && ZoroNative.diagLog) ZoroNative.diagLog('healList: re-rendered'); }
  } catch (_) {}
}
function closeSheets() { openSheet(null); setTimeout(healList, 0); }

const fmtOut = (k, v) => ({
  vizSens: (+v).toFixed(1) + '×',
  wg_mini_scale: v + '×', wg_lyrics_scale: v + '×', wg_spectrum_scale: v + '×', wg_wall_fontSize: v + 'px', wg_wall_lines: String(v), wg_wall_bgDim: v + '%', wg_wall_bgBlur: v + 'px', wg_wall_bgAngle: v + '°', wg_wall_ctxScale: v + '%', wg_wall_ctxOpacity: v + '%', wg_wall_ctxBlur: v + 'px', wg_wall_spacing: v + '%', wg_wall_pad: v + '%', wg_wall_coverSize: v + 'px', gradAngle: v + '°', xfade: v + ' s', radius: v + 'px', coverSize: v + 'px',
}[k] || (v + '%'));
function syncSettingsUI() {
  $$('[data-set]').forEach(el => {
    const k = el.dataset.set, v = S[k];
    if (el.classList.contains('seg')) $$('button', el).forEach(b => b.classList.toggle('on', String(v) === b.dataset.v));
    else if (el.type === 'checkbox') el.checked = !!v;
    else {
      el.value = v;
      if (el.type === 'range') {
        paintRange(el);
        const o = el.closest('.field') && $('output', el.closest('.field'));
        if (o) o.textContent = fmtOut(k, v);
      }
    }
  });
  $$('[data-modes]').forEach(el => { el.hidden = !el.dataset.modes.split(' ').includes(S.bgMode); });
  $$('[data-need-accent]').forEach(el => { el.hidden = S.accentMode !== 'custom'; });
  $$('[data-show-if]').forEach(el => { const [k, vals] = el.dataset.showIf.split('='); el.hidden = !vals.split('|').includes(String(S[k])); });
  renderThemeChips();
  $('#btnViz').textContent = '[viz:' + S.vizStyle + ']';
  const rd = document.documentElement.dataset;
  rd.mCtl = S.m_ctl; rd.mProg = S.m_prog; rd.mNow = S.m_now; rd.mLib = S.m_lib; rd.mPl = S.m_pl;
  document.documentElement.style.setProperty('--m-cols', S.m_cols);
  document.documentElement.classList.toggle('m-inv', !!S.m_inv);
}
function renderThemeChips() {
  $('#themeChips').innerHTML = THEME_GROUPS.map(([g, gl]) =>
    `<div class="chip-group">${gl}</div><div class="chips">` + Object.entries(THEMES).filter(([, t]) => t.g === g).map(([k, t]) =>
      `<button class="chip${S.theme === k ? ' on' : ''}" data-theme="${k}"><span class="sw" style="background:linear-gradient(135deg,${t.sw[0]},${t.sw[1]})"></span>${t.label}</button>`).join('') + '</div>').join('');
}
function setSetting(k, v) {
  S[k] = v;
  if (THEME_KEYS.includes(k)) S.theme = 'custom';
  saveSettings();
  applyTheme(); syncSettingsUI(); kick();
  if (k === 'm_lib' || k === 'm_cols') { listRowH = 0; listRa = listRb = 0; renderList(); }
  if (k === 'm_pl') document.dispatchEvent(new CustomEvent('zp:filter'));
  if (k.startsWith('wg_')) widgetSettingChanged(k, v);
  if (['scheme', 'grayscale', 'theme'].includes(k)) queueWidgetPush();
  if (k === 'wTheme' || k === 'wOpacity') document.dispatchEvent(new CustomEvent('zp:setting', { detail: { k, v } }));
}
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-wg-preset]'); if (b) applyWallPreset(b.dataset.wgPreset); });
async function fillMonitors() {
  try {
    const l = await invoke('list_monitors'), box = $('#wallMonitors'); if (!box || l.length < 2) return;
    box.innerHTML = l.map((t, i) => `<button data-v="${i}">${t}</button>`).join('');
    $('#wallMonField').hidden = false; syncSettingsUI();
  } catch (_) {}
}
const parseVal = v => (/^-?\d+(\.\d+)?$/.test(v) ? +v : v);
function bindSettings() {
  $$('[data-set]').forEach(el => {
    const key = el.dataset.set;
    if (el.classList.contains('seg')) el.addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (b) setSetting(key, parseVal(b.dataset.v)); });
    else if (el.type === 'checkbox') el.addEventListener('change', () => setSetting(key, el.checked));
    else el.addEventListener('input', () => setSetting(key, el.type === 'range' ? +el.value : el.value));
  });
  $('#themeChips').addEventListener('click', e => {
    const b = e.target.closest('[data-theme]'); if (!b) return;
    S = Object.assign(S, THEMES[b.dataset.theme].v, { theme: b.dataset.theme });
    saveSettings(); applyTheme(); syncSettingsUI(); kick();
  });
  $('#pickBg').addEventListener('click', () => $('#bgFile').click());
  $('#pickVid').addEventListener('click', () => $('#vidFile').click());
  $('#clearVid').addEventListener('click', async () => { await bgDB.del('vid').catch(() => {}); S.bgVidType = ''; saveSettings(); loadBgVideo(); toast(T('پس‌زمینهٔ متحرک حذف شد')); });
  $('#vidFile').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    if (f.size > 400 * 1024 * 1024) { toast(T('این فایل خیلی بزرگه (حداکثر ۴۰۰ مگابایت)')); return; }
    const gif = f.type === 'image/gif' || /\.gif$/i.test(f.name);
    if (!gif && !/^video\//.test(f.type) && !/\.(mp4|webm|mkv|mov)$/i.test(f.name)) { toast(T('فقط mp4 ، webm یا GIF')); return; }
    try {
      await bgDB.put(f, 'vid');
      S.bgVidType = gif ? 'gif' : 'video'; S.bgMode = 'video'; S.theme = 'custom';
      if (S.bgBlur > 0) S.bgBlur = 0; if (S.bgBright < 40) S.bgBright = 60;   // a sharp, visible start; blurring video is also heavy
      saveSettings(); applyTheme(); syncSettingsUI(); await loadBgVideo();
    } catch (err) { toast(T('ذخیرهٔ فایل ممکن نشد') + ' — ' + ((err && err.message) || err)); }
  });
  $('#clearBg').addEventListener('click', async () => { await bgDB.del().catch(() => {}); setSetting('bgImage', ''); loadBgImage(); });
  $('#bgFile').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    const dlog = m => { try { if (window.ZoroNative && ZoroNative.diagLog) ZoroNative.diagLog('bg: ' + m); } catch (_) {} };
    try {
      dlog('picked ' + f.type + ' ' + f.size);
      let blob = null;
      try {                                                      // shrink big photos (also keeps IndexedDB small)
        let src, w, h, close = () => {};
        try { const bmp = await createImageBitmap(f); src = bmp; w = bmp.width; h = bmp.height; close = () => bmp.close && bmp.close(); }
        catch (_) {                                              // some WebViews cannot decode a picked blob this way: use <img>
          const u = URL.createObjectURL(f), im = new Image(); im.src = u; await im.decode();
          src = im; w = im.naturalWidth; h = im.naturalHeight; close = () => URL.revokeObjectURL(u);
        }
        const sc = Math.min(1, 1600 / Math.max(w, h));
        const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * sc)); c.height = Math.max(1, Math.round(h * sc));
        c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); close();
        blob = await new Promise(res => c.toBlob(b => res(b), 'image/jpeg', .85));
      } catch (e2) { dlog('resize failed: ' + e2); }
      if (!blob) blob = f;                                       // fall back to the original file
      try { await bgDB.put(blob); }
      catch (e3) { dlog('idb failed: ' + e3); throw e3; }
      S.bgImage = 'idb'; S.bgMode = 'image'; S.theme = 'custom';
      saveSettings(); await loadBgImage();
      applyTheme(); syncSettingsUI(); dlog('ok');
    } catch (err) { toast(T('این تصویر قابل‌باز شدن نبود') + ' — ' + ((err && err.message) || err)); console.error(err); }
  });
  $('#resetAll').addEventListener('click', () => {
    S = Object.assign({}, DEF); saveSettings(); bgKey = ''; applyTheme(); syncSettingsUI(); kick();
    toast(T('تنظیمات ظاهر بازنشانی شد'));
  });
}

function bindUI() {
  // window controls
  $('#wcMin').onclick = () => appWindow.minimize();
  $('#wcMax').onclick = () => appWindow.toggleMaximize();
  $('#wcClose').onclick = () => appWindow.close();
  document.addEventListener('contextmenu', e => { if (!e.target.closest('input[type="text"], input:not([type])')) e.preventDefault(); });

  // title actions
  $('#btnLib').onclick = () => openSheet('lib');
  $('#btnQueue').onclick = () => openSheet('queue');
  $('#btnLyrics').onclick = () => openSheet('lyrics');
  $('#btnSpotify').onclick = () => openSheet('spotify');
  $('#btnEq').onclick = () => openSheet('eq');
  $('#btnTheme').onclick = () => openSheet('theme');
  // phone: every settings section is a collapsible card (tap the title); the first one of a tab starts open
  function applyAdv(fresh) {
    const dbg = $('#dbgAndroid'); if (dbg && dbg.parentNode.lastElementChild !== dbg) dbg.parentNode.appendChild(dbg);   // diagnostics last
    const mob = document.documentElement.classList.contains('mobile');
    const tab = (($('#setTabs button.on') || {}).dataset || {}).tab;
    let first = true;
    $$('#themeSheet section[data-tab]').forEach(x => {
      const h = x.querySelector('h3');
      x.classList.toggle('acc', !!(mob && h));
      if (!mob || !h || x.dataset.tab !== tab || x.hidden) { return; }
      if (fresh) x.classList.toggle('open', first);
      if (!h._acc) { h._acc = 1; h.addEventListener('click', () => { if (x.classList.contains('acc')) x.classList.toggle('open'); }); }
      first = false;
    });
  }
  const setTab = t => { try { localStorage.setItem('zp.setTab', t); } catch {}
    $$('#setTabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
    $$('#themeSheet section[data-tab]').forEach(x => { x.hidden = x.dataset.tab !== t; });
    applyAdv(true);
    const bd = $('#themeSheet .theme-body'); if (bd) bd.scrollTop = 0; };
  $$('#setTabs button').forEach(b => { b.onclick = () => setTab(b.dataset.tab); });
  let t0 = 'look'; try { t0 = localStorage.getItem('zp.setTab') || 'look'; } catch {}
  if (t0 === 'dev') t0 = 'look';
  setTab($('#setTabs button[data-tab="' + t0 + '"]') ? t0 : 'look');
  $('#btnWidget').onclick = () => { if (!$('#themeSheet').classList.contains('open')) openSheet('theme'); const tb = $('#setTabs button[data-tab="widgets"]'); if (tb) tb.click(); };
  $$('[data-wg-toggle]').forEach(b => { b.onclick = () => toggleWidget(b.dataset.wgToggle); });
  $$('[data-close]').forEach(b => b.addEventListener('click', closeSheets));

  // transport
  $('#btnPlay').onclick = togglePlay;
  $('#btnNext').onclick = next;
  $('#btnPrev').onclick = prev;
  $('#btnShuffle').onclick = () => setShuffle(!st.shuffle);
  $('#btnRepeat').onclick = () => setRepeat({ off: 'all', all: 'one', one: 'off' }[st.repeat]);
  $('#btnMute').onclick = () => { st.muted = !st.muted; applyVolume(); };
  const volEl = $('#vol');
  volEl.addEventListener('input', () => setVolume(+volEl.value));
  volEl.addEventListener('wheel', e => { e.preventDefault(); setVolume(st.vol + (e.deltaY < 0 ? 4 : -4)); }, { passive: false });
  $('#speed').addEventListener('change', e => { audio.playbackRate = +e.target.value; updateStatus(); });
  $('#btnViz').onclick = () => {
    const order = ['blocks', 'bars', 'mirror', 'wave', 'circle', ...(IS_MOBILE() ? ['rounded', 'dots', 'area', 'pulse'] : []), 'off'];
    setSetting('vizStyle', order[(order.indexOf(S.vizStyle) + 1) % order.length]);
  };

  // seek
  seekEl.addEventListener('input', () => { st.seeking = true; paintRange(seekEl); lastCur = ''; tCur.textContent = fmt(seekEl.value / 1000 * curDur()); });
  seekEl.addEventListener('change', () => { audio.currentTime = seekEl.value / 1000 * curDur(); st.seeking = false; });

  // library
  $$('.lib-tabs button').forEach(b => b.addEventListener('click', () => {
    $$('.lib-tabs button').forEach(x => x.classList.toggle('on', x === b));
    $$('.lib-pane').forEach(p => { p.hidden = p.dataset.pane !== b.dataset.tab; });
    if (b.dataset.tab === 'tracks' || !b.dataset.tab) healList();
  }));
  let searchT = 0;
  $('#search').addEventListener('input', e => { clearTimeout(searchT); searchT = setTimeout(() => { st.search = e.target.value; renderList(); }, 120); });
  { const sel = $('#sort'); if (![...sel.options].some(o => o.value === st.sort)) st.sort = 'path'; sel.value = st.sort; document.dispatchEvent(new Event('zp:setting')); }   // remembered sort order
  $('#sort').addEventListener('change', e => { st.sort = e.target.value; store.set('sort', st.sort); renderList(); });
  $('#list').addEventListener('click', e => { const r = e.target.closest('.row'); if (r) playFrom(+r.dataset.i, getVisible({ ignoreSearch: true })); });   // a search only finds the track; the queue is the whole (folder / playlist) list
  $('#filterChip').addEventListener('click', e => {
    if (e.target.closest('[data-clear]')) { st.folderFilter = null; st.plFilter = null; renderList(); renderFolders(); document.dispatchEvent(new CustomEvent('zp:filter')); }
  });
  $('#btnAddFolder').onclick = addFolder;
  $('#btnEmptyAdd').onclick = addFolder;
  $('#btnAddFiles').onclick = addFiles;
  $('#btnRescan').onclick = async () => { await rescan({ full: true }); toast(T('{n} آهنگ در کتابخانه است', { n: fa(st.lib.length) })); };
  $('#folderList').addEventListener('click', async e => {
    const rm = e.target.closest('[data-rm]'), rmf = e.target.closest('[data-rmfiles]'), item = e.target.closest('[data-folder]'), sub = e.target.closest('[data-subf]');
    if (sub) {
      const f = sub.dataset.subf;
      st.folderFilter = st.folderFilter === f ? null : f; st.plFilter = null;
      renderList(); renderFolders(); document.dispatchEvent(new CustomEvent('zp:filter'));
      if (st.folderFilter) { $$('.lib-tabs button')[0].click(); toast(T('فقط آهنگ‌های این پوشه نمایش داده می‌شن')); }
      return;
    }
    if (rm) {
      const f = folders[+rm.dataset.rm];
      folders.splice(+rm.dataset.rm, 1); store.set('folders', folders);
      if (st.folderFilter === f) st.folderFilter = null;
      await rescan(); return;
    }
    if (rmf) { files = []; store.set('files', files); await rescan(); return; }
    if (item) {
      const f = folders[+item.dataset.folder];
      st.folderFilter = st.folderFilter === f ? null : f; st.plFilter = null;
      renderList(); renderFolders(); document.dispatchEvent(new CustomEvent('zp:filter'));
      if (st.folderFilter) { $$('.lib-tabs button')[0].click(); toast(T('فقط آهنگ‌های این پوشه نمایش داده می‌شن')); }
    }
  });

  // equalizer panel
  const eqOn = $('#eqOn'), eqLim = $('#eqLimiter');
  eqOn.checked = eq.on; eqLim.checked = eq.limiter;
  eqOn.addEventListener('change', () => { eq.on = eqOn.checked; applyEQ(); drawEQCurve(); persistEQ(); updateStatus(); });
  eqLim.addEventListener('change', () => { eq.limiter = eqLim.checked; applyEQ(); persistEQ(); });
  const dropPreset = async n => {
    const ok = window.ZP && window.ZP.confirmBox ? await window.ZP.confirmBox({ title: T('حذف پیش‌تنظیم'), text: T('پیش‌تنظیم «{name}» حذف بشه؟', { name: n }), ok: T('حذف'), danger: true }) : true;
    if (!ok) return;
    delete customPresets[n]; store.set('eqCustom', customPresets); renderPresets(); toast(T('«{name}» حذف شد', { name: n }));
  };
  // phone: the little × is too easy to hit when tapping a chip, so deleting a saved preset is a long press instead
  { let t = 0, fired = false;
    const box = $('#eqPresets');
    box.addEventListener('pointerdown', e => {
      if (!document.documentElement.classList.contains('mobile')) return;
      const c = e.target.closest('[data-preset]'); if (!c || !customPresets[c.dataset.preset]) return;
      fired = false; clearTimeout(t);
      t = setTimeout(() => { fired = true; dropPreset(c.dataset.preset); }, 700);
    });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave', 'scroll']) box.addEventListener(ev, () => clearTimeout(t), true);
    box.addEventListener('click', e => { if (fired) { fired = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
    box.addEventListener('contextmenu', e => { if (document.documentElement.classList.contains('mobile')) e.preventDefault(); });
  }
  $('#eqPresets').addEventListener('click', e => {
    const del = e.target.closest('[data-del]');
    if (del && document.documentElement.classList.contains('mobile')) return;
    if (del) { e.stopPropagation(); dropPreset(del.dataset.del); return; }
    const c = e.target.closest('[data-preset]'); if (!c) return;
    const g = PRESETS[c.dataset.preset] || customPresets[c.dataset.preset];
    if (!g) return;
    pickedPreset = c.dataset.preset; eq.gains = g.slice(); eq.on = true; eqOn.checked = true;
    EQ_FREQS.forEach((_, i) => paintBand(i));
    applyEQ(); renderPresets(); drawEQCurve(); persistEQ();
  });
  $('#eqSave').addEventListener('click', () => {
    const name = $('#eqName').value.trim();
    if (!name) { toast(T('یه اسم برای پیش‌تنظیم بنویس')); return; }
    customPresets[name] = eq.gains.slice(); store.set('eqCustom', customPresets);
    $('#eqName').value = ''; renderPresets(); toast(T('«{name}» ذخیره شد', { name }) + (document.documentElement.classList.contains('mobile') ? ' — ' + T('برای حذف، نگه‌دار') : ''));
  });
  $('#eqName').addEventListener('keydown', e => { if (e.key === 'Enter') $('#eqSave').click(); e.stopPropagation(); });
  $('#eqReset').addEventListener('click', () => {
    eq.gains = Array(10).fill(0); eq.pre = 0;
    ['pre', ...EQ_FREQS.keys()].forEach(paintBand);
    applyEQ(); renderPresets(); drawEQCurve(); persistEQ();
  });
  window.addEventListener('resize', () => { if ($('#eqSheet').classList.contains('open')) drawEQCurve(); });

  // audio element events (both players; only the active one counts)
  players.forEach(({ el }) => {
    const live = fn => e => { if (el === audio) fn(e); };
    el.addEventListener('play', live(() => { setPlaying(true); kick(); }));
    el.addEventListener('pause', live(() => { setPlaying(false); updateSeek(true); }));
    el.addEventListener('ended', live(handleEnded));
    el.addEventListener('seeked', live(smtcState));
    el.addEventListener('timeupdate', live(() => {
      if (audio.paused) updateSeek();
      if (st.widgets.size) { const tk = { pos: audio.currentTime, dur: curDur() }; emitWidgets('zp-tick', () => tk); }
    }));
    el.addEventListener('loadedmetadata', live(() => {          // formats without a readable duration (e.g. WMA)
      const t = st.lib[st.cur];
      if (t && !(t.duration > 0) && isFinite(audio.duration)) { t.duration = audio.duration; renderList(); }
    }));
    ['loadedmetadata', 'durationchange', 'seeked'].forEach(ev => el.addEventListener(ev, live(() => updateSeek(true))));
    el.addEventListener('error', live(() => {
      if (!audio.src || document.body.classList.contains('loading')) return;
      toast(T('این فایل قابل‌پخش نیست'));
    }));
  });

  // first user gesture unlocks the AudioContext
  const unlock = () => ensureCtx();
  window.addEventListener('pointerdown', unlock, { capture: true });
  window.addEventListener('keydown', unlock, { capture: true });

  // media keys / OS media overlay
  if ('mediaSession' in navigator) {
    const h = (a, f) => { try { navigator.mediaSession.setActionHandler(a, f); } catch { /* ignore */ } };
    h('play', togglePlay); h('pause', togglePlay); h('previoustrack', prev); h('nexttrack', next);
  }

  // keyboard shortcuts
  window.addEventListener('keydown', e => {
    const tag = (e.target.tagName || '').toLowerCase();
    if (document.body.classList.contains('modal-open') || document.body.classList.contains('menu-open')) return;
    if (e.key === 'Escape') { closeSheets(); return; }
    if (tag === 'input' && e.target.type !== 'range') return;
    if (tag === 'select' || tag === 'textarea') return;
    const k = e.key.toLowerCase();
    if (e.key === ' ') { e.preventDefault(); togglePlay(); }
    else if (e.key === 'ArrowRight' && e.ctrlKey) next();
    else if (e.key === 'ArrowLeft' && e.ctrlKey) prev();
    else if (e.key === 'ArrowRight' && tag !== 'input') { audio.currentTime = Math.min(curDur(), audio.currentTime + 5); }
    else if (e.key === 'ArrowLeft' && tag !== 'input') { audio.currentTime = Math.max(0, audio.currentTime - 5); }
    else if (e.key === 'ArrowUp' && tag !== 'input') { e.preventDefault(); setVolume(st.vol + 5); }
    else if (e.key === 'ArrowDown' && tag !== 'input') { e.preventDefault(); setVolume(st.vol - 5); }
    else if (k === 'm') { st.muted = !st.muted; applyVolume(); }
    else if (k === 's') setShuffle(!st.shuffle);
    else if (k === 'r') $('#btnRepeat').click();
    else if (k === 'e') openSheet('eq');
    else if (k === 'l') openSheet('lib');
    else if (k === 'q') openSheet('queue');
    else if (k === 'y') openSheet('lyrics');
    else if (k === ',') openSheet('theme');
    else if (k === 'v') $('#btnViz').click();
  });

  // drag & drop of folders / files from Explorer
  listen('tauri://drag-enter', () => document.body.classList.add('dragging'));
  listen('tauri://drag-leave', () => document.body.classList.remove('dragging'));
  listen('tauri://drag-drop', e => { document.body.classList.remove('dragging'); addPaths((e.payload && e.payload.paths) || []).catch(err => toast(T('خطا: {e}', { e: err }))); });

  // widget → main
  listen('zp-widget-ready', e => {
    const k = e.payload && e.payload.kind; if (!k) return;
    st.widgets.add(k); updateWidgetBtn(); queueWidgetPush();
    setTimeout(() => emitTo('widget-' + k, 'zp-lyrics', wgLyrics).catch(() => {}), 120);
  });
  listen('zp-wall-status', e => { st.wallEmbedded = !!(e.payload && e.payload.embedded); const el = $('#wallStatus'); if (el) { el.textContent = T(st.wallEmbedded ? 'روی لایهٔ دسکتاپ (پشت آیکون‌ها) قرار گرفت ✓' : 'نتونست روی لایهٔ دسکتاپ بشینه؛ به‌صورت شفاف و زیر پنجره‌ها نمایش داده می‌شه (پس‌زمینه‌ها فقط وقتی کار می‌کنن که روی دسکتاپ بنشینه)'); invoke('wall_info').then(i => { el.textContent += ' [' + i + ']'; }).catch(() => {}); el.hidden = false; } });
  listen('zp-widget-closed', e => {
    st.widgets.delete(e.payload); updateWidgetBtn();
    if (wgWait[e.payload]) wgWait[e.payload]();
    /* the wallpaper widget disappeared on its own (Explorer restarted and took the desktop layer with it): bring it back */
    if (e.payload === 'wall' && !wgClosing.has('wall')) {
      const now = Date.now(); while (wgReopen.length && now - wgReopen[0] > 60000) wgReopen.shift();
      if (wgReopen.length < 3) { wgReopen.push(now); setTimeout(() => { if (!st.widgets.has('wall')) openWidget('wall'); }, 3500); }
    }
  });
  listen('zp-widget-moved', e => { const p = e.payload || {}; if (p.kind) store.set('wpos_' + p.kind, { x: p.x, y: p.y }); });
  listen('zp-widget-pin', e => { const p = e.payload || {}; if (!p.kind) return; S['wg_' + p.kind + '_top'] = !!p.onTop; saveSettings(); syncSettingsUI(); });
  document.addEventListener('zp:lyricsdata', e => { wgLyrics = e.detail || { path: '', lines: [] }; emitWidgets('zp-lyrics', () => wgLyrics, ['lyrics', 'wall']); });
  listen('zp-cmd', e => {
    const { cmd, value } = e.payload || {};
    if (cmd === 'toggle') togglePlay(); else if (cmd === 'play') { if (audio.paused) togglePlay(); } else if (cmd === 'pause') { if (!audio.paused) togglePlay(); } else if (cmd === 'next') next(); else if (cmd === 'prev') prev(); else if (cmd === 'seek') seekRatio(+value);
  });

  // remember position
  setInterval(() => {
    const t = st.lib[st.cur];
    if (t && audio.src) store.set('last', { path: t.path, t: audio.currentTime || 0, at: Date.now() });
  }, 3000);
  window.addEventListener('beforeunload', () => {
    const t = st.lib[st.cur];
    if (t) store.set('last', { path: t.path, t: audio.currentTime || 0, at: Date.now() });
  });
}

/* ═════════════════════════ start ═════════════════════════ */
async function init() {
  syncTray(); trayLabels();
  initAudio();
  buildEQ(); renderPresets();
  bindSettings(); bindUI();
  if (!document.documentElement.classList.contains('android')) fillMonitors();
  setVolume(st.vol); setShuffle(st.shuffle); setRepeat(st.repeat);
  applyTheme(); syncSettingsUI(); sizeViz(); drawEQCurve(); loadBgImage();
  $('#btnShuffle').classList.toggle('on', st.shuffle);
  updateStatus(); setInterval(updateStatus, 20000);
  new ResizeObserver(fitAscii).observe($('#cover'));
  document.addEventListener('pointerdown', e => {          // Hyprland-style focused tile
    const tile = e.target.closest('.tile');
    if (tile) $$('.tile').forEach(x => x.classList.toggle('active', x === tile));
  });

  // bring back the last track as soon as the cached library is up (not after the slow disk scan)
  const resumeLast = async () => {
    const last = store.get('last', null);
    let nativeLive = false;
    try { nativeLive = !!(window.ZoroNative && ZoroNative.nativeState && ZoroNative.nativeState()); } catch { /* ignore */ }
    if (S.resume && st.lib.length && !nativeLive) {
      // the native player (app closed → widget / notification) may have moved on since the web UI last saved its position
      let o = last ? { path: last.path, t: last.t || 0 } : null;
      try {
        const sv = window.ZoroNative && ZoroNative.savedState ? JSON.parse(ZoroNative.savedState() || 'null') : null;
        if (sv && sv.path && sv.nat && (!last || sv.nat > (last.at || 0))) o = { path: sv.path, t: (sv.pos || 0) / 1000 };
      } catch { /* ignore */ }
      const i = o ? st.lib.findIndex(t => t.path === o.path) : -1;
      if (i >= 0) await playIndex(i, { autoplay: false, startAt: o.t, rebuild: true });
    }
  };
  // show the cached library instantly, then refresh from disk in the background
  const startPaths = allPaths();
  let resumed = false;
  if (startPaths.length) {
    try {
      const cached = (await invoke('cached_library', { paths: startPaths })).filter(t => !excluded.has(t.path));
      if (cached.length) { swapLib(cached); afterLibChange(); await resumeLast(); resumed = true; }
    } catch (e) { console.error(e); }
  }
  await rescan({ quiet: st.lib.length > 0, notify: st.lib.length > 0 });
  if (!resumed) await resumeLast();

  if (IS_ANDROID) {
    // first run / permission just granted: keep trying for a while until audio becomes readable
    let tries = 0;
    const poll = async () => {
      if (st.lib.length || tries++ > 25) return;
      await addDeviceMusic(true);
      if (!st.lib.length) setTimeout(poll, 3000);
    };
    if (!st.lib.length && !window.__zpOnboarding) poll();
    // v2: every top-level folder of the storage is searched (SHAREit, Telegram … used to be missed); do it once for existing installs
    else if (st.lib.length && store.get('rootsV', 0) < 2) setTimeout(async () => {
      try { await addDeviceMusic(true); await rescan({ quiet: true, full: true }); store.set('rootsV', 2); } catch { /* try again next start */ }
    }, 4000);
  } else WG_KINDS.forEach(k => { if (wgOpt(k, 'auto')) openWidget(k); });
  try { const op = await invoke('take_open_paths'); if (op && op.length) queueOpen(op); } catch { /* ignore */ }
}
const nTracks = n => T('{n} آهنگ', { n: fa(n) });
window.ZP = {
  setFade(v) { fadeMul = v; applyVolume(); },
  setExtraTracks: f => { extraTracks = f; }, openExternal, st, store, toast, esc, fa, fmt, baseName, normPath, inFolder, invoke, listen, $, $$, clamp, appWindow,
  get S() { return S; }, get folders() { return folders; }, get files() { return files; }, get excluded() { return excluded; },
  releaseFile, thumbGet, getVisible, sortIdx, playFrom, playIndex, queueInsert, togglePlay, removeFromLibrary, restoreExcluded,
  get audio() { return audio; }, get rgGains() { return players.map(p => p.rg ? +p.rg.gain.value.toFixed(3) : null); }, nTracks, updateTrack, reloadCover, renderList, renderFolders, rescan, openSheet, closeSheets, setSetting, addDeviceMusic, addFolder, addFiles,
};

document.addEventListener('zp:lang', () => {
  trayLabels();
  if (st.cur < 0) { $('#npTitle').textContent = T('آمادهٔ پخش'); $('#npArtist').textContent = T('یه پوشه اضافه کن و از آهنگ‌هات لذت ببر'); }
  else if (!st.lib[st.cur].artist) $('#npArtist').textContent = T('هنرمند نامشخص');
  renderList(); renderFolders(); document.dispatchEvent(new CustomEvent('zp:lib'));
});
window.__zpBooted = true;   // reached the end of the script: the (possibly updated) UI came up
if (st.cur < 0) { $('#npTitle').textContent = T('آمادهٔ پخش'); $('#npArtist').textContent = T('یه پوشه اضافه کن و از آهنگ‌هات لذت ببر'); }
init().catch(e => { console.error(e); toast(T('خطا در راه‌اندازی: {e}', { e })); });
})();
