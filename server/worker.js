/* Zoro Player online playlists — a tiny Cloudflare Worker + D1 (both have a free plan).
   No accounts: whoever creates a playlist gets a secret edit key (kept on their device) and a share code.
   Public playlists are listed in Explore; private ones only open with the code. Only links + text are stored, never audio. */
const MAX_TRACKS = 300, MAX_BODY = 400_000;
const LIMITS = { create: [12, 3600], report: [20, 3600], read: [600, 60] };   // [count, seconds] per IP
const CODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS', 'access-control-allow-headers': 'content-type,x-edit-key' };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...cors } });
const err = (m, s = 400) => json({ error: m }, s);
const now = () => Math.floor(Date.now() / 1000);
const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const rnd = n => { const a = crypto.getRandomValues(new Uint8Array(n)); return [...a].map(b => CODE[b % CODE.length]).join(''); };
const clip = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);

async function limit(env, req, kind) {
  const ip = req.headers.get('cf-connecting-ip') || 'x', [max, win] = LIMITS[kind];
  const k = kind + ':' + (await sha(ip)).slice(0, 16), t = now();
  const row = await env.DB.prepare('SELECT n,t FROM hits WHERE k=?').bind(k).first();
  if (!row || t - row.t > win) { await env.DB.prepare('INSERT OR REPLACE INTO hits(k,n,t) VALUES(?,?,?)').bind(k, 1, t).run(); return true; }
  if (row.n >= max) return false;
  await env.DB.prepare('UPDATE hits SET n=n+1 WHERE k=?').bind(k).run();
  return true;
}

function cleanTracks(arr) {
  if (!Array.isArray(arr) || !arr.length) return null;
  const out = [];
  for (const t of arr.slice(0, MAX_TRACKS)) {
    let u; try { u = new URL(String(t.url)); } catch { continue; }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') continue;
    out.push({
      url: u.href.slice(0, 600), kind: ['direct', 'soundcloud', 'spotify', 'youtube', 'web'].includes(t.kind) ? t.kind : 'web',
      title: clip(t.title, 150), artist: clip(t.artist, 100), album: clip(t.album, 100),
      cover: /^https:\/\//.test(t.cover || '') ? String(t.cover).slice(0, 600) : '', duration: Math.max(0, Math.min(86400, +t.duration || 0)),
    });
  }
  return out.length ? out : null;
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    const url = new URL(req.url), parts = url.pathname.split('/').filter(Boolean);
    try {
      if (parts[0] === 'explore' && req.method === 'GET') {
        if (!(await limit(env, req, 'read'))) return err('slow down', 429);
        const q = clip(url.searchParams.get('q'), 60).replace(/[%_]/g, ''), page = Math.max(0, +url.searchParams.get('page') || 0);
        const sort = url.searchParams.get('sort') === 'plays' ? 'plays DESC' : 'updated DESC';
        const like = '%' + q + '%';
        const r = await env.DB.prepare(`SELECT id,name,descr,author,n,plays,updated FROM playlists WHERE public=1 AND reports<5 AND (name LIKE ? OR author LIKE ? OR descr LIKE ?) ORDER BY ${sort} LIMIT 21 OFFSET ?`).bind(like, like, like, page * 20).all();
        const rows = r.results || [];
        return json({ items: rows.slice(0, 20), more: rows.length > 20 });
      }
      if (parts[0] === 'p' && parts.length === 1 && req.method === 'POST') {
        if (!(await limit(env, req, 'create'))) return err('too many playlists, try later', 429);
        const raw = await req.text(); if (raw.length > MAX_BODY) return err('too big', 413);
        const b = JSON.parse(raw), tracks = cleanTracks(b.tracks), name = clip(b.name, 60);
        if (!name || !tracks) return err('name and at least one valid link are required');
        const id = rnd(8), key = rnd(24) + rnd(24), t = now();
        await env.DB.prepare('INSERT INTO playlists(id,name,descr,author,tracks,n,public,edit_hash,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?)')
          .bind(id, name, clip(b.descr, 200), clip(b.author, 40), JSON.stringify(tracks), tracks.length, b.public ? 1 : 0, await sha(key), t, t).run();
        return json({ id, editKey: key });
      }
      if (parts[0] === 'p' && parts.length >= 2) {
        const id = parts[1].toUpperCase().replace(/[^A-Z0-9]/g, '');
        const row = await env.DB.prepare('SELECT * FROM playlists WHERE id=?').bind(id).first();
        if (!row) return err('not found', 404);
        const isOwner = async () => (await sha(req.headers.get('x-edit-key') || '')) === row.edit_hash;
        if (parts.length === 2 && req.method === 'GET') {
          if (!(await limit(env, req, 'read'))) return err('slow down', 429);
          if (row.reports >= 5 && !(await isOwner())) return err('removed', 410);
          env.DB.prepare('UPDATE playlists SET plays=plays+1 WHERE id=?').bind(id).run();
          return json({ id: row.id, name: row.name, descr: row.descr, author: row.author, public: !!row.public, tracks: JSON.parse(row.tracks), updated: row.updated, owner: await isOwner() });
        }
        if (parts.length === 2 && req.method === 'PUT') {
          if (!(await isOwner())) return err('forbidden', 403);
          const raw = await req.text(); if (raw.length > MAX_BODY) return err('too big', 413);
          const b = JSON.parse(raw), tracks = b.tracks ? cleanTracks(b.tracks) : JSON.parse(row.tracks);
          if (!tracks) return err('no valid links');
          await env.DB.prepare('UPDATE playlists SET name=?,descr=?,author=?,tracks=?,n=?,public=?,updated=? WHERE id=?')
            .bind(clip(b.name, 60) || row.name, b.descr == null ? row.descr : clip(b.descr, 200), b.author == null ? row.author : clip(b.author, 40), JSON.stringify(tracks), tracks.length, b.public == null ? row.public : (b.public ? 1 : 0), now(), id).run();
          return json({ ok: true });
        }
        if (parts.length === 2 && req.method === 'DELETE') {
          if (!(await isOwner())) return err('forbidden', 403);
          await env.DB.prepare('DELETE FROM playlists WHERE id=?').bind(id).run();
          return json({ ok: true });
        }
        if (parts[2] === 'report' && req.method === 'POST') {
          if (!(await limit(env, req, 'report'))) return err('slow down', 429);
          await env.DB.prepare('UPDATE playlists SET reports=reports+1 WHERE id=?').bind(id).run();
          return json({ ok: true });
        }
      }
      return err('not found', 404);
    } catch (e) { return err('bad request', 400); }
  },
};
