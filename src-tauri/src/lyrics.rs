//! Lyrics lookup. Order: lyrics the person typed in by hand ("custom") → `.lrc`/`.txt` next to the file → lyrics embedded
//! in the tags (these two come after the cache / LRCLIB when "prefer online" is on) → local cache → LRCLIB (https://lrclib.net, free and open; only title / artist / album / duration are sent).

use lofty::prelude::*;
use lofty::tag::ItemKey;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::{Path, PathBuf};
use std::time::Duration;

const UA: &str = concat!("ZoroPlayer/", env!("CARGO_PKG_VERSION"), " (https://github.com/ZoroChanW/zoro-player)");
const NEG_TTL_SECS: u64 = 3 * 24 * 3600; // retry "not found" after 3 days

#[derive(Serialize, Deserialize, Clone, Default, Debug, PartialEq)]
pub struct Lyrics {
    /// "file" | "tag" | "cache" | "lrclib" | "none"
    pub source: String,
    pub synced: bool,
    pub text: String,
    pub instrumental: bool,
}

fn none() -> Lyrics {
    Lyrics { source: "none".into(), ..Default::default() }
}

/// UTF-8 (with/without BOM), UTF-16 (BOM) or — for old Persian files — Windows-1256.
pub fn decode_text(bytes: &[u8]) -> String {
    if bytes.starts_with(&[0xFF, 0xFE]) {
        return encoding_rs::UTF_16LE.decode(&bytes[2..]).0.into_owned();
    }
    if bytes.starts_with(&[0xFE, 0xFF]) {
        return encoding_rs::UTF_16BE.decode(&bytes[2..]).0.into_owned();
    }
    let b = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(bytes);
    match std::str::from_utf8(b) {
        Ok(s) => s.to_string(),
        Err(_) => encoding_rs::WINDOWS_1256.decode(b).0.into_owned(),
    }
}

/// True when some line starts with an `[mm:ss…]` time tag.
pub fn looks_synced(text: &str) -> bool {
    text.lines().any(|l| {
        let l = l.trim_start();
        let Some(rest) = l.strip_prefix('[') else { return false };
        let digits = rest.chars().take_while(|c| c.is_ascii_digit()).count();
        digits > 0 && rest[digits..].starts_with(':') && rest[digits + 1..].chars().next().map_or(false, |c| c.is_ascii_digit())
    })
}

fn from_text(source: &str, text: String) -> Option<Lyrics> {
    let text = text.replace("\r\n", "\n").replace('\r', "\n");
    if text.trim().is_empty() {
        return None;
    }
    Some(Lyrics { source: source.into(), synced: looks_synced(&text), text, instrumental: false })
}

fn local_file(path: &Path) -> Option<Lyrics> {
    for ext in ["lrc", "LRC", "txt"] {
        let p = path.with_extension(ext);
        if std::fs::metadata(&p).map(|m| m.len() > 2_000_000).unwrap_or(false) {
            continue;
        }
        if let Ok(b) = std::fs::read(&p) {
            if b.len() < 2_000_000 {
                if let Some(l) = from_text("file", decode_text(&b)) {
                    return Some(l);
                }
            }
        }
    }
    None
}

/// Hand-written lyrics live in the app's data folder (never inside the audio file), keyed by the track's path.
fn custom_path(dir: &Path, track: &str) -> PathBuf {
    dir.join("custom_lyrics").join(format!("{:016x}.txt", fnv(&track.to_lowercase().replace('\\', "/"))))
}

fn read_custom(dir: &Path, track: &str) -> Option<Lyrics> {
    let b = std::fs::read(custom_path(dir, track)).ok()?;
    from_text("custom", decode_text(&b))
}

/// Saves (or, for blank text, removes) the hand-written lyrics of a track.
pub fn save_custom(dir: &Path, track: &str, text: &str) -> Result<(), String> {
    let f = custom_path(dir, track);
    if text.trim().is_empty() {
        let _ = std::fs::remove_file(&f);
        return Ok(());
    }
    std::fs::create_dir_all(f.parent().unwrap()).map_err(|e| e.to_string())?;
    std::fs::write(&f, text.replace("\r\n", "\n")).map_err(|e| e.to_string())
}

/// A renamed file keeps its hand-written lyrics.
pub fn move_custom(dir: &Path, from: &str, to: &str) {
    let (a, b) = (custom_path(dir, from), custom_path(dir, to));
    if a != b && a.is_file() {
        let _ = std::fs::create_dir_all(b.parent().unwrap());
        let _ = std::fs::rename(&a, &b);
    }
}

fn embedded(path: &Path) -> Option<Lyrics> {
    let file = crate::library::read_tagged(path, false).ok()?;
    let tag = file.primary_tag().or_else(|| file.first_tag())?;
    let s = tag.get_string(&ItemKey::Lyrics)?;
    from_text("tag", s.to_string())
}

/// Stable (across Rust versions) FNV-1a hash for cache file names.
fn fnv(s: &str) -> u64 {
    let mut h: u64 = 0xcbf29ce484222325;
    for b in s.as_bytes() {
        h ^= *b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    h
}

fn norm(s: &str) -> String {
    s.trim().to_lowercase().replace('ي', "ی").replace('ك', "ک")
}

fn cache_file(dir: &Path, title: &str, artist: &str, duration: f64) -> PathBuf {
    let key = format!("{}|{}|{}", norm(artist), norm(title), (duration / 3.0).round() as i64);
    dir.join(format!("{:016x}.json", fnv(&key)))
}

fn now_secs() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

fn read_cache(f: &Path) -> Option<Lyrics> {
    let v: Value = serde_json::from_str(&std::fs::read_to_string(f).ok()?).ok()?;
    if v["none"].as_bool() == Some(true) {
        let ts = v["ts"].as_u64().unwrap_or(0);
        return if now_secs().saturating_sub(ts) < NEG_TTL_SECS { Some(none()) } else { None };
    }
    let mut l: Lyrics = serde_json::from_value(v["lyrics"].clone()).ok()?;
    l.source = "cache".into();
    Some(l)
}

fn write_cache(f: &Path, l: Option<&Lyrics>) {
    if let Some(d) = f.parent() {
        let _ = std::fs::create_dir_all(d);
    }
    let v = match l {
        Some(l) => serde_json::json!({ "none": false, "ts": now_secs(), "lyrics": l }),
        None => serde_json::json!({ "none": true, "ts": now_secs() }),
    };
    let _ = std::fs::write(f, v.to_string());
}

/// One LRCLIB result object → Lyrics (prefers the time-synced text).
pub fn pick(v: &Value) -> Option<Lyrics> {
    if v["instrumental"].as_bool() == Some(true) {
        return Some(Lyrics { source: "lrclib".into(), instrumental: true, ..Default::default() });
    }
    let synced = v["syncedLyrics"].as_str().map(str::trim).filter(|s| !s.is_empty());
    if let Some(s) = synced {
        return Some(Lyrics { source: "lrclib".into(), synced: true, text: s.to_string(), instrumental: false });
    }
    let plain = v["plainLyrics"].as_str().map(str::trim).filter(|s| !s.is_empty())?;
    Some(Lyrics { source: "lrclib".into(), synced: false, text: plain.to_string(), instrumental: false })
}

/// Best entry of a search result array: has lyrics, duration close to ours, synced first.
pub fn best_of(arr: &[Value], duration: f64) -> Option<Lyrics> {
    let mut best: Option<(f64, Lyrics)> = None;
    for v in arr {
        let Some(l) = pick(v) else { continue };
        let d = v["duration"].as_f64().unwrap_or(0.0);
        let diff = if duration > 0.0 && d > 0.0 { (d - duration).abs() } else { 0.0 };
        if duration > 0.0 && d > 0.0 && diff > 4.0 {
            continue;
        }
        let score = diff + if l.synced { 0.0 } else { 2.5 };
        if best.as_ref().map_or(true, |(s, _)| score < *s) {
            best = Some((score, l));
        }
    }
    best.map(|(_, l)| l)
}

const TLDS: &[&str] = &[
    "com", "ir", "net", "org", "info", "biz", "co", "me", "tv", "cc", "ws", "xyz", "online", "site", "club", "app",
    "fm", "ru", "in", "us", "uk", "de", "tk", "ml", "ga", "cf", "gq", "top", "link", "pro", "music", "pw", "to",
];

fn is_site(tok: &str) -> bool {
    let t = tok.trim_matches(|c: char| !c.is_alphanumeric() && c != '.' && c != '/' && c != ':').to_lowercase();
    if t.is_empty() {
        return false;
    }
    if t.starts_with("www.") || t.starts_with("http://") || t.starts_with("https://") {
        return true;
    }
    let host = t.split('/').next().unwrap_or("");
    let mut parts = host.split('.');
    let first = parts.next().unwrap_or("");
    let rest: Vec<&str> = parts.collect();
    !first.is_empty()
        && !rest.is_empty()
        && rest.iter().all(|p| !p.is_empty())
        && TLDS.contains(rest.last().unwrap())
        && host.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_')
}

/// Removes download-site signatures ("examplemusic.ir", "www.x.com", "(site.com)") from a tag value.
pub fn strip_sites(s: &str) -> String {
    let kept: Vec<&str> = s.split_whitespace().filter(|w| !is_site(w)).collect();
    let mut out = kept.join(" ");
    // dangling separators left behind: "Song - ", "| Artist"
    let sep = |c: char| c.is_whitespace() || matches!(c, '-' | '–' | '—' | '|' | '_' | ':' | '@' | '~' | '•' | ',');
    out = out.trim_matches(sep).to_string();
    for (o, c) in [("()", ""), ("[]", ""), ("{}", "")] {
        out = out.replace(o, c);
    }
    out.trim_matches(sep).to_string()
}

fn clean_title(t: &str) -> String {
    let mut out = String::new();
    let mut depth = 0;
    for c in t.chars() {
        match c {
            '(' | '[' => depth += 1,
            ')' | ']' => depth = (depth - 1).max(0),
            _ if depth == 0 => out.push(c),
            _ => {}
        }
    }
    out.trim().to_string()
}

async fn online(title: &str, artist: &str, album: &str, duration: f64) -> Result<Option<Lyrics>, String> {
    let client = reqwest::Client::builder().user_agent(UA).timeout(Duration::from_secs(8)).build().map_err(|e| e.to_string())?;
    let get = |url: String| {
        let c = client.clone();
        async move {
            let r = c.get(url).send().await.map_err(|e| e.to_string())?;
            let st = r.status();
            let body = r.text().await.map_err(|e| e.to_string())?;
            Ok::<_, String>((st.as_u16(), body))
        }
    };
    let dur = format!("{}", duration.round() as i64);
    // 1) exact lookup (needs artist + title)
    if !artist.is_empty() && !title.is_empty() {
        let mut params = vec![("track_name", title), ("artist_name", artist)];
        if !album.is_empty() {
            params.push(("album_name", album));
        }
        if duration >= 1.0 {
            params.push(("duration", dur.as_str()));
        }
        let url = reqwest::Url::parse_with_params("https://lrclib.net/api/get", &params).map_err(|e| e.to_string())?;
        let (code, body) = get(url.to_string()).await?;
        if code == 200 {
            if let Some(l) = serde_json::from_str::<Value>(&body).ok().as_ref().and_then(pick) {
                return Ok(Some(l));
            }
        } else if code != 404 {
            return Err(format!("lrclib {}", code));
        }
    }
    // 2) fuzzy search (also with the title stripped of "(feat…)"/"[Remix]" parts)
    let cleaned = clean_title(title);
    let mut tries: Vec<Vec<(&str, String)>> = Vec::new();
    if !artist.is_empty() {
        tries.push(vec![("track_name", title.to_string()), ("artist_name", artist.to_string())]);
        if !cleaned.is_empty() && cleaned != title {
            tries.push(vec![("track_name", cleaned.clone()), ("artist_name", artist.to_string())]);
        }
    }
    tries.push(vec![("q", if artist.is_empty() { title.to_string() } else { format!("{} {}", artist, cleaned.as_str()) })]);
    for p in tries {
        let url = reqwest::Url::parse_with_params("https://lrclib.net/api/search", &p).map_err(|e| e.to_string())?;
        let (code, body) = get(url.to_string()).await?;
        if code != 200 {
            if code == 404 {
                continue;
            }
            return Err(format!("lrclib {}", code));
        }
        if let Ok(Value::Array(arr)) = serde_json::from_str::<Value>(&body) {
            if let Some(l) = best_of(&arr, duration) {
                return Ok(Some(l));
            }
        }
    }
    Ok(None)
}

pub async fn find(
    cache_dir: Option<PathBuf>,
    data_dir: Option<PathBuf>,
    path: String,
    title: String,
    artist: String,
    album: String,
    duration: f64,
    go_online: bool,
    prefer_online: bool,
    refresh: bool,
) -> Result<Lyrics, String> {
    if let Some(l) = data_dir.as_deref().and_then(|d| read_custom(d, &path)) {
        return Ok(l);
    }
    let (title, artist, album) = (strip_sites(&title), strip_sites(&artist), strip_sites(&album));
    let p = PathBuf::from(&path);
    let p2 = p.clone();
    let local = tauri::async_runtime::spawn_blocking(move || local_file(&p2).or_else(|| embedded(&p2))).await.map_err(|e| e.to_string())?;
    // normally the file's own lyrics win; with "prefer online" they are only the fallback
    if !(prefer_online && go_online) {
        if let Some(l) = local {
            return Ok(l);
        }
    }
    let cf = cache_dir.map(|d| cache_file(&d.join("lyrics"), &title, &artist, duration));
    if !refresh {
        if let Some(l) = cf.as_deref().and_then(read_cache) {
            if l.source != "none" || local.is_none() {
                return Ok(l);
            }
        }
    }
    if !go_online {
        return Ok(none());
    }
    let res = match online(&title, &artist, &album, duration).await {
        Ok(r) => r,
        Err(e) => return local.ok_or(e),
    };
    if let Some(f) = &cf {
        write_cache(f, res.as_ref());
    }
    Ok(res.or(local).unwrap_or_else(none))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn synced_detection() {
        assert!(looks_synced("[ar:x]\n[00:12.50] hello"));
        assert!(looks_synced("[01:02] hi"));
        assert!(!looks_synced("[ar: Someone]\n[ti: Song]\nplain text"));
        assert!(!looks_synced("just text"));
    }

    #[test]
    fn decoding() {
        assert_eq!(decode_text("\u{FEFF}سلام".as_bytes()), "سلام");
        let (cp, _, _) = encoding_rs::WINDOWS_1256.encode("سلام");
        assert_eq!(decode_text(&cp), "سلام");
        let mut u16: Vec<u8> = vec![0xFF, 0xFE];
        for u in "hi سلام".encode_utf16() {
            u16.extend_from_slice(&u.to_le_bytes());
        }
        assert_eq!(decode_text(&u16), "hi سلام");
    }

    #[test]
    fn picks_synced_over_plain_and_checks_duration() {
        let arr: Vec<Value> = serde_json::from_str(
            r#"[{"duration":200,"plainLyrics":"a","syncedLyrics":null},
                {"duration":201,"plainLyrics":"b","syncedLyrics":"[00:01.00] b"},
                {"duration":300,"plainLyrics":"c","syncedLyrics":"[00:01.00] c"}]"#,
        )
        .unwrap();
        let l = best_of(&arr, 200.0).unwrap();
        assert!(l.synced && l.text.contains('b'));
        assert!(best_of(&arr, 500.0).is_none());
        let inst: Value = serde_json::from_str(r#"{"instrumental":true}"#).unwrap();
        assert!(pick(&inst).unwrap().instrumental);
    }

    #[test]
    fn site_signatures_removed() {
        assert_eq!(strip_sites("Song Name - examplemusic.ir"), "Song Name");
        assert_eq!(strip_sites("Artist (www.Example-Music.com)"), "Artist");
        assert_eq!(strip_sites("[examplemusic.ir] Artist"), "Artist");
        assert_eq!(strip_sites("نام آهنگ | example.ir"), "نام آهنگ");
        assert_eq!(strip_sites("Mr. Brightside"), "Mr. Brightside");
        assert_eq!(strip_sites("Vol.2 Remix"), "Vol.2 Remix");
        assert_eq!(strip_sites("https://x.com/abc Song"), "Song");
    }

    #[test]
    fn titles_and_cache_names() {
        assert_eq!(clean_title("Song (feat. X) [Remix]"), "Song");
        let d = Path::new("/c");
        assert_eq!(cache_file(d, "A", "B", 200.0), cache_file(d, " a ", "b", 201.0));
        assert_ne!(cache_file(d, "A", "B", 200.0), cache_file(d, "A2", "B", 200.0));
    }

    #[test]
    fn custom_lyrics_roundtrip_and_rename() {
        let d = std::env::temp_dir().join("zp-custom-lyrics-test");
        let _ = std::fs::remove_dir_all(&d);
        save_custom(&d, "C:\\Music\\a.mp3", "[00:01.00] hi\r\n[00:02.00] there").unwrap();
        let l = read_custom(&d, "c:/music/A.mp3").unwrap();
        assert!(l.synced && l.source == "custom" && !l.text.contains('\r'));
        move_custom(&d, "C:\\Music\\a.mp3", "C:\\Music\\b.mp3");
        assert!(read_custom(&d, "C:\\Music\\a.mp3").is_none());
        assert!(read_custom(&d, "C:\\Music\\b.mp3").is_some());
        save_custom(&d, "C:\\Music\\b.mp3", "  ").unwrap();
        assert!(read_custom(&d, "C:\\Music\\b.mp3").is_none());
        let _ = std::fs::remove_dir_all(&d);
    }
}
