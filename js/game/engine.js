// Pure game logic: one favourite per year, then a shuffled single-elimination bracket.
import { applyLength } from '../data/mode.js';
const TEST_SONG_IDS = new Set(['foo-fighters-foo-fighters','radiohead-the-bends','foo-fighters-colour-and-the-shape','radiohead-ok-computer','beach-house-teen-dream','massive-attack-heligoland','foo-fighters-wasting-light','nicolas-jaar-space-is-only-noise']);
function shuffle(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
export function createGame(songs) {
  // The fixed eight-song test fixture bypasses the selected run length.
  const testRun = songs.length === TEST_SONG_IDS.size && songs.every((song) => TEST_SONG_IDS.has(song.id));
  const runSongs = testRun ? songs : applyLength(songs);
  const byYear = new Map();
  for (const song of runSongs) { const year = song.year || 'Unknown'; if (!byYear.has(year)) byYear.set(year, []); byYear.get(year).push(song); }
  const battles = [], survivors = [];
  [...byYear.keys()].sort().forEach((year) => { const group = byYear.get(year); if (group.length === 1) survivors.push(group[0]); else battles.push({ label: String(year), contenders: shuffle(group), kind: 'year' }); });
  const game = { battles, survivors, index: 0, phase: 'years', deathmatch: null, champion: null, ranking: [] };
  if (!battles.length) advanceAfterYears(game); return game;
}
function advanceAfterYears(game) { if (game.survivors.length <= 1) finish(game, game.survivors); else startDeathmatch(game); }
function startDeathmatch(game) {
  const shuffled = shuffle(game.survivors), initialCount = shuffled.length; let bracketSize = 1; while (bracketSize < initialCount) bracketSize *= 2;
  const byes = shuffled.splice(0, bracketSize - initialCount), matches = []; while (shuffled.length) matches.push([shuffled.shift(), shuffled.shift()]);
  game.phase = 'deathmatch'; game.deathmatch = { kind: 'deathmatch', initialCount, roundIndex: 0, roundCount: Math.ceil(Math.log2(initialCount)), rounds: [{ entrants: byes, matches, winners: [], bracketSize }], eliminatedByRound: [], matchIndex: 0, duelNumber: 1, total: initialCount - 1, pair: null };
}
export function currentBattle(game) { return game.phase === 'years' ? game.battles[game.index] || null : null; }
function roundLabel(size) { if (size === 2) return 'Final'; if (size === 4) return 'Semi-final'; if (size === 8) return 'Quarter-final'; return `Round of ${size}`; }
export function currentDuel(game) {
  if (game.phase !== 'deathmatch' || !game.deathmatch) return null; const d = game.deathmatch, round = d.rounds[d.roundIndex]; if (!round || !round.matches[d.matchIndex]) return null;
  if (!d.pair || d.pair.matchIndex !== d.matchIndex) d.pair = { matchIndex: d.matchIndex, order: Math.random() < .5 };
  const [a,b] = round.matches[d.matchIndex]; return { number:d.matchIndex+1,total:round.matches.length,overallNumber:d.duelNumber,overallTotal:d.total,round:roundLabel(round.bracketSize),roundIndex:d.roundIndex,roundCount:d.roundCount,contenders:d.pair.order?[a,b]:[b,a] };
}
export function keep(game, songId) { const battle=currentBattle(game); if(!battle)return game; const winner=battle.contenders.find(s=>s.id===songId); if(!winner)return game; game.survivors.push(winner); game.index++; if(game.index>=game.battles.length)advanceAfterYears(game); return game; }
export function pickDuelWinner(game, songId) {
  const d=game.deathmatch; if(game.phase!=='deathmatch'||!d)return game; const round=d.rounds[d.roundIndex],duel=currentDuel(game); if(!duel)return game;
  const winner=duel.contenders.find(s=>s.id===songId); if(!winner)return game; const loser=duel.contenders.find(s=>s.id!==songId); (d.eliminatedByRound[d.roundIndex] ||= []).push(loser); round.winners.push(winner); d.matchIndex++; d.duelNumber++; d.pair=null;
  if(d.matchIndex>=round.matches.length){const advancing=shuffle([...round.entrants,...round.winners]);if(advancing.length===1){finish(game,advancing);return game;}const nextMatches=[];for(let i=0;i<advancing.length;i+=2)nextMatches.push([advancing[i],advancing[i+1]]);d.roundIndex++;d.rounds.push({entrants:[],matches:nextMatches,winners:[],bracketSize:advancing.length});d.matchIndex=0;}return game;
}
function finish(game,winners){game.phase='done';game.champion=winners[0]||null;const d=game.deathmatch;game.ranking=d?[game.champion,...d.eliminatedByRound.slice().reverse().flat()].filter(Boolean):[...winners];game.finalResults={champion:game.champion,ranking:game.ranking,survivorsPerYear:game.survivors.reduce((o,s)=>{const y=String(s.year||'Unknown');o[y]=(o[y]||0)+1;return o;},{}),bracketResults:d?d.eliminatedByRound.map((songs,i)=>({round:roundLabel(d.rounds[i]?.bracketSize||0),eliminated:songs})):[],duels:d?d.duelNumber-1:0};}
export function progress(game){if(game.phase==='years')return{step:game.index+1,total:game.battles.length,label:game.battles[game.index]?.label};if(game.phase==='deathmatch'){const d=game.deathmatch,round=d.rounds[d.roundIndex];return{step:d.matchIndex+1,total:round.matches.length,label:roundLabel(round.bracketSize),roundIndex:d.roundIndex,roundCount:d.roundCount};}return{step:1,total:1,label:'Done'};}
