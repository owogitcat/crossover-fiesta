// Headless pack check. Loads characters/<id>/character.json, runs it through the
// real buildMoveset + TUNE, and prints the frame table. No browser, no DOM.
//
//   node tools/validate-pack.mjs patchouli
//
// Exit code 0 means the pack loads, every slot is complete, every cancel route
// in the sample combos is legal, and every sound file the pack names exists.

import fs from 'node:fs';
import path from 'node:path';
import { buildMoveset, canGatling, MOVE_ORDER } from '../src/moves.js';
import { TUNE } from '../src/config.js';

const id = process.argv[2] || 'patchouli';
const root = process.cwd();
const packPath = path.join(root, 'characters', id, 'character.json');
const problems = [];
const notes = [];
const fail = (msg) => problems.push(msg);
const hex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

if (!fs.existsSync(packPath)) {
  console.error(`MISSING ${packPath}`);
  process.exit(1);
}
const pack = JSON.parse(fs.readFileSync(packPath, 'utf8'));

// ------------------------------------------------------------------ schema

if (pack.id !== id) fail(`id "${pack.id}" does not match folder "${id}"`);
for (const key of ['name', 'tag', 'palette', 'intro', 'moves']) {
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
if (pack.sprite) {
  const s = pack.sprite;
  if (!s.sources || !Object.keys(s.sources).length) fail('sprite.sources is empty');
  if (!(s.scale > 0)) fail('sprite.scale must be > 0');
  if (s.portrait && (!Array.isArray(s.portrait) || s.portrait.length !== 4)) {
    fail('sprite.portrait needs 4 numbers');
  }
  for (const [anim, def] of Object.entries(s.sources || {})) {
    const file = typeof def === 'string' ? def : def.src;
    if (!file) {
      fail(`sprite.sources.${anim} has no src`);
      continue;
    }
    if (!fs.existsSync(path.join(root, 'characters', id, file))) {
      fail(`sprite.sources.${anim}: missing characters/${id}/${file}`);
    }
    if (typeof def === 'object' && (!def.pivot || def.pivot.length !== 2)) {
      fail(`sprite.sources.${anim} needs a pivot`);
    }
  }
  notes.push(`${Object.keys(s.sources).length} sprite animations, scale ${s.scale}`);
} else notes.push('no sprite block: procedural mannequin in the pack palette');
if (pack.healthScale !== undefined) {
  if (!(pack.healthScale > 0.5 && pack.healthScale <= 1.5)) fail('healthScale must be 0.5..1.5');
  else notes.push(`health ${Math.round(1000 * pack.healthScale)} of 1000`);
}
if (pack.shield && !hex(pack.shield.color)) fail('shield.color must be #rrggbb');

// ------------------------------------------------------------------ elements

const elements = pack.elements;
if (!Array.isArray(elements) || elements.length < 2) fail('elements must be an array');
else {
  const ids = new Set();
  for (const el of elements) {
    if (!el.id || ids.has(el.id)) fail(`element id missing or duplicated: ${el.id}`);
    ids.add(el.id);
    if (!el.name) fail(`element ${el.id} needs a HUD name`);
    if (!hex(el.color)) fail(`element ${el.id} color must be #rrggbb`);
    if (!el.cue) fail(`element ${el.id} needs a sound cue`);
    for (const part of ['spell', 'body', 'solid', 'field']) {
      if (!el[part] || typeof el[part] !== 'object') fail(`element ${el.id} needs .${part}`);
    }
  }
  notes.push(`element queue: ${elements.map((e) => e.name).join(' > ')}`);
}

// ------------------------------------------------------------------ moves

const moves = buildMoveset(pack.moves || {});
const slots = [...MOVE_ORDER, ...Object.keys(pack.moves || {}).filter((m) => !MOVE_ORDER.includes(m))];
for (const slot of slots) {
  const m = moves[slot];
  if (!m) {
    fail(`slot ${slot} was not built`);
    continue;
  }
  if (!(m.startup >= 1 && m.active >= 1 && m.recovery >= 0)) fail(`${slot}: bad startup/active/recovery`);
  if (m.total !== m.startup + m.active + m.recovery) fail(`${slot}: total mismatch`);
  if (!m.box || !(m.box.w > 0) || !(m.box.h > 0)) fail(`${slot}: box needs a size`);
  if (!(m.dmg >= 0)) fail(`${slot}: bad dmg`);
  if (!m.hits || !m.hits.length) fail(`${slot}: no hit data`);
  if (m.hits && m.hits[0] && !m.hits[0].stop) fail(`${slot}: hit has no stop strength`);
  if (m.elementCast && !pack.elements) fail(`${slot}: elementCast without elements`);
  if (m.superFreeze !== undefined) {
    if (!(m.superFreeze >= 1 && m.superFreeze <= 60)) fail(`${slot}: superFreeze must be 1..60`);
    if (!m.level) fail(`${slot}: superFreeze needs a super level`);
  }
  if (m.projectile) {
    if (!(m.projectile.speed >= 0)) fail(`${slot}: projectile speed must be >= 0`);
    if (!(m.projectile.dmg >= 0)) fail(`${slot}: projectile dmg must be >= 0`);
    if (!(m.projectile.life >= 1)) fail(`${slot}: projectile needs life`);
  }
  for (const target of [...(m.gatling || []), ...(m.chain || [])]) {
    if (!moves[target]) fail(`${slot}: cancel target ${target} does not exist`);
  }
}

// A pack that plays its supers as moves must supply both of them, plain.
if (pack.supers === 'moves') {
  for (const level of [1, 2]) {
    const m = moves[`SP${level}`];
    if (!m) fail(`supers: "moves" needs SP${level}`);
    else if (m.cinematic || m.cinematicOnHit) fail(`SP${level} must run as a move, not a cut`);
  }
  if (moves.SP3 && !moves.SP3.cinematicOnHit) fail('SP3 must be a cinematic-on-hit finisher');
  notes.push('supers 1 and 2 are moves; 3 is a cinematic');
}

// ------------------------------------------------------------------ sounds

const sound = pack.sound || {};
const missingCue = [];
for (const el of elements || []) {
  if (!el.cue) continue;
  if (!sound[el.cue]) missingCue.push(`${el.id} cast cue "${el.cue}" not in sound map`);
}
for (const [cue, file] of Object.entries(sound)) {
  const p = path.join(root, 'sounds', file);
  if (!fs.existsSync(p)) fail(`sound "${cue}" points at missing sounds/${file}`);
}
for (const msg of missingCue) fail(msg);
if (Object.keys(sound).length) notes.push(`${Object.keys(sound).length} sound cues mapped`);

// ------------------------------------------------------------------ advantage

function hitStun(m) {
  const h = m.hits && m.hits[0];
  return Math.max(TUNE.minStun, Math.round((h ? h.hitstun : 0) + TUNE.hitstunBonus));
}
function advHit(m) {
  return hitStun(m) - (m.total - m.startup);
}
function advBlock(m) {
  const h = m.hits && m.hits[0];
  return Math.round(h ? h.blockstun : 0) - (m.total - m.startup);
}
const cancelText = (m) => {
  const list = [];
  if (m.gatling && m.gatling.length) list.push('gatling ' + m.gatling.join('/'));
  if (m.specialCancel) list.push('special');
  if (m.superCancel) list.push('super');
  if (m.jumpCancel) list.push('jump');
  return list.join(', ') || 'none';
};

const rows = [];
for (const slot of MOVE_ORDER) {
  const m = moves[slot];
  if (!m) continue;
  rows.push({
    slot,
    name: m.name,
    frames: `${m.startup}/${m.active}/${m.recovery}`,
    total: m.total,
    dmg: m.dmg,
    hit: advHit(m),
    block: advBlock(m),
    cancels: cancelText(m),
  });
}

// ------------------------------------------------------------------ combos

// Routes the engine's own gatling and special-cancel flags allow. Each link
// must also land inside the stun the previous hit leaves.
const combos = [
  ['2L', '5L', '5M', '236S'],
  ['2M', '5H', '412S'],
];
const comboReport = [];
for (const route of combos) {
  let ok = true;
  const why = [];
  for (let i = 0; i < route.length - 1; i++) {
    const from = moves[route[i]];
    const to = moves[route[i + 1]];
    if (!from || !to) {
      ok = false;
      why.push(`${route[i]} > ${route[i + 1]} missing`);
      continue;
    }
    const special = /S$/.test(route[i + 1]);
    const legal = special ? from.specialCancel : canGatling(route[i], route[i + 1], moves, TUNE);
    if (!legal) {
      ok = false;
      why.push(`${route[i]} > ${route[i + 1]} is not a legal cancel`);
    }
    const contact = 1 + to.startup;
    if (special && to.dmg === 0 && to.projectile) {
      // The shot spawns on startup and travels; it is not a stun-timed link.
      why.push(`${route[i]} > ${route[i + 1]} is a zoning cancel (shot, not a link)`);
      continue;
    }
    if (contact > hitStun(from)) {
      ok = false;
      why.push(`${route[i]} > ${route[i + 1]} lands on frame ${contact}, stun ends at ${hitStun(from)}`);
    }
  }
  if (!ok) fail(`combo ${route.join(' > ')} is not legal`);
  comboReport.push({ route: route.join(' > '), ok, why });
}

// ------------------------------------------------------------------ report

const pad = (s, n) => String(s).padEnd(n);
console.log(`\n${pack.name} — ${pack.tag}  (pack: characters/${id}/character.json)\n`);
console.log(pad('SLOT', 7) + pad('MOVE', 18) + pad('S/A/R', 11) + pad('DMG', 5) + pad('HIT', 5) + pad('BLK', 5) + 'CANCELS');
console.log('-'.repeat(92));
for (const r of rows) {
  const hit = (r.hit > 0 ? '+' : '') + r.hit;
  const block = (r.block > 0 ? '+' : '') + r.block;
  console.log(pad(r.slot, 7) + pad(r.name, 18) + pad(r.frames, 11) + pad(r.dmg, 5) + pad(hit, 5) + pad(block, 5) + r.cancels);
}
console.log('\nS/A/R = startup/active/recovery. HIT and BLK are first-hit advantage.');
console.log('Advantage = stun - (total - startup); the contact frame is startup.');
console.log(`TUNE: hitstunBonus ${TUNE.hitstunBonus}, hitstunDecay ${TUNE.hitstunDecay}, minStun ${TUNE.minStun}`);

console.log('\nCOMBOS');
for (const c of comboReport) console.log(`  ${c.ok ? 'OK  ' : 'FAIL'} ${c.route}${c.why.length ? ' — ' + c.why.join('; ') : ''}`);

console.log('\nNOTES');
for (const n of notes) console.log('  - ' + n);

if (problems.length) {
  console.log('\nPROBLEMS');
  for (const p of problems) console.log('  x ' + p);
  console.log(`\nFAIL: ${problems.length} problem(s).`);
  process.exit(1);
}
console.log('\nPASS: pack loads, slots complete, combos legal, sounds present.');
