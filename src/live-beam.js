// Live beam super: a real-time Level 3 that plays during the fight with no
// cutscene. Everything is data in the move's `liveSuper` block with
// `kind: "beam"`:
//
//   flash (20) -> charge (50) -> telegraph (12) -> beam (140 live) -> recovery (36)
//
// During the beam the owner is rooted and cannot block. Up/down shifts the
// band's centre height slowly (0.6 px/frame between 45 and 85). The band is a
// world-unit thick rectangle across the stage to the far wall in front of her.
// Ticks land every 5 frames; the last tick launches and knocks down.

import { STAGE_W, WALL, VIEW, hitStopFrames } from './config.js';
import { sfx } from './audio.js';
import { trace } from './debug.js';
import { wantsBlock } from './combat.js';
import { hurtboxOf, destroyEntity } from './entities.js';
import { clamp, makeCanvas } from './util.js';
import { companionOverride } from './companion.js';

const SCREEN = VIEW;

const DEFAULTS = {
  flashFrames: 20,
  chargeFrames: 50,
  telegraphFrames: 12,
  beamFrames: 140,
  recoveryFrames: 36,
  bookOffset: 44,
  bookHeight: 62,
  bookStartX: 38,
  aim: { start: 65, min: 45, max: 85, speed: 0.6 },
  band: { thickness: 90, rampFrames: 24, rampFrom: 40, minBottom: 12 },
  damage: { total: 300, ticks: 28, every: 5, scaleFloor: 0.7 },
  tick: { hitstun: 14, blockstun: 10, hitstop: 2, push: 0.9, guardPerTick: 2.5, chipMul: 0.15, stop: 'light' },
  earlyRelease: { after: 60, fadeFrames: 8 },
  barrierShell: { hits: 1, delayNextTick: 12, dizzy: 70 },
  camera: { zoomOut: 0.82, shake: 1.8 },
  roundWait: 200,
  colors: {
    edge: '#1c0d4a',
    violet: '#7b3fe4',
    magenta: '#ff5fd2',
    core: '#fff0fb',
    hot: '#ffffff',
    glow: '#b07cff',
  },
  subtitles: null,
};

let NEBULA_STRIP = null;
function nebulaStrip() {
  if (NEBULA_STRIP) return NEBULA_STRIP;
  if (typeof document === 'undefined') return null;
  try {
    const { canvas, g } = makeCanvas(128, 32);
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 128; x++) {
        const n =
          0.5 +
          0.22 * Math.sin(x * 0.19 + y * 0.7) +
          0.16 * Math.sin(x * 0.09 - y * 1.3 + 0.7) +
          0.09 * Math.sin(x * 0.41 + y * 1.9 + 2.1);
        if (n < 0.45) continue;
        const a = clamp((n - 0.45) * 2.4, 0, 1);
        g.fillStyle = `rgba(255,235,255,${a.toFixed(3)})`;
        g.fillRect(x, y, 1, 1);
      }
    }
    NEBULA_STRIP = canvas;
  } catch (err) {
    NEBULA_STRIP = null;
  }
  return NEBULA_STRIP;
}

function tierOf(game) {
  const s = (game && game.settings) || {};
  const q = s.vfxQuality;
  if (q === 'low' || q === 'medium' || q === 'high') return q;
  if (s.lighting === 'off') return 'low';
  if (s.lighting === 'low') return 'medium';
  return 'high';
}

export class LiveBeam {
  constructor(system, owner, move, def) {
    this.system = system;
    this.game = owner.game;
    this.owner = owner;
    this.move = move;
    this.def = def;
    this.kind = 'beam';
    this.isBeam = true;
    this.phase = 'flash';
    this.phaseFrame = 0;
    this.frame = 0;
    this.aimCenter = def.aim.start;
    this.thicknessMul = 1;
    this.clash = false;
    this.remaining = def.beamFrames;
    this.earlyReleaseAt = -1;
    this.fadeFrames = 0;
    this.shellHits = def.barrierShell.hits;
    this.shellAbsorbed = 0;
    this.delayNextTick = 0;
    this.tickTimer = 0;
    this.tickIndex = 0;
    this.ticksLanded = 0;
    this.ticksBlocked = 0;
    this.ticksMissed = 0;
    this.damageDealt = 0;
    this.baseScale = 1;
    this.lastTickDmg = 0;
    this.tickDamages = [];
    this.roundWait = def.roundWait;
    this.pausedFrames = 0;
    this.done = false;
    this.broken = false;
    this.brokenReason = null;
    this.koPulse = false;
    this.dizzyFrames = 0;
    this.startedAt = owner.game && owner.game.frame !== undefined ? owner.game.frame : 0;
    this.beamStartX = owner.x;
    this.hitSeq = 0;
    this.pendingTicks = 0;
    this.smoke = 0;
    this.subtitleTimer = 0;
    this.ownedSubtitle = null;
  }

  // ------------------------------------------------------------ lifecycle

  begin() {
    const o = this.owner;
    const g = this.game;
    o.state = 'charge';
    o.stateFrame = 0;
    o.move = this.move;
    o.moveFrame = 0;
    o.vx = 0;
    o.vy = 0;
    o.blockHeld = false;
    o.autoBlock = false;
    o.liveSuperFlash = this;
    o.liveSuperCharge = null;
    o.liveSuperPose = 0;
    o.superHit = true;
    this.aimCenter = this.def.aim.start;
    const foe = g && g.opponentOf ? g.opponentOf(o) : null;
    if (foe && foe.state !== 'ko') o.facing = foe.x >= o.x ? 1 : -1;
    this.beamStartX = o.x + o.facing * this.def.bookOffset;
    if (g && g.vfx) {
      const c = this.def.colors;
      if (g.vfx.impactFrame) g.vfx.impactFrame(c.violet, 0.4);
      if (g.vfx.ring) {
        g.vfx.ring(o.x, (o.y || 0) + 62, c.core, 78);
        g.vfx.ring(o.x, (o.y || 0) + 62, c.magenta, 54);
      }
      if (g.vfx.burst) g.vfx.burst(o.x, 60, 24, c.glow);
    }
    if (g && g.camera && g.camera.shake) g.camera.shake(4, 10);
    sfx.special(this.def.startCue || 'expL', o);
    // Subtitle + stored voice id at the flash.
    this.showSubtitle('flash');
    if (o.companion) companionOverride(o, this.def.bookOffset, this.def.bookHeight, 9999);
    trace.log('BEAM', `${o.side} flash ${this.def.flashFrames}f`);
  }

  showSubtitle(which) {
    const subs = this.def.subtitles;
    if (!subs || !subs[which]) return;
    const s = subs[which];
    const g = this.game;
    const o = this.owner;
    // A line lasts at most until the next phase: the flash line until the
    // beam starts, the beam line until the beam and its recovery end.
    const hold =
      which === 'flash'
        ? this.def.flashFrames + this.def.chargeFrames + this.def.telegraphFrames
        : this.def.beamFrames + this.def.recoveryFrames;
    this.subtitleTimer = s.hold || hold;
    this.ownedSubtitle = s.text;
    if (g && g.hud && g.hud.setSubtitle) {
      g.hud.setSubtitle(o.char.name, s.text, (s.color) || this.def.colors.core, s.voice || null, o.side);
    }
    if (s.voice && o.char && o.char.voice && o.char.voice[s.voice]) {
      try {
        sfx.voice(s.voice, o);
      } catch (err) {
        /* audio is optional in headless runs */
      }
    }
  }

  // Remove this beam's line from the HUD, unless another line replaced it.
  clearSubtitle() {
    const g = this.game;
    if (this.ownedSubtitle && g && g.hud && g.hud.sub && g.hud.sub.text === this.ownedSubtitle && typeof g.hud.clearSubtitle === 'function') {
      g.hud.clearSubtitle();
    }
    this.ownedSubtitle = null;
    this.subtitleTimer = 0;
  }

  beginCharge() {
    const o = this.owner;
    const g = this.game;
    this.phase = 'charge';
    this.phaseFrame = 0;
    o.liveSuperFlash = null;
    o.liveSuperCharge = this;
    o.state = 'charge';
    o.stateFrame = 0;
    this.shellHits = this.def.barrierShell.hits;
    if (o.companion) companionOverride(o, this.def.bookOffset, this.def.bookHeight, 9999);
    sfx.special(this.def.chargeCue || 'energy', o);
    trace.log('BEAM', `charge ${this.def.chargeFrames}f`);
  }

  beginTelegraph() {
    this.phase = 'telegraph';
    this.phaseFrame = 0;
    trace.log('BEAM', `telegraph ${this.def.telegraphFrames}f aim ${this.aimCenter}`);
  }

  beginBeam() {
    const o = this.owner;
    const g = this.game;
    this.phase = 'beam';
    this.phaseFrame = 0;
    this.remaining = this.def.beamFrames + (this.earlyReleaseAt >= 0 ? 0 : 0);
    this.tickTimer = 0;
    this.tickIndex = 0;
    this.ticksLanded = 0;
    this.ticksBlocked = 0;
    this.ticksMissed = 0;
    this.damageDealt = 0;
    this.tickDamages = [];
    this.pendingTicks = 0;
    // Prior combo scaling: the beam's own ticks do not lower it below scaleFloor.
    const combo = g && g.combo;
    const prior = combo && combo.side === o.side && combo.timer > 0 ? combo.chain || 0 : 0;
    const floor = this.def.damage.scaleFloor === undefined ? 0.7 : this.def.damage.scaleFloor;
    this.baseScale = Math.max(floor, Math.min(1, 1 - prior * 0.08));
    this.showSubtitle('beam');
    sfx.special(this.def.beamCue || 'expH', o);
    if (g && g.vfx) {
      const c = this.def.colors;
      const bx = this.beamStartX;
      if (g.vfx.ring) {
        g.vfx.ring(bx, this.aimCenter, c.core, 110);
        g.vfx.ring(bx, this.aimCenter, c.magenta, 80);
      }
      if (g.vfx.burst) g.vfx.burst(bx, this.aimCenter, 30, c.core);
    }
    if (g && g.camera && g.camera.shake) g.camera.shake(6, 16);
    trace.log('BEAM', `beam start aim ${this.aimCenter} scale ${this.baseScale.toFixed(2)}`);
  }

  // Band geometry: vertical band in world height units, horizontal span from
  // the book to the far wall in front of her.
  thicknessAt(age) {
    const b = this.def.band;
    let th = b.thickness;
    if (age < b.rampFrames) {
      const k = age / Math.max(1, b.rampFrames);
      th = b.rampFrom + (b.thickness - b.rampFrom) * k;
    }
    return th * this.thicknessMul;
  }

  bandNow() {
    const age = this.phase === 'beam' ? this.phaseFrame : 0;
    const th = this.phase === 'beam' ? this.thicknessAt(age) : this.def.band.thickness;
    const cy = this.aimCenter;
    const half = th / 2;
    const bottom = Math.max(this.def.band.minBottom, cy - half);
    const top = cy + half;
    const o = this.owner;
    const x0 = this.beamStartX;
    const dir = o.facing;
    const wallX = dir > 0 ? STAGE_W - WALL : WALL;
    const left = Math.min(x0, wallX);
    const right = Math.max(x0, wallX);
    return { bottom, top, cy, th, left, right, dir, x0, wallX };
  }

  // Does a hurtbox overlap the band and lie in front of the book?
  bandHitsBox(box) {
    const b = this.bandNow();
    if (!box) return false;
    const bx = box.x;
    const bw = box.w;
    // In front of the book (toward the far wall).
    if (b.dir > 0 ? bx + bw < b.x0 - 4 : bx > b.x0 + 4) return false;
    if (bx > STAGE_W - WALL || bx + bw < WALL) return false;
    if (box.y + box.h <= b.bottom || box.y >= b.top) return false;
    return true;
  }

  onOwnerHit(hit, attacker, game) {
    if (this.phase === 'done' || this.phase === 'recovery') return false;
    if (this.phase === 'flash') return false;
    const o = this.owner;
    const sh = this.def.barrierShell;
    const isThrow = !!(hit && (hit.throw || hit.grab || hit.unblockable));
    const am = attacker && attacker.move;
    const isMulti = !!(am && ((am.hits && am.hits.length > 1) || (am.multi && am.multi.length)));
    const c = this.def.colors;
    if (this.shellHits > 0 && !isThrow && !isMulti) {
      // First hit absorbed: no damage, no stun, a shield flare, and the next
      // beam tick is delayed.
      this.shellHits--;
      this.shellAbsorbed++;
      this.delayNextTick += sh.delayNextTick === undefined ? 12 : sh.delayNextTick;
      if (game && game.vfx) {
        const p = this.bookPoint();
        if (game.vfx.ring) {
          game.vfx.ring(p.x, p.y, c.core, 76);
          game.vfx.ring(p.x, p.y, c.magenta, 50);
        }
        if (game.vfx.burst) game.vfx.burst(p.x, p.y, 24, c.core);
        if (game.vfx.text) game.vfx.text(p.x, p.y + 40, 'SHIELD', 20, c.core);
      }
      if (game && game.camera && game.camera.shake) game.camera.shake(4, 10);
      sfx.guard && sfx.guard(o);
      trace.log('BEAM', `shell absorbed hit ${this.shellAbsorbed} (next tick +${this.delayNextTick}f)`);
      return true;
    }
    // Second hit, a throw or a multi-hit attack: the beam ends, the book
    // clatters, and she is dizzy.
    this.dizzyFrames = sh.dizzy === undefined ? 70 : sh.dizzy;
    this.breakBeam(game, isThrow ? 'throw' : isMulti ? 'multi' : 'second hit', 'land');
    return false;
  }

  // End the beam at once (broken shell, KO). She is dizzy when `dizzy` is set.
  breakBeam(game, reason, letHitLand) {
    if (this.done) return;
    const o = this.owner;
    this.broken = true;
    this.brokenReason = reason;
    this.phase = 'done';
    this.done = true;
    this.clearSubtitle();
    if (o.companion) o.companion.override = null;
    o.liveSuperCharge = null;
    o.liveSuperFlash = null;
    o.move = null;
    o.vx = 0;
    o.vy = 0;
    if (o.state !== 'ko' && this.dizzyFrames > 0) {
      // The breaking hit still lands; the dizzy starts when its stun ends.
      // A direct break with no hit landing starts the dizzy right away.
      const noHit = letHitLand === 'direct';
      if (noHit && o.startDizzy) o.startDizzy(this.dizzyFrames, 'beamBreak');
      else o.beamDizzyPending = this.dizzyFrames;
    }
    if (game && game.vfx) {
      const p = this.bookPoint();
      const c = this.def.colors;
      if (game.vfx.ring) {
        game.vfx.ring(p.x, p.y, c.violet, 88);
        game.vfx.ring(p.x, p.y, c.core, 54);
      }
      if (game.vfx.burst) game.vfx.burst(p.x, p.y, 30, c.violet);
      if (game.vfx.cloudPuff) game.vfx.cloudPuff(p.x, p.y, o.facing, { size: 1.1, bits: 3 });
      if (game.vfx.text) game.vfx.text(p.x, p.y + 34, 'BOOK CLATTER!', 18, c.core);
    }
    if (game && game.camera && game.camera.shake) game.camera.shake(7, 14);
    sfx.special(this.def.breakCue || 'expL', o);
    trace.log('BEAM', `broken by ${reason}`);
  }

  bookPoint() {
    const o = this.owner;
    return { x: o.x + o.facing * this.def.bookOffset, y: (o.y || 0) + this.def.bookHeight };
  }

  liveRemaining() {
    if (this.done) return 0;
    if (this.phase === 'beam') return this.remaining + this.def.recoveryFrames;
    if (this.phase === 'telegraph') return this.def.telegraphFrames - this.phaseFrame + this.def.beamFrames + this.def.recoveryFrames;
    if (this.phase === 'charge') return this.def.chargeFrames - this.phaseFrame + this.def.telegraphFrames + this.def.beamFrames + this.def.recoveryFrames;
    return 0;
  }

  // The round clock waits for a live beam. At most roundWait frames after the
  // clock reaches zero, or the round ends without waiting further.
  pendingRound() {
    if (this.done) return false;
    if (this.phase === 'flash') return false;
    // Count the wait once per round-clock step, even across hit-stop frames,
    // so the round waits at most roundWait (200) frames.
    if (this.game && this.game.timeUpPending) this.roundWait = Math.max(0, this.roundWait - 1);
    return this.roundWait > 0;
  }

  // ------------------------------------------------------------ tick logic

  tickDamageAt(i) {
    const total = this.def.damage.total;
    const n = this.def.damage.ticks;
    const per = Math.floor(total / n);
    const raw = i === n - 1 ? total - per * (n - 1) : per;
    return Math.max(1, Math.round(raw * this.baseScale));
  }

  fireTick(game) {
    const o = this.owner;
    const foe = game && game.opponentOf ? game.opponentOf(o) : null;
    const i = this.tickIndex;
    this.tickIndex++;
    const last = i >= this.def.damage.ticks - 1;
    if (!foe || foe.state === 'ko' || foe.invulnTimer > 0 || foe.state === 'cinematic' || foe.liveSuperFlash) {
      this.ticksMissed++;
      this.tickDamages.push(0);
      return;
    }
    const box = foe.hurtbox ? foe.hurtbox() : { x: foe.x - 15, y: foe.y || 0, w: 30, h: foe.hurtHeight || 96 };
    // A fighter in a cinematic is never touched; a fighter who is behind the
    // book or outside the band is safe.
    if (!this.bandHitsBox(box)) {
      this.ticksMissed++;
      this.tickDamages.push(0);
      return;
    }
    const dmg = this.tickDamageAt(i);
    const tk = this.def.tick;
    const hit = {
      dmg,
      fixedDmg: true,
      hitstun: tk.hitstun,
      blockstun: tk.blockstun,
      hitstop: tk.hitstop,
      stop: tk.stop,
      guard: 'mid',
      push: tk.push,
      chipMul: tk.chipMul,
      guardDamage: tk.guardPerTick,
      noTierMul: true,
      scaleFloor: this.def.damage.scaleFloor,
      id: i,
      start: 0,
      end: 1,
      box: { x: box.x, y: box.y, w: box.w, h: box.h },
      // Ticks are not marked as super hits, so Drive Burst can break out.
      super: false,
      ...(last ? { launch: { x: 3.2, y: 7.5 }, knockdown: true, hitstun: 30, hitstop: 8, stop: 'heavy' } : {}),
    };
    const blocked = wantsBlock(foe, hit, o, game);
    const ok = foe.takeHit(hit, o, blocked);
    if (!ok) {
      this.ticksMissed++;
      this.tickDamages.push(0);
      return;
    }
    const dealt = foe.lastDamageDealt || 0;
    this.tickDamages.push(dealt);
    if (blocked) {
      this.ticksBlocked++;
      if (game && game.vfx) {
        const bx = clamp(foe.x, WALL, STAGE_W - WALL);
        const by = this.aimCenter;
        if (game.vfx.blockSpark) game.vfx.blockSpark(bx, by, o.facing, 1.4);
        if (game.vfx.ring) game.vfx.ring(bx, by, this.def.colors.core, 30);
      }
      sfx.guard && sfx.guard(foe);
    } else {
      this.ticksLanded++;
      this.damageDealt += dealt;
      o.connected = true;
      o.contactFrame = this.frame;
      if (game && game.registerHit) game.registerHit(o, foe, dealt);
      if (game && game.vfx) {
        if (game.vfx.hitSpark) game.vfx.hitSpark(foe.x, this.aimCenter, o.facing, 1.1);
        if (game.vfx.burst) game.vfx.burst(foe.x, this.aimCenter, 8, this.def.colors.core);
      }
      if (!last) {
        // Short stun keeps the foe held; a slow push moves them toward the wall.
        foe.vx = o.facing * tk.push;
      }
    }
    if (last && game && game.camera && game.camera.shake) game.camera.shake(8, 14);
    if (foe.health <= 0 && foe.knockOut) foe.knockOut(o);
  }

  // ------------------------------------------------------------ update

  update(game) {
    if (this.done) return;
    if (this.subtitleTimer > 0) {
      this.subtitleTimer--;
      if (this.subtitleTimer === 0) this.clearSubtitle();
    }
    const o = this.owner;
    const d = this.def;
    const c = d.colors;
    const frozen = game && (game.frozen || (game.p1 && game.p1.hitstop > 0) || (game.p2 && game.p2.hitstop > 0));

    // Flash: both fighters stay frozen while the constellation draws itself.
    if (this.phase === 'flash') {
      this.frame++;
      this.phaseFrame++;
      if (game && game.vfx && this.phaseFrame % 3 === 0) {
        const p = this.bookPoint();
        if (game.vfx.ring) {
          game.vfx.ring(p.x, p.y, c.core, 26 + this.phaseFrame * 3);
          game.vfx.ring(p.x, p.y, c.magenta, 18 + this.phaseFrame * 2);
        }
      }
      if (this.phaseFrame >= d.flashFrames) this.beginCharge();
      return;
    }

    // KO during charge, telegraph or beam ends the beam at once. A beam that
    // is already live fires one last pulse on the KO frame, so a trade with
    // another beam (or a simultaneous hit) can end in a double KO.
    if (o.state === 'ko' || o.health <= 0) {
      if (this.phase === 'beam' && !this.koPulse) {
        this.koPulse = true;
        this.fireTick(game);
      }
      this.breakBeam(game, 'ko', false);
      return;
    }

    // A cinematic super owns the screen: the beam pauses with the world and
    // resumes afterwards, unless Twilight was hit (handled by onOwnerHit).
    if (game && game.cinematic) {
      this.pausedFrames++;
      return;
    }

    // Hit-stop pauses the whole beam, including its tick timer. The KO check
    // above runs first, so a beam ends (or fires its last pulse) on the KO
    // frame even when that frame's hit-stop froze the world.
    if (frozen) return;

    this.frame++;
    this.phaseFrame++;

    if (game && game.timeUpPending && this.roundWait <= 0 && this.phase !== 'recovery') {
      // The round will not wait any longer; the beam winds down.
      this.phase = 'recovery';
      this.phaseFrame = d.recoveryFrames - 8;
      this.clearSubtitle();
      if (o.companion) o.companion.override = null;
    }

    // Once the foe is KO'd by an early tick, the beam stops its damage and
    // winds down quickly.
    const foe = game && game.opponentOf ? game.opponentOf(o) : null;
    if (foe && foe.state === 'ko' && this.phase === 'beam') {
      this.phase = 'recovery';
      this.phaseFrame = Math.max(0, d.recoveryFrames - 14);
      this.remaining = 0;
      this.clearSubtitle();
    }

    // Take input (the aim shift and early release) from the live input.
    const inp = o._currentInput;

    if (this.phase === 'charge') {
      o.state = 'charge';
      o.vx = 0;
      if (o.grounded) o.y = 0;
      o.blockHeld = false;
      o.autoBlock = false;
      // Rooted: she cannot be flipped while the dark ritual runs.
      if (o.companion) companionOverride(o, d.bookOffset, d.bookHeight, 9999);
      if (game && game.vfx) {
        const p = this.bookPoint();
        const k = clamp(this.phaseFrame / Math.max(1, d.chargeFrames), 0, 1);
        if (this.phaseFrame % 3 === 0 && game.vfx.addLight) game.vfx.addLight(p.x, p.y, 70 + k * 70, c.glow, 0.8, 6);
        if (this.phaseFrame % 4 === 0 && game.vfx.ring) game.vfx.ring(p.x, p.y, this.phaseFrame % 8 ? c.magenta : c.core, 14 + k * 42);
      }
      if (this.phaseFrame >= d.chargeFrames) this.beginTelegraph();
      return;
    }

    if (this.phase === 'telegraph') {
      o.state = 'charge';
      o.vx = 0;
      if (o.grounded) o.y = 0;
      o.blockHeld = false;
      o.autoBlock = false;
      if (this.phaseFrame >= d.telegraphFrames) this.beginBeam();
      return;
    }

    if (this.phase === 'beam') {
      o.state = 'charge';
      o.vx = 0;
      if (o.grounded) o.y = 0;
      o.blockHeld = false;
      o.autoBlock = false;
      // Aim shift: 0.6 px per frame between 45 and 85.
      if (inp) {
        const up = inp.heldDir('up');
        const down = inp.heldDir('down');
        if (up !== down) {
          this.aimCenter = clamp(this.aimCenter + (up ? d.aim.speed : -d.aim.speed), d.aim.min, d.aim.max);
        }
      }
      // Early release with SPECIAL after the minimum.
      if ((inp && inp.pressed && inp.pressed('S') && this.phaseFrame >= d.earlyRelease.after) || o.liveSuperDebugRelease) {
        o.liveSuperDebugRelease = false;
        // +1 because this frame's decrement below is the first of the fade.
        if (this.fadeFrames <= 0) this.fadeFrames = d.earlyRelease.fadeFrames + 1;
      }
      if (this.fadeFrames > 0) {
        this.fadeFrames--;
        if (this.fadeFrames <= 0) {
          this.phase = 'recovery';
          this.phaseFrame = 0;
          this.clearSubtitle();
          o.companion && (o.companion.override = null);
          trace.log('BEAM', `early release at ${this.phaseFrame}`);
          return;
        }
      }

      // Beam clash with another live beam: both shrink to half thickness and
      // the one with fewer remaining frames ends first.
      this.updateClash(game);

      // Tick timer: the shell's absorbed hit adds delay to the next tick.
      // A fading early release deals no more ticks.
      if (this.fadeFrames > 0) {
        // no ticks while fading out
      } else if (this.delayNextTick > 0) this.delayNextTick--;
      else {
        this.tickTimer++;
        const every = d.damage.every;
        if (this.tickTimer >= every && this.tickIndex < d.damage.ticks) {
          this.tickTimer = 0;
          this.fireTick(game);
        }
      }

      // Destroy regular projectiles and floor entities in the band.
      this.destroyInBand(game);

      // Camera shake scales with intensity, and is off under Reduce Motion.
      if (this.phaseFrame % 3 === 0 && game && game.camera && game.camera.shake) {
        const reduce = game.settings && (game.settings.reduceFlash || game.settings.reduceMotion || game.settings.shake === false);
        if (!reduce) {
          const k = this.thicknessAt(this.phaseFrame) / d.band.thickness;
          game.camera.shake((d.camera.shake || 1.8) * k, 4);
        }
      }
      // Strong light along the beam.
      if (game && game.vfx && game.vfx.addLight && this.phaseFrame % 2 === 0) {
        const b = this.bandNow();
        const mid = (b.x0 + b.wallX) / 2;
        game.vfx.addLight(mid, this.aimCenter, 160, c.glow, 1, 4);
        game.vfx.addLight(this.bookPoint().x, this.bookPoint().y, 90, c.core, 0.9, 4);
        game.vfx.addLight(b.wallX, this.aimCenter, 80, c.hot, 0.8, 4);
      }

      if (this.fadeFrames > 0) {
        // The beam stays live while it fades; its remaining frames stop counting.
        if (this.remaining > 0) this.remaining--;
        return;
      }
      this.remaining--;
      if (this.remaining <= 0) {
        this.phase = 'recovery';
        this.phaseFrame = 0;
        this.clearSubtitle();
        if (o.companion) o.companion.override = null;
        trace.log('BEAM', `beam end ticks ${this.ticksLanded} hit / ${this.ticksBlocked} blocked / ${this.ticksMissed} missed dmg ${this.damageDealt}`);
      }
      return;
    }

    if (this.phase === 'recovery') {
      o.state = 'charge';
      o.vx = 0;
      o.blockHeld = false;
      o.autoBlock = false;
      if (o.companion) o.companion.override = null;
      this.smoke++;
      if (this.phaseFrame >= d.recoveryFrames) {
        this.done = true;
        this.phase = 'done';
        this.clearSubtitle();
        o.liveSuperCharge = null;
        o.liveSuperFlash = null;
        o.move = null;
        if (o.state !== 'ko') {
          if (o.beamDizzyPending && o.startDizzy) {
            const n = o.beamDizzyPending;
            o.beamDizzyPending = 0;
            o.startDizzy(n, 'beamBreak');
          } else {
            o.state = o.grounded ? 'idle' : 'air';
            o.stateFrame = 0;
            o.vx = 0;
          }
        }
        trace.log('BEAM', 'recovery done');
      }
      return;
    }
  }

  // Another live beam on the field: thickness halves for the overlap and the
  // one with fewer remaining frames ends first.
  updateClash(game) {
    if (!this.def.clash) {
      this.clash = false;
      this.thicknessMul = 1;
      return;
    }
    const items = (this.system && this.system.items) || [];
    let other = null;
    for (const it of items) {
      if (it === this || !it.isBeam || it.done || it.phase !== 'beam') continue;
      const a = this.bandNow();
      const b = it.bandNow();
      if (a.bottom < b.top && a.top > b.bottom) {
        other = it;
        break;
      }
    }
    if (!other) {
      this.clash = false;
      this.thicknessMul = 1;
      return;
    }
    this.clash = true;
    this.thicknessMul = 0.5;
    if (this.remaining < other.remaining) {
      // Fewer remaining frames: this beam ends first.
      this.phase = 'recovery';
      this.phaseFrame = 0;
      this.fadeFrames = 0;
      this.remaining = 0;
      this.clearSubtitle();
      if (this.owner.companion) this.owner.companion.override = null;
      if (game && game.vfx && game.vfx.ring) game.vfx.ring(this.bookPoint().x, this.bookPoint().y, this.def.colors.core, 70);
    }
  }

  destroyInBand(game) {
    if (!game) return;
    const c = this.def.colors;
    // Regular projectiles: destroyed when the beam touches them. Other L3
    // effects (kind 'l3' or another live beam) are not destroyed: they clash.
    for (const p of game.projectiles || []) {
      if (!p || p.dead) continue;
      if (p.def && (p.def.l3 || p.def.beamClash)) continue;
      let box;
      if (p.box) box = p.box();
      else box = { x: p.x - (p.w || 14) / 2, y: p.y - (p.h || 14) / 2, w: p.w || 14, h: p.h || 14 };
      if (!this.bandHitsBox(box)) continue;
      p.dead = true;
      if (game.vfx) {
        if (game.vfx.burst) game.vfx.burst(p.x, p.y, 10, c.core);
        if (game.vfx.ring) game.vfx.ring(p.x, p.y, c.magenta, 24);
      }
    }
    // Floor entities with a hurtbox (traps, crystals, seals, plants).
    if (Array.isArray(game.entities) && typeof hurtboxOf === 'function') {
      for (const e of game.entities.slice()) {
        if (!e || e.dead) continue;
        if (e.owner === this.owner) continue;
        const hb = hurtboxOf(e);
        if (!hb || hb.w <= 0 || hb.h <= 0) continue;
        if (!this.bandHitsBox(hb)) continue;
        if (e.beamImmuneL3) continue;
        destroyEntity(game, e, { reason: 'beam' });
        if (game.vfx && game.vfx.burst) game.vfx.burst(hb.x + hb.w / 2, hb.y + hb.h / 2, 12, c.core);
      }
    }
    // Familiars with a hurtbox (dolls) are burned away too.
    if (game.p1 && game.p2) {
      for (const f of [game.p1, game.p2]) {
        if (!f || f === this.owner) continue;
        for (const d of f.familiars || []) {
          if (!d || d.dead) continue;
          const hb = { x: d.x - (d.hurtW || 26) / 2, y: d.y, w: d.hurtW || 26, h: d.hurtH || 40 };
          if (!this.bandHitsBox(hb)) continue;
          d.dead = true;
          d.respawn = d.respawnMax || 300;
          if (game.vfx && game.vfx.burst) game.vfx.burst(d.x, d.y + 20, 10, c.core);
        }
      }
    }
  }

  // ------------------------------------------------------------ drawing

  drawFloor(g) {
    if (this.done) return;
    if (this.phase !== 'beam' && this.phase !== 'telegraph' && this.phase !== 'charge') return;
    const b = this.bandNow();
    const frame = this.frame;
    g.save();
    g.globalCompositeOperation = 'lighter';
    const alpha = this.phase === 'beam' ? 0.4 + 0.1 * Math.sin(frame * 0.25) : this.phase === 'telegraph' ? 0.2 : 0.14;
    const grad = g.createLinearGradient(b.left, 0, b.right, 0);
    grad.addColorStop(0, `rgba(255,150,240,${alpha})`);
    grad.addColorStop(0.5, `rgba(255,240,255,${alpha * 0.9})`);
    grad.addColorStop(1, `rgba(150,80,230,${alpha})`);
    g.fillStyle = grad;
    g.fillRect(b.left, 210, b.right - b.left, 5);
    g.restore();
  }

  draw(g) {
    if (this.done) return;
    const d = this.def;
    const c = d.colors;
    const frame = this.frame;
    const tier = tierOf(this.game);
    const p = this.bookPoint();
    const px = Math.round(p.x);
    const py = Math.round(214 - p.y);
    const o = this.owner;

    // Book aura during flash / charge / telegraph.
    if (this.phase !== 'beam' && this.phase !== 'recovery') {
      const k = this.phase === 'flash' ? this.phaseFrame / Math.max(1, d.flashFrames) : this.phase === 'charge' ? this.phaseFrame / Math.max(1, d.chargeFrames) : 1;
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.25 + k * 0.3;
      const grad = g.createRadialGradient(px, py, 3, px, py, 30 + k * 30);
      grad.addColorStop(0, c.core);
      grad.addColorStop(0.5, c.violet);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(px, py, 30 + k * 30, 0, Math.PI * 2);
      g.fill();
      g.restore();
      // Seven concentric rune rings in front of the pages during charge.
      if (this.phase === 'charge') {
        for (let i = 0; i < 7; i++) {
          const rk = clamp((this.phaseFrame / d.chargeFrames) * 7 - i, 0, 1);
          if (rk <= 0) continue;
          const r = 8 + i * 7 + rk * 4;
          g.save();
          g.globalAlpha = 0.55 + 0.3 * Math.sin(frame * 0.3 + i);
          g.strokeStyle = i % 2 ? c.magenta : c.core;
          g.lineWidth = 1.4;
          g.beginPath();
          g.ellipse(px, py, r * 0.45, r, Math.sin(frame * 0.02 + i) * 0.2, 0, Math.PI * 2);
          g.stroke();
          g.restore();
        }
      }
      // Flickering aim line during telegraph.
      if (this.phase === 'telegraph') {
        const b = this.bandNow();
        const flick = 0.35 + 0.5 * ((this.phaseFrame % 2) ? 1 : 0.4);
        g.save();
        g.globalAlpha = flick;
        g.strokeStyle = c.core;
        g.lineWidth = 1.4;
        g.setLineDash([6, 4]);
        g.beginPath();
        g.moveTo(px + o.facing * 22, 214 - this.aimCenter);
        g.lineTo(b.wallX, 214 - this.aimCenter);
        g.stroke();
        g.restore();
      }
      return;
    }

    if (this.phase === 'recovery') {
      // Fading beam and smoke from the book.
      const k = 1 - this.phaseFrame / Math.max(1, d.recoveryFrames);
      if (k > 0) this.drawBeamBand(g, 0.35 + k * 0.65, tier);
      g.save();
      g.globalAlpha = 0.4 * k;
      g.fillStyle = '#c9b8e8';
      for (let i = 0; i < 4; i++) {
        const sx = px + Math.sin(frame * 0.2 + i * 1.7) * 5;
        const sy = py - ((frame * 0.6 + i * 9) % 26);
        g.beginPath();
        g.arc(sx, sy, 3 + (i % 2), 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
      return;
    }

    if (this.phase === 'beam') {
      const b = this.bandNow();
      const rampK = clamp(this.phaseFrame / 24, 0, 1);
      const power = this.fadeFrames > 0 ? this.fadeFrames / Math.max(1, d.earlyRelease.fadeFrames) : rampK;
      this.drawBeamBand(g, power, tier);

      // Shock rings at the far wall impact point.
      const wy = 214 - this.aimCenter;
      for (let i = 0; i < 3; i++) {
        const ph = (frame * 0.07 + i / 3) % 1;
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = (1 - ph) * 0.8;
        g.strokeStyle = i === 0 ? c.core : c.magenta;
        g.lineWidth = 2;
        g.beginPath();
        g.ellipse(b.wallX, wy, 4 + ph * 26, 8 + ph * 42, 0, 0, Math.PI * 2);
        g.stroke();
        g.restore();
      }
      // Ring pulses travelling outward from the book.
      for (let i = 0; i < 4; i++) {
        const ph = (frame * 0.035 + i / 4) % 1;
        const rx = b.x0 + o.facing * ph * (b.wallX - b.x0);
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = (1 - ph) * 0.55;
        g.strokeStyle = c.core;
        g.lineWidth = 1.6;
        g.beginPath();
        g.ellipse(rx, wy, 4 + (1 - ph) * 8, (b.th / 2) * (0.55 + ph * 0.45), 0, 0, Math.PI * 2);
        g.stroke();
        g.restore();
      }
      // Book core flare.
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.7;
      const grad = g.createRadialGradient(px, py, 2, px, py, 28);
      grad.addColorStop(0, c.hot);
      grad.addColorStop(0.5, c.magenta);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(px, py, 28, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  }

  drawBeamBand(g, power, tier) {
    const d = this.def;
    const c = d.colors;
    const b = this.bandNow();
    const frame = this.frame;
    const left = b.x0;
    const right = b.wallX;
    const top = 214 - b.top;
    const bottom = 214 - b.bottom;
    const h = bottom - top;
    const th = b.th;
    const fade = Math.max(0, Math.min(1, power));
    g.save();
    g.globalCompositeOperation = 'lighter';
    if (tier === 'low') {
      // Plain gradient band with a simple pulse.
      const grad = g.createLinearGradient(0, top, 0, bottom);
      grad.addColorStop(0, c.violet);
      grad.addColorStop(0.5, c.core);
      grad.addColorStop(1, c.magenta);
      g.globalAlpha = (0.65 + 0.2 * Math.sin(frame * 0.35)) * fade;
      g.fillStyle = grad;
      g.fillRect(Math.min(left, right), top, Math.abs(right - left), h);
      g.restore();
      return;
    }
    // Soft outer glow.
    g.globalAlpha = 0.25 * fade;
    g.fillStyle = c.edge;
    g.fillRect(Math.min(left, right) - 4, top - 10, Math.abs(right - left) + 8, h + 20);
    // Body: indigo edges, violet, magenta, white-pink core.
    const bodyA = [Math.min(left, right), top, Math.abs(right - left), h];
    g.globalAlpha = 0.55 * fade;
    g.fillStyle = c.edge;
    g.fillRect(bodyA[0], bodyA[1], bodyA[2], bodyA[3]);
    g.globalAlpha = 0.5 * fade;
    g.fillStyle = c.violet;
    g.fillRect(bodyA[0], top + h * 0.12, bodyA[2], h * 0.76);
    g.globalAlpha = 0.55 * fade;
    g.fillStyle = c.magenta;
    g.fillRect(bodyA[0], top + h * 0.26, bodyA[2], h * 0.48);
    g.globalAlpha = 0.9 * fade;
    g.fillStyle = c.core;
    g.fillRect(bodyA[0], top + h * 0.38 + Math.sin(frame * 0.6) * 1.5, bodyA[2], Math.max(2, h * 0.24));
    g.fillStyle = c.hot;
    g.fillRect(bodyA[0], top + h * 0.45, bodyA[2], Math.max(1.4, h * 0.1));
    // Scrolling nebula texture strip.
    const tex = nebulaStrip();
    if (tex) {
      const scroll = (frame * 2.2) % 128;
      const bandH = Math.max(6, h * 0.7);
      g.globalAlpha = 0.24 * fade;
      for (let x = Math.min(left, right) - ((scroll) % 128); x < Math.max(left, right); x += 128) {
        g.drawImage(tex, 0, 0, 128, 32, Math.round(x), Math.round(top + h * 0.15), 128, Math.round(bandH));
      }
      g.globalAlpha = 1;
    }
    // Spiral energy filaments along the length.
    g.globalAlpha = 0.55 * fade;
    g.strokeStyle = c.core;
    g.lineWidth = 1.2;
    for (let i = 0; i < 3; i++) {
      g.beginPath();
      const xStart = Math.min(left, right);
      const xEnd = Math.max(left, right);
      for (let x = xStart; x <= xEnd; x += 14) {
        const u = (x - xStart) * 0.045 - frame * 0.12 + i * 2.1;
        const yy = 214 - b.cy + Math.sin(u) * (th * 0.3);
        if (x === xStart) g.moveTo(x, yy);
        else g.lineTo(x, yy);
      }
      g.stroke();
    }
    // Drifting stars inside the beam.
    if (tier === 'high') {
      g.fillStyle = c.hot;
      for (let i = 0; i < 18; i++) {
        const sx = Math.min(left, right) + (((i * 97 + frame * (3 + (i % 3))) % Math.max(1, Math.abs(right - left))));
        const sy = 214 - b.cy + Math.sin(i * 2.3 + frame * 0.15) * (th * 0.36);
        g.globalAlpha = (0.35 + 0.5 * Math.sin(frame * 0.4 + i)) * fade;
        g.fillRect(Math.round(sx), Math.round(sy), 2, 2);
      }
    }
    g.restore();
  }

  // Full-screen tint on the HD layer: indigo during charge and the beam.
  drawScreen(g) {
    if (this.done) return;
    const c = this.def.colors;
    const W = SCREEN.w;
    const H = SCREEN.h;
    const frame = this.frame;
    if (this.phase === 'flash') {
      const k = clamp(this.phaseFrame / Math.max(1, this.def.flashFrames), 0, 1);
      g.save();
      g.globalAlpha = 0.4 * Math.min(1, k * 4);
      g.fillStyle = '#0a0420';
      g.fillRect(0, 0, W, H);
      g.restore();
      return;
    }
    if (this.phase === 'charge' || this.phase === 'telegraph' || this.phase === 'beam' || this.phase === 'recovery') {
      const dim = this.phase === 'charge' ? 0.34 : this.phase === 'telegraph' ? 0.4 : this.phase === 'beam' ? 0.36 : 0.2;
      g.save();
      g.globalAlpha = dim;
      g.fillStyle = '#0c0630';
      g.fillRect(0, 0, W, H);
      // Visible stars across the darkened sky.
      g.globalCompositeOperation = 'lighter';
      g.fillStyle = c.core;
      for (let i = 0; i < 36; i++) {
        const sx = ((i * 173) % W);
        const sy = ((i * 97 + 31) % (H * 0.7));
        const tw = 0.3 + 0.5 * Math.abs(Math.sin(frame * 0.05 + i * 1.3));
        g.globalAlpha = (this.phase === 'charge' ? 0.4 + 0.6 * (this.phaseFrame / this.def.chargeFrames) : 0.85) * tw;
        g.fillRect(sx, sy, i % 5 === 0 ? 2 : 1, i % 5 === 0 ? 2 : 1);
      }
      // Constellation lines draw themselves during the flash and stay.
      if (this.phase !== 'recovery' || this.phaseFrame < 14) {
        g.strokeStyle = c.magenta;
        g.lineWidth = 0.8;
        g.globalAlpha = 0.4;
        g.beginPath();
        for (let i = 0; i < 9; i++) {
          const sx = W * 0.12 + Math.sin(i * 1.9) * W * 0.22 + i * 26;
          const sy = H * 0.12 + Math.cos(i * 1.3) * H * 0.1;
          if (i === 0) g.moveTo(sx, sy);
          else g.lineTo(sx, sy);
        }
        g.stroke();
      }
      g.restore();
    }
  }
}

export function makeBeamDef(liveSuper) {
  const def = {
    ...DEFAULTS,
    ...liveSuper,
    aim: { ...DEFAULTS.aim, ...((liveSuper && liveSuper.aim) || {}) },
    band: { ...DEFAULTS.band, ...((liveSuper && liveSuper.band) || {}) },
    damage: { ...DEFAULTS.damage, ...((liveSuper && liveSuper.damage) || {}) },
    tick: { ...DEFAULTS.tick, ...((liveSuper && liveSuper.tick) || {}) },
    earlyRelease: { ...DEFAULTS.earlyRelease, ...((liveSuper && liveSuper.earlyRelease) || {}) },
    barrierShell: { ...DEFAULTS.barrierShell, ...((liveSuper && liveSuper.barrierShell) || {}) },
    camera: { ...DEFAULTS.camera, ...((liveSuper && liveSuper.camera) || {}) },
    colors: { ...DEFAULTS.colors, ...((liveSuper && liveSuper.colors) || {}) },
  };
  return def;
}
