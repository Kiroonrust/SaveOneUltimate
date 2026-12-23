import { youtubeLink } from '../data/loader.js';
import { getAlbumTracks, saveSwap } from '../data/itunes.js';
import { createGame, currentBattle, currentDuel, keep, pickDuelWinner, progress } from '../game/engine.js';

let audio = null;
let playingId = null;
function toggleAudio() {
  if (!audio) { const play = document.querySelector('.card__play[data-song-id]'); if (play) play.click(); return; }
  if (audio.paused) { audio.play(); document.querySelectorAll('.card__play').forEach((b) => { if (b.dataset.songId === playingId) b.textContent = 'Ⅱ Pause'; }); }
  else { audio.pause(); document.querySelectorAll('.card__play').forEach((b) => { if (b.dataset.songId === playingId) b.textContent = '▶ Resume'; }); }
}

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
      if (playingId === song.id) { toggleAudio(); return; }
      stopAudio();
      audio = new Audio(song.previewUrl);
      playingId = song.id;
      audio.play();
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

export function startGame({ songs, onFinish }) {
  const game = createGame(songs);
  const arena = document.getElementById('arena');
  const round = document.getElementById('hud-round');
  const bar = document.getElementById('hud-bar');
  const count = document.getElementById('hud-count');
  let token = 0; // invalidates stale async renders (e.g. user left the game)

  // Replace a song everywhere it lives in the game state (battles, survivors).
  function applySwap(song, replacement) {
    const patch = (s) => (s.id === song.id ? Object.assign(s, replacement, { swapped: true }) : s);
    game.battles.forEach((b) => b.contenders.forEach(patch));
    game.survivors.forEach(patch);
    saveSwap(song.id, replacement);
  }

  function setHud(label, p) {
    round.textContent = label;
    bar.style.width = `${Math.round(((p.step - 1) / Math.max(p.total, 1)) * 100)}%`;
    count.textContent = `${p.step} / ${p.total}`;
  }

  function showTransition(title, subtitle) {
    arena.classList.remove('has-overflow');
    const box = el('div', 'transition');
    box.append(el('p', 'eyebrow', subtitle), el('h2', 'transition__title', title), el('div', 'loader'));
    arena.replaceChildren(box);
  }

  function updateOverflow() {
    const grid = arena.querySelector('.grid--year');
    const overflowing = Boolean(grid && grid.scrollHeight > grid.clientHeight + 1);
    arena.classList.toggle('has-overflow', overflowing);
    if (grid) grid.classList.toggle('has-overflow', overflowing);
  }

  function renderYearCards(b) {
    const grid = el('div', 'grid grid--year');
    b.contenders.forEach((s) => grid.append(card(
      s, 'keep',
      (x) => { keep(game, x.id); render(); },
      (x) => openSwapDialog(x, (replacement) => { applySwap(x, replacement); renderYearCards(b); }),
    )));
    arena.replaceChildren(el('p', 'arena__hint', 'Keep your favourite. The others are out.'), grid);
    requestAnimationFrame(updateOverflow);
  }

  async function renderYear(b, my) {
    const p = progress(game);
    setHud(`Battle ${p.label}`, p);
    showTransition(p.label, 'Next battle');
    // Load this year's covers now (not all years at the start), but show the screen at least briefly.
    await Promise.all([preloadCovers(b.contenders), wait(900)]);
    if (my !== token) return;
    renderYearCards(b);
  }

  function bracketProgress(duel) {
    const track = el('ol', 'bracket-progress');
    track.setAttribute('aria-label', `Bracket round ${duel.roundIndex + 1} of ${duel.roundCount}`);
    for (let i = 0; i < duel.roundCount; i++) {
      const size = 2 ** (duel.roundCount - i);
      const label = size === 16 ? 'R16' : size === 8 ? 'QF' : size === 4 ? 'SF' : size === 2 ? 'F' : `R${size}`;
      const cls = i === duel.roundIndex ? 'is-current' : (i < duel.roundIndex ? 'is-complete' : '');
      track.append(el('li', cls, label));
    }
    return track;
  }

  async function renderDuel(my) {
    const duel = currentDuel(game);
    const p = progress(game);
    setHud(`${currentDuel(game)?.round || 'Deathmatch'} · Match ${p.step}/${p.total}`, p);
    if (duel.overallNumber === 1) {
      showTransition('Deathmatch', 'The survivors face off');
      await Promise.all([preloadCovers(game.survivors), wait(1200)]);
      if (my !== token) return;
    } else {
      await preloadCovers(duel.contenders, 4000);
      if (my !== token) return;
    }
    const wrap = el('div', 'duel');
    duel.contenders.forEach((s, i) => {
      wrap.append(card(s, 'duel', (x) => { pickDuelWinner(game, x.id); render(); }));
      if (i === 0) wrap.append(el('div', 'duel__vs', 'VS'));
    });
    arena.replaceChildren(el('p', 'arena__hint', `${duel.round} · Match ${duel.number}/${duel.total} — the loser is eliminated.`), bracketProgress(duel), wrap);
  }

  function render() {
    stopAudio();
    const my = ++token;
    if (game.phase === 'done') { onFinish(game); return; }
    if (game.phase === 'years') { renderYear(currentBattle(game), my); return; }
    renderDuel(my);
  }
  function onKeydown(e) {
    if (e.key === 'Escape') { if (confirm('Leave this game and return to the main menu?')) { stopAudio(); document.getElementById('btn-home-game').click(); } return; }
    if (e.code === 'Space' && !e.repeat && (e.target === document.body || e.target === arena || e.target.classList?.contains('arena__hint'))) { e.preventDefault(); toggleAudio(); return; }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === '1' || e.key === '2') { const cards = [...arena.querySelectorAll('.card')]; if (!cards.length) return; const i = (e.key === 'ArrowRight' || e.key === '2') ? cards.length - 1 : 0; const pick = cards[i].querySelector('.btn--primary'); if (pick) pick.click(); }
  }
  window.addEventListener('resize', updateOverflow);
  document.addEventListener('keydown', onKeydown);
  render();
  return { stop() { window.removeEventListener('resize', updateOverflow); document.removeEventListener('keydown', onKeydown); token++; stopAudio(); }
  };
}

export { stopAudio };
