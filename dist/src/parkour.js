// Generic parkour mobility, driven by character.json.
//
// A pack with a `parkour` block maps the DRIVE button (D) to contextual moves
// instead of a dash. Nothing here names a fighter.
//
//   "parkour": {
//     "tapMax": 6, "holdMin": 8, "airBudget": 2, "comboLimit": 6,
//     "comboScaleStep": 0.04, "landingCooldown": 20, "wallRange": 14,
//     "clingFrames": 40, "clingSlide": 0.4, "flowWindow": 12
//   },
//   "flow": {
//     "window": 12, "bonusFrames": 4,
//     "follow": { "PK_SLIDE": ["2M", "5H", "623S", "PK_SPRING", "214S"], ... },
//     "variants": { "2M": { "from": "PK_SLIDE", "id": "2M@slide" }, ... }
//   }
//
// D rules, in priority order:
//   1. In hitstun: burst. While blocking: pushblock. Back + D in a connected
//      attack: vanish. (Those live in the fighter and are unchanged.)
//   2. D in neutral is a TAP or a HOLD. A tap (released within `tapMax`
//      frames) is parkour. Holding past `holdMin` frames charges super meter.
//      Frames between tapMax and holdMin do nothing.
//   3. Context for the tap:
//      - in the air: wall cling (near a wall, holding toward it), else foe
//        vault (foe's head within 40 px below her feet), else air flip;
//      - on the ground: back = vanish, forward = slide, down = tunnel roll,
//        up = spring, neutral = hop.
//
// Every parkour move is a real move in `char.moves` with `parkour` metadata:
//   "PK_SLIDE": { "parkour": { "air": false, "flowAt": 14, "budget": false } }
//   "PK_AIRFLIP": { "parkour": { "air": true, "budget": true, "airFlip": true, "flipAt": 12, "flowAt": 12 } }
//   "PK_VAULT": { "parkour": { "air": true, "budget": true, "flowOn": "connect",
//                              "bounce": { "vy": 9 }, "refundAirFlip": true,
//                              "crossWhiff": { "vx": 5 } } }
//
// Generic move flags this module reads elsewhere in the engine:
//   move.parkour.budget     counts toward the per-air-time budget
//   move.parkour.airFlip    once per air time
//   move.parkour.air        landing from it starts the parkour cooldown
//   move.parkour.count      counts toward the per-combo once-each and 6 total
//   move.parkour.wall       wall action: needs both fighters able to move
//   move.parkour.vault      needs the foe's head under her feet
//   move.hurtScale          { height, from, to }: low-profile hurtbox frames
//   move.passThrough        true, or { from, to }: pushbox pass-through frames
//   move.autoFace           flip toward the foe when the move ends

import { WALL, STAGE_W, TUNE, MAX_METER } from './config.js';
import { profileEvent } from './vfx-profile.js';
import { stateModAdd, stateModMul } from './charstate.js';

export function parkourDef(char) {
  const p = char && char.parkour;
  return p && typeof p === 'object' ? p : null;
}

export function flowDef(char) {
  const f = char && char.flow;
  return f && typeof f === 'object' ? f : null;
}

export function wallLo() {
  return WALL + 18;
}

export function wallHi() {
  return STAGE_W - WALL - 18;
}

// The wall within `range` px of the fighter, or null.
export function wallNear(f, range) {
  const r = range === undefined ? 14 : range;
  const lo = wallLo();
  const hi = wallHi();
  const dl = f.x - lo;
  const dr = hi - f.x;
  if (dl <= r && dl <= dr) return { side: -1, x: lo, dist: dl };
  if (dr <= r) return { side: 1, x: hi, dist: dr };
  return null;
}

// Direction held when the D press landed.
export function snapDir(input) {
  let d = null;
  if (input && input.dir) d = input.dir('D');
  const out = {
    up: !!(d && d.up),
    down: !!(d && d.down),
    left: !!(d && d.left),
    right: !!(d && d.right),
  };
  if (!out.up && !out.down && !out.left && !out.right && input && input.cleanHeld) {
    const c = input.cleanHeld();
    out.up = !!c.up;
    out.down = !!c.down;
    out.left = !!c.left;
    out.right = !!c.right;
  }
  if (out.left && out.right) out.left = out.right = false;
  if (out.up && out.down) out.up = out.down = false;
  return out;
}

function towardWall(dir, side) {
  if (!dir) return false;
  return side < 0 ? !!dir.left : !!dir.right;
}

// Can she vault this foe right now? The foe's head must be within `drop` px
// below her feet (40 by default) and within `reachX` px horizontally (26).
export function canVault(f, opp, vdef) {
  if (!opp || opp.state === 'ko' || opp.state === 'cinematic' || opp.state === 'grabbed' || opp.state === 'knockdown') return false;
  if (opp.invulnTimer > 0) return false;
  const hb = opp.hurtbox ? opp.hurtbox() : null;
  const top = hb ? hb.y + hb.h : opp.y + 96;
  const reachX = vdef && vdef.reachX !== undefined ? vdef.reachX : 26;
  const drop = vdef && vdef.drop !== undefined ? vdef.drop : 40;
  if (Math.abs(f.x - opp.x) > reachX) return false;
  const dy = f.y - top;
  return dy >= -8 && dy <= drop;
}

// Wall actions need both fighters able to move.
export function wallActionsOk(f, opp, game) {
  if (game && game.cinematic) return false;
  if (!opp || opp.state === 'ko' || opp.state === 'cinematic' || opp.state === 'grabbed' || opp.state === 'frozen') return false;
  if (f.state === 'ko' || f.state === 'cinematic' || f.state === 'grabbed') return false;
  return true;
}

// The context action for a D tap.
export function parkourContext(f, opp, dir, game) {
  const pk = parkourDef(f.char);
  if (!pk) return null;
  if (!f.grounded) {
    const wall = wallNear(f, pk.wallRange === undefined ? 14 : pk.wallRange);
    if (wall && towardWall(dir, wall.side) && wallActionsOk(f, opp, game)) return 'PK_CLING';
    if (canVault(f, opp)) return 'PK_VAULT';
    return 'PK_AIRFLIP';
  }
  const fwd = f.facing > 0 ? dir && dir.right : dir && dir.left;
  const back = f.facing > 0 ? dir && dir.left : dir && dir.right;
  // UP has priority over BACK: a spring travels toward the held direction,
  // so UP + BACK is a backward spring, not a vanish.
  if (dir && dir.up && !dir.down) return 'PK_SPRING';
  if (back) return 'VANISH';
  if (fwd) return 'PK_SLIDE';
  if (dir && dir.down) return 'PK_TUNNEL';
  return 'PK_HOP';
}

// ---------------------------------------------------------------- flow window

export function flowFrames(f) {
  const fl = flowDef(f.char);
  const pk = parkourDef(f.char) || {};
  const base = fl && fl.window !== undefined ? fl.window : pk.flowWindow === undefined ? 12 : pk.flowWindow;
  // Active character states can extend the window (data: mods.flowBonus).
  const extra = stateModAdd(f, 'flowBonus', 0);
  return Math.max(1, Math.round(base + extra));
}

export function openFlow(f, fromId) {
  if (!flowDef(f.char)) return 0;
  f.flowFrom = fromId;
  f.flowTimer = flowFrames(f);
  profileEvent(f.game, f, 'flowOpen', { from: fromId, frames: f.flowTimer });
  return f.flowTimer;
}

// Resolve a pressed move id inside the flow window: a listed variant id or
// the same id when it is a listed follow-up. Null when it is not a flow move.
export function flowResolve(f, id) {
  const fl = flowDef(f.char);
  if (!fl || !(f.flowTimer > 0) || !f.flowFrom) return null;
  const vars = fl.variants || {};
  const v = vars[id];
  const list = Array.isArray(v) ? v : v ? [v] : [];
  for (const e of list) {
    if (e && e.from === f.flowFrom && e.id && f.char.moves[e.id]) return e.id;
  }
  const follow = fl.follow && fl.follow[f.flowFrom];
  if (Array.isArray(follow) && follow.includes(id)) return id;
  return null;
}

// True when a D-context parkour action is listed for the current flow source.
export function flowFollows(f, action) {
  const fl = flowDef(f.char);
  if (!fl) return true;
  const follow = fl.follow && fl.follow[f.flowFrom];
  return Array.isArray(follow) && follow.includes(action);
}

// ------------------------------------------------------------------ limits

export function parkourComboLive(f, opp, game) {
  const c = game && game.combo;
  const live = c && c.chain > 0 && c.side === f.side;
  const inStun = opp && (opp.state === 'hitstun' || opp.state === 'launched' || opp.state === 'blockstun');
  return !!(live || inStun);
}

// Called by Fighter.canUseMove when the combo history resets.
export function resetParkourCombo(f) {
  if (f.parkourUsed && f.parkourUsed.length) f.parkourUsed.length = 0;
  f.vaultRefunded = false;
}

// The rule check before a parkour move may start.
export function parkourAllowed(f, id, move) {
  const pk = parkourDef(f.char);
  const p = move && move.parkour;
  if (!p || !pk) return true;
  if (f.parkourCd > 0) return false;
  const game = f.game || null;
  const opp = game && game.opponentOf ? game.opponentOf(f) : null;
  if (p.wall || p.cling) {
    if (!wallActionsOk(f, opp, game)) return false;
  }
  if (p.vault) {
    if (!opp || !canVault(f, opp, p.vault === true ? null : p.vault)) return false;
  }
  if (p.budget) {
    const max = pk.airBudget === undefined ? 2 : pk.airBudget;
    if ((f.parkourAir || 0) >= max) return false;
  }
  if (p.airFlip && f.airFlipUsed) return false;
  if (p.count !== false) {
    if (!parkourComboLive(f, opp, game)) resetParkourCombo(f);
    const limit = pk.comboLimit === undefined ? 6 : pk.comboLimit;
    if (f.parkourUsed.includes(id)) return false;
    if (f.parkourUsed.length >= limit) return false;
  }
  return true;
}

// ------------------------------------------------------------------ start

// A fresh air time from the ground (a normal jump, a hop or a spring).
export function resetAirParkour(f) {
  if (!parkourDef(f.char)) return;
  f.parkourAir = 0;
  f.airFlipUsed = false;
  f.vaultRefunded = false;
  f.airParkour = false;
}

// Runs after a parkour move really started (state and move are set).
export function onParkourStart(f, id, move, game, opts = {}) {
  const p = move && move.parkour;
  if (!p) return;
  const opp = game && game.opponentOf ? game.opponentOf(f) : null;
  f.parkourLock = false;
  f.parkourCrossed = false;
  f.parkourBounced = false;
  f.wallRebound = false;
  f.wallReboundAt = 0;
  f.wallReboundUntil = 0;
  f.parkourVxLeft = null;
  if (p.count !== false) {
    if (!parkourComboLive(f, opp, game)) resetParkourCombo(f);
    f.parkourUsed.push(id);
  }
  if (p.budget) f.parkourAir = (f.parkourAir || 0) + 1;
  if (p.airFlip) f.airFlipUsed = true;
  if (p.air) f.airParkour = true;
  const dir = opts.dir || null;
  const ax = dir ? (dir.right ? 1 : 0) - (dir.left ? 1 : 0) : 0;
  if (p.faceOpp && opp) f.facing = opp.x >= f.x ? 1 : -1;
  // Travel data lives on the move itself (hop, wallRun), so any move can use it.
  const hop = move.hop;
  if (hop) {
    // A hop or spring from the ground opens a fresh air time.
    if (f.grounded) resetAirParkour(f);
    f.y = Math.max(f.y, 0.01);
    f.vy = hop.vy;
    let hx = 0;
    if (hop.towardOpp) hx = opp ? Math.sign(opp.x - f.x) || f.facing : f.facing;
    else hx = ax || (hop.faceFacing ? f.facing : 0);
    f.vx = hx * (hop.vx || 0);
    if (hop.vxFrames) f.parkourVxLeft = { vx: f.vx, frames: hop.vxFrames };
    f.airFloat = 0;
    f.chaseHome = 0;
  }
  if (move.wallRun) {
    const w = move.wallRun;
    const side = opts.wallSide !== undefined ? opts.wallSide : f.x < STAGE_W / 2 ? -1 : 1;
    const away = side < 0 ? 1 : -1;
    if (opp) f.facing = opp.x >= f.x ? 1 : -1;
    f.parkourWall = {
      side,
      x: side < 0 ? wallLo() : wallHi(),
      y0: Math.max(1, f.y),
      dir: opp ? Math.sign(opp.x - f.x) || away : away,
      frames: w.frames,
      up: w.up,
      off: w.off,
    };
    f.x = f.parkourWall.x;
    f.vx = 0;
    f.vy = 0;
    f.airFloat = 0;
  }
  if (p.airStallOnStart && f.grounded) {
    f.y = Math.max(f.y, 0.01);
  }
  profileEvent(game, f, 'parkour', { id, parkour: p, dir: f.facing, x: f.x, y: f.y });
}

// Per-frame parkour move data: wall run pin, air-flip hover, travel frames,
// whiff cross-up. Called from attackTick before the hit check.
export function parkourMoveTick(f, game) {
  const m = f.move;
  const p = m && m.parkour;
  if (!p) return;
  const frame = f.moveFrame;
  const input = f._currentInput;
  f.parkourLock = false;
  // Open the flow window at a fixed frame (hit/connect modes open on contact).
  if (p.flowAt !== undefined && frame === p.flowAt && p.flowOn !== 'hit' && p.flowOn !== 'connect') {
    openFlow(f, m.id);
  }
  if (m.hop && f.parkourVxLeft && frame >= f.parkourVxLeft.frames) {
    f.vx = 0;
    f.parkourVxLeft = null;
  }
  if (m.wallRun && f.parkourWall) {
    const wall = f.parkourWall;
    if (frame < wall.frames) {
      f.parkourLock = true;
      f.x = wall.x;
      f.y = wall.y0 + wall.up * ((frame + 1) / wall.frames);
      f.vx = 0;
      f.vy = 0;
    } else if (frame === wall.frames) {
      f.y = Math.max(f.y, 0.01);
      f.vx = wall.dir * wall.off.vx;
      f.vy = wall.off.vy;
      f.airFloat = 0;
      f.parkourLock = false;
    }
  }
  if (m.flipAt !== undefined) {
    if (frame < m.flipAt) {
      // Zero horizontal speed and hang, then flip off.
      f.parkourLock = true;
      f.vx = 0;
      f.vy = 0;
    } else if (frame === m.flipAt) {
      const ax = input && input.axis ? input.axis().x : 0;
      f.vx = ax * (m.flipVx || 0);
      f.vy = m.flipVy || 0;
      f.airFloat = 0;
      f.parkourLock = false;
      profileEvent(game, f, 'airflip', { x: f.x, y: f.y });
    }
  }
  if (p.crossWhiff && frame === m.startup + m.active && !f.connected && !f.parkourCrossed) {
    f.parkourCrossed = true;
    f.vx = f.facing * p.crossWhiff.vx;
    f.vy = Math.max(f.vy, p.crossWhiff.vy === undefined ? 1.2 : p.crossWhiff.vy);
    f.airFloat = 0;
    profileEvent(game, f, 'vaultWhiff', { x: f.x, y: f.y });
  }
}

// On hit or block: bounce off, open a flow window, refund an air flip.
export function parkourOnContact(attacker, defender, blocked, game) {
  const m = attacker && attacker.move;
  const p = m && m.parkour;
  if (!p) return;
  if ((p.flowOn === 'hit' && !blocked) || p.flowOn === 'connect') {
    // A vault only opens its flow window once per combo for the refund, but
    // the window itself always opens on contact.
    openFlow(attacker, m.id);
  }
  if (p.bounce) {
    // The hit handler ends the move into the air once the rest of the hit
    // (damage, meter, effects) has resolved, so nothing overwrites the bounce.
    attacker.parkourBounced = true;
  }
  if (p.refundAirFlip && !blocked && !attacker.vaultRefunded) {
    attacker.vaultRefunded = true;
    attacker.airFlipUsed = false;
    profileEvent(game, attacker, 'airflipRefund', { x: attacker.x, y: attacker.y });
  }
}

// End a bouncing parkour move (foe vault, flame dive) into the air at once.
// The flow window opened by parkourOnContact stays open.
export function parkourBounceEnd(f, game) {
  f.parkourBounced = false;
  const m = f.move;
  const p = m && m.parkour;
  const b = (p && p.bounce) || { vy: 9, vx: 1 };
  f.y = Math.max(f.y, 0.01);
  if (typeof f.endMove === 'function') f.endMove();
  f.state = 'air';
  f.stateFrame = 0;
  f.y = Math.max(f.y, 0.01);
  f.vy = b.vy;
  f.vx = (b.vx === undefined ? 1 : b.vx) * f.facing;
  f.airFloat = 0;
  f.airParkour = true;
  profileEvent(game, f, 'parkourBounce', { x: f.x, y: f.y, dir: f.facing, id: m ? m.id : null });
}

// Landing: an air parkour action starts the 20-frame parkour cooldown.
export function parkourOnLand(f, game) {
  const pk = parkourDef(f.char);
  if (!pk) return;
  if (f.airParkour) {
    const base = pk.landingCooldown === undefined ? 20 : pk.landingCooldown;
    const mul = stateModMul(f, 'parkourCooldownMul', 1);
    f.parkourCd = Math.max(f.parkourCd || 0, Math.round(base * mul));
  }
  f.parkourAir = 0;
  f.airFlipUsed = false;
  f.airParkour = false;
  f.vaultRefunded = false;
  f.parkourTap = null;
  f.cling = null;
  f.parkourWall = null;
  f.parkourLock = false;
  f.parkourBounced = false;
  if (game) profileEvent(game, f, 'parkourLand', {});
}

// ------------------------------------------------------------------ D button

// One frame of the D tap/hold resolver in a neutral state. Returns:
//   'none' | 'hold' (tap window, keep still) | 'charge' (meter charge runs)
//   | 'started' (a parkour move or vanish started)
export function tickParkourButton(f, opp, input, game) {
  const pk = parkourDef(f.char);
  if (!pk || !input) return 'none';
  const tap = f.parkourTap;
  const dHeld = input.heldDir('D');
  if (!tap) {
    if (input.peek && input.peek('D')) {
      const dir = snapDir(input);
      if (input.use) input.use('D');
      else input.pressed('D');
      f.parkourTap = { dir, held: 1, charge: false };
    }
    return 'none';
  }
  const holdMin = pk.holdMin === undefined ? 8 : pk.holdMin;
  if (dHeld) {
    const n = f.holdCounts ? f.holdCounts.D || 0 : tap.held + 1;
    tap.held = Math.max(tap.held, n);
    if (tap.held > holdMin) {
      tap.charge = true;
      // Held still past the hold window: charge super meter like the roster.
      if (f.meter < MAX_METER) {
        f.gainMeter(TUNE.chargeRate);
        if (f.animClock % 9 === 0 && game && game.vfx) game.vfx.burst(f.x, 66, 2, '#ffd25e');
      }
    }
    return tap.charge ? 'charge' : 'hold';
  }
  // Released. A tap is a release within tapMax frames.
  const held = tap.held;
  const tapMax = pk.tapMax === undefined ? 6 : pk.tapMax;
  f.parkourTap = null;
  if (tap.charge || held > tapMax) return 'none';
  const action = parkourContext(f, opp, tap.dir, game);
  if (!action) return 'none';
  return startParkourAction(f, opp, action, game, tap.dir) ? 'started' : 'none';
}

// D tap inside a flow window while a parkour move is still running.
function tickFlowTap(f, opp, input, game, pk) {
  let tap = f.parkourTap;
  if (!tap) {
    if (input.peek && input.peek('D')) {
      const dir = snapDir(input);
      if (input.use) input.use('D');
      else input.pressed('D');
      f.parkourTap = { dir, held: 1, charge: false, flow: true };
    }
    return false;
  }
  if (input.heldDir('D')) {
    const n = f.holdCounts ? f.holdCounts.D || 0 : tap.held + 1;
    tap.held = Math.max(tap.held, n);
    if (tap.held > (pk.holdMin === undefined ? 8 : pk.holdMin)) f.parkourTap = null;
    return false;
  }
  f.parkourTap = null;
  if (tap.held > (pk.tapMax === undefined ? 6 : pk.tapMax)) return false;
  const action = parkourContext(f, opp, tap.dir, game);
  if (!action) return false;
  return startParkourAction(f, opp, action, game, tap.dir);
}

// Start a parked action by id, paying or denying the vanish.
export function startParkourAction(f, opp, action, game, dir, opts = {}) {
  if (!action) return false;
  if (action === 'VANISH') {
    if (!f.grounded) return false;
    if (typeof f.startVanish === 'function') return f.startVanish(game);
    return false;
  }
  // Inside a flow window only the listed follow-ups are offered on D.
  if (f.flowTimer > 0 && f.flowFrom && !opts.ignoreFlow && !flowFollows(f, action)) return false;
  if (action === 'PK_CLING') {
    const pk = parkourDef(f.char);
    const wall = wallNear(f, pk.wallRange === undefined ? 14 : pk.wallRange);
    if (!wall || !towardWall(dir, wall.side)) return false;
    if (!wallActionsOk(f, opp, game)) return false;
    return startCling(f, opp, wall, game);
  }
  return f.startMove(action, { fromParkour: true, dir });
}

// Flow cancels out of the running parkour move, read at the top of attackTick.
export function parkourTryFlowCancel(f, opp, input, game) {
  if (!(f.flowTimer > 0) || !f.inputEnabled || !input) return false;
  const ch = f.char;
  const pk = parkourDef(ch);
  // D tap: context action, only when the current flow lists it.
  if (pk && tickFlowTap(f, opp, input, game, pk)) return true;
  // SPECIAL: the same direction pick the fighter uses; only listed moves.
  if (input.peek && input.peek('S')) {
    if (!f.grounded) {
      const id = ch.moves.j236S ? 'j236S' : 'jS';
      const res = flowResolve(f, id);
      if (res && ch.moves[res] && f.startMove(res, { flowCancel: true })) {
        if (input.pressed) input.pressed('S');
        return true;
      }
    } else {
      const id = f.specialChoice ? f.specialChoice(input) : '236S';
      const res = flowResolve(f, id);
      if (res && ch.moves[res] && f.startMove(res, { flowCancel: true })) {
        if (input.pressed) input.pressed('S');
        return true;
      }
    }
    return false;
  }
  for (const btn of ['H', 'M', 'L']) {
    if (!(input.peek && input.peek(btn))) continue;
    // Direction held with the button: `dir(btn)` is the snapshot the fighter
    // itself uses for 2 / 5 move picks.
    const held = (input.dir ? input.dir(btn) : input.held) || {};
    const id = f.grounded ? (held.down ? '2' : '5') + btn : 'j' + btn;
    const res = flowResolve(f, id);
    if (res && ch.moves[res] && f.startMove(res, { flowCancel: true })) {
      if (input.pressed) input.pressed(btn);
      return true;
    }
    return false;
  }
  return false;
}

// ------------------------------------------------------------------ wall cling

export function startCling(f, opp, wall, game) {
  if (!wall) return false;
  f.state = 'cling';
  f.stateFrame = 0;
  f.move = null;
  f.cling = { side: wall.side, x: wall.x };
  f.x = wall.x;
  f.vx = 0;
  f.vy = 0;
  f.parkourLock = false;
  f.airParkour = true;
  if (opp) f.facing = opp.x >= f.x ? 1 : -1;
  profileEvent(game, f, 'cling', { side: wall.side, x: wall.x, y: f.y });
  return true;
}

function dropCling(f, game) {
  const c = f.cling;
  f.cling = null;
  f.state = 'air';
  f.stateFrame = 0;
  f.vx = c ? (c.side < 0 ? 1 : -1) * 1.1 : 0;
  f.vy = 0;
  profileEvent(game, f, 'clingDrop', {});
}

function readAtk(input) {
  for (const b of ['H', 'M', 'L']) if (input.peek && input.peek(b)) return b;
  return null;
}

// The cling state tick: stick to the wall, slide slowly, and leave on D
// (wall kick, or wall run with UP), an attack button (wall dive), release, or
// the 40-frame limit.
export function clingTick(f, opp, input, game) {
  const c = f.cling;
  if (!c) {
    f.state = 'air';
    return;
  }
  const pk = parkourDef(f.char) || {};
  const max = pk.clingFrames === undefined ? 40 : pk.clingFrames;
  const slide = pk.clingSlide === undefined ? 0.4 : pk.clingSlide;
  f.x = c.x;
  f.vx = 0;
  f.vy = 0;
  if (opp) f.facing = opp.x >= f.x ? 1 : -1;
  f.y -= slide;
  if (f.y <= 0) {
    f.y = 0;
    f.state = 'idle';
    f.stateFrame = 0;
    f.cling = null;
    return;
  }
  if (f.stateFrame >= max || !f.inputEnabled || !input) {
    dropCling(f, game);
    return;
  }
  if (input.pressed('D')) {
    const up = input.heldDir('up');
    const id = up ? 'PK_WALLRUN' : 'PK_WALLKICK';
    if (f.char.moves[id] && wallActionsOk(f, opp, game)) {
      const dir = { up, down: false, left: input.heldDir('left'), right: input.heldDir('right') };
      f.cling = null;
      if (f.startMove(id, { fromParkour: true, dir, wallSide: c.side })) {
        f.x = c.x;
        return;
      }
      f.cling = c;
    }
    return;
  }
  const atk = readAtk(input);
  if (atk) {
    // L / M: the diagonal poke. H: the plunging flame kick.
    const id = atk === 'H' ? 'PK_DIVE_H' : 'PK_DIVE_L';
    if (f.char.moves[id] && wallActionsOk(f, opp, game) && input.pressed(atk)) {
      const dir = { up: false, down: false, left: input.heldDir('left'), right: input.heldDir('right') };
      f.cling = null;
      if (f.startMove(id, { fromParkour: true, dir, wallSide: c.side })) {
        f.x = Math.max(wallLo(), Math.min(wallHi(), c.x + (c.side < 0 ? 1 : -1) * 6));
        return;
      }
      f.cling = c;
    }
    return;
  }
  // Release the toward-wall direction to drop.
  const toward = c.side < 0 ? input.heldDir('left') : input.heldDir('right');
  if (!toward) dropCling(f, game);
}
