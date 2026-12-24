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

export function startGame({ songs, onFinish, testRun = false, runMode, decade }) {
  const game = createGame(songs, { applyRunLength: !testRun, runMode, decade });
  game.testRun = Boolean(testRun);
  game.runMode = runMode || localStorage.getItem('ssbu:length') || 'medium';
  game.decade = decade == null ? null : String(decade);
  const arena = document.getElementById('arena');
  const round = document.getElementById('hud-round');
  const bar = document.getElementById('hud-bar');
  const count = document.getElementById('hud-count');
  let token = 0; // invalidates stale async renders (e.g. user left the game)
  let sequence = null;
  let teaserTimer = null;

  // Replace a song everywhere it lives in the game state (battles, survivors).
  function applySwap(song, replacement) {
    const patch = (s) => (s.id === song.id ? Object.assign(s, replacement, { swapped: true }) : s);
    game.battles.forEach((b) => b.contenders.forEach(patch));
    game.survivors.forEach(patch);
    saveSwap(song.id, replacement);
  }

  function setHud(label, p) {
    round.textContent = `${testRun ? 'TEST RUN · ' : ''}${label}`;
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

  function makeYearCard(song) {
    const c = card(song, 'keep',
      (x) => { if (!c.classList.contains('is-unrevealed')) { keep(game, x.id); render(); } },
      (x) => openSwapDialog(x, (replacement) => swapYearSong(x, replacement)),
    );
    c.dataset.songId = song.id;
    return c;
  }

  function refreshYearCard(song) {
    const old = [...arena.querySelectorAll('.grid--year [data-song-id]')].find((node) => node.dataset.songId === String(song.id));
    if (!old || old.classList.contains('is-unrevealed')) return;
    old.replaceWith(makeYearCard(song));
  }

  function revealYearSong(index) {
    if (!sequence || sequence.done || sequence.my !== token) return;
    const seq = sequence;
    const song = seq.b.contenders[index];
    if (!song) { finishYearSequence(seq); return; }
    const old = seq.grid.children[index];
    if (old) old.replaceWith(makeYearCard(song));
    seq.revealed = index + 1;
    seq.currentIndex = index;
    seq.currentSongId = song.id;
    const revealed = seq.grid.children[index];
    revealed?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    requestAnimationFrame(updateOverflow);
    startSequenceTrack(seq, index, song);
  }

  function startSequenceTrack(seq, index, song) {
    if (sequence !== seq || seq.done) return;
    clearTimeout(seq.timer); seq.timer = null;
    if (seq.fade) { clearInterval(seq.fade); seq.fade = null; }
    const playbackToken = ++seq.playbackToken;
    if (seq.currentAudio) {
      seq.currentAudio.pause();
      try { seq.currentAudio.volume = 1; } catch (_) { /* iOS volume may be read-only. */ }
      if (audio === seq.currentAudio) audio = null;
      seq.currentAudio = null;
    }
    arena.querySelector('.year-audio-prompt')?.remove();
    playingId = null;

    if (song.previewUrl && !song.noPreview) {
      const currentAudio = new Audio(song.previewUrl);
      audio = currentAudio;
      playingId = song.id;
      currentAudio.volume = 1;
      seq.currentAudio = currentAudio;
      const playResult = currentAudio.play();
      if (playResult && typeof playResult.catch === 'function') playResult.catch(() => {
        if (sequence !== seq || seq.done || seq.playbackToken !== playbackToken || seq.currentAudio !== currentAudio) return;
        const prompt = el('button', 'btn year-audio-prompt', 'Tap to enable song previews');
        prompt.type = 'button';
        prompt.addEventListener('click', () => {
          const retry = currentAudio.play();
          if (retry && typeof retry.catch === 'function') retry.catch(() => {});
          prompt.remove();
        }, { once: true });
        arena.append(prompt);
      });
      // 7.2 seconds of preview plus the 0.8-second fade gives an 8-second extract.
      seq.timer = setTimeout(() => fadeAndAdvance(seq, index, playbackToken), 7200);
    } else {
      // Keep the established timed hold for tracks without a preview.
      seq.timer = setTimeout(() => advanceYearSequence(seq, index, playbackToken), 3000);
    }
  }

  function swapYearSong(song, replacement) {
    const seq = sequence;
    const index = seq?.b.contenders.findIndex((candidate) => candidate.id === song.id) ?? -1;
    const resumeReveal = Boolean(seq && !seq.done && seq.my === token &&
      seq.currentIndex === index && seq.currentSongId === song.id && index >= 0);
    const resumeManualPlayback = !resumeReveal && playingId === song.id && Boolean(audio);
    if (resumeReveal) {
      clearTimeout(seq.timer); seq.timer = null;
      if (seq.fade) { clearInterval(seq.fade); seq.fade = null; }
      ++seq.playbackToken;
      if (seq.currentAudio) {
        seq.currentAudio.pause();
        try { seq.currentAudio.volume = 1; } catch (_) { /* iOS volume may be read-only. */ }
        if (audio === seq.currentAudio) audio = null;
        seq.currentAudio = null;
      }
      arena.querySelector('.year-audio-prompt')?.remove();
      playingId = null;
    }
    if (resumeManualPlayback) {
      audio.pause(); audio = null; playingId = null;
    }
    applySwap(song, replacement);
    refreshYearCard(song);
    // Only replacing the currently revealed track restarts its preview/timed hold.
    if (resumeReveal && sequence === seq && !seq.done) {
      seq.currentSongId = song.id;
      startSequenceTrack(seq, index, song);
    } else if (resumeManualPlayback && replacement.previewUrl && !replacement.noPreview) {
      const replacementAudio = new Audio(replacement.previewUrl);
      audio = replacementAudio; playingId = song.id;
      const playResult = replacementAudio.play();
      if (playResult && typeof playResult.catch === 'function') {
        playResult.catch(() => { if (audio === replacementAudio) stopAudio(); });
      }
    }
  }

  function stopSequenceAudio() {
    if (audio) { audio.pause(); audio = null; }
    playingId = null;
  }

  function fadeAndAdvance(seq, index, playbackToken) {
    if (sequence !== seq || seq.done || seq.playbackToken !== playbackToken) return;
    const currentAudio = seq.currentAudio;
    if (!currentAudio) { advanceYearSequence(seq, index); return; }
    const originalVolume = Number.isFinite(currentAudio.volume) ? currentAudio.volume : 1;
    const started = Date.now();
    const fadeMs = 800;
    seq.fade = setInterval(() => {
      if (sequence !== seq || seq.done || seq.playbackToken !== playbackToken) return;
      const fraction = Math.min(1, (Date.now() - started) / fadeMs);
      try { currentAudio.volume = originalVolume * (1 - fraction); } catch (_) { /* iOS volume may be read-only. */ }
      if (fraction >= 1) {
        clearInterval(seq.fade); seq.fade = null;
        currentAudio.pause();
        arena.querySelector('.year-audio-prompt')?.remove();
        try { currentAudio.volume = originalVolume; } catch (_) { /* iOS volume may be read-only. */ }
        if (audio === currentAudio) audio = null;
        seq.currentAudio = null;
        advanceYearSequence(seq, index, playbackToken);
      }
    }, 50);
  }

  function advanceYearSequence(seq, index, playbackToken = seq.playbackToken) {
    if (sequence !== seq || seq.done || seq.playbackToken !== playbackToken) return;
    clearTimeout(seq.timer); seq.timer = null;
    if (seq.fade) { clearInterval(seq.fade); seq.fade = null; }
    if (seq.currentAudio) {
      seq.currentAudio.pause();
      arena.querySelector('.year-audio-prompt')?.remove();
      try { seq.currentAudio.volume = 1; } catch (_) { /* iOS volume may be read-only. */ }
      if (audio === seq.currentAudio) audio = null;
      seq.currentAudio = null;
    }
    playingId = null;
    revealYearSong(index + 1);
  }

  function finishYearSequence(seq) {
    if (sequence !== seq) return;
    seq.done = true;
    clearTimeout(seq.timer); if (seq.fade) clearInterval(seq.fade);
    seq.timer = seq.fade = null;
    sequence = null;
    cancelActiveSequence = null;
    stopSequenceAudio();
    requestAnimationFrame(updateOverflow);
  }

  function cancelYearSequence(showAll = false) {
    const seq = sequence;
    if (!seq) return;
    seq.done = true;
    clearTimeout(seq.timer); if (seq.fade) clearInterval(seq.fade);
    if (seq.currentAudio) {
      seq.currentAudio.pause();
      arena.querySelector('.year-audio-prompt')?.remove();
      try { seq.currentAudio.volume = 1; } catch (_) { /* iOS volume may be read-only. */ }
    }
    if (audio === seq.currentAudio) audio = null;
    seq.currentAudio = null;
    ++seq.playbackToken;
    sequence = null;
    cancelActiveSequence = null;
    if (showAll) {
      seq.b.contenders.forEach((song, i) => { if (seq.grid.children[i]?.classList.contains('is-unrevealed')) seq.grid.children[i].replaceWith(makeYearCard(song)); });
      seq.revealed = seq.b.contenders.length;
      requestAnimationFrame(updateOverflow);
    }
  }

  function renderYearCards(b, my) {
    const grid = el('div', 'grid grid--year');
    b.contenders.forEach((song) => {
      const placeholder = el('article', 'card card--unrevealed is-unrevealed');
      placeholder.append(el('div', 'card__artwork card__artwork--placeholder', '♪'), el('h3', 'card__title', 'Up next…'), el('p', 'card__artist', 'Listen and choose'));
      placeholder.dataset.songId = song.id;
      grid.append(placeholder);
    });
    const hint = el('p', 'arena__hint', 'Keep your favourite. The others are out.');
    const skip = el('button', 'btn btn--ghost year-skip', 'Skip previews · Show all songs');
    skip.type = 'button';
    skip.addEventListener('click', () => cancelYearSequence(true));
    arena.replaceChildren(hint, skip, grid);
    sequence = { b, my, grid, revealed: 0, currentIndex: -1, currentSongId: null, playbackToken: 0, timer: null, fade: null, currentAudio: null, done: false };
    const seq = sequence;
    const cancel = () => cancelYearSequence(false);
    cancelActiveSequence = cancel;
    requestAnimationFrame(updateOverflow);
    revealYearSong(0);
  }

  async function renderYear(b, my) {
    const p = progress(game);
    setHud(`Battle ${p.label}`, p);
    showTransition(p.label, 'Next battle');
    // Load this year's covers during a visible interstitial; reveal starts only after both gates.
    await Promise.all([preloadCovers(b.contenders, 8000), wait(2800)]);
    if (my !== token) return;
    renderYearCards(b, my);
  }

  function showNameEntry(my, duel) {
    arena.classList.remove('has-overflow');
    const form = el('form', 'final-name');
    form.append(el('p', 'eyebrow', 'The final is next'), el('h2', 'final-name__title', 'Who made it to the final?'), el('p', 'card__meta', 'Enter your name before the finalists are revealed.'));
    const input = el('input', 'final-name__input');
    input.type = 'text'; input.name = 'playerName'; input.required = true; input.maxLength = 32; input.autocomplete = 'nickname';
    input.placeholder = 'Your name'; input.setAttribute('aria-label', 'Your name');
    const error = el('p', 'final-name__error'); error.setAttribute('aria-live', 'polite');
    const submit = el('button', 'btn btn--primary', 'Reveal the final'); submit.type = 'submit';
    form.append(input, error, submit);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (my !== token || game.phase !== 'deathmatch') return;
      const name = input.value.trim();
      if (!name) { error.textContent = 'Please enter your name.'; input.focus(); return; }
      if (name.length > 32) { error.textContent = 'Please keep your name to 32 characters or fewer.'; input.focus(); return; }
      game.playerName = name;
      game.finalTeaserShown = true;
      showTransition('FINAL', `${name} presents the finalists`);
      teaserTimer = setTimeout(() => {
        teaserTimer = null;
        if (my === token && game.phase === 'deathmatch') renderDuelChoices(duel, my);
      }, 3600);
    });
    arena.replaceChildren(form);
    input.focus();
  }

  function renderDuelChoices(duel, my) {
    if (my !== token) return;
    const wrap = el('div', 'duel');
    duel.contenders.forEach((s, i) => {
      wrap.append(card(s, 'duel', (x) => { if (my !== token) return; pickDuelWinner(game, x.id); render(); }));
      if (i === 0) wrap.append(el('div', 'duel__vs', 'VS'));
    });
    arena.replaceChildren(el('p', 'arena__hint', 'The loser is eliminated.'), wrap);
  }

  async function renderDuel(my) {
    const duel = currentDuel(game);
    const p = progress(game);
    setHud(`${duel.round} · Match ${p.step}/${p.total}`, p);
    if (duel.round === 'Final' && !game.playerName) {
      showNameEntry(my, duel);
      return;
    }
    if (duel.round === 'Final' && game.playerName && !game.finalTeaserShown) {
      game.finalTeaserShown = true;
      showTransition('FINAL', `${game.playerName} presents the finalists`);
      teaserTimer = setTimeout(() => {
        teaserTimer = null;
        if (my === token && game.phase === 'deathmatch') renderDuelChoices(duel, my);
      }, 3600);
      return;
    }
    if (duel.overallNumber === 1) {
      showTransition('Deathmatch', 'The survivors face off');
      await Promise.all([preloadCovers(game.survivors), wait(1200)]);
      if (my !== token) return;
    } else {
      await preloadCovers(duel.contenders, 4000);
      if (my !== token) return;
    }
    renderDuelChoices(duel, my);
  }

  function render() {
    if (teaserTimer) { clearTimeout(teaserTimer); teaserTimer = null; }
    stopAudio();
    const my = ++token;
    if (game.phase === 'done') { onFinish(game); return; }
    if (game.phase === 'years') { renderYear(currentBattle(game), my); return; }
    renderDuel(my);
  }
  function onKeydown(e) {
    if (arena.querySelector('.transition__title')?.textContent === 'FINAL') {
      // No keyboard interaction can reveal or select a finalist before the timer expires.
      e.preventDefault(); e.stopImmediatePropagation();
      return;
    }
    if (arena.querySelector('.final-name')) {
      if (e.code === 'Space' || e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === '1' || e.key === '2' || (e.key === 'Enter' && !e.target?.matches?.('input, button'))) {
        e.preventDefault(); e.stopPropagation();
      }
      return;
    }
    if (sequence && e.code === 'Space' && !e.repeat) { const t=e.target; if (t.closest?.('button, a, input, select, textarea, [role=button]')) { e.preventDefault(); e.stopPropagation(); return; } e.preventDefault(); e.stopPropagation(); if (sequence) advanceYearSequence(sequence, sequence.revealed - 1); return; }
    if (e.key === 'Escape') { if (confirm('Leave this game and return to the main menu?')) { stopAudio(); document.getElementById('btn-home-game').click(); } return; }
    if (e.code === 'Space' && !e.repeat) { const t=e.target; if (t.closest?.('button, a, input, select, textarea, [role=button]')) { e.preventDefault(); e.stopPropagation(); return; } e.preventDefault(); toggleAudio(); return; }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === '1' || e.key === '2') { const cards = [...arena.querySelectorAll('.card')]; if (!cards.length) return; const i = (e.key === 'ArrowRight' || e.key === '2') ? cards.length - 1 : 0; const pick = cards[i].querySelector('.btn--primary'); if (pick) pick.click(); }
  }
  function onArenaClick(e) { if (!sequence || e.target.closest('button, a, input, select, textarea, [role=button], .card__actions')) return; advanceYearSequence(sequence, sequence.revealed - 1); }
  arena.addEventListener('click', onArenaClick);
  window.addEventListener('resize', updateOverflow);
  document.addEventListener('keydown', onKeydown);
  render();
  return { stop() { if (teaserTimer) { clearTimeout(teaserTimer); teaserTimer = null; } window.removeEventListener('resize', updateOverflow); arena.removeEventListener('click', onArenaClick); document.removeEventListener('keydown', onKeydown); token++; stopAudio(); }
  };
}

export { stopAudio };
