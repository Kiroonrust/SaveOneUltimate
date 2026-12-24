import { youtubeLink } from '../data/loader.js';
import { getAlbumTracks, saveSwap } from '../data/itunes.js';
import { createGame, currentBattle, currentDuel, keep, pickDuelWinner, progress } from '../game/engine.js';

let audio = null;
let playingId = null;
let cancelActiveSequence = null;
function toggleAudio() {
  if (!audio) { const play = document.querySelector('.card__play[data-song-id]'); if (play) play.click(); return; }
  if (audio.paused) { audio.play(); document.querySelectorAll('.card__play').forEach((b) => { if (b.dataset.songId === playingId) b.textContent = 'Ⅱ Pause'; }); }
  else { audio.pause(); document.querySelectorAll('.card__play').forEach((b) => { if (b.dataset.songId === playingId) b.textContent = '▶ Resume'; }); }
}

function stopAudio() {
  const cancel = cancelActiveSequence;
  cancelActiveSequence = null;
  if (cancel) cancel();
  if (audio) { audio.pause(); audio = null; }
  playingId = null;
  document.querySelectorAll('.card__play').forEach((b) => { if (b.tagName === 'BUTTON') b.textContent = '▶ Preview'; });
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

// Preloads cover images. Never blocks longer than timeoutMs, so a slow image can't stall the game.
function preloadCovers(songs, timeoutMs = 8000) {
  const loads = songs.filter((s) => s.cover).map((s) => new Promise((resolve) => {
    const img = new Image();
    img.onload = img.onerror = () => resolve();
    img.src = s.cover;
  }));
  return Promise.race([Promise.all(loads), new Promise((r) => setTimeout(r, timeoutMs))]);
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Opens a dialog listing the other tracks of the song's album. Calls onPick(replacement) on choice.
async function openSwapDialog(song, onPick) {
  const dlg = el('dialog', 'dialog swap');
  dlg.append(el('h2', null, 'Pick another song from this album'));
  dlg.append(el('p', 'card__meta', `${song.artist} · ${song.album || ''}`));
  const list = el('ul', 'swap__list');
  const status = el('p', 'card__meta', 'Loading tracks…');
  dlg.append(status, list);
  const close = el('button', 'btn', 'Cancel');
  close.type = 'button';
  close.addEventListener('click', () => dlg.close());
  dlg.append(close);
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();

  try {
    const tracks = await getAlbumTracks(song);
    if (!tracks.length) { status.textContent = 'No other tracks found for this album on iTunes.'; return; }
    status.textContent = '';
    tracks.forEach((t) => {
      const li = el('li');
      const b = el('button', 'btn swap__item', `${t.trackNumber ? t.trackNumber + '. ' : ''}${t.title}`);
      b.type = 'button';
      if (t.title === song.title) { b.disabled = true; b.textContent += ' (current)'; }
      b.addEventListener('click', () => {
        dlg.close();
        onPick({
          title: t.title,
          previewUrl: t.previewUrl,
          cover: t.cover || song.cover,
          album: t.album || song.album,
          albumId: t.albumId || song.albumId,
          noPreview: !t.previewUrl,
        });
      });
      li.append(b);
      list.append(li);
    });
  } catch (err) {
    status.textContent = `Could not load the album: ${err.message}`;
  }
}

// mode: 'keep' (year battle, swap allowed) or 'duel' (deathmatch, no swap, pick the one you prefer).
function card(song, mode, onChoose, onSwap) {
  const c = el('article', mode === 'duel' ? 'card card--duel' : 'card');
  // Both modes wrap the cover in .card__artwork so the cover is sized by its box.
  const artwork = el('div', 'card__artwork');
  if (song.cover) {
    const img = el('img', 'card__cover');
    img.src = song.cover; img.alt = `${song.album || song.title} cover`;
    artwork.append(img);
  } else {
    artwork.append(el('div', 'card__cover card__cover--empty', '♪'));
  }
  c.append(artwork);
  c.append(el('h3', 'card__title', song.title), el('p', 'card__artist', song.artist));
  if (song.album) c.append(el('p', 'card__meta', `${song.album}${song.year ? ' · ' + song.year : ''}`));

  const row = el('div', 'card__actions');
  if (song.previewUrl && !song.noPreview) {
    const play = el('button', 'btn card__play', '▶ Preview');
    play.type = 'button';
    play.dataset.songId = song.id;
    play.addEventListener('click', () => {
      if (cancelActiveSequence) { const cancel = cancelActiveSequence; cancelActiveSequence = null; cancel(); }
      if (playingId === song.id) { toggleAudio(); return; }
      stopAudio();
      audio = new Audio(song.previewUrl);
      playingId = song.id;
      const result = audio.play();
      if (result && typeof result.catch === 'function') result.catch(() => { if (playingId === song.id) stopAudio(); });
      play.textContent = '■ Stop';
      audio.addEventListener('ended', stopAudio);
    });
    if (mode === 'keep') { play.classList.add('card__play--overlay'); artwork.append(play); }
    else row.append(play);
  } else {
    const yt = el('a', 'btn card__play', '▶ Listen on YouTube');
    yt.href = youtubeLink(song); yt.target = '_blank'; yt.rel = 'noopener noreferrer';
    row.append(yt);
  }
  const choose = el('button', 'btn btn--primary', mode === 'duel' ? 'I prefer this one' : 'Keep');
  choose.type = 'button';
  choose.addEventListener('click', () => onChoose(song));
  row.append(choose);
  if (mode === 'keep') {
    const swap = el('button', 'btn btn--ghost card__swap', '⇄ Another song from this album');
    swap.type = 'button';
    swap.addEventListener('click', () => onSwap(song));
    row.append(swap);
  }
  c.append(row);
  return c;
}

export function startGame({ songs, onFinish, testRun = false }) {
  const game = createGame(songs, { applyRunLength: !testRun });
  const arena = document.getElementById('arena');
  const round = document.getElementById('hud-round');
  const bar = document.getElementById('hud-bar');
  const count = document.getElementById('hud-count');
  let token = 0; // invalidates stale async renders (e.g. user left the game)
  let sequence = null;

  // Replace a song everywhere it lives in the game state (battles, survivors).
  function applySwap(song, replacement) {
    const patch = (s) => (s.id === song.id ? Object.assign(s, replacement, { swapped: true }) : s);
    game.battles.forEach((battle) => { battle.contenders = battle.contenders.map(patch); });
    game.survivors = game.survivors.map(patch);
    saveSwap(song, replacement);
  }
  function stop() { token++; sequence = null; stopAudio(); }
  // Remainder of UI behavior unchanged.
