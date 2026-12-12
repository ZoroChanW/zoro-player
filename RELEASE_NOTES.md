## Zoro Player 1.12.0 — Mobile polish, fast library & Android resume fixes

**Library & speed**
- Android library scan is far quicker and **streams tracks in as they're found**; cover thumbnails are small, cached on disk and load much faster.
- Fixed an endless re-scan loop on Android (file watcher) and the scan now skips hidden folders and `Android/`.
- Tested with 20,000+ tracks: startup, search, sort and re-scan stay instant.

**Android player**
- Resuming from the widget / notification now continues the **same song at the same position**; opening the app while the native player is running hands over seamlessly.
- The status bar takes the colour of your wallpaper, for a more full-screen feel.
- No more pinch-zoom; removed the extra gap/line above the mini player.

**Mobile look**
- Tracks tab header: round search bar with clear button, a **sort menu button** (no more system dialog) and a quick list / squares / cards toggle.
- Playlists tab: **cards with a cover collage**, list or compact — pick it in Settings → Display → Phone look.
- Queue shows **track covers**, with an icon-only header that fits small screens.
- Bigger close button on folder / playlist filters.
- The playing track's cover shows a small equalizer animation.

**Themes & fonts**
- New red theme, softer yellow/rose/other palettes, better accent colour from album covers.
- More English fonts (also in the setup wizard).
- Setup wizard live preview now shows the real app, and no longer opens a wizard inside itself.

Android APKs (`Zoro-Player-android.apk` 64-bit, `Zoro-Player-android-armv7.apk` 32-bit) are attached below.
