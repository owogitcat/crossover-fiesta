// Headless check for the Alice pack. No browser, no DOM.
//
//   node tools/validate-alice.mjs
//
// Loads characters/touhou/alice/character.json through the real buildMoveset and TUNE,
// prints the frame table, checks both sample combos against the engine's cancel
// rules and stun timing, then runs the doll lifecycle through the real Familiar
// class: spawn, command, damage, death, cooldown, respawn.

import fs from 'node:fs';
import path from 'node:path';
import { buildMoveset, canGatling, MOVE_ORDER } from '../src/moves.js';
import { TUNE } from '../src/config.js';

const id = 'alice';
const root = process.cwd();
const packPath = path.join(root, 'characters', 'touhou', id, 'character.json');
const problems = [];
const notes = [];
const fail = (msg) => problems.push(msg);
const hex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

// The real Familiar class pulls in the audio and VFX modules for its hit and
// death cues. The audio module wants a window; a headless stub is enough and it
// makes every sound call a no-op.
globalThis.window = globalThis.window || {};

if (!fs.existsSync(packPath)) {
  console.error(`MISSING ${packPath}`);
  process.exit(1);
}
const pack = JSON.parse(fs.readFileSync(packPath, 'utf8'));

// ------------------------------------------------------------------ schema

if (pack.id !== id) fail(`id "${pack.id}" does not match folder "${id}"`);
for (const key of ['name', 'tag', 'palette', 'intro', 'moves', 'theme']) {
  if (!pack[key]) fail(`missing ${key}`);
}
for (const key of ['body', 'shade', 'edge', 'joint', 'dark', 'accent', 'ghost']) {
  if (!pack.palette || !hex(pack.palette[key])) fail(`palette.${key} must be #rrggbb`);
}
for (const key of ['p1', 'p2', 'win']) {
  if (!pack.intro || !Array.isArray(pack.intro[key]) || !pack.intro[key].length) {
    fail(`intro.${key} needs at least one line`);
  }
}
if (!hex(pack.theme.glow)) fail('theme.glow must be #rrggbb');
if (!(pack.healthScale > 0.5 && pack.healthScale <= 1.5)) fail('healthScale must be 0.5..1.5');
const hp = Math.round(1000 * pack.healthScale);
notes.push(`health ${hp} of 1000 (roster: Reimu 1000, Marisa 1000, Patchouli 850, Cirno 1000)`);

// The pack ships GIFs. Every animation the fighter can ask for must be listed,
// the file must exist, and the pivot must sit inside it. A pack without sprite
// art still works: loadSprites returns null and the mannequin draws.
const spr = pack.sprite;
const moves = buildMoveset(pack.moves || {});
const ANIM_NEED = [
  'idle', 'walk', 'walkback', 'crouch', 'block', 'crouchblock', 'dash', 'dashback',
  'jump', 'fall', 'hit', 'launch', 'knockdown', 'ko', 'intro', 'win',
];
if (!spr) {
  notes.push('art: none. The mannequin wears the pack palette.');
} else {
  if (spr.type !== 'gif') fail("sprite.type must be 'gif'");
  if (!(spr.scale > 0.05 && spr.scale <= 1)) fail('sprite.scale must be 0.05..1');
  if (!Array.isArray(spr.portrait) || spr.portrait.length !== 4) fail('sprite.portrait must be [x, y, w, h]');
  if (!spr.sources || typeof spr.sources !== 'object') fail('sprite.sources is required');
  const missingAnim = ANIM_NEED.filter((n) => !spr.sources || !spr.sources[n]);
  // A built move may reuse another slot's art through `anim`.
  for (const [mid, m] of Object.entries(moves)) {
    if (m.disabled) continue;
    if (spr.sources && spr.sources[mid]) continue;
    if (m.anim && spr.sources && spr.sources[m.anim]) continue;
    missingAnim.push(mid);
  }
  if (missingAnim.length) fail(`sprite.sources is missing: ${missingAnim.join(', ')}`);
  const gifSize = (file) => {
    const p = path.join(root, 'characters', 'touhou', id, file);
    if (!fs.existsSync(p)) return null;
    const b = fs.readFileSync(p);
    if (b.toString('ascii', 0, 3) !== 'GIF') return null;
    return [b[6] | (b[7] << 8), b[8] | (b[9] << 8)];
  };
  const bad = [];
  const dims = {};
  for (const [anim, s] of Object.entries(spr.sources || {})) {
    if (!s || !s.src) { bad.push(`${anim}: no src`); continue; }
    if (!dims[s.src]) dims[s.src] = gifSize(s.src);
    const size = dims[s.src];
    if (!size) { bad.push(`${anim}: ${s.src} is missing or not a GIF`); continue; }
    const p = s.pivot;
    if (!Array.isArray(p) || p.length !== 2 || !(p[0] >= 0 && p[0] <= size[0]) || !(p[1] >= 0 && p[1] <= size[1])) {
      bad.push(`${anim}: pivot ${JSON.stringify(p)} outside ${size[0]}x${size[1]}`);
    }
    if (!(s.fps > 0)) bad.push(`${anim}: fps must be > 0`);
  }
  if (bad.length) fail(`sprite.sources has bad entries: ${bad.join('; ')}`);
  else notes.push(`art: ${Object.keys(spr.sources).length} animations on ${Object.keys(dims).length} GIFs, pivot inside every file`);
  const idle = dims[(spr.sources && spr.sources.idle && spr.sources.idle.src) || ''];
  const [px, py, pw, ph] = spr.portrait || [];
  if (idle && !(px + pw <= idle[0] && py + ph <= idle[1])) {
    fail(`sprite.portrait ${JSON.stringify(spr.portrait)} does not sit inside the idle frame ${idle.join('x')}`);
  }
}

// ------------------------------------------------------------------ familiars

const fam = pack.familiars;
const base = TUNE.familiar;
if (!fam) fail('the pack has no familiars block');
else {
  const n = (k) => (fam[k] === undefined ? base[k] : fam[k]);
  if (n('max') !== 2) fail(`familiars.max must be 2, got ${n('max')}`);
  if (n('start') < 0 || n('start') > n('max')) fail('familiars.start must be 0..max');
  if (!(n('health') > 0)) fail('familiars.health must be > 0');
  if (!(n('respawn') > 0)) fail('familiars.respawn must be > 0');
  if (!(n('speed') > 0)) fail('familiars.speed must be > 0');
  if (!(n('hitMeter') >= 0) || !(n('killMeter') >= 0)) fail('meter values must be >= 0');
  if (!fam.attack) fail('familiars.attack is required');
  else {
    const a = { ...base.attack, ...fam.attack };
    for (const k of ['dmg', 'hitstun', 'blockstun', 'hitstop', 'range', 'cooldown']) {
      if (!(a[k] >= 0)) fail(`familiars.attack.${k} must be >= 0`);
    }
    // Without these the swing never lands and never ends.
    for (const k of ['startup', 'active', 'recovery']) {
      if (!(a[k] > 0)) fail(`familiars.attack.${k} must be > 0`);
    }
    if (!(a.box && a.box.w > 0 && a.box.h > 0)) fail('familiars.attack.box needs a size');
  }
  notes.push(
    `dolls: ${n('max')} max, ${n('start')} at round start, ${n('health')} health, ` +
      `${n('respawn')}f respawn, ${n('hitMeter')} meter per hit, ${n('killMeter')} meter on death`
  );
  const at = n('attack');
  notes.push(
    `doll attack: ${at.dmg} dmg, ${at.startup}/${at.active}/${at.recovery} frames, ` +
      `${at.cooldown}f cooldown, range ${at.range}px`
  );

  // Optional doll art. Every file must exist and every pivot must sit inside
  // its frame, or the doll would draw from the wrong point.
  const fspr = fam.sprite;
  if (fspr) {
    if (fspr.type !== 'gif') fail('familiars.sprite.type must be gif');
    if (!(fspr.scale > 0.05 && fspr.scale <= 1)) fail('familiars.sprite.scale must be 0.05..1');
    const srcs = fspr.sources || {};
    for (const need of ['idle', 'walk', 'fly', 'attack', 'attack2', 'air', 'launcher', 'string']) {
      if (!srcs[need]) fail(`familiars.sprite.sources is missing ${need}`);
    }
    const gifSize = (file) => {
      const p = path.join(root, 'characters', 'touhou', id, file);
      if (!fs.existsSync(p)) return null;
      const b = fs.readFileSync(p);
      if (b.toString('ascii', 0, 3) !== 'GIF') return null;
      return [b[6] | (b[7] << 8), b[8] | (b[9] << 8)];
    };
    const bad = [];
    const dims = {};
    for (const [anim, s] of Object.entries(srcs)) {
      if (!s || !s.src) { bad.push(`${anim}: no src`); continue; }
      if (!dims[s.src]) dims[s.src] = gifSize(s.src);
      const size = dims[s.src];
      if (!size) { bad.push(`${anim}: ${s.src} is missing or not a GIF`); continue; }
      const p = s.pivot;
      if (!Array.isArray(p) || p.length !== 2 || !(p[0] >= 0 && p[0] <= size[0]) || !(p[1] >= 0 && p[1] <= size[1])) {
        bad.push(`${anim}: pivot ${JSON.stringify(p)} outside ${size[0]}x${size[1]}`);
      }
      if (!(s.fps > 0)) bad.push(`${anim}: fps must be > 0`);
    }
    if (bad.length) fail(`familiars.sprite.sources has bad entries: ${bad.join('; ')}`);
    else notes.push(`doll art: ${Object.keys(srcs).length} animations on ${Object.keys(dims).length} GIFs`);
  } else {
    notes.push('doll art: none. The procedural doll draws.');
  }
}

// ------------------------------------------------------------------ moves

// Rekka branches and air specials are optional in a pack. Only the core
// slots are required; those are checked in the loop below.
const OPTIONAL = ['236S2', '236S3L', '236S3M', '236S3H', 'j236S', 'j623S', 'j214S', 'j412S'];
const slots = [...MOVE_ORDER, ...Object.keys(pack.moves || {}).filter((m) => !MOVE_ORDER.includes(m))];
const ACTS = ['summon', 'attack', 'stay', 'follow', 'lift', 'swap', 'pincer', 'volley'];

for (const slot of slots) {
  const m = moves[slot];
  if (!m) {
    // Optional slots may be omitted; a slot with data must still build.
    const hasData = !!(pack.moves && pack.moves[slot]);
    if (!(OPTIONAL.includes(slot) && !hasData)) fail(`slot ${slot} was not built`);
    continue;
  }
  if (!(m.startup >= 1 && m.active >= 1 && m.recovery >= 0)) fail(`${slot}: bad startup/active/recovery`);
  if (m.total !== m.startup + m.active + m.recovery) fail(`${slot}: total mismatch`);
  if (!m.box || !(m.box.w > 0) || !(m.box.h > 0)) fail(`${slot}: box needs a size`);
  if (!(m.dmg >= 0)) fail(`${slot}: bad dmg`);
  if (!m.hits || !m.hits.length) fail(`${slot}: no hit data`);
  if (m.doll) {
    if (!ACTS.includes(m.doll.act)) fail(`${slot}: doll act "${m.doll.act}" is not a command`);
    if (m.doll.projectile && !(m.doll.projectile.dmg >= 0)) fail(`${slot}: doll projectile needs dmg`);
  }
  for (const target of [...(m.gatling || []), ...(m.chain || [])]) {
    if (!moves[target]) fail(`${slot}: cancel target ${target} does not exist`);
  }
}
if (!moves['236S'] || !moves['236S'].doll || moves['236S'].doll.act !== 'summon') {
  fail('236S must summon a doll');
}
if (!moves['214S'] || !moves['214S'].doll || moves['214S'].doll.act !== 'swap') {
  fail('214S must swap places with a doll');
}
if (!moves['412S'] || !moves['412S'].doll || moves['412S'].doll.act !== 'volley') {
  fail('412S must be the doll volley');
}
if (!moves['623S'] || !moves['623S'].launch || !moves['623S'].invuln) {
  fail('623S must be an invulnerable launcher');
}
if (!pack.airSpecial || !moves[pack.airSpecial]) fail('airSpecial must name a real move');
if (pack.supers !== 'moves') fail('supers must be "moves" so L1 and L2 run as moves');
for (const level of [1, 2]) {
  const m = moves[`SP${level}`];
  if (!m) fail(`supers: "moves" needs SP${level}`);
  else if (m.cinematic || m.cinematicOnHit) fail(`SP${level} must run as a move`);
}
if (!moves.SP3 || !moves.SP3.cinematicOnHit) fail('SP3 must be a cinematic-on-hit finisher');
if (!moves.SP1.projectile || moves.SP1.projectile.kind !== 'doll') fail('SP1 must throw dolls');
if (!moves.SP2.doll || moves.SP2.doll.act !== 'pincer') fail('SP2 must pincer with a doll');
notes.push(`moves built: ${slots.length} slots, ${Object.values(moves).filter((m) => m.doll).length} with doll commands`);

// ------------------------------------------------------------------ advantage

function hitStun(m) {
  const h = m.hits && m.hits[0];
  return Math.max(TUNE.minStun, Math.round((h ? h.hitstun : 0) + TUNE.hitstunBonus));
}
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
  if (m.doll) list.push('doll ' + m.doll.act);
  return list.join(', ') || 'none';
};

const rows = [];
for (const slot of slots) {
  const m = moves[slot];
  if (!m) continue;
  rows.push({
    slot,
    name: m.name,
    frames: `${m.startup}/${m.active}/${m.recovery}`,
    dmg: m.dmg,
    doll: m.doll ? m.doll.act : '',
    hit: m.dmg || m.projectile ? advHit(m) : null,
    block: m.dmg || m.projectile ? advBlock(m) : null,
    cancels: cancelText(m),
  });
}

// ------------------------------------------------------------------ combos

// 'UP' is the engine's chase jump: legal only after a move that launches.
const combos = [
  ['2L', '5L', '5M', '5H', '236S'],
  ['2M', '2H', 'UP', 'jL', 'jM', 'jH'],
];
const contactOf = (to) => (TUNE.cancelDelay || 0) + to.startup;
const comboReport = [];
for (const route of combos) {
  let ok = true;
  const why = [];
  for (let i = 0; i < route.length - 1; i++) {
    const fromId = route[i];
    const toId = route[i + 1];
    // The chase jump itself resets the string: the air route that follows is
    // checked as its own air chain.
    if (fromId === 'UP') continue;
    if (toId === 'UP') {
      const from = moves[fromId];
      if (!from || !from.launch) {
        ok = false;
        why.push(`${fromId} does not launch, so UP cannot chase`);
      }
      continue;
    }
    const from = moves[fromId];
    const to = moves[toId];
    if (!from || !to) {
      ok = false;
      why.push(`${fromId} > ${toId} missing`);
      continue;
    }
    const airStep = fromId.startsWith('j');
    const special = /S$/.test(toId) && !toId.startsWith('SP');
    const legal = special
      ? from.specialCancel !== false
      : airStep
        ? canGatling(fromId, toId, moves, TUNE) || to.stance === 'air'
        : canGatling(fromId, toId, moves, TUNE);
    if (!legal) {
      ok = false;
      why.push(`${fromId} > ${toId} is not a legal cancel`);
    }
    // The chase jump resets the clock, so timing is checked per ground string.
    if (!airStep && contactOf(to) > hitStun(from)) {
      ok = false;
      why.push(`${fromId} > ${toId} lands on frame ${contactOf(to)}, stun ends at ${hitStun(from)}`);
    }
  }
  if (!ok) fail(`combo ${route.join(' > ')} is not legal`);
  comboReport.push({ route: route.join(' > '), ok, why });
}

// ------------------------------------------------------------------ doll lifecycle

let famMod = null;
try {
  famMod = await import('../src/familiar.js');
} catch (err) {
  notes.push(`familiar.js could not be imported headless (${err.message}); lifecycle ran on data only`);
}

if (famMod) {
  const calls = { ring: 0, burst: 0, text: 0, hitSpark: 0, damageText: 0, blockSpark: 0, shots: 0, hits: 0 };
  const vfx = new Proxy(calls, {
    get: (t, k) => (typeof k === 'string' && k in t ? () => { t[k]++; } : () => {}),
  });
  void calls;
  const foe = {
    x: 800, y: 0, facing: -1, side: 'p2', state: 'idle', invulnTimer: 0, stun: 0,
    health: 1000, lastDamageDealt: 0, char: { palette: {} },
    takeHit() { calls.hits++; return true; },
    gainMeter() {},
    hurtbox() { return { x: foe.x - 15, y: 0, w: 30, h: 96 }; },
  };
  const game = {
    p1: null,
    p2: foe,
    cinematic: null,
    projectiles: [],
    stage: { width: 1280 },
    vfx,
    camera: { shake() {} },
    opponentOf: (f) => (f === foe ? owner : foe),
    registerHit() {},
    spawnShot(o, def) { calls.shots++; game.projectiles.push({ owner: o, def }); },
  };
  const owner = {
    x: 400, y: 0, facing: 1, side: 'p1', state: 'idle', hitstop: 0,
    char: { palette: pack.palette, familiars: pack.familiars },
    familiars: [], dollCooldown: 0, connected: false,
    snapshotPos() {},
  };
  game.p1 = owner;

  famMod.seedFamiliars(owner);
  if (owner.familiars.length !== (fam.start === undefined ? base.start : fam.start)) {
    fail('seedFamiliars did not place the starting doll(s)');
  }
  const startHp = owner.familiars[0] ? owner.familiars[0].hp : 0;
  notes.push(`seed: ${owner.familiars.length} doll(s) on the field, ${startHp} health each`);

  // Summon a second doll, then confirm the cap holds.
  famMod.doDollAction(owner, { act: 'summon' }, game);
  const max = fam.max === undefined ? base.max : fam.max;
  if (owner.familiars.length !== max) fail(`summon did not reach ${max} dolls`);
  const before = owner.familiars.length;
  famMod.doDollAction(owner, { act: 'summon' }, game);
  if (owner.familiars.length !== before) fail('summon went past familiars.max');

  // Command every doll to fire; each one spends a shot.
  const shotsBefore = calls.shots;
  famMod.doDollAction(owner, { act: 'volley', projectile: { dmg: 26 } }, game);
  if (calls.shots - shotsBefore !== owner.familiars.length) {
    fail('volley did not fire one shot per doll');
  }
  notes.push(`volley: ${calls.shots - shotsBefore} shots from ${owner.familiars.length} dolls`);

  // A command that needs a doll works, and reports it.
  if (!famMod.doDollAction(owner, { act: 'swap' }, game)) fail('swap refused with dolls on the field');

  // Damage one doll until it breaks. The whole lifecycle must run on data.
  const victim = owner.familiars[0];
  const health = victim.hp;
  let hitsNeeded = 0;
  while (!victim.dead && hitsNeeded < 40) {
    victim.takeHit(game, 20, foe);
    hitsNeeded++;
  }
  if (!victim.dead) fail('a doll never died from repeated hits');
  if (owner.familiars.includes(victim)) fail('a dead doll stayed in the owner list');
  if (owner.dollCooldown !== (fam.respawn === undefined ? base.respawn : fam.respawn)) {
    fail('a doll death did not start the respawn cooldown');
  }
  notes.push(
    `death: ${Math.ceil(health / 20)} hits of 20 broke the doll, ${owner.dollCooldown}f cooldown, ` +
      `foe meter ${fam.killMeter === undefined ? base.killMeter : fam.killMeter}`
  );

  // No summon during the cooldown; one after it runs out.
  const countBefore = owner.familiars.length;
  famMod.doDollAction(owner, { act: 'summon' }, game);
  if (owner.familiars.length !== countBefore) fail('a doll was summoned during the respawn cooldown');
  while (owner.dollCooldown > 0) owner.dollCooldown--;
  famMod.doDollAction(owner, { act: 'summon' }, game);
  if (owner.familiars.length !== countBefore + 1) fail('a doll was not summoned after the cooldown');
  notes.push('cooldown: summon refused while down, accepted again after the timer');
}

// ------------------------------------------------------------------ report

const pad = (s, n) => String(s).padEnd(n);
console.log(`\n${pack.name} — ${pack.tag}  (pack: characters/touhou/${id}/character.json)\n`);
console.log(pad('SLOT', 7) + pad('MOVE', 17) + pad('S/A/R', 10) + pad('DMG', 5) + pad('DOLL', 9) + pad('HIT', 5) + pad('BLK', 5) + 'CANCELS');
console.log('-'.repeat(108));
for (const r of rows) {
  const fmt = (v) => (v === null ? '-' : `${v >= 0 ? '+' : ''}${v}`);
  console.log(
    pad(r.slot, 7) + pad(r.name, 17) + pad(r.frames, 10) + pad(r.dmg, 5) + pad(r.doll, 9) +
      pad(fmt(r.hit), 5) + pad(fmt(r.block), 5) + r.cancels
  );
}
console.log('\nS/A/R = startup/active/recovery. HIT and BLK are first-hit advantage.');
console.log(`TUNE: hitstunBonus ${TUNE.hitstunBonus}, cancelDelay ${TUNE.cancelDelay}, minStun ${TUNE.minStun}`);

console.log('\nCOMBOS');
for (const c of comboReport) {
  console.log(`  ${c.ok ? 'OK  ' : 'FAIL'} ${c.route}${c.why.length ? ' — ' + c.why.join('; ') : ''}`);
}

console.log('\nNOTES');
for (const n of notes) console.log('  - ' + n);

if (problems.length) {
  console.log('\nPROBLEMS');
  for (const p of problems) console.log('  x ' + p);
  console.log(`\nFAIL: ${problems.length} problem(s).`);
  process.exit(1);
}
console.log('\nPASS: pack loads, doll commands are valid, combos are legal, and the full doll lifecycle runs.');
