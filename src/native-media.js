/* Zoro Player — Android: media notification / lock-screen controls (native MediaSession service via ZoroNative) */
(() => {
'use strict';
const N = window.ZoroNative;
const Z = window.ZP;
if (!N || !Z) return;
const { $, st } = Z;

/* commands coming from the notification / lock screen / headset */
window.__zpMedia = cmd => {
  const playing = document.body.classList.contains('playing');
  if (cmd === 'play') { if (!playing) $('#btnPlay').click(); }
  else if (cmd === 'pause') { if (playing) $('#btnPlay').click(); }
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
  const playing = document.body.classList.contains('playing');
  if (t.path !== lastPath) { lastPath = t.path; sentCover = false; N.clearCover(); }
  let cv = '';
  if (!sentCover) { cv = coverB64(); if (cv) sentCover = true; }
  const dur = a && isFinite(a.duration) ? a.duration : (t.duration || 0);
  N.updateMedia(t.title || $('#npTitle').textContent || '', t.artist || '', playing,
    Math.round(((a && a.currentTime) || 0) * 1000), Math.round(dur * 1000), cv);
}
const soon = () => { clearTimeout(timer); timer = setTimeout(push, 150); };

document.addEventListener('zp:track', soon);
document.addEventListener('seeked', soon, true);
document.addEventListener('durationchange', soon, true);
new MutationObserver(soon).observe(document.body, { attributes: true, attributeFilter: ['class'] });
if ($('#coverImg')) new MutationObserver(() => { sentCover = false; soon(); }).observe($('#coverImg'), { attributes: true, attributeFilter: ['src', 'hidden'] });
$('#coverImg') && $('#coverImg').addEventListener('load', () => { sentCover = false; soon(); });
})();
