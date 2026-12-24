// ============================================================
// Game UI — menus, HUD, results, transitions
// ============================================================

const GameUI = (() => {
  let currentScreen = 'menu';

  function showScreen(screen) {
    document.querySelectorAll('.screen').forEach(el => el.classList.remove('active'));
    const target = document.getElementById(`${screen}-screen`);
    if (target) target.classList.add('active');
    currentScreen = screen;
  }

  function updateHUD(state) {
    const score = document.getElementById('score');
    const combo = document.getElementById('combo');
    const health = document.getElementById('health-bar');
    if (score) score.textContent = state.score.toLocaleString();
    if (combo) combo.textContent = `x${state.combo}`;
    if (health) health.style.width = `${state.health}%`;
  }

  function showResults(result) {
    showScreen('results');
    const score = document.getElementById('result-score');
    const accuracy = document.getElementById('result-accuracy');
    const grade = document.getElementById('result-grade');
    if (score) score.textContent = result.score.toLocaleString();
    if (accuracy) accuracy.textContent = `${result.accuracy.toFixed(1)}%`;
    if (grade) grade.textContent = result.grade;
  }

  return { showScreen, updateHUD, showResults };
})();