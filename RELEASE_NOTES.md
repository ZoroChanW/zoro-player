## Zoro Player 1.5.3

- **Fix:** files with a malformed tag field (e.g. an invalid ID3 date/timestamp) could not be edited ("Encountered an invalid timestamp") and their cover art did not load. Tags are now read leniently: the broken field is skipped and everything else (cover, title, artist…) works. Saving such a file drops the broken field.
