// Procedural backdrops for cinematic shots.
//
// Each entry is drawFn(g, game, t, params): it paints the 480x270 world buffer
// with canvas primitives only, in world space (x 0..1280, y is height above the
// floor at GROUND_LINE), anchored to the camera so a pan slides it.
// t is the frame count since the shot began.
//
// No allocation per frame: every gradient, palette and particle table is built
// once at load, and the draw loops write to local numbers only.

import { GROUND_LINE, VIEW } from '../config.js';
import { drawTalisman, RAINBOW, drawDollArt } from '../vfx.js';
import { bambooPyre } from './bamboo-pyre.js';

const TAU = Math.PI * 2;
const F = GROUND_LINE;
const BACKDROP_DOLL_OPT = { dir: 1, anim: 'idle', frame: 0, alpha: 0.95, scale: 0.72, bob: 0, spin: 0, glow: 0, flash: 0 };

// The first doll sprite pack on screen or in the roster, so the theater's
// hanging dolls use real doll art when it is loaded.
function dollSpritesOf(game) {
  if (!game) return null;
  const onStage = [game.cinematic && game.cinematic.a, game.p1, game.p2];
  for (let i = 0; i < onStage.length; i++) {
    const spr = onStage[i] && onStage[i].char && onStage[i].char.familiarSprites;
    if (spr && spr.anims) return spr;
  }
  const roster = game.roster || [];
  for (let i = 0; i < roster.length; i++) {
    const spr = roster[i] && roster[i].familiarSprites;
    if (spr && spr.anims) return spr;
  }
  return null;
}
// A shared empty param object, so a draw caller never allocates one.
export const NO_PARAMS = Object.freeze({});
const NO_LIST = Object.freeze([]);

// ------------------------------------------------------------------ registry

const REG = new Map();

// register(id, drawFn, params) — params is the slider list for the gallery.
export function register(id, drawFn, params) {
  REG.set(id, { draw: drawFn, params: params || NO_LIST });
}

export function get(id) {
  const e = REG.get(id);
  return e ? e.draw : null;
}

export function has(id) {
  return REG.has(id);
}

export function paramsOf(id) {
  const e = REG.get(id);
  return e ? e.params : NO_LIST;
}

export function ids() {
  return Array.from(REG.keys());
}

// The camera x the backdrop is built around. A shot may leave the camera out.
function camX(game) {
  const c = game && game.camera;
  return c && Number.isFinite(c.x) ? c.x : VIEW.w / 2;
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// ------------------------------------------------------------------ gradients

// One gradient per (context, key). A key names a fixed shape, so the cached
// object stays valid while the camera moves.
const GRADS = new WeakMap();

function cache(g) {
  let m = GRADS.get(g);
  if (!m) {
    m = new Map();
    GRADS.set(g, m);
  }
  return m;
}

function grad(g, key, x0, y0, x1, y1, stops) {
  const m = cache(g);
  let v = m.get(key);
  if (!v) {
    v = g.createLinearGradient(x0, y0, x1, y1);
    for (let i = 0; i + 1 < stops.length; i += 2) v.addColorStop(stops[i], stops[i + 1]);
    m.set(key, v);
  }
  return v;
}

// A radial gradient centred on the origin. Callers translate it into place.
function radial(g, key, r0, r1, stops) {
  const m = cache(g);
  let v = m.get(key);
  if (!v) {
    v = g.createRadialGradient(0, 0, r0, 0, 0, r1);
    for (let i = 0; i + 1 < stops.length; i += 2) v.addColorStop(stops[i], stops[i + 1]);
    m.set(key, v);
  }
  return v;
}

// ------------------------------------------------------------------ 1. torii

const SKY_VOID = [0, '#05030d', 0.42, '#180726', 0.72, '#3a0b1e', 0.9, '#65132a', 1, '#12040c'];
const HALO_VOID = [0, 'rgba(255,120,90,0.34)', 0.45, 'rgba(210,40,50,0.12)', 1, 'rgba(0,0,0,0)'];

function toriiVoid(g, game, t, params) {
  const P = params || NO_PARAMS;
  const cx = camX(game);
  const x0 = Math.round(cx - 380);
  const w = 760;
  const glow = P.glow || '#ff4a35';
  const density = P.density === undefined ? 0.6 : clamp01(P.density);

  g.fillStyle = grad(g, 'void.sky', 0, -140, 0, F + 10, SKY_VOID);
  g.fillRect(x0, -140, w, F + 150);

  // A scatter of stars, twinkling on t.
  g.fillStyle = '#f4e8ff';
  for (let i = 0; i < 46; i++) {
    const sx = x0 + ((i * 137) % w);
    const sy = 6 + ((i * 71) % 118);
    g.globalAlpha = 0.12 + 0.5 * Math.abs(Math.sin(t * 0.02 + i));
    g.fillRect(sx, sy, i % 6 === 0 ? 2 : 1, 1);
  }
  g.globalAlpha = 1;

  // The corridor light: a hot glow at the vanishing point.
  g.save();
  g.translate(cx, 96);
  g.fillStyle = radial(g, 'r:void.halo', 6, 210, HALO_VOID);
  g.fillRect(-210, -210, 420, 420);
  g.restore();

  // Floor.
  g.fillStyle = '#10030b';
  g.fillRect(x0, F, w, 80);
  g.fillStyle = 'rgba(255,110,80,0.16)';
  g.fillRect(x0, F, w, 1);

  // The gates: far to near, so the near ones overlap.
  const N = 14;
  const scroll = (t * 0.035) % N;
  for (let i = N - 1; i >= 0; i--) {
    const z = (((i + N - scroll) % N) + N) % N / N;
    const k = Math.pow(z, 1.7);
    const baseY = 108 + (F - 108) * k;
    const halfW = 16 + 152 * k;
    const hgt = 20 + 120 * k;
    const pw = 2 + 9 * k;
    const beam = 2 + 8 * k;
    const topY = baseY - hgt;
    const left = cx - halfW;
    const right = cx + halfW;

    g.fillStyle = '#1a0410';
    g.fillRect(left, topY, pw, hgt);
    g.fillRect(right - pw, topY, pw, hgt);
    // Top beam, then the lower tie beam.
    g.fillRect(cx - halfW - 4 - 8 * k, topY, halfW * 2 + 8 + 16 * k, beam);
    g.fillRect(cx - halfW - 1, topY + beam + 5 * k + 3, halfW * 2 + 2, beam * 0.62);

    // A lit edge in the gate colour sells the glow of the corridor.
    g.globalAlpha = 0.18 + 0.5 * z;
    g.strokeStyle = glow;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(left + pw, topY + beam);
    g.lineTo(left + pw, baseY);
    g.moveTo(right - pw, topY + beam);
    g.lineTo(right - pw, baseY);
    g.stroke();
    g.globalAlpha = 1;
  }

  // Paper talismans, falling slowly. They are drawn after the gates, so they
  // drift in front of the corridor.
  const n = Math.round(6 + 22 * density);
  for (let i = 0; i < n; i++) {
    const drop = (i * 53 + t * (0.28 + (i % 4) * 0.1)) % (F + 34);
    const sx = cx - 160 + ((i * 61 + Math.sin(t * 0.01 + i) * 12) % 320);
    const rot = Math.sin(t * 0.02 + i * 1.7) * 0.35;
    const a = 0.4 + 0.35 * Math.abs(Math.sin(t * 0.03 + i));
    drawTalisman(g, sx, F - drop, 9 + (i % 3) * 3, rot, a);
  }
}

// ------------------------------------------------------------------ 2. tunnel

const SKY_TUNNEL = [0, '#02030a', 0.5, '#0a0a22', 0.88, '#1b0730', 1, '#05030c'];
const CORE_TUNNEL = [0, 'rgba(255,255,255,0.95)', 0.35, 'rgba(200,150,255,0.35)', 1, 'rgba(0,0,0,0)'];

function starTunnel(g, game, t, params) {
  const P = params || NO_PARAMS;
  const cx = camX(game);
  const x0 = Math.round(cx - 380);
  const k = P.intensity === undefined ? 0.7 : clamp01(P.intensity);
  const cy = F - 96;

  g.fillStyle = grad(g, 'tunnel.sky', 0, -140, 0, F + 10, SKY_TUNNEL);
  g.fillRect(x0, -140, 760, F + 150);

  g.save();
  g.translate(cx, cy);
  g.globalCompositeOperation = 'lighter';

  // Rings running outward: the tunnel wall.
  for (let i = 0; i < 18; i++) {
    const p = (i / 18 + t * (0.004 + 0.012 * k)) % 1;
    const r = 4 + Math.pow(p, 2.4) * 560;
    g.globalAlpha = (0.05 + 0.38 * k) * (1 - p * 0.55);
    g.strokeStyle = RAINBOW[i % RAINBOW.length];
    g.lineWidth = 1 + 4 * p + 2 * k;
    g.beginPath();
    g.arc(0, 0, r, 0, TAU);
    g.stroke();
  }
  g.globalAlpha = 1;

  // Spokes between the rings.
  g.lineWidth = 1;
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * TAU + t * 0.003;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    g.globalAlpha = (0.05 + 0.2 * k) * 0.8;
    g.strokeStyle = RAINBOW[i % RAINBOW.length];
    g.beginPath();
    g.moveTo(ca * 22, sa * 22);
    g.lineTo(ca * 430, sa * 430);
    g.stroke();
  }
  g.globalAlpha = 1;

  // Speed streaks, faster as the intensity rises.
  for (let i = 0; i < 40; i++) {
    const p = (i * 0.137 + t * (0.012 + 0.03 * k)) % 1;
    const a = i * 2.39996 + t * 0.0015;
    const r0 = 18 + p * p * 520;
    const len = 6 + 70 * p * (0.4 + k);
    const ca = Math.cos(a);
    const sa = Math.sin(a) * 0.82;
    g.globalAlpha = (0.15 + 0.55 * k) * Math.sin(p * Math.PI);
    g.strokeStyle = RAINBOW[(i + 3) % RAINBOW.length];
    g.lineWidth = 1 + 2 * p;
    g.beginPath();
    g.moveTo(ca * r0, sa * r0);
    g.lineTo(ca * (r0 + len), sa * (r0 + len));
    g.stroke();
  }
  g.globalAlpha = 1;

  // A white hot core at the far end.
  g.translate(0, 0);
  g.globalAlpha = 0.2 + 0.65 * k;
  g.fillStyle = radial(g, 'r:tunnel.core', 2, 130, CORE_TUNNEL);
  g.fillRect(-130, -130, 260, 260);
  g.restore();

  // Floor haze under the tunnel.
  g.fillStyle = 'rgba(30,10,60,0.55)';
  g.fillRect(x0, F, 760, 80);
}

// ------------------------------------------------------------------ 3. puppet

const SKY_STAGE = [0, '#1b0a12', 0.55, '#3a1220', 1, '#12050a'];
const RED_CURTAIN = ['#7d0f24', '#5c0a1a', '#9c1730'];

function puppetTheater(g, game, t, params) {
  const P = params || NO_PARAMS;
  const cx = camX(game);
  const x0 = Math.round(cx - 380);
  // `open` pins the curtain opening (0 shut, 1 wide open); no value keeps the
  // slow idle sway. `lamps` dims the footlights, for a blackout.
  const open = P.open === undefined ? 0.32 + 0.3 * Math.sin(t * 0.011) : clamp01(P.open);
  const lamps = P.lamps === undefined ? 1 : clamp01(P.lamps);
  const halfStage = 210;

  // The house behind the stage.
  g.fillStyle = grad(g, 'puppet.sky', 0, -140, 0, F + 10, SKY_STAGE);
  g.fillRect(x0, -140, 760, F + 150);

  // Painted flats: a forest and a moon, in two flat greens.
  const fx = cx - halfStage;
  const fw = halfStage * 2;
  g.fillStyle = '#1d3a2e';
  g.fillRect(fx, 96, fw, F - 96);
  g.fillStyle = '#2d5a44';
  for (let i = 0; i < 9; i++) {
    const bx = fx + 18 + i * 44;
    const h = 40 + ((i * 37) % 46);
    g.beginPath();
    g.moveTo(bx - 16, F);
    g.lineTo(bx, F - h);
    g.lineTo(bx + 16, F);
    g.closePath();
    g.fill();
    g.fillStyle = '#1d3a2e';
    g.fillRect(bx - 2, F - h * 0.4, 4, h * 0.4);
    g.fillStyle = '#2d5a44';
  }
  g.fillStyle = '#f6ecc9';
  g.beginPath();
  g.arc(cx + 118, 74, 26, 0, TAU);
  g.fill();

  // Stage apron and a low front wall.
  g.fillStyle = '#3a1420';
  g.fillRect(fx - 16, F, fw + 32, 60);
  g.fillStyle = '#1b0810';
  g.fillRect(fx - 16, F + 16, fw + 32, 8);

  // Velvet curtains: each side pulls back by the same amount.
  const cover = (1 - open) * halfStage;
  for (let side = 0; side < 2; side++) {
    const edge = side === 0 ? fx : fx + fw;
    const dir = side === 0 ? 1 : -1;
    const cw = cover;
    for (let i = 0; i < 7; i++) {
      g.fillStyle = RED_CURTAIN[i % 3];
      const band = cw / 7;
      const bx = edge + dir * (i * band) - (side === 0 ? 0 : cw);
      g.fillRect(bx, 24, band + 1, F - 24);
      // A soft fold: a darker line on the inner edge of each band.
      g.fillStyle = 'rgba(0,0,0,0.22)';
      g.fillRect(bx + (side === 0 ? band - 1 : 0), 24, 1, F - 24);
    }
    // Scalloped hem.
    g.fillStyle = '#4a0816';
    for (let i = 0; i < 7; i++) {
      const band = cw / 7;
      const bx = edge + dir * (i * band) - (side === 0 ? 0 : cw);
      g.beginPath();
      g.arc(bx + band / 2, F, band / 2, 0, Math.PI);
      g.fill();
    }
  }

  // Gold valance across the top of the opening.
  g.fillStyle = '#c9a24a';
  g.fillRect(fx - 10, 18, fw + 20, 7);
  g.fillStyle = '#8a6a24';
  g.fillRect(fx - 10, 25, fw + 20, 2);

  // Footlights along the front edge, pulsing a little.
  for (let i = 0; i < 9; i++) {
    const lx = fx + 14 + i * ((fw - 28) / 8);
    const ly = F + 10;
    const pulse = 0.55 + 0.45 * Math.abs(Math.sin(t * 0.06 + i * 0.7));
    g.globalAlpha = 0.5 * pulse * lamps;
    g.fillStyle = '#ffcf7a';
    g.beginPath();
    g.arc(lx, ly, 10, 0, TAU);
    g.fill();
    g.globalAlpha = 0.4 + 0.6 * lamps;
    g.fillStyle = lamps < 0.3 ? '#6b5a48' : '#fff2cc';
    g.fillRect(lx - 2, ly - 2, 4, 4);
    g.globalAlpha = 1;
    g.fillStyle = '#2a0d16';
    g.fillRect(lx - 4, ly + 4, 8, 2);
  }

  // Ceiling rafters in front of the stage, and the dolls that hang from them.
  g.fillStyle = '#170912';
  g.fillRect(x0, -20, 760, 22);
  g.fillStyle = '#2a1018';
  for (let i = 0; i < 3; i++) g.fillRect(x0, 2 + i * 11, 760, 4);
  g.fillStyle = '#3a1622';
  for (let i = 0; i < 3; i++) g.fillRect(x0, 6 + i * 11, 760, 1);

  const dspr = dollSpritesOf(game);
  for (let i = 0; i < 5; i++) {
    const sway = Math.sin(t * 0.03 + i * 1.3) * 5;
    const hx = cx - 170 + i * 84 + sway;
    const drop = 58 + (i % 3) * 14;
    g.strokeStyle = 'rgba(255,210,94,0.35)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(hx, 26);
    g.lineTo(hx, drop);
    g.stroke();
    // A hanging doll: the pack's doll sprite art when it is loaded, else a
    // small blocky doll for previews with no roster loaded.
    let drawn = false;
    if (dspr) {
      const o = BACKDROP_DOLL_OPT;
      o.dir = 1;
      o.frame = t * 0.1 + i * 2;
      o.alpha = 0.95;
      drawn = drawDollArt(g, dspr, hx, drop + 20, o);
    }
    if (drawn) continue;
    g.fillStyle = '#e9e2dc';
    g.beginPath();
    g.arc(hx, drop + 6, 6, 0, TAU);
    g.fill();
    g.fillStyle = i % 2 ? '#4f8fe8' : '#8d1526';
    g.beginPath();
    g.moveTo(hx - 7, drop + 12);
    g.lineTo(hx + 7, drop + 12);
    g.lineTo(hx + 4, drop + 26);
    g.lineTo(hx - 4, drop + 26);
    g.closePath();
    g.fill();
    g.fillStyle = '#ffd25e';
    g.fillRect(hx - 3, drop + 4, 2, 2);
    g.fillRect(hx + 2, drop + 4, 2, 2);
    g.fillStyle = '#1a1206';
    g.fillRect(hx - 2, drop + 26, 1, 4);
    g.fillRect(hx + 1, drop + 26, 1, 4);
  }
}

// ------------------------------------------------------------------ 4. lake

const SKY_ICE = [0, '#0a1a2a', 0.45, '#1d3f5a', 0.78, '#4b7f96', 1, '#0c1c28'];
const LAKE_ICE = [0, '#7fb4c6', 0.4, '#4d8095', 1, '#16303c'];
const COLD_FOG = [0, 'rgba(150,225,255,0.30)', 1, 'rgba(10,40,60,0)'];

// The thermometer falls toward its target instead of jumping, so a freeze
// value that rises reads as a drop.
let mercuryShown = 1;

// Fixed snow: 96 flakes with their own start point and speed.
const FLAKES = [];
for (let i = 0; i < 96; i++) {
  FLAKES.push({
    x: (i * 137) % 620,
    y: (i * 71) % 300,
    sp: 0.18 + (i % 5) * 0.08,
    ph: i * 1.7,
    s: i % 7 === 0 ? 2 : 1,
  });
}

function frozenLake(g, game, t, params) {
  const P = params || NO_PARAMS;
  const cx = camX(game);
  const x0 = Math.round(cx - 380);
  const freeze = P.freeze === undefined ? 0.35 : clamp01(P.freeze);
  const still = 1 - freeze * 0.94;
  const horizon = 132;

  g.fillStyle = grad(g, 'ice.sky', 0, -120, 0, horizon, SKY_ICE);
  g.fillRect(x0, -120, 760, horizon + 120);
  g.fillStyle = grad(g, 'ice.lake', 0, horizon, 0, 272, LAKE_ICE);
  g.fillRect(x0, horizon, 760, 140);

  // Far treeline and two mountains.
  g.fillStyle = 'rgba(10,30,44,0.75)';
  for (let i = 0; i < 12; i++) {
    const bx = x0 + i * 66;
    const h = 14 + ((i * 29) % 22);
    g.beginPath();
    g.moveTo(bx, horizon + 2);
    g.lineTo(bx + 22, horizon - h);
    g.lineTo(bx + 44, horizon + 2);
    g.closePath();
    g.fill();
  }
  g.fillStyle = 'rgba(190,235,250,0.28)';
  g.beginPath();
  g.moveTo(cx - 250, horizon);
  g.lineTo(cx - 150, horizon - 74);
  g.lineTo(cx - 40, horizon);
  g.closePath();
  g.fill();

  // Ice sheen lines on the lake.
  g.fillStyle = 'rgba(220,250,255,0.16)';
  for (let i = 0; i < 9; i++) {
    const ly = horizon + 12 + i * 13;
    g.fillRect(x0 + 40 + (i % 3) * 30, ly, 640 - (i % 4) * 80, 1);
  }

  // Snow. With freeze at 1 every flake holds still.
  for (let i = 0; i < 96; i++) {
    const f = FLAKES[i];
    const fy = (f.y + t * f.sp * still) % 300;
    const fx = x0 + 20 + ((f.x + Math.sin(t * 0.02 * still + f.ph) * 8 * still) % 640);
    g.globalAlpha = 0.5 + 0.4 * freeze;
    g.fillStyle = freeze > 0.5 ? '#dff6ff' : '#ffffff';
    g.fillRect(Math.round(fx), Math.round(fy), f.s, f.s);
  }
  g.globalAlpha = 1;

  // The cold wash over the whole frame.
  if (freeze > 0.01) {
    g.globalAlpha = 0.34 * freeze;
    g.fillStyle = '#5fb4dd';
    g.fillRect(x0, -120, 760, 400);
    g.globalAlpha = 1;
    g.save();
    g.translate(cx, 60);
    g.fillStyle = radial(g, 'r:ice.fog', 40, 320, COLD_FOG);
    g.globalAlpha = freeze;
    g.fillRect(-320, -320, 640, 640);
    g.globalAlpha = 1;
    g.restore();
  }

  // Thermometer: mercury drops with the freeze value.
  const tx = Math.round(cx + 196);
  const top = 62;
  const bot = 196;
  g.fillStyle = 'rgba(6,16,22,0.72)';
  g.fillRect(tx - 9, top - 8, 18, bot - top + 24);
  g.strokeStyle = '#dff6ff';
  g.lineWidth = 1;
  g.strokeRect(tx - 8.5, top - 7.5, 17, bot - top + 22);
  // Glass tube and bulb.
  g.fillStyle = '#0b1c26';
  g.fillRect(tx - 4, top, 8, bot - top);
  g.beginPath();
  g.arc(tx, bot + 6, 9, 0, TAU);
  g.fill();
  const want = 1 - freeze * 0.92;
  mercuryShown += (want - mercuryShown) * 0.08;
  if (Math.abs(want - mercuryShown) < 0.002) mercuryShown = want;
  const mercury = Math.max(4, (bot - top) * mercuryShown);
  g.fillStyle = freeze > 0.66 ? '#8fe3ff' : '#e5452e';
  g.fillRect(tx - 2, bot - mercury, 4, mercury);
  g.beginPath();
  g.arc(tx, bot + 6, 6, 0, TAU);
  g.fill();
  // Scale ticks.
  g.fillStyle = 'rgba(223,246,255,0.7)';
  for (let i = 0; i <= 6; i++) {
    const ty = top + ((bot - top) * i) / 6;
    g.fillRect(tx + 5, Math.round(ty), i % 2 ? 3 : 5, 1);
  }
}

// ------------------------------------------------------------------ 5. library

const SKY_LIB = [0, '#120a1e', 0.5, '#241436', 1, '#0a0512'];
const WARM_LIB = [0, 'rgba(255,200,120,0.55)', 0.5, 'rgba(255,170,90,0.16)', 1, 'rgba(0,0,0,0)'];
const SHAFT_LIB = [0, 'rgba(255,232,170,0.30)', 0.55, 'rgba(255,200,120,0.10)', 1, 'rgba(255,180,90,0)'];
const BOOKS = ['#8d3b2f', '#3f5c8c', '#7a6a2a', '#4f7a52', '#7b3f6e', '#a05a2c', '#2f6a7a'];

function shelf(g, x, base, h, w, lit, t, seed) {
  // The case.
  g.fillStyle = lit ? '#3a2a1e' : '#1d1410';
  g.fillRect(x, base - h, w, h);
  g.fillStyle = lit ? 'rgba(255,190,110,0.10)' : 'rgba(0,0,0,0.25)';
  g.fillRect(x, base - h, w, h);
  const rows = 4;
  const rh = h / rows;
  for (let r = 0; r < rows; r++) {
    const ry = base - h + r * rh + rh - 3;
    g.fillStyle = lit ? '#4a3423' : '#241a14';
    g.fillRect(x + 1, ry, w - 2, 3);
    const slots = Math.max(3, Math.round(w / 9));
    const bw = (w - 4) / slots;
    for (let i = 0; i < slots; i++) {
      const bh = rh * (0.5 + ((i * 13 + r * 7 + seed) % 5) * 0.06);
      g.fillStyle = BOOKS[(i + r * 3 + seed) % BOOKS.length];
      g.globalAlpha = lit ? 1 : 0.5;
      g.fillRect(x + 2 + i * bw, ry - bh, Math.max(2, bw - 1.5), bh);
    }
    g.globalAlpha = 1;
  }
}

function libraryNight(g, game, t, params) {
  const P = params || NO_PARAMS;
  const cx = camX(game);
  const x0 = Math.round(cx - 380);
  const lit = Math.max(0, Math.round(P.litCount === undefined ? 3 : P.litCount));
  const split = P.split === undefined ? 0 : clamp01(P.split);

  g.fillStyle = grad(g, 'lib.sky', 0, -140, 0, F + 10, SKY_LIB);
  g.fillRect(x0, -140, 760, F + 150);

  // Ceiling. A split opens a wedge that shows a moon and a sun.
  g.fillStyle = '#160c22';
  g.fillRect(x0, -140, 760, 150);
  if (split > 0.01) {
    const gap = 26 + split * 190;
    g.fillStyle = '#0b1530';
    g.beginPath();
    g.moveTo(cx - gap, -20);
    g.lineTo(cx - gap * 0.55, 26);
    g.lineTo(cx + gap * 0.55, 26);
    g.lineTo(cx + gap, -20);
    g.closePath();
    g.fill();
    // Moon on the left of the gap, sun on the right.
    g.save();
    g.beginPath();
    g.moveTo(cx - gap, -20);
    g.lineTo(cx - gap * 0.55, 26);
    g.lineTo(cx - 2, 26);
    g.lineTo(cx - 2, -20);
    g.closePath();
    g.clip();
    g.fillStyle = '#eff3ff';
    g.beginPath();
    g.arc(cx - 46, 4, 30, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(140,160,200,0.25)';
    g.beginPath();
    g.arc(cx - 56, -4, 7, 0, TAU);
    g.fill();
    g.restore();
    g.save();
    g.beginPath();
    g.moveTo(cx + 2, -20);
    g.lineTo(cx + 2, 26);
    g.lineTo(cx + gap * 0.55, 26);
    g.lineTo(cx + gap, -20);
    g.closePath();
    g.clip();
    g.fillStyle = '#ffb23e';
    g.beginPath();
    g.arc(cx + 44, 4, 28, 0, TAU);
    g.fill();
    g.fillStyle = '#ffe08a';
    g.beginPath();
    g.arc(cx + 44, 4, 16, 0, TAU);
    g.fill();
    g.restore();
    // Light falls from the opening, fading as it reaches the floor.
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = grad(g, 'lib.shaft', 0, 26, 0, F, SHAFT_LIB);
    g.globalAlpha = split;
    g.beginPath();
    g.moveTo(cx - gap * 0.55, 26);
    g.lineTo(cx + gap * 0.55, 26);
    g.lineTo(cx + gap * 1.6, F);
    g.lineTo(cx - gap * 1.6, F);
    g.closePath();
    g.fill();
    g.restore();
    g.globalAlpha = 1;
  }

  // Endless shelves: both walls recede to a point near the middle.
  for (let side = 0; side < 2; side++) {
    const dir = side === 0 ? -1 : 1;
    for (let i = 0; i < 8; i++) {
      const d = i / 7;
      const w = 74 * (1 - d * 0.72);
      const h = 190 * (1 - d * 0.62);
      const base = F - 54 * d;
      const sx = cx + dir * (300 - 250 * d) - (dir < 0 ? w : 0);
      shelf(g, Math.round(sx), Math.round(base), Math.round(h), Math.round(w), i < lit, t, i * 3 + side);
      if (i < lit) {
        // A candle on the lit shelf, with a short warm glow.
        const lx = sx + w / 2;
        const ly = base - h * 0.55;
        g.fillStyle = '#f6e6c0';
        g.fillRect(Math.round(lx) - 1, Math.round(ly) - 8, 3, 8);
        g.fillStyle = '#ffd25e';
        g.fillRect(Math.round(lx) - 1, Math.round(ly) - 11, 3, 3);
        g.save();
        g.translate(lx, ly - 10);
        g.globalAlpha = 0.5 + 0.2 * Math.sin(t * 0.12 + i);
        g.fillStyle = radial(g, 'r:lib.candle', 1, 46, WARM_LIB);
        g.fillRect(-46, -46, 92, 92);
        g.restore();
        g.globalAlpha = 1;
      }
    }
  }

  // Reading floor and a runner carpet down the middle.
  g.fillStyle = '#140c1e';
  g.fillRect(x0, F, 760, 80);
  g.fillStyle = '#4a1a2a';
  g.fillRect(cx - 90, F + 6, 180, 40);
  g.fillStyle = 'rgba(255,190,110,0.14)';
  g.fillRect(x0, F, 760, 1);

  // Dust in the candlelight.
  g.fillStyle = '#e9d6ff';
  for (let i = 0; i < 34; i++) {
    const dx = x0 + ((i * 97 + t * 0.3) % 760);
    const dy = 10 + ((i * 53 + Math.sin(i + t * 0.02) * 14) % (F - 10));
    g.globalAlpha = 0.1 + 0.28 * Math.abs(Math.sin(i + t * 0.04));
    g.fillRect(Math.round(dx), Math.round(dy), 1, 1);
  }
  g.globalAlpha = 1;
}

// ------------------------------------------------------------------ 6. red moon

const SKY_RED = [0, '#0a0206', 0.5, '#2a0410', 0.86, '#5c0a18', 1, '#140208'];
const MOON_RED = [0, 'rgba(255,120,110,0.95)', 0.55, 'rgba(215,40,50,0.9)', 1, 'rgba(120,10,20,0.85)'];
const MOON_HALO = [0, 'rgba(255,70,70,0.35)', 0.6, 'rgba(180,20,40,0.10)', 1, 'rgba(0,0,0,0)'];

function redMoonNight(g, game, t, params) {
  const P = params || NO_PARAMS;
  const cx = camX(game);
  const x0 = Math.round(cx - 380);
  const crack = P.crack === undefined ? 0.4 : clamp01(P.crack);

  g.fillStyle = grad(g, 'red.sky', 0, -140, 0, F + 10, SKY_RED);
  g.fillRect(x0, -140, 760, F + 150);

  // The moon, high and enormous.
  g.save();
  g.translate(cx + 10, 78);
  g.globalAlpha = 0.9;
  g.fillStyle = radial(g, 'r:red.halo', 30, 300, MOON_HALO);
  g.fillRect(-300, -300, 600, 600);
  g.globalAlpha = 1;
  g.fillStyle = radial(g, 'r:red.moon', 4, 96, MOON_RED);
  g.beginPath();
  g.arc(0, 0, 92, 0, TAU);
  g.fill();
  // Craters.
  g.fillStyle = 'rgba(120,12,26,0.45)';
  for (let i = 0; i < 7; i++) {
    const a = i * 2.39996;
    const r = 18 + (i % 3) * 16;
    g.beginPath();
    g.arc(Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.8, 5 + (i % 4) * 4, 0, TAU);
    g.fill();
  }
  g.restore();

  // Bats crossing the moon.
  g.fillStyle = '#12020a';
  for (let i = 0; i < 16; i++) {
    const bx = x0 + ((i * 89 + t * (0.7 + (i % 4) * 0.25)) % 780);
    const by = 30 + ((i * 41) % 118) + Math.sin(t * 0.04 + i) * 5;
    const flap = Math.sin(t * 0.35 + i * 1.7);
    g.beginPath();
    g.moveTo(bx, by);
    g.lineTo(bx - 6, by - 5 - flap * 3);
    g.lineTo(bx - 11, by + 1);
    g.lineTo(bx - 4, by + 2);
    g.lineTo(bx, by + 3);
    g.lineTo(bx + 4, by + 2);
    g.lineTo(bx + 11, by + 1);
    g.lineTo(bx + 6, by - 5 - flap * 3);
    g.closePath();
    g.fill();
  }

  // Red lightning: a short flash every 150 frames, two forked bolts.
  const beat = t % 150;
  if (beat < 9) {
    const a = beat < 5 ? 0.9 : 0.35;
    g.save();
    g.globalAlpha = a;
    g.strokeStyle = '#ff8c78';
    g.lineWidth = 2;
    for (let b = 0; b < 2; b++) {
      const bx = cx - 150 + b * 300;
      g.beginPath();
      g.moveTo(bx, -20);
      for (let i = 1; i <= 7; i++) {
        const yy = -20 + i * 16;
        const xx = bx + Math.sin(i * 2.1 + b * 3 + t * 0.4) * (8 + i * 2);
        g.lineTo(xx, yy);
      }
      g.stroke();
    }
    g.globalAlpha = a * 0.18;
    g.fillStyle = '#ff5a5a';
    g.fillRect(x0, -140, 760, F + 150);
    g.restore();
  }

  // Ground, cracked open from the middle.
  g.fillStyle = '#150309';
  g.fillRect(x0, F, 760, 80);
  g.fillStyle = 'rgba(255,80,70,0.18)';
  g.fillRect(x0, F, 760, 1);

  if (crack > 0.01) {
    g.strokeStyle = '#ff6b52';
    g.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      // Crack angles stay in the lower half, so the breaks run along the floor.
      const ang = 0.25 + i * 0.32;
      const len = (40 + (i % 4) * 34) * crack;
      g.lineWidth = 1 + (i % 2) * 1.4;
      g.globalAlpha = 0.35 + 0.55 * crack;
      g.beginPath();
      g.moveTo(cx + (i - 4) * 6, F + 2);
      for (let s = 1; s <= 5; s++) {
        const k = s / 5;
        const px = cx + (i - 4) * 6 + Math.cos(ang) * len * k;
        const py = F + 2 + Math.sin(ang) * len * k * 0.45 + (s % 2 ? 2 : -2);
        g.lineTo(px, py);
      }
      g.stroke();
    }
    // A hot seam at the centre of the cracks.
    g.globalAlpha = 0.5 * crack;
    g.fillStyle = '#ffd0a0';
    g.beginPath();
    g.ellipse(cx, F + 3, 18 + 34 * crack, 5, 0, 0, TAU);
    g.fill();
    g.globalAlpha = 1;
    g.lineCap = 'butt';
  }
}

// ------------------------------------------------------------------ 7. starfield

const SKY_STARS = [0, '#04020a', 0.5, '#120a26', 0.85, '#24123f', 1, '#0a0518'];
const STAR_GLOW = [0, 'rgba(255,220,150,0.20)', 0.6, 'rgba(180,120,255,0.10)', 1, 'rgba(0,0,0,0)'];

function starfield(g, game, t, params) {
  const P = params || NO_PARAMS;
  const cx = camX(game);
  const x0 = Math.round(cx - 380);
  const glow = P.glow || '#ffd25e';
  const d = P.density === undefined ? 0.7 : clamp01(P.density);

  g.fillStyle = grad(g, 'stars.sky', 0, -140, 0, F + 10, SKY_STARS);
  g.fillRect(x0, -140, 760, F + 150);

  // Two soft nebula bands, so the sky is not flat.
  g.save();
  g.translate(cx - 120, 62);
  g.fillStyle = radial(g, 'r:stars.nebA', 10, 240, STAR_GLOW);
  g.fillRect(-240, -240, 480, 480);
  g.restore();
  g.save();
  g.translate(cx + 160, 40);
  g.fillStyle = radial(g, 'r:stars.nebB', 10, 200, STAR_GLOW);
  g.fillRect(-200, -200, 400, 400);
  g.restore();

  // Scattered stars, twinkling on t.
  const n = Math.round(50 + 130 * d);
  for (let i = 0; i < n; i++) {
    const sx = x0 + ((i * 131) % 760);
    const sy = -40 + ((i * 67) % (F + 30));
    const tw = 0.3 + 0.7 * Math.abs(Math.sin(t * 0.02 + i));
    g.globalAlpha = 0.2 + 0.7 * tw * (0.4 + 0.6 * d);
    g.fillStyle = i % 11 === 0 ? glow : i % 5 === 0 ? '#bfe0ff' : '#f4f0ff';
    const s = i % 9 === 0 ? 2 : 1;
    g.fillRect(sx, sy, s, s);
  }
  g.globalAlpha = 1;

  // A few bright stars with a cross sparkle.
  for (let i = 0; i < 5; i++) {
    const sx = x0 + 60 + ((i * 151) % 640);
    const sy = 8 + ((i * 43) % 112);
    const a = 0.5 + 0.5 * Math.sin(t * 0.05 + i * 1.7);
    g.globalAlpha = 0.45 + 0.45 * a;
    g.fillStyle = '#ffffff';
    g.fillRect(Math.round(sx) - 2, Math.round(sy), 5, 1);
    g.fillRect(Math.round(sx), Math.round(sy) - 2, 1, 5);
  }
  g.globalAlpha = 1;

  // The floor stays dark, so the actors read against the sky.
  g.fillStyle = '#0b0716';
  g.fillRect(x0, F, 760, 80);
  g.fillStyle = 'rgba(255,210,94,0.12)';
  g.fillRect(x0, F, 760, 1);
}

// ------------------------------------------------------------------ 8. sunburst

// A flat cartoon card: warm yellow with radial stripes that turn slowly.
// Used for the "Big Talk" shot of PERFECT FREEZE.
function sunburst(g, game, t, params) {
  const P = params || NO_PARAMS;
  const cx = camX(game);
  const x0 = Math.round(cx - 380);
  const ray = P.color || '#ffd83a';
  const rays = P.rays === undefined ? 16 : Math.max(4, Math.round(P.rays));
  g.fillStyle = '#fff4b8';
  g.fillRect(x0, -140, 760, 430);
  g.save();
  g.translate(cx, 118);
  const spin = t * 0.004;
  const R = 560;
  for (let i = 0; i < rays; i++) {
    const a0 = spin + (i / rays) * TAU;
    const a1 = a0 + (TAU / rays) * 0.5;
    g.globalAlpha = 0.9;
    g.fillStyle = i % 2 ? ray : '#ffb13b';
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(Math.cos(a0) * R, Math.sin(a0) * R);
    g.lineTo(Math.cos(a1) * R, Math.sin(a1) * R);
    g.closePath();
    g.fill();
  }
  g.globalAlpha = 1;
  g.fillStyle = '#fffbe2';
  g.beginPath();
  g.arc(0, 0, 70, 0, TAU);
  g.fill();
  g.strokeStyle = '#ffffff';
  g.lineWidth = 4;
  g.stroke();
  g.restore();
  g.fillStyle = 'rgba(255,176,60,0.6)';
  g.fillRect(x0, GROUND_LINE, 760, 80);
}

// ------------------------------------------------------------------ 9. cherry night

const SKY_CHERRY = [0, '#050814', 0.42, '#101a33', 0.72, '#26314f', 0.9, '#3b3550', 1, '#0a0b16'];
const MOON_CHERRY = [0, 'rgba(255,250,235,0.98)', 0.62, 'rgba(225,235,255,0.92)', 1, 'rgba(160,180,220,0.75)'];
const MOON_HALO_CHERRY = [0, 'rgba(210,230,255,0.28)', 0.55, 'rgba(160,190,240,0.10)', 1, 'rgba(0,0,0,0)'];

// A long stone stair under a huge moon, an old cherry tree, falling petals and
// blue-white fog. Used by HUNDRED PETALS, ONE CUT.
function cherryNight(g, game, t, params) {
  const P = params || NO_PARAMS;
  const cx = camX(game);
  const x0 = Math.round(cx - 380);
  const fog = P.fog === undefined ? 0.55 : clamp01(P.fog);
  const petalDensity = P.petals === undefined ? 0.8 : clamp01(P.petals);

  g.fillStyle = grad(g, 'cherry.sky', 0, -140, 0, F + 10, SKY_CHERRY);
  g.fillRect(x0, -140, 760, F + 150);

  // Stars.
  for (let i = 0; i < 54; i++) {
    const sx = x0 + ((i * 137) % 760);
    const sy = -30 + ((i * 71) % 150);
    g.globalAlpha = 0.15 + 0.55 * Math.abs(Math.sin(t * 0.015 + i));
    g.fillStyle = i % 9 === 0 ? '#ffd6e7' : '#e8f0ff';
    g.fillRect(sx, sy, i % 7 === 0 ? 2 : 1, 1);
  }
  g.globalAlpha = 1;

  // The moon, huge and low over the stairs.
  g.save();
  g.translate(cx + 30, 72);
  g.fillStyle = radial(g, 'r:cherry.halo', 20, 300, MOON_HALO_CHERRY);
  g.fillRect(-300, -300, 600, 600);
  g.fillStyle = radial(g, 'r:cherry.moon', 4, 96, MOON_CHERRY);
  g.beginPath();
  g.arc(0, 0, 86, 0, TAU);
  g.fill();
  g.fillStyle = 'rgba(150,170,205,0.22)';
  for (let i = 0; i < 8; i++) {
    const a = i * 2.39996;
    const r = 16 + (i % 4) * 14;
    g.beginPath();
    g.arc(Math.cos(a) * r, Math.sin(a) * r * 0.8, 4 + (i % 3) * 4, 0, TAU);
    g.fill();
  }
  g.restore();

  // Distant hills.
  g.fillStyle = '#0c1222';
  g.beginPath();
  g.moveTo(x0, F - 42);
  for (let i = 0; i <= 12; i++) {
    const hx = x0 + (i / 12) * 760;
    const hy = F - 40 - Math.sin(i * 1.7) * 16 - (i % 3) * 5;
    g.lineTo(hx, hy);
  }
  g.lineTo(x0 + 760, F);
  g.lineTo(x0, F);
  g.closePath();
  g.fill();

  // The staircase: a long run of stone steps climbing to the moon.
  const steps = 16;
  const topY = 58;
  for (let i = steps - 1; i >= 0; i--) {
    const k = i / (steps - 1);
    const y = F - 4 - k * (F - topY);
    const half = 54 + (1 - k) * 120;
    const h = 4 + (1 - k) * 4;
    g.fillStyle = i % 2 ? '#2a2c38' : '#242632';
    g.fillRect(cx - half, y, half * 2, h);
    g.fillStyle = 'rgba(210,220,240,0.18)';
    g.fillRect(cx - half, y, half * 2, 1);
    g.fillStyle = 'rgba(0,0,0,0.28)';
    g.fillRect(cx - half, y + h - 1, half * 2, 1);
    // Side walls.
    g.fillStyle = '#171a24';
    g.fillRect(cx - half - 10, y - 2, 10, h + 4);
    g.fillRect(cx + half, y - 2, 10, h + 4);
  }
  // A pale centre runner on the stairs.
  g.globalAlpha = 0.12;
  g.fillStyle = '#d8e4ff';
  g.beginPath();
  g.moveTo(cx - 30, F);
  g.lineTo(cx - 10, topY);
  g.lineTo(cx + 10, topY);
  g.lineTo(cx + 30, F);
  g.closePath();
  g.fill();
  g.globalAlpha = 1;

  // The ancient cherry tree on the left, leaning over the stairs.
  g.strokeStyle = '#1a1018';
  g.lineCap = 'round';
  g.lineWidth = 13;
  g.beginPath();
  g.moveTo(cx - 210, F + 4);
  g.quadraticCurveTo(cx - 200, F - 80, cx - 160, F - 150);
  g.quadraticCurveTo(cx - 130, F - 200, cx - 90, F - 230);
  g.stroke();
  g.lineWidth = 7;
  g.beginPath();
  g.moveTo(cx - 160, F - 150);
  g.quadraticCurveTo(cx - 220, F - 190, cx - 260, F - 205);
  g.moveTo(cx - 130, F - 190);
  g.quadraticCurveTo(cx - 90, F - 235, cx - 40, F - 245);
  g.moveTo(cx - 170, F - 120);
  g.quadraticCurveTo(cx - 230, F - 130, cx - 270, F - 110);
  g.stroke();
  g.lineWidth = 3;
  for (let i = 0; i < 8; i++) {
    const bx = cx - 250 + i * 26;
    const by = F - 200 - (i % 3) * 12;
    g.beginPath();
    g.moveTo(cx - 160, F - 150);
    g.quadraticCurveTo(bx, by - 20, bx + 8, by);
    g.stroke();
  }
  // Blossom clusters.
  for (let i = 0; i < 26; i++) {
    const a = i * 2.39996;
    const bx = cx - 160 + Math.cos(a) * (70 + (i % 5) * 18);
    const by = F - 190 + Math.sin(a) * (34 + (i % 4) * 12);
    g.globalAlpha = 0.35 + 0.4 * Math.abs(Math.sin(t * 0.02 + i));
    g.fillStyle = i % 3 === 0 ? '#ffd6e7' : i % 3 === 1 ? '#fff5fa' : '#ff9ec4';
    g.beginPath();
    g.arc(bx, by, 3 + (i % 3), 0, TAU);
    g.fill();
  }
  g.globalAlpha = 1;

  // Blue-white fog bands near the floor.
  g.save();
  for (let i = 0; i < 5; i++) {
    const fy = F - 8 - i * 13;
    g.globalAlpha = (0.05 + 0.05 * fog) * (1 - i * 0.12);
    g.fillStyle = i % 2 ? '#cfe6ff' : '#e8f4ff';
    g.beginPath();
    g.ellipse(cx + Math.sin(t * 0.01 + i) * 40, fy, 260 - i * 20, 10 + i * 2, 0, 0, TAU);
    g.fill();
  }
  g.restore();

  // Falling petals, fixed table.
  const n = Math.round(30 + 50 * petalDensity);
  for (let i = 0; i < n; i++) {
    const px = x0 + ((i * 97 + t * (0.25 + (i % 4) * 0.08)) % 780);
    const py = ((i * 53 + t * (0.35 + (i % 5) * 0.09)) % (F + 20)) - 10;
    const s = 2 + (i % 3);
    g.globalAlpha = 0.45 + 0.4 * Math.abs(Math.sin(t * 0.03 + i));
    g.fillStyle = i % 3 === 0 ? '#ffd6e7' : i % 3 === 1 ? '#fff5fa' : '#ff9ec4';
    g.save();
    g.translate(px, py);
    g.rotate(t * 0.02 + i);
    g.scale(0.45 + 0.55 * Math.abs(Math.sin(t * 0.05 + i)), 1);
    g.beginPath();
    g.moveTo(0, -s * 1.5);
    g.bezierCurveTo(s * 1.5, -s * 0.7, s * 1.1, s * 0.9, 0, s * 1.4);
    g.bezierCurveTo(-s * 1.2, s * 0.8, -s * 1.4, -s * 0.6, 0, -s * 1.5);
    g.fill();
    g.restore();
  }
  g.globalAlpha = 1;

  // Floor.
  g.fillStyle = '#0b0d16';
  g.fillRect(x0, F, 760, 80);
  g.fillStyle = 'rgba(210,230,255,0.14)';
  g.fillRect(x0, F, 760, 1);
}

// ------------------------------------------------------------------ 10. scarlet gate

const SKY_GATE = [0, '#05070f', 0.38, '#0d1230', 0.68, '#2d2148', 0.88, '#59203a', 1, '#120b16'];
const MOON_GATE = [0, 'rgba(255,250,235,0.98)', 0.62, 'rgba(230,235,245,0.95)', 1, 'rgba(170,180,210,0.8)'];
const MOON_HALO_GATE = [0, 'rgba(220,230,255,0.24)', 0.55, 'rgba(170,190,240,0.09)', 1, 'rgba(0,0,0,0)'];
const LANTERN_GLOW = [0, 'rgba(255,150,80,0.55)', 0.55, 'rgba(255,100,50,0.16)', 1, 'rgba(0,0,0,0)'];
const TUNNEL_GATE = [0, '#080418', 0.5, '#130a32', 0.85, '#281248', 1, '#140a24'];
const TUNNEL_RAINBOW = ['#ff3b6b', '#ff9a1f', '#ffe629', '#2ee86f', '#20b7ff', '#9d63ff'];
const GATE_STUD_COLS = [-55, -37, -19, 19, 37, 55];
const GATE_STUD_ROWS = [66, 86, 128, 148, 196];

// A stone path to the Scarlet Devil Mansion gate at night: a huge red gate with
// paper lanterns, drifting mist and a pale moon. `tunnel` 0..1 fades the gate
// into a rainbow tunnel for the Dragon Fist launch shot.
function scarletGate(g, game, t, params) {
  const P = params || NO_PARAMS;
  const cx = camX(game);
  const x0 = Math.round(cx - 380);
  const mist = P.mist === undefined ? 0.55 : clamp01(P.mist);
  const tunnel = P.tunnel === undefined ? 0 : clamp01(P.tunnel);
  const lanterns = P.lanterns === undefined ? 0.85 : clamp01(P.lanterns);

  g.fillStyle = grad(g, 'gate.sky', 0, -140, 0, F + 10, SKY_GATE);
  g.fillRect(x0, -140, 760, F + 150);

  // Stars.
  for (let i = 0; i < 60; i++) {
    const sx = x0 + ((i * 137) % 760);
    const sy = -46 + ((i * 71) % 160);
    g.globalAlpha = 0.14 + 0.5 * Math.abs(Math.sin(t * 0.015 + i));
    g.fillStyle = i % 8 === 0 ? '#ffe6c8' : i % 11 === 0 ? '#ffd7e6' : '#e8f0ff';
    g.fillRect(sx, sy, i % 7 === 0 ? 2 : 1, 1);
  }
  g.globalAlpha = 1;

  // Thin cloud bands drift across the sky and the moon.
  g.save();
  for (let i = 0; i < 3; i++) {
    const cxp = cx + 96 + Math.sin(t * 0.004 + i * 1.8) * 46;
    const cyp = 46 + i * 15;
    g.globalAlpha = 0.1 - i * 0.022;
    g.fillStyle = i % 2 ? '#9fb0e8' : '#d9c8ef';
    g.beginPath();
    g.ellipse(cxp, cyp, 175 - i * 34, 9 + i * 2, 0, 0, TAU);
    g.fill();
  }
  g.restore();
  g.globalAlpha = 1;

  // Pale moon, upper right.
  g.save();
  g.translate(cx + 132, 56);
  g.fillStyle = radial(g, 'r:gate.halo', 18, 250, MOON_HALO_GATE);
  g.fillRect(-250, -250, 500, 500);
  g.fillStyle = radial(g, 'r:gate.moon', 4, 76, MOON_GATE);
  g.beginPath();
  g.arc(0, 0, 50, 0, TAU);
  g.fill();
  g.fillStyle = 'rgba(160,175,205,0.22)';
  for (let i = 0; i < 6; i++) {
    const a = i * 2.39996;
    const r = 10 + (i % 3) * 10;
    g.beginPath();
    g.arc(Math.cos(a) * r, Math.sin(a) * r * 0.8, 3 + (i % 3) * 3, 0, TAU);
    g.fill();
  }
  g.restore();
  g.globalAlpha = 1;

  // The gatehouse: dark roof, tall red pillars, carved doors with gold studs
  // and ring knockers. The camera usually crops the roof, so most detail lives
  // on the doors, pillars and threshold.
  const gx = cx - 10;
  const base = F - 2;

  // Roof with a curved eave, a tile edge and gold ridge tips.
  g.fillStyle = '#141827';
  g.beginPath();
  g.moveTo(gx - 136, 38);
  g.quadraticCurveTo(gx - 90, 24, gx - 54, 8);
  g.lineTo(gx + 54, 8);
  g.quadraticCurveTo(gx + 90, 24, gx + 136, 38);
  g.lineTo(gx + 118, 46);
  g.lineTo(gx - 118, 46);
  g.closePath();
  g.fill();
  g.fillStyle = '#242a40';
  g.fillRect(gx - 120, 39, 240, 5);
  g.fillStyle = '#3a4260';
  g.fillRect(gx - 118, 38, 236, 1);
  g.fillStyle = '#c9a24a';
  for (let i = 0; i < 13; i++) g.fillRect(gx - 108 + i * 18, 40, 2, 3);
  g.fillStyle = '#e2bd66';
  g.beginPath();
  g.moveTo(gx - 136, 38);
  g.lineTo(gx - 122, 32);
  g.lineTo(gx - 118, 44);
  g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(gx + 136, 38);
  g.lineTo(gx + 122, 32);
  g.lineTo(gx + 118, 44);
  g.closePath();
  g.fill();

  // Back wall between the pillars: deep red under a dark top band.
  g.fillStyle = '#26090f';
  g.fillRect(gx - 104, 46, 208, base - 46);
  g.fillStyle = '#160509';
  g.fillRect(gx - 104, 46, 208, 7);

  // Stone plinth under the pillars.
  g.fillStyle = '#2b2536';
  g.fillRect(gx - 112, F - 9, 230, 9);
  g.fillStyle = '#443b54';
  g.fillRect(gx - 112, F - 9, 230, 2);

  // Pillars: dark outer face, bright inner face, three gold bands.
  const pTop = 40;
  const pH = base - pTop;
  g.fillStyle = '#4a0d15';
  g.fillRect(gx - 100, pTop, 32, pH);
  g.fillRect(gx + 68, pTop, 32, pH);
  g.fillStyle = '#2c070d';
  g.fillRect(gx - 100, pTop, 8, pH);
  g.fillRect(gx + 92, pTop, 8, pH);
  g.fillStyle = '#7e1b24';
  g.fillRect(gx - 79, pTop, 7, pH);
  g.fillRect(gx + 72, pTop, 7, pH);
  for (let i = 0; i < 3; i++) {
    const by = 86 + i * 46;
    g.fillStyle = '#d8b25c';
    g.fillRect(gx - 101, by, 34, 3);
    g.fillRect(gx + 67, by, 34, 3);
    g.fillStyle = 'rgba(255,240,190,0.5)';
    g.fillRect(gx - 101, by, 34, 1);
    g.fillRect(gx + 67, by, 34, 1);
  }

  // Doors: graded dark wood, plank seams, iron bands and gold studs.
  g.fillStyle = grad(g, 'gate.door', 0, 50, 0, base, [0, '#260a10', 0.48, '#341014', 1, '#1a060a']);
  g.fillRect(gx - 68, 50, 136, base - 50);
  g.fillStyle = '#150608';
  g.fillRect(gx - 70, 50, 2, base - 50);
  g.fillRect(gx + 68, 50, 2, base - 50);
  g.fillStyle = '#1a0709';
  g.fillRect(gx - 1, 50, 2, base - 50);
  g.fillStyle = 'rgba(18,5,7,0.45)';
  for (let i = 1; i < 4; i++) {
    g.fillRect(gx - 68 + i * 17, 52, 1, base - 54);
    g.fillRect(gx + 1 + i * 17, 52, 1, base - 54);
  }
  // Warm lantern wash across the middle of the doors.
  g.save();
  g.translate(gx, 140);
  g.globalAlpha = 0.36;
  g.fillStyle = radial(g, 'r:gate.doorlight', 4, 138, [0, 'rgba(255,160,86,0.3)', 0.55, 'rgba(255,110,66,0.08)', 1, 'rgba(0,0,0,0)']);
  g.fillRect(-140, -140, 280, 280);
  g.restore();
  g.globalAlpha = 1;
  // Iron bands across both doors.
  g.fillStyle = '#200e14';
  g.fillRect(gx - 68, 106, 136, 6);
  g.fillRect(gx - 68, 174, 136, 6);
  g.fillStyle = 'rgba(255,185,120,0.25)';
  g.fillRect(gx - 68, 105, 136, 1);
  g.fillRect(gx - 68, 173, 136, 1);
  g.fillStyle = '#120709';
  g.fillRect(gx - 68, 111, 136, 1);
  g.fillRect(gx - 68, 179, 136, 1);
  // Gold studs.
  for (let r = 0; r < GATE_STUD_ROWS.length; r++) {
    for (let c = 0; c < GATE_STUD_COLS.length; c++) {
      const sx = gx + GATE_STUD_COLS[c];
      const sy = GATE_STUD_ROWS[r];
      g.fillStyle = '#a57c32';
      g.beginPath();
      g.arc(sx, sy, 2.7, 0, TAU);
      g.fill();
      g.fillStyle = '#e6c46a';
      g.beginPath();
      g.arc(sx - 0.5, sy - 0.6, 1.7, 0, TAU);
      g.fill();
    }
  }
  // Big bronze ring knockers on each door.
  for (const side of [-1, 1]) {
    const kx = gx + side * 26;
    const ky = 142;
    // Hanging ring, then the round boss on top of it.
    g.strokeStyle = '#c9a24a';
    g.lineWidth = 3.2;
    g.beginPath();
    g.arc(kx, ky + 8, 8, 0, TAU);
    g.stroke();
    g.strokeStyle = '#fff0b4';
    g.lineWidth = 1;
    g.beginPath();
    g.arc(kx, ky + 8, 8.6, -0.72 * Math.PI, -0.18 * Math.PI);
    g.stroke();
    g.fillStyle = '#2a1812';
    g.beginPath();
    g.arc(kx, ky, 8.5, 0, TAU);
    g.fill();
    g.fillStyle = '#c9a24a';
    g.beginPath();
    g.arc(kx, ky, 6.5, 0, TAU);
    g.fill();
    g.fillStyle = '#4a2c1a';
    g.beginPath();
    g.arc(kx, ky, 2.8, 0, TAU);
    g.fill();
  }
  // Gold plaque over the door.
  g.fillStyle = '#170d10';
  g.fillRect(gx - 34, 52, 68, 16);
  g.strokeStyle = '#c9a24a';
  g.lineWidth = 1.2;
  g.strokeRect(gx - 33.5, 52.5, 67, 15);
  g.fillStyle = '#e6c46a';
  g.fillRect(gx - 24, 58, 14, 4);
  g.fillRect(gx - 4, 58, 4, 4);
  g.fillRect(gx + 10, 58, 14, 4);
  g.fillRect(gx - 24, 55, 4, 10);
  g.fillRect(gx + 20, 55, 4, 10);
  // Warm threshold light under the doors.
  g.fillStyle = 'rgba(255,180,100,0.3)';
  g.fillRect(gx - 70, base - 1, 140, 2);

  // Side walls with a tiled cap, fading into the dark at the edges.
  const lw = Math.max(0, cx - 110 - x0);
  const rw = Math.max(0, x0 + 760 - (gx + 100));
  const wallTop = F - 52;
  g.fillStyle = '#22101a';
  g.fillRect(x0, wallTop, lw, 52);
  g.fillRect(gx + 100, wallTop, rw, 52);
  g.fillStyle = '#3d1c28';
  g.fillRect(x0, wallTop - 5, lw, 5);
  g.fillRect(gx + 100, wallTop - 5, rw, 5);
  g.fillStyle = 'rgba(255,170,130,0.3)';
  g.fillRect(x0, wallTop - 5, lw, 1);
  g.fillRect(gx + 100, wallTop - 5, rw, 1);
  g.fillStyle = '#3a1822';
  for (let i = 0; i < 8; i++) {
    const lx = cx - 132 - i * 68;
    if (lx > x0) g.fillRect(lx, wallTop - 3, 7, 55);
    const rx = gx + 120 + i * 68;
    if (rx < x0 + 760) g.fillRect(rx, wallTop - 3, 7, 55);
  }
  g.fillStyle = 'rgba(120,40,50,0.22)';
  g.fillRect(x0, wallTop + 6, lw, 2);
  g.fillRect(gx + 100, wallTop + 6, rw, 2);

  // Hanging paper lanterns on ropes, low enough to read in frame.
  for (let i = 0; i < 8; i++) {
    const side = i < 4 ? -1 : 1;
    const n = i % 4;
    const lx = gx + side * (128 + n * 30);
    const sag = 6 + Math.sin(n * 1.3) * 3 + Math.sin(t * 0.03 + i) * 1.2;
    const ly = 76 + sag + (n % 2) * 7;
    g.strokeStyle = 'rgba(255,210,150,0.4)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(lx, 60);
    g.lineTo(lx, ly - 9);
    g.stroke();
    const flick = 0.75 + 0.25 * Math.abs(Math.sin(t * 0.08 + i * 1.7));
    g.save();
    g.translate(lx, ly);
    g.globalAlpha = 0.65 * lanterns * flick;
    g.fillStyle = radial(g, 'r:gate.lantern', 1, 50, LANTERN_GLOW);
    g.fillRect(-50, -50, 100, 100);
    g.restore();
    g.globalAlpha = 1;
    // Cord cap, cap and tassel.
    g.fillStyle = '#1c0d0a';
    g.fillRect(lx - 5, ly - 10, 10, 3);
    g.fillRect(lx - 4, ly + 12, 8, 2);
    g.fillRect(lx - 1, ly + 14, 2, 6);
    // Lantern body.
    g.fillStyle = 'rgba(30,10,8,0.85)';
    g.beginPath();
    g.ellipse(lx, ly + 1, 9.5, 12, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#d8452e';
    g.beginPath();
    g.ellipse(lx, ly + 1, 8, 10.5, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#ff9a4a';
    g.beginPath();
    g.ellipse(lx - 1, ly, 5.5, 8, 0, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(255,240,190,0.9)';
    g.beginPath();
    g.ellipse(lx - 1, ly, 2.4, 5, 0, 0, TAU);
    g.fill();
    // Paper rib.
    g.strokeStyle = 'rgba(120,30,20,0.45)';
    g.lineWidth = 1;
    g.beginPath();
    g.ellipse(lx, ly + 1, 4.5, 10.5, 0, 0, TAU);
    g.stroke();
  }
  g.globalAlpha = 1;

  // Stone path, widening toward the camera, with a warm pool of light.
  g.fillStyle = '#17131f';
  g.fillRect(x0, F, 760, 80);
  g.fillStyle = grad(g, 'gate.path', 0, F, 0, F + 64, [0, '#4b4256', 0.5, '#3b3347', 1, '#2a2434']);
  g.beginPath();
  g.moveTo(gx - 50, F);
  g.lineTo(gx + 50, F);
  g.lineTo(gx + 200, F + 64);
  g.lineTo(gx - 200, F + 64);
  g.closePath();
  g.fill();
  g.strokeStyle = 'rgba(12,10,18,0.7)';
  g.lineWidth = 1;
  for (let i = 0; i < 7; i++) {
    const k = i / 7;
    const y = F + 3 + k * 58;
    const half = 50 + k * 146;
    g.beginPath();
    g.moveTo(gx - half, y);
    g.lineTo(gx + half, y);
    g.stroke();
  }
  for (let i = -4; i <= 4; i++) {
    g.beginPath();
    g.moveTo(gx + i * 11, F);
    g.lineTo(gx + i * 46, F + 64);
    g.stroke();
  }
  g.save();
  g.translate(gx, F + 4);
  g.globalAlpha = 0.5;
  g.fillStyle = radial(g, 'r:gate.pathlight', 2, 120, [0, 'rgba(255,180,100,0.5)', 0.5, 'rgba(255,130,80,0.14)', 1, 'rgba(0,0,0,0)']);
  g.beginPath();
  g.ellipse(0, 0, 150, 16, 0, 0, TAU);
  g.fill();
  g.restore();
  g.globalAlpha = 1;
  g.fillStyle = 'rgba(230,220,240,0.2)';
  g.fillRect(gx - 50, F, 100, 1);

  // Flanking stone lanterns with small warm fires.
  for (const side of [-1, 1]) {
    const sx = gx + side * 156;
    const sy = F - 2;
    g.fillStyle = '#2c2736';
    g.fillRect(sx - 5, sy - 18, 10, 18);
    g.fillRect(sx - 8, sy - 22, 16, 5);
    g.fillStyle = '#3d3748';
    g.fillRect(sx - 6, sy - 32, 12, 10);
    g.fillStyle = '#ffb24d';
    g.fillRect(sx - 3, sy - 29, 6, 4);
    g.fillStyle = '#fff0b8';
    g.fillRect(sx - 1, sy - 28, 2, 2);
    g.fillStyle = '#241f2c';
    g.beginPath();
    g.moveTo(sx - 10, sy - 32);
    g.lineTo(sx, sy - 39);
    g.lineTo(sx + 10, sy - 32);
    g.closePath();
    g.fill();
    g.save();
    g.translate(sx, sy - 27);
    g.globalAlpha = 0.55 * lanterns * (0.8 + 0.2 * Math.sin(t * 0.09 + side));
    g.fillStyle = radial(g, 'r:gate.stonefire', 1, 42, LANTERN_GLOW);
    g.fillRect(-42, -42, 84, 84);
    g.restore();
    g.globalAlpha = 1;
  }

  // Drifting mist bands near the floor and around the gate.
  g.save();
  for (let i = 0; i < 6; i++) {
    const fy = F - 6 - i * 13;
    const drift = Math.sin(t * 0.012 + i * 1.3) * 46;
    g.globalAlpha = (0.05 + 0.09 * mist) * (1 - i * 0.1);
    g.fillStyle = i % 2 ? '#cbd7ee' : '#e6ecfa';
    g.beginPath();
    g.ellipse(gx + drift, fy, 260 - i * 20, 11 + i * 2, 0, 0, TAU);
    g.fill();
  }
  g.restore();

  // Lantern flies: warm specks wandering around the lanterns and gate.
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 16; i++) {
    const fx = gx - 170 + ((i * 59 + Math.sin(t * 0.02 + i) * 26 + t * 0.18 * ((i % 3) - 1)) % 340 + 340) % 340;
    const fy = 72 + ((i * 43 + Math.cos(t * 0.025 + i * 1.4) * 16) % 110 + 110) % 110;
    const glow = 0.4 + 0.5 * Math.abs(Math.sin(t * 0.09 + i * 1.9));
    g.globalAlpha = glow * 0.8;
    g.fillStyle = i % 4 === 0 ? '#ffe9b0' : '#ffd98a';
    g.beginPath();
    g.arc(fx, fy, 1.6, 0, TAU);
    g.fill();
    g.globalAlpha = glow * 0.22;
    g.beginPath();
    g.arc(fx, fy, 6, 0, TAU);
    g.fill();
  }
  g.restore();
  g.globalAlpha = 1;

  // Rainbow tunnel: the night gate becomes a deep indigo tunnel with vivid
  // rainbow rings and rays. No giant white wash, so the fighters stay readable.
  if (tunnel > 0.01) {
    const cy = F - 96;
    g.save();
    g.globalAlpha = tunnel * 0.96;
    g.fillStyle = grad(g, 'gate.tunnel.bg', 0, -140, 0, F + 10, TUNNEL_GATE);
    g.fillRect(x0, -140, 760, F + 150);
    g.globalAlpha = 1;
    g.translate(cx, cy);
    g.globalCompositeOperation = 'lighter';
    // Rotating searchlight rays.
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + t * 0.014;
      g.globalAlpha = tunnel * 0.1;
      g.strokeStyle = TUNNEL_RAINBOW[i % TUNNEL_RAINBOW.length];
      g.lineWidth = 26;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(Math.cos(a) * 470, Math.sin(a) * 470);
      g.stroke();
    }
    // Rings racing outward, each with a soft neon glow and a crisp core.
    for (let i = 0; i < 22; i++) {
      const p = ((i / 22 + t * 0.017) % 1 + 1) % 1;
      const r = 8 + Math.pow(p, 2.15) * 560;
      const col = TUNNEL_RAINBOW[i % TUNNEL_RAINBOW.length];
      const fade = Math.sin(Math.min(1, p * 1.5) * Math.PI * 0.5) * (1 - p * 0.35);
      g.strokeStyle = col;
      g.globalAlpha = tunnel * 0.3 * fade;
      g.lineWidth = 7 + 14 * p;
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
      g.stroke();
      g.globalAlpha = tunnel * 0.85 * fade;
      g.lineWidth = 1.5 + 3.4 * p;
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
      g.stroke();
    }
    // Rainbow speed streaks flying down the tunnel.
    for (let i = 0; i < 28; i++) {
      const p = ((i * 0.137 + t * 0.03) % 1 + 1) % 1;
      const a = i * 2.39996 + t * 0.006;
      const r0 = 30 + p * p * 480;
      const len = 10 + 90 * p;
      g.globalAlpha = tunnel * 0.5 * Math.sin(p * Math.PI);
      g.strokeStyle = TUNNEL_RAINBOW[(i + 2) % TUNNEL_RAINBOW.length];
      g.lineWidth = 1 + 2.2 * p;
      g.beginPath();
      g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      g.lineTo(Math.cos(a) * (r0 + len), Math.sin(a) * (r0 + len));
      g.stroke();
    }
    // Small hot core and a sharp star at the vanishing point.
    g.globalAlpha = tunnel * 0.5;
    g.fillStyle = radial(g, 'r:gate.tunnel', 2, 120, [0, 'rgba(255,255,255,0.85)', 0.25, 'rgba(255,230,170,0.35)', 0.6, 'rgba(180,120,255,0.12)', 1, 'rgba(0,0,0,0)']);
    g.fillRect(-120, -120, 240, 240);
    g.globalAlpha = tunnel * 0.9;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(0, 0, 10, 0, TAU);
    g.stroke();
    g.beginPath();
    g.moveTo(-22, 0);
    g.lineTo(22, 0);
    g.moveTo(0, -22);
    g.lineTo(0, 22);
    g.stroke();
    g.restore();
    g.globalAlpha = 1;
  }
}

// ------------------------------------------------------------------ register

register('scarletGate', scarletGate, [
  { key: 'mist', label: 'MIST', min: 0, max: 1, step: 0.05, def: 0.55 },
  { key: 'lanterns', label: 'LANTERNS', min: 0, max: 1, step: 0.05, def: 0.85 },
  { key: 'tunnel', label: 'RAINBOW TUNNEL', min: 0, max: 1, step: 0.05, def: 0 },
]);

register('starfield', starfield, [
  { key: 'density', label: 'STAR DENSITY', min: 0, max: 1, step: 0.05, def: 0.7 },
  { key: 'glow', label: 'STAR GLOW', kind: 'color', colors: ['#ffd25e', '#ff8ad8', '#7fe8ff', '#ffffff'] },
]);

register('toriiVoid', toriiVoid, [
  { key: 'glow', label: 'GATE GLOW', kind: 'color', colors: ['#ff4a35', '#ffd25e', '#7fe8ff', '#e5384f', '#b98bff'] },
  { key: 'density', label: 'TALISMAN DENSITY', min: 0, max: 1, step: 0.05, def: 0.6 },
]);

register('starTunnel', starTunnel, [
  { key: 'intensity', label: 'INTENSITY', min: 0, max: 1, step: 0.05, def: 0.7 },
]);

register('puppetTheater', puppetTheater, [
  { key: 'open', label: 'CURTAIN OPEN', min: 0, max: 1, step: 0.05, def: 0.5 },
  { key: 'lamps', label: 'FOOTLIGHTS', min: 0, max: 1, step: 0.05, def: 1 },
]);

register('frozenLake', frozenLake, [
  { key: 'freeze', label: 'FREEZE', min: 0, max: 1, step: 0.05, def: 0.35 },
]);

register('libraryNight', libraryNight, [
  { key: 'litCount', label: 'LIT SHELVES', min: 0, max: 8, step: 1, def: 3, count: true },
  { key: 'split', label: 'CEILING SPLIT', min: 0, max: 1, step: 0.05, def: 0 },
]);

register('redMoonNight', redMoonNight, [
  { key: 'crack', label: 'GROUND CRACK', min: 0, max: 1, step: 0.05, def: 0.4 },
]);

register('cherryNight', cherryNight, [
  { key: 'fog', label: 'FOG', min: 0, max: 1, step: 0.05, def: 0.55 },
  { key: 'petals', label: 'PETALS', min: 0, max: 1, step: 0.05, def: 0.8 },
]);

register('sunburst', sunburst, [
  { key: 'color', label: 'RAY COLOUR', kind: 'color', colors: ['#ffd83a', '#ffb13b', '#ffe066', '#ff9a3c'] },
  { key: 'rays', label: 'RAY COUNT', min: 4, max: 24, step: 2, def: 16, count: true },
]);

// ------------------------------------------------------------------ sunflowerMeadow

// A bright sunflower field under a blue sky, with drifting pollen and a picnic
// blanket in the foreground. The `crimson` slider bleeds the sky to red, turns
// the pollen to ash and the sunflowers to thorny silhouettes (shots 4 and 5).
function mixHex(a, b, k) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const r = Math.round(((pa >> 16) & 255) * (1 - k) + ((pb >> 16) & 255) * k);
  const gg = Math.round(((pa >> 8) & 255) * (1 - k) + ((pb >> 8) & 255) * k);
  const bb = Math.round((pa & 255) * (1 - k) + (pb & 255) * k);
  return `rgb(${r},${gg},${bb})`;
}

function sunflowerMeadow(g, game, t, p) {
  const cam = camX(game);
  const x0 = Math.round(cam - VIEW.w / 2 - 20);
  const w = VIEW.w + 40;
  const cr = clamp01(p.crimson === undefined ? 0 : p.crimson);
  const pol = clamp01(p.pollen === undefined ? 0.7 : p.pollen);
  const top = -170;
  // Sky: blue to warm horizon, bleeding to crimson with the slider.
  const sTop = mixHex('#3f97f0', '#22030d', cr);
  const sMid = mixHex('#8fd0ff', '#6d0c1b', cr);
  const sHor = mixHex('#fff1c4', '#e2404f', cr);
  const m = cache(g);
  const key = `sunMeadowSky|${sTop}|${sMid}|${sHor}`;
  let sky = m.get(key);
  if (!sky) {
    sky = g.createLinearGradient(0, top, 0, F);
    sky.addColorStop(0, sTop);
    sky.addColorStop(0.55, sMid);
    sky.addColorStop(0.9, sHor);
    m.set(key, sky);
  }
  g.fillStyle = sky;
  g.fillRect(x0, top, w, F - top + 200);
  // Sun glow.
  g.save();
  g.translate(cam + 220, 96);
  g.fillStyle = radial(g, `sunMeadowSun|${cr.toFixed(2)}`, 0, 190, [
    0, cr > 0.5 ? 'rgba(255,120,120,0.55)' : 'rgba(255,248,200,0.85)',
    0.4, cr > 0.5 ? 'rgba(229,56,79,0.25)' : 'rgba(255,238,170,0.35)',
    1, 'rgba(255,255,255,0)',
  ]);
  g.fillRect(-190, -190, 380, 380);
  g.restore();
  // Soft clouds (pastel, turning dark with the crimson shift).
  g.fillStyle = cr > 0.5 ? 'rgba(40,6,14,0.55)' : 'rgba(255,255,255,0.8)';
  for (let i = 0; i < 6; i++) {
    const cx = ((i * 197 + 90 - cam * 0.15) % (w + 240) + (w + 240)) % (w + 240) + x0 - 120;
    const cy = 34 + (i % 3) * 34 + Math.sin(t * 0.005 + i) * 4;
    const rw = 70 + (i % 3) * 26;
    g.beginPath();
    g.ellipse(cx, cy, rw, 16, 0, 0, TAU);
    g.ellipse(cx + rw * 0.45, cy - 8, rw * 0.55, 13, 0, 0, TAU);
    g.fill();
  }
  // Distant pastel hills.
  g.fillStyle = mixHex('#a9e3a0', '#3a0912', cr);
  g.beginPath();
  g.moveTo(x0, F);
  for (let i = 0; i <= 12; i++) {
    const hx = x0 + (i / 12) * w;
    const hy = F - 96 - Math.sin(i * 0.9 + 0.5) * 26 - Math.sin(i * 0.37 + 2) * 14;
    g.lineTo(hx, hy);
  }
  g.lineTo(x0 + w, F);
  g.closePath();
  g.fill();
  // Field band.
  g.fillStyle = mixHex('#8ed47a', '#4a0b14', cr);
  g.fillRect(x0, F - 74, w, 120);
  // Sunflowers in three rows, back to front. Each head sways and faces the
  // viewer; with crimson on they become thorny, drooping silhouettes.
  const rows = [
    { y: F - 46, h: 66, r: 12, n: 15, a: 0.78 },
    { y: F - 22, h: 88, r: 16, n: 13, a: 0.9 },
    { y: F + 4, h: 112, r: 21, n: 11, a: 1 },
  ];
  const thorn = cr > 0.5;
  for (let ri = 0; ri < rows.length; ri++) {
    const row = rows[ri];
    const step = w / row.n;
    for (let i = 0; i <= row.n; i++) {
      const fx = x0 + i * step + ((ri * 37) % 23) - 11;
      const sway = Math.sin(t * 0.03 + i * 1.3 + ri * 0.8) * (4 + ri);
      const droop = thorn ? 16 : 0;
      const hx = fx + sway;
      const hy = row.y - row.h + droop;
      g.save();
      g.globalAlpha = row.a;
      g.strokeStyle = thorn ? '#1c0409' : '#3f8f45';
      g.lineWidth = 3 + ri * 0.6;
      g.beginPath();
      g.moveTo(fx, row.y + 20);
      g.quadraticCurveTo(fx + sway * 0.4, row.y - row.h * 0.5, hx, hy + row.r * 0.5);
      g.stroke();
      // Leaves.
      if (!thorn) {
        g.fillStyle = '#4fa850';
        for (let l = 0; l < 2; l++) {
          const ly = row.y - row.h * (0.28 + l * 0.26);
          const lx = fx + sway * 0.3 * (l + 1);
          g.beginPath();
          g.ellipse(lx + (l ? 10 : -10), ly, 11, 4, l ? -0.6 : 0.6, 0, TAU);
          g.fill();
        }
      }
      if (thorn) {
        // Thorny silhouette: maroon head with sharp spikes.
        g.fillStyle = '#150207';
        g.beginPath();
        g.arc(hx, hy, row.r * 0.9, 0, TAU);
        g.fill();
        g.strokeStyle = '#3c0a12';
        g.lineWidth = 2;
        for (let k = 0; k < 9; k++) {
          const a = (k / 9) * TAU + Math.sin(t * 0.02 + i) * 0.15;
          g.beginPath();
          g.moveTo(hx + Math.cos(a) * row.r * 0.7, hy + Math.sin(a) * row.r * 0.7);
          g.lineTo(hx + Math.cos(a) * row.r * 1.55, hy + Math.sin(a) * row.r * 1.55 + 4);
          g.stroke();
        }
        g.fillStyle = cr > 0.85 ? '#e5384f' : '#7a1020';
        g.beginPath();
        g.arc(hx, hy + 2, row.r * 0.26, 0, TAU);
        g.fill();
      } else {
        // Sunflower head: a wheel of yellow petals around a brown seed disc.
        const petals = 12;
        for (let k = 0; k < petals; k++) {
          const a = (k / petals) * TAU + Math.sin(t * 0.015 + i) * 0.06;
          g.fillStyle = k % 2 ? '#ffd83a' : '#ffc626';
          g.beginPath();
          g.ellipse(hx + Math.cos(a) * row.r * 0.95, hy + Math.sin(a) * row.r * 0.95, row.r * 0.5, row.r * 0.24, a, 0, TAU);
          g.fill();
        }
        g.fillStyle = '#7a4a1e';
        g.beginPath();
        g.arc(hx, hy, row.r * 0.52, 0, TAU);
        g.fill();
        g.fillStyle = '#5a3312';
        g.beginPath();
        g.arc(hx, hy, row.r * 0.3, 0, TAU);
        g.fill();
      }
      g.restore();
    }
  }
  // Pollen motes drift across the field; with crimson they turn to grey ash.
  const motes = Math.round(8 + pol * 44);
  for (let i = 0; i < motes; i++) {
    const speed = 0.25 + (i % 5) * 0.12;
    const mx = ((i * 131.7 + t * speed * 2.2 - cam * 0.3) % (w + 40) + (w + 40)) % (w + 40) + x0 - 20;
    const my = F - 150 + ((i * 53.3 + Math.sin(t * 0.018 + i) * 22 + t * 0.3 * ((i % 3) - 1)) % 170 + 170) % 170;
    g.fillStyle = cr > 0.5 ? `rgba(70,62,64,${0.35 + (i % 4) * 0.1})` : `rgba(255,246,190,${0.35 + (i % 4) * 0.12})`;
    g.beginPath();
    g.arc(mx, my, 1.4 + (i % 3) * 0.8, 0, TAU);
    g.fill();
  }
  // Foreground picnic blanket and tea set, bottom-left of the view.
  const bx = x0 + 34;
  const by = F + 6;
  g.save();
  g.translate(bx, by);
  g.fillStyle = cr > 0.5 ? 'rgba(30,4,10,0.35)' : 'rgba(40,70,30,0.25)';
  g.beginPath();
  g.ellipse(96, 34, 118, 20, 0, 0, TAU);
  g.fill();
  // Checkered blanket in soft perspective.
  const cols = 7;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < cols; c++) {
      g.fillStyle = (r + c) % 2 ? '#fff5f0' : '#f39ab6';
      g.beginPath();
      const xa = c * 24 - r * 7;
      const xb = xa + 24;
      const ya = r * 13 + (c % 2 ? 2 : 0);
      g.moveTo(xa, ya);
      g.lineTo(xb, ya + 2);
      g.lineTo(xb - 7, ya + 14);
      g.lineTo(xa - 7, ya + 12);
      g.closePath();
      g.fill();
    }
  }
  // Tea set: pot, two cups, a small plate of sweets.
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.ellipse(108, 12, 13, 11, 0, 0, TAU);
  g.fill();
  g.fillStyle = '#ffd6e7';
  g.beginPath();
  g.ellipse(108, 12, 7, 6, 0, 0, TAU);
  g.fill();
  g.strokeStyle = '#ffffff';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(120, 11);
  g.quadraticCurveTo(132, 8, 134, 2);
  g.stroke();
  g.beginPath();
  g.arc(93, 11, 6, Math.PI * 0.4, Math.PI * 1.4);
  g.stroke();
  g.fillStyle = '#ffd6e7';
  g.beginPath();
  g.arc(108, 3, 3, 0, TAU);
  g.fill();
  g.fillStyle = '#ffffff';
  g.fillRect(62, 16, 10, 8);
  g.fillRect(78, 19, 10, 8);
  g.fillStyle = '#c4122a';
  g.fillRect(65, 15, 4, 2);
  g.fillRect(81, 18, 4, 2);
  g.fillStyle = '#fff5f0';
  g.beginPath();
  g.ellipse(70, 26, 20, 4, 0, 0, TAU);
  g.fill();
  // Steam curls from the pot.
  g.strokeStyle = cr > 0.5 ? 'rgba(255,180,180,0.5)' : 'rgba(255,255,255,0.75)';
  g.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    g.beginPath();
    const sx = 102 + i * 6;
    g.moveTo(sx, 0);
    g.quadraticCurveTo(sx + Math.sin(t * 0.05 + i) * 6, -8, sx + Math.sin(t * 0.04 + i * 2) * 4, -17 - i * 2);
    g.stroke();
  }
  g.restore();
  // Low sun haze over the horizon.
  g.fillStyle = cr > 0.5 ? 'rgba(229,56,79,0.12)' : 'rgba(255,244,200,0.16)';
  g.fillRect(x0, F - 80, w, 90);
}

register('sunflowerMeadow', sunflowerMeadow, [
  { key: 'crimson', label: 'CRIMSON SHIFT', min: 0, max: 1, step: 0.05, def: 0 },
  { key: 'pollen', label: 'POLLEN', min: 0, max: 1, step: 0.05, def: 0.7 },
]);

// ------------------------------------------------------------------ moonBamboo

// A tall bamboo grove under a huge, unnaturally bright full moon. Stalks sway,
// pale motes drift, and the `warp` slider ripples the whole scene with a
// wavelength shear that rises with height.
const SKY_BAMBOO = [0, '#070417', 0.34, '#1a0f3a', 0.62, '#35205c', 0.84, '#5a2c6a', 1, '#160b22'];
const MOON_BAMBOO = [0, 'rgba(255,252,240,1)', 0.55, 'rgba(255,240,214,0.97)', 0.85, 'rgba(236,214,244,0.93)', 1, 'rgba(190,170,235,0.86)'];
const MOON_HALO_BAMBOO = [0, 'rgba(255,236,214,0.42)', 0.45, 'rgba(214,170,255,0.16)', 1, 'rgba(0,0,0,0)'];
const MOON_RING_BAMBOO = [0, 'rgba(255,240,225,0.0)', 0.55, 'rgba(255,214,230,0.34)', 0.8, 'rgba(201,166,242,0.16)', 1, 'rgba(0,0,0,0)'];
const BAMBOO_DARK = ['#1c2c24', '#22382b', '#2c4634', '#182420', '#31503a'];

function bambooStalk(g, bx, topY, lean, color, width, nodes, t, phase, amp, leaves) {
  const swayX = Math.sin(t * 0.021 + phase) * amp + Math.sin(t * 0.047 + phase * 1.7) * amp * 0.35;
  const tx = bx + lean + swayX;
  const midX = bx + lean * 0.4 + swayX * 0.45;
  const midY = (F + topY) / 2;
  // Stem: a soft quadratic arc.
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(bx, F + 6);
  g.quadraticCurveTo(midX, midY, tx, topY);
  g.stroke();
  // Highlight edge on the moon side.
  g.strokeStyle = 'rgba(255,236,214,0.16)';
  g.lineWidth = Math.max(1, width * 0.22);
  g.beginPath();
  g.moveTo(bx + width * 0.3, F + 6);
  g.quadraticCurveTo(midX + width * 0.3, midY, tx + width * 0.3, topY);
  g.stroke();
  // Nodes: short horizontal collars along the stem.
  g.strokeStyle = 'rgba(8,12,14,0.55)';
  g.lineWidth = Math.max(1, width * 0.45);
  for (let n = 1; n <= nodes; n++) {
    const s = n / (nodes + 1);
    const inv = 1 - s;
    const nx = inv * inv * bx + 2 * inv * s * midX + s * s * tx;
    const ny = inv * inv * (F + 6) + 2 * inv * s * midY + s * s * topY;
    g.beginPath();
    g.moveTo(nx - width * 0.7, ny);
    g.lineTo(nx + width * 0.7, ny);
    g.stroke();
  }
  // Leaf sprays near the top.
  if (leaves) {
    g.fillStyle = color;
    for (let l = 0; l < 4; l++) {
      const s = 0.72 + l * 0.075;
      const inv = 1 - s;
      const lx = inv * inv * bx + 2 * inv * s * midX + s * s * tx;
      const ly = inv * inv * (F + 6) + 2 * inv * s * midY + s * s * topY;
      const dir = l % 2 ? 1 : -1;
      const wob = Math.sin(t * 0.05 + phase + l) * 0.12;
      g.save();
      g.translate(lx, ly);
      g.rotate(dir * (0.35 + l * 0.08) + wob);
      for (let k = 0; k < 3; k++) {
        g.beginPath();
        g.ellipse(dir * (12 + k * 9), -k * 3, 12, 2.2, dir * -0.35, 0, TAU);
        g.fill();
      }
      g.restore();
    }
  }
}

function moonBamboo(g, game, t, params) {
  const P = params || NO_PARAMS;
  const cx = camX(game);
  const x0 = Math.round(cx - 380);
  const warp = clamp01(P.warp === undefined ? 0.12 : P.warp);
  const sway = clamp01(P.sway === undefined ? 0.5 : P.sway);
  const motes = clamp01(P.motes === undefined ? 0.7 : P.motes);
  const pulse = clamp01(P.pulse === undefined ? 0.2 : P.pulse);

  // Wavelength ripple: a horizontal shear that varies with height.
  g.save();
  if (warp > 0.001) {
    const k = Math.sin(t * 0.085) * 0.085 * warp + Math.sin(t * 0.21 + 1.3) * 0.03 * warp;
    const dx = Math.sin(t * 0.13 + warp * 2.2) * 14 * warp;
    g.transform(1, 0, k, 1, dx - k * F, 0);
  }

  // Sky.
  g.fillStyle = grad(g, 'bamboo.sky', 0, -170, 0, F + 14, SKY_BAMBOO);
  g.fillRect(x0 - 110, -190, 1000, F + 240);

  // Stars, kept faint because the moon is unnaturally bright.
  for (let i = 0; i < 44; i++) {
    const sx = x0 - 80 + ((i * 149) % 900);
    const sy = -80 + ((i * 67) % 200);
    g.globalAlpha = 0.1 + 0.4 * Math.abs(Math.sin(t * 0.013 + i * 1.9));
    g.fillStyle = i % 7 === 0 ? '#ffd6e7' : i % 11 === 0 ? '#c9a6f2' : '#f4ecff';
    g.fillRect(sx, sy, i % 5 === 0 ? 2 : 1, 1);
  }
  g.globalAlpha = 1;

  // The huge full moon.
  const pulseK = 1 + pulse * 0.06 * Math.sin(t * 0.18);
  const mcx = cx + Math.sin(t * 0.011) * 5;
  const mcy = 44;
  const R = 102 * pulseK;
  g.save();
  g.translate(mcx, mcy);
  g.fillStyle = radial(g, 'r:bamboo.halo', 24, 360, MOON_HALO_BAMBOO);
  g.fillRect(-360, -360, 720, 720);
  g.globalAlpha = 0.22 + 0.28 * pulse + 0.08 * Math.sin(t * 0.2);
  g.fillStyle = radial(g, 'r:bamboo.ring', 70, 260, MOON_RING_BAMBOO);
  g.beginPath();
  g.arc(0, 0, 260, 0, TAU);
  g.fill();
  g.globalAlpha = 1;
  g.fillStyle = radial(g, 'r:bamboo.moon', 6, R, MOON_BAMBOO);
  g.beginPath();
  g.arc(0, 0, R, 0, TAU);
  g.fill();
  // Maria: pale lilac seas that slowly turn with the pulse.
  g.fillStyle = 'rgba(164,146,208,0.24)';
  for (let i = 0; i < 9; i++) {
    const a = i * 2.39996 + t * 0.002;
    const r = 14 + (i % 4) * 17;
    g.beginPath();
    g.arc(Math.cos(a) * r, Math.sin(a) * r * 0.82, 6 + (i % 3) * 6, 0, TAU);
    g.fill();
  }
  // A thin red-violet rim on the moon's lower edge.
  g.strokeStyle = 'rgba(255,90,122,0.35)';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(0, 0, R - 1, 0.25, Math.PI - 0.25);
  g.stroke();
  g.restore();

  // Far bamboo: dense hazy silhouettes behind the moon.
  for (let i = 0; i < 22; i++) {
    const bx = x0 - 60 + ((i * 53) % 900);
    const top = -120 + ((i * 29) % 70);
    const wob = Math.sin(t * 0.012 + i * 0.8) * (3 + sway * 8);
    g.globalAlpha = 0.3 + (i % 3) * 0.08;
    g.strokeStyle = i % 2 ? '#2a1f52' : '#241a48';
    g.lineWidth = 4 + (i % 3);
    g.beginPath();
    g.moveTo(bx, F + 2);
    g.quadraticCurveTo(bx + wob * 0.4, (F + top) / 2, bx + wob, top);
    g.stroke();
  }
  g.globalAlpha = 1;

  // Mid bamboo: darker, with nodes.
  const ampMid = 4 + sway * 12;
  for (let i = 0; i < 12; i++) {
    const bx = x0 - 40 + i * 76 + ((i * 37) % 23);
    const top = -110 - (i % 4) * 22;
    bambooStalk(g, bx, top, (i % 2 ? 1 : -1) * 8, i % 3 === 0 ? '#1f2d3c' : '#1b2836', 7 + (i % 2) * 2, 8, t, i * 0.9, ampMid, true);
  }

  // Ground: a dark path with a pale moonlit strip.
  g.fillStyle = '#120b1e';
  g.fillRect(x0 - 110, F, 1000, 90);
  g.fillStyle = 'rgba(255,230,214,0.12)';
  g.beginPath();
  g.ellipse(mcx, F + 10, 190, 26, 0, 0, TAU);
  g.fill();
  g.fillStyle = 'rgba(201,166,242,0.1)';
  g.fillRect(x0 - 110, F, 1000, 1);

  // Front bamboo: tall, swaying, some leaning across the frame.
  const ampNear = 6 + sway * 22;
  const front = [
    [-56, -8, 15], [-22, 12, 11], [18, -14, 13], [58, 6, 16], [96, -6, 10],
    [136, 14, 14], [182, -10, 17], [226, 8, 11], [262, -12, 13],
  ];
  for (let i = 0; i < front.length; i++) {
    const f = front[i];
    const bx = x0 + 30 + f[0] + 40;
    bambooStalk(g, bx, -130 + (i % 3) * 16, f[1] * (1 + sway * 0.4), BAMBOO_DARK[i % BAMBOO_DARK.length], f[2], 9, t, i * 1.3 + 0.4, ampNear, true);
  }
  // One leaning stalk from the far right, crossing the moonlit area.
  bambooStalk(g, x0 + 700, -140, -34, '#16241d', 12, 9, t, 4.1, ampNear * 0.8, true);

  // Floating pale motes.
  const n = Math.round(14 + 44 * motes);
  for (let i = 0; i < n; i++) {
    const mx = x0 - 60 + ((i * 173 + Math.sin(t * 0.02 + i) * 40 + t * (0.15 + (i % 4) * 0.05)) % 920);
    const my = ((i * 71 + t * (0.12 + (i % 5) * 0.04)) % (F + 20)) - 10;
    const r = 1 + (i % 3) * 0.8;
    g.globalAlpha = 0.28 + 0.45 * Math.abs(Math.sin(t * 0.03 + i * 1.7));
    g.fillStyle = i % 4 === 0 ? '#ffd6e7' : i % 4 === 1 ? '#fff3c4' : i % 4 === 2 ? '#c9a6f2' : '#ffffff';
    g.beginPath();
    g.arc(mx, my, r, 0, TAU);
    g.fill();
  }
  g.globalAlpha = 1;
  g.restore();

  // Ripple bands when the warp is turned up: soft violet-red waves over the
  // whole frame, so the scene reads as bending even at a still camera.
  if (warp > 0.35) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
      const ry = ((t * 1.6 + i * 64) % (F + 60)) - 20;
      g.globalAlpha = 0.05 + 0.1 * warp;
      g.strokeStyle = i % 2 ? '#ff5a7a' : '#c9a6f2';
      g.lineWidth = 2;
      g.beginPath();
      for (let sx = 0; sx <= 760; sx += 20) {
        const yy = ry + Math.sin(sx * 0.03 + t * 0.18 + i * 1.4) * (4 + 10 * warp);
        if (sx === 0) g.moveTo(x0 + sx, yy);
        else g.lineTo(x0 + sx, yy);
      }
      g.stroke();
    }
    g.restore();
  }
}

register('moonBamboo', moonBamboo, [
  { key: 'warp', label: 'WARP', min: 0, max: 1, step: 0.05, def: 0.12 },
  { key: 'sway', label: 'SWAY', min: 0, max: 1, step: 0.05, def: 0.5 },
  { key: 'motes', label: 'MOTES', min: 0, max: 1, step: 0.05, def: 0.7 },
  { key: 'pulse', label: 'MOON PULSE', min: 0, max: 1, step: 0.05, def: 0.2 },
]);

register('bambooPyre', bambooPyre, [
  { key: 'fire', label: 'FIRE', min: 0, max: 1, step: 0.05, def: 0.2 },
  { key: 'dark', label: 'DARK', min: 0, max: 1, step: 0.05, def: 0.2 },
  { key: 'sway', label: 'SWAY', min: 0, max: 1, step: 0.05, def: 0.5 },
]);

// ------------------------------------------------------------------ appleOrchard

// A dawn orchard: warm sky and a low sun, rolling hills, a rail fence, grass
// and dirt, and rows of apple trees drawn in world x so a pan passes them.
// The front row has a tree every 160 px starting at x 800 (trunks at 800 and
// 960 are the two trunks the sp3 shot bounces the foe between).
// Params: dawn (sky warmth), dust (ochre stampede haze), warm (sun wash).
function drawAppleTree(g, bx, by, th, r, tone, sway, alpha, t, seed) {
  const leaf = tone === 0 ? ['#355f30', '#3f7037', '#4a8040'] : ['#3f7a36', '#4c8f3e', '#5aa347'];
  const hi = tone === 0 ? '#5c8f4c' : '#86c25a';
  g.save();
  g.globalAlpha = alpha;
  // Trunk and two boughs.
  g.fillStyle = tone === 0 ? '#4a2f1e' : '#5a3a24';
  g.beginPath();
  g.moveTo(bx - 5 - th * 0.03, by);
  g.lineTo(bx - 3, by - th * 0.62);
  g.lineTo(bx - 2, by - th);
  g.lineTo(bx + 2, by - th);
  g.lineTo(bx + 3, by - th * 0.62);
  g.lineTo(bx + 5 + th * 0.03, by);
  g.closePath();
  g.fill();
  g.strokeStyle = tone === 0 ? '#4a2f1e' : '#5a3a24';
  g.lineWidth = 2.2;
  g.beginPath();
  g.moveTo(bx, by - th * 0.72);
  g.lineTo(bx - r * 0.5 + sway, by - th - r * 0.35);
  g.moveTo(bx, by - th * 0.8);
  g.lineTo(bx + r * 0.45 + sway, by - th - r * 0.5);
  g.stroke();
  // Canopy: four overlapping rounds.
  const cx = bx + sway;
  const cy = by - th - r * 0.55;
  g.fillStyle = leaf[0];
  g.beginPath();
  g.ellipse(cx - r * 0.55, cy + r * 0.2, r * 0.72, r * 0.6, 0, 0, TAU);
  g.ellipse(cx + r * 0.55, cy + r * 0.22, r * 0.72, r * 0.6, 0, 0, TAU);
  g.fill();
  g.fillStyle = leaf[1];
  g.beginPath();
  g.ellipse(cx, cy - r * 0.2, r * 0.92, r * 0.78, 0, 0, TAU);
  g.ellipse(cx - r * 0.3, cy + r * 0.3, r * 0.62, r * 0.52, 0, 0, TAU);
  g.fill();
  g.fillStyle = leaf[2];
  g.beginPath();
  g.ellipse(cx + r * 0.22, cy - r * 0.34, r * 0.58, r * 0.46, 0, 0, TAU);
  g.fill();
  g.fillStyle = hi;
  g.globalAlpha = alpha * 0.5;
  g.beginPath();
  g.ellipse(cx - r * 0.3, cy - r * 0.5, r * 0.34, r * 0.2, -0.4, 0, TAU);
  g.fill();
  g.globalAlpha = alpha;
  // Apples on the boughs: red, green and gold, swaying with the leaves. A few
  // drop away as the apples fall (t keeps them moving a little).
  const cols = ['#e5382e', '#7bc043', '#ffd34d'];
  const n = tone === 0 ? 4 : 6;
  for (let k = 0; k < n; k++) {
    const ang = k * 2.1 + seed;
    const ax = cx + Math.cos(ang) * r * 0.62;
    const ay = cy + Math.sin(ang) * r * 0.44 + Math.sin(t * 0.05 + k + seed) * 0.6;
    g.fillStyle = cols[(k + seed) % 3];
    g.beginPath();
    g.arc(ax, ay, tone === 0 ? 2 : 2.8, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.5)';
    g.beginPath();
    g.arc(ax - 0.8, ay - 0.8, 0.8, 0, TAU);
    g.fill();
  }
  g.restore();
}

function appleOrchard(g, game, t, p) {
  const cam = camX(game);
  const x0 = Math.round(cam - VIEW.w / 2 - 20);
  const w = VIEW.w + 40;
  const dawn = clamp01(p.dawn === undefined ? 0.9 : p.dawn);
  const dust = clamp01(p.dust === undefined ? 0 : p.dust);
  const warm = clamp01(p.warm === undefined ? 0.8 : p.warm);
  const top = -170;
  // Dawn sky: indigo overhead, rose and coral in the middle, straw at the rim.
  const sTop = mixHex('#1c2140', '#5a3a6e', dawn);
  const sMid = mixHex('#7a3b52', '#e0603e', dawn);
  const sHor = mixHex('#e8a05a', '#ffe08a', dawn);
  g.fillStyle = grad(g, `orchardSky|${sTop}|${sMid}|${sHor}`, 0, top, 0, F, [0, sTop, 0.42, sMid, 0.8, sHor, 1, '#ffe9a8']);
  g.fillRect(x0, top, w, F - top + 2);

  // Low sun with a warm halo, fixed at world x 420.
  g.save();
  g.translate(420, F - 96);
  g.fillStyle = radial(g, `orchardSun|${dawn.toFixed(2)}`, 0, 170, [
    0, 'rgba(255,248,214,0.9)',
    0.25, `rgba(255,214,130,${0.5 + 0.2 * dawn})`,
    0.6, `rgba(255,150,90,${0.18 + 0.1 * dawn})`,
    1, 'rgba(255,120,80,0)',
  ]);
  g.fillRect(-170, -170, 340, 340);
  g.fillStyle = '#fff6d0';
  g.beginPath();
  g.arc(0, 0, 26, 0, TAU);
  g.fill();
  g.restore();

  // Long dawn clouds drifting slowly.
  for (let i = 0; i < 6; i++) {
    const cx = ((i * 271 + 90 - t * 0.14) % 1500 + 1500) % 1500 - 90;
    if (cx < x0 - 140 || cx > x0 + w + 140) continue;
    const cy = 26 + (i % 3) * 30 + Math.sin(t * 0.01 + i) * 2;
    const rw = 64 + (i % 3) * 24;
    g.fillStyle = `rgba(255,214,180,${0.22 + 0.28 * dawn})`;
    g.beginPath();
    g.ellipse(cx, cy, rw, 8, 0, 0, TAU);
    g.ellipse(cx + rw * 0.4, cy - 5, rw * 0.52, 6, 0, 0, TAU);
    g.fill();
  }

  // Distant hills, two layers.
  for (let layer = 0; layer < 2; layer++) {
    g.fillStyle = layer === 0 ? mixHex('#6b4458', '#a05a56', dawn) : mixHex('#4e3c3a', '#6e4a3e', dawn);
    g.beginPath();
    const base = F - (layer === 0 ? 78 : 58);
    g.moveTo(x0 - 20, F);
    for (let i = 0; i <= 14; i++) {
      const hx = x0 - 20 + (i / 14) * (w + 40);
      const hy = base - Math.sin(hx * 0.008 + layer * 2.1) * 20 - Math.sin(hx * 0.021 + layer) * 9;
      g.lineTo(hx, hy);
    }
    g.lineTo(x0 + w + 20, F);
    g.closePath();
    g.fill();
  }

  // Grass and a dirt lane.
  g.fillStyle = grad(g, 'orchardGrass', 0, F - 46, 0, F + 70, [0, '#7d9a3e', 0.5, '#5f7f30', 1, '#425f24']);
  g.fillRect(x0, F - 46, w, 120);
  g.fillStyle = 'rgba(185,138,82,0.5)';
  g.fillRect(x0, F - 5, w, 13);

  // Rail fence across the back of the field.
  g.strokeStyle = 'rgba(104,68,38,0.75)';
  g.lineWidth = 2;
  const fs = Math.floor((x0 - 10) / 58) * 58;
  for (let fx = fs; fx <= x0 + w + 58; fx += 58) {
    g.beginPath();
    g.moveTo(fx, F - 36);
    g.lineTo(fx, F - 18);
    g.stroke();
  }
  g.beginPath();
  g.moveTo(x0, F - 31);
  g.lineTo(x0 + w, F - 31);
  g.moveTo(x0, F - 23);
  g.lineTo(x0 + w, F - 23);
  g.stroke();

  // Back row of trees (small, darker), every 144 px.
  for (let k = -2; k <= 10; k++) {
    const bx = 720 + k * 144 + ((k * 37) % 23) - 11;
    if (bx < x0 - 70 || bx > x0 + w + 70) continue;
    const sway = Math.sin(t * 0.035 + k * 1.3) * 3;
    drawAppleTree(g, bx, F - 32, 36, 20, 0, sway, 0.78, t, k * 3 + 1);
  }

  // Front row of trees: one every 160 px starting at x 800. Trunks 800 and 960
  // frame the trunk-buck shot.
  for (let k = -5; k <= 3; k++) {
    const bx = 800 + k * 160;
    if (bx < x0 - 110 || bx > x0 + w + 110) continue;
    const sway = Math.sin(t * 0.03 + k * 1.7) * 5;
    drawAppleTree(g, bx, F + 2, 68, 34, 1, sway, 1, t, k * 5 + 2);
  }

  // Grass tufts in the foreground.
  g.strokeStyle = 'rgba(60,96,36,0.85)';
  g.lineWidth = 1.6;
  for (let i = 0; i < 22; i++) {
    const gx = x0 + ((i * 47) % w);
    const gy = F + 10 + ((i * 29) % 22);
    g.beginPath();
    g.moveTo(gx, gy + 5);
    g.quadraticCurveTo(gx - 2, gy, gx - 4, gy - 5);
    g.moveTo(gx, gy + 5);
    g.quadraticCurveTo(gx + 1, gy, gx + 2, gy - 6);
    g.moveTo(gx, gy + 5);
    g.quadraticCurveTo(gx + 3, gy + 1, gx + 6, gy - 3);
    g.stroke();
  }

  // Stampede haze: ochre dust over the far field, with rolling puffs.
  if (dust > 0.01) {
    g.fillStyle = `rgba(226,176,112,${0.36 * dust})`;
    g.fillRect(x0, F - 76, w, 92);
    for (let i = 0; i < 9; i++) {
      const px2 = x0 + (((i * 97 + 60 - t * (1.1 + (i % 3) * 0.5)) % (w + 120)) + (w + 120)) % (w + 120) - 60;
      const py2 = F - 14 - (i % 4) * 13;
      g.fillStyle = `rgba(214,178,120,${0.26 * dust})`;
      g.beginPath();
      g.ellipse(px2, py2, 34 + (i % 3) * 14, 12 + (i % 2) * 5, 0, 0, TAU);
      g.fill();
    }
  }

  // Warm sun wash over the whole strip.
  if (warm > 0.01) {
    g.fillStyle = `rgba(255,150,64,${0.1 * warm})`;
    g.fillRect(x0, top, w, F - top + 70);
  }
}

register('appleOrchard', appleOrchard, [
  { key: 'dawn', label: 'DAWN', min: 0, max: 1, step: 0.05, def: 0.9 },
  { key: 'dust', label: 'DUST', min: 0, max: 1, step: 0.05, def: 0 },
  { key: 'warm', label: 'WARM WASH', min: 0, max: 1, step: 0.05, def: 0.8 },
]);
