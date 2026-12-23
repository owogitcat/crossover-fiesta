// Dynamic lighting, all procedural and Canvas 2D only.
//
// A low-resolution light buffer (half the logical world at High, quarter at
// Low) is filled with the stage ambient colour, lights are added with
// `lighter`, and the result is multiplied onto the world. A second additive
// buffer carries glows that should not be darkened. Fighters are drawn after
// the multiply and get their own rim light, ambient tint and hit flash, which
// keeps them readable even in a dark stage.
//
// Everything can be switched off (quality 'off'); the renderer then takes the
// old path and the game looks exactly as it did before.

import { VIEW, GROUND_LINE, PIXEL_SCALE } from './config.js';

const W = VIEW.w;
const H = VIEW.h;
const HALF = W / 2;
const S = PIXEL_SCALE;
const GROUND = GROUND_LINE;
const now = typeof performance !== 'undefined' && performance.now ? () => performance.now() : () => Date.now();

export const LIGHT_LEVELS = ['off', 'low', 'high', 'ultra'];
export const LIGHT_LABELS = { off: 'OFF', low: 'LOW', high: 'HIGH', ultra: 'ULTRA' };

// buf: buffer pixels per logical world pixel (0.5 = 240x135, 0.25 = 120x68)
// dyn: most dynamic lights drawn in one frame
// char: 0 none, 1 hit flash only, 2 rim + tint + hit flash
const QUALITY = {
  off: { buf: 0, dyn: 0, fixed: 0, char: 0, emissive: false, vol: false, rim: false, tint: false, shafts: 0 },
  low: { buf: 0.25, dyn: 10, fixed: 6, char: 1, emissive: false, vol: false, rim: false, tint: false, shafts: 0 },
  high: { buf: 0.5, dyn: 24, fixed: 12, char: 2, emissive: true, vol: true, rim: true, tint: true, shafts: 3 },
  ultra: { buf: 0.5, dyn: 32, fixed: 16, char: 2, emissive: true, vol: true, rim: true, tint: true, shafts: 6 },
};

// Scratch canvas for character lighting, in logical pixels (physical = * S).
const LW = 256;
const LH = 224;
const OX = 128; // foot position inside the scratch, logical px
const OY = 176;

const RAINBOW = ['#ff6188', '#ffb340', '#ffe95c', '#6ee7a0', '#5cc8ff', '#b98bff'];

const DEFAULT_LIGHTING = {
  ambient: '#9aa7b8',
  ambientIntensity: 0.82,
  key: { dir: [-0.4, -0.9], color: '#e8f0ff', intensity: 0.45 },
  lights: [],
  fog: { color: '#c8d4e0', density: 0.08, speed: 0.15, parallax: 0.2 },
  shafts: [],
};

function parseHex(hex) {
  if (typeof hex !== 'string' || hex[0] !== '#') return null;
  let h = hex.slice(1);
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  if (h.length !== 6) return null;
  const n = parseInt(h, 16);
  if (Number.isNaN(n)) return null;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbaCss(hex, a) {
  const c = parseHex(hex) || [255, 255, 255];
  return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
}

function ambientFill(L) {
  const c = parseHex(L.ambient) || [160, 170, 185];
  const k = L.ambientIntensity === undefined ? 0.82 : L.ambientIntensity;
  const r = Math.max(0, Math.min(255, Math.round(c[0] * k)));
  const g = Math.max(0, Math.min(255, Math.round(c[1] * k)));
  const b = Math.max(0, Math.min(255, Math.round(c[2] * k)));
  return `rgb(${r},${g},${b})`;
}

function makeGlow(size = 64) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.32, 'rgba(255,255,255,0.62)');
  gr.addColorStop(0.68, 'rgba(255,255,255,0.2)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  return c;
}

function makeShadow() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(3,6,9,0.62)');
  gr.addColorStop(0.55, 'rgba(3,6,9,0.34)');
  gr.addColorStop(1, 'rgba(3,6,9,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return c;
}

// A tileable soft fog texture: a few blurred blobs, repeated so it wraps.
function makeFog() {
  const w = 128;
  const h = 72;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  for (let i = 0; i < 12; i++) {
    const bx = (i * 37 + 19) % w;
    const by = (i * 23 + 11) % h;
    const r = 18 + (i % 4) * 7;
    for (let k = -1; k <= 1; k++) {
      const gr = g.createRadialGradient(bx + k * w, by, 0, bx + k * w, by, r);
      gr.addColorStop(0, 'rgba(255,255,255,0.2)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    }
  }
  return c;
}

export class Lighting {
  constructor(game) {
    this.game = game;
    this.level = 'high';
    this.on = true;
    this.reduceFlash = false;
    this.q = QUALITY.high;
    this.bw = Math.round(W * this.q.buf);
    this.bh = Math.round(H * this.q.buf);

    // Light buffer and additive emissive buffer. Both stay at the largest
    // size; Low simply draws into the top-left quarter.
    const lb = makeCanvasSized(Math.round(W * 0.5), Math.round(H * 0.5));
    this.lb = lb.canvas;
    this.lbg = lb.g;
    const eb = makeCanvasSized(Math.round(W * 0.5), Math.round(H * 0.5));
    this.eb = eb.canvas;
    this.ebg = eb.g;

    this.glowWhite = makeGlow(64);
    this.glowCache = new Map();
    this.shadow = makeShadow();
    this.fogWhite = makeFog();
    this.fogCache = new Map();

    // Character scratch canvases, physical resolution.
    this.scratchA = makeCanvasSized(LW * S, LH * S);
    this.scratchAg = this.scratchA.g;
    this.scratchB = makeCanvasSized(LW * S, LH * S);
    this.scratchBg = this.scratchB.g;

    this.L = DEFAULT_LIGHTING;
    this.tBuf = 0;
    this.tApply = 0;
    this.tChar = 0;
    this.tVol = 0;
    this.tShadow = 0;
    this.ms = 0;
    this.drawn = 0;
    this.failed = false;
  }

  setQuality(name) {
    const lvl = LIGHT_LEVELS.includes(name) ? name : 'high';
    this.level = lvl;
    this.q = QUALITY[lvl];
    this.on = !this.failed && this.q.buf > 0;
    this.bw = Math.max(1, Math.round(W * this.q.buf));
    this.bh = Math.max(1, Math.round(H * this.q.buf));
    if (!this.on) this.ms = 0;
  }

  get label() {
    return LIGHT_LABELS[this.level] || 'HIGH';
  }

  glowFor(color) {
    const key = typeof color === 'string' && color ? color : '#ffffff';
    let c = this.glowCache.get(key);
    if (c) return c;
    const { canvas, g } = makeCanvasSized(64, 64);
    g.drawImage(this.glowWhite, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = key;
    g.fillRect(0, 0, 64, 64);
    this.glowCache.set(key, canvas);
    return canvas;
  }

  fogFor(color) {
    const key = typeof color === 'string' && color ? color : '#ffffff';
    let c = this.fogCache.get(key);
    if (c) return c;
    const fw = this.fogWhite.width;
    const fh = this.fogWhite.height;
    const { canvas, g } = makeCanvasSized(fw, fh);
    g.drawImage(this.fogWhite, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = key;
    g.fillRect(0, 0, fw, fh);
    this.fogCache.set(key, canvas);
    return canvas;
  }

  // ------------------------------------------------------------- light buffer

  glow(ctx, x, y, rx, ry, color, alpha) {
    if (alpha <= 0.004 || rx <= 0 || ry <= 0) return;
    const tex = this.glowFor(color);
    ctx.globalAlpha = alpha > 1 ? 1 : alpha;
    ctx.drawImage(tex, x - rx, y - ry, rx * 2, ry * 2);
  }

  // A cone of light from (x, y): cached linear gradient in local space.
  cone(ctx, l, x, y, a) {
    const len = l.length || l.radius || 120;
    const w0 = l.w0 === undefined ? 6 : l.w0;
    const w1 = l.w1 === undefined ? 60 : l.w1;
    if (!l._grad) {
      const col = l.color || '#ffffff';
      const gr = ctx.createLinearGradient(0, 0, len, 0);
      gr.addColorStop(0, rgbaCss(col, 0.85));
      gr.addColorStop(0.45, rgbaCss(col, 0.36));
      gr.addColorStop(1, rgbaCss(col, 0));
      l._grad = gr;
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(l.angle || 0);
    ctx.globalAlpha = a > 1 ? 1 : a;
    ctx.fillStyle = l._grad;
    ctx.beginPath();
    ctx.moveTo(0, -w0);
    ctx.lineTo(len, -w1);
    ctx.lineTo(len, w1);
    ctx.lineTo(0, w0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  beginFrame(game) {
    this.tBuf = 0;
    this.tApply = 0;
    this.tChar = 0;
    this.tVol = 0;
    this.tShadow = 0;
    this.drawn = 0;
    if (!this.on) return;
    const t0 = now();
    const stage = game.stage;
    const L = (stage && stage.lighting) || DEFAULT_LIGHTING;
    this.L = L;
    if (L._ambientFill === undefined) L._ambientFill = ambientFill(L);
    const camX = game.camera.viewX;
    const frame = game.frame;
    const bw = this.bw;
    const bh = this.bh;
    const fx = bw / W;
    const fy = bh / H;
    const lb = this.lbg;
    const eb = this.ebg;
    const q = this.q;

    // Ambient fill.
    lb.setTransform(1, 0, 0, 1, 0, 0);
    lb.globalCompositeOperation = 'source-over';
    lb.globalAlpha = 1;
    lb.setTransform(fx, 0, 0, fy, 0, 0);
    lb.fillStyle = L._ambientFill;
    lb.fillRect(0, 0, W, H);
    lb.globalCompositeOperation = 'lighter';

    // Emissive buffer starts empty.
    if (q.emissive) {
      eb.setTransform(1, 0, 0, 1, 0, 0);
      eb.globalCompositeOperation = 'source-over';
      eb.globalAlpha = 1;
      eb.clearRect(0, 0, bw, bh);
      eb.setTransform(fx, 0, 0, fy, 0, 0);
      eb.globalCompositeOperation = 'lighter';
    }

    // Fixed stage lights.
    const fixed = L.lights;
    if (fixed && fixed.length) {
      const n = Math.min(fixed.length, q.fixed);
      for (let i = 0; i < n; i++) {
        const l = fixed[i];
        const lx = l.x - camX * (l.parallax === undefined ? 1 : l.parallax) + HALF;
        const rx = l.rx || l.radius || 60;
        const ry = l.ry || l.radius || 60;
        const reach = l.shape === 'cone' ? (l.length || rx) : rx;
        if (lx + reach < 0 || lx - reach > W) continue;
        let a = l.intensity === undefined ? 1 : l.intensity;
        if (l.flicker) {
          const f = l.flicker;
          const ph = f[2] || 0;
          a *= 1 - f[0] * 0.5 + f[0] * 0.25 * (Math.sin(frame * f[1] + ph) + Math.sin(frame * f[1] * 2.7 + ph * 1.7));
        }
        if (l.shape === 'cone') this.cone(lb, l, lx, l.y, a);
        else this.glow(lb, lx, l.y, rx, ry, l.color || '#ffffff', a);
        if (q.emissive && l.emissive) {
          this.glow(eb, lx, l.y, rx * 1.35, ry * 1.35, l.color || '#ffffff', a * 0.45);
        }
      }
    }

    const cap = q.dyn;
    const vfx = game.vfx;

    // Gameplay lights (projectiles, traps, installs, supers, cinematic) join
    // the same pooled list as the VFX lights. Nearby ones merge there, the
    // pool caps their number, and they fade out after their source is gone.
    if (vfx && vfx.addLight) this.emitLights(game, frame);
    const pool = vfx && vfx.lightPool;
    if (pool && cap > 0) {
      for (let i = 0; i < pool.length && this.drawn < cap; i++) {
        const l = pool[i];
        if (!l.on) continue;
        const k = l.life / l.max;
        const a = l.i * (0.3 + 0.7 * k);
        const lx = l.x - camX + HALF;
        const ly = GROUND - l.y;
        this.glow(lb, lx, ly, l.r, l.r, l.color, a);
        if (q.emissive) this.glow(eb, lx, ly, l.r * 1.45, l.r * 1.45, l.color, a * 0.5);
        this.drawn++;
      }
    }

    // KO and impact flashes brighten the whole buffer a little. Use the flash
    // colour and keep it soft, so a hit never whites out the stage.
    if (vfx && vfx.flash > 0.01) {
      lb.globalAlpha = Math.min(0.2, vfx.flash * 0.22);
      lb.fillStyle = vfx.flashColor || '#ffffff';
      lb.fillRect(0, 0, W, H);
      lb.globalAlpha = 1;
    }

    this.tBuf += now() - t0;
  }

  // Feed gameplay light sources into the VFX pool, in world coordinates.
  emitLights(game, frame) {
    const vfx = game.vfx;
    // Projectiles: colour from the projectile definition.
    const projs = game.projectiles;
    if (projs && projs.length) {
      for (let i = 0; i < projs.length; i++) {
        const p = projs[i];
        if (!p || p.dead) continue;
        const def = p.def || {};
        const theme = p.owner && p.owner.char && p.owner.char.theme;
        const col = def.color || (theme && theme.glow) || '#ffd25e';
        const beam = def.kind === 'beam';
        const r = beam ? 150 : Math.max(30, (def.w || 18) * 1.9);
        const dir = p.owner ? p.owner.facing : 1;
        const wx = beam ? p.x + dir * (p.w || 0) * 0.5 : p.x;
        vfx.addLight(wx, p.y, r, col, beam ? 0.75 : 0.65, 6);
      }
    }
    // Ground seals and traps.
    const traps = game.traps;
    if (traps && traps.length) {
      for (let i = 0; i < traps.length; i++) {
        const t = traps[i];
        if (!t || t.dead) continue;
        const star = t.def && t.def.motif === 'star';
        const pulse = 0.5 + 0.5 * Math.sin((t.age || 0) * 0.22);
        if (t.exploded) {
          const k = Math.max(0, 1 - (t.blast || 0) / 110);
          vfx.addLight(t.x, 20, 46 + Math.min(100, (t.blast || 0) * 1.2), '#ffd25e', k * 0.95, 6);
        } else {
          vfx.addLight(t.x, 20, 34 + pulse * 10, star ? '#ffd25e' : '#ff6a4a', 0.42 + pulse * 0.24, 6);
        }
      }
    }
    // Fighter lights: install aura and super startup.
    this.fighterLight(game, game.p1, frame);
    this.fighterLight(game, game.p2, frame);
    // Cinematic light, centred on the action.
    const cin = game.cinematic;
    if (cin && game.p1 && game.p2) {
      const theme = cin.theme || {};
      const col = theme.glow || '#ffd25e';
      const mx = (game.p1.x + game.p2.x) * 0.5;
      const a = 0.42 + 0.18 * Math.sin(frame * 0.12);
      vfx.addLight(mx, 76, 175, col, a, 6);
    }
  }

  fighterLight(game, f, frame) {
    if (!f) return;
    const vfx = game.vfx;
    const fy = (f.y || 0) + 54;
    if (f.installTimer > 0) {
      const col = RAINBOW[(frame >> 1) % RAINBOW.length];
      const a = 0.5 + 0.15 * Math.sin(frame * 0.4);
      vfx.addLight(f.x, fy, 84, col, a, 6);
    }
    if (f.state === 'attack' && f.move && f.move.level) {
      const t = f.moveFrame / 26;
      if (t < 1) {
        const lvl = f.move.level;
        const col = (f.char && f.char.theme && f.char.theme.glow) || '#ffd25e';
        vfx.addLight(f.x, fy, 70 + lvl * 24, col, (1 - t) * 0.9, 6);
      }
    }
  }

  // ------------------------------------------------------------- compositing

  apply(wg) {
    if (!this.on) return;
    const t0 = now();
    wg.save();
    wg.imageSmoothingEnabled = true;
    wg.globalCompositeOperation = 'multiply';
    wg.globalAlpha = 1;
    wg.drawImage(this.lb, 0, 0, this.bw, this.bh, 0, 0, W, H);
    if (this.q.emissive) {
      wg.globalCompositeOperation = 'lighter';
      wg.drawImage(this.eb, 0, 0, this.bw, this.bh, 0, 0, W, H);
    }
    wg.restore();
    this.tApply += now() - t0;
  }

  // ---------------------------------------------------------------- shadows

  drawShadows(wg, game) {
    if (!this.on || !game.p1 || !game.p2) return;
    const t0 = now();
    const L = this.L || DEFAULT_LIGHTING;
    const key = L.key;
    const kx = key && key.dir ? key.dir[0] : 0;
    const strength = key && key.intensity !== undefined ? key.intensity : key ? 0.45 : 0;
    const camX = game.camera.viewX;
    const shX = game.camera.shakeX;
    const shY = game.camera.shakeY;
    wg.save();
    wg.imageSmoothingEnabled = true;
    wg.globalCompositeOperation = 'source-over';
    this.shadowOne(wg, game.p1, camX, shX, shY, kx, strength);
    this.shadowOne(wg, game.p2, camX, shX, shY, kx, strength);
    wg.restore();
    this.tShadow += now() - t0;
  }

  shadowOne(wg, f, camX, shX, shY, kx, strength) {
    const fx = (f.drawX === undefined ? f.x : f.drawX) - camX + HALF + shX;
    const y = f.drawY === undefined ? f.y : f.drawY;
    const k = Math.max(0.22, Math.min(1, 1 - y / 260));
    const gy = GROUND + shY;
    const tex = this.shadow;
    // Contact shadow: a soft gradient ellipse that fades with height.
    const rx = 26 * (0.55 + 0.45 * k);
    const ry = 6.2 * (0.45 + 0.55 * k);
    wg.globalAlpha = 0.58 * k;
    wg.drawImage(tex, fx - rx, gy - ry, rx * 2, ry * 2);
    // Longer cast shadow, thrown away from the key light.
    if (strength > 0.04 && Math.abs(kx) > 0.01) {
      const len = 20 + Math.min(160, y * 0.3);
      const dir = kx < 0 ? 1 : -1;
      const crx = 24 + len * 0.7;
      const cry = 4.2 + k * 2.2;
      wg.globalAlpha = 0.3 * k * (0.45 + strength);
      wg.drawImage(tex, fx + dir * len - crx, gy - cry + 1, crx * 2, cry * 2);
    }
  }

  // ----------------------------------------------------------- volumetrics

  drawVolumetrics(wg, game) {
    if (!this.on || !this.q.vol) return;
    const t0 = now();
    const L = this.L || DEFAULT_LIGHTING;
    const camX = game.camera.viewX;
    const frame = game.frame;
    const shY = game.camera.shakeY || 0;
    const shafts = L.shafts;
    if (shafts && shafts.length) {
      wg.save();
      wg.imageSmoothingEnabled = true;
      wg.globalCompositeOperation = 'lighter';
      const n = Math.min(shafts.length, this.q.shafts);
      for (let i = 0; i < n; i++) {
        const s = shafts[i];
        const lx = s.x - camX * (s.parallax === undefined ? 1 : s.parallax) + HALF;
        if (!s._grad) {
          const col = s.color || '#ffffff';
          const g = wg.createLinearGradient(0, 0, s.length, 0);
          g.addColorStop(0, rgbaCss(col, 0.9));
          g.addColorStop(0.5, rgbaCss(col, 0.38));
          g.addColorStop(1, rgbaCss(col, 0));
          s._grad = g;
        }
        let a = s.alpha === undefined ? 0.1 : s.alpha;
        if (s.flicker) {
          const f = s.flicker;
          a *= 1 - f[0] * 0.5 + f[0] * 0.25 * (Math.sin(frame * f[1] + (f[2] || 0)) + 1);
        }
        const w0 = s.width || 22;
        const w1 = s.spread === undefined ? w0 * 2.2 : s.spread;
        wg.save();
        wg.translate(lx, (s.y || 0) + shY);
        wg.rotate(s.angle || 0.8);
        wg.globalAlpha = a > 1 ? 1 : a;
        wg.fillStyle = s._grad;
        wg.beginPath();
        wg.moveTo(0, -w0);
        wg.lineTo(s.length, -w1);
        wg.lineTo(s.length, w1);
        wg.lineTo(0, w0);
        wg.closePath();
        wg.fill();
        wg.restore();
      }
      wg.restore();
    }
    const fog = L.fog;
    if (fog && fog.density > 0) {
      const tex = this.fogFor(fog.color || '#ffffff');
      wg.save();
      wg.imageSmoothingEnabled = true;
      wg.globalCompositeOperation = 'lighter';
      const speed = fog.speed === undefined ? 0.2 : fog.speed;
      const par = fog.parallax === undefined ? 0.22 : fog.parallax;
      for (let i = 0; i < 2; i++) {
        const p = par * (i ? 1.7 : 1);
        const v = speed * (i ? 1.6 : 1);
        let off = (camX * p + frame * v) % W;
        if (off < 0) off += W;
        wg.globalAlpha = Math.min(0.6, fog.density * (i ? 0.5 : 0.75));
        const y = i ? 12 : 0;
        wg.drawImage(tex, -off, y, W, H);
        wg.drawImage(tex, W - off, y, W, H);
      }
      wg.restore();
    }
    this.tVol += now() - t0;
  }

  // ---------------------------------------------------------- character light

  // One masked layer from scratch A into scratch B, then added over the
  // sprite on the world with `lighter`.
  maskLayer(wg, color, alpha, edx, edy, pw, ph, rx, ry, cw, ch, px, py) {
    const A = this.scratchA.canvas;
    const B = this.scratchB.canvas;
    const bg = this.scratchBg;
    bg.setTransform(1, 0, 0, 1, 0, 0);
    bg.globalCompositeOperation = 'source-over';
    bg.globalAlpha = 1;
    bg.clearRect(0, 0, pw, ph);
    bg.drawImage(A, 0, 0, pw, ph, 0, 0, pw, ph);
    bg.globalCompositeOperation = 'source-in';
    bg.fillStyle = color;
    bg.fillRect(0, 0, pw, ph);
    if (edx || edy) {
      bg.globalCompositeOperation = 'destination-out';
      bg.drawImage(A, 0, 0, pw, ph, edx, edy, pw, ph);
    }
    wg.save();
    wg.translate(px, py);
    wg.imageSmoothingEnabled = false;
    wg.globalCompositeOperation = 'lighter';
    wg.globalAlpha = alpha > 1 ? 1 : alpha;
    wg.drawImage(B, 0, 0, pw, ph, rx, ry, cw, ch);
    wg.restore();
  }

  // Called right after a fighter sprite is drawn. d: { img, sx, sy, sw, sh,
  // px, py, facing, scale, pivotX, pivotY, smooth }.
  character(wg, f, d) {
    if (!this.on || !this.q.char || !d) return;
    const t0 = now();
    const q = this.q;
    const flash = f.flash > 0 ? Math.min(1, f.flash) : 0;
    if (!q.rim && flash < 0.04) {
      this.tChar += now() - t0;
      return;
    }
    const w = d.sw * d.scale;
    const h = d.sh * d.scale;
    let x0 = -d.pivotX * d.scale;
    let x1 = x0 + w;
    if (d.facing < 0) {
      const t = x0;
      x0 = -x1;
      x1 = -t;
    }
    const y0 = -d.pivotY * d.scale;
    const y1 = y0 + h;
    const rx = Math.max(-OX, Math.floor(x0) - 3);
    const ry = Math.max(-OY, Math.floor(y0) - 3);
    const rx1 = Math.min(LW - OX, Math.ceil(x1) + 3);
    const ry1 = Math.min(LH - OY, Math.ceil(y1) + 3);
    if (rx1 <= rx || ry1 <= ry) {
      this.tChar += now() - t0;
      return;
    }
    const cw = rx1 - rx;
    const ch = ry1 - ry;
    const pw = cw * S;
    const ph = ch * S;
    // Copy the sprite into scratch A at the same physical scale and position.
    const ag = this.scratchAg;
    ag.setTransform(1, 0, 0, 1, 0, 0);
    ag.globalCompositeOperation = 'source-over';
    ag.globalAlpha = 1;
    ag.clearRect(0, 0, pw, ph);
    ag.setTransform(S, 0, 0, S, -rx * S, -ry * S);
    ag.imageSmoothingEnabled = d.smooth !== false;
    ag.save();
    if (d.facing < 0) ag.scale(-1, 1);
    ag.drawImage(d.img, d.sx, d.sy, d.sw, d.sh, -d.pivotX * d.scale, -d.pivotY * d.scale, w, h);
    ag.restore();

    const px = d.px;
    const py = d.py;
    if (q.rim) {
      const L = this.L || DEFAULT_LIGHTING;
      const key = L.key || {};
      let kx = key.dir ? key.dir[0] : 0;
      let ky = key.dir ? key.dir[1] : -1;
      const kl = Math.hypot(kx, ky) || 1;
      kx /= kl;
      ky /= kl;
      // Rim on the side facing the key light: erase a copy shifted away from it.
      // A pack may warm the rim light with its own colour (theme.rim).
      const ew = 2 * S;
      const strength = key.intensity === undefined ? 0.45 : key.intensity;
      const rimCol = (f && f.char && f.char.theme && f.char.theme.rim) || key.color || '#ffffff';
      this.maskLayer(
        wg,
        rimCol,
        0.28 + 0.24 * Math.min(1, strength),
        -kx * ew,
        -ky * ew,
        pw,
        ph,
        rx,
        ry,
        cw,
        ch,
        px,
        py
      );
      // The ambient tint is skipped while a hit flash is showing: the flash
      // already lifts the sprite, and this keeps hit frames inside budget.
      if (q.tint && flash < 0.1) {
        const amb = (this.L && this.L.ambient) || key.color || '#ffffff';
        this.maskLayer(wg, amb, 0.06, 0, 0, pw, ph, rx, ry, cw, ch, px, py);
      }
    }
    if (flash > 0.04) {
      const a = Math.min(0.12, flash * 0.16) * (this.reduceFlash ? 0.38 : 1);
      const col = (f.char && f.char.theme && f.char.theme.glow) || '#ffffff';
      this.maskLayer(wg, col, a, 0, 0, pw, ph, rx, ry, cw, ch, px, py);
    }
    this.tChar += now() - t0;
  }
}

function makeCanvasSized(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const g = c.getContext('2d');
  return { canvas: c, g };
}

// Scratch canvas for the optional stage outline, created on first use so
// headless tools that only import this module never touch the DOM.
let outlineBuf = null;

// Draw a dark silhouette ring behind a fighter sprite. Stages opt in with
// `characterOutline` in their lighting data, which gives the fighters a clear
// edge against busy, bright backgrounds. Call it before the sprite itself.
// d uses the same fields as Lighting.character.
export function characterOutline(wg, d, opt) {
  if (!wg || !d || !opt) return;
  if (!outlineBuf) outlineBuf = makeCanvasSized(LW * S, LH * S);
  const { canvas, g: ag } = outlineBuf;
  const w = d.sw * d.scale;
  const h = d.sh * d.scale;
  let x0 = -d.pivotX * d.scale;
  let x1 = x0 + w;
  if (d.facing < 0) {
    const t = x0;
    x0 = -x1;
    x1 = -t;
  }
  const y0 = -d.pivotY * d.scale;
  const y1 = y0 + h;
  const rad = Math.max(1, Math.min(3, Math.round(opt.radius || 1)));
  const rx = Math.max(-OX, Math.floor(x0) - rad - 1);
  const ry = Math.max(-OY, Math.floor(y0) - rad - 1);
  const rx1 = Math.min(LW - OX, Math.ceil(x1) + rad + 1);
  const ry1 = Math.min(LH - OY, Math.ceil(y1) + rad + 1);
  if (rx1 <= rx || ry1 <= ry) return;
  const cw = rx1 - rx;
  const ch = ry1 - ry;
  const pw = cw * S;
  const ph = ch * S;
  ag.setTransform(1, 0, 0, 1, 0, 0);
  ag.globalCompositeOperation = 'source-over';
  ag.globalAlpha = 1;
  ag.clearRect(0, 0, pw, ph);
  ag.setTransform(S, 0, 0, S, -rx * S, -ry * S);
  ag.imageSmoothingEnabled = d.smooth !== false;
  ag.save();
  if (d.facing < 0) ag.scale(-1, 1);
  ag.drawImage(d.img, d.sx, d.sy, d.sw, d.sh, -d.pivotX * d.scale, -d.pivotY * d.scale, w, h);
  ag.restore();
  // Tint the copy to the outline colour, keeping only its alpha shape.
  ag.setTransform(1, 0, 0, 1, 0, 0);
  ag.globalCompositeOperation = 'source-in';
  ag.fillStyle = opt.color || '#1a0620';
  ag.fillRect(0, 0, pw, ph);
  ag.globalCompositeOperation = 'source-over';
  const alpha = opt.alpha === undefined ? 0.9 : opt.alpha;
  wg.save();
  wg.translate(d.px, d.py);
  wg.imageSmoothingEnabled = false;
  wg.globalCompositeOperation = 'source-over';
  wg.globalAlpha = alpha;
  for (let oy = -rad; oy <= rad; oy++) {
    for (let ox = -rad; ox <= rad; ox++) {
      if (ox === 0 && oy === 0) continue;
      // Keep wider rings round instead of square at the corners.
      if (rad > 1 && ox !== 0 && oy !== 0 && Math.abs(ox) + Math.abs(oy) > rad + 1) continue;
      wg.drawImage(canvas, 0, 0, pw, ph, rx + ox, ry + oy, cw, ch);
    }
  }
  wg.restore();
}

// Stand-in lighting object for the old renderer when the buffers cannot be
// created at all. Every method is a no-op and `on` stays false.
export function makeLightsOff() {
  return {
    on: false,
    failed: true,
    level: 'off',
    label: 'OFF',
    ms: 0,
    tBuf: 0,
    tApply: 0,
    tChar: 0,
    tVol: 0,
    tShadow: 0,
    drawn: 0,
    bw: 1,
    bh: 1,
    lb: null,
    eb: null,
    reduceFlash: false,
    setQuality() {},
    character() {},
    drawShadows() {},
    apply() {},
    drawVolumetrics() {},
  };
}
