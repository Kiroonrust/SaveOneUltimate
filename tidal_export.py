#!/usr/bin/env python3
"""
Exporte les titres favoris + playlists d'un compte Tidal
vers songs.json, tries par annee (annee de sortie de l'album).

Usage :
    pip install tidalapi
    python tidal_export.py

Au premier lancement, un lien s'affiche : ouvre-le dans un navigateur,
connecte-toi a Tidal, et le token est mis en cache dans tidal-session.json.
Les executions suivantes reutilisent automatiquement la session.
"""

import json
import os
import re
import sys
import unicodedata
from collections import defaultdict
from datetime import date

try:
    import tidalapi
except ImportError:
    sys.exit("tidalapi n'est pas installe. Lance :  pip install tidalapi")

SESSION_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "tidal-session.json")
OUTPUT_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "songs.json")

# Suffixes courants de variantes, retires du titre pour le dedoublonnage
VARIANT_RE = re.compile(
    r"\b(remaster(ed)?( version)?|remix|radio edit|single version|album version|"
    r"extended (mix|version|play)|original mix|bonus track|explicit|deluxe|"
    r"mono|stereo|\d{4}\s*(remaster|mix))\b",
    re.IGNORECASE,
)


def normalize(text):
    """Minuscules, sans accents, ponctuation ni espaces superflus."""
    text = unicodedata.normalize("NFKD", text)
    text = "".join(c for c in text if not unicodedata.combining(c))
    text = text.lower()
    text = re.sub(r"\(.*?\)|\[.*?\]", " ", text)  # parenth/crochets
    text = VARIANT_RE.sub(" ", text)
    text = re.sub(r"[^a-z0-9]+", " ", text)
    return text.strip()


def connect():
    """Se connecte a Tidal en reutilisant la session en cache si possible."""
    session = tidalapi.Session()

    # Reessayer avec une session sauvegardee (token cache)
    if os.path.exists(SESSION_FILE):
        try:
            with open(SESSION_FILE, encoding="utf-8") as f:
                data = json.load(f)
            ok = session.login_oauth_session(
                token_type=data.get("token_type"),
                access_token=data.get("access_token"),
                expiry_time=data.get("expiry_time"),
                refresh_token=data.get("refresh_token"),
            )
            if ok:
                return session
        except Exception:
            pass  # session expiree/invalide -> on repart sur un login frais

    # Login interactif : affiche un lien a ouvrir dans le navigateur
    session.login_oauth_simple()

    # Sauvegarder le token pour les prochaines fois
    try:
        with open(SESSION_FILE, "w", encoding="utf-8") as f:
            json.dump(
                {
                    "token_type": session.token_type,
                    "access_token": session.access_token,
                    "refresh_token": session.refresh_token,
                    "expiry_time": str(session.expiry_time),
                },
                f,
            )
    except Exception:
        pass  # pas bloquant : il faudra juste se reconnecter la prochaine fois

    return session


def album_year(album):
    """Annee de sortie de l'album, ou 'unknown' si indisponible."""
    if not album:
        return "unknown"
    for attr in ("release_date", "releaseDateTime"):
        d = getattr(album, attr, None)
        if isinstance(d, date):
            return str(d.year)
        if isinstance(d, str) and len(d) >= 4 and d[:4].isdigit():
            return d[:4]
    return "unknown"


def main():
    session = connect()
    user = session.user

    # --- Collecter les tracks (favoris + playlists) ---
    tracks = []

    print("Recuperation des favoris...")
    tracks += user.favorites.tracks()

    print("Recuperation des playlists...")
    for pl in user.playlists():
        print(f"  - {pl.name}")
        tracks += pl.tracks()

    if not tracks:
        sys.exit("Aucun titre recupere. Verifie que ton compte a des favoris ou playlists.")

    # --- Dedoublonnage agressif : (titre normalise | artiste normalise) ---
    # On garde la version dont l'annee de sortie est la plus ancienne
    # (l'originale, pas un remix/reissue), et le libelle le plus court.
    seen = {}
    duplicates = 0
    for t in tracks:
        try:
            artist = t.artist.name if t.artist else "Unknown artist"
        except Exception:
            artist = "Unknown artist"
        key = (normalize(t.name), normalize(artist))
        year = album_year(t.album)
        num_year = int(year) if year.isdigit() else 9999
        entry = {
            "title": t.name.strip(),
            "artist": artist.strip(),
            "link": f"https://tidal.com/track/{t.id}",
            "album_year": year,
            "_num_year": num_year,
        }
        if key not in seen:
            seen[key] = entry
        else:
            duplicates += 1
            old = seen[key]
            if num_year < old["_num_year"]:
                entry["title"] = old["title"] if len(old["title"]) <= len(entry["title"]) else entry["title"]
                seen[key] = entry

    if duplicates:
        print(f"{duplicates} doublon(s) ignore(s) apres normalisation.")

    # --- Regrouper par annee et trier ---
    by_year = defaultdict(list)
    for song in seen.values():
        by_year[song["album_year"]].append(song)

    out = {}
    for year in sorted(by_year, key=lambda y: (y == "unknown", y)):
        songs = sorted(by_year[year], key=lambda s: s["title"].lower())
        out[year] = [
            {"title": s["title"], "artist": s["artist"], "link": s["link"]}
            for s in songs
        ]

    # --- Ecrire songs.json ---
    with open(OUTPUT_FILE, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)

    # --- Resume ---
    total = sum(len(v) for v in out.values())
    print(f"\n{total} titres exportes dans {OUTPUT_FILE}")
    for year, songs in out.items():
        print(f"  {year}: {len(songs)} titres")


if __name__ == "__main__":
    main()
