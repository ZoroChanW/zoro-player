## Zoro Player 1.5.2

- **Fix:** editing the tags/name of the track that is playing no longer makes playback cut off a few seconds later (the player could be served stale cached audio of the old file; every load now uses a fresh stream URL).
- **Fix:** the ✕ button (and Esc) in the tag editor now closes it like Cancel.
