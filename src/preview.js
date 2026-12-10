(() => {
  const tracks = [
    ['Midnight Tape','Lumen','Night Drive',243],['Resonance','Aurelia','Tidal',212],['Afterimage','Marlowe','Copper Sky',258],
    ['Sunset Signal','Kite & Key','Static Bloom',237],['دلتنگی','سهراب','تنهایی',301],['Velvet Static','The Velvet Hour','Paper Moons',353],
    ['A Quiet Orbit','Lumen','Night Drive',224],['Intro','Aurelia','Tidal',127]
  ].concat([['Neon Harbor','Lumen',  'Night Drive',212],['Glass Rivers','Aurelia','Tidal',187],['Paper Moons','The Velvet Hour','Paper Moons',243],['Static Bloom','Kite & Key','Static Bloom',198],['Afterglow','Lumen','Night Drive',226],['Low Tide','Aurelia','Tidal',264],['Copper Sky','Marlowe','Copper Sky',205],['Slow Orbit','Kite & Key','Static Bloom',231],['Cinder','The Velvet Hour','Paper Moons',189],['Harbor Lights','Marlowe','Copper Sky',247],['شبانه','سهراب','تنهایی',221],['Halcyon','Lumen','Night Drive',208],['Wildfire','Aurelia','Tidal',195],['Monsoon','Marlowe','Copper Sky',253],['Pale Blue','Kite & Key','Static Bloom',217],['Ember','The Velvet Hour','Paper Moons',202],['Tessellate','Lumen','Night Drive',239],['Driftwood','Aurelia','Tidal',184],['Solstice','Marlowe','Copper Sky',268],['Nocturne','The Velvet Hour','Paper Moons',226],['Meridian','Kite & Key','Static Bloom',199],['Silverline','Lumen','Night Drive',214],['Undertow','Aurelia','Tidal',233],['Parallax','Marlowe','Copper Sky',191],['Lantern','The Velvet Hour','Paper Moons',248],['Mirage','Kite & Key','Static Bloom',207],['Zenith','Lumen','Night Drive',222],['Fathom','Aurelia','Tidal',256],['Kestrel','Marlowe','Copper Sky',201],['Evergreen','The Velvet Hour','Paper Moons',236]]).map((t,i)=>({path:`C:\\Music\\Chill\\${String(i+1).padStart(2,'0')}.mp3`,title:t[0],artist:t[1],album:t[2],duration:t[3]}));
  function wav(){const sr=8000,n=sr*150,b=new ArrayBuffer(44+n*2),v=new DataView(b);const w=(o,s)=>[...s].forEach((c,i)=>v.setUint8(o+i,c.charCodeAt(0)));
    w(0,'RIFF');v.setUint32(4,36+n*2,true);w(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,sr,true);v.setUint32(28,sr*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);w(36,'data');v.setUint32(40,n*2,true);return b;}
  async function cover(path){
    let s=0;for(const ch of (path||''))s=(s*31+ch.charCodeAt(0))>>>0; const rnd=()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;};
    const hue=Math.floor(rnd()*360),c=document.createElement('canvas');c.width=c.height=400;const g=c.getContext('2d');
    const gr=g.createLinearGradient(0,0,400,400);gr.addColorStop(0,`hsl(${hue},75%,${20+rnd()*25}%)`);gr.addColorStop(1,`hsl(${hue+50},80%,${45+rnd()*25}%)`);g.fillStyle=gr;g.fillRect(0,0,400,400);
    const style=Math.floor(rnd()*4);
    if(style===0){for(let i=0;i<7;i++){g.strokeStyle=`hsla(${hue+30},90%,80%,${.15+i*.08})`;g.lineWidth=6;g.beginPath();g.arc(200+rnd()*40-20,220,30+i*26,0,7);g.stroke();}}
    else if(style===1){for(let i=-8;i<14;i++){g.fillStyle=`hsla(${hue+90},80%,70%,${.08+rnd()*.25})`;g.beginPath();g.moveTo(i*40,0);g.lineTo(i*40+24,0);g.lineTo(i*40+224,400);g.lineTo(i*40+200,400);g.fill();}}
    else if(style===2){g.fillStyle=`hsl(${hue+20},95%,75%)`;g.beginPath();g.arc(200,170,85,0,7);g.fill();g.fillStyle=`hsl(${hue+200},60%,12%)`;g.fillRect(0,250,400,150);for(let i=0;i<6;i++){g.fillStyle=`hsla(${hue+20},95%,75%,${.5-i*.07})`;g.fillRect(70+i*8,262+i*20,260-i*16,6);}}
    else{for(let x=0;x<5;x++)for(let y=0;y<5;y++){if(rnd()>.45){g.fillStyle=`hsla(${hue+rnd()*80},85%,${55+rnd()*30}%,.85)`;g.fillRect(40+x*64,40+y*64,56,56);}}}
    const b=await new Promise(r=>c.toBlob(r,'image/png'));return await b.arrayBuffer();}
  let wavUrl = null;
  const handlers = {};
  const lib = () => tracks.map((t, k) => ({ ...t, year: 2015 + (k % 10), genre: 'Electronic', added: Date.now() - k * 5 * 864e5 }));
  window.__TAURI__ = {
    core: {
      convertFileSrc: () => (wavUrl = wavUrl || URL.createObjectURL(new Blob([wav()], { type: 'audio/wav' }))),
      invoke: async (cmd, a) => {
        if (cmd === 'cached_library' || cmd === 'scan_paths') return lib();
        if (cmd === 'read_audio') return wav();
        if (cmd === 'prepare_stream') return true;
        if (cmd === 'read_cover' || cmd === 'read_thumb') return await cover(a.path);
        if (cmd === 'app_version') return '1.11.0';
        if (cmd === 'get_lyrics') return { source: 'lrclib', synced: true, instrumental: false, text: '[00:00.50]Sample line one\n[00:20.00]Sample line two\n[00:40.00]Sample line three' };
        if (cmd === 'get_replaygain') return { track_gain: 0, album_gain: null, track_peak: 0.9, album_peak: null };
        if (cmd === 'take_open_paths') return [];
        return null;
      },
    },
    event: { listen: async (n, f) => { (handlers[n] = handlers[n] || []).push(f); return () => {}; }, emit: async () => {}, emitTo: async () => {} },
    window: { getCurrentWindow: () => ({ minimize() {}, toggleMaximize() {}, close() {}, onMoved() {} }) },
  };
  /* the frame must not talk to the native side (media notification, permission dialogs, setup state) */
  try { delete window.ZoroNative; } catch (_) {}
  try { Object.defineProperty(window, 'ZoroNative', { value: undefined, configurable: true, writable: true }); } catch (_) {}
  /* never touch the real data: the preview runs on an in-memory copy of the settings */
  const real = (() => { try { return parent.localStorage; } catch (_) { return null; } })();
  const mem = new Map();
  ['zp.settings', 'zp.lang'].forEach(k => { try { const v = real && real.getItem(k); if (v != null) mem.set(k, v); } catch (_) {} });
  mem.set('zp.folders', JSON.stringify(['C:\\Music\\Preview'])); mem.set('zp.onboarded', 'true'); mem.set('zp.resume', 'false');
  const shim = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: k => { mem.delete(k); }, clear: () => mem.clear(), key: i => [...mem.keys()][i] || null, get length() { return mem.size; } };
  Object.defineProperty(window, 'localStorage', { configurable: true, get: () => shim });
  /* silent + muted, but with a moving spectrum so the visualizer looks alive */
  const _play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () { this.muted = true; return _play.call(this); };
  if (window.AnalyserNode) {
    AnalyserNode.prototype.getByteFrequencyData = function (a) {
      const t = performance.now() / 1000, n = a.length;
      for (let i = 0; i < n; i++) { const x = i / n; a[i] = Math.max(0, Math.min(255, 255 * (Math.exp(-x * 5) * (.55 + .45 * Math.sin(t * 5 + i * .35)) * (.7 + .3 * Math.sin(t * 1.3 + i * .05))))); }
    };
    AnalyserNode.prototype.getByteTimeDomainData = function (a) { const t = performance.now() / 1000; for (let i = 0; i < a.length; i++) a[i] = 128 + 60 * Math.sin(i * .12 + t * 6) * Math.sin(i * .013 + t); };
  }
  /* the setup wizard (parent) drives this frame */
  addEventListener('message', e => {
    const d = e.data || {}; const Z = window.ZP; if (!Z) return;
    if (d.t === 'set' && d.s) { Object.assign(Z.S, d.s); Z.setSetting('theme', d.s.theme); }
    if (d.t === 'view') document.documentElement.dataset.view = d.v;
  });
  const start = () => {
    const Z = window.ZP;
    if (!Z || !Z.st.lib.length) return setTimeout(start, 200);
    Z.playIndex(2, { autoplay: true, startAt: 41 }).then(() => { try { Z.audio.muted = true; Z.audio.play().catch(() => {}); } catch (_) {} });
    parent.postMessage({ t: 'pv-ready' }, '*');
  };
  addEventListener('load', () => setTimeout(start, 300));
})();
