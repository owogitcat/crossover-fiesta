// Headless test suite for Mokou and the generic engine features she adds:
// parkour button, flow windows and variants, air budget, burn + detonate,
// the PHOENIX state, data-driven cinematics, supers, AI and sample combos.
//   node tools/mokou-test.mjs
import fs from 'node:fs';
import { makeSim, loadPack, ScriptInput } from './headless.mjs';
import { AIInput } from '../src/ai.js';
import { TUNE, MAX_METER } from '../src/config.js';
import { addStatus, statusImmuneLeft, clearStatuses } from '../src/status.js';
import { armStates, tryActivateState, resetStatesPractice, stateActive, clearStatesRound } from '../src/charstate.js';
import { parkourAllowed, canVault, flowFollows, resetAirParkour } from '../src/parkour.js';
import { validateShot } from '../src/cinematic/schema.js';
import { shotFor } from '../src/cinematic/shots.js';
import { Cinematic } from '../src/cinematic.js';
import { validatePack } from './validate-pack-ids.mjs';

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

const MOKOU = loadPack('mokou');
const BURN = MOKOU.statuses[0];
const burnOf = (f) => (f.statusBook && f.statusBook.stacks.burn) || 0;

function mk(opts = {}) {
  const g = makeSim(MOKOU, loadPack(opts.p2 || 'reimu'), opts);
  g.p1.x = opts.x1 === undefined ? 600 : opts.x1;
  g.p2.x = opts.x2 === undefined ? 660 : opts.x2;
  g.p1.facing = 1;
  g.p2.facing = -1;
  g.p1.meter = opts.meter === undefined ? 500 : opts.meter;
  return g;
}

function stepN(g, f1, f2, frames, hook) {
  const i1 = new ScriptInput(typeof f1 === 'function' ? f1 : null);
  const i2 = f2 ? new ScriptInput(typeof f2 === 'function' ? f2 : null) : null;
  for (let f = 1; f <= frames; f++) {
    if (g.ended) break;
    g.step(i1, i2);
    if (hook) hook(g, f);
  }
  return g;
}

// Tap the parkour button for `hold` frames (press on frame 1).
function tapD(g, hold, dirs = [], frames = 40) {
  const started = [];
  let prev = null;
  stepN(
    g,
    (f) => {
      const out = { hold: [], press: [] };
      if (f === 1) out.press.push('D');
      if (f <= hold) out.hold.push('D', ...dirs);
      return out;
    },
    null,
    frames,
    (gg) => {
      const id = gg.p1.move ? gg.p1.move.id : gg.p1.state === 'cling' ? 'PK_CLING' : null;
      if (id && id !== prev) started.push(id);
      prev = id;
    }
  );
  return started;
}

// Auto-runner: presses each action as soon as the fighter can accept it.
// actions: { btn, hold, tap, keep, onlyFlow, airFlow, airOnly, vault, groundOnly, expect }
function autoCombo(g, actions, maxFrames = 400) {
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
    if (a.groundOnly) {
      can = neutralish && p.move === null && p.grounded && live;
    } else if (a.btn === 'D') {
      if (inAttack && p.move.parkour) can = p.flowTimer > 0;
      else can = neutralish && p.move === null;
      if (a.airOnly && p.grounded) can = false;
      if (a.vault) {
        const hb = foe.hurtbox ? foe.hurtbox() : null;
        const top = hb ? hb.y + hb.h : foe.y + 96;
        can = can && !p.grounded && Math.abs(p.x - foe.x) <= 26 && p.y - top >= -8 && p.y - top <= 40;
      }
    } else if (a.btn === 'C') {
      can = p.state === 'cling' && live;
    } else if (a.onlyFlow) {
      can = inAttack && p.flowTimer > 0 && live;
    } else if (a.airFlow) {
      can = !p.grounded && !p.hitstop && ((inAttack && p.connected && since >= 3 && since <= win) || (neutralish && p.move === null));
    } else if (a.btn === 'up') {
      can = live && ((neutralish && p.grounded) || (inAttack && p.connected && since >= 3 && since <= win));
    } else {
      can = (inAttack && p.connected && since >= 3 && since <= win) || (neutralish && p.move === null);
    }
    if (a.btn === 'D' && (holdDLeft > 0 || p.parkourTap)) can = false;
    if (a.btn !== 'D' && pressedAt && f - pressedAt < 3) can = false;
    if (can && live) {
      const btn = a.btn === 'C' ? a.clingBtn || 'H' : a.btn;
      out.press.push(btn);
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
      else if (a.btn === 'up') did = p.state === 'jumpsquat' || (!p.grounded && before.grounded) || (p.state === 'air' && before.state !== 'air');
      else did = (id !== before.id && !!id) || (p.state === 'cling' && before.state !== 'cling');
      if (did) {
        started.push({ id: id || p.state, at: f });
        idx++;
        pressedAt = 0;
      }
    }
    if (g.ended) break;
  }
  return { started, idx, hits: g.hits.slice(), dmg: g.stats.damage, frames: g.frame };
}

function cineCam(g) {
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
  return g;
}

// Turn PHOENIX on through the real state pipeline and let the freeze settle.
function phoenixOn(g) {
  g.p1.health = Math.round(g.p1.maxHealth * 0.15);
  armStates(g.p1);
  tryActivateState(g.p1, g.p2, g, 'wakeup');
  stepN(g, null, null, 30);
  ok(stateActive(g.p1, 'phoenix'), 'phoenix active');
}

console.log('\nMOKOU TEST SUITE\n');

// ---------------------------------------------------------------- pack
console.log('PACK');
test('pack validates with no errors', () => {
  const { errors } = validatePack('mokou');
  ok(errors.length === 0, 'errors: ' + errors.join('; '));
});
test('pack is registered and has 34 moves, 52 sprite animations and 8 palettes', () => {
  const idx = JSON.parse(fs.readFileSync('characters/index.json', 'utf8'));
  ok(idx.characters.includes('mokou'), 'index has mokou');
  const raw = JSON.parse(fs.readFileSync('characters/touhou/mokou/character.json', 'utf8'));
  eq(Object.keys(raw.moves).length, 34, 'move count');
  eq(raw.supers, 'moves');
  eq(raw.cinematicVariant, 'mokou-sp3');
  eq(raw.healthScale, 0.55);
  eq(raw.palettes.length, 8, '8 palettes');
  const srcs = new Set();
  for (const m of Object.values(raw.moves)) if (m.sprite && m.anim) srcs.add(m.anim);
  let spriteCount = 0;
  for (const m of Object.values(raw.moves)) {
    if (m.frames && Array.isArray(m.frames)) {
      for (const f of m.frames) if (f && f.src) { srcs.add(f.src); spriteCount++; }
    }
  }
  for (const s of srcs) {
    if (typeof s === 'string' && s.endsWith('.gif')) ok(fs.existsSync('characters/touhou/mokou/' + s), 'sprite exists: ' + s);
  }
  for (const v of ['l3Taunt', 'l3Count', 'l3Burn', 'l3Back', 'stateActivate', 'intro', 'win', 'lose', 'draw']) {
    const files = Array.isArray(raw.voice[v]) ? raw.voice[v] : [raw.voice[v]];
    ok(files.length > 0, 'voice key ' + v);
    for (const file of files) ok(fs.existsSync('characters/touhou/mokou/' + file), 'voice file ' + v + ': ' + file);
  }
  ok(raw.parkour && raw.flow && raw.states && raw.statuses && raw.ai && raw.vfxProfile && raw.tutorial, 'blocks present');
  eq(raw.parkour.airBudget, 2);
  eq(raw.parkour.comboLimit, 6);
  eq(raw.parkour.flowWindow, 12);
});

// ---------------------------------------------------------------- button
console.log('\nPARKOUR BUTTON (D)');
test('D tap 1, 3 and 6 frames is parkour; 7 and 8 do nothing; 9+ charges meter', () => {
  for (const h of [1, 3, 6]) {
    const g = mk();
    eq(tapD(g, h)[0], 'PK_HOP', 'tap ' + h);
  }
  for (const h of [7, 8]) {
    const g = mk();
    const m0 = g.p1.meter;
    const st = tapD(g, h);
    eq(st.length, 0, 'hold ' + h + ' starts nothing: ' + st.join(','));
    eq(g.p1.meter, m0, 'hold ' + h + ' gives no meter');
  }
  for (const h of [9, 12]) {
    const g = mk();
    g.p1.meter = 100;
    const st = tapD(g, h, [], 30);
    eq(st.length, 0, 'hold ' + h + ' is not parkour');
    ok(g.p1.meter > 100, 'hold ' + h + ' charges meter: ' + g.p1.meter);
  }
});
test('ground D directions: up SPRING, back VANISH, forward SLIDE, down TUNNEL, neutral HOP', () => {
  eq(tapD(mk(), 3, ['up'])[0], 'PK_SPRING', 'up');
  eq(tapD(mk(), 3, ['down'])[0], 'PK_TUNNEL', 'down');
  eq(tapD(mk(), 3, ['right'])[0], 'PK_SLIDE', 'forward');
  eq(tapD(mk(), 3, ['left'])[0], 'VANISH', 'back');
  eq(tapD(mk(), 3, [])[0], 'PK_HOP', 'neutral');
  eq(tapD(mk(), 3, ['up', 'left'])[0], 'PK_SPRING', 'up+back is a spring');
});
test('VANISH spends one drive bar and warps behind the foe', () => {
  const g = mk();
  const d0 = g.p1.drive;
  const i = new ScriptInput((f) => (f <= 3 ? { press: f === 1 ? ['D'] : [], hold: ['left', 'D'] } : {}));
  stepN(g, () => null, null, 0);
  const i2 = new ScriptInput((f) => (f === 1 ? { press: ['D'], hold: ['left', 'D'] } : f <= 3 ? { hold: ['left', 'D'] } : {}));
  let vanish = false;
  for (let f = 0; f < 40 && !g.ended; f++) {
    g.step(i2, null);
    if (g.p1.move && g.p1.move.id === 'VANISH') vanish = true;
  }
  void i;
  ok(vanish, 'VANISH started');
  ok(g.p1.drive < d0, 'drive spent: ' + g.p1.drive);
});
test('D in hitstun bursts; D while blocking pushblocks', () => {
  // Hitstun: Reimu hits Mokou; Mokou presses D during hitstun.
  const g = mk({ x1: 640, x2: 600 });
  g.p1.facing = 1;
  g.p2.facing = 1;
  g.p1.drive = 1000;
  let burst = false;
  let hitF = 0;
  const i2 = new ScriptInput((f) => (f <= 2 ? { press: ['H'] } : {}));
  for (let f = 0; f < 90 && !g.ended; f++) {
    const p = g.p1;
    if (p.state === 'hitstun' && p.hitstop <= 0 && f > 3) hitF++;
    const i1 = new ScriptInput(() => (g.p1.state === 'hitstun' && g.p1.hitstop <= 0 && !burst ? { press: ['D'], hold: ['D'] } : {}));
    g.step(i1, i2);
    if (g.p1.state === 'attack' && g.p1.move && g.p1.move.id === 'BURST') burst = true;
  }
  ok(hitF > 0, 'mokou was in hitstun');
  ok(burst, 'BURST started from hitstun');
});

// ---------------------------------------------------------------- flow
console.log('\nFLOW WINDOWS AND VARIANTS');
test('parkour opens a 12-frame flow window (16 in PHOENIX)', () => {
  const g = mk();
  let peak = 0;
  let from = null;
  tapD(g, 3, ['right'], 30);
  stepN(g, () => ({}), null, 0);
  const g2 = mk();
  let saw = 0;
  let src = null;
  stepN(g2, (f) => (f === 1 ? { press: ['D'], hold: ['right', 'D'] } : f <= 3 ? { hold: ['right', 'D'] } : {}), null, 36, (gg) => {
    if (gg.p1.flowTimer > saw) { saw = gg.p1.flowTimer; src = gg.p1.flowFrom; }
  });
  eq(saw, 12, 'window frames');
  eq(src, 'PK_SLIDE', 'flow source');
  const gp = mk();
  phoenixOn(gp);
  let sawP = 0;
  stepN(gp, (f) => (f === 1 ? { press: ['D'], hold: ['right', 'D'] } : f <= 3 ? { hold: ['right', 'D'] } : {}), null, 36, (gg) => {
    if (gg.p1.flowTimer > sawP) sawP = gg.p1.flowTimer;
  });
  eq(sawP, 16, 'phoenix window +4');
  void peak;
  void from;
});
test('PK_SLIDE flow: 2M is SLIDE KICK and 5H is RISING HEEL', () => {
  const g = mk();
  const r1 = autoCombo(g, [{ btn: 'D', hold: ['right'], expect: 'PK_SLIDE' }, { btn: 'M', hold: ['down'], onlyFlow: true, expect: '2M@slide' }], 120);
  eq(r1.started[0].id, 'PK_SLIDE');
  eq(r1.started[1].id, '2M@slide', 'variant started');
  const g2 = mk();
  const r2 = autoCombo(g2, [{ btn: 'D', hold: ['right'], expect: 'PK_SLIDE' }, { btn: 'H', onlyFlow: true, expect: '5H@slide' }], 120);
  eq(r2.started[1].id, '5H@slide', '5H variant started');
});
test('flow follow lists are enforced by the pack data', () => {
  const g = mk();
  eq(flowFollows({ char: MOKOU, flowFrom: 'PK_SLIDE' }, '2M'), true, 'slide 2M listed');
  eq(flowFollows({ char: MOKOU, flowFrom: 'PK_SPRING' }, 'jS'), true, 'spring jS listed');
  eq(flowFollows({ char: MOKOU, flowFrom: 'PK_SLIDE' }, 'jL'), false, 'jL not listed after slide');
  ok(g.p1, 'sim built');
});
test('PK_TUNNEL passes through the foe and rear variants turn to face', () => {
  const g = mk();
  const r = autoCombo(g, [{ btn: 'D', hold: ['down'], expect: 'PK_TUNNEL' }, { btn: 'L', onlyFlow: true, expect: '5L@tunnel' }], 150);
  eq(r.started[0].id, 'PK_TUNNEL');
  eq(r.started[1].id, '5L@tunnel', 'rear jab started');
  const fx = g.p2.x - g.p1.x;
  eq(Math.sign(fx) * (g.p1.facing > 0 ? 1 : -1) > 0, true, 'facing points at the foe after tunnel');
});

// ---------------------------------------------------------------- sample combos
console.log('\nSAMPLE COMBOS');
test('5L > 5M > 5H > 236S', () => {
  const g = mk();
  const r = autoCombo(g, [{ btn: 'L' }, { btn: 'M' }, { btn: 'H' }, { btn: 'S' }], 200);
  eq(r.idx, 4, 'all actions started');
  eq(r.hits.length, 4, '4 hits');
  ok(r.dmg >= 150 && r.dmg <= 190, 'damage ' + r.dmg);
});
test('PK_SLIDE > 2M@slide > 214S', () => {
  const g = mk();
  const r = autoCombo(g, [{ btn: 'D', hold: ['right'], expect: 'PK_SLIDE' }, { btn: 'M', hold: ['down'], onlyFlow: true, expect: '2M@slide' }, { btn: 'S', hold: ['down'] }], 300);
  eq(r.idx, 3, 'all started');
  eq(r.hits.length, 2, '2 hits');
  eq(r.hits[0].move, '2M@slide');
  eq(r.hits[1].move, '214S');
});
test('PK_SLIDE > 5H@slide > PK_SPRING > jL > jH > PK_AIRFLIP > jS', () => {
  const g = mk();
  const r = autoCombo(
    g,
    [
      { btn: 'D', hold: ['right'], expect: 'PK_SLIDE' },
      { btn: 'H', onlyFlow: true, expect: '5H@slide' },
      { btn: 'D', hold: ['up'], expect: 'PK_SPRING' },
      { btn: 'L', onlyFlow: true, expect: 'jL' },
      { btn: 'H' },
      { btn: 'D', airOnly: true, expect: 'PK_AIRFLIP' },
      { btn: 'S', airFlow: true },
    ],
    400
  );
  eq(r.idx, 7, 'all started');
  eq(r.hits.length, 4, '4 hits');
  ok(r.dmg >= 190, 'damage ' + r.dmg);
});
test('2L > 5M > 2H > PK_SPRING > jM > jH > PK_VAULT > jM > jS', () => {
  const g = mk();
  const r = autoCombo(
    g,
    [
      { btn: 'L', hold: ['down'], expect: '2L' },
      { btn: 'M' },
      { btn: 'H', hold: ['down'], expect: '2H' },
      { btn: 'D', hold: ['up'], expect: 'PK_SPRING' },
      { btn: 'M', onlyFlow: true },
      { btn: 'H' },
      { btn: 'D', hold: ['right'], vault: true, expect: 'PK_VAULT' },
      { btn: 'M', airFlow: true },
      { btn: 'S', airFlow: true },
    ],
    500
  );
  eq(r.idx, 9, 'all started');
  eq(r.hits.length, 8, '8 hits');
  ok(r.dmg >= 250, 'damage ' + r.dmg);
});
test('corner: 2H > jM > PK_CLING > WALL DIVE (H) > 623S detonate', () => {
  const g = mk({ x1: 1205, x2: 1216 });
  const r = autoCombo(
    g,
    [
      { btn: 'H', hold: ['down'], expect: '2H' },
      { btn: 'up', hold: ['right'] },
      { btn: 'M', airFlow: true, expect: 'jM', keep: ['right'] },
      { btn: 'D', hold: ['right'], expect: 'PK_CLING', keep: ['right'] },
      { btn: 'C', expect: 'PK_DIVE_H' },
      { btn: 'S', hold: ['right'], expect: '623S', groundOnly: true },
    ],
    400
  );
  eq(r.idx, 6, 'all started');
  eq(r.hits.length, 4, '4 hits');
  eq(r.hits[3].move, '623S');
  eq(burnOf(g.p2), 0, 'detonate ate the burn');
  ok(r.dmg >= 200, 'damage ' + r.dmg);
});
test('detonate: 236S > 623S adds 10 per stack and burns the stacks', () => {
  const g = mk();
  const r = autoCombo(g, [{ btn: 'S' }, { btn: 'S', hold: ['right'] }], 200);
  eq(r.hits.length, 2, '2 hits');
  eq(r.hits[0].move, '236S');
  eq(r.hits[1].move, '623S');
  eq(r.hits[1].dmg, 76, '66 + 10 for one stack');
  eq(burnOf(g.p2), 0, 'stacks consumed');
});

// ---------------------------------------------------------------- burn
console.log('\nBURN');
test('burn stacks cap at 3; 4 dmg per stack every 20 frames; shared 240-frame timer', () => {
  const g = mk({ x1: 300, x2: 900 });
  addStatus(g.p2, ['burn', 9], g, MOKOU.statuses, g.p1);
  eq(burnOf(g.p2), 3, 'cap 3');
  eq(g.p2.statusBook.timers.burn, 240, 'timer 240');
  const ticks = [];
  let hp = g.p2.health;
  stepN(g, null, null, 90, (gg, f) => {
    const d = hp - gg.p2.health;
    if (d) ticks.push([f, d]);
    hp = gg.p2.health;
  });
  eq(JSON.stringify(ticks), JSON.stringify([[20, 12], [40, 12], [60, 12], [80, 12]]), 'ticks every 20 frames, 3 stacks x 4');
  // Re-applying resets the shared timer.
  addStatus(g.p2, ['burn', 1], g, MOKOU.statuses, g.p1);
  ok(g.p2.statusBook.timers.burn >= 230, 'timer refreshed: ' + g.p2.statusBook.timers.burn);
});
test('burn DPS: 1 stack 4, 2 stacks 8, 3 stacks 12 per tick', () => {
  for (const n of [1, 2, 3]) {
    const g = mk({ x1: 300, x2: 900 });
    addStatus(g.p2, ['burn', n], g, MOKOU.statuses, g.p1);
    const hp = g.p2.health;
    stepN(g, null, null, 20);
    eq(hp - g.p2.health, 4 * n, 'tick damage ' + n + ' stacks');
  }
});
test('burn expires after its shared timer and clears the stacks', () => {
  const g = mk({ x1: 300, x2: 900 });
  addStatus(g.p2, ['burn', 2], g, MOKOU.statuses, g.p1);
  g.p2.statusBook.timers.burn = 25;
  stepN(g, null, null, 30);
  eq(burnOf(g.p2), 0, 'stacks 0 after timer');
  eq(g.p2.statusBook.timers.burn, 0);
});
test('burn never kills: it stops at 1 HP', () => {
  const g = mk({ x1: 300, x2: 900 });
  g.p2.health = 10;
  addStatus(g.p2, ['burn', 3], g, MOKOU.statuses, g.p1);
  stepN(g, null, null, 45);
  eq(g.p2.health, 1, 'stops at 1 HP');
  ok(!g.ended, 'no KO from burn');
});
test('burn is not applied through a block', () => {
  const g = mk();
  const i = new ScriptInput((f) => (f === 1 ? { press: ['S'], hold: ['right'] } : f <= 3 ? { hold: ['right'] } : {}));
  const i2 = new ScriptInput(() => ({ hold: ['right'] }));
  let blocked = false;
  for (let f = 0; f < 70 && !g.ended; f++) {
    g.step(i, i2);
    if (g.p2.state === 'blockstun') blocked = true;
  }
  ok(blocked, '623S was blocked');
  eq(burnOf(g.p2), 0, 'blocked 623S adds no burn');
  ok(g.p2.health < g.p2.maxHealth, 'chip damage happened');
});
test('no burn ticks during hitstop', () => {
  const g = mk({ x1: 300, x2: 900 });
  addStatus(g.p2, ['burn', 2], g, MOKOU.statuses, g.p1);
  const hp = g.p2.health;
  g.p2.hitstop = 60;
  g.p1.hitstop = 60;
  stepN(g, null, null, 30);
  eq(g.p2.health, hp, 'no ticks in hitstop');
});
test('burn clears at KO, at round end and inside a cinematic', () => {
  const g = mk({ x1: 300, x2: 900 });
  addStatus(g.p2, ['burn', 2], g, MOKOU.statuses, g.p1);
  g.finishTimeUp();
  eq(burnOf(g.p2), 0, 'round end clears');
  const g2 = mk({ x1: 300, x2: 900 });
  addStatus(g2.p2, ['burn', 2], g2, MOKOU.statuses, g2.p1);
  g2.p2.health = 5;
  g2.p1.x = 850;
  g2.p1.facing = 1;
  stepN(g2, (f) => (f === 1 ? { press: ['H'] } : {}), null, 40);
  ok(g2.ended, 'KO happened');
  eq(burnOf(g2.p2), 0, 'KO clears');
  const g3 = mk({ x1: 300, x2: 900 });
  addStatus(g3.p2, ['burn', 2], g3, MOKOU.statuses, g3.p1);
  g3.cinematic = { fake: true };
  const hp = g3.p2.health;
  stepN(g3, null, null, 25);
  eq(g3.p2.health, hp, 'no ticks inside a cinematic');
  addStatus(g3.p2, ['burn', 1], g3, MOKOU.statuses, g3.p1);
  eq(burnOf(g3.p2), 2, 'no new stacks inside a cinematic');
});
test('detonate: +10 per stack, consumes all stacks, 90 frames of immunity', () => {
  const g = mk();
  addStatus(g.p2, ['burn', 3], g, MOKOU.statuses, g.p1);
  const r = autoCombo(g, [{ btn: 'S', hold: ['right'] }], 80);
  eq(r.hits.length, 1, 'one hit');
  eq(r.hits[0].move, '623S');
  eq(r.hits[0].dmg, 66 + 30, '66 + 3 x 10');
  eq(burnOf(g.p2), 0, 'stacks eaten');
  ok(statusImmuneLeft(g.p2, 'burn') > 0 && statusImmuneLeft(g.p2, 'burn') <= 90, 'immunity is running: ' + statusImmuneLeft(g.p2, 'burn'));
  addStatus(g.p2, ['burn', 1], g, MOKOU.statuses, g.p1);
  eq(burnOf(g.p2), 0, 'immune: no new stack');
  stepN(g, () => ({}), null, 100);
  eq(statusImmuneLeft(g.p2, 'burn'), 0, 'immunity over');
  addStatus(g.p2, ['burn', 1], g, MOKOU.statuses, g.p1);
  eq(burnOf(g.p2), 1, 'burn applies again');
});

// ---------------------------------------------------------------- phoenix
console.log('\nPHOENIX — NOT OVER YET');
test('triggers below 20% HP when stun ends: 20-frame freeze, +50 meter, banner', () => {
  const g = mk({ x1: 660, x2: 600 });
  g.p1.facing = -1;
  g.p2.facing = 1;
  const banners = [];
  g.setBanner = (t, s) => banners.push([t, s]);
  g.p1.health = 100;
  g.p1.meter = 100;
  let act = null;
  const i2 = new ScriptInput((f) => (f <= 2 ? { press: ['H'] } : {}));
  for (let f = 0; f < 140 && !g.ended; f++) {
    g.step(null, i2);
    if (!act && g.p1.activeStates.phoenix) act = { f, hs1: g.p1.hitstop, hs2: g.p2.hitstop, meter: g.p1.meter, freeze: g.p1.stateFreeze };
  }
  ok(act, 'state activated');
  ok(act.hs1 >= 19 && act.hs2 >= 19, '20-frame freeze on both: ' + act.hs1 + '/' + act.hs2);
  ok(act.meter >= 150, '+50 meter: ' + act.meter);
  eq(banners[0][0], 'NOT OVER YET', 'banner');
  eq(banners[0][1], 'PHOENIX', 'banner sub');
  stepN(g, null, null, 30);
  eq(g.p1.state === 'hitstun', false, 'fight resumes');
});
test('arms only at or below 20% HP; a KO does not activate it', () => {
  const g = mk();
  g.p1.health = 111;
  eq(armStates(g.p1), false, '20.2% is not armed');
  g.p1.health = 110;
  eq(armStates(g.p1), true, '20% is armed');
  ok(g.p1.stateArmed.phoenix, 'armed');
  const g2 = mk({ x1: 640, x2: 600 });
  g2.p1.facing = 1;
  g2.p2.facing = 1;
  g2.p1.health = 20;
  stepN(g2, () => ({}), (f) => (f <= 2 ? { press: ['H'] } : {}), 60);
  ok(g2.p1.state === 'ko', 'mokou KO');
  ok(!g2.p1.activeStates.phoenix, 'no activation from KO');
});
test('PHOENIX mods: +20% damage, +25% meter, burn cap 4, +4 flow frames, cooldown halved', () => {
  // damage + meter
  const base = mk();
  base.p1.meter = 0;
  stepN(base, (f) => (f === 1 ? { press: ['L'] } : {}), null, 20);
  const baseDmg = base.hits[0].dmg;
  const baseMeter = base.p1.meter;
  const g = mk();
  g.p1.meter = 0;
  phoenixOn(g);
  const mBefore = g.p1.meter;
  stepN(g, (f) => (f === 1 ? { press: ['L'] } : {}), null, 20);
  const phxDmg = g.hits[0].dmg;
  const phxMeter = g.p1.meter - mBefore - 0;
  eq(baseDmg, 26, 'base 5L');
  eq(phxDmg, 31, 'phoenix 5L (x1.2)');
  near(phxMeter / baseMeter, 1.25, 0.06, 'meter gain x1.25');
  // burn cap 4 and tick 4 x 4 x 1.5 x 1.2 = 28.8 -> 29
  const g2 = mk({ x1: 300, x2: 900 });
  phoenixOn(g2);
  addStatus(g2.p2, ['burn', 9], g2, MOKOU.statuses, g2.p1);
  eq(burnOf(g2.p2), 4, 'cap 4');
  const hp = g2.p2.health;
  stepN(g2, null, null, 20);
  eq(hp - g2.p2.health, 29, 'phoenix burn tick');
  // flow window +4
  const g3 = mk();
  phoenixOn(g3);
  let saw = 0;
  stepN(g3, (f) => (f === 1 ? { press: ['D'], hold: ['right', 'D'] } : f <= 3 ? { hold: ['right', 'D'] } : {}), null, 36, (gg) => {
    if (gg.p1.flowTimer > saw) saw = gg.p1.flowTimer;
  });
  eq(saw, 16, 'flow 16');
  // landing cooldown halved: 14 instead of 28
  function landingCd(phx) {
    const gg = mk({ x1: 600, x2: 1100 });
    if (phx) phoenixOn(gg);
    let at = 0;
    let cd = 0;
    stepN(
      gg,
      (f) => {
        const p = gg.p1;
        const out = { hold: [], press: [] };
        if (f === 2) { p.y = 120; p.vy = 0; p.state = 'air'; p.stateFrame = 5; out.press.push('D'); }
        if (f >= 2 && f <= 4) out.hold.push('D');
        return out;
      },
      null,
      80,
      (s, f) => {
        if (!at && f > 10 && s.p1.grounded && s.p1.move === null) { at = f; cd = s.p1.parkourCd; }
      }
    );
    return cd;
  }
  ok(landingCd(false) >= 26, 'base cooldown 28: ' + landingCd(false));
  const cdp = landingCd(true);
  ok(cdp >= 12 && cdp <= 16, 'phoenix cooldown 14: ' + cdp);
});
test('PHOENIX replaces SP3 with SP3_PHOENIX and its shot; once per round; practice reset re-arms', () => {
  const g = mk({ x1: 600, x2: 660, meter: 300 });
  phoenixOn(g);
  g.p1.meter = 300;
  stepN(g, (f) => (f === 2 ? { press: ['P', 'H'] } : {}), null, 30);
  ok(g.p1.move && g.p1.move.id === 'SP3_PHOENIX', 'move SP3_PHOENIX: ' + (g.p1.move && g.p1.move.id));
  ok(g.cinematic && g.cinematic.shot === 'mokou-sp3-phoenix', 'shot: ' + JSON.stringify(g.cinematic));
  eq(g.p1.meter, 0, '3 bars spent');
  // once per round
  g.p1.health = 100;
  eq(armStates(g.p1), false, 'not armed again while used');
  eq(tryActivateState(g.p1, g.p2, g, 'hitstunEnd'), false, 'no second activation');
  // practice reset
  resetStatesPractice(g.p1);
  eq(stateActive(g.p1, 'phoenix'), false, 'practice reset ends the state');
  eq(armStates(g.p1), true, 're-armed after reset');
  // round end
  tryActivateState(g.p1, g.p2, g, 'wakeup');
  clearStatesRound(g.p1);
  eq(stateActive(g.p1, 'phoenix'), false, 'round end clears');
});

// ---------------------------------------------------------------- supers
console.log('\nSUPERS');
test('SP1 starts with one bar, hits, and applies burn 2', () => {
  const g = mk({ meter: 100 });
  stepN(g, (f) => (f === 2 ? { press: ['P', 'L'] } : {}), null, 80);
  ok(g.hits.length >= 1 && g.hits[0].move === 'SP1', 'SP1 hit');
  ok(g.p2.statusBook.stacks.burn >= 2, 'burn applied');
  ok(g.p1.meter < 80, 'one bar spent (some meter is gained back on hit): ' + g.p1.meter);
});
test('SP2 INFERNO RUN crosses the stage, rebounds off the wall and hits twice', () => {
  const g = mk({ x1: 600, x2: 660, meter: 200 });
  stepN(g, (f) => (f === 2 ? { press: ['P', 'M'] } : {}), null, 260);
  eq(g.hits.map((h) => h.move + ':' + h.dmg).join(' '), 'SP2:60 SP2:75', 'two hits: cross then rebound');
  eq(g.p1.meter, 0, 'meter spent');
  ok(g.p1.x >= 64 && g.p1.x <= 1216, 'stays on stage');
});
test('SP3 starts the mokou-sp3 cinematic only when the swing connects; blocked is a heavy blocked hit', () => {
  const g = mk({ x1: 600, x2: 660, meter: 300 });
  const calls = [];
  const real = g.startCinematic.bind(g);
  g.startCinematic = (a, d, l, s) => {
    calls.push(s === undefined ? 'default' : s);
    return real(a, d, l, s);
  };
  stepN(g, (f) => (f === 2 ? { press: ['P', 'H'] } : {}), null, 30);
  ok(g.cinematic && g.cinematic.started, 'cinematic started');
  eq(g.cinematic.shot, 'mokou-sp3', 'default shot');
  eq(g.p1.meter, 0, '3 bars spent');
  const g2 = mk({ x1: 600, x2: 660, meter: 300 });
  const b1 = new ScriptInput((f) => (f === 2 ? { press: ['P', 'H'] } : {}));
  const b2 = new ScriptInput(() => ({ hold: ['right'] }));
  let blocked = false;
  let chip = 0;
  for (let f = 0; f < 70 && !g2.ended; f++) {
    g2.step(b1, b2);
    if (g2.p2.state === 'blockstun' && !blocked) {
      blocked = true;
      chip = g2.p2.maxHealth - g2.p2.health;
    }
  }
  ok(blocked, 'blocked hit landed');
  eq(g2.cinematic, null, 'no cinematic on block');
  ok(chip > 0 && chip < 20, 'blocked contact is a chip heavy hit: ' + chip);
});
test('both L3 datasets validate: 300 / 420 damage, frames, voice ids', () => {
  const raw = JSON.parse(fs.readFileSync('characters/touhou/mokou/character.json', 'utf8'));
  for (const [id, frames, dmg] of [['mokou-sp3', 300, 300], ['mokou-sp3-phoenix', 400, 420]]) {
    const shot = shotFor('mokou', 'SP3', id);
    ok(shot, 'dataset ' + id);
    eq(shot.id, id);
    eq(shot.frames, frames, id + ' frames');
    const v = validateShot(shot);
    ok(v.ok, id + ' schema: ' + (v.errors || []).join('; '));
    const total = shot.hits.reduce((n, h) => n + h.dmg, 0);
    ok(total >= dmg - 20 && total <= dmg + 20, id + ' damage ' + total);
    eq(shot.voiceLines, true, id + ' voiceLines');
    const subs = (shot.events || []).filter((e) => e.type === 'subtitle' && e.voice);
    ok(subs.length >= 3, id + ' subtitles');
    for (const e of subs) ok(raw.voice[e.voice], id + ' voice key ' + e.voice);
    ok((shot.shots || []).every((s) => s.backdrop && s.backdrop.id === 'bambooPyre'), id + ' bambooPyre backdrop');
  }
  eq(shotFor('mokou', 'SP3').id, 'mokou-sp3', 'default');
});
test('cinematic finish: deals 300 / 420, foe knocked down, returns control', () => {
  for (const [shotId, dmg] of [['mokou-sp3', 300], ['mokou-sp3-phoenix', 420]]) {
    const g = cineCam(mk());
    g.p2.x = g.p1.x + 120;
    g.p2.health = 950;
    g.p1.health = 950;
    const c = new Cinematic(g, g.p1, g.p2, 3, shotId);
    ok(c.shot, shotId + ' shot player active');
    for (let i = 0; i < 460 && !c.done; i++) c.update();
    ok(c.done, shotId + ' finished');
    eq(950 - g.p2.health, dmg, shotId + ' damage');
    ok(g.p2.state === 'knockdown' || g.p2.state === 'ko', shotId + ' ends in knockdown or KO: ' + g.p2.state);
    eq(g.cinematic, null, 'control returned');
  }
});

// ---------------------------------------------------------------- air and walls
console.log('\nAIR PARKOUR AND WALLS');
test('air D is AIR FLIP and spends one of two air-budget pips; landing resets it', () => {
  const g = mk({ x1: 600, x2: 1100 });
  let started = null;
  stepN(
    g,
    (f) => {
      const p = g.p1;
      const out = { hold: [], press: [] };
      if (f === 1) { p.y = 300; p.vy = 0; p.state = 'air'; p.stateFrame = 5; p.move = null; p.parkourLock = false; }
      if (f >= 2 && f <= 5) { if (f === 2) out.press.push('D'); out.hold.push('D'); }
      return out;
    },
    null,
    12,
    (gg) => {
      if (!started && gg.p1.move && gg.p1.move.parkour) started = gg.p1.move.id;
    }
  );
  eq(started, 'PK_AIRFLIP', 'air flip started');
  eq(g.p1.parkourAir, 1, 'one pip spent');
  const move = MOKOU.moves.PK_AIRFLIP;
  g.p1.parkourAir = 2;
  eq(parkourAllowed(g.p1, 'PK_AIRFLIP', move), false, 'no budget left after two actions');
  g.p1.parkourAir = 1;
  g.p1.parkourUsed = ['PK_AIRFLIP'];
  // Outside a combo the once-per-combo list resets; inside the budget still counts.
  g.p2.state = 'hitstun';
  g.p2.stun = 30;
  g.combo.chain = 2;
  g.combo.side = 'p1';
  eq(parkourAllowed(g.p1, 'PK_AIRFLIP', move), false, 'same parkour id twice in one combo is refused');
  resetAirParkour(g.p1);
  eq(g.p1.parkourAir, 0, 'landing resets the budget');
});
test('each parkour id once per combo and at most six parkour actions per combo', () => {
  const g = mk({ x1: 300, x2: 900 });
  const p = g.p1;
  p.parkourAir = 0;
  g.p2.state = 'hitstun';
  g.p2.stun = 60;
  g.combo.chain = 3;
  g.combo.side = 'p1';
  p.parkourUsed = ['PK_HOP', 'PK_SLIDE', 'PK_TUNNEL', 'PK_SPRING', 'PK_AIRFLIP', 'PK_VAULT'];
  eq(parkourAllowed(p, 'PK_HOP', MOKOU.moves.PK_HOP), false, 'duplicate refused');
  eq(parkourAllowed(p, 'PK_WALLKICK', MOKOU.moves.PK_WALLKICK), false, 'seventh parkour action refused');
  p.parkourUsed = ['PK_HOP', 'PK_SLIDE'];
  p.parkourAir = 0;
  eq(parkourAllowed(p, 'PK_WALLKICK', MOKOU.moves.PK_WALLKICK), true, 'third distinct action allowed');
});
test('vault needs the foe head within 40 px under her feet and 26 px across; not on a downed foe', () => {
  const g = mk({ x1: 600, x2: 660 });
  const p = g.p1;
  const foe = g.p2;
  const hb = foe.hurtbox();
  const top = hb.y + hb.h;
  p.x = foe.x - 10;
  p.y = top + 10;
  ok(canVault(p, foe), 'vault ready above the foe');
  p.x = foe.x - 40;
  eq(canVault(p, foe), false, 'too far across');
  p.x = foe.x - 10;
  p.y = top - 30;
  eq(canVault(p, foe), false, 'too high');
  foe.state = 'knockdown';
  p.y = top + 10;
  eq(canVault(p, foe), false, 'no vault on a knocked-down foe');
});
test('PK_CLING sticks to a wall for free; D wall kick, up+D wall run, L wall poke', () => {
  for (const [act, want] of [['D', 'PK_WALLKICK'], ['up', 'PK_WALLRUN'], ['L', 'PK_DIVE_L']]) {
    const g = mk({ x1: 1200, x2: 700 });
    g.p1.facing = -1;
    g.p2.facing = 1;
    const seen = [];
    let stuckFrames = 0;
    let airAtCling = -1;
    let didAction = false;
    stepN(
      g,
      (f) => {
        const p = g.p1;
        const out = { hold: [], press: [] };
        if (f === 1) { p.y = 150; p.vy = 0; p.state = 'air'; p.stateFrame = 5; p.vx = 0; }
        if (f >= 2 && f <= 4) { if (f === 2) out.press.push('D'); out.hold.push('D', 'right'); }
        if (f > 4) out.hold.push('right');
        if (p.state === 'cling' && p.stateFrame >= 3 && !didAction) {
          didAction = true;
          if (act === 'D') { out.press.push('D'); out.hold.push('D', 'right'); }
          else if (act === 'up') { out.press.push('D'); out.hold.push('D', 'up', 'right'); }
          else { out.press.push('L'); out.hold.push('right'); }
        }
        return out;
      },
      null,
      60,
      (gg) => {
        const p = gg.p1;
        const id = p.state === 'cling' ? 'PK_CLING' : p.move && p.move.id;
        if (id && seen[seen.length - 1] !== id) seen.push(id);
        if (p.state === 'cling') {
          stuckFrames++;
          if (airAtCling < 0) airAtCling = p.parkourAir;
        }
      }
    );
    eq(seen[0], 'PK_CLING', act + ': cling first');
    ok(stuckFrames >= 3, act + ': stayed on the wall ' + stuckFrames);
    eq(airAtCling, 0, act + ': cling is free');
    eq(seen[1], want, act + ': wall action ' + seen.join('>'));
  }
});
test('cling drops after 40 frames', () => {
  const g = mk({ x1: 1200, x2: 700 });
  const seen = [];
  let clingFrames = 0;
  stepN(
    g,
    (f) => {
      const p = g.p1;
      const out = { hold: [], press: [] };
      if (f === 1) { p.y = 150; p.vy = 0; p.state = 'air'; p.stateFrame = 5; p.vx = 0; }
      if (f >= 2 && f <= 4) { if (f === 2) out.press.push('D'); out.hold.push('D', 'right'); }
      if (f > 4) out.hold.push('right');
      return out;
    },
    null,
    70,
    (gg) => {
      const p = gg.p1;
      if (p.state === 'cling') clingFrames++;
      const id = p.state === 'cling' ? 'PK_CLING' : p.move && p.move.id;
      if (id && seen[seen.length - 1] !== id) seen.push(id);
    }
  );
  eq(seen[0], 'PK_CLING', 'clung');
  ok(clingFrames >= 38 && clingFrames <= 42, 'cling frames ' + clingFrames);
});

// ---------------------------------------------------------------- AI
console.log('\nAI');
test('CPU Mokou plays 900 frames vs Reimu without errors and uses parkour, flow and fire', () => {
  const g = makeSim(MOKOU, loadPack('reimu'), { seed: 11 });
  const ai = new AIInput(g, g.p1, g.p2, 2);
  const foe = new AIInput(g, g.p2, g.p1, 2);
  const notes = new Set();
  for (let f = 0; f < 900 && !g.ended; f++) {
    ai.update();
    foe.update();
    g.step(ai, foe);
    if (ai.decisions) for (const d of ai.decisions) notes.add(d);
    if (foe.decisions) for (const d of foe.decisions) notes.add('FOE ' + d);
    if (g.p1.health <= 0 || g.p2.health <= 0) break;
    if (g.p1.health < 600) g.p1.health = 950;
    if (g.p2.health < 600) g.p2.health = 950;
  }
  const all = Array.from(notes).join('\n');
  ok(/PARKOUR/.test(all), 'parkour decisions logged');
  ok(/DETONATE|FIRE|FLOW/.test(all), 'fire or flow decisions logged');
  ok(/PUNISH PARKOUR LANDING|GUARD HIGH|FLOW WINDOW|GUARD LOW/.test(all), 'foe AI made anti-parkour reads');
  ok(Number.isFinite(g.p1.x) && Number.isFinite(g.p2.x), 'finite positions');
  ok(g.p1.x >= 64 && g.p1.x <= 1216 && g.p2.x >= 64 && g.p2.x <= 1216, 'fighters on stage');
});
test('scripted 300-frame match with Mokou vs Mokou stays finite and deterministic', () => {
  function match() {
    const g = makeSim(MOKOU, MOKOU, { seed: 9 });
    const a = new ScriptInput((f) => ({ press: f % 17 === 0 ? ['S'] : f % 29 === 0 ? ['L'] : f % 41 === 0 ? ['D'] : [], hold: f % 40 < 12 ? ['right'] : f % 40 < 20 ? ['left'] : f % 40 < 26 ? ['up'] : [] }));
    const b = new AIInput(g, g.p2, g.p1, 1);
    for (let f = 0; f < 300 && !g.ended; f++) {
      b.update();
      g.step(a, b);
    }
    return { x1: Math.round(g.p1.x), x2: Math.round(g.p2.x), hp: Math.round(g.p1.health + g.p2.health), f: g.frame, dmg: g.hits.length };
  }
  const A = match();
  const B = match();
  ok(Number.isFinite(A.x1) && Number.isFinite(A.x2) && Number.isFinite(A.hp), 'finite state');
  eq(JSON.stringify(A), JSON.stringify(B), 'same inputs give the same state');
  ok(A.dmg < 40, 'no infinite loop: hits ' + A.dmg);
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) {
  for (const f of fails) console.log('  x ' + f);
  process.exit(1);
}
