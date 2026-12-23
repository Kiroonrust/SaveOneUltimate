// Resolves a song entry to iTunes preview + cover via the iTunes Search API.
// Results are cached in localStorage so each song is looked up only once.
// Also supports listing the other tracks of a song's album (used by the "swap song" feature).
const CACHE_KEY = 'ssbu:itunes-cache:v2';
const ALBUM_CACHE_KEY = 'ssbu:album-cache:v1';
const ENDPOINT = 'https://itunes.apple.com/search';
const LOOKUP = 'https://itunes.apple.com/lookup';

function readJson(key) {
  try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; }
}
function writeJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full or blocked */ }
}

function normalize(str) {
  return (str || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

function toMeta(hit) {
  return {
    previewUrl: hit.previewUrl,
    // iTunes returns 100x100 art; the URL pattern allows a larger size.
    cover: (hit.artworkUrl100 || '').replace('100x100bb', '600x600bb'),
    album: hit.collectionName,
    albumId: hit.collectionId,
    year: hit.releaseDate ? new Date(hit.releaseDate).getFullYear() : undefined,
    itunesTitle: hit.trackName,
  };
}

// Pick the best match: prefer same artist and a title match, and require a preview.
function pickBest(results, song) {
  const wantTitle = normalize(song.title);
  const wantArtist = normalize(song.artist);
  let best = null;
  let bestScore = -1;
  for (const r of results) {
    if (!r.previewUrl) continue;
    let score = 0;
    const t = normalize(r.trackName);
    const a = normalize(r.artistName);
    if (t === wantTitle) score += 4;
    else if (t.includes(wantTitle) || wantTitle.includes(t)) score += 2;
    if (a.includes(wantArtist) || wantArtist.includes(a)) score += 3;
    if (song.album && normalize(r.collectionName).includes(normalize(song.album))) score += 2;
    if (score > bestScore) { best = r; bestScore = score; }
  }
  return bestScore >= 3 ? best : null;
}

async function lookup(song) {
  const term = song.searchTerm ? `${song.searchTerm} ${song.title}` : `${song.artist} ${song.title}`;
  const url = `${ENDPOINT}?${new URLSearchParams({ term, media: 'music', entity: 'song', limit: '10', country: song.country || 'US' })}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`iTunes HTTP ${res.status}`);
  const json = await res.json();
  const hit = pickBest(json.results || [], song);
  return hit ? toMeta(hit) : null;
}

// Returns { songs, missing } where songs are playable and missing could not be resolved.
export async function resolveSongs(songs, { onProgress } = {}) {
  const cache = readJson(CACHE_KEY);
  const resolved = [];
  const missing = [];
  let done = 0;

  for (const song of songs) {
    let meta = cache[song.id];
    if (meta === undefined) {
      try {
        meta = await lookup(song);
        cache[song.id] = meta; // null is cached too, to avoid hammering the API
      } catch (err) {
        missing.push({ song, reason: err.message });
        done++; onProgress?.(done, songs.length);
        continue;
      }
    }
    if (meta) resolved.push({ ...song, ...meta, album: song.album || meta.album, year: song.year || meta.year });
    else missing.push({ song, reason: 'No iTunes preview found' });
    done++; onProgress?.(done, songs.length);
  }

  writeJson(CACHE_KEY, cache);
  return { songs: resolved, missing };
}

// Lists the tracks of the album a song belongs to (for the "swap song" feature).
// Uses the albumId when known, otherwise searches the album by name first.
export async function getAlbumTracks(song) {
  const cache = readJson(ALBUM_CACHE_KEY);
  let albumId = song.albumId;
  if (!albumId) {
    const term = `${song.artist} ${song.album || song.title}`;
    const url = `${ENDPOINT}?${new URLSearchParams({ term, media: 'music', entity: 'album', limit: '5', country: song.country || 'US' })}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`iTunes HTTP ${res.status}`);
    const json = await res.json();
    const wantAlbum = normalize(song.album);
    const hit = (json.results || []).find((r) => normalize(r.collectionName).includes(wantAlbum)) || (json.results || [])[0];
    albumId = hit?.collectionId;
  }
  if (!albumId) return [];
  if (cache[albumId]) return cache[albumId];

  const url = `${LOOKUP}?${new URLSearchParams({ id: String(albumId), entity: 'song', country: song.country || 'US' })}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`iTunes HTTP ${res.status}`);
  const json = await res.json();
  const tracks = (json.results || [])
    .filter((r) => r.wrapperType === 'track' && r.kind === 'song')
    .map((r) => ({ title: r.trackName, trackNumber: r.trackNumber, ...toMeta(r) }));
  cache[albumId] = tracks;
  writeJson(ALBUM_CACHE_KEY, cache);
  return tracks;
}

// Swaps are remembered per song id, so the friend's choice survives a reload.
const SWAP_KEY = 'ssbu:swaps:v1';
export function getSwaps() { return readJson(SWAP_KEY); }
export function saveSwap(songId, replacement) {
  const swaps = readJson(SWAP_KEY);
  swaps[songId] = replacement;
  writeJson(SWAP_KEY, swaps);
}
export function clearSwaps() { localStorage.removeItem(SWAP_KEY); }

export function clearCache() {
  localStorage.removeItem(CACHE_KEY);
  localStorage.removeItem(ALBUM_CACHE_KEY);
}
