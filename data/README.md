# Adding songs

Edit `songs.json`. Each entry:

```json
{ "id": "unique-slug", "title": "Song title", "artist": "Artist", "album": "Album", "year": 2020 }
```

- `id`, `title`, `artist` are required. `id` must be unique.
- `searchTerm` (optional) replaces the artist name in the iTunes query, useful when a song is hard to find.
- `country` (optional) selects the iTunes store (default `US`).
- Keep one song per album; the validator warns otherwise.
- Previews and covers are fetched from the iTunes Search API at runtime and cached in the browser. Songs without an iTunes preview are skipped and logged in the console.
