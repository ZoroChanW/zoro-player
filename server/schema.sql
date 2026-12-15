CREATE TABLE IF NOT EXISTS playlists (
  id        TEXT PRIMARY KEY,          -- the share code, e.g. K7M2QX9P
  name      TEXT NOT NULL,
  descr     TEXT NOT NULL DEFAULT '',
  author    TEXT NOT NULL DEFAULT '',
  tracks    TEXT NOT NULL,             -- JSON array of {url,kind,title,artist,album,cover,duration}
  n         INTEGER NOT NULL,
  public    INTEGER NOT NULL DEFAULT 0,
  edit_hash TEXT NOT NULL,             -- sha-256 of the secret edit key (the key stays on the owner's device)
  reports   INTEGER NOT NULL DEFAULT 0,
  plays     INTEGER NOT NULL DEFAULT 0,
  created   INTEGER NOT NULL,
  updated   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pub ON playlists (public, updated DESC);
CREATE TABLE IF NOT EXISTS hits (        -- tiny per-IP rate limiter
  k TEXT PRIMARY KEY, n INTEGER NOT NULL, t INTEGER NOT NULL
);
