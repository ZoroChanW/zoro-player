//! SQLite cache of the track library. Scanning only re-reads tags of files whose
//! size / modification time changed, so start-up and re-scans of big libraries are fast.
use crate::library::{collect_files, is_audio, read_many, Track};
use rusqlite::{params, Connection};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::UNIX_EPOCH;

/// Bump when the tag-reading logic changes so old cache rows are discarded.
const SCHEMA_VERSION: i64 = 2;

pub struct Db(Mutex<Connection>);

type Stamp = (i64, i64); // (size, mtime in ms)

/// Same size and same modification second (MediaStore only knows seconds, the file system knows milliseconds).
fn same_stamp(a: Stamp, b: Stamp) -> bool {
    a.0 == b.0 && a.1 / 1000 == b.1 / 1000
}

/// One audio file as Android's MediaStore lists it (written to a JSON file by the Kotlin side).
#[derive(serde::Deserialize, Default)]
#[serde(default)]
pub struct MsEntry {
    p: String,   // path
    s: i64,      // size, bytes
    m: i64,      // modified, seconds
    ad: i64,     // added, seconds
    t: String,   // title
    a: String,   // artist
    al: String,  // album
    d: i64,      // duration, ms
    y: i64,      // year
    g: String,   // genre
}

fn ms_text(v: &str) -> String {
    let v = v.trim();
    if v.eq_ignore_ascii_case("<unknown>") { String::new() } else { v.to_string() }
}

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

    /// Fast Android scan: the file list (with tags) comes from MediaStore instead of walking the storage, so only the
    /// database is consulted. New / changed files take their tags from MediaStore (files it could not time are read
    /// from disk). Files MediaStore does not list (e.g. .nomedia folders) stay as long as they exist; a full walk
    /// (`scan`) finds them. Returns None when the list cannot be used, so the caller falls back to the walk.
    pub fn scan_listed(&self, file: &Path, paths: &[String], progress: impl Fn(usize, usize), batch_out: impl Fn(&[Track]), log: impl Fn(String)) -> Option<Vec<Track>> {
        let t0 = std::time::Instant::now();
        let entries: Vec<MsEntry> = serde_json::from_reader(std::io::BufReader::new(std::fs::File::open(file).ok()?)).ok()?;
        let roots: Vec<PathBuf> = paths.iter().map(PathBuf::from).collect();
        let entries: Vec<MsEntry> = entries
            .into_iter()
            .filter(|e| {
                let p = Path::new(&e.p);
                is_audio(p) && roots.iter().any(|r| p.starts_with(r))
            })
            .collect();
        let known = self.load_all();
        let mut result: Vec<Track> = Vec::with_capacity(entries.len());
        let mut listed: HashSet<&str> = HashSet::with_capacity(entries.len());
        let mut fresh: Vec<(Stamp, Track, bool)> = Vec::new(); // (stamp, track, needs a real tag read)
        for e in &entries {
            listed.insert(e.p.as_str());
            let st: Stamp = (e.s, e.m * 1000);
            match known.get(&e.p) {
                Some((cs, t)) if same_stamp(*cs, st) => result.push(t.clone()),
                _ => {
                    let stem = Path::new(&e.p).file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
                    let title = if e.t.trim().is_empty() { stem } else { e.t.trim().to_string() };
                    let added = if e.ad > 0 { e.ad * 1000 } else { e.m * 1000 };
                    let t = Track { path: e.p.clone(), title, artist: ms_text(&e.a), album: ms_text(&e.al), duration: e.d as f64 / 1000.0, year: e.y.clamp(0, 9999) as u32, genre: ms_text(&e.g), added };
                    fresh.push((st, t, e.d <= 0));
                }
            }
        }
        // known files MediaStore does not list: keep them while they exist, forget them once they are gone
        let mut deletes: Vec<String> = Vec::new();
        for (k, (_, t)) in known.iter() {
            if listed.contains(k.as_str()) || !roots.iter().any(|r| Path::new(k).starts_with(r)) {
                continue;
            }
            if Path::new(k).exists() {
                result.push(t.clone());
            } else {
                deletes.push(k.clone());
            }
        }
        let n_cached = result.len();
        for c in result.chunks(600) {
            batch_out(c);
        }
        let total = fresh.len();
        log(format!("scan(mediastore): list {} ms, {} listed, {n_cached} cached, {total} new/changed, {} gone", t0.elapsed().as_millis(), entries.len(), deletes.len()));
        let mut done = 0usize;
        let mut sizes = [64usize, 128, 256].into_iter();
        let mut at = 0usize;
        while at < total {
            let n = sizes.next().unwrap_or(500).min(total - at);
            let batch = &mut fresh[at..at + n];
            at += n;
            // files whose duration MediaStore could not tell: read the real tags
            let deep: Vec<usize> = (0..batch.len()).filter(|i| batch[*i].2).collect();
            if !deep.is_empty() {
                let files: Vec<PathBuf> = deep.iter().map(|i| PathBuf::from(&batch[*i].1.path)).collect();
                for (i, t) in deep.iter().zip(read_many(&files)) {
                    batch[*i].1 = Track { added: batch[*i].1.added, ..t };
                }
            }
            let upserts: Vec<(Stamp, Track)> = batch.iter().map(|(s, t, _)| (*s, t.clone())).collect();
            self.save(&upserts, &[]);
            let shown: Vec<Track> = upserts.iter().map(|(_, t)| t.clone()).collect();
            batch_out(&shown);
            result.extend(shown);
            done += n;
            progress(done, total);
        }
        if !deletes.is_empty() {
            self.save(&[], &deletes);
        }
        result.sort_by_key(|t| t.path.to_lowercase());
        log(format!("scan(mediastore): done in {} ms", t0.elapsed().as_millis()));
        Some(result)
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
                (Some(s), Some((cs, t))) if same_stamp(*cs, s) => result[i] = Some(t.clone()),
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
mod listed_tests {
    use super::*;
    #[test]
    fn mediastore_list_scan() {
        let dir = std::env::temp_dir().join(format!("zp-ms-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let a = dir.join("a.mp3");
        let b = dir.join("b.mp3");
        let hidden = dir.join("h.mp3");
        std::fs::write(&a, b"xxxx").unwrap();
        std::fs::write(&b, b"xxxxxx").unwrap();
        std::fs::write(&hidden, b"x").unwrap();
        let list = dir.join("ms.json");
        let js = |extra: &str| format!(r#"[{{"p":"{a}","s":4,"m":100,"ad":90,"t":"Song A","a":"Art","al":"<unknown>","d":200000,"y":2001,"g":"Rock"}},
            {{"p":"{b}","s":6,"m":100,"t":"B","a":"<unknown>","d":0}}{extra}]"#, a = a.to_string_lossy().replace('\\', "/"), b = b.to_string_lossy().replace('\\', "/"));
        std::fs::write(&list, js("")).unwrap();
        let db = Db::memory().unwrap();
        let roots = vec![dir.to_string_lossy().to_string()];
        let r = db.scan_listed(&list, &roots, |_, _| {}, |_| {}, |_| {}).unwrap();
        assert_eq!(r.len(), 2);
        let ta = r.iter().find(|t| t.title == "Song A").unwrap();
        assert_eq!((ta.artist.as_str(), ta.album.as_str(), ta.duration, ta.year, ta.added), ("Art", "", 200.0, 2001, 90000));
        // second run: everything is cached; a file MediaStore does not list stays while it exists, a vanished one is dropped
        db.save(&[((1, 0), Track { path: hidden.to_string_lossy().to_string(), title: "H".into(), artist: String::new(), album: String::new(), duration: 1.0, year: 0, genre: String::new(), added: 0 }),
                  ((1, 0), Track { path: dir.join("gone.mp3").to_string_lossy().to_string(), title: "G".into(), artist: String::new(), album: String::new(), duration: 1.0, year: 0, genre: String::new(), added: 0 })], &[]);
        let r2 = db.scan_listed(&list, &roots, |_, _| {}, |_| {}, |_| {}).unwrap();
        assert_eq!(r2.len(), 3, "a, b and the unlisted-but-existing h");
        assert!(!db.load_all().contains_key(&dir.join("gone.mp3").to_string_lossy().to_string()));
        // a bad list means "fall back to the walk"
        std::fs::write(&list, "nope").unwrap();
        assert!(db.scan_listed(&list, &roots, |_, _| {}, |_| {}, |_| {}).is_none());
        let _ = std::fs::remove_dir_all(&dir);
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
