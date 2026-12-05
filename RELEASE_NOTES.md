## Zoro Player 1.6.2

- **Fix (Android):** in 1.6.1 the music kept pausing itself right after pressing play — the app and its web view were fighting over audio focus. Audio focus is now left to the web view again; the CPU wake-lock and "pause when headphones are unplugged" stay.
- Everything from 1.6.1 (damaged-tag fallback in the tag editor, faster first scan) is unchanged.
