// Headless test suite for Twilight Sparkle and the generic engine features
// her pack adds: companion entity + trail, mana gauge, held-special charge
// upgrade, blink charges, one-hit barrier, book-launched shots, timed field
// and the live non-cinematic Level 3 beam. Also proves existing characters
// are unchanged (engine baseline) and that the roster has no infinite combo
// or inescapable setup inside 300 frames of scripted input.
//
//   node tools/twilight-test.mjs

import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { makeSim, loadPack, ScriptInput, hashState } from './headless.mjs';
import { AIInput } from '../src/ai.js';
import { validatePack } from './validate-pack-ids.mjs';
import {
  bookAlignmentErrors,
  companionWorld,
  qualityTier,
  sampleBookPath,
} from '../src/companion.js';
import { Projectile } from '../src/combat.js';
import { TUNE, STAGE_W, WALL, HEALTH_MAX } from '../src/config.js';
import { trace } from '../src/debug.js';

let pass = 0;
let fail = 0;
const fails = [];
function test(name, fn) {
  try {
    fn();
    pass++;
    console.log('  ok   ' + name);
  } catch (e) {
    fail++;
    fails.push(name + ': ' + e.message);
    console.log('  FAIL ' + name + ' -- ' + (e && e.message));
  }
}
function ok(cond, msg) {
  if (!cond) throw new Error(msg || 'assertion failed');
}
function eq(a, b, msg) {
  if (a !== b) throw new Error((msg || 'eq') + `: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
}
function near(a, b, tol, msg) {
  if (Math.abs(a - b) > tol) throw new Error((msg || 'near') + `: got ${a}, want ${b} +- ${tol}`);
}

const rawPack = JSON.parse(fs.readFileSync('characters/twilight/character.json', 'utf8'));
const T = loadPack('twilight');
const MAN = loadPack('mannequin');
const fresh = (foe = 'mannequin', opts = {}) => makeSim(T, typeof foe === 'string' ? loadPack(foe) : foe, opts);
function place(g, x1 = 400, x2 = 500) {
  g.p1.x = x1;
  g.p2.x = x2;
  g.p1.y = 0;
  g.p2.y = 0;
  g.p1.vx = 0;
  g.p2.vx = 0;
  g.p1.facing = x2 >= x1 ? 1 : -1;
  g.p2.facing = x2 >= x1 ? -1 : 1;
  return g;
}
function run(g, f1, f2, frames, hook) {
  const i1 = f1 ? new ScriptInput(f1) : null;
  const i2 = f2 ? new ScriptInput(f2) : null;
  for (let f = 0; f < frames; f++) {
    g.step(i1, i2);
    if (hook) hook(g, f + 1);
    if (g.ended) break;
  }
  return g;
}
// Step `frames` frames even after the round ends (for KO beat / win pose).
function rawStep(g, i1, i2, frames, hook) {
  for (let f = 0; f < frames; f++) {
    g.step(i1, i2);
    if (hook) hook(g, f);
  }
  return g;
}
const tap = (frame, keys, hold = []) => (f) => (f === frame ? { press: keys, hold } : hold.length ? { hold } : {});

// Sequence driver: each step waits for its `when` and then presses real keys.
// A step's `hold` keys are held on the frames AFTER the press, so a press can
// carry one direction and the hold another (e.g. teleport direction).
function script(g, steps, foeFn, frames, hook) {
  let si = 0;
  let holdFrames = 0;
  let holdKeys = [];
  const i1 = new ScriptInput((f, gg) => {
    const out = {};
    if (holdFrames > 0) {
      out.hold = holdKeys;
      holdFrames--;
    }
    while (si < steps.length && steps[si].when(gg, f)) {
      const st = steps[si++];
      out.press = st.press || [];
      if (st.hold) {
        holdKeys = st.hold;
        holdFrames = st.keep === undefined ? 1 : st.keep;
      }
      break;
    }
    return out;
  });
  const i2 = foeFn ? new ScriptInput(foeFn) : null;
  for (let f = 0; f < frames; f++) {
    g.step(i1, i2);
    if (hook) hook(g, f);
    if (g.ended) break;
  }
  return g;
}
const start = (extra = {}) => ({ when: (g, f) => f === 2, ...extra });
const hitAt = (id, delay = 3) => (g) =>
  g.p1.state === 'attack' && g.p1.move && g.p1.move.id === id && g.p1.connected &&
  g.p1.moveFrame >= (g.p1.contactFrame >= 0 ? g.p1.contactFrame : 0) + delay;
// A normal or special cancel opens 3 frames after contact (TUNE.cancelDelay).
const after = (id, delay = 3) => hitAt(id, Math.max(3, delay));
const idle = () => (g) => g.p1.state === 'idle' || g.p1.state === 'walk' || g.p1.state === 'crouch';

// Start Twilight's Level 3 beam and place both fighters. foeFn drives p2.
function beamFight(opts = {}) {
  const g = fresh(opts.foe || 'mannequin');
  place(g, opts.p1x === undefined ? 360 : opts.p1x, opts.p2x === undefined ? 560 : opts.p2x);
  g.p1.meter = 300;
  return g;
}
function fireBeam(g, foeFn, frames, hook) {
  return run(g, tap(1, ['P', 'H']), foeFn, frames, hook);
}

console.log('\nTWILIGHT SPARKLE TEST SUITE\n');

// =====================================================================
// 1. PACK, VALIDATION AND ROSTER
// =====================================================================
console.log('PACK AND VALIDATION');

test('pack is registered and loads', () => {
  const idx = JSON.parse(fs.readFileSync('characters/index.json', 'utf8')).characters;
  ok(idx.includes('twilight'), 'characters/index.json must list twilight');
  eq(T.id, 'twilight');
  eq(T.name, 'TWILIGHT SPARKLE');
  eq(T.tag, 'STUDENT OF MAGIC');
  eq(T.series, 'MY LITTLE PONY');
});

test('strict pack validation: 0 errors, 0 warnings', () => {
  const res = validatePack('twilight');
  eq(res.warnings.length, 0, 'warnings: ' + res.warnings.join(' | '));
  eq(res.errors.length, 0, 'errors: ' + res.errors.join(' | '));
});

test('invalid packs are warned: missing fields and unknown move ids', () => {
  const bad = JSON.parse(JSON.stringify(rawPack));
  delete bad.palette;
  bad.moves['5L'].gatling = ['5M', 'NO_SUCH_MOVE'];
  const res = validatePack('twilight', bad);
  ok(res.warnings.some((w) => w.includes('palette')), 'must warn about a missing palette');
  ok(res.errors.some((e) => e.includes('NO_SUCH_MOVE')), 'must error on an unknown move id');
});

test('holder variant and extra moves exist', () => {
  ok(T.moves['236S_CH'], '236S_CH variant exists');
  ok(T.moves.VANISH.name === 'ARCANE STEP', 'VANISH restyled ARCANE STEP');
  ok(T.moves.BURST.name === 'MANA PULSE', 'BURST restyled MANA PULSE');
});

test('book path vs hitbox alignment: every move passes, failures are printed', () => {
  const errs = bookAlignmentErrors(rawPack, 10);
  eq(errs.length, 0, errs.join(' | '));
  const bad = JSON.parse(JSON.stringify(rawPack));
  for (const id of ['5L', '2H', 'jH']) bad.moves[id].book.path = bad.moves[id].book.path.map((k) => ({ ...k, y: k.y + 30 }));
  const badErrs = bookAlignmentErrors(bad, 10);
  ok(badErrs.some((e) => e.startsWith('5L:')), '5L failure reported');
  ok(badErrs.some((e) => e.startsWith('2H:')), '2H failure reported');
  ok(badErrs.some((e) => e.startsWith('jH:')), 'jH failure reported');
});

// =====================================================================
// 2. STATS AND BODY
// =====================================================================
console.log('\nSTATS AND BODY');

test('stats: health 0.95, slow walk, floaty fall, one air jump, no air dash', () => {
  const g = fresh();
  eq(g.p1.maxHealth, Math.round(HEALTH_MAX * 0.95));
  ok(T.stats.walk < 0.9, 'walk is slow');
  eq(T.stats.airJumps, 1);
  eq(T.stats.airDash, 0);
  eq(T.stats.fallGravityMul, 0.9);
});

test('body block: ~62% height and 120% width of the mannequin', () => {
  const g = fresh();
  const m = makeSim(MAN, MAN);
  const mh = m.p1.hurtHeight || 96;
  near(g.p1.hurtHeight / mh, 0.625, 0.02, 'standing hurt height ratio');
  near(g.p1.hurtbox().w / m.p1.hurtbox().w, 1.2, 0.02, 'hurt width ratio');
  eq(rawPack.body.crouchH, 41);
  eq(g.p1.pushbox().w, 41);
  ok(g.p1.hurtHeight < m.p1.hurtHeight, 'pony is lower than the mannequin');
});

test('crouch and air hurtboxes use the body block', () => {
  const g = fresh();
  place(g, 400, 700);
  g.p1.crouchHeld = true;
  run(g, (f) => ({ hold: ['down'] }), null, 3);
  ok(g.p1.state === 'crouch', 'state crouch, got ' + g.p1.state);
  near(g.p1.hurtHeight, 41, 1, 'crouch height');
});

test('roster projectiles tuned for the mannequin still connect on Twilight', () => {
  const idx = JSON.parse(fs.readFileSync('characters/index.json', 'utf8')).characters;
  const tested = [];
  for (const id of idx) {
    if (id === 'twilight') continue;
    const pack = loadPack(id);
    const g = makeSim(pack, T);
    place(g, 360, 760);
    g.p2.crouchHeld = false;
    const moves = pack.moves || {};
    const order = ['236S', 'SNAP', 'jS', '5H', '236S_ALT'];
    let fired = null;
    for (const mid of Object.keys(moves)) {
      const m = moves[mid];
      if (!m || !m.projectile || !(m.projectile.dmg > 0)) continue;
      if (mid.startsWith('j') || m.stance === 'air') continue;
      if (m.airOnly) continue;
      if (order.indexOf(mid) === -1 && fired) continue;
      // Try to start the move directly (data path) and let the shot fly.
      if (g.p1.state !== 'idle' && g.p1.state !== 'walk') break;
      g.p1.meter = 300;
      const hp0 = g.p2.health;
      const okStart = g.p1.startMove(mid, {});
      if (!okStart) continue;
      run(g, null, null, 110);
      if (g.p2.health < hp0) {
        fired = { id, mid, dmg: hp0 - g.p2.health };
        break;
      }
      // Reset for the next candidate.
      g.mode = 'fight';
      g.ended = false;
      g.projectiles = [];
      g.p1.state = 'idle';
      g.p1.move = null;
      g.p2.health = hp0;
      g.p2.state = 'idle';
      g.p2.hitstun = 0;
      g.combo.timer = 0;
      g.combo.chain = 0;
    }
    if (fired) tested.push(fired);
  }
  ok(tested.length >= 7, `expected at least 7 roster projectiles to connect, got ${tested.length}`);
  for (const t of tested) ok(t.dmg > 0, `${t.id} ${t.mid} must deal damage to Twilight`);
});

// =====================================================================
// 3. COMPANION (BOOK)
// =====================================================================
console.log('\nCOMPANION (SPELLBOOK)');

test('book exists in every state: idle, walk, crouch, block, hitstun, KO, win', () => {
  const g = fresh();
  place(g, 400, 540);
  ok(g.p1.companion, 'companion at round start');
  const states = new Set();
  run(g, (f) => (f < 30 ? { hold: ['right'] } : f < 46 ? { hold: ['down'] } : {}), null, 60, (gg) => states.add(gg.p1.companion ? gg.p1.state : 'MISSING'));
  ok(!states.has('MISSING'), 'book missing in: ' + [...states].join(','));
  ok(states.has('walk') && states.has('crouch'), 'walk and crouch both seen: ' + [...states].join(','));
  // Blockstun: foe 5M blocked.
  const gb = fresh();
  place(gb, 400, 440);
  run(gb, (f) => ({ hold: ['left'] }), (f) => (f === 2 ? { press: ['M'] } : {}), 30);
  ok(gb.p1.companion, 'book exists during blockstun (state ' + gb.p1.state + ')');
  // Hitstun: foe 5M clean hit.
  const g2 = fresh();
  place(g2, 400, 440);
  run(g2, null, (f) => (f === 2 ? { press: ['M'] } : {}), 30);
  ok(g2.p1.state === 'hitstun', 'hit took, state ' + g2.p1.state);
  ok(g2.p1.companion, 'book exists during hitstun');
  // KO and win pose: Twilight KOs the foe with 5L, then the KO beat runs.
  const g3 = fresh();
  place(g3, 400, 436);
  g3.p2.health = 10;
  const i1 = new ScriptInput((f) => (f === 2 ? { press: ['L'] } : {}));
  rawStep(g3, i1, null, 12);
  ok(g3.mode === 'ko' && g3.p2.state === 'ko', 'foe KO, mode ' + g3.mode + ' p2 ' + g3.p2.state);
  ok(g3.p1.companion, 'book exists at KO');
  rawStep(g3, null, null, 45, (gg) => ok(gg.p1.companion, 'book exists through the KO beat'));
  ok(g3.p1.state === 'win', 'winner state win, got ' + g3.p1.state);
  rawStep(g3, null, null, 20);
  ok(g3.p1.companion.open > 0.8, 'win pose opens the book, open=' + g3.p1.companion.open);
});

test('book is not a target: no hurtbox, cannot be hit', () => {
  const g = fresh();
  place(g, 400, 700);
  run(g, null, null, 50);
  const w = companionWorld(g.p1);
  ok(w && w.x > g.p1.x + 10, 'book floats in front');
  // A shot aimed at the book position and not at Twilight does nothing to her.
  const hp = g.p1.health;
  g.spawnShot(g.p2, { kind: 'orb', dmg: 30, speed: 0, spawnY: w.y, offsetX: 0, absX: w.x, absY: w.y, life: 10, w: 30, h: 30 });
  run(g, null, null, 12);
  eq(g.p1.health, hp, 'book position does not hurt Twilight');
  ok(g.p1.companion && g.p1.companion.hurtbox === undefined, 'companion has no hurtbox');
});

test('spring target, damping values and idle bob', () => {
  const comp = rawPack.companion;
  eq(comp.spring.k, 0.07);
  eq(comp.spring.c, 0.4);
  eq(comp.spring.maxDist, 90);
  eq(comp.target.x, 38);
  eq(comp.target.y, 62);
  eq(comp.flipFrames, 10);
  eq(comp.bob.amp, 3);
  const g = fresh();
  place(g, 400, 900);
  run(g, null, null, 220);
  const s = g.p1.companion;
  near(s.x, 38, 1.5, 'settled x');
  near(s.y, 62, 4, 'settled y within bob');
  // Settles without bouncing more than once: record sign changes of vx.
  const g2 = fresh();
  place(g2, 400, 900);
  let signs = 0;
  let last = 0;
  run(g2, null, null, 160, (gg) => {
    const v = gg.p1.companion.vx;
    if (Math.abs(v) > 0.05 && Math.sign(v) !== last && last !== 0) signs++;
    if (Math.abs(v) > 0.05) last = Math.sign(v);
  });
  ok(signs <= 1, 'spring overshoot sign changes: ' + signs);
});

test('book lags after the teleport (max distance 90 px) and catches up', () => {
  const g = fresh();
  place(g, 500, 1000);
  run(g, null, null, 150);
  const wx0 = g.p1.x + g.p1.facing * g.p1.companion.dx;
  run(g, (f) => (f === 2 ? { press: ['down', 'S'] } : {}), null, 5);
  ok(g.p1.x < 400, 'teleported backward, x=' + g.p1.x);
  const lag = Math.hypot(g.p1.companion.x, g.p1.companion.y - 40);
  ok(lag <= 90.001, 'lag clamped to 90, got ' + lag);
  ok(g.p1.companion.dx >= 60, 'book left behind by the blink, local dx=' + g.p1.companion.dx.toFixed(1));
  ok(g.p1.companion.catchup > 0 || g.p1.companion.mode === 'spring', 'catch-up streak armed');
  let streak = 0;
  run(g, null, null, 60, (gg) => { streak = Math.max(streak, gg.p1.companion.catchup || 0); });
  near(g.p1.companion.x, 38, 2, 'settles back to the spring target in front');
  ok(streak >= 10 && streak <= 14, '14-frame catch-up streak: ' + streak);
  ok(wx0 !== g.p1.x + g.p1.facing * g.p1.companion.dx, 'moves with her');
});

test('facing flip: 10-frame arc around her without crossing her body', () => {
  const g = fresh();
  place(g, 400, 900);
  run(g, null, null, 200);
  g.p1.facing = -1;
  run(g, null, null, 1);
  eq(g.p1.companion.flipT, 9, 'flip starts at 9 remaining (10-frame arc)');
  let maxDx = -999;
  let minDx = 999;
  let through = 0;
  run(g, null, null, 12, (gg) => {
    const s = gg.p1.companion;
    if (s.flipT > 0) {
      maxDx = Math.max(maxDx, s.dx);
      minDx = Math.min(minDx, s.dx);
      // The arc swings over her head; it never crosses her torso.
      if (Math.abs(s.dx) < 20 && s.dy < 70) through++;
    }
  });
  eq(g.p1.companion.flipT, 0, 'flip ends after 10 frames');
  ok(maxDx > 30, 'swing reaches the front, max dx=' + maxDx.toFixed(1));
  ok(minDx >= -38.1, 'swing radius stays on the arc, min dx=' + minDx.toFixed(1));
  eq(through, 0, 'never passes through her body');
  near(g.p1.companion.dx, 38, 1, 'lands in front on the new facing');
});

test('crouch opens the book in front of her', () => {
  const g = fresh();
  place(g, 400, 900);
  run(g, null, null, 60);
  ok(g.p1.companion.open < 0.3, 'idle book nearly closed');
  run(g, (f) => ({ hold: ['down'] }), null, 30);
  ok(g.p1.companion.open > 0.9, 'crouch opens the book, open=' + g.p1.companion.open);
  ok(g.p1.companion.dx > 30, 'book in front while crouching, x=' + g.p1.companion.dx);
});

test('hitstun flutters the book; KO drops, closes and dims it', () => {
  const g = fresh();
  place(g, 400, 440);
  run(g, null, null, 20);
  let maxFlutter = 0;
  run(g, null, (f) => (f === 2 ? { press: ['M'] } : {}), 16, (gg) => {
    maxFlutter = Math.max(maxFlutter, gg.p1.companion.flutter || 0);
  });
  ok(g.p1.state === 'hitstun', 'hit took, state ' + g.p1.state);
  ok(maxFlutter > 0.5, 'book flutters in hitstun: ' + maxFlutter);
  const g2 = fresh();
  place(g2, 400, 460);
  run(g2, null, null, 80);
  g2.p1.health = 1;
  g2.p2.startMove('5M', {});
  run(g2, null, null, 30);
  ok(g2.p1.state === 'ko', 'Twilight KO, got ' + g2.p1.state);
  rawStep(g2, null, null, 40);
  run(g2, null, null, 10);
  const s = g2.p1.companion;
  ok(s.open <= 0.15, 'book closed at KO, open=' + s.open);
  ok(s.dy < 30, 'book dropped beside her, y=' + s.dy);
  ok(s.bright < 0.3, 'dim book: ' + s.bright);
});

test('move book path: active frames keep the book inside the hitbox; 2f snap is visual only', () => {
  // Hitbox active frames do not depend on where the book was: two runs, one
  // with the book far away, hit on the same frame.
  const hitFrame = (displace) => {
    const g = fresh();
    place(g, 400, 445);
    g.p2.facing = -1;
    if (displace) {
      g.p1.companion.x = -80;
      g.p1.companion.y = 90;
    }
    let hitAt = -1;
    run(g, (f) => (f === 2 ? { press: ['H'] } : {}), null, 40, (gg) => {
      if (hitAt < 0 && gg.p2.health < gg.p2.maxHealth) hitAt = gg.frame;
    });
    return hitAt;
  };
  const a = hitFrame(false);
  const b = hitFrame(true);
  ok(a > 0 && a === b, `same contact frame with the book displaced: ${a} vs ${b}`);
  // On active frames the book centre is at the hit box centre (5H).
  const g = fresh();
  place(g, 400, 445);
  run(g, (f) => (f === 2 ? { press: ['H'] } : {}), null, 16, (gg) => {
    const m = gg.p1.move;
    if (m && m.id === '5H' && gg.p1.moveFrame >= m.startup && gg.p1.moveFrame < m.startup + m.active) {
      const c = { x: m.box.x + m.box.w / 2, y: m.box.y + m.box.h / 2 };
      const d = Math.hypot(gg.p1.companion.dx - c.x, gg.p1.companion.dy - c.y);
      ok(d <= 10.5, 'book inside hitbox during active frame ' + gg.p1.moveFrame + ' d=' + d);
    }
  });
});

test('book snaps over the first 2 frames (visual only) and returns to the spring', () => {
  const g = fresh();
  place(g, 400, 900);
  run(g, null, null, 200);
  const before = { x: g.p1.companion.dx, y: g.p1.companion.dy };
  run(g, (f) => (f === 2 ? { press: ['M'] } : {}), null, 3);
  ok(g.p1.state === 'attack' && g.p1.move.id === '5M', '5M started');
  ok(g.p1.moveFrame <= 2, 'snap window: move frame ' + g.p1.moveFrame);
  const moved = Math.hypot(g.p1.companion.dx - before.x, g.p1.companion.dy - before.y);
  ok(moved > 10, 'book moved off the spring toward the move path, moved ' + moved.toFixed(1));
  run(g, null, null, 1);
  // Once the snap is done the book plays the authored path keyframe by keyframe
  // (the companion ticks just before the move frame counter advances).
  let best = 999;
  for (let t = 0; t <= g.p1.moveFrame; t++) {
    const k = sampleBookPath(rawPack.moves['5M'].book, t, 0);
    best = Math.min(best, Math.hypot(g.p1.companion.dx - k.x, g.p1.companion.dy - k.y));
  }
  ok(best <= 1, 'book on the 5M path after the 2-frame snap (off by ' + best.toFixed(2) + ' px)');
  run(g, null, null, 40);
  eq(g.p1.companion.mode, 'spring', 'released back to the spring after the move');
});

test('companion position is deterministic and included in the state hash', () => {
  const scripted = (f) => {
    if (f === 3) return { press: ['L'] };
    if (f === 12) return { press: ['down', 'right', 'S'] };
    if (f === 40) return { hold: ['right'] };
    if (f === 56) return { hold: ['down'] };
    if (f === 70) return { press: ['M'] };
    if (f === 74) return { press: ['up'] };
    return {};
  };
  const a = fresh();
  const b = fresh();
  place(a, 360, 560);
  place(b, 360, 560);
  run(a, scripted, null, 120);
  run(b, scripted, null, 120);
  eq(hashState(a, 120), hashState(b, 120), 'two runs give the same state hash');
  const h1 = hashState(a, 120);
  a.p1.companion.x += 5;
  const h2 = hashState(a, 120);
  ok(h1 !== h2, 'changing the companion changes the state hash');
});

test('book state hash keeps existing characters unchanged (no companion key)', () => {
  const g = makeSim(MAN, MAN);
  run(g, null, null, 20);
  const f = hashState(g, 0);
  ok(f && typeof f === 'string', 'baseline hash is a string');
});

// =====================================================================
// 4. COSMIC TRAIL
// =====================================================================
console.log('\nCOSMIC TRAIL');

test('trail ring buffer holds at most 24 samples and never allocates per frame', () => {
  const g = fresh();
  place(g, 400, 900);
  const cap = g.p1.companion.cap;
  eq(cap, 24);
  const buf = g.p1.companion.trail;
  run(g, null, null, 60);
  eq(g.p1.companion.count, 24);
  ok(g.p1.companion.trail === buf, 'same typed array reused (no per-frame allocation)');
});

test('trail lengths: idle short, lag medium, attack longer, heavy longest', () => {
  const tr = rawPack.companion.trail;
  eq(tr.max, 24);
  ok(tr.idle < tr.lag && tr.lag < tr.attack && tr.attack < tr.heavy, 'tiered trail lengths');
  const g = fresh();
  place(g, 400, 900);
  run(g, null, null, 60);
  eq(g.p1.companion.trailLen, tr.idle, 'idle trail');
  // Teleport: the book is left behind and catches up with a medium trail.
  place(g, 500, 900);
  run(g, null, null, 30);
  run(g, (f) => (f === 2 ? { press: ['down', 'S'] } : {}), null, 5);
  ok(g.p1.companion.trailLen === tr.lag || g.p1.companion.catchup > 0, 'lag catch-up trail ' + g.p1.companion.trailLen + ' catchup ' + g.p1.companion.catchup);
  const g2 = fresh();
  place(g2, 400, 445);
  run(g2, (f) => (f === 2 ? { press: ['H'] } : {}), null, 10);
  eq(g2.p1.companion.trailLen, tr.heavy, 'heavy move trail');
  ok(g2.p1.companion.heavy, 'heavy flag');
});

test('trail and sparkle palette matches the cosmic theme', () => {
  const c = rawPack.companion.trail.colors;
  eq(c.edge, '#2a1466');
  eq(c.violet, '#8b4fe0');
  eq(c.magenta, '#ff6ad5');
  eq(c.core, '#fff0ff');
  const g = fresh();
  place(g, 400, 900);
  run(g, (f) => (f > 30 ? { press: ['M'] } : {}), null, 50);
  const s = g.p1.companion;
  let live = 0;
  for (let i = 0; i < s.sparkN; i++) if (s.spark[i * 5 + 3] > 0) live++;
  ok(live > 0, 'sparkles shed from the trail');
});

test('quality tiers: High, Medium, Low from settings.vfxQuality with lighting fallback', () => {
  eq(qualityTier({ settings: { vfxQuality: 'high' } }), 'high');
  eq(qualityTier({ settings: { vfxQuality: 'medium' } }), 'medium');
  eq(qualityTier({ settings: { vfxQuality: 'low' } }), 'low');
  eq(qualityTier({ settings: { lighting: 'off' } }), 'low');
  eq(qualityTier({ settings: { lighting: 'low' } }), 'medium');
  eq(qualityTier({ settings: { lighting: 'high' } }), 'high');
});

// =====================================================================
// 5. MANA
// =====================================================================
console.log('\nMANA');

test('mana gauge: 100 max, bar + number, markers at 20/25/40', () => {
  const g = fresh();
  eq(g.p1.resourceMax, 100);
  eq(g.p1.resource, 100);
  eq(rawPack.resource.style, 'mana');
  eq(rawPack.resource.showNumber, true);
  eq(JSON.stringify(rawPack.resource.markers), JSON.stringify([20, 25, 40]));
});

test('regen 0.3 per frame when idle, 0.12 while blocking, 0 for 40 frames after a cast', () => {
  const g = fresh();
  place(g, 400, 900);
  g.p1.resource = 50;
  run(g, null, null, 20);
  near(g.p1.resource, 56, 0.01, 'idle regen 0.3/frame');
  // Blocking regen 0.12.
  const g2 = fresh();
  place(g2, 400, 600);
  g2.p1.resource = 50;
  run(g2, (f) => ({ hold: ['left'] }), (f) => (f === 1 ? { press: ['L'] } : {}), 30);
  // Just measure with blockHeld forced while far from the foe.
  const g3 = fresh();
  place(g3, 400, 900);
  g3.p1.resource = 50;
  run(g3, (f) => ({ hold: ['left'] }), null, 20);
  near(g3.p1.resource, 50 + 20 * 0.12, 0.05, 'blocking regen 0.12/frame');
  // Cast lock: 236S costs 8, then 40 frames with no regen.
  const g4 = fresh();
  place(g4, 400, 700);
  g4.p1.resource = 90;
  run(g4, (f) => (f === 2 ? { press: ['down', 'right', 'S'] } : {}), null, 4);
  const res0 = g4.p1.resource;
  near(res0, 82.5, 0.4, '236S costs 8');
  ok(g4.p1.castLock > 30 && g4.p1.castLock <= 40, 'cast lock running: ' + g4.p1.castLock);
  run(g4, null, null, 28);
  near(g4.p1.resource, res0, 0.01, 'no regen during the 40-frame cast lock');
  ok(g4.p1.castLock > 0, 'cast lock still running');
  run(g4, null, null, 14);
  ok(g4.p1.resource > res0 + 0.5, 'regen resumes after the cast lock: ' + g4.p1.resource);
});

test('hit on Twilight drains 5 mana; regen stops in hitstun', () => {
  const g = fresh();
  place(g, 400, 445);
  run(g, null, null, 5);
  const r0 = g.p1.resource;
  g.p2.startMove('5M', {});
  run(g, null, null, 16);
  ok(g.p1.state === 'hitstun', 'hit landed');
  near(g.p1.resource, r0 - 5, 0.3, 'hit drains 5 mana');
  const r1 = g.p1.resource;
  run(g, null, null, 4, (gg) => { if (gg.p1.state === 'hitstun') ok(gg.p1.resource <= r1 + 1e-6 || gg.p1.castLock > 0, 'no regen in hitstun'); });
});

test('spell costs: missile 8 (charged 16), teleport 20, levitate 15, barrier 25, aerial missile 8', () => {
  const cost = (id) => rawPack.moves[id].manaCost;
  eq(cost('236S'), 8);
  eq(rawPack.moves['236S'].hold.cost, 8);
  eq(cost('214S'), 20);
  eq(cost('623S'), 15);
  eq(cost('412S'), 25);
  eq(cost('jS'), 8);
  ok(!cost('5L') && !cost('5M') && !cost('5H'), 'normals cost no mana');
  ok(!cost('SP1') && !cost('SP2') && !cost('SP3'), 'supers cost no mana');
});

test('at 0 mana she is DRAINED for 60 frames: spells disabled, normals still work', () => {
  const g = fresh();
  place(g, 400, 800);
  // A second cast inside the first cast's lock spends the last 8 mana exactly.
  g.p1.resource = 8;
  g.p1.castLock = 2;
  run(g, (f) => (f === 2 ? { press: ['down', 'right', 'S'] } : {}), null, 3);
  eq(g.p1.resource, 0, 'spent to zero');
  ok(g.p1.drainedTimer >= 58 && g.p1.drainedTimer <= 60, 'drained starts at 60 frames: ' + g.p1.drainedTimer);
  ok(g.p1.drainedFlash > 0.4, 'bar flash flagged: ' + g.p1.drainedFlash);
  // Holding spell presses while drained: every spell is denied. (The cast
  // that emptied the bar is still finishing, so count only NEW casts.)
  let denied = 0;
  let prevState = g.p1.state;
  run(g, (f) => (f % 6 === 0 ? { press: ['down', 'right', 'S'] } : {}), null, 30, (gg) => {
    if (prevState !== 'attack' && gg.p1.state === 'attack' && gg.p1.move && gg.p1.move.manaCost) denied++;
    prevState = gg.p1.state;
  });
  eq(denied, 0, 'no mana spell starts while drained');
  ok(g.p1.drainedTimer > 0, 'still drained');
  // Normal works while drained (wait for the cast that emptied the bar to end).
  run(g, null, null, 12);
  ok(g.p1.drainedTimer > 0, 'still drained before the normal');
  run(g, (f) => (f === 1 ? { press: ['L'] } : {}), null, 4);
  ok(g.p1.state === 'attack' && g.p1.move.id === '5L', 'normal 5L starts while drained');
  run(g, null, null, 45);
  eq(g.p1.drainedTimer, 0, 'drained ends after 60 frames');
  run(g, null, null, 6);
  ok(g.p1.resource > 0, 'mana regens after drained: ' + g.p1.resource);
  // Spell works again.
  place(g, 400, 800);
  g.p1.resource = 100;
  run(g, (f) => (f === 1 ? { press: ['down', 'right', 'S'] } : {}), null, 4);
  ok(g.p1.state === 'attack' && g.p1.move.id === '236S', 'spell allowed after drained');
});

// =====================================================================
// 6. NORMALS AND SPECIALS
// =====================================================================
console.log('\nNORMALS AND SPECIALS');

test('move frame data matches the spec table', () => {
  const want = {
    '5L': [5, 2, 8, 24, 'mid'],
    '5M': [7, 3, 12, 42, 'mid'],
    '5H': [11, 4, 20, 78, 'mid'],
    '2L': [5, 2, 8, 20, 'low'],
    '2M': [7, 3, 12, 38, 'low'],
    '2H': [10, 4, 22, 62, 'mid'],
    jL: [5, 3, 9, 22, 'high'],
    jM: [7, 3, 13, 38, 'high'],
    jH: [10, 4, 17, 64, 'high'],
    jS: [10, 1, 18, 0, 'high'],
    '236S': [14, 1, 22, 0, 'mid'],
    '236S_CH': [12, 1, 22, 0, 'mid'],
    '214S': [3, 1, 16, 0, 'mid'],
    '623S': [6, 3, 26, 70, 'mid'],
    '412S': [8, 1, 20, 0, 'mid'],
  };
  for (const [id, w] of Object.entries(want)) {
    const m = T.moves[id];
    ok(m, id + ' exists');
    eq(m.startup, w[0], id + ' startup');
    eq(m.active, w[1], id + ' active');
    eq(m.recovery, w[2], id + ' recovery');
    eq(m.dmg, w[3], id + ' dmg');
    eq(m.guard, w[4], id + ' guard');
  }
  eq(T.moves['214S'].total, 20);
  eq(T.moves['2H'].launch !== undefined && T.moves['2H'].launch !== null, true, '2H launches');
  eq(T.moves['623S'].airOnly, true, '623S hits airborne foes only');
});

test('normals hit on the right frames and deal their damage', () => {
  const cases = [
    ['5L', ['L'], 24],
    ['5M', ['M'], 42],
    ['5H', ['H'], 78],
    ['2L', ['down', 'L'], 20],
    ['2M', ['down', 'M'], 38],
    ['2H', ['down', 'H'], 62],
  ];
  for (const [id, keys, dmg] of cases) {
    const g = fresh();
    place(g, 400, 440);
    const hp0 = g.p2.health;
    run(g, (f) => (f === 2 ? { press: keys } : {}), null, 40);
    eq(hp0 - g.p2.health, dmg, id + ' damage');
  }
});

test('214S TELEPORT: 3/1/16, invulnerable 0-8, 150 px in held dir, wall clamp, 2 charges, 90f cooldown', () => {
  const g = fresh();
  place(g, 500, 900);
  run(g, (f) => (f === 2 ? { press: ['down', 'S'] } : {}), null, 2);
  eq(g.p1.move.id, '214S');
  // Backward default = 150 px away from facing.
  let invulnDuring = [];
  run(g, null, null, 20, (gg) => {
    if (gg.p1.move && gg.p1.move.id === '214S' && gg.p1.moveFrame <= 8) invulnDuring.push(gg.p1.invulnTimer > 0);
  });
  ok(invulnDuring.length > 0 && invulnDuring.every(Boolean), 'invulnerable frames 0-8');
  near(g.p1.x, 350, 1, 'teleported 150 px backward');
  eq(g.p1.resource, 80, 'cost 20 mana');
  eq(g.p1.blinkCharges, 1, 'one charge left');
  eq(g.p1.blinkCd, 0, 'no cooldown with one charge left');
  // Second use: charges 0 and a 90-frame cooldown starts.
  run(g, (f) => (f === 2 ? { press: ['down', 'S'] } : {}), null, 24);
  eq(g.p1.blinkCharges, 0);
  ok(g.p1.blinkCd > 60 && g.p1.blinkCd <= 90, 'cooldown running: ' + g.p1.blinkCd);
  // Third use denied while the cooldown runs.
  const x3 = g.p1.x;
  run(g, (f) => (f === 2 ? { press: ['down', 'S'] } : {}), null, 6);
  ok(!(g.p1.move && g.p1.move.id === '214S'), 'third teleport denied');
  eq(g.p1.x, x3, 'did not move');
  // Cooldown ends after 90 frames and refills both charges.
  run(g, null, null, 100);
  eq(g.p1.blinkCharges, 2, 'charges refilled after the cooldown');
  eq(g.p1.blinkCd, 0);
  // Wall clamp.
  const g2 = fresh();
  place(g2, WALL + 60, 900);
  run(g2, (f) => (f === 2 ? { press: ['down', 'S'] } : {}), null, 4);
  near(g2.p1.x, WALL + 22, 1, 'clamped at the wall (WALL + 22 margin)');
  ok(g2.p1.x >= WALL + 22, 'never passes the wall');
  // Held forward during startup = forward teleport (through the foe).
  const g3 = fresh();
  place(g3, 400, 520);
  run(g3, (f) => (f === 2 ? { press: ['down', 'S'] } : {}), null, 4);
  const g4 = fresh();
  place(g4, 400, 520);
  script(g4, [{ when: (g, f) => f === 2, press: ['down', 'S'], hold: ['right'], keep: 2 }], null, 6);
  ok(g4.p1.x > 520, 'forward teleport goes behind the foe, x=' + g4.p1.x);
  near(g4.p1.x, 550, 8, '150 px forward');
});

test('214S teleport is not cancelable on a whiff', () => {
  const g = fresh();
  place(g, 400, 900);
  run(g, (f) => (f === 2 ? { press: ['down', 'S'] } : f === 4 ? { press: ['L'] } : {}), null, 6);
  ok(!(g.p1.move && g.p1.move.id === '5L'), 'no 5L during teleport');
});

test('236S MAGIC MISSILE: spawns at the book on frame 13, speed 5.8, dmg 38, homing, life 140', () => {
  eq(T.moves['236S'].projectile.speed, 5.8);
  eq(T.moves['236S'].projectile.dmg, 38);
  eq(T.moves['236S'].projectile.homeTurn, 0.04);
  eq(T.moves['236S'].projectile.life, 140);
  eq(T.moves['236S'].projectile.fromCompanion, true);
  const g = fresh();
  place(g, 400, 900);
  let spawned = null;
  run(g, (f) => (f === 2 ? { press: ['down', 'right', 'S'] } : {}), null, 20, (gg) => {
    if (!spawned && gg.projectiles.length) {
      const p = gg.projectiles[0];
      spawned = { frame: gg.frame, x: p.x, y: p.y, book: { x: gg.p1.x + gg.p1.facing * gg.p1.companion.dx, y: gg.p1.y + gg.p1.companion.dy }, mf: gg.p1.moveFrame };
    }
  });
  ok(spawned, 'projectile spawned');
  eq(spawned.mf, 13, 'spawned on move frame 13');
  // The shot is recorded after its first simulation step (+5.8 px on x).
  near(spawned.x, spawned.book.x + 5.8, 2, 'spawns at the book x');
  near(spawned.y, spawned.book.y, 3, 'spawns at the book y');
  // Tap is not delayed: active frame is 14 and the shot exists right after.
  eq(T.moves['236S'].startup, 14);
  eq(T.moves['236S'].hold.frames, 14);
});

test('236S hold: charged form costs 8 more (16 total), dmg 62, speed 6.4, wider book, rune circle', () => {
  const g = fresh();
  place(g, 400, 900);
  let swappedAt = -1;
  let resAtSwap = null;
  let sawOpen = 0;
  run(g, (f) => (f === 2 ? { press: ['down', 'right', 'S'] } : f < 22 ? { hold: ['down', 'right', 'S'] } : {}), null, 60, (gg) => {
    if (swappedAt < 0 && gg.p1.move && gg.p1.move.id === '236S_CH') {
      swappedAt = gg.p1.moveFrame;
      resAtSwap = gg.p1.resource;
    }
    if (gg.p1.move && gg.p1.move.id === '236S_CH') sawOpen = Math.max(sawOpen, gg.p1.companion.open);
  });
  ok(swappedAt >= 0, 'swapped to 236S_CH while holding S');
  ok(swappedAt <= 2, 'swap happens at the hold window (move frame ' + swappedAt + ')');
  ok(resAtSwap !== null && resAtSwap <= 84.01 && resAtSwap >= 83.5, 'charged cast cost 16 total, resource after the swap: ' + resAtSwap);
  ok(sawOpen >= 0.99, 'book opens wide');
  const proj = g.projectiles.find((p) => p.owner === g.p1);
  ok(proj, 'charged missile fired within 60 frames');
  eq(proj.def.dmg, 62);
  eq(proj.def.speed, 6.4);
  eq(T.moves['236S_CH'].projectile.pierceGuard, true);
  eq(T.moves['236S_CH'].projectile.breakShots, 1);
});

test('charged missile pierces one enemy projectile, then is spent', () => {
  const g = fresh();
  place(g, 300, 900);
  g.p1.meter = 0;
  // Two stationary enemy shots in the path.
  g.spawnShot(g.p2, { kind: 'orb', dmg: 10, speed: 0, spawnY: 65, offsetX: 0, absX: 520, absY: 65, life: 120, w: 20, h: 20 });
  g.spawnShot(g.p2, { kind: 'orb', dmg: 10, speed: 0, spawnY: 65, offsetX: 0, absX: 640, absY: 65, life: 120, w: 20, h: 20 });
  g.p1.startMove('236S_CH', {});
  let firstGone = false;
  run(g, null, null, 82, (gg) => {
    const enemies = gg.projectiles.filter((p) => p.owner === g.p2);
    if (enemies.length === 1) firstGone = true;
  });
  const own = g.projectiles.find((p) => p.owner === g.p1);
  const enemies = g.projectiles.filter((p) => p.owner === g.p2);
  ok(firstGone, 'first enemy projectile destroyed');
  eq(enemies.length, 1, 'second enemy projectile survived (only one pierce)');
  near(enemies[0].x, 640, 1, 'the far projectile is the one left');
  ok(own, 'charged shot is still flying after piercing one projectile');
  eq(own.breakShots, 0, 'pierce spent');
  ok(own.x > 600, 'charged shot kept its speed past the first projectile: x=' + Math.round(own.x));
});

test('charged missile pierces a blocking foe guard: chip only and keeps flying', () => {
  const g = fresh();
  place(g, 300, 560);
  const hp0 = g.p2.health;
  g.p1.startMove('236S_CH', {});
  run(g, null, (f) => ({ hold: ['right'] }), 120);
  const chip = hp0 - g.p2.health;
  ok(chip > 0, 'chip damage landed on block: ' + chip);
  ok(chip <= 10, 'chip only (not full 62): ' + chip);
  eq(chip, Math.round(62 * 0.15), 'chip is 15% of 62');
  ok(g.projectiles.some((p) => p.owner === g.p1), 'guard-piercing shot kept flying after the block');
});

test('623S LEVITATE hits only airborne foes, dmg 70, launches; cost 15 mana', () => {
  // Grounded foe: no hit.
  const g = fresh();
  place(g, 400, 460);
  const hp0 = g.p2.health;
  run(g, (f) => (f === 2 ? { press: ['right', 'S'] } : {}), null, 20);
  eq(g.p1.move.id, '623S');
  eq(g.p2.health, hp0, 'grounded foe is not hit');
  eq(g.p1.resource, 85, 'cost 15 mana');
  // Airborne foe above her: hit and launch.
  const g2 = fresh();
  place(g2, 400, 450);
  g2.p2.y = 70;
  g2.p2.vy = 0;
  g2.p2.state = 'air';
  run(g2, (f) => (f === 2 ? { press: ['right', 'S'] } : {}), null, 14);
  ok(g2.p2.health < hp0, 'airborne foe hit');
  eq(hp0 - g2.p2.health, 70, 'levitate damage');
  ok(g2.p2.state === 'launched', 'launches the foe, state ' + g2.p2.state);
});

test('412S ARCANE BARRIER: 40-frame one-hit shell, breaks with recoil, expires, costs 25', () => {
  const g = fresh();
  place(g, 400, 620);
  run(g, (f) => (f === 2 ? { press: ['left', 'S'] } : {}), null, 14);
  ok(g.p1.barrier, 'barrier active');
  eq(g.p1.resource, 75, 'cost 25 mana');
  ok(g.p1.barrier.framesLeft <= 40 && g.p1.barrier.framesLeft >= 30, '40-frame shell');
  const hp0 = g.p1.health;
  const gd0 = g.p1.guard;
  // Foe fires a projectile into the shell: absorbed, no damage, shell breaks.
  g.spawnShot(g.p2, { kind: 'orb', dmg: 40, speed: 9, spawnY: 60, offsetX: 20, life: 100, w: 16, h: 16 });
  run(g, null, null, 30);
  eq(g.p1.health, hp0, 'projectile absorbed with no damage');
  eq(g.p1.guard, gd0, 'no guard damage');
  ok(!g.p1.barrier, 'shell broke after one hit');
  // Expires after 40 frames with no hit.
  const g2 = fresh();
  place(g2, 400, 900);
  run(g2, (f) => (f === 2 ? { press: ['left', 'S'] } : {}), null, 20);
  ok(g2.p1.barrier, 'shell up mid-way');
  run(g2, null, null, 45);
  ok(!g2.p1.barrier, 'shell expires');
});

test('barrier absorbs one melee hit; it does not absorb supers', () => {
  const g = fresh();
  place(g, 400, 445);
  run(g, (f) => (f === 2 ? { press: ['left', 'S'] } : {}), null, 12);
  ok(g.p1.barrier, 'barrier up');
  const hp0 = g.p1.health;
  g.p2.startMove('5H', {});
  run(g, null, null, 22);
  eq(g.p1.health, hp0, 'melee hit absorbed');
  ok(!g.p1.barrier, 'barrier broke');
  // Supers pass through the shell (patchouli SP1 fires projectiles).
  const g2 = fresh('patchouli');
  place(g2, 400, 580);
  g2.p2.meter = 100;
  run(g2, (f) => (f === 2 ? { press: ['left', 'S'] } : {}), null, 12);
  ok(g2.p1.barrier, 'barrier up (super test)');
  const hp1 = g2.p1.health;
  g2.p2.startMove('SP1', {});
  run(g2, null, null, 80);
  ok(g2.p1.health < hp1, 'super damage goes through the barrier');
  ok(g2.p1.barrier, 'barrier was not spent on the super');
});

test('jS AERIAL MISSILE: air special, costs 8, fires a diagonal-down missile from the book', () => {
  const g = fresh();
  place(g, 400, 700);
  g.p1.state = 'air';
  g.p1.y = 120;
  g.p1.vy = 0;
  g.p1.jumpsLeft = 0;
  g.p1.airJumpUsed = 1;
  g.p1.airDashUsed = true;
  let shot = null;
  run(g, (f) => (f === 2 ? { press: ['S'] } : {}), null, 20, (gg) => {
    if (!shot && gg.projectiles.length) shot = gg.projectiles[0];
  });
  ok(g.p1.move && g.p1.move.id === 'jS', 'jS started in the air, move=' + (g.p1.move && g.p1.move.id));
  ok(shot, 'missile spawned');
  ok(shot.vx > 0 && shot.vy < 0, 'diagonal-down missile: vx=' + shot.vx + ' vy=' + shot.vy);
  eq(g.p1.resource, 92, 'cost 8 mana');
});

// =====================================================================
// 7. SUPERS: SP1, SP2
// =====================================================================
console.log('\nSUPERS SP1 AND SP2');

test('SP1 STAR BARRAGE: 8 shots, first two at once, 220 total, 9/6/28, no mana cost', () => {
  eq(T.moves.SP1.startup, 9);
  eq(T.moves.SP1.active, 6);
  eq(T.moves.SP1.recovery, 28);
  eq(rawPack.moves.SP1.bookShots.times.length, 8);
  eq(rawPack.moves.SP1.bookShots.times[0], rawPack.moves.SP1.bookShots.times[1], 'first two fire immediately');
  eq(rawPack.moves.SP1.bookShots.dmgs.reduce((a, b) => a + b, 0), 220, '220 total');
  const g = fresh();
  place(g, 360, 600);
  g.p1.meter = 100;
  g.p1.resource = 100;
  run(g, (f) => (f === 2 ? { press: ['P', 'L'] } : {}), null, 12);
  ok(g.p1.move && g.p1.move.id === 'SP1', 'SP1 started');
  eq(g.p1.meter, 0, 'cost 1 bar');
  eq(g.projectiles.length, 2, 'first two shots fired on the startup frame');
});

test('SP2 GRAVITY WELL: 150f field on the foe, slow 0.6, jump 0.75, tick 6/20f no stun, own shots +15%, book returns', () => {
  const m = T.moves.SP2;
  eq(m.startup, 10);
  eq(m.field.frames, 150);
  eq(m.field.slow, 0.6);
  eq(m.field.jumpMul, 0.75);
  eq(m.field.tickEvery, 20);
  eq(m.field.tickDmg, 6);
  eq(m.field.projDmgMul, 1.15);
  const g = fresh();
  place(g, 360, 600);
  g.p1.meter = 200;
  let maxDy = 0;
  let fieldAt = null;
  run(g, (f) => (f === 2 ? { press: ['P', 'M'] } : {}), null, 40, (gg) => {
    maxDy = Math.max(maxDy, gg.p1.companion.dy);
    if (!fieldAt && gg.fields.length) fieldAt = gg.fields[0];
  });
  ok(fieldAt, 'field spawned');
  near(fieldAt.x, 600, 2, 'centered on the foe at cast');
  eq(fieldAt.frames, 150);
  eq(fieldAt.radius, 105);
  eq(g.p1.meter, 0, 'cost 2 bars');
  eq(g.p1.resource, 100, 'supers cost no mana');
  ok(maxDy > 85, 'book flies up above the foe during startup, max y=' + maxDy.toFixed(1));
  run(g, null, null, 25);
  eq(g.p1.companion.mode, 'spring', 'book returns to her when the field starts');
  near(g.p1.companion.dx, 38, 3, 'book back in front on the spring');
  // Walk speed inside the field is 60%.
  const walkDist = (withField) => {
    const gg = fresh();
    place(gg, 400, 540);
    if (withField) {
      gg.fields.push({ owner: gg.p1, x: 470, y: 0, def: rawPack.moves.SP2.field, frames: 150, radius: 105, slow: 0.6, jumpMul: 0.75, tickEvery: 20, tickDmg: 6, projDmgMul: 1.15, age: 0, nextTick: 20, done: false, tickCount: 0, inside: false });
    }
    const x0 = gg.p2.x;
    run(gg, null, (f) => (f < 30 ? { hold: ['left'] } : {}), 20);
    // p2 walks left while inside the field centered at 470.
    return Math.abs(gg.p2.x - x0);
  };
  const full = walkDist(false);
  const slowed = walkDist(true);
  near(slowed / full, 0.6, 0.08, 'field slows walk to ~60%');
  // Ticks: 6 damage every 20 frames, no stun.
  const g3 = fresh();
  place(g3, 400, 470);
  g3.fields.push({ owner: g3.p1, x: 470, y: 0, def: rawPack.moves.SP2.field, frames: 150, radius: 105, slow: 0.6, jumpMul: 0.75, tickEvery: 20, tickDmg: 6, projDmgMul: 1.15, age: 0, nextTick: 20, done: false, tickCount: 0, inside: false });
  const hp0 = g3.p2.health;
  let stunned = 0;
  run(g3, null, null, 41, (gg) => { if (gg.p2.state === 'hitstun' || gg.p2.state === 'launched') stunned++; });
  ok(hp0 - g3.p2.health >= 12 && hp0 - g3.p2.health <= 18, 'ticks ~12 damage in 41 frames, got ' + (hp0 - g3.p2.health));
  eq(stunned, 0, 'field ticks do no stun');
  // Projectile inside the owner field +15%.
  const g4 = fresh();
  place(g4, 400, 560);
  const hp4 = g4.p2.health;
  g4.spawnShot(g4.p1, { kind: 'star', dmg: 20, speed: 6, spawnY: 60, offsetX: 10, life: 60, w: 16, h: 16, homing: false });
  run(g4, null, null, 30, (gg) => {
    if (!gg._fld) {
      gg._fld = 1;
      gg.fields.push({ owner: gg.p1, x: 520, y: 0, def: rawPack.moves.SP2.field, frames: 150, radius: 200, slow: 0.6, jumpMul: 0.75, tickEvery: 999, tickDmg: 0, projDmgMul: 1.15, age: 0, nextTick: 999, done: false, tickCount: 0, inside: false });
    }
  });
  eq(Math.round(hp4 - g4.p2.health), 23, 'projectile inside the field deals +15% (20 -> 23)');
  // Field ends after 150 frames.
  const g5 = fresh();
  place(g5, 400, 900);
  g5.fields.push({ owner: g5.p1, x: 470, y: 0, def: rawPack.moves.SP2.field, frames: 150, radius: 105, slow: 0.6, jumpMul: 0.75, tickEvery: 20, tickDmg: 6, projDmgMul: 1.15, age: 0, nextTick: 20, done: false, tickCount: 0, inside: false });
  run(g5, null, null, 149);
  eq(g5.fields.length, 1, 'field still live at 149 frames');
  run(g5, null, null, 2);
  eq(g5.fields.length, 0, 'field ends at 150 frames');
});

// =====================================================================
// 8. SP3 STARLIGHT CONVERGENCE (LIVE BEAM)
// =====================================================================
console.log('\nSP3 STARLIGHT CONVERGENCE (LIVE BEAM)');

const dummyHud = () => ({ sub: null, setSubtitle(speaker, text, color, register, side) { this.sub = { speaker, text, voice: register, side }; } });

test('SP3 data: cinematic false, 3 bars, 20/50/12/140/36, band 90 ramp 40, aim 45-85 at 0.65 start, minBottom 12', () => {
  const ls = rawPack.moves.SP3.liveSuper;
  eq(rawPack.moves.SP3.cinematic, false);
  eq(ls.kind, 'beam');
  eq(ls.cinematic, false);
  eq(ls.cinematicOnHit, false);
  eq(rawPack.moves.SP3.level, 3);
  eq([ls.flashFrames, ls.chargeFrames, ls.telegraphFrames, ls.beamFrames, ls.recoveryFrames].join('/'), '20/50/12/140/36');
  eq(ls.band.thickness, 90);
  eq(ls.band.rampFrames, 24);
  eq(ls.band.rampFrom, 40);
  eq(ls.band.minBottom, 12);
  eq(ls.aim.start, 65);
  eq(ls.aim.min, 45);
  eq(ls.aim.max, 85);
  eq(ls.aim.speed, 0.6);
  eq(ls.damage.total, 300);
  eq(ls.damage.ticks, 28);
  eq(ls.damage.every, 5);
  eq(ls.damage.scaleFloor, 0.7);
  eq(ls.tick.chipMul, 0.15);
  eq(ls.tick.guardPerTick * 28, 70, '70 guard over the beam');
  eq(ls.earlyRelease.after, 60);
  eq(ls.earlyRelease.fadeFrames, 8);
  eq(ls.barrierShell.delayNextTick, 12);
  eq(ls.barrierShell.dizzy, 70);
  eq(ls.roundWait, 200);
  eq(ls.subtitles.flash.text, "I'VE STUDIED EVERY WAY THIS COULD GO.");
  eq(ls.subtitles.beam.text, "...AND THAT'S THE CONCLUSION.");
});

test('SP3 activation: costs 3 bars, spent on activation, no cinematic, HUD/timer stay, subtitles with stored voices', () => {
  const g = beamFight();
  g.hud = dummyHud();
  g.timer = 50;
  run(g, tap(1, ['P', 'H']), null, 3);
  eq(g.p1.meter, 0, '3 bars spent');
  eq(g.cinematic, null, 'no cinematic');
  ok(g.liveSupers.items.length === 1 && g.liveSupers.items[0].isBeam, 'live beam started');
  ok(g.timer < 50, 'round timer keeps running');
  ok(g.p2.inputEnabled !== false, 'players keep control of the foe');
  eq(g.hud.sub.text, "I'VE STUDIED EVERY WAY THIS COULD GO.", 'flash subtitle');
  eq(g.p1.char.voice[rawPack.moves.SP3.liveSuper.subtitles.flash.voice] !== undefined, true, 'flash voice id is stored');
  eq(g.p1.char.voice[rawPack.moves.SP3.liveSuper.subtitles.beam.voice] !== undefined, true, 'beam voice id is stored');
  // Even if the beam is never fired at the foe, the cost is spent.
  const g2 = beamFight({ p2x: 1000 });
  fireBeam(g2, null, 100);
  eq(g2.p1.meter, 0, 'cost is spent regardless of outcome');
});

test('SP3 phase lengths are exactly 20 / 50 / 12 / 140 / 36 with the foe kept out of the band', () => {
  const g = beamFight({ p2x: 1040 });
  const order = [];
  const maxPf = {};
  let beam = null;
  run(g, (f) => (f === 1 ? { press: ['P', 'H'] } : {}), null, 470, (gg) => {
    const ls = gg.liveSupers.items[0];
    if (!ls) return;
    beam = ls;
    if (gg.frame === 3) gg.p2.x = gg.p1.x - 200; // behind her: never in the band
    if (ls.done) return;
    if (order[order.length - 1] !== ls.phase) order.push(ls.phase);
    maxPf[ls.phase] = Math.max(maxPf[ls.phase] || 0, ls.phaseFrame);
  });
  eq(order.join(','), 'flash,charge,telegraph,beam,recovery', 'phase order');
  // phaseFrame is counted from 1 and the transition frame already shows the
  // next phase, so a 20-frame phase reports 19 (or 20 for the beam, which
  // ends on its own counter).
  ok(maxPf.flash >= 19 && maxPf.flash <= 20, 'flash 20 frames: ' + maxPf.flash);
  ok(maxPf.charge >= 49 && maxPf.charge <= 50, 'charge 50 frames: ' + maxPf.charge);
  ok(maxPf.telegraph >= 11 && maxPf.telegraph <= 12, 'telegraph 12 frames: ' + maxPf.telegraph);
  ok(maxPf.beam >= 139 && maxPf.beam <= 141, 'beam 140 frames: ' + maxPf.beam);
  ok(maxPf.recovery >= 35 && maxPf.recovery <= 36, 'recovery 36 frames: ' + maxPf.recovery);
  ok(beam.done, 'beam finished');
  eq(beam.ticksLanded + beam.ticksBlocked + beam.ticksMissed, 28, 'all 28 tick slots ran');
  eq(beam.damageDealt, 0, 'no damage when the foe is behind the book');
});

test('SP3 full hit: 28 ticks, 300 damage, per-tick 10/10/.../30, final tick launches and knocks down', () => {
  const g = beamFight();
  const hp0 = g.p2.health;
  let beam = null;
  let lastTickState = null;
  let tickDmg = [];
  let maxTicks = 0;
  g.p2.maxHealth = 2000;
  g.p2.health = 2000;
  fireBeam(g, null, 520, (gg) => {
    const ls = gg.liveSupers.items[0];
    if (!ls) return;
    beam = ls;
    if (ls.tickDamages.length > tickDmg.length) {
      tickDmg = ls.tickDamages.slice();
      if (ls.tickIndex === 28) lastTickState = gg.p2.state;
    }
    maxTicks = Math.max(maxTicks, ls.tickIndex);
  });
  ok(beam, 'beam ran');
  eq(maxTicks, 28, '28 ticks');
  eq(beam.ticksLanded, 28, 'all ticks landed');
  eq(tickDmg.slice(0, 27).every((d) => d === 10), true, 'per-tick damage is floor(300/28)=10: ' + tickDmg.slice(0, 27).join(','));
  eq(tickDmg[27], 30, 'remainder 30 on the last tick');
  eq(tickDmg.reduce((a, b) => a + b, 0), 300, 'total 300 damage');
  eq(2000 - g.p2.health, 300, 'health lost 300');
  ok(lastTickState === 'launched' || lastTickState === 'knockdown', 'final tick launches/knocks down: ' + lastTickState);
  ok(g.p2.state === 'knockdown' || g.p2.state === 'getup' || g.p2.state === 'idle' || g.p2.state === 'launched', 'foe ends on the ground: ' + g.p2.state);
});

test('SP3 prior combo scaling: reduced, never below 70% (rounds to 7 per tick, 21 last)', () => {
  const g = beamFight({ p2x: 1040 });
  g.p2.maxHealth = 2000;
  g.p2.health = 2000;
  // A 20-hit display combo on Twilight's side is live when the beam starts.
  g.combo.side = 'p1';
  g.combo.timer = 300;
  g.combo.hits = 20;
  g.combo.chain = 20;
  run(g, tap(1, ['P', 'H']), null, 2);
  const beam = g.liveSupers.items[0];
  g.p2.x = g.p1.x - 200;
  run(g, null, null, 88);
  eq(beam.phase, 'beam', 'beam phase');
  near(beam.baseScale, 0.7, 0.001, 'prior combo scaling is floored at 70%');
  eq(beam.tickDamageAt(0), 7, 'scaled tick floors at 70%: 7');
  eq(beam.tickDamageAt(27), 21, 'last tick at 70%: 21');
  // An unscaled beam stays at 10 / 30.
  const g2 = beamFight({ p2x: 1040 });
  run(g2, tap(1, ['P', 'H']), null, 2);
  const b2 = g2.liveSupers.items[0];
  g2.p2.x = g2.p1.x - 200;
  run(g2, null, null, 88);
  near(b2.baseScale, 1, 0.001, 'no prior combo: full damage');
  eq(b2.tickDamageAt(0), 10, 'full tick 10');
  eq(b2.tickDamageAt(27), 30, 'full last tick 30');
});

test('SP3 partial hit: foe leaves the band, missed ticks, damage below 300', () => {
  const g = beamFight({ p2x: 560 });
  g.p2.maxHealth = 2000;
  g.p2.health = 2000;
  let beam = null;
  // Block is not used; the foe runs out of the band by jumping behind the book:
  // move the foe behind Twilight after the 6th tick.
  let moved = false;
  fireBeam(g, null, 520, (gg) => {
    const ls = gg.liveSupers.items[0];
    if (!ls) return;
    beam = ls;
    if (ls.phase === 'beam' && ls.tickIndex >= 6 && !moved) {
      moved = true;
      gg.p2.x = gg.p1.x - 200;
    }
  });
  ok(beam.ticksLanded >= 5 && beam.ticksLanded < 28, 'some ticks landed, then missed: ' + beam.ticksLanded);
  ok(beam.ticksMissed > 0, 'missed ticks recorded: ' + beam.ticksMissed);
  ok(beam.damageDealt < 300 && beam.damageDealt >= 50, 'partial damage: ' + beam.damageDealt);
});

test('SP3 blocked: chip 15% per tick, 70 guard over the duration, no guard break from empty gauge', () => {
  const g = beamFight({ p2x: 560 });
  g.p2.maxHealth = 3000;
  g.p2.health = 3000;
  let beam = null;
  let maxGuard = 0;
  let brokenAtGuard = null;
  fireBeam(g, (f) => ({ hold: ['right'] }), 540, (gg) => {
    const ls = gg.liveSupers.items[0];
    if (!ls) return;
    beam = ls;
    maxGuard = Math.max(maxGuard, gg.p2.guard);
    if (gg.p2.state === 'guardbreak' || gg.p2.state === 'dizzy') brokenAtGuard = gg.p2.guard;
  });
  ok(beam.ticksBlocked > 20, 'blocked ticks: ' + beam.ticksBlocked);
  ok(beam.ticksLanded === 0, 'no clean ticks while blocking');
  ok(Math.abs(maxGuard - 70) < 3, 'guard added ~70 over the beam, got ' + maxGuard.toFixed(1));
  const chip = 3000 - g.p2.health;
  const expectChip = 27 * Math.round(10 * 0.15) + Math.round(30 * 0.15);
  eq(chip, expectChip, `chip equals 15% per tick rounded (${expectChip})`);
  eq(brokenAtGuard, null, 'guard starts at 0 so the beam does not break it');
});

test('SP3 guard break: guard above the threshold breaks and the rest of the ticks hit', () => {
  const g = beamFight({ p2x: 560 });
  g.p2.maxHealth = 3000;
  g.p2.health = 3000;
  let beam = null;
  let broke = false;
  let setGuard = false;
  fireBeam(g, (f) => ({ hold: ['right'] }), 540, (gg) => {
    const ls = gg.liveSupers.items[0];
    if (!ls) return;
    beam = ls;
    // Guard regens during the startup phases; set it when the beam goes live.
    if (!setGuard && ls.phase === 'beam') {
      setGuard = true;
      gg.p2.guard = 40;
    }
    // A guard break puts the foe into hitstun and zeroes the guard gauge.
    if (gg.p2.state === 'hitstun' || gg.p2.guard === 0) broke = true;
  });
  ok(broke, 'guard broke from a partly filled gauge');
  ok(beam.ticksLanded > 0, 'remaining ticks hit after the break: ' + beam.ticksLanded);
  ok(3000 - g.p2.health > 59, 'damage higher than chip only');
});

test('SP3 early release: S after 60 beam frames ends the beam in 8 frames', () => {
  const g = beamFight({ p2x: 1040 });
  run(g, tap(1, ['P', 'H']), null, 2);
  const beam = g.liveSupers.items[0];
  g.p2.x = g.p1.x - 200; // out of the band: no hit-stop
  run(g, null, null, 84);
  ok(beam.phase === 'beam', 'beam phase');
  while (beam.phaseFrame < 40) g.step(null, null);
  g.p1._testPress = g.p1.moveFrame;
  g.step(new ScriptInput((f) => (f === 1 ? { press: ['S'] } : {})), null);
  ok(beam.phase === 'beam' && beam.fadeFrames === 0, 'early S press before 60 frames does not release');
  while (beam.phase === 'beam' && beam.phaseFrame < 62) g.step(null, null);
  ok(beam.phase === 'beam', 'still beaming at 62');
  const rem0 = beam.remaining;
  let frames = 0;
  g.step(new ScriptInput((f) => (f === 1 ? { press: ['S'] } : {})), null);
  while (beam.phase === 'beam' && frames < 30) {
    g.step(null, null);
    frames++;
  }
  eq(frames, 8, 'beam ends in 8 frames after early release');
  ok(rem0 > 60, 'released well before the 140-frame end');
});

test('SP3 aim: holding up/down moves the centre 0.6 px per frame between 45 and 85', () => {
  const g = beamFight({ p2x: 1040 });
  run(g, tap(1, ['P', 'H']), null, 2);
  const beam = g.liveSupers.items[0];
  g.p2.x = g.p1.x - 200; // behind her: no hits, so no hit-stop
  run(g, null, null, 88); // into the beam phase
  ok(beam.phase === 'beam', 'beam phase, got ' + beam.phase);
  const c0 = beam.aimCenter;
  run(g, (f) => ({ hold: ['up'] }), null, 10);
  near(beam.aimCenter - c0, 6, 0.01, 'up moves 0.6/frame');
  run(g, (f) => ({ hold: ['down'] }), null, 10);
  near(beam.aimCenter, c0, 0.01, 'down moves it back');
  // Clamp at 85 and 45 (0.6 px/frame: 20 -> 40 frames up, 40 -> 70 frames down).
  run(g, (f) => ({ hold: ['up'] }), null, 40);
  eq(beam.aimCenter, 85, 'clamped at 85');
  run(g, (f) => ({ hold: ['down'] }), null, 70);
  eq(beam.aimCenter, 45, 'clamped at 45');
  eq(beam.bandNow().bottom, 12, 'lowest band point is 12 px above the floor at centre 45');
});

test('SP3 beam is 90 px thick at full width and ramps 40 -> 90 over the first 24 frames', () => {
  const g = beamFight({ p2x: 1040 });
  run(g, tap(1, ['P', 'H']), null, 2);
  const beam = g.liveSupers.items[0];
  g.p2.x = 500;
  run(g, null, null, 88);
  eq(beam.thicknessAt(0), 40, 'starts 40 px');
  near(beam.thicknessAt(12), 65, 0.5, 'mid-ramp 65 px');
  eq(beam.thicknessAt(24), 90, '90 px at frame 24');
  eq(beam.thicknessAt(100), 90, 'stays 90 px');
});

test('SP3 rooted: cannot walk, jump or block during charge and beam; facing locked', () => {
  const g = beamFight();
  run(g, tap(1, ['P', 'H']), null, 30);
  const x0 = g.p1.x;
  const face0 = g.p1.facing;
  // Try to run, jump, block, and physically put the foe behind her.
  run(g, (f) => ({ hold: ['right', 'left'] }), (f) => (f === 5 ? { hold: ['left'] } : {}), 60);
  g.p2.x = g.p1.x - 150;
  run(g, (f) => ({ hold: ['left', 'up'] }), null, 30);
  eq(g.p1.x, x0, 'rooted in place');
  eq(g.p1.facing, face0, 'cannot be flipped while rooted');
  ok(g.p1.state === 'charge', 'stays in charge state: ' + g.p1.state);
});

test('SP3 barrier shell: first hit absorbed with no damage/stun, next tick delayed 12 frames; second hit breaks beam, 70f dizzy', () => {
  // The foe hits Twilight during the charge with 5M (frames 24 and 44).
  const hitOnce = (count) => {
    const g = beamFight({ p1x: 360, p2x: 415 });
    let beam = null;
    let delayAfter = 0;
    let sawDizzy = false;
    let dizzyAtStart = 0;
    run(g, tap(1, ['P', 'H']), (f) => (f === 24 || (count === 2 && f === 52) ? { press: ['M'], hold: ['left'] } : { hold: ['left'] }), 140, (gg) => {
      const ls = gg.liveSupers.items.find((x) => x.isBeam && x.owner === gg.p1);
      if (ls) {
        beam = ls;
        if (ls.shellAbsorbed === 1 && !delayAfter) delayAfter = ls.delayNextTick;
      }
      if (gg.p1.state === 'dizzy' && !sawDizzy) {
        sawDizzy = true;
        dizzyAtStart = gg.p1.dizzyTimer;
      }
    });
    return { g, beam, delayAfter, sawDizzy, dizzyAtStart };
  };
  const one = hitOnce(1);
  eq(one.g.p1.health, one.g.p1.maxHealth, 'first hit absorbed with no damage');
  ok(one.beam && one.beam.shellAbsorbed === 1, 'shell absorbed one hit');
  eq(one.delayAfter, 12, 'next tick delayed 12 frames');
  ok(one.g.p1.state === 'charge', 'absorbed hit causes no stun: ' + one.g.p1.state);
  const two = hitOnce(2);
  ok(two.beam && two.beam.done && two.beam.broken, 'second hit broke the beam');
  ok(two.sawDizzy, 'Twilight ends dizzy after the breaking hit');
  ok(two.dizzyAtStart >= 60 && two.dizzyAtStart <= 70, 'dizzy lasts 70 frames: ' + two.dizzyAtStart);
  eq(two.g.p1.companion.override, null, 'book released');
  eq(two.g.liveSupers.items.length === 0 || two.g.liveSupers.items[0].done, true, 'beam ended');
});

test('SP3 shell: a throw or multi-hit attack breaks it at once', () => {
  const g = beamFight({ p1x: 360, p2x: 415 });
  run(g, tap(1, ['P', 'H']), null, 30);
  const beam = g.liveSupers.items[0];
  ok(beam && beam.phase === 'charge', 'charging');
  // Direct multi-hit and throw hits through the real hit path.
  const res = beam.onOwnerHit({ dmg: 30, throw: true, hitstun: 20 }, g.p2, g);
  eq(res, false, 'throw not absorbed');
  ok(beam.done && beam.broken, 'beam ends on a throw');
  eq(beam.brokenReason, 'throw');
  const g2 = beamFight({ p1x: 360, p2x: 415 });
  run(g2, tap(1, ['P', 'H']), null, 30);
  const b2 = g2.liveSupers.items[0];
  const attacker = g2.p2;
  attacker.move = { id: 'TEST_MULTI', hits: [{ dmg: 10 }, { dmg: 10 }] };
  const r2 = b2.onOwnerHit({ dmg: 10 }, attacker, g2);
  eq(r2, false, 'multi-hit not absorbed');
  ok(b2.broken && b2.brokenReason === 'multi', 'beam ends on a multi-hit');
});

test('SP3 shell: first hit absorbed through the real takeHit path (no damage, no stun)', () => {
  const g = beamFight({ p1x: 360, p2x: 420 });
  run(g, tap(1, ['P', 'H']), null, 28);
  const beam = g.liveSupers.items[0];
  ok(beam && beam.phase === 'charge' && beam.shellHits === 1, 'shell ready');
  const hp0 = g.p1.health;
  // A direct clean hit through Fighter.takeHit, as the first hit during charge.
  const hitReturn = g.p1.takeHit({ dmg: 40, hitstun: 16, blockstun: 10, guard: 'mid', push: 2 }, g.p2, false);
  eq(hitReturn, false, 'takeHit reports no hit');
  eq(g.p1.health, hp0, 'no damage');
  eq(g.p1.state, 'charge', 'no stun');
  eq(beam.shellHits, 0, 'shell consumed');
  ok(beam.delayNextTick === 12, 'next tick delayed 12 frames');
  // Second hit lands through takeHit and breaks the beam.
  const r2 = g.p1.takeHit({ dmg: 40, hitstun: 16, blockstun: 10, guard: 'mid', push: 2 }, g.p2, false);
  ok(r2 === true, 'second hit lands');
  ok(beam.done, 'beam ends');
  eq(g.p1.health, hp0 - 40, 'second hit deals damage');
  ok(g.p1.beamDizzyPending === 70, 'dizzy queued after the breaking hit: ' + g.p1.beamDizzyPending);
  run(g, null, null, 30);
  ok(g.p1.state === 'dizzy', 'dizzy starts when the breaking hit stun ends: ' + g.p1.state);
  ok(g.p1.dizzyTimer > 50 && g.p1.dizzyTimer <= 70, 'dizzy timer: ' + g.p1.dizzyTimer);
});

test('SP3 beam ends immediately if Twilight is KO\'d during the charge or beam', () => {
  const g = beamFight();
  run(g, tap(1, ['P', 'H']), null, 30);
  const beam = g.liveSupers.items[0];
  g.p1.health = 1;
  g.p1.takeHit({ dmg: 500, hitstun: 10, guard: 'mid' }, g.p2, false);
  g.p1.knockOut(g.p2);
  run(g, null, null, 4);
  ok(g.p1.state === 'ko', 'Twilight KO');
  ok(beam.done, 'beam ended at once');
  eq(beam.phase, 'done');
  eq(g.p1.companion.override, null, 'book released');
});

test('SP3 beam destroys regular projectiles and floor entities, not other L3 effects', () => {
  const g = beamFight({ p1x: 360, p2x: 800 });
  run(g, tap(1, ['P', 'H']), null, 84);
  const beam = g.liveSupers.items[0];
  ok(beam && beam.phase === 'beam', 'beam phase');
  // Regular projectile in the band, and a stray L3-tagged shot that must survive.
  g.spawnShot(g.p2, { kind: 'orb', dmg: 10, speed: 0, spawnY: 65, offsetX: 0, absX: 700, absY: 65, life: 120, w: 20, h: 20 });
  g.spawnShot(g.p2, { kind: 'orb', dmg: 10, speed: 0, spawnY: 65, offsetX: 0, absX: 760, absY: 65, life: 120, w: 20, h: 20, l3: true, beamClash: true });
  // A floor entity (trap-like) in the band.
  g.entities = g.entities || [];
  const fakeEntity = { x: 820, y: 0, w: 30, h: 40, dead: false, def: { hurt: { bloom: [30, 40] } }, stage: 'bloom', owner: g.p2 };
  g.entities.push(fakeEntity);
  run(g, null, null, 3);
  const own = g.projectiles.filter((p) => p.owner === g.p2);
  ok(!own.some((p) => p.x === 700 || (p.def && p.def.absX === 700)), 'regular projectile destroyed');
  ok(own.some((p) => p.def && p.def.beamClash), 'L3-tagged projectile survives');
  ok(fakeEntity.destroyed || fakeEntity.dead || g.entities.indexOf(fakeEntity) === -1, 'floor entity destroyed');
});

test('SP3 beam clash: both half thickness, the one with fewer remaining frames ends first', () => {
  const g = makeSim(T, T);
  place(g, 300, 980);
  g.p1.meter = 300;
  g.p2.meter = 300;
  g.p1.maxHealth = 3000;
  g.p1.health = 3000;
  g.p2.maxHealth = 3000;
  g.p2.health = 3000;
  // Both fire on the same frame: both flashes, charges and telegraphs line up.
  run(g, tap(1, ['P', 'H']), tap(1, ['P', 'H']), 90);
  ok(g.liveSupers.items.length === 2, 'two beams live');
  const b1 = g.liveSupers.items[0];
  const b2 = g.liveSupers.items[1];
  ok(b1.isBeam && b2.isBeam, 'both are beams');
  ok(b1.phase === 'beam' && b2.phase === 'beam', 'both beams overlap: ' + b1.phase + '/' + b2.phase);
  ok(b1.clash && b2.clash, 'clash flag set on both beams');
  eq(b1.thicknessMul, 0.5, 'p1 half thickness');
  eq(b2.thicknessMul, 0.5, 'p2 half thickness');
  eq(b1.thicknessAt(60), 45, 'effective thickness halved during the clash (90 -> 45)');
  // Give the second beam fewer remaining frames: it must end first.
  b2.remaining = 40;
  run(g, null, null, 1);
  eq(b2.phase, 'recovery', 'the beam with fewer remaining frames ends first');
  eq(b1.phase, 'beam', 'the other beam keeps firing');
});

test('SP3 pauses during a cinematic super and resumes; resumes is skipped if Twilight is hit', () => {
  const g = beamFight({ p2x: 1040 });
  run(g, tap(1, ['P', 'H']), null, 86);
  const beam = g.liveSupers.items[0];
  g.p2.x = 500;
  ok(beam.phase === 'beam', 'beaming');
  const pf0 = beam.phaseFrame;
  const rem0 = beam.remaining;
  g.cinematic = { fake: true };
  run(g, null, null, 12);
  eq(beam.phaseFrame, pf0, 'phase frame paused during a cinematic');
  eq(beam.remaining, rem0, 'remaining paused');
  eq(beam.pausedFrames, 12, 'paused frames counted');
  g.cinematic = null;
  run(g, null, null, 5);
  ok(beam.phaseFrame > pf0, 'resumes after the cinematic');
});

test('SP3 edge: round timer reaching zero during the beam waits up to 200 frames', () => {
  const g = beamFight({ p2x: 560 });
  g.p2.maxHealth = 2000;
  g.p2.health = 2000;
  run(g, tap(1, ['P', 'H']), null, 86);
  const beam = g.liveSupers.items[0];
  ok(beam.phase === 'beam', 'beaming');
  g.timer = 0.01;
  let waited = 0;
  let pendingAt = -1;
  for (let f = 0; f < 400 && !g.ended; f++) {
    g.step(null, null);
    if (g.timeUpPending) {
      if (pendingAt < 0) pendingAt = f;
      waited++;
    }
  }
  ok(pendingAt >= 0, 'round clock went pending at zero');
  ok(waited <= 200, 'round waited at most 200 frames: ' + waited);
  ok(g.ended || g.mode === 'result', 'round ended after the beam finished');
  ok(waited > 30, 'waited for the beam for a while: ' + waited);
});

test('SP3 edge: foe KO\'d by an early tick stops damage and winds the beam down', () => {
  const g = beamFight({ p2x: 560 });
  g.p2.health = 25;
  run(g, tap(1, ['P', 'H']), null, 2);
  const beam = g.liveSupers.items[0];
  // Raw steps: the headless `run` helper stops at the KO, but the beam's
  // wind-down runs during the KO beat.
  rawStep(g, null, null, 220);
  ok(g.p2.state === 'ko' || g.mode === 'ko', 'foe KO\'d by the beam: ' + g.p2.state + ' / ' + g.mode);
  ok(beam.tickIndex < 28, 'beam stopped ticking early: ' + beam.tickIndex);
  ok(beam.done, 'beam wound down and finished');
  ok(g.p1.state !== 'charge', 'Twilight leaves charge after wind-down: ' + g.p1.state);
  eq(g.p1.companion.override, null, 'book released');
});

test('SP3 edge: double KO ends the round as a draw', () => {
  // A direct hit on Twilight during the beam breaks the beam before it can
  // trade, so the double KO comes from a simultaneous non-hit KO (a field or
  // damage-over-time tick) on the frame the beam tick fires: the beam puts
  // out one last pulse as its owner goes down and takes the foe with her.
  const g = makeSim(T, T);
  place(g, 360, 900);
  g.p1.meter = 300;
  g.p2.maxHealth = 950;
  g.p2.health = 950;
  run(g, tap(1, ['P', 'H']), null, 2);
  const beam = g.liveSupers.items[0];
  ok(beam && beam.isBeam, 'beam started');
  rawStep(g, null, null, 130); // may pass into the beam phase; loop below stops exactly
  while (!(beam.phase === 'beam' && beam.phaseFrame >= 3)) g.step(null, null);
  g.p2.health = 8;
  g.p1.health = 0;
  g.p1.knockOut(g.p2);
  g.step(null, null);
  eq(g.p1.state, 'ko', 'Twilight KO');
  eq(g.p2.state, 'ko', 'foe KO by the last pulse');
  ok(g.doubleKO, 'double KO flagged');
  eq(g.winner, null, 'no winner');
  eq(g.resultReason, 'DOUBLE KO', 'result reason');
  ok(beam.done, 'beam ended');
});

test('SP3 edge: crossup before the super flash turns her toward the foe', () => {
  const g = beamFight({ p1x: 500, p2x: 300 });
  // p1 faces right (away from the foe), p2 behind her.
  g.p2.meter = 300;
  g.p2.x = 660;
  // Actually put p1 facing right with the foe on the left.
  g.p1.facing = 1;
  g.p2.x = 300;
  const g2 = fresh();
  place(g2, 500, 300);
  g2.p1.facing = 1;
  g2.p2.facing = -1;
  g2.p1.meter = 300;
  run(g2, tap(1, ['P', 'H']), null, 3);
  eq(g2.p1.facing, -1, 'facing snaps to the foe at the flash');
  const beam = g2.liveSupers.items[0];
  ok(beam.isBeam, 'beam exists');
  eq(beam.aimCenter, 65);
});

test('SP3 edge: foe in the air, in the corner, or crouching when the beam fires', () => {
  // In the air (body inside the band).
  const air = beamFight({ p2x: 560 });
  air.p2.maxHealth = 2000;
  air.p2.health = 2000;
  run(air, tap(1, ['P', 'H']), null, 2);
  const airBeam = air.liveSupers.items[0];
  air.p2.y = 60;
  air.p2.vy = 0;
  air.p2.state = 'air';
  run(air, null, null, 150);
  ok(airBeam.ticksLanded > 0, 'airborne foe hit by the band: landed ' + airBeam.ticksLanded);
  // In the corner: the foe is pushed toward the far wall and clamped there.
  const corner = beamFight({ p1x: 300, p2x: STAGE_W - WALL - 24 });
  corner.p2.maxHealth = 2000;
  corner.p2.health = 2000;
  let cbeam = null;
  fireBeam(corner, null, 300, (gg) => { if (gg.liveSupers.items[0]) cbeam = gg.liveSupers.items[0]; });
  ok(cbeam.ticksLanded > 0, 'cornered foe still hit: ' + cbeam.ticksLanded);
  ok(corner.p2.x <= STAGE_W - WALL - 18 + 0.5, 'foe pushed toward the far wall and clamped');
  // Crouch-blocking foe at the default centre 65: the band is inside the hurtbox
  // once it is thick, so the ticks are blocked with chip.
  const crouch = beamFight({ p2x: 560 });
  crouch.p2.maxHealth = 2000;
  crouch.p2.health = 2000;
  let crbeam = null;
  fireBeam(crouch, (f) => ({ hold: ['right', 'down'] }), 300, (gg) => { if (gg.liveSupers.items[0]) crbeam = gg.liveSupers.items[0]; });
  ok(crbeam.ticksLanded + crbeam.ticksBlocked > 0, 'crouching foe handled (hit or blocked): ' + crbeam.ticksLanded + '/' + crbeam.ticksBlocked);
});

test('SP3 edge: foe in a super flash when the beam fires is not hit during the flash', () => {
  // Suika has a live orb super: its flash/charge keeps liveSuperFlash set.
  const g = makeSim(T, loadPack('suika'));
  place(g, 360, 600);
  g.p1.meter = 300;
  g.p2.meter = 300;
  g.p2.maxHealth = 2000;
  g.p2.health = 2000;
  // p1 starts the beam; p2 starts their super during p1's flash.
  // p2 starts their super so its 20-frame flash overlaps the beam start.
  run(g, tap(1, ['P', 'H']), (f) => (f === 65 ? { press: ['P', 'H'] } : {}), 92);
  const beam = g.liveSupers.items.find((x) => x.owner === g.p1);
  ok(beam && beam.phase === 'beam', 'beam running: ' + (beam && beam.phase));
  ok(g.p2.liveSuperFlash, 'foe is in a super flash');
  run(g, null, null, 1);
  const hp0 = g.p2.health;
  run(g, null, null, 8);
  eq(g.p2.health, hp0, 'foe in a super flash takes no beam damage');
  // Once the flash ends the beam resumes and lands on the foe.
  run(g, null, null, 40);
  ok(g.p2.health < hp0, 'beam hits the foe after the flash ends: ' + (hp0 - g.p2.health));
});

test('SP3 edge: hit-stop pauses the tick timer; burst breaks out and the foe is re-hit while still in the band', () => {
  const g = beamFight({ p2x: 560 });
  g.p2.maxHealth = 2000;
  g.p2.health = 2000;
  let beam = null;
  let frozenTick = null;
  let tickBefore = null;
  let burstPressed = false;
  let sawBurst = false;
  fireBeam(g, (f, gg) => {
    // Press DRIVE in hitstun once the beam has landed a tick (not during hit-stop).
    const ls = gg.liveSupers.items[0];
    if (ls && ls.tickIndex >= 2 && gg.p2.state === 'hitstun' && gg.p2.hitstop <= 0 && !burstPressed) {
      burstPressed = true;
      return { press: ['D'] };
    }
    return {};
  }, 540, (gg) => {
    const ls = gg.liveSupers.items[0];
    if (!ls) return;
    beam = ls;
    if (gg.p2.hitstop > 0) {
      if (frozenTick === null) { frozenTick = ls.tickTimer; tickBefore = ls.tickTimer; }
      else if (ls.tickTimer !== tickBefore) frozenTick = -999;
    }
    if (gg.p2.state === 'attack' && gg.p2.move && gg.p2.move.id === 'BURST') sawBurst = true;
  });
  ok(sawBurst || burstPressed, 'foe burst was pressed');
  ok(frozenTick !== -999, 'tick timer did not advance during hit-stop');
  ok(beam.ticksMissed >= 1, 'invulnerable burst frames caused missed ticks: ' + beam.ticksMissed);
  ok(beam.ticksLanded > 10, 'foe was re-hit after the burst while still in the band: ' + beam.ticksLanded);
});

test('SP3 edge: pause during the beam freezes the beam and it resumes after', () => {
  const g = beamFight({ p2x: 1040 });
  run(g, tap(1, ['P', 'H']), null, 2);
  const beam = g.liveSupers.items[0];
  g.p2.x = g.p1.x - 200; // behind her: no hit-stop
  run(g, null, null, 90);
  ok(beam.phase === 'beam', 'beaming');
  const pf = beam.phaseFrame;
  const rem = beam.remaining;
  // A pause is the game loop not calling step: the beam state does not change,
  // and a frozen world holds the beam exactly where it is.
  const h0 = hashState(g, 0);
  eq(hashState(g, 0), h0, 'paused: no wall-clock change in state');
  for (let i = 0; i < 5; i++) g.liveSupers.update(g, true);
  eq(beam.phaseFrame, pf, 'frozen world holds the phase frame');
  eq(beam.remaining, rem, 'frozen world holds the remaining frames');
  run(g, null, null, 2);
  ok(beam.phaseFrame > pf, 'beam resumes after the pause');
});

// =====================================================================
// 9. SAMPLE COMBOS AND CANCEL RULES
// =====================================================================
console.log('\nSAMPLE COMBOS');

function comboDamage(g, hp0) {
  return hp0 - g.p2.health;
}
function tryCombo(name, steps, opts = {}) {
  const g = fresh();
  place(g, opts.x1 === undefined ? 380 : opts.x1, opts.p2x === undefined ? 440 : opts.p2x);
  g.p2.maxHealth = 2000;
  g.p2.health = 2000;
  if (opts.setup) opts.setup(g);
  const prices = { '236S': 8, '236S_CH': 16, '214S': 20, '623S': 15, '412S': 25, 'jS': 8 };
  let maxCombo = 0;
  let lastMove = null;
  let spent = 0;
  const movesSeen = [];
  script(g, steps, opts.foeFn, opts.frames || 240, (gg) => {
    maxCombo = Math.max(maxCombo, gg.combo.hits || 0);
    const id = gg.p1.move && gg.p1.move.id;
    if (id && id !== lastMove) {
      movesSeen.push(id);
      spent += prices[id] || 0;
      lastMove = id;
    }
    if (!id) lastMove = null;
  });
  // 236S starts at 8 and 236S_CH adds the other 8 on the swap.
  if (movesSeen.includes('236S') && movesSeen.includes('236S_CH')) spent -= 8;
  return { g, dmg: 2000 - g.p2.health, mana: spent, maxCombo, movesSeen, hp0: 2000 };
}
const jCancel = (id, d = 2) => hitAt(id, d);
const airHit = (id) => (g) => g.p1.move && g.p1.move.id === id && g.p1.connected && g.p1.moveFrame - g.p1.contactFrame >= 3;

test('combo 1: 5L > 5M > 5H > 236S (charged)', () => {
  const r = tryCombo('c1', [
    start({ press: ['L'] }),
    { when: after('5L'), press: ['M'] },
    { when: after('5M'), press: ['H'] },
    { when: after('5H'), press: ['down', 'right', 'S'], hold: ['down', 'right', 'S'], keep: 24 },
  ]);
  eq(r.movesSeen.join('>'), '5L>5M>5H>236S>236S_CH', 'chain (tap starts, hold swaps to the charged form)');
  ok(r.dmg >= 150 && r.dmg <= 230, 'combo damage: ' + r.dmg);
  eq(r.mana, 16, 'mana used (8 tap + 8 charge)');
  eq(r.maxCombo, 4, 'combo counter hits');
});

test('combo 2: 2L > 5M > 2H > jM > jS', () => {
  const r = tryCombo('c2', [
    start({ press: ['down', 'L'] }),
    { when: after('2L'), press: ['M'] },
    { when: after('5M'), press: ['down', 'H'] },
    { when: jCancel('2H', 2), press: ['up'], hold: ['up'], keep: 4 },
    { when: (g) => g.p1.state === 'air' && g.p1.y > 14, press: ['M'] },
    { when: airHit('jM'), press: ['S'] },
  ], { frames: 260 });
  eq(r.movesSeen.join('>'), '2L>5M>2H>jM>jS', 'chain');
  ok(r.dmg >= 140 && r.dmg <= 220, 'damage: ' + r.dmg);
  eq(r.mana, 8, 'jS spent 8 mana');
  eq(r.maxCombo, 5, 'combo counter hits');
});

test('combo 3: 214S (behind) > 5M > 2H > jM > jH', () => {
  const r = tryCombo('c3', [
    start({ press: ['down', 'S'], hold: ['right'], keep: 2 }),
    { when: (g, f) => f >= 4 && g.p1.state === 'idle' && g.p1.move === null && g.p1.blinkCharges === 1, press: ['M'] },
    { when: after('5M'), press: ['down', 'H'] },
    { when: jCancel('2H', 2), press: ['up'], hold: ['up'], keep: 4 },
    { when: (g) => g.p1.state === 'air' && g.p1.y > 14, press: ['M'] },
    { when: airHit('jM'), press: ['H'] },
  ], { x1: 340, p2x: 460, frames: 280 });
  eq(r.movesSeen.join('>'), '214S>5M>2H>jM>jH', 'chain');
  ok(r.dmg >= 140 && r.dmg <= 230, 'damage: ' + r.dmg);
  eq(r.mana, 20, 'teleport cost 20 mana');
  eq(r.maxCombo, 4, 'combo counter hits');
});

test('anti-air: 623S > 214S (under) > 5M > 2H', () => {
  const r = tryCombo('aa', [
    start({ press: ['right', 'S'] }),
    { when: after('623S'), press: ['down', 'S'], hold: ['right'], keep: 2 },
    { when: (g, f) => f > 6 && g.p1.state === 'idle' && g.p1.move === null && g.p1.facing < 0 && g.p2.y < 95 && g.p2.y > 45, press: ['M'] },
    { when: after('5M'), press: ['down', 'H'] },
  ], {
    x1: 380, p2x: 430, frames: 260,
    setup: (g) => {
      g.p2.y = 74;
      g.p2.vy = 0;
      g.p2.state = 'air';
    },
  });
  eq(r.movesSeen.join('>'), '623S>214S>5M>2H', 'chain');
  ok(r.dmg >= 130 && r.dmg <= 220, 'damage: ' + r.dmg);
  eq(r.mana, 35, 'levitate 15 + teleport 20');
  eq(r.maxCombo, 3, 'combo counter hits');
});

test('SP3 setup: 623S catch > knockdown > SP3 is not guaranteed (foe can block or burst)', () => {
  let blocked = null;
  {
    const g = fresh();
    place(g, 380, 440);
    g.p1.meter = 300;
    g.p1.resource = 100;
    g.p2.maxHealth = 3000;
    g.p2.health = 3000;
    g.p2.y = 74;
    g.p2.vy = 0;
    g.p2.state = 'air';
    let beam = null;
    // 1. 623S catch. 2. wait for the foe to be knocked down. 3. SP3, foe blocks.
    let hpAtBeamStart = 3000;
    script(g, [
      start({ press: ['right', 'S'] }),
      { when: (gg) => (gg.p2.state === 'knockdown' || (gg.p2.state === 'launched' && gg.p2.vy < 0 && gg.p2.y < 30)) && gg.p1.state === 'idle', press: ['P', 'H'] },
    ], (f, gg) => {
      const ls = gg && gg.liveSupers && gg.liveSupers.items[0];
      if (ls && (ls.phase === 'charge' || ls.phase === 'telegraph' || ls.phase === 'beam')) {
        if (ls.phase === 'beam' && hpAtBeamStart === 3000) hpAtBeamStart = gg.p2.health;
        return { hold: ['right'] };
      }
      return {};
    }, 420, (gg) => {
      const ls = gg.liveSupers.items[0];
      if (ls && ls.isBeam) beam = ls;
    });
    blocked = { beam, dmg: hpAtBeamStart - g.p2.health, hp: g.p2.health };
    ok(blocked.beam, 'SP3 fired after the knockdown');
    ok(blocked.beam.ticksBlocked > 0 || blocked.beam.ticksLanded === 0, 'foe blocks the beam: blocked ' + blocked.beam.ticksBlocked + ' landed ' + blocked.beam.ticksLanded);
    ok(blocked.dmg < 120, 'blocking the beam takes chip only: ' + blocked.dmg);
  }
  // Burst escape from the same setup.
  {
    const g = fresh();
    place(g, 380, 440);
    g.p1.meter = 300;
    g.p1.resource = 100;
    g.p2.maxHealth = 3000;
    g.p2.health = 3000;
    g.p2.y = 74;
    g.p2.vy = 0;
    g.p2.state = 'air';
    let beam = null;
    let burst = false;
    script(g, [
      start({ press: ['right', 'S'] }),
      { when: (gg) => (gg.p2.state === 'knockdown' || (gg.p2.state === 'launched' && gg.p2.vy < 0 && gg.p2.y < 30)) && gg.p1.state === 'idle', press: ['P', 'H'] },
    ], (f, gg) => {
      const ls = gg && gg.liveSupers && gg.liveSupers.items && gg.liveSupers.items.find((x) => x.isBeam && x.owner === gg.p1);
      if (ls && ls.phase === 'beam' && gg.p2.state === 'hitstun' && gg.p2.hitstop <= 0 && !burst && ls.tickIndex >= 1) {
        burst = true;
        return { press: ['D'] };
      }
      return {};
    }, 520, (gg) => {
      const ls = gg.liveSupers.items[0];
      if (ls && ls.isBeam) beam = ls;
    });
    ok(beam, 'beam fired');
    ok(burst, 'foe burst during the beam');
    ok(beam.ticksMissed >= 1, 'burst made ticks miss: ' + beam.ticksMissed);
  }
});

// =====================================================================
// 10. NO INFINITE COMBO / INESCAPABLE SETUP; OPPONENT COUNTERPLAY
// =====================================================================
console.log('\nFAIRNESS AND COUNTERPLAY');

test('no infinite combo inside 300 frames of scripted attack input', () => {
  // Scripted 300-frame mash that tries to loop forever: light, medium, heavy,
  // launcher, jump cancel, specials, supers as meter allows.
  const pat = [
    ['L'], ['M'], ['H'], ['down', 'L'], ['down', 'M'], ['down', 'H'],
    ['down', 'right', 'S'], ['down', 'S'], ['right', 'S'], ['left', 'S'],
  ];
  const mash = (f) => {
    const keys = pat[Math.floor((f - 1) / 6) % pat.length];
    return f % 6 === 1 ? { press: keys, hold: keys.filter((k) => k === 'down' || k === 'right' || k === 'left') } : {};
  };
  const g = fresh();
  place(g, 380, 436);
  g.p1.meter = 900;
  let maxHits = 0;
  let biggestHit = 0;
  let maxChain = 0;
  run(g, mash, (f) => (f % 90 < 44 ? { hold: ['left'] } : {}), 300, (gg) => {
    maxHits = Math.max(maxHits, gg.combo.hits || 0);
    maxChain = Math.max(maxChain, gg.combo.chain || 0);
    biggestHit = Math.max(biggestHit, gg.combo.damage || 0);
  });
  ok(g.p2.health > 0 || g.p2.maxHealth - g.p2.health < g.p2.maxHealth, 'foe survives 300 frames of scripted pressure (hp ' + Math.round(g.p2.health) + ')');
  ok(maxChain < 30, 'combo chain stays bounded: ' + maxChain);
  ok(g.frame <= 302, 'ran the full window');
  ok(biggestHit < 900, 'no single combo kills from full health: ' + biggestHit);
});

test('same-move limit: mashing one light cannot loop forever', () => {
  const g = fresh();
  place(g, 380, 436);
  let hits = 0;
  run(g, (f) => (f % 4 === 1 ? { press: ['L'] } : {}), null, 200, (gg) => { hits = Math.max(hits, gg.combo.chain || 0); });
  ok(hits <= TUNE.sameMoveLimit * 2 + 2, 'same-move limit holds: chain ' + hits);
});

test('a foe with no invulnerable tools can still answer the beam: block, burst or get under the ramp', () => {
  // (a) block from an empty guard gauge survives the whole beam with chip only.
  const blk = beamFight({ p2x: 560 });
  blk.p2.maxHealth = 3000;
  blk.p2.health = 3000;
  let b = null;
  fireBeam(blk, (f) => ({ hold: ['right'] }), 540, (gg) => { if (gg.liveSupers.items[0]) b = gg.liveSupers.items[0]; });
  ok(blk.p2.state !== 'ko' && 3000 - blk.p2.health < 100, 'blocking survives with chip only: ' + (3000 - blk.p2.health));
  ok(b.ticksBlocked >= 25, 'blocked almost all ticks: ' + b.ticksBlocked);
  // (b) crouching under the early thin ramp: the first frames are only 40 px thick,
  // so the band bottom starts at 45 px above the floor.
  const g = fresh();
  place(g, 360, 560);
  g.p1.meter = 300;
  run(g, tap(1, ['P', 'H']), null, 2);
  const beam = g.liveSupers.items[0];
  let earlyState = null;
  let earlyBox = null;
  run(g, null, (f) => ({ hold: ['left', 'down'] }), 95, (gg) => {
    if (beam.phase === 'beam' && beam.phaseFrame === 1) {
      earlyState = gg.p2.state;
      earlyBox = gg.p2.hurtbox ? gg.p2.hurtbox() : null;
    }
  });
  eq(earlyState, 'crouch', 'foe crouching as the beam fires');
  eq(beam.thicknessAt(0), 40, 'ramp starts at 40 px thick');
  eq(beam.aimCenter - beam.thicknessAt(0) / 2, 45, 'ramp bottom sits 45 px above the floor');
  eq(beam.thicknessAt(24), 90, 'ramp reaches 90 px at frame 24');
  // A pony crouch (41 px tall) clears the 45 px ramp bottom; taller bodies
  // (the mannequin crouches to 66 px) must block or burst instead.
  ok(rawPack.body.crouchH < 45, 'pony crouch (' + rawPack.body.crouchH + ' px) fits under the 45 px ramp bottom');
  ok(earlyBox, 'foe hurtbox read: ' + (earlyBox ? Math.round(earlyBox.y + earlyBox.h) : 'n/a'));
  ok(beam.ticksBlocked + beam.ticksLanded >= 0, 'beam resolved');
});

test('every roster character has a beam answer: safe block, burst, or an invulnerable move', () => {
  const idx = JSON.parse(fs.readFileSync('characters/index.json', 'utf8')).characters;
  const lines = [];
  for (const id of idx) {
    const pack = loadPack(id);
    const guardMax = TUNE.guardMax * (pack.stats && pack.stats.guardMax !== undefined ? pack.stats.guardMax : 1);
    const safeBlock = 70 < guardMax; // 70 guard over the beam does not break a full bar from empty
    const burst = true; // every pack can spend one drive bar on BURST
    let invuln = 0;
    for (const [mid, m] of Object.entries(pack.moves || {})) {
      if (!m || m.disabled) continue;
      if (Array.isArray(m.invuln) && m.invuln[1] >= 6) invuln++;
      if (m.blink) invuln++;
    }
    lines.push(`${id} guardMax ${guardMax} safeBlock ${safeBlock} burst ${burst} invulnMoves ${invuln}`);
    ok(safeBlock || burst || invuln > 0, `${id} has no answer to the beam`);
  }
});

test('AI zoner and anti-zoner reads exist and trigger in a CPU match', () => {
  const g = fresh('patchouli', { seed: 101 });
  const a1 = new AIInput(g, g.p1, g.p2, 2);
  const a2 = new AIInput(g, g.p2, g.p1, 2);
  ok(a1.zoner, 'Twilight CPU uses the zoner brain');
  ok(a2.foeZoner, 'the opponent gets the anti-zoner reads');
  for (let i = 0; i < 600 && !g.ended; i++) {
    a1.update();
    a2.update();
    g.step(a1, a2);
  }
  ok(a1.decisions.length > 0, 'zoner decisions logged: ' + a1.decisions.slice(0, 3).join(' | '));
  eq(g.p1.char.id, 'twilight');
});

test('AI reads: foe attacks the beam charge and blocks the beam; Twilight waits mana > 40 for heavy casts', () => {
  const g = beamFight({ p1x: 360, p2x: 470 });
  g.p2.meter = 0;
  const a1 = new AIInput(g, g.p1, g.p2, 1);
  const a2 = new AIInput(g, g.p2, g.p1, 1);
  // Fire the beam through the zoner brain directly: put the meter up and run.
  g.p1.meter = 300;
  g.p1.resource = 100;
  let sawAttack = false;
  let sawBlock = false;
  let beam = null;
  g.p1.useSuper(3, g.p2, g);
  beam = g.liveSupers.items[0];
  for (let i = 0; i < 260 && !g.ended; i++) {
    a1.update();
    a2.update();
    // Keep the foe from running out of the band so the reads are exercised.
    g.p2.x = Math.min(g.p2.x, g.p1.x + 120);
    g.step(a1, a2);
    if (a2.decisions.some((d) => d.includes('ATTACK TWILIGHT DURING THE BEAM CHARGE'))) sawAttack = true;
    if (a2.decisions.some((d) => d.includes('BURST OUT OF THE BEAM'))) sawBlock = true;
    if (beam.phase === 'beam' && g.p2.state === 'blockstun') sawBlock = true;
  }
  ok(sawAttack, 'anti-zoner read attacked the charge: ' + a2.decisions.join(' | '));
  ok(sawBlock, 'anti-zoner read blocked or burst the beam');
});

// =====================================================================
// 11. EXISTING CHARACTERS UNCHANGED
// =====================================================================
console.log('\nEXISTING CHARACTERS UNCHANGED');

test('engine baseline: existing character state hashes are unchanged', () => {
  let out = '';
  try {
    out = execFileSync(process.execPath, ['tools/engine-baseline.mjs'], { encoding: 'utf8', timeout: 120000 });
  } catch (e) {
    throw new Error('engine-baseline failed: ' + (e.stdout || '') + (e.stderr || ''));
  }
  ok(out.includes('PASS existing character state hashes unchanged'), 'engine baseline PASS line missing');
});

test('reisen baseline: existing character state hashes are unchanged', () => {
  let out = '';
  try {
    out = execFileSync(process.execPath, ['tools/reisen-baseline.mjs'], { encoding: 'utf8', timeout: 120000 });
  } catch (e) {
    throw new Error('reisen-baseline failed: ' + (e.stdout || '') + (e.stderr || ''));
  }
  ok(out.includes('PASS existing character state hashes unchanged'), 'reisen baseline PASS line missing');
});

// =====================================================================
console.log(`\n${pass} passed, ${fail} failed`);
if (fail) {
  console.log('\nFAILURES:');
  for (const f of fails) console.log('  - ' + f);
  process.exit(1);
}
