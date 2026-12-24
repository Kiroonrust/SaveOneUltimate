// Resolves a song entry to iTunes preview + cover via the iTunes Search API.
// Results are cached in localStorage so each song is looked up only once.
// Also supports listing the other tracks of a song's album (used by the "swap song" feature).
const CACHE_KEY = 'ssbu:itunes-cache:v3';
const ALBUM_CACHE_KEY = 'ssbu:album-cache:v2';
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

// Pick the best title/artist/album match; artwork-only hits are useful when preview is unavailable.
function pickBest(results, song) {
  const wantTitle = normalize(song.title);
  const wantArtist = normalize(song.artist);
  let best = null;
  let bestScore = -1;
  for (const r of results) {
    if (!r.previewUrl && !r.artworkUrl100) continue;
    let score = 0;
    const t = normalize(r.trackName);
    const a = normalize(r.artistName);
    const titleMatch = t === wantTitle || (t && wantTitle && (t.includes(wantTitle) || wantTitle.includes(t)));
    const artistMatch = a && wantArtist && (a.includes(wantArtist) || wantArtist.includes(a));
    if (!titleMatch || !artistMatch) continue;
    if (t === wantTitle) score += 4;
    else score += 2;
    score += 3;
    if (song.album && normalize(r.collectionName).includes(normalize(song.album))) score += 2;
    if (score > bestScore) { best = r; bestScore = score; }
  }
  return bestScore >= 3 ? best : null;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let lastRequestAt = 0;
async function requestJson(url) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const delay = Math.max(0, 250 - (Date.now() - lastRequestAt));
    if (delay) await wait(delay);
    lastRequestAt = Date.now();
    const res = await fetch(url);
    if (res.status === 429 || res.status >= 500) {
      if (attempt < 3) {
        const retryAfter = Number(res.headers?.get?.('Retry-After'));
        const backoff = Math.min(8000, 500 * (2 ** attempt));
        await wait(Math.max(backoff, Number.isFinite(retryAfter) ? retryAfter * 1000 : 0));
        continue;
      }
    }
    if (!res.ok) throw new Error(`iTunes HTTP ${res.status}`);
    return res.json();
  }
  throw new Error('iTunes request failed');
}

async function lookup(song) {
  const terms = [...new Set([song.searchTerm && `${song.searchTerm} ${song.title}`, `${song.artist} ${song.title}`].filter(Boolean))];
  for (const term of terms) {
    const url = `${ENDPOINT}?${new URLSearchParams({ term, media: 'music', entity: 'song', limit: '25', country: song.country || 'US' })}`;
    const json = await requestJson(url);
    const hit = pickBest(json.results || [], song);
    if (hit) return toMeta(hit);
  }
  return null;
}

// Returns { songs, missing } where songs are playable and missing could not be resolved.
export async function resolveSongs(songs, { onProgress } = {}) {
  const cache = readJson(CACHE_KEY);
  const resolved = [];
  const missing = [];
  let done = 0;

  for (const song of songs) {
    // Cache identity is the normalized, unique runtime id, never the source id type.
    const key = `song:${String(song.id)}`;
    let meta = Object.prototype.hasOwnProperty.call(cache, key) ? cache[key] : undefined;
    if (meta === undefined) {
      try {
        const found = await lookup(song);
        meta = found ? { ...(meta || {}), ...found } : meta || null;
        cache[key] = meta;
      } catch (err) {
        missing.push({ song, reason: err.message });
        done++; onProgress?.(done, songs.length);
        continue;
      }
    }
    if (meta) {
      const merged = { ...song, ...meta, album: song.album || meta.album, year: song.year || meta.year };
      if (!merged.previewUrl) merged.noPreview = true;
      else delete merged.noPreview;
      resolved.push(merged);
    } else missing.push({ song, reason: 'No iTunes preview or artwork found' });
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
    const json = await requestJson(url);
    const wantAlbum = normalize(song.album);
    const hit = (json.results || []).find((r) => normalize(r.collectionName).includes(wantAlbum)) || (json.results || [])[0];
    albumId = hit?.collectionId;
  }
  if (!albumId) return [];
  if (cache[albumId]) return cache[albumId];

  const url = `${LOOKUP}?${new URLSearchParams({ id: String(albumId), entity: 'song', country: song.country || 'US' })}`;
  const json = await requestJson(url);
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
  swaps[`song:${String(songId)}`] = replacement;
  writeJson(SWAP_KEY, swaps);
}
export function clearSwaps() { localStorage.removeItem(SWAP_KEY); }

export function clearCache() {
  localStorage.removeItem(CACHE_KEY);
  localStorage.removeItem(ALBUM_CACHE_KEY);
}
