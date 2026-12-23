// Pure game logic, no DOM. Format: one battle per year, then a deathmatch of the survivors.

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Builds the list of battles: one per year (only years with 2+ songs), then the deathmatch is added later.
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
    if (group.length === 1) survivors.push(group[0]); // alone in its year: advances directly
    else battles.push({ label: String(year), contenders: shuffle(group), kind: 'year' });
  });
  return { battles, survivors, index: 0, phase: 'years', deathmatch: null, champion: null, ranking: [] };
}

export function currentBattle(game) {
  if (game.phase === 'years') return game.battles[game.index] || null;
  if (game.phase === 'deathmatch') return game.deathmatch;
  return null;
}

function startDeathmatch(game) {
  game.phase = 'deathmatch';
  game.deathmatch = { label: 'Deathmatch', contenders: shuffle(game.survivors), kind: 'deathmatch', eliminated: [] };
}

// Player keeps one song. In a year battle the winner advances. In the deathmatch songs are dropped
// one by one: dropping is done with drop(); keep() ends a year battle.
export function keep(game, songId) {
  const b = currentBattle(game);
  if (!b) return game;
  if (b.kind === 'year') {
    const winner = b.contenders.find((s) => s.id === songId);
    game.survivors.push(winner);
    game.index++;
    if (game.index >= game.battles.length) {
      if (game.survivors.length <= 1) finish(game, game.survivors);
      else startDeathmatch(game);
    }
  } else {
    const winner = b.contenders.find((s) => s.id === songId);
    const rest = b.contenders.filter((s) => s.id !== songId);
    b.eliminated.push(...rest.reverse());
    finish(game, [winner]);
  }
  return game;
}

// Deathmatch: drop the song you like least. Last one standing wins.
export function drop(game, songId) {
  const b = game.deathmatch;
  if (game.phase !== 'deathmatch' || !b) return game;
  const out = b.contenders.find((s) => s.id === songId);
  b.contenders = b.contenders.filter((s) => s.id !== songId);
  b.eliminated.push(out);
  if (b.contenders.length === 1) finish(game, b.contenders);
  return game;
}

function finish(game, winners) {
  game.phase = 'done';
  game.champion = winners[0];
  const out = game.deathmatch ? [...game.deathmatch.eliminated].reverse() : [];
  game.ranking = [winners[0], ...out];
}

export function progress(game) {
  if (game.phase === 'years') return { step: game.index + 1, total: game.battles.length, label: game.battles[game.index]?.label };
  if (game.phase === 'deathmatch') {
    const total = game.survivors.length;
    return { step: total - game.deathmatch.contenders.length + 1, total: total - 1, label: 'Deathmatch' };
  }
  return { step: 1, total: 1, label: 'Done' };
}
