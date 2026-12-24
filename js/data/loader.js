import { validateSongs } from './validate.js';
import { resolveSongs, getSwaps } from './itunes.js';
import { playlistUrl } from './mode.js';

// Resolve relative to the page (works on GitHub Pages sub-paths, never file:///).
function toUrl(path) {
  return new URL(path, document.baseURI).href;
}

// Loads the chosen song list, validates it, then resolves previews and covers from iTunes.
// Songs already resolved by the Tidal import script are used as they are.
// Songs with no iTunes preview are kept (flagged noPreview) so a YouTube link can be offered.
// Swaps chosen earlier by the player (another track from the same album) are re-applied.
export async function loadPlaylist({ url = playlistUrl(), onProgress } = {}) {
  const target = toUrl(url);
  if (location.protocol === 'file:') {
    throw new Error('Open this page through a web server (or GitHub Pages), not by double-clicking the file.');
  }
  const res = await fetch(target);
  if (!res.ok) throw new Error(`Could not load ${target} (HTTP ${res.status})`);
  const data = await res.json();
  if (!data || !Array.isArray(data.songs)) {
    const report = validateSongs(data);
    throw new Error('The song list is invalid:\n' + report.errors.join('\n'));
  }

  // Assign stable unique runtime ids, preserving any source id for exports/debugging.
  const seenIds = new Set();
  data.songs = data.songs.map((song, index) => {
    const sourceId = song && song.id != null ? String(song.id) : '';
    const candidate = sourceId.trim();
    const base = candidate || `song-${index + 1}`;
    let id = base;
    let suffix = 2;
    while (seenIds.has(id)) id = `${base}__${suffix++}`;
    seenIds.add(id);
    return { ...song, ...(sourceId ? { sourceId } : {}), id };
  });

  const report = validateSongs(data);
  report.warnings.forEach((w) => console.warn('[songs]', w));
  if (!report.ok) {
    report.errors.forEach((e) => console.error('[songs]', e));
    throw new Error('The song list is invalid:\n' + report.errors.join('\n'));
  }

  // Resolve missing audio and artwork at runtime, including entries marked noPreview.
  const needsLookup = data.songs.filter((song) => !song.previewUrl || !song.cover || song.noPreview);
  const { songs: found, missing } = await resolveSongs(needsLookup, { onProgress });
  missing.forEach((m) => console.warn(`[iTunes] ${m.song.id}: ${m.reason}`));
  const foundById = new Map(found.map((song) => [song.id, song]));
  const all = data.songs.map((song) => {
    const resolved = foundById.get(song.id);
    if (!resolved) return { ...song, noPreview: !song.previewUrl || Boolean(song.noPreview) };
    const merged = { ...song, ...resolved, previewUrl: resolved.previewUrl || (song.noPreview ? undefined : song.previewUrl), cover: resolved.cover || song.cover };
    if (!merged.previewUrl) merged.noPreview = true;
    else delete merged.noPreview;
    return merged;
  });

  // Re-apply the player's saved swaps (same album, different track).
  const swaps = getSwaps();
  const final = all.map((song) => {
    const replacement = swaps[`song:${String(song.id)}`] || swaps[song.id];
    return replacement ? { ...song, ...replacement, swapped: true } : song;
  });

  logYearCounts(final);
  return { songs: final, missing, warnings: report.warnings };
}

// Helps the playlist author spot years with fewer than 5 songs.
function logYearCounts(songs) {
  const counts = {};
  songs.forEach((s) => { const y = s.year || 'Unknown'; counts[y] = (counts[y] || 0) + 1; });
  const rows = Object.keys(counts).sort().map((y) => `${y}: ${counts[y]}${counts[y] < 5 ? '  <-- fewer than 5' : ''}`);
  console.info('[songs per year]\n' + rows.join('\n'));
}

export function youtubeLink(song) {
  if (song.youtube) return song.youtube;
  const q = encodeURIComponent(`${song.artist} ${song.title}`);
  return `https://www.youtube.com/results?search_query=${q}`;
}
