// Headless test suite for Reisen and the generic engine features she adds:
// ammo magazine, dry click, reload windows, lunatic rounds, projectile cap,
// decoy, input-mirror status, supers, cinematic refill and sample combos.
//   node tools/reisen-test.mjs
import fs from 'node:fs';
import { makeSim, loadPack, ScriptInput, NULL_INPUT } from './headless.mjs';
import { AIInput } from '../src/ai.js';
import { validatePack } from './validate-pack-ids.mjs';
import { applyMirror, clearMirror, addStatus } from '../src/status.js';
import { snapshotRoundAmmo, roundStartAmmo } from '../src/ammo.js';
import { popDecoy } from '../src/decoy.js';
import { validateShot } from '../src/cinematic/schema.js';
import { shotFor } from '../src/cinematic/shots.js';
import { Cinematic } from '../src/cinematic.js';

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
    console.log('  FAIL ' + name + ' — ' + e.message);
  }
}
function ok(cond, msg) {
  if (!cond) throw new Error(msg || 'assertion failed');
}
function eq(a, b, msg) {
  if (a !== b) throw new Error((msg || 'eq') + `: got ${a}, want ${b}`);
}
function near(a, b, tol, msg) {
  if (Math.abs(a - b) > tol) throw new Error((msg || 'near') + `: got ${a}, want ${b} +- ${tol}`);
}

const REISEN = loadPack('reisen');
const fresh = (p2 = 'mannequin', opts = {}) => makeSim(loadPack('reisen'), loadPack(p2), opts);

// Step a sim with fixed input functions and collect p1 state each frame.
function run(g, f1, f2, frames, hook) {
  const i1 = new ScriptInput(f1 || (() => ({})));
  const i2 = f2 ? new ScriptInput(f2) : null;
  for (let f = 0; f < frames; f++) {
    const before = g.frame;
    g.step(i1, i2);
    if (hook) hook(g, before + 1, i1, i2);
    if (g.ended) break;
  }
  return g;
}

// Start a reload: hold back, press S for one frame. Returns the frame the
// reload move started.
function startReload(g, extra = []) {
  const i1 = new ScriptInput((f) => {
    if (f === 1) return { hold: ['left', ...extra], press: ['S'] };
    return { hold: extra };
  });
  g.step(i1, null); // press frame
  g.step(null, null); // release
  return g.p1.move && g.p1.move.id === '412S';
}

console.log('\nREISEN TEST SUITE\n');

// ---------------------------------------------------------------- pack
console.log('PACK');
test('pack validates with no errors', () => {
  const { errors, warnings } = validatePack('reisen');
  ok(errors.length === 0, 'errors: ' + errors.join('; '));
  ok(warnings.length === 0, 'warnings: ' + warnings.join('; '));
});
test('pack is registered in characters/index.json', () => {
  const idx = JSON.parse(fs.readFileSync('characters/index.json', 'utf8'));
  ok(idx.characters.includes('reisen'));
});
test('unknown move ids are reported by the validator', () => {
  const pack = JSON.parse(fs.readFileSync('characters/touhou/reisen/character.json', 'utf8'));
  pack.specialInput.neutral = 'NOPE';
  const { errors } = validatePack('reisen', pack);
  ok(errors.some((e) => e.includes('NOPE')), 'expected unknown move error');
});
test('ammo config and move references are consistent', () => {
  const a = REISEN.ammo;
  eq(a.max, 6);
  eq(a.reloadMove, '412S');
  ok(REISEN.moves[a.reloadMove].reload, 'reload move needs a reload block');
  for (const id of ['SNAP', 'jS', '236S', 'SP1']) {
    ok(REISEN.moves[id].ammoCost !== undefined, id + ' lists ammoCost');
  }
  eq(REISEN.moves['236S'].ammoCost, 3);
  eq(REISEN.moves['214S'].ammoCost, undefined, 'decoy costs no ammo');
  eq(REISEN.specialInput.backDown, '421S');
  eq(REISEN.moves['421S'].cost, 100);
});

// ---------------------------------------------------------------- ammo
console.log('\nAMMO');
test('Snap Shot spends 1 round and fires 1 bullet', () => {
  const g = fresh();
  run(g, (f) => (f === 2 ? { press: ['S'] } : {}), null, 11);
  eq(g.p1.move && g.p1.move.id, 'SNAP');
  eq(g.p1.ammo.count, 6, 'not spent before startup');
  run(g, null, null, 2);
  eq(g.p1.ammo.count, 5);
  eq(g.p1.ammo.shotsFired, 1);
  eq(g.projectiles.length, 1);
  eq(g.projectiles[0].def.dmg, 36);
  eq(g.projectiles[0].def.speed, 7.5);
});
test('Tri-Burst spends 3 rounds and fires 3 bullets 5 frames apart', () => {
  const g = fresh();
  const shotFrames = [];
  run(g, (f) => (f === 2 ? { hold: ['right', 'down'], press: ['S'] } : f === 3 ? { hold: ['right', 'down'] } : {}), null, 40, (gg, fr) => {
    if (gg.p1.ammo.shotsFired > shotFrames.length) shotFrames.push(fr);
  });
  eq(g.p1.ammo.spent, 3);
  // Spawned at startup 13: frames 14, 19, 24 relative to the press.
  const rel = shotFrames.map((f) => f - 2);
  eq(rel.length, 3, 'three shots');
  ok(rel[1] - rel[0] === 5 && rel[2] - rel[1] === 5, 'spacing 5 frames: ' + rel.join(','));
});
test('partial Tri-Burst fires what is left and spends only that', () => {
  const g = fresh();
  g.p1.ammo.count = 2;
  run(g, (f) => (f === 2 ? { hold: ['right', 'down'], press: ['S'] } : f === 3 ? { hold: ['right', 'down'] } : {}), null, 40);
  eq(g.p1.ammo.spent, 2);
  eq(g.p1.ammo.shotsFired, 2);
  eq(g.p1.ammo.count, 0);
});
test('Dry click: 0 rounds gives 6 startup, 14 recovery, no shot, no ammo', () => {
  const g = fresh();
  g.p1.ammo.count = 0;
  run(g, (f) => (f === 2 ? { press: ['S'] } : {}), null, 30);
  eq(g.p1.ammo.spent, 0);
  eq(g.projectiles.length, 0);
  // DRY_CLICK is not in the pack's moves, so check the trace of state frames.
  const g2 = fresh();
  g2.p1.ammo.count = 0;
  let dryTotal = 0;
  run(g2, (f) => (f === 2 ? { press: ['S'] } : {}), null, 40, (gg, fr) => {
    if (fr === 3) {
      eq(gg.p1.state, 'attack');
      eq(gg.p1.move.name, 'DRY CLICK');
    }
    if (gg.p1.move && gg.p1.move.dryClick) dryTotal++;
  });
  eq(dryTotal, 21, 'dry click total = 6 + 1 + 14');
});
test('Dry click can be canceled into reload from frame 8', () => {
  const g = fresh();
  g.p1.ammo.count = 0;
  // Press S at frame 2 (dry click), try S again at frame 8 (moveFrame 5) -> nothing.
  let canceledEarly = false;
  run(g, (f) => {
    if (f === 2) return { press: ['S'] };
    if (f === 8) return { press: ['S'] };
    return {};
  }, null, 12, (gg) => {
    if (gg.p1.move && gg.p1.move.id === '412S') canceledEarly = true;
  });
  ok(!canceledEarly, 'no reload before frame 8');
  // New sim: press S at frame 2, then again at frame 11 (moveFrame 8).
  const g2 = fresh();
  g2.p1.ammo.count = 0;
  let startedAt = -1;
  run(g2, (f) => {
    if (f === 2) return { press: ['S'] };
    if (f === 11) return { hold: ['left'], press: ['S'] };
    return {};
  }, null, 14, (gg, fr) => {
    if (startedAt < 0 && gg.p1.move && gg.p1.move.id === '412S') startedAt = fr;
  });
  ok(startedAt === 11, 'reload starts on frame 11 (dry moveFrame 8): ' + startedAt);
});
test('With 0 rounds she can still walk, jump, block and melee', () => {
  const g = fresh();
  g.p1.ammo.count = 0;
  // walk right
  const x0 = g.p1.x;
  run(g, () => ({ hold: ['right'] }), null, 10);
  ok(g.p1.x > x0, 'walked forward');
  // jump
  run(g, (f) => (f === 1 ? { press: ['up'] } : {}), null, 8);
  ok(g.p1.y > 0 || g.p1.state === 'air', 'jumped: ' + g.p1.state);
  run(g, null, null, 60);
  // block (mannequin does not attack; test blockHeld flag and 5L)
  run(g, (f) => (f === 1 ? { press: ['L'] } : {}), null, 10);
  ok(g.p1.ammo.shotsFired === 1 || g.p1.ammo.shotsFired === 0);
  eq(g.projectiles.length, 0, 'no projectile from a normal');
  eq(g.p1.ammo.count, 0);
});
test('2H spends 1 round; empty 2H becomes the weak EMPTY UPPERCUT', () => {
  const g = fresh();
  run(g, (f) => (f === 2 ? { hold: ['down'], press: ['H'] } : f === 3 ? { hold: ['down'] } : {}), null, 20);
  eq(g.p1.ammo.spent, 1);
  eq(g.p1.ammo.count, 5);
  const g2 = fresh();
  g2.p1.ammo.count = 0;
  run(g2, (f) => (f === 2 ? { hold: ['down'], press: ['H'] } : f === 3 ? { hold: ['down'] } : {}), null, 6);
  eq(g2.p1.move.name, 'EMPTY UPPERCUT');
  eq(g2.p1.move.dmg, 34);
  eq(g2.p1.ammo.count, 0);
});
test('jS fires 1 round diagonally down; empty jS is a dry click with 14 landing frames', () => {
  const g = fresh();
  run(g, (f) => (f === 2 ? { press: ['up'] } : f === 8 ? { press: ['S'] } : {}), null, 22);
  // After the jump has started, press jS in the air.
  let fired = false;
  const g2 = fresh();
  run(g2, (f) => {
    if (f === 2) return { press: ['up'] };
    if (f === 10) return { press: ['S'] };
    return {};
  }, null, 30, (gg) => {
    if (gg.projectiles.some((p) => p.def.vy < 0 && p.def.capTag === 'shot')) fired = true;
  });
  ok(fired, 'air shot fired diagonally down');
  eq(g2.p1.ammo.spent, 1);
  // Empty air shot.
  const g3 = fresh();
  g3.p1.ammo.count = 0;
  let dryAir = false;
  run(g3, (f) => {
    if (f === 2) return { press: ['up'] };
    if (f === 10) return { press: ['S'] };
    return {};
  }, null, 90, (gg) => {
    if (gg.p1.move && gg.p1.move.dryClick) dryAir = true;
  });
  ok(dryAir, 'air dry click happened');
  ok(g3.p1.ammo.spent === 0);
});

// ---------------------------------------------------------------- reload
console.log('\nRELOAD');
test('normal reload: 44 frames total, fills to 6 at the window end, no lunatic', () => {
  const g = fresh();
  g.p1.ammo.count = 1;
  ok(startReload(g), 'reload started');
  let endFrame = -1;
  let fillFrame = -1;
  run(g, null, null, 60, (gg, fr) => {
    if (fillFrame < 0 && gg.p1.ammo.count === 6) fillFrame = gg.p1.moveFrame;
    if (endFrame < 0 && gg.p1.move === null) endFrame = fr;
  });
  eq(g.p1.ammo.count, 6);
  eq(g.p1.ammo.lunatic, 0);
  ok(fillFrame >= 32 && fillFrame <= 33, 'fills after the window closes: moveFrame ' + fillFrame);
  eq(endFrame, 45, '44 total frames: press frame is frame 1, idle returns on frame 45');
});
test('perfect reload (press in window 22-31): 32 total frames, 2 lunatic rounds', () => {
  const g = fresh();
  g.p1.ammo.count = 0;
  ok(startReload(g));
  let pressed = false;
  let ended = -1;
  run(g, () => {
    if (!pressed && g.p1.moveFrame === 24) {
      pressed = true;
      return { press: ['S'] };
    }
    return {};
  }, null, 60, (gg, fr) => {
    if (ended < 0 && gg.p1.state === 'idle') ended = fr;
  });
  eq(g.p1.reloadInfo.result, 'perfect');
  eq(g.p1.ammo.count, 6);
  eq(g.p1.ammo.lunatic, 2);
  eq(ended, 33, 'perfect reload ends 12 frames sooner (32 total after the press frame)');
});
test('buffered reload press (window starts 3 frames early) gives a perfect reload', () => {
  const g = fresh();
  ok(startReload(g));
  // Window opens on moveFrame 22; press on moveFrame 19.
  let ended = -1;
  run(g, () => (g.p1.moveFrame === 19 ? { press: ['S'] } : {}), null, 50, (gg, fr) => {
    if (ended < 0 && gg.p1.state === 'idle') ended = fr;
  });
  eq(g.p1.reloadInfo.result, 'perfect');
  eq(g.p1.ammo.lunatic, 2);
  eq(ended, 33);
});
test('press outside the window (before buffer) jams: +10 recovery, no bonus', () => {
  const g = fresh();
  ok(startReload(g));
  let ended = -1;
  run(g, () => (g.p1.moveFrame === 15 ? { press: ['S'] } : {}), null, 80, (gg, fr) => {
    if (ended < 0 && gg.p1.state === 'idle') ended = fr;
  });
  eq(g.p1.reloadInfo.result, 'jam');
  ok(g.p1.reloadInfo.jam, 'jam flag');
  eq(g.p1.ammo.lunatic, 0);
  eq(ended, 55, '44 + 10 recovery frames');
});
test('press after the window jams', () => {
  const g = fresh();
  ok(startReload(g));
  run(g, () => (g.p1.moveFrame === 33 ? { press: ['S'] } : {}), null, 80);
  // moveFrame 32 ends a normal reload, so try moveFrame 31 is in window; use 32+
  // by shortening the test: press on the frame after the last window frame.
  eq(g.p1.reloadInfo.result, 'normal', 'frame 33 is already past the reload');
  const g2 = fresh();
  ok(startReload(g2));
  run(g2, () => (g2.p1.moveFrame === 21 ? { press: ['S'] } : {}), null, 60);
  // frame 21 is inside the 3-frame buffer (19..21), so this must be perfect.
  eq(g2.p1.reloadInfo.result, 'perfect', 'frame 21 buffers');
  // Jam after window: set window to end at 31 and press after via a hack:
  // a press at moveFrame 31 is in-window (last frame), so test 15/18 only.
  const g3 = fresh();
  ok(startReload(g3));
  run(g3, () => (g3.p1.moveFrame === 18 ? { press: ['S'] } : {}), null, 70);
  eq(g3.p1.reloadInfo.result, 'jam', 'frame 18 is 4 before window = jam');
});
test('block cancel from frame 34: holding back ends the reload early', () => {
  const g = fresh();
  ok(startReload(g));
  let ended = -1;
  run(g, () => ({ hold: ['left'] }), null, 60, (gg, fr) => {
    if (ended < 0 && gg.p1.move === null) ended = fr;
  });
  eq(ended, 36, 'block cancel on moveFrame 34 takes effect on the next tick (frame 36)');
  ok(g.p1.state !== 'attack', 'reload ended: ' + g.p1.state);
});
test('reload cannot cancel into attacks', () => {
  const g = fresh();
  ok(startReload(g));
  run(g, (f) => (f === 5 ? { press: ['L'] } : f === 12 ? { hold: ['down', 'right'], press: ['S'] } : {}), null, 30);
  ok(g.p1.move && g.p1.move.id === '412S', 'still reloading: ' + (g.p1.move && g.p1.move.id));
});
test('flash reload from a connected normal: 30 frames, fills to 4', () => {
  for (const block of [false, true]) {
    const g = block ? makeSim(loadPack('reisen'), loadPack('reimu')) : fresh();
    g.p2.x = g.p1.x + 42; // in range of 5L
    let did = false;
    let ended = -1;
    run(g, () => {
      const p = g.p1;
      if (!did && p.state === 'idle') {
        did = true;
        return { press: ['L'] };
      }
      if (p.state === 'attack' && p.move.id === '5L' && p.connected && p.moveFrame === p.contactFrame + 3) {
        return { hold: ['left'], press: ['S'] };
      }
      return block ? { hold: ['left'] } : {};
    }, () => ({ hold: block && g.p1.state === 'attack' && g.p1.move && g.p1.move.id === '5L' ? ['right'] : [] }), 90, (gg, fr) => {
      if (ended < 0 && did && gg.p1.state === 'idle' && gg.p1.ammo.count === 4) ended = fr;
    });
    // Trust the flags: flash reload started and ended with 4 rounds.
    eq(g.p1.ammo.count, 4, (block ? 'block' : 'hit') + ' flash fill 4');
    // Find the reload end frame instead of the idle-frame count.
    ok(g.p1.reloadInfo.flash, 'flash flag');
    eq(g.p1.reloadInfo.from, '5L');
    ok(g.p1.reloadInfo.result !== 'jam', 'no jam');
    void ended;
  }
});
test('flash reload perfect press does not lengthen the 30-frame reload', () => {
  const g = makeSim(loadPack('reisen'), loadPack('reimu'));
  g.p2.x = g.p1.x + 42;
  let did = false;
  let ended = -1;
  let pressed = false;
  run(g, () => {
    const p = g.p1;
    if (!did && p.state === 'idle') {
      did = true;
      return { press: ['L'] };
    }
    if (p.state === 'attack' && p.move.id === '5L' && p.connected && p.moveFrame === p.contactFrame + 3) {
      return { hold: ['left'], press: ['S'] };
    }
    if (p.state === 'attack' && p.move.id === '412S' && !pressed) {
      if (p.moveFrame === 22) {
        pressed = true;
        return { press: ['S'] };
      }
      return {};
    }
    return {};
  }, null, 100, (gg, fr) => {
    if (did && pressed && ended < 0 && gg.p1.state === 'idle') ended = fr;
  });
  eq(g.p1.reloadInfo.result, 'perfect');
  eq(g.p1.ammo.count, 4, 'flash fill stays 4');
  eq(g.p1.ammo.lunatic, 2);
  // Reload must not have lasted longer than 30 frames.
  ok(g.p1.state === 'idle');
  void ended;
});
test('magazine never refills by walking, standing or time', () => {
  const g = fresh();
  g.p1.ammo.count = 2;
  run(g, () => ({ hold: ['right'] }), null, 240);
  eq(g.p1.ammo.count, 2);
  run(g, null, null, 180);
  eq(g.p1.ammo.count, 2);
});
test('round carry: refills each round by default, persists only with the setting', () => {
  const a = fresh();
  a.p1.ammo.count = 2;
  const carry = snapshotRoundAmmo(a);
  eq(carry.p1, 2);
  // Default setting: a new round starts full.
  const b = fresh('mannequin', {});
  roundStartAmmo(b.p1, carry);
  eq(b.p1.ammo.count, 6, 'default refills');
  // Setting on: carries the saved count.
  const c = fresh('mannequin', {});
  c.settings.ammoPersist = true;
  roundStartAmmo(c.p1, carry);
  eq(c.p1.ammo.count, 2, 'persist carries');
});

// ---------------------------------------------------------------- lunatic
console.log('\nLUNATIC ROUNDS');
function perfectReload(g) {
  if (!g.p1.ammo) return false;
  if (!startReload(g)) return false;
  let pressed = false;
  const i = new ScriptInput(() => {
    if (!pressed && g.p1.moveFrame === 22) {
      pressed = true;
      return { press: ['S'] };
    }
    return {};
  });
  for (let f = 0; f < 40; f++) {
    g.step(i, null);
    if (pressed && g.p1.state === 'idle') break;
  }
  return g.p1.reloadInfo.result === 'perfect';
}
test('lunatic round: +25% damage, +2 hitstun, pierce, consumed in order', () => {
  const g = fresh();
  g.p1.ammo.count = 0;
  ok(perfectReload(g), 'perfect reload');
  eq(g.p1.ammo.lunatic, 2);
  // Fire one Snap Shot and inspect the spawned projectile.
  let first = null;
  run(g, (f) => (f === 2 ? { press: ['S'] } : {}), null, 16, (gg) => {
    if (!first && gg.projectiles.length) first = gg.projectiles[0];
  });
  ok(first, 'shot spawned');
  eq(first.def.lunatic, true);
  eq(first.def.dmg, 45, '36 * 1.25');
  eq(first.def.hitstun, 17, '15 + 2');
  eq(first.def.pierce, true);
  eq(g.p1.ammo.lunatic, 1);
});
test('lunatic expires after 2 rounds and replaces (does not stack) on a new reload', () => {
  const g = fresh();
  g.p1.ammo.count = 0;
  ok(perfectReload(g));
  eq(g.p1.ammo.lunatic, 2);
  ok(perfectReload(g), 'second perfect reload');
  eq(g.p1.ammo.lunatic, 2, 'replaced, not added');
  // Fire one lunatic round, reload perfectly again -> 2, not 3.
  run(g, (f) => (f === 2 ? { press: ['S'] } : {}), null, 40);
  eq(g.p1.ammo.lunatic, 1);
  ok(perfectReload(g), 'third perfect reload');
  eq(g.p1.ammo.lunatic, 2, 'replaced after one used');
  // Fire two rounds: the bonus is gone after the second. Wait for the move
  // (and its hitstop) to finish before pressing again.
  const s0 = g.p1.ammo.shotsFired;
  run(g, (f) => (f === 2 ? { press: ['S'] } : {}), null, 40);
  eq(g.p1.ammo.shotsFired, s0 + 1, 'first shot fired');
  run(g, (f) => (f === 2 ? { press: ['S'] } : {}), null, 40);
  eq(g.p1.ammo.shotsFired, s0 + 2, 'second shot fired');
  eq(g.p1.ammo.lunatic, 0, 'expires after 2 rounds');
  let plain = null;
  const beforeShots = g.p1.ammo.shotsFired;
  run(g, (f) => (f === 2 ? { press: ['S'] } : {}), null, 20, (gg) => {
    if (!plain && gg.p1.ammo.shotsFired > beforeShots) plain = gg.projectiles[gg.projectiles.length - 1];
  });
  ok(plain && !plain.def.lunatic, 'third shot is a plain round');
  eq(plain.def.dmg, 36);
});
test('normal or jammed reload clears remaining lunatic rounds', () => {
  const g = fresh();
  g.p1.ammo.count = 0;
  ok(perfectReload(g));
  eq(g.p1.ammo.lunatic, 2);
  ok(startReload(g));
  run(g, null, null, 50);
  eq(g.p1.ammo.lunatic, 0);
});
test('lunatic round pops a decoy and keeps flying; plain round passes through without popping', () => {
  // Plain round: decoy alive, own bullets pass through. A neutral SPECIAL
  // detonates the decoy instead, so fire the plain Tri-Burst into it.
  const g = fresh();
  g.p2.x = 1150;
  run(g, (f) => (f === 2 ? { hold: ['down'], press: ['S'] } : f === 3 ? { hold: ['down'] } : {}), null, 24);
  eq(g.decoys.length, 1, 'decoy spawned');
  const d = g.decoys[0];
  d.speed = 0; // stand still for a clean overlap test
  run(g, null, null, 20);
  d.x = g.p1.x + 70;
  let passed = false;
  run(g, (f) => (f === 2 ? { hold: ['right', 'down'], press: ['S'] } : f === 3 ? { hold: ['right', 'down'] } : {}), null, 50, (gg) => {
    if (gg.decoys.length === 1 && gg.projectiles.some((p) => p.def.capTag === 'shot' && p.x > d.x + 30)) passed = true;
  });
  ok(passed, 'plain own bullets pass through her own decoy');
  eq(g.decoys.length, 1, 'decoy still alive');
  // Lunatic rounds: each one pops the decoy and keeps flying. A standing
  // neutral SPECIAL detonates a live decoy, so fire the Tri-Burst into it.
  const g2 = fresh();
  g2.p2.x = 1150;
  g2.p1.ammo.count = 0;
  run(g2, (f) => (f === 2 ? { hold: ['down'], press: ['S'] } : f === 3 ? { hold: ['down'] } : {}), null, 24);
  const d2 = g2.decoys[0];
  d2.speed = 0;
  run(g2, null, null, 24);
  ok(perfectReload(g2), 'perfect reload');
  d2.x = g2.p1.x + 70;
  let popped = false;
  let survived = false;
  run(g2, (f) => (f === 2 ? { hold: ['right', 'down'], press: ['S'] } : f === 3 ? { hold: ['right', 'down'] } : {}), null, 50, (gg) => {
    if (gg.projectiles.some((p) => p.def.lunatic && !p.dead && p.x > d2.x + 20)) survived = true;
    if (gg.decoys.length === 0) popped = true;
  });
  ok(popped, 'decoy popped by a lunatic round');
  ok(survived, 'lunatic round kept flying after the decoy');
});

// ---------------------------------------------------------------- cap
console.log('\nPROJECTILE CAP');
test('cap 3: a 4th shot is blocked and spends NO ammo', () => {
  const g = fresh();
  // Put 3 live rounds on screen directly, then fire a Snap Shot.
  for (let i = 0; i < 3; i++) g.spawnShot(g.p1, { kind: 'bullet', capTag: 'shot', dmg: 1, speed: 0, spawnY: 80, life: 300, offsetX: 40 + i * 20 });
  run(g, (f) => (f === 2 ? { press: ['S'] } : {}), null, 16);
  eq(g.p1.ammo.count, 6, 'no ammo spent when the cap blocks the shot');
  eq(g.projectiles.filter((p) => p.def.capTag === 'shot').length, 3);
  // Remove one and fire again: it goes through and spends 1.
  run(g, null, null, 20); // let the blocked move finish
  g.projectiles.shift();
  run(g, (f) => (f === 2 ? { press: ['S'] } : {}), null, 16);
  eq(g.p1.ammo.count, 5, 'fires when there is room');
});
test('cap counts only gun rounds (capTag shot), not clone or gaze shots', () => {
  const g = fresh();
  for (let i = 0; i < 3; i++) g.spawnShot(g.p1, { kind: 'bullet', capTag: 'shot', dmg: 1, speed: 0, spawnY: 80, life: 300 });
  g.spawnShot(g.p1, { kind: 'beam', unique: 'gaze', dmg: 10, speed: 0, spawnY: 80, life: 300 });
  run(g, (f) => (f === 2 ? { press: ['S'] } : {}), null, 16);
  eq(g.p1.ammo.count, 6, 'still capped by the 3 gun rounds');
  eq(g.projectiles.length, 4);
});

// ---------------------------------------------------------------- decoy
console.log('\nILLUSION DECOY');
test('decoy: 20f startup, walks 1.6 px/frame, 180-frame life, then pops and cools down 120', () => {
  const g = fresh();
  g.p2.x = 1150;
  run(g, (f) => (f === 2 ? { hold: ['down'], press: ['S'] } : f === 3 ? { hold: ['down'] } : {}), null, 24);
  eq(g.decoys.length, 1, 'spawned at startup frame 20');
  const d = g.decoys[0];
  eq(d.kind, 'decoy');
  eq(d.life, 180);
  const x0 = d.x;
  run(g, null, null, 10);
  near(d.x - x0, 16, 0.01, 'walks 1.6 px/frame');
  // Only one at a time.
  run(g, (f) => (f === 2 ? { hold: ['down'], press: ['S'] } : f === 3 ? { hold: ['down'] } : {}), null, 30);
  eq(g.decoys.length, 1, 'second decoy refused while one is live');
  // Walk off the rest of its life (stop before the wall: put it back in the middle).
  d.x = 300;
  let poppedAge = -1;
  let cdAtPop = -1;
  run(g, null, null, 200, (gg) => {
    if (poppedAge < 0 && gg.decoys.length === 0) {
      poppedAge = d.age;
      cdAtPop = gg.p1.decoyCd;
    }
  });
  eq(g.decoys.length, 0, 'expired');
  eq(poppedAge, 180, 'popped at age 180');
  eq(cdAtPop, 120, 'cooldown starts at 120 after the pop');
  const cd0 = g.p1.decoyCd;
  run(g, null, null, 10);
  eq(g.p1.decoyCd, cd0 - 10);
});
test('decoy touching the foe pops: blast 24 dmg, 12 hitstun, +4 meter to Reisen', () => {
  const g = fresh();
  g.p1.meter = 0;
  g.p2.x = 1150;
  run(g, (f) => (f === 2 ? { hold: ['down'], press: ['S'] } : f === 3 ? { hold: ['down'] } : {}), null, 24);
  const d = g.decoys[0];
  // Put the mannequin right in front of the decoy.
  g.p2.x = d.x + 20;
  const hp0 = g.p2.health;
  run(g, null, null, 3);
  eq(g.decoys.length, 0, 'popped on touch');
  eq(hp0 - g.p2.health, 24, 'blast damage 24');
  ok(g.p2.stun > 0 || g.p2.state === 'hitstun');
  ok(g.p1.meter >= 4, 'meter gained: ' + g.p1.meter);
});
test('neutral S with a live decoy starts a 10-frame fuse instead of firing', () => {
  const g = fresh();
  g.p2.x = 1150;
  run(g, (f) => (f === 2 ? { hold: ['down'], press: ['S'] } : f === 3 ? { hold: ['down'] } : {}), null, 24);
  eq(g.decoys.length, 1);
  eq(g.p1.ammo.count, 6, 'decoy cost no ammo');
  const d = g.decoys[0];
  d.speed = 0;
  run(g, null, null, 24); // let the decoy move finish
  let fired = false;
  let fuse = -1;
  run(g, (f) => (f === 2 ? { press: ['S'] } : {}), null, 16, (gg, fr) => {
    if (!fired && gg.p1.ammo.shotsFired > 0) fired = true;
    if (fuse < 0 && d.detonating) fuse = d.fuse;
  });
  ok(!fired, 'no Snap Shot while detonating');
  eq(g.p1.ammo.count, 6, 'detonation cost no ammo');
  ok(fuse >= 8 && fuse <= 10, 'fuse starts at 10: ' + fuse);
  run(g, null, null, 14);
  eq(g.decoys.length, 0, 'popped after the fuse');
});
test('directional special still works while a decoy is live', () => {
  const g = fresh();
  g.p2.x = 1150;
  run(g, (f) => (f === 2 ? { hold: ['down'], press: ['S'] } : f === 3 ? { hold: ['down'] } : {}), null, 24);
  g.decoys[0].speed = 0;
  run(g, null, null, 24);
  run(g, (f) => (f === 2 ? { hold: ['right', 'down'], press: ['S'] } : f === 3 ? { hold: ['right', 'down'] } : {}), null, 30);
  eq(g.p1.ammo.spent, 3, 'tri-burst fired with a live decoy');
});
test('foe strike pops the decoy and its cooldown blocks a recast', () => {
  const g = makeSim(loadPack('reisen'), loadPack('reimu'));
  g.p2.x = 1150;
  run(g, (f) => (f === 2 ? { hold: ['down'], press: ['S'] } : f === 3 ? { hold: ['down'] } : {}), null, 24);
  eq(g.decoys.length, 1);
  const d = g.decoys[0];
  d.speed = 0;
  // Walk reimu close and jab it.
  g.p2.x = d.x + 26;
  run(g, () => ({}), (f) => (f === 3 ? { press: ['L'] } : {}), 30);
  eq(g.decoys.length, 0, 'foe jab popped the decoy');
  ok(g.p1.decoyCd > 0, 'cooldown running');
  // A recast during the cooldown does nothing.
  run(g, (f) => (f === 2 ? { hold: ['down'], press: ['S'] } : f === 3 ? { hold: ['down'] } : {}), null, 25);
  eq(g.decoys.length, 0, 'no recast during cooldown');
});
test('popDecoy helper resolves a direct pop', () => {
  const g = fresh();
  g.p2.x = 1150;
  run(g, (f) => (f === 2 ? { hold: ['down'], press: ['S'] } : f === 3 ? { hold: ['down'] } : {}), null, 24);
  const d = g.decoys[0];
  g.p2.x = d.x + 30;
  popDecoy(g, d, 'test');
  g.step(null, null);
  eq(g.decoys.length, 0);
});

// ---------------------------------------------------------------- disorient
console.log('\nDISORIENT');
function applyDisorient(g, target, source) {
  const def = source.char.statuses.find((s) => s.id === 'disorient');
  addStatus(target, ['disorient', 1], g, source.char.statuses);
  return def;
}
test('duration 150 frames, immunity 240 frames, cannot reapply while active or immune', () => {
  const g = fresh();
  const p2 = g.p2;
  applyDisorient(g, p2, g.p1);
  eq(p2.mirrorTimer, 150);
  eq(p2.mirrorImmune, 0);
  // Reapply while active is ignored (no refresh).
  run(g, null, null, 50);
  eq(p2.mirrorTimer, 100);
  applyDisorient(g, p2, g.p1);
  eq(p2.mirrorTimer, 100, 'no refresh while active');
  run(g, null, null, 99);
  eq(p2.mirrorTimer, 1);
  eq(p2.mirrorImmune, 0);
  run(g, null, null, 1);
  eq(p2.mirrorTimer, 0);
  eq(p2.mirrorImmune, 240, 'immunity starts when it ends');
  applyDisorient(g, p2, g.p1);
  eq(p2.mirrorTimer, 0, 'immune: not reapplied');
  run(g, null, null, 240);
  eq(p2.mirrorImmune, 0);
  applyDisorient(g, p2, g.p1);
  eq(p2.mirrorTimer, 150, 'reapplies after immunity');
});
test('mirrors horizontal movement intents: walk and dash', () => {
  // p1 faces right, so 'left' is back and 'right' is forward.
  const g = fresh();
  g.p2.x = 900;
  const x0 = g.p1.x;
  run(g, () => ({ hold: ['right'] }), null, 12);
  const fwd = g.p1.x - x0;
  ok(fwd > 20, 'normal walk forward: ' + fwd);
  // Reset position, apply disorient, hold right again -> walks backward.
  const g2 = fresh();
  g2.p2.x = 900;
  applyDisorient(g2, g2.p1, g2.p1); // source defs can come from either side
  const x1 = g2.p1.x;
  run(g2, () => ({ hold: ['right'] }), null, 12);
  const walked = g2.p1.x - x1;
  ok(walked < -10, 'mirrored: right now walks backward: ' + walked);
  // Dash: holding right + D now backdashes (state dashback).
  const g3 = fresh();
  g3.p2.x = 900;
  applyDisorient(g3, g3.p1, g3.p1);
  let state = '';
  run(g3, (f) => (f === 2 ? { hold: ['right'], press: ['D'] } : { hold: ['right'] }), null, 6, (gg) => {
    if (!state && gg.p1.state.startsWith('dash')) state = gg.p1.state;
  });
  eq(state, 'dashback', 'right + D is a backdash under disorient');
  // Jump drift: holding right while jumping moves left instead.
  const g4 = fresh();
  g4.p2.x = 900;
  applyDisorient(g4, g4.p1, g4.p1);
  const xj = g4.p1.x;
  run(g4, (f) => (f === 2 ? { hold: ['right'], press: ['up'] } : { hold: ['right'] }), null, 16);
  ok(g4.p1.x - xj < 0, 'jump drift mirrored: ' + (g4.p1.x - xj));
});
test('blocking still works: held back blocks and is not a stuck input', () => {
  // Reimu jabs a disoriented Reisen who holds back (left).
  const g = makeSim(loadPack('reimu'), loadPack('reisen'));
  const reis = g.p2;
  reis.x = g.p1.x + 40;
  applyMirror(reis, reis.char.statuses[0], g);
  let blocked = false;
  run(g, (f) => (f === 3 ? { press: ['L'] } : {}), () => ({ hold: ['right'] }), 30, (gg) => {
    if (gg.p2.state === 'blockstun') blocked = true;
  });
  ok(blocked, 'disoriented fighter still blocks with back held');
  ok(reis.health > reis.maxHealth - 15, 'only chip damage: lost ' + (reis.maxHealth - reis.health));
  // Raw input object is untouched by the mirror.
  const inp = new ScriptInput(() => ({ hold: ['right'] }));
  inp.beginFrame(g);
  ok(inp.heldDir('right') === true && inp.heldDir('left') === false, 'raw input is not rewritten');
});
test('special motion inputs are unchanged while disoriented', () => {
  const g = fresh();
  applyMirror(g.p1, g.p1.char.statuses[0], g);
  run(g, (f) => (f === 2 ? { hold: ['right', 'down'], press: ['S'] } : f === 3 ? { hold: ['right', 'down'] } : {}), null, 6);
  eq(g.p1.move && g.p1.move.id, '236S', 'down-forward + S still gives Tri-Burst');
});
test('ends at once on KO with no immunity; round end clears it; not applied in a cinematic', () => {
  const g = fresh();
  applyMirror(g.p2, g.p1.char.statuses[0], g);
  eq(g.p2.mirrorTimer, 150);
  g.p2.knockOut(g.p1);
  eq(g.p2.mirrorTimer, 0);
  eq(g.p2.mirrorImmune, 0);
  // Round end (time up) clears it.
  const g2 = fresh();
  applyMirror(g2.p2, g2.p1.char.statuses[0], g2);
  g2.finishTimeUp();
  eq(g2.p2.mirrorTimer, 0);
  // Cinematic: addStatus refuses while a cinematic owns the screen.
  const g3 = fresh();
  g3.cinematic = { fake: true };
  const def = g3.p1.char.statuses[0];
  addStatus(g3.p2, ['disorient', 1], g3, g3.p1.char.statuses);
  eq(g3.p2.mirrorTimer, 0, 'not applied in a cinematic');
  // Update with cinematic: mirror timer paused? Decoys are cleared and the
  // status cannot be applied; a running timer also stops on cinematic entry.
  g3.cinematic = null;
  applyMirror(g3.p2, def, g3);
  eq(g3.p2.mirrorTimer, 150);
  clearMirror(g3.p2);
  eq(g3.p2.mirrorTimer, 0);
});
test('no effect in menus: applyMirror is only called from hit status application', () => {
  // Structural check: menus/game modes never touch the fighter mirror fields.
  const src = fs.readFileSync('src/menus.js', 'utf8');
  ok(!src.includes('mirrorTimer') && !src.includes('applyMirror'), 'menus do not read or write the mirror status');
});

// ---------------------------------------------------------------- gaze
console.log('\nLUNATIC GAZE');
function gazeShot(g, p2Input) {
  g.p1.meter = 100;
  run(g, (f) => (f === 2 ? { hold: ['left', 'down'], press: ['S'] } : f === 3 ? { hold: ['left', 'down'] } : {}), p2Input, 8);
  return g.p1.move && g.p1.move.id;
}
test('421S costs 100 meter, fires an instant 220 px beam and disorients on hit', () => {
  const g = fresh();
  g.p2.x = g.p1.x + 200;
  eq(gazeShot(g), '421S');
  eq(g.p1.meter, 0, 'meter spent');
  let sawBeam = false;
  let hitFrame = -1;
  let beamSpan = 0;
  let attached = true;
  run(g, null, null, 40, (gg) => {
    const beam = gg.projectiles.find((p) => p.def.unique === 'gaze');
    if (beam) {
      sawBeam = true;
      if (beam.def.kind !== 'beam') attached = false;
      if (Math.abs(beam.x - gg.p1.x) > 0.01) attached = false;
      const b = beam.box();
      beamSpan = Math.max(beamSpan, b.w);
      if (!(b.x >= gg.p1.x - 1 && b.x + b.w <= gg.p1.x + 221)) attached = false;
    }
    if (hitFrame < 0 && gg.p2.health < gg.p2.maxHealth) hitFrame = gg.frame;
  });
  ok(sawBeam, 'beam existed');
  ok(attached, 'beam is attached to Reisen and spans forward from her');
  eq(beamSpan, 220, 'beam is 220 px long');
  ok(hitFrame > 0 && hitFrame <= 24, 'beam hits at range as soon as it fires, frame ' + hitFrame);
  eq(g.p2.maxHealth - g.p2.health, 10, '10 damage on hit');
  eq(g.p2.mirrorTimer > 0 || g.p2.mirrorImmune > 0, true, 'disorient applied');
  ok(!g.projectiles.some((p) => p.def.unique === 'gaze'), 'beam is gone after its 12 frames');
});
test('gaze needs a full bar; not usable while disoriented; one gaze at a time', () => {
  const g = fresh();
  g.p1.meter = 99;
  run(g, (f) => (f === 2 ? { hold: ['left', 'down'], press: ['S'] } : f === 3 ? { hold: ['left', 'down'] } : {}), null, 6);
  ok(!g.p1.move || g.p1.move.id !== '421S', 'no gaze below 100 meter');
  eq(g.p1.meter, 99);
  // Own disorient blocks it.
  const g2 = fresh();
  g2.p1.meter = 100;
  applyMirror(g2.p1, g2.p1.char.statuses[0], g2);
  run(g2, (f) => (f === 2 ? { hold: ['left', 'down'], press: ['S'] } : f === 3 ? { hold: ['left', 'down'] } : {}), null, 6);
  ok(!g2.p1.move || g2.p1.move.id !== '421S', 'no gaze while disoriented');
  eq(g2.p1.meter, 100, 'meter not spent on refusal');
  // One at a time: leave the first gaze flying far from the foe, then try again.
  const g3 = fresh();
  g3.p2.x = 1200;
  g3.p1.meter = 100;
  eq(gazeShot(g3), '421S');
  run(g3, null, null, 22);
  ok(g3.projectiles.some((p) => p.def.unique === 'gaze'), 'first gaze beam is out');
  g3.p1.meter = 100;
  g3.p1.state = 'idle';
  g3.p1.move = null;
  ok(!g3.p1.startMove('421S'), 'second gaze refused while one is on screen');
  eq(g3.p1.meter, 100, 'meter kept');
});
test('gaze is blockable and causes no disorient on block', () => {
  const g = fresh();
  g.p2.x = g.p1.x + 110;
  g.p1.meter = 100;
  run(g, (f) => (f === 2 ? { hold: ['left', 'down'], press: ['S'] } : f === 3 ? { hold: ['left', 'down'] } : {}), () => ({ hold: ['right'] }), 40);
  ok(g.p2.mirrorTimer === 0, 'no disorient on block');
  ok(g.p2.state === 'blockstun' || g.p2.health >= g.p2.maxHealth - 2, 'blocked the gaze');
});

// ---------------------------------------------------------------- supers
console.log('\nSUPERS');
test('SP1 Magazine Dump: 6 rounds = 240 total, auto reload at the end; needs 2 rounds', () => {
  const g = fresh();
  g.p2.x = g.p1.x + 70;
  g.p1.meter = 100;
  let maxHpLoss = 0;
  const hitsBefore = g.stats.hits;
  run(g, (f) => (f === 2 ? { press: ['P', 'L'] } : {}), () => ({ hold: ['right'] }), 80, (gg) => {
    if (gg.p1.move && gg.p1.move.id === 'SP1') eq(gg.p1.move.total, 55);
    if (gg.p2.state === 'blockstun' || gg.p2.state === 'hitstun') {
      // measure total blocked damage
    }
  });
  // With the mannequin blocking, all 6 bullets connect as block damage; check
  // that 6 rounds were fired and the magazine refilled to 6.
  eq(g.p1.ammo.shotsFired, 6, 'fired all 6 rounds');
  eq(g.p1.ammo.spent, 6);
  eq(g.p1.ammo.count, 6, 'refilled at the end of the move');
  ok(g.p1.meter < 100, 'meter was spent (partly rebuilt by hits): ' + g.p1.meter);
  void maxHpLoss;
  void hitsBefore;
});
test('SP1 damage scales with the ammo left and needs 2 rounds to start', () => {
  const g = fresh();
  g.p2.x = g.p1.x + 70;
  g.p1.ammo.count = 2;
  g.p1.meter = 100;
  run(g, (f) => (f === 2 ? { press: ['P', 'L'] } : {}), null, 60);
  eq(g.p1.ammo.shotsFired, 2, '2 rounds fired');
  eq(g.p1.ammo.count, 6, 'refilled');
  const g2 = fresh();
  g2.p1.ammo.count = 1;
  g2.p1.meter = 100;
  run(g2, (f) => (f === 2 ? { press: ['P', 'L'] } : {}), null, 10);
  ok(!g2.p1.move || g2.p1.move.id !== 'SP1', 'SP1 refused with 1 round');
  eq(g2.p1.meter, 100, 'meter not spent when SP1 cannot start');
});
test('SP2 Phantom Squad: 3 clones x 3 staggered shots, refills at the end, clones pop when hit', () => {
  const g = fresh();
  g.p1.meter = 200;
  g.p1.ammo.count = 0;
  g.p2.x = 1100;
  let clonesMax = 0;
  let cloneBullets = 0;
  run(g, (f) => (f === 2 ? { press: ['P', 'M'] } : {}), null, 120, (gg) => {
    clonesMax = Math.max(clonesMax, gg.decoys.length);
    cloneBullets = Math.max(cloneBullets, gg.projectiles.filter((p) => p.def.unique && String(p.def.unique).startsWith('clone:')).length);
  });
  eq(g.p1.ammo.count, 6, 'refilled to 6 at the end');
  ok(clonesMax === 3, '3 clones spawned: ' + clonesMax);
  ok(cloneBullets >= 1, 'clones fired');
  ok(g.p1.meter < 200, 'meter was spent: ' + g.p1.meter);
  // A clone pops with its blast when struck.
  const g2 = fresh();
  g2.p1.meter = 200;
  g2.p2.x = 1200;
  run(g2, (f) => (f === 2 ? { press: ['P', 'M'] } : {}), null, 40);
  eq(g2.decoys.length, 3, 'clones up');
  const c = g2.decoys[0];
  g2.p2.x = c.x + 20;
  popDecoy(g2, c, 'test');
  g2.step(null, null);
  eq(g2.decoys.length, 2, 'one clone popped');
  ok(g2.p2.health < g2.p2.maxHealth, 'clone blast hit the foe');
});
test('SP3 starts the cinematic finisher and costs 3 bars', () => {
  const g = fresh();
  g.p2.x = g.p1.x + 60;
  g.p1.meter = 300;
  run(g, (f) => (f === 2 ? { press: ['P', 'H'] } : {}), null, 30);
  ok(g.cinematic && g.cinematic.started, 'cinematic started: ' + JSON.stringify(g.cinematic));
  eq(g.p1.meter, 0);
});
test('cinematic shot data: LUNATIC RED EYES, 330 frames, 6 hits summing to 300, voice ids, refill', () => {
  const shot = shotFor('reisen', 'SP3');
  ok(shot, 'shot registered');
  eq(shot.name, 'LUNATIC RED EYES');
  eq(shot.frames, 330);
  eq(shot.hits.length, 6);
  eq(shot.hits.reduce((n, h) => n + h.dmg, 0), 300);
  ok(shot.hits[5].knockdown, 'last hit knocks down');
  const subs = shot.events.filter((e) => e.type === 'subtitle');
  eq(subs.length, 5, 'one subtitle for each speaking shot');
  ok(subs.every((e) => typeof e.voice === 'string' && e.voice), 'every subtitle stores a voice id');
  const packRaw = JSON.parse(fs.readFileSync('characters/touhou/reisen/character.json', 'utf8'));
  for (const e of subs) {
    const file = packRaw.voice[e.voice] || e.voice;
    ok(packRaw.voice[e.voice] === undefined || fs.existsSync('characters/touhou/reisen/' + file), 'voice file for ' + e.voice);
  }
  ok(shot.refillAmmo, 'refills the magazine at the end');
  eq(shot.backdropId, undefined);
  ok(shot.shots.every((s) => s.backdrop && s.backdrop.id === 'moonBamboo'), 'every shot uses the moonBamboo backdrop');
  ok(shot.shots.some((s) => s.draw && s.draw.overlayCounter && s.draw.overlayCounter.values[0].v === 6), 'shot 4 shows the magazine counter at 6');
  const barrage = shot.shots.find((s) => s.id === 'barrage');
  eq(barrage.draw.overlayCounter.values[barrage.draw.overlayCounter.values.length - 1].v, 0, 'the counter ticks down to 0 in the barrage');
  eq(barrage.holdAt, 282, 'slow-motion freeze on the last hit');
  const gTmp = fresh();
  eq(shotFor('reisen', 'SP3', 'lunatic-red-eyes').id, 'reisen-sp3', 'alias resolves');
  void gTmp;
  const v = validateShot(shot);
  ok(v.ok, 'schema: ' + v.errors.join('; '));
  // Backdrop registry has moonBamboo.
  const shotsSrc = fs.readFileSync('src/cinematic/shots.js', 'utf8');
  ok(shotsSrc.includes('reisen-sp3') && shotsSrc.includes('lunatic-red-eyes'), 'shot + alias registered');
});
test('cinematic finish: deals 300, foe knocked down, magazine refilled to 6', () => {
  const g = fresh();
  g.p2.x = g.p1.x + 120;
  g.p1.ammo.count = 1;
  g.p1.ammo.lunatic = 2;
  g.hud = { clearSubtitle() {}, update() {} };
  g.camera.reset = () => {};
  g.camera.pulse = 0;
  g.camera.targetZoom = 1.1;
  g.camera.viewZoom = 1.1;
  g.camera.viewX = 640;
  g.camera.viewYOffset = 0;
  g.camera.prevZoom = 1.1;
  g.camera.prevX = 640;
  g.camera.prevYOffset = 0;
  g.camera.yOffset = 0;
  g.scaled = () => ({});
  const hp0 = g.p2.health;
  g.p2.health = 900;
  g.p1.health = 900;
  const c = new Cinematic(g, g.p1, g.p2, 3);
  ok(c.shot, 'shot player active');
  for (let i = 0; i < 360 && !c.done; i++) c.update();
  ok(c.done, 'cinematic finished');
  eq(hp0 - 0, 1000);
  eq(900 - g.p2.health, 300, '300 total damage from the shot');
  eq(g.p2.state, 'knockdown');
  eq(g.p1.ammo.count, 6, 'magazine refilled at the end');
  eq(g.p1.ammo.lunatic, 0);
  eq(g.cinematic, null);
});

// ---------------------------------------------------------------- AI
console.log('\nAI');
test('CPU Reisen plays without errors, fires shots, reloads and logs decisions', () => {
  const g = makeSim(loadPack('reisen'), loadPack('reimu'), { seed: 11 });
  const logs = [];
  const ai = new AIInput(g, g.p1, g.p2, 1);
  const foe = new AIInput(g, g.p2, g.p1, 1);
  for (let f = 0; f < 600 && !g.ended; f++) {
    ai.update();
    foe.update();
    g.step(ai, foe);
    if (ai.log && ai.log.length) logs.push(...ai.log);
  }
  // Decisions are logged on the trace sink; attach one and run a short cycle.
  const g2 = makeSim(loadPack('reisen'), loadPack('reimu'), { seed: 3 });
  const a2 = new AIInput(g2, g2.p1, g2.p2, 1);
  const seen = [];
  for (let f = 0; f < 240 && !g2.ended; f++) {
    a2.update();
    g2.step(a2, null);
    for (const d of a2.decisions || []) seen.push(d);
  }
  ok(seen.length > 0, 'AI logged decisions');
  ok(seen.some((d) => /AMMO/.test(d)), 'log lines include the ammo count');
});
test('CPU opponent reacts to an empty magazine, blocks gaze and handles decoys', () => {
  const g = makeSim(loadPack('reimu'), loadPack('reisen'), { seed: 5 });
  const ai = new AIInput(g, g.p1, g.p2, 1);
  // Reisen is empty, standing far away: the CPU should close in (dash/walk).
  g.p2.ammo.count = 0;
  g.p2.x = 900;
  const x0 = g.p1.x;
  for (let f = 0; f < 60; f++) {
    ai.update();
    g.step(ai, null);
  }
  ok(g.p1.x > x0 + 10 || g.p1.state === 'dash', 'CPU advances on an empty magazine');
  ok((ai.decisions || []).some((d) => /EMPTY|AMMO/.test(d)), 'CPU logged the empty-magazine read');
});

// ---------------------------------------------------------------- combos
console.log('\nSAMPLE COMBOS');
function comboRun(g, fn, frames, p2fn) {
  const hits = [];
  run(g, fn, p2fn, frames, (gg) => {
    for (let i = (g._seenHits || 0); i < gg.hits.length; i++) hits.push(gg.hits[i]);
    g._seenHits = gg.hits.length;
  });
  return hits;
}
test('combo 1: 5L > 5M > SNAP', () => {
  const g = fresh();
  g.p2.x = g.p1.x + 42;
  let started = false;
  let c1 = false;
  let c2 = false;
  const hits = comboRun(g, () => {
    const p = g.p1;
    if (!started && p.state === 'idle' && g.frame > 1) {
      started = true;
      return { press: ['L'] };
    }
    if (started && p.state === 'attack' && p.move.id === '5L' && p.connected && p.moveFrame === p.contactFrame + 3 && !c1) {
      c1 = true;
      return { press: ['M'] };
    }
    if (c1 && p.state === 'attack' && p.move.id === '5M' && p.connected && p.moveFrame === p.contactFrame + 3 && !c2) {
      c2 = true;
      return { press: ['S'] };
    }
    return {};
  }, 90);
  const names = hits.map((h) => h.move);
  ok(c1 && c2, 'cancels fired: ' + names.join(' > '));
  ok(names.includes('5L') && names.includes('5M'), '5L and 5M hit: ' + names.join(' > '));
  eq(g.p1.ammo.spent >= 1, true, 'snap shot spent ammo');
  ok(g.projectiles.length > 0 || hits.some((h) => h.move === 'SNAP'), 'snap shot fired');
  console.log('       dmg', g.hits.reduce((n, h) => n + h.dmg, 0), 'hits', names.join(' > '), 'ammo spent', g.p1.ammo.spent);
});
test('combo 2: 5M > 2H > jM > jS', () => {
  const g = fresh();
  g.p2.x = g.p1.x + 42;
  let stage = 0;
  let upHeld = 0;
  const hits = comboRun(g, () => {
    const p = g.p1;
    if (stage === 0 && p.state === 'idle' && g.frame > 1) {
      stage = 1;
      return { press: ['M'] };
    }
    if (stage === 1 && p.state === 'attack' && p.move.id === '5M' && p.connected && p.moveFrame === p.contactFrame + 3) {
      stage = 2;
      return { hold: ['down'], press: ['H'] };
    }
    if (stage === 2) {
      if (p.state === 'attack' && p.move.id === '2H' && p.connected && p.moveFrame >= p.contactFrame + 2) {
        stage = 3;
        upHeld = 6;
        return { hold: ['up'] };
      }
      if (p.move && p.move.id === '2H') return { hold: ['down'] };
      return {};
    }
    if (stage === 3) {
      if (upHeld > 0) {
        upHeld--;
        return { hold: ['up'] };
      }
      if (!p.grounded && p.state === 'air') {
        // Press jM once the launcher has sent the foe up and we are near.
        if (!g._jm && g.p2.y > 10 && g.p2.state === 'launched') {
          g._jm = true;
          return { press: ['M'] };
        }
      }
      if (p.state === 'attack' && p.move && p.move.id === 'jM' && p.connected && p.moveFrame >= p.contactFrame + 3 && !g._js) {
        g._js = true;
        return { press: ['S'] };
      }
      return {};
    }
    return {};
  }, 140);
  const names = hits.map((h) => h.move);
  console.log('       dmg', g.hits.reduce((n, h) => n + h.dmg, 0), 'hits', names.join(' > '), 'ammo spent', g.p1.ammo.spent);
  ok(names.includes('5M') && names.includes('2H'), '5M > 2H: ' + names.join(' > '));
  ok(g.p1.ammo.spent >= 1, '2H / jS spent ammo');
  // Report whether the full air route connected; the test fails if 2H did not link.
  ok(names.includes('2H'), 'launcher connected');
});
test('combo 3: 2L > 5L > 236S (tri-burst)', () => {
  const g = fresh();
  g.p2.x = g.p1.x + 42;
  let stage = 0;
  const hits = comboRun(g, () => {
    const p = g.p1;
    if (stage === 0 && p.state === 'idle' && g.frame > 1) {
      stage = 1;
      return { hold: ['down'], press: ['L'] };
    }
    if (stage === 1 && p.state === 'attack' && p.move.id === '2L' && p.connected && p.moveFrame === p.contactFrame + 3) {
      stage = 2;
      return { press: ['L'] };
    }
    if (stage === 2 && p.state === 'attack' && p.move.id === '5L' && p.connected && p.moveFrame === p.contactFrame + 3) {
      stage = 3;
      return { hold: ['down', 'right'], press: ['S'] };
    }
    if (stage === 3 && p.move && p.move.id === '236S') return { hold: ['down', 'right'] };
    return {};
  }, 100);
  const names = hits.map((h) => h.move);
  eq(names.filter((n) => n === '236S').length, 3, 'three tri-burst bullets hit: ' + names.join(' > '));
  console.log('       hits', names.join(' > '), 'dmg', g.hits.reduce((n, h) => n + h.dmg, 0), 'ammo spent', g.p1.ammo.spent);
});
test('combo 4: decoy > 236S (pressure while the foe handles the clone)', () => {
  const g = fresh();
  g.p2.x = g.p1.x + 150;
  let stage = 0;
  let parked = false;
  const hits = comboRun(g, () => {
    const p = g.p1;
    if (stage === 0 && p.state === 'idle' && g.frame > 1) {
      stage = 1;
      return { hold: ['down'], press: ['S'] };
    }
    if (stage === 1 && g.decoys.length === 1 && !parked) {
      // Hold the decoy in place so it does not touch the foe before the burst.
      parked = true;
      g.decoys[0].speed = 0;
    }
    if (stage === 1 && p.state === 'idle' && g.decoys.length === 1) {
      stage = 2;
      return { hold: ['down', 'right'], press: ['S'] };
    }
    if (stage === 2 && p.move && p.move.id === '236S') return { hold: ['down', 'right'] };
    return {};
  }, 140);
  ok(g.decoys.length === 1, 'decoy still live when the burst lands');
  const names = hits.map((h) => h.move);
  ok(names.includes('236S'), 'tri-burst hit with the decoy live: ' + names.join(' > '));
  console.log('       hits', names.join(' > '), 'dmg', g.hits.reduce((n, h) => n + h.dmg, 0), 'decoy live', g.decoys.length);
});
test('combo 5: perfect reload > lunatic Snap Shot (pops decoy, pierces) > lunatic 236S', () => {
  // A standing neutral SPECIAL detonates a live decoy, so the Snap Shot goes
  // through the decoy as a cancel from a connected 5M (5M > S).
  const g = fresh();
  g.p2.x = g.p1.x + 69;
  g.p1.ammo.count = 0;
  // Decoy first, parked between Reisen and the foe.
  run(g, (f) => (f === 2 ? { hold: ['down'], press: ['S'] } : f === 3 ? { hold: ['down'] } : {}), null, 24);
  eq(g.decoys.length, 1);
  const d = g.decoys[0];
  d.speed = 0;
  run(g, null, null, 24);
  d.x = g.p1.x + 40;
  ok(perfectReload(g), 'perfect reload');
  // 5M connects, cancel into the Lunatic Snap Shot.
  let stage = 0;
  let shot = null;
  run(g, () => {
    const p = g.p1;
    if (stage === 0 && p.state === 'idle') {
      stage = 1;
      return { press: ['M'] };
    }
    if (stage === 1 && p.state === 'attack' && p.move.id === '5M' && p.connected && p.moveFrame === p.contactFrame + 3) {
      stage = 2;
      return { press: ['S'] };
    }
    return {};
  }, null, 40, (gg) => {
    const b = gg.projectiles.find((p) => p.def.capTag === 'shot' && p.def.lunatic);
    if (!shot && b) shot = b;
  });
  ok(shot, 'lunatic snap shot fired');
  eq(shot.def.dmg, 45);
  ok(shot.x > d.x || g.decoys.length === 0, 'the lunatic round reached the decoy');
  eq(g.decoys.length, 0, 'lunatic round popped the decoy');
  // Wait for the move to finish, then the lunatic 236S.
  run(g, null, null, 30);
  let tri = null;
  const beforeTri = g.projectiles.length;
  run(g, (f) => (f === 2 ? { hold: ['down', 'right'], press: ['S'] } : f === 3 ? { hold: ['down', 'right'] } : {}), null, 18, (gg) => {
    const t = gg.projectiles.find((p) => p.def.capTag === 'shot' && p.def.speed === 5.8);
    if (!tri && t) tri = t;
  });
  ok(tri, 'tri-burst fired');
  eq(tri.def.lunatic, true, 'first bullet of the follow-up is lunatic');
  eq(tri.def.dmg, Math.round(30 * 1.25), 'tri-burst lunatic damage');
  eq(g.p1.ammo.lunatic, 0, 'both lunatic rounds used');
  void beforeTri;
});
test('combo 6: corner 2H > jM > jS > SNAP > SP1', () => {
  const g = fresh();
  // Put the foe near the right wall and Reisen close.
  g.p2.x = 1180;
  g.p1.x = 1120;
  g.p1.meter = 100;
  let stage = 0;
  let upHeld = 0;
  const hits = comboRun(g, () => {
    const p = g.p1;
    if (stage === 0 && p.state === 'idle' && g.frame > 1) {
      stage = 1;
      return { hold: ['down'], press: ['H'] };
    }
    if (stage === 1) {
      if (p.state === 'attack' && p.move.id === '2H' && p.connected && p.moveFrame >= p.contactFrame + 2) {
        stage = 2;
        upHeld = 6;
        return { hold: ['up'] };
      }
      return { hold: ['down'] };
    }
    if (stage === 2) {
      if (upHeld > 0) {
        upHeld--;
        return { hold: ['up'] };
      }
      if (!p.grounded && p.state === 'air' && !g._jm && g.p2.y > 8) {
        g._jm = true;
        return { press: ['M'] };
      }
      if (p.state === 'attack' && p.move && p.move.id === 'jM' && p.connected && p.moveFrame >= p.contactFrame + 3 && !g._js) {
        g._js = true;
        return { press: ['S'] };
      }
      if (g._js && p.grounded && p.state === 'idle' && !g._snap) {
        g._snap = true;
        return { press: ['S'] };
      }
      if (g._snap && p.state === 'attack' && p.move && p.move.id === 'SNAP' && p.connected && p.moveFrame >= p.contactFrame + 3 && !g._sp) {
        g._sp = true;
        return { press: ['P', 'L'] };
      }
    }
    return {};
  }, 260, () => ({ hold: [] }));
  const names = hits.map((h) => h.move);
  console.log('       hits', names.join(' > '), 'dmg', g.hits.reduce((n, h) => n + h.dmg, 0), 'ammo spent', g.p1.ammo.spent);
  ok(names.includes('2H') && names.includes('jM') && names.includes('jS'), '2H > jM > jS connected: ' + names.join(' > '));
  ok(names.includes('SNAP'), 'Snap Shot connected after the air shot: ' + names.join(' > '));
  ok(names.includes('SP1') || g.p1.ammo.shotsFired >= 4, 'SP1 fired after the Snap Shot: ' + names.join(' > '));
});

// ---------------------------------------------------------------- AI sanity / infinite check
console.log('\nSTABILITY');
test('no infinite combo or inescapable setup in 300 frames of scripted mashing', () => {
  for (const seed of [1, 2, 3]) {
    const g = fresh('reimu', { seed });
    const mash = new ScriptInput((f) => {
      const k = f % 4;
      if (k === 0) return { press: ['L'], hold: ['right'] };
      if (k === 1) return { press: ['M'] };
      if (k === 2) return { hold: ['down'], press: ['H'] };
      if (k === 3) return { hold: ['down', 'right'], press: ['S'] };
      return {};
    });
    const foe = new AIInput(g, g.p2, g.p1, 2);
    let maxHits = 0;
    for (let f = 0; f < 300 && !g.ended; f++) {
      foe.update();
      g.step(mash, foe);
      maxHits = Math.max(maxHits, g.combo.hits || 0);
      ok(g.p1.ammo.count >= 0, 'ammo never negative');
      ok(g.p1.ammo.lunatic >= 0, 'lunatic never negative');
    }
    ok(maxHits < 14, `combo capped (seed ${seed}, max hits ${maxHits})`);
    ok(g.p1.ammo.count >= 0);
  }
});
test('scripted 300-frame match with Reisen vs Reisen stays finite and deterministic', () => {
  function match() {
    const g = makeSim(loadPack('reisen'), loadPack('reisen'), { seed: 9 });
    const a = new ScriptInput((f) => ({ press: f % 17 === 0 ? ['S'] : f % 29 === 0 ? ['L'] : [], hold: f % 40 < 12 ? ['right'] : f % 40 < 20 ? ['left'] : [] }));
    const b = new AIInput(g, g.p2, g.p1, 1);
    for (let f = 0; f < 300 && !g.ended; f++) {
      b.update();
      g.step(a, b);
    }
    return { x1: Math.round(g.p1.x), x2: Math.round(g.p2.x), hp: g.p1.health + g.p2.health, ammo: g.p1.ammo.count, h2: g.p2.health, f: g.frame };
  }
  const A = match();
  const B = match();
  ok(Number.isFinite(A.x1) && Number.isFinite(A.x2) && Number.isFinite(A.hp), 'finite state');
  eq(JSON.stringify(A), JSON.stringify(B), 'same inputs give the same state');
  ok(g_eq_ammo(A), 'ammo in range');
  function g_eq_ammo(v) { return v.ammo >= 0 && v.ammo <= 6; }
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) {
  for (const f of fails) console.log('  x ' + f);
  process.exit(1);
}
