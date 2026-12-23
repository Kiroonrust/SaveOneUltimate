import { validateSongs } from './validate.js';
import { resolveSongs } from './itunes.js';

// Loads data/songs.json, validates it, then resolves previews and covers from iTunes.
export async function loadPlaylist({ url = 'data/songs.json', onProgress } = {}) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${url} (HTTP ${res.status})`);
  const data = await res.json();

  const report = validateSongs(data);
  report.warnings.forEach((w) => console.warn('[songs.json]', w));
  if (!report.ok) {
    report.errors.forEach((e) => console.error('[songs.json]', e));
    throw new Error('songs.json is invalid:\n' + report.errors.join('\n'));
  }

  const { songs, missing } = await resolveSongs(data.songs, { onProgress });
  missing.forEach((m) => console.warn(`[iTunes] ${m.song.id}: ${m.reason}`));
  return { songs, missing, warnings: report.warnings };
}
