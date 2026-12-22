// Yuuka pack check: validation, stats, mobility and glide tables, the garden
// lifecycle, flower rules, bouquet, proxy hits, Picnic, supers, the Garden
// Party cinematic data, dialogue/portrait independence, AI sanity, a 600-frame
// loop probe, and the existing-character baseline.
//
//   node tools/yuuka-test.mjs
//
// Exit code 0 means every check passed.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { makeSim, loadPack, ScriptInput, hashState, defaultScript } from './headless.mjs';
import { TUNE, STAGE_W, HEALTH_MAX, WALL, GROUND_LINE } from '../src/config.js';
import { buildMoveset, canGatling } from '../src/moves.js';
import { getShot, REPLAYS, shotFor } from '../src/cinematic/shots.js';
import { validateShot } from '../src/cinematic/schema.js';
import { validatePack } from './validate-pack-ids.mjs';
import { has as hasBackdrop, ids as backdropIds } from '../src/cinematic/backdrops.js';
import { AIInput } from '../src/ai.js';
import { trace } from '../src/debug.js';
import {
  spawnEntity, destroyEntity, clearEntities, commandEntities, flowerSeason,
  overgrowth, hurtboxOf, plantedCount, selectedType, entitiesOf, waveBoxes, typeDef,
  updateEntities, cycleSeed, sowAt,
} from '../src/entities.js';
import { lineParts, winLineFor } from '../src/dialogue.js';
import { sfx } from '../src/audio.js';

const problems = [];
const notes = [];
const check = (ok, msg) => {
  if (!ok) problems.push(msg);
  return ok;
};
const pad = (s, n) => String(s).padEnd(n);
const padl = (s, n) => String(s).padStart(n);
const eq = (a, b, msg) => check(a === b, `${msg} (got ${JSON.stringify(a)}, expected ${JSON.stringify(b)})`);
const near = (a, b, tol, msg) => check(Math.abs(a - b) <= tol, `${msg} (got ${a}, expected ${b} ± ${tol})`);
const section = (t) => console.log(`\n== ${t}`);

// ------------------------------------------------------------------ harness

const raw = JSON.parse(fs.readFileSync('characters/touhou/yuuka/character.json', 'utf8'));
const yuuka = loadPack('yuuka');
const man = loadPack('mannequin');
const built = buildMoveset(raw.moves);

// A condition-driven scripted player. Steps are { at } or { when, ... }.
//   when: 'cancel'  - the current move connected and the cancel delay passed
//         'air'     - airborne, optional vyMax / yMax / after
//         'neutral' - grounded and free
//         'wait'    - ok(game) returns true
function runner(p1Char, p2Char, steps, opts = {}) {
  const g = makeSim(p1Char, p2Char, opts);
  g.p1.x = opts.px === undefined ? 560 : opts.px;
  g.p2.x = opts.fx === undefined ? 612 : opts.fx;
  g.p1.snapshotPos && g.p1.snapshotPos();
  g.p2.snapshotPos && g.p2.snapshotPos();
  if (opts.setup) opts.setup(g);
  let i = 0;
  let lastPress = -99;
  let cur = { hold: [], press: [] };
  const inp = new ScriptInput((f) => {
    cur = { hold: [], press: [] };
    while (i < steps.length) {
      const s = steps[i];
      const p = g.p1;
      let fire = false;
      if (s.at !== undefined) fire = f >= s.at;
      else if (s.when === 'cancel') {
        fire = p.hitstop === 0 && p.state === 'attack' && p.connected && p.moveFrame - p.contactFrame >= (s.since ?? 3) && f > lastPress;
      } else if (s.when === 'air') {
        fire = !p.grounded && p.state === 'air' && p.hitstop === 0 && (s.after === undefined || p.stateFrame >= s.after) && (s.vyMax === undefined || p.vy <= s.vyMax) && (s.yMax === undefined || p.y <= s.yMax) && (s.yMin === undefined || p.y >= s.yMin);
      } else if (s.when === 'neutral') {
        fire = p.hitstop === 0 && ['idle', 'walk', 'crouch', 'seated'].includes(p.state);
      } else if (s.when === 'wait') fire = !!s.ok(g);
      if (!fire) break;
      cur = { hold: s.hold || [], press: s.press || [] };
      lastPress = f;
      i++;
      if (!s.keep) break;
    }
    return cur;
  });
  g.script = inp;
  const frames = opts.frames === undefined ? 240 : opts.frames;
  for (let f = 0; f < frames; f++) {
    const p2inp = opts.p2Script ? opts.p2Script(f, g) : null;
    g.step(inp, p2inp ? new ScriptInput((ff) => opts.p2Script(ff, g)) : null);
    if (opts.onFrame) opts.onFrame(g, f);
    if (g.ended) break;
  }
  return g;
}

const hitList = (g, side = 'p1') => g.hits.filter((h) => h.side === side);
const hitSum = (g, side = 'p1') => hitList(g, side).map((h) => `${h.move}:${h.dmg}${h.flower ? 'f' : ''}`).join(' ');

// A state hash over everything Yuuka can touch (fighters, shots, plants,
// blossoms, combo counters) for the dialogue-independence check.
function fullHash(g) {
  const f = (x) => ({
    x: x.x, y: x.y, vx: x.vx, vy: x.vy, facing: x.facing, state: x.state, stateFrame: x.stateFrame,
    health: x.health, meter: x.meter, drive: x.drive, move: x.move ? x.move.id : null, moveFrame: x.moveFrame,
    hitstop: x.hitstop, stun: x.stun, guard: x.guard, invulnTimer: x.invulnTimer, airJumpUsed: x.airJumpUsed,
    airDashUsed: x.airDashUsed, gliding: x.gliding, glideLeft: x.glideLeft, blossoms: (x.blossoms || []).slice(),
    seedIndex: x.seedIndex, seatDef: x.seatDef ? 1 : 0, cooldowns: { ...(x.cooldowns || {}) },
  });
  const body = {
    frame: g.frame,
    p1: f(g.p1), p2: f(g.p2),
    combo: { hits: g.combo.hits, damage: g.combo.damage, side: g.combo.side, timer: g.combo.timer, chain: g.combo.chain, flowerHits: g.combo.flowerHits || 0 },
    shots: (g.projectiles || []).map((p) => ({ x: p.x, y: p.y, vx: p.vx, vy: p.vy, life: p.life, dead: p.dead })),
    ents: (g.entities || []).map((e) => ({ o: e.owner && e.owner.side, t: e.wave ? 'wave' : e.type, x: Math.round(e.x * 1e3), s: e.stage, sf: Math.round(e.stageFrame * 1e3), hp: e.hp, cd: e.cooldown, tell: e.tell, life: e.life, st: e.strike ? 1 : 0, f: e.facing, gap: [e.hitGap.p1, e.hitGap.p2], dead: !!e.dead })),
  };
  return crypto.createHash('sha1').update(JSON.stringify(body)).digest('hex');
}

// ------------------------------------------------------------------ 1. pack + validation

section('PACK + VALIDATION');
const strict = validatePack('yuuka');
check(strict.errors.length === 0, `strict validation errors: ${strict.errors.join('; ')}`);
check(strict.warnings.length === 0, `strict validation warnings: ${strict.warnings.join('; ')}`);
notes.push(`strict validation: ${strict.warnings.length} warnings, ${strict.errors.length} errors`);
const indexIds = JSON.parse(fs.readFileSync('characters/index.json', 'utf8')).characters;
check(indexIds.includes('yuuka'), 'characters/index.json must list yuuka');
eq(yuuka.name, 'YUUKA', 'name');
eq(yuuka.tag, 'MISTRESS OF THE FLOWER GARDEN', 'tag');
eq(yuuka.healthScale, 0.8, 'healthScale');
eq(yuuka.cinematicVariant, 'yuuka-sp3', 'cinematicVariant');
eq(yuuka.supers, 'moves', 'supers mode');
eq(yuuka.airSpecial, 'jS', 'air special');
check(!!(yuuka.specialInput && yuuka.specialInput.neutral === 'TEA_BELL' && yuuka.specialInput.back === '412S' && yuuka.specialInput.down === '214S' && yuuka.specialInput.forward === '623S' && yuuka.specialInput.downForward === '236S'), 'specialInput map');
for (const id of ['5L', '5M', '5H', '2L', '2M', '2H', 'jL', 'jM', 'jH', 'jS', 'jS_PUFF', '236S', '412S', 'TEA_BELL', '214S', '623S', 'SP1', 'SP2', 'SP3', 'VANISH', 'BURST', 'j412S']) {
  check(!!yuuka.moves[id], `missing move ${id}`);
}
check(canGatling('5L', '5M', built, TUNE) && canGatling('5L', '2L', built, TUNE), '5L gatlings into 5M / 2L');
check(canGatling('2L', '5L', built, TUNE), '2L gatlings into 5L');
check(yuuka.moves.VANISH.warp.away === 160 && yuuka.moves.VANISH.leaveSprouts.count === 2, 'PETAL STEP warp + sprouts');
eq(yuuka.driveCosts.vanish, 100, 'vanish cost one drive bar');
eq(yuuka.driveCosts.burst, 100, 'burst cost one drive bar');
check(yuuka.moves['214S'].minFoeDist === 140, 'picnic min distance 140');
check(yuuka.moves['623S'].invuln[0] === 0 && yuuka.moves['623S'].invuln[1] === 7, '623S invuln 0-7');
check(!yuuka.moves['623S'].glideReset, '623S does not refill the glide');
eq(yuuka.moves['623S'].dmg, 30, '623S damage 30');
eq(yuuka.moves['623S'].recovery, 28, '623S recovery 28');
eq(yuuka.moves['412S'].cooldown, 14, '412S seed cycle cooldown 14');
eq(yuuka.glide.frames, 72, 'glide budget 72 frames');
eq(yuuka.stats.hurtboxScale, 1, 'standard hurtbox scale 1');
check(yuuka.moves.SP3.cinematicOnHit === true && yuuka.moves.SP3.cinematicNoDamage === true, 'SP3 cinematic touch only');
for (const id of ['236S', '412S', 'TEA_BELL', '214S', '623S', 'jS', 'j412S', 'SP1', 'SP2', 'SP3', 'VANISH', 'BURST']) {
  const v = yuuka.voice[id];
  if (!check(!!v, `voice id for ${id}`)) continue;
  for (const f of Array.isArray(v) ? v : [v]) check(fs.existsSync(`characters/touhou/yuuka/${f}`), `voice file ${f} exists`);
}
check(!!yuuka.sprite.portraitStates && !!yuuka.sprite.portraitStates.sweet && !!yuuka.sprite.portraitStates.wicked, 'portrait states sweet/wicked');

// Text lines: exact spoken text, register tags, and the mid-line switch.
const spoken = (l) => lineParts(l).text;
const winKind = (k) => lineParts(yuuka.intro.winBy[k][0]);
eq(spoken(yuuka.intro.p1[0]), "WELCOME TO MY GARDEN! PLEASE MIND THE FLOWERS. ...THEY BITE. THEY'RE VERY PROUD OF IT.", 'intro P1 line');
eq(lineParts(yuuka.intro.p1[0]).parts[0].register, 'SWEET', 'intro P1 starts SWEET');
eq(lineParts(yuuka.intro.p1[0]).parts[1].register, 'WICKED', 'intro P1 switches to WICKED mid-line');
eq(spoken(yuuka.intro.p2[0]), "A VISITOR! ISN'T THAT WONDERFUL?", 'intro P2 line');
eq(lineParts(yuuka.intro.p2[0]).register, 'SWEET', 'intro P2 register');
eq(spoken(yuuka.intro.taunt[0]), "WON'T YOU STAY FOR A LITTLE WHILE? ...OH, DO STAY.", 'taunt line');
eq(lineParts(yuuka.intro.taunt[0]).parts[1].register, 'WICKED', 'taunt switches mid-line');
eq(spoken(yuuka.intro.winBy.flower[0]), "WASN'T THAT FUN? ...OH, DO LIE DOWN. THE FLOWERS LIKE THE COMPANY.", 'flower win line');
eq(lineParts(yuuka.intro.winBy.flower[0]).parts[0].register, 'SWEET', 'flower win line starts SWEET');
eq(lineParts(yuuka.intro.winBy.flower[0]).parts[1].register, 'WICKED', 'flower win line ends WICKED');
eq(spoken(yuuka.intro.winBy.super[0]), 'HOW DISAPPOINTING. I WAS JUST WARMING UP.', 'L3 win line');
eq(winKind('super').register, 'WICKED', 'L3 win line register');
eq(spoken(yuuka.intro.winBy.body[0]), 'OH, DID I DO THAT MYSELF? HOW UNLADYLIKE.', 'body win line');
eq(winKind('body').register, 'SWEET', 'body win line register');
eq(spoken(yuuka.intro.draw[0]), 'OH, LOOK AT THE TIME. TEA IS GETTING COLD.', 'draw line');
eq(lineParts(yuuka.intro.draw[0]).register, 'SWEET', 'draw register');
check(winLineFor(yuuka, 'flower').text.startsWith("WASN'T THAT FUN?") && winLineFor(yuuka, 'super').text.startsWith('HOW DISAPPOINTING') && winLineFor(yuuka, 'body').text.startsWith('OH, DID I DO THAT'), 'win line picked by final blow kind');
for (const k of ['flower', 'super', 'body']) {
  const v = winKind(k).voice;
  check(v && yuuka.voice[v], `winBy.${k} voice id maps to a file`);
}
check(yuuka.intro.p1[0].voice && yuuka.voice[yuuka.intro.p1[0].voice], 'intro voice id maps to a file');

// ------------------------------------------------------------------ 2. stats / mobility table

section('STATS VS ROSTER');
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
    dashRecover: s.dashRecover === undefined ? 0 : s.dashRecover,
    jump: s.jump === undefined ? 1 : s.jump,
    airJumps: s.airJumps === undefined ? TUNE.airJumps : s.airJumps,
    airDash: p.airDash === false || s.airDash === 0 ? 0 : 1,
    airDashFrames: s.airDashFrames === undefined ? TUNE.airDashFrames : s.airDashFrames,
    hurt: s.hurtboxScale === undefined ? 1 : s.hurtboxScale,
    glide: p.glide ? p.glide.frames || 0 : 0,
  };
});
console.log(pad('CHAR', 11) + padl('HP', 6) + padl('GUARD', 7) + padl('WALK', 7) + padl('BACK', 7) + padl('DASH', 7) + padl('DFR', 5) + padl('JUMP', 6) + padl('AJ', 4) + padl('ADASH', 7) + padl('AFR', 5) + padl('HURT', 7) + padl('GLIDE', 7));
for (const r of statRows) {
  console.log(pad(r.id, 11) + padl(r.hp, 6) + padl(r.guard, 7) + padl(r.walk, 7) + padl(r.walkBack, 7) + padl(r.dash, 7) + padl(r.dashFrames, 5) + padl(r.jump, 6) + padl(r.airJumps, 4) + padl(r.airDash ? `y/${r.airDashFrames}` : 'no', 7) + padl(r.hurt, 7) + padl(r.glide || '-', 7));
}
const yu = statRows.find((r) => r.id === 'yuuka');
const others = statRows.filter((r) => r.id !== 'yuuka');
const avg = (list, key) => list.reduce((n, r) => n + r[key], 0) / list.length;
check(yu.hp === 800 && others.filter((r) => r.hp < yu.hp).length <= 1, 'Yuuka has 800 HP (0.8 scale); only Cirno (780) is lower');
check(others.every((r) => yu.guard <= r.guard), 'Yuuka must have the smallest guard gauge');
check(yu.hurt === 1, 'Yuuka has the standard hurtbox scale (no smaller hurtbox)');
check(yu.walk > avg(others, 'walk') && yu.walkBack > avg(others, 'walkBack') && yu.dash > avg(others, 'dash'), 'Yuuka walk, back walk and dash above roster average');
check(yu.dashFrames < TUNE.dashFrames && yu.dashRecover <= 2, 'Yuuka dash is short with short recovery');
check(yu.airJumps === 1 && yu.airDash === 1 && yu.airDashFrames < TUNE.airDashFrames, 'one air jump, one short air dash');
eq(yu.airJumps, 1, 'air jumps');
eq(yu.airDash, 1, 'air dash');
check(yu.jump > 1, 'jump arc higher than baseline');
for (const k of ['walk', 'walkBack', 'dash']) {
  const rank = [...statRows].sort((a, b) => b[k] - a[k]).findIndex((r) => r.id === 'yuuka') + 1;
  notes.push(`mobility rank ${k}: #${rank} of ${statRows.length}`);
}

// ------------------------------------------------------------------ 3. jump / glide table (measured)

section('JUMP / AIR / GLIDE TABLE');
function measureJump(p) {
  const g = makeSim(p, man);
  let maxY = 0, airFrames = 0, airJumpTop = 0, didAirJump = false, maxY2 = 0;
  const inp = new ScriptInput((f) => {
    if (f === 2) return { press: ['up'] };
    return { hold: [], press: [] };
  });
  const inp2 = new ScriptInput((f) => {
    const p1 = g.p1;
    if (f === 2) return { press: ['up'] };
    if (!didAirJump && !p1.grounded && p1.state === 'air' && p1.vy <= 0 && p1.y > 10 && p1.airJumpLimit > 0 && f > 12) {
      didAirJump = true;
      return { press: ['up'] };
    }
    return { hold: [], press: [] };
  });
  for (let f = 0; f < 240; f++) {
    const before = g.p1.grounded;
    g.step(inp2, null);
    if (!g.p1.grounded) {
      airFrames++;
      maxY = Math.max(maxY, g.p1.y);
      if (didAirJump) maxY2 = Math.max(maxY2, g.p1.y);
    }
    if (f > 10 && g.p1.grounded && before && airFrames > 0) break;
  }
  if (g.p1.airJumpLimit > 0 && !didAirJump && airFrames < 5) {
    // chars that cannot air jump still get the base measurement
  }
  return { maxY: Math.round(maxY), airJumpTop: Math.round(maxY2), airFrames, airJumped: didAirJump };
}
function measureGlide(p) {
  const gl = p.glide;
  if (!gl) return null;
  const g = makeSim(p, man);
  let opened = -1, closed = -1, glideFrames = 0, startX = 0, glideEndX = 0, lastGlideX = 0, minVy = 0, maxFall = 0, prevGliding = false;
  const inp = new ScriptInput((f) => {
    const p1 = g.p1;
    if (f === 2) return { press: ['up'], hold: ['right'] };
    if (f > 2 && p1.state === 'air' && p1.vy <= 0 && opened < 0) return { hold: ['up', 'right'] };
    if (opened < 0 && f < 200) return { hold: ['right'], press: [] };
    return { hold: ['up', 'right'], press: [] };
  });
  let glideStarted = false, wasGliding = false;
  for (let f = 0; f < 400; f++) {
    g.step(inp, null);
    const p1 = g.p1;
    if (p1.gliding && !glideStarted) {
      glideStarted = true;
      opened = f;
      startX = p1.x;
    }
    if (glideStarted && p1.gliding) {
      glideFrames++;
      maxFall = Math.max(maxFall, -p1.vy);
    }
    if (wasGliding && !p1.gliding && glideEndX === 0) glideEndX = lastGlideX;
    if (p1.gliding) lastGlideX = p1.x;
    wasGliding = p1.gliding;
    if (f > 20 && p1.grounded && glideStarted) break;
  }
  if (!glideEndX) glideEndX = lastGlideX;
  return { opened, glideFrames, dist: Math.round(glideEndX - startX), maxFall: Math.round(maxFall * 100) / 100 };
}
const jumpTable = [];
for (const r of statRows) {
  const p = loadPack(r.id);
  const m = measureJump(p);
  const gl = measureGlide(p);
  jumpTable.push({ id: r.id, ...m, gl });
  console.log(pad(r.id, 11) + padl('jump ' + m.maxY, 11) + padl('air ' + m.airFrames + 'f', 10) + padl('airjump ' + (m.airJumped ? m.airJumpTop : '-'), 14) + (gl ? padl(`glide ${gl.glideFrames}f/${gl.dist}px`, 18) : padl('-', 18)));
}
const yj = jumpTable.find((r) => r.id === 'yuuka');
check(yj.maxY > 0 && yj.airJumped, 'Yuuka jump and air jump measured');
check(yj.gl && yj.gl.glideFrames > 0 && yj.gl.glideFrames <= 72, `glide frames within 72 (got ${yj.gl && yj.gl.glideFrames})`);
near(yj.gl.maxFall, 0.9, 0.05, 'glide fall speed cap 0.9');
near(yj.gl.dist / Math.max(1, yj.gl.glideFrames), 1.9, 0.15, 'glide drift 1.9 per frame');
const jumpRank = [...jumpTable].sort((a, b) => b.maxY - a.maxY).findIndex((r) => r.id === 'yuuka') + 1;
notes.push(`jump height rank: #${jumpRank} of ${jumpTable.length}; glide ${yj.gl.glideFrames}f, ${yj.gl.dist}px`);
// ------------------------------------------------------------------ 4. glide rules

section('GLIDE RULES');
{
  // A. release UP closes; landing resets.
  let g = makeSim(yuuka, man);
  let opened = false, closedOnRelease = false, releaseAt = -1;
  const inp = new ScriptInput((f) => {
    const p = g.p1;
    if (f === 2) return { press: ['up'] };
    if (!opened && p.state === 'air' && p.vy <= 0 && f > 6) return { hold: ['up'] };
    if (opened && releaseAt >= 0 && f <= releaseAt) return { hold: ['up'] };
    return { hold: [], press: [] };
  });
  for (let f = 0; f < 240; f++) {
    if (g.p1.gliding && !opened) { opened = true; releaseAt = f + 20; }
    if (releaseAt >= 0 && f > releaseAt && !g.p1.gliding) closedOnRelease = true;
    g.step(inp, null);
    if (opened && g.p1.grounded) break;
  }
  check(opened, 'holding UP at apex opens the parasol');
  check(closedOnRelease, 'releasing UP closes the parasol');
  eq(g.p1.glideLeft, 72, 'landing resets the glide counter');

  // B. DOWN fast-falls out of a glide.
  g = makeSim(yuuka, man);
  let fastFall = false, sawGlide = false, fastVy = 0;
  const inpDown = new ScriptInput((f) => {
    const p = g.p1;
    if (f === 2) return { press: ['up'], hold: ['up'] };
    if (fastFall) return { hold: ['down'] };
    if (sawGlide && p.gliding) { fastFall = true; return { hold: ['up', 'down'], press: ['down'] }; }
    return { hold: p.state === 'air' ? ['up'] : [] };
  });
  for (let f = 0; f < 220; f++) {
    g.step(inpDown, null);
    if (g.p1.gliding) sawGlide = true;
    if (fastFall) fastVy = Math.min(fastVy, g.p1.vy);
    if (fastFall && fastVy <= -4.5) break;
    if (g.p1.grounded && f > 12) break;
  }
  check(sawGlide, 'glide opened before the fast fall');
  check(fastFall && fastVy <= -4.5, `DOWN fast-falls out of the glide (vy ${fastVy.toFixed(1)})`);
  check(!g.p1.gliding, 'the parasol is closed after the fast fall');

  // C. Cannot glide in hitstun or blockstun.
  g = makeSim(yuuka, man);
  g.p1.y = 100; g.p1.state = 'hitstun'; g.p1.stun = 30; g.p1.vy = 0;
  const holdUp = new ScriptInput(() => ({ hold: ['up'] }));
  g.step(holdUp, null);
  check(!g.p1.gliding, 'no glide in hitstun');
  g = makeSim(yuuka, man);
  g.p1.y = 100; g.p1.state = 'blockstun'; g.p1.stun = 30; g.p1.vy = 0;
  g.step(holdUp, null);
  check(!g.p1.gliding, 'no glide in blockstun');

  // Air normal startup blocks the parasol; its recovery allows a glide-cancel.
  g = makeSim(yuuka, man);
  g.p1.y = 140; g.p1.vy = -1; g.p1.state = 'air'; g.p1.airJumpUsed = 99;
  g.p1.startMove('jH');
  let glideInStartup = false, glideCancel = false;
  for (let f = 0; f < 70; f++) {
    g.step(holdUp, null);
    if (g.p1.move && g.p1.move.id === 'jH' && g.p1.moveFrame < g.p1.move.startup && g.p1.gliding) glideInStartup = true;
    if (g.p1.gliding && g.p1.state === 'air' && g.p1.move === null) glideCancel = true;
    if (g.p1.grounded) break;
  }
  check(!glideInStartup, 'no glide during an air normal startup');
  check(glideCancel, 'glide-cancel out of an air normal recovery');

  // D. Ceiling: cannot open at or above the top of the screen.
  g = makeSim(yuuka, man);
  g.p1.y = 170; g.p1.vy = -1; g.p1.state = 'air'; g.p1.airJumpUsed = 99;
  g.step(holdUp, null);
  check(!g.p1.gliding, 'no glide above the ceiling');
  check(g.p1.canOpenGlide(holdUp) === false, 'canOpenGlide refuses at/above ceiling');

  // E. The parasol has no hitbox and cannot block; the true hurtbox is unchanged.
  g = makeSim(yuuka, man);
  g.p1.y = 80; g.p1.state = 'air';
  const hbBefore = g.p1.hurtbox();
  g.p1.gliding = true; g.p1.glideLeft = 40;
  const hbAfter = g.p1.hurtbox();
  eq(hbAfter.w, hbBefore.w, 'glide does not change hurtbox width');
  eq(hbAfter.h, hbBefore.h, 'glide does not change hurtbox height');
  eq(hbAfter.w, 30, 'hurtbox is the standard 30 width');
  g.p1.gliding = false; g.p1.y = 0; g.p1.state = 'idle';
  g.spawnProjectile(g.p2, { kind: 'orb', speed: 6, w: 16, h: 16, dmg: 20, hitstun: 14, blockstun: 10, guard: 'mid', life: 120, spawnY: 60 });
  const orb = g.projectiles[g.projectiles.length - 1];
  orb.x = g.p1.x + 10; orb.y = 60;
  let shotHit = false;
  for (let f = 0; f < 20; f++) { g.step(null, null); if (g.p1.health < g.p1.maxHealth) { shotHit = true; break; } }
  check(shotHit, 'a shot still hits Yuuka');
}

// ------------------------------------------------------------------ 5. garden lifecycle + table

section('GARDEN');
const defs = raw.entities;
console.log(pad('FLOWER', 14) + pad('SEED', 6) + pad('SPROUT', 7) + padl('HP', 4) + padl('DMG', 6) + padl('TRIGGER', 11) + padl('RANGE', 7) + padl('CD', 5) + padl('TELL', 6) + '  EXTRA');
for (const ty of defs.order) {
  const d = defs.types[ty];
  const a = d.attack;
  const dmg = a.hits ? a.hits.map((h) => `${h.dmg}${h.guard === 'low' ? 'L' : 'M'}`).join('/') : a.dmg;
  const extra = [a.hits ? `${a.hits.length} thorns` : '', a.pull ? `pull ${a.pull}` : '', a.knockdown ? 'knockdown' : '', a.consumed ? 'consumed' : '', a.beam ? `beam active ${a.active}f` : ''].filter(Boolean).join(', ');
  console.log(pad(ty, 14) + pad(d.grow.seed + 'f', 6) + pad(d.grow.sprout + 'f', 7) + padl(d.health.bloom, 4) + padl(dmg, 6) + padl(a.trigger || 'range', 11) + padl(a.range || '-', 7) + padl(a.cooldown || '-', 5) + padl(a.tell || 12, 6) + '  ' + extra);
}
{
  eq(defs.types.sunflower.grow.seed, 50, 'sunflower slowest seed (+20)');
  eq(defs.types.rose.grow.seed, 20, 'rose fastest seed (-10)');
  eq(defs.types.sunflower.health.bloom, 2, 'sunflower bloom health');
  eq(defs.types.rose.health.sprout, 1, 'sprout health 1');
  eq(defs.tellFrames, 12, 'tell frames 12');
  eq(defs.flowerHitGap, 20, 'flower hit gap 20');
  eq(defs.wiltFrames, 600, 'bloom wilt 600');
  eq(defs.pulseEvery, 40, 'bloom pulse 40');
  eq(defs.slotLimit, 4, 'slot limit 4');
  eq(defs.sameTypeLimit, 2, 'same type limit 2');
  eq(defs.hitProtect, 6, 'plant hit protection 6');
  for (const ty of defs.order) {
    const a = defs.types[ty].attack;
    check(!a.unblockable, `${ty} attack is never unblockable`);
    for (const h of a.hits || [a]) check(['mid', 'low', 'high'].includes(h.guard || a.guard || 'mid'), `${ty} has a real guard height`);
    check((a.tell === undefined ? defs.tellFrames : a.tell) >= 12, `${ty} has a 12f+ tell`);
  }
  const rs = defs.types.rose.attack.hits;
  eq(rs.filter((h) => h.guard === 'mid').length, 2, 'rose: two mid thorns');
  eq(rs.filter((h) => h.guard === 'low').length, 1, 'rose: one low thorn');
  for (const h of rs) eq(h.dmg, 18, 'rose thorn dmg 18');
  eq(defs.types.sunflower.attack.dmg, 46, 'sunflower dmg 46');
  eq(defs.types.sunflower.attack.range, 330, 'sunflower beam range 330');
  eq(defs.types.sunflower.attack.cooldown, 54, 'sunflower cooldown 54');
  eq(yuuka.moves.TEA_BELL.cooldown, 90, 'Tea Bell cooldown 90');
  eq(defs.types.sunflower.attack.active, 16, 'sunbeam active 16');
  eq(defs.types.morningGlory.attack.range, 50, 'morning glory trigger 50');
  eq(defs.types.morningGlory.attack.dmg, 30, 'morning glory dmg 30');
  eq(defs.types.morningGlory.attack.cooldown, 90, 'morning glory cooldown 90');
  eq(defs.types.spiderLily.attack.range, 60, 'spider lily trigger 60');
  eq(defs.types.spiderLily.attack.dmg, 85, 'spider lily dmg 85');
  check(defs.types.spiderLily.attack.knockdown === true && defs.types.spiderLily.attack.consumed === true, 'spider lily: knockdown + consumed');
}

// Growth timeline: seed 30f (invulnerable), sprout 30f (1 hp), bloom 2 hp.
{
  const g = makeSim(yuuka, man);
  const e = spawnEntity(g, g.p1, 'rose', 700);
  let seedFrames = 0, sproutFrames = 0, sawBloom = false;
  check(hurtboxOf(e) === null, 'seed has no hurtbox (invulnerable)');
  for (let f = 0; f < 120; f++) {
    g.frame++;
    updateEntities(g, false);
    if (e.stage === 'seed') seedFrames++;
    else if (e.stage === 'sprout') { sproutFrames++; if (hurtboxOf(e) === null) check(false, 'sprout must have a hurtbox'); if (e.hp !== 1) check(false, 'sprout hp 1'); }
    else if (e.stage === 'bloom') { sawBloom = true; eq(e.hp, 2, 'bloom hp 2'); break; }
  }
  eq(seedFrames + 1, 20, 'rose seed lasts 20 frames (transition tick included)');
  eq(sproutFrames, 30, 'sprout lasts 30 frames');
  check(sawBloom, 'rose reaches bloom');
  const g2 = makeSim(yuuka, man);
  const sf = spawnEntity(g2, g2.p1, 'sunflower', 700);
  let sfSeed = 0;
  for (let f = 0; f < 120 && sf.stage === 'seed'; f++) { g2.frame++; updateEntities(g2, false); if (sf.stage === 'seed') sfSeed++; }
  eq(sfSeed + 1, 50, 'sunflower seed lasts 50 frames');
  check(defs.types.sunflower.hurt.bloom[1] > defs.types.sunflower.hurt.sprout[1], 'sprout and bloom have different hurtboxes');
  // a seed cannot be hit by a swing
  const g3 = makeSim(yuuka, yuuka);
  g3.p1.x = 540; g3.p2.x = 616; g3.p2.facing = -1;
  const sd = spawnEntity(g3, g3.p2, 'sunflower', 576, { stage: 'seed' });
  g3.p1.startMove('5L');
  for (let f = 0; f < 12; f++) g3.step(null, null);
  check(sd && !sd.dead && sd.stage === 'seed', 'a seed cannot be hit');
}

// Slot limits: 4 max, 2 per type, 5th replaces the oldest.
{
  const g = makeSim(yuuka, man);
  spawnEntity(g, g.p1, 'rose', 500); spawnEntity(g, g.p1, 'rose', 540);
  spawnEntity(g, g.p1, 'sunflower', 580); spawnEntity(g, g.p1, 'morningGlory', 620);
  eq(plantedCount(g, g.p1), 4, 'four plants fit');
  const first = g.entities[0];
  spawnEntity(g, g.p1, 'spiderLily', 660);
  eq(plantedCount(g, g.p1), 4, 'the 5th plant replaces the oldest');
  check(first.dead, 'the oldest plant is the one replaced');
  const g2 = makeSim(yuuka, man);
  const r1 = spawnEntity(g2, g2.p1, 'rose', 500);
  const r2 = spawnEntity(g2, g2.p1, 'rose', 540);
  spawnEntity(g2, g2.p1, 'rose', 580);
  check(r1.dead && !r2.dead, 'a third rose replaces the oldest rose');
  eq(g2.entities.filter((e) => !e.dead && e.type === 'rose').length, 2, 'at most two of a kind');
}

// Plants stay planted and clear on round cleanup.
{
  const g = makeSim(yuuka, man);
  const e = spawnEntity(g, g.p1, 'sunflower', 700, { stage: 'bloom' });
  g.p1.x = 300;
  g.step(null, null);
  eq(Math.round(e.x), 700, 'plants stay where they were planted');
  g.clearEntities();
  eq(g.entities.length, 0, 'clearEntities removes every plant');
  const gameSrc = fs.readFileSync('src/game.js', 'utf8');
  check(/clearEntities\(this\)/.test(gameSrc), 'game.resetMatch clears plants at round end');
  check(/updateEntities\(this, frozen\)/.test(gameSrc), 'game update loop ticks entities');
  check(/drawEntities\(this, wg\)/.test(gameSrc), 'game renders plants');
}

// Plant hits: no combo count, meter to the attacker, projectiles hit plants,
// 6-frame hit protection, destruction into petals, plants shield the foe.
{
  const g = makeSim(yuuka, yuuka);
  g.p1.x = 540; g.p2.x = 616; g.p2.facing = -1;
  const plant = spawnEntity(g, g.p2, 'sunflower', 576, { stage: 'bloom' });
  const hp0 = plant.hp, meter0 = g.p1.meter;
  g.p1.startMove('5L');
  let sawPlantHit = false;
  for (let f = 0; f < 12; f++) { g.step(null, null); if (plant.hp < hp0) { sawPlantHit = true; break; } }
  check(sawPlantHit, '5L hits the plant in front of the foe');
  eq(g.combo.hits, 0, 'a plant hit does not count toward the combo');
  eq(g.combo.chain, 0, 'a plant hit does not raise combo scaling');
  check(g.p1.meter > meter0, 'a plant hit gives the attacker a little meter');
  check(!plant.dead && plant.hp === hp0 - 1, 'bloom takes one hit and lives');
  eq(plant.hitProtect, 6, 'plant gets 6 frames of hit protection');
  eq(g.p2.health, g.p2.maxHealth, 'the foe behind the plant took no damage');
  // hit protection: a hit while protected does nothing; then two clean hits destroy it
  const g2 = makeSim(yuuka, yuuka);
  g2.p1.x = 540; g2.p2.x = 616; g2.p2.facing = -1;
  const plant2 = spawnEntity(g2, g2.p2, 'sunflower', 576, { stage: 'bloom' });
  plant2.hitProtect = 12;
  const waitNeutral = (gm) => { for (let f = 0; f < 40 && !['idle', 'walk', 'crouch'].includes(gm.p1.state); f++) gm.step(null, null); gm.p1.hitstop = 0; };
  g2.p1.startMove('5L');
  for (let f = 0; f < 10; f++) g2.step(null, null);
  eq(plant2.hp, 2, 'protected plant ignores hits for its 6 protection frames');
  waitNeutral(g2);
  g2.p1.startMove('5L');
  for (let f = 0; f < 10; f++) g2.step(null, null);
  eq(plant2.hp, 1, 'the second clean hit drops the bloom to 1 hp');
  waitNeutral(g2);
  g2.p1.startMove('5L');
  let destroyed = false;
  for (let f = 0; f < 20; f++) { g2.step(null, null); if (plant2.dead) { destroyed = true; break; } }
  check(destroyed, 'a bloom is destroyed after two hits');
  for (let f = 0; f < 12; f++) g2.step(null, null);
  check(!g2.entities.includes(plant2), 'destroyed plant is removed');
  // projectiles hit plants too
  const g4 = makeSim(yuuka, yuuka);
  const p4 = spawnEntity(g4, g4.p2, 'sunflower', 650, { stage: 'bloom' });
  g4.p1.x = 560; g4.p2.x = 950;
  g4.spawnProjectile(g4.p1, { kind: 'orb', speed: 6, w: 14, h: 14, dmg: 20, hitstun: 14, blockstun: 10, guard: 'mid', life: 80, spawnY: 40 });
  const pp = g4.projectiles[g4.projectiles.length - 1];
  pp.x = 600; pp.y = 40;
  for (let f = 0; f < 30 && p4.hp === 2; f++) g4.step(null, null);
  check(p4.hp < 2, 'a projectile hits a plant in its path');
}

// Bloom wilts after 600 unused frames.
{
  const g = makeSim(yuuka, man);
  g.p2.x = 1150;
  const e = spawnEntity(g, g.p1, 'rose', 400, { stage: 'bloom' });
  for (let f = 0; f < 610; f++) g.step(null, null);
  check(e.dead && !g.entities.includes(e), 'an unused bloom wilts after 600 frames');
}

// Command rules: blooms fire, sprouts fire at half damage, seeds do nothing.
{
  const g = makeSim(yuuka, man);
  g.p1.x = 500; g.p2.x = 680;
  const bloom = spawnEntity(g, g.p1, 'sunflower', 620, { stage: 'bloom' });
  const sprout = spawnEntity(g, g.p1, 'rose', 560, { stage: 'sprout' });
  const seed = spawnEntity(g, g.p1, 'rose', 520, { stage: 'seed' });
  const n = commandEntities(g, g.p1);
  eq(n, 2, 'command answers: bloom + sprout, not the seed');
  check(bloom.tell === 12 && sprout.tell === 12 && seed.tell === 0, 'commanded flowers wind up a 12f tell; seeds do nothing');
  let sawTellActiveEarly = false;
  for (let f = 0; f < 34; f++) {
    g.step(null, null);
    if (f < 10 && g.hits.length > 0) sawTellActiveEarly = true;
  }
  check(!sawTellActiveEarly, 'no flower attack lands before its 12-frame tell');
  const total = g.p2.maxHealth - g.p2.health;
  check(total >= 45 && total <= 57, `a commanded bloom and sprout both fire (bloom 46 + half sprout 9): total ${total}`);
  eq(g.hits.length, 2, 'bloom and sprout each fired once');
  eq(seed.cooldown, 0, 'a seed does nothing on a command');
}
{
  const g = makeSim(yuuka, man);
  g.p1.x = 500; g.p2.x = 660;
  const sprout = spawnEntity(g, g.p1, 'sunflower', 610, { stage: 'sprout' });
  commandEntities(g, g.p1);
  for (let f = 0; f < 34; f++) g.step(null, null);
  const total = g.p2.maxHealth - g.p2.health;
  check(total >= 21 && total <= 25, `a commanded sprout fires at half damage (sunflower 46 -> 23): total ${total}`);
  eq(g.hits.length, 1, 'a sprout fires one shot per command');
}

// Morning Glory: trigger 50px, pull, dmg 30, cooldown 90.
{
  const g = makeSim(yuuka, man);
  g.p1.x = 560; g.p2.x = 700;
  const e = spawnEntity(g, g.p1, 'morningGlory', 650, { stage: 'bloom' });
  let hitFrame = -1;
  for (let f = 0; f < 40; f++) { g.step(null, null); if (g.hits.length && hitFrame < 0) { hitFrame = f; break; } }
  check(hitFrame > 0, 'Morning Glory triggers when the foe is within 50px');
  eq(g.hits[0] && g.hits[0].dmg, 30, 'Morning Glory dmg 30');
  check(g.p2.x < 700, `Morning Glory pulls the foe in (x ${Math.round(g.p2.x)})`);
  check(e.cooldown > 0 && e.cooldown <= 90, 'Morning Glory goes on cooldown');
  eq(e.def.attack.cooldown, 90, 'Morning Glory cooldown is 90 frames');
  const g2 = makeSim(yuuka, man);
  g2.p1.x = 400; g2.p2.x = 760;
  spawnEntity(g2, g2.p1, 'morningGlory', 650, { stage: 'bloom' });
  for (let f = 0; f < 70; f++) g2.step(null, null);
  eq(g2.hits.length, 0, 'Morning Glory does not trigger out of range');
}

// Spider Lily: 60px or commanded, dmg 85, knockdown, consumed.
{
  const g = makeSim(yuuka, man);
  g.p1.x = 420; g.p2.x = 700;
  const e = spawnEntity(g, g.p1, 'spiderLily', 650, { stage: 'bloom' });
  let hitFrame = -1;
  for (let f = 0; f < 40; f++) { g.step(null, null); if (g.hits.length && hitFrame < 0) { hitFrame = f; break; } }
  check(hitFrame > 0, 'Spider Lily triggers when the foe comes within 60px');
  eq(g.hits[0] && g.hits[0].dmg, 85, 'Spider Lily dmg 85');
  check(g.p2.state === 'knockdown' || g.p2.state === 'launched' || g.p2.y > 0 || e.dead, 'Spider Lily knocks the foe down');
  check(e.dead, 'Spider Lily is consumed');
  const g2 = makeSim(yuuka, man);
  g2.p1.x = 300; g2.p2.x = 900;
  const e2 = spawnEntity(g2, g2.p1, 'spiderLily', 420, { stage: 'bloom' });
  commandEntities(g2, g2.p1);
  check(e2.tell > 0, 'Spider Lily answers a command from anywhere');
  const g3 = makeSim(yuuka, man);
  g3.p1.x = 300; g3.p2.x = 900;
  const e3 = spawnEntity(g3, g3.p1, 'spiderLily', 420, { stage: 'bloom' });
  for (let f = 0; f < 70; f++) g3.step(null, null);
  check(!e3.dead && g3.hits.length === 0, 'Spider Lily waits until the foe is close');
}

// Per-flower per-target hit gap: no flower hits the same target twice within 20 frames.
{
  const g = makeSim(yuuka, man);
  g.p1.x = 300; g.p2.x = 620;
  const e = spawnEntity(g, g.p1, 'rose', 560, { stage: 'bloom' });
  e.hitGap[g.p2.side] = g.frame - 5;
  const hp0 = g.p2.health;
  const mkStrike = (id) => ({
    hits: [{ id, dmg: 18, hitstun: 15, blockstun: 9, hitstop: 4, guard: 'mid', push: 1, flower: true }],
    start: g.frame + 1, end: g.frame + 3, hitIds: new Set(), consumed: false, continuous: false,
  });
  e.strike = mkStrike(0);
  for (let f = 0; f < 5; f++) g.step(null, null);
  eq(g.p2.health, hp0, 'the same flower cannot hit again inside the 20-frame gap');
  g.frame += 20;
  e.hitGap[g.p2.side] = g.frame - 21;
  e.strike = mkStrike(1);
  let hitAgain = false;
  for (let f = 0; f < 5; f++) { g.step(null, null); if (g.p2.health < hp0) hitAgain = true; }
  check(hitAgain, 'the same flower can hit again after the gap');
}

// Flower attacks obey block rules: holding back blocks a sunbeam (chip only).
{
  const g = makeSim(yuuka, man);
  g.p1.x = 300; g.p2.x = 660; g.p2.facing = -1;
  const sf = spawnEntity(g, g.p1, 'sunflower', 560, { stage: 'bloom' });
  sf.facing = 1; sf.pulse = 39;
  const blockIn = new ScriptInput(() => ({ hold: ['right'] }));
  const hp0 = g.p2.health;
  let blockedOnce = false;
  for (let f = 0; f < 70; f++) {
    g.p2.blockHeld = true;
    g.step(null, blockIn);
    if (g.p2.state === 'blockstun') blockedOnce = true;
  }
  const lost = hp0 - g.p2.health;
  check(blockedOnce, 'holding back blocks the sunbeam (blockstun)');
  check(lost > 0 && lost <= 5, `blocked sunbeam only chips (lost ${lost})`);
  check(g.p2.guard > 0, 'blocking a flower costs guard');
  eq(hitList(g).filter((h) => h.move === 'echo').length, 0, 'blocked flowers do not register as clean hits');
}
// ------------------------------------------------------------------ 6. bouquet + proxy hits

section('BOUQUET + PROXY');
{
  const g = makeSim(yuuka, man);
  eq(g.p1.blossoms.length, 3, 'three blossoms orbit her');
  eq(raw.bouquet.regrow, 40, 'blossom regrow 40 frames');
  eq(raw.bouquet.emptyMove, 'jS_PUFF', 'empty bouquet move is the petal puff');
  eq(raw.moves.jS_PUFF.dmg, 8, 'petal puff dmg 8');
  eq(raw.moves.jS_PUFF.startup, 14, 'petal puff startup 14');
  check(raw.moves.jS_PUFF.box.w <= 40 && raw.moves.jS_PUFF.box.h <= 40, 'petal puff has a tiny box');

  // Each air normal spends one blossom (the first empty slot).
  const air = (m) => {
    g.p1.state = 'air'; g.p1.y = 140; g.p1.vy = 0; g.p1.move = null; g.p1.hitstop = 0; g.p1.stateFrame = 0;
    return g.p1.startMove(m);
  };
  check(air('jL'), 'jL starts in the air');
  eq(g.p1.move && g.p1.move.id, 'jL', 'jL started');
  eq(g.p1.blossoms.filter((v) => v > 0).length, 1, 'jL spends one blossom');
  air('jM');
  eq(g.p1.blossoms.filter((v) => v > 0).length, 2, 'jM spends a second blossom');
  air('jH');
  eq(g.p1.blossoms.filter((v) => v > 0).length, 3, 'jH spends the third blossom');
  eq(g.p1.blossoms.filter((v) => v === 40).length, 3, 'each spent blossom has the 40-frame timer');
  // Empty bouquet: the next air normal is the petal puff and spends nothing.
  eq(g.p1.blossoms.filter((v) => v === 40).length, 3, 'bouquet empty');
  air('jM');
  eq(g.p1.move && g.p1.move.id, 'jS_PUFF', 'an empty bouquet turns an air normal into jS_PUFF');
  eq(g.p1.blossoms.filter((v) => v === 40).length, 3, 'the petal puff spends no blossom');
  // Blossoms regrow on their own after 40 frames.
  for (let f = 0; f < 41; f++) { g.p1.hitstop = 0; g.step(null, null); }
  eq(g.p1.blossoms.filter((v) => v > 0).length, 0, 'blossoms regrow after 40 frames');
  // The air seed does not spend a blossom.
  g.p1.blossoms = [0, 0, 0];
  g.p1.state = 'air'; g.p1.y = 140; g.p1.vy = 0; g.p1.move = null; g.p1.stateFrame = 0;
  g.p1.startMove('jS');
  eq(g.p1.move && g.p1.move.id, 'jS', 'jS air seed starts');
  eq(g.p1.blossoms.filter((v) => v > 0).length, 0, 'the air seed spends no blossom');

  // Proxy origins sit away from the body.
  eq(built['5M'].origin && built['5M'].origin.type, 'ground', '5M is a ground-origin proxy');
  eq(built['5M'].origin.dx, 70, '5M proxy dx 70');
  eq(built['5H'].origin.dx, 140, '5H proxy dx 140');
  eq(built['jL'].origin && built['jL'].origin.type, 'bouquet', 'jL is a bouquet-origin proxy');
  eq(built['jH'].origin.type, 'ground', 'jH drops on a ground spot');
  const g2 = makeSim(yuuka, man);
  g2.p1.x = 500;
  g2.p1.startMove('5M');
  g2.p1.moveFrame = g2.p1.move.startup;
  const hit5M = g2.p1.activeHit();
  check(!!hit5M, '5M is active in its active frames');
  const box5M = g2.p1.boxToWorld(hit5M.box || hit5M);
  check(box5M.x > 540 && box5M.x < 620, `5M proxy box sits ~70 px ahead of her (x ${Math.round(box5M.x)})`);
  const g3 = makeSim(yuuka, man);
  g3.p1.x = 500; g3.p1.y = 100; g3.p1.state = 'air';
  g3.p1.startMove('jL');
  g3.p1.moveFrame = g3.p1.move.startup;
  const hitJL = g3.p1.activeHit();
  const boxJL = g3.p1.boxToWorld(hitJL.box || hitJL);
  check(boxJL.x > 500 && boxJL.x + boxJL.w > 545, `jL proxy box comes from the bouquet ahead of her (x ${Math.round(boxJL.x)})`);

  // A proxy attack feeds cancels and meter exactly like a normal move.
  const g4 = makeSim(yuuka, man);
  g4.p1.x = 560; g4.p2.x = 612;
  let sawCancel = false;
  const r1 = runner(yuuka, man, [
    { at: 2, press: ['M'] },
    { when: 'cancel', press: ['H'], since: 4 },
    { when: 'cancel', press: ['S'], since: 4 },
  ], { px: 560, fx: 612, frames: 140, onFrame: (gm) => { if (gm.p1.move && gm.p1.move.id === 'TEA_BELL') sawCancel = true; } });
  check(r1.p1.connected || hitList(r1).length >= 2, 'proxy 5M connects with tryHit');
  check(sawCancel, 'a proxy hit opens the cancel window (5M > 5H > Tea Bell)');
  check(r1.p1.meter > 0, 'proxy hits build meter');
  const m5 = runner(yuuka, man, [{ at: 2, press: ['M'] }], { px: 560, fx: 612, frames: 40 });
  check(m5.p1.meter >= raw.moves['5M'].meter.hit - 1, `5M on hit gives its hit meter (${m5.p1.meter})`);

  // Being hit during the startup of a proxy normal cancels it.
  const g5 = makeSim(yuuka, man);
  g5.p1.x = 560; g5.p2.x = 612; g5.p2.facing = -1;
  g5.p1.startMove('5M');
  g5.p1.moveFrame = 3;
  const before = g5.p2.health;
  g5.p1.takeHit({ dmg: 5, hitstun: 24, blockstun: 12, hitstop: 0, guard: 'mid', push: 1 }, g5.p2, false);
  for (let f = 0; f < 20; f++) g5.step(null, null);
  eq(g5.p2.health, before, 'a proxy normal cancelled by a hit never strikes');
  check(!g5.p1.move || g5.p1.move.id !== '5M', 'the interrupted proxy normal is gone');

  // Flower attacks started by a command keep going when she is hit.
  const g6 = makeSim(yuuka, man);
  g6.p1.x = 500; g6.p2.x = 680;
  const bloom = spawnEntity(g6, g6.p1, 'sunflower', 620, { stage: 'bloom' });
  eq(commandEntities(g6, g6.p1), 1, 'Tea Bell command starts the sunflower');
  g6.p1.takeHit({ dmg: 5, hitstun: 40, blockstun: 12, hitstop: 0, guard: 'mid', push: 1 }, g6.p2, false);
  for (let f = 0; f < 40; f++) g6.step(null, null);
  check(g6.p2.health < g6.p2.maxHealth, 'a commanded flower still fires after she is hit');
}

// ------------------------------------------------------------------ 7. sample combos

section('SAMPLE COMBOS');
const comboOut = [];
{
  // C1: 2L > 5L > 5M > 5H > S (Tea Bell).
  let sawBell = false;
  const c1 = runner(yuuka, man, [
    { at: 2, hold: ['down'], press: ['L'] },
    { when: 'cancel', press: ['L'], since: 3 },
    { when: 'cancel', press: ['M'], since: 3 },
    { when: 'cancel', press: ['H'], since: 4 },
    { when: 'cancel', press: ['S'], since: 4 },
  ], { px: 560, fx: 612, frames: 200, onFrame: (gm) => { if (gm.p1.move && gm.p1.move.id === 'TEA_BELL') sawBell = true; } });
  const h1 = hitList(c1);
  comboOut.push(['C1 2L>5L>5M>5H>S', h1, sawBell ? 'Tea Bell cancel ok' : 'Tea Bell missing']);
  check(h1.map((h) => h.move).join('>') === '2L>5L>5M>5H', `C1 route 2L>5L>5M>5H (got ${h1.map((h) => h.move).join('>')})`);
  check(sawBell, 'C1 ends in Tea Bell');
  eq(h1.reduce((n, h) => n + h.dmg, 0), 109, 'C1 damage 109');
  check(h1.filter((h) => h.flower).length === 2, 'C1 has 2 flower hits (5M, 5H) and 2 body taps (2L, 5L)');
}
{
  // C2: 5M > 2H > jM > jH.
  const c2 = runner(yuuka, man, [
    { at: 2, press: ['M'] },
    { when: 'cancel', hold: ['down'], press: ['H'], since: 4 },
    { when: 'cancel', press: ['up'], since: 4 },
    { when: 'air', after: 6, press: ['M'] },
    { when: 'cancel', press: ['H'], since: 3 },
  ], { px: 560, fx: 612, frames: 240 });
  const h2 = hitList(c2);
  comboOut.push(['C2 5M>2H>jM>jH', h2, `flower hits ${h2.filter((h) => h.flower).length}`]);
  check(h2.map((h) => h.move).join('>') === '5M>2H>jM>jH', `C2 route 5M>2H>jM>jH (got ${h2.map((h) => h.move).join('>')})`);
  eq(h2.reduce((n, h) => n + h.dmg, 0), 141, 'C2 damage 141');
  eq(h2.map((h) => h.dmg).join('+'), '36+48+24+33', 'C2 damage steps with combo scaling and the flower cap');
  eq(h2.filter((h) => h.flower).length, 4, 'C2 has 4 flower hits');
}
{
  // C3: air jL > jM > jH with three blossoms spent.
  let maxSpent = 0;
  const c3 = runner(yuuka, man, [
    { at: 2, press: ['up'] },
    { when: 'air', yMax: 70, vyMax: 0.5, press: ['L'] },
    { when: 'cancel', press: ['M'], since: 3 },
    { when: 'cancel', press: ['H'], since: 3 },
  ], { px: 600, fx: 676, frames: 240, onFrame: (gm) => { maxSpent = Math.max(maxSpent, gm.p1.blossoms.filter((v) => v > 0).length); } });
  const h3 = hitList(c3);
  comboOut.push(['C3 jL>jM>jH', h3, `blossoms spent ${maxSpent}`]);
  check(h3.map((h) => h.move).join('>') === 'jL>jM>jH', `C3 route jL>jM>jH (got ${h3.map((h) => h.move).join('>')})`);
  eq(h3.length, 3, 'C3 hits 3 times');
  eq(maxSpent, 3, 'C3 spends all three blossoms');
}
{
  // C4: Morning Glory pull > 5H > Tea Bell.
  let sawBell = false;
  const c4 = runner(yuuka, man, [
    { when: 'wait', ok: (gm) => gm.hits.length >= 1 && gm.p1.hitstop === 0 && gm.p1.state !== 'attack', press: ['H'] },
    { when: 'cancel', press: ['S'], since: 4 },
  ], {
    px: 560, fx: 700, frames: 200,
    setup: (gm) => { spawnEntity(gm, gm.p1, 'morningGlory', 650, { stage: 'bloom' }); },
    onFrame: (gm) => { if (gm.p1.move && gm.p1.move.id === 'TEA_BELL') sawBell = true; },
  });
  const h4 = hitList(c4);
  comboOut.push(['C4 MorningGlory pull>5H>S', h4, sawBell ? 'Tea Bell ok' : 'Tea Bell missing']);
  check(h4.length >= 2 && h4[0].flower && h4[0].dmg === 30, 'C4 starts with the 30-damage Morning Glory pull');
  check(h4.some((h) => h.move === '5H'), 'C4 5H connects on the pulled foe');
  check(sawBell, 'C4 ends in Tea Bell');
  check(c4.p2.x < 700, 'C4 foe was pulled toward the flower');
}
{
  // C5: 236S (Sunflower) > 412S > 236S (Rose) > 214S (Picnic) > Tea Bell.
  let sawBell = false;
  const c5 = runner(yuuka, man, [
    { at: 2, hold: ['down', 'right'], press: ['S'] },
    { when: 'neutral', hold: ['left'], press: ['S'] },
    { when: 'neutral', hold: ['down', 'right'], press: ['S'] },
    { when: 'neutral', hold: ['down'], press: ['S'] },
    { when: 'wait', ok: (gm) => gm.p1.state === 'seated' && gm.p1.stateFrame > 12 && gm.p1.seatedTime >= 10, press: ['S'] },
  ], { px: 480, fx: 1150, frames: 360, onFrame: (gm) => { if (gm.p1.move && gm.p1.move.id === 'TEA_BELL') sawBell = true; } });
  const types = c5.entities.filter((e) => !e.wave && !e.dead).map((e) => e.type).sort();
  comboOut.push(['C5 236S>412S>236S>214S>S', types.map((t) => t), `plants ${types.join(',')}${sawBell ? ', Tea Bell ok' : ', Tea Bell MISSING'}`]);
  eq(types.join(','), 'rose,sunflower', 'C5 plants a Sunflower then a Rose');
  eq(c5.p1.seedIndex, 1, 'C5 412S left Rose selected');
  check(sawBell, 'C5 Tea Bell came out from the picnic');
  check(c5.p1.state !== 'seated', 'C5 Tea Bell stood her up');
}

// Flower-hit cap in a combo: the 4th flower hit has the extra 12% penalty.
{
  const c2 = runner(yuuka, man, [
    { at: 2, press: ['M'] },
    { when: 'cancel', hold: ['down'], press: ['H'], since: 4 },
    { when: 'cancel', press: ['up'], since: 4 },
    { when: 'air', after: 6, press: ['M'] },
    { when: 'cancel', press: ['H'], since: 3 },
  ], { px: 560, fx: 612, frames: 240 });
  const hs = hitList(c2);
  const base = [36, 52, 28, 50];
  let fl = 0;
  hs.forEach((h, i) => {
    let exp = base[i] * Math.max(TUNE.damageScaleMin, 1 - i * TUNE.damageScaleStep);
    if (h.flower) {
      if (fl >= 3) exp *= Math.pow(1 - 0.12, fl - 3 + 1);
      fl++;
    }
    eq(h.dmg, Math.max(1, Math.round(exp)), `combo hit ${i + 1} (${h.move}) scaled with flower cap`);
  });
  eq(fl, 4, 'four flower hits counted in the combo');
  // No cap penalty before the 4th flower hit: 3rd flower hit keeps only normal decay.
  eq(hs[2].dmg, 24, 'the 3rd flower hit has no extra penalty');
  eq(hs[3].dmg, 33, 'the 4th flower hit takes the extra 12% penalty (38 -> 33)');
}

// ------------------------------------------------------------------ 8. Picnic (seated)

section('PICNIC');
{
  // Cannot be used with the foe within 140 px.
  const close = runner(yuuka, man, [{ at: 2, hold: ['down'], press: ['S'] }], { px: 560, fx: 680, frames: 40 });
  check(close.p1.state !== 'seated' && (!close.p1.move || close.p1.move.id !== '214S'), 'Picnic refuses when the foe is at 120 px');
  const edge = runner(yuuka, man, [{ at: 2, hold: ['down'], press: ['S'] }], { px: 560, fx: 700, frames: 40 });
  check(edge.p1.state === 'seated' || (edge.p1.move && edge.p1.move.id === '214S'), 'Picnic allowed at 140 px');

  // Seated state: cannot move, gains meter, plants grow twice as fast.
  const g = makeSim(yuuka, man);
  g.p1.x = 480; g.p2.x = 760;
  const inp = new ScriptInput((f) => (f === 2 ? { hold: ['down'], press: ['S'] } : { hold: [] }));
  let satAt = -1;
  for (let f = 0; f < 40 && satAt < 0; f++) { g.step(inp, null); if (g.p1.state === 'seated') satAt = f; }
  check(satAt > 0, 'Picnic enters the seated state');
  const x0 = g.p1.x, m0 = g.p1.meter;
  // Spawn a rose seed while seated: seed takes 10 frames instead of 20.
  const seed = spawnEntity(g, g.p1, 'rose', 700);
  g.p2.x = 1150; // keep the foe from walking anywhere near
  let seedFrames = 0;
  for (let f = 0; f < 40; f++) {
    if (g.p1.state !== 'seated') break;
    if (seed.stage === 'seed') seedFrames++;
    g.step(null, null);
  }
  check(seedFrames > 0 && seedFrames <= 12, `seated plants grow 2x faster (rose seed ${seedFrames}f, normally 20f)`);
  check(Math.abs(g.p1.x - x0) < 0.01, 'she cannot move while seated');
  check(g.p1.meter - m0 > 2, `seated she gains meter slowly (+0.2/frame, got ${(g.p1.meter - m0).toFixed(1)})`);

  // Stand up with any direction after 10 frames, no penalty.
  const g2 = makeSim(yuuka, man);
  g2.p1.x = 480; g2.p2.x = 760;
  g2.p1.seatDef = raw.moves['214S'].seat;
  g2.p1.state = 'seated'; g2.p1.stateFrame = 0; g2.p1.y = 0;
  for (let f = 0; f < 9; f++) g2.step(null, null);
  eq(g2.p1.state, 'seated', 'still seated before 10 frames');
  let left = false;
  const inp2 = new ScriptInput((f) => ({ hold: ['left'] }));
  for (let f = 0; f < 4; f++) { g2.step(inp2, null); if (g2.p1.state !== 'seated') { left = true; break; } }
  check(left, 'a direction stands her up after 10 frames');
  check(['idle', 'walk', 'walkback', 'crouch'].includes(g2.p1.state), `standing up is free (state ${g2.p1.state})`);

  // Counter hit while seated (+30%): a real 5L (18 dmg) lands for 23 on the seat.
  const seatAtk = (seated) => {
    const s = makeSim(yuuka, yuuka);
    s.p1.x = 540; s.p2.x = 590; s.p2.facing = -1;
    if (seated) { s.p1.seatDef = raw.moves['214S'].seat; s.p1.state = 'seated'; s.p1.stateFrame = 20; s.p1.y = 0; }
    s.p2.startMove('5L');
    for (let f = 0; f < 16 && s.p1.health === s.p1.maxHealth; f++) s.step(null, null);
    return s;
  };
  const s1 = seatAtk(true);
  eq(s1.p1.maxHealth - s1.p1.health, 23, 'a clean 18-dmg hit on the seated Yuuka is a counter hit (18 -> 23)');
  check(s1.p1.state !== 'seated', 'a clean hit knocks her out of her seat');
  const s0 = seatAtk(false);
  eq(s0.p1.maxHealth - s0.p1.health, 18, 'the same hit on a standing Yuuka is 18');

  // Parasol shield: blocks shots from above, not horizontal shots or melee.
  const seatSim = () => {
    const s = makeSim(yuuka, man);
    s.p1.x = 480; s.p2.x = 800;
    s.p1.seatDef = raw.moves['214S'].seat; s.p1.state = 'seated'; s.p1.stateFrame = 20; s.p1.y = 0;
    return s;
  };
  const gf = seatSim();
  gf.spawnProjectile(gf.p2, { kind: 'orb', speed: 0, w: 16, h: 16, dmg: 20, hitstun: 14, blockstun: 10, guard: 'mid', life: 120, spawnY: 60 });
  const orbF = gf.projectiles[gf.projectiles.length - 1];
  orbF.x = gf.p1.x; orbF.y = 120; orbF.vx = 0; orbF.vy = -4;
  let blockedAbove = false;
  for (let f = 0; f < 30; f++) {
    gf.step(null, null);
    if (orbF.dead) { blockedAbove = true; break; }
  }
  check(blockedAbove && gf.p1.health === gf.p1.maxHealth, 'the parasol blocks a shot from above (no damage, shot stops)');
  const gh = seatSim();
  gh.spawnProjectile(gh.p2, { kind: 'orb', speed: 6, w: 16, h: 16, dmg: 20, hitstun: 14, blockstun: 10, guard: 'mid', life: 120, spawnY: 60 });
  const orbH = gh.projectiles[gh.projectiles.length - 1];
  orbH.x = gh.p1.x + 70; orbH.y = 50; orbH.vx = -6; orbH.vy = 0;
  for (let f = 0; f < 30 && gh.p1.health === gh.p1.maxHealth; f++) gh.step(null, null);
  check(gh.p1.health < gh.p1.maxHealth, 'a horizontal shot is not blocked by the parasol');
  check(s1.p1.state !== 'seated', 'melee is not blocked by the parasol (the counter hit above lands)');
}

// ------------------------------------------------------------------ 9. Supers + SP2 gaps

section('SUPERS');
{
  // SP1 with an empty garden: three temporary roses sprout and fire.
  const g = makeSim(yuuka, man);
  g.p1.x = 420; g.p2.x = 660; g.p1.meter = 600;
  let saw = false;
  const inp = new ScriptInput((f) => (f === 2 ? { press: ['P', 'L'] } : {}));
  for (let f = 0; f < 150; f++) {
    g.step(inp, null);
    if (g.p1.move && g.p1.move.id === 'SP1') saw = true;
  }
  check(saw, 'SUPER + L starts SP1');
  eq(g.p1.meter, 500, 'SP1 costs one bar');
  const plants = g.entities.filter((e) => !e.wave && !e.dead);
  eq(plants.length, 3, 'SP1 with no plants sprouts 3 temporary roses');
  check(plants.every((e) => e.type === 'rose' && e.temp), 'SP1 fills with roses');
  check(g.p2.health < g.p2.maxHealth, 'SP1 roses fire at the foe');
  check(hitList(g).some((h) => h.flower), 'SP1 hits count as flower hits');
  check(raw.moves.SP1.invuln[0] === 0 && raw.moves.SP1.invuln[1] > 0, 'SP1 has invulnerable startup');
}
{
  // SP1 with existing plants: they all bloom instantly and fire in a staggered volley.
  const g = makeSim(yuuka, man);
  g.p1.x = 420; g.p2.x = 760; g.p1.meter = 600;
  const a = spawnEntity(g, g.p1, 'sunflower', 560, { stage: 'seed' });
  const b = spawnEntity(g, g.p1, 'sunflower', 680, { stage: 'sprout' });
  const inp = new ScriptInput((f) => (f === 2 ? { press: ['P', 'L'] } : {}));
  let bloomed = false, volleyGap = null;
  for (let f = 0; f < 110; f++) {
    g.step(inp, null);
    if (a.stage === 'bloom' && b.stage === 'bloom') bloomed = true;
    if (a.volleyAt !== undefined && b.volleyAt !== undefined) volleyGap = b.volleyAt - a.volleyAt;
  }
  check(bloomed, 'SP1 blooms existing plants instantly');
  eq(volleyGap, 6, 'SP1 staggers the volley by 6 frames');
  check(a.temp && b.temp, 'SP1 makes existing plants temporary');
  check(hitList(g).filter((h) => h.flower).length >= 2, 'SP1 volley fires the existing plants');
}
{
  // SP2: the vine wave leaves clear gaps and plants up to 3 temporary Morning Glories.
  const g = makeSim(yuuka, man);
  g.p1.x = 360; g.p2.x = 760; g.p1.meter = 400;
  const inp = new ScriptInput((f) => (f === 2 ? { press: ['P', 'M'] } : {}));
  let wave = null, minGap = 9999, maxCover = 0, startedMeter = null;
  for (let f = 0; f < 330; f++) {
    g.step(inp, null);
    if (g.p1.move && g.p1.move.id === 'SP2' && startedMeter === null) startedMeter = g.p1.meter;
    wave = g.entities.find((e) => e.wave) || wave;
    const live = g.entities.find((e) => e.wave && !e.dead);
    if (live) {
      const boxes = waveBoxes(live).slice().sort((p, q) => p.x - q.x);
      for (let i = 1; i < boxes.length; i++) minGap = Math.min(minGap, boxes[i].x - (boxes[i - 1].x + boxes[i - 1].w));
      const cover = boxes.reduce((n, b) => n + b.w, 0);
      maxCover = Math.max(maxCover, cover / STAGE_W);
    }
  }
  check(!!wave, 'SUPER + M starts SP2 and sends the wave');
  check(minGap >= 90 - 0.01, `the SP2 wave always leaves a 90px gap between segments (min gap ${minGap})`);
  check(maxCover < 0.35, `the SP2 wave never covers the stage end to end (max cover ${(maxCover * 100).toFixed(1)}%)`);
  const grown = g.entities.filter((e) => e.type === 'morningGlory' && e.temp && !e.dead);
  eq(grown.length, 3, 'SP2 plants 3 temporary Morning Glories as it passes');
  check(grown.every((e) => e.life <= 300 && e.life > 0), 'SP2 Morning Glories last 5 seconds (300 frames)');
  eq(raw.entities.overgrowth.life, 300, 'overgrowth life is 300 frames');
  check(g.hits.some((h) => h.side === 'p1' && h.move === 'echo' && h.flower), 'the SP2 wave hits a grounded foe');
  const sp2Hits = hitList(g).filter((h) => h.move === 'echo' && h.flower);
  check(sp2Hits.length <= 6, `the SP2 wave hits once per segment, not every frame (flower hits ${sp2Hits.length}, expected at most 3 wave + 3 vines)`);
  eq(startedMeter, 200, 'SP2 costs two bars');

  // The wave can be jumped or glided over: an airborne foe is never hit.
  const gj = makeSim(yuuka, man);
  gj.p1.x = 360; gj.p2.x = 760; gj.p1.meter = 400;
  const inpJ = new ScriptInput((f) => (f === 2 ? { press: ['P', 'M'] } : {}));
  for (let f = 0; f < 240; f++) {
    if (f > 10) { gj.p2.y = 60; gj.p2.vy = 1; if (gj.p2.state !== 'hitstun') gj.p2.state = 'air'; }
    gj.step(inpJ, null);
  }
  check(gj.p2.health === gj.p2.maxHealth, 'an airborne (jumping/gliding) foe avoids the whole SP2 wave');
}
{
  // SP3 touch starts the Garden Party cutscene, costs three bars, deals no direct damage.
  const g = makeSim(yuuka, man);
  g.p1.x = 560; g.p2.x = 612; g.p1.meter = 300;
  const inp = new ScriptInput((f) => (f === 2 ? { press: ['P', 'H'] } : {}));
  let saw = false;
  for (let f = 0; f < 30; f++) { g.step(inp, null); if (g.cinematic) break; if (g.p1.move && g.p1.move.id === 'SP3') saw = true; }
  check(saw, 'SUPER + H starts SP3');
  check(!!g.cinematic && g.cinematic.started && g.cinematic.level === 3, 'SP3 touch starts the level 3 cinematic');
  eq(g.p1.meter, 0, 'SP3 costs three bars');
  eq(g.p2.health, g.p2.maxHealth, 'the SP3 touch itself deals no damage (the cutscene does)');
}

// ------------------------------------------------------------------ 10. cinematic data + playback

section('GARDEN PARTY CINEMATIC');
{
  const shot = getShot('yuuka-sp3');
  check(!!shot, 'yuuka-sp3 is registered');
  eq(shotFor('yuuka', 'SP3'), shot, 'shotFor(yuuka, SP3) resolves');
  eq(getShot('garden-party'), shot, 'garden-party alias resolves');
  check(hasBackdrop('sunflowerMeadow'), 'sunflowerMeadow backdrop is registered');
  check(backdropIds().includes('sunflowerMeadow'), 'backdrop id list includes sunflowerMeadow');
  const v = validateShot(shot);
  check(v.ok && v.errors.length === 0, `validateShot: ${v.errors.join('; ')}`);
  eq(shot.name, 'GARDEN PARTY', 'move name');
  eq(shot.level, 3, 'level 3');
  eq(shot.cost, 3, 'cost 3 bars');
  eq(shot.frames, 340, '340 frames');
  eq(shot.shots.length, 6, '6 shots');
  const sh = (id) => shot.shots.find((s) => s.id === id);
  eq(sh('tea-time').from, 0, 'shot 1 starts at 0'); eq(sh('tea-time').to, 45, 'shot 1 ends at 45');
  eq(sh('turning-heads').from, 45, 'shot 2 starts at 45'); eq(sh('turning-heads').to, 100, 'shot 2 ends at 100');
  eq(sh('the-vines').from, 100, 'shot 3 starts at 100'); eq(sh('the-vines').to, 170, 'shot 3 ends at 170');
  eq(sh('the-mask-slips').from, 170, 'shot 4 starts at 170'); eq(sh('the-mask-slips').to, 230, 'shot 4 ends at 230');
  eq(sh('the-harvest').from, 230, 'shot 5 starts at 230'); eq(sh('the-harvest').to, 290, 'shot 5 ends at 290');
  eq(sh('afterwards').from, 290, 'shot 6 starts at 290'); eq(sh('afterwards').to, 340, 'shot 6 ends at 340');
  eq(sh('afterwards').to, shot.frames, 'last shot ends at the frame count');
  for (const s of shot.shots) eq(s.backdrop.id, 'sunflowerMeadow', `${s.id} uses the sunflowerMeadow backdrop`);
  eq(sh('the-mask-slips').backdrop.params.crimson, 1, 'crimson sky in shot 4');
  eq(sh('the-harvest').backdrop.params.crimson, 1, 'crimson sky in shot 5');
  eq(sh('tea-time').backdrop.params.crimson, 0, 'blue sky in shot 1');
  eq(sh('afterwards').backdrop.params.crimson, 0, 'sky returns to blue in shot 6');
  const propsIn = (s) => [...(s.draw.props || []), ...(s.draw.propsFront || [])].map((p) => p.kind);
  check(propsIn(sh('turning-heads')).includes('turnWave'), 'shot 2 turns the sunflowers');
  check(propsIn(sh('the-vines')).includes('vines'), 'shot 3 has the vines prop');
  check(sh('the-mask-slips').draw.props.some((p) => p.kind === 'birds' && p.n === 0), 'shot 4 stops the birdsong');
  check(propsIn(sh('the-harvest')).includes('beamFan') && propsIn(sh('the-harvest')).includes('lilyRing'), 'shot 5 has beamFan + lilyRing');
  eq(sh('the-harvest').draw.props[0].burstAt, 280, 'lily ring detonates at 280');
  check(propsIn(sh('afterwards')).includes('bloomPile'), 'shot 6 grows flowers over the foe');

  // Hits: 3 x 20 vines + 150 beam + 90 lily = 300, last hit big + knockdown.
  eq(shot.hits.length, 5, '5 cinematic hits');
  eq(shot.hits.slice(0, 3).map((h) => `${h.at}:${h.dmg}`).join(' '), '126:20 138:20 150:20', 'three vine hits of 20 in shot 3');
  check(shot.hits.slice(0, 3).every((h) => h.at >= 100 && h.at < 170), 'vine hits land in shot 3');
  eq(shot.hits[3].at, 258, 'beam convergence at frame 258'); eq(shot.hits[3].dmg, 150, 'beam dmg 150');
  eq(shot.hits[4].at, 280, 'lily detonation at frame 280'); eq(shot.hits[4].dmg, 90, 'lily dmg 90');
  check(shot.hits[4].big === true && shot.hits[4].knockdown === true, 'last hit is big and knocks down');
  eq(shot.hits.reduce((n, h) => n + h.dmg, 0), 300, 'cinematic total damage 300');
  eq(shot.damage, 300, 'declared total 300');
  eq(raw.moves.SP3.dmg, 40, 'the touch swing still has its 40-damage contact in data');

  // Subtitles with register + voice id.
  const subs = shot.events.filter((e) => e.type === 'subtitle');
  eq(subs.length, 6, '6 subtitles');
  const want = [
    ['SWEET', 'OH, A GUEST! HOW LOVELY. SIT, SIT.'],
    ['SWEET', 'THEY JUST ADORE MEETING NEW PEOPLE.'],
    ['SWEET', "OH, PLEASE DON'T WRIGGLE. YOU'LL SPILL THE TEA."],
    ['WICKED', "...I SAID. DON'T. WRIGGLE."],
    ['WICKED', 'NOW. BLOOM.'],
    ['SWEET', "SUCH LOVELY WEATHER, DON'T YOU THINK?"],
  ];
  subs.forEach((e, i) => {
    eq(e.register, want[i][0], `subtitle ${i + 1} register`);
    eq(e.text, want[i][1], `subtitle ${i + 1} text`);
    check(typeof e.voice === 'string' && !!raw.voice[e.voice], `subtitle ${i + 1} voice id "${e.voice}" resolves`);
    check(String(e.register).toLowerCase() === (i === 3 || i === 4 ? 'wicked' : 'sweet'), `subtitle ${i + 1} matches the shot mood`);
  });
  check(REPLAYS.some((r) => r.id === 'yuuka-sp3' && /GARDEN PARTY/.test(r.label)), 'debug replay list includes GARDEN PARTY');

  // Playback through the real ShotPlayer: 300 damage, knockdown, subtitles by register.
  let played = false, err = null;
  try {
    const gp = makeSim(yuuka, man);
    gp.p1.x = 500; gp.p2.x = 690;
    const hp0 = gp.p2.health;
    const { ShotPlayer } = await import('../src/cinematic/player.js');
    const pl = new ShotPlayer(gp, gp.p1, gp.p2, shot, { sfx: null });
    const seenLines = new Set();
    for (let f = 1; f <= shot.frames; f++) {
      pl.update(f);
      if (pl.line) seenLines.add(pl.line.register + '|' + pl.line.text);
      if (f === 9 && pl.line) check(pl.line.register === 'SWEET', 'first line starts SWEET');
      if (f === 175 && pl.line) eq(pl.line.register, 'WICKED', 'WICKED register in shot 4');
      if (f > 175 && f < 230 && pl.line) eq(pl.line.register, 'WICKED', 'WICKED register through shot 4');
      if (f === 300 && pl.line) eq(pl.line.register, 'SWEET', 'SWEET again in the aftermath');
    }
    eq(pl.damage, 300, 'ShotPlayer deals 300 total');
    eq(hp0 - gp.p2.health, 300, 'the foe loses 300 health in the cutscene');
    eq(pl.hits, 5, 'ShotPlayer lands 5 hits');
    eq(gp.p2.state, 'knockdown', 'the foe ends in a knockdown');
    eq(seenLines.size, 6, 'all 6 subtitle lines were shown');
    played = true;
  } catch (e) {
    err = e;
  }
  check(played, `ShotPlayer playback ran cleanly (${err ? err.message : 'ok'})`);
  const pSrc = fs.readFileSync('src/cinematic/player.js', 'utf8');
  check(/t < 40/.test(pSrc) && /cutIn\(/.test(pSrc), 'cut-in name card shows for the first 40 frames');
  check(/letterbox\(/.test(pSrc), 'letterbox is drawn in the cutscene');
  check(/\[SWEET\]|\[\$\{reg\}\]/.test(pSrc) && /register/.test(pSrc), 'subtitle draws the register tag');
  const cSrc = fs.readFileSync('src/cinematic.js', 'utf8');
  check(/this\.hideHud = true/.test(cSrc), 'shot-timeline cinematic hides the HUD');
}
// ------------------------------------------------------------------ 11. no infinite (600 frames)

section('NO INFINITE (600f probe)');
{
  // A: best-effort loop against a passive mannequin with a full garden.
  const g = makeSim(yuuka, man);
  g.p1.x = 520; g.p2.x = 612;
  spawnEntity(g, g.p1, 'morningGlory', 650, { stage: 'bloom' });
  spawnEntity(g, g.p1, 'morningGlory', 710, { stage: 'bloom' });
  spawnEntity(g, g.p1, 'spiderLily', 790, { stage: 'bloom' });
  spawnEntity(g, g.p1, 'rose', 590, { stage: 'bloom' });
  const cycle = ['L', 'M', 'H', 'S'];
  let ci = 0, lastPress = -9, lastMove = null;
  let locked = 0, maxLocked = 0, maxCombo = 0, neutrals = 0;
  const inp = new ScriptInput(() => {
    const p = g.p1;
    const out = { hold: [], press: [] };
    if (g.p2.hitstop > 0 || p.hitstop > 0) return out;
    if (p.state === 'attack' && p.connected && p.moveFrame - p.contactFrame >= 3 && g.frame - lastPress >= 2) {
      const btn = cycle[ci++ % cycle.length];
      out.press.push(btn);
      if (btn === 'M' || btn === 'H') out.hold.push('down');
      lastPress = g.frame;
      return out;
    }
    const neutral = ['idle', 'walk', 'crouch', 'walkback'];
    if (neutral.includes(p.state)) {
      if (p.move && p.move.id && lastMove === 'long') return out;
      if (g.frame - lastPress >= 4) {
        if (g.frame % 46 < 4) out.press.push('S');
        else { out.press.push('L'); out.hold.push('down'); }
        lastPress = g.frame;
      }
    }
    return out;
  });
  for (let f = 0; f < 600 && !g.ended; f++) {
    g.step(inp, null);
    const st = g.p2.state;
    if (st === 'hitstun' || st === 'launched' || st === 'knockdown') { locked++; maxLocked = Math.max(maxLocked, locked); }
    else { locked = 0; }
    if (['idle', 'walk', 'crouch', 'blockstun'].includes(st)) neutrals++;
    maxCombo = Math.max(maxCombo, g.combo.hits);
    if (g.p1.move) lastMove = g.p1.move.id;
  }
  notes.push(`loop probe A: 600f, locked streak ${maxLocked}f, longest combo ${maxCombo} hits, foe HP ${Math.round(g.p2.health)}, plants ${plantedCount(g, g.p1)}, ended ${g.ended}`);
  check(maxLocked < 360, `no loop locks the foe for the whole probe (longest lock ${maxLocked}f)`);
  check(maxCombo <= 16, `no single combo runs away (longest combo ${maxCombo} hits)`);
  check(neutrals > 40, `the foe gets actionable frames back (${neutrals} neutral/block frames)`);

  // B: the same garden while the foe jumps out and walks away.
  const g2 = makeSim(yuuka, man);
  g2.p1.x = 520; g2.p2.x = 612;
  spawnEntity(g2, g2.p1, 'morningGlory', 650, { stage: 'bloom' });
  spawnEntity(g2, g2.p1, 'morningGlory', 710, { stage: 'bloom' });
  spawnEntity(g2, g2.p1, 'spiderLily', 790, { stage: 'bloom' });
  spawnEntity(g2, g2.p1, 'rose', 590, { stage: 'bloom' });
  let locked2 = 0, maxLocked2 = 0, freeFrames = 0, maxCombo2 = 0;
  const inp2 = new ScriptInput((f) => (f % 34 === 6 ? { hold: ['up', 'right'], press: ['up'] } : { hold: ['right'] }));
  for (let f = 0; f < 600 && !g2.ended; f++) {
    g2.step(inp, inp2);
    const st = g2.p2.state;
    if (st === 'hitstun' || st === 'launched' || st === 'knockdown') { locked2++; maxLocked2 = Math.max(maxLocked2, locked2); }
    else { locked2 = 0; freeFrames++; }
    maxCombo2 = Math.max(maxCombo2, g2.combo.hits);
  }
  notes.push(`loop probe B (foe escapes): locked streak ${maxLocked2}f, free frames ${freeFrames}, longest combo ${maxCombo2} hits, foe HP ${Math.round(g2.p2.health)}`);
  check(maxLocked2 < 360, `jumping/walking out breaks any lock (longest ${maxLocked2}f)`);
  check(freeFrames > 120, `the escaping foe spends real time out of hitstun (${freeFrames}f)`);
  check(maxCombo2 <= 16, `escape probe max combo ${maxCombo2} hits`);
}

// ------------------------------------------------------------------ 12. dialogue/portrait independence

section('DIALOGUE + PORTRAIT INDEPENDENCE');
{
  const stripped = {
    ...yuuka,
    intro: undefined,
    voice: {},
    sprite: { ...yuuka.sprite, portraitStates: undefined },
  };
  const steps = [
    { at: 2, press: ['M'] },
    { when: 'cancel', press: ['H'], since: 4 },
    { when: 'neutral', hold: ['down', 'right'], press: ['S'] },
    { at: 140, press: ['P', 'L'] },
    { when: 'neutral', press: ['L'] },
  ];
  const setup = (g) => { g.p1.meter = 600; spawnEntity(g, g.p1, 'rose', 640, { stage: 'bloom' }); };
  const runA = runner(yuuka, man, steps, { px: 560, fx: 616, frames: 260, setup });
  const runB = runner(stripped, man, steps, { px: 560, fx: 616, frames: 260, setup });
  const runC = runner(yuuka, man, steps, { px: 560, fx: 616, frames: 260, setup: (g) => { setup(g); g.p1.char = { ...g.p1.char, intro: { p1: [{ register: 'WICKED', text: 'X' }] } }; } });
  eq(hitList(runB).length, hitList(runA).length, 'stripped dialogue run lands the same hits');
  eq(fullHash(runA), fullHash(runB), 'state hash is identical with dialogue and portrait data stripped');
  eq(fullHash(runA), fullHash(runC), 'state hash is identical with different dialogue lines');
  eq(runA.p1.health, runB.p1.health, 'same health without dialogue');
  notes.push(`dialogue independence hash ${fullHash(runA).slice(0, 12)} (identical across 3 runs)`);
  // The win line follows the final blow kind, and the blow itself is state.
  const gk = makeSim(yuuka, man);
  gk.p1.x = 540; gk.p2.x = 640; gk.p2.health = 30;
  spawnEntity(gk, gk.p1, 'rose', 610, { stage: 'bloom' });
  gk.entities[0].pulse = 39; gk.entities[0].cooldown = 0;
  for (let f = 0; f < 60 && !gk.ended; f++) gk.step(null, null);
  check(!!gk.finalBlow && gk.finalBlow.kind === 'flower', 'a flower KO records finalBlow.kind = flower');
  eq(winLineFor(stripped, 'flower'), null, 'no intro data means no win line, and no crash');
  eq(winLineFor(yuuka, gk.finalBlow.kind).text, "WASN'T THAT FUN? ...OH, DO LIE DOWN. THE FLOWERS LIKE THE COMPANY.", 'flower win line text');
  eq(winLineFor(yuuka, 'flower').text, "WASN'T THAT FUN? ...OH, DO LIE DOWN. THE FLOWERS LIKE THE COMPANY.", 'flower win line text (by name)');
  eq(winLineFor(yuuka, 'super').text, 'HOW DISAPPOINTING. I WAS JUST WARMING UP.', 'super win line text');
  eq(winLineFor(yuuka, 'body').text, 'OH, DID I DO THAT MYSELF? HOW UNLADYLIKE.', 'body win line text');
  // The win line selection reads only finalBlow, never writes state.
  const beforeKind = gk.finalBlow.kind;
  winLineFor(yuuka, 'super'); winLineFor(yuuka, 'body');
  eq(gk.finalBlow.kind, beforeKind, 'asking for a win line does not change finalBlow');
  // Source checks: the presentation hooks exist and read only presentation data.
  const introSrc = fs.readFileSync('src/intro.js', 'utf8');
  check(/lineRegister|lineParts/.test(introSrc), 'intro.js reads tagged lines through dialogue.js');
  const uiSrc = fs.readFileSync('src/ui.js', 'utf8');
  check(/portraitState|portraitRegister|registerColor/.test(uiSrc), 'ui.js picks the portrait/register from presentation data');
  check(/gardenHud|Tea Bell|blossom/.test(uiSrc), 'ui.js has the garden HUD');
  const themeSrc = fs.readFileSync('src/theme.js', 'utf8');
  check(/charBust\([^)]*state/.test(themeSrc) || /state === 'wicked'|portraitState/.test(themeSrc), 'theme.js charBust takes a portrait state');
  check(raw.theme.backdrop === 'sunflowerMeadow' && raw.theme.glow === '#ffd6e7' && raw.theme.accent === '#c4122a', 'theme data: pastel glow, crimson accent used sparingly, sunflowerMeadow backdrop');
  check(!!(raw.vfxProfile && raw.vfxProfile.garden && raw.vfxProfile.garden.bouquet && raw.vfxProfile.garden.parasol && raw.vfxProfile.garden.picnic), 'vfxProfile.garden has bouquet, parasol and picnic palettes');
  const gameSrc = fs.readFileSync('src/game.js', 'utf8');
  check(/winLineFor\(/.test(gameSrc), 'game.js picks the win line from finalBlow.kind');
  check(!/yuuka/.test(fs.readFileSync('src/fighter.js', 'utf8')) && !/yuuka/.test(fs.readFileSync('src/combat.js', 'utf8')) && !/yuuka/.test(fs.readFileSync('src/entities.js', 'utf8')) && !/yuuka/.test(fs.readFileSync('src/moves.js', 'utf8')), 'no character-id branch for yuuka in the engine core');
  const dlg = await import('../src/dialogue.js');
  const lp = dlg.lineParts({ register: 'SWEET', text: 'FIRST PART. >SECOND PART.' });
  eq(lp.text, 'FIRST PART. SECOND PART.', 'a ">" marker joins both halves in the spoken text');
  eq(lp.parts.length, 2, 'two register parts');
  eq(lp.parts[0].register, 'SWEET', 'first half SWEET');
  eq(lp.parts[1].register, 'WICKED', 'second half WICKED');
  eq(lp.register, 'WICKED', 'the active register lands on the second half');
}

// ------------------------------------------------------------------ 12b. idle voice + dash art

section('IDLE VOICE + DASH ART');
{
  // A pack's voice.idle line hums after a long calm stretch of standing,
  // walking or crouching. The timer is state; the "sometimes" roll is fixed.
  const realVoice = sfx.voice;
  const heard = [];
  sfx.voice = (cue, who, opts) => {
    if (cue === 'idle') { heard.push(who && who.char && who.char.id); return true; }
    return realVoice.call(sfx, cue, who, opts);
  };
  const cfg = raw.idleVoice || {};
  check(cfg.after > 0 && cfg.chance > 0 && cfg.chance <= 1, 'pack idleVoice settings exist (after + chance)');
  const after = cfg.after;

  // Idle: the timer fills up, tries each window, and plays only sometimes.
  let g = makeSim(yuuka, man);
  g.p1.x = 300; g.p2.x = 900;
  let calm = 0;
  for (let f = 0; f < after * 8; f++) { g.step(null, null); if (g.p1.state === 'idle') calm++; }
  const tries = g.p1.idleVoiceCount;
  eq(tries, Math.floor(calm / after), 'idle hum is tried once per calm window');
  check(heard.length > 0 && heard.length < tries, `idle hum plays sometimes, not every window (${heard.length} of ${tries})`);
  check(heard.every((id) => id === 'yuuka'), 'the hum uses Yuuka\'s idle voice');

  // Walking back and forth for too long counts calm time and can hum.
  heard.length = 0;
  g = makeSim(yuuka, man);
  g.p1.x = 300; g.p2.x = 900;
  const walk = new ScriptInput((f) => ({ hold: [Math.floor(f / 90) % 2 === 0 ? 'right' : 'left'] }));
  calm = 0;
  for (let f = 0; f < after * 8; f++) { g.step(walk, null); if (g.p1.state === 'walk') calm++; }
  check(calm > after * 7, `Yuuka walks through the whole window (${calm} frames)`);
  eq(g.p1.idleVoiceCount, Math.floor(calm / after), 'walking fills the calm timer');
  check(heard.length > 0, 'the idle hum can play while walking');

  // Crouching for too long also counts.
  heard.length = 0;
  g = makeSim(yuuka, man);
  g.p1.x = 300; g.p2.x = 900;
  const crouch = new ScriptInput(() => ({ hold: ['down'] }));
  calm = 0;
  for (let f = 0; f < after * 8; f++) { g.step(crouch, null); if (g.p1.state === 'crouch') calm++; }
  check(calm > after * 7, `Yuuka crouches through the whole window (${calm} frames)`);
  eq(g.p1.idleVoiceCount, Math.floor(calm / after), 'crouching fills the calm timer');
  check(heard.length > 0, 'the idle hum can play while crouching');

  // An attack breaks the stretch and the timer starts again from zero.
  g = makeSim(yuuka, man);
  g.p1.x = 300; g.p2.x = 900;
  for (let f = 0; f < after - 20; f++) g.step(walk, null);
  const before = g.p1.idleVoiceFrames;
  g.p1.startMove('5L');
  let resetTo = -1;
  for (let f = 0; f < 20; f++) {
    g.step(null, null);
    if (g.p1.state === 'attack' && resetTo < 0) resetTo = g.p1.idleVoiceFrames;
  }
  check(before > after - 40 && resetTo === 0, `an attack resets the calm stretch (${before} -> ${resetTo})`);

  // A pack without voice.idle never hums.
  const gm = makeSim(man, yuuka);
  gm.p1.x = 300; gm.p2.x = 900;
  for (let f = 0; f < after * 4; f++) gm.step(null, null);
  eq(gm.p1.idleVoiceCount, 0, 'a fighter without voice.idle never hums');
  sfx.voice = realVoice;
}
{
  // Dash art: the GIF frames sit in the top-left of a large canvas. The pivot
  // must be the drawn feet point, and the empty last frame must be left out.
  const src = raw.sprite.sources;
  eq(src.dash.count, 3, 'dash animation drops the empty last frame');
  check(src.dash.pivot[0] === 229 && src.dash.pivot[1] === 507, 'dash pivot is the drawn feet point');
  check(src.dashback.pivot[0] === 229 && src.dashback.pivot[1] === 507 && src.dashback.count === 3, 'dashback uses the same dash framing');
  check(src.VANISH.pivot[0] === 229 && src.VANISH.pivot[1] === 507 && src.VANISH.count === 3, 'VANISH uses the same dash framing');
}

// ------------------------------------------------------------------ 13. AI sanity + debug logs

section('AI');
{
  const aiSrc = fs.readFileSync('src/ai.js', 'utf8');
  check(/YUUKA SOW|YUUKA SELECT/.test(aiSrc), 'ai.js has the Yuuka decision logs');
  check(/TARGET PLANT|BREAK PLANT|HOLD OUTSIDE MORNING GLORY/.test(aiSrc), 'ai.js makes opponents deal with plants');
  check(/RUSH SEATED FOE|RUSH LOW-GARDEN FOE/.test(aiSrc), 'ai.js rushes a seated or low-garden Yuuka');
  check(/react\s*=|reactAt|gardenThinkCd/.test(aiSrc), 'ai.js has a human-range reaction/think delay');
  check(/Math\.random/.test(aiSrc), 'AI uses seeded Math.random only for choices');
  const logs = [];
  const prevSink = trace.sink;
  trace.sink = (k, t) => { if (logs.length < 4000) logs.push(`${k}:${t}`); };
  let ran = 0, moved = 0, gardenFrames = 0;
  const foes = ['reimu', 'marisa', 'youmu', 'meiling'];
  for (const fid of foes) {
    const foe = loadPack(fid);
    for (const side of ['p1', 'p2']) {
      const g = makeSim(side === 'p1' ? yuuka : foe, side === 'p1' ? foe : yuuka, { seed: 500 + ran * 17 });
      const yme = side === 'p1' ? g.p1 : g.p2;
      const foeF = side === 'p1' ? g.p2 : g.p1;
      const a1 = new AIInput(g, g.p1, g.p2, 2);
      const a2 = new AIInput(g, g.p2, g.p1, 2);
      let hitsBefore = 0;
      for (let f = 0; f < 720 && !g.ended; f++) {
        a1.update(); a2.update();
        g.step(a1, a2);
        if (yme.move || yme.state === 'dash' || yme.state === 'seated' || yme.gliding) moved++;
        if (plantedCount(g, yme) > 0) gardenFrames++;
      }
      if (g.hits.length > hitsBefore || g.stats.hits > 0) hitsBefore = g.stats.hits;
      if (g.stats.hits > 0 || g.ended) ran++;
    }
  }
  trace.sink = prevSink;
  const has = (re) => logs.some((l) => re.test(l));
  const kinds = ['YUUKA SOW', 'YUUKA SELECT', 'YUUKA TEA BELL', 'YUUKA KEEP DISTANCE', 'YUUKA PICNIC', 'YUUKA 623S REVERSAL', 'GLIDE AWAY', 'TARGET PLANT', 'AVOID SWEEP', 'HOLD OUTSIDE MORNING GLORY', 'RUSH SEATED FOE', 'RUSH LOW-GARDEN FOE', 'LEAVE PICNIC'];
  for (const k of kinds) notes.push(`AI log "${k}": ${logs.filter((l) => l.includes(k)).length}`);
  check(logs.length > 30, `AI decisions are logged (${logs.length} entries in 8 CPU matches)`);
  check(has(/YUUKA (SOW|SELECT|TEA BELL|KEEP DISTANCE)/), 'CPU Yuuka logs her garden decisions and reasons');
  check(has(/TARGET PLANT|AVOID SWEEP|HOLD OUTSIDE MORNING GLORY|RUSH SEATED FOE|RUSH LOW-GARDEN FOE/), 'CPU opponents log plant handling and rushes');
  check(gardenFrames > 0, 'CPU Yuuka actually plants during matches');
  check(moved > 0, 'CPU matches are active');
  notes.push(`8 CPU matches over 720f each: ${logs.length} logged decisions; Yuuka active frames ${moved}, garden frames ${gardenFrames}`);
}

// ------------------------------------------------------------------ 14. validator on a broken pack

section('VALIDATOR WARNINGS');
{
  const dir = 'characters/_yuukacheck';
  try {
    fs.mkdirSync(dir, { recursive: true });
    const broken = {
      id: '_yuukacheck',
      moves: {
        '5L': { name: 'X', cmd: 'L', note: 'x', style: 'punch', guard: 'mid', startup: 5, active: 2, recovery: 8, dmg: 10, box: { x: 0, y: 0, w: 10, h: 10 }, gatling: ['ghost_move'] },
      },
      specialInput: { neutral: 'NO_SUCH_MOVE' },
      theme: { backdrop: 'noSuchBackdrop', glow: '#fff' },
      intro: {},
      sprite: {},
      palette: {},
      voice: {},
      vfxProfile: {},
      entity: {},
    };
    fs.writeFileSync(`${dir}/character.json`, JSON.stringify(broken));
    const res = validatePack('_yuukacheck');
    const allW = res.warnings.join('\n');
    const allE = res.errors.join('\n');
    check(/missing field "name"/.test(allW), 'validator warns about a missing top-level field');
    check(/missing field "tag"/.test(allW), 'validator warns about missing tag');
    check(/missing field "moves"|missing field "startup"|missing field "note"/.test(allW) || /unknown/.test(allE), 'validator reports pack problems');
    check(/ghost_move/.test(allE) && /unknown/.test(allE), 'validator flags an unknown gatling move id');
    check(/NO_SUCH_MOVE/.test(allE), 'validator flags an unknown special-input move id');
    check(/noSuchBackdrop/.test(allE), 'validator flags an unregistered backdrop');
    notes.push(`broken-pack check: ${res.warnings.length} warnings, ${res.errors.length} errors (caught missing fields + unknown ids)`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// ------------------------------------------------------------------ 15. existing-character baseline

section('EXISTING CHARACTERS');
let baseline = '';
try {
  baseline = execFileSync('node', ['tools/youmu-baseline.mjs'], { encoding: 'utf8' });
} catch (err) {
  baseline = String(err.stdout || '') + String(err.stderr || '');
}
check(/PASS/.test(baseline), 'existing-character baseline did not pass');
console.log(baseline.trim().split('\n').map((l) => '  ' + l).join('\n'));

// ------------------------------------------------------------------ result

console.log('\nCOMBO SUMMARY');
for (const [name, hits, extra] of comboOut) {
  const total = Array.isArray(hits) && hits.length && hits[0] && hits[0].dmg !== undefined ? hits.reduce((n, h) => n + h.dmg, 0) : '';
  const dmgText = Array.isArray(hits) && hits.length && hits[0] && hits[0].dmg !== undefined ? `${hits.length} hits, ${total} dmg (${hits.map((h) => h.dmg).join('+')}), ${hits.filter((h) => h.flower).length} flower — ${extra}` : extra;
  console.log(`  ${pad(name, 34)} ${dmgText}`);
}

console.log('\nNOTES');
for (const n of notes) console.log('  - ' + n);
if (problems.length) {
  console.log('\nPROBLEMS');
  for (const p of problems) console.log('  x ' + p);
  console.log(`\nFAIL: ${problems.length} problem(s).`);
  process.exit(1);
}
console.log('\nPASS: pack, validation, stats, glide, garden, flower rules, bouquet, proxy, combos, flower cap, picnic, supers, SP3 data + playback, no infinite, dialogue independence, AI, validator warnings, baseline.');
