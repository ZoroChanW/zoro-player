/* Zoro Player — desktop widget windows. One page, four kinds (?kind=):
   mini (compact player) · lyrics (live lyrics card) · spectrum (visualizer card) · wall (lyrics wallpaper) */
(() => {
'use strict';
const T = window.__TAURI__;
const { invoke } = T.core;
const { listen, emit } = T.event;
const win = T.window.getCurrentWindow();
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const KIND = (new URLSearchParams(location.search).get('kind') || 'mini').replace(/[^a-z]/g, '') || 'mini';
document.body.className = 'k-' + KIND;

const NB = 48;
let pos = 0, dur = 0, posAt = performance.now(), playing = false, onTop = false;
let target = new Array(NB).fill(0), cur = new Array(NB).fill(0), peaks = new Array(NB).fill(0), lastViz = 0, bass = 0;
let c1 = '#e8e8e8', c2 = '#9a9a9a', opts = {};
let lyr = [];                                   // [[t, text]]
let lyIdx = -2, lyPath = '', lastThumb = '';

const fmt = s => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const fieldCache = {};
const fields = f => fieldCache[f] || (fieldCache[f] = $$('[data-f="' + f + '"]'));
const setAll = (f, v) => fields(f).forEach(el => { if (el.textContent !== v) el.textContent = v; });   // write only on change (called every frame)
const rgb = h => { const n = parseInt((h || '#e8e8e8').slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const nowPos = () => (playing ? Math.min(dur || 1e9, pos + (performance.now() - posAt) / 1000) : pos);

function applyOpts() {
  const r = document.documentElement.style;
  if (opts.opacity != null) r.setProperty('--op', opts.opacity / 100);
  if (KIND !== 'wall') r.zoom = String(opts.scale || 1);
  if (KIND === 'wall') applyWall();
}
function apply(s) {
  if (s.opts) opts = s.opts;
  setAll('title', s.title || 'Zoro Player');
  setAll('artist', s.artist || '');
  playing = !!s.playing; pos = s.pos || 0; dur = s.dur || 0; posAt = performance.now(); onTop = !!(s.opts && s.opts.top);
  document.body.classList.toggle('playing', playing);
  setAll('mode', playing ? 'PLAY' : 'PAUSE');
  if (s.scheme) document.body.dataset.scheme = s.scheme;
  const r = document.documentElement.style;
  if (s.c1) { c1 = s.c1; r.setProperty('--accent', s.c1); r.setProperty('--accent-rgb', rgb(s.c1).join(',')); }
  if (s.c2) { c2 = s.c2; r.setProperty('--accent2', s.c2); }
  r.setProperty('--gray', s.gray ? 1 : 0);
  $$('[data-f="cover"]').forEach(cover => {
    if (s.thumb) { cover.style.backgroundImage = `url("${s.thumb}")`; cover.classList.add('has'); }
    else { cover.style.backgroundImage = ''; cover.classList.remove('has'); }
  });
  if (KIND === 'wall') { if (s.thumb !== lastThumb) { lastThumb = s.thumb || ''; const cv2 = $('#wcov'); cv2.style.backgroundImage = lastThumb ? `url("${lastThumb}")` : ''; } }
  const pin = $('#pin'); if (pin) pin.classList.toggle('on', onTop);
  applyOpts();
  progress();
  if (KIND !== 'wall' || s.title !== lastTitleW) { lastTitleW = s.title; lyIdx = -2; }
  showLyrics();
}
function progress() {
  const p = nowPos();
  fields('bar').forEach(b => { const w = (dur ? Math.min(100, p / dur * 100) : 0).toFixed(1) + '%'; if (b._w !== w) { b._w = w; b.style.width = w; } });
  setAll('tc', fmt(p)); setAll('td', fmt(dur));
}

/* ── lyrics (lyrics card + wallpaper) ── */
function lineAt(p) {
  let lo = 0, hi = lyr.length - 1, r = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (lyr[m][0] <= p + .15) { r = m; lo = m + 1; } else hi = m - 1; }
  return r;
}
const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
function showLyrics(force) {
  if (KIND !== 'lyrics' && KIND !== 'wall') return;
  const i = lyr.length ? lineAt(nowPos()) : -1;
  if (i === lyIdx && !force) return;
  lyIdx = i;
  const L = k => (lyr[k] ? lyr[k][1] : '');
  const none = !lyr.length;
  if (KIND === 'lyrics') {
    setAll('lyPrev', none ? '' : (i > 0 ? L(i - 1) : '')); setAll('lyNext', none ? '' : L(i + 1)); setAll('lyNext2', none ? '' : L(i + 2));
    setAll('lyCur', none ? '—' : (i >= 0 ? L(i) || '♪' : ''));
  } else {
    const m = $('[data-f="meta"]'), tt = m.dataset.title || '';
    const cur = none ? tt : (i >= 0 ? L(i) || '♪' : '');
    fields('lyCur').forEach(el => { if (el.firstElementChild) el.textContent = ''; });   // drop karaoke word spans before rewriting
    setAll('lyCur', cur);
    kw = [];
    if (opts.karaoke && lyr.length && opts.layout !== 'scroll') $$('[data-f="lyCur"]').forEach(el => karaokeBuild(el, cur));
    for (let d = 1; d <= 3; d++) {
      setAll(d === 1 ? 'lyPrev' : 'lyP' + d, none ? '' : (i - d >= 0 ? L(i - d) : ''));
      setAll(d === 1 ? 'lyNext' : d === 2 ? 'lyNext2' : 'lyNext3', none ? '' : L(i + d));
    }
    $('#wall').style.setProperty('--kd', RTL.test(cur) ? '270deg' : '90deg');
    if (opts.layout === 'scroll') scrollTo(i);
    karaokeStep();
  }
  $$('[data-f="lyCur"]').forEach(el => { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); });
}
/* ── karaoke: the current line is split into words; each word fills from the left/right as the line is sung,
   so a line that wraps onto two rows fills row by row (not both rows at once) ── */
let kw = [];
function karaokeBuild(el, text) {
  el.textContent = ''; kw = [];
  const parts = text.split(/(\s+)/), total = text.replace(/\s+/g, '').length || 1; let acc = 0;
  parts.forEach(pt => {
    if (!pt) return;
    if (/^\s+$/.test(pt)) { el.append(pt); return; }
    const sp = document.createElement('span'); sp.className = 'kw'; sp.textContent = pt;
    const s0 = acc / total; acc += pt.length;
    kw.push({ el: sp, s: s0, e: acc / total, v: -1 }); el.append(sp);
  });
}
function karaokeStep() {
  if (!kw.length || !opts.karaoke || lyIdx < 0 || !lyr[lyIdx]) return;
  const t0 = lyr[lyIdx][0], t1 = lyr[lyIdx + 1] ? lyr[lyIdx + 1][0] : t0 + 5;
  const f = Math.max(0, Math.min(1, (nowPos() - t0) / Math.max(.3, (t1 - t0) * .92)));
  kw.forEach(w => { const v = f >= w.e ? 100 : f <= w.s ? 0 : Math.round((f - w.s) / (w.e - w.s) * 100); if (v !== w.v) { w.v = v; w.el.style.setProperty('--wp', v); } });
}
/* ── wallpaper widget ── */
let sc = [], scBuilt = null;
function buildScroll() {
  const box = $('#wscroll'); box.textContent = ''; sc = [];
  const frag = document.createDocumentFragment();
  (lyr.length ? lyr : [[0, '']]).forEach(([, t]) => { const d = document.createElement('div'); d.className = 'sl'; d.dataset.t = t || '♪'; d.textContent = d.dataset.t; sc.push(d); frag.append(d); });
  box.append(frag); scBuilt = lyr;
}
function scrollTo(i) {
  if (scBuilt !== lyr) buildScroll();
  const co = (opts.ctxOpacity == null ? 50 : opts.ctxOpacity) / 100, cb = +opts.ctxBlur || 0;
  sc.forEach((el, k) => {
    const d = Math.abs(k - i);
    const isCur = d === 0;
    if (isCur !== el.classList.contains('cur') || (isCur && opts.karaoke && !el.querySelector('.kw'))) { el.classList.toggle('cur', isCur); if (isCur && opts.karaoke) karaokeBuild(el, el.dataset.t); else el.textContent = el.dataset.t; }
    el.style.opacity = d === 0 ? 1 : Math.max(.06, co * Math.pow(.72, d - 1));
    el.style.filter = d === 0 ? '' : `blur(${Math.min(d, 4) * cb / 2}px)`;
  });
  const box = $('#wscroll'), cur = sc[Math.max(0, i)];
  if (!cur) return;
  const anchor = innerHeight * ({ top: .3, center: .5, bottom: .7 }[opts.vpos] || .5);
  box.style.transform = `translateY(${Math.round(anchor - (cur.offsetTop + cur.offsetHeight / 2))}px)`;
}
let wallSig = '', lastTitleW;
function applyWall(force) {
  const sig = JSON.stringify([opts, c1, c2, playing, embedded, lastThumb]);   // zp-state arrives on every play/pause/seek: rebuild only when something visible changed
  if (!force && sig === wallSig) return;
  wallSig = sig;
  const w = $('#wall'), r = document.documentElement.style, o = opts, v = (k, d) => (o[k] == null ? d : o[k]);
  const colMode = v('colorMode', 'white'), kar = !!o.karaoke;
  const lc = { white: '#ffffff', accent: c1, custom: v('color', '#ffffff'), gradient: c1, rainbow: c1 }[colMode] || '#fff';
  r.setProperty('--wfs', v('fontSize', 54) + 'px');
  r.setProperty('--glow', String(v('glow', 60) / 100));
  r.setProperty('--sh', String(v('shadow', 55)));
  r.setProperty('--ctx', String(v('ctxScale', 55) / 100));
  r.setProperty('--co', String(v('ctxOpacity', 50) / 100));
  r.setProperty('--cb', v('ctxBlur', 0) + 'px');
  r.setProperty('--lh', String(v('spacing', 135) / 100));
  r.setProperty('--padh', v('pad', 7) + 'vw'); r.setProperty('--padv', Math.round(v('pad', 7) * .85) + 'vh');
  r.setProperty('--wfw', String(v('weight', 800)));
  r.setProperty('--wff', { sans: "'Vazirmatn','JetBrains Mono',sans-serif", mono: "'JetBrains Mono','Vazirmatn',monospace", serif: "Georgia,'Noto Naskh Arabic','Times New Roman',serif" }[v('font', 'sans')]);
  r.setProperty('--lc', lc);
  r.setProperty('--gc', colMode === 'custom' ? lc : 'var(--accent)');
  r.setProperty('--cov', v('coverSize', 90) + 'px');
  $('#wfg').style.opacity = String(v('opacity', 100) / 100);
  const bgm = embedded ? v('bg', 'wallpaper') : 'transparent';
  const cls = ['a-' + v('align', 'center'), 'v-' + v('vpos', 'center'), 'l' + Math.min(3, Math.max(1, v('lines', 1))), 'an-' + v('anim', 'rise'),
    'm-' + v('meta', 'bottom'), 'bg-' + bgm, v('layout', 'stack')];
  if (colMode === 'gradient' && !kar) cls.push('cg');
  if (colMode === 'rainbow' && !kar) cls.push('cr');
  if (kar) cls.push('kar');
  if (o.upper) cls.push('up');
  if (o.showCover) cls.push('cov');
  if (o.progress) cls.push('wpg');
  if (v('viz', 'off') !== 'off') cls.push('viz');
  if (!playing && o.hidePaused) cls.push('idle');
  w.className = 'wall only ' + cls.join(' ');
  applyBg(bgm);
  scBuilt = null; lyIdx = -2; showLyrics(true);
}
let embedded = false, wpUrl = '', wpTried = false;
async function loadWallpaper() {
  if (wpUrl || wpTried) return;
  wpTried = true;
  try {
    const buf = await invoke('desktop_wallpaper');
    wpUrl = URL.createObjectURL(new Blob([buf]));
  } catch (e) { console.warn('wallpaper', e); }
  applyBg();
}
function applyBg(mode) {
  const bg = $('#wbg'), img = $('#wbg .img'), dim = $('#wbg .dim');
  mode = mode || (embedded ? (opts.bg || 'wallpaper') : 'transparent');
  const A = opts.bgA || '#0b0b10', B = opts.bgB || '#2a2a3c';
  let src = '', back = '';
  if (mode === 'wallpaper') { if (wpUrl) src = wpUrl; else { loadWallpaper(); back = '#0b0b10'; } }
  else if (mode === 'cover') { src = lastThumb; back = '#0b0b10'; }
  else if (mode === 'gradient') back = `linear-gradient(${opts.bgAngle == null ? 135 : opts.bgAngle}deg, ${A}, ${B})`;
  else if (mode === 'solid') back = A;
  img.style.backgroundImage = src ? `url("${src}")` : '';
  img.style.filter = src && opts.bgBlur ? `blur(${opts.bgBlur}px)` : '';
  bg.style.background = back;
  bg.style.display = mode === 'transparent' ? 'none' : '';
  dim.style.opacity = String((mode === 'transparent' ? 0 : opts.bgDim == null ? 35 : opts.bgDim) / 100);
}
function wallMeta() {
  const m = $('[data-f="meta"]'); if (!m) return;
  const tt = m.dataset.title || '', aa = m.dataset.artist || '';
  m.textContent = '';
  if (tt) { const b = document.createElement('b'); b.textContent = tt; m.append(b, aa); } else m.textContent = aa;
}
function setMeta(s) { const m = $('[data-f="meta"]'); if (m) { m.dataset.title = s.title || ''; m.dataset.artist = s.artist || ''; if (KIND === 'wall') wallMeta(); } }

listen('zp-state', e => { if (e.payload.kind && e.payload.kind !== KIND) return; /* global listen() also receives events sent to other widgets */ setMeta(e.payload); apply(e.payload); });
listen('zp-tick', e => { pos = e.payload.pos; dur = e.payload.dur; posAt = performance.now(); progress(); showLyrics(); });
listen('zp-viz', e => { target = e.payload; lastViz = performance.now(); });
listen('zp-lyrics', e => { const d = e.payload || {}; lyr = (d.lines || []).slice(); lyPath = d.path || ''; lyIdx = -2; showLyrics(true); });
listen('zp-lang', e => window.I18N && window.I18N.setLang(e.payload, true));

const cmd = (c, v) => emit('zp-cmd', { cmd: c, value: v });
$$('[data-c]').forEach(b => { b.onclick = () => cmd(b.dataset.c); });
$$('.prog').forEach(pr => pr.addEventListener('click', e => { const r = pr.querySelector('i').getBoundingClientRect(); cmd('seek', (e.clientX - r.left) / r.width); }));
const closeBtn = $('#close'); if (closeBtn) closeBtn.onclick = () => win.close();
const pinBtn = $('#pin');
if (pinBtn) pinBtn.onclick = async () => {
  onTop = !onTop;
  pinBtn.classList.toggle('on', onTop);
  try { await invoke('set_widget_pin', { kind: KIND, onTop }); } catch (e) { console.warn(e); }
  emit('zp-widget-pin', { kind: KIND, onTop });
};
document.addEventListener('contextmenu', e => e.preventDefault());

let moveT = 0;
if (KIND !== 'wall') win.onMoved(({ payload }) => {
  clearTimeout(moveT);
  moveT = setTimeout(() => {
    const d = window.devicePixelRatio || 1;
    emit('zp-widget-moved', { kind: KIND, x: Math.round(payload.x / d), y: Math.round(payload.y / d) });
  }, 300);
});

/* ───────── visualizers ───────── */
const cv = $(KIND === 'spectrum' ? '#spec' : '#viz'); let g = cv ? cv.getContext('2d') : null;
let phase = 0;
const col = (a, which) => { const c = rgb(which === 2 ? c2 : c1); return `rgba(${c[0]},${c[1]},${c[2]},${a})`; };

function smooth(stale) {
  let sum = 0;
  for (let i = 0; i < NB; i++) {
    const t = stale ? 0 : (target[i] || 0) / 255;
    cur[i] += (t - cur[i]) * (t > cur[i] ? .55 : .14);
    peaks[i] = Math.max(cur[i], peaks[i] - .012);
    if (i < 6) sum += cur[i];
  }
  bass += (sum / 6 - bass) * .3;
}
const VIZ = {
  bars(w, h) {                      // rounded bars from the bottom with falling peak caps
    const n = 32, step = w / n, bw = Math.max(3, step - 3);
    for (let i = 0; i < n; i++) {
      const v = (cur[i * 1.5 | 0] || 0), bh = Math.max(2, v * h * .8), x = i * step + (step - bw) / 2;
      const gr = g.createLinearGradient(0, h, 0, h - bh); gr.addColorStop(0, col(.9, 1)); gr.addColorStop(1, col(.9, 2));
      g.fillStyle = gr; g.beginPath(); g.roundRect(x, h - bh - 4, bw, bh, 2); g.fill();
      g.fillStyle = col(.9, 2); g.fillRect(x, h - peaks[i * 1.5 | 0] * h * .8 - 8, bw, 2);
    }
  },
  mirror(w, h) {                    // symmetric spectrum around the middle line
    const n = 40, step = w / n, mid = h / 2;
    for (let i = 0; i < n; i++) {
      const v = cur[Math.abs(i - n / 2) * 2 | 0] || 0, bh = Math.max(1.5, v * h * .46), x = i * step + step / 2;
      const gr = g.createLinearGradient(0, mid - bh, 0, mid + bh); gr.addColorStop(0, col(.95, 2)); gr.addColorStop(.5, col(.95, 1)); gr.addColorStop(1, col(.95, 2));
      g.strokeStyle = gr; g.lineWidth = Math.max(2, step - 3); g.lineCap = 'round';
      g.beginPath(); g.moveTo(x, mid - bh); g.lineTo(x, mid + bh); g.stroke();
    }
  },
  ring(w, h) {                      // radial spectrum, pulses with the bass
    const cx = w / 2, cy = h / 2 + 6, r0 = Math.min(w, h) * (.2 + bass * .06), n = 64;
    g.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2 - Math.PI / 2 + phase * .15, v = cur[(i < n / 2 ? i : n - i) * (NB / (n / 2)) | 0] || 0;
      const l = 3 + v * Math.min(w, h) * .3;
      g.strokeStyle = i % 2 ? col(.95, 1) : col(.95, 2); g.lineWidth = 3;
      g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * (r0 + l), cy + Math.sin(a) * (r0 + l)); g.stroke();
    }
    g.strokeStyle = col(.5 + bass * .5, 1); g.lineWidth = 1.5; g.beginPath(); g.arc(cx, cy, r0 - 5, 0, Math.PI * 2); g.stroke();
  },
  wave(w, h) {                      // smooth glowing curve + filled area
    const mid = h * .62, amp = h * .42;
    g.beginPath(); g.moveTo(0, h);
    const pts = []; for (let i = 0; i <= 48; i++) pts.push([i / 48 * w, mid - (cur[Math.min(NB - 1, i)] || 0) * amp - Math.sin(i * .5 + phase) * 3 * (.3 + bass)]);
    g.lineTo(0, pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) { const xc = (pts[i][0] + pts[i + 1][0]) / 2, yc = (pts[i][1] + pts[i + 1][1]) / 2; g.quadraticCurveTo(pts[i][0], pts[i][1], xc, yc); }
    g.lineTo(w, pts[pts.length - 1][1]); g.lineTo(w, h); g.closePath();
    const gr = g.createLinearGradient(0, mid - amp, 0, h); gr.addColorStop(0, col(.55, 1)); gr.addColorStop(1, col(0, 2)); g.fillStyle = gr; g.fill();
    g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) { const xc = (pts[i][0] + pts[i + 1][0]) / 2, yc = (pts[i][1] + pts[i + 1][1]) / 2; g.quadraticCurveTo(pts[i][0], pts[i][1], xc, yc); }
    g.strokeStyle = col(1, 1); g.lineWidth = 2; g.shadowColor = col(1, 1); g.shadowBlur = 12; g.stroke(); g.shadowBlur = 0;
  },
  dots(w, h) {                      // "starfield" matrix of dots lit by the spectrum
    const cols = 32, rows = 9, sx = w / cols, sy = (h * .8) / rows;
    for (let i = 0; i < cols; i++) {
      const v = cur[(i * 1.5) | 0] || 0, lit = Math.round(v * rows);
      for (let j = 0; j < rows; j++) {
        const on = j < lit, y = h - 6 - j * sy - sy / 2, x = i * sx + sx / 2;
        g.fillStyle = on ? col(.35 + .65 * j / rows, j > rows * .7 ? 2 : 1) : col(.12, 1);
        g.beginPath(); g.arc(x, y, on ? 2.4 + v * 1.4 : 1.4, 0, Math.PI * 2); g.fill();
      }
    }
  },
};
function miniBlocks(w, h) {          // the classic cava-style block spectrum for the mini widget
  const n = 24, step = w / n, bw = Math.max(2, step - 2), ch = 3, gap = 1, rows = Math.floor(h / (ch + gap));
  const c = rgb(c1);
  for (let i = 0; i < n; i++) {
    const lit = Math.round((cur[i * 2] || 0) * rows), x = i * step + (step - bw) / 2;
    for (let r = 0; r < lit; r++) { g.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${.3 + .7 * r / rows})`; g.fillRect(x, h - (r + 1) * (ch + gap) + gap, bw, ch); }
  }
}
const wv = KIND === 'wall' ? $('#wviz') : null, wg = wv ? wv.getContext('2d') : null;
let wFrame = 0;
function wallFrame() {
  if (!playing) return;
  progress(); showLyrics();
  const p = nowPos();
  karaokeStep();
  if (opts.progress && dur) $('#wprog').style.width = Math.min(100, p / dur * 100) + '%';
  if (opts.viz && opts.viz !== 'off' && (++wFrame & 1) === 0) {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5), w = wv.clientWidth, h = wv.clientHeight;
    if (wv.width !== Math.round(w * dpr)) { wv.width = Math.round(w * dpr); wv.height = Math.round(h * dpr); }
    wg.setTransform(dpr, 0, 0, dpr, 0, 0); wg.clearRect(0, 0, w, h);
    g = wg; smooth(performance.now() - lastViz > 400); phase += .06;
    (VIZ[opts.viz] || VIZ.bars)(w, h);
  }
}
function draw() {
  requestAnimationFrame(draw);
  if (KIND === 'wall') { wallFrame(); return; }
  phase += .03;
  if (playing) { progress(); showLyrics(); }
  if (!g) return;
  const dpr = window.devicePixelRatio || 1, z = parseFloat(document.documentElement.style.zoom) || 1;
  const w = cv.clientWidth, h = cv.clientHeight;
  if (!w || !h) return;
  if (cv.width !== Math.round(w * dpr * z)) { cv.width = Math.round(w * dpr * z); cv.height = Math.round(h * dpr * z); }
  g.setTransform(dpr * z, 0, 0, dpr * z, 0, 0);
  g.clearRect(0, 0, w, h);
  smooth(performance.now() - lastViz > 400);
  if (KIND === 'mini') miniBlocks(w, h);
  else (VIZ[opts.style] || VIZ.bars)(w, h);
}
requestAnimationFrame(draw);

if (KIND === 'wall') {
  const chk = async () => { try { embedded = await invoke('wall_embedded'); } catch (_) { embedded = false; } applyWall(); emit('zp-wall-status', { embedded }); };
  chk(); setTimeout(chk, 1500);
  /* pick up a changed desktop wallpaper */
  let stamp = null;
  setInterval(async () => {
    if (!embedded || (opts.bg || 'wallpaper') !== 'wallpaper') return;
    try {
      const n = await invoke('wallpaper_stamp');
      if (stamp !== null && n && n !== stamp) { if (wpUrl) URL.revokeObjectURL(wpUrl); wpUrl = ''; wpTried = false; loadWallpaper(); }
      if (n) stamp = n;
    } catch (_) {}
  }, 15000);
  addEventListener('resize', () => { applyWall(true); });
}
emit('zp-widget-ready', { kind: KIND });
})();
