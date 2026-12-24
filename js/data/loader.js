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

  const report = validateSongs(data);
  report.warnings.forEach((w) => console.warn('[songs]', w));
  if (!report.ok) {
    report.errors.forEach((e) => console.error('[songs]', e));
    throw new Error('The song list is invalid:\n' + report.errors.join('\n'));
  }

  const ready = data.songs.filter((s) => s.previewUrl || s.noPreview);
  const { songs, missing } = await resolveSongs(data.songs.filter((s) => !s.previewUrl && !s.noPreview), { onProgress });
  missing.forEach((m) => console.warn(`[iTunes] ${m.song.id}: ${m.reason}`));

  // Keep unresolved songs, playable through a YouTube link instead of a preview.
  const fallback = missing.map((m) => ({ ...m.song, noPreview: true }));
  const all = [...ready, ...songs, ...fallback];

  // Re-apply the player's saved swaps (same album, different track).
  const swaps = getSwaps();
  const final = all.map((s) => (swaps[s.id] ? { ...s, ...swaps[s.id], swapped: true } : s));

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
