/* Zone editor (phone): the pencil on the player screen outlines the parts of the player (cover, text, buttons, progress bar…);
   touch one and just its settings slide in right there, so the player can be shaped while looking at it.
   The controls are the real settings controls (moved into the panel and put back afterwards), so everything stays in sync with
   the Settings page. */
(() => {
  const root = document.documentElement;
  const $ = (s, r = document) => r.querySelector(s);
  const T = window.T || (x => x);
  const CAP = { coverShape: 'شکل کاور', vizStyle: 'سبک ویژوالایزر', vizColor: 'رنگ ویژوالایزر', vizBars: 'تعداد میله‌ها', themeChips: 'پوسته‌های آماده', coverSize: null };
  const ZONES = [
    { id: 'cover', label: 'کاور', els: ['#coverBeat'], keys: ['coverShape', 'coverSize'], dock: 'bot' },
    { id: 'text', label: 'نوشته‌ها', els: ['#npTitle', '#npArtist', '#npAlbum'], keys: ['fontScale', 'fontFamily', 'm_inv'], dock: 'bot' },
    { id: 'viz', label: 'ویژوالایزر', els: [], keys: ['vizStyle', 'vizColor', 'vizBars', 'vizSens'], dock: 'top' },
    { id: 'prog', label: 'نوار پیشرفت', els: ['.seek-row'], keys: ['m_prog'], dock: 'top' },
    { id: 'btns', label: 'دکمه‌ها', els: ['.ctl-main'], keys: ['m_ctl', 'm_gest'], dock: 'top' },
    { id: 'bg', label: 'پس‌زمینه و رنگ', els: [], keys: ['themeChips', 'bgMode', 'bgBlur', 'bgBright', 'accentMode', 'accent', 'm_now', 'glass', 'radius'], dock: 'bot' },
  ];
  let tick = 0, on = false, ov = null, panel = null, cur = null, moved = [];

  const visible = e => { if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4; };
  function union(sels) {
    let a = null;
    for (const s of sels) { const e = $(s); if (!visible(e)) continue; const r = e.getBoundingClientRect(); a = a ? { l: Math.min(a.l, r.left), t: Math.min(a.t, r.top), r: Math.max(a.r, r.right), b: Math.max(a.b, r.bottom) } : { l: r.left, t: r.top, r: r.right, b: r.bottom }; }
    return a;
  }
  function ctrlNode(k) {
    if (k === 'themeChips') return $('#themeChips');
    const el = document.querySelector('[data-set="' + k + '"]'); if (!el) return null;
    return el.closest('.mrow, .field, label.switch') || el;
  }
  function restore() { for (const m of moved) m.ph.replaceWith(m.node); moved = []; }
  function showZone(id) {
    const z = ZONES.find(x => x.id === id); if (!z) return;
    restore(); cur = id;
    const body = $('.ze-body', panel); body.textContent = '';
    for (const k of z.keys) {
      const node = ctrlNode(k); if (!node) continue;
      const cap = CAP[k];
      if (cap) { const c = document.createElement('div'); c.className = 'ze-cap'; c.textContent = T(cap); body.appendChild(c); }
      const ph = document.createComment('ze'); node.replaceWith(ph); moved.push({ node, ph }); body.appendChild(node);
    }
    panel.className = z.dock; panel.hidden = false; ov.classList.add('sel');
    const ttl = $('.ze-title', panel); if (ttl) ttl.textContent = T(z.label);
    $$('.ze-chips button').forEach(b => b.classList.toggle('on', b.dataset.z === id));
    $$('.ze-hit').forEach(h => h.classList.toggle('on', h.dataset.z === id));
    body.scrollTop = 0; place();
  }
  // popover: sits right next to the zone (above it for the lower half of the screen, below it for the upper half), fixed docks for the zones that have no box
  function place() {
    if (!panel || cur == null) return;
    const z = ZONES.find(x => x.id === cur), u = union(z.els), vh = innerHeight;
    const barB = (parseFloat(getComputedStyle(root).getPropertyValue('--top')) || 0) + 48 + 46;
    panel.style.top = panel.style.bottom = ''; panel.style.maxHeight = '';
    if (!u) { panel.classList.add('dock'); return; }
    panel.classList.remove('dock');
    const above = (u.t + u.b) / 2 > vh * 0.55;
    if (above) { const room = u.t - barB - 10; panel.style.bottom = (vh - u.t + 8) + 'px'; panel.style.maxHeight = Math.max(150, Math.min(vh * .5, room)) + 'px'; }
    else { const room = vh - u.b - 18; panel.style.top = (u.b + 8) + 'px'; panel.style.maxHeight = Math.max(150, Math.min(vh * .5, room)) + 'px'; }
  }

  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  function closePanel() { restore(); cur = null; if (ov) ov.classList.remove('sel'); if (panel) panel.hidden = true; $$('.ze-hit').forEach(h => h.classList.remove('on')); $$('.ze-chips button').forEach(b => b.classList.remove('on')); }
  function layout() {
    if (!ov) return;
    for (const z of ZONES) {
      const u = union(z.els); let h = ov.querySelector('.ze-hit[data-z=' + z.id + ']');
      if (!u) { if (h) h.remove(); continue; }
      if (!h) { h = document.createElement('div'); h.dataset.z = z.id; const b = document.createElement('b'); b.textContent = T(z.label); h.appendChild(b); ov.appendChild(h); }
      h.className = 'ze-hit' + (z.id === cur ? ' on' : '');
      h.style.cssText = `left:${u.l - 6}px;top:${u.t - 4}px;width:${u.r - u.l + 12}px;height:${u.b - u.t + 8}px`;
    }
  }
  function start() {
    if (on || !root.classList.contains('mobile') || root.dataset.view !== 'now') return;
    on = true; root.classList.add('m-editing');
    ov = document.createElement('div'); ov.className = 'ze-ov';
    ov.innerHTML = `<div class="ze-bar"><span>${T('حالت ویرایش — یه بخش رو لمس کن')}</span><button class="ze-done">${T('تمام')}</button></div><div class="ze-chips">${ZONES.map(z => `<button data-z="${z.id}">${T(z.label)}</button>`).join('')}</div>`;
    panel = document.createElement('div'); panel.id = 'zoneEd'; panel.hidden = true;
    panel.innerHTML = `<div class="ze-head"><b class="ze-title"></b><button class="ze-min" aria-label="close">✕</button></div><div class="ze-body"></div>`;
    document.body.append(ov, panel);
    layout(); tick = setInterval(() => { layout(); place(); }, 200);   // the lyrics line and animations move things around
    ov.addEventListener('click', e => {
      if (e.target.closest('.ze-done')) { stop(); return; }
      const h = e.target.closest('.ze-hit'); if (h) { showZone(h.dataset.z); return; }
      const c = e.target.closest('.ze-chips button'); if (c) { showZone(c.dataset.z); return; }
      if (e.target.closest('.ze-bar,.ze-chips')) return;
      showZone('bg');                            // anywhere else = the background
    });
    panel.addEventListener('click', e => {
      if (e.target.closest('.ze-min')) closePanel(); });
  }
  function stop() {
    if (!on) return;
    clearInterval(tick); closePanel(); on = false; root.classList.remove('m-editing');
    if (ov) ov.remove(); if (panel) panel.remove(); ov = panel = null;
  }
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#npEdit')) { e.preventDefault(); start(); } });
  window.addEventListener('resize', () => { if (on) layout(); });
  new MutationObserver(() => { if (on && root.dataset.view !== 'now') stop(); }).observe(root, { attributes: true, attributeFilter: ['data-view'] });
  window.ZoneEdit = { start, stop };
})();
