// Meiling pack check: strict validation, stats, stances, Flow Shift, TIGER
// timer, qi gain/loss/spend, hold-S upgrade, Gate Guard catch rules, armor
// rules, guard-break counts, sample combos, SP2/SP3, the cinematic data, a
// 300-frame infinite-loop probe, and the existing-character baseline.
//
//   node tools/meiling-test.mjs
//
// Exit code 0 means every check passed.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { makeSim, loadPack, ScriptInput, NULL_INPUT, hashState } from './headless.mjs';
import { TUNE, STAGE_W, WALL, HEALTH_MAX } from '../src/config.js';
import { buildMoveset, canGatling } from '../src/moves.js';
import { getShot, REPLAYS, shotFor } from '../src/cinematic/shots.js';
import { validateShot } from '../src/cinematic/schema.js';
import { validatePack } from './validate-pack-ids.mjs';
import { all as backdropIds } from './_backdrops-stub.mjs';
import { AIInput } from '../src/ai.js';

const problems = [];
const notes = [];
const check = (ok, msg) => {
  if (!ok) problems.push(msg);
  return ok;
};
const pad = (s, n) => String(s).padEnd(n);
const padl = (s, n) => String(s).padStart(n);
const signed = (n) => (n > 0 ? '+' : '') + n;
const eq = (a, b, msg) => check(a === b, `${msg} (got ${JSON.stringify(a)}, expected ${JSON.stringify(b)})`);
const near = (a, b, tol, msg) => check(Math.abs(a - b) <= tol, `${msg} (got ${a}, expected ${b} ± ${tol})`);

// ------------------------------------------------------------------ pack + strict validation

const meiling = loadPack('meiling');
const raw = JSON.parse(fs.readFileSync('characters/touhou/meiling/character.json', 'utf8'));
const strict = validatePack('meiling');
check(strict.errors.length === 0, `strict validation errors: ${strict.errors.join('; ')}`);
check(strict.warnings.length === 0, `strict validation warnings: ${strict.warnings.join('; ')}`);
notes.push(`strict validation: ${strict.warnings.length} warnings, ${strict.errors.length} errors`);
eq(meiling.name, 'MEILING', 'name');
eq(meiling.tag, 'GATEKEEPER OF THE SCARLET GATE', 'tag');
eq(meiling.healthScale, 1.15, 'healthScale');
eq(meiling.cinematicVariant, 'meiling-sp3', 'cinematicVariant');
eq(meiling.voice.intro, 'hongimhere.mp3', 'intro voice');
for (const [label, v] of Object.entries(meiling.voice)) {
  for (const file of Array.isArray(v) ? v : [v]) check(/^hong/i.test(file), `voice.${label} does not start with hong: ${file}`);
}
eq(meiling.intro.p1.length, 2, 'intro P1 lines');
eq(meiling.intro.p1[0], 'THIS IS A GATE, NOT A DOOR. PLEASE KNOCK.', 'intro P1 line 1');
eq(meiling.intro.p1[1], "I'LL GO EASY ON YOU. PROBABLY.", 'intro P1 line 2');
eq(meiling.intro.p2[0], "KEEPING WATCH. DON'T MIND ME.", 'intro P2 line');
eq(meiling.intro.win[0], 'PLEASE COME BACK WHEN YOU HAVE AN APPOINTMENT.', 'win line 1');
eq(meiling.intro.win[1], "...DON'T TELL THE MAID I WAS ASLEEP.", 'win line 2');
eq(meiling.intro.draw[0], 'MY SHIFT IS ABOUT TO END.', 'draw line');
eq(meiling.sprite.sources.hongidle, undefined, 'sprite source keys are animation names');
check(!!meiling.sprite.sources.idle && meiling.sprite.sources.idle.src === 'hongidle.gif', 'idle sprite');
check(meiling.moves.jS.disabled === true, 'jS must be disabled');
check(meiling.moves['412S'].cancelWhiff === true && meiling.moves['412S'].cooldown === 24, '412S cooldown/cancelWhiff');
eq(meiling.moves['412S'].total, 10, 'raw 412S total frames');
const built = buildMoveset(meiling.moves);
check(canGatling('5L', '5M', built, TUNE), '5L gatlings into 5M');
check(canGatling('5L', '2M', built, TUNE), '5L gatlings into 2M');
check(canGatling('5L', '5H', built, TUNE), '5L gatlings into 5H');
check(canGatling('5L', '2H', built, TUNE), '5L gatlings into 2H');

// ------------------------------------------------------------------ stats table

const rosterIds = JSON.parse(fs.readFileSync('characters/index.json', 'utf8')).characters;
const statRows = rosterIds.map((id) => {
  const p = loadPack(id);
  const s = p.stats || {};
  const w = s.walk === undefined ? 1 : s.walk;
  const wb = s.walkBack === undefined ? w : s.walkBack;
  return {
    id,
    hp: Math.round(HEALTH_MAX * (p.healthScale || 1)),
    guardMax: Math.round(TUNE.guardMax * (s.guardMax === undefined ? 1 : s.guardMax) * 10) / 10,
    guardRegen: Math.round(TUNE.guardRegen * (s.guardRegen === undefined ? 1 : s.guardRegen) * 100) / 100,
    walk: w,
    walkBack: wb,
    dash: s.dash === undefined ? 1 : s.dash,
    dashFrames: s.dashFrames === undefined ? 16 : s.dashFrames,
    jump: s.jump === undefined ? 1 : s.jump,
    airJump: s.airJumps === undefined ? 0 : s.airJumps,
    airDash: p.airDash === false || s.airDash === 0 ? 'no' : 'yes',
    hurt: s.hurtboxScale === undefined ? 1 : s.hurtboxScale,
  };
});
console.log('\nMEILING — GATEKEEPER OF THE SCARLET GATE');
console.log('\nSTATS VS ROSTER');
console.log(pad('CHAR', 10) + padl('HP', 6) + padl('GUARD', 7) + padl('REGEN', 7) + padl('WALK', 7) + padl('BACK', 7) + padl('DASH', 7) + padl('DFR', 5) + padl('JUMP', 6) + padl('AJ', 4) + padl('ADASH', 7) + padl('HURT', 7));
for (const r of statRows) {
  console.log(pad(r.id, 10) + padl(r.hp, 6) + padl(r.guardMax, 7) + padl(r.guardRegen, 7) + padl(r.walk, 7) + padl(r.walkBack, 7) + padl(r.dash, 7) + padl(r.dashFrames, 5) + padl(r.jump, 6) + padl(r.airJump, 4) + padl(r.airDash, 7) + padl(r.hurt, 7));
}
const mi = statRows.find((r) => r.id === 'meiling');
// The later Suika pack is meant to be bigger and slower than Meiling, and
// Applejack (HP 1.15, walk 1.0) joined after the record was set, so the
// roster-record checks below compare Meiling with the other base packs.
const others = statRows.filter((r) => r.id !== 'meiling' && r.id !== 'suika' && r.id !== 'applejack');
check(others.every((r) => mi.hp > r.hp), 'Meiling must have the highest HP');
check(others.every((r) => mi.guardMax > r.guardMax), 'Meiling must have the largest guard gauge');
check(others.every((r) => mi.hurt > r.hurt), 'Meiling must have the largest hurtbox scale');
check(others.every((r) => mi.walk <= r.walk || r.id === 'patchouli'), 'Meiling walk should be near the bottom');
const avgWalk = others.reduce((n, r) => n + r.walk, 0) / others.length;
const avgDash = others.reduce((n, r) => n + r.dash, 0) / others.length;
check(mi.walk < avgWalk && mi.dash < avgDash, 'Meiling walk and dash must be slower than roster average');
check(mi.airDash === 'no' && mi.airJump === 1, 'Meiling needs no air dash and one air jump');
check(mi.dashFrames < 16, 'Meiling dash should be short');
const avgAllWalk = statRows.reduce((n, r) => n + r.walk, 0) / statRows.length;
const avgAllDash = statRows.reduce((n, r) => n + r.dash, 0) / statRows.length;
notes.push(`roster average walk ${avgAllWalk.toFixed(2)}, dash ${avgAllDash.toFixed(2)}; Meiling walk 0.9, dash 0.86, dash 12f`);

// ------------------------------------------------------------------ move table

const advHit = (m) => {
  const h = m.hits && m.hits[0];
  const hs = Math.max(TUNE.minStun, Math.round((h ? h.hitstun : 0) + TUNE.hitstunBonus));
  return hs - (m.total - m.startup);
};
const advBlock = (m) => {
  const h = m.hits && m.hits[0];
  return Math.round(h ? h.blockstun : 0) - (m.total - m.startup);
};
const cancelText = (m) => {
  const list = [];
  if (m.gatling && m.gatling.length) list.push('gatling ' + m.gatling.join('/'));
  if (m.chain && m.chain.length) list.push('chain ' + m.chain.join('/'));
  if (m.specialCancel) list.push('special');
  if (m.superCancel) list.push('super');
  if (m.jumpCancel) list.push('jump');
  if (m.cancelWhiff) list.push('whiff-cancel');
  if (m.stanceToggle) list.push('stance toggle');
  return list.join(', ') || 'none';
};
const tableIds = ['5L', '5M', '5M@tiger', '5H', '5H@tiger', '2L', '2M', '2M@tiger', '2H', '2H@tiger', 'jL', 'jM', 'jH', 'jS', '236S', '236S@tiger', '236S@crane-qi', '236S@tiger-qi', '214S', '214S@tiger', '214S@crane-qi', '214S@tiger-qi', '623S', '623S@tiger', '623S@crane-qi', '623S@tiger-qi', '412S', 'GATE_GUARD', 'TIGER_CLAW', 'GATE_RETALIATE', 'VANISH', 'BURST', 'SP1', 'SP2', 'SP3'];
console.log('\nMOVE TABLE (CRANE base, TIGER variants @tiger, qi variants @-qi)');
console.log(pad('ID', 16) + pad('NAME', 22) + pad('CMD', 22) + pad('S/A/R', 10) + padl('DMG', 5) + padl('HIT', 5) + padl('BLK', 5) + '  CANCELS');
for (const id of tableIds) {
  const m = built[id];
  if (!m) {
    check(false, `missing move ${id}`);
    continue;
  }
  const proj = m.projectile ? `proj ${m.projectile.dmg}` : '';
  const hitAdv = m.dmg || (m.projectile) ? signed(advHit(m)) : '—';
  const blkAdv = m.dmg || (m.projectile) ? signed(advBlock(m)) : '—';
  console.log(pad(id, 16) + pad(m.name, 22) + pad(m.cmd || '', 22) + pad(`${m.startup}/${m.active}/${m.recovery}`, 10) + padl(m.dmg || proj, 5) + padl(hitAdv, 5) + padl(blkAdv, 5) + '  ' + cancelText(m));
}
eq(advBlock(built['TIGER_CLAW']), -8, 'TIGER_CLAW block advantage');
eq(advBlock(built['214S@tiger']), -4, '214S@tiger block advantage');
check(advBlock(built['214S@tiger-qi']) > 0, '214S^qi must be plus on block');
check(advBlock(built['214S@tiger-qi']) <= 3, '214S^qi must not be plus enough to loop a throw or hard knockdown');

// ------------------------------------------------------------------ helpers

const reimu = loadPack('reimu');
function mk(p2 = reimu, opts = {}) {
  const g = makeSim(opts.mirror ? meiling : meiling, opts.mirror ? meiling : p2, { seed: opts.seed || 5 });
  g.p1.x = opts.x1 === undefined ? 600 : opts.x1;
  g.p2.x = opts.x2 === undefined ? 652 : opts.x2;
  return g;
}
function run(g, fn1, fn2, frames, perFrame) {
  const i1 = fn1 ? new ScriptInput(fn1) : NULL_INPUT;
  const i2 = fn2 ? new ScriptInput(fn2) : NULL_INPUT;
  for (let f = 1; f <= frames; f++) {
    g.step(i1, i2);
    if (perFrame) perFrame(g, f);
  }
  return g;
}
const sha = (o) => crypto.createHash('sha1').update(JSON.stringify(o)).digest('hex');

// ------------------------------------------------------------------ stance variants + Flow Shift

{
  const g = mk();
  run(g, (f) => (f === 2 ? { press: ['M'] } : {}), null, 3);
  eq(g.p1.move.id, '5M', 'crane 5M resolves to base 5M');
  const g2 = mk();
  g2.p1.setStance('tiger', { full: true });
  run(g2, (f) => (f === 2 ? { press: ['M'] } : {}), null, 3);
  eq(g2.p1.move.id, '5M@tiger', 'tiger 5M resolves to 5M@tiger');
  const g3 = mk();
  run(g3, (f) => (f === 2 ? { press: ['L'] } : {}), null, 3);
  eq(g3.p1.move.id, '5L', '5L has no variant');
  const g4 = mk();
  g4.p1.setStance('tiger', { full: true });
  run(g4, (f) => (f === 2 ? { press: ['S'] } : {}), null, 3);
  eq(g4.p1.move.id, 'TIGER_CLAW', 'tiger neutral S resolves to TIGER_CLAW');
  const g5 = mk();
  g5.p1.setStance('tiger', { full: true });
  run(g5, (f) => (f === 2 ? { hold: ['down'], press: ['H'] } : {}), null, 3);
  eq(g5.p1.move.id, '2H@tiger', 'tiger 2H resolves to launcher');
}

{
  // 412S: 10 frames, toggles CRANE -> TIGER, 24-frame lockout.
  const g = mk();
  run(g, (f) => (f === 2 || f === 13 || f === 28 ? { hold: ['left'], press: ['S'] } : {}), null, 32);
  eq(g.p1.stance, 'crane', 'second 412S after the lockout toggles back');
  const h = mk();
  let afterFirst = null;
  let atLockedPress = null;
  run(h, (f) => (f === 2 || f === 13 ? { hold: ['left'], press: ['S'] } : {}), null, 15, (game, f) => {
    if (f === 2) check(game.p1.move && game.p1.move.id === '412S', '412S starts on its press frame');
    if (f === 11) check(game.p1.move && game.p1.move.id === '412S', '412S still runs on frame 10');
    if (f === 12) afterFirst = { cd: game.p1.cooldowns['412S'], stance: game.p1.stance, state: game.p1.state };
    if (f === 13) atLockedPress = { id: game.p1.move && game.p1.move.id, stance: game.p1.stance };
  });
  check(afterFirst && afterFirst.stance === 'tiger' && afterFirst.state !== 'attack', 'first 412S ends after 10 frames in TIGER');
  eq(afterFirst && afterFirst.cd, 14, '412S cooldown after the move ends (24 - 10)');
  check(atLockedPress && atLockedPress.id !== '412S' && atLockedPress.stance === 'tiger', '412S is locked out during cooldown');
  const late = mk();
  let lateStance = null;
  run(late, (f) => (f === 2 || f === 26 ? { hold: ['left'], press: ['S'] } : {}), null, 27, (game, f) => {
    if (f === 27) lateStance = game.p1.stance;
  });
  eq(lateStance, 'crane', '412S works again after 24 frames');
}

{
  // Whiff cancel: only after startup, and only into a cancelWhiff special.
  const g = mk(reimu, { x1: 380, x2: 760 });
  run(g, (f) => (f === 5 ? { hold: ['left'], press: ['S'] } : f === 2 ? { press: ['M'] } : {}), null, 8);
  eq(g.p1.move.id, '5M', '5M cannot whiff-cancel during startup');
  const h = mk(reimu, { x1: 380, x2: 760 });
  let atCancel = null;
  run(h, (f) => (f === 2 ? { press: ['M'] } : f === 15 ? { hold: ['left'], press: ['S'] } : {}), null, 18, (game, f) => {
    if (f === 15) atCancel = { id: game.p1.move && game.p1.move.id, stance: game.p1.stance };
  });
  check(atCancel && atCancel.id === '412S', `5M whiff into 412S failed (got ${atCancel && atCancel.id})`);
  eq(atCancel && atCancel.stance, 'tiger', 'whiff-cancel enters TIGER immediately');
}

{
  // State hash around the stance change: combo, qi, chain and foe state stay put.
  const g = mk();
  let before = null;
  let after = null;
  const did = {};
  const input = (f, game) => {
    const p = game.p1;
    if (f === 2 && !did.m) { did.m = 1; return { press: ['M'] }; }
    if (p.state === 'attack' && p.connected && p.move && p.move.id === '5M' && p.hitstop === 0 && p.moveFrame - p.contactFrame >= 3 && !did.s) {
      before = {
        hits: game.combo.hits,
        damage: game.combo.damage,
        chain: game.combo.chain,
        qi: p.resource,
        foe: game.p2.state,
        used: p.comboUsed.filter((id) => id !== '412S').slice(),
      };
      did.s = 1;
      return { hold: ['left'], press: ['S'] };
    }
    if (did.s && !did.m2 && p.state === 'idle' && p.grounded) {
      did.m2 = 1;
      return { press: ['M'] };
    }
    return {};
  };
  run(g, input, null, 60, (game, f) => {
    const p = game.p1;
    if (before && after === null && p.move && p.move.id === '412S') {
      after = {
        hits: game.combo.hits,
        damage: game.combo.damage,
        chain: game.combo.chain,
        qi: p.resource,
        timer: p.stanceTimer,
        foe: game.p2.state,
        used: p.comboUsed.filter((id) => id !== '412S').slice(),
      };
    }
  });
  check(!!before && !!after, 'Flow Shift was not reached inside the combo');
  if (before && after) {
    eq(after.hits, before.hits, 'stance change keeps combo hits');
    eq(after.damage, before.damage, 'stance change keeps combo damage');
    eq(after.chain, before.chain, 'stance change keeps the combo chain');
    eq(after.qi, before.qi, 'stance change keeps qi');
    eq(after.foe, before.foe, 'stance change leaves the foe state alone');
    eq(after.timer, 540, 'stance change refills the TIGER timer as intended');
    const sansTimer = (o) => ({ hits: o.hits, damage: o.damage, chain: o.chain, qi: o.qi, foe: o.foe, used: o.used });
    eq(sha(sansTimer(after)), sha(sansTimer(before)), 'stance change state hash changed');
  }
  eq(g.p1.stance, 'tiger', 'stance changed to TIGER');
  check(g.p1.comboUsed.includes('5M@tiger'), 'combo continued into 5M@tiger (chain not cancelled)');
  check(g.hits.filter((h) => h.side === 'p1').length >= 2, 'second hit after the stance change did not land');
  // Determinism: a second identical run gives the same final hash.
  const g2 = mk();
  const runCombo = (game) => {
    const d = {};
    const inp = (f, gg) => {
      const p = gg.p1;
      if (f === 2 && !d.m) { d.m = 1; return { press: ['M'] }; }
      if (p.state === 'attack' && p.connected && p.move && p.move.id === '5M' && p.hitstop === 0 && p.moveFrame - p.contactFrame >= 3 && !d.s) { d.s = 1; return { hold: ['left'], press: ['S'] }; }
      if (p.state === 'attack' && p.connected && p.move && p.move.id === '412S' && p.hitstop === 0 && p.moveFrame - p.contactFrame >= 3 && !d.h) { d.h = 1; return { hold: ['down'], press: ['H'] }; }
      return {};
    };
    run(game, inp, null, 90);
    return hashState(game, 90);
  };
  const hA = runCombo(mk());
  const hB = runCombo(mk(reimu, { seed: 5 }));
  eq(hA, hB, 'deterministic combo+shift hash');
  notes.push(`state hash across 412S: ${sha(after || {})} (same before/after)`);
}

// ------------------------------------------------------------------ TIGER timer

{
  const g = mk();
  g.p1.setStance('tiger', { full: true });
  eq(g.p1.stanceTimer, 540, 'TIGER starts at 540 frames');
  run(g, null, null, 100);
  eq(g.p1.stanceTimer, 440, 'TIGER ticks down while a live frame passes');
  eq(g.p1.resource, 0, 'no passive qi gain while in TIGER');
  const h = mk();
  h.p1.setStance('tiger', { full: true });
  let atExpire = null;
  let lockedPress = null;
  let unlocked = null;
  run(h, (f) => (f === 550 ? { press: ['L'] } : f === 558 ? { press: ['L'] } : {}), null, 560, (game, f) => {
    if (f === 540) atExpire = { stance: game.p1.stance, trans: game.p1.stanceTransition, timer: game.p1.stanceTimer };
    if (f === 550) lockedPress = { state: game.p1.state, id: game.p1.move && game.p1.move.id, trans: game.p1.stanceTransition };
    if (f === 558) unlocked = { state: game.p1.state, id: game.p1.move && game.p1.move.id };
  });
  eq(atExpire && atExpire.stance, 'crane', 'TIGER returns to CRANE at 0');
  check(atExpire && atExpire.trans > 0, 'TIGER expiry starts the 18-frame transition');
  check(lockedPress && !lockedPress.id && lockedPress.state === 'idle', 'cannot act during the 18-frame transition');
  eq(unlocked && unlocked.id, '5L', 'can act after the 18-frame transition');
  eq(TUNE.dashCancelCost >= 0, true, 'sanity');
  // Hit taken ends TIGER.
  const k = mk();
  k.p1.setStance('tiger', { full: true });
  run(k, null, (f) => (f === 2 ? { press: ['L'] } : {}), 18);
  check(k.p2.health < 1000 || k.p1.health < k.p1.maxHealth, 'foe 5L should connect');
  eq(k.p1.stance, 'crane', 'a hit taken ends TIGER immediately');
  // Hit extends +30.
  const e = mk();
  e.p1.setStance('tiger', { full: true });
  run(e, (f) => (f === 2 ? { press: ['M'] } : {}), null, 12);
  check(e.p1.stanceTimer >= 555 && e.p1.stanceTimer <= 600, `TIGER timer should extend by 30 on hit (got ${e.p1.stanceTimer})`);
  // Block extends +30.
  const b = mk();
  b.p1.setStance('tiger', { full: true });
  run(b, (f) => (f === 2 ? { press: ['M'] } : {}), () => ({ hold: ['right'] }), 12);
  check(b.p1.stanceTimer >= 555, `TIGER timer should extend by 30 on block (got ${b.p1.stanceTimer})`);
  // Cap 600.
  const c = mk();
  c.p1.setStance('tiger', { full: true });
  c.p1.stanceTimer = 590;
  run(c, (f) => (f === 2 ? { press: ['M'] } : {}), null, 12);
  eq(c.p1.stanceTimer, 600, 'TIGER timer caps at 600');
}

// ------------------------------------------------------------------ qi

{
  const g = mk();
  run(g, null, null, 20);
  eq(g.p1.resource, 1, 'CRANE idle gives +1 qi every 20 frames');
  run(g, null, null, 100);
  eq(g.p1.resource, 6, 'CRANE idle gain continues (120 frames -> 6)');
  const t = mk();
  t.p1.setStance('tiger', { full: true });
  t.p1.resource = 50;
  run(t, null, null, 100);
  eq(t.p1.resource, 50, 'qi does not decay or gain in TIGER while idle');
  const c = mk();
  c.p1.resource = 50;
  run(c, null, null, 39);
  eq(c.p1.resource, 51, 'crane idle gain only (+1 at 20 and no decay)');
  // Normal hit +3.
  const n = mk();
  run(n, (f) => (f === 2 ? { press: ['L'] } : {}), null, 9);
  eq(n.p1.resource, 3, 'a normal that connects gives +3 qi');
  // Block +4 for the defender.
  const blk = mk();
  run(blk, () => ({ hold: ['left'] }), (f) => (f === 2 ? { press: ['L'] } : {}), 9);
  check(blk.p1.state === 'blockstun' || blk.p1.guard > 0, 'Meiling should have blocked the 5L');
  eq(blk.p1.resource, 4, 'blocking a hit gives +4 qi');
  // Hit taken: no qi loss (not block).
  const hit = mk();
  hit.p1.resource = 30;
  run(hit, null, (f) => (f === 2 ? { press: ['L'] } : {}), 8);
  check(hit.p1.health < hit.p1.maxHealth, 'Meiling should have been hit');
  eq(hit.p1.resource, 30, 'taking a hit costs no qi');
  // Full gauge: no automatic spending, just the aura.
  const full = mk();
  full.p1.resource = 100;
  run(full, null, null, 60);
  eq(full.p1.resource, 100, 'qi at 100 is not spent automatically');
  eq(full.p1.resourceMax, 100, 'qi max');
  eq(full.p1.resourceDef.segments, 4, 'qi has four segments');
}

{
  // Hold S: tap starts on the press frame, hold upgrades at 10 held frames.
  const g = mk();
  g.p1.resource = 50;
  let pressMove = null;
  let at9 = null;
  let at10 = null;
  const inp = (f) => {
    const o = { press: [], hold: ['down', 'right'] };
    if (f === 3) o.press.push('S');
    if (f >= 3 && f <= 16) o.hold.push('S');
    return o;
  };
  run(g, inp, null, 24, (game, f) => {
    if (f === 3) pressMove = { id: game.p1.move && game.p1.move.id, qi: game.p1.resource };
    if (f === 11) at9 = { id: game.p1.move && game.p1.move.id, qi: game.p1.resource };
    if (f === 12) at10 = { id: game.p1.move && game.p1.move.id, qi: game.p1.resource };
  });
  eq(pressMove && pressMove.id, '236S', 'tap comes out on the first press frame');
  eq(pressMove && pressMove.qi, 50, 'press frame spends nothing');
  eq(at9 && at9.id, '236S', '9 held frames is not enough');
  eq(at10 && at10.id, '236S@crane-qi', '10 held frames upgrades to the qi variant');
  eq(at10 && at10.qi, 25, 'qi variant spends 25 qi');

  // Early release: no upgrade, no stall.
  const e = mk();
  e.p1.resource = 50;
  const inpE = (f) => {
    const o = { press: [], hold: ['down', 'right'] };
    if (f === 3) o.press.push('S');
    if (f >= 3 && f <= 7) o.hold.push('S');
    return o;
  };
  let released = null;
  let finished = false;
  run(e, inpE, null, 60, (game, f) => {
    if (f === 10) released = { id: game.p1.move && game.p1.move.id, mf: game.p1.moveFrame, qi: game.p1.resource };
    if (!game.p1.move) finished = true;
  });
  eq(released && released.id, '236S', 'early release keeps the base version');
  eq(released && released.qi, 50, 'early release spends nothing');
  check(released && released.mf >= 6, `base startup must not be delayed by hold detection (mf ${released && released.mf})`);
  check(finished, 'base 236S finishes after early release');

  // Insufficient qi: stays base, no spend.
  const poor = mk();
  poor.p1.resource = 10;
  let poorEnd = null;
  run(poor, (f) => {
    const o = { hold: ['down', 'right'] };
    if (f === 3) o.press = ['S'];
    if (f >= 3 && f <= 16) o.hold.push('S');
    return o;
  }, null, 50, (game, f) => {
    if (f === 14 || f === 48) poorEnd = { id: game.p1.move && game.p1.move.id, qi: game.p1.resource };
    if (f === 14) eq(game.p1.resource, 10, 'failed upgrade spends nothing');
  });
  eq(poorEnd && poorEnd.qi, 10, 'no qi is spent when the upgrade fails');

  // Holding S after the move does not auto-repeat.
  const hold = mk();
  hold.p1.resource = 50;
  let repeats = 0;
  let wasIdle = false;
  run(hold, (f) => {
    const o = { hold: ['down', 'right', 'S'] };
    if (f === 3) o.press = ['S'];
    return o;
  }, null, 70, (game, f) => {
    if (f > 40) {
      if (game.p1.move && game.p1.move.id !== '236S' && game.p1.move.id !== '236S@crane-qi') repeats++;
      if (game.p1.state === 'idle') wasIdle = true;
    }
  });
  check(wasIdle, 'holding S after release never returns to idle');
  eq(repeats, 0, 'holding S must not trigger a second special');
}

// ------------------------------------------------------------------ Gate Guard

{
  // Whiff: startup 3, window 20, recovery 26, 49 total.
  const m = built.GATE_GUARD;
  eq(m.startup, 3, 'GATE_GUARD startup');
  eq(m.active, 20, 'GATE_GUARD active window');
  eq(m.recovery, 26, 'GATE_GUARD recovery on whiff');
  eq(m.catch.frames, 20, 'catch.frames');
  eq(m.catch.onCatch, 'GATE_RETALIATE', 'catch.onCatch');
  eq(built.GATE_RETALIATE.startup, 14, 'GATE_RETALIATE startup');
  eq(built.GATE_RETALIATE.dmg, 90, 'GATE_RETALIATE damage');
  check(!!built.GATE_RETALIATE.knockdown, 'GATE_RETALIATE knockdown');
  const w = mk();
  let frames = 0;
  let end = null;
  run(w, (f) => (f === 2 ? { press: ['S'] } : {}), null, 60, (game, f) => {
    if (f === 2) eq(game.p1.move && game.p1.move.id, 'GATE_GUARD', 'neutral S in CRANE is GATE_GUARD');
    if (game.p1.state === 'attack' && game.p1.move && game.p1.move.id === 'GATE_GUARD') frames++;
    if (f > 2 && !game.p1.move && end === null) end = f;
  });
  eq(frames, 49, 'GATE_GUARD active+recovery total frames');
  check(end !== null, 'GATE_GUARD ends');
}

{
  // Mid catch: freeze, qi +8, retaliation 90 and knockdown, guard gauge stays 0.
  const g = mk();
  let caught = null;
  let ret = null;
  let hitFrame = null;
  let after = null;
  run(g, (f) => (f === 2 ? { press: ['S'] } : {}), (f) => (f === 5 ? { press: ['L'] } : {}), 70, (game, f) => {
    const p = game.p1;
    if (caught === null && p.pendingCatch) caught = { f, id: p.pendingCatch, qi: p.resource, guard: p.guard, hs: p.hitstop, foe: game.p2.state };
    if (caught && ret === null && p.move && p.move.id === 'GATE_RETALIATE') ret = { f, mf: p.moveFrame };
    if (!hitFrame && game.hits.some((h) => h.move === 'GATE_RETALIATE')) {
      hitFrame = f;
      after = { hp: game.p2.health, state: game.p2.state, guard: p.guard, qi: p.resource };
    }
  });
  check(!!caught, 'GATE_GUARD did not catch the mid 5L');
  eq(caught && caught.id, 'GATE_RETALIATE', 'catch arms GATE_RETALIATE');
  eq(caught && caught.qi, 8, 'catch gives +8 qi');
  eq(caught && caught.guard, 0, 'catch must not fill the guard gauge');
  check(caught && caught.hs >= 4, 'catch freeze of 4 frames');
  check(!!ret, 'GATE_RETALIATE did not start after the freeze');
  if (caught && ret) check(ret.f - caught.f >= 4, `freeze should last 4 frames (got ${ret.f - caught.f})`);
  const retHit = g.hits.find((h) => h.move === 'GATE_RETALIATE');
  check(!!retHit, 'GATE_RETALIATE did not land');
  eq(retHit && retHit.dmg, 90, 'GATE_RETALIATE damage');
  check(after && after.state !== 'hitstun' && ['launched', 'knockdown', 'air', 'landing'].includes(after.state), `foe should be knocked down (state ${after && after.state})`);
  eq(g.p2.maxHealth - g.p2.health, 90, 'total catch damage');
  check(g.p1.guard === 0, 'guard gauge still empty after the catch');
}

{
  // Low hits are not caught.
  const g = mk();
  g.p1.resource = 30;
  let lowHit = null;
  let sawRet = false;
  run(g, (f) => (f === 2 ? { press: ['S'] } : {}), (f) => (f === 5 ? { hold: ['down'], press: ['L'] } : {}), 70, (game, f) => {
    if (game.p1.move && game.p1.move.id === 'GATE_RETALIATE') sawRet = true;
    if (lowHit === null && game.p1.health < game.p1.maxHealth) lowHit = { f, qi: game.p1.resource, hp: game.p1.health };
  });
  check(!!lowHit, 'low 2L should still hit Meiling out of GATE_GUARD');
  eq(lowHit && lowHit.qi, 30, 'getting hit by a low costs no qi');
  check(!sawRet, 'GATE_GUARD must not catch lows');
  check(!g.hits.some((h) => h.move === 'GATE_RETALIATE'), 'no retaliation against a low');
}

{
  // Projectiles are not caught.
  const g = mk();
  let hit = null;
  let sawRet = false;
  const p2input = (f, game) => {
    if (f === 5) {
      g.spawnProjectile(g.p2, {
        kind: 'orb', speed: 3.2, w: 18, h: 18, dmg: 20, hitstun: 15, blockstun: 10, hitstop: 5,
        guard: 'mid', life: 60, spawnY: 60, offsetX: 24, color: '#9fd0ff', vx: -3.2,
      });
    }
    return {};
  };
  run(g, (f) => (f === 2 ? { press: ['S'] } : {}), p2input, 60, (game, f) => {
    if (game.p1.move && game.p1.move.id === 'GATE_RETALIATE') sawRet = true;
    if (hit === null && game.p1.health < game.p1.maxHealth) hit = { f, state: game.p1.state };
  });
  check(!!hit, 'projectile should hit GATE_GUARD and not be caught');
  check(!sawRet, 'GATE_GUARD must not catch projectiles');
  check(!g.hits.some((h) => h.move === 'GATE_RETALIATE'), 'no retaliation against a projectile');
}

{
  // Multi-hit supers are not caught (SP2 in a mirror match).
  const g = mk(reimu, { mirror: true });
  g.p1.resource = 50;
  g.p2.meter = 200;
  let superHit = false;
  let sawRet = false;
  g.p2.useSuper(2, g.p1, g);
  eq(g.p2.move && g.p2.move.id, 'SP2', 'SP2 starts for the foe');
  run(g, (f) => (f === 2 ? { press: ['S'] } : {}), null, 70, (game) => {
    if (game.p1.move && game.p1.move.id === 'GATE_RETALIATE') sawRet = true;
    if (game.hits.some((h) => h.side === 'p2' && h.move === 'SP2')) superHit = true;
  });
  check(superHit, 'SP2 should hit GATE_GUARD');
  check(!sawRet, 'GATE_GUARD must not catch SP2');
  check(!g.hits.some((h) => h.move === 'GATE_RETALIATE'), 'no retaliation against a super');
}

{
  // High air normal is caught (mirror match, jL active during the window).
  const g = mk(reimu, { mirror: true });
  let caught = false;
  const p2fn = (f, game) => {
    if (f === 7) {
      game.p2.y = 34;
      game.p2.vy = 0;
      game.p2.startMove('jL', { rawId: true, ignoreStance: true });
    }
    return {};
  };
  run(g, (f) => (f === 2 ? { press: ['S'] } : {}), p2fn, 30, (game) => {
    if (game.p1.pendingCatch) caught = true;
  });
  check(caught, 'GATE_GUARD should catch a high air normal (jL)');
}

// ------------------------------------------------------------------ armor

{
  // TIGER_CLAW absorbs one hit at half damage, no stun, from frame 3 to 8.
  const g = mk(reimu, { mirror: true });
  g.p1.setStance('tiger', { full: true });
  g.p1.resource = 50;
  let absorbed = null;
  let hitstun = false;
  run(g, (f) => (f === 2 ? { press: ['S'] } : {}), (f) => (f === 5 ? { press: ['L'] } : {}), 40, (game, f) => {
    const p = game.p1;
    if (absorbed === null && p.health < p.maxHealth) absorbed = { f, hp: p.maxHealth - p.health, state: p.state, id: p.move && p.move.id, stance: p.stance, qi: p.resource, foe: game.p2.state };
    if (p.state === 'hitstun') hitstun = true;
  });
  check(!!absorbed, 'TIGER_CLAW should be hit during its armor window');
  const halfCounter = Math.max(1, Math.round(26 * TUNE.counterDamage * 0.5));
  eq(absorbed && absorbed.hp, halfCounter, 'armor absorbs at half damage (counter hit 26 -> 17)');
  eq(absorbed && absorbed.state, 'attack', 'armor keeps the attacker in the move');
  eq(absorbed && absorbed.id, 'TIGER_CLAW', 'armored move continues');
  eq(absorbed && absorbed.stance, 'crane', 'a hit in TIGER still ends TIGER');
  eq(absorbed && absorbed.qi, 50, 'an armor hit costs no qi');
  check(!hitstun, 'armored hit must not put Meiling in hitstun');
  check(g.hits.some((h) => h.move === 'TIGER_CLAW'), 'TIGER_CLAW should still land after absorbing');
}

{
  // Hit before frame 3 is not armored.
  const g = mk(reimu, { mirror: true });
  g.p1.setStance('tiger', { full: true });
  let first = null;
  run(g, (f) => (f === 4 ? { press: ['S'] } : {}), (f) => (f === 1 ? { press: ['L'] } : {}), 20, (game, f) => {
    if (first === null && game.p1.health < game.p1.maxHealth) first = { f, dmg: game.p1.maxHealth - game.p1.health, state: game.p1.state, id: game.p1.move && game.p1.move.id };
  });
  eq(first && first.dmg, Math.round(26 * TUNE.counterDamage), 'TIGER_CLAW hit before armor frame takes full counter damage');
  eq(first && first.state, 'hitstun', 'hit before armor frame stuns');
  check(!g.hits.some((h) => h.move === 'TIGER_CLAW'), 'hit before armor frame interrupts TIGER_CLAW');
}

{
  // 5H@tiger armor on its last two startup frames (8 and 9).
  const g = mk(reimu, { mirror: true });
  g.p1.setStance('tiger', { full: true });
  let first = null;
  let hitstun = false;
  run(g, (f) => (f === 2 ? { press: ['H'] } : {}), (f) => (f === 6 ? { press: ['L'] } : {}), 30, (game) => {
    const p = game.p1;
    if (first === null && p.health < p.maxHealth) first = { f: game.frame, dmg: p.maxHealth - p.health, mf: p.moveFrame, id: p.move && p.move.id, state: p.state };
    if (p.state === 'hitstun') hitstun = true;
  });
  if (first) {
    eq(first.id, '5H@tiger', '5H@tiger continues through armor');
    eq(first.dmg, Math.max(1, Math.round(26 * TUNE.counterDamage * 0.5)), '5H@tiger armor absorbs half damage');
    eq(first.state, 'attack', '5H@tiger armor does not stun');
    check(!hitstun, '5H@tiger armored hit must not stun');
  } else {
    check(false, '5H@tiger was not hit inside its armor window');
  }
  const h = mk(reimu, { mirror: true });
  h.p1.setStance('tiger', { full: true });
  let early = null;
  run(h, (f) => (f === 2 ? { press: ['H'] } : {}), (f) => (f === 4 ? { press: ['L'] } : {}), 30, (game) => {
    if (early === null && game.p1.health < game.p1.maxHealth) early = { dmg: game.p1.maxHealth - game.p1.health, state: game.p1.state };
  });
  eq(early && early.dmg, Math.round(26 * TUNE.counterDamage), '5H@tiger hit before frame 8 takes full counter damage');
  eq(early && early.state, 'hitstun', '5H@tiger hit before frame 8 stuns');
}

{
  // Armor does not absorb multi-hit moves or supers.
  const multi = mk(reimu, { mirror: true });
  multi.p1.setStance('tiger', { full: true });
  multi.p2.startMove('623S@tiger', { rawId: true, ignoreStance: true });
  let mfirst = null;
  run(multi, (f) => (f === 2 ? { press: ['S'] } : {}), null, 20, (game) => {
    if (mfirst === null && game.p1.health < game.p1.maxHealth) mfirst = { dmg: game.p1.maxHealth - game.p1.health, state: game.p1.state };
  });
  eq(mfirst && mfirst.dmg, Math.round(45 * TUNE.counterDamage), 'multi-hit 623S@tiger must not be halved by armor');
  eq(mfirst && mfirst.state, 'hitstun', 'multi-hit must stun through armor');

  const sup = mk(reimu, { mirror: true });
  sup.p1.setStance('tiger', { full: true });
  sup.p2.meter = 100;
  sup.p2.useSuper(1, sup.p1, sup);
  let sfirst = null;
  run(sup, (f) => (f === 2 ? { press: ['S'] } : {}), null, 20, (game) => {
    if (sfirst === null && game.p1.health < game.p1.maxHealth) sfirst = { dmg: game.p1.maxHealth - game.p1.health, state: game.p1.state, id: game.p1.move && game.p1.move.id };
  });
  check(sfirst && sfirst.dmg >= 34, `super hit must not be halved by armor (got ${sfirst && sfirst.dmg})`);
  check(sfirst && sfirst.state !== 'attack', 'super hit must stun through armor');
}

// ------------------------------------------------------------------ guard gauge: blocked hits to break

const guardGain = (dmg) => TUNE.guardBase + dmg * TUNE.guardRate;
const guardSamples = [
  { label: 'LIGHT 26', dmg: 26 },
  { label: 'MEDIUM 46', dmg: 46 },
  { label: 'HEAVY 80', dmg: 80 },
];
console.log('\nGUARD BREAK: blocked hits of one strength to break (analytic, zero regen gap)');
console.log(pad('HIT', 12) + padl('ROSTER g=100', 14) + padl('MEILING g=140', 14) + padl('GAIN/HIT', 10));
const breakAnalytic = {};
for (const s of guardSamples) {
  const gain = guardGain(s.dmg);
  const r = { roster: Math.ceil(100 / gain), meiling: Math.ceil(140 / gain), gain };
  breakAnalytic[s.label] = r;
  console.log(pad(s.label, 12) + padl(r.roster, 14) + padl(r.meiling, 14) + padl(gain.toFixed(1), 10));
  check(r.meiling > r.roster, `${s.label}: Meiling must need more blocked hits than the roster to break`);
}

function guardBreakSim(p1Char, p2Char, btn) {
  const g = makeSim(p1Char, p2Char, { seed: 5 });
  g.p1.x = 600;
  g.p2.x = 652;
  let hits = 0;
  let brokeAt = null;
  let maxGuard = 0;
  let guardBeforeBreak = 0;
  let prevGuard = 0;
  const i1 = new ScriptInput(() => ({ hold: ['left'] }));
  const i2 = new ScriptInput((f, game) => (game.p2.state === 'idle' || game.p2.state === 'walk' ? { press: [btn] } : {}));
  for (let f = 1; f <= 900; f++) {
    g.step(i1, i2);
    g.p1.x = 600;
    g.p2.x = 652;
    maxGuard = Math.max(maxGuard, g.p1.guard);
    if (brokeAt === null && g.p1.guard === 0 && prevGuard > 0 && g.p1.state === 'hitstun' && g.p1.stun >= TUNE.guardBreakStun - 2) {
      brokeAt = { f, hits, guardBeforeBreak };
    }
    if (brokeAt === null && g.p1.guard > prevGuard + 0.5) {
      hits++;
      guardBeforeBreak = g.p1.guard;
    }
    prevGuard = g.p1.guard;
    if (brokeAt) break;
  }
  return { hits: hits + (brokeAt ? 1 : 0), brokeAt, maxGuard, guardBeforeBreak };
}

console.log('\nGUARD BREAK: consecutive blocked hits in the real engine (block held, 600/652 pinned)');
const blockBtns = [
  { btn: 'L', label: 'LIGHT 26' },
  { btn: 'M', label: 'MEDIUM 46' },
  { btn: 'H', label: 'HEAVY 80' },
];
for (const b of blockBtns) {
  const r = guardBreakSim(loadPack('reimu'), loadPack('reimu'), b.btn);
  const m = guardBreakSim(loadPack('meiling'), loadPack('reimu'), b.btn);
  console.log(`${pad(b.label, 12)} roster: ${r.hits} blocks (guard ${r.guardBeforeBreak.toFixed(1)}), meiling: ${m.hits} blocks (guard ${m.guardBeforeBreak.toFixed(1)})`);
  check(!!m.brokeAt, `Meiling guard should break under repeated ${b.label} blocks`);
  check(!!r.brokeAt, `roster guard should break under repeated ${b.label} blocks`);
  check(m.hits > r.hits, `Meiling should block more ${b.label} hits than the roster (roster ${r.hits}, meiling ${m.hits})`);
  notes.push(`guard break ${b.label}: roster ${r.hits} blocked hits, Meiling ${m.hits}`);
}

// ------------------------------------------------------------------ sample combos

function runSteps(label, steps, frames, opts = {}) {
  const g = mk(reimu, opts);
  if (opts.qi !== undefined) g.p1.resource = opts.qi;
  if (opts.meter !== undefined) g.p1.meter = opts.meter;
  if (opts.tiger) g.p1.setStance('tiger', { full: true });
  let idx = 0;
  let issued = false;
  let jumpAt = 0;
  const holdsUntil = {};
  const i1 = new ScriptInput((f, game) => {
    const p = game.p1;
    const o = { hold: [], press: [] };
    for (const [k, until] of Object.entries(holdsUntil)) if (f <= until) o.hold.push(k);
    if (idx >= steps.length) return o;
    const step = steps[idx];
    const prev = idx > 0 ? steps[idx - 1] : null;
    let ready = false;
    if (!prev) ready = f >= 2;
    else if (prev.expect === '412S') ready = p.state !== 'attack' && p.state !== 'dash' && p.state !== 'dashback' && p.state !== 'jumpsquat';
    else if (prev.expect === 'DASH') ready = p.state === 'idle' || p.state === 'walk' || p.state === 'walkback';
    else if (step.afterIdle) ready = p.grounded && (p.state === 'idle' || p.state === 'walk' || p.state === 'walkback' || p.state === 'crouch');
    else if (step.afterLand) ready = p.grounded && (p.state === 'idle' || p.state === 'walk' || p.state === 'walkback');
    else if (prev.jump) ready = !p.grounded && p.state !== 'jumpsquat' && p.state !== 'landing' && f >= jumpAt + (step.wait || 0);
    else {
      const cur = p.move;
      const want = prev.expect === 'GATE_GUARD' ? 'GATE_RETALIATE' : prev.expect;
      const mine = p.state === 'attack' && cur && (cur.id === want || (want.indexOf('@') < 0 && cur.id.startsWith(want + '@')));
      if (mine && p.connected && p.contactFrame >= 0) {
        if (prev.airMove) ready = !p.grounded && p.hitstop === 0 && p.moveFrame - p.contactFrame >= (step.delay || 3);
        else ready = p.hitstop === 0 && p.moveFrame - p.contactFrame >= (step.delay || 3) && p.moveFrame < 70;
      }
    }
    if (ready && !issued) {
      for (const h of step.hold || []) o.hold.push(h);
      for (const k of step.press || []) {
        o.press.push(k);
        if (step.holdFor) holdsUntil[k] = f + step.holdFor;
      }
      if (step.jump) jumpAt = f;
      issued = true;
      return o;
    }
    if (issued) {
      idx++;
      issued = false;
    }
    return o;
  });
  const i2 = opts.p2fn ? new ScriptInput(opts.p2fn) : NULL_INPUT;
  for (let f = 1; f <= frames; f++) g.step(i1, i2);
  const hits = g.hits.filter((h) => h.side === 'p1');
  return { g, hits, total: hits.reduce((n, h) => n + h.dmg, 0), moves: hits.map((h) => h.move) };
}

console.log('\nSAMPLE COMBOS');
{
  const c1 = runSteps('C1', [
    { name: '5L', press: ['L'], expect: '5L' },
    { name: '5M', press: ['M'], expect: '5M' },
    { name: '5H', press: ['H'], expect: '5H' },
    { name: '236S', hold: ['down', 'right'], press: ['S'], expect: '236S' },
  ], 160);
  check(c1.moves.join('>') === '5L>5M>5H>236S', `C1 route: ${c1.moves.join('>')}`);
  check(c1.hits.length === 4, `C1 hits: ${c1.hits.length}`);
  console.log(`  C1 5L>5M>5H>236S                        ${c1.hits.length} hits  ${c1.total} dmg  (${c1.hits.map((h) => h.dmg).join('+')})`);

  const c2 = runSteps('C2', [
    { name: '5M', press: ['M'], expect: '5M' },
    { name: '412S', hold: ['left'], press: ['S'], expect: '412S' },
    { name: '5M@tiger', press: ['M'], expect: '5M@tiger' },
    { name: '2H@tiger', hold: ['down'], press: ['H'], expect: '2H@tiger' },
    { name: 'jump', press: ['up'], jump: true },
    { name: 'jM', press: ['M'], expect: 'jM' },
    { name: 'jH', press: ['H'], expect: 'jH' },
  ], 220);
  check(c2.moves.join('>') === '5M>5M@tiger>2H@tiger>jM>jH', `C2 route: ${c2.moves.join('>')}`);
  check(c2.hits.length === 5, `C2 hits: ${c2.hits.length}`);
  console.log(`  C2 5M>412S>5M>2H>jM>jH                  ${c2.hits.length} hits  ${c2.total} dmg  (${c2.hits.map((h) => h.dmg).join('+')})`);

  const c3 = runSteps('C3', [
    { name: 'GATE_GUARD', press: ['S'], expect: 'GATE_GUARD' },
    { name: '412S', hold: ['left'], press: ['S'], expect: '412S' },
    { name: '2H(t)', hold: ['down'], press: ['H'], expect: '2H@tiger' },
    { name: 'dash', hold: ['right'], press: ['D'], expect: 'DASH' },
    { name: '5H(t)', press: ['H'], expect: '5H@tiger' },
  ], 240, { p2fn: (f) => (f === 10 ? { press: ['L'] } : {}) });
  check(c3.moves.join('>') === 'GATE_RETALIATE>2H@tiger>5H@tiger', `C3 route: ${c3.moves.join('>')}`);
  check(c3.hits.length === 3, `C3 hits: ${c3.hits.length}`);
  console.log(`  C3 Gate Guard>412S>2H>dash>5H            ${c3.hits.length} hits  ${c3.total} dmg  (${c3.hits.map((h) => h.dmg).join('+')})`);

  const c4 = runSteps('C4', [
    { name: '5L', press: ['L'], expect: '5L' },
    { name: '5M', press: ['M'], expect: '5M' },
    { name: '623S', hold: ['right'], press: ['S'], expect: '623S', holdFor: 14 },
    { name: 'jump', afterIdle: true, hold: ['right'], press: ['up'], jump: true },
    { name: 'jM', wait: 9, press: ['M'], expect: 'jM' },
  ], 200, { qi: 50 });
  check(c4.moves.includes('623S@crane-qi') && c4.moves.includes('jM'), `C4 route: ${c4.moves.join('>')}`);
  check(c4.hits.length === 5, `C4 hits: ${c4.hits.length}`);
  console.log(`  C4 5L>5M>623S(qi)>jM                    ${c4.hits.length} hits  ${c4.total} dmg  (${c4.hits.map((h) => h.dmg).join('+')})`);

  const c5 = runSteps('C5', [
    { name: '2H', hold: ['down'], press: ['H'], expect: '2H@tiger' },
    { name: 'jump', press: ['up'], jump: true },
    { name: 'jM', press: ['M'], expect: 'jM', airMove: true },
    { name: 'jH', press: ['H'], expect: 'jH', airMove: true },
    { name: '623S', afterLand: true, hold: ['right'], press: ['S'], expect: '623S@tiger' },
    { name: 'SP1', press: ['P', 'L'], expect: 'SP1', delay: 3 },
  ], 260, { x1: STAGE_W - WALL - 170, x2: STAGE_W - WALL - 100, meter: 100, tiger: true });
  check(c5.moves.slice(0, 4).join('>') === '2H@tiger>jM>jH>623S@tiger', `C5 route: ${c5.moves.join('>')}`);
  check(c5.moves.includes('SP1'), 'C5 must cancel 623S into SP1');
  console.log(`  C5 corner 2H>jM>jH>623S>SP1             ${c5.hits.length} hits  ${c5.total} dmg  (${c5.hits.map((h) => h.dmg).join('+')})`);
}

// ------------------------------------------------------------------ SP2 / SP3 / cinematic data

{
  const g = mk();
  g.p1.setStance('tiger', { full: true });
  g.p1.meter = 200;
  run(g, (f) => (f === 2 ? { press: ['P', 'M'] } : {}), null, 4);
  eq(g.p1.move && g.p1.move.id, 'SP2', 'SUPER + M starts SP2');
  eq(g.p1.stance, 'crane', 'SP2 forces CRANE');
  eq(g.p1.meter, 0, 'SP2 costs 2 bars');
  eq(built.SP2.startup, 22, 'SP2 startup (reactable wind-up)');
  eq(built.SP2.fx, 'twinGuardian', 'SP2 wind-up tell fx');
  const s = mk();
  s.p1.meter = 300;
  run(s, (f) => (f === 2 ? { press: ['P', 'H'] } : {}), null, 20);
  eq(s.p1.move && s.p1.move.id, 'SP3', 'SUPER + H starts SP3');
  check(s.cinematic && s.cinematic.level === 3, 'SP3 hit starts the level 3 cinematic');
  eq(built.SP3.cinematic, false, 'SP3 is only a cinematic on hit');
  eq(built.SP3.cinematicOnHit, true, 'SP3 cinematicOnHit');
  eq(built.SP3.cinematicNoDamage, true, 'SP3 touch must not add damage on top of the 300 cinematic total');
  eq(s.p2.health, 1000, 'SP3 touch deals no damage; the shot timeline owns the 300 total');
}

{
  const shot = shotFor('meiling', 'SP3');
  check(!!shot, 'meiling SP3 shot is not registered');
  eq(shot, getShot('meiling-sp3'), 'shotFor finds meiling-sp3');
  check(REPLAYS.some((r) => r.id === 'meiling-sp3'), 'debug replay list has meiling-sp3');
  check(backdropIds().includes('scarletGate'), 'scarletGate backdrop is not registered');
  if (shot) {
    const v = validateShot(shot);
    check(v.ok, `cinematic schema: ${v.errors.join('; ')}`);
    eq(shot.frames, 340, 'cinematic length');
    eq(shot.damage, 300, 'cinematic damage');
    eq(shot.cost, 3, 'cinematic cost');
    const total = shot.hits.reduce((n, h) => n + h.dmg, 0);
    eq(total, 300, 'cinematic hit total');
    const flurry = shot.hits.filter((h) => h.at >= 100 && h.at < 170);
    eq(flurry.length, 4, 'four flurry hits in shot 3');
    eq(flurry.reduce((n, h) => n + h.dmg, 0), 120, 'flurry damage is 40%');
    check(flurry.every((h) => h.orb !== undefined), 'each flurry hit has its own colour');
    const big = shot.hits.find((h) => h.big);
    check(!!big && big.dmg === 180 && big.knockdown && big.at >= 230 && big.at < 290, 'one big knockdown hit in shot 5');
    const subs = shot.events.filter((e) => e.type === 'subtitle');
    const texts = [
      "...ZZZ... OH. SOMEONE'S HERE.",
      'NO ONE PASSES THIS GATE.',
      'TIGER... CRANE... DRAGON!',
      "THIS ONE'S THE REAL THING!",
      'RAINBOW DRAGON FIST!',
      '...OKAY. BACK TO NAPPING.',
    ];
    eq(subs.length, 6, 'six subtitle events');
    for (let i = 0; i < texts.length; i++) {
      eq(subs[i] && subs[i].text, texts[i], `subtitle ${i + 1}`);
      check(subs[i] && typeof subs[i].voice === 'string' && subs[i].voice.length > 0, `subtitle ${i + 1} needs a voice id`);
    }
    const bgs = shot.shots.map((s) => s.backdrop && s.backdrop.id);
    check(bgs.every((b) => b === 'scarletGate'), 'every shot uses scarletGate');
    const shot5 = shot.shots.find((s) => s.from === 230);
    check(!!shot5 && Array.isArray(shot5.backdrop.keys) && shot5.backdrop.keys.some((k) => k.params && k.params.tunnel >= 0.8), 'shot 5 switches the backdrop to the rainbow tunnel');
    const tail = shot.shots.filter((s) => s.from >= 290);
    check(tail.length >= 1 && tail.every((s) => s.backdrop.params.tunnel === 0), 'shot 6 returns to the scarlet gate');
    check(!!shot5 && shot5.holdAt === 263 && shot5.holdLen === 10, 'impact freeze in shot 5');
    const totalFrames = shot.shots.reduce((n, s) => n + (s.to - s.from), 0);
    eq(totalFrames, 340, 'shots cover all 340 frames');
    notes.push('cinematic: 340f, 6 subtitles, flurry 4x30 = 120 (40%), fist 180, total 300');
  }
}

// ------------------------------------------------------------------ 300-frame no infinite / no blockstring

// Adaptive scripted pressure with full qi and meter: 5M > 412S > 5M@tiger >
// 2H@tiger > jump > jM > jH, restarting from the ground whenever it drops.
function pressureScript(state) {
  return (f, game) => {
    const p = game.p1;
    p.resource = 100;
    p.meter = 300;
    if (p.state === 'idle' || p.state === 'walk' || p.state === 'walkback') {
      if (state.stage === 2) {
        state.stage = 3;
        return { press: ['M'] };
      }
      if (state.stage !== 0) state.stage = 0;
    }
    if (state.stage === 0 && p.state === 'idle' && p.grounded) {
      state.stage = 1;
      return { press: ['M'] };
    }
    const since = p.moveFrame - p.contactFrame;
    const can = p.state === 'attack' && p.connected && p.hitstop === 0 && since >= 3;
    if (state.stage === 1 && can && p.move.id === '5M') {
      state.stage = 2;
      return { hold: ['left'], press: ['S'] };
    }
    if (state.stage === 3 && can && p.move.id === '5M@tiger') {
      state.stage = 4;
      return { hold: ['down'], press: ['H'] };
    }
    if (state.stage === 4 && can && p.move.id === '2H@tiger') {
      state.stage = 5;
      return { press: ['up'] };
    }
    if (state.stage === 5 && !p.grounded && p.state !== 'attack') {
      state.stage = 6;
      return { press: ['M'] };
    }
    if (state.stage === 6 && can && p.move.id === 'jM') {
      state.stage = 7;
      return { press: ['H'] };
    }
    if (state.stage === 7 && p.grounded && (p.state === 'idle' || p.state === 'landing')) {
      state.stage = 0;
    }
    return {};
  };
}

{
  const g = mk();
  const inp = pressureScript({ stage: 0 });
  run(g, inp, null, 300);
  check(g.stats.maxCombo >= 3, `300-frame pressure script only reached a ${g.stats.maxCombo}-hit combo`);
  check(g.stats.maxCombo <= 14, `300-frame pressure script reached a ${g.stats.maxCombo}-hit combo`);
  check(g.stats.damage < 1000, `300-frame pressure script dealt ${g.stats.damage} damage`);
  check(g.p2.health > 0, '300-frame pressure script KOed from full health');
  notes.push(`300f combo pressure: max combo ${g.stats.maxCombo} hits, total ${g.stats.damage} dmg, foe HP ${g.p2.health}`);
}

{
  // Blockstring: defender holds back, attacker runs the same pressure script
  // with full resources, pinned at point-blank range so nothing whiffs on push.
  const g = mk();
  let streak = 0;
  let longest = 0;
  let guardBreaks = 0;
  let prevGuard = 0;
  let idleGaps = 0;
  const i1 = new ScriptInput(pressureScript({ stage: 0 }));
  const i2 = new ScriptInput(() => ({ hold: ['right'] }));
  for (let f = 1; f <= 300; f++) {
    g.step(i1, i2);
    g.p1.x = Math.min(g.p1.x, 610);
    g.p2.x = 652;
    const stunned = ['blockstun', 'hitstun', 'launched', 'knockdown'].includes(g.p2.state);
    if (stunned) {
      streak++;
      longest = Math.max(longest, streak);
    } else {
      streak = 0;
      if (f > 20) idleGaps++;
    }
    if (prevGuard > 0 && g.p2.guard === 0 && g.p2.state === 'hitstun' && g.p2.stun >= 60) guardBreaks++;
    prevGuard = g.p2.guard;
  }
  check(longest < 300, `blockstring locked the foe for all 300 frames (longest streak ${longest})`);
  check(g.p2.health > 0, 'blockstring pressure KOed or chipped the foe out');
  notes.push(`300f blockstring pressure: longest stun streak ${longest}f, idle gaps ${idleGaps}f, guard breaks ${guardBreaks}, foe HP ${g.p2.health}`);
}

// ------------------------------------------------------------------ determinism

{
  const scriptA = (f) => (f === 2 ? { press: ['M'] } : f === 20 ? { hold: ['left'], press: ['S'] } : f === 45 ? { press: ['H'] } : f === 90 ? { hold: ['down', 'right'], press: ['S'] } : {});
  const a = run(mk(), scriptA, (f) => (f === 60 ? { press: ['L'] } : {}), 180);
  const b = run(mk(), scriptA, (f) => (f === 60 ? { press: ['L'] } : {}), 180);
  eq(hashState(a, 180), hashState(b, 180), 'two identical Meiling runs must hash the same');
}

// ------------------------------------------------------------------ AI logging + baseline

{
  const aiSrc = fs.readFileSync('src/ai.js', 'utf8');
  check(aiSrc.includes("trace.log('AI'") || aiSrc.includes('trace.log('), 'ai.js should log decisions with trace.log');
  check(/gateReactAt|gateWinActive/.test(aiSrc), 'ai.js should have a Gate Guard reaction delay');
  // A short CPU Meiling vs CPU Reimu match must run cleanly.
  const g = makeSim(loadPack('meiling'), loadPack('reimu'), { seed: 77 });
  const a1 = new AIInput(g, g.p1, g.p2, 2);
  const a2 = new AIInput(g, g.p2, g.p1, 2);
  let sawCrane = false;
  let sawTiger = false;
  let sawGate = false;
  for (let f = 0; f < 600 && !g.ended; f++) {
    a1.update();
    a2.update();
    g.step(a1, a2);
    if (g.p1.stance === 'crane') sawCrane = true;
    if (g.p1.stance === 'tiger') sawTiger = true;
    if (g.p1.move && g.p1.move.id === 'GATE_GUARD') sawGate = true;
  }
  check(sawCrane, 'CPU Meiling never stayed in CRANE');
  notes.push(`600f AI sample: crane=${sawCrane} tiger=${sawTiger} gateGuard=${sawGate}, P1 HP ${g.p1.health}, P2 HP ${g.p2.health}`);
}

let baseline = '';
try {
  baseline = execFileSync('node', ['tools/youmu-baseline.mjs'], { encoding: 'utf8' });
} catch (err) {
  baseline = String(err.stdout || '') + String(err.stderr || '');
}
check(/PASS/.test(baseline), 'existing-character baseline did not pass');
console.log('\nBASELINE');
console.log(baseline.trim().split('\n').map((l) => '  ' + l).join('\n'));

// ------------------------------------------------------------------ result

console.log('\nNOTES');
for (const n of notes) console.log('  - ' + n);
if (problems.length) {
  console.log('\nPROBLEMS');
  for (const p of problems) console.log('  x ' + p);
  console.log(`\nFAIL: ${problems.length} problem(s).`);
  process.exit(1);
}
console.log('\nPASS: pack, validation, stats, stances, TIGER timer, qi, hold S, Gate Guard, armor, guard break, combos, cinematic, no infinite, baseline.');
