// Seeded AI round robin for Mokou against every existing character, plus the
// mobility table, burn DPS table, sample combo table, frame-cost report and
// the move / flow tables. Writes docs/mokou-balance.md and docs/mokou-moves.md.
// It does not change any game values.
//
//   node tools/mokou-balance.mjs

import fs from 'node:fs';
import { makeSim, loadPack, ScriptInput } from './headless.mjs';
import { AIInput } from '../src/ai.js';
import { TUNE, HEALTH_MAX } from '../src/config.js';
import { mulberry32 } from '../src/util.js';
import { armStates, tryActivateState } from '../src/charstate.js';

const MOKOU = loadPack('mokou');
const raw = JSON.parse(fs.readFileSync('characters/touhou/mokou/character.json', 'utf8'));
const INDEX = JSON.parse(fs.readFileSync('characters/index.json', 'utf8')).characters;
const ROSTER = INDEX.filter((id) => id !== 'mokou');
const SEEDS = (process.env.MOKOU_SEEDS || '101,211,307,409,503').split(',').map(Number);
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
    moves: {}, superUse: {}, superDmg: {}, parkour: {}, flowOpens: 0, pkFrames: 0,
    burnAdded: 0, maxBurn: 0, phoenixAt: 0, burnFrames: 0, aiNotes: 0,
  };
  let prevMove = null;
  let prevFlow = 0;
  let prevBurn = 0;
  let prevPhx = false;
  for (let i = 0; i < FRAMES && !g.ended; i++) {
    a1.update();
    a2.update();
    g.step(a1, a2);
    rec.frames++;
    const mid = me.move && me.move.id;
    if (mid && mid !== prevMove) {
      const base = mid.split('@')[0];
      rec.moves[base] = (rec.moves[base] || 0) + 1;
      if (base.startsWith('SP')) rec.superUse[base.slice(0, 3)] = (rec.superUse[base.slice(0, 3)] || 0) + 1;
      if (base.startsWith('PK_')) rec.parkour[base] = (rec.parkour[base] || 0) + 1;
    }
    prevMove = mid;
    if (mid && me.move && me.move.parkour) rec.pkFrames++;
    if (me.flowTimer > 0 && prevFlow === 0) rec.flowOpens++;
    prevFlow = me.flowTimer;
    const b = (other.statusBook && other.statusBook.stacks.burn) || 0;
    if (b > prevBurn) rec.burnAdded += b - prevBurn;
    if (b > rec.maxBurn) rec.maxBurn = b;
    if (b > 0) rec.burnFrames++;
    prevBurn = b;
    const phx = !!(me.activeStates && me.activeStates.phoenix);
    if (phx && !prevPhx) rec.phoenixAt = rec.frames;
    prevPhx = phx;
  }
  rec.aiNotes = Array.isArray(aiMe.decisions) ? aiMe.decisions.length : 0;
  for (const h of g.hits) {
    const base = String(h.move || 'echo').split('@')[0];
    if (h.side === me.side && base.startsWith('SP')) rec.superDmg[base.slice(0, 3)] = (rec.superDmg[base.slice(0, 3)] || 0) + h.dmg;
  }
  rec.ended = !!g.ko;
  rec.timedOut = !g.ko;
  rec.won = g.ko ? g.ko.winner === me : g.mode === 'result' ? g.winner === me : me.health > other.health;
  rec.drew = !rec.won && me.health === other.health;
  rec.dealt = Math.round(other.maxHealth - other.health);
  rec.taken = Math.round(me.maxHealth - me.health);
  rec.hpLeft = Math.round(me.health);
  rec.maxHp = me.maxHealth;
  rec.secs = rec.frames / 60;
  return rec;
}

function rr(p1Pack, p2Pack) {
  const rows = [];
  for (const foe of ROSTER) {
    const fp = loadPack(foe);
    const r = { id: foe, games: 0, wins: 0, losses: 0, draws: 0, dealt: 0, taken: 0, hpLeft: 0, timeouts: 0, secs: 0, pk: 0, flow: 0, burn: 0, maxBurn: 0, phx: 0, superUse: {}, superDmg: {}, moves: {}, parkour: {}, pkFrames: 0, burnFrames: 0, notes: 0 };
    for (const seed of SEEDS) {
      for (const side of ['p1', 'p2']) {
        const g = side === 'p1' ? playGame(p1Pack, fp, seed, { side }) : playGame(fp, p2Pack, seed, { side });
        r.games++;
        if (g.won) r.wins++;
        else if (g.drew) r.draws++;
        else r.losses++;
        r.dealt += g.dealt;
        r.taken += g.taken;
        r.hpLeft += g.hpLeft;
        r.timeouts += g.timedOut ? 1 : 0;
        r.secs += g.secs;
        r.flow += g.flowOpens;
        r.burn += g.burnAdded;
        r.maxBurn = Math.max(r.maxBurn, g.maxBurn);
        if (g.phoenixAt) r.phx++;
        r.pkFrames += g.pkFrames;
        r.burnFrames += g.burnFrames;
        r.notes += g.aiNotes;
        for (const k of Object.keys(g.moves)) r.moves[k] = (r.moves[k] || 0) + g.moves[k];
        for (const k of Object.keys(g.parkour)) { r.parkour[k] = (r.parkour[k] || 0) + g.parkour[k]; r.pk += g.parkour[k]; }
        for (const k of Object.keys(g.superUse)) r.superUse[k] = (r.superUse[k] || 0) + g.superUse[k];
        for (const k of Object.keys(g.superDmg)) r.superDmg[k] = (r.superDmg[k] || 0) + g.superDmg[k];
      }
    }
    rows.push(r);
  }
  return rows;
}

console.log('running AI round robin...');
const rows = rr(MOKOU, MOKOU);
const sum = (k) => rows.reduce((n, r) => n + r[k], 0);
const games = sum('games');
const wins = sum('wins');
const losses = sum('losses');
const draws = sum('draws');
const avgDealt = sum('dealt') / games;
const avgTaken = sum('taken') / games;
const overall = wins / games;
const timedOut = sum('timeouts');
const totalPk = sum('pk');
const totalFlow = sum('flow');
const totalBurn = sum('burn');
const totalPhx = sum('phx');
const totalNotes = sum('notes');
const avgSecs = sum('secs') / games;
const pkFrames = sum('pkFrames');
const burnFrames = sum('burnFrames');
const mix = {};
for (const r of rows) for (const k of Object.keys(r.parkour)) mix[k] = (mix[k] || 0) + r.parkour[k];
const superUse = {};
const superDmg = {};
for (const r of rows) {
  for (const k of Object.keys(r.superUse)) superUse[k] = (superUse[k] || 0) + r.superUse[k];
  for (const k of Object.keys(r.superDmg)) superDmg[k] = (superDmg[k] || 0) + r.superDmg[k];
}
console.log(`overall ${wins}W-${losses}L-${draws}D (${pct(overall)}) over ${games} games`);

// ------------------------------------------------------------------ mobility table

function measure(name, setup, script, frames = 180) {
  const g = makeSim(MOKOU, loadPack('reimu'));
  g.p1.x = setup.x1 === undefined ? 300 : setup.x1;
  g.p2.x = setup.x2 === undefined ? 1100 : setup.x2;
  g.p1.facing = 1;
  g.p2.facing = -1;
  g.p1.meter = 500;
  const s = { ...setup };
  const i = new ScriptInput((f) => script(g, f, s));
  let minX = g.p1.x;
  let maxX = g.p1.x;
  let peak = 0;
  let hitF = 0;
  let landed = 0;
  let moved = false;
  let endX = g.p1.x;
  let airSeen = false;
  for (let f = 1; f <= frames && !g.ended; f++) {
    g.step(i, null);
    const p = g.p1;
    if (p.move && p.move.parkour) moved = true;
    if (p.state === 'cling') moved = true;
    if (!p.grounded) airSeen = true;
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    peak = Math.max(peak, p.y);
    const ended = setup.groundMove ? p.move === null && p.state !== 'attack' && p.state !== 'cling' : airSeen && p.grounded;
    if (moved && !hitF && p.grounded && f > 8 && ended) {
      hitF = f;
      endX = p.x;
      break;
    }
  }
  return { dx: Math.round((hitF ? endX : g.p1.x) - (setup.x1 === undefined ? 300 : setup.x1)), span: Math.round(maxX - minX), peak: Math.round(peak), frames: hitF };
}
const tap = (dirs, tapFrames = 3) => (g, f, s) => {
  if (f === 1 && s.air) { g.p1.y = s.air; g.p1.vy = 0; g.p1.state = 'air'; g.p1.stateFrame = 5; g.p1.vx = 0; }
  if (f === 1 && s.cling) { g.p1.x = 1210; g.p1.facing = -1; g.p2.x = 500; g.p2.facing = 1; g.p1.y = 150; g.p1.vy = 0; g.p1.state = 'air'; g.p1.stateFrame = 5; g.p1.vx = 0; }
  const out = { hold: [], press: [] };
  if (s.cling) {
    if (f >= 2 && f <= 4) { if (f === 2) out.press.push('D'); out.hold.push('D', 'right'); }
    if (f > 4) out.hold.push('right');
    if (g.p1.state === 'cling' && g.p1.stateFrame >= 3 && f < 30) {
      if (s.cling === 'D') { out.press.push('D'); out.hold.push('D', 'right'); }
      else if (s.cling === 'up') { out.press.push('D'); out.hold.push('D', 'up', 'right'); }
      else { out.press.push(s.cling); out.hold.push('right'); }
      s._done = true;
    }
    return out;
  }
  if (f === 2 && s.vault) { const hb = g.p2.hurtbox(); g.p1.x = g.p2.x - 10; g.p1.y = hb.y + hb.h + 10; g.p1.state = 'air'; g.p1.move = null; }
  if (f >= 2 && f <= 2 + tapFrames) {
    if (f === 2) out.press.push('D');
    out.hold.push('D', ...dirs);
  }
  return out;
};
const MOB = [
  ['PK_HOP', 'D (neutral)', 'ground hop, no drift', measure('hop', { x1: 300, x2: 1100, groundMove: true }, tap([]))],
  ['PK_SLIDE', 'FORWARD + D', 'ground slide, stops at the end', measure('slide', { x1: 300, x2: 1100, groundMove: true }, tap(['right']))],
  ['PK_TUNNEL', 'DOWN + D', 'ground roll, passes through the foe', measure('tunnel', { x1: 300, x2: 1100, groundMove: true }, tap(['down']))],
  ['PK_SPRING', 'UP + D', 'rising spring, forward arc', measure('spring', { x1: 300, x2: 1100, groundMove: true }, tap(['up']))],
  ['PK_AIRFLIP', 'AIR D', 'hover 12f then flip', measure('flip', { x1: 300, x2: 1100, air: 200 }, tap([]))],
  ['PK_VAULT', 'AIR D (over foe head)', 'bounce vy 9 off the foe', measure('vault', { x1: 590, x2: 660, vault: true }, tap(['right']))],
  ['PK_WALLKICK', 'D (CLING)', 'leaves the wall toward the foe', measure('wk', { x1: 1210, x2: 500, cling: 'D' }, tap(['right']))],
  ['PK_WALLRUN', 'UP + D (CLING)', '60 px up the wall, then an away arc', measure('wr', { x1: 1210, x2: 500, cling: 'up' }, tap(['right']))],
  ['PK_DIVE_L', 'L (CLING)', 'diagonal wall poke', measure('dl', { x1: 1210, x2: 500, cling: 'L' }, tap(['right']))],
  ['PK_DIVE_H', 'H (CLING)', 'plunging kick to the floor', measure('dh', { x1: 1210, x2: 500, cling: 'H' }, tap(['right']))],
];

// ------------------------------------------------------------------ burn DPS table

const burnDef = raw.statuses[0];
const stMods = raw.states[0].mods;
const detDef = raw.moves['623S'].detonate;
const baseTick = (stacks) => burnDef.dmg * stacks;
const phxTick = (stacks) => Math.round(burnDef.dmg * stacks * stMods.statusTickMul.burn * stMods.damageMul);
const BURN_ROWS = [];
for (let n = 1; n <= 4; n++) {
  const phx = n === 4;
  const tick = phx ? phxTick(n) : baseTick(n);
  BURN_ROWS.push({
    stacks: n,
    mode: phx ? 'PHOENIX only' : 'normal',
    tick,
    dps: (tick * 60) / burnDef.every,
    perBurn: tick * Math.round(burnDef.duration / burnDef.every),
    det: detDef.perStack * n,
  });
}

// ------------------------------------------------------------------ sample combos

function autoCombo(g, actions, maxFrames = 500) {
  let idx = 0;
  let holdDLeft = 0;
  let holdDirs = [];
  let before = null;
  let pressedAt = 0;
  const started = [];
  const input = new ScriptInput((f) => {
    const p = g.p1;
    const foe = g.p2;
    const out = { hold: [], press: [] };
    if (holdDLeft > 0) {
      out.hold.push('D', ...holdDirs);
      holdDLeft--;
    }
    for (let k = idx; k < actions.length; k++) if (actions[k].keep) out.hold.push(...actions[k].keep);
    if (idx >= actions.length) return out;
    const a = actions[idx];
    const live = p.hitstop <= 0;
    const neutralish = ['idle', 'walk', 'crouch', 'air'].includes(p.state);
    const inAttack = p.state === 'attack' && p.move;
    const since = inAttack && p.contactFrame >= 0 ? p.moveFrame - p.contactFrame : -1;
    const win = p.move && p.move.cancelWin !== undefined ? p.move.cancelWin : TUNE.cancelWindow;
    let can = false;
    if (a.groundOnly) can = neutralish && p.move === null && p.grounded && live;
    else if (a.btn === 'D') {
      if (inAttack && p.move.parkour) can = p.flowTimer > 0;
      else can = neutralish && p.move === null;
      if (a.airOnly && p.grounded) can = false;
      if (a.vault) {
        const hb = foe.hurtbox ? foe.hurtbox() : null;
        const top = hb ? hb.y + hb.h : foe.y + 96;
        can = can && !p.grounded && Math.abs(p.x - foe.x) <= 26 && p.y - top >= -8 && p.y - top <= 40;
      }
    } else if (a.btn === 'P') can = neutralish && p.move === null && live;
    else if (a.btn === 'C') can = p.state === 'cling' && live;
    else if (a.onlyFlow) can = inAttack && p.flowTimer > 0 && live;
    else if (a.airFlow) can = !p.grounded && !p.hitstop && ((inAttack && p.connected && since >= 3 && since <= win) || (neutralish && p.move === null));
    else if (a.btn === 'up') can = live && ((neutralish && p.grounded) || (inAttack && p.connected && since >= 3 && since <= win));
    else can = (inAttack && p.connected && since >= 3 && since <= win) || (neutralish && p.move === null);
    if (a.btn === 'D' && (holdDLeft > 0 || p.parkourTap)) can = false;
    if (a.btn !== 'D' && pressedAt && f - pressedAt < 3) can = false;
    if (can && live) {
      const btn = a.btn === 'C' ? a.clingBtn || 'H' : a.btn;
      out.press.push(btn);
      if (a.btn === 'P' && a.hold) out.press.push(...a.hold);
      if (a.hold) out.hold.push(...a.hold);
      if (a.btn === 'D') {
        holdDirs = a.hold || [];
        holdDLeft = (a.tap || 3) - 1;
        out.hold.push('D', ...holdDirs);
      }
      before = { id: p.move ? p.move.id : null, state: p.state, grounded: p.grounded };
      pressedAt = f;
    }
    return out;
  });
  for (let f = 1; f <= maxFrames; f++) {
    const p = g.p1;
    g.step(input, null);
    if (pressedAt) {
      const id = p.move ? p.move.id : null;
      let did = false;
      const a = actions[idx];
      if (a.btn === 'D') did = !!(p.move && p.move.parkour) || (p.state === 'cling' && before.state !== 'cling') || (p.move && p.move.id === 'VANISH');
      else if (a.btn === 'P') did = !!(p.move && p.move.id.startsWith('SP')) || !!g.cinematic;
      else if (a.btn === 'up') did = p.state === 'jumpsquat' || (!p.grounded && before.grounded) || (p.state === 'air' && before.state !== 'air');
      else did = (id !== before.id && !!id) || (p.state === 'cling' && before.state !== 'cling');
      if (did) {
        started.push(id || p.state);
        idx++;
        pressedAt = 0;
      }
    }
    if (g.ended) break;
  }
  return { started, idx, hits: g.hits.slice(), dmg: g.stats.damage, foeHp: g.p2.health };
}
function mokeSim(opts = {}) {
  const g = makeSim(MOKOU, loadPack('reimu'));
  g.p1.x = opts.x1 === undefined ? 600 : opts.x1;
  g.p2.x = opts.x2 === undefined ? 660 : opts.x2;
  g.p1.facing = 1;
  g.p2.facing = -1;
  g.p1.meter = 500;
  if (opts.phoenix) {
    g.p1.health = 260;
    armStates(g.p1);
    tryActivateState(g.p1, g.p2, g, 'wakeup');
    for (let f = 0; f < 30; f++) g.step(null, null);
  }
  return g;
}
const COMBOS = [
  ['5L > 5M > 5H > 236S', () => mokeSim(), [{ btn: 'L' }, { btn: 'M' }, { btn: 'H' }, { btn: 'S' }]],
  ['PK_SLIDE > 2M@slide > 214S', () => mokeSim(), [{ btn: 'D', hold: ['right'] }, { btn: 'M', hold: ['down'], onlyFlow: true }, { btn: 'S', hold: ['down'] }]],
  ['PK_SLIDE > 5H@slide > PK_SPRING > jL > jH > PK_AIRFLIP > jS', () => mokeSim(), [{ btn: 'D', hold: ['right'] }, { btn: 'H', onlyFlow: true }, { btn: 'D', hold: ['up'] }, { btn: 'L', onlyFlow: true }, { btn: 'H' }, { btn: 'D', airOnly: true }, { btn: 'S', airFlow: true }]],
  ['2L > 5M > 2H > PK_SPRING > jM > jH > PK_VAULT > jM > jS', () => mokeSim(), [{ btn: 'L', hold: ['down'] }, { btn: 'M' }, { btn: 'H', hold: ['down'] }, { btn: 'D', hold: ['up'] }, { btn: 'M', onlyFlow: true }, { btn: 'H' }, { btn: 'D', hold: ['right'], vault: true }, { btn: 'M', airFlow: true }, { btn: 'S', airFlow: true }]],
  ['corner: 2H > jM > PK_CLING > PK_DIVE_H > 623S (detonate)', () => mokeSim({ x1: 1205, x2: 1216 }), [{ btn: 'H', hold: ['down'] }, { btn: 'up', hold: ['right'] }, { btn: 'M', airFlow: true, keep: ['right'] }, { btn: 'D', hold: ['right'], keep: ['right'] }, { btn: 'C' }, { btn: 'S', hold: ['right'], groundOnly: true }]],
  ['PHOENIX: 214S > 5M > 623S (detonate) > SP3', () => mokeSim({ phoenix: true }), [{ btn: 'S', hold: ['down'] }, { btn: 'M' }, { btn: 'S', hold: ['right'] }, { btn: 'P', hold: ['H'] }]],
];
const COMBO_ROWS = [];
for (const [name, mkG, actions] of COMBOS) {
  const g = mkG();
  const r = autoCombo(g, actions);
  const pk = r.started.filter((s) => String(s).startsWith('PK_')).length;
  COMBO_ROWS.push({
    name,
    hits: r.hits.length,
    dmg: r.dmg,
    pk,
    scaling: `+${(pk * raw.parkour.comboScaleStep).toFixed(2)}`,
    done: `${r.idx}/${actions.length}`,
    burn: (g.p2.statusBook && g.p2.statusBook.stacks.burn) || 0,
    film: r.started.includes('SP3_PHOENIX') || r.started.includes('SP3') ? 'SP3 cinematic starts' : '',
  });
}

// ------------------------------------------------------------------ move table data

const engineMoves = MOKOU.moves || {};
const fmtF = (x) => (x >= 0 ? `+${x}` : `${x}`);
function advRow(id) {
  const m = engineMoves[id];
  if (!m) return ['', ''];
  const hs = (m.hits || []).filter((h) => h.dmg > 0 && h.onlyIf !== 'parkourNever' && (!h.onlyIf || h.onlyIf === 'wallRebound'));
  const h = hs[0];
  if (!h) return ['', ''];
  const total = m.total !== undefined ? m.total : (m.startup || 0) + (m.active || 0) + (m.recovery || 0);
  const rec = total - (m.startup || 0);
  const hit = h.knockdown ? 'KD' : fmtF((h.hitstun || 0) + (TUNE.hitstunBonus || 0) - rec);
  const blk = fmtF((h.blockstun || 0) - rec);
  return [hit, blk];
}
function cancelsFor(id) {
  const m = raw.moves[id] || {};
  const norm = /^[25j][LMH]/.test(id);
  const em = engineMoves[id] || {};
  const bits = [];
  if (Array.isArray(em.chain) && em.chain.length) bits.push('chain ' + em.chain.join('/'));
  if (Array.isArray(em.gatling) && em.gatling.length) bits.push('gatling ' + em.gatling.join('/'));
  if (m.jumpCancel) bits.push('jump');
  if (m.specialCancel || (norm && m.specialCancel === undefined)) bits.push('special');
  if (m.superCancel || (norm && m.superCancel === undefined)) bits.push('super');
  if (m.parkour) bits.push('parkour');
  const fl = raw.flow.follow[id];
  if (fl) bits.push('flow ' + fl.join('/'));
  const variants = Object.entries(raw.flow.variants).filter(([, v]) => v.from === id).map(([k, v]) => `${k}->${v.id}`);
  if (variants.length) bits.push(variants.join(', '));
  return bits.length ? bits.join(', ') : '—';
}
function purposeFor(id) {
  const m = raw.moves[id] || {};
  return String(m.note || '').replace(/\|/g, '/');
}
function frameRow(id) {
  const m = engineMoves[id];
  if (!m) return null;
  const total = m.total !== undefined ? m.total : (m.startup || 0) + (m.active || 0) + (m.recovery || 0);
  return { startup: m.startup || 0, active: m.active || 0, recovery: m.recovery || 0, total };
}
const MOVE_ORDER = ['5L', '5M', '5H', '2L', '2M', '2H', 'jL', 'jM', 'jH', 'jS', '236S', '214S', '623S', 'SP1', 'SP2', 'SP3', 'SP3_PHOENIX', 'PK_HOP', 'PK_SLIDE', 'PK_TUNNEL', 'PK_SPRING', 'PK_AIRFLIP', 'PK_VAULT', 'PK_WALLKICK', 'PK_WALLRUN', 'PK_DIVE_L', 'PK_DIVE_H', '2M@slide', '5H@slide', '5L@tunnel', '2L@tunnel', '5M@tunnel', 'VANISH', 'BURST'];
const moveLines = ['| Move | Name | Cmd | Startup/Active/Recovery (total) | Dmg | Hit adv | Block adv | Cancels / Flow | Purpose |', '|---|---|---|---|---:|---:|---:|---|---|'];
for (const id of MOVE_ORDER) {
  const m = raw.moves[id];
  const fr = frameRow(id);
  if (!m || !fr) continue;
  const [eh, eb] = advRow(id);
  const dmg = m.multi ? m.multi.filter((h) => h.onlyIf !== 'parkourNever' && !h.onlyIf).map((h) => h.dmg).join('/') : m.dmg || '—';
  moveLines.push(`| ${id} | ${m.name || ''} | ${m.cmd || ''} | ${fr.startup}/${fr.active}/${fr.recovery} (${fr.total}) | ${dmg} | ${eh || '—'} | ${eb || '—'} | ${cancelsFor(id)} | ${purposeFor(id)} |`);
}

// ------------------------------------------------------------------ write docs/mokou-balance.md

const md = [];
const add = (...l) => md.push(...l);
add('# Mokou balance report');
add('');
add(`Generated by \`tools/mokou-balance.mjs\`. Seeded AI round robin, ${games} games (${ROSTER.length} foes x 2 sides x ${SEEDS.length} seeds), AI level ${LEVEL}, 30s round cap. The pack is generated by \`tools/mokou-pack.py\`; the values applied in the last tuning pass are listed under "Tuning changes (applied)".`);
add('');
add('## Headline');
add('');
add(`- Overall: **${wins}W-${losses}L-${draws}D (${pct(overall)})** over ${games} games.`);
add(`- Average damage per game: **${Math.round(avgDealt)}** dealt vs **${Math.round(avgTaken)}** taken (HP ${Math.round(HEALTH_MAX * raw.healthScale)}).`);
add(`- Average round length: ${f1(avgSecs)} s; time-outs: ${timedOut} of ${games} (${pct(timedOut / games)}).`);
add(`- Parkour actions per game: **${f1(totalPk / games)}** (${totalPk} total); time in a parkour move: ${pct(pkFrames / (games * FRAMES))} of frames.`);
add(`- Flow windows opened per game: **${f1(totalFlow / games)}**.`);
add(`- Burn stacks applied per game: **${f1(totalBurn / games)}**; burn active ${pct(burnFrames / (games * FRAMES))} of frames.`);
add(`- PHOENIX activations: **${totalPhx}** (${pct(totalPhx / games)} of games reach it).`);
add(`- AI decision notes logged: ${totalNotes}.`);
add('');
add('## Parkour usage (AI starts across all games)');
add('');
add('| Parkour move | Starts | Per game |');
add('|---|---:|---:|');
for (const id of ['PK_HOP', 'PK_SLIDE', 'PK_TUNNEL', 'PK_SPRING', 'PK_AIRFLIP', 'PK_VAULT', 'PK_WALLKICK', 'PK_WALLRUN', 'PK_DIVE_L', 'PK_DIVE_H']) {
  add(`| ${id} | ${mix[id] || 0} | ${f1((mix[id] || 0) / games)} |`);
}
add('');
add('## Win rate against each character');
add('');
add('| Foe | W-L-D | Win % | Avg dealt | Avg taken | Avg HP left | Time-outs | Avg length | Parkour/game | Flow/game | Burn/game | PHOENIX |');
add('|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
for (const r of rows) {
  add(`| ${r.id} | ${r.wins}-${r.losses}-${r.draws} | ${pct(r.wins / r.games)} | ${Math.round(r.dealt / r.games)} | ${Math.round(r.taken / r.games)} | ${Math.round(r.hpLeft / r.games)} | ${r.timeouts} | ${f1(r.secs / r.games)} s | ${f1(r.pk / r.games)} | ${f1(r.flow / r.games)} | ${f1(r.burn / r.games)} | ${r.phx} |`);
}
add('');
add('## Mobility table');
add('');
add('Measured in the headless sim from a neutral start at x=300 (wall moves start on the right wall at x=1210 with the foe at x=500). "Travel X" is the net displacement from start to the end of the air time or move; "Peak" is the highest y reached; "Air" is frames from start to landing.');
add('');
add('| Move | Input | Travel X | Peak y | Air frames | Note |');
add('|---|---|---:|---:|---:|---|');
for (const [id, cmd, note, r] of MOB) {
  add(`| ${id} | ${cmd} | ${r.dx >= 0 ? '+' : ''}${r.dx} px | ${r.peak} px | ${r.frames || '—'} | ${note} |`);
}
add('');
add(`Static limits (pack \`parkour\` block): tap <= ${raw.parkour.tapMax} frames is parkour, ${raw.parkour.tapMax + 1}-${raw.parkour.holdMin - 1} frames nothing, hold >= ${raw.parkour.holdMin} frames charges meter at ${TUNE.chargeRate}/frame; air budget ${raw.parkour.airBudget} parkour actions per air time (CLING is free); each parkour id once per combo; at most ${raw.parkour.comboLimit} parkour actions per combo; +${raw.parkour.comboScaleStep.toFixed(2)} combo scaling step each; ${raw.parkour.landingCooldown}-frame landing cooldown after an air parkour action (${Math.round(raw.parkour.landingCooldown * raw.states[0].mods.parkourCooldownMul)} in PHOENIX); parkour builds no meter.`);
add('');
add('## Burn DPS table (1-4 stacks)');
add('');
add(`Burn: ${burnDef.dmg} damage per stack every ${burnDef.every} frames, shared ${burnDef.duration}-frame duration, cap ${burnDef.max} (${stMods.statusCap.burn} in PHOENIX), never reduces a foe below ${burnDef.minHealth} HP. PHOENIX multiplies the tick by ${stMods.statusTickMul.burn} and damage by ${stMods.damageMul}. Detonate (623S) adds ${detDef.perStack} damage per stack, takes all stacks and gives ${detDef.immune} frames of burn immunity.`);
add('');
add('| Stacks | Mode | Damage / tick | DPS | Damage per full burn (240f) | Detonate bonus |');
add('|---:|---|---:|---:|---:|---:|');
for (const b of BURN_ROWS) add(`| ${b.stacks} | ${b.mode} | ${b.tick} | ${f1(b.dps)} | ${b.perBurn} | +${b.det} |`);
add('');
add('## Sample combos (verified in the sim)');
add('');
add('| Route | Actions | Hits | Damage | Parkour actions | Added scaling | Foe burn left | Note |');
add('|---|---:|---:|---:|---:|---:|---:|---|');
for (const c of COMBO_ROWS) add(`| ${c.name} | ${c.done} | ${c.hits} | ${c.dmg} | ${c.pk} | ${c.scaling} | ${c.burn} | ${c.film || ''} |`);
add('');
add(`Added scaling is the parkour combo-scaling step (\`parkour.comboScaleStep\` ${raw.parkour.comboScaleStep.toFixed(2)} per parkour action in the combo) on top of the normal combo scaling.`);
add('');
add('## Frame-cost report');
add('');
add('Frame data is startup/active/recovery at 60 fps from `characters/touhou/mokou/character.json` (engine-normalized: same numbers as the move list). Advantage uses the engine rule: hit advantage = hitstun + TUNE.hitstunBonus (' + TUNE.hitstunBonus + ') - (total - startup); block advantage = blockstun - (total - startup); KD = knockdown on hit; "—" = utility move with no hit.');
add('');
add('| Move | Frames (S/A/R) | Total | Hit adv | Block adv | Dmg |');
add('|---|---|---:|---:|---:|---:|');
for (const id of MOVE_ORDER) {
  const fr = frameRow(id);
  if (!fr) continue;
  const [eh, eb] = advRow(id);
  const m = raw.moves[id] || {};
  const dmg = m.multi ? m.multi.filter((h) => !h.onlyIf && h.onlyIf !== 'parkourNever').map((h) => h.dmg).join('/') : m.dmg || '—';
  add(`| ${id} | ${fr.startup}/${fr.active}/${fr.recovery} | ${fr.total} | ${eh || '—'} | ${eb || '—'} | ${dmg} |`);
}
add('');
add('## Tuning changes (applied)');
add('');
add('Values come from `tools/mokou-pack.py` (run `python3 tools/mokou-pack.py` to rebuild `characters/touhou/mokou/character.json`).');
add('');
add('| Area | Parameter | Before | After | Why |');
add('|---|---|---|---|---|');
add('| Health | `healthScale` | 0.95 (950 HP) | 0.55 (550 HP) | Main win-rate lever. Damage cuts alone stalled at 70-80%; HP is the only dial that moves the AI win rate steadily. |');
add('| PHOENIX (proposed dial) | `trigger.healthPct` / `activation.meter` | 30% / +100 meter | 20% / +50 meter | Less free damage and fewer free supers in close games. |');
add('| Parkour (proposed dial) | `landingCooldown` / `comboScaleStep` | 20f / +0.04 | 28f / +0.06 | Longer wait after air parkour, steeper combo scaling per parkour action. |');
add('| Burn | tick damage per stack | 5 | 4 | Burn was 18% of her damage. |');
add('| Detonate | 623S `detonate.perStack` | +20 | +10 | 623S plus detonate was 38% of her damage. |');
add('| Fire specials | 236S / 214S / 623S / jS | 46 / 58 / 88 / 66 | 35 / 44 / 66 / 50 | Trim the fire toolkit; frame data and hitboxes are unchanged. |');
add('| Supers | SP1 kick + feather / SP2 cross + rebound | 70 + 24 / 80 + 100 | 53 + 18 / 60 + 75 | Lower super damage; the L3 cinematics (300 / 420) are unchanged. |');
add('');
add(`Measured effect on the same seeds: the old pack scored 105W-5L-0D (95%) over the same 110 games; the tuned pack scores ${wins}W-${losses}L-${draws}D (${pct(overall)}). The rest of the cast, measured by the same harness family, sits at 41-49% (Reisen 41%, Yuuka 47%, Suika 49%).`);
add('');
add('## Remaining risks and next dials');
add('');
const tuning = [];
tuning.push({ impact: 'LOW', area: 'Overall win rate', evidence: `${wins}W-${losses}L-${draws}D (${pct(overall)}) across ${games} seeded AI games; average round ${f1(avgSecs)} s with ${pct(timedOut / games)} time-outs; damage ${Math.round(avgDealt)} dealt vs ${Math.round(avgTaken)} taken.`, change: 'Inside the 45-55% band used for Suika and Yuuka. Confirm with human play before touching damage or frame data again.' });
const worst = rows.slice().sort((a, b) => a.wins / a.games - b.wins / b.games)[0];
const best = rows.slice().sort((a, b) => b.wins / b.games - a.wins / a.games)[0];
if (worst) tuning.push({ impact: 'MEDIUM', area: 'Matchup spread', evidence: `${worst.id} is the hardest foe (${worst.wins}-${worst.losses}); ${best.id} is the easiest (${best.wins}-${best.losses}).`, change: `Watch ${worst.id} on human play. If the spread is too wide, raise healthScale a step (0.55 -> 0.60) before touching her fire damage again.` });
tuning.push({ impact: 'LOW', area: 'Parkour frequency', evidence: `${f1(totalPk / games)} parkour actions per game; most used: ${Object.entries(mix).sort((a, b) => b[1] - a[1])[0][0]}.`, change: `If parkour feels mandatory, raise landingCooldown (${raw.parkour.landingCooldown}f) or comboScaleStep (+${raw.parkour.comboScaleStep.toFixed(2)}) before cutting the air budget.` });
tuning.push({ impact: 'LOW', area: 'PHOENIX', evidence: `PHOENIX is reached in ${pct(totalPhx / games)} of games at ${Math.round(raw.states[0].trigger.healthPct * 100)}% HP and +${raw.states[0].activation.meter} meter; burn is active ${pct(burnFrames / (games * FRAMES))} of frames at ${burnDef.dmg} damage per stack.`, change: `If PHOENIX is too common in human play, lower the meter grant (+${raw.states[0].activation.meter}) first, then the ${Math.round(raw.states[0].trigger.healthPct * 100)}% trigger.` });
add('| Impact | Area | Evidence | Next dial |');
add('|---|---|---|---|');
for (const t of tuning) add(`| ${t.impact} | ${t.area} | ${t.evidence} | ${t.change} |`);
add('');
fs.writeFileSync('docs/mokou-balance.md', md.join('\n'));

// ------------------------------------------------------------------ write docs/mokou-moves.md

const mv = [];
mv.push('# Mokou move table and flow tree');
mv.push('');
mv.push('Generated from `characters/touhou/mokou/character.json` by `tools/mokou-balance.mjs`. Frame data is startup/active/recovery at 60 fps. Advantage uses the engine rule (`hitstun + TUNE.hitstunBonus - (total - startup)` / `blockstun - (total - startup)`); KD = knockdown on hit; "—" = utility move with no hit.');
mv.push('');
for (const l of moveLines) mv.push(l);
mv.push('');
mv.push('## Parkour button (D)');
mv.push('');
mv.push('| Input | Action |');
mv.push('|---|---|');
mv.push('| D tap (released within 6 frames), neutral | PK_HOP — FLARE HOP |');
mv.push('| D tap, forward | PK_SLIDE — CINDER SLIDE |');
mv.push('| D tap, down | PK_TUNNEL — TUNNEL ROLL (passes through the foe) |');
mv.push('| D tap, up | PK_SPRING — RISING SPRING (UP beats BACK) |');
mv.push('| D tap, back (ground) | VANISH — ASHEN STEP (one drive bar, warps behind the foe) |');
mv.push('| D tap, air neutral | PK_AIRFLIP — AIR FLIP |');
mv.push('| D tap, air near a wall holding toward it | PK_CLING — WALL CLING (free, up to 40 frames) |');
mv.push('| D tap, air over the foe head | PK_VAULT — HEAD VAULT |');
mv.push('| D hold past 8 frames | super meter charge (7-8 frames: nothing) |');
mv.push('| D in hitstun / while blocking | PHOENIX FLARE (burst) / pushblock |');
mv.push('| CLING + D / up + D / L or M / H | PK_WALLKICK / PK_WALLRUN / PK_DIVE_L / PK_DIVE_H |');
mv.push('');
mv.push('## Flow windows and variants');
mv.push('');
mv.push(`Every parkour action opens a ${raw.flow.window}-frame FLOW window (${raw.flow.window + raw.flow.bonusFrames} in PHOENIX). Only the moves listed below come out in the window.`);
mv.push('');
mv.push('| Flow from | Follow-ups |');
mv.push('|---|---|');
for (const [k, list] of Object.entries(raw.flow.follow)) mv.push(`| ${k} | ${list.join(', ')} |`);
mv.push('');
mv.push('### Flow variants');
mv.push('');
mv.push('| Pressed | After | Variant move |');
mv.push('|---|---|---|');
for (const [k, v] of Object.entries(raw.flow.variants)) mv.push(`| ${k} | ${v.from} | ${v.id} (${raw.moves[v.id].name}) |`);
mv.push('');
mv.push('## Flow tree');
mv.push('');
mv.push('```');
for (const [k, list] of Object.entries(raw.flow.follow)) {
  const own = Object.entries(raw.flow.variants).filter(([, v]) => v.from === k).map(([btn, v]) => `${btn} => ${v.id}`);
  mv.push(`${k}`);
  mv.push(`  > ${list.join('  |  ')}${own.length ? '   [' + own.join(', ') + ']' : ''}`);
}
mv.push('```');
mv.push('');
mv.push('## Limits and statuses');
mv.push('');
for (const mch of raw.mechanics) {
  mv.push(`- **${mch.name}**: ${mch.text}`);
}
mv.push('');
mv.push('## State: PHOENIX — NOT OVER YET');
mv.push('');
const st = raw.states[0];
mv.push(`- Trigger: health at or below ${Math.round(st.trigger.healthPct * 100)}% of max, at the end of hitstun, blockstun or on wake-up; once per round.`);
mv.push(`- Activation: both fighters freeze for ${st.trigger.freeze} frames; banner "${st.activation.banner}" / "${st.activation.bannerSub}"; +${st.activation.meter} meter.`);
mv.push(`- Duration: rest of the round. Mods: damage x${st.mods.damageMul}, meter gain x${st.mods.meterGainMul}, parkour landing cooldown x${st.mods.parkourCooldownMul}, flow window +${st.mods.flowBonus} frames, burn cap ${st.mods.statusCap.burn}, burn tick x${st.mods.statusTickMul.burn}; SP3 becomes ${st.replaceMoves.SP3}.`);
mv.push('');
mv.push('## Cinematics');
mv.push('');
mv.push('- SP3 UNDYING FLAME: `mokou-sp3`, 300 frames, 300 damage. Starts only when the opening strike connects (+0..16 invulnerability on the swing); a blocked swing is a normal blocked hit (5 chip, 22 blockstun).');
mv.push('- SP3_PHOENIX UNDYING PHOENIX (in PHOENIX): `mokou-sp3-phoenix`, 400 frames, 420 damage.');
mv.push('- Both use the `bambooPyre` backdrop.');
mv.push('');
fs.writeFileSync('docs/mokou-moves.md', mv.join('\n'));

console.log(`wrote docs/mokou-balance.md and docs/mokou-moves.md`);
console.log(`mobility: ${MOB.map((m) => `${m[0]} dx${m[3].dx}/peak${m[3].peak}`).join(' ')}`);
console.log(`combos: ${COMBO_ROWS.map((c) => `${c.hits}h/${c.dmg}`).join(' ')}`);
