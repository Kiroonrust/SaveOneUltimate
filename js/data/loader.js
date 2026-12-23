import { validateSongs } from './validate.js';
import { resolveSongs } from './itunes.js';

// Resolve relative to the page (works on GitHub Pages sub-paths, never file:///).
function toUrl(path) {
  return new URL(path, document.baseURI).href;
}

// Loads data/songs.json, validates it, then resolves previews and covers from iTunes.
// Songs with no iTunes preview are kept (flagged noPreview) so a YouTube link can be offered.
export async function loadPlaylist({ url = 'data/songs.json', onProgress } = {}) {
  const target = toUrl(url);
  if (location.protocol === 'file:') {
    throw new Error('Open this page through a web server (or GitHub Pages), not by double-clicking the file.');
  }
  const res = await fetch(target);
  if (!res.ok) throw new Error(`Could not load ${target} (HTTP ${res.status})`);
  const data = await res.json();

  const report = validateSongs(data);
  report.warnings.forEach((w) => console.warn('[songs.json]', w));
  if (!report.ok) {
    report.errors.forEach((e) => console.error('[songs.json]', e));
    throw new Error('songs.json is invalid:\n' + report.errors.join('\n'));
  }

  const { songs, missing } = await resolveSongs(data.songs, { onProgress });
  missing.forEach((m) => console.warn(`[iTunes] ${m.song.id}: ${m.reason}`));

  // Keep unresolved songs, playable through a YouTube link instead of a preview.
  const fallback = missing.map((m) => ({ ...m.song, noPreview: true }));
  return { songs: [...songs, ...fallback], missing, warnings: report.warnings };
}

export function youtubeLink(song) {
  if (song.youtube) return song.youtube;
  const q = encodeURIComponent(`${song.artist} ${song.title}`);
  return `https://www.youtube.com/results?search_query=${q}`;
}
