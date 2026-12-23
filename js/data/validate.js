// Validates the song list. Returns { ok, errors, warnings }.
export function validateSongs(data) {
  const errors = [];
  const warnings = [];

  if (!data || !Array.isArray(data.songs)) {
    return { ok: false, errors: ['songs.json must contain a "songs" array.'], warnings };
  }

  const seenIds = new Set();
  const seenAlbums = new Map();

  data.songs.forEach((s, i) => {
    const where = `songs[${i}]${s && s.id ? ` (${s.id})` : ''}`;
    for (const key of ['id', 'title', 'artist']) {
      if (typeof s?.[key] !== 'string' || !s[key].trim()) {
        errors.push(`${where}: missing required field "${key}".`);
      }
    }
    if (s?.id) {
      if (seenIds.has(s.id)) errors.push(`${where}: duplicate id.`);
      seenIds.add(s.id);
    }
    if (s?.album && s?.artist) {
      const k = `${s.artist}::${s.album}`.toLowerCase();
      if (seenAlbums.has(k)) {
        warnings.push(`${where}: second song from album "${s.album}" (first: ${seenAlbums.get(k)}).`);
      } else {
        seenAlbums.set(k, s.id);
      }
    }
  });

  if (data.songs.length < 4) warnings.push('Fewer than 4 songs: the game needs more to be fun.');

  return { ok: errors.length === 0, errors, warnings };
}
