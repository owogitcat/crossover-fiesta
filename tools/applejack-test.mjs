// Headless test suite for Applejack and the generic engine features her pack
// adds: empty-basket variant, held-charge levels, back hitbox, lasso pull
// travel, apple bounce, plunge, whiff HUD cooldown, shot-only hurtbox height
// (`body.shotH`), warm rim light and the brawler / anti-brawler AI reads.
// Also covers every rule in her brief, the four sample combos, the 300-frame
// pressure check, the FX lab and the state-hash baselines for existing packs.
//
//   node tools/applejack-test.mjs

import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { makeSim, loadPack, ScriptInput, hashState } from './headless.mjs';
import { AIInput } from '../src/ai.js';
import { VFX } from '../src/vfx.js';
import { runFxLab } from '../src/debug.js';
import { spellDeny } from '../src/spells.js';
import { APPLEJACK_SP3 } from '../src/cinematics/applejack-sp3.js';
import { getShot, REPLAYS } from '../src/cinematic/shots.js';
import { Projectile } from '../src/combat.js';
import { TUNE, STAGE_W, WALL, HEALTH_MAX } from '../src/config.js';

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

const rawPack = JSON.parse(fs.readFileSync('characters/applejack/character.json', 'utf8'));
const INDEX = JSON.parse(fs.readFileSync('characters/index.json', 'utf8')).characters;
const A = loadPack('applejack');
const TW = loadPack('twilight');
const fresh = (foe = TW, opts = {}) => makeSim(A, foe, opts);
function place(g, x1 = 400, x2 = 500) {
  g.p1.x = x1;
  g.p2.x = x2;
  g.p1.y = 0;
  g.p2.y = 0;
  g.p1.vx = 0;
  g.p2.vx = 0;
  g.p1.vy = 0;
  g.p2.vy = 0;
  g.p1.facing = x2 >= x1 ? 1 : -1;
  g.p2.facing = x2 >= x1 ? -1 : 1;
  return g;
}
function run(g, f1, f2, frames, hook) {
  const i1 = f1 ? (typeof f1 === 'function' ? new ScriptInput(f1) : f1) : null;
  const i2 = f2 ? (typeof f2 === 'function' ? new ScriptInput(f2) : f2) : null;
  for (let f = 1; f <= frames; f++) {
    g.step(i1, i2);
    if (hook) hook(g, f);
    if (g.ended) break;
  }
}
const p1Hits = (g) => g.hits.filter((h) => h.side === 'p1' || h.side === 'p1');
const hitStr = (g) => g.hits.map((h) => `${h.move}:${h.dmg}@${h.frame}`).join(' ');

// ------------------------------------------------------------------ pack & stats

test('pack is registered and loads', () => {
  ok(INDEX.includes('applejack'), 'characters/index.json lists applejack');
  eq(A.name, 'APPLEJACK', 'name');
  eq(A.tag, 'HONEST FARM PONY', 'tag');
  ok(A.palette && A.theme, 'palette and theme present');
  ok(A.intro && A.intro.p1 && A.intro.p2 && A.intro.win && A.intro.draw, 'intro / win / draw blocks present');
});

test('intro, win and draw lines are word for word with stored voice ids', () => {
  const texts = (list) => list.map((l) => (typeof l === 'string' ? l : l.text));
  eq(JSON.stringify(texts(A.intro.p1)), JSON.stringify(['NOW LISTEN HERE. NO FUNNY BUSINESS.', "I'VE GOT CHORES AFTER THIS."]), 'intro P1');
  eq(JSON.stringify(texts(A.intro.p2)), JSON.stringify(['IS THAT A CHALLENGE?']), 'intro P2');
  eq(JSON.stringify(texts(A.intro.win)), JSON.stringify(['WELL, THAT WAS HONEST WORK.', "YA'LL COME BACK NOW, YA HEAR?"]), 'win');
  eq(JSON.stringify(texts(A.intro.draw)), JSON.stringify(["NOBODY WINS? WELL, THAT'S A WASTE OF A DAY."]), 'draw');
  for (const line of [...A.intro.p1, ...A.intro.p2, ...A.intro.win, ...A.intro.draw]) {
    ok(typeof line.voice === 'string' && A.voice && A.voice[line.voice], 'voice id exists: ' + line.voice);
  }
});

test('stats: health scale 1.15, guardMax 1.2, walk 1, no air dash, no double jump', () => {
  const g = fresh();
  eq(g.p1.maxHealth, Math.round(HEALTH_MAX * 1.15), 'health 1150');
  eq(g.p1.guardMax, Math.round(TUNE.guardMax * 1.2 * 10) / 10, 'guard 120');
  eq(A.stats.walk, 1, 'walk 1');
  eq(A.stats.airDash, 0, 'airDash 0');
  eq(A.stats.airJumps, 0, 'airJumps 0');
  eq(g.p1.airDashEnabled, false, 'air dash disabled');
  // Behaviour: a second UP press in the air changes nothing.
  const a = fresh();
  const b = fresh();
  place(a, 400, 800);
  place(b, 400, 800);
  let maxA = 0;
  let maxB = 0;
  let used = 0;
  run(a, (f) => (f === 2 ? { press: ['up'] } : {}), null, 70, (gg) => { maxA = Math.max(maxA, gg.p1.y); });
  run(b, (f) => (f === 2 || f === 24 ? { press: ['up'] } : {}), null, 70, (gg) => { maxB = Math.max(maxB, gg.p1.y); used = Math.max(used, gg.p1.airJumpsUsed || 0); });
  near(maxB, maxA, 0.01, 'double jump press adds no height');
  eq(used, 0, 'no air jump was used');
  ok(maxA > 20 && maxA < 140, 'normal jump arc: apex ' + maxA.toFixed(0));
});

test('body block: pony hurtbox 62% height / 120% width, crouch, air, pushbox, shotH', () => {
  eq(rawPack.body.hurtW, 36, 'hurtW 36 = 120% of 30');
  eq(rawPack.body.hurtH, 60, 'hurtH 60 = 62.5% of 96');
  near(rawPack.body.hurtH / 96, 0.62, 0.01, 'height ratio about 62%');
  near(rawPack.body.hurtW / 30, 1.2, 0.001, 'width ratio 120%');
  eq(rawPack.body.pushW, 40, 'pushW 40');
  const g = fresh();
  place(g, 400, 700);
  const st = g.p1.hurtbox();
  eq(st.w, 36, 'stand hurtbox w');
  eq(st.h, 60, 'stand hurtbox h');
  const shot = g.p1.shotHurtbox();
  eq(shot.w, 36, 'shot hurtbox w');
  eq(shot.h, 84, 'shot hurtbox h = shotH');
  eq(g.p1.pushbox().w, 40, 'pushbox w');
  let crouchH = 0;
  run(g, (f) => (f >= 2 && f <= 8 ? { hold: ['down'] } : {}), null, 12, (gg) => { if (gg.p1.state === 'crouch') crouchH = gg.p1.hurtbox().h; });
  eq(crouchH, 40, 'crouch hurtbox height');
  let airH = 0;
  run(g, (f) => (f === 20 ? { press: ['up'] } : {}), null, 30, (gg) => { if (!gg.p1.grounded && gg.p1.state === 'air') airH = gg.p1.hurtbox().h; });
  eq(airH, 54, 'air hurtbox height');
});

test('projectiles tuned for the mannequin still reach Applejack (geometry scan)', () => {
  // A shot whose lowest edge overlaps the mannequin (0..96) but never drops
  // below shotH 84 would whiff on Applejack. Count such defs over every pack.
  const risky = [];
  let total = 0;
  for (const id of INDEX) {
    if (id === 'applejack') continue;
    const pack = loadPack(id);
    const scan = (o, path, depth = 0) => {
      if (!o || typeof o !== 'object' || depth > 9) return;
      if (Array.isArray(o)) {
        o.forEach((v, i) => scan(v, path + '[' + i + ']', depth + 1));
        return;
      }
      if (o.dmg !== undefined && o.w !== undefined && o.h !== undefined && (o.speed !== undefined || o.vx !== undefined || o.vy !== undefined) && o.box === undefined) {
        total++;
        const y0 = o.spawnY === undefined ? 40 : o.spawnY;
        const h = o.h === undefined ? 16 : o.h;
        const vy = o.vy === undefined ? 0 : o.vy;
        const gr = o.gravity === undefined ? 0 : o.gravity;
        const tmax = o.life === undefined ? 40 : o.life;
        let lo = Infinity;
        let hi = -Infinity;
        for (let t = 0; t <= tmax; t++) {
          const y = y0 + vy * t + 0.5 * gr * t * t;
          if (y + h / 2 <= 0) continue;
          lo = Math.min(lo, y - h / 2);
          hi = Math.max(hi, y + h / 2);
        }
        if (hi > 0 && lo < 96 && lo >= 84) risky.push(`${id} ${path} [${lo.toFixed(0)},${hi.toFixed(0)}]`);
      }
      for (const k of Object.keys(o)) scan(o[k], path + '.' + k, depth + 1);
    };
    scan(pack.moves || {}, id + '.moves');
    for (const key of ['projectiles', 'shots', 'spells', 'entities', 'companion']) if (pack[key]) scan(pack[key], id + '.' + key);
  }
  ok(total >= 20, 'scanned projectile defs: ' + total);
  eq(risky.length, 0, 'mannequin-only shots: ' + risky.join('; '));
});

test('live roster shots connect on Applejack', () => {
  // Every straight-flying roster projectile (dmg > 0, speed > 0, no arc) is
  // spawned at gap 130 against a standing Applejack and must deal damage.
  let n = 0;
  const misses = [];
  for (const id of INDEX) {
    if (id === 'applejack') continue;
    const pack = loadPack(id);
    for (const [mid, m] of Object.entries(pack.moves || {})) {
      if (!m || !m.projectile || !(m.projectile.dmg > 0) || m.projectile.field) continue;
      const def = m.projectile;
      if (!(def.speed > 0) || def.vy !== undefined) continue;
      n++;
      const g = makeSim(pack, A, { seed: 3 });
      place(g, 300, 430);
      let hit = false;
      for (let f = 0; f < 160; f++) {
        if (f === 2) g.projectiles.push(new Projectile(g.p1, { ...def }));
        g.step(null, null);
        if (g.p2.health < g.p2.maxHealth) hit = true;
      }
      if (!hit) misses.push(`${id}:${mid}`);
    }
  }
  ok(n >= 12, 'straight roster shots tested: ' + n);
  eq(misses.join(','), '', 'shots that miss Applejack: ' + misses.join(', '));
});

// ------------------------------------------------------------------ apple basket

test('basket: starts each round with 3 apples and caps at 3', () => {
  const g = fresh();
  eq(g.p1.resource, 3, 'start 3');
  eq(g.p1.resourceMax, 3, 'max 3');
  eq(A.resource.style, 'basket', 'basket style');
  eq(A.resource.max, 3, 'pack max');
  eq(A.resource.start, 3, 'pack start');
  run(g, null, null, 400);
  eq(g.p1.resource, 3, 'stays full');
});

test('basket: +1 apple every 150 frames, pauses during hitstun, resumes after', () => {
  const g = fresh();
  place(g, 400, 700);
  g.p1.resource = 0;
  run(g, null, null, 150);
  near(g.p1.resource, 1, 0.02, 'one apple after 150 frames');
  run(g, null, null, 150);
  near(g.p1.resource, 2, 0.02, 'two apples after 300 frames');
  run(g, null, null, 160);
  eq(g.p1.resource, 3, 'capped at 3');
  // Hitstun pause: Applejack (p2) hits p1's idle body with 5H.
  const h = fresh(A);
  place(h, 400, 462);
  h.p1.resource = 0;
  const vals = [];
  run(h, null, (f) => (f === 2 ? { press: ['H'] } : {}), 70, (gg) => {
    if (gg.p1.state === 'hitstun' && gg.p1.hitstop === 0) vals.push(gg.p1.resource);
  });
  ok(vals.length >= 15, 'hitstun frames observed: ' + vals.length);
  eq(new Set(vals.map((v) => v.toFixed(5))).size, 1, 'no regen during hitstun: ' + vals.slice(0, 3).join(','));
  ok(vals[0] < 0.15, 'basket was nearly empty entering hitstun: ' + vals[0].toFixed(3));
  // After hitstun ends the basket fills again.
  run(h, null, null, 170);
  ok(h.p1.resource >= 0.95, 'regen resumes after hitstun: ' + h.p1.resource.toFixed(2));
});

test('apples are spent only by 236S and jS', () => {
  const spenders = { '236S': ['S'], jS: null };
  for (const [id, keys] of Object.entries(spenders)) {
    const g = fresh();
    place(g, 400, 560);
    if (id === '236S') {
      let at = null;
      run(g, (f) => (f === 2 ? { press: keys } : {}), null, 30, (gg) => { if (at === null && gg.p1.move && gg.p1.move.id === '236S') at = gg.p1.resource; });
      ok(Math.abs(at - 2) < 0.01, '236S spends 1 apple: ' + at);
    } else {
      g.p1.y = 90;
      g.p1.vy = 0;
      let at = null;
      run(g, (f) => (f === 2 ? { press: ['S'] } : {}), null, 12, (gg) => { if (at === null && gg.p1.move && gg.p1.move.id === 'jS') at = gg.p1.resource; });
      ok(at !== null && Math.abs(at - 2) < 0.01, 'jS spends 1 apple: ' + at);
    }
  }
  const others = [['L', '5L'], ['M', '5M'], ['H', '5H'], ['down', 'L'], ['down', 'M'], ['down', 'H']];
  for (const keys of others) {
    const g = fresh();
    place(g, 400, 470);
    let min = 3;
    run(g, (f) => (f === 2 ? { press: keys, hold: keys.filter((k) => k === 'down') } : {}), null, 50, (gg) => { min = Math.min(min, gg.p1.resource); });
    ok(min >= 3 - 1e-9, keys.join('+') + ' spends nothing: ' + min);
  }
  for (const [label, keys] of [['214S', ['down', 'S']], ['623S', ['right', 'S']], ['412S', ['left', 'S']]]) {
    const g = fresh();
    place(g, 400, 470);
    let min = 3;
    run(g, (f) => (f === 2 ? { press: keys, hold: keys.filter((k) => k !== 'S') } : {}), null, 60, (gg) => { min = Math.min(min, gg.p1.resource); });
    ok(min >= 3 - 1e-9, label + ' spends nothing: ' + min);
  }
});

test('236S with an empty basket: harmless 12-frame empty gesture, no apple', () => {
  const g = fresh();
  place(g, 400, 470);
  g.p1.resource = 0;
  let sawEmpty = false;
  let frames = 0;
  let proj = 0;
  const i1 = new ScriptInput((f) => (f === 2 ? { press: ['S'] } : {}));
  for (let f = 1; f <= 40; f++) {
    g.step(i1, null);
    if (g.p1.move && g.p1.move.id === '236S_EMPTY') { sawEmpty = true; frames++; }
    proj = Math.max(proj, g.projectiles.length);
  }
  ok(sawEmpty, 'empty gesture came out');
  eq(frames, 4 + 1 + 12, '4/1/12 = 17 frames total');
  eq(proj, 0, 'no projectile');
  eq(g.hits.length, 0, 'no hit');
  eq(g.p1.move ? g.p1.move.id : null, null, 'she can act again after it ends');
  eq(A.moves['236S_EMPTY'].dmg, 0, 'gesture damage 0');
});

test('jS with an empty basket is denied with NO APPLES', () => {
  const g = fresh();
  place(g, 400, 620);
  g.p1.resource = 0;
  g.p1.y = 90;
  g.p1.vy = 0;
  const deny = spellDeny(g.p1, A.moves.jS);
  eq(deny, 'NO APPLES', 'deny text');
  let mv = null;
  let proj = 0;
  run(g, (f) => (f === 2 ? { press: ['S'] } : {}), null, 10, (gg) => {
    if (gg.p1.move) mv = gg.p1.move.id;
    proj = Math.max(proj, gg.projectiles.length);
  });
  eq(mv, null, 'no move started');
  eq(proj, 0, 'no apple thrown');
  ok(g.p1.resource < 0.1, 'apple regen only: ' + g.p1.resource.toFixed(3));
});

test('236S apple: speed 4.6, life 120, 40 dmg on the fly, 20 after one bounce, then spent', () => {
  const d = A.moves['236S'].projectile;
  eq(d.speed, 4.6, 'speed');
  eq(d.life, 120, 'life');
  eq(d.dmg, 40, 'dmg');
  eq(d.bounceMax, 1, 'bounceMax');
  eq(d.bounceDmg, 20, 'bounceDmg');
  eq(d.kind, 'apple', 'kind');
  // First hit at gap 100.
  const a = fresh();
  place(a, 400, 500);
  let bouncesA = 0;
  let maxProjA = 0;
  run(a, (f) => (f === 2 ? { press: ['S'] } : {}), null, 150, (gg) => {
    maxProjA = Math.max(maxProjA, gg.projectiles.length);
    if (gg.projectiles[0]) bouncesA = Math.max(bouncesA, gg.projectiles[0].bounces);
  });
  eq(maxProjA, 1, 'exactly one apple');
  ok(a.stats.maxCombo >= 1, 'combo registered');
  eq(a.hits.map((h) => h.dmg).join(','), '40', 'gap 100: one hit for 40 (' + hitStr(a) + ')');
  eq(bouncesA, 0, 'no bounce needed at gap 100');
  // Gap 200: the apple lands first, bounces once, and the bounce hits for 20.
  const b = fresh();
  place(b, 400, 600);
  let bounced = 0;
  let deadWithProj = false;
  run(b, (f) => (f === 2 ? { press: ['S'] } : {}), null, 260, (gg) => {
    const p = gg.projectiles[0];
    if (p) bounced = Math.max(bounced, p.bounces);
    if (bounced > 0 && !p) deadWithProj = true;
  });
  eq(bounced, 1, 'one bounce');
  eq(b.hits.map((h) => h.dmg).join(','), '20', 'gap 200: the bounce hits for 20 (' + hitStr(b) + ')');
  eq(b.p2.health, b.p2.maxHealth - 20, 'health lost 20');
  ok(deadWithProj, 'apple is spent after the bounce');
  eq(b.projectiles.length, 0, 'no apple left');
});

test('jS apple drop: diagonal down, 38 dmg, costs one apple', () => {
  const d = A.moves.jS.projectile;
  ok(d.speed > 0 && d.vy < 0, 'diagonal down: vx ' + d.speed + ' vy ' + d.vy);
  ok(d.gravity > 0, 'gravity ' + d.gravity);
  eq(d.dmg, 38, 'dmg');
  const g = fresh();
  place(g, 400, 520);
  let vy0 = null;
  let vx0 = null;
  let hit = 0;
  run(g, (f) => (f === 2 ? { press: ['up'] } : f === 14 ? { press: ['S'] } : {}), null, 120, (gg) => {
    const p = gg.projectiles[0];
    if (p && vy0 === null) { vy0 = p.vy; vx0 = p.vx; }
    if (gg.p2.health < gg.p2.maxHealth) hit = gg.p2.maxHealth - gg.p2.health;
  });
  ok(vy0 !== null && vy0 < 0 && vx0 > 0, 'shot starts forward and downward: ' + vx0 + ',' + vy0);
  ok(hit >= 38, 'apple drop hit the foe: ' + hit);
});

// ------------------------------------------------------------------ frame data & advantage

test('frame data matches the tuned table', () => {
  const want = {
    '5L': [5, 2, 8, 22], '5M': [7, 3, 12, 40], '5H': [11, 4, 24, 72],
    '2L': [5, 2, 8, 19], '2M': [7, 3, 12, 35], '2H': [10, 4, 22, 58],
    jL: [5, 3, 9, 21], jM: [7, 3, 13, 34], jH: [10, 4, 18, 56], jS: [8, 1, 14, 38],
    '236S': [15, 1, 24, 40], '214S': [14, 3, 26, 30],
    '412S': [10, 3, 22, 46], SP1: [8, 6, 32, 130],
  };
  for (const [id, [s, a, r, d]] of Object.entries(want)) {
    const m = A.moves[id];
    ok(m, id + ' exists');
    eq(m.startup, s, id + ' startup');
    eq(m.active, a, id + ' active');
    eq(m.recovery, r, id + ' recovery');
    eq(m.dmg, d, id + ' dmg');
  }
  // Tuned hitstun (2 frames shorter on the light and medium starters).
  eq(A.moves['5L'].hitstun, 11, '5L hitstun 11');
  eq(A.moves['5M'].hitstun, 13, '5M hitstun 13');
  eq(A.moves['2L'].hitstun, 10, '2L hitstun 10');
  eq(A.moves['2M'].hitstun, 12, '2M hitstun 12');
  eq(A.moves['214S'].box.w, 84, '214S box width 84 (reach 110 px after tuning)');
  eq(A.moves.SP1.moveSelf.frames, 10, 'SP1 travel 10 frames (150 px after tuning)');
  eq(A.moves['236S_EMPTY'].recovery, 12, 'empty basket recovery 12');
  ok(A.moves.SP2.startup >= 14, 'SP2 wind-up: startup ' + A.moves.SP2.startup);
  ok(A.moves.SP2.events.some((e) => e.tell), 'SP2 has a wind-up tell event');
  eq(A.moves.SP2.recovery, 40, 'SP2 whiff recovery 40');
  ok(A.moves['623S'].startup > 0 && A.moves.j623S, 'ground and air headbutt exist');
});

const NEUT = new Set(['idle', 'walk', 'crouch']);
function measure(keys, gap, block, opts = {}) {
  const g = makeSim(A, TW);
  if (block) {
    g.p2.x = 1216; // pinned at the right wall so holding back does not walk away
    g.p1.x = 1216 - gap;
  } else {
    g.p1.x = 400;
    g.p2.x = 400 + gap;
  }
  g.p1.facing = 1;
  g.p2.facing = -1;
  g.p1.meter = opts.meter || 0;
  g.p2.meter = 0;
  const i1 = new ScriptInput((f) => {
    if (f === 2) return { press: keys, hold: keys.filter((k) => ['down', 'left', 'right'].includes(k)) };
    if (keys.includes('down') && f < 6) return { hold: ['down'] };
    return {};
  });
  const i2 = new ScriptInput(() => (block ? { hold: opts.low ? ['down', 'right'] : ['right'] } : {}));
  let contact = null;
  let cstate = null;
  let p1Free = null;
  let p2Free = null;
  let p2Stun = false;
  let p1Hp = null;
  let p2Hit = null;
  for (let f = 0; f < 240; f++) {
    g.step(i1, i2);
    const p = g.p1;
    const q = g.p2;
    const stunned = q.state === 'hitstun' || q.state === 'launched' || q.state === 'blockstun' || q.state === 'knockdown';
    if (contact === null && stunned && p.move) {
      contact = f;
      cstate = q.state;
      p2Hit = g.hits.length;
    }
    if (contact !== null) {
      if (stunned) p2Stun = true;
      if (p1Free === null && NEUT.has(p.state)) p1Free = f;
      if (p2Free === null && p2Stun && NEUT.has(q.state)) p2Free = f;
      if (p1Hp === null && p.state === 'attack' && p.move && p.move.id === 'SP1') p1Hp = 0;
    }
  }
  return {
    contact, cstate, p1Free, p2Free, adv: p2Free - p1Free,
    dmg: g.hits.filter((h) => h.side === 'p1').reduce((a, h) => a + h.dmg, 0),
    hit1: p2Hit === null ? 0 : g.hits[p2Hit] ? g.hits[p2Hit].dmg : 0,
    hp2: g.p2.maxHealth - g.p2.health,
  };
}

test('advantage on hit and on block (measured against a standing foe)', () => {
  const rows = [
    ['5L', ['L'], 62, false, 8, 4],
    ['5M', ['M'], 70, false, 5, 2],
    ['5H', ['H'], 72, false, 1, -9],
    ['2L', ['down', 'L'], 58, true, 7, 2],
    ['2M', ['down', 'M'], 64, true, 4, 0],
    ['236S', ['S'], 100, false, 14, -1],
    ['214S', ['down', 'S'], 100, false, 14, -7],
    ['623S', ['right', 'S'], 62, false, 10, -5],
    ['412S', ['left', 'S'], 40, true, 34, -10],
  ];
  for (const [id, keys, gap, low, hitAdv, blockAdv] of rows) {
    const h = measure(keys, gap, false);
    const b = measure(keys, gap, true, { low });
    eq(h.adv, hitAdv, id + ' hit advantage');
    eq(b.adv, blockAdv, id + ' block advantage');
    ok(h.dmg > 0, id + ' hit deals damage');
  }
  const h2 = measure(['down', 'H'], 70, false);
  const b2 = measure(['down', 'H'], 70, true);
  ok(h2.adv >= 20, '2H launches into a knockdown: ' + h2.adv);
  eq(b2.cstate, 'blockstun', '2H is blockable');
  eq(b2.adv, -8, '2H block advantage');
  eq(measure(['P', 'L'], 70, false, { meter: 300 }).adv, 20, 'SP1 hit advantage');
  eq(measure(['P', 'M'], 100, false, { meter: 300 }).adv, 67, 'SP2 hit advantage');
});

test('supers: SP1 130 dmg / invulnerable 0-8, SP2 260 data / 6 hits, block numbers', () => {
  // SP1 invulnerability frames 0..8: a 5L that lands on SP1 frame 5 does nothing.
  {
    const g = fresh();
    place(g, 400, 462);
    g.p1.meter = 300;
    let knocked = false;
    run(g, (f) => (f === 2 ? { press: ['P', 'L'] } : {}), (f) => (f === 2 ? { press: ['L'] } : {}), 80, (gg) => {
      if (gg.p2.state === 'knockdown') knocked = true;
    });
    eq(g.p1.maxHealth - g.p1.health, 0, 'SP1 took no damage during frames 0-8');
    const sp1 = g.hits.find((h) => h.move === 'SP1');
    eq(sp1 && sp1.dmg, 130, 'SP1 hit for 130: ' + hitStr(g));
    ok(knocked, 'SP1 ends in a knockdown');
    ok(g.p1.x > 400 + 60, 'SP1 drives her forward: x ' + Math.round(g.p1.x));
    eq(g.p1.meter, 200, 'SP1 spent one bar (300 -> 200)');
  }
  // SP2 on a fresh foe: six hits whose raw data sums to 260.
  {
    const g = fresh();
    place(g, 400, 500);
    g.p1.meter = 300;
    let launched = false;
    let raw = 0;
    run(g, (f) => (f === 2 ? { press: ['P', 'M'] } : {}), null, 220, (gg) => {
      if (gg.p2.state === 'launched') launched = true;
    });
    const hits = g.hits.filter((h) => h.side === 'p1');
    eq(hits.length, 6, 'SP2 parts: first pull hit + five heavy hits');
    raw = A.moves.SP2.dmg + A.moves.SP2.multi.reduce((a, m) => a + m.dmg, 0);
    eq(raw, 260, 'SP2 raw damage');
    eq(hits[0].dmg, 40, 'first hit 40');
    ok(hits.slice(1).every((h) => h.dmg <= 44), 'follow-ups cap at 44 before scaling');
    ok(g.p2.maxHealth - g.p2.health < 260 && g.p2.maxHealth - g.p2.health > 180, 'scaled total: ' + (g.p2.maxHealth - g.p2.health));
    ok(launched, 'final hit launches');
    eq(g.p1.meter, 100, 'SP2 spent two bars (300 -> 100)');
  }
  // SP2 whiff: 40-frame recovery.
  {
    const g = fresh();
    place(g, 400, 660);
    g.p1.meter = 300;
    let atk = 0;
    run(g, (f) => (f === 2 ? { press: ['P', 'M'] } : {}), null, 120, (gg) => { if (gg.p1.state === 'attack') atk++; });
    eq(g.hits.length, 0, 'no hit at gap 260');
    ok(atk >= 16 + 4 + 40 && atk <= 16 + 4 + 40 + 8, 'full whiff is at least 16/4/40 = 60 frames: ' + atk);
  }
  // SP1 on block: chip 10 and -16.
  {
    const g = fresh();
    g.p2.x = 1216;
    g.p1.x = 1216 - 70;
    g.p1.facing = 1;
    g.p2.facing = -1;
    g.p1.meter = 300;
    run(g, (f) => (f === 2 ? { press: ['P', 'L'] } : {}), () => ({ hold: ['right'] }), 40);
    eq(g.p2.maxHealth - g.p2.health, 10, 'SP1 chip on block');
  }
});

// ------------------------------------------------------------------ armor

test('5H armor: absorbs exactly one hit at frames 7-10, half damage, no stun', () => {
  // A counter hit (29 from the tuned 22-damage 5L) during the window is halved to 15 and gives no stun.
  const g = fresh(A);
  place(g, 500, 562);
  let sawStun = false;
  let hitDuring = false;
  run(g, (f) => (f === 2 ? { press: ['H'] } : {}), (f) => (f === 5 ? { press: ['L'] } : {}), 70, (gg) => {
    if (gg.p1.state === 'hitstun' || gg.p1.state === 'launched') sawStun = true;
    if (gg.p1.move && gg.p1.move.id === '5H' && gg.p1.moveFrame >= 7 && gg.p1.moveFrame <= 10 && gg.p1.health < gg.p1.maxHealth) hitDuring = true;
  });
  ok(hitDuring, 'hit landed inside frames 7-10');
  eq(sawStun, false, 'no stun during armor');
  eq(g.p1.maxHealth - g.p1.health, 15, 'half of the 29 counter hit');
  eq(g.p1.armorLeft, 0, 'armor is used up');
  eq(g.p2.maxHealth - g.p2.health, 72, 'Haymaker still connects for 72');
  eq(g.p1.move ? g.p1.move.id : null, null, 'move finished');
});

test('5H armor window: only frames 7-10 absorb; before 7 and from 11 a hit is normal', () => {
  // Before frame 7: a real 5L lands on frame 6 and interrupts.
  {
    const g = fresh(A);
    place(g, 500, 562);
    let state = null;
    run(g, (f) => (f === 2 ? { press: ['H'] } : {}), (f) => (f === 2 ? { press: ['L'] } : {}), 40, (gg) => {
      if (state === null && (gg.p1.state === 'hitstun' || gg.p1.state === 'launched')) state = gg.p1.state;
    });
    eq(state, 'hitstun', 'hit on frame 6 interrupts 5H');
    eq(g.p1.maxHealth - g.p1.health, 29, 'full counter damage before the window');
    eq(g.p2.maxHealth - g.p2.health, 0, '5H never lands');
  }
  // Frame-by-frame window check for the generic armor object.
  const g = fresh(A);
  place(g, 500, 700);
  g.p2.move = { id: '5L', hits: [{ dmg: 10 }] };
  const hit = { dmg: 10 };
  const seen = {};
  run(g, (f) => (f === 2 ? { press: ['H'] } : {}), null, 40, (gg) => {
    if (gg.p1.move && gg.p1.move.id === '5H') seen[gg.p1.moveFrame] = gg.p1.canArmorHit(hit, gg.p2);
  });
  for (const mf of [5, 6, 11, 12, 13]) eq(seen[mf], false, 'frame ' + mf + ' does not absorb');
  for (const mf of [7, 8, 9, 10]) eq(seen[mf], true, 'frame ' + mf + ' absorbs');
});

test('5H armor: multi-hit, super and throw hits are not absorbed; one hit only', () => {
  const g = fresh(A);
  place(g, 500, 562);
  run(g, (f) => (f === 2 ? { press: ['H'] } : {}), null, 11);
  ok(g.p1.state === 'attack' && g.p1.move.id === '5H', 'in 5H startup');
  ok(g.p1.moveFrame >= 7 && g.p1.moveFrame <= 10, 'inside armor window: frame ' + g.p1.moveFrame);
  eq(g.p1.armorLeft, 1, 'one hit of armor');
  const attacker = g.p2;
  const hit = { dmg: 10, pull: null };
  attacker.move = { id: '5L', hits: [{ dmg: 10 }] };
  eq(g.p1.canArmorHit(hit, attacker), true, 'a plain single hit is absorbed');
  attacker.move = { id: '5L', multi: [{ at: 1, len: 1, dmg: 5 }, { at: 2, len: 1, dmg: 5 }] };
  eq(g.p1.canArmorHit(hit, attacker), false, 'multi-hit is not absorbed');
  attacker.move = { id: 'SP1', level: 1, hits: [{ dmg: 200 }] };
  eq(g.p1.canArmorHit(hit, attacker), false, 'super is not absorbed');
  attacker.move = { id: 'THROW', throw: true };
  eq(g.p1.canArmorHit({ dmg: 10, throw: true }, attacker), false, 'throw is not absorbed');
  eq(g.p1.canArmorHit({ dmg: 10, grab: true }, attacker), false, 'grab is not absorbed');
  // Exactly one hit: after the single absorb the armor pool is empty.
  attacker.move = { id: '5L', hits: [{ dmg: 10 }] };
  g.p1.armorLeft--;
  eq(g.p1.canArmorHit(hit, attacker), false, 'a second hit inside the window is not absorbed');
});

// ------------------------------------------------------------------ lasso

test('214S lasso: 30 dmg, pulls 70 px over 10 visible frames, stops at the attacker gap', () => {
  const g = fresh();
  place(g, 400, 505);
  let hitAt = null;
  const xs = [];
  run(g, (f) => (f === 2 ? { press: ['down', 'S'] } : {}), null, 80, (gg, f) => {
    if (hitAt === null && gg.hits.length) hitAt = f;
    xs.push(gg.p2.x);
  });
  ok(hitAt !== null, 'lasso hit at gap 105');
  eq(g.hits[0].dmg, 30, 'lasso dmg');
  const before = 505;
  eq(xs[hitAt - 2], before, 'foe standing before the hit');
  // Travel is spread over several frames, not a teleport.
  const firstMove = xs.findIndex((x) => x < before - 0.3);
  ok(firstMove >= hitAt - 2, 'pull starts at or after the hit');
  const travel = xs.slice(firstMove, firstMove + 10).map((x) => Math.round(x * 10) / 10);
  const moved = travel.filter((x) => x < before - 0.5).length;
  ok(moved >= 8, 'pulled over several frames: ' + travel.join(','));
  near(g.p2.x, 400 + 44, 2, 'stops at the attacker gap clamp (44 px)');
  eq(g.projectiles.length, 0, 'no projectile');
});

test('214S lasso links: 5M, 2H and 5H all connect after the pull', () => {
  for (const [label, follow] of [['5M', 'M'], ['2H', 'downH'], ['5H', 'H']]) {
    const g = fresh();
    place(g, 400, 500);
    let phase = 0;
    run(g, (f) => {
      if (f === 2) return { press: ['down', 'S'] };
      const p = g.p1;
      if (phase === 0 && p.state === 'attack' && p.move && p.move.id === '214S' && p.connected) phase = 1;
      if (phase === 1 && (p.state === 'idle' || p.state === 'walk' || p.state === 'crouch')) {
        phase = 2;
        return follow === 'M' ? { press: ['M'] } : follow === 'H' ? { press: ['H'] } : { press: ['down', 'H'], hold: ['down'] };
      }
      return {};
    }, null, 130);
    const moves = g.hits.map((h) => h.move).join('>');
    eq(moves, `214S>${label}`, label + ' follows the lasso');
    eq(g.stats.maxCombo, 2, label + ' is a true combo');
  }
});

test('lasso pull never moves the foe through a wall', () => {
  // Left wall: p2 at 80 is pulled toward p1 at 150; the wall clamp is 68.
  const g = fresh();
  place(g, 150, 80);
  let minX = 999;
  let hit = false;
  run(g, (f) => (f === 2 ? { press: ['down', 'S'] } : {}), null, 80, (gg) => {
    if (gg.hits.length) hit = true;
    minX = Math.min(minX, gg.p2.x);
  });
  ok(hit, 'lasso hit');
  ok(minX >= WALL + 20 - 0.01, 'foe never enters the wall: min x ' + minX.toFixed(1));
  ok(g.p2.x >= WALL + 20, 'foe ends inside the stage');
  // Right wall mirror.
  const r = fresh();
  place(r, STAGE_W - 150, STAGE_W - 80);
  let maxX = 0;
  let hitR = false;
  run(r, (f) => (f === 2 ? { press: ['down', 'S'] } : {}), null, 80, (gg) => {
    if (gg.hits.length) hitR = true;
    maxX = Math.max(maxX, gg.p2.x);
  });
  ok(hitR, 'right-wall lasso hit');
  ok(maxX <= STAGE_W - WALL - 20 + 0.01, 'foe never enters the right wall: max x ' + maxX.toFixed(1));
});

test('lasso pull never moves the foe through the attacker', () => {
  for (const [label, x1, x2] of [['left', 400, 500], ['right', 600, 500]]) {
    const g = fresh();
    place(g, x1, x2);
    let hit = false;
    let minGap = 999;
    run(g, (f) => (f === 2 ? { press: ['down', 'S'] } : {}), null, 90, (gg) => {
      if (gg.hits.length) hit = true;
      const d = Math.abs(gg.p2.x - gg.p1.x);
      const crossed = (x2 > x1) !== (gg.p2.x > gg.p1.x);
      ok(!crossed || Math.abs(gg.p2.x - gg.p1.x) > 0, 'never swaps sides');
      minGap = Math.min(minGap, d);
    });
    ok(hit, label + ' lasso hit');
    ok(minGap >= 44 - 0.6, label + ': gap never closes past the pushboxes: ' + minGap.toFixed(1));
    ok((x2 > x1) === (g.p2.x > g.p1.x), label + ': foe stays on its own side of the attacker');
  }
});

test('whiff HUD: a whiffed lasso starts the 45-frame rope cooldown; a hit does not', () => {
  const g = fresh();
  place(g, 400, 620);
  let setAt = null;
  let start = null;
  let atEnd = null;
  run(g, (f) => (f === 2 ? { press: ['down', 'S'] } : {}), null, 100, (gg, f) => {
    const cd = gg.p1.moveCd && gg.p1.moveCd['214S'];
    if (cd > 0 && setAt === null) { setAt = f; start = cd; }
    if (setAt !== null && f === setAt + 44) atEnd = cd;
  });
  ok(setAt !== null, 'cooldown was set on whiff');
  eq(start, 45, 'whiffHud frames 45');
  eq(atEnd, 1, 'cooldown still has one frame at +44');
  run(g, null, null, 1);
  ok(!(g.p1.moveCd['214S'] > 0), 'cooldown ends after 45 frames');
  const h = fresh();
  place(h, 400, 500);
  run(h, (f) => (f === 2 ? { press: ['down', 'S'] } : {}), null, 70);
  ok(!(h.p1.moveCd['214S'] > 0), 'a lasso that hit does not set the cooldown');
});

// ------------------------------------------------------------------ back box

test('2H back box hits behind her when facing flips (both ways), and only in reach', () => {
  const g0 = fresh();
  place(g0, 500, 600);
  g0.p1.facing = 1;
  const front = g0.p1.backBoxWorld(A.moves['2H'].backBox);
  g0.p1.facing = -1;
  const back = g0.p1.backBoxWorld(A.moves['2H'].backBox);
  eq(front.x, 500 - 6 - 46, 'facing right: back box behind = 448');
  eq(front.w, 46, 'width 46');
  eq(back.x, 500 + 6, 'facing left: back box behind = 506');
  eq(back.w, 46, 'width 46');
  const mk = (x1, x2, face) => {
    const g = fresh();
    place(g, x1, x2);
    g.p1.facing = face;
    let hit = false;
    let holdFace = true;
    const i1 = new ScriptInput((f) => {
      if (f === 2) return { press: ['down', 'H'], hold: ['down'] };
      return {};
    });
    for (let f = 0; f < 50; f++) {
      g.step(i1, null);
      if (g.p1.state === 'attack' && g.p1.move && g.p1.move.id === '2H' && holdFace) g.p1.facing = face;
      if (g.p2.health < g.p2.maxHealth) hit = true;
    }
    void holdFace;
    return { hit, dmg: g.p2.maxHealth - g.p2.health, moves: g.hits.map((h) => h.move).join('>') };
  };
  // p2 in front, facing right: the front box hits.
  const f1 = mk(500, 560, 1);
  ok(f1.hit && f1.moves === '2H', 'front box: ' + f1.moves);
  // p2 behind her, facing right: only the back box reaches (p2 at 440, gap 60).
  const b1 = mk(500, 440, 1);
  ok(b1.hit && b1.moves === '2H', 'back box facing right hits behind: ' + b1.moves);
  // Mirror: p2 behind her, facing left (p2 at 560).
  const b2 = mk(500, 560, -1);
  ok(b2.hit && b2.moves === '2H', 'back box facing left hits behind: ' + b2.moves);
  eq(b2.dmg, b1.dmg, 'same damage both facings');
  // Out of back-box reach (gap 100): the back box is not oversized.
  const far = mk(500, 400, 1);
  eq(far.hit, false, 'gap 100 behind is out of reach');
  // The front box does not reach behind: p2 at gap 60 behind, front box is 62..108 in front.
  const fw = g0.p1.boxToWorld(A.moves['2H'].box);
  eq(fw.w, 56, 'front box w 56');
});

// ------------------------------------------------------------------ stomp / charge

test('412S stomp charge levels: 46 / 58 / 72 / 88 with range 46 / 130 / 260 / 700', () => {
  const lv = A.moves['412S'].charge.levels;
  eq(lv.map((l) => l.at).join(','), '0,12,24,38', 'charge thresholds');
  eq(lv.map((l) => l.wave.range).join(','), '46,130,260,700', 'ranges');
  const cast = (holdLen, gap, x1 = 300) => {
    const g = fresh();
    place(g, x1, x1 + gap);
    run(g, (f) => (f === 2 ? { press: ['S'], hold: ['S', 'left'] } : f < 2 + holdLen ? { hold: ['S', 'left'] } : {}), null, 150);
    return { hit: g.hits[0] ? g.hits[0].dmg : 0, hits: g.hits.length, state: g.p1.state };
  };
  eq(cast(0, 30).hit, 46, 'tap: 46');
  eq(cast(0, 140).hit, 0, 'tap range 46 misses at gap 140');
  eq(cast(24, 120).hit, 58, 'hold 24: 58 at gap 120');
  eq(cast(24, 240).hit, 0, 'hold 24 range 130 misses at gap 240');
  eq(cast(38, 200).hit, 72, 'hold 38: 72 at gap 200');
  eq(cast(38, 380).hit, 0, 'hold 38 range 260 misses at gap 380');
  eq(cast(48, 400).hit, 88, 'hold 48: 88 at gap 400');
  eq(cast(48, 690).hit, 88, 'full screen at gap 690');
  eq(cast(48, 1100, 100).hit, 0, 'misses past the full-screen reach');
  // The charge caps at max 44 held frames and fires by itself.
  const a = cast(56, 400);
  const b = cast(90, 400);
  eq(a.hit, 88, 'released at 56');
  eq(b.hit, 88, 'auto-released at 90');
  ok(a.state === 'idle' && b.state === 'idle', 'both end idle');
});

test('412S is a low wave: blocked by crouch block, beaten by jump; no armor vs pressure', () => {
  // Crouch block: chip only.
  {
    const g = fresh();
    place(g, 400, 440);
    run(g, (f) => (f === 2 ? { press: ['S'], hold: ['left'] } : f < 5 ? { hold: ['left'] } : {}), () => ({ hold: ['down', 'right'] }), 80);
    ok(g.p2.maxHealth - g.p2.health < 46 && g.hits.length === 0, 'crouch block takes chip only: ' + (g.p2.maxHealth - g.p2.health));
    ok(g.p2.maxHealth - g.p2.health > 0, 'chip is applied');
  }
  // Standing block (no down): the low wave hits.
  {
    const g = fresh();
    place(g, 400, 440);
    run(g, (f) => (f === 2 ? { press: ['S'], hold: ['left'] } : f < 5 ? { hold: ['left'] } : {}), () => ({ hold: ['right'] }), 80);
    eq(g.hits.length, 1, 'standing block does not stop the low wave');
  }
  // Jump: the wave passes underneath.
  {
    const g = fresh();
    place(g, 400, 440);
    let jumped = false;
    run(g, (f) => (f === 2 ? { press: ['S'], hold: ['left'] } : f < 5 ? { hold: ['left'] } : {}), (f) => (f === 2 ? { press: ['up'] } : {}), 60, (gg) => { if (gg.p2.y > 40) jumped = true; });
    ok(jumped, 'foe jumped');
    eq(g.hits.length, 0, 'no hit while airborne');
  }
  // No armor: a light poke during the startup interrupts the stomp.
  {
    const g = fresh(A);
    place(g, 400, 462);
    let p1Stun = false;
    run(g, (f) => (f === 2 ? { press: ['left', 'S'], hold: ['left'] } : f < 4 ? { hold: ['left'] } : {}), (f) => (f === 3 ? { press: ['L'] } : {}), 60, (gg) => { if (gg.p1.state === 'hitstun') p1Stun = true; });
    ok(p1Stun, 'stomp startup is interrupted by a poke');
    eq(g.p1.maxHealth - g.p1.health, 29, 'full counter hit damage, no armor');
    ok(g.projectiles.length === 0 || g.projectiles.every((p) => p.owner !== g.p1), 'no wave came out');
  }
});

// ------------------------------------------------------------------ forward headbutt, vanish, burst

test('623S / j623S air headbutt sends her forward and hits for 80', () => {
  const g = fresh();
  place(g, 400, 462);
  let x0 = null;
  let xMax = 0;
  run(g, (f) => (f === 2 ? { press: ['right', 'S'], hold: ['right'] } : f < 5 ? { hold: ['right'] } : {}), null, 70, (gg) => {
    if (x0 === null && gg.p1.move && gg.p1.move.id === '623S') x0 = gg.p1.x;
    xMax = Math.max(xMax, gg.p1.x);
  });
  ok(x0 !== null, '623S came out');
  ok(xMax - x0 >= 100, 'travels forward: ' + Math.round(xMax - x0) + ' px');
  ok(g.hits.some((h) => h.move === '623S' && h.dmg === 80), 'ground headbutt hits for 80: ' + hitStr(g));
  const a = fresh();
  place(a, 400, 580);
  let airId = null;
  let ax0 = null;
  let axMax = 0;
  run(a, (f) => {
    if (f === 2) return { press: ['up'], hold: ['right'] };
    if (f === 24) return { press: ['right', 'S'], hold: ['right'] };
    if (f > 2 && f < 28) return { hold: ['right'] };
    return {};
  }, null, 90, (gg) => {
    if (gg.p1.move && (gg.p1.move.id === 'j623S' || gg.p1.move.id === '623S')) {
      airId = gg.p1.move.id;
      if (ax0 === null) ax0 = gg.p1.x;
    }
    axMax = Math.max(axMax, gg.p1.x);
  });
  ok(airId !== null, 'air headbutt came out: ' + airId);
  ok(axMax - ax0 >= 60, 'air headbutt travels forward: ' + Math.round(axMax - ax0));
  ok(a.hits.some((h) => h.move === 'j623S' || h.move === '623S'), 'air headbutt hits: ' + hitStr(a));
});

test('VANISH is HAT-TIP DODGE: one bar (100 drive), 110 px away; BURST is STAMPEDE SHOVE', () => {
  eq(A.driveCosts.vanish, 100, 'pack vanish cost 100 = one bar');
  eq(A.moves.VANISH.name, 'HAT-TIP DODGE', 'restyled name');
  eq(A.moves.VANISH.warp.away, 110, 'warp 110');
  eq(A.driveVanish.text, 'HAT-TIP DODGE', 'on-screen text');
  eq(A.moves.VANISH.warp.text, 'HAT-TIP DODGE', 'warp text');
  eq(A.moves.BURST.name, 'STAMPEDE SHOVE', 'burst restyled');
  const g = fresh();
  place(g, 400, 462);
  g.p1.drive = 100;
  let x0 = null;
  let x1 = null;
  run(g, (f) => {
    const p = g.p1;
    if (f === 2) return { press: ['H'] };
    if (p.state === 'attack' && p.move && p.move.id === '5H' && p.connected && p.moveFrame - p.contactFrame === 3) {
      x0 = p.x;
      return { press: ['D'], hold: ['left'] };
    }
    return {};
  }, null, 90, (gg) => {
    if (x1 === null && gg.p1.move && gg.p1.move.id === 'VANISH') x1 = gg.p1.x;
  });
  ok(x0 !== null && x1 !== null, 'back + D after a hit gave VANISH');
  near(x0 - g.p1.x, 110, 0.6, 'warps 110 px away');
  eq(g.p1.state, 'idle', 'lands idle at the new spot');
  ok(g.p1.drive <= 15, 'spent the 100 drive bar (gain from the hit only): ' + Math.round(g.p1.drive));
  // No drive, no vanish.
  const n = fresh();
  place(n, 400, 700);
  n.p1.drive = 40;
  eq(n.p1.startVanish(n), false, 'denied under one bar');
  eq(n.p1.drive, 40, 'drive untouched on denial');
  ok(!n.p1.move, 'no move started');
});

// ------------------------------------------------------------------ Level 3

test('SP3 starts the applejack-sp3 cinematic only when the opening strike connects', () => {
  const trySp3 = (mode) => {
    const g = fresh();
    const gap = mode === 'whiff' ? 200 : 70;
    place(g, 400, 400 + gap);
    g.p1.meter = mode === 'nom' ? 100 : 300;
    let cine = null;
    let mv = null;
    run(g, (f) => (f === 2 ? { press: ['P', 'H'] } : {}), (f) => (mode === 'block' && f >= 2 ? { hold: ['right'] } : {}), 45, (gg) => {
      if (gg.p1.move) mv = gg.p1.move.id;
      if (gg.cinematic && !cine) cine = gg.cinematic;
    });
    return { cine, mv, g };
  };
  const hit = trySp3('hit');
  ok(hit.cine && hit.cine.level === 3 && hit.cine.shot === 'applejack-sp3', 'clean hit starts the L3 shot: ' + JSON.stringify(hit.cine));
  eq(hit.mv, 'SP3', 'move is SP3');
  eq(hit.g.p1.meter, 0, 'costs 3 bars');
  eq(hit.g.p2.maxHealth - hit.g.p2.health, 0, 'opening touch deals no damage: the cinematic pays the 300');
  eq(hit.g.stats.hits, 0, 'opening touch is not counted as a normal hit');
  const blk = trySp3('block');
  eq(blk.cine, null, 'blocked SP3 does not start the cinematic');
  ok(blk.g.p2.state === 'blockstun' || blk.g.p2.maxHealth - blk.g.p2.health === 3, 'blocked: chip 3');
  eq(blk.g.p2.maxHealth - blk.g.p2.health, 3, 'blocked SP3 chip');
  const wh = trySp3('whiff');
  eq(wh.cine, null, 'whiffed SP3 does not start the cinematic');
  eq(wh.mv, 'SP3', 'SP3 was attempted');
  const nom = trySp3('nom');
  eq(nom.cine, null, 'under 3 bars: no cinematic');
  eq(nom.mv, '5H', 'under 3 bars the button gives 5H');
});

test('SP3 shot data: 280 frames, five shots, cut-in 40f, 4 apple-rain + 1 stampede = 300, knockdown', () => {
  const data = APPLEJACK_SP3;
  eq(data.frames, 280, 'about 280 frames: ' + data.frames);
  eq(data.level, 3, 'level 3');
  eq(data.cost, 3, 'cost 3 bars');
  eq(data.damage, 300, 'damage 300');
  const bounds = [0, 40, 90, 170, 230, 280];
  eq(data.shots.length, 5, 'five shots');
  data.shots.forEach((s, i) => {
    eq(s.from, bounds[i], `shot ${i} starts at ${bounds[i]}`);
    eq(s.to, bounds[i + 1], `shot ${i} ends at ${bounds[i + 1]}`);
  });
  eq(data.name, 'SWEET APPLE ACRES STAMPEDE', 'move name on the cut-in card');
  ok(data.shots[0].camera && data.shots[0].camera.cut === true, 'shot 1 carries the cut-in card camera');
  eq(data.shots[0].to - data.shots[0].from, 40, 'cut-in card lasts 40 frames');
  const hits = data.hits;
  eq(hits.length, 5, 'five hits');
  const rain = hits.filter((h) => h.at >= 90 && h.at < 170);
  const stamp = hits.filter((h) => h.at >= 230 && h.at < 280);
  eq(rain.length, 4, 'four apple-rain hits in shot 3');
  eq(stamp.length, 1, 'one stampede hit in shot 5');
  eq(rain.reduce((a, h) => a + h.dmg, 0) + stamp.reduce((a, h) => a + h.dmg, 0), 300, 'hits sum to 300');
  const subs = (data.events || []).filter((e) => e.type === 'subtitle');
  eq(JSON.stringify(subs.map((e) => e.text)), JSON.stringify([
    'WE CAN DO THIS THE EASY WAY, OR THE FARM WAY.',
    'HERE COMES THE HARVEST!',
    "ALL IN A DAY'S WORK.",
  ]), 'subtitle lines');
  for (const s of subs) ok(typeof s.voice === 'string' && A.voice && A.voice[s.voice], 'subtitle voice id stored: ' + s.voice);
  ok(Array.isArray(REPLAYS) && REPLAYS.some((r) => r.id === 'applejack-sp3'), 'debug replay registered');
  const shot = getShot('applejack-sp3');
  ok(shot && shot.data === data || (shot && shot.frames === 280) || (shot && shot.id === 'applejack-sp3'), 'shot registry resolves applejack-sp3');
});

test('cinematic-test.mjs passes for every shot (including applejack-sp3 full play-through)', () => {
  let out = '';
  try {
    out = execFileSync(process.execPath, ['tools/cinematic-test.mjs'], { encoding: 'utf8', timeout: 120000 });
  } catch (e) {
    throw new Error('cinematic-test failed: ' + (e.stdout || '') + (e.stderr || ''));
  }
  ok(out.includes('all checks passed'), 'cinematic-test PASS line missing');
  ok(/PASS\s+applejack-sp3: the foe lost exactly 300/.test(out), 'applejack-sp3 damage check missing');
  ok(/PASS\s+applejack-sp3: .*knockdown/.test(out), 'applejack-sp3 knockdown check missing');
});

// ------------------------------------------------------------------ sample combos

test('combo 1: 5L > 5M > 5H > 236S', () => {
  const g = fresh();
  place(g, 400, 462);
  let phase = 0;
  run(g, (f) => {
    if (f === 2) return { press: ['L'] };
    const p = g.p1;
    if (p.state === 'attack' && p.move && p.connected) {
      const since = p.moveFrame - p.contactFrame;
      if (since === 3) {
        if (p.move.id === '5L') return { press: ['M'] };
        if (p.move.id === '5M') return { press: ['H'] };
        if (p.move.id === '5H') return { press: ['S'] };
      }
    }
    return {};
  }, null, 110);
  eq(g.hits.map((h) => h.move).join('>'), '5L>5M>5H>236S', 'all four connect');
  eq(g.stats.maxCombo, 4, 'true combo of 4 hits');
  ok(g.hits[3].dmg > 0, 'apple toss adds damage');
  eq(g.hits.map((h) => h.dmg).join(','), '22,37,60,30', 'scaled combo damage 149');
});

test('combo 2: 214S > 5M > 2H > jM > jH', () => {
  const g = fresh();
  place(g, 400, 500);
  let phase = 0;
  run(g, (f) => {
    const p = g.p1;
    if (f === 2) return { press: ['down', 'S'] };
    if (phase === 0 && p.state === 'attack' && p.move && p.move.id === '214S' && p.connected) { phase = 1; return {}; }
    if (phase === 1 && NEUT.has(p.state)) { phase = 2; return { press: ['M'] }; }
    if (phase === 2 && p.state === 'attack' && p.move && p.move.id === '5M' && p.connected && p.moveFrame - p.contactFrame === 3) { phase = 3; return { press: ['down', 'H'], hold: ['down'] }; }
    if (phase === 3 && p.state === 'attack' && p.move && p.move.id === '2H' && p.connected && p.moveFrame - p.contactFrame === 3) { phase = 4; return { press: ['up'], hold: ['up', 'right'] }; }
    if (phase === 4 && p.state === 'air') { phase = 5; return { press: ['M'], hold: ['right'] }; }
    if (phase === 5 && p.state === 'attack' && p.move && p.move.id === 'jM' && p.connected && p.moveFrame - p.contactFrame === 3) { phase = 6; return { press: ['H'] }; }
    return {};
  }, null, 170);
  eq(g.hits.map((h) => h.move).join('>'), '214S>5M>2H>jM>jH', 'all five connect');
  eq(g.stats.maxCombo, 5, 'true combo of 5 hits');
});

test('combo 3: 5M > 2H > jS > 623S', () => {
  const g = fresh();
  place(g, 500, 572);
  let phase = 0;
  let jumpF = 0;
  let endAt = 0;
  run(g, (f) => {
    const p = g.p1;
    if (f === 2) return { press: ['M'] };
    if (phase === 0 && p.state === 'attack' && p.move && p.move.id === '5M' && p.connected && p.moveFrame - p.contactFrame >= 3) {
      phase = 1;
      return { press: ['down', 'H'], hold: ['down'] };
    }
    if (phase === 1 && p.state === 'attack' && p.move && p.move.id === '2H' && p.connected && p.moveFrame - p.contactFrame >= 3) {
      phase = 2;
      return { press: ['up'], hold: ['up', 'right'] };
    }
    if (phase === 2 && p.state === 'air') {
      if (!jumpF) jumpF = f;
      if (f >= jumpF + 3) { phase = 3; return { press: ['S'] }; }
    }
    // After the apple drop ends (still airborne) the headbutt follows at once.
    if (phase === 3 && p.state !== 'attack' && p.move === null) {
      if (!endAt) endAt = f;
      if (f >= endAt) { phase = 4; return { press: ['right', 'S'], hold: ['right'] }; }
    }
    return {};
  }, null, 240);
  eq(g.hits.map((h) => h.move).join('>'), '5M>2H>jS>j623S', 'all four connect');
  eq(g.stats.maxCombo, 4, 'true combo of 4 hits');
  eq(g.hits.map((h) => h.dmg).join(','), '40,53,32,61', 'scaled damage 186');
});

test('combo 4 (corner): 2H > jH > 214S > 5H > SP1', () => {
  const g = fresh();
  place(g, STAGE_W - WALL - 80, STAGE_W - WALL - 20);
  g.p1.meter = 300;
  let phase = 0;
  let hit2H = 0;
  let jumpF = 0;
  const H_DELAY = 8;
  run(g, (f) => {
    const p = g.p1;
    if (f === 2) return { press: ['down', 'H'] };
    if (phase === 0 && p.state === 'attack' && p.move && p.move.id === '2H' && p.connected) { hit2H = f; phase = 1; }
    if (phase === 1 && p.state === 'attack' && p.move && p.move.id === '2H' && f >= hit2H + 5) { phase = 2; return { press: ['up'], hold: ['up', 'right'] }; }
    if (phase === 2 && p.state === 'air') {
      if (!jumpF) jumpF = f;
      if (f >= jumpF + H_DELAY) { phase = 3; return { press: ['H'] }; }
    }
    if (phase === 3 && p.state === 'attack' && p.move && p.move.id === 'jH' && p.connected) phase = 4;
    if (phase === 4 && NEUT.has(p.state)) { phase = 5; return { press: ['down', 'S'] }; }
    if (phase === 5 && p.state === 'attack' && p.move && p.move.id === '214S' && p.connected) phase = 6;
    if (phase === 6 && NEUT.has(p.state)) { phase = 7; return { press: ['H'] }; }
    if (phase === 7 && p.state === 'attack' && p.move && p.move.id === '5H' && p.connected && p.moveFrame >= p.contactFrame + 3) { phase = 8; return { press: ['P', 'L'] }; }
    return {};
  }, null, 240);
  eq(g.hits.map((h) => h.move).join('>'), '2H>jH>214S>5H>SP1', 'all five connect');
  eq(g.stats.maxCombo, 5, 'true combo of 5 hits');
  eq(g.hits[4].dmg, 88, 'SP1 is scaled to 88 as the fifth hit');
  // The jH press window is 4-10 frames after leaving the ground.
  const okDelays = [];
  for (const d of [3, 4, 5, 7, 10, 11]) {
    const h = fresh();
    place(h, STAGE_W - WALL - 80, STAGE_W - WALL - 20);
    let ph = 0;
    let h2 = 0;
    let jf = 0;
    run(h, (f) => {
      const p = h.p1;
      if (f === 2) return { press: ['down', 'H'] };
      if (ph === 0 && p.state === 'attack' && p.move && p.move.id === '2H' && p.connected) { h2 = f; ph = 1; }
      if (ph === 1 && p.state === 'attack' && p.move && p.move.id === '2H' && f >= h2 + 5) { ph = 2; return { press: ['up'], hold: ['up', 'right'] }; }
      if (ph === 2 && p.state === 'air') { if (!jf) jf = f; if (f >= jf + d) { ph = 3; return { press: ['H'] }; } }
      return {};
    }, null, 110);
    okDelays.push(d + ':' + (h.hits.length === 2 ? 'yes' : 'no'));
  }
  const got = okDelays.filter((s) => s.endsWith('yes')).map((s) => parseInt(s, 10));
  ok(got.includes(4) && got.includes(5) && got.includes(7) && got.includes(10) && !got.includes(11), 'jH timing window: ' + okDelays.join(' '));
});

// ------------------------------------------------------------------ VFX / HUD / debug lab

test('VFX profile: hay, juice (red/green/gold), glint, warm rim, fire events, pooled farm bits', () => {
  const p = A.vfxProfile;
  ok(p && p.farm, 'farm profile present');
  eq(p.farm.juice.length, 3, 'three juice colours');
  eq(p.farm.juice.map((c) => c.toLowerCase()).join(','), '#e02b2b,#7bc043,#ffd34d', 'red, green, gold');
  ok(Array.isArray(p.farm.hayMoves) && p.farm.hayMoves.length >= 4, 'heavy normals kick up hay');
  ok(p.farm.glint, 'hat-tip glint colour');
  ok(A.theme && A.theme.rim, 'warm rim light colour: ' + (A.theme && A.theme.rim));
  ok(p.fire && p.fire.moveEvents, 'fire events for headbutts / stomps / supers');
  const v = new VFX();
  eq(v.farmBits.length, 180, 'pooled farm bits preallocated');
  v.juiceSplash(300, 50, 1, p.farm.juice);
  v.hayKick(300, 50, 1, p.farm.hay, 10);
  v.hatGlint(300, 70, p.farm.glint, 1);
  v.lassoPull({ x: 300, y: 0, facing: 1, char: A }, { x: 380, y: 0, facing: -1, char: TW }, 12);
  v.update();
  const on = v.farmBits.filter((b) => b.on).length;
  ok(on >= 15, 'pool particles activated: ' + on);
  eq(v.farmBits.length, 180, 'pool size never grows');
  eq(v.ropes.length, 1, 'rope drawn along the pull');
});

test('HUD: apple basket (3 pips) and rope cooldown icon data are wired', () => {
  eq(A.resource.style, 'basket', 'basket HUD style');
  eq(A.resource.segments, 3, 'three pips');
  eq(A.resource.emptyText, 'NO APPLES', 'empty text');
  eq(A.moves['214S'].whiffHud.icon, 'rope', 'rope icon');
  eq(A.moves['214S'].whiffHud.frames, 45, 'cooldown frames');
  const ui = fs.readFileSync('src/ui.js', 'utf8');
  ok(ui.includes('drawBasketGauge') && ui.includes('drawAppleIcon'), 'basket HUD drawing functions exist');
  ok(ui.includes('whiffCooldown'), 'rope cooldown HUD hook exists');
  const dbg = fs.readFileSync('src/debug.js', 'utf8');
  ok(dbg.includes('FX LAB') && dbg.includes('runFxLab'), 'FX LAB debug entry exists');
});

test('FX lab triggers all 19 effects without errors', () => {
  const g = fresh();
  place(g, 400, 700);
  const list = A.vfxProfile.fxLab;
  eq(list.length, 19, '19 lab entries');
  eq(new Set(list.map((e) => e.id)).size, 19, 'ids are unique');
  const vfx = new VFX();
  let cine = null;
  let spawned = 0;
  const game = {
    p1: g.p1, p2: g.p2, vfx, frame: 0, time: 0, mode: 'fight',
    camera: { shake() {}, shakeAmp: 0, shakeTimer: 0, x: 640, zoom: 1, yOffset: 0 },
    spawnProjectile: () => { spawned++; },
    startCinematic: (a, b, l) => { cine = l; },
  };
  const kinds = new Set();
  const before = { bits: 0, ropes: 0 };
  for (let i = 0; i < list.length; i++) {
    const id = runFxLab(game, A, i);
    eq(id, list[i].id, 'entry ' + i + ' returned its id');
    kinds.add(list[i].kind);
    vfx.update();
    eq(vfx.farmBits.length, 180, 'pool stays fixed after ' + id);
    if (list[i].kind === 'vfx') {
      const on = vfx.farmBits.filter((b) => b.on).length;
      ok(on > before.bits || vfx.ropes.length > before.ropes, id + ' put something in the pool');
      before.bits = on;
      before.ropes = vfx.ropes.length;
    }
    game.frame++;
  }
  ok(['profile', 'vfx', 'move', 'hud', 'sp3'].every((k) => kinds.has(k)), 'every entry kind covered: ' + [...kinds].join(','));
  eq(spawned, 1, 'APPLE TOSS BOUNCE entry throws an apple');
  eq(cine, 3, 'cinematic entry starts the Level 3 cinematic');
  eq(game.p1.moveCd['214S'], 45, 'rope cooldown entry sets the 45f cooldown');
  const hudEmpty = list.find((e) => e.kind === 'hud' && e.action === 'basketEmpty');
  ok(hudEmpty, 'basket empty entry exists');
});

// ------------------------------------------------------------------ AI

function aiMatch(opts) {
  const g = fresh(TW, { seed: opts.seed || 1 });
  place(g, opts.x1 === undefined ? 400 : opts.x1, opts.x2 === undefined ? 800 : opts.x2);
  if (opts.res !== undefined) g.p1.resource = opts.res;
  return g;
}

test('CPU Applejack stays close', () => {
  const g = aiMatch({ seed: 7, x1: 400, x2: 800 });
  const ai = new AIInput(g, g.p1, g.p2, 1);
  let sum = 0;
  let n = 0;
  let close = 0;
  for (let f = 0; f < 480 && !g.ended; f++) {
    ai.update();
    g.step(ai, null);
    const d = Math.abs(g.p2.x - g.p1.x);
    if (g.p1.state !== 'ko') { sum += d; n++; if (d < 110) close++; }
  }
  ok(sum / n < 160, 'average distance ' + Math.round(sum / n));
  ok(close / n > 0.5, 'within 110 px ' + Math.round((100 * close) / n) + '% of frames');
  ok(g.p2.maxHealth - g.p2.health >= 150, 'she deals damage: ' + Math.round(g.p2.maxHealth - g.p2.health));
});

test('CPU Applejack lassos a blocker\'s turtle and never spends the last apple at long range', () => {
  // Turtle: the foe holds down-back for 300 frames.
  {
    const g = aiMatch({ seed: 11, x1: 460, x2: 560 });
    const ai = new AIInput(g, g.p1, g.p2, 1);
    const block = new ScriptInput((f) => (f >= 2 ? { hold: ['down', 'right'] } : {}));
    let lasso = false;
    for (let f = 0; f < 300 && !g.ended; f++) {
      ai.update();
      g.step(ai, block);
      if (g.p1.state === 'attack' && g.p1.move && g.p1.move.id === '214S') lasso = true;
    }
    ok(lasso, 'CPU used 214S');
    ok(ai.decisions.some((d) => /LASSO ON TURTLE/.test(d)), 'note LASSO ON TURTLE: ' + ai.decisions.filter((d) => /LASSO/.test(d)).slice(0, 4).join(' | '));
  }
  // Last apple at long range: one apple at gap 460 for 60 frames -> no toss.
  {
    const g = aiMatch({ seed: 5, x1: 300, x2: 760, res: 1 });
    const ai = new AIInput(g, g.p1, g.p2, 1);
    let tossed = false;
    let apple = 0;
    for (let f = 0; f < 60 && !g.ended; f++) {
      ai.update();
      g.step(ai, null);
      if (g.p1.state === 'attack' && g.p1.move && g.p1.move.id === '236S') tossed = true;
      apple = Math.max(apple, g.projectiles.filter((p) => p.def.kind === 'apple').length);
    }
    eq(tossed, false, 'no 236S with the last apple at gap 460');
    eq(apple, 0, 'no apple thrown');
    ok(g.p1.resource >= 1, 'the last apple is kept: ' + g.p1.resource.toFixed(2));
  }
  // Two apples at range: she may toss, but never when only one is left.
  {
    const g = aiMatch({ seed: 5, x1: 300, x2: 760, res: 2 });
    const ai = new AIInput(g, g.p1, g.p2, 1);
    let toss = null;
    let bad = 0;
    for (let f = 0; f < 240 && !g.ended; f++) {
      const before = g.p1.resource;
      const dist = Math.abs(g.p2.x - g.p1.x);
      const prevMove = g.p1.move ? g.p1.move.id : null;
      ai.update();
      g.step(ai, null);
      const curMove = g.p1.move ? g.p1.move.id : null;
      if (curMove === '236S' && prevMove !== '236S') {
        if (toss === null) toss = { dist: Math.round(dist), res: before };
        if (dist > 170 && before < 2) bad++;
      }
    }
    ok(toss !== null, 'she tosses with a spare apple at range');
    eq(bad, 0, 'never tosses the last apple at range');
  }
});

test('CPU Applejack uses Back Buck (2H) against a cross-up', () => {
  const g = aiMatch({ seed: 3, x1: 500, x2: 560 });
  const ai = new AIInput(g, g.p1, g.p2, 1);
  g.p1.facing = 1;
  g.p2.x = g.p1.x - 55;
  g.p2.facing = 1;
  let move = null;
  for (let f = 0; f < 3; f++) {
    ai.update();
    g.step(ai, null);
    if (g.p1.move) move = g.p1.move.id;
  }
  eq(move, '2H', 'anti-crossup move');
  ok(ai.decisions.some((d) => /BACK BUCK ANTI-CROSSUP/.test(d)), 'note BACK BUCK ANTI-CROSSUP: ' + ai.decisions.join(' | '));
});

test('CPU opponent jumps over the apple toss after a reaction delay', () => {
  const g = fresh(TW, { seed: 9 });
  place(g, 420, 700);
  const ai = new AIInput(g, g.p2, g.p1, 1);
  const i1 = new ScriptInput((f) => (f === 2 ? { press: ['S'] } : {}));
  let windAt = null;
  let jumpNoteAt = null;
  let hit = false;
  for (let f = 0; f < 170 && !g.ended; f++) {
    ai.update();
    g.step(i1, ai);
    if (windAt === null && ai.decisions.some((d) => /APPLE TOSS WIND-UP/.test(d))) windAt = f;
    if (jumpNoteAt === null && ai.decisions.some((d) => /JUMP OVER APPLE TOSS/.test(d))) jumpNoteAt = f;
    if (g.p2.health < g.p2.maxHealth) hit = true;
  }
  ok(windAt !== null, 'CPU saw the wind-up');
  ok(jumpNoteAt !== null, 'CPU jumped over the apple toss');
  const delay = jumpNoteAt - windAt;
  ok(delay >= 10 && delay <= 16, 'reaction delay 10-16 frames: ' + delay);
  eq(hit, false, 'the apple toss did not hit');
});

test('CPU opponent punishes a whiffed lasso after a reaction delay', () => {
  const g = fresh(TW, { seed: 13 });
  place(g, 500, 562);
  const ai = new AIInput(g, g.p2, g.p1, 1);
  const i1 = new ScriptInput((f) => (f === 2 ? { press: ['down', 'S'] } : {}));
  let whiffSeen = null;
  let stunAt = null;
  for (let f = 0; f < 90 && !g.ended; f++) {
    if (f === 1) g.p2.invulnTimer = 22; // wake-up invulnerability makes the lasso whiff at point blank
    ai.update();
    g.step(i1, ai);
    if (whiffSeen === null && g.p1.state === 'attack' && g.p1.move && g.p1.move.id === '214S' && !g.p1.connected && g.p1.moveFrame >= 17) whiffSeen = f;
    if (stunAt === null && g.p1.state === 'hitstun') stunAt = f;
  }
  const reactNote = ai.decisions.find((d) => /LASSO WHIFF - REACT IN/.test(d));
  ok(reactNote, 'react note logged: ' + ai.decisions.join(' | '));
  const delay = parseInt((reactNote.match(/IN (\d+)F/) || [])[1], 10);
  ok(delay >= 10 && delay <= 16, 'reaction delay 10-16 frames: ' + delay);
  ok(ai.decisions.some((d) => /PUNISH WHIFFED LASSO/.test(d)), 'punish decision logged');
  ok(whiffSeen !== null && stunAt !== null, 'whiff then punish');
  ok(stunAt - whiffSeen >= 10, 'punish landed ' + (stunAt - whiffSeen) + ' frames after the whiff was visible');
  ok(g.p1.maxHealth - g.p1.health > 0, 'Applejack was hit for ' + Math.round(g.p1.maxHealth - g.p1.health));
});

// ------------------------------------------------------------------ determinism, pressure, baselines

test('determinism: the same scripted inputs give the same state hash twice', () => {
  const script = (f) => {
    if (f === 2) return { press: ['L'] };
    if (f === 8) return { press: ['S'] };
    if (f === 40) return { press: ['down', 'S'] };
    if (f === 90) return { press: ['left', 'S'], hold: ['left'] };
    if (f === 96) return { press: ['up'], hold: ['right'] };
    if (f === 106) return { press: ['S'], hold: ['right'] };
    if (f === 130) return { press: ['P', 'M'] };
    return {};
  };
  const play = () => {
    const g = fresh(TW, { seed: 21 });
    place(g, 400, 540);
    g.p1.meter = 300;
    run(g, script, (f) => (f > 60 && f < 120 ? { hold: ['right'] } : {}), 260);
    return hashState(g, 260);
  };
  const a = play();
  const b = play();
  eq(a, b, 'state hashes match');
  ok(typeof a === 'string' && a.length > 8, 'hash is a string');
});

test('no infinite combo or inescapable setup within 300 frames of scripted input', () => {
  const pat = [
    ['L'], ['M'], ['H'], ['down', 'L'], ['down', 'M'], ['down', 'H'],
    ['down', 'right', 'S'], ['down', 'S'], ['right', 'S'], ['left', 'S'],
  ];
  const mash = (f) => {
    const keys = pat[Math.floor((f - 1) / 6) % pat.length];
    return f % 6 === 1 ? { press: keys, hold: keys.filter((k) => k === 'down' || k === 'right' || k === 'left') } : {};
  };
  const g = fresh(TW, { seed: 4 });
  place(g, 380, 436);
  g.p1.meter = 900;
  let maxHits = 0;
  let maxChain = 0;
  let biggestHit = 0;
  let longestStun = 0;
  let curStun = 0;
  let neutralFrames = 0;
  run(g, mash, (f) => (f % 90 < 44 ? { hold: ['left'] } : {}), 300, (gg) => {
    maxHits = Math.max(maxHits, gg.combo.hits || 0);
    maxChain = Math.max(maxChain, gg.combo.chain || 0);
    biggestHit = Math.max(biggestHit, gg.combo.damage || 0);
    const q = gg.p2;
    const stunned = q.state === 'hitstun' || q.state === 'launched' || q.state === 'blockstun' || q.state === 'knockdown';
    curStun = stunned && q.hitstop === 0 ? curStun + 1 : 0;
    longestStun = Math.max(longestStun, curStun);
    if (NEUT.has(q.state)) neutralFrames++;
  });
  ok(g.frame <= 302, 'ran the full window');
  ok(maxChain < 30, 'combo chain stays bounded: ' + maxChain);
  ok(biggestHit < 900, 'no single combo kills from full health: ' + biggestHit);
  ok(longestStun < 300, 'no 300-frame stun lock: longest ' + longestStun);
  ok(neutralFrames > 0 || g.p2.state === 'ko', 'the foe returns to neutral at least once: ' + neutralFrames + ' frames');
  void maxHits;
});

test('a mashed light cannot loop forever (same-move limit)', () => {
  const g = fresh(TW, { seed: 6 });
  place(g, 380, 436);
  let best = 0;
  run(g, (f) => (f % 4 === 1 ? { press: ['L'] } : {}), null, 200, (gg) => { best = Math.max(best, gg.combo.chain || 0); });
  ok(best <= TUNE.sameMoveLimit * 2 + 2, 'same-move limit holds: chain ' + best);
});

test('engine baseline: existing character state hashes are unchanged', () => {
  let out = '';
  try {
    out = execFileSync(process.execPath, ['tools/engine-baseline.mjs'], { encoding: 'utf8', timeout: 180000 });
  } catch (e) {
    throw new Error('engine-baseline failed: ' + (e.stdout || '') + (e.stderr || ''));
  }
  ok(out.includes('PASS existing character state hashes unchanged'), 'engine baseline PASS line missing');
});

test('reisen baseline: existing character state hashes are unchanged', () => {
  let out = '';
  try {
    out = execFileSync(process.execPath, ['tools/reisen-baseline.mjs'], { encoding: 'utf8', timeout: 180000 });
  } catch (e) {
    throw new Error('reisen-baseline failed: ' + (e.stdout || '') + (e.stderr || ''));
  }
  ok(out.includes('PASS existing character state hashes unchanged'), 'reisen baseline PASS line missing');
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) {
  console.log('FAILURES:');
  for (const f of fails) console.log('  - ' + f);
  process.exit(1);
}
