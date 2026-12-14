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
import { drawTalisman, RAINBOW } from '../vfx.js';

const TAU = Math.PI * 2;
const F = GROUND_LINE;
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
  const cx = camX(game);
  const x0 = Math.round(cx - 380);
  const open = 0.32 + 0.3 * Math.sin(t * 0.011);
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
    g.globalAlpha = 0.5 * pulse;
    g.fillStyle = '#ffcf7a';
    g.beginPath();
    g.arc(lx, ly, 10, 0, TAU);
    g.fill();
    g.globalAlpha = 1;
    g.fillStyle = '#fff2cc';
    g.fillRect(lx - 2, ly - 2, 4, 4);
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
    // A small blocky doll: head, dress, two legs.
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

// ------------------------------------------------------------------ register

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

register('puppetTheater', puppetTheater, []);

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
