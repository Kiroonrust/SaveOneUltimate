// Entry point: simple screen router. Game logic arrives in Prompt 3, UI in Prompt 4.

const screens = {
  start: document.getElementById('screen-start'),
  game: document.getElementById('screen-game'),
  results: document.getElementById('screen-results'),
};

export function showScreen(name) {
  for (const [key, el] of Object.entries(screens)) {
    el.classList.toggle('is-active', key === name);
  }
}

const howto = document.getElementById('dlg-howto');

document.getElementById('btn-play').addEventListener('click', () => showScreen('game'));
document.getElementById('btn-again').addEventListener('click', () => showScreen('start'));
document.getElementById('btn-howto').addEventListener('click', () => howto.showModal());
document.getElementById('btn-close-howto').addEventListener('click', () => howto.close());
