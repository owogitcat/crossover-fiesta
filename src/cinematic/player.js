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
import { drawTalisman, drawStar, drawPuppet, drawDollArt, drawInkStampShape, drawRainbowDragon, RAINBOW } from '../vfx.js';
import { drawMirageChar } from '../mirage.js';
import { get as getBackdrop, NO_PARAMS } from './backdrops.js';

const TAU = Math.PI * 2;
const NO_LIST = [];

// A radial gradient centred on the origin, cached per canvas like the
// backdrop gradients. Callers translate it into place before they fill.
const RADIALS = new WeakMap();
function radial(g, key, r0, r1, stops) {
  let m = RADIALS.get(g);
  if (!m) {
    m = new Map();
    RADIALS.set(g, m);
  }
  let v = m.get(key);
  if (!v) {
    v = g.createRadialGradient(0, 0, r0, 0, 0, r1);
    for (let i = 0; i + 1 < stops.length; i += 2) v.addColorStop(stops[i], stops[i + 1]);
    m.set(key, v);
  }
  return v;
}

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
  // applyCamera passes (player, shot, k, t): k is shot progress, t is the frame.
  cuts(p, s, k, t) {
    const hit = p.lastHit(t);
    const i = hit < 0 ? 0 : hit;
    const c = CUTS[i % CUTS.length];
    const since = hit < 0 ? 9 : t - p.hitAt(i);
    const settle = clamp(since / 4, 0, 1);
    const whip = (1 - settle) * 22 * (i % 2 ? 1 : -1);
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
    this.blastShot = null;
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
    // Subtitle lines come from `lines` and from `subtitle` events in `events`.
    this.lines = [];
    if (Array.isArray(data.lines)) {
      for (let i = 0; i < data.lines.length; i++) this.lines.push(data.lines[i]);
    }
    if (Array.isArray(data.events)) {
      for (let i = 0; i < data.events.length; i++) {
        const e = data.events[i];
        if (e && e.type === 'subtitle' && e.text) this.lines.push(e);
      }
    }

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
    // Drifting snow for a shot that asks for it (draw.snow). Fixed table.
    this.snowFlakes = [];
    for (let i = 0; i < 64; i++) {
      this.snowFlakes.push({
        x: ((i * 131) % 760) - 380,
        y: (i * 67) % 290,
        sp: 0.45 + (i % 5) * 0.14,
        ph: i * 0.8,
        s: i % 6 === 0 ? 2 : 1,
      });
    }
    // Tumbling paper scraps and thread ends for a curtain-call (draw.scraps).
    this.scraps = [];
    for (let i = 0; i < 34; i++) {
      this.scraps.push({
        x: ((i * 149) % 760) - 380,
        y: (i * 73) % 300,
        sp: 0.25 + (i % 4) * 0.09,
        ph: i * 1.1,
        w: i % 3 === 0 ? 4 : 3,
        h: i % 4 === 0 ? 2 : 3,
        thread: i % 5 === 0,
      });
    }
    // Reused slots for animated backdrop params and the doll draw options.
    this.bparams = {};
    this.dollOpt = {
      dir: 1,
      weapon: null,
      palette: null,
      glow: 0,
      glint: 0,
      scale: 1,
      bob: 0,
      body: null,
      shade: null,
      edge: null,
      accent: null,
      anim: null,
      frame: 0,
      flash: 0,
      alpha: 1,
      spin: 0,
    };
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
    // Optional staging flags: mannequin art and the frozen block tint.
    const mannequin = !!this.data.mannequin;
    a.cinematicMannequin = mannequin;
    d.cinematicMannequin = mannequin;
    d.freezeTint = this.data.freezeTint || null;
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
    // A hit flash decays as it does in a fight, so the mannequin does not
    // stay white after the first hit.
    if (this.a.flash > 0) this.a.flash = Math.max(0, this.a.flash - 0.08);
    if (this.d.flash > 0) this.d.flash = Math.max(0, this.d.flash - 0.08);
    // Mannequin actors rebuild their pose from the shot's anim name and frame.
    if (this.data.mannequin) {
      if (typeof this.a.updatePose === 'function') this.a.updatePose(this.game);
      if (typeof this.d.updatePose === 'function') this.d.updatePose(this.game);
    }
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
    out.free = pose && pose.free;
    out.state = pose && pose.state;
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
    if (pa.state) a.state = pa.state;
    // A knocked down foe keeps the knockdown state; a shot may ask for
    // 'frozen' (the ice block) and clear it again by leaving the state out.
    if (!this.knocked) {
      if (pd.state) d.state = pd.state;
      else if (d.state === 'frozen') d.state = 'cinematic';
    }
    this.setAnim(a, pa, shot, t);
    // A knocked down foe holds the knockdown pose; the shot poses stop unless
    // the shot opts in with `free` (for a laid-out knockdown pose).
    if (!this.knocked || pd.free) this.setAnim(d, pd, shot, t);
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
    const glow = (this.data.theme && this.data.theme.glow) || '#ffffff';
    const color = hit.orb === undefined ? glow : this.orbColors[hit.orb];

    if (hit.big) {
      g.vfx.impactFrame('#ffffff', 1);
      g.camera.shake(15, 32);
      // The ring and the shards need the canvas, so they draw in drawWorld.
      // The blast belongs to the shot it lands in and stops on the next cut.
      this.blastT = this.t;
      this.blastShot = this.shot;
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
    const lines = this.lines || NO_LIST;
    let live = null;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (t >= l.at && t < l.at + (l.hold || 42)) live = l;
    }
    if (live !== this.line) {
      this.line = live;
      this.lineStart = t;
      // A pack that opts in (`voiceLines: true`) hears the recorded line that
      // matches the subtitle's `voice` id.
      if (live && live.voice && this.data.voiceLines && this.fx.sfx) {
        this.fx.sfx.voice(live.voice, this.a);
      }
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
        case 'petals':
          g.vfx.petalBurst(x, y, e.n || 18, e.colors || [e.color || this.data.theme.glow], { up: 1.4, spread: 2.6 });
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
      if (fn) fn(g, this.game, this.t - shot.from, this.backdropParams(b));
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

  // Backdrop params for this frame. `backdrop.keys` animates numbers from one
  // key to the next (curtain opening, freeze level); anything else is fixed.
  backdropParams(b) {
    const base = b.params || NO_PARAMS;
    if (!b.keys || !b.keys.length) return base;
    const bp = this.bparams;
    for (const k in bp) delete bp[k];
    for (const k in base) bp[k] = base[k];
    const ks = b.keys;
    let i0 = -1;
    for (let i = 0; i < ks.length; i++) if (ks[i].at <= this.t) i0 = i;
    if (i0 >= 0) {
      const k0 = ks[i0];
      const k1 = ks[i0 + 1];
      const raw = k1 ? clamp((this.t - k0.at) / Math.max(1, k1.at - k0.at), 0, 1) : 1;
      const e = raw * raw * (3 - 2 * raw);
      const p0 = k0.params || NO_PARAMS;
      const p1 = (k1 && k1.params) || NO_PARAMS;
      for (const k in p0) {
        const a = p0[k];
        const b2 = p1[k] === undefined ? a : p1[k];
        bp[k] = typeof a === 'number' && typeof b2 === 'number' ? lerp(a, b2, e) : a;
      }
    }
    return bp;
  }

  // World space, drawn after the backdrop and before the fighters.
  drawBehind(g) {
    const shot = this.shot;
    if (!shot) return;
    const d = shot.draw || {};
    if (d.ink) this.drawInkStamps(g, d.ink);
    if (d.qiRings) this.drawQiRings(g, d.qiRings);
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
    if (this.blastT >= 0 && this.shot === this.blastShot) {
      const age = this.t - this.blastT;
      if (age >= 0 && age < 56) {
        const vfx = this.game.vfx;
        const r = 24 + age * 3.4;
        vfx.shockwave(g, this.d.x, 46, Math.min(160, r), '#ffffff', Math.max(0, 1 - age / 56));
        if (age < 34) vfx.shatter(g, this.d.x, 48, 22, 90 + age * 2, age, '#ffffff');
      }
    }
    // Generic shot props (behind the actors): data lists of small procedural
    // drawings with a frame window, e.g. vines or a ring of lilies.
    if (d.props) this.drawProps(g, d.props, false);
    if (d.floorSeal) this.drawFloorSeal(g);
    if (d.chains) this.drawChains(g);
    if (d.sealBack) this.drawBackSeal(g);
    if (d.orbs) this.drawOrbs(g);
    if (d.talismanHold) {
      const a = this.a;
      drawTalisman(g, a.x + a.facing * 12, GROUND_LINE - 64, 8, 0.18, 1);
    }
    if (d.talismanRain) this.drawRain(g);
    if (d.dolls) this.drawDolls(g, d.dolls);
    if (d.strings) this.drawStrings(g, d.strings);
    if (d.dust) this.drawDust(g);
    if (d.snow) this.drawSnow(g);
    if (d.scraps) this.drawScraps(g);
    if (d.phantom) this.drawPhantom(g, d.phantom);
    if (d.dragon) this.drawDragon(g, d.dragon);
    if (d.mirages) this.drawMirages(g, d.mirages);
    // A monochrome wash, then the petals that stay coloured on top of it.
    if (d.desaturate) this.drawDesaturate(g, d.desaturate);
    if (d.petals) this.drawPetals(g, d.petals);
    if (d.zzz) this.drawZzz(g, d.zzz);
    if (d.cut) this.drawCut(g, d.cut);
    if (d.propsFront) this.drawProps(g, d.propsFront, true);
    // The beam draws last: it covers the fighters, as a huge beam must.
    if (d.beam) this.drawBeam(g, d.beam);
  }

  // Data-driven shot props. Each entry is { kind, x, y, from, to, ... } where
  // `x` may be 'attacker', 'defender' or a world x. Kinds are procedural and
  // shared by any cinematic: birds, turnWave, vines, lilyRing, beamFan.
  drawProps(g, list, front) {
    const t = this.t;
    const a = this.a;
    const d = this.d;
    const ground = GROUND_LINE;
    const resolve = (v, fallback) => (v === 'attacker' ? a.x : v === 'defender' ? d.x : typeof v === 'number' ? v : fallback);
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      const from = p.from === undefined ? 0 : p.from;
      const to = p.to === undefined ? this.data.frames : p.to;
      if (t < from || t > to) continue;
      const age = t - from;
      const left = to - t;
      const fade = Math.min(1, age / 10, left / 10);
      const px = resolve(p.x, d.x);
      const py = p.y === undefined ? 0 : p.y;
      const col = p.color || '#9dffbf';
      g.save();
      g.globalAlpha = Math.max(0, fade) * (p.alpha === undefined ? 1 : p.alpha);
      if (p.kind === 'birds') {
        // Small birds crossing the sky; they stop when `stopAt` passes.
        const n = p.n || 7;
        const moving = p.stopAt === undefined || t < p.stopAt;
        for (let k = 0; k < n; k++) {
          const bx = px - 260 + ((k * 67 + (moving ? age * 1.6 : (p.stopAt - from) * 1.6) + 40) % 560);
          const by = -140 + py + (k % 3) * 22 + Math.sin(t * 0.05 + k) * 5;
          const flap = Math.sin(t * 0.35 + k * 1.7) * 4;
          g.strokeStyle = p.color || '#3c4a55';
          g.lineWidth = 1.6;
          g.beginPath();
          g.moveTo(bx - 5, by - flap);
          g.quadraticCurveTo(bx - 2, by - 1, bx, by);
          g.quadraticCurveTo(bx + 2, by - 1, bx + 5, by - flap);
          g.stroke();
        }
      } else if (p.kind === 'turnWave') {
        // A soft ring rolling across the field as the flowers turn.
        const k = Math.min(1, age / Math.max(1, to - from));
        const rx = px - 120 + k * 240;
        g.strokeStyle = col;
        g.lineWidth = 2;
        g.globalAlpha *= 0.55 * (1 - k);
        g.beginPath();
        g.ellipse(rx, ground - 58, 60 + k * 100, 16 + k * 10, 0, 0, Math.PI * 2);
        g.stroke();
      } else if (p.kind === 'vines') {
        // Vines and thorns bursting from the ground and winding up the foe.
        const rise = Math.min(1, age / 16);
        const squeeze = Math.sin(t * 0.3) * 2;
        const n = p.n || 6;
        for (let k = 0; k < n; k++) {
          const dir = k % 2 ? 1 : -1;
          const baseX = px + dir * (10 + (k >> 1) * 14);
          const topY = ground - py - (72 + (k >> 1) * 10) * rise;
          g.strokeStyle = k % 3 === 0 ? (p.thorn || '#2f7a3a') : col;
          g.lineWidth = 4 - (k >> 1) * 0.6;
          g.beginPath();
          g.moveTo(baseX + dir * 26 * rise, ground - py);
          g.bezierCurveTo(
            baseX - dir * 18,
            ground - py - 30 * rise,
            px + dir * (24 - squeeze) + Math.sin(t * 0.2 + k) * 5,
            ground - py - 44 * rise,
            px + dir * 4,
            topY
          );
          g.stroke();
          // Leaf and thorn nubs.
          for (let m = 1; m <= 3; m++) {
            const my = ground - py - (18 + m * 16) * rise;
            if (my < topY) break;
            g.fillStyle = k % 3 === 0 ? '#c4122a' : '#6fd47a';
            g.beginPath();
            g.moveTo(px + dir * (10 - m), my);
            g.lineTo(px + dir * (22 - m), my - 4);
            g.lineTo(px + dir * (11 - m), my + 4);
            g.closePath();
            g.fill();
          }
        }
      } else if (p.kind === 'lilyRing') {
        // A ring of spider lilies around the foe; they burst at `burstAt`.
        const n = p.n || 7;
        const burstAt = p.burstAt === undefined ? 1e9 : p.burstAt;
        const open = Math.min(1, age / 18);
        const burst = t >= burstAt ? Math.min(1, (t - burstAt) / 14) : 0;
        for (let k = 0; k < n; k++) {
          const ang = (k / n) * Math.PI * 2 + 0.35;
          const rx = px + Math.cos(ang) * (52 + (p.r || 40)) * (0.5 + open * 0.5) * (1 + burst * 0.5);
          const ry = ground - py + 8 + Math.sin(ang) * 16;
          const sc = (0.8 + Math.sin(ang) * 0.25) * (1 + burst * 1.6);
          const flick = 0.7 + 0.3 * Math.sin(t * 0.25 + k);
          if (t >= burstAt) {
            g.fillStyle = `rgba(255,236,236,${0.8 * (1 - burst)})`;
            g.beginPath();
            g.arc(rx, ry - 14 * sc, 30 * sc, 0, Math.PI * 2);
            g.fill();
          }
          // Red petals and long stamens.
          g.strokeStyle = col;
          g.lineWidth = 2;
          for (let m = -2; m <= 2; m++) {
            const a2 = -Math.PI / 2 + m * 0.42;
            g.beginPath();
            g.moveTo(rx, ry);
            g.quadraticCurveTo(rx + Math.cos(a2) * 14 * sc, ry - 16 * sc, rx + Math.cos(a2) * 22 * sc, ry + Math.sin(a2) * 22 * sc);
            g.stroke();
          }
          g.fillStyle = `rgba(229,56,79,${flick})`;
          g.beginPath();
          g.arc(rx, ry - 6 * sc, 5 * sc, 0, Math.PI * 2);
          g.fill();
          g.strokeStyle = '#2f7a3a';
          g.lineWidth = 2;
          g.beginPath();
          g.moveTo(rx, ry + 6);
          g.lineTo(rx, ry - 4 * sc);
          g.stroke();
        }
        // Rising embers.
        if (t >= burstAt) {
          for (let k = 0; k < 12; k++) {
            const ex = px + Math.cos(k * 1.7) * (30 + (t - burstAt) * 3.4);
            const ey = ground - py - 10 - (t - burstAt) * (2.2 + (k % 3)) * 0.6;
            g.fillStyle = `rgba(255,150,120,${0.85 * (1 - burst)})`;
            g.beginPath();
            g.arc(ex, ey, 2.2, 0, Math.PI * 2);
            g.fill();
          }
        }
      } else if (p.kind === 'beamFan') {
        // Sunflowers all around the meadow converging on the target point.
        const n = p.n || 9;
        const grow = Math.min(1, age / 10);
        const col2 = p.color || '#ffd83a';
        for (let k = 0; k < n; k++) {
          const sx = px + (k - (n - 1) / 2) * 92;
          const sy = ground - 96 - (k % 3) * 22;
          const tx = px;
          const ty = ground - py;
          g.strokeStyle = col2;
          g.globalAlpha = Math.max(0, fade) * (0.5 + 0.3 * Math.sin(t * 0.4 + k));
          g.lineWidth = 3 + (k % 3) * 1.6;
          g.beginPath();
          g.moveTo(sx, sy);
          g.lineTo(lerp(sx, tx, grow), lerp(sy, ty, grow));
          g.stroke();
          g.globalAlpha = Math.max(0, fade);
          g.fillStyle = `rgba(255,246,190,${0.55 * grow})`;
          g.beginPath();
          g.arc(sx, sy, 13, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = col2;
          g.beginPath();
          g.arc(sx, sy, 7, 0, Math.PI * 2);
          g.fill();
        }
        // The convergence flare.
        const r = 16 + grow * 26 + Math.sin(t * 0.5) * 3;
        g.fillStyle = radial(g, `beamFanFlare|${col2}`, 0, r * 2.2, [0, 'rgba(255,255,255,0.95)', 0.35, 'rgba(255,232,150,0.6)', 1, 'rgba(255,216,58,0)']);
        g.save();
        g.translate(px, ground - py);
        g.fillRect(-r * 2.2, -r * 2.2, r * 4.4, r * 4.4);
        g.restore();
      } else if (p.kind === 'firePillar') {
        // A feather-flame column: three nested tongues over a base glow.
        const grow = Math.min(1, age / 8) * Math.min(1, left / 12 + 0.15);
        const hh = (p.h || 150) * grow;
        const ww = (p.w || 46);
        const outer = p.color || '#ff8a3c';
        const hot = p.core || '#fff3cc';
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.translate(px, ground - py);
        g.globalAlpha = 0.55 * grow;
        g.fillStyle = radial(g, 'propPillarGlow|' + outer, 4, ww * 2.6, [0, 'rgba(255,180,90,0.55)', 0.5, 'rgba(255,90,40,0.18)', 1, 'rgba(0,0,0,0)']);
        g.fillRect(-ww * 2.6, -ww * 2.6, ww * 5.2, ww * 5.2);
        const layers = [outer, '#ffb347', '#ffe08a', hot];
        for (let i = 0; i < 4; i++) {
          const k = 1 - i * 0.22;
          const bend = Math.sin(t * 0.3 + i * 1.7) * ww * 0.16;
          g.fillStyle = layers[i];
          g.globalAlpha = (0.55 + 0.35 * Math.sin(t * 0.24 + i)) * Math.min(1, age / 5);
          g.beginPath();
          g.moveTo(-ww * k * 0.5, 0);
          g.bezierCurveTo(-ww * k * 0.62, -hh * k * 0.4, bend - ww * k * 0.16, -hh * k * 0.72, bend * 1.6, -hh * k);
          g.bezierCurveTo(bend + ww * k * 0.26, -hh * k * 0.7, ww * k * 0.62, -hh * k * 0.38, ww * k * 0.52, 0);
          g.closePath();
          g.fill();
        }
        g.restore();
        g.globalAlpha = Math.max(0, fade);
      } else if (p.kind === 'featherFall') {
        // Ash feathers drifting down: tapered barbs with a quill line.
        const n = p.n || 18;
        const cols = p.colors || ['#ff9a3c', '#ffd25e', '#fff1dc', '#3a2a28'];
        const sp = p.speed || 0.5;
        for (let k = 0; k < n; k++) {
          const fx = px + Math.sin(k * 2.4 + t * 0.03) * (p.spread || 90);
          const fy = ground - py - 150 + ((k * 37 + age * sp * (0.7 + (k % 4) * 0.2)) % 190);
          const ang = Math.sin(t * 0.06 + k * 1.7) * 0.9 + 0.4;
          const len = 7 + (k % 3) * 3;
          g.save();
          g.translate(fx, fy);
          g.rotate(ang);
          g.globalAlpha = Math.max(0, fade) * (0.55 + 0.35 * Math.sin(t * 0.08 + k));
          g.fillStyle = cols[k % cols.length];
          g.beginPath();
          g.moveTo(-len, 0);
          g.quadraticCurveTo(0, -len * 0.42, len, 0);
          g.quadraticCurveTo(0, len * 0.42, -len, 0);
          g.fill();
          g.strokeStyle = 'rgba(20,10,8,0.55)';
          g.lineWidth = 0.7;
          g.beginPath();
          g.moveTo(-len, 0);
          g.lineTo(len, 0);
          g.stroke();
          g.restore();
        }
        g.globalAlpha = Math.max(0, fade);
      } else if (p.kind === 'burnLine') {
        // A glowing line on the floor or a wall: scorch marks, burning trails.
        const x2 = resolve(p.x2 === undefined ? p.x : p.x2, px);
        const y2 = ground - (p.y2 === undefined ? py : p.y2);
        const y1 = ground - py;
        const grow = Math.min(1, age / (p.grow || 10));
        const ex = lerp(px, x2, grow);
        const ey = lerp(y1, y2, grow);
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.lineCap = 'round';
        const flick = 0.65 + 0.35 * Math.sin(t * 0.4 + px * 0.05);
        g.strokeStyle = p.color || '#ff8a3c';
        g.globalAlpha = 0.35 * flick;
        g.lineWidth = (p.w || 14);
        g.beginPath();
        g.moveTo(px, y1);
        g.lineTo(ex, ey);
        g.stroke();
        g.globalAlpha = 0.85 * flick;
        g.lineWidth = (p.w || 14) * 0.4;
        g.beginPath();
        g.moveTo(px, y1);
        g.lineTo(ex, ey);
        g.stroke();
        g.strokeStyle = '#fff3cc';
        g.globalAlpha = 0.8 * flick;
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(px, y1);
        g.lineTo(ex, ey);
        g.stroke();
        g.restore();
        g.globalAlpha = Math.max(0, fade);
      } else if (p.kind === 'sealCircle') {
        // A ring of fire lines closing on the floor around the foe.
        const r = (p.r || 110) * Math.min(1, age / 22);
        const n = p.n || 8;
        const col2 = p.color || '#ffd25e';
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.lineCap = 'round';
        g.strokeStyle = col2;
        g.lineWidth = 2;
        g.globalAlpha = Math.max(0, fade) * (0.55 + 0.35 * Math.sin(t * 0.3));
        g.beginPath();
        g.ellipse(px, ground - py, r, r * 0.26, 0, 0, Math.PI * 2);
        g.stroke();
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2 + 0.3;
          const sx = px + Math.cos(a) * r;
          const sy = ground - py + Math.sin(a) * r * 0.26;
          g.beginPath();
          g.moveTo(sx, sy);
          g.lineTo(sx, sy - 12 - 6 * Math.sin(t * 0.4 + k));
          g.stroke();
          g.fillStyle = '#fff3cc';
          g.beginPath();
          g.arc(sx, sy, 2.4, 0, Math.PI * 2);
          g.fill();
        }
        g.restore();
        g.globalAlpha = Math.max(0, fade);
      } else if (p.kind === 'fireWings') {
        // A fan of fire feathers behind the attacker, opening with `spread`.
        const spread = p.spread === undefined ? 1 : clamp(p.spread, 0, 1);
        const open = Math.min(1, age / 14) * spread;
        const len = (p.len || 60) * (0.5 + 0.5 * open);
        const col2 = p.color || '#ff9a3c';
        const hot = p.hot || '#fff3cc';
        g.save();
        g.globalCompositeOperation = 'lighter';
        for (let side = -1; side <= 1; side += 2) {
          for (let k = 0; k < 8; k++) {
            const ang = -1.05 - k * 0.3 * open + Math.sin(t * 0.2 + k) * 0.05;
            const fl = len * (1 - k * 0.06) * (0.75 + 0.25 * Math.sin(t * 0.3 + k * 1.4));
            const tipX = px + side * Math.cos(ang + 1.3) * fl;
            const tipY = ground - py - Math.sin(ang + 1.3) * fl - 6;
            g.strokeStyle = k % 3 === 2 ? hot : k % 2 ? col2 : '#ff6a22';
            g.lineWidth = 4 - k * 0.28;
            g.globalAlpha = Math.max(0, fade) * (0.5 + 0.3 * Math.sin(t * 0.25 + k + side));
            g.beginPath();
            g.moveTo(px, ground - py);
            g.quadraticCurveTo(lerp(px, tipX, 0.55) + side * 4, lerp(ground - py, tipY, 0.5) - 8, tipX, tipY);
            g.stroke();
          }
        }
        g.restore();
        g.globalAlpha = Math.max(0, fade);
      } else if (p.kind === 'phoenix') {
        // A huge phoenix of fire, built feather by feather as it descends.
        const k = clamp((t - from) / Math.max(1, to - from), 0, 1);
        const sz = p.size || 1.2;
        const ox = px;
        const oy = ground - py + (1 - k) * 90 - 40;
        const gold = '#ffd25e';
        const hot = '#fffbe8';
        const inner = '#bfe6ff';
        g.save();
        g.translate(ox, oy);
        g.scale(sz, sz);
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = 0.9;
        g.fillStyle = radial(g, 'propPhoenixGlow', 8, 190, [0, 'rgba(255,248,220,0.75)', 0.35, 'rgba(255,190,90,0.35)', 1, 'rgba(255,120,40,0)']);
        g.fillRect(-190, -190, 380, 380);
        // Two wings: nine feathers each, outer ones appear later.
        for (let side = -1; side <= 1; side += 2) {
          for (let j = 0; j < 9; j++) {
            if (k < 0.12 + j * 0.07) continue;
            const ang = -0.5 - j * 0.22 - k * 0.12;
            const len = 112 - j * 7;
            const bx = side * (10 + j * 6);
            const by = -8 + j * 3;
            const tipX = bx + side * Math.cos(ang) * len;
            const tipY = by + Math.sin(ang) * len;
            g.fillStyle = j < 2 ? inner : j % 2 ? gold : '#ff9a3c';
            g.globalAlpha = 0.5 + 0.35 * Math.sin(t * 0.3 + j + side);
            g.beginPath();
            g.moveTo(bx, by);
            g.quadraticCurveTo((bx + tipX) / 2, (by + tipY) / 2 - 14, tipX, tipY);
            g.quadraticCurveTo((bx + tipX) / 2, (by + tipY) / 2 + 8, bx, by);
            g.fill();
            g.strokeStyle = hot;
            g.lineWidth = 1.4;
            g.beginPath();
            g.moveTo(bx, by);
            g.lineTo(tipX, tipY);
            g.stroke();
          }
        }
        // Body, head, inner blue flame and trailing tail feathers.
        g.globalAlpha = 0.9;
        g.fillStyle = gold;
        g.beginPath();
        g.ellipse(0, 0, 26, 16, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = hot;
        g.beginPath();
        g.ellipse(0, -2, 13, 9, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = inner;
        g.beginPath();
        g.ellipse(0, -1, 6, 4, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = gold;
        g.beginPath();
        g.ellipse(0, -22, 10, 8, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = hot;
        g.beginPath();
        g.moveTo(-3, -26);
        g.lineTo(0, -42);
        g.lineTo(4, -26);
        g.closePath();
        g.fill();
        for (let j = 0; j < 5; j++) {
          g.strokeStyle = j % 2 ? gold : '#ff9a3c';
          g.lineWidth = 3;
          g.globalAlpha = 0.6;
          g.beginPath();
          g.moveTo(0, 12);
          g.quadraticCurveTo((j - 2) * 16, 44, (j - 2) * 26 + Math.sin(t * 0.2 + j) * 8, 86);
          g.stroke();
        }
        g.restore();
        g.globalAlpha = Math.max(0, fade);
      } else if (p.kind === 'bloomPile') {
        // Flowers grown over a fallen foe: a soft mound of petals and blooms.
        const grow = Math.min(1, age / 22);
        const n = p.n || 14;
        for (let k = 0; k < n; k++) {
          const bx = px + Math.sin(k * 2.4) * 54 * grow;
          const by = ground - py - 6 - ((k * 13) % 26) * grow;
          const br = (8 + (k % 4) * 3) * grow;
          g.fillStyle = p.colors ? p.colors[k % p.colors.length] : '#ffd6e7';
          g.beginPath();
          for (let m = 0; m < 5; m++) {
            const a3 = (m / 5) * Math.PI * 2 + k;
            g.ellipse(bx + Math.cos(a3) * br * 0.5, by + Math.sin(a3) * br * 0.35, br * 0.6, br * 0.3, a3, 0, Math.PI * 2);
          }
          g.fill();
          g.fillStyle = '#9dffbf';
          g.beginPath();
          g.arc(bx, by, br * 0.2, 0, Math.PI * 2);
          g.fill();
        }
      } else if (p.kind === 'appleRain') {
        // Apples falling from a shaken tree. `slowFrom`/`slowTo` pin a slow
        // motion window: full speed before it, a slow drift inside it. An
        // apple that reaches the floor lies there with a little squash.
        const n = p.n || 24;
        const cols = p.colors || ['#e5382e', '#7bc043', '#ffd34d'];
        const spread = p.spread || 150;
        const slowF = p.slowFrom === undefined ? from : p.slowFrom;
        const slowT = p.slowTo === undefined ? to : p.slowTo;
        const fast = Math.max(0, Math.min(t, slowF) - from);
        const slow = Math.max(0, Math.min(t, slowT) - slowF);
        const fall = fast * 8 + slow * 3;
        for (let k = 0; k < n; k++) {
          const seed = (k * 53) % 97;
          const start = -30 - (seed % 70);
          const land = ground - 8 - (k % 3) * 6;
          const y = Math.min(land, start + fall * (0.82 + (k % 5) * 0.06));
          const landed = y >= land - 0.01;
          const ax = px + ((k * 37) % (2 * spread)) - spread + Math.sin(t * 0.03 + k) * 4;
          const r = 5 + (k % 3) * 0.7;
          g.save();
          g.translate(ax, y);
          g.rotate(landed ? (k % 5) * 0.6 : (fall * 0.06 + k) * (k % 2 ? 1 : -1));
          if (landed) g.scale(1.16, 0.8);
          g.fillStyle = cols[k % cols.length];
          g.beginPath();
          g.arc(0, 0, r, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = 'rgba(0,0,0,0.22)';
          g.beginPath();
          g.arc(r * 0.28, r * 0.3, r * 0.62, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = 'rgba(255,255,255,0.62)';
          g.beginPath();
          g.ellipse(-r * 0.34, -r * 0.36, r * 0.26, r * 0.17, -0.6, 0, Math.PI * 2);
          g.fill();
          g.strokeStyle = '#5a3a22';
          g.lineWidth = 1.2;
          g.beginPath();
          g.moveTo(0, -r * 0.85);
          g.lineTo(1.6, -r * 1.35);
          g.stroke();
          g.fillStyle = '#7bc043';
          g.beginPath();
          g.ellipse(3.4, -r * 1.15, r * 0.42, r * 0.2, -0.5, 0, Math.PI * 2);
          g.fill();
          g.restore();
        }
      } else if (p.kind === 'stampede') {
        // Wooden apple carts and barrels rolling left across the floor, with a
        // dust cloud behind the wheels. `x` is the lead cart's start position.
        const n = p.n || 5;
        const sp = p.speed || 3.2;
        const sc = p.scale || 1;
        const dustCol = p.dust || 'rgba(222,184,122,0.4)';
        const cols = p.colors || ['#e5382e', '#7bc043', '#ffd34d'];
        for (let k = 0; k < n; k++) {
          const x = px - k * 32 - (k % 2) * 16 - age * sp * (0.86 + (k % 3) * 0.1);
          const bob = Math.sin(age * 0.55 + k * 1.3) * 1.6 * sc;
          const gy = ground - py + bob;
          g.save();
          g.translate(x, gy);
          g.scale(sc, sc);
          g.fillStyle = dustCol;
          for (let m = 0; m < 3; m++) {
            g.beginPath();
            g.ellipse(22 + m * 10, -4 - m * 2, 11 - m * 2, 6 - m, 0, 0, Math.PI * 2);
            g.fill();
          }
          if (k % 3 === 2) {
            // A barrel on its side, rolling.
            g.rotate(-age * 0.3 - k);
            g.fillStyle = '#8a5a2c';
            g.fillRect(-13, -10, 26, 20);
            g.fillStyle = '#5a3a22';
            g.fillRect(-13, -8, 26, 2.4);
            g.fillRect(-13, 4, 26, 2.4);
            g.fillStyle = '#b98a52';
            g.beginPath();
            g.ellipse(13, 0, 4, 10, 0, 0, Math.PI * 2);
            g.fill();
          } else {
            // A cart: plank body, two wheels and a heap of apples.
            g.fillStyle = '#a9682f';
            g.fillRect(-24, -24, 48, 20);
            g.fillStyle = '#7a4820';
            for (let m = 0; m < 4; m++) g.fillRect(-22 + m * 12, -24, 2, 20);
            g.fillRect(-26, -28, 52, 4);
            for (let m = 0; m < 6; m++) {
              g.fillStyle = cols[(m + k) % cols.length];
              g.beginPath();
              g.arc(-15 + m * 6.4, -30 - (m % 2) * 3, 4.6, 0, Math.PI * 2);
              g.fill();
            }
            g.fillStyle = '#4a2f1e';
            for (let s = -1; s <= 1; s += 2) {
              g.beginPath();
              g.arc(s * 13, -2, 7.5, 0, Math.PI * 2);
              g.fill();
              g.strokeStyle = '#c9a24a';
              g.lineWidth = 1.3;
              g.beginPath();
              g.moveTo(s * 13 - 5 * Math.cos(age * 0.4), -2 - 5 * Math.sin(age * 0.4));
              g.lineTo(s * 13 + 5 * Math.cos(age * 0.4), -2 + 5 * Math.sin(age * 0.4));
              g.stroke();
            }
          }
          g.restore();
        }
      } else if (p.kind === 'strawBurst') {
        // Juice drops and straw strands thrown out from one point and falling.
        const cols = p.colors || ['#e5382e', '#7bc043', '#ffd34d'];
        const straw = p.straw || ['#f2d27a', '#e8c06a', '#c9a24a'];
        const n = p.n || 26;
        const k = clamp((t - from) / Math.max(1, to - from), 0, 1);
        const ease = 1 - (1 - k) * (1 - k);
        const ox = px;
        const oy = ground - py;
        for (let i = 0; i < n; i++) {
          const ang = i * 2.399 + 0.4;
          const sp = 34 + (i % 5) * 16;
          const dx = Math.cos(ang) * sp * ease;
          const dy = Math.sin(ang) * sp * ease * 0.8 - 20 * ease + 46 * k * k;
          const a = Math.max(0, 1 - k);
          if (i % 3 === 0) {
            g.save();
            g.translate(ox + dx, oy + dy);
            g.rotate(ang + k * 3 * (i % 2 ? 1 : -1));
            g.globalAlpha = Math.max(0, fade) * a;
            g.strokeStyle = straw[i % straw.length];
            g.lineWidth = 2;
            g.beginPath();
            g.moveTo(-7, 0);
            g.lineTo(7, 0);
            g.stroke();
            g.restore();
            g.globalAlpha = Math.max(0, fade);
          } else {
            g.globalAlpha = Math.max(0, fade) * a;
            g.fillStyle = cols[i % cols.length];
            g.beginPath();
            g.arc(ox + dx, oy + dy, 2 + (i % 3) * 1.2, 0, Math.PI * 2);
            g.fill();
            g.globalAlpha = Math.max(0, fade);
          }
        }
      } else if (p.kind === 'glint') {
        // A star-shaped hat-tip glint: four rays around a hot core.
        const life = p.life || 16;
        const k = clamp(age / life, 0, 1);
        const s = (0.4 + Math.sin(k * Math.PI) * 0.9) * (p.size || 1);
        const gx = px;
        const gy = ground - py;
        const c = p.color || '#fff3c4';
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = radial(g, 'propGlint|' + c, 0, 34 * s, [0, 'rgba(255,255,255,0.95)', 0.35, 'rgba(255,236,170,0.55)', 1, 'rgba(255,200,90,0)']);
        g.translate(gx, gy);
        g.fillRect(-34 * s, -34 * s, 68 * s, 68 * s);
        g.fillStyle = '#ffffff';
        g.globalAlpha = Math.max(0, 1 - k * 0.6);
        for (let i = 0; i < 2; i++) {
          const len = 22 * s;
          const wid = 2.4 * s;
          g.save();
          g.rotate((i * Math.PI) / 2 + k * 0.5);
          g.beginPath();
          g.moveTo(-len, 0);
          g.lineTo(0, -wid);
          g.lineTo(len, 0);
          g.lineTo(0, wid);
          g.closePath();
          g.fill();
          g.restore();
        }
        g.restore();
        g.globalAlpha = Math.max(0, fade);
      }
      g.restore();
    }
  }

  // A procedural spirit half for a cinematic shot: a pink core in a cyan halo,
  // with a ghost tail. `merge` 0..1 pulls it into the attacker's pose.
  drawPhantom(g, cfg) {
    const t = this.t;
    const a = this.a;
    const pal = (a.char && a.char.palette) || {};
    const x = anchorX(this, cfg.x || 'attacker', a.x) + (cfg.dx || 0);
    const y = GROUND_LINE - (cfg.y === undefined ? 58 : cfg.y);
    const k = cfg.merge === undefined ? 0 : clamp(cfg.merge, 0, 1);
    const px = Math.round(lerp(x, a.x, k));
    const py = Math.round(lerp(y, GROUND_LINE - 58, k));
    const core = cfg.core || pal.accent || '#ffb6d5';
    const glow = cfg.color || pal.ghost || '#d8fbff';
    const alpha = cfg.alpha === undefined ? 1 : cfg.alpha;
    g.save();
    g.globalAlpha = alpha * (1 - k * 0.55);
    for (let i = 1; i <= 5; i++) {
      g.globalAlpha = alpha * (0.28 - i * 0.035);
      g.fillStyle = glow;
      g.beginPath();
      g.ellipse(px - a.facing * i * 5, py + i * 4 + Math.sin(t * 0.1 + i) * 2, 7 - i, 10 - i, 0, 0, TAU);
      g.fill();
    }
    g.globalAlpha = alpha * 0.22;
    g.fillStyle = glow;
    g.beginPath();
    g.arc(px, py, 20 + Math.sin(t * 0.09) * 2, 0, TAU);
    g.fill();
    g.globalAlpha = alpha * 0.7;
    g.strokeStyle = glow;
    g.lineWidth = 1;
    g.beginPath();
    g.arc(px, py, 13, 0, TAU);
    g.stroke();
    g.globalAlpha = alpha;
    g.fillStyle = core;
    g.beginPath();
    g.arc(px, py, 8, 0, TAU);
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(px - 1, py - 1, 3, 0, TAU);
    g.fill();
    g.restore();
  }

  // Shimmering copies of the attacker. Each entry is a frozen pose with a
  // position, an optional path and a lifetime.
  drawMirages(g, list) {
    const t = this.t;
    const a = this.a;
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      if (m.at !== undefined && t < m.at) continue;
      if (m.until !== undefined && t >= m.until) continue;
      let x = m.x;
      let y = m.y === undefined ? 0 : m.y;
      if (m.keys && m.keys.length) {
        let i0 = -1;
        for (let n = 0; n < m.keys.length; n++) if (m.keys[n].at <= t) i0 = n;
        if (i0 < 0) {
          x = m.keys[0].x;
          y = m.keys[0].y === undefined ? 0 : m.keys[0].y;
        } else {
          const k0 = m.keys[i0];
          const k1 = m.keys[i0 + 1];
          const raw = k1 ? clamp((t - k0.at) / Math.max(1, k1.at - k0.at), 0, 1) : 1;
          const e = raw * raw * (3 - 2 * raw);
          x = k1 ? lerp(k0.x, k1.x, e) : k0.x;
          y = k1 ? lerp(k0.y === undefined ? 0 : k0.y, k1.y === undefined ? 0 : k1.y, e) : (k0.y || 0);
        }
      }
      drawMirageChar(g, a.char, x, y, m.facing || a.facing, t + i * 7, {
        anim: m.anim || 'idle',
        frame: m.frame === undefined ? t * 0.12 : m.frame,
        alpha: m.alpha === undefined ? 0.62 : m.alpha,
        scale: m.scale === undefined ? 1 : m.scale,
        palette: a.palette || 0,
      });
    }
  }

  // Ink-brush stance stamps (a leaping tiger or a crane with spreading wings)
  // drawn behind the fighters. Each fades in, holds and fades out.
  drawInkStamps(g, list) {
    const t = this.t;
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if (s.at !== undefined && t < s.at) continue;
      if (s.until !== undefined && t >= s.until) continue;
      const start = s.at === undefined ? 0 : s.at;
      const end = s.until === undefined ? 99999 : s.until;
      const a = clamp((t - start) / 8, 0, 1) * clamp((end - t) / 14, 0, 1) * (s.alpha === undefined ? 0.85 : s.alpha);
      const x = anchorX(this, s.x === undefined ? 'attacker' : s.x, this.a.x) + (s.dx || 0);
      drawInkStampShape(g, x, GROUND_LINE - (s.y || 0), s.shape || 'tiger', s.size || 1, s.dir || -this.a.facing, a, s.color, s.glow);
    }
  }

  // Rings of qi rising from the floor around a fighter: a soft additive glow,
  // a crisp coloured ring and a short white highlight arc.
  drawQiRings(g, cfg) {
    const t = this.t;
    const start = cfg.at === undefined ? this.shot.from : cfg.at;
    if (t < start) return;
    if (cfg.until !== undefined && t >= cfg.until) return;
    const x = anchorX(this, cfg.x || 'attacker', this.a.x) + (cfg.dx || 0);
    const n = cfg.count || 6;
    const every = cfg.every || 9;
    const life = cfg.life || 34;
    const colors = cfg.colors;
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      const born = start + i * every;
      if (t < born) continue;
      const age = (t - born) % life;
      const k = age / life;
      const y = 4 + k * (cfg.rise || 104);
      const rx = (cfg.rx || 34) + k * 16;
      const ry = 7 + k * 3;
      const wob = Math.sin(t * 0.11 + i * 1.7) * 0.06;
      const col = colors ? colors[i % colors.length] : cfg.color || RAINBOW[i % RAINBOW.length];
      const fade = Math.sin(k * Math.PI) * clamp((cfg.until === undefined ? 1 : cfg.until - t) / 10, 0, 1);
      g.strokeStyle = col;
      g.globalAlpha = fade * 0.35;
      g.lineWidth = 5 + (1 - k) * 4;
      g.beginPath();
      g.ellipse(x, GROUND_LINE - y, rx, ry, wob, 0, TAU);
      g.stroke();
      g.globalAlpha = fade * 0.9;
      g.lineWidth = 1.3 + (1 - k) * 1.1;
      g.beginPath();
      g.ellipse(x, GROUND_LINE - y, rx, ry, wob, 0, TAU);
      g.stroke();
      g.strokeStyle = '#ffffff';
      g.globalAlpha = fade * 0.85;
      g.lineWidth = 1;
      g.beginPath();
      g.ellipse(x, GROUND_LINE - y, rx, ry, wob, -2.4 + i * 0.4, -1.3 + i * 0.4);
      g.stroke();
    }
    g.restore();
  }

  // Floating Z glyphs for a nap or the sleepy aftermath.
  drawZzz(g, cfg) {
    const t = this.t;
    const start = cfg.at === undefined ? this.shot.from : cfg.at;
    if (t < start) return;
    if (cfg.until !== undefined && t >= cfg.until) return;
    const x = anchorX(this, cfg.x || 'attacker', this.a.x) + (cfg.dx || 0);
    const baseY = GROUND_LINE - (cfg.y === undefined ? 70 : cfg.y);
    const n = cfg.count || 3;
    const every = cfg.every || 8;
    const life = cfg.life || 28;
    const rise = cfg.rise || 26;
    const spread = cfg.spread === undefined ? 12 : cfg.spread;
    const fadeOut = clamp((cfg.until === undefined ? 1 : cfg.until - t) / 12, 0, 1);
    g.save();
    for (let i = 0; i < n; i++) {
      const age = t - (start + i * every);
      if (age < 0 || age >= life) continue;
      const phase = age / life;
      const zx = x + Math.sin(phase * Math.PI * 1.4 + i * 1.7 + t * 0.02) * spread * (0.4 + phase);
      const zy = baseY - phase * rise;
      const a = Math.sin(phase * Math.PI) * fadeOut * (cfg.alpha === undefined ? 0.95 : cfg.alpha);
      if (a <= 0.02) continue;
      const sc = i % 2 === 0 ? 2 : 1;
      drawText(g, 'Z', Math.round(zx), Math.round(zy), {
        scale: sc,
        color: cfg.color || '#f6fbff',
        align: 'center',
        shadow: '#241a4a',
        alpha: a,
      });
    }
    g.restore();
  }

  // A rainbow dragon: either spiralling up around a fighter, or launched across
  // the stage along the attacker's facing.
  drawDragon(g, cfg) {
    const t = this.t;
    if (t < cfg.at) return;
    if (cfg.until !== undefined && t >= cfg.until) return;
    const end = cfg.to === undefined ? cfg.at + 56 : cfg.to;
    const k = clamp((t - cfg.at) / Math.max(1, end - cfg.at), 0, 1);
    const e = k * k * (3 - 2 * k);
    const alpha = clamp((cfg.until === undefined ? 1 : cfg.until - t) / 12, 0, 1) * clamp((t - cfg.at + 1) / 4, 0, 1);
    if (cfg.mode === 'launch') {
      const a = this.a;
      const x0 = a.x + (cfg.offset === undefined ? 26 : cfg.offset) * a.facing;
      const x1 = anchorX(this, cfg.toX === undefined ? 'defender' : cfg.toX, this.d.x);
      const x = lerp(x0, x1, e);
      drawRainbowDragon(g, {
        mode: 'sweep', x, y: (cfg.y === undefined ? 58 : cfg.y) + (this.d.y || 0),
        dir: cfg.dir || a.facing, len: cfg.len || 150, amp: cfg.amp || 18,
        scale: cfg.scale || 1.4, width: cfg.width || 9, t: t * 0.9, alpha,
      });
      return;
    }
    const a = this.a;
    const bx = a.x + (cfg.dx || 0);
    const by = a.y + (cfg.y === undefined ? 8 : cfg.y);
    drawRainbowDragon(g, {
      x: bx + Math.sin(t * 0.24) * 34, y: by,
      len: (cfg.len || 136) * (0.35 + 0.65 * k), amp: cfg.amp || 44,
      scale: cfg.scale || 1, width: cfg.width || 7, t, alpha,
    });
  }

  // A monochrome wash. Canvas blend modes do the desaturation; the petals are
  // drawn after this, so they keep their colour.
  drawDesaturate(g, cfg) {
    const cam = this.game.camera;
    const x0 = Math.round(cam.x - 380);
    g.save();
    g.globalCompositeOperation = 'saturation';
    g.globalAlpha = cfg.amount === undefined ? 0.9 : cfg.amount;
    g.fillStyle = '#808080';
    g.fillRect(x0, -180, 760, 460);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 0.12;
    g.fillStyle = '#9fb0bd';
    g.fillRect(x0, -180, 760, 460);
    g.restore();
  }

  // Falling cherry petals. A fixed table keeps the same frame the same.
  drawPetals(g, cfg) {
    const t = cfg.freeze ? (cfg.freezeAt === undefined ? this.shot.from : cfg.freezeAt) : this.t;
    const cam = this.game.camera;
    const n = cfg.count || 46;
    const colors = cfg.colors || ['#ffd6e7', '#fff5fa', '#ff9ec4'];
    const speed = cfg.speed === undefined ? 0.55 : cfg.speed;
    g.save();
    for (let i = 0; i < n; i++) {
      const seed = i * 137.5;
      const x = cam.x + ((seed % 760) - 380) + Math.sin(t * 0.03 + i) * 14;
      const y = ((i * 53 + t * speed * (0.6 + (i % 4) * 0.18)) % 300) - 10;
      const s = 2 + (i % 3);
      g.globalAlpha = 0.55 + 0.35 * Math.abs(Math.sin(t * 0.04 + i));
      g.fillStyle = colors[i % colors.length];
      g.save();
      g.translate(Math.round(x), Math.round(y));
      g.rotate(t * 0.02 + i);
      g.scale(0.45 + 0.55 * Math.abs(Math.sin(t * 0.05 + i)), 1);
      g.beginPath();
      g.moveTo(0, -s * 1.5);
      g.bezierCurveTo(s * 1.5, -s * 0.7, s * 1.1, s * 0.9, 0, s * 1.4);
      g.bezierCurveTo(-s * 1.2, s * 0.8, -s * 1.4, -s * 0.6, 0, -s * 1.5);
      g.fill();
      g.restore();
    }
    g.restore();
  }

  // A single white cut across the frame, with a short hold.
  drawCut(g, cfg) {
    const t = this.t;
    const at = cfg.at === undefined ? this.shot.from : cfg.at;
    if (t < at) return;
    const age = t - at;
    const hold = cfg.hold === undefined ? 10 : cfg.hold;
    const a = age < 2 ? age / 2 : age < hold ? 1 : Math.max(0, 1 - (age - hold) / 10);
    if (a <= 0) return;
    const cam = this.game.camera;
    const x0 = cam.x - 380;
    const y0 = cfg.y === undefined ? 120 : cfg.y;
    const slope = cfg.slope === undefined ? 0.32 : cfg.slope;
    g.save();
    g.globalAlpha = a;
    g.strokeStyle = cfg.color || '#ffffff';
    g.lineWidth = cfg.width || 3;
    g.shadowColor = cfg.color || '#ffffff';
    g.shadowBlur = 12;
    g.beginPath();
    g.moveTo(x0 - 20, y0 - slope * 400);
    g.lineTo(x0 + 780, y0 + slope * 400);
    g.stroke();
    g.globalAlpha = a * 0.5;
    g.lineWidth = (cfg.width || 3) * 3;
    g.stroke();
    g.restore();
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

  // Drifting snow across the frame, for a shot with draw.snow.
  drawSnow(g) {
    const t = this.t;
    const cam = this.game.camera;
    g.save();
    for (let i = 0; i < this.snowFlakes.length; i++) {
      const p = this.snowFlakes[i];
      const y = (p.y + t * p.sp * 0.7) % 290;
      const x = cam.x + p.x + Math.sin(t * 0.03 + p.ph) * 9;
      g.globalAlpha = 0.55 + 0.35 * Math.abs(Math.sin(t * 0.04 + i));
      g.fillStyle = i % 4 === 0 ? '#bfefff' : '#ffffff';
      g.fillRect(Math.round(x), Math.round(y), p.s, p.s);
    }
    g.restore();
  }

  // A cast of string puppets. When the attacker's pack ships doll art
  // (familiarSprites), each doll draws with those sprites; a pack without art
  // falls back to the shared procedural doll (vfx.drawPuppet). Each entry has
  // x and height y (above the floor), optional `keys` for path animation,
  // `anim` (sprite animation name), `rate`/`animAt` (sprite frame timing),
  // `weapon` (procedural fallback only), `string`, `glint`, `at`, `until` and
  // `glowAt` (white charge before a finale explosion).
  drawDolls(g, list) {
    const t = this.t;
    const pal = (this.a.char && this.a.char.palette) || null;
    const spr = (this.a.char && this.a.char.familiarSprites) || (this.d.char && this.d.char.familiarSprites) || null;
    const o = this.dollOpt;
    o.body = pal && pal.body;
    o.shade = pal && pal.shade;
    o.edge = pal && pal.edge;
    o.accent = (pal && pal.accent) || '#ffd25e';
    for (let i = 0; i < list.length; i++) {
      const dl = list[i];
      if (dl.at !== undefined && t < dl.at) continue;
      if (dl.until !== undefined && t >= dl.until) continue;
      let x = dl.x;
      let y = dl.y;
      const keys = dl.keys;
      if (keys && keys.length) {
        let i0 = -1;
        for (let n = 0; n < keys.length; n++) if (keys[n].at <= t) i0 = n;
        if (i0 < 0) {
          x = keys[0].x;
          y = keys[0].y;
        } else {
          const k0 = keys[i0];
          const k1 = keys[i0 + 1];
          const raw = k1 ? clamp((t - k0.at) / Math.max(1, k1.at - k0.at), 0, 1) : 1;
          const e = raw * raw * (3 - 2 * raw);
          x = k1 ? lerp(k0.x, k1.x, e) : k0.x;
          y = k1 ? lerp(k0.y, k1.y, e) : k0.y;
        }
      }
      const px = Math.round(x);
      const feet = GROUND_LINE - Math.round(y);
      // Sprite dolls are drawn around their centre, 24 px above the hem mark.
      const useArt = !!(spr && spr.anims);
      const py = useArt ? feet - 24 : feet;
      if (dl.string) {
        g.save();
        g.strokeStyle = dl.string === true ? 'rgba(232,240,255,0.55)' : dl.string;
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(px, -220);
        g.lineTo(px, useArt ? py - 22 : py - 42);
        g.stroke();
        g.restore();
      }
      let glow = dl.white || 0;
      if (dl.glowAt !== undefined && t >= dl.glowAt) glow = Math.max(glow, clamp((t - dl.glowAt) / 8, 0, 1));
      o.dir = dl.dir || 1;
      o.weapon = dl.weapon || null;
      o.glow = glow;
      // Sprite dolls read best at 0.8 of their field size in a crowded cast.
      o.scale = dl.scale === undefined ? (useArt ? 0.8 : 1) : dl.scale;
      o.bob = dl.hang ? Math.sin(t * 0.05 + i * 1.3) * 1.5 : 0;
      if (useArt) {
        const baseAt = dl.animAt !== undefined ? dl.animAt : dl.at !== undefined ? dl.at : 0;
        o.anim = dl.anim || 'idle';
        o.frame = dl.rate !== undefined ? Math.max(0, t - baseAt) * dl.rate : t * 0.12 + i * 3;
        o.flash = 0;
        o.alpha = 1;
        o.spin = 0;
        drawDollArt(g, spr, px, py, o);
      } else {
        o.glint = dl.glint ? 0.55 + 0.45 * Math.sin(t * 0.22 + i * 1.7) : 0;
        drawPuppet(g, px, py, o);
      }
    }
  }

  // Silver threads that rise from the attacker's hands out of the frame.
  drawStrings(g, cfg) {
    const t = this.t;
    const n = cfg.n || 4;
    const x = anchorX(this, cfg.x || 'attacker', this.a.x) + (cfg.dx || 0);
    const y0 = cfg.y === undefined ? 62 : cfg.y;
    const spread = cfg.spread === undefined ? 8 : cfg.spread;
    const top = cfg.top === undefined ? 600 : cfg.top;
    const color = cfg.color || 'rgba(232,240,255,0.6)';
    g.save();
    g.strokeStyle = color;
    g.lineWidth = 1;
    for (let i = 0; i < n; i++) {
      const off = (i - (n - 1) / 2) * spread;
      const sway = Math.sin(t * 0.06 + i * 1.4) * 2;
      const hx = x + off;
      const hy = GROUND_LINE - y0 - (i % 2) * 3;
      g.beginPath();
      g.moveTo(Math.round(hx), Math.round(hy));
      g.lineTo(Math.round(hx + off * 1.8 + sway), GROUND_LINE - top);
      g.stroke();
    }
    g.restore();
  }

  // Paper scraps and thread ends drifting down after a show (draw.scraps).
  drawScraps(g) {
    const t = this.t;
    const cam = this.game.camera;
    const pal = (this.a.char && this.a.char.palette) || {};
    g.save();
    for (let i = 0; i < this.scraps.length; i++) {
      const p = this.scraps[i];
      const y = ((p.y + t * p.sp * 0.9) % 310) - 16;
      const x = cam.x + p.x + Math.sin(t * 0.025 + p.ph) * 14;
      if (p.thread) {
        g.globalAlpha = 0.55;
        g.strokeStyle = '#dfe8ff';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(Math.round(x), Math.round(y));
        g.lineTo(Math.round(x + 3), Math.round(y + 9));
        g.lineTo(Math.round(x - 1), Math.round(y + 15));
        g.stroke();
      } else {
        g.globalAlpha = 0.85;
        g.fillStyle = i % 4 === 0 ? pal.accent || '#ffd25e' : i % 4 === 1 ? '#f6ecd4' : i % 4 === 2 ? '#9fd0ff' : '#ffffff';
        const wob = Math.abs(Math.sin(t * 0.08 + p.ph));
        g.fillRect(Math.round(x), Math.round(y), Math.round(p.w * (0.4 + 0.6 * wob)), p.h);
      }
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
      // Widen the cut-in plate to fit the move name.
      const nameW = textWidth(d.name || '', 2);
      const cw = Math.min(W - 16, Math.max(320, 128 + nameW + 26));
      vfx.cutIn(g, 8, 22, cw, 74, {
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
        // A subtitle may carry a register tag (SWEET / WICKED). The tag tints
        // the line and shows on the right; it is presentation only.
        const reg = this.line.register ? String(this.line.register).toUpperCase() : null;
        const regCol = reg === 'WICKED' ? '#ff8a97' : reg === 'SWEET' ? '#ffd6e7' : d.theme.glow;
        g.save();
        g.globalAlpha = a;
        g.fillStyle = 'rgba(4,8,11,0.74)';
        g.fillRect(0, top, W, 24 + (rows.length - 1) * 14);
        g.fillStyle = regCol;
        g.fillRect(0, top, W, 1);
        for (let i = 0; i < rows.length; i++) {
          drawText(g, rows[i], W / 2, top + 6 + i * 14, {
            scale: 2,
            color: reg ? regCol : '#f2fbff',
            align: 'center',
            shadow: '#000000',
          });
        }
        if (reg) drawText(g, `[${reg}]`, W - 8, top + 6, { scale: 1, color: regCol, align: 'right', shadow: '#000000' });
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

    // A data-driven overlay counter (ammo, stock, anything). `values` is a
    // list of { at, v } steps; the last step at or before t wins.
    const oc = this.shot && this.shot.draw && this.shot.draw.overlayCounter;
    if (oc && Array.isArray(oc.values)) {
      let cur = null;
      for (let i = 0; i < oc.values.length; i++) {
        if (t >= oc.values[i].at) cur = oc.values[i];
      }
      if (cur) {
        const age = t - cur.at;
        const fresh = age < 4 ? 1 + (4 - age) * 0.06 : 1;
        const col = oc.color || d.theme.glow;
        const cx2 = oc.x === undefined ? 20 : oc.x;
        const cy2 = oc.y === undefined ? 20 : oc.y;
        const text = (oc.label ? oc.label + ' ' : '') + cur.v;
        g.save();
        g.globalAlpha = 0.82;
        g.fillStyle = 'rgba(4,8,11,0.62)';
        g.fillRect(cx2 - 6, cy2 - 4, textWidth(text, 2) + 20, 24);
        if (fresh > 1.02) {
          g.globalAlpha = 0.35;
          g.fillStyle = col;
          g.fillRect(cx2 - 6, cy2 - 4, textWidth(text, 2) + 20, 24);
        }
        g.globalAlpha = 1;
        g.restore();
        drawText(g, text, cx2, cy2, {
          scale: 2,
          color: cur.v === 0 ? '#ffffff' : col,
          align: 'left',
          shadow: '#000000',
        });
        // A row of pips under the number, so the count reads at a glance.
        const pips = oc.pips === undefined ? 6 : oc.pips;
        for (let i = 0; i < pips; i++) {
          g.fillStyle = i < cur.v ? col : 'rgba(255,255,255,0.18)';
          g.fillRect(cx2 + i * 9, cy2 + 22, 6, 4);
        }
      }
    }

    // A held frame over the blast, so the freeze reads as a stop. `holdAt` can
    // pin the hold to an impact frame instead of the start of the shot.
    if (this.shot && (this.shot.hold || this.shot.holdAt !== undefined)) {
      const hs = this.shot.holdAt !== undefined ? this.shot.holdAt : this.shot.from + 6;
      const hl = this.shot.holdLen !== undefined ? this.shot.holdLen : 7;
      if (t >= hs && t < hs + hl) vfx.holdFrame(g, W, H, t, '#ffffff');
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
        freezeImmune: this.data.freezeImmune || 0,
      },
    };
  }
}
