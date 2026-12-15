// Zoro Player - Rust backend (Tauri v2)
// Responsibilities: folder scanning, tag + cover reading, raw audio bytes for the
// Web Audio graph, native folder/file pickers and the desktop widget window.
mod db;
mod decode;
#[cfg(windows)]
mod desk;
mod library;
mod link;
mod lyrics;
mod oauth;
mod rg;
mod smtc;
mod uiupdate;

use library::{
    edit_track as lib_edit_track, find_cover, is_audio, is_embed_image,
    track_info as lib_track_info, EditResult, TagEdit, Track, TrackInfo, EMBED_IMAGE_EXTS, EXTS,
};
use serde::Serialize;
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::path::{Path, PathBuf};
use tauri::ipc::Response;
use notify_debouncer_mini::{new_debouncer, notify::RecursiveMode, DebounceEventResult, Debouncer};
#[cfg(desktop)]
use std::sync::atomic::AtomicBool;
use std::sync::atomic::Ordering;
use std::sync::mpsc::Sender;
use std::sync::Mutex;
use std::time::Duration;
#[cfg(desktop)]
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
#[cfg(desktop)]
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
#[cfg(desktop)]
use tauri::{WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_dialog::DialogExt;

/// When true, closing the main window hides it to the tray instead of quitting.
/// Must match "additionalBrowserArgs" of the main window in tauri.conf.json.
#[cfg(windows)]
const BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,HardwareMediaKeyHandling,MediaSessionService";

#[cfg(desktop)]
static CLOSE_TO_TRAY: AtomicBool = AtomicBool::new(true);


// ───────────────────────── commands ─────────────────────────

#[cfg(desktop)]
#[tauri::command]
async fn pick_folder(app: AppHandle) -> Option<String> {
    app.dialog()
        .file()
        .set_title("انتخاب پوشهٔ آهنگ‌ها")
        .blocking_pick_folder()
        .and_then(|p| p.into_path().ok())
        .map(|p| p.to_string_lossy().to_string())
}

#[cfg(not(desktop))]
#[tauri::command]
async fn pick_folder() -> Option<String> {
    None // no folder picker on mobile: the library scans the device's music folders instead
}

/// Android: the standard media folders that exist on the device (empty elsewhere).
#[tauri::command]
fn device_music_roots() -> Vec<String> {
    #[cfg(target_os = "android")]
    {
        // every top-level folder of the shared storage (SHAREit, Telegram, WhatsApp, Bluetooth, custom folders …), not just the
        // standard media ones: anything Android's own media index missed would otherwise never show up
        let base = Path::new("/storage/emulated/0");
        let skip = ["Android", "DCIM", "Pictures", "Movies", "MIUI", "Alarms", "Notifications", "Ringtones", "LOST.DIR"];
        let mut v: Vec<String> = std::fs::read_dir(base)
            .map(|rd| {
                rd.filter_map(|e| e.ok())
                    .filter(|e| e.path().is_dir())
                    .filter_map(|e| {
                        let name = e.file_name().to_string_lossy().to_string();
                        (!name.starts_with('.') && !skip.iter().any(|x| x.eq_ignore_ascii_case(&name))).then(|| e.path().to_string_lossy().to_string())
                    })
                    .collect()
            })
            .unwrap_or_default();
        v.sort();
        v
    }
    #[cfg(not(target_os = "android"))]
    {
        Vec::new()
    }
}

/// Permanently deletes one audio file (the UI asks first). Refuses anything that is not a regular audio file.
#[tauri::command]
fn delete_track(path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if !p.is_file() {
        return Err("فایل پیدا نشد (شاید قبلاً حذف شده)".into());
    }
    let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
    if !EXTS.contains(&ext.as_str()) {
        return Err("فقط فایل‌های صوتی حذف می‌شن".into());
    }
    std::fs::remove_file(&p).map_err(|e| format!("حذف فایل ممکن نشد (فقط‌خواندنی یا در حال استفاده است؟): {e}"))
}

#[tauri::command]
async fn pick_files(app: AppHandle) -> Vec<String> {
    app.dialog()
        .file()
        .set_title("انتخاب آهنگ")
        .add_filter("Audio", EXTS)
        .blocking_pick_files()
        .map(|v| {
            v.into_iter()
                .filter_map(|p| p.into_path().ok())
                .map(|p| p.to_string_lossy().to_string())
                .collect()
        })
        .unwrap_or_default()
}

/// Backup / export: asks where to save a small text file and writes it. Returns the chosen path (None = cancelled).
#[cfg(desktop)]
#[tauri::command]
async fn save_text_file(app: AppHandle, name: String, text: String) -> Result<Option<String>, String> {
    let ext = Path::new(&name).extension().and_then(|e| e.to_str()).unwrap_or("txt").to_string();
    let Some(fp) = app.dialog().file().set_file_name(&name).add_filter("File", &[ext.as_str()]).blocking_save_file() else {
        return Ok(None);
    };
    let path = fp.into_path().map_err(|e| e.to_string())?;
    std::fs::write(&path, text.as_bytes()).map_err(|e| e.to_string())?;
    Ok(Some(path.to_string_lossy().to_string()))
}

#[cfg(not(desktop))]
#[tauri::command]
async fn save_text_file(_name: String, _text: String) -> Result<Option<String>, String> {
    Err("use the native bridge".into())
}

#[derive(Serialize)]
struct PathKind {
    path: String,
    is_dir: bool,
}

/// Tells the frontend which dropped paths are folders (used for drag & drop).
#[tauri::command]
fn path_kinds(paths: Vec<String>) -> Vec<PathKind> {
    paths
        .into_iter()
        .map(|p| {
            let is_dir = Path::new(&p).is_dir();
            PathKind { path: p, is_dir }
        })
        .collect()
}

/// Folder watcher (replaced whenever the folder list changes).
struct Watcher(Mutex<Option<Debouncer<notify_debouncer_mini::notify::RecommendedWatcher>>>);

/// Scans folders / files; only new or changed files have their tags re-read (SQLite cache).
#[tauri::command]
async fn scan_paths(app: AppHandle, paths: Vec<String>) -> Result<Vec<Track>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let handle = app.clone();
        let h2 = app.clone();
        let h3 = app.clone();
        app.state::<db::Db>().scan(
            &paths,
            move |done, total| {
                let _ = handle.emit("zp-scan", serde_json::json!({ "done": done, "total": total }));
            },
            // tracks stream to the UI while the scan is still running
            move |tracks| {
                let _ = h2.emit("zp-scan-batch", tracks);
            },
            move |msg| {
                let _ = h3.emit("zp-scan-log", msg);
            },
        )
    })
        .await
        .map_err(|e| e.to_string())
}

/// Android: scan from the MediaStore file list the Kotlin side wrote (no directory walk). `None` = use `scan_paths`.
#[tauri::command]
async fn scan_listed(app: AppHandle, file: String, paths: Vec<String>) -> Result<Option<Vec<Track>>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (h1, h2, h3) = (app.clone(), app.clone(), app.clone());
        app.state::<db::Db>().scan_listed(
            Path::new(&file),
            &paths,
            move |done, total| {
                let _ = h1.emit("zp-scan", serde_json::json!({ "done": done, "total": total }));
            },
            move |tracks| {
                let _ = h2.emit("zp-scan-batch", tracks);
            },
            move |msg| {
                let _ = h3.emit("zp-scan-log", msg);
            },
        )
    })
    .await
    .map_err(|e| e.to_string())
}

/// Instantly returns what the cache already knows (used to show the library at start-up).
#[tauri::command]
async fn cached_library(app: AppHandle, paths: Vec<String>) -> Result<Vec<Track>, String> {
    tauri::async_runtime::spawn_blocking(move || app.state::<db::Db>().cached(&paths))
        .await
        .map_err(|e| e.to_string())
}

/// Watches the folders (recursively) and emits `zp-fs-changed` after file changes settle.
/// An empty list stops watching.
#[tauri::command]
fn watch_folders(app: AppHandle, paths: Vec<String>) -> Result<(), String> {
    // phone storage: a recursive inotify watch over thousands of folders is costly and other apps' churn kept triggering endless rescans;
    // the library refreshes when the app is opened instead
    if cfg!(target_os = "android") {
        return Ok(());
    }
    let state = app.state::<Watcher>();
    let mut slot = state.0.lock().map_err(|e| e.to_string())?;
    *slot = None;
    let dirs: Vec<PathBuf> = paths.into_iter().map(PathBuf::from).filter(|p| p.is_dir()).collect();
    if dirs.is_empty() {
        return Ok(());
    }
    let handle = app.clone();
    let mut deb = new_debouncer(Duration::from_millis(1500), move |res: DebounceEventResult| {
        if let Ok(events) = res {
            let relevant = events.iter().any(|e| is_audio(&e.path) || (e.path.extension().is_none() && e.path.is_dir()));
            if relevant {
                let _ = handle.emit("zp-fs-changed", ());
            }
        }
    })
    .map_err(|e| e.to_string())?;
    for d in &dirs {
        let _ = deb.watcher().watch(d, RecursiveMode::Recursive);
    }
    *slot = Some(deb);
    Ok(())
}

/// Returns the bytes of an audio file ready for the WebView. Formats the WebView can't play
/// (ALAC, AIFF, WMA, APE, WavPack ...) are decoded to WAV first. The frontend wraps the bytes in a Blob
/// so the Web Audio graph (equalizer / analyser) stays same-origin and never goes silent.
#[tauri::command]
async fn read_audio(path: String) -> Result<Response, String> {
    let p = PathBuf::from(path);
    if !is_audio(&p) {
        return Err("unsupported file type".into());
    }
    let bytes = tauri::async_runtime::spawn_blocking(move || {
        if decode::always_decode(&p) || decode::is_alac(&p) {
            decode::decode_to_wav(&p)
        } else {
            std::fs::read(&p).map_err(|e| e.to_string())
        }
    })
    .await
    .map_err(|e| e.to_string())??;
    Ok(Response::new(bytes))
}

/// Lets the WebView stream a plain audio file straight from disk (asset protocol, range
/// requests) instead of receiving the whole file in memory. Returns false for formats that
/// have to be decoded first; the caller then falls back to `read_audio`.
#[tauri::command]
async fn prepare_stream(app: AppHandle, path: String) -> Result<bool, String> {
    let p = PathBuf::from(path);
    if !is_audio(&p) {
        return Ok(false);
    }
    let p2 = p.clone();
    let direct = tauri::async_runtime::spawn_blocking(move || !(decode::always_decode(&p2) || decode::is_alac(&p2)))
        .await
        .map_err(|e| e.to_string())?;
    if !direct {
        return Ok(false);
    }
    app.asset_protocol_scope().allow_file(&p).map_err(|e| e.to_string())?;
    Ok(true)
}

/// Fallback used when the WebView refuses a file it was expected to play: always decode in Rust / ffmpeg.
#[tauri::command]
async fn decode_audio(path: String) -> Result<Response, String> {
    let p = PathBuf::from(path);
    if !is_audio(&p) {
        return Err("unsupported file type".into());
    }
    let bytes = tauri::async_runtime::spawn_blocking(move || decode::decode_to_wav(&p))
        .await
        .map_err(|e| e.to_string())??;
    Ok(Response::new(bytes))
}

/// Embedded cover art, falling back to cover.jpg / folder.jpg ... in the same folder.
/// Returns an empty buffer when there is none.
#[tauri::command]
async fn read_cover(path: String) -> Result<Response, String> {
    let p = PathBuf::from(path);
    let bytes = tauri::async_runtime::spawn_blocking(move || {
        catch_unwind(AssertUnwindSafe(|| find_cover(&p)))
            .ok()
            .flatten()
            .unwrap_or_default()
    })
    .await
    .map_err(|e| e.to_string())?;
    Ok(Response::new(bytes))
}

/// Small cover (≈220 px JPEG) for the library grid. Decoded + resized natively and cached on disk, so the second
/// look is instant and far less data crosses into the WebView. Empty = no cover.
#[tauri::command]
async fn read_thumb(app: AppHandle, path: String) -> Result<Response, String> {
    use tauri::Manager;
    let cache = app.path().app_cache_dir().ok().map(|d| d.join("thumbs"));
    let bytes = tauri::async_runtime::spawn_blocking(move || {
        catch_unwind(AssertUnwindSafe(|| make_thumb(&PathBuf::from(&path), cache.as_deref()))).unwrap_or_default()
    })
    .await
    .map_err(|e| e.to_string())?;
    Ok(Response::new(bytes))
}

fn make_thumb(p: &Path, cache: Option<&Path>) -> Vec<u8> {
    // cache key: path + size + mtime (editing a tag / cover changes the file, so the key changes too)
    let meta = std::fs::metadata(p).ok();
    let stamp = meta
        .as_ref()
        .map(|m| {
            let t = m.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_secs()).unwrap_or(0);
            format!("{}|{}", m.len(), t)
        })
        .unwrap_or_default();
    let mut h: u64 = 0xcbf29ce484222325;
    for b in p.to_string_lossy().bytes().chain(stamp.bytes()) {
        h ^= b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    let file = cache.map(|d| d.join(format!("{h:016x}.jpg")));
    if let Some(f) = &file {
        if let Ok(b) = std::fs::read(f) {
            return b; // (an empty file = "this track has no cover")
        }
    }
    let out = (|| {
        let raw = library::find_cover(p)?;
        let img = image::load_from_memory(&raw).ok()?;
        let small = img.thumbnail(240, 240).to_rgb8();
        let mut buf = Vec::new();
        image::codecs::jpeg::JpegEncoder::new_with_quality(&mut buf, 74).encode_image(&small).ok()?;
        Some(buf)
    })()
    .unwrap_or_default();
    if let Some(f) = &file {
        if let Some(d) = f.parent() {
            let _ = std::fs::create_dir_all(d);
        }
        let _ = std::fs::write(f, &out);
    }
    out
}

/// Detailed information for the "info" and "edit" dialogs.
#[tauri::command]
async fn track_info(path: String) -> Result<TrackInfo, String> {
    tauri::async_runtime::spawn_blocking(move || lib_track_info(Path::new(&path)))
        .await
        .map_err(|e| e.to_string())?
}

/// Writes tags (and optionally a new cover), then renames the file if asked to.
#[tauri::command]
async fn edit_track(app: AppHandle, path: String, edit: TagEdit) -> Result<EditResult, String> {
    let old = path.clone();
    let res = tauri::async_runtime::spawn_blocking(move || {
        catch_unwind(AssertUnwindSafe(|| lib_edit_track(Path::new(&path), &edit)))
            .unwrap_or_else(|_| Err("خطای غیرمنتظره هنگام نوشتن تگ‌ها".to_string()))
    })
    .await
    .map_err(|e| e.to_string())??;
    if res.track.path != old {
        if let Ok(d) = app.path().app_data_dir() {
            lyrics::move_custom(&d, &old, &res.track.path);
        }
    }
    Ok(res)
}

/// Opens Explorer with the file selected (or opens the folder).
#[tauri::command]
fn reveal_in_explorer(path: String) -> Result<(), String> {
    library::reveal(&path)
}

#[tauri::command]
async fn pick_image(app: AppHandle) -> Option<String> {
    app.dialog()
        .file()
        .set_title("انتخاب تصویر کاور")
        .add_filter("Image", EMBED_IMAGE_EXTS)
        .blocking_pick_file()
        .and_then(|p| p.into_path().ok())
        .map(|p| p.to_string_lossy().to_string())
}

/// Saves a picture chosen through the system file chooser (base64) to a temp file and returns its path,
/// so it can be used as `cover_path` when editing tags (Android has no real paths for picked files).
#[tauri::command]
async fn stash_image(app: AppHandle, b64: String) -> Result<String, String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD.decode(b64.trim()).map_err(|e| e.to_string())?;
    let dir = app.path().app_cache_dir().map_err(|e| e.to_string())?.join("picked");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let ext = if bytes.starts_with(&[0x89, b'P', b'N', b'G']) { "png" } else { "jpg" };
    let f = dir.join(format!("cover.{ext}"));
    std::fs::write(&f, &bytes).map_err(|e| e.to_string())?;
    Ok(f.to_string_lossy().to_string())
}

/// Bytes of a user-chosen cover image (preview in the edit dialog).
#[tauri::command]
async fn read_image(path: String) -> Result<Response, String> {
    let p = PathBuf::from(path);
    if !is_embed_image(&p) {
        return Err("unsupported image type".into());
    }
    let bytes = tauri::async_runtime::spawn_blocking(move || {
        let len = std::fs::metadata(&p).map(|m| m.len()).unwrap_or(0);
        if len > 25 * 1024 * 1024 {
            return Err("image too large".to_string());
        }
        std::fs::read(&p).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())??;
    Ok(Response::new(bytes))
}

/// Spotify login: waits for the OAuth redirect on a loopback port and returns the code.
#[tauri::command]
async fn oauth_wait(port: u16, state: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || oauth::wait_for_code(port, &state, 240))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    oauth::open_url(&url)
}

/// Labels of the open desktop-widget windows are `widget-<kind>` (mini, lyrics, spectrum, wall).
#[cfg(desktop)]
fn widget_label(kind: &str) -> Result<String, String> {
    if kind.is_empty() || !kind.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Err("bad widget kind".into());
    }
    Ok(format!("widget-{kind}"))
}

/// Kinds of the widgets that are currently open.
#[cfg(desktop)]
#[tauri::command]
async fn widgets_open(app: AppHandle) -> Vec<String> {
    app.webview_windows()
        .keys()
        .filter_map(|l| l.strip_prefix("widget-").map(|k| k.to_string()))
        .collect()
}

/// Opens a desktop widget of the given kind (does nothing if it is already open). `wall` is the lyrics
/// wallpaper: it covers the primary monitor, sits under every other window and lets all clicks through.

static WALL_EMBEDDED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

#[cfg(windows)]
static WALL_GEN: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
static WALL_INFO: std::sync::Mutex<String> = std::sync::Mutex::new(String::new());

/// why the wallpaper widget did / did not attach to the desktop (for the settings status line)
#[tauri::command]
fn wall_info() -> String {
    WALL_INFO.lock().map(|g| g.clone()).unwrap_or_default()
}

/// true when the wallpaper widget really lives on the desktop layer (behind the icons)
#[tauri::command]
fn wall_embedded() -> bool {
    WALL_EMBEDDED.load(std::sync::atomic::Ordering::Relaxed)
}

/// The user's current desktop wallpaper picture as raw bytes (Windows only).
#[tauri::command]
fn desktop_wallpaper() -> Result<tauri::ipc::Response, String> {
    #[cfg(windows)]
    {
        let p = desk::wallpaper_path().ok_or("no wallpaper")?;
        if std::fs::metadata(&p).map(|m| m.len()).unwrap_or(0) > 40 * 1024 * 1024 {
            return Err("wallpaper too large".into());
        }
        let b = std::fs::read(&p).map_err(|e| e.to_string())?;
        return Ok(tauri::ipc::Response::new(b));
    }
    #[cfg(not(windows))]
    Err("not available".into())
}

/// Cheap check used by the wallpaper widget to notice a changed desktop wallpaper.
#[tauri::command]
fn wallpaper_stamp() -> String {
    #[cfg(windows)]
    {
        return desk::wallpaper_stamp();
    }
    #[cfg(not(windows))]
    String::new()
}

/// Names + sizes of the connected monitors, for the monitor picker.
#[tauri::command]
fn list_monitors(app: AppHandle) -> Vec<String> {
    #[cfg(desktop)]
    {
        return app
            .available_monitors()
            .unwrap_or_default()
            .iter()
            .enumerate()
            .map(|(i, m)| format!("{} · {}×{}", i + 1, m.size().width, m.size().height))
            .collect();
    }
    #[cfg(not(desktop))]
    {
        let _ = app;
        Vec::new()
    }
}

#[cfg(desktop)]
#[tauri::command]
async fn open_widget(
    app: AppHandle,
    kind: String,
    x: Option<f64>,
    y: Option<f64>,
    w: f64,
    h: f64,
    on_top: bool,
    monitor: Option<usize>,
    embed: Option<bool>,
) -> Result<bool, String> {
    let label = widget_label(&kind)?;
    if app.get_webview_window(&label).is_some() {
        return Ok(true);
    }
    let wall = kind == "wall";
    let (mut px, mut py, mut pw, mut ph) = (x.unwrap_or(f64::NAN), y.unwrap_or(f64::NAN), w, h);
    // physical rectangle of the chosen monitor (used to embed the wallpaper widget)
    #[cfg_attr(not(windows), allow(unused_variables))]
    #[cfg_attr(not(windows), allow(unused_assignments))]
    let mut phys = (0i32, 0i32, 0i32, 0i32);
    let mon = if wall {
        monitor
            .and_then(|i| app.available_monitors().ok().and_then(|v| v.into_iter().nth(i)))
            .or_else(|| app.primary_monitor().ok().flatten())
    } else {
        app.primary_monitor().ok().flatten()
    };
    if let Some(m) = mon {
        let scale = m.scale_factor();
        let (mw, mh) = (m.size().width as f64 / scale, m.size().height as f64 / scale);
        let (mx, my) = (m.position().x as f64 / scale, m.position().y as f64 / scale);
        phys = (m.position().x, m.position().y, m.size().width as i32, m.size().height as i32);
        if wall {
            px = mx;
            py = my;
            pw = mw;
            ph = mh;
        } else if px.is_nan() || py.is_nan() {
            // default: top-right corner, each kind a bit lower so they do not overlap
            let slot = ["mini", "lyrics", "spectrum"].iter().position(|k| *k == kind).unwrap_or(0) as f64;
            px = mx + (mw - pw - 40.0).max(0.0);
            py = my + 60.0 + slot * (h + 16.0);
        }
    }
    if px.is_nan() || py.is_nan() {
        px = 80.0;
        py = 80.0;
    }

    #[cfg_attr(not(windows), allow(unused_mut))]
    let mut wb = WebviewWindowBuilder::new(&app, &label, WebviewUrl::App(format!("widget.html?kind={kind}").into()))
        .title("Zoro Widget")
        .inner_size(pw, ph)
        .position(px, py)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .resizable(false)
        .skip_taskbar(true)
        .focused(!wall)
        .always_on_top(on_top && !wall)
        .always_on_bottom(!on_top || wall);
    // WebView2 windows sharing one user-data folder MUST use identical browser
    // args, otherwise creation fails with HRESULT 0x8007139F.
    #[cfg(windows)]
    {
        wb = wb.additional_browser_args(BROWSER_ARGS);
    }
    let win = wb.build().map_err(|e| e.to_string())?;
    if wall {
        let _ = win.set_ignore_cursor_events(true);
        WALL_EMBEDDED.store(false, std::sync::atomic::Ordering::Relaxed);
        // Windows: move it onto the desktop layer (behind the icons); falls back to
        // "always on bottom" if Explorer does not cooperate.
        #[cfg(windows)]
        {
            let mut info = String::from("embedding off");
            if embed.unwrap_or(true) {
                info = "no hwnd".into();
                if let Ok(h) = win.hwnd() {
                    let hw = h.0 as isize;
                    let (tx, rx) = std::sync::mpsc::channel();
                    let (a, b, c, d) = phys;
                    info = "main thread busy".into();
                    if app.run_on_main_thread(move || { let _ = tx.send(desk::attach(hw, a, b, c, d)); }).is_ok() {
                        match rx.recv_timeout(std::time::Duration::from_secs(3)) {
                            Ok(Ok(i)) => { WALL_EMBEDDED.store(true, std::sync::atomic::Ordering::Relaxed); info = i; }
                            Ok(Err(e)) => info = e,
                            Err(_) => info = "timeout".into(),
                        }
                    }
                }
            }
            if let Ok(mut g) = WALL_INFO.lock() { *g = info; }
            if WALL_EMBEDDED.load(std::sync::atomic::Ordering::Relaxed) {
                // keep it attached: if Explorer rebuilds the desktop layers, hook up again
                let app2 = app.clone();
                let label2 = label.clone();
                let wgen = WALL_GEN.fetch_add(1, std::sync::atomic::Ordering::Relaxed) + 1;
                std::thread::spawn(move || {
                  let mut fails = 0u32;
                  loop {
                    std::thread::sleep(std::time::Duration::from_secs(4));
                    if WALL_GEN.load(std::sync::atomic::Ordering::Relaxed) != wgen { break; }
                    let Some(win) = app2.get_webview_window(&label2) else { break };
                    let Ok(h) = win.hwnd() else { break };
                    let hw = h.0 as isize;
                    let (tx, rx) = std::sync::mpsc::channel();
                    let a2 = app2.clone();
                    let lb = label2.clone();
                    let _ = a2.run_on_main_thread(move || {
                        if !desk::is_attached(hw) {
                            let _ = tx.send(true);
                        } else {
                            let _ = tx.send(false);
                        }
                        let _ = lb;
                    });
                    if let Ok(true) = rx.recv_timeout(std::time::Duration::from_secs(2)) {
                        let (tx2, rx2) = std::sync::mpsc::channel();
                        let (a, b, c, d) = phys;
                        let _ = app2.run_on_main_thread(move || { let _ = tx2.send(desk::attach(hw, a, b, c, d)); });
                        match rx2.recv_timeout(std::time::Duration::from_secs(3)) {
                            Ok(Ok(i)) => {
                                fails = 0;
                                if let Ok(mut g) = WALL_INFO.lock() { *g = format!("{i} (re-attached)"); }
                            }
                            _ => {
                                fails += 1;
                                if fails >= 4 {
                                    // Explorer will not take it back: stop fighting (the window stays a normal bottom window)
                                    WALL_EMBEDDED.store(false, std::sync::atomic::Ordering::Relaxed);
                                    if let Ok(mut g) = WALL_INFO.lock() { *g = "re-attach failed repeatedly; stopped".into(); }
                                    break;
                                }
                            }
                        }
                    }
                  }
                });
            }
        }
    }
    let handle = app.clone();
    let k = kind.clone();
    win.on_window_event(move |ev| {
        if let WindowEvent::Destroyed = ev {
            if k == "wall" {
                WALL_EMBEDDED.store(false, std::sync::atomic::Ordering::Relaxed);
            }
            let _ = handle.emit("zp-widget-closed", k.clone());
        }
    });
    Ok(true)
}

#[cfg(desktop)]
#[tauri::command]
async fn close_widget(app: AppHandle, kind: String) -> Result<(), String> {
    if let Some(w) = app.get_webview_window(&widget_label(&kind)?) {
        w.close().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(desktop)]
#[tauri::command]
async fn set_widget_pin(app: AppHandle, kind: String, on_top: bool) -> Result<(), String> {
    if let Some(w) = app.get_webview_window(&widget_label(&kind)?) {
        if kind == "wall" {
            return Ok(());
        }
        if on_top {
            w.set_always_on_bottom(false).map_err(|e| e.to_string())?;
            w.set_always_on_top(true).map_err(|e| e.to_string())?;
        } else {
            w.set_always_on_top(false).map_err(|e| e.to_string())?;
            w.set_always_on_bottom(true).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

#[cfg(desktop)]
#[tauri::command]
async fn set_widget_size(app: AppHandle, kind: String, w: f64, h: f64) -> Result<(), String> {
    if kind == "wall" {
        return Ok(());
    }
    if let Some(win) = app.get_webview_window(&widget_label(&kind)?) {
        win.set_size(tauri::LogicalSize::new(w, h)).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(not(desktop))]
#[tauri::command]
async fn widgets_open() -> Vec<String> {
    Vec::new()
}

#[cfg(not(desktop))]
#[tauri::command]
async fn open_widget(_kind: String, _x: Option<f64>, _y: Option<f64>, _w: f64, _h: f64, _on_top: bool, _monitor: Option<usize>, _embed: Option<bool>) -> Result<bool, String> {
    Err("not available on mobile".into())
}

#[cfg(not(desktop))]
#[tauri::command]
async fn close_widget(_kind: String) -> Result<(), String> {
    Ok(())
}

#[cfg(not(desktop))]
#[tauri::command]
async fn set_widget_pin(_kind: String, _on_top: bool) -> Result<(), String> {
    Ok(())
}

#[cfg(not(desktop))]
#[tauri::command]
async fn set_widget_size(_kind: String, _w: f64, _h: f64) -> Result<(), String> {
    Ok(())
}

#[cfg(desktop)]
fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

#[cfg(desktop)]
fn tray_menu(app: &AppHandle, l: &[String]) -> tauri::Result<Menu<tauri::Wry>> {
    let get = |i: usize, d: &str| l.get(i).cloned().unwrap_or_else(|| d.to_string());
    let show = MenuItem::with_id(app, "show", get(0, "Show Zoro Player"), true, None::<&str>)?;
    let toggle = MenuItem::with_id(app, "toggle", get(1, "Play / Pause"), true, None::<&str>)?;
    let prev = MenuItem::with_id(app, "prev", get(2, "Previous"), true, None::<&str>)?;
    let next = MenuItem::with_id(app, "next", get(3, "Next"), true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", get(4, "Quit"), true, None::<&str>)?;
    let s1 = PredefinedMenuItem::separator(app)?;
    let s2 = PredefinedMenuItem::separator(app)?;
    Menu::with_items(app, &[&show, &s1, &toggle, &prev, &next, &s2, &quit])
}

/// Frontend setting: closing the window hides it to the tray (true) or quits (false).
#[cfg(desktop)]
#[tauri::command]
fn set_close_to_tray(on: bool) {
    CLOSE_TO_TRAY.store(on, Ordering::Relaxed);
}

/// Translated tray menu labels: [show, play/pause, previous, next, quit].
#[cfg(desktop)]
#[tauri::command]
fn set_tray_labels(app: AppHandle, labels: Vec<String>) -> Result<(), String> {
    if let Some(t) = app.tray_by_id("main") {
        let m = tray_menu(&app, &labels).map_err(|e| e.to_string())?;
        t.set_menu(Some(m)).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(desktop)]
#[tauri::command]
fn set_tray_tooltip(app: AppHandle, text: String) {
    if let Some(t) = app.tray_by_id("main") {
        let _ = t.set_tooltip(Some(text));
    }
}

/// Audio files passed on the command line (double-click in Explorer / "Open with").
#[cfg(not(desktop))]
#[tauri::command]
fn set_close_to_tray(_on: bool) {}

#[cfg(not(desktop))]
#[tauri::command]
fn set_tray_labels(_labels: Vec<String>) -> Result<(), String> {
    Ok(())
}

#[cfg(not(desktop))]
#[tauri::command]
fn set_tray_tooltip(_text: String) {}

struct OpenArgs(Mutex<Vec<String>>);

fn audio_args<I: IntoIterator<Item = String>>(args: I) -> Vec<String> {
    args.into_iter()
        .filter(|a| !a.starts_with('-'))
        .filter(|a| {
            let p = Path::new(a);
            p.is_file() && library::is_audio(p)
        })
        .collect()
}

/// ReplayGain tag values of a file (all `None` when untagged).
#[tauri::command]
async fn get_replaygain(path: String) -> rg::Gain {
    tauri::async_runtime::spawn_blocking(move || rg::read(std::path::Path::new(&path))).await.unwrap_or_default()
}

/// Lyrics for a track: .lrc next to the file → tags → cache → LRCLIB (if `online`).
#[tauri::command]
async fn get_lyrics(
    app: AppHandle,
    path: String,
    title: String,
    artist: String,
    album: String,
    duration: f64,
    online: bool,
    prefer_online: bool,
    refresh: bool,
) -> Result<lyrics::Lyrics, String> {
    let dir = app.path().app_cache_dir().ok();
    let data = app.path().app_data_dir().ok();
    lyrics::find(dir, data, path, title, artist, album, duration, online, prefer_online, refresh).await
}

/// Saves lyrics typed in by hand for a track (blank text removes them again).
#[tauri::command]
fn save_custom_lyrics(app: AppHandle, path: String, text: String) -> Result<(), String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    lyrics::save_custom(&dir, &path, &text)
}

/// Hands the UI the files the app was launched with (once).
#[tauri::command]
fn take_open_paths(app: AppHandle) -> Vec<String> {
    std::mem::take(&mut *app.state::<OpenArgs>().0.lock().unwrap())
}

/// Registers Zoro Player as an "Open with" candidate for audio files (current user only) and
/// opens Windows' Default apps page, where the person picks it as the default.
#[tauri::command]
async fn register_file_types() -> Result<(), String> {
    #[cfg(windows)]
    {
        tauri::async_runtime::spawn_blocking(|| smtc::register_file_types()).await.map_err(|e| e.to_string())?
    }
    #[cfg(not(windows))]
    {
        Err("Windows only".into())
    }
}

#[cfg(desktop)]
struct PendingUpdate(Mutex<Option<tauri_plugin_updater::Update>>);

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateInfo {
    version: String,
    current: String,
    notes: Option<String>,
    date: Option<String>,
    /// set on mobile (no in-app installer): the release page to open for a manual update
    url: Option<String>,
}

#[tauri::command]
fn app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

/// Asks the release feed whether a newer signed build exists.
#[cfg(desktop)]
#[tauri::command]
async fn check_update(app: AppHandle, state: tauri::State<'_, PendingUpdate>) -> Result<Option<UpdateInfo>, String> {
    use tauri_plugin_updater::UpdaterExt;
    let up = app.updater().map_err(|e| e.to_string())?.check().await.map_err(|e| e.to_string())?;
    let info = up.as_ref().map(|u| UpdateInfo {
        version: u.version.clone(),
        current: u.current_version.clone(),
        notes: u.body.clone(),
        date: u.date.map(|d| d.to_string()),
        url: None,
    });
    *state.0.lock().map_err(|e| e.to_string())? = up;
    Ok(info)
}

/// Downloads + verifies (signature) + installs the update found by `check_update`,
/// reporting progress to the UI as `zp-update` events.
#[cfg(desktop)]
#[tauri::command]
async fn install_update(app: AppHandle, state: tauri::State<'_, PendingUpdate>) -> Result<(), String> {
    let up = state.0.lock().map_err(|e| e.to_string())?.take().ok_or_else(|| "no pending update".to_string())?;
    let (a1, a2) = (app.clone(), app.clone());
    let mut got: u64 = 0;
    let mut last_pct: i64 = -1;
    up.download_and_install(
        move |chunk, total| {
            got += chunk as u64;
            let pct = total.filter(|t| *t > 0).map(|t| (got * 100 / t) as i64).unwrap_or(-1);
            if pct != last_pct || pct < 0 {
                last_pct = pct;
                let _ = a1.emit("zp-update", serde_json::json!({ "got": got, "total": total, "pct": pct }));
            }
        },
        move || {
            let _ = a2.emit("zp-update", serde_json::json!({ "done": true }));
        },
    )
    .await
    .map_err(|e| {
        // keep the update so a retry does not need a new check
        if let Ok(mut g) = state.0.lock() {
            *g = Some(up.clone());
        }
        e.to_string()
    })?;
    // On Windows the installer takes over and restarts the app by itself.
    #[cfg(not(windows))]
    app.restart();
    #[allow(unreachable_code)]
    Ok(())
}

/// Mobile: only looks at the latest GitHub release; installing is manual (the person opens the release page).
#[cfg(not(desktop))]
#[tauri::command]
async fn check_update(app: AppHandle) -> Result<Option<UpdateInfo>, String> {
    let current = app.package_info().version.to_string();
    let client = reqwest::Client::builder()
        .user_agent(concat!("ZoroPlayer/", env!("CARGO_PKG_VERSION")))
        .timeout(std::time::Duration::from_secs(10))
        .build()
        .map_err(|e| e.to_string())?;
    let r = client.get("https://api.github.com/repos/ZoroChanW/zoro-player/releases/latest").send().await.map_err(|e| e.to_string())?;
    if !r.status().is_success() {
        return Err(format!("status {}", r.status().as_u16()));
    }
    let body = r.text().await.map_err(|e| e.to_string())?;
    let v: serde_json::Value = serde_json::from_str(&body).map_err(|e| e.to_string())?;
    let tag = v["tag_name"].as_str().unwrap_or("").trim_start_matches('v').to_string();
    if tag.is_empty() || !version_newer(&tag, &current) {
        return Ok(None);
    }
    Ok(Some(UpdateInfo {
        version: tag,
        current,
        notes: v["body"].as_str().map(String::from),
        date: v["published_at"].as_str().map(String::from),
        url: Some(v["html_url"].as_str().unwrap_or("https://github.com/ZoroChanW/zoro-player/releases/latest").to_string()),
    }))
}

/// "1.8.0" > "1.7.2" (numeric parts only; a pre-release suffix is ignored).
#[cfg(any(not(desktop), test))]
fn version_newer(a: &str, b: &str) -> bool {
    let parse = |s: &str| -> Vec<u64> { s.split(['.', '-', '+']).take(3).map(|p| p.parse::<u64>().unwrap_or(0)).collect() };
    let (mut x, mut y) = (parse(a), parse(b));
    x.resize(3, 0);
    y.resize(3, 0);
    x > y
}

#[cfg(not(desktop))]
#[tauri::command]
async fn install_update() -> Result<(), String> {
    Err("not available on mobile".into())
}

struct SmtcTx(Mutex<Option<Sender<smtc::Msg>>>);
static COVER_N: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);

/// Pushes now-playing info to the OS media session. `kind`: "meta" | "state" | "stop".
#[tauri::command]
async fn smtc_update(
    app: AppHandle,
    state: tauri::State<'_, SmtcTx>,
    kind: String,
    path: Option<String>,
    title: Option<String>,
    artist: Option<String>,
    album: Option<String>,
    duration: Option<f64>,
    position: Option<f64>,
    playing: Option<bool>,
) -> Result<(), String> {
    let msg = match kind.as_str() {
        "meta" => {
            let mut cover = None;
            if let Some(p) = path {
                let p2 = PathBuf::from(&p);
                let dir = app.path().app_cache_dir().ok();
                cover = tauri::async_runtime::spawn_blocking(move || {
                    let bytes = find_cover(&p2)?;
                    let dir = dir?;
                    std::fs::create_dir_all(&dir).ok()?;
                    // rotate names so Windows never serves a stale cached image
                    let n = COVER_N.fetch_add(1, Ordering::Relaxed) % 4;
                    let f = dir.join(format!("smtc-cover-{}.img", n));
                    std::fs::write(&f, bytes).ok()?;
                    Some(smtc::file_url(&f))
                })
                .await
                .ok()
                .flatten();
            }
            smtc::Msg::Meta {
                title: title.unwrap_or_default(),
                artist: artist.unwrap_or_default(),
                album: album.unwrap_or_default(),
                cover,
                duration_ms: (duration.unwrap_or(0.0).max(0.0) * 1000.0) as u64,
            }
        }
        "state" => smtc::Msg::State {
            playing: playing.unwrap_or(false),
            pos_ms: (position.unwrap_or(0.0).max(0.0) * 1000.0) as u64,
        },
        _ => smtc::Msg::Stop,
    };
    if let Some(tx) = state.0.lock().map_err(|e| e.to_string())?.as_ref() {
        let _ = tx.send(msg);
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // keep a trace of any panic (the app survives them: panic = "unwind")
    std::panic::set_hook(Box::new(|info| {
        use std::io::Write;
        let path = std::env::temp_dir().join("zoro-player-crash.log");
        if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(path) {
            let _ = writeln!(f, "[panic] {info}");
        }
    }));
    smtc::set_app_id();
    let builder = tauri::Builder::default();
    #[cfg(desktop)]
    let builder = builder
        // must be the first plugin: a second launch just brings the running app forward
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            show_main(app);
            let files = audio_args(args.into_iter().skip(1));
            if !files.is_empty() {
                let _ = app.emit("zp-open", files);
            }
        }))
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    if CLOSE_TO_TRAY.load(Ordering::Relaxed) {
                        api.prevent_close();
                        let _ = window.hide();
                    } else {
                        window.app_handle().exit(0);
                    }
                }
            }
        })
        .manage(PendingUpdate(Mutex::new(None)))
        .plugin(tauri_plugin_updater::Builder::new().build());
    builder
        .manage(OpenArgs(Mutex::new(audio_args(std::env::args().skip(1)))))
                .manage(SmtcTx(Mutex::new(None)))
        .plugin(tauri_plugin_dialog::init())
        .manage(Watcher(Mutex::new(None)))
        .setup(|app| {
            #[cfg(desktop)]
            let handle = app.handle().clone();
            let dbp = app.path().app_data_dir().map(|d| d.join("library.db"));
            let database = dbp
                .ok()
                .and_then(|p| db::Db::open(&p).ok())
                .or_else(|| db::Db::memory().ok())
                .expect("cannot create library database");
            app.manage(database);
            if let Ok(d) = app.path().app_data_dir() {
                decode::set_extra_dir(d);
            }
            #[cfg(desktop)]
            {
            let menu = tray_menu(&handle, &[])?;
            let mut b = TrayIconBuilder::with_id("main")
                .tooltip("Zoro Player")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, ev| match ev.id().as_ref() {
                    "show" => show_main(app),
                    "quit" => app.exit(0),
                    id => {
                        let _ = app.emit("zp-cmd", serde_json::json!({ "cmd": id }));
                    }
                })
                .on_tray_icon_event(|tray, ev| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = ev
                    {
                        show_main(tray.app_handle());
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                b = b.icon(icon.clone());
            }
            b.build(app)?;
            }
            if let Some(w) = app.get_webview_window("main") {
                #[cfg(windows)]
                let hwnd = w.hwnd().map(|h| h.0 as isize).unwrap_or(0);
                #[cfg(not(windows))]
                let hwnd = {
                    let _ = &w;
                    0isize
                };
                let tx = smtc::start(app.handle().clone(), hwnd);
                *app.state::<SmtcTx>().0.lock().unwrap() = Some(tx);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            pick_folder,
            device_music_roots,
            delete_track,
            link::link_probe,
            link::link_fetch,
            pick_files,
            path_kinds,
            scan_paths,
            scan_listed,
            uiupdate::ui_info,
            uiupdate::ui_fetch,
            cached_library,
            watch_folders,
            read_audio,
            prepare_stream,
            decode_audio,
            read_cover,
            read_thumb,
            track_info,
            edit_track,
            reveal_in_explorer,
            pick_image,
            stash_image,
            read_image,
            oauth_wait,
            open_url,
            widgets_open,
            wall_embedded,
            wallpaper_stamp,
            save_text_file,
            wall_info,
            desktop_wallpaper,
            list_monitors,
            open_widget,
            close_widget,
            set_widget_pin,
            set_widget_size,
            set_close_to_tray,
            set_tray_labels,
            set_tray_tooltip,
            smtc_update,
            app_version,
            take_open_paths,
            get_lyrics,
            save_custom_lyrics,
            get_replaygain,
            register_file_types,
            check_update,
            install_update
        ])
        .run(tauri::generate_context!())
        .expect("error while running Zoro Player");
}

#[cfg(test)]
mod version_tests {
    #[test]
    fn thumb_is_small_and_cached() {
        let dir = std::env::temp_dir().join(format!("zp-thumb-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let mut img = image::RgbImage::new(1200, 900);
        for (x, y, p) in img.enumerate_pixels_mut() {
            *p = image::Rgb([(x % 256) as u8, (y % 256) as u8, 90]);
        }
        img.save(dir.join("cover.jpg")).unwrap();
        std::fs::write(dir.join("a.mp3"), b"not really audio").unwrap();
        let cache = dir.join("cache");
        let first = make_thumb(&dir.join("a.mp3"), Some(&cache));
        let dec = image::load_from_memory(&first).expect("valid jpeg");
        assert!(dec.width() <= 240 && dec.height() <= 240 && first.len() < 60_000);
        assert_eq!(make_thumb(&dir.join("a.mp3"), Some(&cache)), first); // second call is served from the cache
        assert!(make_thumb(&dir.join("nodir").join("missing.mp3"), Some(&cache)).is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }

    use super::{make_thumb, version_newer};
    #[test]
    fn compares_versions() {
        assert!(version_newer("1.8.0", "1.7.2"));
        assert!(version_newer("1.10.0", "1.9.9"));
        assert!(!version_newer("1.7.0", "1.7.0"));
        assert!(!version_newer("1.6.9", "1.7.0"));
    }
}
