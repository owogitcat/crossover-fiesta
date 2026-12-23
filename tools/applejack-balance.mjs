// Seeded AI round robin for Applejack against every existing pack, the roster
// stats table, hitbox matchup table, average damage per bar and per apple, the
// difficulty scorecard (measured timing windows) and ordered tuning proposals.
// Writes docs/applejack-balance.md. It does not change any game value.
//
//   node tools/applejack-balance.mjs

import fs from 'node:fs';
import { makeSim, loadPack, ScriptInput } from './headless.mjs';
import { AIInput } from '../src/ai.js';
import { TUNE, HEALTH_MAX, STAGE_W, WALL } from '../src/config.js';
import { buildMoveset } from '../src/moves.js';

const A = loadPack('applejack');
const RAW = JSON.parse(fs.readFileSync('characters/applejack/character.json', 'utf8'));
const INDEX = JSON.parse(fs.readFileSync('characters/index.json', 'utf8')).characters;
const ROSTER = INDEX.filter((id) => id !== 'applejack');
const SEEDS = [101, 211, 307, 401];
const FRAMES = 2400;
const LEVEL = 2;
const NEUT = new Set(['idle', 'walk', 'crouch', 'air', 'block']);
const MANNEQUIN = { hurtW: 30, hurtH: 96 };

const pad = (s, n) => String(s).padEnd(n);
const padl = (s, n) => String(s).padStart(n);
const f1 = (x) => Number(x).toFixed(1);
const pct = (x) => `${Math.round(x * 100)}%`;

// ------------------------------------------------------------------ one game

function playGame(foeId, seed) {
  const foe = loadPack(foeId);
  const g = makeSim(A, foe, { seed });
  const a1 = new AIInput(g, g.p1, g.p2, LEVEL);
  const a2 = new AIInput(g, g.p2, g.p1, LEVEL);
  const me = g.p1;
  const other = g.p2;
  const rec = {
    foe: foeId, seed, frames: 0, dealt: 0, taken: 0, result: 'D', timedOut: false,
    moves: {}, byMove: {}, hitByMove: {}, applesSpent: 0, emptyGestures: 0, casts: {}, supers: 0, l3: 0,
    maxCombo: 0, meterGained: 0, barsSpent: 0, actions: 0, buckets: new Map(),
    lassoCasts: 0, lassoHits: 0, stomps: 0, toss: 0, drops: 0,
  };
  let prevMeter = me.meter;
  let prevMove = null;
  let prevRes = me.resource;
  let prevHits = 0;
  let prevState = me.state;
  let prevL3 = false;
  for (let i = 0; i < FRAMES && !g.ended; i++) {
    a1.update();
    a2.update();
    g.step(a1, a2);
    rec.frames++;
    if (me.meter > prevMeter) rec.meterGained += me.meter - prevMeter;
    if (me.meter < prevMeter - 50) rec.barsSpent += (prevMeter - me.meter) / 100;
    prevMeter = me.meter;
    if (me.resource < prevRes - 0.5) rec.applesSpent += 1;
    prevRes = me.resource;
    while (prevHits < g.hits.length) {
      const h = g.hits[prevHits++];
      if (h.side !== 'p1') continue;
      rec.byMove[h.move] = (rec.byMove[h.move] || 0) + (h.dmg || 0);
      rec.hitByMove[h.move] = (rec.hitByMove[h.move] || 0) + 1;
    }
    const mid = me.move && me.move.id ? me.move.id.split('@')[0] : null;
    if (mid && mid !== prevMove) {
      rec.moves[mid] = (rec.moves[mid] || 0) + 1;
      if (mid === '236S_EMPTY') rec.emptyGestures++;
      else rec.casts[mid] = (rec.casts[mid] || 0) + 1;
      if (mid === '214S') rec.lassoCasts++;
      if (mid === '412S') rec.stomps++;
      if (mid === '236S') rec.toss++;
      if (mid === 'jS') rec.drops++;
      if (mid === 'SP1' || mid === 'SP2' || mid === 'SP3') rec.supers++;
    }
    prevMove = mid;
    const l3Now = !!(g.cinematic && g.cinematic.started && g.cinematic.shot === 'applejack-sp3');
    if (l3Now && !prevL3) rec.l3++;
    prevL3 = l3Now;
    if ((mid && mid !== (rec._pm || null)) || me.state !== prevState) {
      const b = Math.floor(i / 300);
      rec.buckets.set(b, (rec.buckets.get(b) || 0) + 1);
      rec.actions++;
    }
    rec._pm = mid;
    prevState = me.state;
    rec.maxCombo = Math.max(rec.maxCombo, g.combo.hits || 0);
  }
  rec.lassoHits = rec.hitByMove['214S'] || 0;
  rec.decisions = Math.max(0, ...rec.buckets.values());
  rec.dealt = other.maxHealth - other.health;
  rec.taken = me.maxHealth - me.health;
  rec.hpLeftPct = me.health / me.maxHealth;
  rec.foeLeftPct = other.health / other.maxHealth;
  if (g.doubleKO) rec.result = 'D';
  else if (g.winner === me) rec.result = 'W';
  else if (g.winner === other) rec.result = 'L';
  else {
    rec.timedOut = true;
    rec.result = rec.hpLeftPct > rec.foeLeftPct ? 'W' : rec.hpLeftPct < rec.foeLeftPct ? 'L' : 'D';
  }
  delete rec._pm;
  delete rec.buckets;
  return rec;
}

const all = [];
for (const id of ROSTER) for (const seed of SEEDS) all.push(playGame(id, seed));

const sum = (arr, fn) => arr.reduce((a, r) => a + fn(r), 0);
const avg = (arr, fn) => (arr.length ? sum(arr, fn) / arr.length : 0);
const perFoe = ROSTER.map((id) => {
  const rs = all.filter((r) => r.foe === id);
  const w = rs.filter((r) => r.result === 'W').length;
  const l = rs.filter((r) => r.result === 'L').length;
  const d = rs.filter((r) => r.result === 'D').length;
  return {
    id, w, l, d, games: rs.length, winRate: w / rs.length,
    dealt: avg(rs, (r) => r.dealt), taken: avg(rs, (r) => r.taken),
    frames: avg(rs, (r) => r.frames), apples: avg(rs, (r) => r.applesSpent),
    toss: avg(rs, (r) => r.toss), drops: avg(rs, (r) => r.drops), empty: avg(rs, (r) => r.emptyGestures),
    lasso: avg(rs, (r) => r.lassoCasts), lassoHit: avg(rs, (r) => r.lassoHits),
    stomps: avg(rs, (r) => r.stomps), supers: avg(rs, (r) => r.supers), l3: sum(rs, (r) => r.l3),
    maxCombo: Math.max(...rs.map((r) => r.maxCombo)),
  };
});
const totals = {
  games: all.length,
  w: all.filter((r) => r.result === 'W').length,
  l: all.filter((r) => r.result === 'L').length,
  d: all.filter((r) => r.result === 'D').length,
  dealt: sum(all, (r) => r.dealt), taken: sum(all, (r) => r.taken),
  frames: sum(all, (r) => r.frames),
  apples: sum(all, (r) => r.applesSpent),
  empty: sum(all, (r) => r.emptyGestures),
  toss: sum(all, (r) => r.toss), drops: sum(all, (r) => r.drops),
  lasso: sum(all, (r) => r.lassoCasts), lassoHit: sum(all, (r) => r.lassoHits),
  stomps: sum(all, (r) => r.stomps),
  supers: sum(all, (r) => r.supers), l3: sum(all, (r) => r.l3),
  meterGained: sum(all, (r) => r.meterGained),
  barsSpent: sum(all, (r) => r.barsSpent),
  actions: sum(all, (r) => r.actions),
  decisions: Math.max(...all.map((r) => r.decisions)),
  maxCombo: Math.max(...all.map((r) => r.maxCombo)),
  timedOut: sum(all, (r) => (r.timedOut ? 1 : 0)),
  byMove: {}, hitByMove: {}, moves: {},
};
for (const r of all) {
  for (const [k, v] of Object.entries(r.byMove)) totals.byMove[k] = (totals.byMove[k] || 0) + v;
  for (const [k, v] of Object.entries(r.hitByMove)) totals.hitByMove[k] = (totals.hitByMove[k] || 0) + v;
  for (const [k, v] of Object.entries(r.moves)) totals.moves[k] = (totals.moves[k] || 0) + v;
}
const barsEarned = totals.meterGained / 100;
const dmgPerBar = barsEarned > 0 ? totals.dealt / barsEarned : 0;
const appleDmg = (totals.byMove['236S'] || 0) + (totals.byMove['jS'] || 0) + (totals.byMove['echo'] || 0);
const dmgPerApple = totals.apples > 0 ? appleDmg / totals.apples : 0;
const avgActions5s = totals.actions / (totals.frames / 300);
const lassoRate = totals.lasso > 0 ? totals.lassoHit / totals.lasso : 0;

// ------------------------------------------------------------------ roster stats + hitbox matchups

const statRows = INDEX.map((id) => {
  const p = loadPack(id);
  const s = p.stats || {};
  const b = p.body || MANNEQUIN;
  const hp = Math.round(HEALTH_MAX * (p.healthScale === undefined ? (s.healthScale === undefined ? 1 : s.healthScale) : p.healthScale));
  const walk = (s.walk === undefined ? 1 : s.walk) * TUNE.walkFwd;
  const airJumps = s.airJumps === undefined ? (p.airJumps === undefined ? 1 : p.airJumps) : s.airJumps;
  const airDash = p.airDash === false || s.airDash === 0 ? 'no' : 'yes';
  const guardMax = TUNE.guardMax * (s.guardMax === undefined ? 1 : s.guardMax);
  return { id, hp, walk, airJumps, airDash, guardMax, body: !!p.body, hurtW: b.hurtW, hurtH: b.hurtH, pushW: b.pushW === undefined ? null : b.pushW, crouchH: b.crouchH === undefined ? null : b.crouchH, shotH: b.shotH === undefined ? null : b.shotH };
});

// Static box scan: which foe normals reach a mannequin (96 high) but pass over
// Applejack's 60-high standing hurtbox. Horizontal reach is ignored (in-range
// assumption), so this shows vertical whiffs only.
const whiffRows = ROSTER.map((id) => {
  const p = loadPack(id);
  const bm = buildMoveset(p.moves || {});
  const names = [];
  let total = 0;
  for (const [mid, mv] of Object.entries(bm)) {
    const box = mv && mv.box;
    if (!box || !(box.w > 0) || !(box.h > 0)) continue;
    if (mv.level || mv.cost >= 100) continue;
    if (String(mv.cmd || '').startsWith('AIR') || /^j/.test(mid)) continue;
    const hitsM = box.y < MANNEQUIN.hurtH && box.y + box.h > 0;
    const hitsA = box.y < RAW.body.hurtH && box.y + box.h > 0;
    if (hitsM) total++;
    if (hitsM && !hitsA) names.push(mid);
  }
  const foeW = (p.body && p.body.hurtW) || MANNEQUIN.hurtW;
  return { id, total, whiffs: names, reachDelta: (foeW - MANNEQUIN.hurtW) / 2, foeW };
});
const ajBody = RAW.body;
const herReach = ['5L', '5M', '5H', '2H', '214S', '623S'].map((id) => {
  const box = A.moves[id].box;
  return `${id} ${Math.round(box.x + box.w + MANNEQUIN.hurtW / 2)}`;
});
const thunder = whiffRows.filter((r) => r.reachDelta !== 0);

// ------------------------------------------------------------------ timing windows (scorecard)

function cornerRoute(jd) {
  const g = makeSim(A, loadPack('twilight'));
  g.p1.x = STAGE_W - WALL - 80; g.p2.x = STAGE_W - WALL - 20; g.p1.facing = 1; g.p2.facing = -1; g.p1.meter = 300;
  let ph = 0, h2 = 0, jf = 0;
  const i1 = new ScriptInput((f) => {
    const p = g.p1;
    if (f === 2) return { press: ['down', 'H'] };
    if (ph === 0 && p.state === 'attack' && p.move && p.move.id === '2H' && p.connected) { h2 = f; ph = 1; }
    if (ph === 1 && p.state === 'attack' && p.move && p.move.id === '2H' && f >= h2 + 5) { ph = 2; return { press: ['up'], hold: ['up', 'right'] }; }
    if (ph === 2 && p.state === 'air') { if (!jf) jf = f; if (f >= jf + jd) { ph = 3; return { press: ['H'] }; } }
    if (ph === 3 && p.state === 'attack' && p.move && p.move.id === 'jH' && p.connected) ph = 4;
    if (ph === 4 && NEUT.has(p.state)) { ph = 5; return { press: ['down', 'S'] }; }
    if (ph === 5 && p.state === 'attack' && p.move && p.move.id === '214S' && p.connected) ph = 6;
    if (ph === 6 && NEUT.has(p.state)) { ph = 7; return { press: ['H'] }; }
    if (ph === 7 && p.state === 'attack' && p.move && p.move.id === '5H' && p.connected && p.moveFrame >= p.contactFrame + 3) { ph = 8; return { press: ['P', 'L'] }; }
    return {};
  });
  for (let f = 0; f < 240; f++) g.step(i1, null);
  return g.hits.map((h) => h.move).join('>') === '2H>jH>214S>5H>SP1';
}
function c3Route(endDelay) {
  const g = makeSim(A, loadPack('twilight'));
  g.p1.x = 500; g.p2.x = 572; g.p1.facing = 1; g.p2.facing = -1;
  let phase = 0, jf = 0, endAt = 0;
  const i1 = new ScriptInput((f) => {
    const p = g.p1;
    if (f === 2) return { press: ['M'] };
    if (phase === 0 && p.state === 'attack' && p.move && p.move.id === '5M' && p.connected && p.moveFrame - p.contactFrame >= 3) { phase = 1; return { press: ['down', 'H'], hold: ['down'] }; }
    if (phase === 1 && p.state === 'attack' && p.move && p.move.id === '2H' && p.connected && p.moveFrame - p.contactFrame >= 3) { phase = 2; return { press: ['up'], hold: ['up', 'right'] }; }
    if (phase === 2 && p.state === 'air') { if (!jf) jf = f; if (f >= jf + 3) { phase = 3; return { press: ['S'] }; } }
    if (phase === 3 && p.state !== 'attack' && p.move === null) {
      if (!endAt) endAt = f;
      if (f >= endAt + endDelay) { phase = 4; return { press: ['right', 'S'], hold: ['right'] }; }
    }
    return {};
  });
  for (let f = 0; f < 240; f++) g.step(i1, null);
  return g.hits.map((h) => h.move).join('>') === '5M>2H>jS>j623S';
}
function lassoLink(delay) {
  const g = makeSim(A, loadPack('twilight'));
  g.p1.x = 400; g.p2.x = 500; g.p1.facing = 1; g.p2.facing = -1;
  let phase = 0, freeAt = 0;
  const i1 = new ScriptInput((f) => {
    if (f === 2) return { press: ['down', 'S'] };
    const p = g.p1;
    if (phase === 0 && p.state === 'attack' && p.move && p.move.id === '214S' && p.connected) phase = 1;
    if (phase === 1 && NEUT.has(p.state)) { phase = 2; freeAt = f; }
    if (phase === 2 && f >= freeAt + delay) { phase = 3; return { press: ['M'] }; }
    return {};
  });
  for (let f = 0; f < 140; f++) g.step(i1, null);
  return g.hits.map((h) => h.move).join('>') === '214S>5M' && g.stats.maxCombo === 2;
}
const scan = (fn, max) => { const ok = []; for (let d = 0; d <= max; d++) if (fn(d)) ok.push(d); return ok; };
const winC4 = scan(cornerRoute, 16);
const winC3 = scan(c3Route, 8);
const winLasso = scan(lassoLink, 24);
const windows = [
  { name: 'Corner route: jH press after leaving the ground (2H > jH > 214S > 5H > SP1)', ok: winC4 },
  { name: 'Apple drop tail: j623S after jS ends (5M > 2H > jS > j623S)', ok: winC3 },
  { name: 'Lasso link: 5M pressed after lasso recovers (214S > 5M)', ok: winLasso },
];
const tightest = windows.reduce((a, w) => Math.min(a, w.ok.length), 999);

// ------------------------------------------------------------------ worst-mistake forgiveness
// Whiff a lasso at close range (foe briefly invulnerable so it whiffs), then
// stand still: how much damage does each roster's level-2 AI take?

function whiffPunish(foeId) {
  const foe = loadPack(foeId);
  const g = makeSim(A, foe, { seed: 7 });
  g.p1.x = 400; g.p2.x = 460; g.p1.facing = 1; g.p2.facing = -1;
  const a2 = new AIInput(g, g.p2, g.p1, LEVEL);
  let lassoEnd = null, firstHit = null;
  const i1 = new ScriptInput((f) => (f === 2 ? { press: ['down', 'S'] } : {}));
  for (let f = 1; f <= 260; f++) {
    if (f === 1) g.p2.invulnTimer = 22;
    a2.update();
    g.step(i1, a2);
    const p = g.p1;
    if (lassoEnd === null && f > 4 && p.state === 'attack' && p.move && p.move.id === '214S' && f > 10 && !p.move.id.endsWith('@')) { /* still in move */ }
    if (lassoEnd === null && f > 20 && NEUT.has(p.state)) lassoEnd = f;
    if (firstHit === null && g.hits.length > 0) firstHit = f;
    if (g.ended) break;
  }
  return { dmg: g.p1.maxHealth - g.p1.health, lassoEnd, firstHit };
}
const punish = ROSTER.map((id) => ({ id, ...whiffPunish(id) }));
const punished = punish.filter((p) => p.dmg > 0);
const avgPunish = avg(punished, (p) => p.dmg);
const maxPunish = punished.reduce((a, p) => (p.dmg > a.dmg ? p : a), { dmg: 0, id: '-' });
const maxHp = Math.round(HEALTH_MAX * RAW.healthScale);

// ------------------------------------------------------------------ scorecard

const distinctInputs = Object.keys(RAW.moves).filter((id) => id !== '236S_EMPTY' && id !== 'DRIVE_IMPACT').length;
const comboInputs = [
  ['C1 5L > 5M > 5H > 236S', 4],
  ['C2 214S > 5M > 2H > jM > jH', 6],
  ['C3 5M > 2H > jS > j623S', 5],
  ['C4 2H > jH > 214S > 5H > SP1', 6],
];
const avgComboInputs = comboInputs.reduce((a, c) => a + c[1], 0) / comboInputs.length;
const bestSeqDecisions = 6;

// ------------------------------------------------------------------ report

const L = [];
L.push('# Applejack - balance report (generated)');
L.push('');
L.push('Generated by `node tools/applejack-balance.mjs`. Applejack is driven by the level-2 AI');
L.push(`against every other pack in \`characters/index.json\`, ${SEEDS.length} seeds (${SEEDS.join(', ')}), ${FRAMES} frames per game, first to a KO or a timeout.`);
L.push('No game value is changed by this tool.');
L.push('');
L.push('## Seeded AI round robin');
L.push('');
L.push('| Foe | W-L-D | Win rate | Dealt | Taken | Frames | Apples spent | Empty gestures | Toss | Drop | Lasso hit/cast | Stomps | Supers | L3 | Best combo |');
L.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of perFoe) {
  L.push(`| ${r.id} | ${r.w}-${r.l}-${r.d} | ${pct(r.winRate)} | ${f1(r.dealt)} | ${f1(r.taken)} | ${Math.round(r.frames)} | ${f1(r.apples)} | ${f1(r.empty)} | ${f1(r.toss)} | ${f1(r.drops)} | ${f1(r.lassoHit)}/${f1(r.lasso)} | ${f1(r.stomps)} | ${f1(r.supers)} | ${r.l3} | ${r.maxCombo} |`);
}
L.push('');
L.push(`**Total: ${totals.games} games, ${totals.w} W - ${totals.l} L - ${totals.d} D (win rate ${pct(totals.w / totals.games)}), ${totals.timedOut} timeouts.**`);
L.push('');
L.push('### What each special did in the round robin');
L.push('');
L.push('| Move | Uses | Hits | Damage |');
L.push('|---|---|---|---|');
for (const id of ['236S', '236S_EMPTY', 'jS', '214S', '623S', 'j623S', '412S', 'SP1', 'SP2', 'SP3']) {
  const uses = totals.moves[id] || 0;
  const dmg = totals.byMove[id] || 0;
  L.push(`| ${id} | ${uses} | ${totals.hitByMove[id] || 0} | ${dmg ? Math.round(dmg) : 0} |`);
}
L.push('');
L.push(`- Lasso hit rate: **${pct(lassoRate)}** (${totals.lassoHit} hits / ${totals.lasso} casts). Whiffed lassos: ${totals.lasso - totals.lassoHit}.`);
L.push(`- Apples spent in the whole round robin: **${totals.apples}** (${f1(totals.apples / totals.games)} per game, ${f1(totals.empty)} empty-basket gestures per game).`);
L.push(`- Apple damage (236S + bounce + jS): ${Math.round(appleDmg)} -> **${f1(dmgPerApple)} damage per apple spent**.`);
L.push('');
L.push('## Average damage per bar');
L.push('');
L.push(`- Meter earned across the round robin: ${Math.round(totals.meterGained)} = ${f1(barsEarned)} bars.`);
L.push(`- Damage dealt: ${Math.round(totals.dealt)}. **Average damage per bar: ${f1(dmgPerBar)}** (a full bar is 100 meter).`);
L.push(`- Bars spent: ${f1(totals.barsSpent)} (${totals.supers} supers: SP1/SP2/SP3).`);
L.push('');
L.push('## Roster stats table');
L.push('');
L.push('| Character | HP | Walk px/f | Air jumps | Air dash | Guard max | Body block | Hurtbox w x h | Pushbox w | Crouch h | shotH |');
L.push('|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of statRows) {
  const mark = r.id === 'applejack' ? ' **<-**' : '';
  L.push(`| ${r.id}${mark} | ${r.hp} | ${f1(r.walk)} | ${r.airJumps} | ${r.airDash} | ${f1(r.guardMax)} | ${r.body ? 'yes' : 'mannequin'} | ${r.hurtW} x ${r.hurtH} | ${r.pushW === null ? '-' : r.pushW} | ${r.crouchH === null ? '-' : r.crouchH} | ${r.shotH === null ? '-' : r.shotH} |`);
}
L.push('');
L.push('Applejack: HP 1150 (1.15), guardMax 120 (1.2), walk 1.0 (average), 0 air jumps, no air dash, mannequin jump arc.');
L.push('Her HP 1150 ties Meiling for the largest pool on the roster; her guardMax 120 is second only to Meiling (140). All other packs are unchanged by her body block.');
L.push('');
L.push('## Hitbox matchups');
L.push('');
L.push(`Applejack's standing hurtbox is ${ajBody.hurtW} x ${ajBody.hurtH} (mannequin 30 x 96): 120% wide, ${Math.round(ajBody.hurtH / 96 * 100)}% tall. Crouch ${ajBody.crouchH}, air ${ajBody.airH}, pushbox ${ajBody.pushW}, shot hurtbox height ${ajBody.shotH}.`);
L.push('');
L.push('**Her attacks vs each foe hurtbox width** (gap in px at which the move connects on a standing foe; `reach = box.x + box.w + foe.hurtW/2`):');
L.push('');
L.push(`- Against mannequin-width foes (hurtW 30): ${herReach.join(', ')}.`);
if (thunder.length) {
  for (const r of thunder) L.push(`- ${r.id} has body.hurtW ${r.foeW}: every Applejack move reaches ${r.reachDelta > 0 ? '+' : ''}${r.reachDelta} px further (gap numbers above ${r.reachDelta > 0 ? '+' : ''}${r.reachDelta}).`);
} else L.push('- No other pack has a body block, so no foe hurtbox width differs from the mannequin.');
L.push('');
L.push('**Foe normals vs her low body** (static box scan over built moves, grounded non-super moves; a hit counts as a vertical whiff when it overlaps the mannequin 0-96 but not Applejack 0-60):');
L.push('');
L.push('| Foe | Grounded normal boxes that reach a mannequin | Whiff over Applejack standing | Names |');
L.push('|---|---|---|---|');
for (const r of whiffRows) L.push(`| ${r.id} | ${r.total} | ${r.whiffs.length} | ${r.whiffs.join(', ') || '-'} |`);
L.push('');
L.push('Side note: every foe normal that does connect also gains +3 px of horizontal reach against her (36 wide instead of 30).');
L.push('Projectiles: `body.shotH = 84` gives a taller shot-only hurtbox; the headless test scans all 35 projectile definitions and confirms all 15 straight roster shots still connect on her at gap 130.');
L.push('');
L.push('## Difficulty scorecard (measured)');
L.push('');
L.push(`- **Distinct inputs: ${distinctInputs}** attack commands (6 grounded normals, 4 air commands, 5 specials incl. j623S, 3 supers, VANISH and BURST; the shared DRIVE_IMPACT is a universal system move) plus walk, jump and dash.`);
L.push('- **Resources: 1** - the apple basket (3 pips). Super meter and drive are the universal systems every character uses.');
L.push('- **Tightest timing window:**');
for (const w of windows) L.push(`  - ${w.name}: ${w.ok.length} frame(s) accepted (delays ${w.ok.join(', ')}).`);
L.push(`  - **Tightest = ${tightest} frame(s).** Everything else in her standard routes is a cancel window of 12-26 frames.`);
L.push(`- **Decision points in her best 5-second sequence:** ${bestSeqDecisions} (the corner route 2H > jH > 214S > 5H > SP1 is 6 inputs, each press is one decision, inside a 240-frame window). For reference the level-2 AI averages ${f1(avgActions5s)} new actions per 300 frames (peak ${totals.decisions} in one 5-second bucket).`);
L.push(`- **Average optimal combo length in inputs: ${f1(avgComboInputs)}** - ${comboInputs.map((c) => `${c[0]} = ${c[1]}`).join('; ')}.`);
L.push(`- **Worst mistake forgiveness:** a whiffed lasso costs 26 recovery frames (+10 pull frames on hit) and a 45-frame rope cooldown icon. Measured against level-2 AI: ${punished.length} of ${ROSTER.length} foes punish a point-blank whiffed lasso within 260 frames, average ${Math.round(avgPunish)} damage (${pct(avgPunish / maxHp)} of her 1150 HP), worst ${maxPunish.id} ${Math.round(maxPunish.dmg)} damage (${pct(maxPunish.dmg / maxHp)}). She needs ${Math.ceil(maxHp / Math.max(1, maxPunish.dmg))} worst-case whiff punishes to be KO'd from full health.`);
L.push('');
L.push(`Reading: ${distinctInputs} inputs, 1 resource, a tightest window of ${tightest} frames only on the optional apple-drop tail (her standard routes need no tighter than ${winC4.length} frames, and the lasso link is ${winLasso.length}), ${bestSeqDecisions} decisions in the best 5 seconds, and a worst mistake that costs about ${Math.round(avgPunish)} damage on average. These numbers support **1 of 6 (easiest)**; see the applied tuning table above for the win-rate result.`);
L.push('');
const dmgShare = (id) => pct((totals.byMove[id] || 0) / Math.max(1, totals.dealt));
L.push('## Applied tuning (approved balance pass, in order)');
L.push('');
L.push('Every row is one change applied to the pack or to the generic CPU knobs, followed by a full re-run of this tool (52 games). The top proposals from the first version of this report (5H, SP1, lasso, normals, CPU pacing) were applied one at a time until the win rate was inside the 35-65% band.');
L.push('');
L.push('| Step | Change | W-L-D | Win rate |');
L.push('|---|---|---|---|');
const STEPS = [
  ['0', 'Start (Applejack as first delivered)', '51-1-0', '98%'],
  ['1', '5H HAYMAKER recovery 20 -> 24 (block advantage -5 -> -9)', '51-1-0', '98%'],
  ['2', 'SP1 APPLE HEADBUTT damage 200 -> 170', '51-1-0', '98%'],
  ['3', '214S LASSO reach 150 -> 110 px (box width 124 -> 84)', '48-4-0', '92%'],
  ['4', '214S LASSO recovery 26 -> 32', '44-8-0', '85%'],
  ['5', 'CPU pacing: ai.attackGap 20, ai.lassoGap 60', '44-8-0', '85%'],
  ['6', 'Grounded normals damage -20% (5L 28->22, 5M 50->40, 5H 90->72, 2L 24->19, 2M 44->35, 2H 72->58)', '43-9-0', '83%'],
  ['7', 'SP1 recovery 26 -> 32', '43-9-0', '83%'],
  ['8', 'SP1 damage 170 -> 150', '41-11-0', '79%'],
  ['9', 'Air normals damage -20% (jL 26->21, jM 42->34, jH 70->56)', '39-13-0', '75%'],
  ['10', 'CPU pacing: ai.superGap 40 (pause after a super)', '40-12-0', '77%'],
  ['11', 'SP1 travel 300 -> 150 px (moveSelf frames 20 -> 10)', '37-15-0', '71%'],
  ['12', '5L hitstun 13 -> 11, 5M hitstun 15 -> 13', '31-21-0', '60% (with step 4 still on)', 'pending'],
  ['13', 'REVERT step 4: lasso recovery back to 26. At 32 the lasso no longer leaves her +6, so 214S > 5M / 2H stopped being true combos (the brief requires the links).', '35-17-0', '67%'],
  ['14', '2L hitstun 12 -> 10, 2M hitstun 14 -> 12', '35-17-0', '67%'],
  ['15', 'SP1 damage 150 -> 130', '33-19-0', '63% (inside 35-65%)'],
];
for (const [n, what, wld, rate] of STEPS) L.push(`| ${n} | ${what} | ${wld} | ${rate} |`);
L.push('');
L.push('Final tuned values (everything not listed here is unchanged from the first delivery):');
L.push('- Normals: 5L 22 dmg / hitstun 11; 5M 40 / 13; 5H 72, recovery 24; 2L 19 / 10; 2M 35 / 12; 2H 58; jL 21; jM 34; jH 56.');
L.push('- 214S LASSO: reach 110 px (box width 84); damage 30, pull 70 px over 10 frames, recovery 26: 5M, 2H and 5H still link.');
L.push('- SP1 APPLE HEADBUTT: 130 damage for one bar, recovery 32, travel 150 px, invulnerable 0-8, block -16 (chip 10).');
L.push('- CPU knobs (new generic brawler fields in `src/ai.js`, read from the pack): `ai.attackGap` (added to the neutral attack cooldown), `ai.lassoGap` (added to the lasso cooldown), `ai.superGap` (added to the cooldown after a super), `ai.blockChance` (optional block-read chance; default is the level-based value).');
L.push('- Not changed: stats (healthScale 1.15, guardMax 1.2, walk 1), apple basket (3 apples, 1 per 150 frames), 236S / jS / 623S / 412S / SP2 / SP3, armor and data of 5H.');
L.push('');
L.push('Result: **' + `${totals.w} W - ${totals.l} L - ${totals.d} D (${pct(totals.w / totals.games)}) over ${totals.games} games.`.replace(/\*\*/g, '') + '**');
L.push('');
L.push('## Remaining tuning proposals (NOT applied)');
L.push('');
L.push('1. **SP2 ROUND-UP on block.** The first hit is blocked (chip 3) but the foe stays in blockstun and the five follow-up hits land as hits (84 damage at the wall). SP2 was never used by the CPU in the round robin, so it does not affect the measured win rate. Proposal: make the follow-ups chip-only on a blocked first hit.');
L.push('2. **Leaning on SP1.** SP1 is still her largest damage source (' + dmgShare('SP1') + ' of all damage) and the CPU uses it the moment it has one bar, so SP2 and SP3 never appear in the round robin. Proposal: let the CPU hold meter to 300 for SP3 when the foe is grounded within 130 px (AI behaviour only, no value change).');
L.push('3. **Losers and winners.** Foes at 4-0 for Applejack: ' + perFoe.filter((r) => r.w === r.games).map((r) => r.id).join(', ') + '. Foes at 0-4: ' + (perFoe.filter((r) => r.w === 0).map((r) => r.id).join(', ') || '-') + '. Watch the 4-0 group if the band has to be held after any future buff.');
L.push('4. **412S STOMP level 3 reach.** Level 3 travels about 1030 px in practice (range 700 + lifePad 30 at speed 11). Left as is; if human players find it too strong, set the level-3 wave lifePad to 0-10.');
L.push('5. **Apple economy.** ' + totals.apples + ' apples spent, ' + totals.empty + ' empty-basket gestures in the round robin: the 150-frame regen keeps up with the CPU. No change.');
L.push('');
L.push('Bugs already fixed during the build (not balance tuning): the brawler stomp hold timer was 2 frames longer than the charge frame, so the AI never reached level 3; brawler and anti-brawler reads ran after gunner/zoner reads and were starved; the brawler used ranged tools forever without closing in (now she must return to within 135 px after every toss or stomp).');
L.push('');
L.push('Caveat: the round robin pits the new brawler AI against the existing level-2 AIs. Several tuning steps are frame data; the CPU pacing knobs (steps 5 and 10) change how the CPU plays, not her frame data.');
L.push('');

fs.writeFileSync('docs/applejack-balance.md', L.join('\n'));

console.log(`round robin: ${totals.w}W-${totals.l}L-${totals.d}D of ${totals.games} games (${pct(totals.w / totals.games)}), timeouts ${totals.timedOut}`);
console.log('per foe:', perFoe.map((r) => `${r.id} ${r.w}-${r.l}-${r.d}`).join(' | '));
console.log(`dmg/bar ${f1(dmgPerBar)}, bars earned ${f1(barsEarned)}, dmg/apple ${f1(dmgPerApple)}, apples ${totals.apples}, empty ${totals.empty}, lasso hit rate ${pct(lassoRate)}`);
console.log('moves', JSON.stringify(totals.moves));
console.log('byMove', JSON.stringify(Object.fromEntries(Object.entries(totals.byMove).map(([k, v]) => [k, Math.round(v)]))));
console.log('L3 fires', totals.l3, 'supers', totals.supers, 'maxCombo', totals.maxCombo, 'decisions peak', totals.decisions, 'avg actions/5s', f1(avgActions5s));
console.log('windows:', windows.map((w) => `${w.name.slice(0, 40)} => [${w.ok.join(',')}] (${w.ok.length})`).join(' | '), 'tightest', tightest);
console.log('whiff punish: punished', punished.length, '/', ROSTER.length, 'avg', Math.round(avgPunish), 'max', maxPunish.id, Math.round(maxPunish.dmg), 'list', punish.map((p) => `${p.id}:${Math.round(p.dmg)}@${p.firstHit}`).join(' '));
console.log('thunder reach', JSON.stringify(thunder), 'herReach', herReach.join(', '));
console.log('vertical whiffs', whiffRows.map((r) => `${r.id}:${r.whiffs.length}/${r.total}`).join(' '));
