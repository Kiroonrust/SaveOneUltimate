import { youtubeLink } from '../data/loader.js';
import { getAlbumTracks, saveSwap } from '../data/itunes.js';
import { createGame, currentBattle, keep, drop, progress } from '../game/engine.js';

let audio = null;
let playingId = null;

function stopAudio() {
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

function card(song, battle, onKeep, onDrop, onSwap) {
  const c = el('article', 'card');
  if (song.cover) {
    const img = el('img', 'card__cover');
    img.src = song.cover; img.alt = `${song.album || song.title} cover`;
    c.append(img);
  } else {
    c.append(el('div', 'card__cover card__cover--empty', '♪'));
  }
  c.append(el('h3', 'card__title', song.title), el('p', 'card__artist', song.artist));
  if (song.album) c.append(el('p', 'card__meta', `${song.album}${song.year ? ' · ' + song.year : ''}`));

  const row = el('div', 'card__actions');
  if (song.previewUrl && !song.noPreview) {
    const play = el('button', 'btn card__play', '▶ Preview');
    play.type = 'button';
    play.addEventListener('click', () => {
      if (playingId === song.id) { stopAudio(); return; }
      stopAudio();
      audio = new Audio(song.previewUrl);
      playingId = song.id;
      audio.play();
      play.textContent = '■ Stop';
      audio.addEventListener('ended', stopAudio);
    });
    row.append(play);
  } else {
    const yt = el('a', 'btn card__play', '▶ Listen on YouTube');
    yt.href = youtubeLink(song); yt.target = '_blank'; yt.rel = 'noopener noreferrer';
    row.append(yt);
  }
  const choose = el('button', 'btn btn--primary', battle.kind === 'deathmatch' ? 'Drop' : 'Keep');
  choose.type = 'button';
  choose.addEventListener('click', () => (battle.kind === 'deathmatch' ? onDrop(song) : onKeep(song)));
  const swap = el('button', 'btn btn--ghost', '⇄ Another song from this album');
  swap.type = 'button';
  swap.addEventListener('click', () => onSwap(song));
  row.append(choose, swap);
  c.append(row);
  return c;
}

export function startGame({ songs, onFinish }) {
  const game = createGame(songs);
  const arena = document.getElementById('arena');
  const round = document.getElementById('hud-round');
  const bar = document.getElementById('hud-bar');
  const count = document.getElementById('hud-count');

  // Replace a song everywhere it lives in the game state (battles, survivors, deathmatch).
  function applySwap(song, replacement) {
    const patch = (s) => (s.id === song.id ? Object.assign(s, replacement, { swapped: true }) : s);
    game.battles.forEach((b) => b.contenders.forEach(patch));
    game.survivors.forEach(patch);
    game.deathmatch?.contenders.forEach(patch);
    saveSwap(song.id, replacement);
  }

  function render() {
    stopAudio();
    if (game.phase === 'done') { onFinish(game); return; }
    // Guard: no current battle but several survivors left.
    if (!currentBattle(game)) { if (game.survivors.length > 1) { keep(game, null); } }
    const b = currentBattle(game);
    const p = progress(game);
    round.textContent = b.kind === 'deathmatch' ? 'Deathmatch' : `Battle ${p.label}`;
    bar.style.width = `${Math.round(((p.step - 1) / p.total) * 100)}%`;
    count.textContent = `${p.step} / ${p.total}`;
    arena.replaceChildren(
      ...(b.kind === 'deathmatch' ? [el('p', 'arena__hint', 'Drop the song you like least. Last one standing wins.')] : [el('p', 'arena__hint', 'Keep your favourite. The others are out.')]),
      (() => {
        const grid = el('div', 'grid');
        b.contenders.forEach((s) => grid.append(card(
          s, b,
          (x) => { keep(game, x.id); render(); },
          (x) => { drop(game, x.id); render(); },
          (x) => openSwapDialog(x, (replacement) => { applySwap(x, replacement); render(); }),
        )));
        return grid;
      })()
    );
  }
  render();
  return { stop: stopAudio };
}

export { stopAudio };
