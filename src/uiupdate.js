/* Silent front-end updates (see src-tauri/src/uiupdate.rs). Nothing here is ever shown to the person: it checks quietly a
   few seconds after start, stores a newer signed UI for the NEXT start, and gives up silently on any problem. */
(() => {
  const inv = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
  if (!inv) return;
  const ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } },
               set: (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } },
               del: k => { try { localStorage.removeItem(k); } catch { /* ignore */ } } };
  const log = m => { try { if (window.ZoroNative && ZoroNative.diagLog) ZoroNative.diagLog('ui: ' + m); } catch { /* ignore */ } };
  const meta = () => { try { return JSON.parse(ls.get('zp.ui.meta') || 'null'); } catch { return null; } };
  const drop = why => { log('dropping the downloaded UI (' + why + ')'); ls.del('zp.ui.doc'); ls.del('zp.ui.meta'); };
  const EVERY = 30 * 60e3, sleep = ms => new Promise(r => setTimeout(r, ms));

  async function run() {
    // wait until the page has really come up (app.js sets __zpBooted)
    for (let i = 0; i < 40 && !window.__zpBooted; i++) await sleep(500);
    if (!window.__zpBooted) { log('app did not finish booting, no check'); return; }
    ls.set('zp.ui.n', '0');                                   // this boot worked: reset the failure counter
    let info = null;
    try { info = await inv('ui_info'); } catch { /* an app without the command */ }
    const m = meta();
    if (info && info.channel === 'beta') document.documentElement.classList.add('zp-beta');   // developer options exist only in test builds
    log('start: ' + (window.__zpOverride ? 'downloaded UI ' + window.__zpOverride : 'bundled UI') + ', app api ' + (info ? info.api + '/' + info.channel : 'n/a'));
    if (info && info.build && m && m.build < info.build) {   // the app was updated and carries a newer UI than the downloaded one
      drop('older than the UI bundled in this app');
      if (window.__zpOverride) { location.reload(); return; }
    }
    if (window.__zpOverride) {
      // running a downloaded UI: it must fit this app, otherwise go back to the bundled one
      if (!info || !m || m.api > info.api || m.channel !== info.channel) { drop('does not fit this app'); return; }
    }
    if (!info || ls.get('zp.ui.auto') === '0') { log('no check (' + (info ? 'turned off' : 'ui_info missing') + ')'); return; }
    if (navigator.onLine === false) { log('offline, no check'); return; }
    const last = +ls.get('zp.ui.chk') || 0;
    if (Date.now() - last < EVERY) { log('checked ' + Math.round((Date.now() - last) / 60000) + ' min ago, next check later'); return; }
    await sleep(6000);                                        // never compete with start-up work
    ls.set('zp.ui.chk', String(Date.now()));
    log('checking for a newer UI…');
    try {
      const have = (m && m.build) || 0;
      const b = await inv('ui_fetch', { have });
      if (!b || !b.doc) { log('checked: nothing newer than ' + have); return; }
      if (ls.set('zp.ui.doc', b.doc)) { ls.set('zp.ui.meta', JSON.stringify({ build: b.build, api: b.api, channel: b.channel })); ls.set('zp.ui.n', '0'); log('new UI ' + b.build + ' ready for the next start'); }
      else { ls.del('zp.ui.doc'); log('no room to keep the new UI'); }
    } catch (e) { log('check failed: ' + (e && e.message || e)); ls.del('zp.ui.chk'); /* offline, rate-limited, bad signature …: try again at the next start */ }
  }
  run();

  // manual check from Settings → Developer options: resolves {state, msg}
  window.ZPUI = {
    info: async () => { let i = null; try { i = await inv('ui_info'); } catch { /* ignore */ } const m = meta();
      return { running: window.__zpOverride || 0, pending: m ? m.build : 0, api: i && i.api, channel: i && i.channel, auto: ls.get('zp.ui.auto') !== '0' }; },
    setAuto: on => ls.set('zp.ui.auto', on ? '1' : '0'),
    stock: () => { drop('asked from settings'); },
    check: async () => {
      try {
        const m = meta(); const have = Math.max((m && m.build) || 0, +window.__zpOverride || 0);
        log('manual check…');
        const b = await inv('ui_fetch', { have });
        ls.set('zp.ui.chk', String(Date.now()));
        if (!b || !b.doc) {
          const pend = meta();                      // already downloaded by the automatic check, but this page is still running the old one
          if (pend && pend.build > (+window.__zpOverride || 0)) { log('manual: pending UI ' + pend.build + ' → reload'); return { state: 'new', msg: 'UI جدید آماده بود' }; }
          return { state: 'none', msg: 'UI به‌روزه — چیز جدیدی نیست' };
        }
        if (!ls.set('zp.ui.doc', b.doc)) return { state: 'err', msg: 'جا برای ذخیره نبود' };
        ls.set('zp.ui.meta', JSON.stringify({ build: b.build, api: b.api, channel: b.channel })); ls.set('zp.ui.n', '0');
        log('manual: new UI ' + b.build + ' ready'); return { state: 'new', msg: 'UI جدید دانلود شد' };
      } catch (e) { log('manual check failed: ' + (e && e.message || e)); return { state: 'err', msg: 'نشد: ' + (e && e.message || e) }; }
    },
  };
})();
(() => {
  const $ = id => document.getElementById(id);
  const T = x => (window.T ? window.T(x) : x);
  async function paint() {
    if (!window.ZPUI || !$('devUiInfo')) return;
    const i = await window.ZPUI.info();
    $('devUiInfo').textContent = T('در حال اجرا') + ': ' + (i.running ? 'UI ' + i.running : T('UI داخلی برنامه')) + ' · ' + T('کانال') + ': ' + (i.channel || '—') + (i.pending && i.pending !== i.running ? ' · ' + T('آماده برای اجرا') + ': ' + i.pending : '');
    $('devUiAuto').checked = i.auto;
    $('devUiReload').hidden = !(i.pending && i.pending !== i.running);
  }
  document.addEventListener('click', async e => {
    const t = e.target.closest && e.target.closest('#devUiCheck,#devUiReload,#devUiStock,#setTabs button[data-tab=dev]'); if (!t) return;
    if (t.matches('[data-tab]')) { paint(); return; }
    if (t.id === 'devUiReload') { location.reload(); return; }
    if (t.id === 'devUiStock') { window.ZPUI.stock(); $('devUiMsg').textContent = T('UI داخلی برمی‌گرده — برنامه رو دوباره باز کن'); setTimeout(() => location.reload(), 600); return; }
    t.disabled = true; $('devUiMsg').textContent = T('در حال بررسی…');
    const r = await window.ZPUI.check(); $('devUiMsg').textContent = T(r.msg); t.disabled = false; paint();
  });
  document.addEventListener('change', e => { if (e.target.id === 'devUiAuto') window.ZPUI.setAuto(e.target.checked); });
})();
