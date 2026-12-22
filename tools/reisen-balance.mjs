// Seeded AI round robin for Reisen against every existing character, plus the
// roster stats table and the move table (ammo cost, advantage, cancels).
// Writes docs/reisen-balance.md and docs/reisen-moves.md. It does not change
// any game values.
//
//   node tools/reisen-balance.mjs

import fs from 'node:fs';
import { makeSim, loadPack } from './headless.mjs';
import { AIInput } from '../src/ai.js';
import { TUNE, HEALTH_MAX } from '../src/config.js';
import { mulberry32 } from '../src/util.js';
import { trace } from '../src/debug.js';

const REISEN = loadPack('reisen');
const raw = JSON.parse(fs.readFileSync('characters/touhou/reisen/character.json', 'utf8'));
const INDEX = JSON.parse(fs.readFileSync('characters/index.json', 'utf8')).characters;
const ROSTER = INDEX.filter((id) => id !== 'reisen');
const SEEDS = [101, 211, 307, 401];
const FRAMES = 1800;
const LEVEL = 2;

const pad = (s, n) => String(s).padEnd(n);
const padl = (s, n) => String(s).padStart(n);
const pct = (x) => `${Math.round(x * 100)}%`;
const f1 = (x) => Number(x).toFixed(1);

// ------------------------------------------------------------------ one game

function playGame(p1Pack, p2Pack, seed, opts = {}) {
  const g = makeSim(p1Pack, p2Pack, { seed });
  const a1 = new AIInput(g, g.p1, g.p2, LEVEL);
  const a2 = new AIInput(g, g.p2, g.p1, LEVEL);
  const aiMe = opts.side === 'p2' ? a2 : a1;
  const me = opts.side === 'p2' ? g.p2 : g.p1;
  const other = opts.side === 'p2' ? g.p1 : g.p2;
  const rec = {
    frames: 0, dealt: 0, taken: 0, hpLeft: 0, maxHp: 0, timedOut: false, ended: false,
    shots: 0, spent: 0, dryFrames: 0, reloadFrames: 0, dryClicks: 0, jams: 0, perfects: 0,
    partials: 0, capBlocks: 0, perfects: 0, jams: 0, inserts: 0, dryCancels: 0, decoyStarts: 0, decoysLive: 0, gazeStarts: 0, gazeHits: 0,
    barsSpent: 0, meterGained: 0, superUse: {}, superDmg: {}, moves: {}, aiNotes: 0, aiLines: [],
  };
  let prevMeter = me.meter;
  let prevMove = null;
  let prevShots = 0;
  let prevSpent = 0;
  const tracer = { perfect: 0, jam: 0, insert: 0, dryCancel: 0, partial: 0, cap: 0 };
  const prevSink = trace.sink;
  trace.sink = (k, t) => {
    if (k !== 'AMMO') return;
    const s = String(t);
    if (s.startsWith('PARTIAL BURST')) tracer.partial++;
    else if (s.startsWith('CAP ')) tracer.cap++;
    else if (s.startsWith('PERFECT RELOAD')) tracer.perfect++;
    else if (s.startsWith('RELOAD JAM')) tracer.jam++;
    else if (s.startsWith('RELOAD INSERT')) tracer.insert++;
    else if (s.startsWith('DRY CANCEL INTO RELOAD')) tracer.dryCancel++;
  };
  for (let i = 0; i < FRAMES && !g.ended; i++) {
    a1.update();
    a2.update();
    g.step(a1, a2);
    rec.frames++;
    if (me.meter < prevMeter - 50) rec.barsSpent += (prevMeter - me.meter) / 100;
    if (me.meter > prevMeter) rec.meterGained += me.meter - prevMeter;
    prevMeter = me.meter;
    const mid = me.move && me.move.id;
    if (mid && mid !== prevMove) {
      const base = mid.split('@')[0];
      rec.moves[base] = (rec.moves[base] || 0) + 1;
      if (base.startsWith('SP')) rec.superUse[base.slice(0, 3)] = (rec.superUse[base.slice(0, 3)] || 0) + 1;
      if (base === 'DRY_CLICK') rec.dryClicks++;
      if (base === '214S') rec.decoyStarts++;
      if (base === '421S') rec.gazeStarts++;
    }
    prevMove = mid;
    if (me.ammo) {
      if (me.ammo.shotsFired > prevShots) rec.shots += me.ammo.shotsFired - prevShots;
      prevShots = me.ammo.shotsFired;
      if (me.ammo.spent > prevSpent) rec.spent += me.ammo.spent - prevSpent;
      prevSpent = me.ammo.spent;
      if (me.ammo.count === 0) rec.dryFrames++;
      if (me.state === 'attack' && me.move && me.move.reload) rec.reloadFrames++;
    }
    if (g.decoys && g.decoys.some((d) => !d.dead && d.owner === me)) rec.decoysLive++;
  }
  trace.sink = prevSink;
  rec.perfects = tracer.perfect;
  rec.jams = tracer.jam;
  rec.inserts = tracer.insert;
  rec.dryCancels = tracer.dryCancel;
  rec.partials = tracer.partial;
  rec.capBlocks = tracer.cap;
  rec.aiNotes = Array.isArray(aiMe.decisions) ? aiMe.decisions.length : 0;
  if (Array.isArray(aiMe.decisions) && !opts.noLines) {
    rec.aiLines = aiMe.decisions.slice(0, 400).map((d) => (typeof d === 'string' ? d : d.text || d.note || JSON.stringify(d)));
  }
  for (const h of g.hits) {
    const base = String(h.move || 'echo').split('@')[0];
    if (h.side === me.side) {
      rec.moves['hit:' + base] = (rec.moves['hit:' + base] || 0) + 1;
      if (base.startsWith('SP')) rec.superDmg[base.slice(0, 3)] = (rec.superDmg[base.slice(0, 3)] || 0) + h.dmg;
      if (base === '421S') rec.gazeHits++;
    }
  }
  rec.ended = !!g.ko;
  rec.timedOut = !g.ko;
  const won = g.ko ? g.ko.winner === me : g.mode === 'result' ? g.winner === me : me.health > other.health;
  const drew = !won && me.health === other.health;
  rec.won = won;
  rec.drew = drew;
  rec.dealt = other.maxHealth - other.health;
  rec.taken = me.maxHealth - me.health;
  rec.hpLeft = me.health;
  rec.maxHp = me.maxHealth;
  return rec;
}

// ------------------------------------------------------------------ round robin

const rows = [];
const all = [];
for (const id of ROSTER) {
  const foe = loadPack(id);
  const row = { id, wins: 0, losses: 0, draws: 0, games: 0, recs: [] };
  for (const side of ['p1', 'p2']) {
    for (const seedBase of SEEDS) {
      const seed = seedBase + id.length * 31 + (side === 'p1' ? 0 : 7) * 13;
      Math.random = mulberry32(seed ^ 0x5eed);
      const p1 = side === 'p1' ? REISEN : foe;
      const p2 = side === 'p1' ? foe : REISEN;
      const rec = playGame(p1, p2, seed, { side });
      row.recs.push(rec);
      all.push(rec);
      row.games++;
      if (rec.won) row.wins++;
      else if (rec.drew) row.draws++;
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
  hpLeft: sum(all, (r) => r.hpLeft),
  timeOuts: sum(all, (r) => (r.timedOut ? 1 : 0)),
  shots: sum(all, (r) => r.shots),
  spent: sum(all, (r) => r.spent),
  dryFrames: sum(all, (r) => r.dryFrames),
  reloadFrames: sum(all, (r) => r.reloadFrames),
  dryClicks: sum(all, (r) => r.dryClicks),
  jams: sum(all, (r) => r.jams),
  perfects: sum(all, (r) => r.perfects),
  partials: sum(all, (r) => r.partials),
  capBlocks: sum(all, (r) => r.capBlocks),
  decoyStarts: sum(all, (r) => r.decoyStarts),
  gazeStarts: sum(all, (r) => r.gazeStarts),
  gazeHits: sum(all, (r) => r.gazeHits),
  barsSpent: sum(all, (r) => r.barsSpent),
  meterGained: sum(all, (r) => r.meterGained),
  aiNotes: sum(all, (r) => r.aiNotes),
  moves: {},
  superUse: {},
  superDmg: {},
};
for (const r of all) {
  for (const [k, v] of Object.entries(r.moves)) totals.moves[k] = (totals.moves[k] || 0) + v;
  for (const [k, v] of Object.entries(r.superUse)) totals.superUse[k] = (totals.superUse[k] || 0) + v;
  for (const [k, v] of Object.entries(r.superDmg)) totals.superDmg[k] = (totals.superDmg[k] || 0) + v;
}
const overall = totals.wins / totals.games;
const avgLen = totals.frames / totals.games / 60;
const avgDealt = totals.dealt / totals.games;
const avgTaken = totals.taken / totals.games;
const barsEarned = totals.meterGained / 100;
const dmgPerBar = barsEarned > 0 ? totals.dealt / barsEarned : 0;
const totalFrames = Math.max(1, totals.frames);
const dryShare = totals.dryFrames / totalFrames;
const reloadShare = totals.reloadFrames / totalFrames;
const aiSamples = [];
for (const r of all) for (const l of r.aiLines || []) if (aiSamples.length < 14 && !aiSamples.includes(l)) aiSamples.push(l);

// ------------------------------------------------------------------ stats table

const dashOf = (s) => (s.dash === undefined ? 1 : s.dash);
const dashFramesOf = (s) => (s.dashFrames === undefined ? TUNE.dashFrames : s.dashFrames);
const backFramesOf = (s) => (s.backdashFrames === undefined ? dashFramesOf(s) : s.backdashFrames);
const backSpeedOf = (s) => (s.backdashSpeed === undefined ? 0.78 * dashOf(s) : s.backdashSpeed);
const dashDist = (speed, frames) => speed * ((1 - Math.pow(TUNE.dashDecay, frames + 1)) / (1 - TUNE.dashDecay));
const statRows = INDEX.map((id) => {
  const p = loadPack(id);
  const s = p.stats || {};
  const mv = p.moves || {};
  const keys = ['5L', '5M', '5H', '2L', '2M', '2H', 'jL', 'jM', 'jH'];
  let meleeRaw = 0;
  let pureMelee = 0;
  let stSum = 0;
  let n = 0;
  for (const k of keys) {
    const m = mv[k];
    if (!m) continue;
    const d = Array.isArray(m.hits) && m.hits.length ? m.hits.reduce((a, h) => a + (h.dmg || 0), 0) : (m.dmg || 0);
    meleeRaw += d;
    if (!(m.ammoCost > 0)) pureMelee += d;
    stSum += m.startup || 0;
    n++;
  }
  const walkBackFactor = s.walkBack === undefined ? (s.walk === undefined ? 1 : s.walk) : s.walkBack;
  const walkBack = walkBackFactor * TUNE.walkBack;
  const dashSpeed = dashOf(s) * TUNE.dashSpeed;
  const backFrames = backFramesOf(s);
  const backSpeed = backSpeedOf(s) * TUNE.dashSpeed;
  const backDist = dashDist(backSpeed, backFrames);
  const inv = s.backdashInvuln ? `${s.backdashInvuln[0]}-${s.backdashInvuln[1]} (${s.backdashInvuln[1] - s.backdashInvuln[0] + 1}f)` : 'legacy';
  return {
    id,
    hp: Math.round(HEALTH_MAX * (p.healthScale || (s.healthScale === undefined ? 1 : s.healthScale))),
    walk: (s.walk === undefined ? 1 : s.walk) * TUNE.walkFwd,
    walkBack,
    dashSpeed,
    dashDist: dashDist(dashSpeed, dashFramesOf(s)),
    backSpeed,
    backFrames,
    backDist,
    inv,
    backTotal: walkBack + backDist,
    airJumps: s.airJumps === undefined ? (p.airJumps === undefined ? 1 : p.airJumps) : s.airJumps,
    airDash: p.airDash === false || s.airDash === 0 ? 'no' : 'yes',
    airGravityMul: s.airGravityMul === undefined ? 1 : s.airGravityMul,
    meterGain: p.meterGain === undefined ? 1 : p.meterGain,
    meleeRaw,
    pureMelee,
    meleeAvgSt: n ? stSum / n : 0,
  };
});
const byBack = [...statRows].sort((a, b) => b.backTotal - a.backTotal);
const byWalkBack = [...statRows].sort((a, b) => b.walkBack - a.walkBack);
const byMelee = [...statRows].sort((a, b) => a.meleeRaw - b.meleeRaw);
const byPure = [...statRows].sort((a, b) => a.pureMelee - b.pureMelee);
const rs = statRows.find((r) => r.id === 'reisen');

// ------------------------------------------------------------------ move table

const engineMoves = REISEN.moves || {};
// Melee advantage uses the validator rule (first hit): stun - (total - startup).
const advRow = (id) => {
  const m = engineMoves[id];
  if (!m) return ['', ''];
  const h = (m.hits || [])[0];
  if (!h || !h.dmg) return ['', ''];
  const f = (x) => (x >= 0 ? `+${x}` : `${x}`);
  const hit = h.knockdown ? 'KD' : f((h.hitstun || 0) - (m.total - m.startup));
  const blk = f((h.blockstun || 0) - (m.total - m.startup));
  return [hit, blk];
};
const MOVE_ROWS = [
  ['5L', 'PISTOL JAB', '0', null, null, null, 'gatling 5M/2M/5H/2H, special, super', 'Fast poke and combo starter; short reach.'],
  ['5M', 'PISTOL WHIP', '0', null, null, null, 'gatling 5H/2H, special, super', 'Small forward step, pushes the foe a little.'],
  ['5H', 'SHOULDER BASH', '0', null, null, null, 'gatling 2H, special, super, jump', 'Wide hit, big pushback, +0 on block.'],
  ['2L', 'LOW JAB', '0', null, null, null, 'gatling 5L/5M/2M/5H/2H, special, super', 'Low starter.'],
  ['2M', 'LOW SWEEP KICK', '0', null, null, null, 'gatling 5H/2H, special, super', 'Low poke.'],
  ['2H', 'SKY SHOT', '1', null, null, null, 'special, super, jump', 'Launcher (11/4/24, 50 dmg). Empty magazine: 34 dmg uppercut with a short launch.'],
  ['jL', 'AIR JAB', '0', null, null, null, 'gatling jM/jH, special, super', 'Fast air normal.'],
  ['jM', 'AIR KICK', '0', null, null, null, 'gatling jH, special, super', 'Air combo bridge.'],
  ['jH', 'AIR HEAVY', '0', null, null, null, 'special, super', 'Air ender.'],
  ['jS', 'AIR SHOT', '1', '26 (pierce 32.5)', '-11 (frame data)', '-19 (frame data)', 'super', '9/1/18. 45-degree shot down, speed 7.2, life 60. Empty: dry click with 14 landing lag.'],
  ['S', 'SNAP SHOT', '1', '36', '-1 pb', '-6 pb', 'cancel from 5L/5M, super', '9/1/16. Fast thin bullet: speed 7.5, life 90, hitstun 15, push 2.2. Bread-and-butter poke.'],
  ['236S', 'TRI-BURST', '3', '30 x3', '-12 pb (last)', '-17 pb (last)', 'super', '13/9/26. Three bullets low/mid/high 5f apart, speed 5.8, hitstun 14. Fires what remains when low.'],
  ['214S', 'ILLUSION DECOY', '0', '24 blast', 'n/a', 'n/a', 'super', '20/1/22, 120f cooldown after pop/expiry. Decoy walks 180f at 1.6 px/f, pops on contact or when hit (24 dmg, hitstun 12, +4 meter, blast radius 56). Neutral S detonates it (10f fuse).'],
  ['623S', 'BACKHOP SHOT', '1', '28', '-6 (validator)', '-17 (validator)', 'super', '7/4/22. Hop back 90 px, invulnerable frames 0-6, shot up-diagonal (speed 6.2). Empty: hop only, no shot.'],
  ['412S', 'RELOAD', '0', 'none', 'utility', 'utility', 'block cancel from frame 34 only', '44f, active window 22-31. Perfect: 32f + 2 lunatic rounds. Jam: +10f. Flash (cancel from connected normal): 30f, fills to 4. Vulnerable throughout.'],
  ['421S', 'LUNATIC GAZE', '0', '10 + status', 'n/a', 'n/a', 'super', '1 bar. 18/1/28. Instant beam 220 px long, held 12f. 10-frame red eye tell. On hit: DISORIENT 150f. Blockable and jumpable.'],
  ['VANISH', 'WAVELENGTH SLIP', '0', 'none', 'n/a', 'n/a', 'none', '1 bar, back + drive. Fades out and reforms behind the foe.'],
  ['BURST', 'LUNATIC SHOCKWAVE', '0', '52', null, null, 'none', '1 bar, drive in hitstun.'],
  ['SP1', 'MAGAZINE DUMP', 'all left (2+)', '40 x rounds', 'depends', 'depends', 'none', '1 bar, 7/18/30. Needs 2+ rounds. Fires every round left in a fan (speed 7, 3f apart), then refills to 6.'],
  ['SP2', 'PHANTOM SQUAD', '0', '3 clones x 3 shots x 30', 'n/a', 'n/a', 'none', '2 bars, 14/40/28. Decoy splits into 3 clones with staggered 3-shot volleys at different angles; clones do not block; a hit pops a clone. Refills to 6 at the end.'],
  ['SP3', 'LUNATIC RED EYES', '0', '300 total', 'cinematic', 'cinematic', 'none', '3 bars. Shot-timeline cinematic, 330f. Six hits: 40 x 5 + 100, knockdown on the last, refills to 6.'],
];
const moveLines = ['| Slot | Move | Ammo | Dmg | Hit adv | Block adv | Cancels | Purpose |', '|---|---|---:|---:|---:|---:|---|---|'];
for (const [id, name, ammo, dmg, hitA, blkA, cancels, purpose] of MOVE_ROWS) {
  const m = engineMoves[id];
  const [eh, eb] = advRow(id);
  const dmgCol = dmg === null ? String(Array.isArray(m && m.hits) && m.hits[0] ? m.hits[0].dmg : (m && m.dmg) || 0) : dmg;
  const hitCol = hitA === null ? eh : hitA;
  const blkCol = blkA === null ? eb : blkA;
  moveLines.push(`| ${id} | ${name} | ${ammo} | ${dmgCol} | ${hitCol} | ${blkCol} | ${cancels} | ${purpose} |`);
}

// ------------------------------------------------------------------ tuning (proposed only)

const tuning = [];
const add = (impact, area, evidence, change) => tuning.push({ impact, area, evidence, change });
const superShare = (totals.superDmg.SP1 + totals.superDmg.SP2 + totals.superDmg.SP3) / Math.max(1, totals.dealt);
const dryAll = totals.dryClicks + totals.jams;
if (overall < 0.45) {
  add('HIGH', 'Overall win rate low',
    `Overall win rate ${pct(overall)} (${totals.wins}W-${totals.losses}L-${totals.draws}D in ${totals.games} games); average damage dealt ${Math.round(avgDealt)} vs ${Math.round(avgTaken)} taken; ${dryShare > 0.1 ? `dry for ${pct(dryShare)} of frames` : `dry for ${pct(dryShare)} of frames`}.`,
    `First lever: the dry / reload tax (${totals.dryClicks} dry clicks and ${totals.jams} jams across ${totals.games} games; reload ${pct(reloadShare)} of frames). Try flash reload fill 4 -> 5 or reload 44 -> 40 frames before touching bullet damage. Re-run this report after one change.`);
} else if (overall > 0.55) {
  add('HIGH', 'Overall win rate high',
    `Overall win rate ${pct(overall)}; average damage dealt ${Math.round(avgDealt)} vs ${Math.round(avgTaken)} taken; supers are ${pct(superShare)} of her damage.`,
    'Trim bullet damage or reload speed first: SNAP 36 -> 32 or reload 44 -> 48 frames. Re-run after one change.');
} else {
  add('LOW', 'Overall win rate in band',
    `Overall win rate ${pct(overall)} sits in the 45-55% band; average damage dealt ${Math.round(avgDealt)} vs ${Math.round(avgTaken)} taken over ${avgLen.toFixed(1)} s games.`,
    'No change needed for the headline number. Work down the list for the specific levers.');
}
add('MEDIUM', 'Magazine pressure',
  `Dry frames ${pct(dryShare)} of all frames (${Math.round(totals.dryFrames / totals.games)} per game); reloading ${pct(reloadShare)} of frames (${Math.round(totals.reloadFrames / totals.games)} per game); ${totals.dryClicks} dry clicks, ${totals.jams} jams, ${totals.perfects} perfect reloads, ${totals.partials} partial bursts; cap blocked ${totals.capBlocks} shots.`,
  totals.jams > totals.perfects
    ? 'CPU jams more often than it perfects: widen the AI timing band before changing human-facing values (buffer is 3f, window is 10f).'
    : 'Reload economy looks healthy in AI hands; leave it alone until human play confirms.');
const lowFoes = rows.filter((r) => r.losses > r.wins).map((r) => `${r.id} (${r.wins}-${r.losses})`);
if (lowFoes.length) {
  add('MEDIUM', 'Losing matchups',
    `Losing records against: ${lowFoes.join(', ')}.`,
    'Check whether losses come before or after the opponent closes range. If they are range rushers, consider 5H pushback or 623S hop distance before bullet damage.');
}
const mvCount = (id) => totals.moves[id] || 0;
add('LOW', 'Move usage',
  `Starts: SNAP ${mvCount('SNAP')}, 236S ${mvCount('236S')}, 623S ${mvCount('623S')}, 214S ${mvCount('214S')}, 412S ${mvCount('412S')}, 421S ${mvCount('421S')}, SP1 ${mvCount('SP1')}, SP2 ${mvCount('SP2')}, SP3 ${mvCount('SP3')}.`,
  'If a tool is never started by the CPU, tune the AI weights (src/ai.js) first, not the move values.');

// ------------------------------------------------------------------ docs

const md = [];
md.push('# Reisen balance report');
md.push('');
md.push(`Generated by \`tools/reisen-balance.mjs\`. Seeded AI round robin, ${all.length} games (${ROSTER.length} foes x 2 sides x ${SEEDS.length} seeds), AI level ${LEVEL}, ${FRAMES / 60}s round cap. No game values were changed.`);
md.push('');
md.push('## Headline');
md.push('');
md.push(`- Overall: **${totals.wins}W-${totals.losses}L-${totals.draws}D (${pct(overall)})** over ${totals.games} games.`);
md.push(`- Average damage per game: **${Math.round(avgDealt)}** dealt vs **${Math.round(avgTaken)}** taken (HP ${rs.hp}).`);
md.push(`- Average round length: ${avgLen.toFixed(1)} s; time-outs: ${totals.timeOuts} of ${totals.games} (${pct(totals.timeOuts / totals.games)}).`);
md.push(`- Average shots fired per round: **${f1(totals.shots / totals.games)}** (${totals.shots} total, ${f1(totals.spent / totals.games)} rounds spent per game).`);
md.push(`- Time spent dry: **${pct(dryShare)}** of frames (${f1(totals.dryFrames / totals.games / 60)} s per game). Time reloading: **${pct(reloadShare)}** of frames (${f1(totals.reloadFrames / totals.games / 60)} s per game).`);
md.push(`- Damage per bar earned: **${f1(dmgPerBar)}** (${Math.round(totals.dealt)} damage over ${f1(barsEarned)} bars earned; bars spent ${f1(totals.barsSpent)}).`);
md.push(`- Reload results: ${totals.perfects} perfect, ${totals.jams} jams, ${totals.dryClicks} dry clicks, ${totals.partials} partial bursts, ${totals.capBlocks} shots blocked by the 3-projectile cap.`);
md.push(`- Decoy starts: ${totals.decoyStarts} (live ${pct(totals.games ? all.reduce((n, r) => n + (r.decoysLive || 0), 0) / totalFrames : 0)} of frames). Gaze starts: ${totals.gazeStarts}, gaze hits: ${totals.gazeHits}.`);
md.push(`- AI decision notes logged: ${totals.aiNotes}.`);
md.push('');
md.push('## Win rate against each character');
md.push('');
md.push('| Foe | W-L-D | Win % | Avg dealt | Avg taken | Avg HP left | Time-outs | Avg length | Shots/game | Dry frames | Reload frames |');
md.push('|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
for (const r of rows) {
  md.push(`| ${r.id} | ${r.wins}-${r.losses}-${r.draws} | ${pct(r.wins / r.games)} | ${Math.round(avg(r.recs, (x) => x.dealt))} | ${Math.round(avg(r.recs, (x) => x.taken))} | ${Math.round(avg(r.recs, (x) => x.hpLeft))} | ${r.recs.filter((x) => x.timedOut).length} | ${f1(avg(r.recs, (x) => x.frames) / 60)} s | ${f1(avg(r.recs, (x) => x.shots))} | ${Math.round(avg(r.recs, (x) => x.dryFrames))} | ${Math.round(avg(r.recs, (x) => x.reloadFrames))} |`);
}
md.push('');
md.push('## Supers');
md.push('');
md.push('| Super | Starts | Damage landed |');
md.push('|---|---:|---:|');
for (const k of ['SP1', 'SP2', 'SP3']) md.push(`| ${k} | ${totals.superUse[k] || 0} | ${Math.round(totals.superDmg[k] || 0)} |`);
md.push('');
md.push('## Move starts (AI)');
md.push('');
md.push('| Move | Starts |');
md.push('|---|---:|');
const startKeys = Object.keys(totals.moves).filter((k) => !k.startsWith('hit:')).sort((a, b) => totals.moves[b] - totals.moves[a]);
for (const k of startKeys) md.push(`| ${k} | ${totals.moves[k]} |`);
md.push('');
md.push('## Stats next to the roster');
md.push('');
md.push(`Backdash distance is the physics sum over its frames (TUNE dashDecay ${TUNE.dashDecay}). "Back mobility" is walk-back speed plus backdash distance.`);
md.push('');
md.push('| Character | HP | Walk fwd | Walk back | Dash speed | Backdash px | Backdash frames | Backdash invuln | Back mobility | Air jumps | Air dash | Air gravity x | Meter gain | Melee raw | Pure melee raw | Melee avg startup |');
md.push('|---|---:|---:|---:|---:|---:|---:|---|---:|---:|---|---:|---:|---:|---:|---:|');
for (const r of statRows) {
  const mark = r.id === 'reisen' ? ' **Reisen**' : '';
  md.push(`| ${r.id}${mark} | ${r.hp} | ${r.walk.toFixed(2)} | ${r.walkBack.toFixed(2)} | ${r.dashSpeed.toFixed(2)} | ${Math.round(r.backDist)} | ${r.backFrames} | ${r.inv} | ${r.backTotal.toFixed(1)} | ${r.airJumps} | ${r.airDash} | ${f1(r.airGravityMul)} | ${r.meterGain.toFixed(2)} | ${r.meleeRaw} | ${r.pureMelee} | ${f1(r.meleeAvgSt)} |`);
}
md.push('');
md.push(`- Back mobility rank: **${byBack.findIndex((r) => r.id === 'reisen') + 1} of ${statRows.length}** (best: ${byBack[0].id} ${byBack[0].backTotal.toFixed(1)}, Reisen ${rs.backTotal.toFixed(1)}).`);
md.push(`- Walk-back speed rank: **${byWalkBack.findIndex((r) => r.id === 'reisen') + 1} of ${statRows.length}** (best: ${byWalkBack[0].id} ${byWalkBack[0].walkBack.toFixed(2)} px/f, Reisen ${rs.walkBack.toFixed(2)} px/f).`);
md.push(`- Melee raw rank (lowest is weakest): **${byMelee.findIndex((r) => r.id === 'reisen') + 1} lowest of ${statRows.length}** (${rs.meleeRaw}; lowest ${byMelee[0].id} ${byMelee[0].meleeRaw}). Pure melee (no ammo normals): **${byPure.findIndex((r) => r.id === 'reisen') + 1} lowest of ${statRows.length}** (${rs.pureMelee}).`);
md.push('');
md.push('## AI decision log sample');
md.push('');
md.push('Each line is stored in `ai.decisions` and sent to `trace.log("AI", ...)` with the ammo count.');
md.push('');
md.push('```');
for (const l of aiSamples) md.push(String(l));
md.push('```');
md.push('');
md.push('## Tuning changes, ordered by impact (proposed only, not applied)');
md.push('');
md.push('| Impact | Area | Evidence | Proposed change |');
md.push('|---|---|---|---|');
for (const t of tuning) md.push(`| ${t.impact} | ${t.area} | ${t.evidence} | ${t.change} |`);
md.push('');
fs.writeFileSync('docs/reisen-balance.md', md.join('\n'));

const mv = [];
mv.push('# Reisen move table');
mv.push('');
mv.push('Generated from `characters/touhou/reisen/character.json` by `tools/reisen-balance.mjs`. Frame data is startup/active/recovery at 60 fps. Melee advantage uses the engine validator rule (`stun - (total - startup)`, TUNE hitstunBonus 7 and decay 0.04); projectile values marked "point blank" use `stun - recovery` for a bullet that hits on the first active frame. "pb" = point blank, so a shot that travels is safer on block and slower to hit.');
mv.push('');
for (const l of moveLines) mv.push(l);
mv.push('');
mv.push('## Ammo rules');
mv.push('');
mv.push('- Magazine 6 rounds, refills to 6 at the start of each round unless Options > KEEP MAGAZINE is set to BETWEEN ROUNDS.');
mv.push('- Projectile cap: 3 gun bullets on screen (capTag `shot`). **A blocked shot is not fired and spends NO ammo** (trace: `CAP 3 - SHOT BLOCKED, NO AMMO SPENT`). Gaze is one at a time; SP2 clone bullets are exempt; decoy blast is not a bullet.');
mv.push('- Partial burst: 236S or SP1 with fewer rounds fires what remains, then shows a dry click (presentation only, no extra frames).');
mv.push('- Dry click: 6 startup, 14 recovery, can cancel into a reload from frame 8. Walking, jumping, blocking and melee stay available.');
mv.push('- Reload 412S: 44 frames, window 22-31 (buffer from frame 19). Perfect: 32 frames + 2 lunatic rounds. Jam: +10 frames, no bonus. Flash reload (cancel from a connected normal, hit or block): 30 frames, fills to 4.');
mv.push('- Lunatic rounds: +25% damage, +2 hitstun, pierces one object (decoy or one projectile). Does not stack; a new reload replaces them.');
mv.push('- Neutral S with a live decoy detonates it (10-frame fuse). Snap Shot through her own decoy is fired with a cancel (5M > S) or Tri-Burst (236S); directional specials always fire.');
mv.push('');
fs.writeFileSync('docs/reisen-moves.md', mv.join('\n'));

console.log(`\nOverall ${totals.wins}W-${totals.losses}L-${totals.draws}D (${pct(overall)}), avg dealt ${Math.round(avgDealt)}, avg taken ${Math.round(avgTaken)}`);
console.log(`shots/game ${f1(totals.shots / totals.games)}, dry ${pct(dryShare)}, reload ${pct(reloadShare)}, dmg/bar ${f1(dmgPerBar)}`);
console.log(`wrote docs/reisen-balance.md and docs/reisen-moves.md`);
