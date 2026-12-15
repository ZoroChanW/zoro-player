/* In-app playback for platform links (YouTube, SoundCloud) through their official embedded players.
   The embed is wrapped so the rest of the app keeps treating it like the normal <audio> element:
   paused / currentTime / duration / play() / pause() and the play, pause, timeupdate, ended events all work.
   (The embed's sound comes from the platform's own iframe, so the equaliser and the visualiser can't touch it.) */
(() => {
const Z = window.ZP; if (!Z) return;
const { toast } = Z;
const T = window.T || (s => s);
const lib = {};
const loadScript = src => lib[src] || (lib[src] = new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.async = true; s.onload = res; s.onerror = () => { delete lib[src]; rej(new Error('script')); }; document.head.appendChild(s); }));

function ytId(u) {
  try {
    const x = new URL(u), h = x.hostname.replace(/^www\./, '');
    if (h === 'youtu.be') return x.pathname.slice(1).split('/')[0];
    const v = x.searchParams.get('v'); if (v) return v;
    const m = /\/(shorts|embed|live)\/([\w-]{6,})/.exec(x.pathname); return m ? m[2] : '';
  } catch { return ''; }
}

let cur = null;   // { el, adapter, S, timer }

function box(show) {
  let b = document.getElementById('embedBox');
  if (!b) { b = document.createElement('div'); b.id = 'embedBox'; document.body.appendChild(b); }
  b.className = show ? 'show' : 'hid'; b.innerHTML = ''; return b;
}

async function ytAdapter(url, host, ev) {
  const id = ytId(url); if (!id) throw new Error('no video id');
  await loadScript('https://www.youtube.com/iframe_api');
  await new Promise(r => { if (window.YT && YT.Player) r(); else { const p = window.onYouTubeIframeAPIReady; window.onYouTubeIframeAPIReady = () => { if (p) p(); r(); }; } });
  const slot = document.createElement('div'); host.appendChild(slot);
  let p;
  await new Promise((res, rej) => {
    p = new YT.Player(slot, {
      width: '100%', height: '100%', videoId: id, playerVars: { playsinline: 1, rel: 0, modestbranding: 1 },
      events: {
        onReady: () => res(),
        onError: e => { ev.error(e && e.data); rej(new Error('yt ' + (e && e.data))); },
        onStateChange: e => { const s = e.data; if (s === 1) ev.play(); else if (s === 2) ev.pause(); else if (s === 0) ev.end(); },
      },
    });
    setTimeout(() => rej(new Error('timeout')), 15000);
  });
  return {
    play: () => p.playVideo(), pause: () => p.pauseVideo(), seek: s => p.seekTo(s, true),
    poll: () => ({ t: p.getCurrentTime() || 0, d: p.getDuration() || 0 }),
    destroy: () => { try { p.destroy(); } catch {} },
  };
}

async function scAdapter(url, host, ev) {
  await loadScript('https://w.soundcloud.com/player/api.js');
  const f = document.createElement('iframe');
  f.allow = 'autoplay'; f.src = 'https://w.soundcloud.com/player/?url=' + encodeURIComponent(url) + '&auto_play=false&visual=false&show_comments=false';
  host.appendChild(f);
  const w = SC.Widget(f); let t = 0, d = 0;
  await new Promise((res, rej) => {
    w.bind(SC.Widget.Events.READY, () => { w.getDuration(x => { d = (x || 0) / 1000; }); res(); });
    w.bind(SC.Widget.Events.ERROR, () => { ev.error('sc'); rej(new Error('sc')); });
    setTimeout(() => rej(new Error('timeout')), 15000);
  });
  w.bind(SC.Widget.Events.PLAY, () => { w.getDuration(x => { d = (x || 0) / 1000; }); ev.play(); });
  w.bind(SC.Widget.Events.PAUSE, () => ev.pause());
  w.bind(SC.Widget.Events.FINISH, () => ev.end());
  w.bind(SC.Widget.Events.PLAY_PROGRESS, e => { t = (e.currentPosition || 0) / 1000; });
  return {
    play: () => w.play(), pause: () => w.pause(), seek: s => { t = s; w.seekTo(s * 1000); },
    poll: () => ({ t, d }),
    destroy: () => { try { w.unbind(SC.Widget.Events.PLAY_PROGRESS); } catch {} },
  };
}

function stop() {
  if (!cur) return;
  const c = cur; cur = null; clearInterval(c.timer);
  try { c.adapter && c.adapter.destroy(); } catch {}
  const el = c.el;
  ['paused', 'currentTime', 'duration', 'ended'].forEach(k => { try { delete el[k]; } catch {} });
  delete el.play; delete el.pause; el._emb = false;
  const b = document.getElementById('embedBox'); if (b) { b.innerHTML = ''; b.className = 'hid'; }
}

/* returns true when the embed is playing/ready, false when it can't be used (caller falls back to opening the link) */
async function play(t, autoplay) {
  stop();
  const kind = t.kind;
  if (kind !== 'youtube' && kind !== 'soundcloud') return false;
  const el = Z.audio, S = { paused: true, time: 0, dur: 0, ended: false };
  const c = cur = { el, adapter: null, S, timer: 0 };
  const fire = n => el.dispatchEvent(new Event(n));
  const ev = {
    play: () => { S.paused = false; S.ended = false; fire('play'); fire('playing'); },
    pause: () => { if (S.ended) return; S.paused = true; fire('pause'); },
    end: () => { S.paused = true; S.ended = true; fire('pause'); fire('ended'); },
    error: () => {},
  };
  const host = box(kind === 'youtube');
  try {
    const mk = kind === 'youtube' ? ytAdapter : scAdapter;
    const a = await mk(t.path, host, ev);
    if (cur !== c) { a.destroy(); return false; }          // user moved on while it was loading
    c.adapter = a;
    Object.defineProperties(el, {
      paused: { get: () => S.paused, configurable: true },
      ended: { get: () => S.ended, configurable: true },
      duration: { get: () => S.dur || NaN, configurable: true },
      currentTime: { get: () => S.time, set: v => { S.time = +v || 0; a.seek(S.time); }, configurable: true },
    });
    el.play = () => { a.play(); return Promise.resolve(); };
    el.pause = () => { a.pause(); };
    el._emb = true;
    c.timer = setInterval(() => {
      const r = a.poll(); S.time = r.t;
      if (r.d && Math.abs(r.d - S.dur) > 0.5) { const first = !S.dur; S.dur = r.d; fire('durationchange'); if (first) fire('loadedmetadata'); }
      fire('timeupdate');
    }, 250);
    if (autoplay) a.play();
    return true;
  } catch (e) {
    console.warn('embed', e);
    if (cur === c) stop();
    return false;
  }
}

Z.playEmbed = play; Z.embedStop = stop;
})();
