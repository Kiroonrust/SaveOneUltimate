import { createGame, currentBattle, currentDuel, keep, pickDuelWinner, progress } from '../game/engine.js';
import { youtubeLink } from '../data/loader.js';

let audio = null;
let playingId = null;
let cancelActiveSequence = null;
function toggleAudio() {
}

function stopAudio() {
  const cancel = cancelActiveSequence;
  cancelActiveSequence = null;
  if (cancel) cancel();
  if (audio) { audio.pause(); audio = null; }
  playingId = null;
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function saveSwap() {}
function getAlbumTracks() {}

function preloadCovers(songs, timeoutMs = 8000) {
  const jobs = songs.map((s) => new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(resolve, timeoutMs);
    img.onload = img.onerror = () => { clearTimeout(timer); resolve(); };
    img.src = s.cover;
  }));
  return Promise.all(jobs);
}

async function openSwapDialog(song, onPick) {
  const dlg = el('dialog', 'dialog swap');
  const status = el('p', 'swap__status', 'Loading album tracks…');
  const list = el('ul', 'swap__list');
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
    status.textContent = '';
    tracks.forEach((t) => {
      const li = el('li');
      const b = el('button', 'btn swap__item', `${t.title} — ${t.artist || song.artist}`);
      b.type = 'button';
      b.addEventListener('click', () => {
        dlg.close();
        onPick({ title: t.title, previewUrl: t.previewUrl, cover: t.cover || song.cover, album: t.album || song.album, albumId: t.albumId || song.albumId, noPreview: !t.previewUrl });
      });
      li.append(b);
      list.append(li);
    });
  } catch (err) {
    status.textContent = 'Could not load album tracks.';
  }
}

function card(song, mode, onChoose, onSwap) {
  const c = el('article', `card card--${mode}`);
  const title = el('h3', 'card__title', song.title || 'Untitled');
  const artist = el('p', 'card__artist', song.artist || '');
  const meta = el('p', 'card__meta', [song.album, song.year].filter(Boolean).join(' · '));
  const artwork = el('div', 'card__artwork');
  if (song.cover) {
    const img = el('img', 'card__cover');
    img.src = song.cover; img.alt = `${song.album || song.title} cover`;
    artwork.append(img);
  } else {
    artwork.append(el('div', 'card__placeholder', '♪'));
  }
  c.append(artwork, title, artist, meta);

  const row = el('div', 'card__actions');
  if (song.previewUrl && !song.noPreview) {
    const play = el('button', 'btn btn--ghost', '▶ Preview');
    play.type = 'button'; play.dataset.songId = song.id;
    play.addEventListener('click', () => {
      if (playingId === song.id) { stopAudio(); play.textContent = '▶ Preview'; return; }
      stopAudio(); audio = new Audio(song.previewUrl); playingId = song.id;
      const result = audio.play(); if (result?.catch) result.catch(() => {});
      play.textContent = '■ Stop'; audio.addEventListener('ended', stopAudio);
    });
    row.append(play);
  } else {
    const yt = el('a', 'btn btn--ghost', '▶ YouTube');
    yt.href = youtubeLink(song); yt.target = '_blank'; yt.rel = 'noopener noreferrer';
    row.append(yt);
  }
  const choose = el('button', 'btn btn--primary', 'Choose');
  choose.type = 'button'; choose.addEventListener('click', () => onChoose(song));
  row.append(choose);
  if (mode === 'keep') {
    const swap = el('button', 'btn btn--ghost', 'Swap');
    swap.type = 'button'; swap.addEventListener('click', () => onSwap(song)); row.append(swap);
  }
  c.append(row);
  return c;
}

export function startGame({ songs, onFinish, testRun = false, runMode = null }) {
  // main.js prefilters decade runs (also replaying the saved decade); do not reapply
  // whatever mode or decade happens to be selected in current browser storage.
  const game = createGame(songs, { applyRunLength: !testRun && runMode !== 'decade' });
  game.testRun = Boolean(testRun);
  const arena = document.getElementById('arena');
  const round = document.getElementById('hud-round');
  const bar = document.getElementById('hud-bar');
  const count = document.getElementById('hud-count');
  let token = 0;
  let sequence = null;
  let teaserTimer = null;

  function applySwap(song, replacement) {
    Object.assign(song, replacement);
    game.survivors.forEach((s) => { if (s.id === song.id) Object.assign(s, replacement); });
    saveSwap(song.id, replacement);
  }

  function setHud(label, p) {
    if (round) round.textContent = label;
    if (count) count.textContent = `${p.step} / ${p.total}`;
    if (bar) bar.style.width = `${p.total ? (p.step / p.total) * 100 : 0}%`;
  }

  function showTransition(title, subtitle) {
    arena.classList.remove('has-overflow');
    const box = el('div', 'transition'); box.append(el('h2', '', title), el('p', '', subtitle));
    arena.replaceChildren(box);
  }

  function updateOverflow() {
    const grid = arena.querySelector('.grid--year');
    arena.classList.toggle('has-overflow', Boolean(grid && grid.scrollHeight > grid.clientHeight + 2));
  }

  function makeYearCard(song) {
    const c = card(song, 'keep', (s) => { keep(game, s.id); render(); }, (s) => openSwapDialog(s, (replacement) => { applySwap(s, replacement); render(); }));
    c.dataset.songId = song.id; return c;
  }

  function refreshYearCard(song) {
    const old = arena.querySelector(`[data-song-id="${CSS.escape(song.id)}"]`);
    if (old) old.replaceWith(makeYearCard(song));
  }

  function revealYearSong(index) {
    const seq = sequence; const song = seq.b.contenders[index];
    if (!song) { finishYearSequence(seq); return; }
    const old = seq.grid.children[index]; if (old) old.replaceWith(makeYearCard(song));
    seq.revealed = index + 1; seq.currentIndex = index; seq.currentSongId = song.id;
    requestAnimationFrame(updateOverflow); startSequenceTrack(seq, index, song);
  }

  function startSequenceTrack(seq, index, song) {
    if (sequence !== seq || seq.done) return;
    clearTimeout(seq.timer); seq.timer = null; const playbackToken = ++seq.playbackToken;
    if (seq.currentAudio) { seq.currentAudio.pause(); if (audio === seq.currentAudio) audio = null; seq.currentAudio = null; }
    playingId = null;
    if (song.previewUrl && !song.noPreview) {
      const currentAudio = new Audio(song.previewUrl); audio = currentAudio; playingId = song.id; currentAudio.volume = 1; seq.currentAudio = currentAudio;
      const playResult = currentAudio.play(); if (playResult?.catch) playResult.catch(() => {});
      seq.timer = setTimeout(() => fadeAndAdvance(seq, index, playbackToken), 12000);
    } else seq.timer = setTimeout(() => advanceYearSequence(seq, index, playbackToken), 2500);
  }

  function swapYearSong(song, replacement) {
    const seq = sequence; applySwap(song, replacement); refreshYearCard(song);
    if (seq && seq.currentSongId === song.id) startSequenceTrack(seq, seq.currentIndex, song);
  }

  function stopSequenceAudio() { if (audio) { audio.pause(); audio = null; } playingId = null; }

  function fadeAndAdvance(seq, index, playbackToken) {
    if (sequence !== seq || seq.done || seq.playbackToken !== playbackToken) return;
    const currentAudio = seq.currentAudio;
    if (!currentAudio) { advanceYearSequence(seq, index, playbackToken); return; }
    const started = Date.now(); const fadeMs = 800;
    seq.fade = setInterval(() => {
      if (sequence !== seq || seq.done || seq.playbackToken !== playbackToken) { clearInterval(seq.fade); return; }
      const fraction = Math.min(1, (Date.now() - started) / fadeMs); currentAudio.volume = 1 - fraction;
      if (fraction >= 1) { clearInterval(seq.fade); seq.fade = null; currentAudio.pause(); if (audio === currentAudio) audio = null; seq.currentAudio = null; advanceYearSequence(seq, index, playbackToken); }
    }, 50);
  }

  function advanceYearSequence(seq, index, playbackToken) {
    if (sequence !== seq || seq.done || seq.playbackToken !== playbackToken) return;
    clearTimeout(seq.timer); seq.timer = null;
    if (seq.currentAudio) { seq.currentAudio.pause(); if (audio === seq.currentAudio) audio = null; seq.currentAudio = null; }
    playingId = null; revealYearSong(index + 1);
  }

  function finishYearSequence(seq) {
    if (sequence !== seq) return; seq.done = true;
    clearTimeout(seq.timer); clearInterval(seq.fade); seq.timer = seq.fade = null; sequence = null; cancelActiveSequence = null;
    stopSequenceAudio(); requestAnimationFrame(updateOverflow);
  }

  function cancelYearSequence(showAll = false) {
    const seq = sequence; if (!seq) return; seq.done = true;
    clearTimeout(seq.timer); clearInterval(seq.fade);
    if (seq.currentAudio) seq.currentAudio.pause(); if (audio === seq.currentAudio) audio = null; seq.currentAudio = null;
    ++seq.playbackToken; sequence = null; cancelActiveSequence = null;
    if (showAll) { seq.revealed = seq.b.contenders.length; requestAnimationFrame(updateOverflow); }
  }

  function renderYearCards(b, my) {
    const grid = el('div', 'grid grid--year');
    b.contenders.forEach((song) => { const placeholder = el('div', 'card card--placeholder', '♪'); placeholder.dataset.songId = song.id; grid.append(placeholder); });
    const hint = el('p', 'arena__hint', `Choose your favourite from ${b.contenders.length} songs released in ${b.label}.`);
    const skip = el('button', 'btn btn--ghost', 'Skip previews'); skip.type = 'button'; skip.addEventListener('click', () => cancelYearSequence(true));
    arena.replaceChildren(hint, skip, grid);
    sequence = { b, grid, done: false, revealed: 0, currentIndex: -1, currentSongId: null, currentAudio: null, timer: null, fade: null, playbackToken: 0 };
    const seq = sequence; cancelActiveSequence = () => cancelYearSequence(false); requestAnimationFrame(updateOverflow); revealYearSong(0);
  }

  async function renderYear(b, my) {
    const p = progress(game); setHud(`Battle ${p.label}`, p); showTransition(p.label, 'Next battle');
    await preloadCovers(b.contenders, 4000); if (my !== token) return; renderYearCards(b, my);
  }

  function showNameEntry(my, duel) {
    arena.classList.remove('has-overflow'); const form = el('form', 'final-name');
    const input = el('input', 'final-name__input'); input.required = true; input.maxLength = 32; input.placeholder = 'Your name';
    const error = el('p', 'form-error'); const submit = el('button', 'btn btn--primary', 'Continue to final'); submit.type = 'submit';
    form.append(el('h2', '', 'Enter your name to see the final'), input, error, submit);
    form.addEventListener('submit', (event) => { event.preventDefault(); const name = input.value.trim(); if (!name) { error.textContent = 'Please enter a name.'; return; } game.playerName = name; game.finalTeaserShown = true; teaserTimer = setTimeout(() => { teaserTimer = null; renderDuel(my); }, 3600); });
    arena.replaceChildren(form); input.focus();
  }

  function renderDuelChoices(duel, my) {
    if (my !== token) return; const wrap = el('div', 'duel');
    duel.contenders.forEach((s, i) => { wrap.append(card(s, 'duel', (x) => { if (my !== token) return; pickDuelWinner(game, x.id); render(); }, () => {})); if (i === 0) wrap.append(el('span', 'duel__vs', 'VS')); });
    arena.replaceChildren(wrap);
  }

  async function renderDuel(my) {
    const duel = currentDuel(game); if (!duel) { if (game.phase === 'done') onFinish?.(game); return; }
    const p = progress(game); setHud(`Battle ${p.label}`, p);
    if (duel.round === 'Final' && !game.playerName) { showNameEntry(my, duel); return; }
    if (duel.round === 'Final' && !game.finalTeaserShown) { game.finalTeaserShown = true; teaserTimer = setTimeout(() => { teaserTimer = null; renderDuel(my); }, 3600); return; }
    if (duel.overallNumber === 1) { renderDuelChoices(duel, my); return; }
    await preloadCovers(duel.contenders, 4000); if (my !== token) return; renderDuelChoices(duel, my);
  }

  function render() {
    if (teaserTimer) { clearTimeout(teaserTimer); teaserTimer = null; }
    stopAudio(); const my = ++token;
    if (game.phase === 'years') renderYear(currentBattle(game), my); else renderDuel(my);
  }
  function onKeydown(e) { if (e.key === 'Escape' && arena.querySelector('.final-name')) e.preventDefault(); }
  function onArenaClick(e) { if (e.target.closest('.card--placeholder')) { const id = e.target.closest('.card--placeholder').dataset.songId; const s = currentBattle(game)?.contenders.find(x => x.id === id); if (s) { keep(game, s.id); render(); } } }

  arena.addEventListener('click', onArenaClick); window.addEventListener('resize', updateOverflow); document.addEventListener('keydown', onKeydown); render();
  return { stop() { ++token; if (teaserTimer) clearTimeout(teaserTimer); cancelYearSequence(false); arena.removeEventListener('click', onArenaClick); window.removeEventListener('resize', updateOverflow); document.removeEventListener('keydown', onKeydown); } };
}

export { stopAudio };
