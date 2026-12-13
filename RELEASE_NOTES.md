## Zoro Player 1.13.0 — Instant library, silent UI updates & smoother Android

**New**
- **Silent interface updates:** small look-and-feel fixes can now reach you without installing a new version. The app quietly checks shortly after it starts, verifies a signed update, and uses it the next time you open it. Offline? Nothing happens. If an update ever fails to start, the app switches back to the built-in interface by itself.
- New sort option **Recently added**: the newest tracks come first, so a freshly downloaded song shows up at the top.

**Android library & speed**
- The library is now read from Android's media database: a few hundred songs appear in well under a second, and re-scans take a few milliseconds.
- New downloads are picked up as soon as you come back to the app — no need to close it completely.
- The first start shows your last played track and colours straight away instead of after a scan; resume no longer jumps to a wrong second.

**Mobile look**
- The mini-player progress line now runs edge to edge.
- Heart and star rating row redesigned with bigger, easier-to-tap targets.

**Fixes**
- Widget / notification resume continues the same song at the same position.
- Fixed a rare case where the song paused right after start or seeked into the wrong position.
- Extra diagnostics in the log for hunting playback problems.

Android APKs (`Zoro-Player-android.apk` 64-bit, `Zoro-Player-android-armv7.apk` 32-bit) are attached below.
