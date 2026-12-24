// Playlist and length choices on the main screen.
const PLAYLISTS = { hand: 'data/songs.json', tidal: 'data/friend.json' };
const read = (key, fallback) => { try { return localStorage.getItem(key) || fallback; } catch { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(key, value); } catch { /* storage blocked */ } };

export const playlistUrl = () => PLAYLISTS[read('ssbu:playlist', 'hand')] || PLAYLISTS.hand;

function shuffle(items) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// Short brawl: up to 8 random years, up to 4 random songs each, so at most 32 songs and 8 survivors.
export function applyLength(songs) {
  if (read('ssbu:length', 'full') !== 'short') return songs;
  const years = new Map();
  songs.forEach((s) => { const y = s.year || 'Unknown'; if (!years.has(y)) years.set(y, []); years.get(y).push(s); });
  const groups = shuffle([...years.values()]);
  // Prefer years that give a real battle.
  groups.sort((a, b) => Number(b.length > 1) - Number(a.length > 1));
  return groups.slice(0, 8).flatMap((g) => shuffle(g).slice(0, 4));
}

function select(label, key, fallback, options, onChange) {
  const wrap = document.createElement('label');
  wrap.className = 'hint';
  wrap.textContent = `${label} `;
  const s = document.createElement('select');
  s.className = 'btn';
  options.forEach(([value, text]) => s.add(new Option(text, value)));
  s.value = read(key, fallback);
  s.onchange = () => { write(key, s.value); onChange?.(); };
  wrap.append(s);
  return wrap;
}

async function mount() {
  const menu = document.querySelector('#screen-start .menu');
  if (!menu) return;
  // The friend list is only offered once data/friend.json has been published.
  const hasFriend = await fetch(PLAYLISTS.tidal, { method: 'HEAD' }).then((r) => r.ok).catch(() => false);
  if (!hasFriend) write('ssbu:playlist', 'hand');
  const lists = [['hand', 'Hand-picked']];
  if (hasFriend) lists.push(['tidal', "Friend's Tidal"]);
  menu.after(
    // Reload so the newly chosen list is loaded.
    select('Playlist', 'ssbu:playlist', 'hand', lists, () => location.reload()),
    select('Length', 'ssbu:length', 'full', [['full', 'Ultimate (all songs)'], ['short', 'Short (random, up to 32)']]),
  );
  // The 8-song test run uses fixed songs from the hand-picked list.
  const test = document.getElementById('btn-test-run');
  if (test) test.hidden = playlistUrl() !== PLAYLISTS.hand;
}

if (typeof document !== 'undefined') mount();
