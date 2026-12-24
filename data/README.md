# Adding songs

Edit `songs.json`. Each entry:

```json
{ "id": "unique-slug", "title": "Song title", "artist": "Artist", "album": "Album", "year": 2020 }
```

- `title` and `artist` are required. `id` is optional; missing or duplicate ids are normalized to unique runtime ids when the playlist loads.
- `searchTerm` (optional) replaces the artist name in the iTunes query, useful when a song is hard to find.
- `country` (optional) selects the iTunes store (default `US`).
- Keep one song per album; the validator warns otherwise.
- Missing previews and covers (including entries marked `noPreview`) are searched through the iTunes Search API at runtime and cached in the browser. Songs without a usable match remain in the game with a graceful YouTube fallback.
