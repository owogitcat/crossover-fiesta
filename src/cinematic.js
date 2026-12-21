// Character supers. One class, one timeline per level:
//   1  spirit sign: she floats, a ring of yin-yang orbs forms, then they fly out
//   2  seal brand: she plants a big talisman, the fight resumes, then it blows
//   3  fantasy seal: a swing that starts an air combo, then a first-person finish
// Level 3 plays on its own backdrop. The pack picks it: shrine night or a star field.

import { VIEW, GROUND_LINE, STAGE_W, WALL, TUNE } from './config.js';
import { drawText } from './font.js';
import { clamp, lerp } from './util.js';
import { drawTalisman, drawOrb, RAINBOW } from './vfx.js';
import { SealTrap } from './combat.js';
import { sfx } from './audio.js';
import { ShotPlayer } from './cinematic/player.js';
import { shotFor } from './cinematic/shots.js';
import { refillAmmo, setLunatic } from './ammo.js';

const LEN = { 1: 132, 2: 84, 3: 268 };

function drawStar(g, x, y, r, rot, alpha = 1, color = '#ffd25e') {
  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y);
  g.rotate(rot);
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 ? r * 0.44 : r;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const px = Math.cos(a) * rr;
    const py = Math.sin(a) * rr;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath();
  g.fillStyle = color;
  g.fill();
  g.restore();
}

// A cut gem: four facets, a bright core. Used by packs with theme.cinematic 'gems'.
function drawGem(g, x, y, r, rot, color) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.beginPath();
  g.moveTo(0, -r);
  g.lineTo(r * 0.72, 0);
  g.lineTo(0, r);
  g.lineTo(-r * 0.72, 0);
  g.closePath();
  g.fillStyle = color;
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.8)';
  g.lineWidth = 1;
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.55)';
  g.beginPath();
  g.moveTo(0, -r * 0.7);
  g.lineTo(r * 0.26, -r * 0.08);
  g.lineTo(0, r * 0.16);
  g.closePath();
  g.fill();
  g.restore();
}

// A tall faceted shard of ice, drawn in screen space for the freeze super.
function drawIceSpire(g, x, yBase, w, h, lean, alpha) {
  if (h < 2) return;
  g.save();
  g.globalAlpha = alpha;
  const tipX = x + lean * w;
  const tipY = yBase - h;
      // Body, then the bright core that runs up the middle.
  g.beginPath();
  g.moveTo(x - w / 2, yBase);
  g.lineTo(tipX, tipY);
  g.lineTo(x + w / 2, yBase);
  g.closePath();
  g.fillStyle = 'rgba(126,196,232,0.85)';
  g.fill();
  g.beginPath();
  g.moveTo(x - w * 0.14, yBase);
  g.lineTo(tipX, tipY + h * 0.05);
  g.lineTo(x + w * 0.2, yBase);
  g.closePath();
  g.fillStyle = 'rgba(240,253,255,0.95)';
  g.fill();
  // A darker left facet gives the shard depth.
  g.beginPath();
  g.moveTo(x - w / 2, yBase);
  g.lineTo(tipX, tipY);
  g.lineTo(x - w * 0.14, yBase);
  g.closePath();
  g.fillStyle = 'rgba(34,86,128,0.42)';
  g.fill();
  // A rim light down the left edge sells the glass.
  g.strokeStyle = 'rgba(255,255,255,0.75)';
  g.beginPath();
  g.moveTo(x - w / 2, yBase);
  g.lineTo(tipX, tipY);
  g.stroke();
  g.strokeStyle = 'rgba(235,251,255,0.95)';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(x - w / 2, yBase);
  g.lineTo(tipX, tipY);
  g.lineTo(x + w / 2, yBase);
  g.stroke();
  // A crack runs from the tip down into the body.
  g.strokeStyle = 'rgba(255,255,255,0.55)';
  g.beginPath();
  g.moveTo(tipX, tipY + h * 0.1);
  g.lineTo(x + w * 0.1, yBase - h * 0.52);
  g.lineTo(x - w * 0.06, yBase - h * 0.22);
  g.stroke();
  g.restore();
}

export class Cinematic {
  constructor(game, attacker, defender, level = 3, shotId = null) {
    this.game = game;
    this.a = attacker;
    this.d = defender;
    this.level = level;
    this.frame = 0;
    this.done = false;
    // A data-driven shot owns the scene when the pack names one.
    this.shot = null;
    this.hideHud = false;
    this.hits = 0;
    this.dim = 0;
    this.bars = 0;
    this.titleAlpha = 0;
    this.orbs = [];
    this.marks = [];
    this.sealX = 0;
    this.pov = 0;
    this.blast = 0;
    this.flashPulse = 0;
    // A pack may scale the scripted damage, so a low-damage fighter does not
    // borrow the roster's biggest number on their level 3.
    this.dmgScale = clamp(attacker.char.cinematicScale || 1, 0.5, 1.5);

    const theme = (attacker.char && attacker.char.theme) || {};
    this.theme = {
      backdrop: theme.backdrop || 'shrine',
      motif: theme.motif || 'talisman',
      glow: theme.glow || '#ffd25e',
      cinematic: theme.cinematic || null,
      // A pack may keep a beaten foe on ice for the finish.
      freezeKO: !!theme.freezeKO,
    };
    // A broom pack plays its own level 1: three passes through the foe.
    this.rush = this.theme.cinematic === 'broom';
    // A frost pack seals the foe in ice on its level 3.
    this.freeze = this.theme.cinematic === 'freeze';
    this.spires = [];
    this.snowStarted = false;
    // A gems pack replaces the talismans with five coloured gems.
    this.gems = this.theme.cinematic === 'gems';
    const gemPal = (attacker.char && attacker.char.theme && attacker.char.theme.gems) || RAINBOW;
    this.gemColors = gemPal.slice(0, 5);
    this.superTag = theme.superTag || (this.gems ? 'FIVE ELEMENT SEAL' : 'LEVEL 3 SUPER');
    // A level 3 may script its own dialogue and pose changes.
    const story = theme.l3 || {};
    this.lines = Array.isArray(story.lines) ? story.lines : [];
    this.beats = Array.isArray(story.beats) ? story.beats : [];
    this.sub = null;
    this.animClear = [];
    this.passHits = [];
    this.blastDone = false;
    const mv = (attacker.char && attacker.char.moves) || {};
    // A pack may replace a level with its own idea: an install buff or a beam.
    this.install = !!(mv.SP2 && mv.SP2.install);
    this.spark = !!(mv.SP3 && mv.SP3.beam);
    this.beam = 0;
    this.beamLen = 0;
    this.beamHits = 0;
    const nm = (key, fallback) => (mv[key] && mv[key].name) || fallback;
    this.names = { 1: nm('SP1', 'SPIRIT SIGN'), 2: nm('SP2', 'SEAL BRAND'), 3: nm('SP3', 'FANTASY SEAL') };

    attacker.inputEnabled = false;
    defender.inputEnabled = false;
    attacker.vx = 0;
    attacker.vy = 0;
    defender.vx = 0;
    defender.vy = 0;
    attacker.state = 'cinematic';
    defender.state = 'cinematic';
    attacker.stateFrame = 0;
    defender.stateFrame = 0;
    const castMove = attacker.move;
    attacker.move = null;
    defender.move = null;
    attacker.facing = defender.x >= attacker.x ? 1 : -1;
    defender.facing = -attacker.facing;
    attacker.y = 0;
    defender.y = 0;
    attacker.animOverride = null;
    defender.setAnim('hit', 1);
    defender.invulnTimer = 0;
    defender.stun = 0;
    defender.flash = 0;
    defender.wallBounced = false;

    game.camera.free = true;
    game.camera.yOffset = 0;
    game.camera.x = (attacker.x + defender.x) / 2;
    game.camera.zoom = level === 1 ? 1.9 : level === 2 ? 1.7 : 1.55;
    game.camera.shakeAmp = 0;
    game.camera.shakeTimer = 0;
    game.hud.clearSubtitle();
    game.vfx.impactFrame('#ffffff', level === 3 ? 0.9 : 0.55);

    // A pack picks its level 3 with `cinematicVariant`, and the debug replay
    // can ask for one by id. "classic" keeps the hand-written path.
    if (level === 3) {
      // A move may pick its own shot data (an upgraded level 3), then the pack.
      const variant = shotId || (castMove && castMove.cinematicVariant) || (attacker.char && attacker.char.cinematicVariant) || null;
      const data = shotFor(attacker.char && attacker.char.id, 'SP3', variant);
      if (data) {
        this.shot = new ShotPlayer(game, attacker, defender, data, { sfx });
        this.hideHud = true;
        this.names[3] = data.name;
      }
    }
  }

  update() {
    this.frame++;
    // A shot timeline runs its own clock, poses, camera, hits and lines.
    if (this.shot) {
      this.shot.update(this.frame);
      if (this.frame >= this.shot.frames) this.finish();
      return;
    }
    const f = this.frame;
    // Scripted beats: a new pose, then a line of dialogue.
    for (const b of this.beats) {
      if (f === b.at) {
        this.a.setAnim(b.anim || '5H', b.frame || 0);
        this.animClear.push(f + (b.hold || 26));
      }
    }
    for (const l of this.lines) if (f === l.at) this.sub = { text: l.text, start: f };
    if (this.animClear.length && f >= this.animClear[0]) {
      this.a.animOverride = null;
      this.animClear.shift();
    }
    const end = LEN[this.level];
    this.dim = clamp(this.dim + (f < end - 24 ? 0.07 : -0.05), 0, this.level === 3 ? 0.42 : 0.46);
    this.bars = clamp(this.bars + (f < end - 24 ? 1.4 : -2), 0, 14);
    if (this.level === 1 && this.rush) this.update1Rush();
    else if (this.level === 1) this.update1();
    else if (this.level === 2) {
      if (this.install) this.update2Install();
      else this.update2();
    } else if (this.spark) this.update3Spark();
    else if (this.freeze) this.update3Freeze();
    else if (this.gems) this.update3Gems();
    else this.update3();
    for (const m of this.marks) m.age++;
    if (f >= end) this.finish();
  }

  // ---------------------------------------------------------------- level 1

  update1() {
    const f = this.frame;
    const a = this.a;
    const d = this.d;
    const g = this.game;
    const cam = g.camera;

    a.y = f < 14 ? a.y + 1.9 : Math.min(30, a.y + 0.7);
    a.setAnim('SP1', Math.floor(f * 0.45));
    a.facing = d.x >= a.x ? 1 : -1;
    d.facing = -a.facing;

    // Push in on her face, hold the ring, then pull back for the volley.
    const hold = f < 34 ? 2.35 : f < 60 ? 2.1 : 1.8;
    cam.zoom = lerp(cam.zoom, hold, 0.1);
    cam.x = lerp(cam.x, f < 60 ? a.x - a.facing * 10 : (a.x + d.x) / 2, 0.1);
    const headY = GROUND_LINE - (a.y + 85);
    const viewH = VIEW.h / cam.zoom;
    cam.yOffset = lerp(cam.yOffset, clamp(178 - (headY - 26 + viewH / 2), 0, 135), 0.15);
    cam.pulse = 0;

    if (f === 4) {
      g.vfx.impactFrame(this.theme.glow, 0.6);
      g.camera.shake(3, 8);
    }
    if (f === 10) {
      g.vfx.impactFrame('#ffffff', 0.35);
      g.vfx.ring(a.x, a.y + 54, this.theme.glow, 70);
      for (let i = 0; i < 8; i++) {
        this.orbs.push({
          ang: (i / 8) * Math.PI * 2,
          r: 10,
          x: a.x,
          y: a.y + 54,
          sx: a.x,
          sy: a.y + 54,
          t: -1,
          delay: i * 2,
          hit: false,
        });
      }
    }

    const cx = a.x;
    const cy = a.y + 56;
    for (const o of this.orbs) {
      if (f < 52) {
        o.r = Math.min(46, o.r + 2.2);
        o.ang += 0.05;
        o.x = cx + Math.cos(o.ang) * o.r;
        o.y = cy + Math.sin(o.ang) * o.r * 0.72;
      } else {
        if (o.t < 0) {
          o.t = 0;
          o.sx = o.x;
          o.sy = o.y;
        }
        if (f >= 52 + o.delay) {
          o.t++;
          const k = clamp(o.t / 10, 0, 1);
          o.x = lerp(o.sx, d.x, k);
          o.y = lerp(o.sy, d.y + 58, k) + Math.sin(k * Math.PI) * 12;
          if (k >= 1 && !o.hit) {
            o.hit = true;
            this.hit(d, 17, 0.7);
          }
        }
      }
    }
    if (f === 52) {
      g.vfx.impactFrame('#ffffff', 0.45);
      g.camera.shake(5, 10);
      g.vfx.speedLines(a.facing, 14, 80);
      for (let i = 0; i < 6; i++) g.vfx.ring(a.x, a.y + 55, this.theme.glow, 34 + i * 12);
    }
    if (f > 100) a.y = Math.max(0, a.y - 2.4);
    if (f > 84 && f % 5 === 0) g.vfx.burst(d.x, 40 + Math.random() * 40, 3, this.theme.glow);
  }

  // A broom super: she flies across the foe three times, then finishes with a
  // star burst. It moves her all over the stage, so it reads as a rush super.
  update1Rush() {
    const f = this.frame;
    const a = this.a;
    const d = this.d;
    const g = this.game;
    const cam = g.camera;
    const FACING = a.facing;

    a.y = Math.max(0, a.y - 2);
    a.setAnim('SP1', Math.floor(f * 0.5));
    d.setAnim('hit', 2);
    d.facing = -FACING;

    const t0 = 14;
    const gap = 22;
    const pass = Math.floor((f - t0) / gap);

    if (f < t0) {
      cam.zoom = lerp(cam.zoom, 2.2, 0.12);
      cam.x = lerp(cam.x, a.x, 0.15);
      cam.yOffset = lerp(cam.yOffset, 14, 0.12);
      a.x = lerp(a.x, d.x - FACING * 120, 0.2);
      if (f === 4) {
        g.vfx.impactFrame(this.theme.glow, 0.55);
        g.vfx.ring(a.x, 40, this.theme.glow, 60);
        g.vfx.starBurst(a.x, 50, 20, this.theme.glow);
      }
      return;
    }

    if (pass < 3) {
      const t = ((f - t0) % gap) / gap;
      const side = pass % 2 === 0 ? 1 : -1;
      const from = d.x - FACING * 170 * side;
      const to = d.x + FACING * 170 * side;
      a.x = lerp(from, to, t);
      a.y = 8 + Math.sin(t * Math.PI) * 22;
      a.facing = FACING;
      d.facing = -FACING;
      cam.zoom = lerp(cam.zoom, 1.85, 0.1);
      cam.x = lerp(cam.x, a.x, 0.2);
      cam.yOffset = lerp(cam.yOffset, 10, 0.12);
      // A rainbow streak follows the whole pass, with vivid ghosts behind it.
      g.vfx.rainbowTrail(a.x, a.y + 30, f, 3, 14);
      g.vfx.rainbowArc(a.x, a.y + 30, 22, a.facing, f * 0.4);
      if (f % 2 === 0) {
        g.vfx.afterimage(a, { rainbow: pass * 2 + f * 0.1, alpha: 0.5, fade: 0.08 });
      }
      if (!this.passHits[pass] && Math.abs(a.x - d.x) < 46) {
        this.passHits[pass] = true;
        this.hit(d, 22, 1);
        g.vfx.ring(d.x, 48, this.theme.glow, 40);
        g.vfx.starBurst(d.x, 54, 10, this.theme.glow);
        g.vfx.text(d.x, 120, 'PASS ' + (pass + 1), 22, this.theme.glow);
        d.y = Math.min(40, d.y + 4);
      }
      return;
    }

    // Landing pose, then the star burst that ends the super.
    a.x = lerp(a.x, d.x - FACING * 46, 0.2);
    a.y = Math.max(0, a.y - 2);
    a.facing = FACING;
    cam.zoom = lerp(cam.zoom, f < 108 ? 2.15 : 1.9, 0.1);
    cam.x = lerp(cam.x, (a.x + d.x) / 2, 0.16);
    cam.yOffset = lerp(cam.yOffset, 16, 0.12);
    if (f < 104) g.vfx.rainbowTrail(a.x, a.y + 46, f * 0.7, 2, 16);
    if (f === 96) {
      g.vfx.ring(a.x, 50, this.theme.glow, 50);
      g.vfx.starBurst(a.x, 60, 16, this.theme.glow);
    }
    if (f === 104 && !this.blastDone) {
      this.blastDone = true;
      // The finisher is a short STAR BEAM, not only a burst of sparks.
      this.beam = 1;
      this.beamLen = Math.abs(d.x - a.x) + 150;
      g.vfx.impactFrame('#ffffff', 0.9);
      g.camera.shake(10, 22);
      g.vfx.ring(d.x, 50, this.theme.glow, 120);
      g.vfx.starBurst(d.x, 56, 40, this.theme.glow);
      g.vfx.speedLines(FACING, 18, 70);
      g.vfx.text(d.x, 130, 'STAR BEAM', 34, this.theme.glow);
      this.hit(d, 64, 1.5);
      d.vx = FACING * 6;
      d.vy = 8;
      d.y = Math.max(d.y, 0.1);
    }
    if (this.beam > 0) {
      if (f < 118) this.beam = Math.min(12, this.beam + 2);
      else this.beam = Math.max(0, this.beam - 2);
    }
    if (f > 108) {
      a.y = Math.max(0, a.y - 1.6);
      d.y = Math.max(0, d.y + 1.2);
    }
  }

  // ---------------------------------------------------------------- level 2

  // An install super: she gathers rainbow stars, then fights buffed. Every hit
  // she lands calls down a homing star while the buff lasts.
  update2Install() {
    const f = this.frame;
    const a = this.a;
    const d = this.d;
    const g = this.game;
    const cam = g.camera;

    a.facing = d.x >= a.x ? 1 : -1;
    d.facing = -a.facing;
    a.setAnim('SP2', Math.floor(f * 0.5));
    d.setAnim('hit', 1);

    cam.zoom = lerp(cam.zoom, f < 46 ? 2.3 : 2.0, 0.1);
    cam.x = lerp(cam.x, a.x, 0.14);
    const headY = GROUND_LINE - (a.y + 85);
    const viewH = VIEW.h / cam.zoom;
    cam.yOffset = lerp(cam.yOffset, clamp(178 - (headY - 20 + viewH / 2), 0, 120), 0.14);

    // Rainbow sparks spiral in toward her.
    if (f > 4 && f < 56 && f % 2 === 0) {
      const ang = f * 0.28;
      const r = Math.max(10, 90 - (f - 4) * 1.6);
      g.vfx.rainbowTrail(a.x + Math.cos(ang) * r, a.y + 54 + Math.sin(ang) * r * 0.6, f * 0.8, 2, 4);
    }
    if (f === 8) {
      g.vfx.impactFrame(this.theme.glow, 0.45);
      g.vfx.ring(a.x, a.y + 54, this.theme.glow, 60);
      g.camera.shake(4, 10);
    }
    if (f > 10 && f < 58 && f % 6 === 0) {
      const ang = f * 0.9;
      const r = 34 + Math.sin(f * 0.2) * 8;
      g.vfx.starBurst(a.x + Math.cos(ang) * r, a.y + 50 + Math.sin(ang) * r * 0.7, 3, this.theme.glow);
    }
    if (f === 56) {
      g.vfx.impactFrame('#ffffff', 0.85);
      g.camera.shake(9, 18);
      g.vfx.ring(a.x, a.y + 52, '#ffffff', 90);
      g.vfx.ring(a.x, a.y + 52, this.theme.glow, 130);
      g.vfx.starBurst(a.x, a.y + 60, 40, this.theme.glow);
      for (let i = 0; i < RAINBOW.length; i++) g.vfx.ring(a.x, a.y + 56, RAINBOW[i], 70 + i * 22);
    }
    if (f > 58) a.y = Math.max(0, a.y - 1.4);
  }

  update2() {
    const f = this.frame;
    const a = this.a;
    const d = this.d;
    const g = this.game;
    const cam = g.camera;

    a.facing = d.x >= a.x ? 1 : -1;
    a.setAnim('SP2', Math.floor(f * 0.4));
    if (!this.sealX) {
      // Close to the foe, so the delayed blast is a real threat.
      this.sealX = clamp(lerp(a.x, d.x, 0.7), WALL + 60, STAGE_W - WALL - 60);
    }
    a.x = lerp(a.x, this.sealX - a.facing * 36, 0.2);

    // Creep in on the seal, then hold the charge.
    const zoom = f < 20 ? 2.1 : f < 46 ? 2.35 : 2.0;
    cam.zoom = lerp(cam.zoom, zoom, 0.09);
    cam.x = lerp(cam.x, this.sealX - a.facing * 8, 0.1);
    cam.yOffset = lerp(cam.yOffset, 22, 0.12);

    if (f === 4) g.vfx.impactFrame('#ffd25e', 0.4);
    if (f === 16) {
      g.vfx.impactFrame('#ffd25e', 0.6);
      g.vfx.ring(this.sealX, 0, '#e5452e', 80);
      g.vfx.burst(this.sealX, 8, 24, '#f7f1dd');
      g.camera.shake(6, 14);
    }
    if (f === 22) g.vfx.text(this.sealX, 62, this.theme.motif === 'star' ? 'STAR SET' : 'SEAL PLACED', 46, '#ffd25e');
    if (f > 22 && f < 62 && f % 4 === 0) {
      g.vfx.burst(this.sealX, 8 + Math.random() * 20, 2, '#ffd25e');
    }
    if (f > 30 && f % 9 === 0) g.vfx.ring(this.sealX, 4, '#e5452e', 46);
    if (f > 30 && f % 3 === 0) g.vfx.ring(this.sealX, 12, 'rgba(255,210,94,0.7)', 30);
  }

  // ---------------------------------------------------------------- level 3

  // Master Spark: she winds up, then fires one huge rainbow beam across the
  // stage. The beam ticks damage while it holds, then blows the foe away.
  update3Spark() {
    const f = this.frame;
    const a = this.a;
    const d = this.d;
    const g = this.game;
    const cam = g.camera;
    const DIR = a.facing;
    const tipX = a.x + DIR * 22;
    const tipY = a.y + 52;

    a.setAnim('SP3', Math.floor(f * 0.4));
    d.setAnim('hit', 2);
    d.facing = -DIR;

    if (f < 64) {
      // Wind up: stand at beam range and gather the spark at the broom.
      a.x = lerp(a.x, d.x - DIR * 110, 0.2);
      cam.zoom = lerp(cam.zoom, f < 30 ? 2.3 : 2.6, 0.1);
      cam.x = lerp(cam.x, tipX, 0.14);
      const headY = GROUND_LINE - (a.y + 85);
      const viewH = VIEW.h / cam.zoom;
      cam.yOffset = lerp(cam.yOffset, clamp(170 - (headY - 20 + viewH / 2), 0, 130), 0.14);
      if (f === 4) {
        g.vfx.impactFrame(this.theme.glow, 0.4);
        g.vfx.ring(a.x, a.y + 40, this.theme.glow, 60);
      }
      if (f > 8) {
        const ang = f * 0.35;
        const r = Math.max(6, 54 - (f - 8) * 0.75);
        for (let i = 0; i < 3; i++) {
          const aa = ang + (i / 3) * Math.PI * 2;
          g.vfx.rainbowTrail(tipX + Math.cos(aa) * r, tipY + Math.sin(aa) * r * 0.7, f + i, 2, 3);
        }
      }
      if (f > 40 && f % 4 === 0) g.vfx.starBurst(tipX, tipY, 4, this.theme.glow);
      if (f === 56) {
        g.vfx.ring(tipX, tipY, '#ffffff', 40);
        g.camera.shake(4, 8);
      }
      return;
    }

    if (f === 64) {
      this.beam = 1;
      g.vfx.impactFrame('#ffffff', 1);
      g.camera.shake(12, 26);
      g.vfx.speedLines(DIR, 24, 70);
      sfx.special('expH', a);
    }
    if (this.beam > 0 && this.beam < 14) this.beam++;
    cam.zoom = lerp(cam.zoom, 1.75, 0.08);
    cam.x = lerp(cam.x, a.x + DIR * 90, 0.12);
    cam.yOffset = lerp(cam.yOffset, 32, 0.1);

    // She braces against the beam. The foe stays inside it.
    a.x = lerp(a.x, d.x - DIR * 120, 0.08);
    d.vx = 0;
    d.y = Math.min(46, d.y + (f < 90 ? 1.2 : 0));
    d.x = lerp(d.x, a.x + DIR * 110, 0.15);
    d.clampX();

    if (f >= 74 && f <= 194 && f % 10 === 0) {
      this.beamHits++;
      this.hit(d, 20, 1.3);
      g.vfx.starBurst(d.x, 56, 8, this.theme.glow);
      g.vfx.ring(d.x, 54, RAINBOW[this.beamHits % RAINBOW.length], 40);
      d.flash = 1;
    }
    if (f > 70 && f <= 194 && f % 3 === 0) {
      g.vfx.rainbowTrail(
        tipX + DIR * (30 + Math.random() * 260),
        tipY + (Math.random() - 0.5) * 60,
        f,
        2,
        6
      );
    }

    if (f === 194) {
      this.blast = 1;
      g.vfx.impactFrame('#ffffff', 0.95);
      g.camera.shake(14, 30);
      g.vfx.ring(d.x, 54, '#ffffff', 140);
      g.vfx.starBurst(d.x, 56, 40, this.theme.glow);
      this.hit(d, 70, 1.8);
      d.vx = DIR * 7;
      d.vy = 8;
      d.y = Math.max(d.y, 0.1);
      g.vfx.text(d.x, 130, 'RAINBOW SPARK', 42, this.theme.glow);
      g.vfx.speedLines(DIR, 20, 70);
    }
    if (f > 194) {
      this.beam = Math.max(0, this.beam - 3);
      this.blast += 2;
      a.y = Math.max(0, a.y - 1.2);
      d.x += d.vx * 0.25;
      d.y = Math.max(0, d.y - 0.4);
    }
  }

  // A gems finisher: she never leaves the ground. Five gems circle her, fly to
  // the foe, fire one by one, then converge into a single prism of light.
  update3Gems() {
    const f = this.frame;
    const a = this.a;
    const d = this.d;
    const g = this.game;
    const cam = g.camera;
    const colors = this.gemColors;

    if (f === 1) {
      this.marks = colors.map((c, i) => {
        const ang = -Math.PI * 0.9 + (i / Math.max(1, colors.length - 1)) * Math.PI * 1.8;
        return {
          x: a.x + Math.cos(ang) * 46,
          y: 52 + Math.sin(ang) * 22,
          rot: ang,
          age: 0,
          color: c,
          beamAge: 99,
        };
      });
    }

    // A: she raises a hand and the stage darkens.
    if (f < 20) {
      a.setAnim('5H', Math.min(6, f >> 1));
      a.x = lerp(a.x, d.x - a.facing * 62, 0.3);
      cam.zoom = lerp(cam.zoom, 1.85, 0.12);
      cam.x = lerp(cam.x, (a.x + d.x) / 2, 0.14);
      if (f === 6) {
        g.vfx.impactFrame('#ffffff', 0.8);
        g.camera.shake(6, 12);
        g.vfx.ring(a.x, 56, this.theme.glow, 62);
        g.vfx.text(a.x, 128, this.names[3], 30, this.theme.glow);
      }
      return;
    }

    // B: the ring turns around her. C: the gems take positions around the foe.
    for (const m of this.marks) {
      if (m.beamAge < 90) m.beamAge++;
      if (f < 54) {
        const ang = m.rot + f * 0.055;
        m.x = lerp(m.x, a.x + Math.cos(ang) * 50, 0.18);
        m.y = lerp(m.y, 54 + Math.sin(ang) * 26, 0.18);
      } else {
        const i = this.marks.indexOf(m);
        const ang = -Math.PI * 0.72 + (i / Math.max(1, this.marks.length - 1)) * Math.PI * 1.44;
        const tx = d.x + Math.cos(ang) * 46;
        const ty = d.y + 52 + Math.sin(ang) * 34;
        m.x = lerp(m.x, tx, 0.17);
        m.y = lerp(m.y, ty, 0.17);
      }
    }

    if (f < 54) {
      cam.zoom = lerp(cam.zoom, 2.05, 0.08);
      cam.x = lerp(cam.x, a.x, 0.1);
      cam.yOffset = lerp(cam.yOffset, 40, 0.1);
      if (f % 8 === 0) g.vfx.ring(a.x, 54, this.theme.glow, 72);
    }

    // D: one gem fires at a time, in queue order.
    if (f >= 80 && f < 190) {
      const idx = clamp(Math.floor((f - 80) / 20), 0, this.marks.length - 1);
      const m = this.marks[idx];
      if (m && m.beamAge === 99) {
        m.beamAge = 0;
        this.hit(d, 26, 1.15);
        d.setAnim('hit', 2);
        g.vfx.ring(m.x, m.y, m.color, 44);
        g.vfx.starBurst(d.x, d.y + 50, 6, m.color);
        g.camera.shake(5, 9);
      }
      if (f % 4 === 0 && m) g.vfx.starBurst(m.x, m.y, 2, m.color);
      cam.zoom = lerp(cam.zoom, 2.0, 0.08);
      cam.x = lerp(cam.x, (a.x + d.x) / 2, 0.12);
      cam.yOffset = lerp(cam.yOffset, 52, 0.1);
    }

    // E: the gems pull together above the foe.
    if (f >= 190 && f < 216) {
      const k = clamp((f - 190) / 26, 0, 1);
      for (const m of this.marks) {
        m.x = lerp(m.x, d.x, 0.1 + k * 0.26);
        m.y = lerp(m.y, d.y + 58, 0.1 + k * 0.26);
      }
      cam.zoom = lerp(cam.zoom, 2.3, 0.08);
      cam.x = lerp(cam.x, d.x, 0.14);
      if (f % 4 === 0) g.vfx.ring(d.x, d.y + 56, '#ffffff', 30 + 90 * k);
      if (f === 210) g.vfx.impactFrame(this.theme.glow, 0.5);
    }

    // F: one prism falls. Every color at once.
    if (f === 216) {
      this.blast = 1;
      g.vfx.impactFrame('#ffffff', 1);
      g.camera.shake(15, 34);
      for (const m of this.marks) {
        g.vfx.burst(m.x, m.y, 18, m.color);
        g.vfx.ring(m.x, m.y, '#ffffff', 60);
      }
      g.vfx.speedLines(a.facing, 26, 90);
      g.vfx.burst(d.x, d.y + 56, 60, this.theme.glow);
      for (let i = 0; i < 4; i++) g.vfx.ring(d.x, 30 + i * 26, this.theme.glow, 130 - i * 24);
      d.flash = 1;
      d.setAnim('launch', 2);
      this.hit(d, 150, 2);
      sfx.special('expH', d);
      d.vx = a.facing * 8;
      d.vy = 7.5;
      d.y = Math.max(d.y, 0.1);
      d.wallBounced = false;
      g.vfx.text(d.x, 140, this.names[3], 48, '#ffffff');
    }

    if (f > 216) {
      this.blast += 4;
      cam.zoom = lerp(cam.zoom, 1.6, 0.06);
      cam.x = lerp(cam.x, (a.x + d.x) / 2, 0.12);
      cam.yOffset = lerp(cam.yOffset, 0, 0.08);
      a.y = Math.max(0, a.y - 1.2);
      d.x += d.vx * 0.3;
      d.y = Math.max(0, d.y - 0.5);
    }
  }

  update3() {
    const f = this.frame;
    const a = this.a;
    const d = this.d;
    const g = this.game;
    const cam = g.camera;

    // The swing that started it.
    if (f < 14) {
      a.setAnim('SP3', Math.floor(f * 0.35));
      a.x = lerp(a.x, d.x - a.facing * 54, 0.4);
      cam.zoom = lerp(cam.zoom, 1.8, 0.14);
      cam.x = lerp(cam.x, (a.x + d.x) / 2, 0.14);
      if (f === 8) {
        g.vfx.impactFrame('#ffffff', 0.85);
        g.camera.shake(8, 16);
        g.vfx.hitSpark(d.x, 62, a.facing, 2);
      }
      return;
    }

    // Both rise together. She follows, so the pair stays framed.
    a.y = Math.min(46, a.y + (f < 40 ? 2.6 : 0.7));
    d.y = Math.min(58, d.y + (f < 40 ? 3 : 0.6));
    a.x = lerp(a.x, d.x - a.facing * 42, 0.16);

    if (f < 152) {
      cam.zoom = lerp(cam.zoom, 1.95, 0.1);
      cam.x = lerp(cam.x, (a.x + d.x) / 2, 0.14);
      cam.yOffset = lerp(cam.yOffset, clamp((a.y + d.y) * 0.55 + 20, 0, 95), 0.1);
    }

    // Mid-air chain. Every hit leaves a talisman behind.
    if (f >= 24 && this.hits < 12 && f >= 24 + this.hits * 10) {
      this.airHit();
    }

    if (f >= 152 && f < 182) {
      a.setAnim('BURST', Math.floor((f - 152) * 0.5));
      a.y = Math.min(76, a.y + 1.7);
      cam.zoom = lerp(cam.zoom, 2.3, 0.1);
      cam.x = lerp(cam.x, a.x, 0.16);
      cam.yOffset = lerp(cam.yOffset, 60, 0.1);
      if (f === 152) {
        g.vfx.ring(a.x, a.y + 40, this.theme.glow, 80);
        g.vfx.speedLines(a.facing, 18, 80);
        g.vfx.impactFrame(this.theme.glow, 0.4);
      }
    }

    // First person: the camera sits in the victim's eyes.
    if (f >= 182 && f < 216) {
      this.pov = clamp(this.pov + 0.05, 0, 1);
      a.setAnim('idle', 0);
      a.y = Math.min(80, a.y + 0.7);
      d.y = Math.max(20, d.y - 0.4);
      cam.zoom = lerp(cam.zoom, 5.2, 0.1);
      // Her head sits 20 px behind the feet, so aim the camera at the head.
      cam.x = lerp(cam.x, a.x - a.facing * 20, 0.3);
      const headY = GROUND_LINE - (a.y + 85);
      cam.yOffset = lerp(cam.yOffset, clamp(168 - headY, 0, 150), 0.2);
      if (f === 182) g.vfx.impactFrame('#ffffff', 0.6);
    }

    // Every talisman goes off at once.
    if (f === 216) {
      this.blast = 1;
      g.vfx.impactFrame('#ffd25e', 1);
      g.camera.shake(13, 34);
      for (const m of this.marks) {
        g.vfx.burst(m.x, m.y, 12, m.color || '#ffd25e');
        g.vfx.ring(m.x, m.y, '#ffffff', 40);
      }
      g.vfx.speedLines(a.facing, 24, 80);
      d.flash = 1;
      d.setAnim('launch', 2);
      const blast = Math.max(1, Math.round(168 * this.dmgScale));
      d.health = Math.max(0, d.health - blast);
      g.registerHit(a, d, blast);
      sfx.special('expH', a);
      d.vx = a.facing * 9;
      d.vy = 7;
      d.y = Math.max(d.y, 0.1);
      d.wallBounced = false;
      g.vfx.text(
        d.x,
        130,
        this.gems ? this.names[3] : this.theme.motif === 'star' ? 'STAR BURST' : 'SEAL BLAST',
        46,
        '#ffd25e'
      );
    }

    if (f >= 216) {
      this.blast += 4;
      cam.zoom = lerp(cam.zoom, 1.55, 0.07);
      cam.x = lerp(cam.x, (a.x + d.x) / 2, 0.14);
      cam.yOffset = lerp(cam.yOffset, 20, 0.1);
      this.pov = Math.max(0, this.pov - 0.08);
      a.y = Math.max(0, a.y - 1.5);
      d.x += d.vx * 0.5;
      d.y = Math.max(0, d.y - 0.4);
    }
  }

  // ---------------------------------------------------------------- level 3, ice

  // Perfect Freeze: a cut-in, a spin, a ring of ice that closes on the foe,
  // a freeze frame, then the shell breaks. 268 frames, same damage as the
  // shared level 3 (twelve small hits and one big blast).
  update3Freeze() {
    const f = this.frame;
    const a = this.a;
    const d = this.d;
    const g = this.game;
    const cam = g.camera;
    const glow = this.theme.glow;

    // 1-12: hard cut to her face, speed lines behind her.
    if (f <= 12) {
      a.setAnim('SP3', Math.min(9, Math.floor(f * 0.7)));
      a.x = lerp(a.x, d.x - a.facing * 52, 0.35);
      cam.zoom = lerp(cam.zoom, 3.4, 0.22);
      const headY = GROUND_LINE - (a.y + 86);
      cam.x = lerp(cam.x, a.x - a.facing * 4, 0.3);
      cam.yOffset = lerp(cam.yOffset, clamp(176 - headY, 0, 150), 0.3);
      if (f === 2) g.vfx.speedLines(a.facing, 18, 90);
      if (f === 6) {
        g.vfx.impactFrame(glow, 0.45);
        g.camera.shake(4, 8);
        g.vfx.frostSpark(a.x + a.facing * 18, a.y + 60, glow);
      }
      return;
    }

    // 13-46: the slow beat. She holds the pose and the frame goes cold.
    if (f < 46) {
      a.setAnim('SP3', 9, 0);
      cam.zoom = lerp(cam.zoom, 2.45, 0.06);
      cam.x = lerp(cam.x, (a.x + d.x) / 2, 0.1);
      cam.yOffset = lerp(cam.yOffset, 30, 0.08);
      if (f % 7 === 0) g.vfx.frostSpark(a.x + a.facing * 22, a.y + 56, glow);
      return;
    }

    // 46-100: one spin. Ice ribbons and shards circle her while shards rise.
    if (f < 100) {
      a.setAnim('214S', Math.floor((f - 46) * 0.55));
      if (f % 3 === 0) g.vfx.spinRibbon(a.x, a.y + 52, 34 + ((f / 3) % 4) * 6, a.facing, glow, 18);
      if (f % 2 === 0) g.vfx.iceShard(a.x, a.y + 50, a.facing, 2, glow, 0.9);
      cam.zoom = lerp(cam.zoom, 2.0, 0.06);
      cam.x = lerp(cam.x, (a.x + d.x) / 2, 0.12);
      cam.yOffset = lerp(cam.yOffset, 24, 0.08);
      if (f % 3 === 0 && this.spires.length < 8) {
        const ang = this.spires.length * 0.8;
        const sx = d.x + Math.cos(ang) * 60;
        this.spires.push({
          x: sx,
          y: Math.max(0, Math.sin(ang) * 10),
          h: 4,
          hMax: 74 + ((this.spires.length * 37) % 54),
          w: 20 + (this.spires.length % 3) * 7,
          lean: Math.cos(ang) * 0.35,
        });
        g.vfx.iceSplash(sx, 8, 1, 0.6, glow);
      }
      return;
    }

    // 100-132: the crystals close and crack. The foe freezes in place.
    if (f < 132) {
      for (const s of this.spires) s.h = Math.min(s.hMax, s.h + 3.4);
      if (f === 104) {
        g.camera.shake(6, 12);
        g.vfx.impactFrame('#eaffff', 0.35);
      }
      if (f % 4 === 0) {
        g.vfx.iceSplash(d.x + (Math.random() * 40 - 20), 20 + Math.random() * 40, a.facing, 0.7, glow);
      }
      if (f === 112) {
        // The fighter's own frost draw supplies the ice block from here on.
        d.state = 'frozen';
        d.stateFrame = 0;
        d.setAnim('hit', 0);
        g.vfx.impactFrame('#ffffff', 0.85);
        g.camera.shake(9, 18);
        sfx.special('freezeCrack', a);
      }
      cam.zoom = lerp(cam.zoom, 2.6, 0.09);
      cam.x = lerp(cam.x, d.x, 0.16);
      cam.yOffset = lerp(cam.yOffset, 40, 0.12);
      return;
    }

    // 132-150: freeze frame. Nothing moves but the frost.
    if (f < 150) {
      if (f % 5 === 0) g.vfx.frostSpark(d.x, 20, glow);
      cam.zoom = lerp(cam.zoom, 2.95, 0.07);
      cam.x = lerp(cam.x, d.x, 0.14);
      cam.yOffset = lerp(cam.yOffset, 46, 0.1);
      return;
    }

    // 150-200: hold on the frozen foe.
    if (f < 200) {
      if (f === 150 && !this.snowStarted) {
        this.snowStarted = true;
        g.vfx.snowfall(720, '#ffffff');
      }
      if (f % 6 === 0) g.vfx.frostSpark(d.x, 30, '#ffffff');
      cam.zoom = lerp(cam.zoom, 2.15, 0.04);
      cam.x = lerp(cam.x, d.x, 0.08);
      return;
    }

    // 200-232: twelve cracks, twelve small hits.
    if (f < 232) {
      if ((f - 200) % 3 === 0 && this.hits < 12) this.iceHit();
      cam.zoom = lerp(cam.zoom, 2.4, 0.08);
      cam.x = lerp(cam.x, d.x, 0.1);
      return;
    }

    // 232: the shell breaks and the big hit lands.
    if (f === 232) {
      for (const s of this.spires) {
        g.vfx.iceShard(s.x, Math.max(6, s.h * 0.7), 1, 6, glow, 1.4);
        g.vfx.iceShard(s.x, Math.max(6, s.h * 0.4), -1, 4, '#ffffff', 1.1);
        s.h = 0;
      }
      g.vfx.iceSplash(d.x, 50, a.facing, 2.2, glow);
      g.vfx.impactFrame('#ffffff', 1);
      g.camera.shake(14, 30);
      g.vfx.speedLines(a.facing, 24, 80);
      d.flash = 1;
      d.state = 'cinematic';
      d.setAnim('launch', 2);
      const blast = Math.max(1, Math.round(168 * this.dmgScale));
      d.health = Math.max(0, d.health - blast);
      g.registerHit(a, d, blast);
      sfx.special('iceSlam', a);
      d.vx = a.facing * 8;
      d.vy = 7;
      d.y = Math.max(d.y, 0.1);
      d.wallBounced = false;
      g.vfx.text(d.x, 130, this.names[3], 46, glow);
    }

    if (f > 232) {
      cam.zoom = lerp(cam.zoom, 1.55, 0.07);
      cam.x = lerp(cam.x, (a.x + d.x) / 2, 0.12);
      cam.yOffset = lerp(cam.yOffset, 16, 0.1);
      a.y = Math.max(0, a.y - 1.4);
      d.x += d.vx * 0.4;
    }
  }

  // One crack in the ice: a small hit and a burst of shards.
  iceHit() {
    const g = this.game;
    const a = this.a;
    const d = this.d;
    const t = this.hits++;
    const tick = Math.max(1, Math.round(16 * this.dmgScale));
    d.flash = 1;
    d.health = Math.max(0, d.health - tick);
    g.registerHit(a, d, tick);
    d.setAnim('hit', 1);
    sfx.hitSound('super1', tick, a);
    const hx = d.x + Math.cos(t * 2.1) * 26;
    const hy = 26 + (t % 4) * 16;
    g.vfx.iceSplash(hx, hy, a.facing, 0.9, this.theme.glow);
    g.vfx.iceShard(hx, hy, a.facing, 4, this.theme.glow, 1.1);
    g.camera.shake(2.5, 6);
  }

  // The ring of shards behind the fighters, drawn in world space.
  drawSpiresBack(g) {
    if (!this.spires.length) return;
    const fade = this.frame > 232 ? clamp(1 - (this.frame - 232) / 26, 0, 1) : 1;
    if (fade <= 0) return;
    for (const s of this.spires) {
      drawIceSpire(g, s.x, GROUND_LINE - s.y, s.w, s.h, s.lean, fade * 0.85);
    }
  }

  airHit() {
    const g = this.game;
    const a = this.a;
    const d = this.d;
    const t = this.hits;
    this.hits++;
    const styles = ['5L', '5M', '5H'];
    a.setAnim(styles[t % 3], 2 + (t % 4));
    const hx = d.x - a.facing * 8 + (t % 2 ? -12 : 10);
    const hy = d.y + 42 + (t % 3) * 18;
    this.marks.push({
      x: hx,
      y: hy,
      age: 0,
      rot: (Math.random() - 0.5) * 0.9,
      color: this.gems ? this.gemColors[t % this.gemColors.length] : null,
    });
    d.flash = 1;
    d.setAnim('hit', 2);
    d.x += a.facing * 2.5;
    const tick = Math.max(1, Math.round(16 * this.dmgScale));
    d.health = Math.max(0, d.health - tick);
    g.registerHit(a, d, tick);
    sfx.hitSound('punch', 16, a);
    g.vfx.hitSpark(hx, hy, a.facing, 1.3);
    g.vfx.slash(hx, hy, a.facing, 1.4);
    g.camera.shake(4, 7);
    const trail = a.char.theme && a.char.theme.trail;
    g.vfx.afterimage(a, trail ? { rainbow: t * 0.9, alpha: 0.55, fade: 0.06 } : {});
    a.y = Math.min(60, a.y + 2);
    d.y = Math.min(74, d.y + 2);
  }

  hit(target, dmg, power) {
    const g = this.game;
    dmg = Math.max(1, Math.round(dmg * this.dmgScale));
    target.health = Math.max(0, target.health - dmg);
    target.flash = 1;
    target.setAnim('hit', 2);
    g.registerHit(this.a, target, dmg);
    sfx.hitSound('super1', dmg, this.a);
    g.vfx.hitSpark(target.x + (Math.random() * 16 - 8), 60 + Math.random() * 26, this.a.facing, power);
    g.camera.shake(3 * power, 8);
  }

  // ---------------------------------------------------------------- end

  finish() {
    if (this.done) return;
    this.done = true;
    const g = this.game;
    const a = this.a;
    const d = this.d;

    g.cinematic = null;
    // The cut's opening touch may have left hit-stop on either fighter. The
    // cutscene has already played that freeze, so nobody holds it after.
    a.hitstop = 0;
    d.hitstop = 0;
    g.camera.free = false;
    g.camera.zoom = 1.1;
    g.camera.x = (a.x + d.x) / 2;
    g.camera.yOffset = 0;
    a.inputEnabled = true;
    d.inputEnabled = true;
    a.animOverride = null;
    a.state = 'idle';
    a.stateFrame = 0;
    a.move = null;
    a.y = 0;
    a.vy = 0;
    a.x = clamp(a.x, WALL + 30, STAGE_W - WALL - 30);
    d.animOverride = null;
    d.flash = 0;
    // The victim must act again when the cut ends, whatever the level. Levels 1
    // and 3 override this with a launch below.
    d.state = d.grounded ? 'idle' : 'air';
    d.stateFrame = 0;
    d.move = null;
    // End of any cinematic: the mannequin stage and frozen-block tint stop.
    a.cinematicMannequin = false;
    d.cinematicMannequin = false;
    d.freezeTint = null;

    if (this.level === 1) {
      d.state = 'launched';
      d.stateFrame = 0;
      d.stun = 34;
      d.vy = 9;
      d.vx = a.facing * 4.5;
      d.y = Math.max(d.y, 0.1);
      d.wallBounced = false;
    } else if (this.level === 2) {
      if (this.install) {
        a.installTimer = TUNE.installFrames;
        a.installStarGap = 0;
        g.vfx.starBurst(a.x, 60, 34, this.theme.glow);
        g.setBanner(this.names[2], 'STARS FOLLOW EVERY HIT', 48, '#23282c', 2);
      } else {
        g.traps.push(new SealTrap(a, this.sealX, 110, { dmg: 210, motif: this.theme.motif }));
        g.setBanner(this.names[2], 'WATCH YOUR STEP', 48, '#23282c', 2);
      }
    } else if (this.shot) {
      // The data owns its ending: the foe stays down, the attacker stands.
      const end = this.shot.endState();
      a.x = end.attacker.x;
      a.y = end.attacker.y;
      a.vy = 0;
      a.facing = end.attacker.facing;
      a.state = end.attacker.state;
      d.x = end.defender.x;
      d.y = end.defender.y;
      d.facing = end.defender.facing;
      d.state = end.defender.state;
      d.stateFrame = 0;
      d.stun = end.defender.stun;
      d.animOverride = null;
      d.flash = 0;
      // Freeze immunity window from the data: the foe cannot be re-frozen now.
      if (end.defender.freezeImmune) {
        d.freezeImmune = Math.max(d.freezeImmune || 0, end.defender.freezeImmune);
      }
      // A finisher shot may refill the attacker's magazine at the end.
      if (this.shot.data && this.shot.data.refillAmmo && a.ammo) {
        refillAmmo(a, 'max');
        setLunatic(a, 0);
      }
      g.setBanner(this.names[3], this.superTag, 46, '#23282c', 2);
    } else {
      d.state = 'launched';
      d.stateFrame = 0;
      d.stun = 40;
      d.vy = 9;
      d.vx = a.facing * 8;
      d.y = Math.max(d.y, 0.1);
      d.wallBounced = false;
      g.setBanner(this.names[3], this.superTag, 46, '#23282c', 2);
    }

    // The calm after the freeze: snow keeps falling across the stage.
    if (this.freeze) this.game.vfx.snowfall(720, '#ffffff');

    // A pack with a freeze finish leaves the loser inside the ice block.
    if (d.health <= 0 && this.theme.freezeKO) {
      d.frozenKO = true;
      g.vfx.burst(d.x, 60, 24, this.theme.glow);
      g.vfx.ring(d.x, 56, this.theme.glow, 90);
    }
    if (d.health <= 0) d.knockOut(a);
    g.vfx.impactFrame('#ffffff', 0.7);
  }

  // ---------------------------------------------------------------- backdrop

  // A frozen lake under a pale moon: the level 3 room for a frost pack.
  drawFrostBackdrop(g) {
    const cam = this.game.camera;
    const x0 = Math.round(cam.x - 380);
    const w = 760;
    const sky = g.createLinearGradient(0, -90, 0, GROUND_LINE);
    sky.addColorStop(0, '#06131f');
    sky.addColorStop(0.5, '#123a52');
    sky.addColorStop(0.85, '#2f6c88');
    sky.addColorStop(1, '#0b1e2b');
    g.fillStyle = sky;
    g.fillRect(x0, -120, w, GROUND_LINE + 130);

    // Moon and its halo.
    g.fillStyle = 'rgba(214,246,255,0.16)';
    g.beginPath();
    g.arc(cam.x + 70, 40, 74, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(235,251,255,0.95)';
    g.beginPath();
    g.arc(cam.x + 70, 40, 40, 0, Math.PI * 2);
    g.fill();

    // Ice spires, tallest in the middle.
    for (let i = 0; i < 7; i++) {
      const bx = x0 + 60 + i * 104;
      const h = 40 + ((i * 53) % 90);
      g.fillStyle = 'rgba(191,239,255,0.28)';
      g.beginPath();
      g.moveTo(bx - 20, GROUND_LINE);
      g.lineTo(bx, GROUND_LINE - h);
      g.lineTo(bx + 20, GROUND_LINE);
      g.closePath();
      g.fill();
      g.strokeStyle = 'rgba(235,251,255,0.35)';
      g.lineWidth = 1;
      g.stroke();
    }

    // Snow, drifting slowly.
    g.fillStyle = 'rgba(235,251,255,0.75)';
    for (let i = 0; i < 46; i++) {
      const sx = x0 + ((i * 137 + this.frame * 0.5) % w);
      const sy = ((i * 71 + this.frame * 0.7) % (GROUND_LINE + 20)) - 10;
      g.fillRect(Math.round(sx), Math.round(sy), 2, 2);
    }
    // Frozen floor sheen.
    const floor = g.createLinearGradient(0, GROUND_LINE - 14, 0, GROUND_LINE + 6);
    floor.addColorStop(0, 'rgba(214,246,255,0.22)');
    floor.addColorStop(1, 'rgba(10,30,44,0)');
    g.fillStyle = floor;
    g.fillRect(x0, GROUND_LINE - 14, w, 22);
  }

  // Level 3 plays in front of its own shrine at night, not the stage.
  drawBackdrop(g) {
    if (this.level !== 3) return;
    if (this.shot) return this.shot.drawBackdrop(g);
    if (this.theme.backdrop === 'stars') {
      this.drawStarBackdrop(g);
      return;
    }
    if (this.theme.backdrop === 'frost') {
      this.drawFrostBackdrop(g);
      this.drawSpiresBack(g);
      return;
    }
    if (this.theme.backdrop === 'violet') {
      this.drawVioletBackdrop(g);
      return;
    }
    if (this.theme.backdrop === 'dolls') {
      this.drawDollBackdrop(g);
      return;
    }
    const cam = this.game.camera;
    const x0 = Math.round(cam.x - 360);
    const w = 720;

    const sky = g.createLinearGradient(0, -80, 0, GROUND_LINE);
    sky.addColorStop(0, '#12040f');
    sky.addColorStop(0.45, '#3a0c22');
    sky.addColorStop(0.8, '#6a1430');
    sky.addColorStop(1, '#1a0610');
    g.fillStyle = sky;
    g.fillRect(x0, -120, w, GROUND_LINE + 130);

    // Moon.
    g.fillStyle = 'rgba(255,228,196,0.95)';
    g.beginPath();
    g.arc(cam.x + 84, 26, 38, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(150,40,60,0.22)';
    for (const [dx, dy, r] of [[-10, -6, 7], [8, 5, 5], [2, -14, 4]]) {
      g.beginPath();
      g.arc(cam.x + 84 + dx, 26 + dy, r, 0, Math.PI * 2);
      g.fill();
    }

    // Distant shrine gate.
    const drawTorii = (tx, s, alpha) => {
      g.globalAlpha = alpha;
      g.fillStyle = '#210610';
      const pw = 7 * s;
      const h = 96 * s;
      g.fillRect(tx - 44 * s, GROUND_LINE - h, pw, h);
      g.fillRect(tx + 37 * s, GROUND_LINE - h, pw, h);
      g.fillRect(tx - 58 * s, GROUND_LINE - h, 116 * s, 7 * s);
      g.fillRect(tx - 66 * s, GROUND_LINE - h - 9 * s, 132 * s, 6 * s);
      g.fillRect(tx - 40 * s, GROUND_LINE - h + 26 * s, 80 * s, 5 * s);
      g.globalAlpha = 1;
    };
    drawTorii(cam.x - 250, 1.35, 0.55);
    drawTorii(cam.x + 300, 1.15, 0.45);
    drawTorii(cam.x + 40, 2.1, 0.35);

    // Seals drifting in the dark, in front of the gate.
    for (let i = 0; i < 14; i++) {
      const px = cam.x - 300 + ((i * 97 + this.frame * 0.4) % 600);
      const py = 30 + ((i * 53) % 120) + Math.sin(this.frame * 0.03 + i) * 6;
      drawTalisman(g, px, py, 11, Math.sin(this.frame * 0.02 + i) * 0.4, 0.36);
    }

    // Floor.
    g.fillStyle = '#1b0710';
    g.fillRect(x0, GROUND_LINE, w, 80);
    g.fillStyle = 'rgba(255,120,150,0.16)';
    g.fillRect(x0, GROUND_LINE, w, 2);
    g.fillStyle = 'rgba(255,120,150,0.06)';
    for (let i = 0; i < 8; i++) {
      g.fillRect(x0, GROUND_LINE + 8 + i * 6, w, 1);
    }

    // A huge seal circle pulsing behind the fight.
    const cx = cam.x;
    const pulse = 0.14 + 0.05 * Math.sin(this.frame * 0.08);
    g.save();
    g.globalAlpha = pulse;
    g.strokeStyle = '#ff7d5e';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(cx, GROUND_LINE - 90, 120, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.arc(cx, GROUND_LINE - 90, 96, 0, Math.PI * 2);
    g.stroke();
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + this.frame * 0.004;
      g.fillStyle = '#ff7d5e';
      g.fillRect(cx + Math.cos(ang) * 108 - 3, GROUND_LINE - 90 + Math.sin(ang) * 108 - 3, 6, 6);
    }
    g.restore();
  }

  // A pack with theme.backdrop = 'dolls' brings its own gigadoll: a theatre of
  // strings, and a huge puppet that descends behind the fight as the super runs.
  drawDollBackdrop(g) {
    const cam = this.game.camera;
    const x0 = Math.round(cam.x - 360);
    const w = 720;
    const k = clamp(this.frame / Math.max(1, LEN[3] || 300), 0, 1);

    const sky = g.createLinearGradient(0, -120, 0, GROUND_LINE);
    sky.addColorStop(0, '#070b18');
    sky.addColorStop(0.5, '#12224a');
    sky.addColorStop(0.85, '#1d3568');
    sky.addColorStop(1, '#05070f');
    g.fillStyle = sky;
    g.fillRect(x0, -140, w, GROUND_LINE + 150);

    // Gold spotlights from above, widening as they fall.
    for (const sx of [-150, 40, 220]) {
      const grd = g.createLinearGradient(cam.x + sx, 0, cam.x + sx, GROUND_LINE);
      grd.addColorStop(0, 'rgba(255,210,94,0.22)');
      grd.addColorStop(1, 'rgba(255,210,94,0)');
      g.fillStyle = grd;
      g.beginPath();
      g.moveTo(cam.x + sx - 6, -20);
      g.lineTo(cam.x + sx + 6, -20);
      g.lineTo(cam.x + sx + 80, GROUND_LINE);
      g.lineTo(cam.x + sx - 80, GROUND_LINE);
      g.closePath();
      g.fill();
    }

    // Strings from the flies. They hold the gigadoll up.
    g.strokeStyle = 'rgba(255,210,94,0.4)';
    g.lineWidth = 1;
    for (let i = 0; i < 9; i++) {
      const sx = cam.x - 200 + i * 50;
      g.beginPath();
      g.moveTo(sx, -30);
      g.lineTo(sx + Math.sin(this.frame * 0.02 + i) * 4, 66);
      g.stroke();
    }

    // The gigadoll: a head the size of the fighters, gold eyes, a blue dress.
    const headX = cam.x + Math.sin(this.frame * 0.01) * 6;
    const headY = 34 + (1 - k) * 74;
    g.save();
    g.globalAlpha = 0.9;
    g.fillStyle = '#0b1226';
    g.beginPath();
    g.arc(headX, headY, 88, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#e9e2dc';
    g.beginPath();
    g.arc(headX, headY, 80, 0, Math.PI * 2);
    g.fill();
    // Hair in two long falls, tied with gold ribbon.
    g.fillStyle = '#16307a';
    g.beginPath();
    g.arc(headX, headY - 10, 80, Math.PI * 1.04, Math.PI * 1.96);
    g.closePath();
    g.fill();
    g.fillRect(headX - 96, headY - 6, 26, 120);
    g.fillRect(headX + 70, headY - 6, 26, 120);
    g.fillStyle = '#ffd25e';
    g.fillRect(headX - 92, headY + 34, 20, 8);
    g.fillRect(headX + 72, headY + 34, 20, 8);
    // Eyes: two gold lamps with a slit pupil, so it reads as a puppet, not a girl.
    const glow = 0.6 + 0.4 * Math.sin(this.frame * 0.16);
    g.globalAlpha = 0.55 + 0.35 * glow;
    g.fillStyle = '#ffd25e';
    g.beginPath();
    g.ellipse(headX - 30, headY + 14, 20, 12, 0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.ellipse(headX + 30, headY + 14, 20, 12, 0, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
    g.fillStyle = '#1a1206';
    g.fillRect(headX - 32, headY + 4, 4, 20);
    g.fillRect(headX + 28, headY + 4, 4, 20);
    // A stitch of gold across the mouth.
    g.strokeStyle = '#c9a24a';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(headX - 26, headY + 52);
    g.lineTo(headX + 26, headY + 52);
    g.stroke();
    g.restore();

    // Two hands reach down into the fight, farther as the super goes on.
    for (const side of [-1, 1]) {
      const hx = cam.x + side * 150;
      const hy = 130 + k * 40;
      g.fillStyle = 'rgba(20,30,62,0.95)';
      g.beginPath();
      g.ellipse(hx, hy, 26, 34, side * 0.3, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(255,210,94,0.65)';
      g.lineWidth = 2;
      g.stroke();
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        g.moveTo(hx + (i - 1) * 12, hy + 26);
        g.lineTo(hx + (i - 1) * 14, hy + 54);
        g.stroke();
      }
    }

    // Floor and a low, gold haze.
    g.fillStyle = '#060a14';
    g.fillRect(x0, GROUND_LINE, w, 80);
    g.fillStyle = 'rgba(255,210,94,0.2)';
    g.fillRect(x0, GROUND_LINE, w, 2);
    for (let i = 0; i < 16; i++) {
      const gx = x0 + ((i * 97 + this.frame * 0.5) % w);
      const gy = GROUND_LINE - ((i * 47 + this.frame * 0.9) % 130);
      g.globalAlpha = 0.25 + 0.35 * Math.abs(Math.sin(this.frame * 0.05 + i));
      g.fillStyle = '#ffd25e';
      g.fillRect(Math.round(gx), Math.round(gy), 2, 2);
    }
    g.globalAlpha = 1;
  }

  // A pack with theme.backdrop = 'stars' gets a cold star field instead.
  // Level 3 for a book pack: a violet archive, shelves receding into the dark.
  drawVioletBackdrop(g) {
    const cam = this.game.camera;
    const x0 = Math.round(cam.x - 360);
    const w = 720;
    const sky = g.createLinearGradient(0, -120, 0, GROUND_LINE);
    sky.addColorStop(0, '#0d0918');
    sky.addColorStop(0.55, '#1e1230');
    sky.addColorStop(0.9, '#2b1a42');
    sky.addColorStop(1, '#080510');
    g.fillStyle = sky;
    g.fillRect(x0, -120, w, GROUND_LINE + 130);

    // Shelves of books, fading with depth.
    for (let row = 0; row < 4; row++) {
      const y = -14 + row * 46;
      g.fillStyle = `rgba(180,140,255,${0.05 + row * 0.02})`;
      g.fillRect(x0, y, w, 3);
      for (let i = 0; i < 34; i++) {
        const bx = x0 + ((i * 47 + row * 13) % w);
        const h = 14 + ((i * 7 + row) % 9);
        g.fillStyle = `rgba(150,110,210,${0.12 + ((i + row) % 3) * 0.05})`;
        g.fillRect(bx, y - h, 5, h);
      }
    }

    // A huge, faint sigil behind the pair.
    const cx = cam.x + 110;
    g.save();
    g.globalAlpha = 0.2;
    g.strokeStyle = this.theme.glow;
    g.lineWidth = 2;
    for (const r of [86, 62]) {
      g.beginPath();
      g.arc(cx, 96, r, 0, Math.PI * 2);
      g.stroke();
    }
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + this.frame * 0.004;
      g.beginPath();
      g.moveTo(cx, 96);
      g.lineTo(cx + Math.cos(a) * 62, 96 + Math.sin(a) * 62);
      g.stroke();
    }
    g.restore();

    // Dust in the candlelight.
    g.globalAlpha = 1;
    for (let i = 0; i < 40; i++) {
      const dx = x0 + ((i * 97 + this.frame * 0.35) % w);
      const dy = -80 + ((i * 53 + Math.sin(i + this.frame * 0.03) * 16) % (GROUND_LINE + 70));
      g.globalAlpha = 0.2 + 0.3 * Math.abs(Math.sin(i + this.frame * 0.04));
      g.fillStyle = '#d9c8ff';
      g.fillRect(Math.round(dx), Math.round(dy), 1, 1);
    }
    g.globalAlpha = 1;
  }

  drawStarBackdrop(g) {
    const cam = this.game.camera;
    const x0 = Math.round(cam.x - 360);
    const w = 720;

    const sky = g.createLinearGradient(0, -80, 0, GROUND_LINE);
    sky.addColorStop(0, '#050716');
    sky.addColorStop(0.5, '#101a3c');
    sky.addColorStop(0.85, '#2a2350');
    sky.addColorStop(1, '#0a0a18');
    g.fillStyle = sky;
    g.fillRect(x0, -120, w, GROUND_LINE + 130);

    // Stars, fixed to the camera so they do not slide.
    for (let i = 0; i < 90; i++) {
      const sx = x0 + ((i * 137) % w);
      const sy = -60 + ((i * 71) % (GROUND_LINE + 40));
      const tw = 0.35 + 0.65 * Math.abs(Math.sin(this.frame * 0.02 + i));
      g.globalAlpha = tw * 0.9;
      g.fillStyle = i % 7 === 0 ? '#ffd25e' : '#dfe8ff';
      g.fillRect(sx, sy, i % 5 === 0 ? 2 : 1, i % 5 === 0 ? 2 : 1);
    }
    g.globalAlpha = 1;

    // Moon.
    g.fillStyle = 'rgba(255,246,214,0.95)';
    g.beginPath();
    g.arc(cam.x + 96, 20, 44, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(120,130,190,0.18)';
    for (const [dx, dy, r] of [[-12, -8, 8], [10, 6, 6], [4, -16, 4]]) {
      g.beginPath();
      g.arc(cam.x + 96 + dx, 20 + dy, r, 0, Math.PI * 2);
      g.fill();
    }

    // Distant magic circles.
    for (let i = 0; i < 3; i++) {
      const cx = cam.x - 220 + i * 220;
      const cy = 40 + i * 14;
      g.save();
      g.globalAlpha = 0.16 + 0.06 * Math.sin(this.frame * 0.05 + i);
      g.strokeStyle = '#ffd25e';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(cx, cy, 46 + i * 10, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.arc(cx, cy, 32 + i * 8, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }

    // Drifting stars.
    for (let i = 0; i < 12; i++) {
      const px = cam.x - 300 + ((i * 97 + this.frame * 0.6) % 600);
      const py = 24 + ((i * 53) % 130) + Math.sin(this.frame * 0.03 + i) * 6;
      drawStar(g, px, py, 7 + (i % 3) * 2, this.frame * 0.02 + i, 0.4);
    }

    // Floor.
    g.fillStyle = '#0b0c1c';
    g.fillRect(x0, GROUND_LINE, w, 80);
    g.fillStyle = 'rgba(255,210,94,0.18)';
    g.fillRect(x0, GROUND_LINE, w, 2);
    g.fillStyle = 'rgba(160,180,255,0.06)';
    for (let i = 0; i < 8; i++) g.fillRect(x0, GROUND_LINE + 8 + i * 6, w, 1);

    // Big star circle behind the fight.
    const cx = cam.x;
    const pulse = 0.14 + 0.05 * Math.sin(this.frame * 0.08);
    g.save();
    g.globalAlpha = pulse;
    g.strokeStyle = '#ffd25e';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(cx, GROUND_LINE - 90, 120, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.arc(cx, GROUND_LINE - 90, 96, 0, Math.PI * 2);
    g.stroke();
    g.restore();
    drawStar(g, cx, GROUND_LINE - 90, 54, this.frame * 0.01, 0.16);
  }

  // The Master Spark beam: six rainbow bands around a white core, with a hot
  // flare at the broom tip. Mirror it when she faces left.
  // The beam art lives in vfx.beam, so a shot and the gallery draw the same one.
  drawSparkBeam(g) {
    if (this.beam <= 0) return;
    const a = this.a;
    const dir = a.facing;
    const x0 = a.x + dir * 20;
    const cy = GROUND_LINE - (a.y + 52);
    const grow = Math.min(1, this.beam / 12);
    // A level 1 finisher sets its own length; the level 3 Master Spark covers
    // the whole stage.
    const len = this.beamLen || (dir > 0 ? STAGE_W - x0 : x0) + 140;
    this.game.vfx.beam(g, x0, cy, dir, len, grow, this.frame);
  }

  // World space, drawn after the backdrop and before the fighters.
  drawBehind(g) {
    if (this.shot) return this.shot.drawBehind(g);
  }

  // World space, drawn inside the camera transform.
  drawWorld(g) {
    if (this.shot) return this.shot.drawWorld(g);
    if (this.level === 1) {
      for (const o of this.orbs) drawOrb(g, o.x, o.y, 6, 1, this.frame * 0.1 + o.ang);
      if (this.rush && this.beam > 0) this.drawSparkBeam(g);
      const a = this.a;
      if (this.frame > 10 && this.frame < 56) {
        g.globalAlpha = 0.28;
        g.strokeStyle = this.theme.glow;
        g.lineWidth = 1;
        g.beginPath();
        g.arc(a.x, GROUND_LINE - (a.y + 56), 46, 0, Math.PI * 2);
        g.stroke();
        g.globalAlpha = 1;
      }
    }

    if (this.level === 2 && this.install) {
      const a = this.a;
      if (this.frame > 6) {
        const cx = a.x;
        const cy = a.y + 52;
        // A wide rainbow ring spins around her while the stars gather.
        const spin = this.frame * 0.05;
        for (let i = 0; i < 30; i++) {
          const ang = spin + (i / 30) * Math.PI * 2;
          g.globalAlpha = 0.55 + 0.2 * Math.sin(this.frame * 0.2 + i);
          g.fillStyle = RAINBOW[i % RAINBOW.length];
          g.fillRect(cx + Math.cos(ang) * 58 - 2, GROUND_LINE - cy + Math.sin(ang) * 42 - 2, 4, 4);
        }
        for (let i = 0; i < RAINBOW.length; i++) {
          g.globalAlpha = 0.26;
          g.strokeStyle = RAINBOW[i];
          g.lineWidth = 2;
          g.beginPath();
          g.arc(cx, GROUND_LINE - cy, 46 + i * 7, 0, Math.PI * 2);
          g.stroke();
        }
        g.globalAlpha = 1;
        drawStar(g, cx, cy, 42, spin * 0.6, 0.2, this.theme.glow);
        for (let i = 0; i < RAINBOW.length; i++) {
          const ang = -spin * 1.4 + (i / RAINBOW.length) * Math.PI * 2;
          const r = 32 + Math.sin(this.frame * 0.12 + i) * 6;
          drawStar(g, cx + Math.cos(ang) * r, cy + Math.sin(ang) * r * 0.7, 8, ang, 0.95, RAINBOW[i]);
        }
      }
    }

    if (this.level === 2 && !this.install && this.sealX) {
      const x = this.sealX;
      const t = Math.max(0, Math.min(1, (this.frame - 16) / 30));
      g.globalAlpha = 0.35 + 0.3 * Math.sin(this.frame * 0.3);
      g.strokeStyle = '#e5452e';
      g.lineWidth = 2;
      g.beginPath();
      g.ellipse(x, GROUND_LINE - 1, 30, 9, 0, 0, Math.PI * 2);
      g.stroke();
      g.globalAlpha = 1;
      if (t > 0) {
        const y = 14 + Math.sin(this.frame * 0.15) * 3;
        const rot = Math.sin(this.frame * 0.06) * 0.1;
        if (this.theme.motif === 'star') drawStar(g, x, y, 30, rot, t);
        else drawTalisman(g, x, y, 30, rot, t);
      }
    }

    if (this.level === 3 && this.spark) {
      this.drawSparkBeam(g);
      if (this.blast) {
        const k = Math.min(1, this.blast / 60);
        g.save();
        for (let i = 0; i < RAINBOW.length; i++) {
          g.globalAlpha = 0.45 * (1 - k);
          g.fillStyle = RAINBOW[i];
          g.beginPath();
          g.ellipse(
            this.d.x,
            GROUND_LINE - 54,
            Math.max(2, 30 + k * 100 - i * 12),
            Math.max(2, 26 + k * 86 - i * 10),
            0,
            0,
            Math.PI * 2
          );
          g.fill();
        }
        g.globalAlpha = 0.9 * (1 - k);
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.ellipse(this.d.x, GROUND_LINE - 58, 16 + k * 30, 14 + k * 26, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
      return;
    }

    if (this.level === 3) {
      for (const m of this.marks) {
        const pulse = 1 + Math.sin((m.age + m.x) * 0.25) * 0.12;
        if (this.gems) {
          // A gem that just fired sends a line of its own color to the victim.
          if (m.beamAge !== undefined && m.beamAge < 8) {
            g.save();
            g.globalAlpha = 0.85 * (1 - m.beamAge / 8);
            g.strokeStyle = m.color;
            g.lineWidth = 3;
            g.beginPath();
            g.moveTo(m.x, GROUND_LINE - m.y);
            g.lineTo(this.d.x, GROUND_LINE - (this.d.y + 50));
            g.stroke();
            g.globalAlpha = 0.35;
            g.lineWidth = 8;
            g.stroke();
            g.restore();
          }
          drawGem(g, m.x, m.y, 9 * pulse, m.rot + m.age * 0.02, m.color || this.gemColors[0]);
        }
        else if (this.theme.motif === 'star') drawStar(g, m.x, m.y, 5.5 * pulse, m.rot + m.age * 0.02, 0.7);
        else drawTalisman(g, m.x, m.y, 14 * pulse, m.rot + m.age * 0.02, 1);
        if (this.blast) {
          g.globalAlpha = Math.max(0, 1 - this.blast / 40);
          g.fillStyle = '#ffffff';
          g.fillRect(m.x - 10, GROUND_LINE - m.y - 10, 20, 20);
          g.globalAlpha = 1;
        }
      }
      if (this.blast) {
        const k = Math.min(1, this.blast / 46);
        g.save();
        g.globalAlpha = 0.28 * (1 - k);
        g.fillStyle = '#ffd25e';
        g.beginPath();
        g.ellipse(this.d.x, GROUND_LINE - 50, 44 + k * 90, 34 + k * 76, 0, 0, Math.PI * 2);
        g.fill();
        g.globalAlpha = 0.8 * (1 - k);
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.ellipse(this.d.x, GROUND_LINE - 56, 18 + k * 34, 16 + k * 30, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    }
  }

  // Screen space: dim, letterbox, vignette, title cards, first-person mask.
  drawOverlay(g) {
    if (this.shot) return this.shot.drawOverlay(g);
    const f = this.frame;
    const W = VIEW.w;
    const H = VIEW.h;

    if (this.dim > 0.01) {
      g.globalAlpha = this.dim;
      // A frost super tints the frame cold, not warm.
      g.fillStyle = this.freeze ? '#03151f' : this.level === 3 ? '#12040c' : '#08070c';
      g.fillRect(0, 0, W, H);
      g.globalAlpha = 1;
    }

    // Soft vignette on every super.
    const vg = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.62);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, `rgba(0,0,0,${0.42 + 0.2 * Math.min(1, f / 20)})`);
    g.fillStyle = vg;
    g.fillRect(0, 0, W, H);

    // The bars are one shared helper, so a shot and this overlay match.
    this.game.vfx.letterbox(g, W, H, this.bars);

    // A scripted line of dialogue in the lower band.
    if (this.sub) {
      const age = f - this.sub.start;
      if (age < 110) {
        const sa = Math.min(1, age / 6, (110 - age) / 10);
        g.globalAlpha = sa;
        g.fillStyle = 'rgba(4,8,11,0.74)';
        g.fillRect(0, H - 60, W, 26);
        g.fillStyle = this.theme.glow;
        g.fillRect(0, H - 60, W, 1);
        drawText(g, this.sub.text, W / 2, H - 54, {
          scale: 2,
          color: '#f2fbff',
          align: 'center',
          shadow: '#000000',
        });
        g.globalAlpha = 1;
      }
    }

    if (this.level === 1) {
      this.titleCard(g, this.names[1], this.rush ? 'BROOM RUSH' : 'ORB VOLLEY', this.theme.glow, f, 8, 78);
    } else if (this.level === 2) {
      this.titleCard(g, this.names[2], this.install ? 'HOMING STARS' : 'DELAYED BLAST', '#ffd25e', f, 12, 80);
    } else {
      // The super cut-in banner already names the move, so the frost pack
      // skips a second title and saves the caption for the freeze beat.
      if (!this.freeze) {
        this.titleCard(
          g,
          this.names[3],
          this.spark ? 'RAINBOW BEAM' : 'LEVEL 3',
          this.spark ? this.theme.glow : '#ff7d5e',
          f,
          this.spark ? 8 : 90,
          this.spark ? 90 : 178
        );
      }
      if (this.freeze && f >= 132 && f < 214) {
        const a = Math.min(1, (f - 132) / 8, (214 - f) / 10);
        g.save();
        g.globalAlpha = Math.max(0, a);
        drawText(g, 'PERFECT FREEZE', W / 2, H - 26, {
          color: this.theme.glow,
          align: 'center',
          scale: 3,
          shadow: '#000000',
        });
        drawText(g, 'ABSOLUTE ZERO', W / 2, H - 44, {
          color: '#ffffff',
          align: 'center',
          scale: 1,
          shadow: '#000000',
        });
        g.restore();
      }
      if (!this.spark && !this.freeze && f >= 152 && f < 216) {
        drawText(g, this.names[3], W / 2, H - 30, {
          color: '#ffd25e',
          align: 'center',
          scale: f < 182 ? 2 : 3,
          shadow: '#000000',
        });
      }
      if (this.pov > 0.01) {
        const p = this.pov;
        const grd = g.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, W * 0.62);
        grd.addColorStop(0, 'rgba(0,0,0,0)');
        grd.addColorStop(0.55, `rgba(20,2,8,${0.35 * p})`);
        grd.addColorStop(1, `rgba(0,0,0,${0.95 * p})`);
        g.fillStyle = grd;
        g.fillRect(0, 0, W, H);
        const blink = Math.abs(Math.sin(f * 0.18)) > 0.94 ? 0.5 : 0;
        if (blink) {
          g.fillStyle = '#050406';
          g.fillRect(0, 0, W, H * 0.45 * blink);
          g.fillRect(0, H - H * 0.45 * blink, W, H * 0.45 * blink);
        }
      }
      if (this.blast) {
        g.globalAlpha = Math.max(0, 0.3 - this.blast / 240);
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, W, H);
        g.globalAlpha = 1;
      }
    }

    if (this.freeze) {
      // A cold edge on the frame while the foe is sealed, then the shell itself.
      if (f >= 100 && f < 236) {
        const k = Math.min(1, (f - 100) / 20) * (f > 232 ? Math.max(0, (236 - f) / 4) : 1);
        const fr = g.createRadialGradient(W / 2, H / 2, H * 0.28, W / 2, H / 2, W * 0.56);
        fr.addColorStop(0, 'rgba(0,0,0,0)');
        fr.addColorStop(0.7, `rgba(140,220,255,${0.13 * k})`);
        fr.addColorStop(1, `rgba(210,245,255,${0.34 * k})`);
        g.fillStyle = fr;
        g.fillRect(0, 0, W, H);
      }
    }
  }

  // A short caption under the letterbox: title, subtitle, accent line.
  titleCard(g, main, sub, color, f, from, to) {
    if (f < from || f > to) return;
    const a = Math.min(1, (f - from) / 8, (to - f) / 8);
    const W = VIEW.w;
    g.save();
    g.globalAlpha = Math.max(0, a);
    drawText(g, main, W / 2, 26, { color: '#ffffff', align: 'center', scale: 2, shadow: '#000000' });
    if (sub) drawText(g, sub, W / 2, 43, { color, align: 'center', scale: 1, shadow: '#000000' });
    g.fillStyle = color;
    g.fillRect(Math.round(W / 2 - 58), 57, 116, 2);
    g.restore();
  }
}
