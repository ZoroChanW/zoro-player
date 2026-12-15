//! Tracks that live on the web: a direct audio link (.mp3 …) or a page on a music platform.
//! `link_probe` only reads a little metadata (tags / oEmbed / og:title); playback happens in the front end.
use lofty::file::TaggedFileExt;
use lofty::prelude::*;
use lofty::probe::Probe;
use serde::Serialize;
use serde_json::Value;
use std::io::Cursor;
use std::time::Duration;

const UA: &str = "Mozilla/5.0 (ZoroPlayer)";
const HEAD_BYTES: usize = 400 * 1024;
const EXTS: &[&str] = &["mp3", "flac", "wav", "ogg", "oga", "opus", "m4a", "aac", "weba", "webm"];

#[derive(Serialize, Default)]
pub struct LinkInfo {
    /// direct | soundcloud | spotify | youtube | web
    pub kind: String,
    pub url: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub cover: String,
    pub duration: f64,
}

fn host_of(url: &str) -> String {
    reqwest::Url::parse(url).ok().and_then(|u| u.host_str().map(|h| h.trim_start_matches("www.").to_ascii_lowercase())).unwrap_or_default()
}

fn has_audio_ext(url: &str) -> bool {
    reqwest::Url::parse(url)
        .ok()
        .and_then(|u| u.path().rsplit('.').next().map(|e| e.to_ascii_lowercase()))
        .map(|e| EXTS.contains(&e.as_str()))
        .unwrap_or(false)
}

fn file_stem(url: &str) -> String {
    let u = match reqwest::Url::parse(url) { Ok(u) => u, Err(_) => return url.to_string() };
    let last = u.path_segments().and_then(|s| s.last()).unwrap_or("");
    let dec = last.replace("%20", " ").replace('_', " ");
    match dec.rfind('.') { Some(i) if i > 0 => dec[..i].to_string(), _ => dec }
}

async fn read_head(r: &mut reqwest::Response, max: usize) -> Vec<u8> {
    let mut out = Vec::new();
    while out.len() < max {
        match r.chunk().await { Ok(Some(c)) => out.extend_from_slice(&c), _ => break }
    }
    out
}

fn meta(html: &str, key: &str) -> Option<String> {
    for tag in html.split('<').filter(|t| t.starts_with("meta")) {
        let low = tag.to_ascii_lowercase();
        if low.contains(&format!("property=\"{key}\"")) || low.contains(&format!("name=\"{key}\"")) {
            if let Some(i) = low.find("content=\"") {
                let s = &tag[i + 9..];
                if let Some(j) = s.find('"') { return Some(unescape(&s[..j])); }
            }
        }
    }
    None
}
fn unescape(s: &str) -> String {
    s.replace("&amp;", "&").replace("&quot;", "\"").replace("&#39;", "'").replace("&#x27;", "'").replace("&lt;", "<").replace("&gt;", ">")
}

async fn oembed(client: &reqwest::Client, endpoint: &str, url: &str) -> Option<Value> {
    let u = reqwest::Url::parse_with_params(endpoint, &[("format", "json"), ("url", url)]).ok()?;
    let r = client.get(u).send().await.ok()?;
    if !r.status().is_success() { return None; }
    serde_json::from_str::<Value>(&r.text().await.ok()?).ok()
}
fn s(v: &Value, k: &str) -> String { v.get(k).and_then(|x| x.as_str()).unwrap_or("").to_string() }

#[tauri::command]
pub async fn link_probe(url: String) -> Result<LinkInfo, String> {
    let url = url.trim().to_string();
    let parsed = reqwest::Url::parse(&url).map_err(|_| "آدرس معتبر نیست".to_string())?;
    if parsed.scheme() != "http" && parsed.scheme() != "https" { return Err("فقط لینک http/https".into()); }
    let client = reqwest::Client::builder().user_agent(UA).timeout(Duration::from_secs(12)).build().map_err(|e| e.to_string())?;
    let host = host_of(&url);
    let mut info = LinkInfo { url: url.clone(), ..Default::default() };

    if host.ends_with("soundcloud.com") || host == "on.soundcloud.com" {
        info.kind = "soundcloud".into();
        if let Some(j) = oembed(&client, "https://soundcloud.com/oembed", &url).await {
            let author = s(&j, "author_name");
            let mut t = s(&j, "title");
            let suf = format!(" by {author}");
            if !author.is_empty() && t.ends_with(&suf) { t.truncate(t.len() - suf.len()); }
            info.title = t; info.artist = author; info.cover = s(&j, "thumbnail_url");
        }
    } else if host.ends_with("spotify.com") || host == "spoti.fi" {
        info.kind = "spotify".into();
        if let Some(j) = oembed(&client, "https://open.spotify.com/oembed", &url).await {
            info.title = s(&j, "title"); info.cover = s(&j, "thumbnail_url");
        }
        info.artist = "Spotify".into();
    } else if host.ends_with("youtube.com") || host == "youtu.be" {
        info.kind = "youtube".into();
        if let Some(j) = oembed(&client, "https://www.youtube.com/oembed", &url).await {
            info.title = s(&j, "title"); info.artist = s(&j, "author_name"); info.cover = s(&j, "thumbnail_url");
        }
    } else {
        // direct file, or some other page
        let mut r = client.get(&url).header("Range", format!("bytes=0-{}", HEAD_BYTES - 1)).send().await.map_err(|e| format!("اتصال برقرار نشد: {e}"))?;
        if !r.status().is_success() { return Err(format!("سرور جواب نداد ({})", r.status().as_u16())); }
        let ctype = r.headers().get("content-type").and_then(|v| v.to_str().ok()).unwrap_or("").to_ascii_lowercase();
        let direct = ctype.starts_with("audio/") || ctype.contains("ogg") || (has_audio_ext(&url) && !ctype.contains("text/html"));
        let bytes = read_head(&mut r, HEAD_BYTES).await;
        if direct {
            info.kind = "direct".into();
            info.title = file_stem(&url);
            if let Ok(tf) = Probe::new(Cursor::new(&bytes)).guess_file_type().map_err(|e| e.to_string()).and_then(|p| p.read().map_err(|e| e.to_string())) {
                if let Some(t) = tf.primary_tag().or_else(|| tf.first_tag()) {
                    if let Some(x) = t.title() { if !x.trim().is_empty() { info.title = x.to_string(); } }
                    if let Some(x) = t.artist() { info.artist = x.to_string(); }
                    if let Some(x) = t.album() { info.album = x.to_string(); }
                }
                let d = tf.properties().duration().as_secs_f64();
                // a truncated download makes lofty guess a too-short length: only trust it for small files
                if d > 0.0 && bytes.len() < HEAD_BYTES { info.duration = d; }
            }
            if info.artist.is_empty() { info.artist = host.clone(); }
        } else {
            info.kind = "web".into();
            let html = String::from_utf8_lossy(&bytes).to_string();
            info.title = meta(&html, "og:title").or_else(|| {
                let l = html.to_ascii_lowercase();
                let a = l.find("<title>")? + 7; let b = l[a..].find("</title>")? + a;
                Some(unescape(html[a..b].trim()))
            }).unwrap_or_else(|| host.clone());
            info.artist = meta(&html, "og:site_name").unwrap_or_else(|| host.clone());
            info.cover = meta(&html, "og:image").unwrap_or_default();
        }
    }
    if info.title.trim().is_empty() { info.title = file_stem(&url); if info.title.is_empty() { info.title = host; } }
    Ok(info)
}

/// Downloads a direct audio link into memory (the front end plays it from a blob so the equaliser keeps working).
#[tauri::command]
pub async fn link_fetch(url: String) -> Result<tauri::ipc::Response, String> {
    let parsed = reqwest::Url::parse(&url).map_err(|_| "bad url".to_string())?;
    if parsed.scheme() != "http" && parsed.scheme() != "https" { return Err("bad scheme".into()); }
    let client = reqwest::Client::builder().user_agent(UA).timeout(Duration::from_secs(180)).build().map_err(|e| e.to_string())?;
    let mut r = client.get(&url).send().await.map_err(|e| e.to_string())?;
    if !r.status().is_success() { return Err(format!("http {}", r.status().as_u16())); }
    const MAX: usize = 300 * 1024 * 1024;
    let mut out: Vec<u8> = Vec::new();
    while let Some(c) = r.chunk().await.map_err(|e| e.to_string())? {
        out.extend_from_slice(&c);
        if out.len() > MAX { return Err("file too large".into()); }
    }
    Ok(tauri::ipc::Response::new(out))
}
