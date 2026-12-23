// Frame data. Times are in frames at 60 fps, boxes are in world pixels.
// x = forward reach from the fighter's center, y = height of the box bottom above the feet.
// Every value can be overridden by a character pack in characters/touhou/<id>/character.json.

import { hitStopStrength } from './config.js';

export const GUARD = { MID: 'mid', LOW: 'low', HIGH: 'high' };

const STAND = 'stand';
const CROUCH = 'crouch';
const AIR = 'air';

export const BASE_MOVES = {
  // ---------------------------------------------------------------- standing
  '5L': {
    name: 'JAB',
    cmd: 'L',
    note: 'Fast poke. Opens the light chain.',
    style: 'punch',
    cancelWin: 14,
    chain: ['2L'],
    stance: STAND,
    startup: 4,
    active: 2,
    recovery: 7,
    dmg: 30,
    hitstun: 15,
    blockstun: 11,
    hitstop: 6,
    guard: 'mid',
    box: { x: 14, y: 62, w: 32, h: 18 },
    push: 2,
    gatling: ['5M', '2M', '5H', '2H'],
    specialCancel: true,
    superCancel: true,
    meter: { hit: 12, block: 6, whiff: 3 },
  },
  '5M': {
    name: 'STRAIGHT',
    cmd: 'M',
    note: 'Longer reach. Steps forward.',
    style: 'punchHeavy',
    cancelWin: 13,
    chain: ['2M'],
    stance: STAND,
    startup: 6,
    active: 3,
    recovery: 11,
    dmg: 55,
    hitstun: 18,
    blockstun: 13,
    hitstop: 7,
    // Short forward step so chains carry the attacker in.
    step: { vx: 1.5, frames: 3 },
    guard: 'mid',
    box: { x: 14, y: 58, w: 42, h: 20 },
    push: 3,
    gatling: ['5H', '2H'],
    specialCancel: true,
    superCancel: true,
    meter: { hit: 14, block: 7, whiff: 3 },
  },
  '5H': {
    name: 'ROUNDHOUSE',
    cmd: 'H',
    note: 'Big swing. Jump or special cancel it.',
    style: 'kick',
    cancelWin: 10,
    chain: ['2H'],
    stance: STAND,
    startup: 10,
    active: 4,
    recovery: 17,
    dmg: 85,
    hitstun: 22,
    blockstun: 16,
    hitstop: 9,
    step: { vx: 2.1, frames: 4 },
    guard: 'mid',
    box: { x: 12, y: 44, w: 52, h: 34 },
    push: 4.4,
    gatling: ['2H'],
    specialCancel: true,
    superCancel: true,
    jumpCancel: true,
    meter: { hit: 18, block: 9, whiff: 4 },
  },
  '2L': {
    name: 'LOW JAB',
    cmd: '2 + L',
    note: 'Low poke. Block it sitting down.',
    style: 'low',
    cancelWin: 14,
    chain: ['5L'],
    stance: CROUCH,
    startup: 5,
    active: 2,
    recovery: 8,
    dmg: 26,
    hitstun: 14,
    blockstun: 10,
    hitstop: 6,
    guard: 'low',
    box: { x: 12, y: 6, w: 32, h: 18 },
    push: 1.8,
    gatling: ['2M', '5M', '2H'],
    specialCancel: true,
    superCancel: true,
    meter: { hit: 11, block: 5, whiff: 3 },
  },
  '2M': {
    name: 'LOW KICK',
    cmd: '2 + M',
    note: 'Low kick. Chains into the launcher.',
    style: 'low',
    cancelWin: 13,
    chain: ['5M'],
    stance: CROUCH,
    startup: 7,
    active: 3,
    recovery: 12,
    dmg: 48,
    hitstun: 17,
    blockstun: 12,
    hitstop: 7,
    step: { vx: 1, frames: 3 },
    guard: 'low',
    box: { x: 12, y: 4, w: 42, h: 22 },
    push: 2.8,
    gatling: ['2H', '5H'],
    specialCancel: true,
    superCancel: true,
    meter: { hit: 14, block: 7, whiff: 3 },
  },
  '2H': {
    name: 'LAUNCHER',
    cmd: '2 + H',
    note: 'Launcher. Hold UP to chase the foe.',
    style: 'launcher',
    cancelWin: 10,
    stance: CROUCH,
    startup: 9,
    active: 4,
    recovery: 20,
    dmg: 70,
    hitstun: 24,
    blockstun: 16,
    hitstop: 8,
    guard: 'mid',
    // Tall box so it also catches an opponent who is already airborne.
    box: { x: 12, y: 40, w: 56, h: 70 },
    push: 1.5,
    launch: { x: 0.7, y: 13.2 },
    step: { vx: 1.6, frames: 3 },
    gatling: [],
    specialCancel: true,
    superCancel: true,
    jumpCancel: true,
    universal: true,
    meter: { hit: 16, block: 8, whiff: 4 },
  },

  // ---------------------------------------------------------------- air
  jL: {
    name: 'AIR JAB',
    cmd: 'AIR L',
    note: 'Fast air poke. UP cancels into a jump.',
    style: 'airPunch',
    cancelWin: 16,
    stance: AIR,
    startup: 3,
    active: 4,
    recovery: 8,
    dmg: 28,
    hitstun: 17,
    blockstun: 12,
    hitstop: 6,
    guard: 'high',
    box: { x: 10, y: 30, w: 38, h: 26 },
    push: 0.8,
    gatling: ['jM', 'jH'],
    specialCancel: true,
    superCancel: true,
    meter: { hit: 11, block: 5, whiff: 2 },
  },
  jM: {
    name: 'AIR KICK',
    cmd: 'AIR M',
    note: 'Air kick. Good after a chase jump.',
    style: 'airKick',
    cancelWin: 14,
    stance: AIR,
    startup: 5,
    active: 4,
    recovery: 11,
    dmg: 46,
    hitstun: 20,
    blockstun: 14,
    hitstop: 7,
    guard: 'high',
    box: { x: 8, y: 18, w: 46, h: 34 },
    push: 1.4,
    gatling: ['jH'],
    specialCancel: true,
    superCancel: true,
    meter: { hit: 14, block: 6, whiff: 3 },
  },
  jH: {
    name: 'AIR HEAVY',
    cmd: 'AIR H',
    note: 'Heavy air swing. Ends most air strings.',
    style: 'airKick',
    cancelWin: 12,
    stance: AIR,
    startup: 6,
    active: 6,
    recovery: 15,
    dmg: 75,
    hitstun: 23,
    blockstun: 16,
    hitstop: 9,
    guard: 'high',
    box: { x: 6, y: 8, w: 54, h: 48 },
    push: 2.2,
    gatling: [],
    specialCancel: true,
    superCancel: true,
    meter: { hit: 18, block: 8, whiff: 3 },
  },
  jS: {
    name: 'DIVE KICK',
    cmd: 'AIR SPECIAL',
    note: 'Dive kick. Knocks the foe down.',
    style: 'dive',
    stance: AIR,
    startup: 10,
    active: 40,
    recovery: 12,
    dmg: 62,
    hitstun: 22,
    blockstun: 14,
    hitstop: 8,
    guard: 'high',
    box: { x: 6, y: 0, w: 36, h: 34 },
    push: 2.4,
    knockdown: true,
    dive: true,
    gatling: [],
    specialCancel: false,
    superCancel: true,
    meter: { hit: 16, block: 8, whiff: 4 },
  },

  // ---------------------------------------------------------------- specials
  '236S': {
    name: 'ORB SHOT',
    cmd: 'SPECIAL',
    note: 'Fires a slow orb across the stage.',
    style: 'cast',
    cancelWin: 8,
    stance: STAND,
    startup: 13,
    active: 1,
    recovery: 26,
    dmg: 0,
    hitstun: 20,
    blockstun: 12,
    hitstop: 7,
    guard: 'mid',
    box: { x: 20, y: 60, w: 20, h: 22 },
    push: 2,
    projectile: {
      speed: 5.2,
      w: 14,
      h: 14,
      dmg: 50,
      hitstun: 20,
      blockstun: 12,
      hitstop: 7,
      guard: 'mid',
      life: 150,
      chip: 6,
      spawnY: 66,
    },
    gatling: [],
    // A connected special may link into another special.
    specialCancel: true,
    superCancel: true,
    meter: { hit: 15, block: 8, whiff: 5 },
  },
  '623S': {
    name: 'RISING PALM',
    cmd: 'FORWARD + SPECIAL',
    note: 'Rising anti-air. Forward plus special.',
    style: 'dp',
    cancelWin: 8,
    stance: STAND,
    startup: 5,
    active: 4,
    recovery: 28,
    dmg: 95,
    hitstun: 26,
    blockstun: 16,
    hitstop: 10,
    guard: 'mid',
    box: { x: 10, y: 40, w: 34, h: 60 },
    push: 1,
    launch: { x: 1.2, y: 13.6 },
    invuln: [0, 9],
    riseSelf: 3.2,
    gatling: [],
    specialCancel: true,
    superCancel: true,
    jumpCancel: true,
    meter: { hit: 20, block: 10, whiff: 6 },
  },
  '214S': {
    name: 'SLIDE RUSH',
    cmd: 'DOWN + SPECIAL',
    note: 'Warp: reappears behind the foe.',
    style: 'rush',
    cancelWin: 8,
    stance: STAND,
    startup: 12,
    active: 4,
    recovery: 20,
    dmg: 72,
    hitstun: 24,
    blockstun: 14,
    hitstop: 9,
    guard: 'low',
    box: { x: 10, y: 0, w: 44, h: 30 },
    push: 2.6,
    knockdown: true,
    moveSelf: { vx: 5.4, frames: 12 },
    gatling: [],
    specialCancel: true,
    superCancel: true,
    meter: { hit: 16, block: 8, whiff: 5 },
  },
  DRIVE_IMPACT: {
    name: 'DRIVE IMPACT',
    cmd: 'DOWN + DRIVE',
    note: 'Armored paint rush. Costs two drive bars.',
    style: 'rush',
    anim: '5H',
    stance: STAND,
    startup: 14,
    active: 5,
    recovery: 26,
    dmg: 100,
    hitstun: 26,
    blockstun: 22,
    hitstop: 14,
    stop: 'heavy',
    guard: 'mid',
    box: { x: 10, y: 16, w: 86, h: 70 },
    push: 12,
    knockdown: true,
    armor: { hits: 1, from: 2, to: 18, damageScale: 0.5 },
    moveSelf: { vx: 6.4, frames: 17 },
    gatling: [],
    specialCancel: false,
    superCancel: false,
    meter: { hit: 0, block: 0, whiff: 0 },
    fx: 'driveImpact',
  },
  VANISH: {
    name: 'PHASE STEP',
    cmd: 'BACK + DRIVE',
    note: 'Cancel any hit into a warp. Costs two drive bars.',
    style: 'rush',
    stance: STAND,
    anim: '214S',
    startup: 1,
    active: 1,
    recovery: 6,
    dmg: 0,
    hitstun: 0,
    blockstun: 0,
    hitstop: 0,
    guard: 'mid',
    box: { x: 0, y: 0, w: 1, h: 1 },
    push: 0,
    warp: { behind: true },
    invuln: [0, 8],
    gatling: [],
    specialCancel: false,
    superCancel: false,
    meter: { hit: 0, block: 0, whiff: 0 },
  },
  BURST: {
    name: 'DRIVE BURST',
    note: 'Escape a combo with a paint burst. Costs two drive bars. A super hit cannot be burst.',
    cmd: 'DRIVE (IN HITSTUN)',
    style: 'burst',
    stance: STAND,
    startup: 8,
    active: 4,
    recovery: 26,
    dmg: 52,
    hitstun: 30,
    blockstun: 18,
    hitstop: 14,
    stop: 'heavy',
    guard: 'mid',
    box: { x: -28, y: 12, w: 104, h: 76 },
    push: 7,
    // The burst throws the foe up and out, so the escape reads as a big hit.
    launch: { x: 2.8, y: 5.6 },
    invuln: [0, 16],
    gatling: [],
    meter: { hit: 0, block: 0, whiff: 0 },
  },

  // ---------------------------------------------------------------- supers (Super + strength)
  'SP1': {
    name: 'SUPER NOVA',
    cmd: 'SUPER + L',
    note: 'Level 1. Fires a spread of orbs.',
    style: 'super1',
    stance: STAND,
    startup: 7,
    active: 6,
    recovery: 28,
    dmg: 40,
    hitstun: 24,
    blockstun: 12,
    hitstop: 8,
    guard: 'mid',
    box: { x: -10, y: 30, w: 84, h: 62 },
    push: 2,
    cost: 0,
    level: 1,
    multi: [
      { at: 4, len: 3, dmg: 40, hitstop: 6 },
      { at: 8, len: 3, dmg: 40, hitstop: 6, launch: { x: 3.2, y: 7 } },
    ],
    gatling: [],
    superCancel: false,
    meter: { hit: 0, block: 0, whiff: 0 },
  },
  'SP2': {
    name: 'RISING STORM',
    cmd: 'SUPER + M',
    note: 'Level 2. Leaves a trap that blows up.',
    style: 'super2',
    stance: STAND,
    startup: 9,
    active: 3,
    recovery: 30,
    dmg: 36,
    hitstun: 18,
    blockstun: 10,
    hitstop: 6,
    guard: 'mid',
    box: { x: 6, y: 18, w: 58, h: 74 },
    push: 1,
    invuln: [0, 10],
    cost: 0,
    level: 2,
    moveSelf: { vx: 3.4, frames: 18 },
    multi: [
      { at: 4, len: 2, dmg: 36, hitstop: 5 },
      { at: 8, len: 2, dmg: 36, hitstop: 5 },
      { at: 12, len: 2, dmg: 36, hitstop: 5 },
      { at: 16, len: 3, dmg: 36, hitstop: 5, launch: { x: 4.2, y: 9 } },
    ],
    gatling: [],
    superCancel: false,
    meter: { hit: 0, block: 0, whiff: 0 },
  },
  'SP3': {
    name: 'FINAL STRIKE',
    cmd: 'SUPER + H',
    note: 'Level 3. Plays a short cinematic finisher.',
    style: 'super3',
    stance: STAND,
    startup: 1,
    active: 1,
    recovery: 1,
    dmg: 300,
    hitstun: 40,
    blockstun: 20,
    hitstop: 10,
    guard: 'mid',
    box: { x: 0, y: 20, w: 60, h: 70 },
    push: 0,
    cost: 0,
    level: 3,
    cinematic: true,
    gatling: [],
    superCancel: false,
    meter: { hit: 0, block: 0, whiff: 0 },
  },
};

export const MOVE_ORDER = [
  '5L', '5M', '5H', '2L', '2M', '2H',
  'jL', 'jM', 'jH', 'jS',
  '236S', '236S2', '236S3L', '236S3M', '236S3H',
  '623S', '214S', '412S',
  'j236S', 'j623S', 'j214S', 'j412S',
  'DRIVE_IMPACT', 'VANISH', 'BURST', 'SP1', 'SP2', 'SP3',
];

// The engine system moves every pack can use without listing them.
const SYSTEM_MOVES = ['DRIVE_IMPACT', 'VANISH', 'BURST'];

// Every move a pack really plays, in a stable display order for the move
// lists and the select-screen tabs. The pack's own move list (`moveIds`) is
// the source: it keeps pack-specific moves (SNAP, 421S, 214S1-3) and leaves
// out inherited base placeholders, stance variants (236S@tiger) and helper
// moves that are only an emptyVariant fallback (2H_EMPTY).
export function moveReadout(char) {
  const moves = (char && char.moves) || {};
  const listed = Array.isArray(char && char.moveIds) && char.moveIds.length ? char.moveIds : null;
  const ids = listed || Object.keys(moves);
  const helpers = new Set();
  for (const id of ids) {
    const m = moves[id];
    if (m && m.emptyVariant) helpers.add(m.emptyVariant);
  }
  const seen = new Set();
  const rows = [];
  let slot = -1;
  for (const id of ids) {
    if (!moves[id] || seen.has(id) || id.includes('@') || helpers.has(id)) continue;
    seen.add(id);
    const at = MOVE_ORDER.indexOf(id);
    if (at >= 0) slot = at;
    else slot += 0.001;
    rows.push([slot, id]);
  }
  if (listed) {
    for (const id of SYSTEM_MOVES) {
      if (!moves[id] || seen.has(id)) continue;
      seen.add(id);
      rows.push([MOVE_ORDER.indexOf(id) - 0.5, id]);
    }
  }
  rows.sort((a, b) => a[0] - b[0]);
  return rows.map((r) => r[1]);
}

function hitFrom(move, extra = {}, id = 0) {
  const start = move.startup + (extra.at || 0);
  return {
    id,
    start,
    end: start + Math.max(1, extra.len !== undefined ? extra.len : move.active),
    dmg: extra.dmg !== undefined ? extra.dmg : move.dmg,
    hitstun: extra.hitstun !== undefined ? extra.hitstun : move.hitstun,
    blockstun: extra.blockstun !== undefined ? extra.blockstun : move.blockstun,
    hitstop: extra.hitstop !== undefined ? extra.hitstop : move.hitstop,
    guard: extra.guard || move.guard,
    box: extra.box || move.box,
    // A pack may leave `push` out. A missing number would reach the victim's
    // knockback and turn her velocity, then her position, into NaN.
    push: Number.isFinite(extra.push) ? extra.push : Number.isFinite(move.push) ? move.push : 0.6,
    pull: extra.pull !== undefined ? extra.pull : move.pull,
    // A pull that travels over frames (a lasso), and a second box behind the
    // fighter (a rear kick). Both are optional.
    pullFrames: extra.pullFrames !== undefined ? extra.pullFrames : move.pullFrames,
    backBox: extra.backBox !== undefined ? extra.backBox : move.backBox,
    launch: extra.launch || (extra.at !== undefined && extra.at > 0 ? null : move.launch || null),
    knockdown: extra.knockdown !== undefined ? extra.knockdown : !!move.knockdown,
    chip: extra.chip !== undefined ? extra.chip : move.chip,
    // A hit may feed a pack's status system. The engine never names one.
    status: extra.status !== undefined ? extra.status : move.status,
    // Per-hit status and pack resources. All are optional.
    slow: extra.slow !== undefined ? extra.slow : move.slow,
    burn: extra.burn !== undefined ? extra.burn : move.burn,
    drain: extra.drain !== undefined ? extra.drain : move.drain,
    bloodGain: extra.bloodGain !== undefined ? extra.bloodGain : move.bloodGain,
    // A grab bypasses the guard: blocking cannot stop it.
    unblockable: extra.unblockable !== undefined ? extra.unblockable : !!move.unblockable,
    // A command grab holds the foe; the fighter reads hold frames and the throw.
    grab: extra.grab || move.grab || null,
    // A scripted command throw: { range, startup, techFrames, onConnect }.
    // Separate from the legacy grab so old packs are untouched.
    throw: extra.throw || move.throw || null,
    // Block tuning overrides: chip fraction, guard points, block push and a
    // damage-scaling floor (used by live supers).
    chipMul: extra.chipMul !== undefined ? extra.chipMul : move.chipMul,
    guardDamage: extra.guardDamage !== undefined ? extra.guardDamage : move.guardDamage,
    blockPush: extra.blockPush !== undefined ? extra.blockPush : move.blockPush,
    scaleFloor: extra.scaleFloor !== undefined ? extra.scaleFloor : move.scaleFloor,
    noTierMul: extra.noTierMul !== undefined ? extra.noTierMul : move.noTierMul,
    superHit: extra.super !== undefined ? extra.super : move.super,
    cue: extra.cue !== undefined ? extra.cue : move.cue,
    // A grab may need blood. Below the need it does not start.
    grabBlood: extra.grabBlood !== undefined ? extra.grabBlood : move.grabBlood,
    // A connected hit may play a named visual effect: onHitFx: 'gates'.
    onHitFx: extra.onHitFx !== undefined ? extra.onHitFx : move.onHitFx,
    // A sequence hit only comes out after the previous hit connected (hit or
    // block). Packs use it for multi-stage supers; a plain hit ignores it.
    afterHit: !!extra.afterHit,
    // The hit carries its own strength, so both fighters freeze the same.
    stop: extra.stop || move.stop || hitStopStrength(move.style),
    // A proxy hit spawns away from the fighter (`origin`), and a flower hit
    // counts toward the pack's flower combo cap. Both are optional.
    origin: extra.origin !== undefined ? extra.origin : move.origin,
    flower: extra.flower !== undefined ? extra.flower : !!move.flower,
    boxData: move.box || null,
    // Feel: a move may weight its own hit. `shake` scales the camera hit
    // shake, and `flash` adds a screen flash on contact. Both are optional.
    shake: extra.shake !== undefined ? extra.shake : move.shake,
    flash: extra.flash !== undefined ? extra.flash : move.flash,
    // Per-hit gates: a hit may require (onlyIf) or be barred by (unless) a
    // boolean flag on the attacker (for example a wall rebound).
    onlyIf: extra.onlyIf !== undefined ? extra.onlyIf : move.onlyIf,
    unless: extra.unless !== undefined ? extra.unless : move.unless,
    // A hit that is live only after a wall rebound, for `len` frames.
    afterRebound: !!extra.afterRebound,
    len: extra.len !== undefined ? extra.len : move.active,
    // DETONATE: consume a status from the victim for bonus damage.
    detonate: extra.detonate !== undefined ? extra.detonate : move.detonate,
    // An air-only hit (a levitation grab) skips grounded defenders.
    airOnly: extra.airOnly !== undefined ? extra.airOnly : !!move.airOnly,
  };
}

export function prepareMove(move) {
  const hits = [hitFrom(move)];
  if (move.multi) {
    move.multi.forEach((extra, i) => hits.push(hitFrom(move, extra, i + 1)));
  }
  for (const h of hits) h.boxData = null;
  move.hits = hits;
  move.total = move.startup + move.active + move.recovery;
  move.cancelStart = move.startup;
  // Air chains get the whole recovery to link, so late presses still connect.
  move.cancelEnd = move.stance === AIR
    ? move.total
    : Math.max(move.startup + move.active, move.total - 3);
  return move;
}

function mergeDeep(target, src) {
  for (const k in src) {
    const v = src[k];
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      target[k] = mergeDeep(target[k] && typeof target[k] === 'object' ? target[k] : {}, v);
    } else {
      target[k] = Array.isArray(v) ? v.slice() : v;
    }
  }
  return target;
}

export function buildMoveset(overrides = {}) {
  const out = {};
  // A pack may also add a move of its own, so the ids come from both sides.
  const ids = new Set([...Object.keys(BASE_MOVES), ...Object.keys(overrides)]);
  for (const id of ids) {
    const merged = mergeDeep({}, BASE_MOVES[id] || {});
    if (overrides[id]) mergeDeep(merged, overrides[id]);
    merged.id = id;
    out[id] = prepareMove(merged);
  }
  return out;
}

// Classic gatling rule: light -> medium -> heavy -> launcher / special -> super.
// Chains are declared per move; these are the generic fallbacks.
export const GATLING_FALLBACK = {
  '5L': ['5M', '2M', '5H', '2H'],
  '2L': ['2M', '5M', '2H'],
  '5M': ['5H', '2H'],
  '2M': ['2H', '5H'],
  '5H': ['2H'],
  jL: ['jM', 'jH'],
  jM: ['jH'],
};

// Strength order for the loose gatling rule: L < M < H < launcher.
export function moveStrength(id) {
  if (!id) return -1;
  // A stance variant carries its base id before the @, so read that.
  const base = id.includes('@') ? id.slice(0, id.indexOf('@')) : id;
  if (base === '2H') return 3;
  const c = base[base.length - 1];
  if (c === 'L') return 0;
  if (c === 'M') return 1;
  if (c === 'H') return 2;
  return -1;
}

// Mashing light walks this chain forward, ending in the launcher.
export const AUTO_CHAIN = {
  '5L': '5M',
  '2L': '2M',
  '5M': '5H',
  '2M': '2H',
  '5H': '2H',
  jL: 'jM',
  jM: 'jH',
};

export function canGatling(fromId, toId, moves, tune) {
  const from = moves[fromId];
  if (!from) return false;
  const baseFrom = fromId.includes('@') ? fromId.slice(0, fromId.indexOf('@')) : fromId;
  const baseTo = toId.includes('@') ? toId.slice(0, toId.indexOf('@')) : toId;
  const list = from.gatling && from.gatling.length ? from.gatling : GATLING_FALLBACK[baseFrom] || [];
  if (list.includes(toId) || list.includes(baseTo)) return true;
  if (tune && tune.chainLinks !== false && from.chain && (from.chain.includes(toId) || from.chain.includes(baseTo))) {
    return true;
  }
  if (!tune || !tune.gatlingByStrength) return false;
  const a = moveStrength(fromId);
  const b = moveStrength(toId);
  if (a < 0 || b < 0) return false;
  // Air normals only chain into air normals.
  const airFrom = from.stance === 'air';
  const airTo = moves[toId] && moves[toId].stance === 'air';
  if (airFrom !== airTo) return false;
  return b > a;
}
