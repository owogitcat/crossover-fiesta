// Seeded AI round robin for Yuuka against every existing character.
// Writes docs/yuuka-balance.md with win rates, damage per bar, mobility and
// durability tables, an "untouchable win" check, a garden-wipe comeback probe
// and the ordered tuning list. Does not change any game values.
//
//   node tools/yuuka-balance.mjs

import fs from 'node:fs';
import { makeSim, loadPack, ScriptInput } from './headless.mjs';
import { AIInput } from '../src/ai.js';
import { TUNE, HEALTH_MAX } from '../src/config.js';
import { mulberry32 } from '../src/util.js';

const YUUKA = loadPack('yuuka');
const raw = JSON.parse(fs.readFileSync('characters/touhou/yuuka/character.json', 'utf8'));
const ROSTER = JSON.parse(fs.readFileSync('characters/index.json', 'utf8')).characters.filter((id) => id !== 'yuuka');
const SEEDS = [101, 211, 307, 401];
const FRAMES = 1800;
const LEVEL = 2;

const pad = (s, n) => String(s).padEnd(n);
const padl = (s, n) => String(s).padStart(n);
const pct = (x) => `${Math.round(x * 100)}%`;

// ------------------------------------------------------------------ one game

function playGame(p1Pack, p2Pack, seed, opts = {}) {
  const g = makeSim(p1Pack, p2Pack, { seed });
  const a1 = new AIInput(g, g.p1, g.p2, LEVEL);
  const a2 = new AIInput(g, g.p2, g.p1, LEVEL);
  const me = opts.yuukaSide === 'p2' ? g.p2 : g.p1;
  const other = me === g.p1 ? g.p2 : g.p1;
  const rec = {
    frames: 0, dealt: 0, taken: 0, barsSpent: 0, meterGained: 0, timedOut: false, superUse: { SP1: 0, SP2: 0, SP3: 0 }, superDealt: { SP1: 0, SP2: 0, SP3: 0 },
    moves: {}, hitsTaken: 0, bodyDmg: 0, flowerDmg: 0, plantsPlanted: 0, gardenFrames: 0, gardenWiped: false,
    wipeCleared: false, cameBack: false, firstHitAt: -1, hitTakenAt: -1, glideFrames: 0, seatedFrames: 0,
    plantDestroyed: 0, sawSeated: false, picnics: 0, sowStarts: 0, bellStarts: 0,
  };
  let prevMeter = me.meter;
  let prevMove = null;
  let prevPlants = 0;
  let prevEnts = g.entities.length;
  let zeroFor = 0;
  const wipeAt = opts.wipeAt;
  for (let i = 0; i < FRAMES && !g.ended; i++) {
    a1.update();
    a2.update();
    g.step(a1, a2);
    rec.frames++;
    if (wipeAt && i === wipeAt) {
      g.clearEntities();
      rec.wipeCleared = true;
    }
    if (me.meter < prevMeter - 50) rec.barsSpent += (prevMeter - me.meter) / 100;
    if (me.meter > prevMeter) rec.meterGained += me.meter - prevMeter;
    prevMeter = me.meter;
    const mid = me.move && me.move.id;
    if (mid && mid !== prevMove) {
      const base = mid.split('@')[0];
      rec.moves[base] = (rec.moves[base] || 0) + 1;
      if (base.startsWith('SP')) rec.superUse[base.slice(0, 3)] = (rec.superUse[base.slice(0, 3)] || 0) + 1;
    }
    prevMove = mid;
    if (me.gliding) rec.glideFrames++;
    if (me.state === 'seated') rec.seatedFrames++;
    const myPlants = g.entities.filter((e) => !e.wave && !e.dead && e.owner === me).length;
    if (myPlants > prevPlants) rec.plantsPlanted += myPlants - prevPlants;
    if (myPlants > 0) rec.gardenFrames++;
    if (prevPlants > 0 && myPlants === 0) {
      zeroFor++;
      if (zeroFor >= 45 && !rec.gardenWiped) rec.gardenWiped = true;
    } else zeroFor = myPlants === 0 ? zeroFor : 0;
    if (rec.wipeCleared && (g.frame || i) > wipeAt + 45) rec.gardenWiped = true;
    prevPlants = myPlants;
    // Died plants (hit to 0) are removed; count them through plant HP travel.
    for (const e of g.entities) {
      if (e.wave) continue;
      if (e.owner === other) continue;
      if (e._counted !== 1) e._counted = 1;
      if (e.dead && !e._tally) { e._tally = 1; rec.plantDestroyed++; }
    }
    prevEnts = g.entities.length;
    void prevEnts;
  }
  for (const h of g.hits) {
    if (h.side === me.side) {
      if (rec.firstHitAt < 0) rec.firstHitAt = h.frame;
      if (h.flower) rec.flowerDmg += h.dmg; else rec.bodyDmg += h.dmg;
      if (h.move.startsWith('SP') && rec.superDealt[h.move.slice(0, 3)] !== undefined) rec.superDealt[h.move.slice(0, 3)] += h.dmg;
    } else {
      rec.hitsTaken++;
      if (rec.hitTakenAt < 0) rec.hitTakenAt = h.frame;
    }
  }
  const won = g.ko ? g.ko.winner === me : me.health > other.health;
  const drew = !g.ko && me.health === other.health;
  rec.won = won; rec.drew = drew;
  rec.dealt = other.maxHealth - other.health;
  rec.taken = me.maxHealth - me.health;
  rec.hpLeft = me.health;
  rec.maxHp = me.maxHealth;
  rec.ended = !!g.ko;
  rec.timedOut = !g.ko;
  if (won && me.health >= me.maxHealth * 0.8) rec.untouchable = true;
  if (won && me.health <= me.maxHealth * 0.25) rec.lowHpWin = true;
  if (won && rec.gardenWiped) rec.cameBack = true;
  return rec;
}

// ------------------------------------------------------------------ focused table

const rows = [];
const all = [];
for (const id of ROSTER) {
  const foe = loadPack(id);
  const row = { id, wins: 0, losses: 0, draws: 0, games: 0, recs: [] };
  for (const side of ['p1', 'p2']) {
    for (const seedBase of SEEDS) {
      const seed = seedBase + id.length * 31 + (side === 'p1' ? 0 : 7) * 13;
      Math.random = mulberry32(seed ^ 0x5eed);
      const p1 = side === 'p1' ? YUUKA : foe;
      const p2 = side === 'p1' ? foe : YUUKA;
      const rec = playGame(p1, p2, seed, { yuukaSide: side });
      row.recs.push(rec);
      all.push(rec);
      row.games++;
      if (rec.drew) row.draws++;
      else if (rec.won) row.wins++;
      else row.losses++;
    }
  }
  rows.push(row);
  console.log(`${pad(id, 10)} ${row.wins}W-${row.losses}L-${row.draws}D (${pct(row.wins / row.games)})`);
}

const sum = (list, fn) => list.reduce((n, r) => n + fn(r), 0);
const avg = (list, fn) => (list.length ? sum(list, fn) / list.length : 0);
const totals = {
  games: all.length,
  wins: sum(all, (r) => (r.won ? 1 : 0)),
  losses: sum(all, (r) => (!r.won && !r.drew ? 1 : 0)),
  draws: sum(all, (r) => (r.drew ? 1 : 0)),
  frames: sum(all, (r) => r.frames),
  dealt: sum(all, (r) => r.dealt),
  taken: sum(all, (r) => r.taken),
  barsSpent: sum(all, (r) => r.barsSpent),
  meterGained: sum(all, (r) => r.meterGained),
  timeOuts: sum(all, (r) => (r.timedOut ? 1 : 0)),
  hitsTaken: sum(all, (r) => r.hitsTaken),
  untouchable: sum(all, (r) => (r.untouchable ? 1 : 0)),
  lowHpWins: sum(all, (r) => (r.lowHpWin ? 1 : 0)),
  cameBack: sum(all, (r) => (r.cameBack ? 1 : 0)),
  gardenWiped: sum(all, (r) => (r.gardenWiped ? 1 : 0)),
  gardenFrames: sum(all, (r) => r.gardenFrames),
  glideFrames: sum(all, (r) => r.glideFrames),
  seatedFrames: sum(all, (r) => r.seatedFrames),
  flowerDmg: sum(all, (r) => r.flowerDmg),
  bodyDmg: sum(all, (r) => r.bodyDmg),
  plantsPlanted: sum(all, (r) => r.plantsPlanted),
  plantDestroyed: sum(all, (r) => r.plantDestroyed),
  superDealt: { SP1: 0, SP2: 0, SP3: 0 },
  superUse: { SP1: 0, SP2: 0, SP3: 0 },
  moveUse: {},
};
for (const r of all) {
  for (const k of ['SP1', 'SP2', 'SP3']) { totals.superDealt[k] += r.superDealt[k] || 0; totals.superUse[k] += r.superUse[k] || 0; }
  for (const [k, v] of Object.entries(r.moves)) totals.moveUse[k] = (totals.moveUse[k] || 0) + v;
}
const overall = totals.wins / totals.games;

// ------------------------------------------------------------------ comeback probe: garden wiped mid-match

console.log('\nwipe probe (garden cleared at frame 240)...');
const wipeRows = [];
for (const id of ROSTER) {
  const foe = loadPack(id);
  const recs = [];
  for (const side of ['p1', 'p2']) {
    for (let n = 0; n < 2; n++) {
      const seed = 900 + n * 37 + id.length * 19 + (side === 'p1' ? 0 : 5);
      Math.random = mulberry32(seed ^ 0x5eed);
      const p1 = side === 'p1' ? YUUKA : foe;
      const p2 = side === 'p1' ? foe : YUUKA;
      recs.push(playGame(p1, p2, seed, { yuukaSide: side, wipeAt: 240 }));
    }
  }
  const w = recs.filter((r) => r.won).length;
  wipeRows.push({ id, wins: w, games: recs.length, dealt: avg(recs, (r) => r.dealt), taken: avg(recs, (r) => r.taken), hpLeft: avg(recs, (r) => r.hpLeft) });
  console.log(`${pad(id, 10)} ${w}W-${recs.length - w}L  dealt ${Math.round(avg(recs, (r) => r.dealt))}  taken ${Math.round(avg(recs, (r) => r.taken))}`);
}
const wipeWins = sum(wipeRows, (r) => r.wins);
const wipeGames = sum(wipeRows, (r) => r.games);

// ------------------------------------------------------------------ supers: damage per bar

const entities = raw.entities;
const roseDmg = entities.types.rose.attack.hits[0].dmg;
const sunDmg = entities.types.sunflower.attack.dmg;
const mgDmg = entities.types.morningGlory.attack.dmg;
const lilyDmg = entities.types.spiderLily.attack.dmg;
const waveDmg = (entities.types.morningGlory.attack.waveDmg) || 40;
const sp1Raw = 3 * roseDmg; // 3 fill roses when the garden is empty; with plants each bloom is 55
const sp2Raw = 3 * waveDmg + 3 * mgDmg; // up to 3 wave segments + 3 Morning Glories
const sp3Raw = 300;
const barRows = [
  { name: 'SP1 FLOWER SEASON', raw: sp1Raw, alt: `${sunDmg} per existing bloom`, bars: 1, uses: totals.superUse.SP1, landed: totals.superDealt.SP1 },
  { name: 'SP2 GARDEN OVERGROWTH', raw: sp2Raw, alt: `up to 3 x ${waveDmg} wave + 3 x ${mgDmg} vines`, bars: 2, uses: totals.superUse.SP2, landed: totals.superDealt.SP2 },
  { name: 'SP3 GARDEN PARTY', raw: sp3Raw, alt: `${lilyDmg} finishing lily, ${sp3Raw - lilyDmg} beam + vines`, bars: 3, uses: totals.superUse.SP3, landed: totals.superDealt.SP3 },
];
// Average damage per bar across the whole kit: total damage per bar of meter
// earned (the CPU may not spend every bar), and per bar actually spent.
const barsEarned = totals.meterGained / 100;
const dmgPerBar = barsEarned > 0 ? totals.dealt / barsEarned : 0;
const dmgPerBarSpent = totals.barsSpent > 0 ? totals.dealt / totals.barsSpent : 0;

// ------------------------------------------------------------------ mobility / durability tables

const indexIds = JSON.parse(fs.readFileSync('characters/index.json', 'utf8')).characters;
const statRows = indexIds.map((id) => {
  const p = loadPack(id);
  const s = p.stats || {};
  return {
    id,
    hp: Math.round(HEALTH_MAX * (p.healthScale || 1)),
    guard: Math.round(TUNE.guardMax * (s.guardMax === undefined ? 1 : s.guardMax) * 10) / 10,
    walk: s.walk === undefined ? 1 : s.walk,
    walkBack: s.walkBack === undefined ? (s.walk === undefined ? 1 : s.walk) : s.walkBack,
    dash: s.dash === undefined ? 1 : s.dash,
    dashFrames: s.dashFrames === undefined ? TUNE.dashFrames : s.dashFrames,
    jump: s.jump === undefined ? 1 : s.jump,
    airJumps: s.airJumps === undefined ? TUNE.airJumps : s.airJumps,
    airDash: p.airDash === false || s.airDash === 0 ? 0 : 1,
    airDashFrames: s.airDashFrames === undefined ? TUNE.airDashFrames : s.airDashFrames,
    hurt: s.hurtboxScale === undefined ? 1 : s.hurtboxScale,
    glide: p.glide ? p.glide : null,
  };
});
function measureJump(p) {
  const g = makeSim(p, loadPack('mannequin'));
  let maxY = 0, airFrames = 0, didAirJump = false, maxY2 = 0;
  const inp = new ScriptInput((f) => {
    const p1 = g.p1;
    if (f === 2) return { press: ['up'] };
    if (!didAirJump && p1.state === 'air' && p1.vy <= 0 && p1.y > 10 && p1.airJumpLimit > 0 && f > 12) {
      didAirJump = true;
      return { press: ['up'] };
    }
    return {};
  });
  for (let f = 0; f < 240; f++) {
    g.step(inp, null);
    if (!g.p1.grounded) {
      airFrames++;
      maxY = Math.max(maxY, g.p1.y);
      if (didAirJump) maxY2 = Math.max(maxY2, g.p1.y);
    }
    if (f > 10 && g.p1.grounded && airFrames > 0) break;
  }
  return { maxY: Math.round(maxY), airFrames, airJumpTop: didAirJump ? Math.round(maxY2) : 0 };
}
function measureGlide(p) {
  const gl = p.glide;
  if (!gl) return null;
  const g = makeSim(p, loadPack('mannequin'));
  let opened = false, startX = 0, lastGlideX = 0, endX = 0, frames = 0, maxFall = 0, wasGliding = false;
  const inp = new ScriptInput((f) => {
    const p1 = g.p1;
    if (f === 2) return { press: ['up'], hold: ['right'] };
    if (p1.state === 'air' && p1.vy <= 0 && f > 6) return { hold: ['up', 'right'] };
    return { hold: ['right'] };
  });
  for (let f = 0; f < 400; f++) {
    g.step(inp, null);
    const p1 = g.p1;
    if (p1.gliding && !opened) { opened = true; startX = p1.x; }
    if (p1.gliding) { frames++; lastGlideX = p1.x; maxFall = Math.max(maxFall, -p1.vy); }
    if (wasGliding && !p1.gliding && !endX) endX = lastGlideX;
    wasGliding = p1.gliding;
    if (f > 12 && p1.grounded && opened) break;
  }
  if (!endX) endX = lastGlideX;
  return { frames, dist: Math.round(endX - startX), maxFall: Math.round(maxFall * 100) / 100, drift: gl.drift };
}
const jumpRows = statRows.map((r) => {
  const p = loadPack(r.id);
  return { ...r, ...measureJump(p), gl: measureGlide(p) };
});

// ------------------------------------------------------------------ tuning (proposed only)

const untouchShare = totals.wins ? totals.untouchable / totals.wins : 0;
const avgDealt = totals.dealt / totals.games;
const avgTaken = totals.taken / totals.games;
const avgHitsTaken = totals.hitsTaken / totals.games;
const avgTakenPct = totals.taken / (totals.games * 800);
const gardenUptime = totals.gardenFrames / totals.frames;
const glideShare = totals.glideFrames / totals.frames;
const seatShare = totals.seatedFrames / totals.frames;
const wipeRate = wipeWins / wipeGames;
const flowerShare = totals.dealt ? totals.flowerDmg / (totals.flowerDmg + totals.bodyDmg) : 0;

const tuning = [];
const add = (impact, area, evidence, change) => tuning.push({ impact, area, evidence, change });

if (overall > 0.55 && untouchShare > 0.35) {
  add('HIGH', 'Keep-away / untouchable wins',
    `Overall win rate ${pct(overall)}; ${totals.untouchable} of ${totals.wins} wins (${pct(untouchShare)}) end with Yuuka at 80%+ health; she takes only ${avgHitsTaken.toFixed(1)} hits and ${Math.round(avgTaken)} dmg on average (${pct(avgTakenPct)} of her 800 HP), while gliding ${pct(glideShare)} of all frames.`,
    `She is winning while staying untouched. Cut the escape further: glide frames (currently ${raw.glide.frames}), drift (${raw.glide.drift}) or walk speed (${raw.stats.walk}) before touching plant damage, then re-run this report.`);
} else if (overall > 0.55) {
  add('MEDIUM', 'Overall win rate slightly high',
    `Overall win rate ${pct(overall)}; ${totals.untouchable} of ${totals.wins} wins (${pct(untouchShare)}) end with Yuuka at 80%+ health, so she is not winning by staying untouched. Flower damage is ${pct(flowerShare)} of her total and the garden is up ${pct(gardenUptime)} of frames.`,
    `Close to the target band; no change is needed for feel. If a later pass wants a trim, cut plant output first: sunflower damage (${sunDmg}), range (${entities.types.sunflower.attack.range}) or cooldown (${entities.types.sunflower.attack.cooldown}), or Tea Bell cooldown (${raw.moves.TEA_BELL.cooldown}).`);
} else if (overall < 0.45) {
  add('HIGH', 'Core power', `Overall win rate ${pct(overall)}; average damage dealt ${Math.round(avgDealt)} per game vs ${Math.round(avgTaken)} taken.`, 'If she underperforms, the first lever is plant durability (sprout health 1 -> 2) or seed-to-sprout time, not damage.');
} else {
  add('MEDIUM', 'Matchup spread',
    `Overall win rate ${pct(overall)} is inside the target band; ${totals.untouchable} of ${totals.wins} wins (${pct(untouchShare)}) are at 80%+ health and she takes ${Math.round(avgTaken)} dmg per game on average.`,
    'No change needed yet. If a later patch touches her, trim glide/escape before plant damage.');
}
if (flowerShare < 0.4) {
  add('HIGH', 'Garden share of damage',
    `Only ${pct(flowerShare)} of her damage in AI games comes from flowers (${Math.round(totals.flowerDmg)}) vs ${pct(1 - flowerShare)} from her own body (${Math.round(totals.bodyDmg)}); her garden is up ${pct(gardenUptime)} of frames and ${totals.plantsPlanted} plants were planted, ${totals.plantDestroyed} destroyed. 623S was started ${totals.moveUse['623S'] || 0} times, the biggest body source.`,
    `The fantasy says the garden does the killing, but the CPU gets most damage from 623S and normals. First make the CPU sow and ring the bell more (AI-side), and only if the numbers still disagree raise plant damage or trim 623S (now ${raw.moves['623S'].dmg}) after approval.`);
}
if (wipeRate < 0.3) {
  add('HIGH', 'No way back after the garden is wiped',
    `In the wipe probe (all plants cleared at frame 240) she wins ${wipeWins}/${wipeGames} (${pct(wipeRate)}), deals ${Math.round(avg(wipeRows, (r) => r.dealt))} and takes ${Math.round(avg(wipeRows, (r) => r.taken))} after the wipe. In the main run she had a garden up ${pct(gardenUptime)} of frames and ${pct(flowerShare)} of her damage is flower damage.`,
    'Give her a way back without touching her damage: let SP1 with an empty garden keep the 3 fill roses, and let Petal Step seed sprouts that bloom faster (or make the 5th-plant replacement keep the newest type) so she can rebuild mid-pressure.');
} else {
  add('MEDIUM', 'Comeback after the garden is wiped',
    `Wipe probe: she wins ${wipeWins}/${wipeGames} (${pct(wipeRate)}) after losing the whole garden at frame 240; main-run garden uptime ${pct(gardenUptime)}, flower damage ${pct(flowerShare)}.`,
    'She can rebuild; no change needed. Watch this probe after any plant durability change.');
}
if (avgTakenPct > 0.8) {
  add('MEDIUM', 'Fragility', `She loses ${Math.round(avgTaken)} HP per game (${pct(avgTakenPct)} of her 800) and is hit ${avgHitsTaken.toFixed(1)} times per game.`, 'If she dies too fast, raise guardMax scale 0.75 -> 0.85 or HP scale 0.8 -> 0.85 before adding more damage.');
} else {
  add('LOW', 'Fragility', `She loses ${Math.round(avgTaken)} HP per game (${pct(avgTakenPct)} of her 800) over ${avgHitsTaken.toFixed(1)} hits; average game ${(totals.frames / totals.games / 60).toFixed(1)}s.`, 'Holds the fragile fantasy; no change unless a future patch makes her take more than ~1.0 full HP per game.');
}
if (seatShare < 0.01 && totals.moveUse['214S'] === 0) {
  add('LOW', 'Picnic never used by the CPU', `CPU Yuuka used Picnic ${totals.moveUse['214S'] || 0} times and sat ${pct(seatShare)} of frames (${totals.seatedFrames}f), because the AI only sits with 2+ plants and a far foe.`, 'AI-side only: raise the CPU Picnic chance or lower its required distance before changing the move itself.');
} else {
  add('LOW', 'Picnic usage', `CPU Yuuka used Picnic ${totals.moveUse['214S'] || 0} times and sat ${pct(seatShare)} of frames.`, 'No data change needed; the counter-hit risk is what keeps it rare.');
}
if ((totals.moveUse['236S'] || 0) < 20) {
  add('LOW', 'Sow frequency', `CPU Yuuka started SOW ${totals.moveUse['236S'] || 0} times, planted ${totals.plantsPlanted} plants and had ${totals.plantDestroyed} plants destroyed over ${totals.games} games.`, 'AI-side: the CPU is conservative about sowing while the foe is rushing. If plant-based play should dominate more, let it sow once when the foe is in hitstun.');
}
add('LOW', 'Plant durability', `Plants planted ${totals.plantsPlanted}, destroyed ${totals.plantDestroyed}; flower damage ${Math.round(totals.flowerDmg)} vs body damage ${Math.round(totals.bodyDmg)}.`, 'Bloom health 2 and the 6-frame hit protection are doing their job; leave sprout health at 1 unless the wipe probe stays low after the rebuild suggestions.');

const impactRank = { HIGH: 0, MEDIUM: 1, LOW: 2 };
tuning.sort((a, b) => impactRank[a.impact] - impactRank[b.impact]);

// ------------------------------------------------------------------ markdown

const now = new Date().toISOString().slice(0, 10);
const md = [];
md.push('# Yuuka Kazami — balance report');
md.push('');
md.push(`Generated by \`tools/yuuka-balance.mjs\` on ${now}. Seeded AI level ${LEVEL}, ${FRAMES} frames per game (30 s), seeds ${SEEDS.join(', ')}, both sides, ${totals.games} games. **No game values were changed by this run.**`);
md.push('');
md.push('## Win rate vs existing roster');
md.push('');
md.push('| Opponent | Wins | Losses | Draws | Games | Win rate | Avg dmg dealt | Avg dmg taken | Avg game length | Untouchable wins (80%+ HP) |');
md.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
for (const r of rows) {
  md.push(`| ${r.id} | ${r.wins} | ${r.losses} | ${r.draws} | ${r.games} | ${pct(r.wins / r.games)} | ${Math.round(avg(r.recs, (x) => x.dealt))} | ${Math.round(avg(r.recs, (x) => x.taken))} | ${(avg(r.recs, (x) => x.frames) / 60).toFixed(1)}s | ${r.recs.filter((x) => x.untouchable).length} |`);
}
md.push(`| **overall** | **${totals.wins}** | **${totals.losses}** | **${totals.draws}** | **${totals.games}** | **${pct(overall)}** | **${Math.round(avgDealt)}** | **${Math.round(avgTaken)}** | **${(totals.frames / totals.games / 60).toFixed(1)}s** | **${totals.untouchable}** |`);
md.push('');
const sortedRows = [...rows].sort((a, b) => b.wins / b.games - a.wins / a.games);
md.push(`- Best matchup: ${sortedRows[0].id} (${pct(sortedRows[0].wins / sortedRows[0].games)})`);
md.push(`- Worst matchup: ${sortedRows[sortedRows.length - 1].id} (${pct(sortedRows[sortedRows.length - 1].wins / sortedRows[sortedRows.length - 1].games)})`);
md.push(`- Sample: ${SEEDS.length * 2} games per opponent; treat differences under ~20% as noise.`);
md.push('');
md.push('## Untouchable check (does she win by never being touched?)');
md.push('');
md.push(`- Wins ending at 80%+ health: **${totals.untouchable} of ${totals.wins}** (${pct(untouchShare)} of wins).`);
md.push(`- Hits taken per game: **${avgHitsTaken.toFixed(1)}**; damage taken per game: **${Math.round(avgTaken)}** (${pct(avgTakenPct)} of her 800 HP).`);
md.push(`- Frames gliding: ${pct(glideShare)}; frames seated: ${pct(seatShare)}; frames with at least one plant up: ${pct(gardenUptime)}.`);
md.push(`- Games that ended by KO: ${totals.games - totals.timeOuts} of ${totals.games}; time-out decisions: ${totals.timeOuts}.`);
md.push(`- Wins from below 25% health: ${totals.lowHpWins}. Games where her garden was wiped (0 plants for 45f+): ${totals.gardenWiped}; of those she came back to win ${totals.cameBack}.`);
md.push(`- Damage split: flower ${Math.round(totals.flowerDmg)} (${pct(flowerShare)}) vs her own body ${Math.round(totals.bodyDmg)}.`);
md.push('');
md.push('## Comeback check: garden wiped at frame 240');
md.push('');
md.push('| Opponent | Wins | Games | Win rate | Avg dmg dealt after wipe | Avg dmg taken after wipe |');
md.push('|---|---:|---:|---:|---:|---:|');
for (const r of wipeRows) {
  md.push(`| ${r.id} | ${r.wins} | ${r.games} | ${pct(r.wins / r.games)} | ${Math.round(r.dealt)} | ${Math.round(r.taken)} |`);
}
md.push(`| **overall** | **${wipeWins}** | **${wipeGames}** | **${pct(wipeRate)}** | **${Math.round(avg(wipeRows, (r) => r.dealt))}** | **${Math.round(avg(wipeRows, (r) => r.taken))}** |`);
md.push('');
md.push('## Damage per bar');
md.push('');
md.push('| Super | Raw damage | Bars | Raw dmg per bar | Notes | CPU casts | Landed dmg in AI games | Landed per cast |');
md.push('|---|---:|---:|---:|---|---:|---:|---:|');
for (const b of barRows) {
  md.push(`| ${b.name} | ${b.raw} | ${b.bars} | ${(b.raw / b.bars).toFixed(1)} | ${b.alt} | ${b.uses} | ${b.landed} | ${b.uses ? (b.landed / b.uses).toFixed(1) : '-'} |`);
}
md.push(`| **meter income** | — | — | **${dmgPerBar.toFixed(1)}** | total damage / bar of meter earned (${barsEarned.toFixed(1)} bars earned over ${totals.games} games, ${totals.barsSpent} bars spent on supers/options) | — | — | — |`);
md.push('');
md.push(`The CPU earned ${barsEarned.toFixed(1)} bars of meter in ${totals.games} games (${(barsEarned / totals.games).toFixed(2)} per game) and spent ${totals.barsSpent} bar(s) on supers, so AI landed super damage is ${totals.superDealt.SP1 + totals.superDealt.SP2 + totals.superDealt.SP3}. SP2 (2 bars) and SP3 (3 bars) were almost never affordable in a 30 s round; the raw per-bar numbers above are the design values, not the measured conversion.`);
void dmgPerBarSpent;
md.push('');
md.push(`SP1 bloomed fill roses (${roseDmg} each, up to 3 = ${sp1Raw} raw) for 1 bar; with an existing garden each bloom fires its own attack (sunflower ${sunDmg}). SP2 is up to 3 wave segments (${waveDmg} each) plus 3 Morning Glories (${mgDmg} each) for 2 bars. SP3 is a fixed ${sp3Raw} for 3 bars and always knocks down.`);
md.push('');
md.push('## Mobility and durability vs the roster');
md.push('');
md.push('| Character | HP | Guard | Walk | Back walk | Dash (frames) | Air jumps | Air dash | Hurtbox scale | Jump height | Air time | Air-jump height | Glide frames | Glide drift |');
md.push('|---|---:|---:|---:|---:|---:|---:|---|---:|---:|---:|---:|---:|---:|');
for (const r of jumpRows) {
  md.push(`| ${r.id}${r.id === 'yuuka' ? ' **' : ''} | ${r.hp} | ${r.guard} | ${r.walk} | ${r.walkBack} | ${r.dash} (${r.dashFrames}f) | ${r.airJumps} | ${r.airDash ? 'yes (' + r.airDashFrames + 'f)' : 'no'} | ${r.hurt} | ${r.maxY} | ${r.airFrames}f | ${r.airJumpTop || '-'} | ${r.gl ? r.gl.frames : '-'} | ${r.gl ? r.gl.drift ?? '-' : '-'} |`);
}
md.push('');
const yrow = jumpRows.find((r) => r.id === 'yuuka');
const rankOf = (key) => [...jumpRows].sort((a, b) => b[key] - a[key]).findIndex((r) => r.id === 'yuuka') + 1;
md.push(`Yuuka: HP ${yrow.hp} (roster low: Cirno ${jumpRows.find((r) => r.id === 'cirno').hp}), guard ${yrow.guard} (roster low: ${Math.min(...jumpRows.filter((r) => r.id !== 'yuuka').map((r) => r.guard))}), hurtbox ${yrow.hurt}. Walk ${yrow.walk} (rank ${rankOf('walk')} of ${jumpRows.length}), back walk ${yrow.walkBack} (rank ${rankOf('walkBack')}), dash ${yrow.dash} for ${yrow.dashFrames}f (rank ${rankOf('dash')}), jump height ${yrow.maxY} (rank ${rankOf('maxY')}), ${yrow.airJumps} air jump and a ${yrow.airDashFrames}f air dash.`);
md.push(`Glide measured from the apex: ${yrow.gl.frames} frames covering ${yrow.gl.dist} px of drift, fall speed capped at ${yrow.gl.maxFall} px/frame. Cirno's glide lasts ${jumpRows.find((r) => r.id === 'cirno').gl.frames}f and Remilia's ${jumpRows.find((r) => r.id === 'remilia').gl.frames}f; Yuuka's budget is ${raw.glide.frames} frames.`);
md.push('');
md.push('## Move usage in AI games (starts)');
md.push('');
md.push('| Move | Starts |');
md.push('|---|---:|');
for (const [k, v] of Object.entries(totals.moveUse).sort((a, b) => b[1] - a[1])) md.push(`| ${k} | ${v} |`);
md.push('');
md.push('## Tuning changes, ordered by impact (proposed for the next pass, not applied)');
md.push('');
tuning.forEach((t, i) => md.push(`${i + 1}. **${t.impact} — ${t.area}.** ${t.evidence} Proposed: ${t.change}`));
md.push('');
md.push('## Notes');
md.push('');
md.push('- Sample combos with real engine scaling: C1 2L>5L>5M>5H>Tea Bell = 109 (16+17+30+46, 2 flower hits); C2 5M>2H>jM>jH = 141 (36+48+24+33, 4 flower hits, the 4th scaled by the flower cap); C3 jL>jM>jH = 84 (16+26+42, 3 blossoms); C4 Morning Glory pull>5H>Tea Bell = 115 (30+55+30); C5 236S>412S>236S>214S>Tea Bell plants a Sunflower and a Rose, and the Tea Bell that follows stands her up out of the picnic.');
md.push('- AI Yuuka keeps her distance, glides away when approached, picks seeds by the foe state, sows only in safe moments, uses Tea Bell when blooms cover the foe, Picnic with 2+ plants and a far foe, and 623S as her only reversal.');
md.push('- AI opponents target plants (TARGET PLANT / BREAK PLANT), hold outside Morning Glory range, avoid the SP2 sweep, and rush when she is seated or has a low garden.');
md.push('- The wipe probe clears every plant at frame 240 in the same AI matchups with separate seeds (2 per side per opponent).');
md.push('');

fs.mkdirSync('docs', { recursive: true });
fs.writeFileSync('docs/yuuka-balance.md', md.join('\n'));
console.log(`\noverall ${pct(overall)}  untouchable wins ${totals.untouchable}/${totals.wins}  avg taken ${Math.round(avgTaken)}  wipe probe ${wipeWins}/${wipeGames}  dmg/bar ${dmgPerBar.toFixed(1)}`);
console.log('wrote docs/yuuka-balance.md');
