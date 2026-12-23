// Entry point: screen router, data loading, game start and results.
import { loadPlaylist } from './data/loader.js';
import { startGame, stopAudio } from './ui/game-ui.js';

const screens = {
  start: document.getElementById('screen-start'),
  game: document.getElementById('screen-game'),
  results: document.getElementById('screen-results'),
};

export function showScreen(name) {
  if (name !== 'game') {
    stopAudio();
    activeGame?.stop();
    activeGame = null;
  }
  for (const [key, el] of Object.entries(screens)) {
    el.classList.toggle('is-active', key === name);
  }
}

const howto = document.getElementById('dlg-howto');
const arena = document.getElementById('arena');
const champion = document.getElementById('champion');
let playlist = null;
let activeGame = null;

function renderResults(game) {
  champion.replaceChildren();
  const title = document.createElement('h2');
  title.textContent = game.champion.title;
  const artist = document.createElement('p');
  artist.textContent = game.champion.artist;
  if (game.champion.cover) {
    const img = document.createElement('img');
    img.className = 'card__cover'; img.src = game.champion.cover; img.alt = '';
    champion.append(img);
  }
  champion.append(title, artist);
  if (game.ranking.length > 1) {
    const ol = document.createElement('ol');
    ol.className = 'ranking';
    game.ranking.forEach((s) => {
      const li = document.createElement('li');
      li.textContent = `${s.title} (${s.artist})`;
      ol.append(li);
    });
    champion.append(ol);
  }
  showScreen('results');
}

async function play() {
  showScreen('game');
  arena.innerHTML = '<p class="placeholder">Loading songs…</p>';
  try {
    if (!playlist) {
      playlist = await loadPlaylist({
        onProgress: (d, t) => { arena.innerHTML = `<p class="placeholder">Loading songs… ${d}/${t}</p>`; },
      });
    }
    if (playlist.songs.length < 2) throw new Error('Not enough songs in data/songs.json.');
    activeGame = startGame({ songs: playlist.songs, onFinish: renderResults });
  } catch (err) {
    arena.innerHTML = '';
    const p = document.createElement('p');
    p.className = 'placeholder';
    p.textContent = `Error: ${err.message}`;
    arena.append(p);
  }
}

document.getElementById('btn-play').addEventListener('click', play);
document.getElementById('btn-again').addEventListener('click', play);
document.getElementById('btn-home-game').addEventListener('click', () => showScreen('start'));
document.getElementById('btn-home-results').addEventListener('click', () => showScreen('start'));
document.getElementById('btn-howto').addEventListener('click', () => howto.showModal());
document.getElementById('btn-close-howto').addEventListener('click', () => howto.close());