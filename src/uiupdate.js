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
  const EVERY = 4 * 3600e3, sleep = ms => new Promise(r => setTimeout(r, ms));

  async function run() {
    // wait until the page has really come up (app.js sets __zpBooted)
    for (let i = 0; i < 40 && !window.__zpBooted; i++) await sleep(500);
    if (!window.__zpBooted) { log('app did not finish booting, no check'); return; }
    ls.set('zp.ui.n', '0');                                   // this boot worked: reset the failure counter
    let info = null;
    try { info = await inv('ui_info'); } catch { /* an app without the command */ }
    const m = meta();
    log('start: ' + (window.__zpOverride ? 'downloaded UI ' + window.__zpOverride : 'bundled UI') + ', app api ' + (info ? info.api + '/' + info.channel : 'n/a'));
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
})();
