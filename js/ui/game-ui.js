import { youtubeLink } from '../data/loader.js';
import { getAlbumTracks, saveSwap } from '../data/itunes.js';
import { createGame } from '../game/engine.js';
import { getArtistTracks } from '../data/loader.js';
import { startFlowBackground } from './flow-background.js';

const audio = new Audio();
audio.preload = 'none';
audio.volume = 0.65;
let audioToken = 0;
let currentSong = null;
const bgm = new Audio();
bgm.loop = true;
bgm.volume = 0.22;
bgm.preload = 'none';
let musicEnabled = false;

export async function playMusic() {
  musicEnabled = true;
  try {
    if (!bgm.src) bgm.src = new URL('../../assets/music.mp3', import.meta.url).href;
    await bgm.play();
  } catch (error) { console.warn('Background music could not play:', error); }
}

export function pauseMusic() { musicEnabled = false; bgm.pause(); }

function resumeMusic() {
  if (musicEnabled && bgm.paused) bgm.play().catch(() => {});
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const placeholder = (song) => `https://placehold.co/480x480/20252b/ffffff?text=${encodeURIComponent(song?.artist || 'Song')}`;

export function stopAudio() {
  audioToken++;
  audio.pause();
  audio.removeAttribute('src');
  currentSong = null;
}

function addImageFallbacks(root = document) {
  root.querySelectorAll('img').forEach((img) => {
    if (img.dataset.fallbackBound) return;
    img.dataset.fallbackBound = '1';
    img.onerror = () => {
      img.onerror = null;
      img.src = placeholder({ artist: img.alt });
    };
  });
}

export function cardMarkup(song, mode = 'game') {
  const reveal = mode === 'year' || mode === 'yearReveal';
  const title = esc(song?.title || 'Unknown song');
  const artist = esc(song?.artist || 'Unknown artist');
  const album = esc(song?.album || 'Unknown album');
  const year = esc(song?.year || 'Unknown year');
  const cover = esc(song?.cover || placeholder(song));
  const cls = reveal ? 'song-card song-card--revealed' : 'song-card';
  const label = reveal ? `<p class="song-card__year">${year}</p>` : '';
  return `<article class="${cls}" data-song-id="${esc(song?.id)}"><img class="song-card__cover" src="${cover}" alt="${artist}" loading="lazy"><div class="song-card__meta"><p class="song-card__title">${title}</p><p class="song-card__artist">${artist}</p><p class="song-card__album">${album}</p>${label}</div></article>`;
}

function card(song, mode, onChoose, onSwap) {
  const c = document.createElement('article');
  c.className = `song-card song-card--${mode}`;
  c.dataset.songId = String(song.id);
  c.innerHTML = `<img class="song-card__cover" src="${esc(song.cover || placeholder(song))}" alt="${esc(song.artist)}" loading="lazy"><div class="song-card__meta"><p class="song-card__title">${esc(song.title)}</p><p class="song-card__artist">${esc(song.artist)}</p><p class="song-card__album">${esc(song.album || 'Unknown album')}</p></div>`;
  const button = document.createElement('button');
  button.className = 'song-card__play';
  button.type = 'button';
  button.textContent = '▶';
  button.setAttribute('aria-label', `Play preview of ${song.title}`);
  button.onclick = (event) => { event.stopPropagation(); playPreview(song, button); };
  c.append(button);
  c.onclick = () => onChoose?.(song);
  if (onSwap) {
    const swap = document.createElement('button');
    swap.type = 'button'; swap.className = 'song-card__swap'; swap.textContent = '↻';
    swap.setAttribute('aria-label', `Replace ${song.title}`);
    swap.onclick = (event) => { event.stopPropagation(); onSwap(song); };
    c.append(swap);
  }
  return c;
}

export function renderSongCard(song, mode = 'game') {
  const wrap = document.createElement('div');
  wrap.innerHTML = cardMarkup(song, mode);
  const el = wrap.firstElementChild;
  addImageFallbacks(el);
  return el;
}

function makeYearCard(song) {
  const el = document.createElement('article');
  el.className = 'year-card';
  el.dataset.songId = String(song.id);
  el.innerHTML = `<img class="year-card__cover" src="${esc(song.cover || placeholder(song))}" alt="${esc(song.artist)}" loading="lazy"><div class="year-card__info"><strong>${esc(song.title)}</strong><span>${esc(song.artist)}</span><span>${esc(song.album || '')}</span><b>${esc(song.year || 'Unknown year')}</b></div>`;
  addImageFallbacks(el);
  return el;
}

function showMessage(arena, message) {
  const el = document.createElement('p');
  el.className = 'placeholder'; el.textContent = message;
  arena.replaceChildren(el);
}

function renderHud(game, round, bar) {
  const total = game.totalRounds || 1;
  round.textContent = `Round ${Math.min(game.round + 1, total)} of ${total}`;
  bar.style.width = `${Math.min(100, (game.round / total) * 100)}%`;
}

function formatRank(n) { return `#${n + 1}`; }

export function formatYear(year) {
  const n = Number(year);
  return Number.isFinite(n) && n > 0 ? String(n) : 'Unknown year';
}

export function getModeLabel(mode) {
  return ({ short: 'Quick play', medium: 'Standard', long: 'Marathon', decade: 'Decade' })[mode] || 'Standard';
}

export function getDecadeLabel(decade) { return decade == null ? 'All years' : `${decade}s`; }

export function buildResultSummary(game) {
  const results = game.finalResults || {};
  const survivors = game.survivors || [];
  const counts = survivors.reduce((acc, song) => {
    const year = formatYear(song.year);
    acc[year] = (acc[year] || 0) + 1;
    return acc;
  }, {});
  return {
    champion: game.champion || null,
    ranking: game.ranking || [],
    survivorsPerYear: results.survivorsPerYear || counts,
    bracketResults: results.bracketResults || [],
  };
}

export function renderResults(arena, game) {
  const summary = buildResultSummary(game);
  arena.replaceChildren();
  const title = document.createElement('h2');
  title.textContent = summary.champion ? `Champion: ${summary.champion.title}` : 'Game over';
  arena.append(title);
  const winner = summary.champion ? renderSongCard(summary.champion, 'yearReveal') : null;
  if (winner) arena.append(winner);
  const list = document.createElement('ol');
  list.className = 'ranking-list';
  summary.ranking.forEach((song, i) => {
    const li = document.createElement('li');
    li.textContent = `${formatRank(i)} ${song.title} — ${song.artist}`;
    list.append(li);
  });
  arena.append(list);
  return summary;
}

function updateSongCard(cardEl, song) {
  cardEl.dataset.songId = String(song.id);
  const img = cardEl.querySelector('img');
  if (img) { img.src = song.cover || placeholder(song); img.alt = song.artist || ''; }
  cardEl.querySelector('.song-card__title').textContent = song.title || 'Unknown song';
  cardEl.querySelector('.song-card__artist').textContent = song.artist || 'Unknown artist';
  const album = cardEl.querySelector('.song-card__album');
  if (album) album.textContent = song.album || 'Unknown album';
}

function playPreview(song, button) {
  if (!song.previewUrl) { showToast('No preview available for this song.'); return; }
  if (currentSong?.id === song.id && !audio.paused) { stopAudio(); return; }
  audioToken++;
  const token = audioToken;
  audio.pause();
  audio.src = song.previewUrl;
  currentSong = song;
  document.querySelectorAll('.song-card__play').forEach((b) => { b.textContent = '▶'; });
  button.textContent = '❚❚';
  audio.play().then(() => {
    if (token !== audioToken) return;
    resumeMusic();
  }).catch((error) => {
    if (token !== audioToken) return;
    button.textContent = '▶';
    showToast(`Preview could not play: ${error.message}`);
  });
  audio.onended = () => { if (token === audioToken) { button.textContent = '▶'; currentSong = null; } };
}

let toastTimer;
function showToast(message) {
  let toast = document.getElementById('toast');
  if (!toast) { toast = document.createElement('div'); toast.id = 'toast'; toast.className = 'toast'; document.body.append(toast); }
  toast.textContent = message;
  toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 2600);
}

function computeYear(song, mode, revealed) {
  if (mode === 'year' && !revealed) return '????';
  return formatYear(song.year);
}

export function makeTimeline(songs) {
  const timeline = document.createElement('div');
  timeline.className = 'timeline';
  for (const song of songs) {
    const entry = document.createElement('div');
    entry.className = 'timeline__entry';
    entry.dataset.songId = String(song.id);
    entry.innerHTML = `<span class="timeline__year">${computeYear(song, 'year', true)}</span><span class="timeline__title">${esc(song.title)}</span>`;
    timeline.append(entry);
  }
  return timeline;
}

export function startGame({ songs, onFinish, testRun = false, runMode, decade }) {
  const game = createGame(songs, { applyRunLength: !testRun, runMode, decade });
  game.testRun = Boolean(testRun);
  game.runMode = runMode || localStorage.getItem('ssbu:length') || 'medium';
  game.decade = decade == null ? null : String(decade);
  const arena = document.getElementById('arena');
  const round = document.getElementById('hud-round');
  const bar = document.getElementById('hud-bar');
  const cleanup = startFlowBackground(document.getElementById('game-screen'));
  let finished = false;

  function finish() {
    if (finished) return;
    finished = true;
    cleanup?.();
    stopAudio();
    onFinish?.(game);
  }

  function refreshYearCard(song) {
    const old = [...arena.querySelectorAll('.grid--year [data-song-id]')].find((node) => node.dataset.songId === String(song.id));
    if (!old || old.classList.contains('is-unrevealed')) return;
    old.replaceWith(makeYearCard(song));
  }

  function render() {
    if (finished) return;
    renderHud(game, round, bar);
    arena.replaceChildren();
    if (game.phase === 'done') return finish();
    if (game.phase === 'selection') {
      const heading = document.createElement('h2'); heading.textContent = 'Choose the song you think came first';
      arena.append(heading);
      const grid = document.createElement('div'); grid.className = 'grid grid--choices';
      for (const song of game.choices) grid.append(card(song, 'choice', (chosen) => {
        const result = game.choose(chosen.id);
        render();
        if (result.correct) showToast('Correct!'); else showToast('Not quite!');
      }));
      arena.append(grid);
    } else if (game.phase === 'year') {
      const heading = document.createElement('h2'); heading.textContent = 'Arrange the songs by release year';
      arena.append(heading);
      const grid = document.createElement('div'); grid.className = 'grid grid--year';
      game.timeline.forEach((song, index) => {
        const item = makeYearCard(song);
        item.classList.add('is-unrevealed');
        item.draggable = true;
        item.ondragstart = (event) => { event.dataTransfer.setData('text/plain', String(index)); };
        item.ondragover = (event) => event.preventDefault();
        item.ondrop = (event) => {
          event.preventDefault();
          const from = Number(event.dataTransfer.getData('text/plain'));
          game.move(from, index);
          render();
        };
        item.onclick = () => {
          if (!item.classList.contains('is-unrevealed')) return;
          item.classList.remove('is-unrevealed');
        };
        grid.append(item);
      });
      arena.append(grid);
      const submit = document.createElement('button'); submit.textContent = 'Reveal and continue';
      submit.onclick = () => {
        const result = game.submitOrder();
        game.timeline.forEach(refreshYearCard);
        render();
        showToast(`${result.correct} of ${result.total} in the correct position`);
      };
      arena.append(submit);
    }
  }

  render();
  return { game, render, finish };
}

export { stopAudio };
