/* Zoro Player — first-run setup: language → theme → music → a few preferences → done.
   Shown once (per install) when there is no library yet; works on Windows and Android. */
(() => {
'use strict';
const Z = window.ZP; if (!Z) return;
const { store, $, esc, fa } = Z;
const T = window.T || (k => k);
const IS_ANDROID = document.documentElement.classList.contains('android');
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const N = window.ZoroNative;
/* Android: until the setup is finished (or not needed) the native side does not pop up the permission dialogs itself */
const setupDone = () => { try { if (N && N.setSetupDone) N.setSetupDone(); } catch (_) {} };
let auto = false;
const nativeFresh = (N && N.isFreshSetup) ? (() => { try { return !!N.isFreshSetup(); } catch (_) { return null; } })() : null;
if (nativeFresh !== null) {
  /* Android: the native side knows whether this is a brand-new install (immune to restored backups / old web data) */
  if (nativeFresh) { auto = true; window.__zpOnboarding = true; }
  else { store.set('onboarded', true); setupDone(); }
} else if (!store.get('onboarded', false)) {
  if (Z.folders.length || Z.files.length) { store.set('onboarded', true); setupDone(); }   // upgrading user: nothing to set up
  else { auto = true; window.__zpOnboarding = true; }                                       // keeps the Android auto-scan quiet until the user chooses
} else setupDone();

let step = 0, root = null;
const STEPS = ['welcome', 'theme', 'music', 'prefs', 'done'];

/* ── small builders ── */
const toggle = (key, label, hint) =>
  `<label class="switch ob-sw"><input type="checkbox" data-ob-set="${key}"${Z.S[key] ? ' checked' : ''}><i></i><span>${label}${hint ? `<small>${hint}</small>` : ''}</span></label>`;

function themeGrid() {
  const src = $('#themeChips'); if (!src) return '';
  let out = '';
  [...src.children].forEach(el => {
    if (el.classList.contains('chip-group')) out += `<div class="chip-group">${el.innerHTML}</div>`;
    else if (el.classList.contains('chips')) out += '<div class="chips">' + [...el.children].map(b => b.outerHTML.replace('data-theme=', 'data-ob-theme=')).join('') + '</div>';
  });
  return out;
}

function libLine() {
  const n = Z.st.lib.length, m = Z.folders.length;
  if (!n) return `<span class="ob-dim">${T('هنوز آهنگی اضافه نشده')}</span>`;
  return `<b>${T('{n} آهنگ', { n: fa(n) })}</b>` + (m ? ` <span class="ob-dim">${T('از {m} پوشه', { m: fa(m) })}</span>` : '');
}

const hasPerm = () => { try { return !N || !N.audioPermission || N.audioPermission(); } catch (_) { return true; } };
const permLine = () => IS_ANDROID ? (hasPerm() ? `<span class="ob-ok">✓ ${T('اجازهٔ دسترسی به آهنگ‌ها داده شده')}</span>` : `<span class="ob-dim">${T('هنوز اجازهٔ دسترسی به آهنگ‌ها داده نشده')}</span>`) : '';
const VIZ = ['blocks', 'bars', 'mirror', 'wave', 'circle'];

const view = {
  welcome: () => `
    <div class="ob-logo">$ zoro-player<span class="ob-cur">_</span></div>
    <h2>به Zoro Player خوش اومدی</h2>
    <p class="ob-lead">چند قدم کوتاه تا پلیری که مطابق سلیقهٔ خودته. هر چیزی رو بعداً هم می‌تونی از تنظیمات عوض کنی.</p>
    <h3>زبان</h3>
    <div class="seg ob-lang"><button data-ob-lang="fa">فارسی</button><button data-ob-lang="en">English</button></div>`,
  theme: () => `
    <h2>ظاهر برنامه</h2>
    <p class="ob-lead">یه پوسته انتخاب کن؛ همین الان روی کل برنامه اعمال می‌شه.</p>
    <div class="ob-themes" id="obThemes">${themeGrid()}</div>
    ${toggle('grayscale', 'کاور و پس‌زمینه سیاه‌وسفید', 'خاموش کنی، کاورها رنگی نشون داده می‌شن')}`,
  music: () => IS_ANDROID ? `
    <h2>آهنگ‌های گوشی</h2>
    <p class="ob-lead">برای پیدا کردن آهنگ‌ها، برنامه به فایل‌های صوتی گوشی (و برای کنترل پخش از نوتیفیکیشن، به اجازهٔ اعلان‌ها) نیاز داره. روی دکمه بزن و تو پنجرهٔ سیستم «اجازه» رو انتخاب کن؛ بعد پوشه‌های موسیقی گوشی (Music، Download و…) اسکن می‌شن.</p>
    <div class="btn-row"><button class="btn primary" id="obScan">دادن اجازه و اسکن آهنگ‌ها</button></div>
    <div class="ob-perm" id="obPerm">${permLine()}</div>
    <div class="ob-lib" id="obLib">${libLine()}</div>
    <p class="ob-dim ob-note">می‌تونی رد بشی و بعداً از تب «پوشه‌ها» اسکن کنی.</p>` : `
    <h2>آهنگ‌هات</h2>
    <p class="ob-lead">پوشه‌ای که آهنگ‌هات توشه رو انتخاب کن؛ همهٔ آهنگ‌های داخلش، با زیرپوشه‌ها، اضافه می‌شن. هر چند تا پوشه خواستی اضافه کن.</p>
    <div class="btn-row"><button class="btn primary" id="obFolder">افزودن پوشه</button><button class="btn" id="obFiles">افزودن فایل</button></div>
    <div class="ob-lib" id="obLib">${libLine()}</div>
    <ul class="ob-folders" id="obFolders" data-no-i18n>${Z.folders.map(f => `<li>${esc(f)}</li>`).join('')}</ul>
    <p class="ob-dim ob-note">می‌تونی رد بشی و بعداً از تب «پوشه‌ها» اضافه کنی.</p>`,
  prefs: () => `
    <h2>چند تنظیم سریع</h2>
    ${toggle('resume', 'ادامه از آخرین آهنگ', 'موقع باز شدن برنامه، از همون جایی که مونده بودی')}
    ${toggle('lyricsOnline', 'جستجوی آنلاین متن آهنگ', 'از LRCLIB؛ فقط عنوان و هنرمند فرستاده می‌شه')}
    ${toggle('lyricsBg', 'پس‌زمینهٔ تار پشت متن آهنگ')}
    ${toggle('autoUpdate', 'بررسی خودکار به‌روزرسانی')}
    ${IS_ANDROID ? '' : toggle('trayClose', 'دکمهٔ بستن، برنامه رو به نوار وظیفه می‌بره')}
    <h3>نمایشگر موسیقی</h3>
    <div class="seg ob-viz">${VIZ.map(v => `<button data-ob-viz="${v}"${Z.S.vizStyle === v ? ' class="on"' : ''}>${v}</button>`).join('')}</div>
    ${IS_ANDROID ? '<p class="ob-dim ob-note">برای پخش بی‌وقفه تو پس‌زمینه، تو تنظیمات گوشی بهینه‌سازی باتری رو برای Zoro Player خاموش کن.</p>' : ''}`,
  done: () => `
    <div class="ob-logo">$ ready<span class="ob-cur">_</span></div>
    <h2>همه‌چی آماده‌ست</h2>
    <div class="ob-lib" id="obLib">${libLine()}</div>
    <p class="ob-lead">هر وقت خواستی از ⚙ تنظیمات همه‌چیز رو عوض کن. لذت ببر!</p>`,
};

function langSync() {
  let cur = 'fa'; try { cur = JSON.parse(localStorage.getItem('zp.lang')) === 'en' ? 'en' : 'fa'; } catch (_) {}
  $$('[data-ob-lang]', root).forEach(b => b.classList.toggle('on', b.dataset.obLang === cur));
}

function render() {
  const name = STEPS[step];
  const last = step === STEPS.length - 1;
  root.innerHTML = `
    <div class="ob-card" role="dialog" aria-modal="true">
      <div class="ob-top">
        <div class="ob-dots">${STEPS.map((_, i) => `<i class="${i === step ? 'on' : i < step ? 'past' : ''}"></i>`).join('')}</div>
        ${last ? '' : '<button class="ob-skip" id="obSkip">رد شدن</button>'}
      </div>
      <div class="ob-body">${view[name]()}</div>
      <div class="ob-foot">
        <button class="btn" id="obBack"${step ? '' : ' hidden'}>بازگشت</button>
        <button class="btn primary" id="obNext">${last ? 'شروع' : step === 0 ? 'بزن بریم' : 'بعدی'}</button>
      </div>
    </div>`;
  if (name === 'welcome') langSync();
  $('#obBack', root).onclick = () => { step--; render(); };
  $('#obNext', root).onclick = () => { if (last) finish(); else { step++; render(); } };
  const sk = $('#obSkip', root); if (sk) sk.onclick = finish;
  bind(name);
  const body = $('.ob-body', root); if (body) body.scrollTop = 0;
}

function bind(name) {
  if (name === 'welcome') {
    $$('[data-ob-lang]', root).forEach(b => b.onclick = () => {
      const t = document.querySelector(`[data-lang-set="${b.dataset.obLang}"]`); if (t) t.click();
      setTimeout(() => { render(); }, 50);
    });
  }
  if (name === 'theme') {
    $('#obThemes', root).onclick = e => {
      const b = e.target.closest('[data-ob-theme]'); if (!b) return;
      const orig = document.querySelector(`#themeChips [data-theme="${b.dataset.obTheme}"]`); if (orig) orig.click();
      setTimeout(() => {
        const g = $('#obThemes', root); if (g) g.innerHTML = themeGrid().replace(/data-theme=/g, 'data-ob-theme=');
        const gs = $('[data-ob-set="grayscale"]', root); if (gs) gs.checked = !!Z.S.grayscale;
      }, 30);
    };
  }
  if (name === 'music') {
    const upd = () => { const l = $('#obLib', root); if (l) l.innerHTML = libLine(); const f = $('#obFolders', root); if (f) f.innerHTML = Z.folders.map(p => `<li>${esc(p)}</li>`).join(''); };
    root._upd = upd;
    const perm = () => { const e = $('#obPerm', root); if (e) e.innerHTML = permLine(); };
    const scan = $('#obScan', root); if (scan) scan.onclick = async () => {
      scan.disabled = true;
      if (!hasPerm()) {
        try { N.requestAudioPermission(); } catch (_) {}
        for (let i = 0; i < 240 && !hasPerm(); i++) await new Promise(r => setTimeout(r, 500));   // wait for the system dialog (up to 2 min)
        perm();
        if (!hasPerm()) { scan.disabled = false; Z.toast(T('اجازه داده نشد؛ می‌تونی از تنظیمات گوشی بدی')); return; }
      }
      await Z.addDeviceMusic(false); scan.disabled = false; perm(); upd();
    };
    const fo = $('#obFolder', root); if (fo) fo.onclick = async () => { await Z.addFolder(); upd(); };
    const fi = $('#obFiles', root); if (fi) fi.onclick = async () => { await Z.addFiles(); upd(); };
  }
  if (name === 'prefs') {
    $$('[data-ob-set]', root).forEach(c => c.onchange = () => Z.setSetting(c.dataset.obSet, c.checked));
    $$('[data-ob-viz]', root).forEach(b => b.onclick = () => { Z.setSetting('vizStyle', b.dataset.obViz); $$('[data-ob-viz]', root).forEach(x => x.classList.toggle('on', x === b)); });
  }
  if (name === 'theme') $$('[data-ob-set]', root).forEach(c => c.onchange = () => { Z.setSetting(c.dataset.obSet, c.checked); setTimeout(() => { const g = $('#obThemes', root); if (g) g.innerHTML = themeGrid().replace(/data-theme=/g, 'data-ob-theme='); }, 30); });
}

function finish() {
  store.set('onboarded', true); setupDone();
  window.__zpOnboarding = false;
  if (root) { root.classList.add('out'); setTimeout(() => { root && root.remove(); root = null; }, 250); }
  document.removeEventListener('zp:lib', onLib);
}
const onLib = () => { if (root && root._upd) root._upd(); const l = $('#obLib', root); if (l) l.innerHTML = libLine(); };

function start() {
  if (root) return;
  step = 0;
  root = document.createElement('div'); root.id = 'ob';
  document.body.appendChild(root);
  document.addEventListener('zp:lib', onLib);
  document.addEventListener('zp:lang', () => { if (root) render(); });
  if (!localStorage.getItem('zp.lang') && !/^fa/i.test(navigator.language || 'fa')) { const t = document.querySelector('[data-lang-set="en"]'); if (t) t.click(); }
  render();
}
Z.runSetup = () => { document.removeEventListener('zp:lib', onLib); start(); };
const ready = fn => (document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', fn) : fn());
ready(() => { const b = $('#btnSetup'); if (b) b.onclick = () => { if (Z.closeSheets) Z.closeSheets(); Z.runSetup(); }; });
if (auto) ready(start);
})();
