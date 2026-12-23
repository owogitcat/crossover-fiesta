// Hit detection, blocking rules, projectiles and the ground seal trap.

import { aabb, clamp, lerp, px } from './util.js';
import { GROUND_LINE, TUNE, hitStopFrames } from './config.js';
import { drawTalisman, drawStar, RAINBOW, drawDollArt } from './vfx.js';
import { sfx } from './audio.js';
import { addStatus, consumeStatus, statusStacks, setStatusImmunity } from './status.js';
import { parkourOnContact, parkourBounceEnd } from './parkour.js';
import { trace } from './debug.js';
import { mirageBait, mirageOnNormalHit } from './mirage.js';
import { profileEvent } from './vfx-profile.js';
import { hurtboxOf, strikeBox, noteStrikeFired, destroyEntity } from './entities.js';
import { throwTechBreak } from './throw-util.js';
import { absorbBarrier } from './spells.js';
import { fieldProjMul } from './field.js';

// A snowman drawn on the game's 1-unit pixel grid, so it matches the stage art
// at any screen size. baseY is the bottom row; the figure is 56 pixels tall.
function drawPixelSnowman(g, cx, baseY) {
  const W = '#f7fdff';
  const S = '#d7e9f7';
  const D = '#aecde4';
  const O = '#8fb6d2';
  const COAL = '#2b3a45';
  const CARROT = '#f0913f';
  const CARROT_D = '#c46f2b';
  const SCARF = '#df5067';
  const SCARF_D = '#a93a51';
  const HAT = '#4b4a58';
  const HAT_L = '#7b7990';
  const HAT_B = '#33323d';
  const STICK = '#7b5738';
  const STICK_D = '#563a25';
  const X = Math.round(cx);
  const row = (h, x0, x1, c) =>
    px(g, X + Math.round(x0), baseY - h, Math.max(1, Math.round(x1 - x0 + 1)), 1, c);
  const ball = (c, r) => {
    for (let dy = -r; dy <= r; dy++) {
      const hw = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy)));
      const h = c + dy;
      row(h, -hw, hw, W);
      if (hw >= 3) {
        // Shade the lower right, following the curve instead of a flat band.
        row(h, hw - 2, hw, S);
        if (dy < 0) row(h, Math.round(hw * 0.25), hw, S);
        if (dy < -r * 0.7) row(h, Math.round(hw * 0.45), hw, D);
        row(h, hw - 1, hw, D);
      }
      // Outline, then a highlight on the upper left.
      row(h, -hw, -hw, O);
      row(h, hw, hw, O);
      if (dy > r - 2 && hw >= 4) row(h, -hw + 2, -hw + 4, '#ffffff');
    }
  };

  ball(12, 13);
  ball(26, 10);

  // Twig arms, two pixels thick, with a small fork at each tip.
  for (let i = 0; i < 12; i++) {
    const h = 29 + Math.round(i * 0.75);
    row(h, -9 - i, -8 - i, STICK);
    row(h + 1, -9 - i, -8 - i, STICK_D);
    row(h, 9 + i, 10 + i, STICK);
    row(h + 1, 9 + i, 10 + i, STICK_D);
  }
  row(40, -22, -20, STICK);
  row(41, -21, -20, STICK);
  row(40, 20, 22, STICK);
  row(41, 20, 21, STICK);

  ball(42, 7);

  // A scarf band under the chin, with a tail down the left side.
  row(37, -9, 9, SCARF);
  row(36, -9, 9, SCARF_D);
  row(37, -10, -9, SCARF_D);
  for (let h = 30; h <= 36; h++) {
    row(h, -11, -10, SCARF);
    row(h, -10, -9, SCARF_D);
  }

  // Face: coal eyes, a carrot nose, a coal smile.
  row(45, -5, -3, COAL);
  row(44, -4, -3, COAL);
  row(45, 3, 5, COAL);
  row(44, 4, 5, COAL);
  row(43, 3, 9, CARROT);
  row(42, 3, 7, CARROT);
  row(43, 10, 11, CARROT_D);
  row(40, -4, -2, COAL);
  row(39, -1, 0, COAL);
  row(40, 1, 3, COAL);

  // Coal buttons on the middle ball.
  row(31, 0, 1, COAL);
  row(28, 0, 1, COAL);
  row(25, 0, 1, COAL);

  // A pot hat with a wide brim and a lighter band.
  row(49, -10, 10, HAT);
  row(50, -10, 10, HAT_B);
  row(51, -6, 6, HAT_L);
  for (let h = 52; h <= 57; h++) row(h, -6, 6, HAT);
  row(58, -7, 7, HAT_B);
  row(56, -5, -3, HAT_L);
  row(57, -5, -4, HAT_L);
}

// A pack with ice art throws crystals on contact. Without the flag, a hit looks
// exactly as it did before.
function iceHitFx(game, who, x, y, dir, power, blocked) {
  const theme = (who && who.char && who.char.theme) || {};
  if (!theme.iceVfx) return;
  const color = theme.glow || '#bfefff';
  if (blocked) game.vfx.iceShard(x, y, dir, 4, color, 0.7);
  else game.vfx.iceSplash(x, y, dir, power, color);
}

// Reused options for a thrown doll drawn with sprite art.
const DOLL_SHOT_OPT = { dir: 1, anim: 'fly', frame: 0, alpha: 1, scale: 0.7, bob: 0, spin: 0, glow: 0, flash: 0 };

export class Projectile {
  constructor(owner, def) {
    this.owner = owner;
    this.def = def;
    // A shot fired by a super move is a super hit: see Fighter.takeHit.
    this.superShot = def.superShot !== undefined
      ? !!def.superShot
      : !!(owner && owner.state === 'attack' && owner.move && moveIsSuper(owner.move));
    this.x = owner.x + owner.facing * (def.offsetX === undefined ? 30 : def.offsetX);
    this.y = owner.y + (def.spawnY || 60);
    // A shot launched from a pack's companion entity starts at the companion.
    if (def.fromCompanion && owner.companion) {
      this.x = owner.x + owner.facing * owner.companion.dx;
      this.y = owner.y + owner.companion.dy;
    }
    // Initial velocity override (a rising ring of stars, a fan).
    if (def.vx !== undefined) this.vxDir = def.vx;
    else this.vxDir = def.speed === undefined ? 8 : def.speed;
    // Absolute placement, for a burst that must appear where a wall stood.
    if (def.absX !== undefined) this.x = def.absX;
    if (def.absY !== undefined) this.y = def.absY;
    this.speed = def.speed === undefined ? 8 : Math.abs(def.speed);
    this.vx = (def.vx === undefined ? (def.speed === undefined ? 8 : def.speed) : def.vx) * owner.facing;
    this.vy = def.vy || 0;
    this.pierceGuard = !!def.pierceGuard;
    // Blockers already chipped by a guard-piercing shot are skipped afterwards.
    this.guardPierced = null;
    this.breakShots = def.breakShots || 0;
    // A homing star steers toward the foe for its whole life.
    this.homing = !!def.homing;
    this.homeTurn = def.homeTurn || 0.12;
    this.spin = 0;
    this.life = def.life || 120;
    this.dead = false;
    this.hit = false;
    // Optional shot behaviour, all read from the pack's projectile def.
    this.pierce = !!def.pierce;
    this.rehit = def.rehit || 0;
    this.solid = !!def.solid;
    this.fragile = !!def.fragile;
    this.lastHit = null;
    // Gravity and bounce: a thrown saw falls and skips off the floor.
    this.grav = def.gravity || 0;
    this.bounce = def.bounce || 0;
    // Bounce count and squash timer. `bounceMax` caps the bounces; a shot that
    // has used them all is spent on the next floor contact.
    this.bounces = 0;
    this.bounceFlash = 0;
    this.spent = false;
    if (def.kind === 'beam') {
      // A beam stays attached to the caster and reaches across the stage.
      this.x = owner.x;
      this.vx = 0;
      this.vy = 0;
      this.grav = 0;
      this.homing = false;
    }
    this.w = def.w || 14;
    this.h = def.h || 14;
    this.age = 0;
    this.trail = [];
    // Draw position, blended between two sim steps.
    this.prevX = this.x;
    this.prevY = this.y;
    this.drawX = this.x;
    this.drawY = this.y;
  }

  snapshotPos() {
    this.prevX = this.x;
    this.prevY = this.y;
  }

  setRenderPos(t) {
    this.drawX = this.prevX + (this.x - this.prevX) * t;
    this.drawY = this.prevY + (this.y - this.prevY) * t;
  }

  update(game) {
    this.age++;
    this.spin += 0.35;
    if (this.bounceFlash > 0) this.bounceFlash--;
    if (this.def.kind === 'beam') {
      // The beam follows her for its short life. No travel, no trail.
      this.x = this.owner.x;
      this.y = this.owner.y + (this.def.spawnY === undefined ? 60 : this.def.spawnY);
      this.life--;
      if (this.life <= 0) this.dead = true;
      return;
    }
    // A wall spouts from the floor: it grows up, then holds.
    if (this.def.kind === 'field') {
      // A ground field stays where it spawned for its whole life.
      this.vx = 0;
      this.vy = 0;
      this.life--;
      if (this.life <= 0) this.dead = true;
      return;
    }
    if (this.def.rise && this.age <= this.def.rise) {
      const k = clamp(this.age / this.def.rise, 0, 1);
      this.h = Math.max(6, this.def.h * k);
      this.y = this.h / 2;
    }
    if (this.homing) {
      const target = game.opponentOf(this.owner);
      if (target && target.state !== 'ko') {
        const dx = target.x - this.x;
        const dy = target.y + 48 - this.y;
        const d = Math.hypot(dx, dy) || 1;
        this.vx = lerp(this.vx, (dx / d) * this.speed, this.homeTurn);
        this.vy = lerp(this.vy, (dy / d) * this.speed, this.homeTurn);
      }
    }
    this.x += this.vx;
    this.y += this.vy;
    if (this.grav) {
      this.vy -= this.grav;
      const floor = this.def.floor === undefined ? this.h / 2 : this.def.floor;
      if (this.y <= floor) {
        this.y = floor;
        if (this.bounce) {
          const maxB = this.def.bounceMax === undefined ? Infinity : this.def.bounceMax;
          if (this.bounces >= maxB) {
            // The last bounce is used up: the shot settles and is spent.
            this.spent = true;
            this.dead = true;
            this.vy = 0;
            this.vx = 0;
            if (game.vfx && game.vfx.dust) game.vfx.dust(this.x, 0, 1, 4, this.def.color || '#ffffff');
            return;
          }
          this.bounces++;
          this.bounceFlash = 6;
          this.vy = Math.abs(this.vy) * this.bounce;
          this.vx *= 0.86;
          game.vfx.dust(this.x, 0, 1, 4, this.def.color || '#ffffff');
        } else {
          this.vy = 0;
          this.vx *= 0.97;
        }
      }
    }
    this.life--;
    this.trail.push({ x: this.x, y: this.y, a: 1 });
    const trailMax = this.def.lunatic ? 14 : this.def.kind === 'bullet' ? 9 : 6;
    if (this.trail.length > trailMax) this.trail.shift();
    for (const t of this.trail) t.a *= 0.82;
    if (this.life <= 0 || this.x < 0 || this.x > game.stage.width) {
      if (!this.dead) this.frostOut(game);
      this.dead = true;
    }
  }

  // An ice shot that leaves the field melts into frost on the floor.
  frostOut(game) {
    const theme = this.owner && this.owner.char && this.owner.char.theme;
    if (!theme || !theme.iceVfx || this.def.kind !== 'shard') return;
    const y = Math.max(0, this.y);
    const color = theme.glow || '#bfefff';
    game.vfx.iceShard(this.x, y, this.vx >= 0 ? 1 : -1, 5, color, 0.7);
    game.vfx.ring(this.x, y, color, 16);
  }

  // A spinning crystal with a white edge, a cold glow and a short trail. Only
  // an ice pack draws this; every other shard keeps the old silhouette.
  drawIceCrystal(g, x, y, glow) {
    const cx = Math.round(x);
    const cy = Math.round(GROUND_LINE - y);
    const s = Math.max(6, (this.w || 18) * 0.62);
    const dir = this.vx >= 0 ? 1 : -1;
    g.save();
    for (let i = 1; i <= 4; i++) {
      const tx = cx - dir * i * 5;
      g.globalAlpha = 0.26 - i * 0.05;
      g.fillStyle = glow;
      g.beginPath();
      g.moveTo(tx, cy - s * 0.42 + i * 0.6);
      g.lineTo(tx + s * 0.24, cy + i * 0.6);
      g.lineTo(tx, cy + s * 0.42 + i * 0.6);
      g.lineTo(tx - s * 0.24, cy + i * 0.6);
      g.closePath();
      g.fill();
    }
    g.globalAlpha = 0.18;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(cx, cy, s * 1.15, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
    g.translate(cx, cy);
    g.rotate(this.spin || this.age * 0.16);
    // White face, then the blue facets.
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(s, 0);
    g.lineTo(0, -s * 0.55);
    g.lineTo(-s * 0.7, 0);
    g.lineTo(0, s * 0.55);
    g.closePath();
    g.fill();
    g.fillStyle = glow;
    g.beginPath();
    g.moveTo(s * 0.92, 0);
    g.lineTo(0, -s * 0.42);
    g.lineTo(-s * 0.6, 0);
    g.lineTo(0, s * 0.42);
    g.closePath();
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(s * 0.86, 0);
    g.lineTo(0, -s * 0.3);
    g.lineTo(0, 0);
    g.closePath();
    g.fill();
    g.restore();
  }

  box() {
    if (this.def.kind === 'beam') {
      // One-sided: the beam starts at the caster and runs forwards only.
      const dir = this.owner.facing;
      return { x: dir > 0 ? this.x : this.x - this.w, y: this.y - this.h / 2, w: this.w, h: this.h };
    }
    return { x: this.x - this.w / 2, y: this.y - this.h / 2, w: this.w, h: this.h };
  }

  draw(g) {
    const x = this.drawX === undefined ? this.x : this.drawX;
    const y = this.drawY === undefined ? this.y : this.drawY;
    const kind = this.def.kind;
    // A field has no sprite of its own: the pack's VFX layer draws it from
    // the live projectile list (ground fire).
    if (kind === 'field') return;
    if (kind === 'snowman') {
      drawPixelSnowman(g, Math.round(x), Math.round(GROUND_LINE - y + this.h / 2));
      return;
    }
    const col = this.def.color || '#c9a6f2';
    const sy = GROUND_LINE - y;
    if (kind === 'apple') {
      // A thrown apple: red body, leaf, stem and a squash on each bounce.
      const cols = Array.isArray(this.def.colors) && this.def.colors.length ? this.def.colors : [col, '#7bc043', '#ffd34d'];
      const r = Math.max(5, this.w / 2);
      const bounceK = this.bounceFlash > 0 ? this.bounceFlash / 6 : 0;
      const squash = bounceK > 0 ? 1 - 0.3 * bounceK : 1;
      g.save();
      g.globalAlpha = 0.22;
      g.fillStyle = '#000000';
      g.beginPath();
      g.ellipse(Math.round(x), GROUND_LINE - 1, r * 0.9 * (1 - Math.min(0.6, y / 160)), 3, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
      g.save();
      g.translate(Math.round(x), Math.round(sy));
      g.rotate((this.spin || 0) * 0.55);
      g.scale(1 / squash, squash);
      g.fillStyle = cols[0];
      g.beginPath();
      g.arc(0, 0, r, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = cols[2] || '#ffd34d';
      g.globalAlpha = 0.32;
      g.beginPath();
      g.arc(r * 0.4, r * 0.34, r * 0.55, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
      g.fillStyle = '#fff8e0';
      g.beginPath();
      g.ellipse(-r * 0.36, -r * 0.38, r * 0.2, r * 0.32, -0.6, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#5a3414';
      g.lineWidth = Math.max(1.4, r * 0.2);
      g.beginPath();
      g.moveTo(0, -r * 0.9);
      g.quadraticCurveTo(r * 0.1, -r * 1.32, r * 0.34, -r * 1.3);
      g.stroke();
      g.fillStyle = cols[1] || '#7bc043';
      g.beginPath();
      g.ellipse(r * 0.52, -r * 1.12, r * 0.44, r * 0.2, -0.5, 0, Math.PI * 2);
      g.fill();
      g.restore();
      return;
    }
    if (kind === 'beam') {
      const dir = this.owner.facing;
      const x0 = x + dir * 10;
      const x1 = x + dir * this.w;
      const left = Math.min(x0, x1);
      const len = Math.abs(x1 - x0);
      const t = clamp(1 - this.age / Math.max(1, this.life + 4), 0, 1);
      g.save();
      if (this.def.beamLook === 'eye') {
        // An eye beam: a red halo, a violet edge, a red core and a white line,
        // with the firing eye at the start of the beam.
        const edge = this.def.edge || '#8b3dff';
        const core = this.def.core || '#ffffff';
        const flick = 0.9 + 0.1 * Math.sin(this.age * 0.9);
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = (0.2 + 0.22 * t) * flick;
        g.fillStyle = col;
        g.fillRect(left, sy - this.h * 1.3, len, this.h * 2.6);
        g.globalCompositeOperation = 'source-over';
        g.globalAlpha = 0.55 + 0.45 * t;
        g.fillStyle = edge;
        g.fillRect(left, sy - this.h * 0.62, len, this.h * 1.24);
        g.fillStyle = col;
        g.fillRect(left, sy - this.h * 0.34, len, this.h * 0.68);
        g.fillStyle = core;
        g.fillRect(left, sy - this.h * 0.12, len, this.h * 0.24);
        // Hot pulses race from the eye to the far end of the beam.
        g.globalAlpha = 0.7 * t;
        g.fillStyle = '#ffd6e7';
        for (let i = 0; i < 3; i++) {
          const u = (this.age * 0.14 + i / 3) % 1;
          const puff = left + (dir > 0 ? u : 1 - u) * len;
          g.fillRect(puff - 3, sy - this.h * 0.3, 6, this.h * 0.6);
        }
        const ex = Math.round(x0);
        g.globalAlpha = 0.95;
        g.fillStyle = core;
        g.beginPath();
        g.arc(ex, sy, this.h * 0.85, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = col;
        g.beginPath();
        g.arc(ex, sy, this.h * 0.5, 0, Math.PI * 2);
        g.fill();
        g.restore();
        return;
      }
      // Soft halo, then a white core, then arcs along the length.
      g.globalAlpha = 0.12 + 0.26 * t;
      g.fillStyle = col;
      g.fillRect(left, sy - this.h * 0.7, len, this.h * 1.4);
      g.globalAlpha = 0.45 + 0.35 * t;
      g.fillRect(left, sy - this.h * 0.45, len, this.h * 0.9);
      g.globalAlpha = 0.95;
      g.fillStyle = '#ffffff';
      g.fillRect(left, sy - this.h * 0.16, len, this.h * 0.32);
      if (this.def.rainbow) {
        // Six colour bands, so a short beam reads as rainbow light.
        const bands = RAINBOW.length;
        for (let i = 0; i < bands; i++) {
          g.globalAlpha = (0.5 + 0.3 * t) * (0.75 + 0.25 * Math.sin(this.age * 0.6 + i));
          g.fillStyle = RAINBOW[(i + Math.floor(this.age * 0.08)) % bands];
          g.fillRect(left, sy - this.h * 0.46 + (i * this.h * 0.86) / bands, len, (this.h * 0.86) / bands - 1);
        }
        g.globalAlpha = 0.95;
        g.fillStyle = '#ffffff';
        g.fillRect(left, sy - this.h * 0.15, len, this.h * 0.3);
      }
      // Small arcs: light climbing the beam.
      g.globalAlpha = 0.7 * t;
      g.strokeStyle = col;
      g.lineWidth = 2;
      for (let i = 0; i < 5; i++) {
        const ax = left + ((this.age * 26 + i * (len / 5)) % len);
        g.beginPath();
        g.moveTo(ax, sy - this.h * 0.6);
        g.quadraticCurveTo(ax + 12, sy, ax, sy + this.h * 0.6);
        g.stroke();
      }
      g.restore();
      return;
    }
    if (kind === 'crystalwall') {
      // A wall of ice: five spikes of different heights, lit from the base.
      const bx = Math.round(x - this.w / 2);
      const bottom = Math.round(GROUND_LINE - y + this.h / 2);
      g.save();
      g.globalAlpha = 0.14;
      g.fillStyle = col;
      g.fillRect(bx - 4, bottom - this.h - 5, this.w + 8, this.h + 5);
      g.globalAlpha = 1;
      const spikes = 5;
      const sw = this.w / spikes;
      for (let i = 0; i < spikes; i++) {
        const sx = bx + i * sw;
        const k = 0.58 + ((i * 37) % 10) / 24;
        const top = bottom - this.h * k;
        g.fillStyle = i % 2 ? '#e8fbff' : col;
        g.beginPath();
        g.moveTo(sx, bottom);
        g.lineTo(sx + sw * 0.08, top + this.h * 0.18);
        g.lineTo(sx + sw * 0.5, top);
        g.lineTo(sx + sw * 0.92, top + this.h * 0.2);
        g.lineTo(sx + sw, bottom);
        g.closePath();
        g.fill();
        g.strokeStyle = 'rgba(70,120,160,0.55)';
        g.lineWidth = 1;
        g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.6)';
        g.beginPath();
        g.moveTo(sx + sw * 0.22, bottom - 3);
        g.lineTo(sx + sw * 0.46, top + this.h * 0.14);
        g.lineTo(sx + sw * 0.54, bottom - 3);
        g.closePath();
        g.fill();
      }
      g.fillStyle = '#ffffff';
      for (let i = 0; i < 10; i++) {
        const a = (this.age * 0.04 + i / 10) % 1;
        g.globalAlpha = 0.7 * (1 - a);
        const px2 = bx + ((i * 43 + this.age * 0.6) % this.w);
        g.fillRect(Math.round(px2), Math.round(bottom - this.h - 6 + a * (this.h + 8)), 2, 2);
      }
      g.restore();
      return;
    }
    if (kind === 'saw') {
      const r = this.w / 2;
      g.save();
      g.translate(x, sy);
      g.rotate(this.spin);
      // Teeth, then a steel disc with a bright hub.
      g.fillStyle = col;
      for (let i = 0; i < 10; i++) {
        g.rotate(Math.PI / 5);
        g.beginPath();
        g.moveTo(0, -r);
        g.lineTo(r * 0.34, -r * 0.68);
        g.lineTo(-r * 0.34, -r * 0.68);
        g.closePath();
        g.fill();
      }
      g.beginPath();
      g.arc(0, 0, r * 0.7, 0, Math.PI * 2);
      g.fillStyle = '#8b99a7';
      g.fill();
      g.beginPath();
      g.arc(0, 0, r * 0.42, 0, Math.PI * 2);
      g.fillStyle = '#eef4fa';
      g.fill();
      g.beginPath();
      g.arc(0, 0, r * 0.16, 0, Math.PI * 2);
      g.fillStyle = '#5a6672';
      g.fill();
      g.restore();
      return;
    }
    if (kind === 'pillar') {
      // Eruption pillar: a bright column, a jagged crown and flying debris.
      const k = clamp(this.age / Math.max(1, this.life), 0, 1);
      const grow = 0.7 + Math.min(1, this.age / 3) * 0.3;
      const h = this.h * grow;
      g.save();
      g.globalAlpha = 1 - k * 0.45;
      g.fillStyle = 'rgba(255,236,170,0.35)';
      g.fillRect(Math.round(x - this.w * 0.9), Math.round(sy - h), Math.round(this.w * 1.8), Math.round(h));
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(x - this.w * 0.5, sy);
      g.lineTo(x - this.w * 0.34, sy - h * 0.72);
      g.lineTo(x - this.w * 0.14, sy - h * 0.95);
      g.lineTo(x, sy - h);
      g.lineTo(x + this.w * 0.16, sy - h * 0.9);
      g.lineTo(x + this.w * 0.34, sy - h * 0.7);
      g.lineTo(x + this.w * 0.5, sy);
      g.closePath();
      g.fill();
      g.fillStyle = '#fff6dc';
      g.beginPath();
      g.moveTo(x - this.w * 0.2, sy);
      g.lineTo(x - this.w * 0.1, sy - h * 0.62);
      g.lineTo(x, sy - h * 0.86);
      g.lineTo(x + this.w * 0.12, sy - h * 0.6);
      g.lineTo(x + this.w * 0.2, sy);
      g.closePath();
      g.fill();
      g.fillStyle = 'rgba(138,79,208,0.7)';
      for (let i = 0; i < 4; i++) {
        const px2 = x + ((i - 1.5) * this.w) / 5;
        const ph = h * (0.35 + ((i * 3) % 3) * 0.16);
        g.fillRect(Math.round(px2), Math.round(sy - ph), 3, Math.round(ph));
      }
      g.restore();
      return;
    }
    if (kind === 'flame' || kind === 'wave' || kind === 'rock' || kind === 'crystal') {
      g.save();
      const pulse = Math.sin(this.age * 0.4) * 0.12;
      if (kind === 'flame') {
        const rings = ['#7a1c10', '#ff5a2b', '#ffb347', '#fff3c4'];
        for (let i = 0; i < rings.length; i++) {
          const k = i / (rings.length - 1);
          g.globalAlpha = 0.5 + k * 0.45;
          g.fillStyle = rings[i];
          g.beginPath();
          g.ellipse(
            x,
            sy + Math.sin(this.age * 0.5 + i) * 2,
            this.w * 0.5 * (1 - k * 0.5) * (1 + pulse),
            this.h * 0.55 * (1 - k * 0.45) * (1 + pulse),
            0,
            0,
            Math.PI * 2
          );
          g.fill();
        }
      } else if (kind === 'wave') {
        g.globalAlpha = 0.75;
        g.fillStyle = col;
        g.beginPath();
        g.ellipse(x, sy, this.w * 0.55, this.h * 0.5, 0, 0, Math.PI * 2);
        g.fill();
        g.globalAlpha = 0.9;
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.arc(x - this.w * 0.16, sy - this.h * 0.15, this.w * 0.14, 0, Math.PI * 2);
        g.fill();
        g.globalAlpha = 0.5;
        for (let i = 0; i < 4; i++) {
          const a = this.age * 0.2 + i * 1.9;
          g.fillRect(Math.round(x + Math.cos(a) * this.w * 0.5), Math.round(sy + Math.sin(a) * this.h * 0.46), 2, 2);
        }
      } else if (kind === 'rock') {
        g.globalAlpha = 1;
        g.fillStyle = col;
        g.beginPath();
        const pts = 7;
        for (let i = 0; i < pts; i++) {
          const a = (i / pts) * Math.PI * 2;
          const rr = (this.w / 2) * (0.82 + ((i * 37) % 10) / 40);
          const px = x + Math.cos(a) * rr;
          const py = sy + Math.sin(a) * rr;
          if (i === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.closePath();
        g.fill();
        g.strokeStyle = 'rgba(60,34,14,0.7)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(x - this.w * 0.2, sy - this.h * 0.2);
        g.lineTo(x, sy + this.h * 0.1);
        g.lineTo(x + this.w * 0.22, sy - this.h * 0.1);
        g.stroke();
      } else {
        g.globalAlpha = 0.95;
        g.fillStyle = col;
        g.beginPath();
        g.moveTo(x, sy - this.h * 0.6);
        g.lineTo(x + this.w * 0.38, sy);
        g.lineTo(x, sy + this.h * 0.6);
        g.lineTo(x - this.w * 0.38, sy);
        g.closePath();
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.75)';
        g.beginPath();
        g.moveTo(x, sy - this.h * 0.5);
        g.lineTo(x + this.w * 0.14, sy - this.h * 0.05);
        g.lineTo(x, sy + this.h * 0.12);
        g.closePath();
        g.fill();
      }
      g.restore();
      return;
    }
    if (this.def.kind === 'doll') {
      // A thrown doll: the pack's doll sprite art when it ships any, else a
      // small blue dress, gold ribbon and white face.
      const dspr = this.owner && this.owner.char && this.owner.char.familiarSprites;
      if (dspr && dspr.anims) {
        const o = DOLL_SHOT_OPT;
        o.dir = this.vx >= 0 ? 1 : -1;
        o.frame = this.age * 0.25;
        o.spin = this.spin * 0.5;
        o.alpha = 1;
        o.scale = 0.7;
        o.bob = 0;
        o.glow = 0;
        o.flash = 0;
        drawDollArt(g, dspr, Math.round(x), sy - 8, o);
        return;
      }
      g.save();
      g.translate(Math.round(x), Math.round(GROUND_LINE - y));
      g.rotate(this.spin * 0.5);
      g.fillStyle = '#0e1730';
      g.beginPath();
      g.moveTo(-7, -10);
      g.lineTo(7, -10);
      g.lineTo(10, 8);
      g.lineTo(-10, 8);
      g.closePath();
      g.fill();
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(-5, -9);
      g.lineTo(5, -9);
      g.lineTo(7, 6);
      g.lineTo(-7, 6);
      g.closePath();
      g.fill();
      g.fillStyle = '#ffd25e';
      g.fillRect(-8, 4, 16, 2);
      g.fillStyle = '#f5eeea';
      g.fillRect(-5, -18, 10, 9);
      g.fillStyle = '#0e1730';
      g.fillRect(-2, -15, 2, 2);
      g.fillRect(2, -15, 2, 2);
      g.fillStyle = '#ffd25e';
      g.fillRect(-6, -19, 12, 2);
      g.restore();
      return;
    }
    const star = this.def.kind === 'star';
    if (star) {
      // A bright rainbow streak behind the star, so the shot reads at once.
      for (let i = 1; i <= 7; i++) {
        const tx = x - this.vx * i * 0.85;
        const ty = y - this.vy * i * 0.85;
        const s = Math.max(2, 7 - i);
        g.globalAlpha = 0.75 * (1 - i / 8);
        g.fillStyle = RAINBOW[(this.age - i + 12) % RAINBOW.length];
        g.fillRect(Math.round(tx - s / 2), Math.round(GROUND_LINE - ty - s / 2), s, s);
      }
      g.globalAlpha = 1;
      drawStar(g, x, y, this.w * 0.58, this.spin, this.def.color || '#ffd25e');
      return;
    }
    if (this.def.kind === 'pillar') {
      // A solid spell: a column the foe has to walk around.
      const c = this.def.color || '#d9a066';
      const bx = Math.round(x - this.w / 2);
      const by = Math.round(GROUND_LINE - y - this.h / 2);
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.fillRect(bx - 3, by + 3, this.w + 6, this.h);
      g.fillStyle = c;
      g.fillRect(bx, by, this.w, this.h);
      g.fillStyle = 'rgba(255,255,255,0.22)';
      g.fillRect(bx + 2, by + 2, 3, this.h - 4);
      g.fillStyle = 'rgba(0,0,0,0.28)';
      g.fillRect(bx + this.w - 5, by, 5, this.h);
      g.fillStyle = 'rgba(255,255,255,0.5)';
      g.fillRect(bx + 2, by, this.w - 4, 2);
      return;
    }
    if (this.def.kind === 'field') {
      // A lingering zone: translucent body, slow rising glyphs.
      const c = this.def.color || '#b07dff';
      const pulse = 0.5 + 0.5 * Math.sin(this.age * 0.12);
      g.save();
      g.globalAlpha = 0.1 + pulse * 0.1;
      g.fillStyle = c;
      g.beginPath();
      g.ellipse(x, GROUND_LINE - y, this.w / 2, this.h / 2, 0, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 0.45;
      g.strokeStyle = c;
      g.lineWidth = 1;
      g.stroke();
      for (let i = 0; i < 6; i++) {
        const a = (this.age * 0.03 + i / 6) % 1;
        const gx = x + Math.sin(i * 2.1 + this.age * 0.05) * this.w * 0.34;
        const gy = GROUND_LINE - y - this.h / 2 + a * this.h;
        g.globalAlpha = 0.5 * (1 - a);
        g.fillRect(Math.round(gx), Math.round(gy), 2, 4);
      }
      g.restore();
      return;
    }
    if (this.def.kind === 'shard') {
      const theme = this.owner && this.owner.char && this.owner.char.theme;
      if (theme && theme.iceVfx) {
        this.drawIceCrystal(g, x, y, theme.glow || '#bfefff');
        return;
      }
      g.save();
      g.translate(Math.round(x), Math.round(GROUND_LINE - y));
      g.fillStyle = this.def.color || '#cfe3ff';
      g.beginPath();
      g.moveTo(10, 0);
      g.lineTo(0, -4);
      g.lineTo(-9, 0);
      g.lineTo(0, 4);
      g.closePath();
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.85)';
      g.fillRect(-4, -1, 8, 2);
      g.restore();
      return;
    }
    if (this.def.kind === 'leaf') {
      g.save();
      g.translate(x, GROUND_LINE - y);
      g.rotate(this.spin * 0.6);
      g.fillStyle = this.def.color || '#8fe36b';
      g.beginPath();
      g.ellipse(0, 0, 8, 3.6, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.6)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(-6, 0);
      g.lineTo(6, 0);
      g.stroke();
      g.restore();
      return;
    }
    // ---- bullet rounds: thin red core, violet glow, short streak. Lunatic
    // rounds add a long ribbon trail, a pulsing ring and a moon crescent.
    if (kind === 'bullet') {
      const dir = this.vx >= 0 ? 1 : -1;
      const lun = !!this.def.lunatic;
      const cy = GROUND_LINE - y;
      g.save();
      g.translate(Math.round(x), Math.round(cy));
      g.scale(dir, 1);
      const glow = lun ? '#ff2b45' : this.def.glow || '#b04dff';
      const len = lun ? 48 : 18;
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = lun ? 0.55 + 0.2 * Math.sin(this.age * 0.45) : 0.36;
      g.fillStyle = glow;
      g.beginPath();
      g.moveTo(-len, 0);
      g.lineTo(-2, -3.4);
      g.lineTo(-2, 3.4);
      g.closePath();
      g.fill();
      if (lun) {
        g.globalAlpha = 0.5 + 0.25 * Math.sin(this.age * 0.5);
        g.fillStyle = '#ff2b45';
        g.fillRect(-len - 18, -1.6, len + 12, 3.2);
        g.strokeStyle = '#ffd6e7';
        g.lineWidth = 1.4;
        g.beginPath();
        g.arc(-8, 0, 6 + 2 * Math.sin(this.age * 0.35), 0, Math.PI * 2);
        g.stroke();
      }
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
      g.fillStyle = '#9a3cff';
      g.beginPath();
      g.ellipse(0, 0, this.w * 0.55, this.h * 0.95, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = lun ? '#ff2b45' : '#e5384f';
      g.beginPath();
      g.ellipse(1, 0, this.w * 0.42, this.h * 0.62, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.ellipse(2, 0, this.w * 0.22, this.h * 0.3, 0, 0, Math.PI * 2);
      g.fill();
      if (lun) {
        g.fillStyle = '#fff0c8';
        g.beginPath();
        g.arc(-1, -1, 2.4, 0.4, Math.PI * 1.6);
        g.fill();
      }
      g.restore();
      return;
    }
    for (const t of this.trail) {
      g.globalAlpha = 0.32 * t.a;
      g.fillStyle = col;
      g.fillRect(Math.round(t.x - 3), Math.round(GROUND_LINE - t.y - 3), 6, 6);
    }
    g.globalAlpha = 1;
    if (this.def.kind === 'talisman') {
      // A paper amulet, spinning as it flies.
      g.save();
      g.globalAlpha = 0.7;
      g.fillStyle = '#c9a6f2';
      g.fillRect(Math.round(x - 7), Math.round(GROUND_LINE - y - 9), 14, 18);
      g.restore();
      drawTalisman(g, x, y, this.h, Math.sin(this.age * 0.4) * 0.25 + this.age * 0.05);
      return;
    }
    if (this.def.kind === 'orb') {
      // A rainbow qi orb: additive halo, six turning colour bands and a bright core.
      const r = Math.max(6, this.w / 2);
      const c = this.def.color || '#ffd25e';
      g.save();
      g.translate(Math.round(x), Math.round(GROUND_LINE - y));
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.24 + 0.08 * Math.sin(this.age * 0.3);
      g.fillStyle = c;
      g.beginPath();
      g.arc(0, 0, r * 1.75, 0, Math.PI * 2);
      g.fill();
      for (let i = 0; i < RAINBOW.length; i++) {
        g.globalAlpha = 0.9;
        g.strokeStyle = RAINBOW[(i + Math.floor(this.age * 0.05)) % RAINBOW.length];
        g.lineWidth = Math.max(1.6, r * 0.16);
        g.beginPath();
        const a0 = this.age * 0.06 + i * 1.05;
        g.arc(0, 0, r * (0.88 - i * 0.1), a0, a0 + 1.65);
        g.stroke();
      }
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
      g.fillStyle = '#fffbe8';
      g.beginPath();
      g.arc(0, 0, r * 0.42, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.85)';
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(0, 0, r, 0, Math.PI * 2);
      g.stroke();
      g.restore();
      return;
    }
    if (this.def.kind === 'spear') {
      // A huge lance: long ivory shaft, crimson head, red wake behind it.
      const c = this.def.color || '#e5384f';
      const dir = this.vx >= 0 ? 1 : -1;
      const L = Math.max(60, this.w * 0.72);
      g.save();
      g.translate(Math.round(x), GROUND_LINE - y);
      g.scale(dir, 1);
      g.globalAlpha = 0.3;
      g.fillStyle = c;
      g.fillRect(-L - 46, -4, 46, 10);
      g.globalAlpha = 1;
      g.fillStyle = '#2a1018';
      g.fillRect(-L, -6, L - 12, 14);
      g.fillStyle = '#f4e8dc';
      g.fillRect(-L + 3, -3, L - 18, 7);
      g.fillStyle = c;
      for (let i = 0; i < 4; i++) g.fillRect(-L + 12 + i * 20, -7, 5, 15);
      g.beginPath();
      g.moveTo(L - 14, -16);
      g.lineTo(L + 30, 0);
      g.lineTo(L - 14, 16);
      g.closePath();
      g.fill();
      g.fillStyle = '#ffd0d6';
      g.beginPath();
      g.moveTo(L - 10, -7);
      g.lineTo(L + 20, 0);
      g.lineTo(L - 10, 7);
      g.closePath();
      g.fill();
      g.globalAlpha = 0.35;
      g.beginPath();
      g.arc(L, 0, 18 + Math.sin(this.age * 0.4) * 2, 0, Math.PI * 2);
      g.fill();
      g.restore();
      return;
    }
    const bx = Math.round(x - this.w / 2);
    const cy = GROUND_LINE - y;
    g.fillStyle = '#0e1113';
    g.fillRect(bx - 1, Math.round(cy - this.h / 2 - 1), this.w + 2, this.h + 2);
    g.fillStyle = '#ffffff';
    g.fillRect(bx, Math.round(cy - this.h / 2), this.w, this.h);
    g.fillStyle = '#c9d6de';
    g.fillRect(bx + 2, Math.round(cy - this.h / 2 + 2), this.w - 4, this.h - 4);
  }
}

// A fragile wall breaks when its caster strikes it, and throws its shards out.
function shatterWall(proj, game) {
  proj.dead = true;
  const b = proj.def.burst || {};
  const c = b.color || proj.def.color || '#bfefff';
  game.vfx.burst(proj.x, proj.y, 34, c);
  game.vfx.ring(proj.x, proj.y, c, b.ring || 90);
  game.vfx.ring(proj.x, proj.y, '#ffffff', (b.ring || 90) * 0.6);
  game.camera.shake(7, 13);
  sfx.special(b.cue || proj.def.cue || 'energy', proj.owner);
  if (b.dmg) {
    game.projectiles.push(
      new Projectile(proj.owner, { ...b, absX: proj.x, absY: proj.y, color: c, cue: b.cue || proj.def.cue, superShot: proj.superShot })
    );
  }
}

// The level 2 super leaves a seal on the floor. It waits, then blows up.
// A five-point star, used by packs with theme.motif = 'star'.
function drawStarMark(g, x, y, r, rot) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 ? r * 0.44 : r;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    if (i === 0) g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  g.closePath();
  g.fillStyle = '#ffd25e';
  g.fill();
  g.strokeStyle = '#fff6d8';
  g.lineWidth = 1.5;
  g.stroke();
  g.restore();
}

export class SealTrap {
  constructor(owner, x, fuse = 110, def = { dmg: 210 }) {
    this.owner = owner;
    this.x = x;
    this.fuse = fuse;
    this.def = def;
    this.age = 0;
    this.dead = false;
    this.exploded = false;
    this.blast = 0;
  }

  update(game) {
    if (game.cinematic) return;
    this.age++;
    if (!this.exploded && this.age >= this.fuse) {
      this.exploded = true;
      this.blast = 1;
      this.fire(game);
    }
    if (this.exploded) this.blast += 5;
    if (this.blast > 110) this.dead = true;
  }

  fire(game) {
    const target = this.owner === game.p1 ? game.p2 : game.p1;
    const vfx = game.vfx;
    vfx.impactFrame('#ffffff', 0.95);
    game.camera.shake(11, 30);
    vfx.ring(this.x, 26, '#ffd25e', 150);
    vfx.ring(this.x, 26, '#ffffff', 110);
    vfx.burst(this.x, 30, 54, '#ffd25e');
    vfx.burst(this.x, 30, 26, '#ffffff');
    vfx.speedLines(this.owner.facing, 16, 70);
    vfx.text(this.x, 120, this.def.motif === 'star' ? 'STAR BURST' : 'SEAL BLAST', 40, '#ffd25e');
    sfx.special('expH', this.owner);

    if (target.state === 'ko' || target.invulnTimer > 0) return;
    if (Math.abs(target.x - this.x) > 112) return;
    const hit = {
      dmg: this.def.dmg,
      hitstun: 32,
      blockstun: 18,
      hitstop: 12,
      guard: 'mid',
      push: 5,
      launch: { x: 4.4, y: 11 },
      knockdown: false,
      stop: 'heavy',
      super: true,
    };
    const blocked = wantsBlock(target, hit, this.owner, game);
    if (!target.takeHit(hit, this.owner, blocked)) return;
    this.owner.hitstop = Math.max(this.owner.hitstop, hitStopFrames(hit));
    if (blocked) {
      target.gainMeter(6);
    } else {
      game.registerHit(this.owner, target, target.lastDamageDealt || hit.dmg);
      vfx.hitSpark(target.x, 70, this.owner.facing, 2);
    }
  }

  draw(g) {
    const x = Math.round(this.x);
    const t = Math.min(1, this.age / this.fuse);
    const pulse = 0.5 + 0.5 * Math.sin(this.age * (0.15 + t * 0.35));

    if (!this.exploded) {
      // Circle of red chalk on the floor, then the paper seal standing in it.
      g.save();
      g.globalAlpha = 0.4 + 0.35 * pulse;
      g.strokeStyle = t > 0.75 ? '#ffffff' : '#e5452e';
      g.lineWidth = 2;
      g.beginPath();
      g.ellipse(x, GROUND_LINE - 1, 30, 9, 0, 0, Math.PI * 2);
      g.stroke();
      g.globalAlpha = 0.22;
      g.fillStyle = '#e5452e';
      g.beginPath();
      g.ellipse(x, GROUND_LINE - 1, 26, 7, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
      const hover = 10 + Math.sin(this.age * 0.12) * 2;
      const rot = Math.sin(this.age * 0.05) * 0.12;
      if (this.def.motif === 'star') drawStarMark(g, x, hover, 30 + pulse * 3, rot);
      else drawTalisman(g, x, hover, 30 + pulse * 3, rot, 1);
      if (t > 0.7) {
        g.globalAlpha = (t - 0.7) / 0.3;
        g.fillStyle = '#ffffff';
        g.fillRect(x - 22, GROUND_LINE - 26, 44, 2);
        g.fillRect(x - 32, GROUND_LINE - 18, 64, 2);
        g.globalAlpha = 1;
      }
    } else {
      // The blast: a gold dome and a white core that fade out.
      const k = Math.min(1, this.blast / 80);
      const r = 20 + k * 92;
      g.save();
      g.globalAlpha = 0.55 * (1 - k);
      g.fillStyle = '#ffd25e';
      g.beginPath();
      g.ellipse(x, GROUND_LINE - 20, r, r * 0.85, 0, Math.PI, 0);
      g.fill();
      g.globalAlpha = 0.9 * (1 - k);
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.ellipse(x, GROUND_LINE - 24, r * 0.45, r * 0.6, 0, Math.PI, 0);
      g.fill();
      g.restore();
    }
  }
}

// `frozen` is the hit-stop state read before this frame. Shots and seal fuses
// hold still with the fighters, so a freeze is a real pause.
export function resolveCombat(game, frozen = false) {
  const { p1, p2 } = game;
  if (p1.state !== 'ko' && p2.state !== 'ko') {
    tryHit(p1, p2, game);
    tryHit(p2, p1, game);
  }
  // The round ends on the first KO. Shots, flowers and traps still in the
  // air do not get a second knockout on the same frame.
  const over = () => p1.state === 'ko' || p2.state === 'ko';
  if (over()) return;
  if (!frozen) resolveProjectiles(game);
  if (over()) return;
  if (!frozen) resolveEntityStrikes(game);
  if (over()) return;
  if (!frozen) for (const trap of game.traps || []) trap.update(game);
  game.traps = (game.traps || []).filter((t) => !t.dead);
}

// A pack's stage entities (plants) are real targets: a body swing or a shot
// that reaches one hurts the plant instead of the foe. A plant hit never
// touches the combo counter and gives the attacker a small amount of meter.
function hitPlants(attacker, box, hit, game, ownerFilter) {
  const list = game.entities || [];
  for (const e of list) {
    if (e.dead || e.wave) continue;
    if (e.owner === ownerFilter) continue;
    if (e.hitProtect > 0) continue;
    const hb = hurtboxOf(e);
    if (!hb || !aabb(box, hb)) continue;
    const defs = (e.owner && e.owner.char && e.owner.char.entities) || {};
    const hitMeter = defs.hitMeter === undefined ? 4 : defs.hitMeter;
    const killMeter = defs.destroyMeter === undefined ? 6 : defs.destroyMeter;
    e.hp -= 1;
    e.hitProtect = defs.hitProtect === undefined ? 6 : defs.hitProtect;
    if (attacker && attacker.gainMeter) attacker.gainMeter(hitMeter);
    if (attacker) attacker.hitstop = Math.max(attacker.hitstop || 0, Math.min(6, hitStopFrames(hit || {})));
    if (e.hp <= 0) {
      destroyEntity(game, e);
      if (attacker && attacker.gainMeter) attacker.gainMeter(killMeter);
      trace.log('GARDEN', `PLANT DESTROYED ${e.type}`);
    } else {
      trace.log('GARDEN', `PLANT HIT ${e.type} hp ${e.hp}`);
    }
    if (game.vfx) {
      game.vfx.hitSpark(e.x, 30, attacker ? attacker.facing : 1, 0.6);
      game.vfx.damageText(e.x, 52, 1, '#9dffbf');
    }
    return true;
  }
  return false;
}

// A shot is blocked by a seated fighter's parasol only when it comes from
// above the horizontal (falling) and strikes the top half of the hurtbox.
function seatedShieldBlocks(target, proj) {
  const seat = target.seatDef;
  if (target.state !== 'seated' || !seat || !seat.shieldTopOf) return false;
  if (!(proj.vy < 0)) return false;
  const hb = target.hurtbox();
  const top = hb.y + hb.h * (1 - seat.shieldTopOf);
  const pb = proj.box();
  return pb.y + pb.h / 2 >= top;
}

// Flower attacks: every one was announced by a 12-frame tell. The strike hits
// only when its box reaches the foe, obeys the normal block rules, never goes
// unblockable, and can hit a target at most once per `flowerHitGap` frames.
function resolveEntityStrikes(game) {
  const list = game.entities;
  if (!list || !list.length) return;
  const frame = game.frame || 0;
  for (const e of list) {
    if (e.dead) continue;
    if (game.p1.state === 'ko' || game.p2.state === 'ko') return;
    if (e.wave) {
      const st = e.strike;
      e.strike = null;
      if (!st || frame < st.start || frame >= st.end) continue;
      const owner = e.owner;
      const target = game.opponentOf(owner);
      if (!target || target.state === 'ko' || target.invulnTimer > 0) continue;
      const box = { x: st.sx - e.segW / 2, y: 0, w: e.segW, h: 20 };
      if (!aabb(box, target.hurtbox())) continue;
      const blocked = wantsBlock(target, st.hit, owner, game);
      if (!target.takeHit(st.hit, owner, blocked)) continue;
      owner.hitstop = Math.max(owner.hitstop || 0, hitStopFrames(st.hit));
      if (blocked) {
        owner.gainMeter(5);
        game.vfx.blockSpark(target.x, 20, owner.facing, 1);
      } else {
        game.registerHit(owner, target, target.lastDamageDealt || st.hit.dmg, true);
        owner.gainMeter(8);
        game.finalBlow = { kind: 'flower', moveId: 'overgrowth' };
        game.vfx.hitSpark(target.x, 20, owner.facing, 1.1);
      }
      continue;
    }
    const st = e.strike;
    if (!st) continue;
    if (frame < st.start) continue;
    if (frame >= st.end) {
      if (!st.fired) {
        st.fired = true;
        noteStrikeFired(game, e, st, false);
      }
      e.strike = null;
      continue;
    }
    const owner = e.owner;
    const target = game.opponentOf(owner);
    if (!target || target.state === 'ko') continue;
    const defs = (owner && owner.char && owner.char.entities) || {};
    const gap = defs.flowerHitGap === undefined ? 20 : defs.flowerHitGap;
    // A rose is a fan of three thorns: two mid and one low. One thorn answers
    // the foe's guard height, so one rose never hits twice in one attack.
    let candidates = st.hits;
    if (st.hits.length > 1) {
      const wantLow = !!target.crouchHeld;
      candidates = [st.hits.find((h) => (h.guard === 'low') === wantLow) || st.hits[0]];
    }
    for (const hit of candidates) {
      if (st.hitIds.has(hit.id)) continue;
      const box = strikeBox(e, hit);
      if (!aabb(box, target.hurtbox())) continue;
      if (target.invulnTimer > 0) continue;
      st.hitIds.add(hit.id);
      const last = e.hitGap[target.side];
      if (last !== undefined && frame - last < gap) break;
      const blocked = wantsBlock(target, hit, owner, game);
      const ok = target.takeHit(hit, owner, blocked);
      if (!ok) break;
      e.hitGap[target.side] = frame;
      owner.hitstop = Math.max(owner.hitstop || 0, hitStopFrames(hit));
      if (blocked) {
        owner.gainMeter(defs.flowerBlockMeter === undefined ? 5 : defs.flowerBlockMeter);
        game.vfx.blockSpark(target.x, 54, owner.facing, 1);
        game.camera.shake(1, 3);
      } else {
        // A vine pull drags the victim toward the flower that caught them.
        // The pull moves her in world space so the combo works off it.
        if (hit.pull) {
          const dir = Math.sign(e.x - target.x) || 1;
          const room = Math.abs(e.x - target.x) - 30;
          const step = Math.min(room, hit.pull);
          if (step > 0) {
            target.x = clamp(target.x + dir * step, 30, (game.stage ? game.stage.width : STAGE_W) - 30);
          }
        }
        game.registerHit(owner, target, target.lastDamageDealt || hit.dmg, true);
        owner.gainMeter(defs.flowerHitMeter === undefined ? 8 : defs.flowerHitMeter);
        game.finalBlow = { kind: 'flower', moveId: e.type };
        const cols =
          (owner.char.vfxProfile && owner.char.vfxProfile.garden && owner.char.vfxProfile.garden.petals) ||
          ['#ffd6e7', '#fff5fa', '#ff9ec4'];
        game.vfx.petalBurst(target.x, (target.y || 0) + 46, 12, cols, { up: 1.2, spread: 2.2 });
        game.vfx.ring(target.x, (target.y || 0) + 46, cols[0] || '#ffd6e7', 40);
        game.vfx.hitSpark(target.x, (target.y || 0) + 50, owner.facing, 1);
        if (hit.knockdown) game.camera.shake(5, 10);
        else game.camera.shake(2, 5);
      }
      trace.log(blocked ? 'BLOCK' : 'HIT', `FLOWER ${e.type} ${hit.dmg}`);
      if (!st.fired) {
        st.fired = true;
        noteStrikeFired(game, e, st, !blocked);
      }
      break;
    }
    if (st.fired && st.hits.length <= 1) {
      // A single-hit flower (beam, vine, lily, sprout) fires once per strike.
      if (frame + 1 >= st.end || !st.continuous) e.strike = null;
    }
  }
}

// A counter target is a fighter who is still in the startup of an attack.
function isCounterTarget(defender) {
  // A seated fighter (picnic) is open: every clean hit on her is a counter.
  if (defender.state === 'seated' && defender.seatDef && defender.seatDef.counterHit) return true;
  return (
    defender.state === 'attack' &&
    !!defender.move &&
    defender.moveFrame < defender.move.startup
  );
}

// A scripted throw starts only against a grounded foe who is not already in
// hitstun, blockstun, knockdown, invulnerable, throw-protected or held.
function canThrowTarget(defender, attacker, hit, game) {
  if (!defender || defender.state === 'ko' || defender.state === 'grabbed') return false;
  if (defender.invulnTimer > 0) return false;
  if (defender.throwTechLock > 0) return false;
  if (!defender.grounded) return false;
  if (defender.liveSuperFlash) return false;
  if (['hitstun', 'launched', 'blockstun', 'knockdown', 'frozen'].includes(defender.state)) return false;
  return true;
}

// Lock both fighters into a scripted command throw. The attacker drives the
// clock and damage in Fighter.throwActorTick; the victim follows in holdTick.
function startCommandThrow(attacker, defender, hit, game) {
  const def = hit.throw;
  defender.state = 'grabbed';
  defender.stateFrame = 0;
  defender.stun = 0;
  defender.vx = 0;
  defender.vy = 0;
  defender.y = Math.max(defender.y, 24);
  defender.grabbedBy = attacker;
  defender.holdTimer = 35;
  defender.grabThrow = { vx: 2, vy: 5 };
  defender.throwTechWindow = def.techFrames === undefined ? 10 : def.techFrames;
  defender.throwTechLock = 0;
  defender.invulnTimer = 0;
  defender.move = null;
  defender.juggle = 0;
  defender.superHit = false;
  defender.grabSeq = { attacker, def, t: 0, slammed: false };
  attacker.grabbedFoe = defender;
  attacker.throwVictim = defender;
  attacker.throwSeq = defender.grabSeq;
  attacker.connected = true;
  attacker.contactFrame = attacker.moveFrame;
  attacker.contactBlocked = false;
  const mx = (attacker.x + defender.x) / 2;
  const color = (attacker.char.theme && attacker.char.theme.glow) || '#ffd25e';
  if (game.vfx) {
    game.vfx.cloudPuff(mx, 50, attacker.facing, { size: 1, bits: 4, bitColors: [color, '#ffffff', '#8a4fd0', '#ffd25e'] });
    game.vfx.comicText(mx, 120, def.connectText || 'GOTCHA!', color, { scale: 2, dur: 34, hold: 3 });
    game.vfx.ring(mx, 50, color, 50);
  }
  if (game.camera) game.camera.shake(3, 8);
  sfx.special(def.cue || 'grabCue', attacker);
  trace.log('THROW', `connect ${attacker.side} -> ${defender.side} techWindow ${defender.throwTechWindow}`);
}

function tryHit(attacker, defender, game) {
  if (game.cinematic) return;
  if (attacker.state !== 'attack') return;
  let hit = attacker.activeHit();
  if (!hit) return;
  // A spell's body hit takes the cast element's numbers and status.
  if (attacker.element && attacker.element.body) {
    hit = { ...hit, ...attacker.element.body, id: hit.id };
  }
  // Level 3 keeps the cinematic flag as data, but it is the swing that hits.
  if (attacker.move.cinematic && !attacker.move.cinematicOnHit) return;
  // Pure utility moves (warp, amulet throw) have no body hitbox.
  if (!attacker.move.dmg) return;
  // A scripted throw measures its range from center to center, plus any
  // resource-tier bonus (data: tier.throwReach). The box is only its picture.
  let throwInRange = false;
  if (hit.throw) {
    const reach = (hit.throw.range || 48) + (attacker.tierMod ? attacker.tierMod('throwReach', 0) : 0);
    const dx = (defender.x - attacker.x) * attacker.facing;
    throwInRange = dx >= -6 && dx <= reach;
  }
  const front = attacker.boxToWorld(hit.box);
  // A hit with `backBox` also checks the box behind the fighter (a rear kick).
  const backBox = !hit.throw && hit.backBox && attacker.backBoxWorld ? attacker.backBoxWorld(hit.backBox) : null;
  const box = backBox && !aabb(front, defender.hurtbox()) && aabb(backBox, defender.hurtbox()) ? backBox : front;
  if (defender.invulnTimer > 0) return;
  // An air-only hit (a levitation grab) cannot touch a grounded foe.
  if (hit.airOnly && defender.grounded) return;
  // A melee swing that touches a decoy breaks the decoy and nothing else.
  // Shots pass through: only a body swing can pop a mirage.
  if (mirageBait(game, defender, box)) {
    attacker.hitIds.add(hit.id);
    trace.log('MIRAGE', 'BAIT');
    return;
  }
  // A swing that misses the fighter can still catch a doll or a planted
  // flower. Each takes the hit in her place, and neither feeds the combo.
  // An empty swing keeps its later active frames, so a late overlap still hits.
  if (hit.throw ? !throwInRange : !aabb(box, defender.hurtbox())) {
    if (hitDoll(attacker, defender, box, hit, game)) {
      attacker.hitIds.add(hit.id);
      attacker.connected = true;
      attacker.contactFrame = attacker.moveFrame;
    } else if (hitPlants(attacker, box, hit, game, attacker)) {
      attacker.hitIds.add(hit.id);
    }
    return;
  }
  attacker.hitIds.add(hit.id);
  // A catch move (a counter stance) takes a physical mid/high hit before the
  // normal block and hit rules apply.
  if (tryCatchMove(attacker, defender, hit, box, game)) return;
  // Scripted command throws are resolved here: they ignore the guard, beat
  // crouching, and lose to jumps, invulnerability, throw protection and a
  // tech. They are separate from the legacy `grab` data above.
  if (hit.throw) {
    // Any throw breaks a live-super charge outright.
    if (defender.liveSuperCharge && defender.state === 'charge') {
      attacker.hitIds.add(hit.id);
      defender.liveSuperCharge.breakCharge(game, attacker, null);
      return;
    }
    const dm = defender.move;
    const defenderThrowing =
      defender.state === 'attack' && dm && dm.throw && !defender.throwVictim &&
      defender.moveFrame >= dm.startup && defender.moveFrame < dm.startup + dm.active;
    // Two throws on the same active frame both tech.
    if (defenderThrowing) {
      attacker.hitIds.add(hit.id);
      throwTechBreak(attacker, defender, game);
      return;
    }
    if (!canThrowTarget(defender, attacker, hit, game)) {
      trace.log('THROW', `whiff vs ${defender.side} state ${defender.state}${!defender.grounded ? ' (airborne)' : ''}`);
      return;
    }
    attacker.hitIds.add(hit.id);
    startCommandThrow(attacker, defender, hit, game);
    return;
  }
  const blocked = wantsBlock(defender, hit, attacker, game);
  // A barrier shell (move.barrier) eats one melee hit before block and hit rules.
  if (defender.barrier && absorbBarrier(defender, hit, attacker, game)) return;
  // This hit reached the defender (it lands or is blocked): remember it, so a
  // later hit or finisher with `afterHit` can require it.
  if (attacker.hitDone) attacker.hitDone.add(hit.id);
  // Remember whether this contact was blocked, so cancels can tell a clean
  // hit-confirm from a blocked one.
  attacker.contactBlocked = blocked;
  const driveImpact = !!(attacker.move && attacker.move.id === 'DRIVE_IMPACT');
  // A cinematic finisher may use its touch only to start the cutscene. The
  // shot timeline then owns the whole damage total (for example 300), so the
  // touch itself deals no damage. Blocked touches still count as a normal block.
  if (!blocked && attacker.move.cinematicOnHit && attacker.move.cinematicNoDamage) {
    attacker.connected = true;
    attacker.contactFrame = attacker.moveFrame;
    attacker.hitstop = Math.max(attacker.hitstop, hitStopFrames(hit));
    if (game) game.finalBlow = { kind: 'super', moveId: attacker.move ? attacker.move.id : 'SP3' };
    game.startCinematic(attacker, defender, 3);
    return;
  }
  // COUNTER HIT: the foe was still winding up an attack. It hurts more.
  const counter = !blocked && isCounterTarget(defender);
  // DETONATE (data: hit.detonate): a clean hit takes every stack of the named
  // status off the defender for flat bonus damage and a bigger launch, then
  // leaves a short immunity window.
  const det = !blocked && hit.detonate ? hit.detonate : null;
  const detStacks = det ? statusStacks(defender, det.status || 'burn') : 0;
  let detConsumed = null;
  let landed = counter
    ? {
        ...hit,
        dmg: Math.round(hit.dmg * TUNE.counterDamage),
        hitstun: hit.hitstun + TUNE.counterStun,
      }
    : hit;
  // A clean hit from a super attack locks Drive Burst on the victim.
  if (moveIsSuper(attacker.move)) landed = { ...landed, super: true };
  // Drive Impact shaves drive on block and launches a burnt-out defender.
  if (driveImpact) {
    landed = { ...landed };
    if (blocked) {
      if (defender.drainDrive) defender.drainDrive(TUNE.driveImpactBlockDrain || 100, game);
      landed.blockstun =
        (landed.blockstun || 0) + (defender.burnout > 0 ? TUNE.driveImpactBurnoutStun || 0 : 0);
    } else if (defender.burnout > 0) {
      landed.hitstun = (landed.hitstun || 0) + 24;
      landed.launch = { x: 4.8, y: 5.6 };
      landed.knockdown = false;
    }
  }
  const connected = defender.takeHit(landed, attacker, blocked);
  if (!connected) return;
  let detBonus = 0;
  if (det && detStacks > 0) {
    const per = det.perStack === undefined ? 20 : det.perStack;
    const smul = det.stateMul === false ? 1 : (attacker.stateDamageMul ? attacker.stateDamageMul() : 1);
    detBonus = Math.round(per * detStacks * smul);
    defender.health = Math.max(det.minHealth === undefined ? 0 : det.minHealth, defender.health - detBonus);
    defender.lastDamageDealt = (defender.lastDamageDealt || 0) + detBonus;
    consumeStatus(defender, det.status || 'burn');
    setStatusImmunity(defender, det.status || 'burn', det.immune === undefined ? 90 : det.immune);
    detConsumed = det.status || 'burn';
    const lm = det.launchMul === undefined ? 1.22 : det.launchMul;
    if (defender.state === 'launched') {
      defender.vy *= lm;
      defender.vx *= lm;
    } else if (det.launch && defender.state !== 'ko') {
      defender.state = 'launched';
      defender.stateFrame = 0;
      defender.vy = det.launch.y;
      defender.vx = det.launch.x * attacker.facing;
      defender.y = Math.max(defender.y, 0.01);
    }
    profileEvent(game, attacker, 'detonate', {
      x: defender.x,
      y: (defender.y || 0) + 54,
      dir: attacker.facing,
      stacks: detStacks,
      bonus: detBonus,
      color: det.color,
    });
    if (game.vfx && game.vfx.text) game.vfx.text(defender.x, 130, 'DETONATE +' + detBonus, 22, det.color || '#ffd25e');
    if (defender.health <= 0 && defender.state !== 'ko') defender.knockOut(attacker);
  }
  if (attacker.noteStanceContact) attacker.noteStanceContact(blocked);
  // A clean hit feeds the status the move carries. A blocked one does not.
  // A grab holds the foe instead: its chill would freeze them out of the hold,
  // so it lands with the throw, not the catch.
  // A hit that just detonated a status does not re-apply that same status:
  // the detonation leaves the victim immune to it for a moment.
  const reapplied = !!(detConsumed && landed.status && landed.status[0] === detConsumed);
  if (!blocked && !landed.grab && !reapplied) addStatus(defender, landed.status, game, attacker.char.statuses, attacker);
  trace.log(
    blocked ? 'BLOCK' : 'HIT',
    `${attacker.move ? attacker.move.id : '?'} ${hit.dmg}${hit.launch ? ' LAUNCH' : ''}${detBonus ? ' DETONATE +' + detBonus : ''}`
  );

  attacker.connected = true;
  // Parkour contact hooks: bounce off, open the flow window, refund an air flip.
  if (attacker.move && attacker.move.parkour) parkourOnContact(attacker, defender, blocked, game);
  // A blocked hit can feed the attacker's tiered resource (separate key from
  // the defender's old onBlock gain, so Meiling is unchanged).
  if (blocked && attacker.resourceDef) attacker.gainResource(attacker.resourceGain('onAttackBlocked'), 'attackBlocked');
  // A hit may open a named effect on contact: onHitFx: 'gates'.
  if (!blocked && landed.onHitFx && game.vfx && typeof game.vfx[landed.onHitFx] === 'function') {
    game.vfx[landed.onHitFx](defender.x, 54, attacker.facing, (attacker.char.theme && attacker.char.theme.glow) || '#e5384f');
  }
  // Remember when contact happened: this opens the cancel window.
  attacker.contactFrame = attacker.moveFrame;
  // An active install sends a homing star after this hit.
  launchInstallStar(attacker, game);
  // Both fighters freeze for the same time, so neither one gains a frame.
  attacker.hitstop = Math.max(attacker.hitstop, hitStopFrames(hit));
  // Real advantage: the stun the victim has left minus the attacker's recovery.
  attacker.lastAdv = attacker.move ? Math.round(defender.stun - (attacker.move.total - attacker.moveFrame)) : 0;

  const hp = defender.hurtbox();
  const hx = Math.max(hp.x, Math.min(box.x + box.w, hp.x + hp.w));
  const hy = Math.max(hp.y, Math.min(box.y + box.h / 2, hp.y + hp.h));
  const dir = attacker.facing;
  const power = hit.dmg >= 80 ? 1.6 : hit.dmg >= 40 ? 1 : 0.7;
  // Elemental hits throw their own colour, so a spell reads on contact.
  if (!blocked && hit.color) game.vfx.burst(hx, hy, 10, hit.color);

  if (blocked) {
    sfx.guard(defender);
    game.vfx.blockSpark(hx, hy, dir, power);
    profileEvent(game, attacker, 'block', { x: hx, y: hy, dir, foeX: defender.x, dmg: hit.dmg });
    iceHitFx(game, attacker, hx, hy, dir, power, true);
    game.camera.shake(1.4, 4);
    if (driveImpact) {
      const c = '#c8ff56';
      game.vfx.paintSplash(hx, hy, dir, { palette: 'impact', power: 0.95, blocked: true });
      game.vfx.ring(hx, hy, c, 64);
      game.vfx.ring(hx, hy, '#ffffff', 38);
      game.vfx.burst(hx, hy, 18, c);
      game.vfx.text(defender.x, 128, defender.burnout > 0 ? 'GUARD CRUSH' : 'DRIVE IMPACT', 22, defender.burnout > 0 ? '#ff6b55' : c);
      game.vfx.impactFrame(c, 0.18);
      game.camera.shake(8, 14);
    }
    // A blocked hit still counts as contact, so gatlings work on block too.
    attacker.connected = true;
    attacker.gainMeter(attacker.move && attacker.move.meter ? attacker.move.meter.block || 0 : 0);
  } else {
    // The attacker slides forward with the hit, so long chains stay in range.
    if (hit.pull) {
      if (hit.pullFrames && defender.startPull) {
        // A lasso pull travels along the rope over a few frames.
        defender.startPull(attacker, hit.pull, hit.pullFrames, game);
      } else {
        // A hook pulls the victim in, so a rushdown string keeps its range.
        defender.x -= attacker.facing * hit.pull * (defender.grounded ? 1 : 0.45);
        defender.clampX();
      }
    }
    if (attacker.grounded) {
      attacker.x += attacker.facing * (hit.push || 0) * TUNE.pushSlide;
      attacker.clampX();
    } else {
      // In the air, keep a readable gap. A small drift toward the victim makes
      // the next air button connect without perfect spacing.
      attacker.vx = attacker.facing * 1.3;
      attacker.vy = Math.max(attacker.vy, 1.2);
      // Hang for a few frames, so the next air button reaches the victim.
      attacker.airFloat = TUNE.airFloatFrames;
    }
    const dmg = defender.lastDamageDealt || hit.dmg;
    game.registerHit(attacker, defender, dmg, !!hit.flower);
    // The last clean hit decides which win line plays. Presentation only.
    if (game) {
      const isSuper = !!(attacker.move && (attacker.move.level >= 3 || attacker.move.cinematic || attacker.move.cinematicOnHit));
      game.finalBlow = {
        kind: isSuper ? 'super' : hit.flower || (attacker.move && attacker.move.flower) ? 'flower' : 'body',
        moveId: attacker.move ? attacker.move.id : null,
      };
    }
    sfx.hitSound((attacker.move && attacker.move.style) || (hit.style || 'punch'), dmg, attacker);
    if (hit.launch) sfx.launch(attacker);
    game.vfx.hitSpark(hx, hy, dir, power);
    iceHitFx(game, attacker, hx, hy, dir, power, false);
    game.vfx.damageText(hx, hy + 12, dmg, power >= 1.4 ? '#ffd25e' : '#ffffff');
    if (hit.launch) game.vfx.text(defender.x, 104, 'LAUNCH', 30, '#7fe8ff');
    profileEvent(game, attacker, 'hit', {
      x: hx,
      y: hy,
      dir,
      foeX: defender.x,
      dmg: hit.dmg,
      moveId: attacker.move ? attacker.move.id : null,
      heavy: hit.dmg >= 70 || !!hit.knockdown || !!hit.launch,
      knockdown: !!hit.knockdown,
      launch: !!hit.launch,
    });
    mirageOnNormalHit(game, attacker, defender, landed);
    if (counter) {
      profileEvent(game, attacker, 'counter', { x: hx, y: hy, dir });
      game.vfx.text(defender.x, 128, 'COUNTER', 30, '#ffd25e');
      game.vfx.ring(defender.x, 60, '#ffd25e', 54);
      game.vfx.impactFrame('#ffd25e', 0.28);
      game.camera.shake(4, 8);
    }
    // A move may weight its own hit: `shake` scales the camera shake and
    // `flash` adds a screen flash. A pack without them feels as it did before.
    game.camera.shake(2.2 * power * (hit.shake || 1), 6 + power * 3);
    game.camera.hitZoom(power);
    attacker.gainMeter(attacker.move && attacker.move.meter ? attacker.move.meter.hit || 0 : 0);
    if (driveImpact) {
      const c = '#c8ff56';
      game.vfx.paintSplash(hx, hy, dir, { palette: 'impact', power: 1.7 });
      game.vfx.paintSplash(defender.x, Math.max(16, hy - 18), dir, { palette: 'impact', power: 1.1, dur: 34, seed: 91 });
      game.vfx.ring(hx, hy, c, 98);
      game.vfx.ring(hx, hy, '#ffffff', 58);
      game.vfx.ring(defender.x, 18, '#35f08a', 72);
      game.vfx.burst(hx, hy, 30, c);
      game.vfx.speedLines(dir, 14, 64);
      game.vfx.impactFrame('#e9ff9a', 0.32);
      if (landed.launch) game.vfx.text(defender.x, 132, 'WALL SPLAT', 26, c);
      game.camera.shake(12, 20);
      game.camera.hitZoom(1.6);
    } else if (hit.flash) game.vfx.impactFrame('#ffffff', hit.flash);
    else if (hit.dmg >= 70) game.vfx.impactFrame('#ffffff', 0.3);
    // Level 3: the swing only becomes a cinematic if it touches.
    if (attacker.move && attacker.move.cinematicOnHit && defender.health > 0) {
      game.startCinematic(attacker, defender, 3);
    }
  }
  // A parkour bounce (foe vault, flame dive) frees her at once into the air.
  if (attacker.parkourBounced) parkourBounceEnd(attacker, game);
}

// A pack may give a move a `catch` block: { frames, guards, onCatch, excludes,
// freeze, resourceGain, vfx }. While the move is in its catch window it takes
// an incoming physical hit and arms a retaliation move after a short freeze.
function moveIsSuper(m) {
  if (!m) return false;
  const id = m.id ? (m.id.includes('@') ? m.id.slice(0, m.id.indexOf('@')) : m.id) : '';
  return !!m.level || /^SP\d/.test(id) || !!m.cinematic || !!m.cinematicOnHit;
}

function moveIsMulti(m) {
  return !!(m && ((m.hits && m.hits.length > 1) || (m.multi && m.multi.length)));
}

function tryCatchMove(attacker, defender, hit, box, game) {
  if (!defender || defender.state !== 'attack' || !defender.move || !defender.move.catch) return false;
  const c = defender.move.catch;
  const start = c.start === undefined ? defender.move.startup : c.start;
  const frames = c.frames || defender.move.active;
  if (defender.moveFrame < start || defender.moveFrame >= start + frames) return false;
  const guards = c.guards || ['mid', 'high'];
  if (!guards.includes(hit.guard)) return false;
  if (hit.grab || hit.unblockable) return false;
  const ex = c.excludes || ['projectile', 'super'];
  const am = attacker.move;
  if (ex.includes('super') && moveIsSuper(am)) return false;
  if (ex.includes('multi') && moveIsMulti(am)) return false;
  if (ex.includes('grab') && (hit.grab || hit.unblockable)) return false;
  const retId = c.onCatch;
  const ret = retId && defender.char.moves[retId];
  if (!ret) return false;
  const freeze = c.freeze === undefined ? 4 : c.freeze;
  const retStartup = ret.startup || 0;
  // Freeze both fighters. The defender stays in the counter pose during the
  // hold; when the freeze ends, Fighter.update starts the retaliation.
  defender.pendingCatch = retId;
  defender.vx = 0;
  defender.hitstop = Math.max(defender.hitstop, freeze);
  defender.catchGlow = c.outlineFrames || freeze + retStartup + 4;
  defender.catchColor = (c.vfx && c.vfx.outline) || '#ff3b30';
  if (attacker) {
    defender.facing = attacker.x >= defender.x ? 1 : -1;
    attacker.move = null;
    attacker.state = 'hitstun';
    attacker.stateFrame = 0;
    attacker.stun = freeze + retStartup + 10;
    attacker.vx = 0;
    attacker.vy = 0;
    attacker.hitstop = Math.max(attacker.hitstop, freeze);
    attacker.flash = 1;
  }
  const gain = c.resourceGain === undefined ? defender.resourceGain('onCatch') : c.resourceGain;
  defender.gainResource(gain, 'catch');
  const flash = (c.vfx && c.vfx.flash) || '#ffffff';
  const ring = (c.vfx && c.vfx.ring) || '#ffd6a0';
  game.vfx.impactFrame(flash, 0.8);
  game.vfx.ring(defender.x, defender.y + 54, ring, 96);
  game.vfx.ring(defender.x, defender.y + 54, '#ffffff', 54);
  game.camera.shake(6, 12);
  if (c.text) game.vfx.text(defender.x, 130, c.text, 24, ring);
  profileEvent(game, defender, 'catch', { x: defender.x, y: defender.y + 48, dir: defender.facing, box });
  trace.log('CATCH', retId);
  return true;
}

// A familiar is furniture with a health bar: it takes the hit and the
// attacker keeps the meter. No character is named, so any minion pack works.
function hitDoll(attacker, defender, box, hit, game) {
  for (const d of defender.familiars || []) {
    if (d.dead) continue;
    const hb = d.hurtbox();
    if (!hb || !aabb(box, hb)) continue;
    const scale = (TUNE.familiar && TUNE.familiar.damageScale) || 1;
    const dmg = Math.max(1, Math.round(hit.dmg * scale));
    attacker.hitstop = Math.max(attacker.hitstop, hitStopFrames(hit));
    d.takeHit(game, dmg, attacker);
    game.vfx.hitSpark(d.x, d.y, attacker.facing, 0.7);
    game.vfx.damageText(d.x, d.y + 14, dmg, '#9fd0ff');
    game.camera.shake(1, 3);
    return true;
  }
  return false;
}

// The install buff: every connected attack also calls down a homing star.
function launchInstallStar(attacker, game) {
  if (!attacker.installTimer || attacker.installTimer <= 0) return;
  if (attacker.installStarGap > 0) return;
  const theme = attacker.char.theme || {};
  attacker.installStarGap = TUNE.installStarGap;
  game.spawnProjectile(attacker, {
    kind: 'star',
    installStar: true,
    color: theme.glow || '#ffd25e',
    speed: 5.8,
    homing: true,
    homeTurn: 0.2,
    spawnY: 74,
    vy: 1.6,
    w: 16,
    h: 16,
    dmg: TUNE.installStarDamage,
    hitstun: 14,
    blockstun: 9,
    hitstop: 4,
    guard: 'mid',
    life: 100,
    chip: 2,
  });
}

export function wantsBlock(defender, hit, attacker, game) {
  if (!defender.grounded) return false;
  // A grab ignores the guard entirely.
  if (hit.unblockable) return false;
  if (defender.state === 'ko' || defender.state === 'launched' || defender.state === 'knockdown') return false;
  const holdingBlockState = ['idle', 'walk', 'crouch', 'blockstun'].includes(defender.state);
  if (!holdingBlockState) return false;
  if (defender.autoBlock) return true;
  const down = defender.crouchHeld;
  if (hit.guard === 'low' && !down) return false;
  if (hit.guard === 'high' && down) return false;
  return !!defender.blockHeld;
}

// A reflected shot changes hands, speeds up and keeps flying. It is marked so
// one shot cannot bounce back and forth without end.
function turnProjectile(proj, target, game) {
  proj.reflected = true;
  proj.owner = target;
  proj.def = {
    ...proj.def,
    dmg: Math.round((proj.def.dmg || 0) * 1.25),
    color: proj.def.color || '#7fe8ff',
  };
  proj.homing = false;
  proj.superShot = false;
  proj.speed = Math.max(5, Math.abs(proj.speed || 5) * 1.25);
  proj.vx = target.facing * proj.speed;
  proj.vy = 0;
  proj.trail.length = 0;
  proj.lastHit = null;
  proj.x += target.facing * 10;
  game.vfx.ring(proj.x, proj.y, '#7fe8ff', 46);
  game.vfx.burst(proj.x, proj.y, 12, '#ffffff');
  game.vfx.text(target.x, 126, 'REFLECT', 24, '#7fe8ff');
  game.camera.shake(2.5, 6);
  sfx.guard(target);
}

function resolveProjectiles(game) {
  // Nothing lands while a super cinematic owns the screen.
  if (game.cinematic) return;
  for (const proj of game.projectiles) {
    if (proj.dead) continue;
    if (game.p1.state === 'ko' || game.p2.state === 'ko') return;
    proj.update(game);
    // A shot that spent its last bounce on the floor is done.
    if (proj.spent) continue;
    const target = proj.owner === game.p1 ? game.p2 : game.p1;
    if (target.state === 'ko' || target.invulnTimer > 0) continue;
    // Ground-hugging waves pass under a jumping or launched fighter.
    if (proj.def.groundedOnly && (!target.grounded || target.state === 'launched')) continue;
    // A field (ground fire) applies its status on a timer. It never hits,
    // never blocks, never adds to the combo and never causes hit-stop.
    if (proj.def.kind === 'field') {
      const fld = proj.def.field || {};
      const every = Math.max(1, fld.every || 30);
      if (proj.age > 0 && proj.age % every === 0 && proj.age <= proj.life + 1) {
        if (aabb(proj.box(), target.hurtbox())) {
          if (fld.status) addStatus(target, fld.status, game, proj.owner.char.statuses, proj.owner);
          profileEvent(game, proj.owner, 'fieldTick', { x: proj.x, y: proj.y, field: proj.def, target });
        }
      }
      continue;
    }

    // A move with `reflect` swats a shot back. The reach is the move's own
    // hitbox, so the pack decides how wide the window is.
    if (!proj.reflected && !proj.def.solid && proj.def.kind !== 'beam' && proj.def.dmg > 0) {
      const swing =
        target.state === 'attack' && target.move && target.move.reflect ? target.activeHit() : null;
      if (swing && aabb(proj.box(), target.boxToWorld(swing.box))) {
        turnProjectile(proj, target, game);
        continue;
      }
    }
    // A fragile wall shatters when its own caster hits it. The swing counts
    // even after it already touched the foe, so a wall in the same reach still
    // breaks on that swing.
    if (proj.fragile && proj.owner.state === 'attack') {
      const swing = proj.owner.swingHit();
      if (swing && aabb(proj.owner.boxToWorld(swing.box), proj.box())) {
        shatterWall(proj, game);
        continue;
      }
    }
    // A solid shot is furniture: it pushes the foe out of its footprint.
    if (proj.solid && aabb(proj.box(), target.pushbox())) {
      const b = proj.box();
      target.x = target.x < proj.x ? b.x - 17 : b.x + b.w + 17;
      target.clampX();
      target.vx = 0;
    }
    // A solid wall with no damage never trades: it only blocks the approach.
    if (proj.solid && !proj.def.dmg) continue;
    // A shot with no damage is scenery. It never trades and never vanishes on
    // contact; an object like a snowman waits to be struck.
    if (!proj.def.dmg) continue;
    const thb = target.shotHurtbox ? target.shotHurtbox() : target.hurtbox();
    if (!aabb(proj.box(), thb)) {
      // A shot that misses the fighter still breaks a doll or a planted
      // flower in its path.
      const pb = proj.box();
      if (hitPlants(proj.owner, pb, { dmg: proj.def.dmg || 10, stop: proj.def.stop || 'medium' }, game, proj.owner)) {
        if (!proj.pierce && !proj.rehit) proj.dead = true;
        continue;
      }
      const scale = (TUNE.familiar && TUNE.familiar.damageScale) || 1;
      for (const d of target.familiars || []) {
        if (d.dead) continue;
        const hb = d.hurtbox();
        if (!hb || !aabb(pb, hb)) continue;
        d.takeHit(game, Math.max(1, Math.round(proj.def.dmg * scale)), proj.owner);
        game.vfx.burst(proj.x, proj.y, 8, proj.def.color || '#ffffff');
        if (!proj.pierce && !proj.rehit) proj.dead = true;
        break;
      }
      continue;
    }
    // A guard-piercing shot chips a blocker once and then passes through.
    if (proj.guardPierced && proj.guardPierced.has(target.side)) continue;
    // A lingering shot hits on a timer instead of once.
    if (proj.rehit || proj.pierce) {
      if (!proj.lastHit) proj.lastHit = new Map();
      const last = proj.lastHit.get(target.side);
      // A piercing shot hits each fighter once; a field hits on its timer.
      if (last !== undefined && (!proj.rehit || proj.age - last < proj.rehit)) continue;
    }

    // A seated parasol shield blocks shots that come from above only.
    if (seatedShieldBlocks(target, proj)) {
      game.vfx.ring(proj.x, proj.y, '#ffd6e7', 24);
      game.vfx.burst(proj.x, proj.y, 6, '#ffffff');
      sfx.guard(target);
      if (!proj.pierce && !proj.rehit) proj.dead = true;
      continue;
    }
    // A bounced shot deals its bounce damage (data: bounceDmg) when listed.
    const hitBase = proj.bounces > 0 && proj.def.bounceDmg !== undefined ? proj.def.bounceDmg : proj.def.dmg;
    const hit = {
      dmg: Math.max(1, Math.round(hitBase * fieldProjMul(proj, game))),
      hitstun: proj.def.hitstun,
      blockstun: proj.def.blockstun,
      hitstop: proj.def.hitstop,
      guard: proj.def.guard || 'mid',
      push: proj.def.push || 2.4,
      launch: proj.def.launch || null,
      knockdown: !!proj.def.knockdown,
      burn: proj.def.burn || null,
      slow: proj.def.slow || null,
      status: proj.def.status || null,
      unblockable: !!proj.def.unblockable,
      cue: proj.def.cue || null,
      stop: proj.def.stop || 'medium',
      super: proj.superShot,
      chipMul: proj.def.chipMul,
    };
    const blocked = wantsBlock(target, hit, proj.owner, game);
    // A barrier shell eats one projectile hit and breaks.
    if (target.barrier && absorbBarrier(target, hit, proj.owner, game)) {
      if (proj.def.kind !== 'beam' && !proj.def.l3) proj.dead = true;
      continue;
    }
    if (!target.takeHit(hit, proj.owner, blocked)) continue;
    if (proj.owner.noteStanceContact) proj.owner.noteStanceContact(blocked);
    if (!blocked) addStatus(target, hit.status, game, proj.owner.char.statuses, proj.owner);
    // The shot freezes its owner too, so a trade stays fair.
    proj.owner.hitstop = Math.max(proj.owner.hitstop, hitStopFrames(hit));
    proj.owner.connected = true;
    // A shot that connects lets its owner cancel as if the swing had touched.
    // `capTag` marks a gun round from a magazine pack; other packs keep their
    // old behaviour (waves only).
    if ((proj.def.kind === 'wave' || proj.def.capTag) && proj.owner.move) proj.owner.contactFrame = proj.owner.moveFrame;
    // A shot also feeds the install, but an install star never feeds itself.
    if (!proj.def.installStar) launchInstallStar(proj.owner, game);
    const projPower = hit.dmg >= 70 ? 1.5 : hit.dmg >= 40 ? 1 : 0.7;
    // A beam meets the foe along its length, not back at the caster.
    const hitX = proj.def.kind === 'beam' ? target.x - proj.owner.facing * 12 : proj.x;
    if (blocked) {
      sfx.guard(target);
      game.vfx.blockSpark(hitX, proj.y, proj.owner.facing, 1);
      iceHitFx(game, proj.owner, hitX, proj.y, proj.owner.facing, projPower, true);
      proj.owner.gainMeter(4);
      if (proj.owner.resourceDef) proj.owner.gainResource(proj.owner.resourceGain('onAttackBlocked'), 'attackBlocked');
    } else {
      game.registerHit(proj.owner, target, target.lastDamageDealt || hit.dmg);
      sfx.special(proj.def.cue || 'energy', proj.owner);
      game.vfx.hitSpark(hitX, proj.y, proj.owner.facing, 1.2);
      iceHitFx(game, proj.owner, hitX, proj.y, proj.owner.facing, projPower, false);
      proj.owner.gainMeter(6);
      game.camera.shake(2, 6);
    }
    game.vfx.burst(hitX, proj.y, 14, proj.def.color || '#ffffff');
    // A shot may open a named effect when it lands: onHitFx: 'gates'.
    if (!blocked && proj.def.onHitFx && game.vfx && typeof game.vfx[proj.def.onHitFx] === 'function') {
      const fxCol = Array.isArray(proj.def.colors) ? proj.def.colors : proj.def.color || '#e5384f';
      game.vfx[proj.def.onHitFx](target.x, 54, proj.owner.facing, fxCol);
    }
    if (proj.rehit || proj.pierce) proj.lastHit.set(target.side, proj.age);
    // A guard-piercing shot keeps flying after it chips a blocker.
    if (blocked && proj.pierceGuard) {
      if (!proj.guardPierced) proj.guardPierced = new Set();
      proj.guardPierced.add(target.side);
    }
    if (!proj.pierce && !proj.rehit && !(blocked && proj.pierceGuard)) proj.dead = true;
  }
  // A shot with breakShots destroys one enemy projectile it touches.
  for (const a of game.projectiles) {
    if (a.dead || !a.breakShots) continue;
    const ab = a.box();
    for (const b of game.projectiles) {
      if (b === a || b.dead || b.owner === a.owner) continue;
      if (!aabb(ab, b.box())) continue;
      b.dead = true;
      a.breakShots--;
      if (game.vfx) {
        game.vfx.burst(b.x, b.y, 10, a.def.color || '#ffffff');
        game.vfx.ring(b.x, b.y, a.def.color || '#ffffff', 22);
      }
      break;
    }
  }
  game.projectiles = game.projectiles.filter((p) => !p.dead);
}
