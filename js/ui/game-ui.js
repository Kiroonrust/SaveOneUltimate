import { createGame, choose, currentYearBattle, currentDuel, progress, advanceYearSequence, skipYearReveal, replayCurrentYear } from '../game/engine.js';
import { getAlbumTracks, youtubeLink } from '../data/loader.js';

let audio = null;
let playingId = null;
let cancelActiveSequence = null;
function toggleAudio() {
  if (!audio) return;
  if (audio.paused) audio.play().catch(() => {});
  else audio.pause();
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

function preloadCovers(songs, timeoutMs = 8000) {
  return Promise.race([
    Promise.all(songs.map((s) => new Promise((resolve) => {
      if (!s.cover) return resolve();
      const img = new Image();
      const timer = setTimeout(resolve, timeoutMs);
      img.onload = img.onerror = () => { clearTimeout(timer); resolve(); };
      img.src = s.cover;
    }))),
    new Promise((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}


async function openSwapDialog(song, onPick) {
  const dlg = el('dialog', 'dialog swap');
  dlg.append(el('h2', '', 'Replace this track'));
  const status = el('p', '', 'Loading tracks from this album…');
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
      const b = el('button', 'btn swap__item', `${t.title} — ${t.artist}${t.previewUrl ? ' · Preview available' : ' · No preview'}`);
      b.type = 'button';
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
    if (!tracks.length) status.textContent = 'No tracks found for this album.';
  } catch (err) {
    status.textContent = err.message || 'Could not load album tracks.';
  }
}

function card(song, mode, onChoose, onSwap) {
  const c = el('article', `card ${mode === 'drop' ? 'card--drop' : ''}`);
  const artwork = el('div', 'card__artwork');
  if (song.cover) {
    const img = el('img', 'card__cover');
    img.src = song.cover;
    img.alt = `${song.album || song.title} cover`;
    artwork.append(img);
  } else {
    artwork.classList.add('card__artwork--placeholder');
    artwork.textContent = '♪';
  }
  c.append(artwork);
  c.append(el('h3', 'card__title', song.title));
  c.append(el('p', 'card__artist', song.artist));
  c.append(el('p', 'card__meta', [song.album, song.year].filter(Boolean).join(' · ')));

  const row = el('div', 'card__actions');
  if (song.previewUrl && !song.noPreview) {
    const play = el('button', 'btn', '▶ Preview');
    play.type = 'button';
    play.dataset.songId = song.id;
    play.addEventListener('click', () => {
      if (audio && playingId === song.id) { audio.pause(); audio = null; playingId = null; play.textContent = '▶ Preview'; return; }
      stopAudio();
      audio = new Audio(song.previewUrl);
      playingId = song.id;
      const result = audio.play();
      if (result?.catch) result.catch(() => {});
      play.textContent = '■ Stop';
      audio.addEventListener('ended', stopAudio);
    });
    if (mode === 'keep') row.append(play);
    else row.append(play);
  } else {
    const yt = el('a', 'btn', '▶ YouTube');
    yt.href = youtubeLink(song);
    yt.target = '_blank'; yt.rel = 'noopener noreferrer';
    row.append(yt);
  }
  const chooseBtn = el('button', 'btn btn--primary', mode === 'keep' ? 'Keep this song' : 'Drop this song');
  chooseBtn.type = 'button';
  chooseBtn.addEventListener('click', onChoose);
  row.append(chooseBtn);
  if (mode === 'keep') {
    const swap = el('button', 'btn btn--ghost', 'Swap song');
    swap.type = 'button';
    swap.addEventListener('click', () => onSwap(song));
    row.append(swap);
  }
  c.append(row);
  return c;
}

export function startGame({ songs, onFinish, testRun = false, runMode = null, decade = null }) {
  const game = createGame(songs, { applyRunLength: !testRun && runMode !== 'decade' });
  game.runMode = runMode; game.decade = decade;
  game.testRun = Boolean(testRun);
  const arena = document.getElementById('arena');
  const round = document.getElementById('hud-round');
  const bar = document.getElementById('hud-bar');
  const count = document.getElementById('hud-count');
  let token = 0;
  let sequence = null;
  let teaserTimer = null;

  function applySwap(song, replacement) {
    function patch(candidate) {
      if (candidate.id === song.id) Object.assign(candidate, replacement, { id: song.id, year: song.year, artists: song.artists, artistsJson: song.artistsJson });
    }
    game.songs.forEach(patch);
    game.survivors.forEach(patch);
    saveSwap(song.id, replacement);
  }

  function setHud(label, p) {
    round.textContent = label;
    bar.style.width = `${p.fraction * 100}%`;
    count.textContent = `${p.step} / ${p.total}`;
  }

  function showTransition(title, subtitle) {
    arena.classList.remove('has-overflow');
    const box = el('div', 'transition');
    box.append(el('p', 'transition__subtitle', subtitle));
    box.append(el('h2', 'transition__title', title));
    const loader = el('div', 'loader');
    loader.setAttribute('aria-hidden', 'true');
    box.append(loader);
    arena.replaceChildren(box);
  }

  function updateOverflow() {
    const grid = arena.querySelector('.grid--year');
    arena.classList.toggle('has-overflow', Boolean(grid && grid.scrollHeight > grid.clientHeight + 2));
  }

  function makeYearCard(song) {
    const c = card(song, 'keep',
      () => { if (sequence) choose(game, song.id); render(); },
      (s) => openSwapDialog(s, (replacement) => swapYearSong(s, replacement)),
    );
    c.dataset.songId = song.id;
    return c;
  }

  function refreshYearCard(song) {
    const old = arena.querySelector(`[data-song-id="${CSS.escape(song.id)}"]`);
    if (old) old.replaceWith(makeYearCard(song));
  }

  function revealYearSong(index) {
    const seq = sequence;
    const song = seq.b.contenders[index];
    if (!song) { finishYearSequence(seq); return; }
    const old = seq.grid.children[index];
    if (old) old.replaceWith(makeYearCard(song));
    seq.revealed = index + 1;
    seq.currentIndex = index;
    seq.currentSongId = song.id;
    const revealed = seq.grid.children[index];
    if (revealed) revealed.classList.add('card--current');
    requestAnimationFrame(updateOverflow);
    startSequenceTrack(seq, index, song);
  }

  function startSequenceTrack(seq, index, song) {
    if (sequence !== seq || seq.done) return;
    clearTimeout(seq.timer); seq.timer = null;
    const playbackToken = ++seq.playbackToken;
    if (seq.currentAudio) {
      seq.currentAudio.pause();
      seq.currentAudio.volume = 1;
      if (audio === seq.currentAudio) audio = null;
      seq.currentAudio = null;
    }
    playingId = null;

    if (song.previewUrl && !song.noPreview) {
      const currentAudio = new Audio(song.previewUrl);
      audio = currentAudio;
      playingId = song.id;
      currentAudio.volume = 1;
      seq.currentAudio = currentAudio;
      const playResult = currentAudio.play();
      if (playResult?.catch) playResult.catch(() => {
        if (sequence !== seq || seq.done || seq.currentAudio !== currentAudio) return;
        const prompt = el('button', 'btn btn--primary arena__hint', 'Tap here to enable previews, or choose a song');
        prompt.type = 'button';
        prompt.addEventListener('click', () => {
          const retry = currentAudio.play();
          if (retry?.catch) retry.catch(() => {});
          prompt.remove();
        }, { once: true });
        arena.append(prompt);
      });
      currentAudio.addEventListener('ended', () => fadeAndAdvance(seq, index, playbackToken), { once: true });
    } else {
      seq.timer = setTimeout(() => advanceYearSequence(game, () => render()), 4200);
    }
  }

  function swapYearSong(song, replacement) {
    const seq = sequence;
    const index = seq?.contenders.findIndex((s) => s.id === song.id) ?? -1;
    const resumeReveal = seq && index >= 0 && seq.currentIndex === index && !seq.done;
    const resumeManualPlayback = !resumeReveal && audio && playingId === song.id;
    if (resumeReveal) {
      clearTimeout(seq.timer); seq.timer = null;
      if (seq.fade) { clearInterval(seq.fade); seq.fade = null; }
      ++seq.playbackToken;
      if (seq.currentAudio) {
        seq.currentAudio.pause();
        seq.currentAudio.volume = 1;
        if (audio === seq.currentAudio) audio = null;
        seq.currentAudio = null;
      }
      playingId = null;
    }
    if (resumeManualPlayback) {
      audio.pause(); audio = null; playingId = null;
    }
    applySwap(song, replacement);
    refreshYearCard(song);
    if (resumeReveal) {
      seq.currentSongId = song.id;
      startSequenceTrack(seq, index, song);
    } else if (resumeManualPlayback && replacement.previewUrl) {
      const replacementAudio = new Audio(replacement.previewUrl);
      audio = replacementAudio; playingId = song.id;
      const playResult = replacementAudio.play();
      if (playResult?.catch) playResult.catch(() => {});
    }
  }

  function stopSequenceAudio() {
    if (audio) { audio.pause(); audio = null; }
    playingId = null;
  }

  function fadeAndAdvance(seq, index, playbackToken) {
    if (sequence !== seq || seq.done || seq.currentIndex !== index || seq.playbackToken !== playbackToken || !seq.currentAudio) return;
    const currentAudio = seq.currentAudio;
    const initialVolume = currentAudio.volume;
    const started = Date.now();
    const fadeMs = 800;
    seq.fade = setInterval(() => {
      if (sequence !== seq || seq.done || seq.currentIndex !== index || seq.playbackToken !== playbackToken) {
        clearInterval(seq.fade); seq.fade = null; return;
      }
      const fraction = Math.min(1, (Date.now() - started) / fadeMs);
      currentAudio.volume = initialVolume * (1 - fraction);
      if (fraction >= 1) {
        clearInterval(seq.fade); seq.fade = null;
        currentAudio.pause();
        currentAudio.volume = 1;
        if (audio === currentAudio) audio = null;
        seq.currentAudio = null;
        advanceYearSequence(seq.game, () => render());
      }
    }, 50);
  }

  function advanceYearSequence(seq, index, playbackToken) {
    if (sequence !== seq || seq.done || seq.currentIndex !== index || seq.playbackToken !== playbackToken) return;
    clearTimeout(seq.timer); seq.timer = null;
    if (seq.currentAudio) {
      seq.currentAudio.pause();
      seq.currentAudio.volume = 1;
      if (audio === seq.currentAudio) audio = null;
      seq.currentAudio = null;
    }
    playingId = null;
    revealYearSong(index + 1);
  }

  function finishYearSequence(seq) {
    if (sequence !== seq) return;
    seq.done = true;
    clearTimeout(seq.timer);
    if (seq.fade) clearInterval(seq.fade);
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
    clearTimeout(seq.timer);
    if (seq.fade) clearInterval(seq.fade);
    if (seq.currentAudio) {
      seq.currentAudio.pause();
      seq.currentAudio.volume = 1;
    }
    if (audio === seq.currentAudio) audio = null;
    seq.currentAudio = null;
    ++seq.playbackToken;
    sequence = null;
    cancelActiveSequence = null;
    if (showAll) {
      seq.revealed = seq.b.contenders.length;
      requestAnimationFrame(updateOverflow);
    }
  }

  function renderYearCards(b, my) {
    const grid = el('div', 'grid grid--year');
    b.contenders.forEach((song) => {
      const placeholder = el('article', 'card card--unrevealed');
      placeholder.dataset.songId = song.id;
      placeholder.append(el('p', '', 'Release year hidden'), el('p', 'card__meta', 'Track hidden until reveal'));
      grid.append(placeholder);
    });
    const hint = el('p', 'arena__hint', 'Listen to each track as it is revealed, then keep your favourite.');
    const skip = el('button', 'btn btn--ghost arena__hint', 'Skip remaining previews');
    skip.type = 'button';
    skip.addEventListener('click', () => { if (sequence) skipYearReveal(game); });
    arena.replaceChildren(hint, skip, grid);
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
    await new Promise((resolve) => setTimeout(resolve, 700));
    if (my !== token) return;
    renderYearCards(b, my);
  }

  function showNameEntry(my, duel) {
    arena.classList.remove('has-overflow');
    const form = el('form', 'final-name');
    const title = el('h2', 'final-name__title', 'Name the champion');
    const input = el('input', 'final-name__input');
    input.name = 'playerName'; input.autocomplete = 'nickname'; input.maxLength = 32;
    input.placeholder = 'Your name (optional)'; input.setAttribute('aria-label', input.placeholder);
    const error = el('p', 'final-name__error');
    const submit = el('button', 'btn btn--primary', 'Reveal the final');
    submit.type = 'submit';
    form.append(title, input, error, submit);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const name = input.value.trim();
      if (name.length > 32) { error.textContent = 'Please keep your name to 32 characters or fewer.'; return; }
      game.playerName = name;
      game.finalTeaserShown = true;
      arena.replaceChildren(el('p', 'placeholder', 'The final battle is ready…'));
      teaserTimer = setTimeout(() => {
        teaserTimer = null;
        if (my === token) renderDuel(my);
      }, 3600);
    });
    arena.replaceChildren(form);
    input.focus();
  }

  function renderDuelChoices(duel, my) {
    if (my !== token) return;
    const wrap = el('div', 'duel');
    duel.contenders.forEach((s, i) => {
      wrap.append(card(s, 'drop', () => { choose(game, s.id); render(); }, () => {}));
    });
    wrap.append(el('div', 'duel__vs', 'VS'));
    arena.replaceChildren(wrap);
  }

  async function renderDuel(my) {
    const duel = currentDuel(game);
    const p = progress(game);
    setHud(duel.round, p);
    if (duel.round === 'Final' && !game.playerName) {
      showNameEntry(my, duel);
      return;
    }
    if (duel.round === 'Final' && game.playerName && !game.finalTeaserShown) {
      game.finalTeaserShown = true;
      arena.replaceChildren(el('p', 'placeholder', 'The final battle is ready…'));
      teaserTimer = setTimeout(() => {
        teaserTimer = null;
        if (my === token) renderDuel(my);
      }, 3600);
      return;
    }
    if (duel.overallNumber === 1) {
      showTransition('DEATHMATCH', `${duel.contenders.length} year winners · bracket size ${duel.bracketSize}`);
      await new Promise((resolve) => setTimeout(resolve, 900));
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
    const b = currentYearBattle(game);
    if (b) renderYear(b, my);
    else renderDuel(my);
  }
  function onKeydown(e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const t = e.target;
    if (t.matches('button, a, input, textarea, select') || t.closest('button, a, input, textarea, select')) return;
    if (arena.querySelector('.grid--year')) {
      e.preventDefault(); e.stopImmediatePropagation();
      return;
    }
    if (arena.querySelector('.final-name')) {
      if (e.key === 'Enter') {
        e.preventDefault(); e.stopPropagation();
      }
      return;
    }
    if (currentYearBattle(game)) return;
    toggleAudio();
  }
  function onArenaClick(e) { if (e.target.closest('button,a,input,textarea,select,dialog')) return; onKeydown({ key: ' ', target: e.target, preventDefault(){}, stopImmediatePropagation(){}, stopPropagation(){} }); }
  arena.addEventListener('click', onArenaClick);
  window.addEventListener('resize', updateOverflow);
  document.addEventListener('keydown', onKeydown);
  render();
  return {
    stop() {
      token++;
      if (teaserTimer) { clearTimeout(teaserTimer); teaserTimer = null; }
      cancelYearSequence(false);
      stopAudio();
      arena.removeEventListener('click', onArenaClick);
      window.removeEventListener('resize', updateOverflow);
      document.removeEventListener('keydown', onKeydown);
    },
  };
}

export { stopAudio };
