// Headless check for the Cirno pack. No browser, no DOM.
//
//   node tools/validate-cirno.mjs
//
// It loads characters/touhou/cirno/character.json through the real buildMoveset and
// TUNE, prints the frame table, checks both sample combos against the engine's
// own cancel rules and stun timing, and simulates chill/freeze for 1200 frames
// to prove the freeze cannot chain into a lock.

import fs from 'node:fs';
import path from 'node:path';
import { buildMoveset, canGatling, MOVE_ORDER } from '../src/moves.js';
import { TUNE } from '../src/config.js';
import { bookFor, addStatus, thaw, tickStatuses } from '../src/status.js';

const id = 'cirno';
const root = process.cwd();
const packPath = path.join(root, 'characters', 'touhou', id, 'character.json');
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
notes.push(`health ${hp} of 1000 (roster: Reimu 1000, Marisa 1000, Patchouli 850)`);

// ------------------------------------------------------------------ sprite plan

const spr = pack.sprite;
if (!spr) fail('the pack ships art: sprite must point at the GIFs');
else {
  if (spr.type !== 'gif') fail("sprite.type must be 'gif'");
  if (!(spr.scale > 0.05 && spr.scale <= 1)) fail('sprite.scale must be 0.05..1');
  if (!Array.isArray(spr.portrait) || spr.portrait.length !== 4) fail('sprite.portrait must be [x, y, w, h]');
  else if (spr.portrait.slice(0, 2).concat(spr.portrait.slice(2, 4)).some((n) => !(n >= 0)))
    fail('sprite.portrait needs positive numbers');
  if (!spr.sources || typeof spr.sources !== 'object') fail('sprite.sources is required');
}

// ------------------------------------------------------------------ new mechanics

const glide = pack.glide;
if (!glide || !(glide.frames > 0) || !(glide.fallSpeed > 0)) fail('glide needs frames and fallSpeed');
else notes.push(`glide: ${glide.frames} frames at ${glide.fallSpeed} fall speed`);
const hj = pack.headJump;
if (!hj || !(hj.bounce > 0) || !(hj.width > 0)) fail('headJump needs bounce and width');
else notes.push(`head jump: bounce ${hj.bounce}, ${hj.dmg} dmg, ${hj.cooldown} frame cooldown`);

// ------------------------------------------------------------------ statuses

const statuses = pack.statuses;
if (!Array.isArray(statuses) || !statuses.length) fail('statuses must list at least one status');
const statusIds = new Set();
for (const st of statuses || []) {
  if (!st.id || statusIds.has(st.id)) fail(`status id missing or duplicated: ${st.id}`);
  statusIds.add(st.id);
  if (!(st.max >= 1)) fail(`status ${st.id} needs max stacks`);
  if (!(st.duration >= 1)) fail(`status ${st.id} needs a duration`);
  if (!hex(st.color)) fail(`status ${st.id} color must be #rrggbb`);
  const full = st.onFull;
  if (!full) {
    fail(`status ${st.id} needs onFull`);
    continue;
  }
  if (full.effect !== 'freeze') fail(`status ${st.id}: this build only knows the freeze effect`);
  if (!(full.frames >= 1)) fail(`status ${st.id}: freeze needs frames`);
  if (!(full.immune >= 1)) fail(`status ${st.id}: freeze needs an immunity window`);
  if (full.immune < full.frames) fail(`status ${st.id}: immunity must outlast the freeze`);
  notes.push(
    `status ${st.id}: ${st.max} stacks, ${st.duration}f to decay, freezes ${full.frames}f, immune ${full.immune}f`
  );
}

// ------------------------------------------------------------------ moves

const moves = buildMoveset(pack.moves || {});
const OPTIONAL = ['236S2', '236S3L', '236S3M', '236S3H', 'j236S', 'j623S', 'j214S', 'j412S'];
const slots = [...MOVE_ORDER, ...Object.keys(pack.moves || {}).filter((m) => !MOVE_ORDER.includes(m))];

// Every built slot and every state the fighter can enter needs art, and every
// file must be a GIF whose pivot lies inside it. A missing pivot puts the feet
// in the wrong place, so it is a hard failure too.
if (spr && spr.sources) {
  const need = [
    'idle', 'walk', 'walkback', 'crouch', 'block', 'crouchblock', 'dash', 'dashback',
    'jump', 'fall', 'hit', 'launch', 'knockdown', 'ko', 'intro', 'win',
  ];
  const missingAnim = need.filter((n) => !spr.sources[n]);
  // A built move may reuse another slot's art through `anim`.
  for (const [mid, m] of Object.entries(moves)) {
    if (m.disabled) continue;
    if (spr.sources[mid]) continue;
    if (m.anim && spr.sources[m.anim]) continue;
    missingAnim.push(mid);
  }
  if (missingAnim.length) fail(`sprite.sources is missing: ${missingAnim.join(', ')}`);
  const gifSize = (file) => {
    const b = fs.readFileSync(path.join(root, 'characters', 'touhou', id, file));
    if (b.toString('ascii', 0, 3) !== 'GIF') return null;
    return [b[6] | (b[7] << 8), b[8] | (b[9] << 8)];
  };
  const bad = [];
  const dims = {};
  for (const [anim, s] of Object.entries(spr.sources)) {
    if (!s || !s.src) {
      bad.push(`${anim}: no src`);
      continue;
    }
    if (!dims[s.src]) dims[s.src] = gifSize(s.src);
    const size = dims[s.src];
    if (!size) {
      bad.push(`${anim}: ${s.src} is missing or not a GIF`);
      continue;
    }
    const p = s.pivot;
    if (!Array.isArray(p) || p.length !== 2 || !(p[0] >= 0 && p[0] <= size[0]) || !(p[1] >= 0 && p[1] <= size[1]))
      bad.push(`${anim}: pivot ${JSON.stringify(p)} outside ${size[0]}x${size[1]}`);
    if (!(s.fps > 0)) bad.push(`${anim}: fps must be > 0`);
  }
  if (bad.length) fail(`sprite.sources has bad entries: ${bad.join('; ')}`);
  else notes.push(`art: ${Object.keys(spr.sources).length} animations on ${Object.keys(dims).length} GIFs, pivot inside every file`);
  const idle = dims[spr.sources.idle.src];
  const [px, py, pw, ph] = spr.portrait || [];
  if (idle && !(px + pw <= idle[0] && py + ph <= idle[1]))
    fail(`sprite.portrait ${JSON.stringify(spr.portrait)} does not sit inside the idle frame ${idle.join('x')}`);
}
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
  for (const h of m.hits || []) {
    if (h.status) {
      const st = Array.isArray(h.status) ? h.status[0] : h.status;
      if (!statusIds.has(st)) fail(`${slot}: hit status "${st}" is not in statuses`);
    }
  }
  if (m.projectile) {
    if (!(m.projectile.speed >= 0)) fail(`${slot}: projectile speed must be >= 0`);
    if (!(m.projectile.life >= 1)) fail(`${slot}: projectile needs life`);
    const pst = m.projectile.status;
    if (pst && !statusIds.has(Array.isArray(pst) ? pst[0] : pst)) {
      fail(`${slot}: projectile status "${pst}" is not in statuses`);
    }
    if (m.projectile.burst && m.projectile.burst.status) {
      const bst = m.projectile.burst.status;
      if (!statusIds.has(Array.isArray(bst) ? bst[0] : bst)) fail(`${slot}: burst status not in statuses`);
    }
  }
  for (const target of [...(m.gatling || []), ...(m.chain || [])]) {
    if (!moves[target]) fail(`${slot}: cancel target ${target} does not exist`);
  }
}
if (!moves['412S'] || !moves['412S'].unblockable) fail('412S must be an unblockable command grab');
if (!pack.airSpecial || !moves[pack.airSpecial]) fail('airSpecial must name a real move');
if (pack.supers === 'moves') {
  for (const level of [1, 2]) {
    const m = moves[`SP${level}`];
    if (!m) fail(`supers: "moves" needs SP${level}`);
    else if (m.cinematic || m.cinematicOnHit) fail(`SP${level} must run as a move`);
  }
  if (!moves.SP3 || !moves.SP3.cinematicOnHit) fail('SP3 must be a cinematic-on-hit finisher');
}
notes.push(`moves built: ${slots.length} slots, including the air special ${pack.airSpecial}`);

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
  if (m.unblockable) list.push('UNBLOCKABLE');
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
    chill:
      m.hits.reduce((n, h) => n + (Array.isArray(h.status) ? h.status[1] || 1 : h.status ? 1 : 0), 0) +
      (m.projectile && m.projectile.status
        ? Array.isArray(m.projectile.status)
          ? m.projectile.status[1] || 1
          : 1
        : 0) +
      (m.projectile && m.projectile.burst && m.projectile.burst.status
        ? Array.isArray(m.projectile.burst.status)
          ? m.projectile.burst.status[1] || 1
          : 1
        : 0),
    hit: advHit(m),
    block: advBlock(m),
    cancels: cancelText(m),
  });
}

// ------------------------------------------------------------------ combos

const combos = [
  ['2L', '5L', '5M', '236S'],
  ['5L', '5M', '5H', '214S'],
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
    if (contactOf(to) > hitStun(from)) {
      ok = false;
      why.push(`${route[i]} > ${route[i + 1]} lands on frame ${contactOf(to)}, stun ends at ${hitStun(from)}`);
    }
  }
  if (!ok) fail(`combo ${route.join(' > ')} is not legal`);
  comboReport.push({ route: route.join(' > '), ok, why });
}
function contactOf(to) {
  // A cancel needs the pause after contact plus the new startup.
  return (TUNE.cancelDelay || 0) + to.startup;
}

// ------------------------------------------------------------------ freeze lock test

const st = (statuses || [])[0] || { id: 'chill', max: 3, duration: 300, onFull: { frames: 36, immune: 180 } };
const f = {
  state: 'idle',
  grounded: true,
  statusBook: bookFor(pack),
  freezeImmune: 0,
  freezeFrames: 0,
  freezeDef: null,
  stateFrame: 0,
  x: 0,
};
let freezes = 0;
let lastFreeze = -Infinity;
let minGap = Infinity;
let wasFrozen = false;
let frozenFrames = 0;
const FRAMES = 1200;
for (let frame = 0; frame < FRAMES; frame++) {
  // A steady stream of single-stack hits, faster than the stacks can decay.
  if (frame % 20 === 0) addStatus(f, [st.id, 1], null);
  f.stateFrame++;
  tickStatuses(f, null);
  if (f.state === 'frozen') {
    frozenFrames++;
    if (!wasFrozen) {
      freezes++;
      minGap = Math.min(minGap, frame - lastFreeze);
      lastFreeze = frame;
    }
    wasFrozen = true;
  } else {
    wasFrozen = false;
  }
}
const freezeWindow = (st.onFull.frames || 36) + (st.onFull.immune || 180);
notes.push(`freeze test: ${freezes} freeze(s) in ${FRAMES}f of steady hits, ${frozenFrames}f frozen (${Math.round((frozenFrames / FRAMES) * 100)}%)`);
if (freezes < 1) fail('freeze never triggered in the lock test');
if (freezes > FRAMES / freezeWindow + 1) {
  fail(`freeze fired ${freezes} times; the immunity window allows about ${Math.round(FRAMES / freezeWindow)}`);
}
if (minGap < freezeWindow - 10) {
  fail(`two freezes came ${minGap}f apart; immunity is ${st.onFull.immune}f, so the lock is broken`);
}
// A hit ends a freeze and starts immunity.
const g2 = { state: 'idle', grounded: true, statusBook: bookFor(pack), freezeImmune: 0, freezeFrames: 0, freezeDef: null, stateFrame: 0, x: 0 };
addStatus(g2, [st.id, 1], null);
addStatus(g2, [st.id, 1], null);
addStatus(g2, [st.id, 1], null);
if (g2.state !== 'frozen') fail('three stacks did not freeze');
thaw(g2, null, true);
if (g2.freezeImmune !== (st.onFull.immune || 180)) fail('a broken freeze did not start the immunity window');
addStatus(g2, [st.id, 1], null);
addStatus(g2, [st.id, 1], null);
addStatus(g2, [st.id, 1], null);
if (g2.state === 'frozen') fail('a foe can be frozen again during the immunity window');
notes.push('break-on-hit and immunity both hold');

// ------------------------------------------------------------------ report

const pad = (s, n) => String(s).padEnd(n);
console.log(`\n${pack.name} — ${pack.tag}  (pack: characters/touhou/${id}/character.json)\n`);
console.log(pad('SLOT', 7) + pad('MOVE', 16) + pad('S/A/R', 10) + pad('DMG', 5) + pad('CHILL', 7) + pad('HIT', 5) + pad('BLK', 5) + 'CANCELS');
console.log('-'.repeat(100));
for (const r of rows) {
  console.log(
    pad(r.slot, 7) +
      pad(r.name, 16) +
      pad(r.frames, 10) +
      pad(r.dmg, 5) +
      pad(r.chill, 7) +
      pad((r.hit > 0 ? '+' : '') + r.hit, 5) +
      pad((r.block > 0 ? '+' : '') + r.block, 5) +
      r.cancels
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
console.log('\nPASS: pack loads, slots complete, combos legal, freeze cannot lock, every animation has art.');
