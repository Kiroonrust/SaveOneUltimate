// Playlist and length choices on the main screen.
const PLAYLISTS = { hand: 'data/songs.json', tidal: 'data/friend.json' };
const read = (key, fallback) => { try { return localStorage.getItem(key) || fallback; } catch { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(key, value); } catch { /* storage blocked */ } };

export const playlistUrl = () => PLAYLISTS.tidal;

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

async function mount() {
  const menu = document.querySelector('#screen-start .menu');
  if (!menu) return;
  const settings = document.createElement('fieldset');
  settings.className = 'run-settings';
  settings.innerHTML = '<legend>Choose your run</legend><p class="run-settings__intro">Pick the size of your soundtrack battle.</p>';
  const choices = document.createElement('div');
  choices.className = 'run-settings__choices';
  const activePlaylist = read('ssbu:playlist', 'tidal');
  const options = [
    { value: 'full', title: 'Ultimate', note: 'Every song. Every year.', file: PLAYLISTS[activePlaylist] || PLAYLISTS.tidal },
    { value: 'short', title: 'Short Brawl', note: 'Up to 8 years · 4 tracks per year', file: PLAYLISTS[activePlaylist] || PLAYLISTS.tidal },
  ];
  let fullCount = null;
  try {
    const response = await fetch(new URL(options[0].file, document.baseURI));
    if (response.ok) { const data = await response.json(); fullCount = data.songs?.length ?? null; }
  } catch { /* count will be announced as unavailable */ }
  const selected = read('ssbu:length', 'full');
  for (const option of options) {
    const label = document.createElement('label');
    label.className = 'run-choice';
    const input = document.createElement('input');
    input.type = 'radio'; input.name = 'run-length'; input.value = option.value; input.checked = selected === option.value;
    input.addEventListener('change', () => write('ssbu:length', option.value));
    const content = document.createElement('span'); content.className = 'run-choice__content';
    const title = document.createElement('span'); title.className = 'run-choice__title'; title.textContent = option.title;
    const note = document.createElement('span'); note.className = 'run-choice__note'; note.textContent = option.note;
    const count = document.createElement('span'); count.className = 'run-choice__count';
    count.textContent = option.value === 'full' ? (fullCount === null ? 'Song count unavailable' : `${fullCount.toLocaleString()} songs`) : (fullCount === null ? 'Random selection' : `Random selection · up to ${Math.min(32, fullCount)} songs`);
    content.append(title, note, count); label.append(input, content); choices.append(label);
  }
  settings.append(choices);
  menu.after(settings);
}

if (typeof document !== 'undefined') mount();
