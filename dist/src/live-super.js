// Live supers: a super that plays in real time during the fight, with no
// cutscene. All timing, damage and phase data come from the move's
// `liveSuper` block in character.json. Nothing here names a character.
//
// Phases: flash (both frozen) -> charge (rooted, armor hits feed the orb) ->
// air (orb thrown up) -> tracking (target ring tracks, then locks) ->
// impact (blast resolves) -> done.

import { STAGE_W, WALL, VIEW, hitStopFrames } from './config.js';

const SCREEN = VIEW;
import { sfx } from './audio.js';
import { trace } from './debug.js';
import { drawSpiritOrb, drawTargetRing } from './vfx.js';
import { wantsBlock } from './combat.js';
import { LiveBeam, makeBeamDef } from './live-beam.js';

const DEFAULTS = {
  flashFrames: 20,
  minCharge: 90,
  maxCharge: 210,
  targetDelay: 90,
  riseFrames: 50,
  trackFrames: 60,
  lockFrames: 30,
  radius: 130,
  shockRadius: 180,
  shockMul: 0.4,
  minDamage: 150,
  maxDamage: 300,
  armorHits: 2,
  armorBonus: 0.12,
  orbHeight: 118,
  orbSize: 34,
  releasePose: 46,
  impactDur: 30,
  selfBlast: 60,
  selfStun: 90,
  chipMul: 0.15,
  guardDamage: 60,
  blockPush: 30,
  hit: {
    hitstun: 34,
    blockstun: 24,
    hitstop: 14,
    guard: 'mid',
    push: 7,
    knockdown: true,
    super: true,
    noTierMul: true,
    scaleFloor: 0.7,
    stop: 'heavy',
  },
  colors: { gold: '#ffd25e', violet: '#8a4fd0', cream: '#fff6dc', hot: '#fff3c4' },
};

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

export class LiveSupers {
  constructor() {
    this.items = [];
  }

  start(owner, move) {
    // A live beam is a different shape of live super: data says kind: 'beam'.
    if (move.liveSuper && move.liveSuper.kind === 'beam') {
      const bdef = makeBeamDef(move.liveSuper);
      const beam = new LiveBeam(this, owner, move, bdef);
      this.items.push(beam);
      beam.begin();
      trace.log('LIVE', `${owner.side} ${move.id || 'beam'} beam ${bdef.flashFrames}+${bdef.chargeFrames}+${bdef.telegraphFrames}+${bdef.beamFrames}+${bdef.recoveryFrames}f`);
      return beam;
    }
    const def = { ...DEFAULTS, ...(move.liveSuper || {}), hit: { ...DEFAULTS.hit, ...((move.liveSuper && move.liveSuper.hit) || {}) } };
    const ls = new LiveSuper(this, owner, move, def);
    this.items.push(ls);
    ls.begin();
    trace.log('LIVE', `${owner.side} ${move.id || 'live'} flash ${ls.flashFrames}f charge ${ls.minCharge}-${ls.maxCharge}f`);
    return ls;
  }

  update(game, frozen) {
    if (frozen) return;
    for (const ls of this.items) {
      if (ls.phase !== 'done') ls.update(game);
    }
    this.items = this.items.filter((ls) => ls.phase !== 'done');
  }

  clear() {
    this.items.length = 0;
  }

  anyFlash() {
    return this.items.some((ls) => ls.phase === 'flash');
  }

  // An orb that is already in the air or falling. The round clock waits for it.
  pendingRound() {
    return this.items.some((ls) => {
      if (ls.done) return false;
      if (ls.isBeam) return ls.pendingRound();
      return ls.phase === 'air' || ls.phase === 'tracking' || ls.phase === 'impact';
    });
  }

  // Zoom-out factor for the live beam: the camera pulls back a little so the
  // whole band stays visible. 1 when no beam is active.
  get beamZoom() {
    for (const ls of this.items) {
      if (ls && ls.isBeam && !ls.done && (ls.phase === 'charge' || ls.phase === 'telegraph' || ls.phase === 'beam')) {
        return (ls.def.camera && ls.def.camera.zoomOut) || 0.86;
      }
    }
    return 1;
  }

  drawFloor(g) {
    for (const ls of this.items) ls.drawFloor(g);
  }

  anyBeamLive() {
    return this.items.some((ls) => ls && ls.isBeam && !ls.done);
  }

  draw(g) {
    for (const ls of this.items) ls.draw(g);
  }

  drawScreen(g) {
    for (const ls of this.items) ls.drawScreen(g);
  }
}

export class LiveSuper {
  constructor(system, owner, move, def) {
    this.system = system;
    this.game = owner.game;
    this.owner = owner;
    this.move = move;
    this.def = def;
    this.phase = 'flash';
    this.phaseFrame = 0;
    this.frame = 0;
    this.charge = 0;
    this.bonusFrames = 0;
    this.chargeAbsorbed = 0;
    this.releaseCharge = 0;
    this.flashFrames = def.flashFrames;
    this.minCharge = def.minCharge;
    this.maxCharge = def.maxCharge;
    this.armorMax = def.armorHits;
    this.armorLeft = def.armorHits;
    this.radius = def.radius;
    this.target = null;
    this.targetX = 0;
    this.resolved = false;
    this.waiting = 0;
    this.waitReason = null;
    this.impactAge = 0;
    this.blastX = 0;
    this.blastPower = 1;
    this.done = false;
    this.locked = false;
    this.result = null;
    this.startedAt = owner.game && owner.game.frame !== undefined ? owner.game.frame : 0;
  }

  begin() {
    const o = this.owner;
    const g = this.game;
    o.state = 'charge';
    o.stateFrame = 0;
    o.move = this.move;
    o.moveFrame = 0;
    o.vx = 0;
    o.vy = 0;
    o.y = 0;
    o.liveSuperFlash = this;
    o.liveSuperCharge = null;
    o.liveSuperPose = 0;
    o.superHit = true;
    const foe = g.opponentOf(o);
    if (foe && foe.state !== 'ko') o.facing = foe.x >= o.x ? 1 : -1;
    if (g.vfx) {
      g.vfx.impactFrame(this.def.colors && this.def.colors.gold, 0.4);
      g.vfx.speedLines(o.facing, 16, 72);
      g.vfx.ring(o.x, o.y + this.def.orbHeight * 0.8, this.def.colors.gold, 70);
    }
    if (g.camera) g.camera.shake(4, 10);
    sfx.special(this.def.startCue || 'energy', o);
    trace.log('LIVE', `flash start (${this.flashFrames}f)`);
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
    this.charge = 0;
    this.armorLeft = this.armorMax;
    if (g.vfx) {
      g.vfx.ring(o.x, o.y + this.def.orbHeight, this.def.colors.gold, 54);
      g.vfx.text(o.x, o.y + 146, 'CHARGE!', 26, this.def.colors.gold);
    }
    sfx.special(this.def.chargeCue || 'charge', o);
    trace.log('LIVE', `charge start ${this.minCharge}-${this.maxCharge}f`);
  }

  orbPos() {
    const o = this.owner;
    return { x: o.x + o.facing * 4, y: o.y + this.def.orbHeight };
  }

  orbRadius() {
    const k = clamp01(this.charge / Math.max(1, this.maxCharge));
    return 9 + (this.def.orbSize - 9) * k;
  }

  // One armor hit eaten during the charge. Each adds +armorBonus (default 12%)
  // of the full charge to the orb.
  absorb(game, attacker) {
    const o = this.owner;
    this.chargeAbsorbed++;
    const add = Math.round(this.def.armorBonus * this.maxCharge);
    this.bonusFrames += add;
    this.charge = Math.min(this.maxCharge, this.charge + add);
    trace.log('LIVE', `absorb ${this.chargeAbsorbed}/${this.armorMax} charge +${add} => ${this.charge}`);
    if (game && game.vfx) {
      const p = this.orbPos();
      game.vfx.ring(p.x, p.y, this.def.colors.gold, 52);
      game.vfx.text(p.x, p.y + 26, `+${Math.round(this.def.armorBonus * 100)}%`, 24, this.def.colors.gold);
      game.vfx.spiritWisp(o.x, o.y + 54, p.x, p.y, this.def.colors.gold, 12);
    }
  }

  // The charge is broken: the orb collapses, hurts her and dizzies her.
  // `hit` is the breaking blow (already validated by the caller). A throw
  // passes hit = null and does its own 60 self-blast + dizzy only.
  breakCharge(game, attacker, hit = null) {
    if (this.phase === 'done' || this.phase === 'impact' || this.phase === 'air' || this.phase === 'tracking') return false;
    const o = this.owner;
    const self = Math.max(0, Math.round(this.def.selfBlast || 60));
    let dmg = self;
    if (hit && attacker) {
      const raw = game && game.scaledDamage ? game.scaledDamage(attacker, hit) : hit.dmg || 0;
      dmg += Math.round(raw * (o.incomingDamageMul ? o.incomingDamageMul() : 1));
    }
    if (o.health !== undefined) o.health = Math.max(0, o.health - dmg);
    o.lastDamageDealt = dmg;
    o.flash = 1;
    if (o.hitstop !== undefined) o.hitstop = Math.max(o.hitstop, hitStopFrames(hit || { dmg: self }));
    // Collapse the orb.
    this.broken = true;
    this.done = true;
    this.phase = 'done';
    o.liveSuperCharge = null;
    o.liveSuperFlash = null;
    o.move = null;
    o.vx = 0;
    o.vy = 0;
    if (o.startDizzy) o.startDizzy(this.def.selfStun || 90, 'liveBreak');
    if (game && game.vfx) {
      const p = this.orbPos();
      game.vfx.ring(p.x, p.y, this.def.colors.violet, 80);
      game.vfx.burst(p.x, p.y, 30, this.def.colors.gold);
      game.vfx.cloudPuff(p.x, p.y, o.facing, { size: 1.1, bits: 3 });
      game.vfx.impactFrame(this.def.colors.gold, 0.34);
      game.vfx.comicText(o.x, 132, 'KABOOM!', '#ffd25e', { scale: 2 });
    }
    if (game && game.camera) game.camera.shake(8, 14);
    sfx.special(this.def.breakCue || 'expL', o);
    trace.log('LIVE', `charge broken (absorbed ${this.chargeAbsorbed}, dmg ${dmg})`);
    if (o.health <= 0 && o.knockOut && attacker) o.knockOut(attacker);
    return true;
  }

  targetXNow() {
    const o = this.owner;
    const foe = this.game ? this.game.opponentOf(o) : null;
    return foe ? foe.x : o.x + o.facing * 100;
  }

  chargeDamage() {
    const def = this.def || {};
    const lo = Number(def.minDamage === undefined ? 150 : def.minDamage);
    const hi = Number(def.maxDamage === undefined ? 300 : def.maxDamage);
    const minC = Number(this.minCharge === undefined ? 90 : this.minCharge);
    const maxC = Number(this.maxCharge === undefined ? 210 : this.maxCharge);
    const cur = Number(this.charge === undefined ? 0 : this.charge);
    let k = (cur - minC) / Math.max(1, maxC - minC);
    if (!Number.isFinite(k)) k = 0;
    k = k < 0 ? 0 : k > 1 ? 1 : k;
    return Math.round(lo + (hi - lo) * k);
  }

  release(game) {
    if (this.phase !== 'charge') return false;
    const o = this.owner;
    this.releaseCharge = this.charge;
    this.phase = 'air';
    this.phaseFrame = 0;
    o.liveSuperCharge = null;
    o.state = 'idle';
    o.stateFrame = 0;
    o.move = null;
    o.liveSuperPose = this.def.releasePose;
    o.vx = 0;
    if (game && game.vfx) {
      const p = this.orbPos();
      game.vfx.ring(p.x, p.y, this.def.colors.gold, 84);
      game.vfx.ring(p.x, p.y, this.def.colors.violet, 50);
      game.vfx.burst(p.x, p.y, 22, this.def.colors.gold);
      game.vfx.text(o.x, o.y + 150, 'THROW!', 22, this.def.colors.gold);
    }
    if (game && game.camera) game.camera.shake(5, 10);
    sfx.special(this.def.releaseCue || 'energy', o);
    trace.log('LIVE', `release at charge ${this.releaseCharge} (dmg ${this.chargeDamage()})`);
    return true;
  }

  mustWait(game) {
    // The landing holds for a foe locked in a cutscene or in their own super
    // flash. It resumes as soon as that beat ends.
    const foe = game.opponentOf(this.owner);
    if (!foe) return null;
    if (foe.state === 'cinematic' || (game.cinematic && this.owner !== foe)) return 'cinematic';
    if (foe.liveSuperFlash) return 'foe flash';
    if (this.system.items.some((ls) => ls !== this && ls.phase === 'flash')) return 'flash';
    return null;
  }

  resolveImpact(game) {
    const o = this.owner;
    const foe = game.opponentOf(o);
    const base = this.chargeDamage();
    const x = this.targetX;
    this.blastX = x;
    this.blastPower = clamp01((this.releaseCharge - this.minCharge) / Math.max(1, this.maxCharge - this.minCharge));
    this.result = { x, base, full: false, shock: false, hit: false, blocked: false, foeId: foe ? foe.side : null };
    const tx = foe ? foe.x : null;
    const dx = tx === null ? Infinity : Math.abs(tx - x);
    const near = dx <= this.def.radius && (foe ? foe.y <= 100 : false);
    const inShock = !near && foe && foe.grounded && dx <= this.def.shockRadius;
    let dmg = 0;
    if (near) dmg = base;
    else if (inShock) dmg = Math.round(base * this.def.shockMul);
    if (dmg > 0 && foe && foe.state !== 'ko') {
      const hit = {
        ...this.def.hit,
        dmg,
        id: 0,
        start: 0,
        end: 1,
        box: { x: x - 30, y: 0, w: 60, h: 130 },
        chipMul: this.def.chipMul,
        guardDamage: this.def.guardDamage,
        blockPush: this.def.blockPush,
        cue: this.def.impactCue || null,
        super: true,
      };
      const blocked = wantsBlock(foe, hit, o, game);
      const ok = foe.takeHit(hit, o, blocked);
      // takeHit reads `noTierMul` and `scaleFloor` from the hit data.
      this.result.hit = !!ok;
      this.result.blocked = !!blocked;
      this.result.full = near;
      this.result.shock = inShock;
      if (ok) {
        o.connected = true;
        o.contactFrame = 0;
        if (!blocked) {
          if (game.registerHit) game.registerHit(o, foe, foe.lastDamageDealt || dmg);
          o.hitstop = Math.max(o.hitstop || 0, hitStopFrames(hit));
        } else {
          // The blocker slides far back after eating the blast.
          foe.vx = (this.def.blockPush || 9) * (foe.x >= x ? 1 : -1);
          o.hitstop = Math.max(o.hitstop || 0, 6);
          if (game.vfx) {
            game.vfx.blockSpark(foe.x, 60, o.facing, 1);
            game.vfx.text(foe.x, 126, 'GUARD!', 22, '#9fe8ff');
          }
        }
      }
    }
    trace.log('LIVE', `impact at ${Math.round(x)} charge ${this.releaseCharge} base ${base} -> ${this.result.hit ? (this.result.blocked ? 'blocked' : this.result.shock ? 'shock' : 'hit') : 'miss'}`);
  }

  update(game) {
    this.frame++;
    this.phaseFrame++;
    const o = this.owner;
    const d = this.def;
    const c = d.colors;

    if (this.phase === 'flash') {
      // Both fighters stay frozen; only the flare moves.
      if (game.vfx && this.phaseFrame % 3 === 0) {
        const p = this.orbPos();
        game.vfx.ring(p.x, p.y - 10, c.gold, 30 + this.phaseFrame * 3);
        game.vfx.ring(p.x, p.y - 10, c.violet, 20 + this.phaseFrame * 2);
      }
      if (this.phaseFrame >= this.flashFrames) this.beginCharge();
      return;
    }

    if (this.phase === 'charge') {
      // A KO during the charge collapses the orb.
      if (!o || o.state === 'ko') {
        this.phase = 'done';
        this.done = true;
        o.liveSuperCharge = null;
        if (game.vfx) {
          const p = this.orbPos();
          game.vfx.burst(p.x, p.y, 20, c.violet);
          game.vfx.ring(p.x, p.y, c.violet, 60);
        }
        trace.log('LIVE', 'owner KO during charge: orb collapses');
        return;
      }
      // Rooted while charging, facing the foe.
      o.vx = 0;
      if (o.grounded) o.y = 0;
      const foe = game.opponentOf(o);
      if (foe && foe.state !== 'ko' && foe.state !== 'cinematic') o.facing = foe.x >= o.x ? 1 : -1;
      this.charge = Math.min(this.maxCharge, this.charge + 1);
      const p = this.orbPos();
      const k = clamp01(this.charge / Math.max(1, this.maxCharge));
      if (game.vfx) {
        if (this.phaseFrame % 3 === 0) this.spawnWisps(game, p);
        if (this.phaseFrame % 2 === 0) {
          game.vfx.ring(p.x + (this.phaseFrame % 4 ? 7 : -7), p.y + 8, this.phaseFrame % 4 ? c.gold : c.violet, 16 + k * 22);
        }
        game.vfx.addLight(p.x, p.y, 60 + k * 70, c.gold, 0.8, 6);
      }
      // Release early with SPECIAL once the minimum is reached, or auto at max.
      if (this.charge >= this.maxCharge) {
        this.release(game);
      } else if (this.charge >= this.minCharge) {
        const inp = o._currentInput;
        const wantsRelease =
          o.liveSuperDebugRelease ||
          (inp && o.inputEnabled && (inp.pressed ? inp.pressed('S') : false));
        if (wantsRelease) {
          o.liveSuperDebugRelease = false;
          this.release(game);
        }
      }
      return;
    }

    if (this.phase === 'air') {
      // The orb rises straight up and leaves the screen over riseFrames.
      if (this.phaseFrame >= d.targetDelay) {
        this.phase = 'tracking';
        this.phaseFrame = 0;
        this.target = game.opponentOf(o);
        this.targetX = this.targetXNow();
        sfx.special(d.trackCue || 'energy', o);
        trace.log('LIVE', `target ring appears at ${Math.round(this.targetX)}`);
      }
      return;
    }

    if (this.phase === 'tracking') {
      const trackEnd = d.trackFrames;
      const lockEnd = trackEnd + d.lockFrames;
      if (this.phaseFrame <= trackEnd) {
        // Track the foe's ground position while the ring is amber.
        if (this.target && this.target.state !== 'ko') this.targetX = this.targetXNow();
      } else if (this.phaseFrame === trackEnd + 1) {
        // The ring locks where the foe stood.
        this.locked = true;
        if (o.liveSuperDebugLockX !== undefined) this.targetX = o.liveSuperDebugLockX;
        if (game.vfx) {
          game.vfx.comicText(this.targetX, 206, d.fallText || 'FWEEEEE', c.gold, { dur: 64, scale: 2, hold: 8, rot: -0.07 });
          game.vfx.ring(this.targetX, 4, '#ff4a3a', 120);
        }
        sfx.special(d.fallCue || 'whistle', o);
        trace.log('LIVE', `target locked at ${Math.round(this.targetX)}`);
      }
      if (this.phaseFrame >= lockEnd) {
        this.phase = 'impact';
        this.phaseFrame = 0;
        this.impactAge = 0;
      }
      return;
    }

    if (this.phase === 'impact') {
      if (!this.resolved) {
        // Hold the landing while the foe is in a cutscene or their own flash.
        if (this.mustWait(game)) {
          this.waiting++;
          this.phaseFrame = 0;
          return;
        }
        if (this.waiting > 0) trace.log('LIVE', `impact waited ${this.waiting}f`);
        this.resolved = true;
        this.targetX = this.targetX; // locked spot
        this.resolveImpact(game);
        this.impactAge = 0;
        if (game.vfx) {
          const bx = this.blastX;
          const p = this.blastPower;
          game.vfx.impactFrame(c.cream, 0.46 + p * 0.1);
          game.vfx.ring(bx, 46, c.gold, 120 + p * 70);
          game.vfx.ring(bx, 46, c.violet, 90 + p * 50);
          game.vfx.ring(bx, 46, '#ffffff', 60 + p * 40);
          game.vfx.cloudPuff(bx, 36, o.facing, { size: 1.6 + p * 0.5, puffs: 12, bits: 5, bitColors: [c.gold, '#ffffff', c.violet, c.gold] });
          game.vfx.sakeSplash(bx, 40, 0, 18, { color: c.gold, hot: c.hot, power: 1.5 });
          game.vfx.comicText(bx, 132, this.result && this.result.hit ? (this.result.blocked ? 'CLANG!' : 'KABOOM!') : 'FWOOSH!', c.gold, { scale: 3, dur: 46, hold: 6 });
          game.vfx.stompShock(bx, o.facing, 1.6, { color: c.gold });
          if (game.camera) game.camera.shake(10 + p * 4, 22);
          game.vfx.addLight(bx, 46, 150, c.gold, 1, 22);
        }
        sfx.special(this.def.impactCue || 'expH', o);
      } else {
        this.impactAge++;
      }
      if (this.phaseFrame >= d.impactDur) {
        this.phase = 'done';
        this.done = true;
        if (o.liveSuperPose > 0) o.liveSuperPose = 0;
        trace.log('LIVE', 'done');
      }
      return;
    }
  }

  // Paper-lantern wisps stream in from stage sides, lantern posts, the
  // background crowd and any live hit spark. Positions are fixed data.
  spawnWisps(game, p) {
    const c = this.def.colors;
    const n = this.phaseFrame / 3;
    const left = Math.max(8, WALL + 10);
    const right = STAGE_W - WALL - 10;
    const spots = [
      [left, 60 + (n % 3) * 22],
      [right, 80 + (n % 4) * 18],
      [left + 36, 34],
      [right - 42, 42],
      [24, 110],
      [STAGE_W - 24, 118],
      [STAGE_W * 0.3 + (n % 5) * 14, 26],
      [STAGE_W * 0.7 - (n % 4) * 16, 22],
    ];
    const s = spots[Math.floor(n) % spots.length];
    game.vfx.spiritWisp(s[0], s[1], p.x, p.y, n % 3 === 0 ? c.gold : n % 3 === 1 ? '#ffb35c' : '#e9b6ff', 18);
    // Sparks on screen also feed the orb.
    const sparks = game.vfx.sparks || [];
    if (sparks.length) {
      const sp = sparks[(Math.floor(n) + 1) % sparks.length];
      game.vfx.spiritWisp(sp.x, sp.y, p.x, p.y, c.gold, 12);
    }
  }

  drawFloor(g) {
    if (this.phase !== 'tracking') return;
    const d = this.def;
    const lock = this.phaseFrame > d.trackFrames;
    drawTargetRing(g, this.targetX, d.radius, this.frame, lock);
    // A soft falling-orb shadow on the ring during the lock.
    if (lock) {
      const k = clamp01((this.phaseFrame - d.trackFrames) / Math.max(1, d.lockFrames));
      g.save();
      g.globalAlpha = 0.25 + k * 0.4;
      g.fillStyle = '#2a1020';
      g.beginPath();
      g.ellipse(this.targetX, 212, 14 + k * 26, 4 + k * 6, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  }

  draw(g) {
    const o = this.owner;
    const d = this.def;
    const c = d.colors;
    if (this.phase === 'charge') {
      const p = this.orbPos();
      const r = this.orbRadius();
      const k = clamp01(this.charge / Math.max(1, this.maxCharge));
      drawSpiritOrb(g, p.x, p.y, r, this.frame, c);
      // Charge ring around the orb, with a gold tick at the release line.
      g.save();
      g.globalAlpha = 0.9;
      g.strokeStyle = '#3a2414';
      g.lineWidth = 4;
      g.beginPath();
      g.arc(Math.round(p.x), Math.round(214 - p.y), r + 8, 0, Math.PI * 2);
      g.stroke();
      g.strokeStyle = c.gold;
      g.lineWidth = 2.4;
      g.beginPath();
      g.arc(Math.round(p.x), Math.round(214 - p.y), r + 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
      g.stroke();
      // Release tick at the minimum.
      const tk = clamp01(this.minCharge / Math.max(1, this.maxCharge));
      const ta = -Math.PI / 2 + Math.PI * 2 * tk;
      g.strokeStyle = this.charge >= this.minCharge ? '#fffdf0' : '#9a8a76';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(Math.round(p.x) + Math.cos(ta) * (r + 5), Math.round(214 - p.y) + Math.sin(ta) * (r + 5));
      g.lineTo(Math.round(p.x) + Math.cos(ta) * (r + 14), Math.round(214 - p.y) + Math.sin(ta) * (r + 14));
      g.stroke();
      g.restore();
      return;
    }
    if (this.phase === 'air') {
      const k = clamp01(this.phaseFrame / Math.max(1, d.riseFrames));
      const p = this.orbPos();
      const y = p.y + k * 320;
      if (k < 0.98) {
        const fade = k > 0.8 ? (0.98 - k) / 0.18 : 1;
        g.save();
        g.globalAlpha = Math.max(0, Math.min(1, fade));
        drawSpiritOrb(g, p.x, y, d.orbSize, this.frame, c);
        g.restore();
      }
      return;
    }
    if (this.phase === 'tracking') {
      const trackEnd = d.trackFrames;
      const lockEnd = trackEnd + d.lockFrames;
      if (this.phaseFrame > trackEnd) {
        // Falling orb: it drops from the top of the screen to the locked ring.
        const k = clamp01((this.phaseFrame - trackEnd - 1) / Math.max(1, d.lockFrames - 1));
        const y = 340 - (340 - 44) * k;
        drawSpiritOrb(g, this.targetX, y, d.orbSize * (0.9 + 0.2 * k), this.frame, c);
        // Speed streaks above it.
        g.save();
        g.globalAlpha = 0.35 + 0.3 * (1 - k);
        g.fillStyle = c.gold;
        for (let i = 0; i < 5; i++) {
          const sx = this.targetX + ((i - 2) * 14);
          g.fillRect(Math.round(sx), 0, 2, Math.max(0, 214 - y - 34 - i * 8));
        }
        g.restore();
        // The screen dims harder as the orb comes down.
        g.save();
        g.globalAlpha = 0.16 * k;
        g.fillStyle = '#12061c';
        g.fillRect(-200, -200, STAGE_W + 400, 800);
        g.restore();
      } else {
        // Ring only, with a faint lift marker showing it is tracking.
        g.save();
        g.globalAlpha = 0.5;
        g.strokeStyle = c.gold;
        g.lineWidth = 1;
        g.beginPath();
        g.ellipse(this.targetX, 190, 8, 16, 0, 0, Math.PI * 2);
        g.stroke();
        g.restore();
      }
      return;
    }
    if (this.phase === 'impact') {
      // The blast bloom, fading over impactDur frames.
      const t = clamp01(this.phaseFrame / Math.max(1, d.impactDur));
      const fade = 1 - t;
      const bx = this.blastX;
      const cy = 214 - 46;
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = fade * 0.55;
      const grad = g.createRadialGradient(bx, cy, 10, bx, cy, d.radius * (0.6 + t * 0.8));
      grad.addColorStop(0, '#fffdf0');
      grad.addColorStop(0.4, c.gold);
      grad.addColorStop(0.8, c.violet);
      grad.addColorStop(1, 'rgba(120,70,190,0)');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(bx, cy, d.radius * (0.6 + t * 0.8), 0, Math.PI * 2);
      g.fill();
      g.restore();
      // A ground ring at the blast edge lingers as a marker.
      g.save();
      g.globalAlpha = fade * 0.6;
      g.strokeStyle = '#ffd25e';
      g.lineWidth = 2;
      g.beginPath();
      g.ellipse(bx, 212, d.radius * (0.5 + t * 0.5), d.radius * 0.22 * (0.5 + t * 0.5), 0, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }
  }

  // Full-screen tint on the HD layer: dark during the flash, a warm festival
  // glow while charging, and a dim during the fall.
  drawScreen(g) {
    const c = this.def.colors;
    const W = SCREEN.w;
    const H = SCREEN.h;
    if (this.phase === 'flash') {
      const k = clamp01(this.phaseFrame / Math.max(1, this.flashFrames));
      g.save();
      g.globalAlpha = 0.34 * Math.min(1, k * 4);
      g.fillStyle = '#0a0414';
      g.fillRect(0, 0, W, H);
      g.restore();
      return;
    }
    if (this.phase === 'charge') {
      const k = clamp01(this.charge / Math.max(1, this.maxCharge));
      g.save();
      g.globalCompositeOperation = 'lighter';
      const grad = g.createRadialGradient(W / 2, H * 0.58, 40, W / 2, H * 0.58, W * 0.62);
      grad.addColorStop(0, `rgba(255,190,90,${0.1 + k * 0.1})`);
      grad.addColorStop(0.55, `rgba(255,140,50,${0.06 + k * 0.08})`);
      grad.addColorStop(1, `rgba(120,60,170,${0.08 + k * 0.1})`);
      g.fillStyle = grad;
      g.fillRect(0, 0, W, H);
      g.restore();
      return;
    }
    if (this.phase === 'tracking' && this.phaseFrame > this.def.trackFrames) {
      const k = clamp01((this.phaseFrame - this.def.trackFrames) / Math.max(1, this.def.lockFrames));
      g.save();
      g.globalAlpha = 0.2 * k;
      g.fillStyle = '#12061c';
      g.fillRect(0, 0, W, H);
      g.restore();
    }
  }
}
