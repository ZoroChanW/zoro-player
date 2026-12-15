# Zoro Player

A music player for **Windows and Android**, built with **Tauri 2, Rust, and vanilla JavaScript**. Zoro Player combines a Persian-first, right-to-left interface with an English left-to-right option, powerful local-library tools, and a distinctive monochrome desktop design.

## A distinctive visual identity

Zoro Player is designed to feel less like a generic music app and more like a carefully crafted desktop environment. Its default **Monochrome** theme takes inspiration from Omarchy and terminal interfaces:

- A restrained black-and-white palette, crisp thin borders, and carefully tiled panels.
- Monospaced typography using JetBrains Mono, paired with Vazirmatn for Persian text.
- A compact, information-dense library layout with a terminal-like track list.
- A CAVA-inspired block visualizer and a minimal bottom status bar.
- Cover art integrated into the interface without overwhelming its clean monochrome identity.

The look is not locked to one style. Switch between **Monochrome**, **Mono + Cover**, **Paper**, **Amber**, and **Phosphor**, then fine-tune backgrounds, accent colors, blur, brightness, panel opacity, corner radius, cover presentation, and font size. The result is a music player with a recognizable visual character that can still be made your own.

## Screenshots

> The screenshots use generated sample artwork and fictional tracks.

| | |
|---|---|
| ![Player](docs/screenshots/player.png) | ![Library](docs/screenshots/library.png) |
| **Player** — now playing, cover art, block visualizer, track list | **Library** — every track with its cover, grid or list view |
| ![Context menu](docs/screenshots/context-menu.png) | ![Tag editor](docs/screenshots/tag-editor.png) |
| **Right-click menu** — play next, add to queue or playlist, show in folder, info, edit, remove | **Tag editor** — file name, all tags and embedded cover art |
| ![Play queue](docs/screenshots/queue.png) | ![Equalizer](docs/screenshots/equalizer.png) |
| **Play queue** — reorder, remove, shuffle what plays next | **Equalizer** — 10 bands, preamp, presets and a live response curve |
| ![Appearance](docs/screenshots/appearance.png) | ![English interface](docs/screenshots/english-library.png) |
| **Appearance** — themes, backgrounds, visualizer, cover and widget options | **English (LTR)** — the whole interface also works left-to-right |

<p align="center">
  <img src="docs/screenshots/widget.png" alt="Desktop widget" width="390"><br>
  <em>Compact desktop widget</em>
</p>

## Download

Pre-built packages are published on the [Releases](https://github.com/ZoroChanW/zoro-player/releases) page:

- **`Zoro Player_<version>_x64-setup.exe`** — Windows installer with a Start-menu entry and uninstaller.
- **`Zoro-Player-portable-x64.exe`** — single portable executable (needs the WebView2 runtime, included with Windows 11 and current Windows 10).
- **`Zoro-Player-android.apk`** — Android, 64-bit (most phones).
- **`Zoro-Player-android-armv7.apk`** — Android, 32-bit (older phones).

Releases are built automatically by GitHub Actions: pushing release notes to `main` (or a `v*` tag) builds Windows and Android and publishes them together.

### Branches and test builds

| Branch | What it is |
|---|---|
| `main` | Stable. Every release comes from here. |
| `beta` | Test builds. Each push produces a pre-release (`v<version>-beta.N`) with Windows and Android packages. Beta builds also show a **Developer** tab in Settings. |

## Android

The same interface runs on Android inside a WebView, with a native layer for media playback:

- Library read from Android's media database (a few hundred songs appear in under a second); new downloads show up as soon as you return to the app.
- Native media notification, lock-screen and Bluetooth controls, home-screen widget, sleep timer.
- A phone-first layout: bottom navigation, mini-player, full-screen Now Playing with swipe gestures, grid / card / list library views, and a bottom-sheet context menu.
- **Edit the player live:** tap the pencil on the Now Playing screen, touch a part of the player (cover, text, progress bar, buttons, visualizer, background) and just its settings slide in, with every change visible as you make it.
- Status bar and navigation bar take the colour of your wallpaper.
- Settings are grouped into collapsible cards so each tab stays short.

### Silent interface updates

Small look-and-feel fixes can reach you without installing a new version. Shortly after start the app checks GitHub for a newer **signed** copy of its interface (HTML / CSS / JS), keeps it, and uses it the next time you open the app. Offline or anything unexpected? Nothing happens. If a downloaded interface ever fails to start, the app falls back to the built-in one by itself. The *Check for updates* button checks for both a new app version and a new interface.

How it works, briefly: a workflow bundles `src/` into one file, signs it with the same minisign key as the app updater, and publishes it to a rolling `ui-stable` / `ui-beta` pre-release. The app verifies the signature against the public key in `tauri.conf.json`, and only accepts bundles whose `api` level it understands (bumped whenever the interface needs a newer native layer).

## Features

### Music library
- Add individual audio files or multiple folders, including nested subfolders.
- Sort by folder order, title, artist, album, duration, play count, last played or **recently added** — your choice is remembered.
- Drag and drop files or folders into the player.
- Browse tracks with cover art in grid or list view; search, sort, and multi-select.
- Cache metadata in SQLite for fast startup and incremental rescanning.
- Optionally watch music folders and refresh the library when files change.

### Playback and organization
- Create, rename, duplicate, customize, reorder, and delete playlists.
- Manage the play queue: add tracks, play next, reorder, shuffle, and remove tracks.
- Shuffle, repeat modes, playback speed, volume, mute, media keys, and resume-last-track.
- Keep playback running in the Windows system tray when the main window is closed.

### Track details and audio
- View and edit track titles, artist and album information, tags, embedded artwork, and file names.
- Read embedded cover art or common folder artwork files.
- 10-band equalizer with preamp, built-in and custom presets, live response curve, and optional limiter.
- Block, bar, mirrored, wave, and circular visualizers; cover artwork reacts to bass.
- Compact transparent desktop widget with cover art, playback controls, and a visualizer.

### Lyrics
- Time-synced lyrics with the current line highlighted, click-to-seek, adjustable size and a blurred-cover background.
- Sources in order: `.lrc`/`.txt` next to the song → embedded tags → local cache → [LRCLIB](https://lrclib.net) (optional; only title, artist, album and duration are sent).

### Smarter listening
- Play counts, favorites, 1–5 star ratings and smart playlists (rule-based, e.g. "2020+ with 4★ or more").
- Gapless playback, crossfade and ReplayGain loudness normalization (track or album mode).
- Open audio files straight from Explorer; register as a default player; single instance.
- Signed in-app updates from GitHub Releases (plus silent interface updates on Android).

### Languages
- Persian (RTL) and English (LTR) interfaces, including the desktop widget.

## فارسی (خلاصه)

**Zoro Player** یک پخش‌کنندهٔ موسیقی برای ویندوز و اندروید با Tauri و Rust است؛ رابط فارسی راست‌به‌چپ (و انگلیسی)، اکولایزر ۱۰ باندی، متن آهنگ همگام با موسیقی، پلی‌لیست هوشمند، امتیاز و علاقه‌مندی، پخش بدون وقفه و کراس‌فید، ویجت دسکتاپ و ویرایش تگ. نسخهٔ اندروید ویرایش زندهٔ ظاهر پلیر با دکمهٔ مداد، آپدیت بی‌صدای رابط و رنگ‌گرفتن نوار بالا از کاور رو هم داره. از صفحهٔ [Releases](https://github.com/ZoroChanW/zoro-player/releases) فایل نصب یا نسخهٔ قابل‌حمل را بگیرید. اگر باگی دیدید در Issues بنویسید.

## Audio formats

The library recognizes:

`mp3`, `flac`, `wav`, `ogg`, `oga`, `opus`, `m4a`, `aac`, `weba`, `webm`, `wma`, `ape`, `wv`, `aif`, `aiff`, `aifc`, `caf`, `mka`, `mpc`, and `tta`.

Formats supported by the Windows WebView audio engine play directly. Other formats are decoded to WAV by the Rust backend using Symphonia, with FFmpeg as a fallback where needed.

If FFmpeg is required, place `ffmpeg.exe` next to the application executable, in an `ffmpeg` subfolder beside it, or in the application's data directory. It can also be available through `PATH`, or selected with the `ZORO_FFMPEG` environment variable.

## Tech stack

| Component | Technology |
|---|---|
| Desktop framework | [Tauri 2](https://tauri.app/) |
| Backend | [Rust](https://www.rust-lang.org/) |
| Frontend | HTML, CSS, vanilla JavaScript |
| Audio metadata and tags | [Lofty](https://github.com/Serial-ATA/lofty) |
| Audio decoding | [Symphonia](https://github.com/pdeljanov/Symphonia), FFmpeg fallback |
| Library cache | SQLite via `rusqlite` |
| File discovery | `walkdir` |
| Folder monitoring | `notify-debouncer-mini` |
| Audio processing | Web Audio API |
| Visualizers | Canvas |

## Requirements

To build Zoro Player on Windows, install:

1. [Node.js](https://nodejs.org/)
2. [Rust](https://www.rust-lang.org/tools/install) with the MSVC toolchain
3. [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) with **Desktop development with C++**
4. [Microsoft Edge WebView2](https://developer.microsoft.com/microsoft-edge/webview2/) (usually already installed on Windows 10 and 11)

## Development

Clone the repository and install dependencies:

```powershell
git clone https://github.com/ZoroChanW/zoro-player.git
cd zoro-player
npm install
npm run dev
```

## Build

(The Android build is done by the `android.yml` workflow, which generates a Tauri Android project, applies `android/patch.py` and the Kotlin files in `android/kotlin/`, and signs the APKs.)

You can download ready-made builds from [Releases](https://github.com/ZoroChanW/zoro-player/releases). To build it yourself, create the Windows NSIS installer:

```powershell
npm run build
```

The installer is generated under:

```
src-tauri/target/release/bundle/nsis/
```

## Keyboard shortcuts

| Shortcut | Action |
|---|---|
| `Space` | Play / pause |
| `←` / `→` | Seek backward / forward by 5 seconds |
| `Ctrl + ←` / `Ctrl + →` | Previous / next track |
| `↑` / `↓` | Increase / decrease volume |
| `M` | Mute / unmute |
| `S` | Toggle shuffle |
| `R` | Cycle repeat mode |
| `E` | Open / close the equalizer |
| `V` | Change visualizer |
| `L` | Open the library |
| `Q` | Open the play queue |
| `Y` | Open the lyrics |
| `F` / `0`–`5` | Favorite / rate the current track |

## Data and privacy

Zoro Player is designed around a local music library. Track metadata is cached in a SQLite database in the application's data directory, while interface preferences and library-related state are persisted locally.

Your music files remain in their original locations. Removing a track from Zoro Player does **not** delete the file from disk.

## Fonts and licenses

The project bundles [JetBrains Mono](https://www.jetbrains.com/lp/mono/) and [Vazirmatn](https://github.com/rastikerdar/vazirmatn). Their Open Font License files are included in `src/fonts/`.

## Support

If Zoro Player is useful to you, you can support its development: **[donofa.com/zorochanw](https://donofa.com/zorochanw)** ❤️

اگه از برنامه خوشت اومد، می‌تونی از طریق لینک بالا حمایت کنی. ممنون!

---

Made with care by [ZoroChanW](https://github.com/ZoroChanW).
