// Pure game logic, no DOM.
// Format: one battle per year (keep your favourite), then a deathmatch of the survivors
// played as random 1v1 duels (king of the hill): the winner of a duel faces the next challenger.

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Builds the list of year battles (years with 2+ songs). Years with a single song advance directly.
export function createGame(songs) {
  const byYear = new Map();
  for (const s of songs) {
    const y = s.year || 'Unknown';
    if (!byYear.has(y)) byYear.set(y, []);
    byYear.get(y).push(s);
  }
  const battles = [];
  const survivors = [];
  [...byYear.keys()].sort().forEach((year) => {
    const group = byYear.get(year);
    if (group.length === 1) survivors.push(group[0]);
    else battles.push({ label: String(year), contenders: shuffle(group), kind: 'year' });
  });
  const game = { battles, survivors, index: 0, phase: 'years', deathmatch: null, champion: null, ranking: [] };
  if (battles.length === 0) advanceAfterYears(game);
  return game;
}

function advanceAfterYears(game) {
  if (game.survivors.length <= 1) finish(game, game.survivors);
  else startDeathmatch(game);
}

function startDeathmatch(game) {
  const queue = shuffle(game.survivors);
  const champion = queue.shift();
  game.phase = 'deathmatch';
  game.deathmatch = {
    label: 'Deathmatch',
    kind: 'deathmatch',
    king: champion,
    queue,
    total: queue.length, // number of duels
    duelNumber: 1,
    eliminated: [], // in order of elimination
  };
}

export function currentBattle(game) {
  if (game.phase === 'years') return game.battles[game.index] || null;
  return null;
}

// The current duel: two songs in random order (left/right shuffled each time).
export function currentDuel(game) {
  if (game.phase !== 'deathmatch') return null;
  const d = game.deathmatch;
  if (!d.queue.length) return null;
  if (!d.pair || d.pair.challenger !== d.queue[0] || d.pair.king !== d.king) {
    d.pair = { king: d.king, challenger: d.queue[0], order: Math.random() < 0.5 };
  }
  const { king, challenger, order } = d.pair;
  return { number: d.duelNumber, total: d.total, contenders: order ? [king, challenger] : [challenger, king] };
}

// Year battle: the chosen song advances.
export function keep(game, songId) {
  const b = currentBattle(game);
  if (!b) return game;
  const winner = b.contenders.find((s) => s.id === songId);
  if (!winner) return game;
  game.survivors.push(winner);
  game.index++;
  if (game.index >= game.battles.length) advanceAfterYears(game);
  return game;
}

// Deathmatch duel: the chosen song wins, the other is eliminated.
export function pickDuelWinner(game, songId) {
  const d = game.deathmatch;
  if (game.phase !== 'deathmatch' || !d || !d.queue.length) return game;
  const challenger = d.queue[0];
  const king = d.king;
  let winner;
  let loser;
  if (songId === king.id) { winner = king; loser = challenger; }
  else if (songId === challenger.id) { winner = challenger; loser = king; }
  else return game;
  d.eliminated.push(loser);
  d.king = winner;
  d.queue.shift();
  d.pair = null;
  d.duelNumber++;
  if (!d.queue.length) finish(game, [winner]);
  return game;
}

function finish(game, winners) {
  game.phase = 'done';
  game.champion = winners[0];
  const out = game.deathmatch ? [...game.deathmatch.eliminated].reverse() : [];
  game.ranking = [winners[0], ...out];
}

export function progress(game) {
  if (game.phase === 'years') {
    return { step: game.index + 1, total: game.battles.length, label: game.battles[game.index]?.label };
  }
  if (game.phase === 'deathmatch') {
    const d = game.deathmatch;
    return { step: Math.min(d.duelNumber, d.total), total: d.total, label: 'Deathmatch' };
  }
  return { step: 1, total: 1, label: 'Done' };
}
