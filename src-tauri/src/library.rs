//! Library logic that does not depend on Tauri: scanning folders, reading and
//! writing tags, cover lookup, renaming files, opening Explorer.
//! Keeping it separate lets it be compiled and tested without a WebView.

use lofty::config::{ParseOptions, ParsingMode, WriteOptions};
use lofty::file::FileType;
use lofty::picture::{Picture, PictureType};
use lofty::prelude::*;
use lofty::probe::Probe;
use lofty::tag::{ItemKey, Tag};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;
use walkdir::WalkDir;

/// Formats the embedded WebView2 (Chromium) can decode.
pub const EXTS: &[&str] = &[
    "mp3", "flac", "wav", "ogg", "oga", "opus", "m4a", "aac", "weba", "webm",
    // decoded in Rust (Symphonia) or through ffmpeg
    "wma", "ape", "wv", "aif", "aiff", "aifc", "caf", "mka", "mpc", "tta",
];
const COVER_NAMES: &[&str] = &["cover", "folder", "front", "album", "albumart", "artwork"];
const COVER_EXTS: &[&str] = &["jpg", "jpeg", "png", "webp"];
/// Cover images the user may embed (lofty detects the type from the bytes).
pub const EMBED_IMAGE_EXTS: &[&str] = &["jpg", "jpeg", "png"];

#[derive(Serialize, Clone)]
pub struct Track {
    pub path: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration: f64,
    /// release year, 0 = unknown
    pub year: u32,
    pub genre: String,
    /// when the file appeared (creation time, falls back to mtime), ms since epoch
    pub added: i64,
}

pub fn is_audio(p: &Path) -> bool {
    p.extension()
        .and_then(|e| e.to_str())
        .map(|e| EXTS.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

pub fn is_embed_image(p: &Path) -> bool {
    p.extension()
        .and_then(|e| e.to_str())
        .map(|e| EMBED_IMAGE_EXTS.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

fn basic_track(path: &Path) -> Track {
    let stem = path
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default();
    Track {
        path: path.to_string_lossy().to_string(),
        title: stem,
        artist: String::new(),
        album: String::new(),
        duration: 0.0,
        year: 0,
        genre: String::new(),
        added: file_added(path),
    }
}

fn file_added(path: &Path) -> i64 {
    std::fs::metadata(path)
        .ok()
        .and_then(|m| m.created().or_else(|_| m.modified()).ok())
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// Opens a file with lenient tag parsing: a malformed frame (e.g. a bad ID3 timestamp) is skipped
/// instead of making the whole file unreadable.
pub fn read_tagged(path: &Path, cover: bool) -> lofty::error::Result<lofty::file::TaggedFile> {
    read_tagged_ex(path, cover).map(|(t, _)| t)
}

/// Like [`read_tagged`], plus a flag telling that the tags were so damaged (e.g. "Text decoding: Found invalid encoding")
/// that they had to be ignored: the file is then opened without tags, so it still plays and its tags can be rewritten.
pub fn read_tagged_ex(path: &Path, cover: bool) -> lofty::error::Result<(lofty::file::TaggedFile, bool)> {
    let opts = ParseOptions::new().parsing_mode(ParsingMode::Relaxed).read_cover_art(cover);
    match Probe::open(path)?.options(opts).read() {
        Ok(t) => Ok((t, false)),
        Err(first) => {
            let bare = ParseOptions::new().parsing_mode(ParsingMode::Relaxed).read_tags(false);
            match Probe::open(path)?.options(bare).read() {
                Ok(t) => Ok((t, true)),
                Err(_) => Err(first),
            }
        }
    }
}

pub fn read_meta(path: &Path) -> Track {
    let mut t = basic_track(path);
    {
        if let Ok(tagged) = read_tagged(path, false) {
            t.duration = tagged.properties().duration().as_secs_f64();
            if let Some(tag) = tagged.primary_tag().or_else(|| tagged.first_tag()) {
                if let Some(v) = tag.title() {
                    if !v.trim().is_empty() {
                        t.title = v.trim().to_string();
                    }
                }
                if let Some(v) = tag.artist() {
                    t.artist = v.trim().to_string();
                }
                if let Some(v) = tag.album() {
                    t.album = v.trim().to_string();
                }
                if let Some(v) = tag.genre() {
                    t.genre = v.trim().to_string();
                }
                if let Some(y) = tag.year() {
                    t.year = y;
                }
            }
        }
    }
    t
}

fn safe_meta(path: &Path) -> Track {
    catch_unwind(AssertUnwindSafe(|| read_meta(path))).unwrap_or_else(|_| basic_track(path))
}

/// Every audio file under the given folders / explicit files, sorted by path.
pub fn collect_files(paths: &[String]) -> Vec<PathBuf> {
    let mut seen: HashSet<PathBuf> = HashSet::new();
    let mut files: Vec<PathBuf> = Vec::new();
    for raw in paths {
        let p = PathBuf::from(raw);
        if p.is_dir() {
            // skip hidden folders (.thumbnails, .trash …) and Android's per-app data dirs: huge, never music, and very slow on phone storage
            let walker = WalkDir::new(&p).follow_links(true).into_iter().filter_entry(|e| {
                if e.depth() == 0 || !e.file_type().is_dir() {
                    return true;
                }
                let n = e.file_name().to_string_lossy();
                !(n.starts_with('.') || (e.depth() == 1 && n == "Android"))
            });
            for entry in walker.filter_map(|e| e.ok()) {
                if entry.file_type().is_file() && is_audio(entry.path()) {
                    let pb = entry.into_path();
                    if seen.insert(pb.clone()) {
                        files.push(pb);
                    }
                }
            }
        } else if p.is_file() && is_audio(&p) && seen.insert(p.clone()) {
            files.push(p);
        }
    }
    files.sort_by_key(|p| p.to_string_lossy().to_lowercase());
    files
}

/// Reads tags of many files in parallel (order preserved). Threads pull the next file from a shared counter, so one slow
/// file never leaves the others idle. On Android the shared storage is I/O-latency bound (FUSE), so it uses many more threads.
pub fn read_many(files: &[PathBuf]) -> Vec<Track> {
    use std::sync::atomic::{AtomicUsize, Ordering};
    if files.is_empty() {
        return Vec::new();
    }
    let cpus = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4);
    let threads = if cfg!(target_os = "android") { (cpus * 3).clamp(8, 24) } else { cpus.clamp(1, 8) }.min(files.len());
    let next = AtomicUsize::new(0);
    let mut out: Vec<Option<Track>> = vec![None; files.len()];
    std::thread::scope(|s| {
        let handles: Vec<_> = (0..threads)
            .map(|_| {
                s.spawn(|| {
                    let mut mine: Vec<(usize, Track)> = Vec::new();
                    loop {
                        let i = next.fetch_add(1, Ordering::Relaxed);
                        if i >= files.len() {
                            break;
                        }
                        mine.push((i, safe_meta(&files[i])));
                    }
                    mine
                })
            })
            .collect();
        for h in handles {
            if let Ok(v) = h.join() {
                for (i, t) in v {
                    out[i] = Some(t);
                }
            }
        }
    });
    out.into_iter().enumerate().map(|(i, t)| t.unwrap_or_else(|| basic_track(&files[i]))).collect()
}

#[allow(dead_code)]
pub fn scan_blocking(paths: Vec<String>) -> Vec<Track> {
    read_many(&collect_files(&paths))
}

fn embedded_cover(path: &Path) -> Option<Vec<u8>> {
    let tagged = read_tagged(path, true).ok()?;
    let mut first: Option<Vec<u8>> = None;
    for tag in tagged.tags() {
        for pic in tag.pictures() {
            if pic.pic_type() == PictureType::CoverFront {
                return Some(pic.data().to_vec());
            }
            if first.is_none() {
                first = Some(pic.data().to_vec());
            }
        }
    }
    first
}

pub fn find_cover(path: &Path) -> Option<Vec<u8>> {
    if let Some(b) = embedded_cover(path) {
        if !b.is_empty() {
            return Some(b);
        }
    }
    let dir = path.parent()?;
    for name in COVER_NAMES {
        for ext in COVER_EXTS {
            let f = dir.join(format!("{name}.{ext}"));
            if f.is_file() {
                if let Ok(b) = std::fs::read(&f) {
                    return Some(b);
                }
            }
        }
    }
    None
}

// ───────────────────────── info ─────────────────────────

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackInfo {
    pub path: String,
    pub file_stem: String,
    pub ext: String,
    pub format: String,
    pub size: u64,
    pub modified: Option<u64>,
    pub writable: bool,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub album_artist: String,
    pub genre: String,
    pub comment: String,
    pub year: Option<u32>,
    pub track: Option<u32>,
    pub duration: f64,
    pub bitrate: Option<u32>,
    pub sample_rate: Option<u32>,
    pub channels: Option<u8>,
    pub bit_depth: Option<u8>,
    pub has_embedded_cover: bool,
    pub tags_damaged: bool,
}

fn format_name(ft: FileType) -> String {
    match ft {
        FileType::Mpeg => "MP3".into(),
        FileType::Flac => "FLAC".into(),
        FileType::Opus => "Opus".into(),
        FileType::Vorbis => "Ogg Vorbis".into(),
        FileType::Mp4 => "M4A / AAC".into(),
        FileType::Wav => "WAV".into(),
        FileType::Aac => "AAC".into(),
        other => format!("{other:?}"),
    }
}

/// Android (scoped storage) reports files as writable even when opening them for writing is denied: try it.
fn is_writable(path: &Path, meta: &std::fs::Metadata) -> bool {
    if meta.permissions().readonly() {
        return false;
    }
    #[cfg(target_os = "android")]
    {
        return std::fs::OpenOptions::new().write(true).open(path).is_ok();
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = path;
        true
    }
}

pub fn track_info(path: &Path) -> Result<TrackInfo, String> {
    let meta = std::fs::metadata(path).map_err(|e| e.to_string())?;
    let (tagged, tags_damaged) = read_tagged_ex(path, true).map_err(|e| e.to_string())?;
    let props = tagged.properties();
    let tag = tagged.primary_tag().or_else(|| tagged.first_tag());

    let txt = |v: Option<std::borrow::Cow<'_, str>>| v.map(|c| c.trim().to_string()).unwrap_or_default();
    let (title, artist, album, genre, comment, year, track, album_artist) = match tag {
        Some(t) => (
            txt(t.title()),
            txt(t.artist()),
            txt(t.album()),
            txt(t.genre()),
            txt(t.comment()),
            t.year(),
            t.track(),
            t.get_string(&ItemKey::AlbumArtist)
                .map(|s| s.trim().to_string())
                .unwrap_or_default(),
        ),
        None => Default::default(),
    };

    let bitrate = props.audio_bitrate().or_else(|| props.overall_bitrate());
    Ok(TrackInfo {
        path: path.to_string_lossy().to_string(),
        file_stem: path
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_default(),
        ext: path
            .extension()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_default(),
        format: format_name(tagged.file_type()),
        size: meta.len(),
        modified: meta
            .modified()
            .ok()
            .and_then(|m| m.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_secs()),
        writable: is_writable(path, &meta),
        title,
        artist,
        album,
        album_artist,
        genre,
        comment,
        year,
        track,
        duration: props.duration().as_secs_f64(),
        bitrate,
        sample_rate: props.sample_rate(),
        channels: props.channels(),
        bit_depth: props.bit_depth(),
        has_embedded_cover: tagged.tags().iter().any(|t| !t.pictures().is_empty()),
        tags_damaged,
    })
}

// ───────────────────────── editing ─────────────────────────

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TagEdit {
    pub file_stem: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub album_artist: String,
    pub genre: String,
    pub comment: String,
    pub year: Option<u32>,
    pub track: Option<u32>,
    pub cover_path: Option<String>,
    pub remove_cover: bool,
}

#[derive(Serialize)]
pub struct EditResult {
    pub track: Track,
    pub warning: Option<String>,
}

fn sanitize_stem(s: &str) -> Result<String, String> {
    let t = s.trim().trim_end_matches(['.', ' ']).to_string();
    if t.is_empty() {
        return Err("نام فایل نباید خالی باشد".into());
    }
    if t.chars().any(|c| c.is_control() || "\\/:*?\"<>|".contains(c)) {
        return Err("نام فایل نباید شامل این نویسه‌ها باشد:  \\ / : * ? \" < > |".into());
    }
    if t.chars().count() > 180 {
        return Err("نام فایل خیلی طولانی است".into());
    }
    let head = t.split('.').next().unwrap_or("").to_ascii_uppercase();
    let reserved = matches!(head.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || ((head.starts_with("COM") || head.starts_with("LPT"))
            && head.len() == 4
            && head.as_bytes()[3].is_ascii_digit()
            && head.as_bytes()[3] != b'0');
    if reserved {
        return Err("این نام در ویندوز رزرو شده است".into());
    }
    Ok(t)
}

fn apply_edit(tag: &mut Tag, e: &TagEdit) -> Result<(), String> {
    // Accessor setters need a unique borrow each, so keep them sequential.
    let v = e.title.trim();
    if v.is_empty() { tag.remove_title(); } else { tag.set_title(v.to_string()); }
    let v = e.artist.trim();
    if v.is_empty() { tag.remove_artist(); } else { tag.set_artist(v.to_string()); }
    let v = e.album.trim();
    if v.is_empty() { tag.remove_album(); } else { tag.set_album(v.to_string()); }
    let v = e.genre.trim();
    if v.is_empty() { tag.remove_genre(); } else { tag.set_genre(v.to_string()); }
    let v = e.comment.trim();
    if v.is_empty() { tag.remove_comment(); } else { tag.set_comment(v.to_string()); }
    let v = e.album_artist.trim();
    if v.is_empty() {
        tag.remove_key(&ItemKey::AlbumArtist);
    } else {
        tag.insert_text(ItemKey::AlbumArtist, v.to_string());
    }
    match e.year {
        Some(y) => tag.set_year(y),
        None => tag.remove_year(),
    }
    match e.track {
        Some(n) => tag.set_track(n),
        None => tag.remove_track(),
    }

    apply_cover(tag, e)?;
    Ok(())
}

/// Applies the cover part of an edit (remove and/or replace) to one tag.
fn apply_cover(tag: &mut Tag, e: &TagEdit) -> Result<(), String> {
    if e.remove_cover {
        while !tag.pictures().is_empty() {
            tag.remove_picture(0);
        }
    }
    if let Some(cp) = &e.cover_path {
        let cp = Path::new(cp);
        if !is_embed_image(cp) {
            return Err("فقط تصویر JPG یا PNG برای کاور پشتیبانی می‌شود".into());
        }
        let mut f = std::fs::File::open(cp).map_err(|er| format!("باز کردن تصویر ممکن نشد: {er}"))?;
        let mut pic =
            Picture::from_reader(&mut f).map_err(|er| format!("تصویر کاور معتبر نیست: {er}"))?;
        pic.set_pic_type(PictureType::CoverFront);
        // drop every older picture so a stale one can never win when the cover is looked up
        while !tag.pictures().is_empty() {
            tag.remove_picture(0);
        }
        tag.push_picture(pic);
    }
    Ok(())
}

fn write_tags(path: &Path, e: &TagEdit) -> Result<(), String> {
    let mut tagged =
        read_tagged(path, true).map_err(|er| format!("خواندن تگ‌های فایل ممکن نشد: {er}"))?;

    // Edit the tag the file already uses (primary, else whatever exists) so we never
    // leave a stale second tag behind; only create one for files that have none.
    let has_primary = tagged.primary_tag().is_some();
    let has_any = tagged.first_tag().is_some();
    if !has_primary && !has_any {
        let tt = tagged.primary_tag_type();
        tagged.insert_tag(Tag::new(tt));
    }
    let tag = if has_primary || !has_any {
        tagged.primary_tag_mut()
    } else {
        tagged.first_tag_mut()
    }
    .ok_or_else(|| "ساخت تگ برای این فرمت ممکن نیست".to_string())?;
    apply_edit(tag, e)?;
    let main_type = tag.tag_type();
    if e.cover_path.is_some() || e.remove_cover {
        let others: Vec<_> = tagged.tags().iter().map(|t| t.tag_type()).filter(|t| *t != main_type).collect();
        for tt in others {
            if let Some(t) = tagged.tag_mut(tt) {
                apply_cover(t, e)?;
            }
        }
    }

    tagged
        .save_to_path(path, WriteOptions::default())
        .map_err(|er| format!("ذخیرهٔ تگ‌ها ممکن نشد (فایل فقط‌خواندنی یا در حال استفاده است؟): {er}"))
}

/// Writes the tags, then renames the file if the name changed.
/// Tag errors abort before anything is touched; a failed rename only produces a warning.
pub fn edit_track(path: &Path, e: &TagEdit) -> Result<EditResult, String> {
    if !path.is_file() {
        return Err("فایل پیدا نشد (شاید جابه‌جا یا حذف شده)".into());
    }
    if !is_audio(path) {
        return Err("نوع فایل پشتیبانی نمی‌شود".into());
    }
    let stem = sanitize_stem(&e.file_stem)?;
    if e.year.map_or(false, |y| y > 9999) {
        return Err("سال معتبر نیست".into());
    }

    write_tags(path, e)?;

    let mut final_path = path.to_path_buf();
    let mut warning = None;
    let old_stem = path
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default();
    if stem != old_stem {
        let mut name = stem.clone();
        if let Some(ext) = path.extension() {
            name.push('.');
            name.push_str(&ext.to_string_lossy());
        }
        let target = path.with_file_name(&name);
        // only Windows (and macOS) file systems ignore case; on Android / Linux "Song.mp3" and "song.mp3" are different files
        let same_file = if cfg!(windows) { target.to_string_lossy().to_lowercase() == path.to_string_lossy().to_lowercase() } else { target == path };
        if target.exists() && !same_file {
            warning = Some(format!("فایلی با نام «{name}» از قبل وجود دارد؛ نام فایل تغییر نکرد"));
        } else if let Err(er) = std::fs::rename(path, &target) {
            warning = Some(format!("تغییر نام فایل ممکن نشد: {er}"));
        } else {
            final_path = target;
        }
    }
    Ok(EditResult {
        track: safe_meta(&final_path),
        warning,
    })
}

// ───────────────────────── Explorer ─────────────────────────

/// Opens Explorer with the file selected (or opens the folder itself).
#[cfg(windows)]
pub fn reveal(path: &str) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    let p = PathBuf::from(path.replace('/', "\\"));
    if !p.exists() {
        return Err("مسیر پیدا نشد (شاید جابه‌جا یا حذف شده)".into());
    }
    let shown = p.to_string_lossy().to_string();
    let arg = if p.is_dir() {
        format!("\"{shown}\"")
    } else {
        format!("/select,\"{shown}\"")
    };
    std::process::Command::new("explorer.exe")
        .raw_arg(arg)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[cfg(not(windows))]
pub fn reveal(_path: &str) -> Result<(), String> {
    Err("این قابلیت فقط روی ویندوز کار می‌کند".into())
}

#[cfg(test)]
mod tolerance_tests {
    use super::*;

    fn frame(id: &str, body: &[u8]) -> Vec<u8> {
        let n = body.len();
        let mut f = id.as_bytes().to_vec();
        f.extend_from_slice(&[((n >> 21) & 0x7f) as u8, ((n >> 14) & 0x7f) as u8, ((n >> 7) & 0x7f) as u8, (n & 0x7f) as u8, 0, 0]);
        f.extend_from_slice(body);
        f
    }

    #[test]
    fn bad_id3_timestamp_does_not_break_reading() {
        let mut frames = frame("TIT2", b"\x00Hello");
        frames.extend(frame("TDRC", b"\x002020-ab-01T99"));
        let n = frames.len();
        let mut data = b"ID3\x04\x00\x00".to_vec();
        data.extend_from_slice(&[((n >> 21) & 0x7f) as u8, ((n >> 14) & 0x7f) as u8, ((n >> 7) & 0x7f) as u8, (n & 0x7f) as u8]);
        data.extend(frames);
        for _ in 0..12 {
            let mut fr = vec![0xFF, 0xFB, 0x90, 0x00];
            fr.resize(417, 0);
            data.extend(fr);
        }
        let p = std::env::temp_dir().join("zp-badts-test.mp3");
        std::fs::write(&p, &data).unwrap();
        let strict = lofty::read_from_path(&p);
        let relaxed = read_tagged(&p, true);
        let _ = std::fs::remove_file(&p);
        println!("strict ok: {}, relaxed ok: {}", strict.is_ok(), relaxed.is_ok());
        let t = relaxed.expect("relaxed parse must succeed");
        assert_eq!(t.primary_tag().and_then(|t| t.title().map(|c| c.to_string())).as_deref(), Some("Hello"));
    }

    #[test]
    fn invalid_text_encoding_falls_back_to_tagless_read() {
        let frames = frame("TIT2", b"\x09Hello");   // 0x09 is not a valid ID3 text encoding
        let n = frames.len();
        let mut data = b"ID3\x04\x00\x00".to_vec();
        data.extend_from_slice(&[((n >> 21) & 0x7f) as u8, ((n >> 14) & 0x7f) as u8, ((n >> 7) & 0x7f) as u8, (n & 0x7f) as u8]);
        data.extend(frames);
        for _ in 0..12 {
            let mut fr = vec![0xFF, 0xFB, 0x90, 0x00];
            fr.resize(417, 0);
            data.extend(fr);
        }
        let p = std::env::temp_dir().join("zp-badenc-test.mp3");
        std::fs::write(&p, &data).unwrap();
        let strict = lofty::read_from_path(&p);
        let r = read_tagged_ex(&p, true);
        println!("strict ok: {}, fallback: {:?}", strict.is_ok(), r.as_ref().map(|x| x.1).map_err(|e| e.to_string()));
        let (mut f, damaged) = r.expect("must open the file even when a tag frame is undecodable");
        assert!(damaged);
        // and the broken tag can be replaced by saving
        let mut tag = lofty::id3::v2::Id3v2Tag::new();
        use lofty::tag::Accessor;
        tag.set_title("Fixed".to_string());
        f.insert_tag(tag.into());
        f.save_to_path(&p, WriteOptions::default()).expect("save over a damaged tag");
        let again = lofty::read_from_path(&p);
        let _ = std::fs::remove_file(&p);
        let t = again.expect("strict read after save");
        assert_eq!(t.primary_tag().and_then(|t| t.title().map(|c| c.to_string())).as_deref(), Some("Fixed"));
    }
}

#[cfg(test)]
mod cover_tests {
    use super::*;

    fn mp3_with_cover(path: &Path, cover: &[u8]) {
        let mut data = vec![];
        for _ in 0..12 {
            let mut fr = vec![0xFF, 0xFB, 0x90, 0x00];
            fr.resize(417, 0);
            data.extend(fr);
        }
        std::fs::write(path, &data).unwrap();
        let mut tagged = read_tagged(path, true).unwrap();
        let tt = tagged.primary_tag_type();
        let mut tag = Tag::new(tt);
        let mut pic = Picture::from_reader(&mut &cover[..]).unwrap();
        pic.set_pic_type(PictureType::Other);
        tag.push_picture(pic);
        tagged.insert_tag(tag);
        tagged.save_to_path(path, WriteOptions::default()).unwrap();
    }

    fn png(r: u8) -> Vec<u8> {
        // minimal valid 1x1 PNG built with a stored zlib block
        fn crc(b: &[u8]) -> u32 { let mut c = 0xFFFF_FFFFu32; for &x in b { c ^= x as u32; for _ in 0..8 { c = if c & 1 != 0 { 0xEDB8_8320 ^ (c >> 1) } else { c >> 1 }; } } !c }
        fn chunk(t: &[u8], d: &[u8]) -> Vec<u8> { let mut v = (d.len() as u32).to_be_bytes().to_vec(); let mut b = t.to_vec(); b.extend(d); v.extend(&b); v.extend(crc(&b).to_be_bytes()); v }
        fn adler(d: &[u8]) -> u32 { let (mut a, mut b) = (1u32, 0u32); for &x in d { a = (a + x as u32) % 65521; b = (b + a) % 65521; } (b << 16) | a }
        let raw = [0u8, r, 0, 0];
        let mut z = vec![0x78, 0x01, 0x01, raw.len() as u8, 0, !(raw.len() as u8), 0xFF];
        z.extend(raw); z.extend(adler(&raw).to_be_bytes());
        let mut out = b"\x89PNG\r\n\x1a\n".to_vec();
        out.extend(chunk(b"IHDR", &[0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0][..]));
        out.extend(chunk(b"IDAT", &z)); out.extend(chunk(b"IEND", &[]));
        out
    }

    #[test]
    fn changing_cover_replaces_existing_one() {
        let dir = std::env::temp_dir().join("zp-cover-test");
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let (a, b) = (png(10), png(200));
        let song = dir.join("s.mp3");
        mp3_with_cover(&song, &a);
        assert_eq!(embedded_cover(&song).unwrap(), a);
        let img = dir.join("new.png");
        std::fs::write(&img, &b).unwrap();
        let e = TagEdit { file_stem: "s".into(), title: "T".into(), artist: "".into(), album: "".into(), album_artist: "".into(),
            genre: "".into(), comment: "".into(), year: None, track: None, cover_path: Some(img.to_string_lossy().into()), remove_cover: false };
        edit_track(&song, &e).unwrap();
        assert_eq!(embedded_cover(&song).unwrap(), b);
    }
}
