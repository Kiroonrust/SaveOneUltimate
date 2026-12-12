#!/usr/bin/env python3
"""
Export Tidal favorites + playlists -> songs.json (sorted by year).

Usage:
    pip install tidalapi
    python tidal_export.py

First run opens a browser link to log in to your Tidal account.
The token is cached, later runs are automatic.

Output format (matches the game):
{
  "1998": [{ "title": "Teardrop", "artist": "Massive Attack", "link": "" }],
  ...
}
"""

import json
import sys
from collections import defaultdict

try:
    import tidalapi
except ImportError:
    sys.exit("tidalapi not installed. Run:  pip install tidalapi")

OUT_FILE = "songs.json"


def year_of_track(t):
    """Release year from the album (fall back to track year, then 'unknown')."""
    try:
        if t.album and t.album.release_date:
            return str(t.album.release_date.year)
    except Exception:
        pass
    try:
        if t.release_date:
            return str(t.release_date.year)
    except Exception:
        pass
    return "unknown"


def collect_tracks(session):
    """Favorites + every user playlist, deduplicated by (title, artist)."""
    seen = set()
    tracks = []

    def add(t):
        key = (t.name.lower().strip(), t.artist.name.lower().strip())
        if key in seen:
            return
        seen.add(key)
        tracks.append(t)

    print("Fetching favorites…")
    fav = tidalapi.Favorites(session, session.user.id)
    for t in fav.tracks():
        add(t)

    print("Fetching playlists…")
    for pl in session.user.playlists():
        print(f"  • {pl.name}")
        for t in pl.tracks():
            add(t)

    return tracks


def build_json(tracks):
    by_year = defaultdict(list)
    for t in tracks:
        by_year[year_of_track(t)].append({
            "title": t.name,
            "artist": t.artist.name,
            "link": f"https://tidal.com/track/{t.id}",
        })

    out = {}
    for year in sorted(by_year, key=lambda y: (y == "unknown", y)):
        songs = sorted(by_year[year], key=lambda s: (s["title"].lower(), s["artist"].lower()))
        out[year] = songs
    return out


def main():
    session = tidalapi.Session()
    # Loads cached token if present, otherwise starts the browser login flow.
    if not session.load_oauth_session():
        session.login_oauth_simple()

    tracks = collect_tracks(session)
    if not tracks:
        sys.exit("No tracks found — check that your account has favorites/playlists.")

    data = build_json(tracks)
    total = sum(len(v) for v in data.values())
    with open(OUT_FILE, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

    print(f"\n✅ {total} songs written to {OUT_FILE} across {len(data)} years:")
    for y, songs in data.items():
        print(f"  {y}: {len(songs)} songs")
    print("\nNext: commit songs.json to the repo (iTunes finds previews/covers automatically).")


if __name__ == "__main__":
    main()
