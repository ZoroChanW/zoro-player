/* Link tracks: a direct audio URL (.mp3 …) or a page on SoundCloud / Spotify / YouTube / any site.
   Stored locally in `zp.links`; each one shows up in the library like a file (path = the URL, remote = true). */
(() => {
const Z = window.ZP; if (!Z) return;
const { store, toast, invoke, $, esc } = Z;
const T = window.T || (s => s);
const KIND = { direct: 'MP3', soundcloud: 'SoundCloud', spotify: 'Spotify', youtube: 'YouTube', web: 'Web' };
let links = store.get('links', []);
const save = () => store.set('links', links);
const asTrack = l => ({ path: l.url, title: l.title, artist: l.artist || '', album: l.album || KIND[l.kind] || '', duration: l.duration || 0, year: 0, genre: '', added: l.added || 0, remote: true, kind: l.kind, cover: l.cover || '' });
let temp = [];                                   // tracks from a playlist someone shared: playable now, saved only if the user keeps them
Z.setExtraTracks(() => links.map(asTrack).concat(temp.filter(t => !links.some(l => l.url === t.url)).map(asTrack)));
const norm = r => ({ url: r.url, kind: r.kind, title: r.title || r.url, artist: r.artist || '', album: r.album || '', cover: r.cover || '', duration: +r.duration || 0, added: Date.now(), pub: false });
Z.linksApi = {
  isLink: path => /^https?:\/\//i.test(path),
  get: url => links.find(l => l.url === url) || temp.find(l => l.url === url) || null,
  async addTemp(list) { temp = list.map(norm); await Z.rescan({ quiet: true }); return temp.map(l => l.url); },
  async keep(list) { let n = 0; for (const r of list) if (!links.some(l => l.url === r.url)) { links.push(norm(r)); n++; } save(); await Z.rescan({ quiet: true }); return n; },
};

/* purge links when the user removes them from the app (the library keeps its own "excluded" list too) */
const origRemove = Z.removeFromLibrary;
Z.removeFromLibrary = async paths => {
  const set = new Set(paths), n = links.length;
  links = links.filter(l => !set.has(l.url));
  if (links.length !== n) save();
  return origRemove(paths);
};

/* a direct link learns its real length the first time it plays */
Z.audio.addEventListener('loadedmetadata', () => {
  const t = Z.st.lib[Z.st.cur]; if (!t || !t.remote || t.kind !== 'direct') return;
  const d = Z.audio.duration, l = links.find(x => x.url === t.path);
  if (l && isFinite(d) && d > 0 && Math.abs((l.duration || 0) - d) > 1) { l.duration = d; t.duration = d; save(); }
});

const rescan = () => Z.rescan({ quiet: true });
if (links.length) setTimeout(rescan, 1500);   // the startup list comes from the cache: merge the links in

async function addLinkDialog() {
  const wrap = document.createElement('div'); wrap.className = 'lk-box';
  wrap.innerHTML = `<p class="hint">${esc(T('لینک مستقیم فایل (.mp3 …) یا لینک آهنگ از SoundCloud، Spotify، YouTube و بقیهٔ سایت‌ها. می‌تونی چند تا لینک رو هر کدوم تو یه خط بذاری.'))}</p>
    <textarea id="lkUrl" rows="4" dir="ltr" spellcheck="false" placeholder="https://…" autofocus></textarea>
    <div class="upd-status" id="lkMsg"></div>`;
  const ta = wrap.querySelector('#lkUrl'), msg = wrap.querySelector('#lkMsg');
  ta.addEventListener('keydown', e => e.stopPropagation());
  const ok = await Z.openModal({
    title: T('افزودن لینک آهنگ'), body: wrap, dismiss: true,
    buttons: [
      { label: T('لغو'), value: false },
      { label: T('افزودن'), primary: true, value: true, act: async () => {
        const urls = [...new Set(ta.value.split(/\s+/).map(x => x.trim()).filter(Boolean))];
        if (!urls.length) { msg.textContent = T('یه لینک وارد کن'); return false; }
        let added = 0, bad = 0;
        for (let i = 0; i < urls.length; i++) {
          const u = urls[i];
          if (links.some(l => l.url === u)) continue;
          msg.textContent = T('در حال خوندن اطلاعات لینک {i}/{n}…', { i: i + 1, n: urls.length });
          try {
            const r = await invoke('link_probe', { url: u });
            links.push({ url: r.url, kind: r.kind, title: r.title, artist: r.artist, album: r.album, cover: r.cover, duration: r.duration, added: Date.now(), pub: false });
            added++;
          } catch (e) { bad++; msg.textContent = String((e && e.message) || e); }
        }
        if (added) { save(); rescan(); }
        if (bad && !added) return false;
        toast(T('{n} لینک اضافه شد', { n: added }));
        return true;
      } },
    ],
  });
  return ok;
}
const btn = $('#btnAddLink');
if (btn) btn.addEventListener('click', addLinkDialog);
Z.addLinkDialog = addLinkDialog;
})();
