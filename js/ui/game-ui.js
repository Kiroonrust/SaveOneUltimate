import { youtubeLink } from '../data/loader.js';
import { createGame, currentBattle, keep, drop, progress } from '../game/engine.js';

let audio = null;
let playingId = null;

function stopAudio() {
  if (audio) { audio.pause(); audio = null; }
  playingId = null;
  document.querySelectorAll('.card__play').forEach((b) => { b.textContent = '▶ Preview'; });
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function card(song, battle, onKeep, onDrop) {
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
  if (song.previewUrl) {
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
  row.append(choose);
  c.append(row);
  return c;
}

export function startGame({ songs, onFinish }) {
  const game = createGame(songs);
  const arena = document.getElementById('arena');
  const round = document.getElementById('hud-round');
  const bar = document.getElementById('hud-bar');
  const count = document.getElementById('hud-count');

  function render() {
    stopAudio();
    if (game.phase === 'done') { onFinish(game); return; }
    // Year with nothing to battle and no survivors can't happen, but guard anyway.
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
        b.contenders.forEach((s) => grid.append(card(s, b, (x) => { keep(game, x.id); render(); }, (x) => { drop(game, x.id); render(); })));
        return grid;
      })()
    );
  }
  render();
  return { stop: stopAudio };
}

export { stopAudio };
