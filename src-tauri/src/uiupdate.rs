//! Silent front-end ("UI") updates.
//!
//! CI publishes the whole front end as one signed document (`ui.bundle`) next to a tiny `ui.json` in a GitHub release
//! named `ui-<channel>`. The web UI asks `ui_fetch` shortly after it started; this downloads the bundle, checks its
//! minisign signature against the updater public key from tauri.conf.json and hands the verified text back. The UI stores
//! it and uses it from the next start on (see the stub at the top of index.html). Anything that goes wrong is just an Err
//! the UI ignores.
//!
//! UI_API: bump it whenever the JS starts to need a Rust command / Kotlin bridge method that older apps do not have.
//! The published bundle carries the API it was built for; apps with a lower UI_API never use it.

use serde::Serialize;
use std::time::Duration;

pub const UI_API: u32 = 1;
const CHANNEL: &str = include_str!("../ui-channel.txt");
const BASE: &str = "https://github.com/ZoroChanW/zoro-player/releases/download";
const MAX_BYTES: usize = 8 * 1024 * 1024;

const BUILT_UI: &str = include_str!("../ui-build.txt");

fn channel() -> &'static str {
    CHANNEL.trim()
}

#[derive(Serialize)]
pub struct UiInfo {
    pub api: u32,
    pub channel: String,
    pub app: String,
    /// commit time of the UI that was bundled into this app (0 = unknown)
    pub build: u64,
}

#[tauri::command]
pub fn ui_info(app: tauri::AppHandle) -> UiInfo {
    UiInfo { api: UI_API, channel: channel().to_string(), app: app.package_info().version.to_string(), build: BUILT_UI.trim().parse().unwrap_or(0) }
}

#[derive(Serialize)]
pub struct UiBundle {
    pub build: u64,
    pub api: u32,
    pub channel: String,
    pub doc: String,
}

/// the bundle is one JSON object: {"zp":1,"build":123,"api":1,"channel":"stable", ...}
pub fn parse_header(doc: &str) -> Option<(u64, u32, String)> {
    let v: serde_json::Value = serde_json::from_str(doc).ok()?;
    if v.get("zp")?.as_u64()? != 1 { return None; }
    Some((v.get("build")?.as_u64()?, v.get("api")?.as_u64()? as u32, v.get("channel")?.as_str()?.to_string()))
}

fn verify(pubkey_b64: &str, data: &[u8], sig_b64: &str) -> Result<(), String> {
    use base64::Engine;
    let dec = |s: &str| -> Result<String, String> {
        let b = base64::engine::general_purpose::STANDARD.decode(s.trim()).map_err(|e| e.to_string())?;
        String::from_utf8(b).map_err(|e| e.to_string())
    };
    let pk = minisign_verify::PublicKey::decode(&dec(pubkey_b64)?).map_err(|e| e.to_string())?;
    let sg = minisign_verify::Signature::decode(&dec(sig_b64)?).map_err(|e| e.to_string())?;
    pk.verify(data, &sg, true).map_err(|e| e.to_string())
}

/// Newer verified front end than build `have`, or None.
#[tauri::command]
pub async fn ui_fetch(app: tauri::AppHandle, have: u64) -> Result<Option<UiBundle>, String> {
    let pubkey = app
        .config()
        .plugins
        .0
        .get("updater")
        .and_then(|u| u.get("pubkey"))
        .and_then(|k| k.as_str())
        .ok_or("no public key")?
        .to_string();
    fetch_bundle(&pubkey, channel(), have, BASE).await
}

pub async fn fetch_bundle(pubkey: &str, ch: &str, have: u64, base: &str) -> Result<Option<UiBundle>, String> {
    let client = reqwest::Client::builder().user_agent("ZoroPlayer-ui").timeout(Duration::from_secs(30)).build().map_err(|e| format!("client: {e}"))?;
    let get = |name: &str, secs: u64| {
        let c = client.clone();
        let url = format!("{base}/ui-{ch}/{name}");
        let name = name.to_string();
        async move {
            let r = c.get(url).timeout(Duration::from_secs(secs)).send().await.map_err(|e| format!("{name}: {e}"))?;
            if !r.status().is_success() { return Err(format!("{name}: http {}", r.status().as_u16())); }
            r.bytes().await.map(|b| b.to_vec()).map_err(|e| format!("{name}: {e}"))
        }
    };
    // 1) the small manifest decides whether there is anything to download
    let man = get("ui.json", 8).await?;
    let man: serde_json::Value = serde_json::from_slice(&man).map_err(|e| format!("manifest: {e}"))?;
    let build = man.get("build").and_then(|v| v.as_u64()).ok_or("manifest: build")?;
    let api = man.get("api").and_then(|v| v.as_u64()).ok_or("manifest: api")? as u32;
    if build <= have || api > UI_API { return Ok(None); }
    // 2) bundle + signature
    let doc = get("ui.bundle", 25).await?;
    if doc.len() > MAX_BYTES { return Err("bundle too large".into()); }
    let sig = String::from_utf8(get("ui.bundle.sig", 8).await?).map_err(|e| e.to_string())?;
    verify(pubkey, &doc, &sig).map_err(|e| format!("signature: {e}"))?;
    // 3) trust only what the signature covers
    let text = String::from_utf8(doc).map_err(|e| e.to_string())?;
    let (b, a, c) = parse_header(&text).ok_or("bad header")?;
    if c != ch || a > UI_API || b <= have { return Ok(None); }
    Ok(Some(UiBundle { build: b, api: a, channel: c, doc: text }))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn header() {
        assert_eq!(parse_header("{\"zp\":1,\"build\":5,\"api\":1,\"channel\":\"beta\",\"body\":\"x\"}"), Some((5, 1, "beta".to_string())));
        assert_eq!(parse_header("<!doctype html>"), None);
        assert_eq!(parse_header("{\"zp\":1,\"build\":5}"), None);
        assert_eq!(parse_header("{\"zp\":2,\"build\":5,\"api\":1,\"channel\":\"beta\"}"), None);
    }
    /// ZP_SIG_PUB / ZP_SIG_FILE (file + `<file>.sig` from `tauri signer sign`): the real signature format must verify
    #[test]
    #[ignore]
    fn real_signature() {
        let pubkey = std::fs::read_to_string(std::env::var("ZP_SIG_PUB").unwrap()).unwrap();
        let f = std::env::var("ZP_SIG_FILE").unwrap();
        let data = std::fs::read(&f).unwrap();
        let sig = std::fs::read_to_string(format!("{f}.sig")).unwrap();
        verify(pubkey.trim(), &data, &sig).unwrap();
        let mut bad = data.clone(); bad[0] ^= 1;
        assert!(verify(pubkey.trim(), &bad, &sig).is_err());
    }
    /// hits the real GitHub release of the beta channel (needs network)
    #[test]
    #[ignore]
    fn live_fetch() {
        let pubkey = std::env::var("ZP_SIG_PUB").map(|f| std::fs::read_to_string(f).unwrap()).unwrap();
        let r = tauri::async_runtime::block_on(fetch_bundle(pubkey.trim(), "beta", 0, BASE)).unwrap();
        let b = r.expect("a bundle");
        println!("got build {} api {} {} bytes", b.build, b.api, b.doc.len());
        assert!(tauri::async_runtime::block_on(fetch_bundle(pubkey.trim(), "beta", b.build, BASE)).unwrap().is_none());
    }
    #[test]
    fn channel_file() {
        assert!(matches!(channel(), "stable" | "beta"));
    }
}
