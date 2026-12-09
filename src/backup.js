/* Zoro Player — backup & restore (settings, playlists), M3U import/export helpers, sleep timer UI.
   Loaded after features.js. Files are plain JSON / M3U8 text. */
(() => {
'use strict';
const Z = window.ZP; if (!Z) return;
const { st, store, toast, invoke, $, $$ } = Z;
const T = window.T || (k => k);
const N = window.ZoroNative;
const ANDROID = document.documentElement.classList.contains('android');
const errText = e => String((e && e.message) || e);

/* ── file helpers ── */
async function saveText(name, text, mime) {
  try {
    if (ANDROID && N && N.saveText) {
      const r = N.saveText(name, mime || 'text/plain', text);
      if (r) { toast(T('ذخیره شد: {p}', { p: r })); return true; }
      toast(T('ذخیره نشد')); return false;
    }
    const p = await invoke('save_text_file', { name, text });
    if (p) { toast(T('ذخیره شد: {p}', { p })); return true; }
    return false;
  } catch (e) { toast(T('ذخیره نشد') + ': ' + errText(e)); return false; }
}
function pickText(accept) {
  return new Promise(res => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = accept || '';
    inp.style.display = 'none'; document.body.append(inp);
    let done = false;
    const fin = v => { if (done) return; done = true; inp.remove(); res(v); };
    inp.onchange = async () => {
      const f = inp.files && inp.files[0]; if (!f) return fin(null);
      try { fin({ name: f.name, text: await f.text() }); } catch (_) { fin(null); }
    };
    inp.addEventListener('cancel', () => fin(null));
    inp.click();
  });
}
Z.io = { saveText, pickText };

/* ── backup / restore ── */
const GROUPS = {
  settings: ['settings', 'eq', 'eqCustom', 'lang', 'vol', 'shuffle', 'repeat', 'lvView', 'lvSort'],
  playlists: ['playlists', 'stats'],
};
const raw = k => { try { const v = localStorage.getItem('zp.' + k); return v == null ? undefined : JSON.parse(v); } catch { return undefined; } };
const stamp = () => new Date().toISOString().slice(0, 10);

async function backup(kind) {
  if (Z.stats && Z.stats.flushNow) Z.stats.flushNow();   // include plays counted in the last half second
  const data = {};
  GROUPS[kind].forEach(k => { const v = raw(k); if (v !== undefined) data[k] = v; });
  const doc = { app: 'zoro-player', kind, version: 1, platform: ANDROID ? 'android' : 'desktop', created: new Date().toISOString(), data };
  await saveText(`zoro-player-${kind}-${stamp()}.json`, JSON.stringify(doc), 'application/json');
}
/* a backup file is user-supplied data: only accept the shapes the app itself writes */
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const goodPl = p => isObj(p) && typeof p.id === 'string' && /^[\w-]{1,64}$/.test(p.id) && typeof p.name === 'string'
  && (p.paths === undefined || (Array.isArray(p.paths) && p.paths.every(x => typeof x === 'string')))
  && (p.cover === undefined || (typeof p.cover === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(p.cover)));
const goodSetting = (k, v) => v !== null && v !== undefined && (k === 'settings' || k === 'stats' ? isObj(v) : true);
const reloadSoon = () => { window.__zpNoFlush = true; setTimeout(() => location.reload(), 900); };
async function restore(kind) {
  const f = await pickText('.json,application/json'); if (!f) return;
  let doc; try { doc = JSON.parse(f.text); } catch { toast(T('این فایل پشتیبان معتبر نیست')); return; }
  if (!doc || doc.app !== 'zoro-player' || doc.kind !== kind || !doc.data || typeof doc.data !== 'object') {
    toast(T(kind === 'settings' ? 'این فایل، پشتیبان تنظیمات نیست' : 'این فایل، پشتیبان پلی‌لیست‌ها نیست')); return;
  }
  const put = (k, v) => { try { localStorage.setItem('zp.' + k, JSON.stringify(v)); } catch (_) {} };
  if (kind === 'settings') {
    GROUPS.settings.forEach(k => { if (goodSetting(k, doc.data[k])) put(k, doc.data[k]); });
    toast(T('تنظیمات بازیابی شد؛ برنامه دوباره بارگذاری می‌شه…'));
  } else {
    const pl = Array.isArray(doc.data.playlists) ? doc.data.playlists.filter(goodPl) : [];
    const cur = raw('playlists'), have = Array.isArray(cur) ? cur.filter(p => isObj(p) && p.id) : [];
    const map = new Map(have.map(p => [p.id, p]));
    pl.forEach(p => map.set(p.id, p));
    put('playlists', [...map.values()]);
    if (isObj(doc.data.stats)) {
      const s0 = raw('stats') || {};
      const merged = { ...s0 };
      Object.entries(doc.data.stats).forEach(([k, v]) => { if (!isObj(v)) return; const a = merged[k]; merged[k] = a ? { ...a, ...v, p: Math.max(a.p || 0, v.p || 0), l: Math.max(a.l || 0, v.l || 0) } : v; });
      put('stats', merged);
    }
    toast(T('پلی‌لیست‌ها بازیابی شد ({n})', { n: pl.length }));
  }
  reloadSoon();
}
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-backup]'); if (!b) return;
  const [act, kind] = b.dataset.backup.split(':');
  (act === 'save' ? backup : restore)(kind);
});

/* ── sleep timer ── */
let sleepAt = 0, sleepEnd = false, sleepT = 0, fading = false;
const lab = () => $('#sleepStatus');
function sleepPaint() {
  const el = lab(); if (!el) return;
  $$('[data-sleep]').forEach(b => b.classList.toggle('on', (sleepEnd && b.dataset.sleep === 'end') || (!sleepEnd && !sleepAt && b.dataset.sleep === '0') || (sleepAt && !sleepEnd && b.dataset.sleep === String(sleepAt.m))));
  if (sleepEnd) el.textContent = T('بعد از تموم شدن آهنگ فعلی متوقف می‌شه');
  else if (sleepAt) { const left = Math.max(0, Math.round((sleepAt.t - Date.now()) / 60000)); el.textContent = T('تا {n} دقیقهٔ دیگه متوقف می‌شه', { n: window.ZP.fa ? window.ZP.fa(left) : left }); }
  else el.textContent = T('خاموش');
  const chip = $('#btnSleep'); if (chip) chip.classList.toggle('on', !!(sleepAt || sleepEnd));
}
let fadeIv = 0;
function sleepStop() {
  fading = true;
  let n = 0;
  clearInterval(fadeIv);
  fadeIv = setInterval(() => {
    n++;
    Z.setFade(Math.max(0, 1 - n / 16));
    if (n >= 16) {
      clearInterval(fadeIv);
      try { if (Z.audio && !Z.audio.paused) Z.audio.pause(); } catch (_) {}
      Z.setFade(1);
      fading = false; sleepSet(0);
      toast(T('تایمر خواب: پخش متوقف شد'));
    }
  }, 500);
}
function sleepSet(v) {
  if (fading && v !== 0) { clearInterval(fadeIv); fading = false; Z.setFade(1); }   // user changed the timer mid-fade
  clearInterval(sleepT); sleepAt = 0; sleepEnd = false;
  if (v === 'end') sleepEnd = true;
  else if (+v > 0) sleepAt = { m: +v, t: Date.now() + v * 60000 };
  if (sleepAt || sleepEnd) sleepT = setInterval(() => {
    if (fading) return;
    if (sleepAt && Date.now() >= sleepAt.t) sleepStop();
    sleepPaint();
  }, 5000);
  sleepPaint();
}
Z.sleep = { set: sleepSet, get endPending() { return sleepEnd; }, get active() { return !!(sleepAt || sleepEnd); } };
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-sleep]'); if (b) { const v = b.dataset.sleep; sleepSet(v === 'end' ? 'end' : +v); if (v !== '0') toast(T('تایمر خواب فعال شد')); } });
/* "after this track": called by handleEnded; true = playback must stop here */
const consumeEnd = () => { if (!sleepEnd) return false; sleepSet(0); try { Z.audio.pause(); } catch (_) {} toast(T('تایمر خواب: پخش متوقف شد')); return true; };
Z.sleep.consumeEnd = consumeEnd;
sleepPaint();
})();
