// Playlist and length choices on the main screen.
const DEFAULT_PLAYLIST = 'data/curated.json';
const TARGET_SONGS = 128;
const SONGS_PER_YEAR = 3;
const read = (key, fallback) => { try { return localStorage.getItem(key) || fallback; } catch { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(key, value); } catch { /* storage blocked */ } };

export const playlistUrl = () => DEFAULT_PLAYLIST;

function shuffle(items) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function songsByYear(songs) {
  const years = new Map();
  songs.forEach((song) => { const year = song.year || 'Unknown'; if (!years.has(year)) years.set(year, []); years.get(year).push(song); });
  return years;
}

export function midSongCount(songs) {
  return [...songsByYear(songs).values()].reduce((total, group) => total + Math.min(SONGS_PER_YEAR, group.length), 0);
}

export function shortSongCount(songs) {
  return [...songsByYear(songs).values()].map((group) => Math.min(4, group.length)).sort((a, b) => b - a).slice(0, 8).reduce((a, b) => a + b, 0);
}

// A random, year-balanced run. The three-per-year floor wins when it exceeds the target.
export function applyLength(songs, mode = read('ssbu:length', 'medium'), decadeOverride = null) {
  if (mode === 'decade') {
    const decade = decadeOverride == null ? read('ssbu:decade', '2000') : String(decadeOverride);
    return songs.filter((song) => { const year = Number(song.year); return Number.isFinite(year) && Math.floor(year / 10) * 10 === Number(decade); });
  }
  if (mode === 'full') return songs;
  const years = songsByYear(songs);
  if (mode === 'medium') {
    const groups = [...years.values()].map((group) => shuffle(group));
    const selected = groups.flatMap((group) => group.slice(0, SONGS_PER_YEAR));
    if (selected.length >= TARGET_SONGS) return shuffle(selected);
    const selectedIds = new Set(selected.map((song) => song.id));
    const extras = shuffle(songs.filter((song) => !selectedIds.has(song.id)));
    return shuffle([...selected, ...extras.slice(0, TARGET_SONGS - selected.length)]);
  }
  if (mode !== 'short') return songs;
  const groups = shuffle([...years.values()]);
  groups.sort((a, b) => b.length - a.length);
  return groups.slice(0, 8).flatMap((group) => shuffle(group).slice(0, 4));
}

async function mount() {
  const menu = document.querySelector('#screen-start .menu');
  if (!menu) return;
  const settings = document.createElement('fieldset');
  settings.className = 'run-settings';
  settings.innerHTML = '<legend>Choose your run</legend><p class="run-settings__intro">Pick the size of your soundtrack battle.</p>';
  const choices = document.createElement('div');
  choices.className = 'run-settings__choices';
  const file = DEFAULT_PLAYLIST;
  const options = [
    { value: 'short', title: 'Short Brawl', note: 'Up to 8 years · 4 tracks per year' },
    { value: 'medium', title: 'Mid Brawl', note: 'Random selection · at least 3 tracks per year' },
    { value: 'full', title: 'Ultimate', note: 'Every song. Every year.' },
    { value: 'decade', title: 'Decade', note: 'One decade · year battles into a final bracket' },
  ];
  let songs = null;
  try {
    const response = await fetch(new URL(file, document.baseURI));
    if (response.ok) { const data = await response.json(); songs = data.songs || null; }
  } catch { /* song counts will be announced as unavailable */ }
  const selected = read('ssbu:length', 'medium');
  const decadeGroups = new Map();
  for (const song of songs || []) { const year = Number(song.year); if (!Number.isFinite(year)) continue; const decade = Math.floor(year / 10) * 10; decadeGroups.set(decade, (decadeGroups.get(decade) || 0) + 1); }
  const decadePicker = document.createElement('div'); decadePicker.className = 'decade-picker'; decadePicker.setAttribute('aria-label', 'Choose a decade');
  const decadeLabel = document.createElement('p'); decadeLabel.className = 'run-settings__intro'; decadeLabel.textContent = 'Choose a decade:'; decadePicker.append(decadeLabel);
  const savedDecade = Number(read('ssbu:decade', decadeGroups.has(2000) ? '2000' : [...decadeGroups.keys()].sort((a,b)=>a-b)[0] || '2000'));
  for (const [decade, count] of [...decadeGroups.entries()].sort((a,b)=>a[0]-b[0])) { const chip = document.createElement('label'); chip.className='decade-chip'; const input=document.createElement('input'); input.type='radio'; input.name='run-decade'; input.value=String(decade); input.checked=decade===savedDecade; input.addEventListener('change',()=>write('ssbu:decade',String(decade))); const text=document.createElement('span'); text.textContent=`${decade}s · ${count} songs`; chip.append(input,text); decadePicker.append(chip); }
  decadePicker.hidden = selected !== 'decade';
  for (const option of options) {
    const label = document.createElement('label');
    label.className = 'run-choice';
    const input = document.createElement('input');
    input.type = 'radio'; input.name = 'run-length'; input.value = option.value; input.checked = selected === option.value;
    input.addEventListener('change', () => { write('ssbu:length', option.value); decadePicker.hidden = option.value !== 'decade'; });
    const content = document.createElement('span'); content.className = 'run-choice__content';
    const title = document.createElement('span'); title.className = 'run-choice__title'; title.textContent = option.title;
    const note = document.createElement('span'); note.className = 'run-choice__note'; note.textContent = option.note;
    const count = document.createElement('span'); count.className = 'run-choice__count';
    const fullCount = songs?.length;
    if (fullCount == null) count.textContent = 'Song count unavailable';
    else if (option.value === 'full') count.textContent = `${fullCount.toLocaleString()} songs`;
    else if (option.value === 'decade') count.textContent = `${decadeGroups.size} decades available`;
    else if (option.value === 'short') count.textContent = `Random selection · up to ${shortSongCount(songs).toLocaleString()} songs`;
    else count.textContent = `Random selection · ${midSongCount(songs).toLocaleString()} songs`;
    content.append(title, note, count); label.append(input, content); choices.append(label);
  }
  settings.append(choices, decadePicker);
  menu.after(settings);
}

if (typeof document !== 'undefined') mount();
