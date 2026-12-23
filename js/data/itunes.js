// Resolves a song entry to iTunes preview + cover via the iTunes Search API.
// Results are cached in localStorage so each song is looked up only once.
const CACHE_KEY = 'ssbu:itunes-cache:v1';
const ENDPOINT = 'https://itunes.apple.com/search';

function readCache() {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY)) || {}; } catch { return {}; }
}
function writeCache(cache) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch { /* storage full or blocked */ }
}

function normalize(str) {
  return (str || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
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
  if (!hit) return null;
  return {
    previewUrl: hit.previewUrl,
    // iTunes returns 100x100 art; the URL pattern allows a larger size.
    cover: (hit.artworkUrl100 || '').replace('100x100bb', '600x600bb'),
    album: hit.collectionName,
    year: hit.releaseDate ? new Date(hit.releaseDate).getFullYear() : undefined,
  };
}

// Returns { songs, missing } where songs are playable and missing could not be resolved.
export async function resolveSongs(songs, { onProgress } = {}) {
  const cache = readCache();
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
        meta = undefined;
        missing.push({ song, reason: err.message });
        done++; onProgress?.(done, songs.length);
        continue;
      }
    }
    if (meta) resolved.push({ ...song, ...meta, album: song.album || meta.album, year: song.year || meta.year });
    else missing.push({ song, reason: 'No iTunes preview found' });
    done++; onProgress?.(done, songs.length);
  }

  writeCache(cache);
  return { songs: resolved, missing };
}

export function clearCache() { localStorage.removeItem(CACHE_KEY); }
