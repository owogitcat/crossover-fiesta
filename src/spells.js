// Generic data-driven spell features shared by any pack:
//  - mana regen / cast lockout / drained state (resource.regen + resource.drained)
//  - move mana costs (move.manaCost) and drained spell lock
//  - directional blink with charges and a cooldown (move.blink)
//  - a one-hit barrier shell (move.barrier)
//  - book-launched shot lists (move.bookShots)
//  - field casts (move.field) — the field itself lives in field.js
// Nothing here names a character. A pack without these blocks is unchanged.

import { WALL, STAGE_W } from './config.js';
import { clamp } from './util.js';
import { companionCatchup, companionWorld } from './companion.js';
import { spawnField } from './field.js';

export function regenDefOf(char) {
  const res = char && char.resource;
  return res && res.regen && typeof res.regen === 'object' ? res.regen : null;
}

export function drainedDefOf(char) {
  const res = char && char.resource;
  return res && res.drained && typeof res.drained === 'object' ? res.drained : null;
}

export function blinkMoveOf(char) {
  const moves = (char && char.moves) || {};
  for (const id of Object.keys(moves)) {
    if (moves[id] && moves[id].blink) return { id, move: moves[id] };
  }
  return null;
}

export function initSpells(f) {
  f.castLock = 0;
  f.drainedTimer = 0;
  f.drainedFlash = 0;
  f.barrier = null;
  f.barrierFlash = 0;
  f.bookShotsFired = 0;
  f.fieldCastDone = false;
  f.blinkMax = 0;
  f.blinkCharges = 0;
  f.blinkCd = 0;
  f.blinkCdMax = 0;
  const bm = blinkMoveOf(f.char);
  if (bm) {
    const b = bm.move.blink || {};
    f.blinkMax = b.charges === undefined ? 2 : b.charges;
    f.blinkCharges = f.blinkMax;
    f.blinkCdMax = b.cooldown === undefined ? 90 : b.cooldown;
    f.blinkCd = 0;
  }
}

// Gate before a move starts. Returns a deny message, or null when it can start.
export function spellDeny(f, move) {
  if (move.manaCost !== undefined && move.manaCost > 0) {
    const d = drainedDefOf(f.char);
    if (f.drainedTimer > 0 && (!d || d.spellLock !== false)) return d && d.text ? d.text : 'DRAINED';
    if (f.resource < move.manaCost) return (f.resourceDef && f.resourceDef.emptyText) || 'NO MANA';
  }
  if (move.blink && f.blinkMax > 0 && f.blinkCharges <= 0 && f.blinkCd > 0) {
    return move.blink.deniedText || 'NO STEP';
  }
  return null;
}

// Called when a move with a mana cost actually starts.
export function spellStart(f, move) {
  if (move.manaCost !== undefined && move.manaCost > 0) {
    f.resource = Math.max(0, f.resource - move.manaCost);
    const r = regenDefOf(f.char);
    f.castLock = r && r.castLockFrames !== undefined ? r.castLockFrames : 40;
    if (f.resource <= 1e-6) {
      f.resource = 0;
      const d = drainedDefOf(f.char);
      if (d) {
        f.drainedTimer = d.frames === undefined ? 60 : d.frames;
        f.drainedFlash = 1;
      }
    }
  }
  if (move.blink && f.blinkMax > 0) {
    f.blinkCharges = Math.max(0, f.blinkCharges - 1);
    if (f.blinkCharges <= 0) f.blinkCd = f.blinkCdMax || 90;
  }
}

// Live-frame tick: mana regen, drained timer, blink cooldown, barrier timer.
export function tickSpells(f, game) {
  const res = f.resourceDef;
  const regen = res ? res.regen : null;
  if (res && regen && f.state !== 'ko') {
    if (f.castLock > 0) {
      f.castLock--;
    } else {
      const held = f.blockHeld || f.autoBlock || f.state === 'blockstun';
      const stunned = f.state === 'hitstun' || f.state === 'launched' || f.state === 'knockdown' || f.state === 'grabbed' || f.state === 'frozen';
      let rate = regen.perFrame === undefined ? 0.3 : regen.perFrame;
      if (held) rate = regen.blockPerFrame === undefined ? 0.12 : regen.blockPerFrame;
      else if (stunned) rate = regen.hitstun === undefined ? 0 : regen.hitstun;
      if (regen.castingStops !== false && f.state === 'attack' && f.move && f.move.manaCost !== undefined) rate = 0;
      if (rate > 0) f.resource = Math.min(f.resourceMax, f.resource + rate);
    }
  }
  if (f.drainedTimer > 0) {
    f.drainedTimer--;
    if (f.drainedTimer % 4 === 0) f.drainedFlash = 1;
    else f.drainedFlash = Math.max(0, f.drainedFlash - 0.25);
  } else {
    f.drainedFlash = Math.max(0, f.drainedFlash - 0.1);
  }
  if (f.blinkMax > 0 && f.blinkCd > 0) {
    f.blinkCd--;
    if (f.blinkCd <= 0) {
      f.blinkCd = 0;
      f.blinkCharges = f.blinkMax;
      if (f.companion) companionCatchup(f);
    }
  }
  if (f.barrier) {
    f.barrier.framesLeft--;
    if (f.barrier.framesLeft <= 0) f.barrier = null;
  }
  if (f.barrierFlash > 0) f.barrierFlash--;
}

// A blink executes once per move, on the blink's chosen frame (default 1).
export function tickBlink(f, m, input, game) {
  const b = m.blink;
  if (!b) return;
  const at = b.at === undefined ? 1 : b.at;
  if (f.moveFrame !== at) return;
  const dist = b.dist === undefined ? 150 : b.dist;
  const facing = f.facing;
  let dir = b.defaultDir === undefined ? -1 : b.defaultDir;
  if (b.useDir !== false && input) {
    const left = input.heldDir('left');
    const right = input.heldDir('right');
    if (left !== right) {
      const worldDir = right ? 1 : -1;
      dir = worldDir === facing ? 1 : -1;
    }
  }
  const before = f.x;
  const lo = WALL + 22;
  const hi = STAGE_W - WALL - 22;
  f.x = clamp(f.x + dir * dist * facing, lo, hi);
  f.vx = 0;
  if (Math.abs(f.x - before) > 1) {
    f.wallBounced = false;
  }
  // The companion is left behind in world space and springs after her.
  if (f.companion) {
    f.companion.x -= dir * dist;
    f.companion.vx = 0;
    f.companion.vy = 0;
  }
  companionCatchup(f);
  if (game && game.vfx) {
    const c = (b.colors && b.colors.ring) || '#b07cff';
    game.vfx.ring(before, (f.y || 0) + 4, c, 62);
    game.vfx.ring(before, (f.y || 0) + 4, '#fff0ff', 34);
    game.vfx.ring(f.x, (f.y || 0) + 4, c, 54);
    game.vfx.burst(before, 54, 14, c);
    game.vfx.burst(f.x, 54, 16, '#fff0ff');
  }
  if (game && game.camera && game.camera.shake) game.camera.shake(2, 5);
}

// A one-hit barrier: set up on the move's startup frame.
export function startBarrier(f, m) {
  const b = m.barrier;
  if (!b) return;
  f.barrier = {
    framesLeft: b.frames === undefined ? 40 : b.frames,
    hitsLeft: b.hits === undefined ? 1 : b.hits,
    def: b,
  };
  if (f.game && f.game.vfx) {
    const c = (b.colors && b.colors.ring) || '#b07cff';
    f.game.vfx.ring(f.x + f.facing * 34, 64, c, 40);
    f.game.vfx.ring(f.x + f.facing * 34, 64, '#ffffff', 22);
  }
}

// Does this hit beat the barrier? Throws, grabs, unblockables and supers do not.
export function barrierExcludes(f, hit, attacker) {
  const b = f.barrier && f.barrier.def ? f.barrier.def : {};
  if (hit.throw || hit.grab || hit.unblockable) return true;
  if (hit.super) return true;
  const am = attacker && attacker.move;
  if (am && (am.level >= 1 || am.cinematic || am.cinematicOnHit || am.liveSuper)) return true;
  const ex = Array.isArray(b.excludes) ? b.excludes : ['throw', 'super', 'grab', 'unblockable'];
  if (ex.includes('throw') && (hit.throw || hit.grab)) return true;
  if (ex.includes('super') && hit.super) return true;
  if (ex.includes('projectile') && hit.projectile) return true;
  return false;
}

// The barrier eats the hit, then breaks with a recoil. Returns true if absorbed.
export function absorbBarrier(f, hit, attacker, game) {
  if (!f.barrier || f.barrier.hitsLeft <= 0) return false;
  if (barrierExcludes(f, hit, attacker)) return false;
  f.barrier.hitsLeft--;
  f.barrierFlash = 10;
  const b = f.barrier.def || {};
  const c = (b.colors && b.colors.ring) || '#b07cff';
  const bx = f.x + f.facing * (b.offsetX === undefined ? 34 : b.offsetX);
  const by = (f.y || 0) + (b.offsetY === undefined ? 62 : b.offsetY);
  if (game && game.vfx) {
    game.vfx.ring(bx, by, c, 66);
    game.vfx.ring(bx, by, '#ffffff', 38);
    game.vfx.burst(bx, by, 20, c);
    game.vfx.text(bx, by + 34, (b.text && b.text.break) || 'BARRIER BREAK', 18, c);
  }
  if (game && game.camera && game.camera.shake) game.camera.shake(4, 9);
  // Recoil: she slides back a little as the shell shatters.
  f.vx = -f.facing * (b.recoil === undefined ? 3.2 : b.recoil);
  f.barrier = null;
  if (attacker && attacker.vx !== undefined) attacker.vx = -attacker.facing * 2.2;
  return true;
}

// Book-launched shot list (move.bookShots). Each entry fires at startup + at.
export function tickBookShots(f, m, game) {
  const bs = m.bookShots;
  if (!bs || !Array.isArray(bs.times) || !bs.def) return;
  const base = m.startup + (bs.at || 0);
  while (f.bookShotsFired < bs.times.length && f.moveFrame >= base + bs.times[f.bookShotsFired]) {
    const i = f.bookShotsFired;
    const def = { ...bs.def };
    if (bs.dmgs && bs.dmgs[i] !== undefined) def.dmg = bs.dmgs[i];
    if (bs.ring) {
      const n = bs.times.length;
      const ang = n > 1 ? (-1 + (2 * i) / (n - 1)) * (bs.ring.spread === undefined ? 1.15 : bs.ring.spread) : 0;
      const sp = bs.ring.rise === undefined ? 5.4 : bs.ring.rise;
      def.vx = Math.sin(ang) * sp;
      def.vy = Math.cos(ang) * sp;
      def.fanIndex = i;
    }
    if (bs.fan && bs.fan.length) {
      const fan = bs.fan[i % bs.fan.length];
      def.vx = fan.vx;
      def.vy = fan.vy;
    }
    def.fromCompanion = bs.fromCompanion !== false;
    def.spawnAtCompanion = true;
    if (bs.superShot !== undefined) def.superShot = bs.superShot;
    if (game.spawnShot) game.spawnShot(f, def);
    else if (game.spawnProjectile) game.spawnProjectile(f, def);
    if (game.vfx) {
      const p = companionWorld(f);
      const c = def.color || '#ffd6ff';
      if (p) {
        game.vfx.burst(p.x, p.y, 8, c);
        game.vfx.ring(p.x, p.y, c, 26);
      }
    }
    f.bookShotsFired++;
  }
}

// Field cast: book flies above the foe during startup, field starts on the
// first active frame.
export function tickFieldCast(f, m, game) {
  const fd = m.field;
  if (!fd) return;
  if (f.moveFrame < m.startup) {
    const foe = game && game.opponentOf ? game.opponentOf(f) : null;
    if (foe && f.companion) {
      const lx = (foe.x - f.x) * f.facing;
      if (!f.companion.override) f.companion.override = { x: lx, y: fd.bookY === undefined ? 106 : fd.bookY, frames: 9999, force: true };
      else {
        f.companion.override.x = lx;
        f.companion.override.y = fd.bookY === undefined ? 106 : fd.bookY;
        f.companion.override.frames = 9999;
        f.companion.override.force = true;
      }
    }
    return;
  }
  if (f.fieldCastDone) return;
  f.fieldCastDone = true;
  if (f.companion && f.companion.override) f.companion.override = null;
  const foe = game && game.opponentOf ? game.opponentOf(f) : null;
  const x = fd.centerOnFoe === false ? f.x + f.facing * (fd.dist === undefined ? 120 : fd.dist) : foe ? foe.x : f.x + f.facing * 100;
  spawnField(game, f, fd, x);
}

// Barrier shell icon state for the HUD.
export function barrierActive(f) {
  if (f && f.barrier) return true;
  return !!(f && f.liveSuperCharge && f.liveSuperCharge.shellHits > 0);
}

// Draw the barrier hexagon shell (world canvas). Called from Fighter.render.
export function drawSpellOverlay(g, f, game) {
  if (!f.barrier) return;
  const b = f.barrier.def || {};
  const c = (b.colors && b.colors.ring) || '#b07cff';
  const cx = (f.drawX === undefined ? f.x : f.drawX) + f.facing * (b.offsetX === undefined ? 34 : b.offsetX);
  const cy = 214 - ((f.drawY === undefined ? f.y : f.drawY) + (b.offsetY === undefined ? 62 : b.offsetY));
  const r = b.radius === undefined ? 30 : b.radius;
  const t = (game && game.frame) || 0;
  g.save();
  g.translate(Math.round(cx), Math.round(cy));
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = 0.75 + 0.15 * Math.sin(t * 0.25);
  g.strokeStyle = c;
  g.lineWidth = 2;
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = t * 0.04 + (i * Math.PI) / 3;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
  g.stroke();
  g.globalAlpha = 0.28;
  g.fillStyle = c;
  g.fill();
  g.globalAlpha = 0.85;
  g.strokeStyle = '#fff0ff';
  g.lineWidth = 1;
  g.beginPath();
  g.arc(0, 0, r * 0.52, 0, Math.PI * 2);
  g.stroke();
  g.restore();
  if (f.barrierFlash > 0) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = f.barrierFlash / 10;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(cx, cy, r + (10 - f.barrierFlash) * 2, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }
}
