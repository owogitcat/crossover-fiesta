// Generic stage entities: planted things that grow in stages, hold a stage
// timeline, take hits, follow triggers and answer commands.
//
// A pack lists `entities` in character.json:
//   entities: { slotLimit, sameTypeLimit, hitProtect, wiltFrames, pulseEvery,
//               tellFrames, hitMeter, destroyMeter, flowerHitMeter,
//               flowerBlockMeter, tempLife, order: [...typeIds],
//               types: { <id>: { grow:{seed,sprout}, health:{sprout,bloom},
//                          hurt:{sprout:[w,h], bloom:[w,h]},
//                          attack:{ ... , trigger:'range'|'proximity'|'command',
//                                   active, tell, cooldown, blockable ... } } } }
// All numbers come from the pack. Existing characters have no `entities`
// block, so every function here is a no-op for them.
//
// State lives in `game.entities`, one flat list. It is deterministic: growth
// and trigger checks read only game state (frame, positions, cooldowns), never
// Math.random.

import { STAGE_W, WALL, GROUND_LINE } from './config.js';
import { clamp } from './util.js';

export const GARDEN_DEFAULTS = {
  slotLimit: 4,
  sameTypeLimit: 2,
  hitProtect: 6,
  wiltFrames: 600,
  pulseEvery: 40,
  tellFrames: 12,
  hitMeter: 4,
  destroyMeter: 6,
  flowerHitMeter: 8,
  flowerBlockMeter: 5,
  flowerHitGap: 20,
  tempLife: 240,
  commitGap: 44,
};

export function entityDefsOf(owner) {
  return (owner && owner.char && owner.char.entities) || null;
}

export function hasEntities(owner) {
  const d = entityDefsOf(owner);
  return !!(d && d.types && Object.keys(d.types).length);
}

function defsOf(owner) {
  const d = entityDefsOf(owner) || {};
  return {
    slotLimit: d.slotLimit === undefined ? GARDEN_DEFAULTS.slotLimit : d.slotLimit,
    sameTypeLimit: d.sameTypeLimit === undefined ? GARDEN_DEFAULTS.sameTypeLimit : d.sameTypeLimit,
    hitProtect: d.hitProtect === undefined ? GARDEN_DEFAULTS.hitProtect : d.hitProtect,
    wiltFrames: d.wiltFrames === undefined ? GARDEN_DEFAULTS.wiltFrames : d.wiltFrames,
    pulseEvery: d.pulseEvery === undefined ? GARDEN_DEFAULTS.pulseEvery : d.pulseEvery,
    tellFrames: d.tellFrames === undefined ? GARDEN_DEFAULTS.tellFrames : d.tellFrames,
    hitMeter: d.hitMeter === undefined ? GARDEN_DEFAULTS.hitMeter : d.hitMeter,
    destroyMeter: d.destroyMeter === undefined ? GARDEN_DEFAULTS.destroyMeter : d.destroyMeter,
    flowerHitMeter: d.flowerHitMeter === undefined ? GARDEN_DEFAULTS.flowerHitMeter : d.flowerHitMeter,
    flowerBlockMeter: d.flowerBlockMeter === undefined ? GARDEN_DEFAULTS.flowerBlockMeter : d.flowerBlockMeter,
    flowerHitGap: d.flowerHitGap === undefined ? GARDEN_DEFAULTS.flowerHitGap : d.flowerHitGap,
    tempLife: d.tempLife === undefined ? GARDEN_DEFAULTS.tempLife : d.tempLife,
    commitGap: GARDEN_DEFAULTS.commitGap,
    types: (entityDefsOf(owner) && entityDefsOf(owner).types) || {},
    order: (entityDefsOf(owner) && entityDefsOf(owner).order) || Object.keys((entityDefsOf(owner) && entityDefsOf(owner).types) || {}),
  };
}

export function typeDef(owner, typeId) {
  const d = entityDefsOf(owner);
  return (d && d.types && d.types[typeId]) || null;
}

export function gardenPalette(owner) {
  const prof = owner && owner.char && owner.char.vfxProfile;
  return (prof && prof.garden) || {};
}

// Every entity on the stage, or only one side's.
export function entitiesOf(game, owner) {
  const list = (game && game.entities) || [];
  return owner ? list.filter((e) => e.owner === owner && !e.wave && !e.dead) : list;
}

export function plantedCount(game, owner) {
  return entitiesOf(game, owner).length;
}

function plantColour(owner, kind) {
  const pal = gardenPalette(owner);
  const c = pal[kind];
  if (Array.isArray(c)) return c;
  return { fallback: '#ffd6e7' };
}

// ------------------------------------------------------------------ spawn / destroy

export function spawnEntity(game, owner, typeId, x, opts = {}) {
  const def = typeDef(owner, typeId);
  if (!def || !game) return null;
  if (!game.entities) game.entities = [];
  const d = defsOf(owner);
  let list = game.entities.filter((e) => e.owner === owner && !e.wave && !e.dead);
  const sameType = list.filter((e) => e.type === typeId);
  // At most sameTypeLimit of one type: the old one at the slot goes first.
  if (sameType.length >= d.sameTypeLimit && !opts.force) {
    destroyEntity(game, sameType[0], { silent: true });
  } else if (list.length >= d.slotLimit && !opts.force) {
    // A full garden: the 5th seed replaces the oldest plant.
    destroyEntity(game, list[0], { silent: true });
  }
  const stage = opts.stage || 'seed';
  const grow = def.grow || {};
  const maxHp = (def.health && def.health[stage]) || (stage === 'sprout' ? 1 : stage === 'bloom' ? 2 : 0);
  const e = {
    owner,
    side: owner.side,
    type: typeId,
    def,
    x: clamp(x, WALL + 14, STAGE_W - WALL - 14),
    y: 0,
    stage,
    stageFrame: 0,
    grow: { seed: grow.seed === undefined ? 30 : grow.seed, sprout: grow.sprout === undefined ? 30 : grow.sprout },
    hp: opts.hp !== undefined ? opts.hp : maxHp,
    maxHp: opts.hp !== undefined ? opts.hp : maxHp,
    age: 0,
    stageAge: 0,
    pulse: 0,
    tell: 0,
    tellKind: null,
    pendingCmd: false,
    cooldown: 0,
    hitProtect: 0,
    idle: 0,
    used: false,
    temp: !!opts.temp,
    life: opts.life !== undefined ? opts.life : opts.temp ? d.tempLife : 0,
    facing: owner.facing || 1,
    turn: 0,
    strike: null,
    fxT: 0,
    fxTick: 0,
    hitGap: { p1: -9999, p2: -9999 },
    hitIds: new Set(),
    dead: false,
    seed: (Math.floor(x) * 7 + (typeId.length || 1) * 13) % 97,
  };
  game.entities.push(e);
  if (game.vfx && game.vfx.petalBurst) {
    const pal = gardenPalette(owner);
    const c = pal.seed || ['#e6f7d8', '#ffd6e7'];
    if (stage !== 'seed') game.vfx.petalBurst(e.x, 6, 4, c, { up: 0.6, spread: 1.2 });
  }
  return e;
}

export function destroyEntity(game, e, opts = {}) {
  if (!e || e.dead) return;
  e.dead = true;
  if (opts.silent) return;
  if (game.vfx && game.vfx.petalBurst) {
    const pal = gardenPalette(e.owner);
    const cols = pal.petals || (pal[e.type] && (pal[e.type].petals || pal[e.type])) || ['#ffd6e7', '#fff5fa', '#ff9ec4'];
    game.vfx.petalBurst(e.x, 26, 18, cols, { up: 1.5, spread: 2.4 });
    game.vfx.ring(e.x, 20, cols[0] || '#ffd6e7', 40);
  }
}

export function clearEntities(game) {
  if (game) game.entities = [];
}

// ------------------------------------------------------------------ planting helpers

// The sow lands at `x`, pushed out of the foe's body to the nearest free spot
// and kept inside the stage walls.
export function sowAt(game, owner, x, typeId, opts = {}) {
  const d = defsOf(owner);
  const foe = game.opponentOf ? game.opponentOf(owner) : null;
  const lo = WALL + 14;
  const hi = STAGE_W - WALL - 14;
  let px = clamp(x, lo, hi);
  if (foe && foe.state !== 'ko' && Math.abs(px - foe.x) < d.commitGap) {
    const dir = px >= foe.x ? 1 : -1;
    const tries = [d.commitGap, d.commitGap + 22, d.commitGap + 44, d.commitGap + 70];
    let found = null;
    for (const off of tries) {
      for (const s of [dir, -dir]) {
        const c = clamp(foe.x + s * off, lo, hi);
        if (Math.abs(c - foe.x) >= d.commitGap && Math.abs(c - clamp(x, lo, hi)) <= off + 12) {
          found = c;
          break;
        }
      }
      if (found !== null) break;
    }
    if (found !== null) px = found;
  }
  return spawnEntity(game, owner, typeId || selectedType(owner), px, opts);
}

export function selectedType(owner) {
  const d = entityDefsOf(owner);
  if (!d) return null;
  const order = d.order || [];
  if (!order.length) return null;
  const i = ((owner.seedIndex || 0) % order.length + order.length) % order.length;
  return order[i];
}

export function cycleSeed(owner, dir = 1) {
  const d = entityDefsOf(owner);
  if (!d) return 0;
  const n = (d.order || []).length || 1;
  owner.seedIndex = (((owner.seedIndex || 0) + dir) % n + n) % n;
  return owner.seedIndex;
}

// ------------------------------------------------------------------ commands

function triggerRange(e, d) {
  const atk = e.def.attack || {};
  return atk.range === undefined ? 260 : atk.range;
}

function foeOf(game, e) {
  return game.opponentOf ? game.opponentOf(e.owner) : e.owner === game.p1 ? game.p2 : game.p1;
}

function canAutoTrigger(game, e, foe) {
  if (!foe || foe.state === 'ko') return false;
  const atk = e.def.attack || {};
  const trig = atk.trigger || 'range';
  const dx = Math.abs(foe.x - e.x);
  if (trig === 'proximity') return dx <= triggerRange(e, e.def);
  if (trig === 'command') return false;
  return dx <= triggerRange(e, e.def) && Math.abs((foe.y || 0) - e.y) < 150;
}

function startTell(e, kind, tellFrames) {
  const atk = e.def.attack || {};
  const n = atk.tell === undefined ? tellFrames : atk.tell;
  e.tell = n;
  e.tellKind = kind;
  e.pendingCmd = false;
}

// A command from the owner: every bloom fires if its trigger is valid, a
// sprout fires at half damage, a seed does nothing.
export function commandEntities(game, owner, opts = {}) {
  const d = defsOf(owner);
  let n = 0;
  for (const e of game.entities || []) {
    if (e.owner !== owner || e.dead || e.wave) continue;
    if (e.stage === 'seed') continue;
    if (e.tell > 0 || e.cooldown > 0) continue;
    const atk = e.def.attack || {};
    if (e.stage === 'sprout') {
      // A sprout answers a command at half damage.
      e.pendingCmd = true;
      startTell(e, 'cmd', d.tellFrames);
      e.sproutShot = true;
      n++;
      continue;
    }
    if (!bloomCanAnswer(game, e, opts)) continue;
    e.pendingCmd = true;
    startTell(e, 'cmd', d.tellFrames);
    n++;
  }
  return n;
}

function bloomCanAnswer(game, e, opts = {}) {
  const atk = e.def.attack || {};
  const trig = atk.trigger || 'range';
  const foe = foeOf(game, e);
  if (!foe || foe.state === 'ko') return false;
  if (trig === 'proximity') {
    if (atk.commandAnywhere || opts.force) return true;
    return Math.abs(foe.x - e.x) <= (atk.commandRange === undefined ? triggerRange(e, e.def) : atk.commandRange);
  }
  if (trig === 'command') return true;
  return Math.abs(foe.x - e.x) <= triggerRange(e, e.def);
}

// SP1: every planted flower blooms instantly and fires in a staggered volley
// over 30 frames. With no flowers, three temporary roses sprout.
export function flowerSeason(game, owner, opts = {}) {
  const d = defsOf(owner);
  let list = entitiesOf(game, owner).filter((e) => !e.dead);
  if (!list.length) {
    const order = d.order || [];
    const fill = opts.fillType || order[1] || order[0];
    if (fill) {
      for (let i = 0; i < 3; i++) {
        const x = owner.x + owner.facing * (70 + i * 84);
        spawnEntity(game, owner, fill, x, { stage: 'bloom', temp: true, force: true, life: d.tempLife });
      }
      list = entitiesOf(game, owner).filter((e) => !e.dead);
    }
  }
  let i = 0;
  for (const e of list) {
    if (e.stage !== 'bloom') {
      e.stage = 'bloom';
      e.stageFrame = 0;
      e.hp = Math.max(1, (e.def.health && e.def.health.bloom) || 2);
      e.maxHp = e.hp;
    }
    // Only the staggered timer starts the volley; a second immediate command
    // would fire each flower twice.
    e.pendingCmd = false;
    e.volleyCmd = false;
    e.volleyAt = (game.frame || 0) + 4 + i * 6;
    // The next command strike is part of this super, so it is a super hit.
    e.superVolley = true;
    e.temp = true;
    if (!e.life) e.life = d.tempLife;
    i++;
    if (i >= 8) break;
  }
  return i;
}

// SP2: a low vine wave sweeps the floor from her feet to the far wall, and up
// to three temporary Morning Glories are planted along the way. The wave is
// built from short segments with clear gaps, so it can be jumped or glided
// over, and it never fills the floor end to end.
export function overgrowth(game, owner, opts = {}) {
  const d = defsOf(owner);
  const dir = owner.facing || 1;
  const segW = opts.segW || 60;
  const gap = opts.gap || 90;
  const speed = opts.speed || 5.2;
  const range = opts.range || 1100;
  const parent = entityDefsOf(owner) || {};
  const plantType = parent.overgrowth && parent.overgrowth.type ? parent.overgrowth.type : Object.keys(d.types).find((k) => (d.types[k].attack || {}).trigger === 'proximity' && !d.types[k].attack.consumed) || Object.keys(d.types)[0];
  const wave = {
    owner,
    side: owner.side,
    wave: true,
    type: plantType,
    def: typeDef(owner, plantType) || { attack: {} },
    x: owner.x + dir * 26,
    y: 0,
    dir,
    segW,
    gap,
    stride: segW + gap,
    segs: 3,
    speed,
    maxDist: range,
    travelled: 0,
    age: 0,
    life: 0,
    dead: false,
    hitGap: { p1: -9999, p2: -9999 },
    hitIds: new Set(),
    harvest: [],
    seed: 11,
  };
  // Three temporary morning glories along the path, placed as the wave passes.
  const fill = (parent.overgrowth && parent.overgrowth.type) || plantType;
  if (fill && d.types[fill]) {
    const life = (parent.overgrowth && parent.overgrowth.life) || d.tempLife * 1.25;
    for (let i = 0; i < 3; i++) {
      const px = owner.x + dir * (150 + i * 170);
      if (px < WALL + 20 || px > STAGE_W - WALL - 20) continue;
      wave.harvest.push({ at: 150 * (i + 1), x: px, type: fill, life });
    }
  }
  if (!game.entities) game.entities = [];
  game.entities.push(wave);
  return wave;
}

// ------------------------------------------------------------------ per-frame update

export function updateEntities(game, frozen = false) {
  const list = game && game.entities;
  if (!list || !list.length) return;
  if (frozen) return;
  const frame = game.frame || 0;
  for (const e of list) {
    if (e.dead) continue;
    if (e.wave) {
      updateWave(game, e, frame);
      continue;
    }
    const owner = e.owner;
    const d = defsOf(owner);
    const atk = e.def.attack || {};
    e.age++;
    e.stageAge++;
    if (e.hitProtect > 0) e.hitProtect--;
    if (e.cooldown > 0) e.cooldown--;
    if (e.fxT > 0) e.fxT++;
    if (e.fxT > 40) e.fxT = 0;
    if (e.temp && e.life > 0) {
      e.life--;
      if (e.life <= 0) {
        destroyEntity(game, e);
        continue;
      }
    }
    // Growth advances faster while the owner is seated under a picnic buff.
    const ownerSeat = owner.state === 'seated' && owner.seatDef ? owner.seatDef : null;
    const growMul = ownerSeat && ownerSeat.growMul ? ownerSeat.growMul : 1;
    if (e.stage === 'seed') {
      e.stageFrame += growMul;
      if (e.stageFrame >= e.grow.seed) {
        e.stageFrame = 0;
        e.stage = 'sprout';
        e.hp = (e.def.health && e.def.health.sprout) || 1;
        e.maxHp = e.hp;
        e.used = false;
        if (game.vfx && game.vfx.petalBurst) {
          const pal = gardenPalette(owner);
          game.vfx.petalBurst(e.x, 8, 4, pal.seed || ['#e6f7d8'], { up: 1, spread: 1 });
        }
      }
      continue;
    }
    if (e.stage === 'sprout') {
      // A sprout that was commanded keeps its tell, then fires at half damage.
      if (e.tell > 0) {
        e.tell--;
        if (e.tell <= 0) makeStrike(game, e, e.tellKind, true);
        continue;
      }
      if (e.pendingCmd) {
        startTell(e, 'cmd', d.tellFrames);
        continue;
      }
      e.stageFrame += growMul;
      if (e.stageFrame >= e.grow.sprout) {
        e.stageFrame = 0;
        e.stage = 'bloom';
        e.hp = (e.def.health && e.def.health.bloom) || 2;
        e.maxHp = e.hp;
        e.idle = 0;
        e.pulse = 0;
        e.used = false;
        if (game.vfx && game.vfx.petalBurst) {
          const pal = gardenPalette(owner);
          const cols = (pal[e.type] && pal[e.type].petals) || pal.petals || ['#ffd6e7', '#fff5fa', '#ff9ec4'];
          game.vfx.petalBurst(e.x, 30, 10, cols, { up: 1.1, spread: 1.8 });
          game.vfx.ring(e.x, 20, cols[0] || '#ffd6e7', 34);
        }
      }
      continue;
    }
    // ---------------------------------------------------------------- bloom
    if (e.strike) continue;
    // Turn slowly toward the foe (visual facing plus beam direction).
    const foe = foeOf(game, e);
    if (foe && foe.state !== 'ko') {
      const want = foe.x >= e.x ? 1 : -1;
      if (e.facing !== want) {
        e.turn++;
        if (e.turn >= (atk.turnFrames === undefined ? 18 : atk.turnFrames)) {
          e.facing = want;
          e.turn = 0;
        }
      } else {
        e.turn = 0;
      }
    }
    if (e.pendingCmd) {
      const force = e.volleyCmd;
      e.volleyCmd = false;
      if (bloomCanAnswer(game, e, { force })) startTell(e, 'cmd', d.tellFrames);
      else e.pendingCmd = false;
    }
    if (e.tell > 0) {
      e.tell--;
      if (e.tell <= 0) {
        makeStrike(game, e, e.tellKind, false);
        if (e.def.attack && e.def.attack.cooldown) e.cooldown = e.def.attack.cooldown;
      }
      continue;
    }
    if (e.volleyAt !== undefined) {
      if (frame >= e.volleyAt && e.cooldown <= 0) {
        e.volleyAt = undefined;
        e.pendingCmd = true;
        e.volleyCmd = true;
      }
    }
    if (e.cooldown > 0) continue;
    // A proximity trap (Morning Glory, Spider Lily) watches the foe every
    // frame; the attack still waits out its 12-frame visible tell first.
    // Range flowers pulse every `pulseEvery` frames as their tell.
    const trig = atk.trigger || 'range';
    if (trig === 'proximity' || trig === 'command') {
      if (trig === 'proximity' && canAutoTrigger(game, e, foe)) startTell(e, 'pulse', d.tellFrames);
    } else {
      e.pulse++;
      if (e.pulse >= d.pulseEvery) {
        e.pulse = 0;
        if (canAutoTrigger(game, e, foe)) startTell(e, 'pulse', d.tellFrames);
      }
    }
    // A bloom that is never used wilts away.
    if (!e.used) {
      e.idle++;
      if (e.idle >= d.wiltFrames) {
        destroyEntity(game, e);
        continue;
      }
    }
  }
  game.entities = list.filter((e) => !e.dead);
}

function updateWave(game, e, frame) {
  e.age++;
  const step = e.speed;
  e.x += e.dir * step;
  e.travelled += step;
  const foe = foeOf(game, e);
  const lo = WALL;
  const hi = STAGE_W - WALL;
  if ((e.dir > 0 && e.x - e.stride * (e.segs - 1) > hi) || (e.dir < 0 && e.x + e.stride * (e.segs - 1) < lo)) {
    e.dead = true;
    return;
  }
  if (e.travelled > e.maxDist) {
    e.dead = true;
    return;
  }
  // Plant a temporary Morning Glory when the wave passes each mark.
  for (const h of e.harvest) {
    if (h.done) continue;
    if (e.travelled >= h.at) {
      h.done = true;
      if (!game.entities.some((o) => o !== e && o.owner === e.owner && !o.wave && !o.dead && Math.abs(o.x - h.x) < 30)) {
        spawnEntity(game, e.owner, h.type, h.x, { stage: 'bloom', temp: true, life: h.life, force: true });
      }
    }
  }
  if (!foe || foe.state === 'ko') return;
  // A low wave segment strikes a grounded target once per segment.
  for (let i = 0; i < e.segs; i++) {
    const sx = e.x - e.dir * e.stride * i;
    const box = { x: sx - e.segW / 2, y: 0, w: e.segW, h: 20 };
    if (foe.y > 16) continue;
    const hb = foe.hurtbox();
    if (hb.x + hb.w < box.x || hb.x > box.x + box.w) continue;
    // One hit per segment and target: a segment that is already touching the
    // foe must not strike again on the next frame.
    const key = `${foe.side}:seg${i}`;
    if (e.hitIds.has(key)) continue;
    e.hitIds.add(key);
    const hit = {
      dmg: (e.def.attack && e.def.attack.waveDmg) || 40,
      hitstun: 20,
      blockstun: 12,
      hitstop: 6,
      guard: 'low',
      push: 2.6,
      stop: 'medium',
      flower: true,
      wave: true,
      super: true,
    };
    e.strike = { hit, start: frame, end: frame + 1, hitIds: new Set(), wave: true, sx: sx };
    break;
  }
}

// The tell finished: build the strike that combat.js will apply.
function makeStrike(game, e, kind, isSprout) {
  const atk = e.def.attack || {};
  const half = isSprout ? 0.5 : 1;
  const d = defsOf(e.owner);
  // A strike fired by Flower Season (SP1) is a super hit. It clears after that
  // one strike, so the same plant's later attacks are normal flower hits.
  const superStrike = kind === 'cmd' && !!e.superVolley;
  if (superStrike) e.superVolley = false;
  let hits;
  if (Array.isArray(atk.hits) && atk.hits.length) {
    hits = atk.hits.map((h, i) => ({
      id: i,
      dmg: Math.max(1, Math.round(h.dmg * half)),
      hitstun: h.hitstun !== undefined ? h.hitstun : atk.hitstun || 16,
      blockstun: h.blockstun !== undefined ? h.blockstun : atk.blockstun || 10,
      hitstop: h.hitstop !== undefined ? h.hitstop : atk.hitstop || 5,
      guard: h.guard || atk.guard || 'mid',
      push: h.push !== undefined ? h.push : atk.push || 1.4,
      stop: h.stop || atk.stop || 'light',
      flower: true,
      flowerName: e.type,
      pull: h.pull !== undefined ? h.pull : atk.pull,
      knockdown: h.knockdown !== undefined ? h.knockdown : !!atk.knockdown,
    }));
  } else {
    hits = [
      {
        id: 0,
        dmg: Math.max(1, Math.round((atk.dmg || 10) * half)),
        hitstun: atk.hitstun || 18,
        blockstun: atk.blockstun || 12,
        hitstop: atk.hitstop || 6,
        guard: atk.guard || 'mid',
        push: atk.push || 2,
        stop: atk.stop || 'medium',
        flower: true,
        flowerName: e.type,
        pull: isSprout && atk.pull ? Math.round(atk.pull * 0.5) : atk.pull,
        knockdown: !!atk.knockdown,
        launch: atk.launch || null,
      },
    ];
  }
  if (superStrike) for (const h of hits) h.super = true;
  const active = Math.max(1, atk.active || 1);
  e.strike = {
    hits,
    start: (game.frame || 0) + 1,
    end: (game.frame || 0) + 1 + active,
    hitIds: new Set(),
    kind,
    sprout: !!isSprout,
    consumed: !!atk.consumed,
    pulse: atk.pulse !== false,
    // A beam stays live for its whole active window, so it can catch a foe
    // who walks in late. Single-frame strikes close once they resolve.
    continuous: !!atk.continuous || !!atk.beam,
  };
  if (!isSprout) e.used = true;
  e.idle = 0;
  if (e.stage === 'bloom') e.pulse = 0;
  // A single-frame caster that is consumed or has a cooldown counts from now.
  void d;
}

// Called by combat after a strike has fired: cooldown, consumption, VFX.
export function noteStrikeFired(game, e, strike, hitConnected) {
  const atk = e.def.attack || {};
  const d = defsOf(e.owner);
  e.fxT = 1;
  e.fxTick = 1;
  if (strike.consumed) {
    e.dead = true;
    return;
  }
  if (atk.cooldown) e.cooldown = atk.cooldown;
  if (atk.recover) e.cooldown = Math.max(e.cooldown, atk.recover);
  if (e.stage === 'sprout' && strike.sprout) {
    // A sprout that fired stays a sprout, with a short rest.
    e.cooldown = Math.max(e.cooldown, atk.cooldown || 40);
  }
  if (hitConnected && game.vfx) {
    const pal = gardenPalette(e.owner);
    const cols = pal.petals || ['#ffd6e7', '#fff5fa', '#ff9ec4'];
    void cols;
    void d;
  }
}

// ------------------------------------------------------------------ boxes

export function hurtboxOf(e) {
  if (!e || e.dead || e.wave) return null;
  if (e.stage === 'seed') return null; // seeds are invulnerable
  const h = (e.def.hurt && (e.def.hurt[e.stage] || e.def.hurt.bloom)) || [24, 26];
  return { x: e.x - h[0] / 2, y: e.y, w: h[0], h: h[1] };
}

// The world box of one strike hit this frame.
export function strikeBox(e, hit) {
  const atk = e.def.attack || {};
  const b = (hit && hit.box) || atk.box || { w: 60, h: 40, y: 10 };
  const dir = atk.followFacing ? e.facing : e.facing;
  if (atk.beam) {
    const w = b.w || 300;
    return { x: dir > 0 ? e.x + 10 : e.x - 10 - w, y: e.y + (b.y || 40), w, h: b.h || 24 };
  }
  const w = b.w || 60;
  const cx = e.x + dir * (b.dx || 0);
  return { x: cx - w / 2, y: e.y + (b.y === undefined ? 10 : b.y), w, h: b.h || 40 };
}

export function waveBoxes(e) {
  const out = [];
  for (let i = 0; i < e.segs; i++) {
    const sx = e.x - e.dir * e.stride * i;
    out.push({ x: sx - e.segW / 2, y: 0, w: e.segW, h: 20 });
  }
  return out;
}

// ------------------------------------------------------------------ drawing

const TAU = Math.PI * 2;

function sway(e, t) {
  return Math.sin(t * 0.06 + e.seed) * 2.2;
}

function drawSeed(g, e, t, pal) {
  const a = 0.45 + 0.25 * Math.abs(Math.sin(t * 0.1 + e.seed));
  const sx = Math.round(e.x);
  const sy = GROUND_LINE + Math.round(e.y);
  g.save();
  g.globalAlpha = a;
  g.fillStyle = pal.soil || '#7a5a3a';
  g.beginPath();
  g.ellipse(sx, sy - 2, 11, 4, 0, 0, TAU);
  g.fill();
  g.globalAlpha = 1;
  // Sparkles over a nearly invisible mound.
  for (let i = 0; i < 4; i++) {
    const ph = t * 0.08 + i * 1.7 + e.seed;
    const px = sx + Math.cos(ph) * 9;
    const py = sy - 5 - Math.abs(Math.sin(ph * 1.3)) * 7;
    g.globalAlpha = 0.35 + 0.55 * Math.abs(Math.sin(ph * 2));
    g.fillStyle = i % 2 ? pal.spark || '#fff6c8' : pal.spark2 || '#ffd6e7';
    g.fillRect(Math.round(px), Math.round(py), 2, 2);
  }
  g.restore();
}

function drawSunflower(g, e, t, h, bloomK, pal) {
  const c = pal.sunflower || {};
  const sx = Math.round(e.x + sway(e, t));
  const baseY = GROUND_LINE + Math.round(e.y);
  const stemH = Math.round(h * 64 * bloomK);
  g.save();
  // Stem.
  g.strokeStyle = c.stem || '#4f9a3c';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(Math.round(e.x), baseY);
  g.quadraticCurveTo(sx + 3, baseY - stemH * 0.5, sx, baseY - stemH);
  g.stroke();
  // Leaves.
  g.fillStyle = c.leaf || '#6fc24a';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.ellipse(sx + s * 8, baseY - stemH * (s > 0 ? 0.35 : 0.5), 8, 3.4, s * 0.5, 0, TAU);
    g.fill();
  }
  // Head.
  const hx = sx + e.facing * 3;
  const hy = baseY - stemH;
  const r = 13 * bloomK;
  if (r > 2) {
    g.fillStyle = c.petal || '#ffd23a';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + t * 0.01 + e.seed;
      g.beginPath();
      g.ellipse(hx + Math.cos(a) * r * 0.78, hy + Math.sin(a) * r * 0.78, r * 0.42, r * 0.22, a, 0, TAU);
      g.fill();
    }
    g.fillStyle = c.center || '#7a4a1e';
    g.beginPath();
    g.arc(hx, hy, r * 0.52, 0, TAU);
    g.fill();
    g.fillStyle = c.centerLight || '#a86a2c';
    g.beginPath();
    g.arc(hx - 1, hy - 1, r * 0.28, 0, TAU);
    g.fill();
  }
  g.restore();
  return { x: hx, y: hy };
}

function drawRose(g, e, t, bloomK, pal) {
  const c = pal.rose || {};
  const sx = Math.round(e.x + sway(e, t) * 0.5);
  const baseY = GROUND_LINE + Math.round(e.y);
  g.save();
  g.strokeStyle = c.stem || '#4b8a3a';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(sx - 6, baseY);
  g.lineTo(sx - 4, baseY - 20 * bloomK);
  g.moveTo(sx + 6, baseY);
  g.lineTo(sx + 5, baseY - 16 * bloomK);
  g.stroke();
  g.fillStyle = c.leaf || '#5fae46';
  g.beginPath();
  g.ellipse(sx - 10, baseY - 8, 6, 2.6, -0.4, 0, TAU);
  g.ellipse(sx + 10, baseY - 7, 6, 2.6, 0.4, 0, TAU);
  g.fill();
  const heads = [
    [sx - 4, baseY - 20 * bloomK, 5],
    [sx + 5, baseY - 16 * bloomK, 4.4],
    [sx + 0, baseY - 11 * bloomK, 3.6],
  ];
  for (let i = 0; i < heads.length; i++) {
    const [hx, hy, r0] = heads[i];
    const r = r0 * bloomK;
    if (r < 1) continue;
    g.fillStyle = c.outer || '#f06a8a';
    g.beginPath();
    g.arc(hx, hy, r, 0, TAU);
    g.fill();
    g.fillStyle = c.inner || '#c22a48';
    g.beginPath();
    g.arc(hx, hy, r * 0.55, 0, TAU);
    g.fill();
  }
  // Thorns.
  g.fillStyle = c.thorn || '#6a2a2a';
  for (let i = 0; i < 4; i++) {
    const ty = baseY - 3 - i * 5 * bloomK;
    g.beginPath();
    g.moveTo(sx - 5, ty);
    g.lineTo(sx - 9, ty - 2);
    g.lineTo(sx - 5, ty + 2);
    g.fill();
  }
  g.restore();
}

function drawMorningGlory(g, e, t, h, bloomK, pal) {
  const c = pal.morningGlory || {};
  const sx = Math.round(e.x + sway(e, t) * 0.8);
  const baseY = GROUND_LINE + Math.round(e.y);
  const vineH = Math.round(h * 44 * bloomK);
  g.save();
  g.strokeStyle = c.stem || '#5aa05e';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(sx, baseY);
  g.bezierCurveTo(sx - 8, baseY - vineH * 0.4, sx + 8, baseY - vineH * 0.7, sx, baseY - vineH);
  g.stroke();
  g.fillStyle = c.leaf || '#7ec46a';
  for (let i = 0; i < 3; i++) {
    const ly = baseY - vineH * (0.3 + i * 0.22);
    g.beginPath();
    g.ellipse(sx + (i % 2 ? 7 : -7), ly, 5, 2.4, i % 2 ? 0.5 : -0.5, 0, TAU);
    g.fill();
  }
  if (bloomK > 0.2) {
    const r = 7 * bloomK;
    g.fillStyle = c.bell || '#8a7cf0';
    g.beginPath();
    g.moveTo(sx - r, baseY - vineH);
    g.quadraticCurveTo(sx, baseY - vineH + r * 1.6, sx + r, baseY - vineH);
    g.closePath();
    g.fill();
    g.fillStyle = c.bellLight || '#d6ccff';
    g.beginPath();
    g.arc(sx, baseY - vineH + 1, r * 0.36, 0, TAU);
    g.fill();
  }
  g.restore();
}

function drawSpiderLily(g, e, t, bloomK, pal, tellK) {
  const c = pal.spiderLily || {};
  const sx = Math.round(e.x);
  const baseY = GROUND_LINE + Math.round(e.y);
  g.save();
  // Crimson glow so the mine can be avoided.
  const pulse = 0.32 + 0.2 * Math.sin(t * 0.14 + e.seed) + tellK * 0.4;
  g.globalAlpha = pulse;
  g.fillStyle = c.glow || '#ff2a3a';
  g.beginPath();
  g.ellipse(sx, baseY - 8, 22 + tellK * 8, 12 + tellK * 4, 0, 0, TAU);
  g.fill();
  g.globalAlpha = 1;
  g.strokeStyle = c.stem || '#3e7a3a';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(sx, baseY);
  g.lineTo(sx, baseY - 14 * bloomK);
  g.stroke();
  const hy = baseY - 14 * bloomK;
  const r = 11 * bloomK;
  if (r > 1) {
    g.strokeStyle = c.petal || '#c4122a';
    g.lineWidth = 2;
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI / 2 + (i - 3) * 0.36 + Math.sin(t * 0.05 + i) * 0.05;
      const len = r * (1.2 + (i % 2) * 0.25);
      g.beginPath();
      g.moveTo(sx, hy);
      g.quadraticCurveTo(sx + Math.cos(a) * len * 0.6 + Math.sin(t * 0.08 + i) * 4, hy + Math.sin(a) * len * 0.5, sx + Math.cos(a) * len, hy + Math.sin(a) * len - 3);
      g.stroke();
    }
    g.fillStyle = c.edge || '#ff5a6a';
    g.fillRect(sx - 1, hy, 2, 5);
  }
  g.restore();
}

export function drawEntityShape(g, type, stage, x, baseY, t, pal, opts = {}) {
  const e = {
    x,
    y: baseY - GROUND_LINE,
    type,
    stage,
    seed: opts.seed || 3,
    facing: opts.facing || 1,
    def: {},
    tell: 0,
  };
  const k = opts.k || 1;
  if (stage === 'seed') return drawSeed(g, e, t, pal);
  if (type === 'sunflower') {
    drawSeedless(g);
    return drawSunflower(g, e, t, stage === 'bloom' ? k : k * 0.4, stage === 'bloom' ? k : k * 0.25, pal);
  }
  if (type === 'rose') {
    const h = (drawRose(g, e, t, stage === 'bloom' ? k : k * 0.5, pal), 0);
    void h;
    return null;
  }
  if (type === 'morningGlory') return drawMorningGlory(g, e, t, stage === 'bloom' ? k : k * 0.5, stage === 'bloom' ? k : k * 0.4, pal);
  if (type === 'spiderLily') return drawSpiderLily(g, e, t, stage === 'bloom' ? k : k * 0.5, pal, 0);
  return null;
}

function drawSeedless() {}

function drawStrikeFx(g, e, t, pal) {
  const atk = e.def.attack || {};
  const now = e.fxT;
  if (!now || now > 34) return;
  const dir = e.facing;
  const sy = GROUND_LINE + e.y;
  const c = pal.petals || ['#ffd6e7', '#fff5fa', '#ff9ec4'];
  g.save();
  if (atk.beam) {
    // Sunbeam: warm bloom, white core, 16 frames active.
    const k = Math.max(0, 1 - now / 22);
    const bx = dir > 0 ? e.x + 8 : e.x - 8 - 340;
    g.globalAlpha = 0.28 * k;
    g.fillStyle = '#ffe27a';
    g.fillRect(bx, sy - 66, 340, 44);
    g.globalAlpha = 0.55 * k;
    g.fillStyle = '#ffd23a';
    g.fillRect(bx, sy - 56, 340, 24);
    g.globalAlpha = 0.95 * k;
    g.fillStyle = '#fffbe0';
    g.fillRect(bx, sy - 49, 340, 9);
    g.globalAlpha = k;
    g.fillStyle = '#ffd23a';
    g.beginPath();
    g.arc(e.x + dir * 6, sy - 24, 16 + (1 - k) * 10, 0, TAU);
    g.fill();
  } else if (e.type === 'rose') {
    // Three thin thorn trails.
    const k = Math.max(0, 1 - now / 12);
    g.globalAlpha = k;
    for (let i = 0; i < 3; i++) {
      const y = sy - (i === 0 ? 20 : i === 1 ? 46 : 38);
      g.strokeStyle = i === 2 ? '#9ee06a' : '#ff9ec4';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(e.x + dir * 6, y);
      g.lineTo(e.x + dir * 150, y + (i === 0 ? 8 : i === 1 ? -6 : -2));
      g.stroke();
    }
  } else if (e.type === 'morningGlory') {
    // Springy vine curve and a pull ripple.
    const k = Math.max(0, 1 - now / 16);
    const cy = sy - 46;
    g.globalAlpha = k;
    g.strokeStyle = '#7ec46a';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(e.x, sy);
    for (let i = 1; i <= 10; i++) {
      const u = i / 10;
      const px = e.x + Math.sin(u * 9 + now * 0.5) * 10 * u;
      const py = sy - u * cy * (1 + 0.2 * Math.sin(u * 6));
      g.lineTo(px, py);
    }
    g.stroke();
    g.strokeStyle = '#d6ccff';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(e.x, sy - 14, 12 + now * 2.4, 0, TAU);
    g.stroke();
  } else if (e.type === 'spiderLily') {
    // Crimson shockwave and a ring of embers.
    const k = Math.max(0, 1 - now / 26);
    g.globalAlpha = 0.55 * k;
    g.fillStyle = '#ff2a3a';
    g.beginPath();
    g.ellipse(e.x, sy - 10, 26 + now * 5, 14 + now * 2.4, 0, 0, TAU);
    g.fill();
    g.globalAlpha = k;
    g.strokeStyle = '#ff8a97';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(e.x, sy - 26, 18 + now * 4.2, 0, TAU);
    g.stroke();
    const cols = ['#ff2a3a', '#e5384f', '#ff9ec4'];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + e.seed;
      const r = 14 + now * 3.4;
      g.fillStyle = cols[i % cols.length];
      g.fillRect(Math.round(e.x + Math.cos(a) * r), Math.round(sy - 22 + Math.sin(a) * r * 0.8 - now * 0.8), 2, 2);
    }
  }
  void c;
  g.restore();
}

export function drawWave(g, e, t, pal) {
  const c = pal.morningGlory || {};
  const dir = e.dir;
  g.save();
  for (let i = 0; i < e.segs; i++) {
    const sx = Math.round(e.x - dir * e.stride * i);
    g.fillStyle = 'rgba(20,40,20,0.25)';
    g.beginPath();
    g.ellipse(sx, GROUND_LINE - 2, e.segW / 2, 5, 0, 0, TAU);
    g.fill();
    g.strokeStyle = c.stem || '#4f9a3c';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(sx - e.segW / 2, GROUND_LINE - 2);
    for (let n = 0; n <= 6; n++) {
      const u = n / 6;
      const px = sx - e.segW / 2 + u * e.segW;
      const py = GROUND_LINE - 2 - Math.sin(u * Math.PI) * (14 + Math.sin(t * 0.3 + i + n) * 3);
      g.lineTo(px, py);
    }
    g.stroke();
    g.fillStyle = c.bell || '#8a7cf0';
    for (let n = 0; n < 3; n++) {
      const px = sx - e.segW / 2 + 12 + n * 18;
      g.beginPath();
      g.arc(px, GROUND_LINE - 15 - (n % 2) * 4, 3.4, 0, TAU);
      g.fill();
    }
  }
  g.restore();
}

export function drawEntities(game, g) {
  const list = game && game.entities;
  if (!list || !list.length) return;
  const t = game.frame || 0;
  for (const e of list) {
    if (e.dead) continue;
    const pal = gardenPalette(e.owner);
    if (e.wave) {
      drawWave(g, e, t, pal);
      continue;
    }
    const baseY = GROUND_LINE + Math.round(e.y);
    // A seed's mound sits on the floor.
    if (e.stage === 'seed') {
      drawSeed(g, e, t, pal);
      continue;
    }
    g.save();
    if (e.stage === 'sprout') {
      const k = clamp(e.stageFrame / Math.max(1, e.grow.sprout), 0, 1);
      const drawK = 0.55 + k * 0.35;
      if (e.type === 'sunflower') drawSunflower(g, e, t, drawK, 0.22 + k * 0.1, pal);
      else if (e.type === 'rose') drawRose(g, e, t, drawK, pal);
      else if (e.type === 'morningGlory') drawMorningGlory(g, e, t, drawK, 0.5, pal);
      else if (e.type === 'spiderLily') drawSpiderLily(g, e, t, drawK, pal, 0);
    } else {
      // Bloom: pulse and sway, and brighten while a 12-frame tell runs.
      const tellK = e.tell > 0 ? 1 - e.tell / Math.max(1, defsOf(e.owner).tellFrames) : 0;
      if (tellK > 0) {
        const cols = (pal[e.type] && pal[e.type].petals) || pal.petals || ['#ffd6e7'];
        g.globalAlpha = 0.35 + 0.4 * Math.abs(Math.sin(t * 0.5));
        g.fillStyle = cols[0];
        g.beginPath();
        g.ellipse(e.x, baseY - 22, 26 + tellK * 8, 30 + tellK * 6, 0, 0, TAU);
        g.fill();
        g.globalAlpha = 1;
        g.strokeStyle = '#ffffff';
        g.lineWidth = 1.5;
        g.beginPath();
        g.arc(e.x, baseY - 24, 14 + tellK * 14, 0, TAU);
        g.stroke();
      }
      if (e.type === 'sunflower') {
        const head = drawSunflower(g, e, t, 1, 1, pal);
        if (tellK > 0 && head) {
          g.globalAlpha = tellK;
          g.fillStyle = '#fffbe0';
          g.beginPath();
          g.arc(head.x, head.y, 8 + tellK * 4, 0, TAU);
          g.fill();
        }
      } else if (e.type === 'rose') drawRose(g, e, t, 1, pal);
      else if (e.type === 'morningGlory') drawMorningGlory(g, e, t, 1, 1, pal);
      else if (e.type === 'spiderLily') drawSpiderLily(g, e, t, 1, pal, tellK);
    }
    g.restore();
    // Health pips over a wounded plant, and petals when it breaks.
    if (e.hp < e.maxHp && e.maxHp > 0) {
      for (let i = 0; i < e.maxHp; i++) {
        g.fillStyle = i < e.hp ? '#9dffbf' : 'rgba(0,0,0,0.4)';
        g.fillRect(Math.round(e.x) - e.maxHp * 3 + i * 6, baseY - 82, 4, 2);
      }
    }
    drawStrikeFx(g, e, t, pal);
  }
}

export function drawEntityPreview(g, typeId, stage, t, palette, x, y) {
  const pal = palette || {};
  const px = x === undefined ? 240 : x;
  const baseY = y === undefined ? GROUND_LINE : y;
  if (stage === 'seed') {
    drawSeed(g, { x: px, y: baseY - GROUND_LINE, seed: 3 }, t, pal);
    return;
  }
  if (stage === 'sprout') {
    if (typeId === 'sunflower') drawSunflower(g, { x: px, y: baseY - GROUND_LINE, seed: 3, facing: 1 }, t, 0.7, 0.24, pal);
    else if (typeId === 'rose') drawRose(g, { x: px, y: baseY - GROUND_LINE, seed: 3, facing: 1 }, t, 0.65, pal);
    else if (typeId === 'morningGlory') drawMorningGlory(g, { x: px, y: baseY - GROUND_LINE, seed: 3, facing: 1 }, t, 0.7, 0.5, pal);
    else drawSpiderLily(g, { x: px, y: baseY - GROUND_LINE, seed: 3, facing: 1 }, t, 0.65, pal, 0);
    return;
  }
  if (typeId === 'sunflower') drawSunflower(g, { x: px, y: baseY - GROUND_LINE, seed: 3, facing: 1 }, t, 1, 1, pal);
  else if (typeId === 'rose') drawRose(g, { x: px, y: baseY - GROUND_LINE, seed: 3, facing: 1 }, t, 1, pal);
  else if (typeId === 'morningGlory') drawMorningGlory(g, { x: px, y: baseY - GROUND_LINE, seed: 3, facing: 1 }, t, 1, 1, pal);
  else drawSpiderLily(g, { x: px, y: baseY - GROUND_LINE, seed: 3, facing: 1 }, t, 1, pal, 0.3);
}
