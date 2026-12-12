//! SQLite cache of the track library. Scanning only re-reads tags of files whose
//! size / modification time changed, so start-up and re-scans of big libraries are fast.
use crate::library::{collect_files, read_many, Track};
use rusqlite::{params, Connection};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::UNIX_EPOCH;

/// Bump when the tag-reading logic changes so old cache rows are discarded.
const SCHEMA_VERSION: i64 = 2;

pub struct Db(Mutex<Connection>);

type Stamp = (i64, i64); // (size, mtime in ms)

fn stamp(p: &Path) -> Option<Stamp> {
    let m = std::fs::metadata(p).ok()?;
    let t = m.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_millis() as i64;
    Some((m.len() as i64, t))
}

impl Db {
    pub fn open(path: &Path) -> rusqlite::Result<Db> {
        if let Some(dir) = path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        Self::init(Connection::open(path)?)
    }

    pub fn memory() -> rusqlite::Result<Db> {
        Self::init(Connection::open_in_memory()?)
    }

    fn init(c: Connection) -> rusqlite::Result<Db> {
        let _ = c.pragma_update(None, "journal_mode", "WAL");
        let _ = c.pragma_update(None, "synchronous", "NORMAL");
        let v: i64 = c.query_row("PRAGMA user_version", [], |r| r.get(0)).unwrap_or(0);
        if v != SCHEMA_VERSION {
            c.execute_batch("DROP TABLE IF EXISTS tracks;")?;
        }
        c.execute_batch(
            "CREATE TABLE IF NOT EXISTS tracks (
                path TEXT PRIMARY KEY,
                size INTEGER NOT NULL,
                mtime INTEGER NOT NULL,
                title TEXT NOT NULL,
                artist TEXT NOT NULL,
                album TEXT NOT NULL,
                duration REAL NOT NULL,
                year INTEGER NOT NULL DEFAULT 0,
                genre TEXT NOT NULL DEFAULT '',
                added INTEGER NOT NULL DEFAULT 0
            );",
        )?;
        c.pragma_update(None, "user_version", SCHEMA_VERSION)?;
        Ok(Db(Mutex::new(c)))
    }

    fn load_all(&self) -> HashMap<String, (Stamp, Track)> {
        let c = match self.0.lock() {
            Ok(c) => c,
            Err(_) => return HashMap::new(),
        };
        let mut out = HashMap::new();
        if let Ok(mut st) = c.prepare("SELECT path,size,mtime,title,artist,album,duration,year,genre,added FROM tracks") {
            if let Ok(rows) = st.query_map([], |r| {
                let path: String = r.get(0)?;
                Ok((
                    path.clone(),
                    ((r.get::<_, i64>(1)?, r.get::<_, i64>(2)?),
                     Track { path, title: r.get(3)?, artist: r.get(4)?, album: r.get(5)?, duration: r.get(6)?, year: r.get(7)?, genre: r.get(8)?, added: r.get(9)? }),
                ))
            }) {
                for row in rows.flatten() {
                    out.insert(row.0, row.1);
                }
            }
        }
        out
    }

    fn save(&self, upserts: &[(Stamp, Track)], deletes: &[String]) {
        let mut c = match self.0.lock() {
            Ok(c) => c,
            Err(_) => return,
        };
        let Ok(tx) = c.transaction() else { return };
        for (s, t) in upserts {
            let _ = tx.execute(
                "INSERT INTO tracks(path,size,mtime,title,artist,album,duration,year,genre,added) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)
                 ON CONFLICT(path) DO UPDATE SET size=?2,mtime=?3,title=?4,artist=?5,album=?6,duration=?7,year=?8,genre=?9,added=?10",
                params![t.path, s.0, s.1, t.title, t.artist, t.album, t.duration, t.year, t.genre, t.added],
            );
        }
        for p in deletes {
            let _ = tx.execute("DELETE FROM tracks WHERE path=?1", params![p]);
        }
        let _ = tx.commit();
    }

    /// Tracks already known for these folders / files, without touching the disk.
    pub fn cached(&self, paths: &[String]) -> Vec<Track> {
        let roots: Vec<PathBuf> = paths.iter().map(PathBuf::from).collect();
        let mut v: Vec<Track> = self
            .load_all()
            .into_values()
            .map(|(_, t)| t)
            .filter(|t| roots.iter().any(|r| Path::new(&t.path).starts_with(r)))
            .collect();
        v.sort_by_key(|t| t.path.to_lowercase());
        v
    }

    /// Walks the folders, re-reads only new / changed files, drops vanished ones.
    pub fn scan(&self, paths: &[String], progress: impl Fn(usize, usize), batch_out: impl Fn(&[Track]), log: impl Fn(String)) -> Vec<Track> {
        let t0 = std::time::Instant::now();
        let files = collect_files(paths);
        let t_walk = t0.elapsed().as_millis();
        let known = self.load_all();
        let t_db = t0.elapsed().as_millis() - t_walk;
        let mut result: Vec<Option<Track>> = vec![None; files.len()];
        let mut stale: Vec<(usize, Stamp)> = Vec::new();
        for (i, f) in files.iter().enumerate() {
            let key = f.to_string_lossy().to_string();
            match (stamp(f), known.get(&key)) {
                (Some(s), Some((cs, t))) if *cs == s => result[i] = Some(t.clone()),
                (Some(s), _) => stale.push((i, s)),
                (None, _) => {}
            }
        }
        // what we already know is shown right away, before the slow part (reading new files) starts
        let early: Vec<Track> = result.iter().flatten().cloned().collect();
        for c in early.chunks(600) {
            batch_out(c);
        }
        // new / changed files are read in batches: results are saved as we go (an interrupted first scan
        // keeps its progress) and the UI gets a counter
        let total = stale.len();
        log(format!("scan: walk {t_walk} ms, db {t_db} ms, {} files, {} cached, {total} to read", files.len(), files.len() - total));
        let mut done = 0usize;
        let mut all_upserts = 0usize;
        // the first batches are tiny so the first tracks show up within a moment; later ones are big (fewer DB writes)
        let big = if cfg!(target_os = "android") { 320 } else { 160 };
        let mut sizes = [16usize, 32, 64, 128].into_iter();
        let mut at = 0usize;
        while at < total {
            let n = sizes.next().unwrap_or(big).min(big).min(total - at);
            let batch = &stale[at..at + n];
            at += n;
            let tb = std::time::Instant::now();
            let batch_files: Vec<PathBuf> = batch.iter().map(|(i, _)| files[*i].clone()).collect();
            let fresh = read_many(&batch_files);
            let mut upserts: Vec<(Stamp, Track)> = Vec::with_capacity(fresh.len());
            for ((i, s), t) in batch.iter().zip(fresh) {
                result[*i] = Some(t.clone());
                upserts.push((*s, t));
            }
            all_upserts += upserts.len();
            self.save(&upserts, &[]);
            let shown: Vec<Track> = upserts.iter().map(|(_, t)| t.clone()).collect();
            batch_out(&shown);
            done += batch.len();
            progress(done, total);
            log(format!("scan: batch of {} read in {} ms ({done}/{total}, {} ms since start)", batch.len(), tb.elapsed().as_millis(), t0.elapsed().as_millis()));
        }

        // rows that no longer exist: under a scanned folder but not found, or an explicit file that is gone
        let found: HashSet<String> = files.iter().map(|f| f.to_string_lossy().to_string()).collect();
        let roots: Vec<PathBuf> = paths.iter().map(PathBuf::from).collect();
        let deletes: Vec<String> = known
            .keys()
            .filter(|k| !found.contains(*k))
            .filter(|k| {
                let kp = Path::new(k);
                // never treat an unplugged / unreadable folder as "all its tracks were deleted"
                roots.iter().any(|r| kp == r.as_path() || (r.is_dir() && std::fs::read_dir(r).is_ok() && kp.starts_with(r)))
            })
            .cloned()
            .collect();
        if !deletes.is_empty() {
            self.save(&[], &deletes);
        }
        let _ = all_upserts;
        result.into_iter().flatten().collect()
    }
}

#[cfg(test)]
mod big_tests {
    use super::*;
    /// `cargo test --lib big_library -- --ignored --nocapture`: how the scan copes with 20 000 files (cached re-scan, JSON size)
    #[test]
    #[ignore]
    fn big_library() {
        let dir = std::env::temp_dir().join(format!("zp-big-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        for a in 0..200 {
            let d = dir.join(format!("Album{a}"));
            std::fs::create_dir_all(&d).unwrap();
            for t in 0..100 {
                std::fs::write(d.join(format!("Track {t}.mp3")), b"x").unwrap();
            }
        }
        let db = Db::memory().unwrap();
        let p = vec![dir.to_string_lossy().to_string()];
        let t = std::time::Instant::now();
        let first = db.scan(&p, |_, _| {}, |_| {}, |_| {});
        println!("first scan: {} tracks in {} ms", first.len(), t.elapsed().as_millis());
        let t = std::time::Instant::now();
        let second = db.scan(&p, |_, _| {}, |_| {}, |_| {});
        println!("cached re-scan: {} tracks in {} ms", second.len(), t.elapsed().as_millis());
        let t = std::time::Instant::now();
        let c = db.cached(&p);
        println!("cached(): {} tracks in {} ms", c.len(), t.elapsed().as_millis());
        let t = std::time::Instant::now();
        let js = serde_json::to_string(&second).unwrap();
        println!("json: {} KB in {} ms", js.len() / 1024, t.elapsed().as_millis());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
