// Youmu pack check: load, frame table, sample combos, phantom rules, mirage
// rules, a 300-frame mash for infinite loops, the existing-character baseline,
// and a seeded AI round robin.
//
//   node tools/validate-youmu.mjs
//
// Exit code 0 means every check passed. The balance numbers are printed, not
// enforced: they are a report, not a pass/fail gate.

import { execFileSync } from 'node:child_process';
import { makeSim, loadPack, ScriptInput, NULL_INPUT } from './headless.mjs';
import { buildMoveset, canGatling, MOVE_ORDER } from '../src/moves.js';
import { TUNE } from '../src/config.js';
import { mirageBait } from '../src/mirage.js';
import { AIInput } from '../src/ai.js';
import { getShot } from '../src/cinematic/shots.js';
import { validateShot } from '../src/cinematic/schema.js';

const problems = [];
const notes = [];
const check = (ok, msg) => {
  if (!ok) problems.push(msg);
  return ok;
};
const pad = (s, n) => String(s).padEnd(n);
const signed = (n) => (n > 0 ? '+' : '') + n;

// ------------------------------------------------------------------ pack

const pack = loadPack('youmu');
const raw = JSON.parse(execFileSync('node', ['-e', "process.stdout.write(require('fs').readFileSync('characters/touhou/youmu/character.json','utf8'))"], { encoding: 'utf8' }));
check(pack.id === 'youmu', 'pack id must be youmu');
check(pack.name === 'YOUMU', `name is ${pack.name}`);
check(pack.tag === 'HALF-PHANTOM SWORDSWOMAN', `tag is ${pack.tag}`);
check(pack.healthScale === 0.9, `healthScale is ${pack.healthScale}`);
check(pack.stats && pack.stats.airJumps === 0, 'stats.airJumps must be 0');
check(pack.stats && pack.stats.airDash === 0, 'stats.airDash must be 0');
check(pack.stats && pack.stats.walk > 1, 'stats.walk must be above 1');
check(pack.stats && pack.stats.dash > 1.2, 'stats.dash must be the fastest tier');
check(pack.moves.jS && pack.moves.jS.disabled === true, 'jS must be disabled');
check(pack.familiars && pack.familiars.kind === 'spirit', 'familiars.kind must be spirit');
check(pack.familiars.pips === 3, 'spirit needs 3 pips');
check(pack.familiars.dispersedFrames === 180, 'spirit dispersal must be 180 frames');
check(pack.familiars.tether === 220, 'spirit tether must be 220 px');
check(pack.mirages && pack.mirages.lifetime === 60, 'mirage lifetime must be 60');
check(pack.mirages.max === 2, 'mirage max must be 2');
check(pack.mirages.snap && pack.mirages.snap.window === 30, 'mirage snap window must be 30');
check(pack.mirages.snap && pack.mirages.snap.invuln === 4, 'mirage snap invuln must be 4');
check(pack.mirages.echoDelay === 14, 'mirage echo delay must be 14');
check(pack.mirages.echoScale === 0.2, 'mirage echo scale must be 0.2');
check(pack.vfxProfile && pack.vfxProfile.petals, 'vfxProfile.petals is required');
check(pack.intro && pack.intro.draw && pack.intro.draw.length, 'intro.draw is required');
check(pack.cinematicVariant === 'youmu-sp3', 'cinematicVariant must be youmu-sp3');

const shot = getShot(pack.cinematicVariant);
check(!!shot, 'cinematic shot youmu-sp3 is not registered');
if (shot) {
  const v = validateShot(shot);
  check(v.ok, `cinematic schema: ${v.errors.join('; ')}`);
  check(shot.frames === 320, `cinematic frames ${shot.frames}, expected 320`);
  check(shot.damage === 300, `cinematic damage ${shot.damage}, expected 300`);
  check(shot.hits.length === 6, `cinematic hits ${shot.hits.length}, expected 6`);
  const total = shot.hits.reduce((n, h) => n + h.dmg, 0);
  check(total === 300, `cinematic hit total ${total}, expected 300`);
  check(shot.hits.filter((h) => h.orb !== undefined).length === 5, 'cinematic needs five echo hits');
  check(shot.hits.some((h) => h.big && h.knockdown), 'cinematic needs a big knockdown hit');
  check(shot.events.some((e) => e.text === 'I WILL END THIS WITH ONE CUT.'), 'missing first subtitle');
  check(shot.events.some((e) => e.text === 'TWO HALVES. ONE BLADE.'), 'missing second subtitle');
  check(shot.events.some((e) => e.text === 'HUNDRED PETALS.'), 'missing third subtitle');
  check(shot.events.some((e) => e.text === 'ONE CUT.'), 'missing fourth subtitle');
  check(shot.events.some((e) => e.text === '...ANOTHER DUTY DONE.'), 'missing fifth subtitle');
  check(shot.shots.every((s) => s.backdrop && s.backdrop.id === 'cherryNight'), 'every shot must use cherryNight');
}

// ------------------------------------------------------------------ frame table

const moves = buildMoveset(raw.moves || {});
check(!moves['236S'].projectile, '236S must not spawn a projectile');
const hitStun = (m) => {
  const h = m.hits && m.hits[0];
  return Math.max(TUNE.minStun, Math.round((h ? h.hitstun : 0) + TUNE.hitstunBonus));
};
const advHit = (m) => hitStun(m) - (m.total - m.startup);
const advBlock = (m) => {
  const h = m.hits && m.hits[0];
  return Math.round(h ? h.blockstun : 0) - (m.total - m.startup);
};
const cancelText = (m) => {
  const list = [];
  if (m.gatling && m.gatling.length) list.push('gatling ' + m.gatling.join('/'));
  if (m.specialCancel) list.push('special');
  if (m.superCancel) list.push('super');
  if (m.jumpCancel) list.push('jump');
  return list.join(', ') || 'none';
};

console.log('\nYOUMU — HALF-PHANTOM SWORDSWOMAN\n');
console.log(pad('SLOT', 7) + pad('MOVE', 24) + pad('S/A/R', 11) + pad('DMG', 5) + pad('HIT', 5) + pad('BLK', 5) + 'CANCELS');
console.log('-'.repeat(110));
for (const slot of MOVE_ORDER) {
  const m = moves[slot];
  if (!m) continue;
  const phantom = slot === '236S' || slot === '214S';
  const hit = phantom ? 'PH' : signed(advHit(m));
  const block = phantom ? 'PH' : signed(advBlock(m));
  console.log(pad(slot, 7) + pad(m.name, 24) + pad(`${m.startup}/${m.active}/${m.recovery}`, 11) + pad(m.dmg, 5) + pad(hit, 5) + pad(block, 5) + cancelText(m));
}
console.log('\nPH = the phantom hit owns the advantage; see the phantom table below.');
console.log('HIT/BLK = first-hit stun minus (total - startup), using TUNE hitstunBonus.');

console.log('\nPHANTOM HITS');
console.log(pad('HIT', 10) + pad('DMG', 5) + pad('HITSTUN', 9) + pad('BLOCKSTUN', 11) + 'GUARD');
for (const [k, h] of Object.entries(pack.familiars.hits || {})) {
  console.log(pad(k, 10) + pad(h.dmg, 5) + pad(h.hitstun, 9) + pad(h.blockstun, 11) + (h.guard || 'mid'));
}

// ------------------------------------------------------------------ combos

function runCombo(name, setup, script, frames = 300) {
  const game = makeSim(loadPack('youmu'), loadPack('reimu'));
  setup(game);
  const did = {};
  const input = new ScriptInput((f, g) => script(f, g, did));
  for (let i = 0; i < frames; i++) game.step(input, null);
  return game;
}

const combo1 = runCombo('C1', (g) => { g.p1.x = 470; g.p2.x = 512; }, (f, g, did) => {
  const p = g.p1;
  if (f === 1) return { press: ['down', 'L'] };
  if (p.state === 'attack' && p.connected && p.move) {
    const since = p.moveFrame - p.contactFrame;
    if (p.move.id === '2L' && since >= 4 && !did.l) { did.l = 1; return { press: ['L'] }; }
    if (p.move.id === '5L' && since >= 4 && !did.m) { did.m = 1; return { press: ['M'] }; }
    if (p.move.id === '5M' && since >= 4 && !did.h) { did.h = 1; return { press: ['H'] }; }
    if (p.move.id === '5H' && since >= 4 && !did.s) { did.s = 1; return { press: ['S'] }; }
  }
  const fam = p.familiars[0];
  if (p.state === 'idle' && fam && fam.state === 'posted' && fam.postedBy === 'sweep' && !did.ret) {
    did.ret = 1;
    return { press: ['S'] };
  }
  return {};
});
const c1 = combo1.hits.slice(0, 6);
check(c1.length === 6, `combo 1: ${c1.length} hits, expected 6`);
check(c1.map((h) => h.move).join('>') === '2L>5L>5M>5H>236S>236S', `combo 1 route: ${c1.map((h) => h.move).join('>')}`);
const c1dmg = c1.reduce((n, h) => n + h.dmg, 0);
check(c1dmg === 197, `combo 1 damage ${c1dmg}, expected 197`);

const combo2 = runCombo('C2', (g) => { g.p1.x = 470; g.p2.x = 512; }, (f, g, did) => {
  const p = g.p1;
  if (f === 1) return { press: ['M'] };
  if (p.state === 'attack' && p.connected && p.move) {
    const since = p.moveFrame - p.contactFrame;
    if (p.move.id === '5M' && since >= 4 && !did.h) { did.h = 1; return { press: ['down', 'H'] }; }
    if (p.move.id === '2H' && since >= 4 && !did.s) { did.s = 1; return { press: ['S'] }; }
  }
  const fam = p.familiars[0];
  if (p.state === 'idle' && fam && fam.state === 'posted' && fam.postedBy === 'catch' && !did.ret) {
    did.ret = 1;
    return { press: ['S'] };
  }
  if (p.state === 'idle' && did.ret && fam && fam.state === 'heel' && g.p2.y < 70 && !did.dash) {
    did.dash = 1;
    return { press: ['D'] };
  }
  if (p.state === 'dash' && !did.l) { did.l = 1; return { press: ['L'] }; }
  if (p.state === 'attack' && p.connected && p.move) {
    const since = p.moveFrame - p.contactFrame;
    if (p.move.id === '5L' && since >= 4 && !did.m2) { did.m2 = 1; return { press: ['M'] }; }
    if (p.move.id === '5M' && since >= 4 && !did.anti) { did.anti = 1; return { press: ['right', 'S'] }; }
  }
  return {};
});
const c2 = combo2.hits.filter((h) => h.chain > 0);
check(c2.length === 8, `combo 2: ${c2.length} hits, expected 8`);
check(c2.map((h) => h.move).join('>') === '5M>2H>236S>236S>5L>5M>5M>623S', `combo 2 route: ${c2.map((h) => h.move).join('>')}`);
const c2dmg = c2.reduce((n, h) => n + h.dmg, 0);
check(c2dmg === 230, `combo 2 damage ${c2dmg}, expected 230`);

const combo3 = runCombo('C3', (g) => { g.p1.x = 430; g.p2.x = 512; }, (f, g, did) => {
  const p = g.p1;
  if (f === 1) return { press: ['left', 'S'] };
  if (p.state === 'idle' && p.mirages.length && !did.l) { did.l = 1; return { press: ['L'] }; }
  if (p.state === 'attack' && p.connected && p.move) {
    const since = p.moveFrame - p.contactFrame;
    if (p.move.id === '5L' && since >= 4 && !did.m) { did.m = 1; return { press: ['M'] }; }
    if (p.move.id === '5M' && since >= 4 && !did.h) { did.h = 1; return { press: ['down', 'H'] }; }
  }
  return {};
});
const c3 = combo3.hits.filter((h) => h.chain > 0);
check(c3.length === 4, `combo 3: ${c3.length} hits, expected 4`);
check(c3.some((h) => h.dmg === 5), 'combo 3: the mirage echo did not land');
const c3dmg = c3.reduce((n, h) => n + h.dmg, 0);
check(c3dmg === 111, `combo 3 damage ${c3dmg}, expected 111`);

const combo4 = runCombo('C4', (g) => { g.p1.x = 760; g.p2.x = 810; g.p1.meter = 300; }, (f, g, did) => {
  const p = g.p1;
  if (f === 1) return { press: ['down', 'H'] };
  if (p.state === 'attack' && p.connected && p.move) {
    const since = p.moveFrame - p.contactFrame;
    if (p.move.id === '2H' && since >= 4 && !did.s) { did.s = 1; return { press: ['S'] }; }
  }
  const fam = p.familiars[0];
  if (p.state === 'idle' && fam && fam.state === 'posted' && fam.postedBy === 'catch' && !did.ret) {
    did.ret = 1;
    return { press: ['S'] };
  }
  if (p.state === 'idle' && g.p2.y < 110 && g.p2.state !== 'knockdown' && did.ret && !did.h) {
    did.h = 1;
    return { press: ['H'] };
  }
  if (f >= 108 && f <= 130) return { press: ['L', 'P'] };
  return {};
});
const c4 = combo4.hits.filter((h) => h.chain > 0);
check(c4.length === 9, `combo 4: ${c4.length} hits, expected 9`);
check(c4.map((h) => h.move).join('>') === '2H>236S>236S>5H>SP1>SP1>SP1>SP1>SP1', `combo 4 route: ${c4.map((h) => h.move).join('>')}`);
const c4dmg = c4.reduce((n, h) => n + h.dmg, 0);
check(c4dmg === 234, `combo 4 damage ${c4dmg}, expected 234`);

console.log('\nSAMPLE COMBOS');
console.log(`  C1 2L>5L>5M>5H>236S>Return   ${c1.length} hits  ${c1dmg} dmg`);
console.log(`  C2 5M>2H>236S Catch>S>dash>5L>5M>623S   ${c2.length} hits  ${c2dmg} dmg`);
console.log(`  C3 412S>5L>5M>2H + echo   ${c3.length} hits  ${c3dmg} dmg`);
console.log(`  C4 corner 2H>Catch>Return>5H>SP1   ${c4.length} hits  ${c4dmg} dmg`);

// ------------------------------------------------------------------ phantom

{
  const g = makeSim(loadPack('youmu'), loadPack('reimu'));
  const fam = g.p1.familiars[0];
  check(!!fam, 'spirit familiar was not seeded');
  check(fam.hurtbox() === null, 'heeled spirit must have no hurtbox');
  fam.state = 'posted';
  fam.anchorX = fam.x;
  fam.anchorY = fam.y;
  check(fam.hurtbox() !== null, 'posted spirit must have a hurtbox');
  const before = g.p2.meter;
  fam.takeSpiritHit(g, 10, g.p2);
  check(fam.pips === 2, `spirit pips after one hit: ${fam.pips}`);
  check(g.p2.meter > before, 'a spirit hit must give the foe meter');
  fam.takeSpiritHit(g, 10, g.p2);
  fam.takeSpiritHit(g, 10, g.p2);
  check(fam.pips === 0, `spirit pips after three hits: ${fam.pips}`);
  check(fam.state === 'dispersed', `spirit state after three hits: ${fam.state}`);
  check(fam.timer === 180, `spirit dispersal timer: ${fam.timer}`);
  check(fam.hurtbox() === null, 'dispersed spirit must have no hurtbox');
  for (let i = 0; i < 180; i++) g.step(NULL_INPUT, NULL_INPUT);
  check(fam.state === 'heel', `spirit state after 180 frames: ${fam.state}`);
  check(fam.pips === 3, `spirit pips after return: ${fam.pips}`);
  check(fam.hurtbox() === null, 'returned spirit must have no hurtbox');
}

// ------------------------------------------------------------------ mirages

{
  const g = makeSim(loadPack('youmu'), loadPack('reimu'));
  g.p1.x = 430; g.p2.x = 512;
  const input = new ScriptInput((f) => (f === 1 ? { press: ['left', 'S'] } : {}));
  for (let i = 0; i < 25; i++) g.step(input, null);
  const m = g.p1.mirages[0];
  check(!!m, '412S did not create a mirage');
  if (m) {
    check(m.type === 'step', `mirage type ${m.type}`);
    for (let i = 0; i < 60; i++) g.step(NULL_INPUT, NULL_INPUT);
    check(g.p1.mirages.length === 0, 'mirage did not expire after 60 frames');
    check((g.p1.cooldowns['412S'] || 0) > 0, '412S cooldown did not start after the mirage expired');
  }
}

{
  const g = makeSim(loadPack('youmu'), loadPack('reimu'));
  g.p1.x = 430; g.p2.x = 512;
  const input = new ScriptInput((f) => {
    if (f === 1) return { press: ['left', 'S'] };
    if (f === 10) return { press: ['S'] };
    return {};
  });
  for (let i = 0; i < 12; i++) g.step(input, null);
  check(g.p1.mirages.length === 0, 'snap did not consume the mirage');
  check(g.p1.move && g.p1.move.id === 'SNAP', `snap move is ${g.p1.move && g.p1.move.id}`);
  check(g.p1.invulnTimer > 0, 'snap did not grant invulnerability');
}

{
  const g = makeSim(loadPack('youmu'), loadPack('reimu'));
  g.p1.x = 430; g.p2.x = 512;
  const input = new ScriptInput((f) => {
    if (f === 1) return { press: ['left', 'S'] };
    if (f === 22) return { press: ['L'] };
    return {};
  });
  for (let i = 0; i < 70; i++) g.step(input, null);
  const echo = g.hits.find((h) => h.dmg === 5);
  check(!!echo, 'mirage echo did not land');
  if (echo) {
    const normal = g.hits.find((h) => h.move === '5L');
    check(!!normal && echo.frame - normal.frame === 14, `echo delay ${normal ? echo.frame - normal.frame : '?'}, expected 14`);
  }
}

{
  const g = makeSim(loadPack('youmu'), loadPack('reimu'));
  g.p1.x = 430; g.p2.x = 512;
  const input = new ScriptInput((f) => (f === 1 ? { press: ['left', 'S'] } : {}));
  for (let i = 0; i < 20; i++) g.step(input, null);
  const m = g.p1.mirages[0];
  const hp = g.p2.health;
  const hit = mirageBait(g, g.p1, { x: m.x - 10, y: 0, w: 40, h: 80 });
  check(hit === true, 'melee overlap did not shatter the mirage');
  check(g.p1.mirages.length === 0, 'shattered mirage was not removed');
  check(g.p2.health === hp, 'a shattered mirage dealt damage');
}

// ------------------------------------------------------------------ no infinite

{
  const g = makeSim(loadPack('youmu'), loadPack('reimu'));
  g.p1.x = 470; g.p2.x = 512;
  let did = {};
  const input = new ScriptInput((f, game) => {
    if (f % 60 === 1) did = {};
    const p = game.p1;
    if (p.state === 'attack' && p.connected && p.move) {
      const since = p.moveFrame - p.contactFrame;
      if (p.move.id === '2L' && since >= 4 && !did.l) { did.l = 1; return { press: ['L'] }; }
      if (p.move.id === '5L' && since >= 4 && !did.m) { did.m = 1; return { press: ['M'] }; }
      if (p.move.id === '5M' && since >= 4 && !did.h) { did.h = 1; return { press: ['H'] }; }
      if (p.move.id === '5H' && since >= 4 && !did.s) { did.s = 1; return { press: ['S'] }; }
    }
    if (f % 30 === 1) return { press: ['down', 'L'] };
    return {};
  });
  for (let i = 0; i < 300; i++) g.step(input, null);
  check(g.stats.maxCombo <= 12, `300-frame mash reached a ${g.stats.maxCombo}-hit combo`);
  check(g.stats.damage < 1000, `300-frame mash dealt ${g.stats.damage} damage`);
  check(g.p2.health > 0, '300-frame mash KOed from full health');
}

// ------------------------------------------------------------------ baseline

let baseline = '';
try {
  baseline = execFileSync('node', ['tools/youmu-baseline.mjs'], { encoding: 'utf8' });
} catch (err) {
  baseline = String(err.stdout || '') + String(err.stderr || '');
}
check(/PASS/.test(baseline), 'existing-character baseline did not pass');
console.log('\nBASELINE');
console.log(baseline.trim().split('\n').map((l) => '  ' + l).join('\n'));

// ------------------------------------------------------------------ balance

const roster = ['reimu', 'marisa', 'patchouli', 'cirno', 'alice', 'remilia'];
const balance = [];
for (const id of roster) {
  const foe = loadPack(id);
  let wins = 0;
  let games = 0;
  let dmg = 0;
  for (const side of ['p1', 'p2']) {
    for (let n = 0; n < 2; n++) {
      const youmu = loadPack('youmu');
      const p1 = side === 'p1' ? youmu : foe;
      const p2 = side === 'p1' ? foe : youmu;
      const g = makeSim(p1, p2, { seed: 1000 + n * 17 + id.length * 31 + (side === 'p1' ? 0 : 7) });
      const a1 = new AIInput(g, g.p1, g.p2, 2);
      const a2 = new AIInput(g, g.p2, g.p1, 2);
      for (let i = 0; i < 1800 && !g.ended; i++) {
        a1.update();
        a2.update();
        g.step(a1, a2);
      }
      const youmuF = side === 'p1' ? g.p1 : g.p2;
      const foeF = side === 'p1' ? g.p2 : g.p1;
      const won = g.ko ? g.ko.winner === youmuF : youmuF.health > foeF.health;
      if (won) wins++;
      games++;
      dmg += youmuF.maxHealth - youmuF.health;
    }
  }
  balance.push({ id, wins, games, winRate: wins / games, avgTaken: dmg / games });
}

console.log('\nBALANCE (seeded AI, 2 matches per side, 1800 frames)');
console.log(pad('OPPONENT', 12) + pad('WINS', 6) + pad('GAMES', 7) + 'WIN RATE');
for (const b of balance) {
  console.log(pad(b.id, 12) + pad(b.wins, 6) + pad(b.games, 7) + `${Math.round(b.winRate * 100)}%`);
}
const overall = balance.reduce((n, b) => n + b.wins, 0) / balance.reduce((n, b) => n + b.games, 0);
console.log(`  overall ${Math.round(overall * 100)}%`);

console.log('\nDAMAGE PER BAR');
console.log('  SP1 FLEETING PETALS   92 dmg / 1 bar');
console.log('  SP2 TWIN CUT         106 dmg / 2 bars = 53 per bar');
console.log('  SP3 HUNDRED PETALS   300 dmg / 3 bars = 100 per bar');
console.log('  C1 197, C2 230, C3 111, C4 234 (real scaling)');

// ------------------------------------------------------------------ result

console.log('\nCHECKS');
for (const n of notes) console.log('  - ' + n);
if (problems.length) {
  console.log('\nPROBLEMS');
  for (const p of problems) console.log('  x ' + p);
  console.log(`\nFAIL: ${problems.length} problem(s).`);
  process.exit(1);
}
console.log('\nPASS: pack, combos, phantom, mirages, no infinite, baseline, cinematic.');
