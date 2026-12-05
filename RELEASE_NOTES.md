## Zoro Player 1.6.1

- **Fix (all platforms):** files whose tags are badly damaged ("Text decoding: Found invalid encoding") can now be opened in the tag editor. The broken tags are ignored, and whatever you type and save replaces them.
- **Android:** faster first library scan (work-stealing, many more parallel readers on shared storage).
- **Android:** steadier background playback — the CPU stays awake while music plays, audio focus is respected (calls / other audio apps pause the music and it resumes after short interruptions), and unplugging headphones pauses.
- Android APKs (`Zoro-Player-android.apk` 64-bit, `Zoro-Player-android-armv7.apk` 32-bit) are attached below.
