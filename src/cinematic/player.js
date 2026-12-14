// Shot-timeline player. A level 3 cinematic can be a data file instead of a
// hand-written update function: a list of shots, each with its own backdrop,
// camera move, actor staging and effects.
//
// The player only reads numbers and calls the shared vfx helpers. It allocates
// nothing per frame: every orbit, chain and falling talisman is built once, and
// the camera target is one reused object.
//
// Coordinates:
//   x is world x, y is height above the floor (GROUND_LINE). Camera y is the
//   camera height: 0 sits at floor level, larger values look higher.
// Frames in the data are 0 based. update(frame) receives 1 for the first frame,
// so the player works with t = frame - 1.

import { GROUND_LINE, STAGE_W, WALL, VIEW, TUNE } from '../config.js';
import { clamp, lerp } from '../util.js';
import { drawText, textWidth, wrapText } from '../font.js';
import { drawTalisman, drawStar } from '../vfx.js';
import { get as getBackdrop, NO_PARAMS } from './backdrops.js';

const TAU = Math.PI * 2;
const NO_LIST = [];

// Red, orange, yellow, green, cyan, blue, purple, white.
export const ORB_COLORS = [
  '#ff3b30',
  '#ff8a1e',
  '#ffd60a',
  '#3ddc5a',
  '#2fd6e6',
  '#3b7bff',
  '#a45bff',
  '#ffffff',
];

// Camera angles for the eight quick cuts in the strike shot. x is an offset
// from the victim, so the cut stays on the foe while the angle changes.
const CUTS = [
  { dx: -30, y: 30, zoom: 2.5 },
  { dx: 26, y: 52, zoom: 2.2 },
  { dx: -18, y: 68, zoom: 2.8 },
  { dx: 32, y: 22, zoom: 2.0 },
  { dx: -34, y: 46, zoom: 2.4 },
  { dx: 20, y: 14, zoom: 2.9 },
  { dx: -24, y: 60, zoom: 2.1 },
  { dx: 28, y: 40, zoom: 3.0 },
];

const ZOOM_LIMITS = { x: [0, STAGE_W], y: [0, 160], zoom: [0.9, 8] };

function anchorX(p, v, fallback) {
  if (typeof v === 'number') return v;
  if (v === 'attacker') return p.a.x;
  if (v === 'defender') return p.d.x;
  if (v === 'mid') return (p.a.x + p.d.x) / 2;
  if (v && typeof v === 'object') {
    const base = v.of === 'attacker' ? p.a.x : p.d.x;
    return base + (v.dx || 0);
  }
  return fallback;
}

// Named camera moves. Each writes the target and returns it. k is the progress
// through the shot, 0 to 1.
const PRESETS = {
  // Tight close-up on the face. The camera height falls slightly, so the shot
  // looks up at her over its length.
  face(p, s, k) {
    const a = p.a;
    const head = GROUND_LINE - (a.y + 84);
    return p.setTarget(a.x - a.facing * 6, clamp(178 - head - 9 + 3 * k, -40, 160), 2.9 + 0.4 * k);
  },

  // Wide, low and symmetrical: the shrine path runs to the vanishing point.
  path(p) {
    return p.setTarget(p.d.x - 20, 8, 1.12);
  },

  // A slow lateral orbit around the foe at head height. A 2D camera cannot
  // turn around a target, so it slides across while the ring gains depth.
  orbit(p, s, k) {
    const d = p.d;
    const swing = Math.sin(-1.1 + 2.2 * k);
    return p.setTarget(d.x + swing * 84, 46 + Math.cos(-1.1 + 2.2 * k) * 8, 2.25);
  },

  // A close-up on one fighter: the face, a hand, the device. `subject` picks
  // the fighter and `dx` shifts along its facing (a hand sits in front).
  closeUp(p, s, k) {
    const cam = (s && s.camera) || {};
    const subj = cam.subject === 'defender' ? p.d : p.a;
    const dx = (cam.dx || 0) * subj.facing;
    const h = cam.height === undefined ? 70 : cam.height;
    return p.setTarget(subj.x + dx, h, cam.zoom || 3.2);
  },

  // Over the shoulder: behind the attacker, looking along the beam.
  ots(p) {
    const a = p.a;
    return p.setTarget(a.x - a.facing * 76, 44, 1.6);
  },

  // The widest view the 480x270 buffer allows: both fighters, whole beam.
  stage(p) {
    return p.setTarget((p.a.x + p.d.x) / 2 - 20, 10, 0.98);
  },

  // The eight cuts: a new angle per orb, with a short whip pan on arrival.
  cuts(p, s, t) {
    const hit = p.lastHit(t);
    const i = hit < 0 ? 0 : hit;
    const c = CUTS[i % CUTS.length];
    const since = hit < 0 ? 9 : t - p.hitAt(i);
    const k = clamp(since / 4, 0, 1);
    const whip = (1 - k) * 22 * (i % 2 ? 1 : -1);
    return p.setTarget(p.d.x + c.dx + whip, c.y, c.zoom);
  },

  // Low and wide: the foil stands on the seal, so the floor stays in frame.
  // A flat camera cannot look straight down; this is the closest it gets.
  seal(p) {
    return p.setTarget(p.d.x, -4, 1.9);
  },

  // The pull-back for the freeze frame and the blast.
  release(p) {
    return p.setTarget((p.a.x + p.d.x) / 2 + 20, 10, 1.16);
  },
};

export class ShotPlayer {
  constructor(game, attacker, defender, data, fx) {
    this.game = game;
    this.a = attacker;
    this.d = defender;
    this.data = data;
    this.fx = fx || {};
    this.frames = data.frames;
    this.shot = data.shots[0];
    this.t = -1;
    this.damage = 0;
    this.hits = 0;
    this.hitIndex = 0;
    this.line = null;
    this.lineStart = 0;
    this.knocked = false;
    this.blastT = -1;
    this.cutIndex = -1;
    this.flashColor = null;
    this.flashUntil = 0;
    this.cam = { x: game.camera.x, y: 0, zoom: game.camera.zoom };
    this.target = { x: 0, y: 0, zoom: 1 };
    // Reused pose slots and range slots, so an update never allocates.
    this.poses = {
      attacker: { x: 0, y: 0, facing: 1, anim: null, rate: 0, hold: undefined },
      defender: { x: 0, y: 0, facing: -1, anim: null, rate: 0, hold: undefined },
    };
    this.range = { x: [0, 0], y: [0, 0], zoom: [0, 0] };
    this.dmgScale = clamp((attacker.char && attacker.char.cinematicScale) || 1, 0.5, 1.5);

    const colors = (data.orbs && data.orbs.colors) || ORB_COLORS;
    this.orbColors = colors;
    this.orbs = [];
    for (let i = 0; i < 8; i++) {
      this.orbs.push({ i, a: (i / 8) * TAU, x: 0, h: 52, r: 7, spent: false });
    }
    // Fixed talisman rain, so the same frame always looks the same.
    this.rain = [];
    for (let i = 0; i < 22; i++) {
      this.rain.push({
        x: ((i * 97) % 760) - 380,
        y: (i * 53) % 300,
        sp: 0.5 + (i % 4) * 0.22,
        rot: (i % 7) * 0.5,
      });
    }
    // Charge sparks, smoke, scorch marks and star dust, all fixed tables.
    this.sparks = [];
    for (let i = 0; i < 14; i++) {
      this.sparks.push({ a: (i / 14) * TAU, sp: 0.5 + (i % 4) * 0.16, r: 46 + (i % 5) * 14 });
    }
    this.smokePuffs = [];
    for (let i = 0; i < 10; i++) {
      this.smokePuffs.push({ d: (i * 37) % 90, y: 6 + ((i * 53) % 70), r: 8 + (i % 4) * 5, ph: i * 1.3 });
    }
    this.scorchMarks = [];
    for (let i = 0; i < 7; i++) {
      this.scorchMarks.push({ d: (i * 47) % 300 - 150, w: 14 + (i % 3) * 11, h: 3 + (i % 2) * 2 });
    }
    this.dust = [];
    for (let i = 0; i < 18; i++) {
      this.dust.push({ x: ((i * 113) % 760) - 380, y: (i * 61) % 280, sp: 0.28 + (i % 4) * 0.12, ph: i * 0.9 });
    }
    this.takeOver();
  }

  // Put both fighters on their staging marks. The first frame of a cut-in is a
  // cut, so a hard snap is correct here.
  takeOver() {
    const s = this.data.staging;
    const a = this.a;
    const d = this.d;
    a.x = s.attacker.x;
    a.y = 0;
    a.vx = 0;
    a.vy = 0;
    a.facing = s.attacker.facing || 1;
    a.state = 'cinematic';
    a.stateFrame = 0;
    a.move = null;
    a.animOverride = null;
    a.inputEnabled = false;
    d.x = s.defender.x;
    d.y = 0;
    d.vx = 0;
    d.vy = 0;
    d.facing = s.defender.facing || -1;
    d.state = 'cinematic';
    d.stateFrame = 0;
    d.move = null;
    d.animOverride = null;
    d.stun = 0;
    d.flash = 0;
    d.invulnTimer = 0;
    d.inputEnabled = false;
    const cam = this.game.camera;
    cam.free = true;
    cam.shakeAmp = 0;
    cam.shakeTimer = 0;
  }

  // ---------------------------------------------------------------- timeline

  shotAt(t) {
    const list = this.data.shots;
    let out = list[0];
    for (let i = 0; i < list.length; i++) {
      if (t >= list[i].from && t < list[i].to) return list[i];
      if (t >= list[i].from) out = list[i];
    }
    return out;
  }

  lastHit(t) {
    const hits = this.data.hits;
    let at = -1;
    for (let i = 0; i < hits.length; i++) {
      if (hits[i].orb === undefined) continue;
      if (hits[i].at <= t) at = i;
    }
    return at;
  }

  hitAt(i) {
    const h = this.data.hits[i];
    return h ? h.at : 0;
  }

  setTarget(x, y, zoom) {
    this.target.x = x;
    this.target.y = y;
    this.target.zoom = zoom;
    return this.target;
  }

  rangeOf(shot) {
    const lim = this.data.cameraLimits || ZOOM_LIMITS;
    const r = (shot && shot.camera && shot.camera.range) || NO_PARAMS;
    const out = this.range;
    out.x = r.x || lim.x;
    out.y = r.y || lim.y;
    out.zoom = r.zoom || lim.zoom;
    return out;
  }

  // ---------------------------------------------------------------- update

  update(frame) {
    const prev = this.shot;
    this.t = frame - 1;
    const t = this.t;
    const shot = this.shotAt(t);
    this.shot = shot;
    this.applyActors(shot, t);
    this.applyCamera(shot, t, prev !== shot);
    this.updateOrbs(shot, t);
    this.applyHits(t);
    this.applyLines(t);
    this.applyFx(shot, t);
  }

  // Writes the pose into a reused slot: no object per frame.
  poseFor(side, shot, t) {
    const pose = (shot.actor && shot.actor[side]) || null;
    const out = this.poses[side];
    const homeX = side === 'attacker' ? this.a.x : this.d.x;
    out.x = pose && pose.x !== undefined ? anchorX(this, pose.x, homeX) : homeX;
    out.y = pose && pose.y !== undefined ? pose.y : 0;
    out.facing = pose && pose.facing;
    out.anim = pose && pose.anim;
    out.rate = pose && pose.rate;
    out.hold = pose && pose.hold;
    const keys = (pose && pose.keys) || NO_LIST;
    for (let i = keys.length - 1; i >= 0; i--) {
      if (keys[i].at > t) continue;
      const k0 = keys[i];
      const k1 = keys[i + 1];
      const k = k1 ? clamp((t - k0.at) / Math.max(1, k1.at - k0.at), 0, 1) : 1;
      const e = k * k * (3 - 2 * k);
      const ax = anchorX(this, k0.x, out.x);
      out.x = k1 && k1.x !== undefined ? lerp(ax, anchorX(this, k1.x, ax), e) : ax;
      out.y = k1 && k1.y !== undefined ? lerp(k0.y || 0, k1.y, e) : k0.y || 0;
      if (k0.facing) out.facing = k0.facing;
      return out;
    }
    return out;
  }

  applyActors(shot, t) {
    const a = this.a;
    const d = this.d;
    const pa = this.poseFor('attacker', shot, t);
    const pd = this.poseFor('defender', shot, t);
    a.x = pa.x;
    a.y = Math.max(0, pa.y);
    if (pa.facing) a.facing = pa.facing;
    d.x = pd.x;
    d.y = Math.max(0, pd.y);
    if (pd.facing) d.facing = pd.facing;
    this.setAnim(a, pa, shot, t);
    // A knocked down foe holds the knockdown pose; the shot poses stop.
    if (!this.knocked) this.setAnim(d, pd, shot, t);
  }

  setAnim(f, pose, shot, t) {
    if (!pose || !pose.anim) return;
    const local = Math.max(0, t - shot.from);
    const frame = pose.hold !== undefined ? pose.hold : Math.floor(local * (pose.rate || 0));
    f.setAnim(pose.anim, frame);
  }

  // Camera: a preset, then explicit keyframes on top, then the shot's range.
  applyCamera(shot, t, changed) {
    const cam = shot.camera || {};
    const preset = PRESETS[cam.preset];
    const k = clamp((t - shot.from) / Math.max(1, shot.to - shot.from), 0, 1);
    if (preset) preset(this, shot, k, t);
    else this.setTarget(this.cam.x, this.cam.y, this.cam.zoom);

    const keys = cam.keys || NO_LIST;
    let kx = this.target.x;
    let ky = this.target.y;
    let kz = this.target.zoom;
    if (keys.length) {
      let i0 = -1;
      for (let i = 0; i < keys.length; i++) if (keys[i].at <= t) i0 = i;
      const first = i0 < 0 ? keys[0] : keys[i0];
      const next = i0 < 0 ? null : keys[i0 + 1];
      const raw = i0 < 0 ? 0 : next ? clamp((t - first.at) / Math.max(1, next.at - first.at), 0, 1) : 1;
      const e = raw * raw * (3 - 2 * raw);
      let sx = first.x !== undefined ? anchorX(this, first.x, kx) : kx;
      let sy = first.y !== undefined ? first.y : ky;
      let sz = first.zoom !== undefined ? first.zoom : kz;
      if (next) {
        const nx = next.x !== undefined ? anchorX(this, next.x, sx) : sx;
        const ny = next.y !== undefined ? next.y : sy;
        const nz = next.zoom !== undefined ? next.zoom : sz;
        sx = lerp(sx, nx, e);
        sy = lerp(sy, ny, e);
        sz = lerp(sz, nz, e);
      }
      kx = sx;
      ky = sy;
      kz = sz;
    }

    const range = this.rangeOf(shot);
    kx = clamp(kx, range.x[0], range.x[1]);
    ky = clamp(ky, range.y[0], range.y[1]);
    kz = clamp(kz, range.zoom[0], range.zoom[1]);

    // A cut snaps: a new shot, or a new angle in the strike shot. The whip pan
    // then settles the camera over the next few frames.
    let snap = changed && cam.cut;
    if (cam.preset === 'cuts') {
      const ci = this.lastHit(t);
      if (ci !== this.cutIndex) {
        this.cutIndex = ci;
        snap = true;
      }
    }
    const ease = snap ? 1 : cam.ease || (cam.preset === 'cuts' ? 0.5 : 0.24);
    const c = this.cam;
    c.x = lerp(c.x, kx, ease);
    c.y = lerp(c.y, ky, ease);
    c.zoom = lerp(c.zoom, kz, ease);
    if (snap) {
      c.x = kx;
      c.y = ky;
      c.zoom = kz;
    }
    c.x = clamp(c.x, range.x[0], range.x[1]);
    c.y = clamp(c.y, range.y[0], range.y[1]);
    c.zoom = clamp(c.zoom, range.zoom[0], range.zoom[1]);

    const g = this.game.camera;
    g.free = true;
    g.x = c.x;
    g.yOffset = c.y;
    g.zoom = c.zoom;
    // The render reads the view values, and a cinematic does not snapshot.
    g.viewX = c.x;
    g.prevX = c.x;
    g.viewYOffset = c.y;
    g.prevYOffset = c.y;
    g.viewZoom = c.zoom;
    g.prevZoom = c.zoom;
  }

  // The ring of eight orbs. Position depends on the shot's draw mode.
  updateOrbs(shot, t) {
    const mode = shot.draw && shot.draw.orbs;
    const d = this.d;
    const colors = this.orbColors;
    for (let i = 0; i < this.orbs.length; i++) {
      const o = this.orbs[i];
      o.color = colors[i];
      const ang = o.a + t * 0.018;
      const rx = d.x + Math.cos(ang) * 58;
      const rh = d.y + 64 + Math.sin(ang) * 20;
      if (mode === 'ring') {
        o.x = rx;
        o.h = rh;
        o.r = 7;
        o.spent = false;
      } else if (mode === 'strike') {
        const hit = this.hitFor(i);
        if (!hit) {
          o.x = rx;
          o.h = rh;
          o.r = 7;
        } else if (t < hit.at) {
          o.x = rx;
          o.h = rh;
          o.r = 7 + Math.sin(t * 0.4 + i) * 1.2;
        } else {
          const k = clamp((t - hit.at) / 4, 0, 1);
          o.x = lerp(rx, d.x + (i % 2 ? 8 : -8), k);
          o.h = lerp(rh, d.y + 52, k);
          o.r = 7 * (1 - k * 0.5);
          o.spent = k >= 1;
        }
      } else if (mode === 'merge') {
        const k = clamp((t - shot.from) / Math.max(1, shot.to - shot.from), 0, 1);
        const rise = k * k;
        o.x = lerp(rx, d.x, rise);
        o.h = lerp(rh, 118, rise);
        o.r = 7 * (1 - rise * 0.7);
        o.spent = k >= 1;
      } else if (mode === 'drop') {
        const drop = clamp((t - shot.from) / 12, 0, 1);
        o.x = d.x;
        o.h = lerp(118, d.y + 46, drop * drop);
        o.r = 15 + Math.sin(t * 0.5) * 1.5;
      } else {
        o.x = rx;
        o.h = rh;
      }
    }
  }

  hitFor(i) {
    const hits = this.data.hits;
    for (let n = 0; n < hits.length; n++) if (hits[n].orb === i) return hits[n];
    return null;
  }

  applyHits(t) {
    const hits = this.data.hits;
    while (this.hitIndex < hits.length && hits[this.hitIndex].at <= t) {
      this.land(hits[this.hitIndex]);
      this.hitIndex++;
    }
  }

  land(hit) {
    const g = this.game;
    const d = this.d;
    const a = this.a;
    const sfx = this.fx.sfx;
    const dmg = Math.max(1, Math.round(hit.dmg * this.dmgScale));
    d.health = Math.max(0, d.health - dmg);
    this.damage += dmg;
    this.hits++;
    g.registerHit(a, d, dmg);
    d.flash = 1;
    const color = hit.orb === undefined ? this.data.theme.glow : this.orbColors[hit.orb];

    if (hit.big) {
      g.vfx.impactFrame('#ffffff', 1);
      g.camera.shake(15, 32);
      // The ring and the shards need the canvas, so they draw in drawWorld.
      this.blastT = this.t;
      g.vfx.ring(d.x, 46, '#ffffff', 150);
      g.vfx.starBurst(d.x, 48, 40, color);
      g.vfx.speedLines(a.facing, 26, 80);
      if (sfx) sfx.special('expH', a);
      d.setAnim('launch', 2);
      // The blast is the knockdown. Clear the pose override so the knockdown
      // animation shows for the rest of the scene.
      this.knocked = true;
      d.state = 'knockdown';
      d.stateFrame = 0;
      d.stun = TUNE.knockdownStun || 38;
      d.animOverride = null;
    } else {
      d.setAnim('hit', 1 + (this.hits % 2));
      g.vfx.hitSpark(d.x, 56 + (this.hits % 3) * 12, a.facing, 1.2);
      g.vfx.ring(d.x, 54, color, 44);
      g.vfx.starBurst(d.x, 58, 5, color);
      g.vfx.impactFrame(color, 0.34);
      g.camera.shake(2 + this.hits * 0.7, 7);
      if (sfx) sfx.hitSound('super1', dmg, a);
      this.flashColor = color;
      this.flashUntil = this.t + 3;
    }
  }

  applyLines(t) {
    const lines = this.data.lines || NO_LIST;
    let live = null;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (t >= l.at && t < l.at + (l.hold || 42)) live = l;
    }
    if (live !== this.line) {
      this.line = live;
      this.lineStart = t;
    }
  }

  // One-shot effects named in the data.
  applyFx(shot, t) {
    const list = (shot && shot.fx) || NO_LIST;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.at !== t) continue;
      const g = this.game;
      const x = e.x === 'attacker' ? this.a.x : e.x === 'mid' ? (this.a.x + this.d.x) / 2 : this.d.x + (e.dx || 0);
      const y = e.y === undefined ? 56 : e.y;
      switch (e.kind) {
        case 'impact':
          g.vfx.impactFrame(e.color || '#ffffff', e.alpha === undefined ? 0.6 : e.alpha);
          break;
        case 'shake':
          g.camera.shake(e.power || 4, e.frames || 10);
          break;
        case 'ring':
          g.vfx.ring(x, y, e.color || this.data.theme.glow, e.r || 60);
          break;
        case 'burst':
          g.vfx.burst(x, y, e.n || 20, e.color || this.data.theme.glow);
          break;
        case 'text':
          g.vfx.text(x, y, e.text || '', e.size || 40, e.color || '#ffffff');
          break;
        case 'speed':
          g.vfx.speedLines(this.a.facing, e.n || 18, e.len || 70);
          break;
        case 'shockwave':
          // A shockwave needs the canvas, so it is drawn by the blast block in
          // drawWorld. This case stays for older data.
          break;
        default:
          break;
      }
    }
  }

  // ---------------------------------------------------------------- drawing

  drawBackdrop(g) {
    const shot = this.shot;
    if (!shot) return;
    const b = shot.backdrop || {};
    const cam = this.game.camera;
    // `clearAt` drops the shot backdrop at one frame, so the stage can come
    // back inside the same shot (after the white flash, for example).
    const past = b.clearAt !== undefined && this.t >= b.clearAt;
    if (past) return;
    if (b.id) {
      const fn = getBackdrop(b.id);
      if (fn) fn(g, this.game, this.t - shot.from, b.params || NO_PARAMS);
    }
    const x0 = Math.round(cam.x - 380);
    // A sky wash that steps through colours, one per span of frames.
    const w = shot.draw && shot.draw.wash;
    if (w && w.colors && w.colors.length) {
      const i = Math.floor((this.t - shot.from) / (w.span || 24)) % w.colors.length;
      g.globalAlpha = w.alpha === undefined ? 0.22 : w.alpha;
      g.fillStyle = w.colors[i];
      g.fillRect(x0, -180, 760, 460);
      g.globalAlpha = 1;
    }
    if (b.dim) {
      g.globalAlpha = b.dim;
      g.fillStyle = '#050208';
      g.fillRect(x0, -180, 760, 460);
      g.globalAlpha = 1;
    }
    // Daylight: a pale wash over the normal stage.
    if (b.light) {
      g.globalAlpha = b.light;
      g.fillStyle = '#fff6dd';
      g.fillRect(x0, -180, 760, 460);
      g.globalAlpha = 1;
    }
    // Shrine-red vignette: two soft bands at the edges of the frame.
    if (b.vignette) {
      g.save();
      g.fillStyle = b.vignette;
      g.globalAlpha = 0.16;
      g.fillRect(x0, -180, 760, 64);
      g.fillRect(x0, GROUND_LINE - 30, 760, 120);
      g.globalAlpha = 0.1;
      g.fillRect(x0, -180, 90, 460);
      g.fillRect(x0 + 670, -180, 90, 460);
      g.restore();
    }
  }

  drawWorld(g) {
    const shot = this.shot;
    if (!shot) return;
    const d = shot.draw || {};
    if (d.glow) this.drawGlow(g, d.glow);
    if (d.scorch) this.drawScorch(g, d.scorch);
    if (d.groove) this.drawGroove(g, d.groove);
    if (d.device) this.drawDevice(g, d.device);
    if (d.charge) this.drawCharge(g, d.charge);
    if (d.smoke) this.drawSmoke(g, d.smoke);
    // The blast: an expanding shockwave and a spray of shards.
    if (this.blastT >= 0) {
      const age = this.t - this.blastT;
      if (age >= 0 && age < 56) {
        const vfx = this.game.vfx;
        const r = 24 + age * 3.4;
        vfx.shockwave(g, this.d.x, 46, Math.min(160, r), '#ffffff', Math.max(0, 1 - age / 56));
        if (age < 34) vfx.shatter(g, this.d.x, 48, 22, 90 + age * 2, age, '#ffffff');
      }
    }
    if (d.floorSeal) this.drawFloorSeal(g);
    if (d.chains) this.drawChains(g);
    if (d.sealBack) this.drawBackSeal(g);
    if (d.orbs) this.drawOrbs(g);
    if (d.talismanHold) {
      const a = this.a;
      drawTalisman(g, a.x + a.facing * 12, GROUND_LINE - 64, 8, 0.18, 1);
    }
    if (d.talismanRain) this.drawRain(g);
    if (d.dust) this.drawDust(g);
    // The beam draws last: it covers the fighters, as a huge beam must.
    if (d.beam) this.drawBeam(g, d.beam);
  }

  // A huge rainbow beam, from the attacker along its facing. This is the same
  // art as the classic drawSparkBeam: vfx.beam owns the BEAM palette.
  drawBeam(g, b) {
    const t = this.t;
    const from = b.at === undefined ? this.shot.from : b.at;
    const grow = clamp((t - from + 1) / (b.grow || 12), 0, 1);
    const fade = b.until === undefined ? 1 : clamp((b.until - t) / (b.fade || 12), 0, 1);
    const k = grow * fade;
    if (k <= 0) return;
    const a = this.a;
    const dir = a.facing;
    const x0 = a.x + dir * (b.offset === undefined ? 20 : b.offset);
    const cy = GROUND_LINE - (a.y + (b.height === undefined ? 54 : b.height));
    const len = (dir > 0 ? STAGE_W - x0 : x0) + 140;
    this.game.vfx.beam(g, x0, cy, dir, len, k, t);
  }

  // A soft light on one spot: the foe's face in the beam light, a lit device.
  drawGlow(g, cfg) {
    const x = anchorX(this, cfg.x || 'defender', this.d.x) + (cfg.dx || 0);
    const y = GROUND_LINE - (cfg.y === undefined ? 64 : cfg.y);
    const r = cfg.r || 90;
    const color = cfg.color || '#ffffff';
    g.save();
    for (let i = 3; i >= 1; i--) {
      g.globalAlpha = 0.06 + 0.06 * (3 - i);
      g.fillStyle = color;
      g.beginPath();
      g.arc(Math.round(x), Math.round(y), r * (i / 3), 0, TAU);
      g.fill();
    }
    g.restore();
  }

  // A small gadget in the attacker's hand: the mini-hakkero.
  drawDevice(g, cfg) {
    if (this.t < (cfg.at === undefined ? 0 : cfg.at)) return;
    const a = this.a;
    const x = a.x + (cfg.dx === undefined ? 22 : cfg.dx) * a.facing;
    const y = GROUND_LINE - (a.y + (cfg.y === undefined ? 62 : cfg.y));
    const color = cfg.color || '#ffd25e';
    g.save();
    g.translate(Math.round(x), Math.round(y));
    g.rotate(this.t * 0.03);
    g.fillStyle = '#2a2a2a';
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * TAU;
      const px = Math.cos(ang) * 8;
      const py = Math.sin(ang) * 8;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
    g.fill();
    g.strokeStyle = color;
    g.lineWidth = 1;
    g.stroke();
    g.fillStyle = color;
    g.beginPath();
    g.arc(0, 0, 3, 0, TAU);
    g.fill();
    g.fillStyle = '#ffffff';
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  }

  // Stars stream into the device, then a five-point star forms and rings run
  // outward. The positions are fixed, so the same frame always looks the same.
  drawCharge(g, cfg) {
    const t = this.t;
    const start = cfg.at === undefined ? this.shot.from : cfg.at;
    if (t < start) return;
    const a = this.a;
    const hx = a.x + (cfg.dx === undefined ? 24 : cfg.dx) * a.facing;
    const hy = cfg.y === undefined ? 62 : cfg.y;
    const k = clamp((t - start) / 46, 0, 1);
    for (let i = 0; i < this.sparks.length; i++) {
      const s = this.sparks[i];
      const rad = Math.max(6, s.r * (1 - k) + 8);
      const ang = s.a + t * (0.06 + s.sp * 0.02);
      drawStar(g, hx + Math.cos(ang) * rad, hy + Math.sin(ang) * rad * 0.72, 2 + s.sp * 2, ang, '#ffd25e', 0.85 * (0.4 + 0.6 * k));
    }
    if (cfg.starAt !== undefined && t >= cfg.starAt) {
      const sk = clamp((t - cfg.starAt) / 12, 0, 1);
      drawStar(g, hx + a.facing * 16, hy, 7 + sk * 13, t * 0.02, '#ffe58a', 0.9);
    }
  }

  // Drifting smoke, rising from one spot.
  drawSmoke(g, cfg) {
    const t = this.t;
    const x = anchorX(this, cfg.x || 'defender', this.d.x) + (cfg.dx || 0);
    const y = cfg.y === undefined ? 50 : cfg.y;
    g.save();
    for (let i = 0; i < this.smokePuffs.length; i++) {
      const p = this.smokePuffs[i];
      const rise = (p.y + t * 0.35) % 90;
      g.globalAlpha = 0.16 * (1 - rise / 90);
      g.fillStyle = '#9a94a8';
      g.beginPath();
      g.arc(Math.round(x + p.d - 45 + Math.sin(t * 0.02 + p.ph) * 6), GROUND_LINE - y - rise, p.r, 0, TAU);
      g.fill();
    }
    g.restore();
  }

  // Scorch marks on the floor around the blast.
  drawScorch(g, cfg) {
    const t = this.t;
    const x = anchorX(this, cfg.x || 'defender', this.d.x);
    g.save();
    for (let i = 0; i < this.scorchMarks.length; i++) {
      const s = this.scorchMarks[i];
      g.globalAlpha = 0.35;
      g.fillStyle = '#120a08';
      g.beginPath();
      g.ellipse(x + s.d, GROUND_LINE + 1, s.w, s.h, 0, 0, TAU);
      g.fill();
    }
    // A faint ember in each mark.
    for (let i = 0; i < this.scorchMarks.length; i += 2) {
      const s = this.scorchMarks[i];
      g.globalAlpha = 0.35 + 0.2 * Math.sin(t * 0.1 + i);
      g.fillStyle = '#ff7a3a';
      g.fillRect(Math.round(x + s.d) - 1, GROUND_LINE, 3, 1);
    }
    g.restore();
  }

  // A groove torn in the floor by the broom, from the attacker's feet.
  drawGroove(g, cfg) {
    const a = this.a;
    const len = cfg.len || 60;
    const x0 = a.x - a.facing * len;
    const x1 = a.x + a.facing * 10;
    g.save();
    g.strokeStyle = '#1a0f0a';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(Math.round(x0), GROUND_LINE);
    g.lineTo(Math.round(x1), GROUND_LINE);
    g.stroke();
    g.strokeStyle = '#ffb340';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(Math.round(x0), GROUND_LINE - 1);
    g.lineTo(Math.round(x1), GROUND_LINE - 1);
    g.stroke();
    g.restore();
  }

  // Star dust falling after the blast.
  drawDust(g) {
    const t = this.t;
    const cam = this.game.camera;
    g.save();
    for (let i = 0; i < this.dust.length; i++) {
      const p = this.dust[i];
      const y = (p.y + t * p.sp) % 280;
      const x = cam.x + p.x + Math.sin(t * 0.03 + p.ph) * 8;
      g.globalAlpha = 0.35 + 0.4 * Math.abs(Math.sin(t * 0.04 + i));
      g.fillStyle = i % 3 === 0 ? '#ffd25e' : '#ffffff';
      g.fillRect(Math.round(x), Math.round(y), 2, 2);
    }
    g.restore();
  }

  drawFloorSeal(g) {
    const d = this.d;
    const cx = d.x;
    const cy = GROUND_LINE - 2;
    const t = this.t;
    g.save();
    g.translate(Math.round(cx), Math.round(cy));
    g.scale(1, 0.3);
    g.strokeStyle = '#ffffff';
    g.globalAlpha = 0.75;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(0, 0, 96, 0, TAU);
    g.stroke();
    g.globalAlpha = 0.5;
    g.beginPath();
    g.arc(0, 0, 74, 0, TAU);
    g.stroke();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + t * 0.012;
      g.globalAlpha = 0.35 + 0.4 * Math.abs(Math.sin(t * 0.06 + i));
      g.beginPath();
      g.moveTo(Math.cos(a) * 74, Math.sin(a) * 74);
      g.lineTo(Math.cos(a) * 96, Math.sin(a) * 96);
      g.stroke();
    }
    g.restore();
    // Talismans pinned around the rim, spinning with the circle.
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + t * 0.012;
      drawTalisman(g, cx + Math.cos(a) * 96, cy + Math.sin(a) * 29, 9, a + 0.2, 0.9);
    }
    g.globalAlpha = 1;
  }

  // Thin chains of light that hold the foe in the shrine path.
  drawChains(g) {
    const d = this.d;
    const t = this.t;
    g.save();
    g.lineWidth = 1.5;
    for (let i = 0; i < 5; i++) {
      const side = i % 2 ? 1 : -1;
      const y = d.y + 26 + i * 12;
      const x0 = d.x + side * 74;
      const x1 = d.x + side * 6;
      const sag = 6 + Math.sin(t * 0.08 + i) * 2;
      g.strokeStyle = i % 2 ? 'rgba(255,220,120,0.75)' : 'rgba(255,255,255,0.65)';
      g.beginPath();
      g.moveTo(x0, GROUND_LINE - y - side * 4);
      g.quadraticCurveTo((x0 + x1) / 2, GROUND_LINE - y + sag, x1, GROUND_LINE - y);
      g.stroke();
      g.fillStyle = '#ffd25e';
      g.fillRect(Math.round(x1) - 2, GROUND_LINE - y - 2, 4, 4);
    }
    g.restore();
  }

  // A talisman slapped on the foe's back, with a white seal closing over it.
  drawBackSeal(g) {
    const d = this.d;
    if (this.t < 264) return;
    const age = this.t - 264;
    const a = clamp(age / 4, 0, 1);
    g.save();
    g.globalAlpha = a;
    g.translate(d.x + 8, GROUND_LINE - (d.y + 56));
    g.rotate(-0.12);
    drawTalisman(g, 0, 0, 12, 0, 1);
    g.restore();
    g.save();
    g.globalAlpha = 0.5 * a;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(d.x + 8, GROUND_LINE - (d.y + 56), 10 + age * 1.6, 0, TAU);
    g.stroke();
    g.restore();
    g.globalAlpha = 1;
  }

  drawOrbs(g) {
    const mode = this.shot.draw && this.shot.draw.orbs;
    if (mode === 'drop' || mode === 'merge') {
      const o = this.orbs[7];
      if (mode === 'merge') {
        const k = clamp((this.t - this.shot.from) / Math.max(1, this.shot.to - this.shot.from), 0, 1);
        if (k > 0.92) {
          this.drawOrb(g, this.d.x, 118, 10 + k * 8, '#ffffff', 1);
          return;
        }
      } else {
        this.drawOrb(g, o.x, o.h, o.r, '#ffffff', 1);
        return;
      }
    }
    for (let i = 0; i < this.orbs.length; i++) {
      const o = this.orbs[i];
      if (o.spent) continue;
      this.drawOrb(g, o.x, o.h, o.r, o.color, 1);
    }
  }

  drawOrb(g, x, h, r, color, alpha) {
    const sy = GROUND_LINE - h;
    // A soft halo, then a hard core, then a white pin light.
    g.save();
    g.globalAlpha = 0.22 * alpha;
    g.fillStyle = color;
    g.beginPath();
    g.arc(Math.round(x), Math.round(sy), r * 2.1, 0, TAU);
    g.fill();
    g.globalAlpha = 0.95 * alpha;
    g.fillStyle = color;
    g.beginPath();
    g.arc(Math.round(x), Math.round(sy), r, 0, TAU);
    g.fill();
    g.globalAlpha = 0.85 * alpha;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(Math.round(x - r * 0.28), Math.round(sy - r * 0.32), Math.max(1, r * 0.34), 0, TAU);
    g.fill();
    g.restore();
  }

  // Talismans fluttering down over the normal stage after the blast.
  drawRain(g) {
    const t = this.t - 290;
    if (t < 0) return;
    const cam = this.game.camera;
    for (let i = 0; i < this.rain.length; i++) {
      const p = this.rain[i];
      const y = (p.y + t * p.sp * 1.6) % 300;
      const x = cam.x + p.x + Math.sin(t * 0.04 + i) * 10;
      drawTalisman(g, x, y - 10, 8 + (i % 3) * 2, p.rot + Math.sin(t * 0.05 + i) * 0.4, 0.9);
    }
  }

  // ---------------------------------------------------------------- overlay

  drawOverlay(g) {
    const W = VIEW.w;
    const H = VIEW.h;
    const t = this.t;
    const d = this.data;
    const vfx = this.game.vfx;

    // Orb-colour flash on each strike.
    if (t < this.flashUntil && this.flashColor) {
      g.save();
      g.globalAlpha = 0.2 * ((this.flashUntil - t) / 3);
      g.fillStyle = this.flashColor;
      g.fillRect(0, 0, W, H);
      g.restore();
    }

    vfx.letterbox(g, W, H, d.bars || 14);

    // The move name, on screen for the first 40 frames.
    if (t < 40) {
      const slide = t < 8 ? t / 8 : t < 30 ? 1 : Math.max(0, 1 - (t - 30) / 9);
      vfx.cutIn(g, 8, 22, 320, 74, {
        name: d.name,
        sub: 'LEVEL 3 SUPER',
        color: d.theme.glow,
        slide,
        scale: 2,
      });
    }

    if (this.line) {
      const age = t - this.lineStart;
      const hold = this.line.hold || 42;
      const a = Math.min(1, age / 4, (hold - age) / 6);
      if (a > 0) {
        // A long line wraps onto two rows instead of running off the frame.
        const rows = textWidth(this.line.text, 2) > W - 32 ? wrapText(this.line.text, 34) : [this.line.text];
        const top = H - 58 - (rows.length - 1) * 14;
        g.save();
        g.globalAlpha = a;
        g.fillStyle = 'rgba(4,8,11,0.74)';
        g.fillRect(0, top, W, 24 + (rows.length - 1) * 14);
        g.fillStyle = d.theme.glow;
        g.fillRect(0, top, W, 1);
        for (let i = 0; i < rows.length; i++) {
          drawText(g, rows[i], W / 2, top + 6 + i * 14, {
            scale: 2,
            color: '#f2fbff',
            align: 'center',
            shadow: '#000000',
          });
        }
        g.restore();
      }
    }

    // The hit counter climbs through the strike shot.
    const counter = this.shot && this.shot.counter;
    if (counter) {
      const col = this.hits > 0 ? this.orbColors[(this.hits - 1) % this.orbColors.length] : d.theme.glow;
      drawText(g, 'HIT ' + this.hits, W - 22, 22, {
        scale: 2,
        color: col,
        align: 'right',
        shadow: '#000000',
      });
    }

    // A held frame over the blast, so the freeze reads as a stop.
    if (this.shot && this.shot.hold && t >= this.shot.from + 6 && t < this.shot.from + 13) {
      vfx.holdFrame(g, W, H, t, '#ffffff');
    }
  }

  // The state the common cinematic finish must apply.
  endState() {
    const a = this.a;
    const d = this.d;
    return {
      attacker: { x: clamp(a.x, WALL + 30, STAGE_W - WALL - 30), y: 0, facing: a.facing, state: 'idle' },
      defender: {
        x: clamp(d.x, WALL + 30, STAGE_W - WALL - 30),
        y: 0,
        facing: a.x >= d.x ? 1 : -1,
        state: 'knockdown',
        stun: TUNE.knockdownStun || 38,
      },
    };
  }
}
