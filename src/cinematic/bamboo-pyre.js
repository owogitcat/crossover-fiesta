// bambooPyre: a night bamboo forest with mist, a pale moon, and fire that
// spreads through the stalks as the sequence goes on.
//
// Params: fire 0..1 (how far the fire has spread), dark 0..1 (how much the
// grove sinks into shadow), sway 0..1 (how far the stalks bend).
// Draws in world space around the camera x, like every backdrop.

import { GROUND_LINE, VIEW } from '../config.js';

const TAU = Math.PI * 2;
const F = GROUND_LINE;
const NO_PARAMS = Object.freeze({});

const SKY = [0, '#04030c', 0.34, '#0d0b20', 0.66, '#23132c', 0.88, '#421a20', 1, '#120810'];
const MOON = [0, 'rgba(255,251,240,1)', 0.58, 'rgba(238,232,224,0.95)', 1, 'rgba(190,184,206,0.82)'];
const HALO = [0, 'rgba(255,238,214,0.34)', 0.5, 'rgba(255,150,90,0.12)', 1, 'rgba(0,0,0,0)'];
const FIRE_GLOW = [0, 'rgba(255,170,80,0.5)', 0.5, 'rgba(255,90,40,0.18)', 1, 'rgba(0,0,0,0)'];
const STALK_COLS = ['#1a2a22', '#20362a', '#2a4433', '#16221e', '#2e4c38'];

// Local caches so a draw never allocates a gradient.
const GRADS = new WeakMap();
function grad(g, key, x0, y0, x1, y1, stops) {
  let m = GRADS.get(g);
  if (!m) {
    m = new Map();
    GRADS.set(g, m);
  }
  let v = m.get(key);
  if (!v) {
    v = g.createLinearGradient(x0, y0, x1, y1);
    for (let i = 0; i + 1 < stops.length; i += 2) v.addColorStop(stops[i], stops[i + 1]);
    m.set(key, v);
  }
  return v;
}
function radial(g, key, r0, r1, stops) {
  let m = GRADS.get(g);
  if (!m) {
    m = new Map();
    GRADS.set(g, m);
  }
  let v = m.get(key);
  if (!v) {
    v = g.createRadialGradient(0, 0, r0, 0, 0, r1);
    for (let i = 0; i + 1 < stops.length; i += 2) v.addColorStop(stops[i], stops[i + 1]);
    m.set(key, v);
  }
  return v;
}
function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
function camX(game) {
  const c = game && game.camera;
  return c && Number.isFinite(c.x) ? c.x : VIEW.w / 2;
}

// One feather-shaped flame lick: a tapered curved tongue with a hot core.
function lick(g, x, y, h, w, t, phase, hot) {
  const bend = Math.sin(t * 0.21 + phase) * w * 0.9 + Math.sin(t * 0.47 + phase * 1.7) * w * 0.45;
  const flick = 0.86 + 0.14 * Math.sin(t * 0.33 + phase * 2.1);
  const hh = h * flick;
  const layers = hot
    ? ['#c9310f', '#ff6a22', '#ffb347', '#fff3cc']
    : ['#8a2410', '#e0511c', '#ff8f3a', '#ffd98a'];
  for (let i = 0; i < 4; i++) {
    const k = 1 - i * 0.24;
    g.fillStyle = layers[i];
    g.globalAlpha = (hot ? 0.9 : 0.8) * (1 - i * 0.08);
    g.beginPath();
    g.moveTo(x - w * k * 0.5, y);
    g.bezierCurveTo(x - w * k * 0.55, y - hh * k * 0.42, x + bend * 0.5 - w * k * 0.12, y - hh * k * 0.74, x + bend, y - hh * k);
    g.bezierCurveTo(x + bend * 0.6 + w * k * 0.2, y - hh * k * 0.66, x + w * k * 0.5, y - hh * k * 0.36, x + w * k * 0.52, y);
    g.closePath();
    g.fill();
  }
  g.globalAlpha = 1;
}

// A bamboo stalk with nodes, bending on the sway. Returns its top point so a
// second pass can paint fire up the stalk.
function stalk(g, bx, topY, lean, color, width, nodes, t, phase, amp, fire, lit) {
  const topX = bx + lean + Math.sin(t * 0.03 + phase) * amp;
  const top = { x: topX, y: topY };
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(bx, F + 4);
  g.quadraticCurveTo(bx + lean * 0.4 + Math.sin(t * 0.03 + phase) * amp * 0.35, (F + topY) / 2, topX, topY);
  g.stroke();
  // Nodes.
  g.strokeStyle = 'rgba(8,14,12,0.6)';
  g.lineWidth = 1;
  for (let i = 1; i < nodes; i++) {
    const k = i / nodes;
    const inv = 1 - k;
    const nx = inv * inv * bx + 2 * inv * k * (bx + lean * 0.4) + k * k * topX;
    const ny = inv * inv * (F + 4) + 2 * inv * k * ((F + topY) / 2) + k * k * topY;
    g.beginPath();
    g.moveTo(nx - width * 0.7, ny);
    g.lineTo(nx + width * 0.7, ny);
    g.stroke();
  }
  // Leaves near the top.
  g.fillStyle = color;
  for (let l = 0; l < 3; l++) {
    const s = 0.74 + l * 0.08;
    const inv = 1 - s;
    const lx = inv * inv * bx + 2 * inv * s * (bx + lean * 0.4) + s * s * topX;
    const ly = inv * inv * (F + 4) + 2 * inv * s * ((F + topY) / 2) + s * s * topY;
    const dir = l % 2 ? 1 : -1;
    g.save();
    g.translate(lx, ly);
    g.rotate(dir * (0.4 + l * 0.09) + Math.sin(t * 0.05 + phase + l) * 0.12);
    for (let k = 0; k < 3; k++) {
      g.beginPath();
      g.ellipse(dir * (10 + k * 8), -k * 3, 10, 2, dir * -0.35, 0, TAU);
      g.fill();
    }
    g.restore();
  }
  // The fire climbing this stalk: a glowing base and licks that reach higher
  // as `lit` rises.
  if (lit > 0.02) {
    const reach = clamp01(lit) * 1.0;
    const n = 3 + Math.round(5 * reach);
    for (let i = 0; i < n; i++) {
      const k = (i + 0.5) / n * 0.72 * reach;
      const inv = 1 - k;
      const fx = inv * inv * bx + 2 * inv * k * (bx + lean * 0.4) + k * k * topX;
      const fy = inv * inv * (F + 4) + 2 * inv * k * ((F + topY) / 2) + k * k * topY;
      const side = i % 2 ? 1 : -1;
      g.save();
      g.globalCompositeOperation = 'lighter';
      lick(g, fx + side * width * 0.4, fy + 4, (12 + reach * 16) * (0.7 + 0.3 * Math.sin(i * 1.9 + phase)), 7 + (i % 3) * 2, t, i * 1.3 + phase, reach > 0.6);
      g.restore();
    }
    // Ember tip.
    g.fillStyle = `rgba(255,120,50,${0.5 * reach})`;
    g.fillRect(bx - width * 0.35, F - 26 * reach, width * 0.7, 26 * reach);
  }
  return top;
}

export function bambooPyre(g, game, t, params) {
  const P = params || NO_PARAMS;
  const cx = camX(game);
  const x0 = Math.round(cx - 380);
  const fire = clamp01(P.fire === undefined ? 0.2 : P.fire);
  const dark = clamp01(P.dark === undefined ? 0.2 : P.dark);
  const sway = clamp01(P.sway === undefined ? 0.5 : P.sway);

  // Sky.
  g.fillStyle = grad(g, 'pyre.sky', 0, -170, 0, F + 14, SKY);
  g.fillRect(x0 - 40, -170, 840, F + 220);

  // Stars, fading as the fire takes the sky.
  for (let i = 0; i < 48; i++) {
    const sx = x0 + ((i * 149) % 780);
    const sy = -70 + ((i * 67) % 190);
    g.globalAlpha = (0.12 + 0.4 * Math.abs(Math.sin(t * 0.013 + i * 1.9))) * (1 - fire * 0.6);
    g.fillStyle = i % 7 === 0 ? '#ffe2c8' : '#f4ecff';
    g.fillRect(sx, sy, i % 5 === 0 ? 2 : 1, 1);
  }
  g.globalAlpha = 1;

  // The pale moon, left of centre, dimmed by the dark.
  const mcx = cx - 96;
  const mcy = 52;
  const R = 46;
  g.save();
  g.translate(mcx, mcy);
  g.fillStyle = radial(g, 'r:pyre.halo', 16, 250, HALO);
  g.globalAlpha = 1 - dark * 0.5;
  g.fillRect(-250, -250, 500, 500);
  g.fillStyle = radial(g, 'r:pyre.moon', 4, R, MOON);
  g.globalAlpha = 1 - dark * 0.35;
  g.beginPath();
  g.arc(0, 0, R, 0, TAU);
  g.fill();
  g.globalAlpha = 1;
  g.fillStyle = 'rgba(160,150,190,0.26)';
  for (let i = 0; i < 6; i++) {
    const a = i * 2.39996;
    const r = 10 + (i % 3) * 11;
    g.beginPath();
    g.arc(Math.cos(a) * r, Math.sin(a) * r * 0.82, 4 + (i % 3) * 3, 0, TAU);
    g.fill();
  }
  g.restore();

  // Far bamboo: dense hazy silhouettes.
  for (let i = 0; i < 24; i++) {
    const bx = x0 - 20 + ((i * 47) % 840);
    const top = -120 + ((i * 29) % 70);
    const wob = Math.sin(t * 0.012 + i * 0.8) * (2 + sway * 7);
    g.globalAlpha = 0.28 + (i % 3) * 0.07;
    g.strokeStyle = i % 2 ? '#241c3e' : '#1d1834';
    g.lineWidth = 3 + (i % 3);
    g.beginPath();
    g.moveTo(bx, F + 2);
    g.quadraticCurveTo(bx + wob * 0.4, (F + top) / 2, bx + wob, top);
    g.stroke();
  }
  g.globalAlpha = 1;

  // Mid bamboo.
  const ampMid = 4 + sway * 11;
  for (let i = 0; i < 11; i++) {
    const bx = x0 - 10 + i * 78 + ((i * 37) % 23);
    const top = -110 - (i % 4) * 20;
    const lit = clamp01((fire - i * 0.045) / 0.34);
    stalk(g, bx, top, (i % 2 ? 1 : -1) * 8, i % 3 === 0 ? '#1c2c28' : '#172522', 6 + (i % 2) * 2, 8, t, i * 0.9, ampMid, fire, lit);
  }

  // Ground and mist bands.
  g.fillStyle = '#100b16';
  g.fillRect(x0 - 40, F, 840, 90);
  for (let i = 0; i < 5; i++) {
    const fy = F - 6 - i * 11;
    g.globalAlpha = 0.09 - i * 0.012;
    g.fillStyle = i % 2 ? '#b9c4e8' : '#d8d0ee';
    g.beginPath();
    g.ellipse(cx + Math.sin(t * 0.008 + i * 1.3) * 46, fy, 300 - i * 26, 8 + i * 2, 0, 0, TAU);
    g.fill();
  }
  g.globalAlpha = 1;

  // The fire bed: a warm glow low in the grove that widens with `fire`.
  if (fire > 0.01) {
    g.save();
    g.translate(cx, F - 14);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.35 + 0.55 * fire;
    g.fillStyle = radial(g, 'r:pyre.bed', 10, 320, FIRE_GLOW);
    g.fillRect(-320, -320, 640, 640);
    g.restore();
  }

  // Front bamboo: tall, leaning, some burning.
  const ampNear = 6 + sway * 20;
  const front = [
    [-56, -8, 15], [-22, 12, 11], [18, -14, 13], [58, 6, 16], [96, -6, 10],
    [136, 14, 14], [182, -10, 17], [226, 8, 11], [262, -12, 13],
  ];
  for (let i = 0; i < front.length; i++) {
    const f = front[i];
    const bx = x0 + 70 + f[0];
    const top = -130 + (i % 3) * 16;
    const lit = clamp01((fire - (i % 5) * 0.05) / 0.3);
    const topPt = stalk(g, bx, top, f[1] * (1 + sway * 0.4), STALK_COLS[i % STALK_COLS.length], f[2], 9, t, i * 1.3 + 0.4, ampNear, fire, lit);
    // A burning crown where the stalk leans over the fire.
    if (lit > 0.4) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      lick(g, topPt.x, topPt.y + 10, 26 * lit, 12, t, i * 2.3, lit > 0.75);
      g.restore();
    }
  }
  stalk(g, x0 + 700, -140, -34, '#16241d', 12, 9, t, 4.1, ampNear * 0.8, fire, clamp01(fire - 0.2));

  // Embers and ash drifting up and across.
  const n = Math.round(10 + 70 * fire);
  for (let i = 0; i < n; i++) {
    const ex = x0 + ((i * 173 + Math.sin(t * 0.02 + i * 1.3) * 36 + t * (0.2 + (i % 4) * 0.06)) % 860);
    const ey = F - ((i * 71 + t * (0.5 + (i % 5) * 0.22) * (0.4 + fire)) % (F + 20));
    const r = 1 + (i % 3) * 0.7;
    g.globalAlpha = (0.3 + 0.5 * Math.abs(Math.sin(t * 0.05 + i * 1.7))) * (0.35 + 0.65 * fire);
    g.fillStyle = i % 5 === 0 ? '#fff3c4' : i % 3 === 0 ? '#ffd25e' : '#ff9a3c';
    g.beginPath();
    g.arc(ex, ey, r, 0, TAU);
    g.fill();
  }
  g.globalAlpha = 1;

  // A warm wash over the whole frame and a shadow wash when dark is high.
  if (fire > 0.02) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.05 + 0.1 * fire;
    g.fillStyle = '#ff7a2f';
    g.fillRect(x0 - 40, -170, 840, F + 220);
    g.restore();
  }
  if (dark > 0.02) {
    g.globalAlpha = dark * 0.42;
    g.fillStyle = '#05040a';
    g.fillRect(x0 - 40, -170, 840, F + 220);
    g.globalAlpha = 1;
  }
}
