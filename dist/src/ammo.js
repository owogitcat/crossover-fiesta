// Generic magazine and reload system, driven by `ammo` in character.json.
//
//   "ammo": {
//     "max": 6, "reloadMove": "412S", "projectileCap": 3, "capTag": "shot",
//     "lunaticRounds": 2, "lunatic": { "dmgMul": 1.25, "hitstunAdd": 2, "pierceObjects": 1 },
//     "dryClick": { "startup": 6, "recovery": 14, "cancelAt": 8, "airLandLag": 14 },
//     "reload": { "window": [22, 31], "buffer": 3, "perfectTotal": 32, "jamRecovery": 10,
//                 "flashFrames": 30, "flashFill": 4, "cancelBlockFrame": 34 }
//   }
//
// A projectile move lists `ammoCost` (rounds for a full volley) and may add
// `volley: { count, every, ys, fan, useAllAmmo, minShots, allowPartial }`.
// A pack without `ammo` never enters this module's state machine.

import { clamp } from './util.js';
import { trace } from './debug.js';
import { profileEvent } from './vfx-profile.js';

export function ammoDef(char) {
  const a = char && char.ammo;
  return a && Number.isFinite(a.max) && a.max > 0 ? a : null;
}

export function initAmmo(f, opts = {}) {
  const def = ammoDef(f.char);
  f.volley = null;
  f.reloadInfo = null;
  f.decoyCd = 0;
  f._dryMove = null;
  if (!def) {
    f.ammo = null;
    return;
  }
  const start = opts.start === undefined ? def.max : clamp(opts.start, 0, def.max);
  f.ammo = { count: start, lunatic: 0, shotsFired: 0, spent: 0, dryThisRound: 0 };
}

export function refillAmmo(f, to) {
  if (!f || !f.ammo) return;
  const max = ammoDef(f.char).max;
  const n = to === undefined || to === 'max' ? max : to;
  f.ammo.count = clamp(n, 0, max);
}

// Lunatic rounds are replaced, never added.
export function setLunatic(f, n) {
  if (!f || !f.ammo) return;
  const max = ammoDef(f.char).max;
  f.ammo.lunatic = clamp(n, 0, max);
}

// Round-to-round carry. Called by the game at resetMatch.
export function snapshotRoundAmmo(game) {
  const out = {};
  for (const side of ['p1', 'p2']) {
    const f = game && game[side];
    if (f && f.ammo) out[side] = f.ammo.count;
  }
  return out;
}

export function roundStartAmmo(f, carry) {
  if (!f || !f.ammo) return;
  const persist = f.game && f.game.settings && f.game.settings.ammoPersist;
  if (persist && carry && carry[f.side] !== undefined && carry[f.side] !== null) {
    refillAmmo(f, carry[f.side]);
  }
}

export function countActiveShots(game, owner, tag) {
  let n = 0;
  for (const p of (game && game.projectiles) || []) {
    if (p.dead || p.owner !== owner) continue;
    if (p.def && p.def.capTag === tag) n++;
  }
  return n;
}

export function withTotal(move, total) {
  return { ...move, total, recovery: Math.max(0, total - move.startup - move.active) };
}

// The shared dry-click move for a pack. Built once per fighter.
export function dryMove(f) {
  if (f._dryMove) return f._dryMove;
  const dc = (ammoDef(f.char) || {}).dryClick || {};
  const startup = dc.startup === undefined ? 6 : dc.startup;
  const recovery = dc.recovery === undefined ? 14 : dc.recovery;
  f._dryMove = {
    id: 'DRY_CLICK',
    name: dc.name || 'DRY CLICK',
    cmd: 'SPECIAL',
    note: 'Empty magazine. Reloads on SPECIAL from frame 8.',
    style: 'cast',
    stance: f.grounded ? 'stand' : 'air',
    startup,
    active: 1,
    recovery,
    total: startup + 1 + recovery,
    hits: [],
    dmg: 0,
    hitstun: 0,
    blockstun: 0,
    hitstop: 0,
    guard: 'mid',
    box: { x: 0, y: 0, w: 0, h: 0 },
    push: 0,
    gatling: [],
    specialCancel: false,
    superCancel: false,
    jumpCancel: false,
    dryClick: true,
    cancelAt: dc.cancelAt === undefined ? 8 : dc.cancelAt,
    landTimer: dc.airLandLag === undefined ? 14 : dc.airLandLag,
    meter: { hit: 0, block: 0, whiff: 0 },
    anim: dc.anim || 'SNAP',
  };
  return f._dryMove;
}

// Decide what a move becomes with the magazine in its current state.
// Returns null when the move must not start (min ammo, unique shot, ...).
export function planAmmoMove(f, id, move, opts, game) {
  const def = ammoDef(f.char);
  if (!def) return { move, id };
  if (move.reload) {
    const R = def.reload || {};
    const spec = move.reload === true ? {} : move.reload;
    const flash = !!opts.contactNormal;
    const info = {
      result: '',
      jam: false,
      flash,
      filled: false,
      pending: false,
      blocked: false,
      from: opts.fromId || null,
    };
    let m = move;
    if (flash) {
      const total = spec.flashFrames === undefined ? (R.flashFrames === undefined ? 30 : R.flashFrames) : spec.flashFrames;
      m = withTotal(move, total);
    }
    return { move: m, id, reloadInfo: info };
  }
  if (move.projectile && move.projectile.unique) {
    const tag = move.projectile.unique;
    if ((game.projectiles || []).some((p) => !p.dead && p.owner === f && p.def && p.def.unique === tag)) return null;
  }
  if (move.ammoCost === undefined) return { move, id };
  const count = f.ammo.count;
  if (count <= 0) {
    if (move.emptyVariant && f.char.moves[move.emptyVariant]) {
      return { move: f.char.moves[move.emptyVariant], id: move.emptyVariant };
    }
    if (move.ammoOptional) return { move, id, noAmmo: true };
    return { move: dryMove(f), id: 'DRY_CLICK', dry: true };
  }
  const v = (move.volley && typeof move.volley === 'object' ? move.volley : {});
  const wanted = v.useAllAmmo ? count : (v.count || 1);
  const perShot = v.useAllAmmo ? 1 : Math.max(1, Math.round(move.ammoCost / wanted));
  const shots = Math.min(wanted, Math.floor(count / perShot));
  if (shots < 1) {
    if (move.ammoOptional) return { move, id, noAmmo: true };
    return { move: dryMove(f), id: 'DRY_CLICK', dry: true };
  }
  if (v.useAllAmmo && shots < (v.minShots || 1)) return null;
  if (shots < wanted && v.allowPartial === false) return null;
  return {
    move,
    id,
    volley: {
      shots,
      wanted,
      perShot,
      index: 0,
      every: v.every || 0,
      at: (move.projectile && move.projectile.at) || 0,
      ys: v.ys || null,
      fan: v.fan || null,
      partial: shots < wanted,
      // The projectile definition a volley copies for every round.
      def: move.projectile,
    },
  };
}

// A volley shot fires when the move frame reaches its scheduled time.
export function tickVolley(f, m, game) {
  const v = f.volley;
  if (!v || !m || !m.projectile) return;
  const base = m.startup + v.at;
  let guardCount = 0;
  while (v.index < v.shots && f.moveFrame >= base + v.index * v.every && guardCount++ < 12) {
    fireAmmoShot(f, m, game, v);
    v.index++;
  }
  if (v.index >= v.shots) f.volley = null;
}

function fireAmmoShot(f, m, game, v) {
  const def = ammoDef(f.char);
  if (!def || !f.ammo) return;
  const tag = def.capTag || 'shot';
  const cap = def.projectileCap;
  const capHit = cap && countActiveShots(game, f, tag) >= cap;
  const partialDry = v.partial && v.index === v.shots - 1;
  if (capHit) {
    // Cap rule: no shot, no cost.
    trace.log('AMMO', `CAP ${cap} - SHOT BLOCKED, NO AMMO SPENT (AMMO ${f.ammo.count}/${def.max})`);
    if (game.vfx && game.vfx.text) game.vfx.text(f.x + f.facing * 44, f.y + 92, 'CAP', 12, '#ffd6e7');
    profileEvent(game, f, 'dryClick', { x: f.x + f.facing * 34, y: f.y + 62, dir: f.facing, quiet: true });
    return;
  }
  f.ammo.count -= v.perShot;
  f.ammo.spent += v.perShot;
  f.ammo.shotsFired++;
  let d = { ...v.def, capTag: tag };
  if (v.ys) d.spawnY = v.ys[v.index % v.ys.length];
  if (v.fan) {
    const k = v.index - (v.shots - 1) / 2;
    d.vy = (v.def.vy || 0) + k * (v.fan.vyStep || 0.5);
    d.spawnY = (v.def.spawnY === undefined ? 60 : v.def.spawnY) + k * (v.fan.yStep || 0);
  }
  if (def.lunatic && f.ammo.lunatic > 0 && d.noLunatic !== true) {
    const L = def.lunatic;
    f.ammo.lunatic--;
    d.lunatic = true;
    d.dmg = Math.round((d.dmg || 0) * (L.dmgMul === undefined ? 1.25 : L.dmgMul));
    d.hitstun = (d.hitstun || 0) + (L.hitstunAdd === undefined ? 2 : L.hitstunAdd);
    d.pierce = true;
    d.pierceObjects = L.pierceObjects === undefined ? 1 : L.pierceObjects;
  }
  const sx = f.x + f.facing * (d.offsetX === undefined ? 30 : d.offsetX);
  const sy = f.y + (d.spawnY === undefined ? 60 : d.spawnY);
  if (game.spawnShot) game.spawnShot(f, d);
  else game.spawnProjectile(f, d);
  profileEvent(game, f, 'shot', { x: sx, y: sy, dir: f.facing, def: d, lunatic: !!d.lunatic });
  trace.log('AMMO', `SHOT ${d.lunatic ? 'LUNATIC ' : ''}${d.dmg} DMG (AMMO ${f.ammo.count}/${def.max}, LUN ${f.ammo.lunatic}, ACTIVE ${countActiveShots(game, f, tag)})`);
  if (partialDry) {
    // A partial burst ends with a dry click: presentation only, no extra frames.
    profileEvent(game, f, 'dryClick', { x: sx, y: sy, dir: f.facing, quiet: true });
    trace.log('AMMO', 'PARTIAL BURST ENDS DRY');
  }
}

export function resolveReload(f, m, game, result) {
  const def = ammoDef(f.char);
  const R = def.reload || {};
  const spec = m.reload === true ? {} : m.reload || {};
  const info = f.reloadInfo;
  if (!info) return;
  info.result = result;
  if (result === 'perfect') {
    const ptotal = spec.perfectTotal === undefined ? (R.perfectTotal === undefined ? 32 : R.perfectTotal) : spec.perfectTotal;
    // A flash reload is already shorter than the perfect total, so it never
    // gets longer from a perfect press.
    const total = Math.max(f.moveFrame + 1, Math.min(m.total, ptotal));
    if (total !== m.total) f.move = withTotal(m, total);
    const lun = spec.lunatic === undefined ? (def.lunaticRounds === undefined ? 2 : def.lunaticRounds) : spec.lunatic;
    setLunatic(f, lun);
    // A flash reload always fills only to its own cap, even on a perfect press.
    refillAmmo(f, info.flash ? (R.flashFill === undefined ? 4 : R.flashFill) : 'max');
    info.filled = true;
    profileEvent(game, f, 'reloadPerfect', { x: f.x, y: f.y + 54, dir: f.facing });
    trace.log('AMMO', `PERFECT RELOAD F${f.moveFrame} TOTAL ${f.move.total} AMMO ${f.ammo.count}/${def.max} LUNATIC ${f.ammo.lunatic}`);
  } else if (result === 'jam') {
    const jam = spec.jamRecovery === undefined ? (R.jamRecovery === undefined ? 10 : R.jamRecovery) : spec.jamRecovery;
    f.move = withTotal(m, m.total + jam);
    info.jam = true;
    const fill = info.flash ? (R.flashFill === undefined ? 4 : R.flashFill) : 'max';
    refillAmmo(f, fill);
    info.filled = true;
    setLunatic(f, 0);
    profileEvent(game, f, 'reloadJam', { x: f.x, y: f.y + 54, dir: f.facing });
    trace.log('AMMO', `RELOAD JAM F${f.moveFrame} TOTAL ${f.move.total} REC ${f.move.recovery + jam} AMMO ${f.ammo.count}/${def.max}`);
  } else if (result === 'normal') {
    if (!info.filled) {
      const fill = info.flash ? (R.flashFill === undefined ? 4 : R.flashFill) : 'max';
      refillAmmo(f, fill);
      info.filled = true;
    }
    setLunatic(f, 0);
    profileEvent(game, f, 'reloadInsert', { x: f.x, y: f.y + 54, dir: f.facing, flash: info.flash });
    trace.log('AMMO', `RELOAD INSERT F${f.moveFrame} AMMO ${f.ammo.count}/${def.max}`);
  }
}

// Runs at the top of attackTick, before cancels. Handles the second SPECIAL
// press for active reload, the dry-click cancel and the block cancel.
export function ammoInputTick(f, m, input, game) {
  if (!f.ammo || !m) return false;
  const def = ammoDef(f.char);
  if (m.dryClick) {
    const reloadId = def.reloadMove;
    if (reloadId && f.char.moves[reloadId] && input.pressed('S') && f.moveFrame >= m.cancelAt) {
      if (f.startMove(reloadId, { fromDry: true })) {
        trace.log('AMMO', `DRY CANCEL INTO RELOAD F${f.moveFrame}`);
        return true;
      }
    }
    return false;
  }
  if (!m.reload) return false;
  const R = def.reload || {};
  const spec = m.reload === true ? {} : m.reload;
  const info = f.reloadInfo;
  if (!info) return false;
  const win = spec.window || R.window || [22, 31];
  const buf = spec.buffer === undefined ? (R.buffer === undefined ? 3 : R.buffer) : spec.buffer;
  const frame = f.moveFrame;
  if (!info.result) {
    if (input.pressed('S')) {
      if (frame >= win[0] && frame <= win[1]) resolveReload(f, m, game, 'perfect');
      else if (frame >= win[0] - buf && frame < win[0]) {
        info.pending = true;
        trace.log('AMMO', `RELOAD BUFFERED F${frame} (WINDOW ${win[0]}-${win[1]})`);
      } else resolveReload(f, m, game, 'jam');
    } else if (info.pending && frame >= win[0]) {
      resolveReload(f, m, game, 'perfect');
    } else if (frame > win[1] || frame >= m.total - 1) {
      // Normal resolution: after the window closes, or on the last frame when a
      // shortened move (a flash reload) ends before the window is over.
      resolveReload(f, m, game, 'normal');
    }
  }
  const bc = spec.cancelBlockFrame === undefined ? (R.cancelBlockFrame === undefined ? 34 : R.cancelBlockFrame) : spec.cancelBlockFrame;
  const backHeld = f.blockHeld || f.autoBlock || input.heldDir(f.facing > 0 ? 'left' : 'right');
  if (!info.blocked && frame >= bc && backHeld) {
    info.blocked = true;
    f.endMove();
    if (input.heldDir('down')) {
      f.state = 'crouch';
      f.stateFrame = 0;
    }
    trace.log('AMMO', 'RELOAD BLOCK CANCEL');
    return true;
  }
  return false;
}

// Ammo refill at the end of a super's active frames (SP1, SP2).
export function refillAtActiveEnd(f, m) {
  if (!f.ammo || !m || !m.refillOnActiveEnd) return;
  if (f.moveFrame < m.startup + m.active) return;
  if (f._ammoRefilledFor === m) return;
  f._ammoRefilledFor = m;
  const def = ammoDef(f.char);
  refillAmmo(f, 'max');
  setLunatic(f, 0);
  trace.log('AMMO', `REFILL ${f.ammo.count}/${def.max} (MOVE ${m.id})`);
}
