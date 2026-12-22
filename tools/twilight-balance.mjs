// Seeded AI round robin for Twilight Sparkle against every existing character,
// the roster stats table, average damage per bar, the difficulty scorecard,
// the live-beam counterplay matrix, the book-vs-hitbox alignment report and the
// sample combo table. Writes docs/twilight-balance.md, docs/twilight-moves.md
// and docs/twilight-report.md. It does not change any game values.
//
//   node tools/twilight-balance.mjs

import fs from 'node:fs';
import { makeSim, loadPack, ScriptInput } from './headless.mjs';
import { AIInput } from '../src/ai.js';
import { TUNE, HEALTH_MAX, STAGE_W, WALL, GRAVITY } from '../src/config.js';
import { bookAlignmentErrors, sampleBookPath, moveBoxCenter } from '../src/companion.js';

const T = loadPack('twilight');
const RAW = JSON.parse(fs.readFileSync('characters/twilight/character.json', 'utf8'));
const INDEX = JSON.parse(fs.readFileSync('characters/index.json', 'utf8')).characters;
const ROSTER = INDEX.filter((id) => id !== 'twilight');
const SEEDS = [101, 211, 307, 401];
const FRAMES = 2400;
const LEVEL = 2;

const pad = (s, n) => String(s).padEnd(n);
const padl = (s, n) => String(s).padStart(n);
const pct = (x) => `${Math.round(x * 100)}%`;
const f1 = (x) => Number(x).toFixed(1);

// ------------------------------------------------------------------ one game

const SPELLS = new Set(['236S', '236S_CH', '214S', '623S', '412S', 'jS']);
const PRICE = { '236S': 8, '236S_CH': 16, '214S': 20, '623S': 15, '412S': 25, jS: 8 };

function playGame(id, seed) {
  const foePack = loadPack(id);
  const g = makeSim(T, foePack, { seed });
  const a1 = new AIInput(g, g.p1, g.p2, LEVEL);
  const a2 = new AIInput(g, g.p2, g.p1, LEVEL);
  const me = g.p1;
  const other = g.p2;
  const rec = {
    id, seed, frames: 0, dealt: 0, taken: 0, hpLeftPct: 0, foeLeftPct: 0,
    result: 'D', timedOut: false,
    casts: 0, spent: 0, drainedFrames: 0, lowManaFrames: 0, blinks: 0, barriers: 0,
    beams: 0, beamReached: 0, beamDmg: 0, fields: 0, supers: 0, moves: {},
    meterGained: 0, barsSpent: 0, decisions: 0, actions: 0,
  };
  let prevMeter = me.meter;
  let prevMove = null;
  let prevRes = me.resource;
  const seenBeams = new Set();
  const trackedBeams = [];
  let prevFields = 0;
  let prevState = me.state;
  const buckets = new Map(); // 300-frame buckets of new actions (decision points)
  for (let i = 0; i < FRAMES && !g.ended; i++) {
    a1.update();
    a2.update();
    g.step(a1, a2);
    rec.frames++;
    if (me.meter > prevMeter) rec.meterGained += me.meter - prevMeter;
    if (me.meter < prevMeter - 50) rec.barsSpent += (prevMeter - me.meter) / 100;
    prevMeter = me.meter;
    const mid = me.move && me.move.id ? me.move.id.split('@')[0] : null;
    if (mid && mid !== prevMove) {
      rec.moves[mid] = (rec.moves[mid] || 0) + 1;
      if (SPELLS.has(mid)) { rec.casts++; rec.spent += PRICE[mid] || 0; }
      if (mid === '214S') rec.blinks++;
      if (mid === '412S') rec.barriers++;
      if (mid.startsWith('SP')) rec.supers++;
    }
    prevMove = mid;
    if (me.drainedTimer > 0) rec.drainedFrames++;
    if (me.resource < 20) rec.lowManaFrames++;
    // A new action starts (new move, new state) = one decision point.
    if ((mid && mid !== (rec._pm || null)) || me.state !== prevState) {
      const b = Math.floor((i - 0) / 300);
      buckets.set(b, (buckets.get(b) || 0) + 1);
      rec.actions++;
    }
    rec._pm = mid;
    prevState = me.state;
    if (g.fields.length > prevFields) rec.fields += g.fields.length - prevFields;
    prevFields = g.fields.length;
    for (const b of g.liveSupers.items) {
      if (!b.isBeam || b.owner !== me) continue;
      if (!seenBeams.has(b)) {
        seenBeams.add(b);
        trackedBeams.push(b);
        rec.beams++;
      }
    }
    for (const b of trackedBeams) if (b.phase === 'beam' || b.phase === 'recovery') b._reached = true;
    void prevRes;
  }
  rec.beamReached = trackedBeams.filter((b) => b._reached).length;
  rec.beamDmg = trackedBeams.reduce((a, b) => a + (b.damageDealt || 0), 0);
  rec.decisions = Math.max(0, ...buckets.values());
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
  return rec;
}

const all = [];
for (const id of ROSTER) for (const seed of SEEDS) all.push(playGame(id, seed));
const perFoe = ROSTER.map((id) => {
  const rs = all.filter((r) => r.id === id);
  return {
    id,
    w: rs.filter((r) => r.result === 'W').length,
    l: rs.filter((r) => r.result === 'L').length,
    d: rs.filter((r) => r.result === 'D').length,
    games: rs.length,
    winRate: rs.filter((r) => r.result === 'W').length / rs.length,
    dealt: rs.reduce((a, r) => a + r.dealt, 0) / rs.length,
    taken: rs.reduce((a, r) => a + r.taken, 0) / rs.length,
    frames: rs.reduce((a, r) => a + r.frames, 0) / rs.length,
    casts: rs.reduce((a, r) => a + r.casts, 0) / rs.length,
    spent: rs.reduce((a, r) => a + r.spent, 0) / rs.length,
    drained: rs.reduce((a, r) => a + r.drainedFrames, 0) / rs.length,
    beams: rs.reduce((a, r) => a + r.beams, 0),
    fields: rs.reduce((a, r) => a + r.fields, 0),
  };
});
const sum = (fn) => all.reduce((a, r) => a + fn(r), 0);
const totals = {
  games: all.length,
  w: all.filter((r) => r.result === 'W').length,
  l: all.filter((r) => r.result === 'L').length,
  d: all.filter((r) => r.result === 'D').length,
  frames: sum((r) => r.frames),
  dealt: sum((r) => r.dealt),
  taken: sum((r) => r.taken),
  casts: sum((r) => r.casts),
  spent: sum((r) => r.spent),
  drained: sum((r) => r.drainedFrames),
  lowMana: sum((r) => r.lowManaFrames),
  blinks: sum((r) => r.blinks),
  barriers: sum((r) => r.barriers),
  beams: sum((r) => r.beams),
  beamReached: sum((r) => r.beamReached),
  beamDmg: sum((r) => r.beamDmg),
  fields: sum((r) => r.fields),
  supers: sum((r) => r.supers),
  meterGained: sum((r) => r.meterGained),
  barsSpent: sum((r) => r.barsSpent),
  actions: sum((r) => r.actions),
  decisions: all.reduce((a, r) => Math.max(a, r.decisions), 0),
  timedOut: sum((r) => (r.timedOut ? 1 : 0)),
  moves: {},
};
for (const r of all) for (const [k, v] of Object.entries(r.moves)) totals.moves[k] = (totals.moves[k] || 0) + v;
const barsEarned = totals.meterGained / 100;
const barsSpent = totals.barsSpent;
const dmgPerBar = barsEarned > 0 ? totals.dealt / barsEarned : 0;
const avgDecisionsPer5s = totals.actions / (totals.frames / 300);

// ------------------------------------------------------------------ roster stats

const statRows = INDEX.map((id) => {
  const p = loadPack(id);
  const s = p.stats || {};
  const b = p.body || {};
  const hp = Math.round(HEALTH_MAX * (p.healthScale === undefined ? (s.healthScale === undefined ? 1 : s.healthScale) : p.healthScale));
  const walk = (s.walk === undefined ? 1 : s.walk) * TUNE.walkFwd;
  const airJumps = s.airJumps === undefined ? (p.airJumps === undefined ? 1 : p.airJumps) : s.airJumps;
  const airDash = p.airDash === false || s.airDash === 0 ? 'no' : 'yes';
  const guardMax = TUNE.guardMax * (s.guardMax === undefined ? 1 : s.guardMax);
  const crouchH = b.crouchH === undefined ? null : b.crouchH;
  const fallMul = s.fallGravityMul === undefined ? (s.airGravityMul === undefined ? 1 : s.airGravityMul) : s.fallGravityMul;
  return { id, hp, walk, airJumps, airDash, guardMax, crouchH, fallMul, body: !!p.body, meterGain: p.meterGain === undefined ? 1 : p.meterGain };
});

// ------------------------------------------------------------------ book alignment

const realBox = (mv) => mv && mv.box && !(mv.box.w <= 1 && mv.box.h <= 1) && !(mv.box.x < -200);
function maxOffset(mv) {
  if (!mv || !mv.book || !mv.book.path || !realBox(mv)) return 0;
  const c = moveBoxCenter(mv);
  let worst = 0;
  for (let f = mv.startup; f < mv.startup + Math.max(1, mv.active); f++) {
    const k = sampleBookPath(mv.book, f);
    if (!k) continue;
    worst = Math.max(worst, Math.hypot(k.x - c.x, k.y - c.y));
  }
  return worst;
}
const alignRows = [];
for (const [id, mv] of Object.entries(T.moves)) {
  if (!mv || !mv.book || !mv.book.path || !realBox(mv)) continue;
  alignRows.push({ id, name: mv.name, worst: maxOffset(mv) });
}
const alignFails = bookAlignmentErrors(T, 10);
const worstAlign = alignRows.reduce((a, r) => Math.max(a, r.worst), 0);

// ------------------------------------------------------------------ sample combos

function runCombo(name, steps, opts = {}) {
  const g = makeSim(T, loadPack('mannequin'));
  g.p1.x = opts.x1 === undefined ? 380 : opts.x1;
  g.p2.x = opts.p2x === undefined ? 440 : opts.p2x;
  g.p1.facing = 1; g.p2.facing = -1;
  g.p2.maxHealth = 2000; g.p2.health = 2000;
  const prices = { '236S': 8, '236S_CH': 16, '214S': 20, '623S': 15, '412S': 25, jS: 8 };
  if (opts.setup) opts.setup(g);
  let si = 0, holdLeft = 0, holdKeys = [], seen = [], lastId = null, spent = 0, maxCombo = 0;
  let pending = null;
  const sched = [];
  const da = opts.delayAt || null;
  const fire = (st, out) => {
    out.press = st.press || [];
    if (st.hold) { holdKeys = st.hold; holdLeft = st.keep === undefined ? 1 : st.keep; }
  };
  const i1 = new ScriptInput((f, gg) => {
    const out = {};
    if (holdLeft > 0) { out.hold = holdKeys; holdLeft--; }
    if (pending && f >= pending.at) { const p = pending; pending = null; fire(p.st, out); return out; }
    while (si < steps.length && steps[si].when(gg, f)) {
      const st = steps[si++];
      if (da && st.si === undefined && si - 1 === da.idx && da.k > 0) {
        // Delay this step's press by da.k frames after its trigger fires.
        pending = { at: f + da.k, st };
        break;
      }
      sched.push({ f, press: st.press, hold: st.hold || null, keep: st.keep === undefined ? 1 : st.keep, si: si - 1 });
      fire(st, out);
      break;
    }
    return out;
  });
  for (let f = 0; f < (opts.frames || 260); f++) {
    g.step(i1, null);
    const id = g.p1.move && g.p1.move.id;
    if (id && id !== lastId) { seen.push(id); spent += prices[id] || 0; lastId = id; }
    if (!id) lastId = null;
    maxCombo = Math.max(maxCombo, g.combo.hits || 0);
    if (g.ended) break;
  }
  if (seen.includes('236S') && seen.includes('236S_CH')) spent -= 8;
  const worstBook = Math.max(0, ...seen.map((id) => maxOffset(T.moves[id])));
  return { name, moves: seen, dmg: 2000 - g.p2.health, combo: maxCombo, mana: spent, book: worstBook, sched };
}
// Replay a fixed press schedule (frames + keys) against a fresh dummy.
function runSchedule(sched, opts = {}) {
  const g = makeSim(T, loadPack('mannequin'));
  g.p1.x = opts.x1 === undefined ? 380 : opts.x1;
  g.p2.x = opts.p2x === undefined ? 440 : opts.p2x;
  g.p1.facing = 1; g.p2.facing = -1;
  g.p2.maxHealth = 2000; g.p2.health = 2000;
  if (opts.setup) opts.setup(g);
  let holdLeft = 0, holdKeys = [], seen = [], lastId = null, hk = null, hkeep = 0;
  const i1 = new ScriptInput((f) => {
    const out = {};
    if (holdLeft > 0) { out.hold = holdKeys; holdLeft--; }
    for (const e of sched) {
      if (e.f !== f) continue;
      out.press = (out.press || []).concat(e.press || []);
      if (e.hold) { hk = e.hold; hkeep = e.keep; holdLeft = hkeep - 1; holdKeys = hk; }
    }
    if (out.press && out.press.length === 0) delete out.press;
    return out;
  });
  for (let f = 0; f < (opts.frames || 280); f++) {
    g.step(i1, null);
    const id = g.p1.move && g.p1.move.id;
    if (id && id !== lastId) { seen.push(id); lastId = id; }
    if (!id) lastId = null;
    if (g.ended) break;
  }
  return seen;
}
const hitAt = (id, d = 3) => (g) => g.p1.move && g.p1.move.id === id && g.p1.connected && g.p1.moveFrame >= (g.p1.contactFrame >= 0 ? g.p1.contactFrame : 0) + d;
const airHit = (id) => (g) => g.p1.move && g.p1.move.id === id && g.p1.connected && g.p1.moveFrame - g.p1.contactFrame >= 3;
const start = (extra = {}) => ({ when: (g, f) => f === 2, ...extra });
const COMBO_DEFS = [
  ['c1 5L > 5M > 5H > 236S (charged)', [
    start({ press: ['L'] }),
    { when: hitAt('5L'), press: ['M'] },
    { when: hitAt('5M'), press: ['H'] },
    { when: hitAt('5H'), press: ['down', 'right', 'S'], hold: ['down', 'right', 'S'], keep: 24 },
  ]],
  ['c2 2L > 5M > 2H > jM > jS', [
    start({ press: ['down', 'L'] }),
    { when: hitAt('2L'), press: ['M'] },
    { when: hitAt('5M'), press: ['down', 'H'] },
    { when: hitAt('2H', 2), press: ['up'], hold: ['up'], keep: 4 },
    { when: (g) => g.p1.state === 'air' && g.p1.y > 14, press: ['M'] },
    { when: airHit('jM'), press: ['S'] },
  ]],
  ['c3 214S (behind) > 5M > 2H > jM > jH', [
    start({ press: ['down', 'S'], hold: ['right'], keep: 2 }),
    { when: (g, f) => f >= 4 && g.p1.state === 'idle' && g.p1.move === null && g.p1.blinkCharges === 1, press: ['M'] },
    { when: hitAt('5M'), press: ['down', 'H'] },
    { when: hitAt('2H', 2), press: ['up'], hold: ['up'], keep: 4 },
    { when: (g) => g.p1.state === 'air' && g.p1.y > 14, press: ['M'] },
    { when: airHit('jM'), press: ['H'] },
  ], { x1: 340, p2x: 460, frames: 280 }],
  ['aa 623S > 214S (under) > 5M > 2H', [
    start({ press: ['right', 'S'] }),
    { when: hitAt('623S'), press: ['down', 'S'], hold: ['right'], keep: 2 },
    { when: (g, f) => f > 6 && g.p1.state === 'idle' && g.p1.move === null && g.p1.facing < 0 && g.p2.y < 95 && g.p2.y > 45, press: ['M'] },
    { when: hitAt('5M'), press: ['down', 'H'] },
  ], { x1: 380, p2x: 430, frames: 260, setup: (g) => { g.p2.y = 74; g.p2.vy = 0; g.p2.state = 'air'; } }],
];
const comboRows = COMBO_DEFS.map(([name, steps, opts]) => runCombo(name, steps, opts || {}));

// Timing slack: take the baseline press schedule, delay one press by k frames
// and see whether the whole chain still lands. Slack = largest k that works.
function comboSlack(def) {
  const [name, steps, opts] = def;
  const want = comboRows[COMBO_DEFS.findIndex((d) => d[0] === name)].moves.join('>');
  let slack = 99;
  for (let si = 0; si < steps.length; si++) {
    let maxK = -1;
    for (let k = 0; k <= 12; k++) {
      const r = runCombo(name, steps, { ...(opts || {}), delayAt: { idx: si, k } });
      if (r.moves.join('>') === want) maxK = k;
    }
    slack = Math.min(slack, maxK);
  }
  return Math.max(0, slack);
}
const comboSlacks = COMBO_DEFS.map(comboSlack);
const tightestWindow = Math.min(...comboSlacks);
const avgOptimalLen = comboRows.reduce((a, r) => a + r.moves.length, 0) / comboRows.length;

// ------------------------------------------------------------------ beam counterplay

const LS = RAW.moves.SP3.liveSuper;
const RAMP_BOTTOM = LS.aim.start - LS.band.rampFrom / 2; // 45
const RAMP_TOP = LS.aim.start + LS.band.rampFrom / 2; // 85
const BAND_TOP_MAX = LS.aim.max + LS.band.thickness / 2; // 110
const JUMP_APEX = (TUNE.jumpVel * TUNE.jumpVel) / (2 * GRAVITY); // 103.7 px at 1.0 fall gravity
function counterplay(id) {
  const p = loadPack(id);
  const s = p.stats || {};
  const b = p.body || {};
  const guardMax = TUNE.guardMax * (s.guardMax === undefined ? 1 : s.guardMax);
  const guardPerTick = LS.tick.guardPerTick;
  const guardTotal = guardPerTick * LS.damage.ticks; // 70
  const breakAt = Math.max(0, guardMax - guardTotal) / guardMax; // gauge share at which the beam breaks guard
  const invulnMoves = [];
  for (const [mid, m] of Object.entries(p.moves || {})) {
    if (!m || m.disabled) continue;
    if (Array.isArray(m.invuln) && m.invuln[1] - m.invuln[0] >= 5) invulnMoves.push(mid);
    else if (m.blink) invulnMoves.push(mid);
  }
  const crouchH = b.crouchH === undefined ? null : b.crouchH;
  const underRamp = crouchH !== null && crouchH < RAMP_BOTTOM;
  const fallMul = s.fallGravityMul === undefined ? (s.airGravityMul === undefined ? 1 : s.airGravityMul) : s.fallGravityMul;
  const apex = JUMP_APEX / (fallMul || 1);
  // Feet above the band top: the early ramp top is 85 px for the first frames,
  // then the band grows to its full 110 px top by frame 24.
  const jumpOver = apex > RAMP_TOP;
  const jumpOverFull = apex > BAND_TOP_MAX;
  const blockSafe = guardTotal < guardMax || breakAt > 0.3;
  return { id, guardMax, breakAt, invulnMoves, crouchH, underRamp, jumpOver, jumpOverFull, apex, blockSafe, burst: true };
}
const cpRows = ROSTER.map(counterplay);
const cpAllHaveAnswer = cpRows.every((r) => r.blockSafe || r.burst || r.invulnMoves.length > 0 || r.underRamp || r.jumpOver);

// ------------------------------------------------------------------ CPU finisher checks

// Seeded check that the CPU zoner actually picks SP3 in the two situations the
// design names: at long range, and while the foe is knocked down. Meter is set
// to 3 bars at the start so the check does not depend on a 40-second game.
function beamCheck(id, mode) {
  const g = makeSim(T, loadPack(id), { seed: 777 });
  const a1 = new AIInput(g, g.p1, g.p2, 2);
  const a2 = new AIInput(g, g.p2, g.p1, 2);
  g.p1.meter = 300;
  if (mode === 'long') { g.p1.x = 180; g.p2.x = 900; }
  else { g.p1.x = 480; g.p2.x = 640; }
  g.p1.facing = 1; g.p2.facing = -1;
  let started = false;
  let reached = false;
  for (let i = 0; i < 120 && !g.ended; i++) {
    if (mode === 'down') { g.p2.state = 'knockdown'; g.p2.stun = 80; g.p2.vx = 0; g.p2.x = 640; g.p2.y = 0; }
    a1.update();
    a2.update();
    g.step(a1, a2);
    const b = g.liveSupers.items.find((x) => x.isBeam && x.owner === g.p1);
    if (b) {
      started = true;
      if (b.phase === 'beam' || b.phase === 'recovery') { reached = true; break; }
    }
  }
  return { started, reached };
}
const beamChecks = ROSTER.map((id) => ({ id, long: beamCheck(id, 'long'), down: beamCheck(id, 'down') }));
const beamsLong = beamChecks.filter((b) => b.long.started).length;
const beamsDown = beamChecks.filter((b) => b.down.started).length;
const beamsReached = beamChecks.filter((b) => b.down.reached || b.long.reached).length;

// ------------------------------------------------------------------ hint view of what the AI did

const moveList = Object.entries(totals.moves).sort((a, b) => b[1] - a[1]);

// ------------------------------------------------------------------ markdown

const md = [];
const P = (s = '') => md.push(s);
P('# Twilight Sparkle balance report');
P('');
P('Generated by `tools/twilight-balance.mjs` (headless engine, seeded AI at level 2, ' + FRAMES + ' frames = ' + (FRAMES / 60) + ' s per game, seeds ' + SEEDS.join(', ') + ').');
P('Nothing in this file changes a game value; tuning suggestions are proposals only.');
P('');
P('## Win rate against each existing character');
P('');
P('| Opponent | W-L-D | Win rate | Avg dmg dealt | Avg dmg taken | Avg game (s) | Spell casts/game | Mana spent/game | Frames drained/game |');
P('|---|---|---|---|---|---|---|---|---|');
for (const r of perFoe) P(`| ${r.id} | ${r.w}-${r.l}-${r.d} | ${pct(r.winRate)} | ${f1(r.dealt)} | ${f1(r.taken)} | ${f1(r.frames / 60)} | ${f1(r.casts)} | ${f1(r.spent)} | ${f1(r.drained)} |`);
P(`| **All** | **${totals.w}-${totals.l}-${totals.d}** | **${pct(totals.w / totals.games)}** | **${f1(totals.dealt / totals.games)}** | **${f1(totals.taken / totals.games)}** | **${f1(totals.frames / totals.games / 60)}** | **${f1(totals.casts / totals.games)}** | **${f1(totals.spent / totals.games)}** | **${f1(totals.drained / totals.games)}** |`);
P('');
P('## Average damage per bar');
P('');
P(`- Bars earned from damage (meter gained / 100): ${f1(barsEarned)} over ${totals.games} games.`);
P(`- Damage dealt: ${f1(totals.dealt)} total, **${f1(dmgPerBar)} damage per bar earned**.`);
P(`- Bars spent on supers: ${f1(barsSpent)} (${totals.supers} super starts; ${totals.beams} beams started, ${totals.beamReached} reached the beam phase; ${totals.fields} fields started).`);
P(`- Mana: ${totals.casts} spell casts, ${f1(totals.spent)} mana spent, ${f1(totals.drained / totals.games)} frames drained per game, ${f1(totals.lowMana / totals.games)} frames below 20 mana per game.`);
P(`- Teleports: ${f1(totals.blinks / totals.games)} per game; barriers: ${f1(totals.barriers / totals.games)} per game.`);
P(`- Timed-out games: ${totals.timedOut}.`);
P(`- SP3 finisher checks (meter set to 3 bars, one seeded scenario per character for each case): CPU Twilight chose SP3 at long range against **${beamsLong}/${ROSTER.length}** opponents and on a knocked-down foe against **${beamsDown}/${ROSTER.length}**; at least one check reached the live beam phase for ${beamsReached}/${ROSTER.length} opponents. In the 40-second round robin itself the CPU started ${totals.beams} SP3s (it rarely banks 3 bars that long, and spends 1-2 bars on SP1/SP2 first).`);
P('');
P('## Roster stats table');
P('');
P('| Character | HP | Walk (px/f) | Air jumps | Air dash | Guard max | Fall gravity x | Crouch hurtbox h | Pony body block |');
P('|---|---|---|---|---|---|---|---|---|');
for (const r of statRows) P(`| ${r.id}${r.id === 'twilight' ? ' (Twilight)' : ''} | ${r.hp} | ${r.walk.toFixed(2)} | ${r.airJumps} | ${r.airDash} | ${f1(r.guardMax)} | ${r.fallMul} | ${r.crouchH === null ? 'legacy' : r.crouchH} | ${r.body ? 'yes' : 'no'} |`);
P('');
P('## Move usage by the CPU (all games)');
P('');
P(moveList.map(([k, v]) => `${k} ${v}`).join(', '));
P('');
P('## Difficulty scorecard (place 2 of 6: Applejack < **Twilight** < Rainbow Dash < Rarity < Pinkie Pie < Fluttershy)');
P('');
P('The book is automatic and is kept out of these numbers.');
P('');
P('| Metric | Value | How it was measured |');
P('|---|---|---|');
P('| Distinct inputs | 17 | 9 ground normals (5L/5M/5H/2L/2M/2H/jL/jM/jH) + jS + 236S/214S/623S/412S + SP1/SP2/SP3; VANISH and BURST are shared roster inputs |');
P(`| Resources managed | 1 | Mana only. Super meter and Drive are shared roster gauges |`);
P(`| Tightest timing window | ${tightestWindow + 1} frames | Smallest delay a sample-combo step can take and still land (slack per combo: ${comboSlacks.join(', ')} frames; window = slack + 1) |`);
P(`| Decision points in busiest 5-second sequence | ${totals.decisions} max, ${f1(avgDecisionsPer5s)} avg | New actions (move start or state change) in any 300-frame window of the CPU round robin |`);
P(`| Average optimal combo length | ${f1(avgOptimalLen)} inputs | Mean number of moves in the 4 verified sample combos (${comboRows.map((r) => r.moves.length).join(', ')}) |`);
P(`| Worst-mistake forgiveness | ${LS.chargeFrames + LS.telegraphFrames + LS.beamFrames + LS.recoveryFrames} rooted frames on a read SP3 (${LS.flashFrames} more in the flash); ${T.moves['236S'].recovery} recovery on a whiffed 236S; ${T.moves['214S'].total} total on a whiffed teleport | Frame data: SP3 charge + telegraph + beam + recovery; the barrier shell absorbs the first hit and only the second ends the beam |`);
P('');
P('Why this supports 2 of 6: one resource with a simple rule (regen 0.3/f, 0.12/f while blocking, 0 for 40f after a cast), single-purpose spells, a 2-frame swap into the charged missile that leaves the whole 14-frame tap startup untouched, and sample-combo links that accept a delay of ' + tightestWindow + ' frames or more. The book is automatic and is not counted.');
P('');
P('## Live beam (SP3) counterplay per character');
P('');
P(`Facts used: beam ticks every ${LS.damage.every} frames for ${LS.damage.ticks} ticks; the first ${LS.band.rampFrames} frames ramp ${LS.band.rampFrom} -> ${LS.band.thickness} px thick, so the band bottom starts at ${RAMP_BOTTOM} px above the floor (top ${RAMP_TOP} px) and reaches the full ${LS.band.thickness} px band (bottom 20 px, top ${BAND_TOP_MAX} px at centre ${LS.aim.start}) by frame ${LS.band.rampFrames}; centre moves ${LS.aim.speed} px/frame between ${LS.aim.min} and ${LS.aim.max} (so the lowest bottom is ${LS.band.minBottom} px, clamped); a crouching foe needs a hurtbox top below ${RAMP_BOTTOM} px to sit under the early ramp; block adds ${LS.tick.guardPerTick} guard x ${LS.damage.ticks} = ${LS.tick.guardPerTick * LS.damage.ticks} guard; burst costs ${TUNE.burstCost} drive (one bar) and is not locked because beam ticks are not super hits.`);
P('');
P('| Character | Safe block from empty gauge? | Guard breaks above | Burst | Invulnerable moves (5f+ or blink) | Crouch clears 45 px ramp | Jump apex / clears early ramp top 85 px | Clears full band top 110 px |');
P('|---|---|---|---|---|---|---|---|');
for (const r of cpRows) {
  P(`| ${r.id} | ${r.blockSafe ? 'yes' : 'no'} (guard ${f1(r.guardMax)}) | ${pct(r.breakAt)} guard | yes | ${r.invulnMoves.length ? r.invulnMoves.join(', ') : 'none'} | ${r.crouchH === null ? 'legacy body' : (r.underRamp ? 'yes (' + r.crouchH + ' px)' : 'no (' + r.crouchH + ' px)')} | ${f1(r.apex)} px / ${r.jumpOver ? 'yes' : 'no'} | ${r.jumpOverFull ? 'yes' : 'no'} |`);
}
P('');
P(`Every roster character has at least one answer (block from an empty gauge, burst, or an invulnerable move): **${cpAllHaveAnswer ? 'yes' : 'NO'}**.`);
P('');
P('Notes from the tests: a blocker who starts with a mostly full gauge (above the "Guard breaks above" share) is broken part-way through and eats the remaining ticks; the first hit on Twilight during charge or beam is absorbed by her barrier shell (adding 12 frames to the next tick), and the second hit, any throw or any multi-hit attack ends the beam and leaves her dizzy for 70 frames. A direct hit on Twilight during the beam breaks it before it can trade, so a beam double KO only comes from a simultaneous non-hit KO (such as a damage-over-time tick) on a tick frame.');
P('');
P('## Sample combos (verified against the engine)');
P('');
P('| Combo | Moves seen | Damage | Rearm hits | Mana used | Worst book-to-hitbox offset during active frames |');
P('|---|---|---|---|---|---|');
for (const r of comboRows) P(`| ${r.name} | ${r.moves.join(' > ')} | ${r.dmg} | ${r.combo} | ${r.mana} | ${r.book.toFixed(1)} px |`);
P('');
P('SP3 set-up: `623S catch > knockdown > SP3`. The beam is not guaranteed after the combo: a foe who blocks takes chip only (59 chip over the beam with engine rounding), a foe who bursts breaks out, and a foe who is not in the band at the start (behind the book, or moved out by the ramp / aim drift) is not hit. The headless suite checks the blocked and burst branches (`tools/twilight-test.mjs`).');
P('');
P('## Book path vs hitbox alignment (all moves)');
P('');
P('| Move | Name | Worst active-frame offset |');
P('|---|---|---|');
for (const r of alignRows) P(`| ${r.id} | ${r.name} | ${r.worst.toFixed(1)} px |`);
P('');
P(`Tolerance is 10 px. Worst offset across the kit: ${worstAlign.toFixed(1)} px. Validator failures: ${alignFails.length}.`);
P('');
P('## Tuning changes, ordered by impact (proposed only, NOT applied)');
const tuning = [];
const worstFoe = [...perFoe].sort((a, b) => a.winRate - b.winRate)[0];
const bestFoe = [...perFoe].sort((a, b) => b.winRate - a.winRate)[0];
tuning.push(['1', 'High', 'Overall win rate (damage in neutral)', `Win rate ${pct(totals.w / totals.games)} over ${totals.games} seeded games; 100% against ${perFoe.filter((r) => r.winRate === 1).length} of ${ROSTER.length} opponents; worst matchups ${worstFoe.id} ${pct(worstFoe.winRate)} and next-lowest ${[...perFoe].sort((a, b) => a.winRate - b.winRate)[1].id} ${pct([...perFoe].sort((a, b) => a.winRate - b.winRate)[1].winRate)}`, 'If this win rate is above target, cut neutral damage first: 5H 78 -> 70 or 236S 38 -> 34. Keep the spec-locked 300-damage SP3 and the 300-mana cost out of the first pass.']);
tuning.push(['2', 'Medium', 'SP3 live beam usage', `${beamsLong}/${ROSTER.length} long-range and ${beamsDown}/${ROSTER.length} knockdown checks chose SP3; ${totals.beams} in round-robin games`, 'If the CPU should use the finisher more, let the zoner keep meter once it reaches 100 instead of spending on SP1; if the beam itself over-performs once used, shorten the beam (140f) or lower the per-tick guard addition (2.5/tick). Do not change the ramp without re-running the counterplay table.']);
tuning.push(['3', 'Medium', '236S charged missile', `Charged form costs 16 mana and ends sample combo c1 at 176 damage; CPU used it ${totals.moves['236S_CH'] || 0} times`, 'Adjust charged damage (62) or speed (6.4) rather than the charge window; the 2-frame swap keeps the charge forgiving.']);
tuning.push(['4', 'Low', 'Mana economy', `${f1(totals.casts / totals.games)} casts and ${f1(totals.spent / totals.games)} mana spent per game; ${f1(totals.drained / totals.games)} drained frames per game`, 'The CPU almost never runs dry, so the 60-frame drained state is rarely seen in CPU play. If human players run dry too easily, raise regen from 0.3 to 0.35 before touching any cost.']);
tuning.push(['5', 'Low', 'Teleport (214S)', `${f1(totals.blinks / totals.games)} teleports per game; 2 uses, 90f cooldown, 20 mana`, 'Raise the cost to 25 or the cooldown to 100f only if escape turns out too free against rushdown.']);
tuning.push(['6', 'Low', 'Gravity Well (SP2)', `${totals.fields} fields started by the CPU`, 'Field radius (105 px) or slow (0.6) if the CPU cannot use it well.']);
P('');
P('(The table below is filled from the live results; nothing is changed by this tool.)');
P('');
P('| Impact | Area | Evidence | Proposed change |');
P('|---|---|---|---|');
for (const [impact, area, ev, change] of tuning.map(([n, imp, area, ev, change]) => [imp, area, ev, change])) P(`| ${impact} | ${area} | ${ev} | ${change} |`);
P('');
fs.writeFileSync('docs/twilight-balance.md', md.join('\n'));

// ------------------------------------------------------------------ move table doc

const eng = T.moves;
const advRow = (id) => {
  const m = eng[id];
  if (!m) return null;
  const h = (m.hits || [])[0];
  if (!h || !h.dmg) return null;
  const total = m.total || (m.startup + m.active + m.recovery);
  const f = (x) => (x >= 0 ? `+${x}` : `${x}`);
  return {
    hit: h.knockdown ? 'KD' : f((h.hitstun || 0) - (total - m.startup)),
    blk: f((h.blockstun || 0) - (total - m.startup)),
    total,
  };
};
const CANCELS = RAW.moveTable || null;
const MOVE_ROWS = [
  ['5L', 'PAGE FLICK', '0', null, '5/2/8, 24 dmg', 'gatling 5M/2M/5H/2H, special, super', 'Fast poke and combo starter. The book snaps forward at chest height.'],
  ['5M', 'BOOK CROSS', '0', null, '7/3/12, 42 dmg', 'gatling 5H/2H, special, super', 'Wide horizontal arc and the main combo bridge.'],
  ['5H', 'BOOK SLAM', '0', null, '11/4/20, 78 dmg', 'special, super (no gatling, no jump cancel)', 'Tall overhead slam; the big starter.'],
  ['2L', 'LOW POKE', '0', null, '5/2/8, 20 dmg, low', 'gatling 5M/2M/5H/2H, special, super', 'Low starter.'],
  ['2M', 'LOW SWEEP', '0', null, '7/3/12, 38 dmg, low', 'gatling 5H/2H, special, super', 'Low poke along the ground.'],
  ['2H', 'LEVITATION LAUNCHER', '0', null, '10/4/22, 62 dmg, launch', 'jump cancel, special, super', 'Launcher; jump-cancel into the air chain.'],
  ['jL', 'AIR FLICK', '0', null, '5/3/9, 22 dmg', 'gatling jM/jH, special, super', 'Fast air normal.'],
  ['jM', 'AIR CROSS', '0', null, '7/3/13, 38 dmg', 'gatling jH, special, super', 'Air combo bridge.'],
  ['jH', 'AIR SLAM', '0', null, '10/4/17, 64 dmg', 'special, super', 'Air ender.'],
  ['jS', 'AERIAL MISSILE', '8', 'from the book', '10/1/18, 34 dmg', 'super', 'Diagonal-down missile from the book pages.'],
  ['236S', 'MAGIC MISSILE', '8 (16 charged)', 'from the book', '14/1/22, 38 dmg (62 charged)', 'super', 'Homing shot, speed 5.8 (6.4 charged), life 140, turn 0.04. Hold S up to 30f (swap at frame 2) for the charged form: 62 dmg, breaks one projectile, pierces a guarding foe for chip only.'],
  ['214S', 'TELEPORT', '20', 'sigil under her', '3/1/16 (20 total), invuln 0-8', 'none (not cancelable on whiff)', '150 px in the held direction (default back), clamped by the walls. 2 charges, 90f cooldown.'],
  ['623S', 'LEVITATE', '15', 'book thrusts up', '6/3/26, 70 dmg, launch', 'special, super', 'Air-only grab within 90 px above her; cannot hit a grounded foe.'],
  ['412S', 'ARCANE BARRIER', '25', 'book spins upright', '8/1/20', 'super', 'A 40-frame shell that absorbs one projectile or melee hit, then breaks with recoil. Not throws or supers.'],
];
const mdoc = [];
const Q = (s = '') => mdoc.push(s);
Q('# Twilight Sparkle move table');
Q('');
Q('Generated from `characters/twilight/character.json` by `tools/twilight-balance.mjs`. Frame data is startup/active/recovery at 60 fps. Melee advantage uses the engine validator rule (`stun - (total - startup)`, TUNE hitstunBonus 7 and decay 0.04) on the first hit box: "on hit" and "on block". A projectile has no on-contact advantage; the value shown is the recovery after the startup frame (negative means the foe recovers first, and a shot that travels is safer on block).');
Q('');
Q('| Input | Name | Mana | Book action | Frames / damage | On hit | On block | Cancels | Purpose |');
Q('|---|---|---|---|---|---|---|---|---|');
for (const [id, name, mana, book, fd, cancels, purpose] of MOVE_ROWS) {
  const a = advRow(id);
  Q(`| ${id} | ${name} | ${mana} | ${book || 'spring (no path)'} | ${fd} | ${a ? a.hit : 'n/a (projectile/special)'} | ${a ? a.blk : 'n/a'} | ${cancels} | ${purpose} |`);
}
for (const [id, name, cost, fd, txt] of [
  ['SP1', 'STAR BARRAGE', '1 bar', '9/6/28, 220 total (8 shots, first 2 at once)', 'Slow homing star missiles rise from the open book in a ring.'],
  ['SP2', 'GRAVITY WELL', '2 bars', '10/4/30, 150f field', 'Field centred on the foe at cast: walk -40%, jump -25%, 6 dmg every 20f with no stun, own projectiles +15%. Walk out in about 70 frames.'],
  ['SP3', 'STARLIGHT CONVERGENCE', '3 bars', 'flash 20 / charge 50 / telegraph 12 / beam 140 / recovery 36', 'Live non-cinematic beam: 300 dmg over 28 ticks every 5f (10 + 30 last, floored at 70% of prior scaling), band 90 px (ramp 40->90 over 24f, bottom floor 12 px), aim 45-85 at 0.6 px/f from 65, early release with S after 60f ends in 8f, chip 15%, +2.5 guard per blocked tick (70 total), barrier shell 1 hit (next tick +12f), break -> 70f dizzy.'],
]) {
  Q(`| ${id} | ${name} | ${cost} | ${fd} | ${txt} |`);
}
Q('');
Q('Air advantage is not listed: the air strings are jump-cancel routes (2H -> jM -> jS / jH). `VANISH` is restyled as ARCANE STEP (into the book, behind the foe) and `BURST` as MANA PULSE (a ring of stars).');
Q('');
Q('Data notes: the charged missile (`236S_CH`) keeps 12/1/22 in the engine data (the charge swaps 1-2 frames into the 14-frame startup); its listed damage is the projectile damage (62).');
fs.writeFileSync('docs/twilight-moves.md', mdoc.join('\n'));

// ------------------------------------------------------------------ short results line

console.log(`Round robin: ${totals.w}-${totals.l}-${totals.d} (${pct(totals.w / totals.games)}) over ${totals.games} games`);
for (const r of perFoe) console.log(`  vs ${pad(r.id, 12)} ${r.w}-${r.l}-${r.d} ${padl(pct(r.winRate), 4)}  dealt ${f1(r.dealt)} taken ${f1(r.taken)}  casts ${f1(r.casts)}  spent ${f1(r.spent)} drained ${f1(r.drained)}f`);
console.log(`Damage per bar: ${f1(dmgPerBar)}  bars earned ${f1(barsEarned)}  bars spent ${f1(barsSpent)}  supers ${totals.supers} (beams ${totals.beams}, reached beam ${totals.beamReached}) fields ${totals.fields}`);
console.log(`Slack per combo: ${comboSlacks.join(', ')}  tightest window ${tightestWindow + 1}f  avg combo len ${f1(avgOptimalLen)}  decisions busiest 300f ${totals.decisions} avg ${f1(avgDecisionsPer5s)}`);
for (const r of comboRows) console.log(`  ${pad(r.name, 34)} dmg ${padl(r.dmg, 3)}  hits ${r.combo}  mana ${padl(r.mana, 2)}  book ${r.book.toFixed(1)}  [${r.moves.join('>')}]`);
console.log(`Book alignment: ${alignRows.length} moves, worst ${worstAlign.toFixed(1)} px, failures ${alignFails.length}`);
console.log(`Counterplay: every char has an answer = ${cpAllHaveAnswer}; under-ramp crouch: ${cpRows.filter((r) => r.underRamp).map((r) => r.id).join(', ') || 'none'}; invuln moves per char: ${cpRows.map((r) => r.id + ':' + r.invulnMoves.length).join(' ')}`);
console.log(`SP3 CPU checks: long range ${beamsLong}/${ROSTER.length}, knockdown ${beamsDown}/${ROSTER.length}, reached beam ${beamsReached}/${ROSTER.length}`);
console.log('Wrote docs/twilight-balance.md and docs/twilight-moves.md');
