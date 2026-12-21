// Fujiwara fire: a pooled, procedural VFX system driven by `vfxProfile.fire`
// in a character pack. Nothing in this file names a fighter: a pack lists its
// palette, its move trails and its wing colours, and the engine draws them.
//
//   "vfxProfile": {
//     "fire": {
//       "phoenixState": "phoenix",
//       "palette": { "core": "#fffbe8", "gold": "#ffe08a", "orange": "#ff9a3c", "crimson": "#e8381f", "ash": "#3a2a28" },
//       "phoenix": { "core": "#ffffff", "gold": "#fff3c0", "inner": "#bfe6ff", "orange": "#ffd25e", "crimson": "#ff9a3c", "ash": "#6a5a4e" },
//       "trails": { "jS": { "fx": "diveTrail", "every": 1 }, "SP2": { "fx": "wake", "every": 1 } },
//       "landFlame": ["jS"],
//       "wings": { "segments": 10, "len": 46, "idle": 0.55, "flare": 1 }
//     }
//   }
//
// Identity: flame licks shaped like feathers (tapered curved body, quill line,
// barbs), embers that drift down like feathers, five colour tiers (white-hot
// core, pale gold, orange, crimson, dark ash), buoyancy and curl drift.
// There is no bloom post pass in this engine, so the molten core is faked
// with layered additive sprites (prebaked glow + 3 stacked feather bodies).
//
// Quality tiers cap particles: ultra 400, high 250, medium 120, low 40.

import { GROUND_LINE, STAGE_W, WALL } from './config.js';
import { artFor } from './character.js';

const PAL_BASE = { core: '#fffbe8', gold: '#ffe08a', orange: '#ff9a3c', crimson: '#e8381f', ash: '#3a2a28', glow: '#ff9a3c' };
const PAL_GOLD = { core: '#ffffff', gold: '#fff3c0', inner: '#bfe6ff', orange: '#ffd25e', crimson: '#ff9a3c', ash: '#6a5a4e', glow: '#ffd86a' };
const CAPS = { ultra: 400, high: 250, medium: 120, low: 40, off: 0 };
const SCORCH_CAPS = { ultra: 180, high: 180, medium: 120, low: 60, off: 0 };

const HAS_DOM = typeof document !== 'undefined' && !!document.createElement;

// Prebaked soft glow sprites, one per colour. The fallback (headless, no
// canvas) is null and the draw code skips the glow layer.
const glowCache = new Map();
function glowSprite(color) {
  if (!HAS_DOM) return null;
  let c = glowCache.get(color);
  if (c) return c;
  try {
    c = document.createElement('canvas');
    c.width = c.height = 32;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(16, 16, 1, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,255,255,0.95)');
    gr.addColorStop(0.25, hexA(color, 0.8));
    gr.addColorStop(0.6, hexA(color, 0.28));
    gr.addColorStop(1, hexA(color, 0));
    g.fillStyle = gr;
    g.fillRect(0, 0, 32, 32);
  } catch (err) {
    c = null;
  }
  glowCache.set(color, c);
  return c;
}

function hexA(hex, a) {
  const h = (hex || '#ffffff').replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r},${g},${b},${a})`;
}

function mixHex(a, b, t) {
  const pa = parseInt((a || '#ffffff').replace('#', ''), 16);
  const pb = parseInt((b || '#000000').replace('#', ''), 16);
  const r = Math.round(((pa >> 16) & 255) * (1 - t) + ((pb >> 16) & 255) * t);
  const g = Math.round(((pa >> 8) & 255) * (1 - t) + ((pb >> 8) & 255) * t);
  const bl = Math.round((pa & 255) * (1 - t) + (pb & 255) * t);
  return `rgb(${r},${g},${bl})`;
}

function wallFace(side) {
  return side < 0 ? WALL + 18 : STAGE_W - WALL - 18;
}

export class FireSystem {
  constructor() {
    this.quality = 'high';
    this.partCap = CAPS.high;
    this.scorchCap = SCORCH_CAPS.high;
    this.parts = [];
    for (let i = 0; i < 400; i++) {
      this.parts.push({
        on: false, x: 0, y: 0, vx: 0, vy: 0, g: 0, drag: 0.97, life: 0, max: 1, size: 10,
        ang: 0, rotV: 0, curlD: 0, curlP: 0, curlA: 0.04, kind: 0, gold: false, alpha: 1, bright: 0,
      });
    }
    this.partCursor = 0;
    this.active = 0;
    this.rng = 0x9e3779b9;
    this.time = 0;
    // Persistent scorch: a ring buffer of floor marks and wall marks. Each
    // glows red-gold and cools to charcoal over 180 frames.
    this.scorch = [];
    for (let i = 0; i < 180; i++) this.scorch.push({ on: false, x: 0, y: 0, kind: 0, size: 10, age: 0, life: 180, side: 0 });
    this.scorchCursor = 0;
    // Wall-run lines last the round: { side, x, y0, y1, age }.
    this.wallLines = [];
    // One-shot shapes: pillars, rings, streaks, flares, halos.
    this.shots = [];
    // Per-fighter wing state and burn state.
    this.wings = new Map();
    this.flare = new Map();
    this.burn = new Map();
    // Frame-cost accounting for the VFX report.
    this.stats = { frames: 0, drawMs: 0, peakParts: 0, drawn: 0, effects: 0, perEffect: {} };
    this.mask = null;
    if (!HAS_DOM) this.partCap = 400;
  }

  setQuality(level) {
    this.quality = level || 'high';
    this.partCap = CAPS[this.quality] === undefined ? CAPS.high : CAPS[this.quality];
    this.scorchCap = SCORCH_CAPS[this.quality] === undefined ? SCORCH_CAPS.high : SCORCH_CAPS[this.quality];
    if (this.quality === 'off') {
      this.clearAll();
    }
  }

  clearAll() {
    for (const p of this.parts) p.on = false;
    this.active = 0;
    for (const s of this.scorch) s.on = false;
    this.wallLines.length = 0;
    this.shots.length = 0;
    this.burn.clear();
    this.flare.clear();
  }

  resetRound() {
    this.clearAll();
    this.burn.clear();
  }

  rand() {
    this.rng = (this.rng * 1664525 + 1013904223) >>> 0;
    return this.rng / 4294967296;
  }

  pal(gold) {
    return gold ? PAL_GOLD : PAL_BASE;
  }

  cost(name, ms) {
    const s = this.stats;
    s.effects++;
    if (!s.perEffect[name]) s.perEffect[name] = { calls: 0, ms: 0 };
    s.perEffect[name].calls++;
    s.perEffect[name].ms += ms;
  }

  // ---------------------------------------------------------------- particles

  spawn(o) {
    const cap = Math.min(this.partCap, this.parts.length);
    if (cap <= 0) return null;
    let p = null;
    for (let n = 0; n < cap; n++) {
      const q = this.parts[this.partCursor];
      this.partCursor = (this.partCursor + 1) % cap;
      if (!q.on) {
        p = q;
        break;
      }
    }
    // At the cap the new particle is dropped: the cap is the frame budget.
    if (!p) return null;
    p.on = true;
    p.x = o.x;
    p.y = o.y;
    p.vx = o.vx === undefined ? 0 : o.vx;
    p.vy = o.vy === undefined ? 0.5 : o.vy;
    p.g = o.g === undefined ? 0.03 : o.g;
    p.drag = o.drag === undefined ? 0.975 : o.drag;
    p.max = o.life === undefined ? 30 : o.life;
    p.life = p.max;
    p.size = o.size === undefined ? 10 : o.size;
    p.ang = o.ang === undefined ? 0 : o.ang;
    p.rotV = o.rotV === undefined ? 0 : o.rotV;
    p.curlD = o.curlD === undefined ? (this.rand() * 2 - 1) : o.curlD;
    p.curlP = this.rand() * 6.283;
    p.curlA = o.curlA === undefined ? 0.045 : o.curlA;
    p.kind = o.kind || 0; // 0 feather lick, 1 ember, 2 ash feather, 3 spark
    p.gold = !!o.gold;
    p.alpha = o.alpha === undefined ? 1 : o.alpha;
    p.bright = o.bright || 0;
    this.active++;
    return p;
  }

  // A feather-shaped flame lick. `size` is roughly half its length in px.
  lick(x, y, o = {}) {
    return this.spawn({
      x, y, kind: 0, size: o.size || 9,
      vx: o.vx === undefined ? (this.rand() - 0.5) * 0.5 : o.vx,
      vy: o.vy === undefined ? 1.1 + this.rand() * 1.2 : o.vy,
      g: o.g === undefined ? -0.012 - this.rand() * 0.02 : o.g,
      drag: 0.965, life: o.life || 22 + Math.floor(this.rand() * 14),
      ang: o.ang === undefined ? (this.rand() - 0.5) * 0.5 : o.ang,
      rotV: o.rotV === undefined ? (this.rand() - 0.5) * 0.05 : o.rotV,
      curlD: o.curlD, gold: o.gold, alpha: o.alpha, bright: o.bright,
    });
  }

  // An ember that drifts DOWN like a falling feather.
  ember(x, y, o = {}) {
    return this.spawn({
      x, y, kind: 1, size: o.size || 3.2,
      vx: o.vx === undefined ? (this.rand() - 0.5) * 0.9 : o.vx,
      vy: o.vy === undefined ? 0.2 + this.rand() * 0.6 : o.vy,
      g: o.g === undefined ? 0.035 + this.rand() * 0.03 : o.g,
      drag: 0.985, life: o.life || 40 + Math.floor(this.rand() * 40),
      ang: this.rand() * 6.28, rotV: (this.rand() - 0.5) * 0.12, gold: o.gold, alpha: o.alpha,
    });
  }

  // A dark ash feather that falls slowly and fades (Phoenix state, afterglow).
  ash(x, y, o = {}) {
    return this.spawn({
      x, y, kind: 2, size: o.size || 7,
      vx: o.vx === undefined ? (this.rand() - 0.5) * 0.7 : o.vx,
      vy: o.vy === undefined ? -0.1 : o.vy,
      g: 0.02, drag: 0.985, life: o.life || 70 + Math.floor(this.rand() * 50),
      ang: this.rand() * 6.28, rotV: (this.rand() - 0.5) * 0.07, gold: o.gold, alpha: o.alpha,
    });
  }

  // ---------------------------------------------------------------- scorch

  scorchAdd(x, y, kind, size, side = 0) {
    if (this.scorchCap <= 0) return;
    const s = this.scorch[this.scorchCursor % this.scorchCap];
    this.scorchCursor++;
    s.on = true;
    s.x = x;
    s.y = y;
    s.kind = kind; // 0 floor, 1 wall
    s.size = size || 12;
    s.side = side;
    s.age = 0;
    s.life = 180;
  }

  wallLineAdd(side, y0, y1) {
    const x = wallFace(side);
    // Merge with a nearby line on the same wall so the list stays short.
    for (const w of this.wallLines) {
      if (w.side === side && Math.min(w.y1, y1) >= Math.max(w.y0, y0) - 8) {
        w.y0 = Math.min(w.y0, y0);
        w.y1 = Math.max(w.y1, y1);
        return;
      }
    }
    this.wallLines.push({ side, x, y0, y1, age: 0 });
    if (this.wallLines.length > 24) this.wallLines.shift();
  }

  // ---------------------------------------------------------------- effects

  // Generic one-shot effect, by name. Used by events, the gallery and the
  // debug lab, so every fire effect can be triggered on its own.
  effect(name, x, y, o = {}) {
    const t0 = typeof performance !== 'undefined' && performance.now ? performance.now() : 0;
    const gold = !!o.gold;
    const dir = o.dir === undefined ? 1 : o.dir;
    switch (name) {
      case 'ignite': {
        // First stack: an ignition flare on the body.
        this.shots.push({ kind: 'flare', x, y, age: 0, dur: 18, r: 34, gold });
        for (let i = 0; i < 7; i++) this.lick(x + (this.rand() - 0.5) * 22, y - 20 + this.rand() * 34, { gold, size: 8 + this.rand() * 6, vy: 1.2 + this.rand() * 1.2, life: 20 + Math.floor(this.rand() * 10) });
        break;
      }
      case 'burnTick': {
        const n = o.stacks || 1;
        for (let i = 0; i < 1 + n; i++) this.lick(x + (this.rand() - 0.5) * 18, y - 14 + this.rand() * 30, { gold, size: 5 + this.rand() * 5, vy: 1 + this.rand(), life: 14 + Math.floor(this.rand() * 10), alpha: 0.85 });
        break;
      }
      case 'detonate': {
        // Consuming burn stacks: bright core flash, feather ring, ring + light.
        this.shots.push({ kind: 'flare', x, y, age: 0, dur: 22, r: 62, gold: true });
        this.shots.push({ kind: 'ring', x, y, age: 0, dur: 22, r0: 10, r1: 92, gold: true });
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * 6.283 + this.rand() * 0.3;
          this.lick(x + Math.cos(a) * 6, y + Math.sin(a) * 6, { vx: Math.cos(a) * (2.6 + this.rand() * 1.8), vy: Math.sin(a) * (2.2 + this.rand() * 1.4) + 0.6, g: 0.02, size: 10 + this.rand() * 7, life: 22 + Math.floor(this.rand() * 12), gold: true });
        }
        for (let i = 0; i < 8; i++) this.ember(x + (this.rand() - 0.5) * 30, y + (this.rand() - 0.5) * 24, { gold: true });
        this.addLight(x, y, 110, gold ? PAL_GOLD.glow : PAL_BASE.glow, 1, 14);
        break;
      }
      case 'featherBurst': {
        const n = o.count || 9;
        for (let i = 0; i < n; i++) {
          const a = -0.5 - this.rand() * 2.1;
          this.lick(x + (this.rand() - 0.5) * 10, y + (this.rand() - 0.5) * 10, { vx: Math.cos(a) * (1.8 + this.rand()), vy: Math.sin(a) * (1.6 + this.rand()) + 1.0, size: 7 + this.rand() * 5, life: 20 + Math.floor(this.rand() * 12), gold, bright: 0.5 });
        }
        for (let i = 0; i < Math.ceil(n / 3); i++) this.ember(x, y + 4, { gold, vy: 1.4 + this.rand() });
        break;
      }
      case 'vaultWhiff': {
        for (let i = 0; i < 5; i++) this.ember(x + (this.rand() - 0.5) * 16, y, { gold, vy: 0.8 });
        break;
      }
      case 'vanish': {
        // Ashen Step: a column of flame where she stood and where she lands.
        this.shots.push({ kind: 'pillar', x, y: 0, age: 0, dur: 24, w: 34, h: 120, gold });
        for (let i = 0; i < 16; i++) this.lick(x + (this.rand() - 0.5) * 26, 8 + this.rand() * 20, { vx: (this.rand() - 0.5) * 1.1, vy: 2.2 + this.rand() * 2.2, g: -0.02, size: 9 + this.rand() * 8, life: 20 + Math.floor(this.rand() * 14), gold });
        for (let i = 0; i < 6; i++) this.ash(x + (this.rand() - 0.5) * 24, 60 + this.rand() * 50, { gold, vy: 0.4 });
        this.addLight(x, 50, 100, PAL_BASE.glow, 0.95, 14);
        break;
      }
      case 'burst': {
        // Phoenix Flare: a ring of feather licks racing outward.
        this.shots.push({ kind: 'ring', x, y: 50, age: 0, dur: 26, r0: 14, r1: 120, gold: true });
        for (let i = 0; i < 20; i++) {
          const a = (i / 20) * 6.283;
          this.lick(x + Math.cos(a) * 10, 50 + Math.sin(a) * 12, { vx: Math.cos(a) * 3.4, vy: Math.sin(a) * 2.8 + 0.8, g: 0.012, size: 10 + this.rand() * 6, life: 22 + Math.floor(this.rand() * 12), gold: true, bright: 0.6 });
        }
        this.addLight(x, 50, 130, PAL_GOLD.glow, 1, 16);
        break;
      }
      case 'stateActivate': {
        // NOT OVER YET: a gold flare with wings, feathers and ash.
        this.shots.push({ kind: 'ring', x, y: 52, age: 0, dur: 34, r0: 12, r1: 150, gold: true });
        this.shots.push({ kind: 'flare', x, y: 52, age: 0, dur: 30, r: 88, gold: true });
        for (let i = 0; i < 26; i++) {
          const a = (i / 26) * 6.283 + this.rand() * 0.2;
          this.lick(x + Math.cos(a) * 12, 52 + Math.sin(a) * 16, { vx: Math.cos(a) * (2.2 + this.rand() * 2.4), vy: Math.sin(a) * (2 + this.rand() * 1.6) + 1.4, g: 0.01, size: 11 + this.rand() * 8, life: 28 + Math.floor(this.rand() * 18), gold: true, bright: 0.7 });
        }
        for (let i = 0; i < 10; i++) this.ash(x + (this.rand() - 0.5) * 50, 70 + this.rand() * 70, { gold: true });
        this.scorchAdd(x, 0, 0, 30);
        this.addLight(x, 60, 170, PAL_GOLD.glow, 1, 20);
        break;
      }
      case 'halo': {
        this.shots.push({ kind: 'halo', x, y, age: 0, dur: 46, r: o.r || 46, gold: true });
        break;
      }
      case 'pillar': {
        // Flame Pillar: an eruption 95 px ahead, plus ground fire sparks.
        this.shots.push({ kind: 'pillar', x, y: 0, age: 0, dur: 30, w: 52, h: 170, gold });
        for (let i = 0; i < 22; i++) this.lick(x + (this.rand() - 0.5) * 44, 4 + this.rand() * 20, { vx: (this.rand() - 0.5) * 1.4, vy: 3.2 + this.rand() * 3.4, g: -0.03, size: 11 + this.rand() * 9, life: 24 + Math.floor(this.rand() * 18), gold, bright: 0.5 });
        for (let i = 0; i < 8; i++) this.ember(x + (this.rand() - 0.5) * 50, 40 + this.rand() * 90, { gold, vy: 1.5 + this.rand() * 1.6 });
        this.scorchAdd(x, 0, 0, 34);
        this.addLight(x, 60, 150, PAL_BASE.glow, 1, 18);
        break;
      }
      case 'groundFire': {
        // The 90-frame field left by Flame Pillar (drawn from the projectile
        // list too; this is the ignition puff).
        this.shots.push({ kind: 'ground', x, y: 0, age: 0, dur: 90, w: o.w || 150, gold });
        for (let i = 0; i < 10; i++) this.lick(x + (this.rand() - 0.5) * 110, 4 + this.rand() * 12, { vx: (this.rand() - 0.5) * 0.8, vy: 1.6 + this.rand() * 1.6, size: 8 + this.rand() * 6, life: 24 + Math.floor(this.rand() * 16), gold });
        this.addLight(x, 24, 110, PAL_BASE.glow, 0.9, 22);
        break;
      }
      case 'fieldTick': {
        for (let i = 0; i < 3; i++) this.lick(x + (this.rand() - 0.5) * 120, 6 + this.rand() * 10, { vy: 1.8 + this.rand() * 1.4, size: 7 + this.rand() * 5, life: 18 + Math.floor(this.rand() * 10), gold });
        break;
      }
      case 'moltenStreak': {
        // Slide: a molten streak along the floor, cooling to charcoal.
        this.scorchAdd(x, 0, 0, 16);
        for (let i = 0; i < 3; i++) this.lick(x + (this.rand() - 0.5) * 12, 3 + this.rand() * 6, { vx: -dir * (0.6 + this.rand()), vy: 0.9 + this.rand() * 0.9, size: 7 + this.rand() * 5, life: 18 + Math.floor(this.rand() * 10), gold });
        this.shots.push({ kind: 'streak', x, y: 3, age: 0, dur: 16, len: 34, dir, gold });
        break;
      }
      case 'footScorch': {
        this.scorchAdd(x, 0, 0, 10);
        this.lick(x, 4, { vy: 0.9, size: 5 + this.rand() * 3, life: 14, alpha: 0.8, gold });
        break;
      }
      case 'emberRing': {
        this.shots.push({ kind: 'ring', x, y, age: 0, dur: 18, r0: 8, r1: 40, gold });
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * 6.283;
          this.ember(x + Math.cos(a) * 8, y + Math.sin(a) * 8, { vx: Math.cos(a) * 1.7, vy: Math.sin(a) * 1.2, gold });
        }
        break;
      }
      case 'diveTrail': {
        for (let i = 0; i < 2; i++) this.lick(x + (this.rand() - 0.5) * 16, y + 10 + this.rand() * 26, { vx: -dir * 0.6, vy: 0.8 + this.rand(), size: 9 + this.rand() * 6, life: 18 + Math.floor(this.rand() * 10), gold, bright: 0.4 });
        break;
      }
      case 'diveLand': {
        this.scorchAdd(x, 0, 0, 26);
        this.shots.push({ kind: 'flare', x, y: 10, age: 0, dur: 16, r: 46, gold });
        for (let i = 0; i < 10; i++) this.lick(x + (this.rand() - 0.5) * 40, 4 + this.rand() * 10, { vx: (this.rand() - 0.5) * 2.2, vy: 1.4 + this.rand() * 1.8, size: 8 + this.rand() * 6, life: 18 + Math.floor(this.rand() * 12), gold });
        this.addLight(x, 24, 90, gold ? PAL_GOLD.glow : PAL_BASE.glow, 0.9, 12);
        break;
      }
      case 'rise': {
        // Rising kick / spring: feathers streaming up from the feet.
        for (let i = 0; i < 2; i++) this.lick(x + (this.rand() - 0.5) * 22, y + this.rand() * 26, { vx: (this.rand() - 0.5) * 0.7, vy: 1.8 + this.rand() * 1.8, g: -0.02, size: 9 + this.rand() * 6, life: 18 + Math.floor(this.rand() * 12), gold, bright: 0.5 });
        this.addLight(x, y + 20, 70, gold ? PAL_GOLD.glow : PAL_BASE.glow, 0.75, 8);
        break;
      }
      case 'wake': {
        // Inferno Run: the flame wake behind her sprint.
        this.lick(x - dir * 14 + (this.rand() - 0.5) * 8, 4 + this.rand() * 10, { vx: -dir * (1.2 + this.rand() * 1.2), vy: 1.3 + this.rand() * 1.8, size: 12 + this.rand() * 9, life: 22 + Math.floor(this.rand() * 14), gold, bright: 0.6 });
        this.lick(x - dir * 22, 8 + this.rand() * 26, { vx: -dir * 0.8, vy: 1.2 + this.rand() * 1.2, size: 9 + this.rand() * 6, life: 18 + Math.floor(this.rand() * 10), gold });
        if (o.frame % 4 === 0) this.scorchAdd(x, 0, 0, 14);
        this.addLight(x, 30, 90, gold ? PAL_GOLD.glow : PAL_BASE.glow, 0.9, 8);
        break;
      }
      case 'tell': {
        // The 22-frame tell: a pulsing ring of embers under her feet.
        this.shots.push({ kind: 'ring', x, y: 6, age: 0, dur: 22, r0: 10, r1: 56, gold });
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * 6.283;
          this.ember(x + Math.cos(a) * 16, 6 + Math.abs(Math.sin(a)) * 8, { vx: Math.cos(a) * 1.4, vy: 0.6, gold });
        }
        break;
      }
      case 'wallKick': {
        this.lick(x + dir * 4, y + 20, { vx: dir * 1.2, vy: 1.2, size: 9 + this.rand() * 5, life: 16 + Math.floor(this.rand() * 8), gold, bright: 0.4 });
        this.scorchAdd(x, Math.max(20, y + 20), 1, 16, dir > 0 ? 0 : 1);
        break;
      }
      case 'wallRun': {
        for (let i = 0; i < 2; i++) this.lick(x + dir * 6, y + 6 + this.rand() * 20, { vx: dir * 0.5 + (this.rand() - 0.5) * 0.5, vy: 1.4 + this.rand() * 1.4, size: 8 + this.rand() * 6, life: 16 + Math.floor(this.rand() * 10), gold, bright: 0.4 });
        this.addLight(x + dir * 10, y + 20, 80, PAL_BASE.glow, 0.8, 8);
        break;
      }
      case 'ashRain': {
        const n = o.count || 4;
        for (let i = 0; i < n; i++) this.ash(x + (this.rand() - 0.5) * 70, y + 30 + this.rand() * 60, { gold: true });
        break;
      }
      case 'sparkle': {
        for (let i = 0; i < 4; i++) this.ember(x + (this.rand() - 0.5) * 16, y + (this.rand() - 0.5) * 16, { gold: true, vy: 0.8 + this.rand() });
        break;
      }
      default:
        break;
    }
    const ms = (typeof performance !== 'undefined' && performance.now ? performance.now() : 0) - t0;
    this.cost(name, ms);
    return true;
  }

  addLight(x, y, r, color, i, life) {
    const vfx = this.vfx;
    if (vfx && vfx.addLight) vfx.addLight(x, y, r, color, i, life);
  }

  // ---------------------------------------------------------------- events

  // Every profileEvent from a pack with `vfxProfile.fire` lands here.
  handle(game, owner, event, data) {
    if (!owner || !owner.char) return;
    const fire = owner.char.vfxProfile && owner.char.vfxProfile.fire;
    if (!fire || !this.vfx) return;
    const d = data || {};
    const gold = !!(owner.activeStates && fire.phoenixState && owner.activeStates[fire.phoenixState]);
    const dir = d.dir === undefined ? owner.facing : d.dir;
    const x = d.x === undefined ? owner.x : d.x;
    const y = d.y === undefined ? (owner.y || 0) + 46 : d.y;
    switch (event) {
      case 'attackTick': {
        const m = d.move;
        if (!m) break;
        const frame = d.frame || 0;
        const tr = fire.trails && fire.trails[m.id];
        if (tr && frame >= (tr.from === undefined ? 0 : tr.from) && frame <= (tr.to === undefined ? m.total : tr.to) && frame % (tr.every || 1) === 0) {
          this.effect(tr.fx, owner.x + owner.facing * (tr.dx === undefined ? 0 : tr.dx), Math.max(0, owner.y) + (tr.dy === undefined ? 0 : tr.dy), { gold, dir: owner.facing, owner, move: m, frame });
        }
        if (m.parkour && m.parkour.wallRun && frame < (m.parkour.wallRun.frames || 0) && frame % 2 === 0) {
          this.effect('wallRun', owner.x, owner.y + 20, { gold, dir: -owner.facing, owner });
        }
        const evs = fire.moveEvents && fire.moveEvents[m.id];
        if (evs) {
          for (const e of evs) {
            if (e.frame === frame) this.effect(e.fx, owner.x + owner.facing * (e.dx || 0), owner.y + (e.dy || 0), { gold, dir: owner.facing, owner, move: m, w: e.w });
          }
        }
        break;
      }
      case 'parkour': {
        const p = d.parkour || {};
        if (p.hop) this.effect('footScorch', owner.x, 0, { gold, dir });
        if (p.airFlip) this.effect('emberRing', x, y, { gold, dir });
        break;
      }
      case 'airflip':
        this.effect('emberRing', x, y, { gold, dir });
        break;
      case 'airflipRefund':
        this.effect('sparkle', x, y + 30, { gold, dir });
        break;
      case 'parkourBounce':
        this.effect('featherBurst', x, y + 20, { gold, dir, count: 10 });
        break;
      case 'parkourLand': {
        if (owner.airParkour || owner.state === 'landing') this.effect('footScorch', owner.x, 0, { gold, dir });
        break;
      }
      case 'cling':
        this.effect('featherBurst', x + (d.side || 1) * -8, y, { gold, dir: -(d.side || 1) * 0, count: 4 });
        break;
      case 'clingDrop':
        this.effect('vaultWhiff', x, y, { gold, dir });
        break;
      case 'vanish': {
        this.effect('vanish', x, 0, { gold, dir, color: d.color });
        break;
      }
      case 'warpArrive': {
        this.effect('vanish', owner.x, 0, { gold, dir: owner.facing });
        break;
      }
      case 'burst':
        this.effect('burst', x, 50, { gold: true, dir });
        break;
      case 'stateActivate': {
        this.flare.set(owner, 32);
        for (const f of [game.p1, game.p2]) this.flare.set(f, 32);
        this.effect('stateActivate', owner.x, 0, { gold: true, dir: owner.facing });
        break;
      }
      case 'stateTick': {
        if (owner.animClock % 6 === 0) this.effect('halo', owner.x, owner.y + 52, { gold: true, r: 46 });
        if (owner.animClock % 5 === 0) this.effect('ashRain', owner.x, owner.y + 70, { gold: true, count: 1 });
        if (owner.animClock % 4 === 0) this.lick(owner.x + (this.rand() - 0.5) * 26, owner.y + 46 + this.rand() * 30, { gold: true, size: 7 + this.rand() * 5, vy: 0.9 + this.rand() * 0.9, life: 20 + Math.floor(this.rand() * 12), g: -0.012 });
        this.addLight(owner.x, owner.y + 54, 74 + Math.sin(owner.animClock * 0.2) * 8, PAL_GOLD.glow, 0.55, 8);
        break;
      }
      case 'detonate':
        this.effect('detonate', x, y, { gold: d.stacks >= 3 || gold, dir, count: d.stacks });
        break;
      case 'fieldTick':
        this.effect('fieldTick', x, y, { gold, dir });
        break;
      case 'moveLand': {
        const ids = fire.landFlame || [];
        if (ids.includes(owner.move ? owner.move.id : d.id)) this.effect('diveLand', owner.x, 0, { gold, dir: owner.facing });
        break;
      }
      case 'wallRebound':
        this.effect('pillar', x, 0, { gold, dir, w: 30 });
        this.shots.push({ kind: 'flare', x, y: y + 20, age: 0, dur: 18, r: 54, gold: true });
        break;
      case 'passThrough':
        break;
      default:
        break;
    }
  }

  // Burn status visuals. Called from the generic status system (statusFx).
  statusFx(f, def, event, info) {
    if (!def || def.kind !== 'dot' || !def.fire) return;
    let b = this.burn.get(f);
    if (!b) {
      b = { stacks: 0, timer: 0, sil: null, silAt: -999, facing: 1, ign: 0, emit: 0, idx: 0 };
      this.burn.set(f, b);
    }
    const book = f.statusBook;
    b.stacks = (book && book.stacks[def.id]) || 0;
    b.timer = (book && book.timers[def.id]) || 0;
    const src = book && book.srcs[def.id];
    const fire = src && src.char && src.char.vfxProfile && src.char.vfxProfile.fire;
    const gold = !!(src && fire && src.activeStates && fire.phoenixState && src.activeStates[fire.phoenixState]);
    if (event === 'ignite') {
      b.ign = 1;
      b.silAt = -999;
      const y = f.y + 48;
      this.effect('ignite', f.x, y, { gold, stacks: info && info.stacks });
    } else if (event === 'add') {
      b.ign = Math.max(b.ign, 0.6);
      this.effect('ignite', f.x, f.y + 48, { gold });
    } else if (event === 'tick') {
      const y = f.y + 30 + this.rand() * 44;
      this.effect('burnTick', f.x, y, { gold, stacks: info && info.stacks });
    } else if (event === 'expire') {
      for (let i = 0; i < 4; i++) this.ash(f.x + (this.rand() - 0.5) * 20, f.y + 30 + this.rand() * 40, { gold });
    }
  }

  // Sample the fighter's silhouette every 8 frames from the sprite's alpha
  // mask; falls back to a body profile when no canvas exists.
  sampleSilhouette(f, b) {
    b.silAt = f.animClock;
    b.facing = f.facing;
    const pts = [];
    if (HAS_DOM && f.char.sprites && f.assetFrame) {
      try {
        const af = f.assetFrame();
        if (af && af.frame && af.frame.img) {
          const img = artFor(f.char.sprites, af.frame.img, f.palette);
          if (img && img.width) {
            const W = 20;
            const H = 30;
            if (!this.mask) this.mask = document.createElement('canvas');
            const cv = this.mask;
            cv.width = W;
            cv.height = H;
            const mg = cv.getContext('2d', { willReadFrequently: true });
            if (mg) {
              mg.clearRect(0, 0, W, H);
              mg.drawImage(img, af.frame.sx, af.frame.sy, af.frame.sw, af.frame.sh, 0, 0, W, H);
              const data = mg.getImageData(0, 0, W, H).data;
              for (let cy = 1; cy < H; cy += 2) {
                for (let cx = 1; cx < W; cx += 2) {
                  const a = data[(cy * W + cx) * 4 + 3];
                  if (a > 110) pts.push({ dx: ((cx + 0.5) / W - 0.5) * 42, dy: (1 - (cy + 0.5) / H) * 100, w: 0.55 + 0.45 * (a / 255) });
                }
              }
            }
          }
        }
      } catch (err) {
        /* fall back to the body profile */
      }
    }
    if (pts.length < 4) {
      pts.length = 0;
      for (let i = 0; i < 12; i++) {
        const t = i / 11;
        const yy = 6 + t * 86;
        const halfW = yy > 76 ? 9 + (yy - 76) * 0.3 : yy > 40 ? 13 : 11 - t * 3;
        pts.push({ dx: Math.sin(i * 2.1) * halfW, dy: yy, w: 0.7 + 0.3 * ((i * 7) % 3) / 2 });
      }
    }
    // Subsample to at most 18 points (deterministic stride).
    if (pts.length > 18) {
      const out = [];
      const step = pts.length / 18;
      for (let i = 0; i < 18; i++) out.push(pts[Math.floor(i * step)]);
      b.sil = out;
    } else {
      b.sil = pts;
    }
  }

  // ---------------------------------------------------------------- update

  update(game) {
    this.time++;
    const vfx = this.vfx;
    this.addLight = (x, y, r, c, i, life) => {
      if (vfx && vfx.addLight) vfx.addLight(x, y, r, c, i, life);
    };
    if (this.partCap <= 0 && this.quality === 'off') return;
    // Particles: curl drift, buoyancy, drag.
    let act = 0;
    const cap = Math.min(this.partCap, this.parts.length);
    for (let i = 0; i < cap; i++) {
      const p = this.parts[i];
      if (!p.on) continue;
      p.life--;
      if (p.life <= 0) {
        p.on = false;
        continue;
      }
      p.curlP += 0.11;
      if (p.kind === 0 || p.kind === 3) {
        p.vx += Math.sin(p.curlP + p.y * 0.045) * p.curlA;
        p.vy += p.g;
        p.vx *= p.drag;
        p.vy *= 0.985;
      } else {
        // Embers and ash flutter down like feathers: a swaying descent.
        p.vx += Math.sin(p.curlP + p.x * 0.05) * 0.05;
        p.vy -= p.g;
        p.vy = Math.max(p.vy, -0.9);
        p.vx *= p.drag;
      }
      p.x += p.vx;
      p.y += p.vy;
      p.ang += p.rotV;
      if (p.y <= -12 || p.y > 420) {
        p.on = false;
        continue;
      }
      act++;
    }
    this.active = act;
    if (act > this.stats.peakParts) this.stats.peakParts = act;
    // Scorch cooling.
    for (let i = 0; i < this.scorchCap; i++) {
      const s = this.scorch[i];
      if (!s.on) continue;
      s.age++;
      if (s.age >= s.life) s.on = false;
    }
    // Shots age out, some emit while they live.
    for (const s of this.shots) {
      s.age++;
      if (s.kind === 'ground' && s.age % 6 === 0) {
        const w = s.w || 150;
        for (let i = 0; i < 2; i++) this.lick(s.x + (this.rand() - 0.5) * w, 4 + this.rand() * 8, { vy: 1.3 + this.rand() * 1.2, size: 6 + this.rand() * 5, life: 16 + Math.floor(this.rand() * 12), gold: s.gold });
        if (s.age % 12 === 0) this.addLight(s.x + (this.rand() - 0.5) * w * 0.6, 20, 70, s.gold ? PAL_GOLD.glow : PAL_BASE.glow, 0.55, 10);
      }
    }
    this.shots = this.shots.filter((s) => s.age < s.dur);
    // Wall-run lines flicker with flame for the whole round.
    for (const w of this.wallLines) {
      w.age++;
      if (w.age % 4 === 0) {
        const yy = w.y0 + this.rand() * (w.y1 - w.y0);
        this.lick(w.x + (w.side < 0 ? 4 : -4), yy, { vx: (w.side < 0 ? 1 : -1) * (0.3 + this.rand() * 0.4), vy: 0.8 + this.rand() * 0.8, size: 7 + this.rand() * 5, life: 16 + Math.floor(this.rand() * 10), gold: false, alpha: 0.85 });
      }
      if (w.age % 10 === 0) this.addLight(w.x + (w.side < 0 ? 8 : -8), (w.y0 + w.y1) / 2, 70, PAL_BASE.glow, 0.5, 10);
    }
    // Burn on fighters: licks follow the silhouette, intensity by stack count.
    if (game) {
      for (const f of [game.p1, game.p2]) {
        if (!f || !f.statusBook) continue;
        const b = this.burn.get(f);
        if (!b) continue;
        if (b.stacks <= 0 || f.state === 'ko') {
          if (b.stacks <= 0) {
            b.ign = 0;
            b.emit = 0;
          }
          continue;
        }
        if (f.animClock - b.silAt >= 8 || !b.sil) this.sampleSilhouette(f, b);
        if (b.ign > 0) {
          b.ign -= 0.08;
          for (let i = 0; i < 2; i++) this.lick(f.x + (this.rand() - 0.5) * 34, f.y + 20 + this.rand() * 62, { gold: false, size: 10 + this.rand() * 8, vy: 1.5 + this.rand(), life: 18 + Math.floor(this.rand() * 10), bright: 0.5 });
        }
        b.emit -= 1;
        const every = b.stacks >= 4 ? 2 : b.stacks === 3 ? 3 : b.stacks === 2 ? 4 : 6;
        if (b.emit <= 0 && b.sil && b.sil.length) {
          b.emit = every;
          const pt = b.sil[b.idx % b.sil.length];
          b.idx = (b.idx + 5) % b.sil.length;
          const px = f.x + pt.dx * (b.facing || f.facing || 1);
          const py = f.y + pt.dy;
          if (pt.dy > 30 || this.rand() < 0.5) {
            this.lick(px, py, { gold: false, size: (5 + this.rand() * 4) * (0.8 + b.stacks * 0.14) * (pt.w || 1), vy: 1.0 + this.rand() * 1.1, life: 14 + Math.floor(this.rand() * 10), alpha: 0.9 });
          } else {
            this.ember(px, py, { gold: false });
          }
        }
        if (f.animClock % 3 === 0) this.addLight(f.x, f.y + 46, 42 + b.stacks * 12, PAL_BASE.glow, 0.45 + b.stacks * 0.08, 6);
      }
    }
    // Activation flare timer.
    for (const [f, v] of this.flare) {
      if (v <= 1) this.flare.delete(f);
      else this.flare.set(f, v - 1);
    }
    this.stats.frames++;
  }

  // ---------------------------------------------------------------- draw

  // Wing pose from the fighter's live state. Data-driven: the pack lists the
  // wing colours and the moves that flare.
  wingPose(f) {
    const fire = f.char.vfxProfile && f.char.vfxProfile.fire;
    const wc = fire && fire.wings;
    if (!wc) return null;
    const active = !!(f.activeStates && fire.phoenixState && f.activeStates[fire.phoenixState]);
    let open = active ? (wc.idle === undefined ? 0.55 : wc.idle) : 0;
    let flare = 0;
    let fold = 0;
    const m = f.move;
    const id = m ? m.id : '';
    const flares = wc.flareMoves || [];
    const folds = wc.foldMoves || [];
    const t = f.animClock;
    if (f.flare && f.flare > 0) f.flare--;
    if (this.flare.get(f)) flare = 1;
    if (m && flares.some((fm) => id === fm || id.startsWith(fm))) {
      flare = Math.max(flare, 0.85);
      open = Math.max(open, 0.9);
    }
    if (m && folds.some((fm) => id === fm || id.startsWith(fm))) {
      fold = 1;
      open = Math.max(open * 0.3, 0.18);
    }
    if (f.state === 'dash' || f.state === 'airdash' || f.state === 'blockstun' || f.state === 'hitstun') fold = Math.max(fold, 0.6);
    if (f.state === 'cling') {
      open = Math.max(open, 0.75);
      fold = 0.7;
    }
    if (f.state === 'ko') return null;
    if (open <= 0.02 && flare <= 0.02) return null;
    return { open: Math.min(1, open + flare * 0.15), flare, fold, active };
  }

  // Draw one wing side: 10 feather segments with their own phase delays.
  drawWing(g, f, pose, side, pal, px, py) {
    const fire = f.char.vfxProfile.fire;
    const wc = fire.wings || {};
    const n = wc.segments || 10;
    const baseLen = wc.len || 46;
    const t = f.animClock;
    const facing = f.facing;
    const gold = pose.active;
    // The wing sweeps back with speed, folds on slides, spreads on a flare.
    const sweep = pose.fold * 0.9 + Math.min(0.55, Math.abs(f.vx || 0) * 0.07);
    const spread = (0.35 + 0.65 * pose.open) * (1 - pose.fold * 0.55);
    const shX = px - facing * 7;
    const shY = py - 60 - (pose.flare > 0 ? 4 : 0);
    g.save();
    g.translate(shX, shY);
    g.globalCompositeOperation = 'lighter';
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < n; i++) {
        const k = i / (n - 1);
        // Angle: root points up and back, tips fan outward and down.
        const phase = t * 0.09 + i * 0.36 + (pass ? 0.5 : 0) + (side < 0 ? 1.3 : 0);
        const fan = -1.05 + k * 1.95;
        const ang = fan * spread + sweep * (0.6 + k * 0.5) + Math.sin(phase) * (0.05 + pose.flare * 0.06);
        const len = baseLen * (0.95 - k * 0.42) * (0.55 + pose.open * 0.6) * (pass ? 0.72 : 1);
        const wid = len * 0.26;
        const ox = side * (4 + k * 9 * pose.open);
        const oy = -k * 12 * pose.open + Math.cos(phase) * 1.6;
        g.save();
        g.translate(ox, oy);
        g.scale(side * facing, 1);
        g.rotate(ang - Math.PI / 2 + Math.PI / 2);
        g.globalAlpha = (pass ? 0.55 : 0.8) * (0.55 + 0.45 * pose.open) * (0.85 + 0.15 * Math.sin(phase * 1.7));
        g.fillStyle = pass === 0 ? pal.crimson : pal.orange;
        // Feather body: a curved tapered blade.
        g.beginPath();
        g.moveTo(0, 0);
        g.quadraticCurveTo(wid * 0.9, -len * 0.5, Math.sin(phase) * len * 0.14, -len);
        g.quadraticCurveTo(-wid * 0.5, -len * 0.45, 0, 0);
        g.closePath();
        g.fill();
        if (!pass) {
          // Gold inner feather and a white-hot quill for the phoenix look.
          g.globalAlpha *= 0.9;
          g.fillStyle = gold ? pal.gold : pal.orange;
          g.beginPath();
          g.moveTo(0, -len * 0.08);
          g.quadraticCurveTo(wid * 0.45, -len * 0.5, Math.sin(phase) * len * 0.12, -len * 0.86);
          g.quadraticCurveTo(-wid * 0.22, -len * 0.4, 0, -len * 0.08);
          g.closePath();
          g.fill();
          g.globalAlpha = 1;
          g.strokeStyle = pal.core;
          g.lineWidth = 1;
          g.beginPath();
          g.moveTo(0, 0);
          g.quadraticCurveTo(wid * 0.4, -len * 0.5, Math.sin(phase) * len * 0.12, -len * 0.94);
          g.stroke();
          // Barbs: short strokes along the quill.
          g.lineWidth = 0.8;
          g.globalAlpha = 0.7 * (0.5 + 0.5 * pose.open);
          for (let b = 1; b <= 4; b++) {
            const u = b / 5;
            const bx = wid * 0.4 * u * (1 - u) * 2 + Math.sin(phase) * len * 0.12 * u * u;
            const by = -len * u;
            g.beginPath();
            g.moveTo(bx, by);
            g.lineTo(bx + wid * 0.42 * (1 - u * 0.5), by - len * 0.09);
            g.moveTo(bx, by);
            g.lineTo(bx - wid * 0.22 * (1 - u * 0.5), by - len * 0.1);
            g.stroke();
          }
        }
        g.restore();
      }
    }
    g.restore();
  }

  fighterRender(g, f) {
    if (!f || !f.char || f.state === 'ko' || f.state === 'cinematic' || f.cinematicMannequin) return;
    const fire = f.char.vfxProfile && f.char.vfxProfile.fire;
    if (!fire || !fire.wings) return;
    const pose = this.wingPose(f);
    if (!pose) return;
    const pal = pose.active ? PAL_GOLD : PAL_BASE;
    const px = Math.round(f.drawX === undefined ? f.x : f.drawX);
    const py = Math.round(GROUND_LINE - (f.drawY === undefined ? f.y : f.drawY));
    // Far wing first, then near wing.
    this.drawWing(g, f, pose, -1, pal, px, py);
    this.drawWing(g, f, pose, 1, pal, px, py);
    // Shoulder glow and a halo ring while the state runs.
    if (pose.active) {
      const gs = glowSprite(PAL_GOLD.glow);
      if (gs) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = 0.35 + 0.1 * Math.sin(f.animClock * 0.16);
        g.drawImage(gs, px - 46, py - 110, 92, 92);
        g.restore();
      }
      if (pose.open > 0.2) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = 0.35 + 0.12 * Math.sin(f.animClock * 0.12);
        g.strokeStyle = PAL_GOLD.gold;
        g.lineWidth = 1.6;
        g.beginPath();
        g.ellipse(px, py - 92, 30, 8, 0, 0, Math.PI * 2);
        g.stroke();
        g.restore();
      }
    }
  }

  drawLick(g, p, t) {
    const pal = p.gold ? PAL_GOLD : PAL_BASE;
    const x = p.x;
    const y = GROUND_LINE - p.y;
    const s = p.size;
    const fade = Math.min(1, t * 1.25) * p.alpha;
    const k = 1 - t;
    // Tier by age: white-hot / pale gold early, orange, crimson, ash late.
    const outer = t < 0.35 ? pal.orange : t < 0.7 ? pal.crimson : pal.ash;
    const mid = p.gold ? (t < 0.5 ? pal.gold : pal.orange) : (t < 0.45 ? pal.gold : pal.orange);
    const core = p.gold && t < 0.3 ? (pal.inner || pal.core) : pal.core;
    g.save();
    g.translate(x, y);
    g.rotate(p.ang);
    g.globalCompositeOperation = 'lighter';
    // Prebaked glow behind the bigger licks.
    const gs = s >= 9 ? glowSprite(pal.glow) : null;
    if (gs) {
      g.globalAlpha = 0.3 * fade;
      g.drawImage(gs, -s * 2.4, -s * 2.6, s * 4.8, s * 4.8);
    }
    const c = p.curlD * s * 0.55;
    // Outer feather body (crimson / ash edge).
    g.globalAlpha = 0.62 * fade;
    g.fillStyle = outer;
    g.beginPath();
    g.moveTo(0, s * 0.55);
    g.quadraticCurveTo(c * 1.15, s * 0.05, c * 0.75, -s * 1.0);
    g.quadraticCurveTo(c * 0.2 - s * 0.34, -s * 0.18, -s * 0.30, s * 0.5);
    g.closePath();
    g.fill();
    // Middle layer (orange / gold).
    g.globalAlpha = 0.78 * fade;
    g.fillStyle = mid;
    g.beginPath();
    g.moveTo(0, s * 0.42);
    g.quadraticCurveTo(c * 0.85, 0, c * 0.6, -s * 0.78);
    g.quadraticCurveTo(c * 0.15 - s * 0.18, -s * 0.1, -s * 0.16, s * 0.38);
    g.closePath();
    g.fill();
    // White-hot core (stacked sprite: the molten look without a post pass).
    g.globalAlpha = 0.9 * fade * k;
    g.fillStyle = core;
    g.beginPath();
    g.moveTo(0, s * 0.28);
    g.quadraticCurveTo(c * 0.5, -s * 0.05, c * 0.42, -s * 0.52);
    g.quadraticCurveTo(c * 0.1, -s * 0.05, 0, s * 0.28);
    g.closePath();
    g.fill();
    // Quill line and barbs.
    g.globalAlpha = 0.7 * fade * (0.35 + 0.65 * k);
    g.strokeStyle = pal.core;
    g.lineWidth = 0.9;
    g.beginPath();
    g.moveTo(0, s * 0.5);
    g.quadraticCurveTo(c * 0.9, 0, c * 0.66, -s * 0.92);
    g.stroke();
    g.lineWidth = 0.7;
    for (let b = 1; b <= 3; b++) {
      const u = b / 4;
      const bx = c * 0.6 * u * u;
      const by = s * 0.45 - s * 1.3 * u;
      g.beginPath();
      g.moveTo(bx, by);
      g.lineTo(bx + s * 0.3 * (1 - u * 0.4), by - s * 0.2);
      g.moveTo(bx, by);
      g.lineTo(bx - s * 0.24 * (1 - u * 0.4), by - s * 0.22);
      g.stroke();
    }
    g.restore();
  }

  draw(g, game) {
    const t0 = typeof performance !== 'undefined' && performance.now ? performance.now() : 0;
    const vfx = this.vfx;
    this.addLight = (x, y, r, c, i, life) => {
      if (vfx && vfx.addLight) vfx.addLight(x, y, r, c, i, life);
    };
    if (this.quality === 'off') return;
    let drawn = 0;
    // 1. Floor scorch: glow red-gold, cool to charcoal over 180 frames.
    for (let i = 0; i < this.scorchCap; i++) {
      const s = this.scorch[i];
      if (!s.on || s.kind !== 0) continue;
      const t = s.age / s.life;
      const x = Math.round(s.x);
      const y = GROUND_LINE - 2;
      const col = t < 0.25 ? PAL_BASE.gold : t < 0.55 ? PAL_BASE.orange : t < 0.8 ? PAL_BASE.crimson : PAL_BASE.ash;
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = (1 - t) * 0.55 + 0.12;
      g.fillStyle = col;
      g.beginPath();
      g.ellipse(x, y, s.size * (1 - t * 0.25), s.size * 0.34, 0, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = (1 - t) * 0.5;
      g.fillStyle = PAL_BASE.core;
      g.beginPath();
      g.ellipse(x, y, s.size * 0.4 * (1 - t), s.size * 0.14, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
      drawn++;
    }
    // 2. Wall scorch and the persistent wall-run burning lines.
    for (let i = 0; i < this.scorchCap; i++) {
      const s = this.scorch[i];
      if (!s.on || s.kind !== 1) continue;
      const t = s.age / s.life;
      const col = t < 0.3 ? PAL_BASE.orange : t < 0.65 ? PAL_BASE.crimson : PAL_BASE.ash;
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = (1 - t) * 0.6 + 0.12;
      g.fillStyle = col;
      g.fillRect(Math.round(s.x) - 3, GROUND_LINE - s.y - s.size, 6, s.size * 1.6);
      g.restore();
      drawn++;
    }
    for (const w of this.wallLines) {
      const x = Math.round(w.x);
      const y0 = GROUND_LINE - w.y1;
      const y1 = GROUND_LINE - w.y0;
      const flick = 0.75 + 0.25 * Math.sin(this.time * 0.3 + w.y0 * 0.1);
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.7 * flick;
      g.strokeStyle = PAL_BASE.orange;
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(x, y0);
      g.lineTo(x, y1);
      g.stroke();
      g.globalAlpha = 0.85 * flick;
      g.strokeStyle = PAL_BASE.core;
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(x, y0);
      g.lineTo(x, y1);
      g.stroke();
      g.restore();
      drawn++;
    }
    // 3. One-shot shapes.
    for (const s of this.shots) {
      const t = s.age / s.dur;
      const pal = s.gold ? PAL_GOLD : PAL_BASE;
      const cy = GROUND_LINE - s.y;
      if (s.kind === 'pillar') {
        // A column of feather flames: stacked licks that rise and fade.
        const w = s.w * (0.5 + 0.5 * Math.min(1, t * 3));
        const h = s.h * (0.4 + 0.6 * Math.min(1, t * 2.4));
        g.save();
        g.globalCompositeOperation = 'lighter';
        const grad = g.createLinearGradient(0, cy, 0, cy - h);
        grad.addColorStop(0, hexA(pal.core, 0.75 * (1 - t)));
        grad.addColorStop(0.25, hexA(pal.gold, 0.6 * (1 - t)));
        grad.addColorStop(0.6, hexA(pal.orange, 0.45 * (1 - t)));
        grad.addColorStop(1, hexA(pal.crimson, 0));
        g.fillStyle = grad;
        g.beginPath();
        g.moveTo(s.x - w * 0.5, cy + 2);
        g.quadraticCurveTo(s.x - w * 0.8, cy - h * 0.55, s.x + Math.sin(this.time * 0.4) * w * 0.18, cy - h);
        g.quadraticCurveTo(s.x + w * 0.8, cy - h * 0.55, s.x + w * 0.5, cy + 2);
        g.closePath();
        g.fill();
        // Inner white core.
        const w2 = w * 0.42;
        const grad2 = g.createLinearGradient(0, cy, 0, cy - h * 0.75);
        grad2.addColorStop(0, hexA(pal.core, 0.85 * (1 - t)));
        grad2.addColorStop(1, hexA(pal.gold, 0));
        g.fillStyle = grad2;
        g.beginPath();
        g.moveTo(s.x - w2 * 0.5, cy + 2);
        g.quadraticCurveTo(s.x - w2 * 0.6, cy - h * 0.4, s.x, cy - h * 0.75);
        g.quadraticCurveTo(s.x + w2 * 0.6, cy - h * 0.4, s.x + w2 * 0.5, cy + 2);
        g.closePath();
        g.fill();
        g.restore();
      } else if (s.kind === 'ring') {
        const r = s.r0 + (s.r1 - s.r0) * (1 - (1 - t) * (1 - t));
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = (1 - t) * 0.85;
        g.strokeStyle = pal.gold;
        g.lineWidth = 3;
        g.beginPath();
        g.arc(s.x, cy, r, 0, Math.PI * 2);
        g.stroke();
        g.globalAlpha = (1 - t) * 0.5;
        g.strokeStyle = pal.core;
        g.lineWidth = 1;
        g.beginPath();
        g.arc(s.x, cy, Math.max(1, r - 3), 0, Math.PI * 2);
        g.stroke();
        g.restore();
      } else if (s.kind === 'flare') {
        const gs = glowSprite(pal.glow);
        const r = s.r * (0.4 + 0.6 * Math.min(1, t * 2.2));
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = (1 - t) * 0.9;
        if (gs) g.drawImage(gs, s.x - r, cy - r, r * 2, r * 2);
        const gr = g.createRadialGradient(s.x, cy, 0, s.x, cy, r * 0.5);
        gr.addColorStop(0, hexA(pal.core, 0.95 * (1 - t)));
        gr.addColorStop(0.4, hexA(pal.gold, 0.6 * (1 - t)));
        gr.addColorStop(1, hexA(pal.orange, 0));
        g.fillStyle = gr;
        g.beginPath();
        g.arc(s.x, cy, r * 0.5, 0, Math.PI * 2);
        g.fill();
        g.restore();
      } else if (s.kind === 'streak') {
        // A molten skate line on the floor.
        const len = s.len * (0.5 + 0.5 * (1 - t));
        g.save();
        g.globalCompositeOperation = 'lighter';
        const gr = g.createLinearGradient(s.x - s.dir * len, cy, s.x, cy);
        gr.addColorStop(0, hexA(pal.ash, 0.1));
        gr.addColorStop(0.5, hexA(pal.crimson, 0.55 * (1 - t)));
        gr.addColorStop(1, hexA(pal.core, 0.9 * (1 - t)));
        g.strokeStyle = gr;
        g.lineWidth = 4;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(s.x - s.dir * len, cy);
        g.lineTo(s.x, cy);
        g.stroke();
        g.restore();
      } else if (s.kind === 'halo') {
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = Math.sin(Math.min(1, t) * Math.PI) * 0.6;
        g.strokeStyle = pal.gold;
        g.lineWidth = 2;
        g.beginPath();
        g.ellipse(s.x, cy, s.r, s.r * 0.28, 0, 0, Math.PI * 2);
        g.stroke();
        g.restore();
      } else if (s.kind === 'ground') {
        // A low bed of embers along the lane.
        const w = s.w * (0.85 + 0.15 * Math.sin(this.time * 0.3));
        const k = 1 - t;
        g.save();
        g.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 7; i++) {
          const px = s.x - w / 2 + (i / 6) * w;
          const hh = 10 + 8 * Math.sin(this.time * 0.25 + i * 1.7);
          const gr = g.createRadialGradient(px, GROUND_LINE - 2, 0, px, GROUND_LINE - 2, hh * 1.3);
          gr.addColorStop(0, hexA(pal.core, 0.5 * k));
          gr.addColorStop(0.4, hexA(pal.orange, 0.34 * k));
          gr.addColorStop(1, hexA(pal.crimson, 0));
          g.fillStyle = gr;
          g.beginPath();
          g.ellipse(px, GROUND_LINE - 3, hh * 0.7, hh, 0, Math.PI, 0);
          g.fill();
        }
        g.restore();
      }
      drawn++;
    }
    // 4. Ground fields from live projectiles (kind: 'field').
    if (game && game.projectiles) {
      for (const p of game.projectiles) {
        if (p.dead || !p.def || p.def.kind !== 'field') continue;
        const yy = GROUND_LINE - 2;
        const col = p.def.color || PAL_BASE.orange;
        const k = Math.min(1, p.life / 12) * Math.min(1, p.age / 4 + 0.2);
        g.save();
        g.globalCompositeOperation = 'lighter';
        const w = p.w || 150;
        const gr = g.createLinearGradient(p.x - w / 2, 0, p.x + w / 2, 0);
        gr.addColorStop(0, hexA(col, 0));
        gr.addColorStop(0.25, hexA(col, 0.32 * k));
        gr.addColorStop(0.5, hexA(PAL_BASE.core, 0.3 * k));
        gr.addColorStop(0.75, hexA(col, 0.32 * k));
        gr.addColorStop(1, hexA(col, 0));
        g.fillStyle = gr;
        g.beginPath();
        g.ellipse(p.x, yy, w / 2, 13, 0, 0, Math.PI * 2);
        g.fill();
        // Small licking tongues along the lane.
        g.fillStyle = hexA(PAL_BASE.gold, 0.42 * k);
        for (let i = 0; i < 9; i++) {
          const px = p.x - w / 2 + ((i + 0.5) / 9) * w;
          const hh = 8 + 7 * Math.abs(Math.sin(this.time * 0.22 + i * 1.9 + p.x * 0.01));
          g.beginPath();
          g.moveTo(px - 4, yy);
          g.quadraticCurveTo(px - 1, yy - hh * 0.6, px + Math.sin(this.time * 0.2 + i) * 2, yy - hh);
          g.quadraticCurveTo(px + 2, yy - hh * 0.5, px + 4, yy);
          g.closePath();
          g.fill();
        }
        g.restore();
        drawn++;
      }
    }
    // 5. Particles: feather licks, embers, ash feathers.
    const cap = Math.min(this.partCap, this.parts.length);
    for (let i = 0; i < cap; i++) {
      const p = this.parts[i];
      if (!p.on) continue;
      const t = 1 - p.life / p.max;
      if (p.kind === 0) {
        this.drawLick(g, p, t);
      } else if (p.kind === 1) {
        // Ember: a bright dot with a short falling tail.
        const pal = p.gold ? PAL_GOLD : PAL_BASE;
        const x = p.x;
        const y = GROUND_LINE - p.y;
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = (1 - t) * 0.9 * p.alpha;
        g.strokeStyle = pal.orange;
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x - p.vx * 2.2, y + p.vy * 2.2);
        g.stroke();
        g.fillStyle = p.gold ? pal.gold : pal.core;
        g.beginPath();
        g.arc(x, y, p.size * (1 - t * 0.5), 0, Math.PI * 2);
        g.fill();
        g.restore();
      } else {
        // Ash feather: a dark, slow, spinning feather.
        const pal = p.gold ? PAL_GOLD : PAL_BASE;
        const x = p.x;
        const y = GROUND_LINE - p.y;
        g.save();
        g.translate(x, y);
        g.rotate(p.ang);
        g.globalAlpha = Math.min(1, (1 - t) * 1.6) * 0.85 * (p.alpha === undefined ? 1 : p.alpha);
        g.fillStyle = pal.ash;
        g.beginPath();
        g.moveTo(0, -p.size);
        g.quadraticCurveTo(p.size * 0.5, 0, 0, p.size);
        g.quadraticCurveTo(-p.size * 0.5, 0, 0, -p.size);
        g.fill();
        g.strokeStyle = p.gold ? pal.gold : pal.crimson;
        g.lineWidth = 0.8;
        g.globalAlpha *= 0.8;
        g.beginPath();
        g.moveTo(0, -p.size * 0.9);
        g.lineTo(Math.sin(p.curlP) * 1.2, p.size * 0.9);
        g.stroke();
        g.restore();
      }
      drawn++;
    }
    this.stats.drawn = drawn;
    if (typeof performance !== 'undefined' && performance.now) {
      const ms = performance.now() - t0;
      this.stats.drawMs = this.stats.drawMs * 0.9 + ms * 0.1;
    }
  }

  // Gallery list for the fire lab: every effect this system can show.
  effects() {
    return [
      ['ignite', 'IGNITION FLARE', 'first burn stack on the foe'],
      ['burnTick', 'BURN TICK', 'stack tick licks on the silhouette'],
      ['featherBurst', 'FEATHER BURST', 'vault and bounce burst'],
      ['moltenStreak', 'MOLTEN STREAK', 'slide trail on the floor'],
      ['emberRing', 'EMBER RING', 'air flip ring of embers'],
      ['diveLand', 'DIVE LANDING', 'flame dive floor flame'],
      ['vanish', 'ASHEN STEP', 'vanish column of flame'],
      ['burst', 'PHOENIX FLARE', 'burst ring of feathers'],
      ['stateActivate', 'NOT OVER YET', 'Phoenix activation flare'],
      ['pillar', 'FLAME PILLAR', '214S eruption'],
      ['groundFire', 'GROUND FIRE', '214S 90-frame field'],
      ['detonate', 'DETONATE', 'burn stacks consumed'],
      ['ashRain', 'ASH RAIN', 'Phoenix ash feathers'],
      ['vaultWhiff', 'VAULT WHIFF', 'whiffed vault feathers'],
      ['sparkle', 'AIRFLIP REFUND', 'refunded flip sparkle'],
    ];
  }
}

// Attach the fire system to a VFX instance. One call per game.
export function installFire(vfx) {
  const sys = new FireSystem();
  sys.vfx = vfx;
  vfx.fireSys = sys;
  vfx.fire = (owner, event, data) => sys.handle(vfx.game || null, owner, event, data);
  vfx.fireUpdate = (game) => {
    if (game) vfx.game = game;
    sys.update(game || vfx.game);
  };
  vfx.fireDraw = (g, game) => sys.draw(g, game || vfx.game);
  vfx.statusFx = (f, def, ev, info) => sys.statusFx(f, def, ev, info);
  vfx.fighterRender = (g, f) => sys.fighterRender(g, f);
  const origSet = vfx.setQuality.bind(vfx);
  vfx.setQuality = (level) => {
    origSet(level);
    sys.setQuality(level);
  };
  return sys;
}
