// Ponyville: a pastel town square from My Little Pony, the teased next series.
// The square is built in one-point perspective in code: every cottage is a
// real box with a front wall, a side wall and thatched roof faces, flagstones
// recede toward one vanishing point, and each object shrinks and slides by its
// depth as the camera pans.
//
// World axes: X runs left to right in fighter units, Y is height above the
// floor and z is depth behind the fighting line (negative = nearer).
// The horizon row VY holds the vanishing point. A ground point at depth z has
// scale d = Z0 / (Z0 + z). At the fighting line z = 0, so d = 1 and a fighter
// stands on row GY exactly as before.

import { GROUND_LINE, STAGE_W, VIEW } from './config.js';
import { makeCanvas, mulberry32, px, pxLine } from './util.js';

const W = VIEW.w;
const H = VIEW.h;
const GY = GROUND_LINE;
const HALF = W / 2;
const VY = 146;          // horizon row (vanishing point y)
const VX = HALF;         // vanishing point x
const EYE = GY - VY;     // 68: camera eye height in world units
const Z0 = 200;          // world depth of the fighting line
const PAVE_FAR = 78;     // far edge of the flagstone plaza
const PAVE_Z = [78, 46, 14, -18, -50, -82, -114];
const TILE = 44;         // flagstone size in world units
const SHADOW = 'rgba(72, 46, 108, 0.17)';

const FLAG_COLS = ['#ff9ed8', '#ffe36a', '#9ed8f0', '#b8e6a0', '#fff6e8'];

// ------------------------------------------------------------------ helpers

function blob(g, cx, cy, rx, ry, color) {
  rx = Math.max(0.5, rx);
  ry = Math.max(0.5, ry);
  g.fillStyle = color;
  for (let dy = -ry; dy <= ry; dy++) {
    const t = dy / (ry + 0.5);
    const hw = Math.sqrt(Math.max(0, 1 - t * t)) * rx;
    g.fillRect(Math.round(cx - hw), Math.round(cy + dy), Math.max(1, Math.round(hw * 2)), 1);
  }
}

// Whole-pixel polygon fill (even-odd). Keeps diagonal edges crisp.
function fillPoly(g, pts, color) {
  const n = pts.length;
  if (n < 3) return;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    const y = pts[i][1];
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const y0 = Math.max(0, Math.ceil(minY - 0.5));
  const y1 = Math.min(H - 1, Math.floor(maxY - 0.5));
  if (y1 < y0) return;
  g.fillStyle = color;
  const xs = [];
  for (let y = y0; y <= y1; y++) {
    const sy = y + 0.5;
    xs.length = 0;
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const ay = a[1];
      const by = b[1];
      if ((ay <= sy && by > sy) || (by <= sy && ay > sy)) {
        xs.push(a[0] + ((sy - ay) / (by - ay)) * (b[0] - a[0]));
      }
    }
    if (xs.length < 2) continue;
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xa = Math.round(xs[k]);
      const xb = Math.round(xs[k + 1]);
      if (xb > xa) g.fillRect(xa, y, xb - xa, 1);
    }
  }
}

function dep(z) {
  return Z0 / (Z0 + z);
}

function pt3(cx, X, Y, z) {
  const d = Z0 / (Z0 + z);
  return [VX + (X - cx) * d, VY + (EYE - Y) * d];
}

function poly3(g, cx, pts, color) {
  const n = pts.length;
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const q = pts[i];
    const d = Z0 / (Z0 + q[2]);
    out[i] = [VX + (q[0] - cx) * d, VY + (EYE - q[1]) * d];
  }
  fillPoly(g, out, color);
}

function line3(g, cx, a, b, thick, color) {
  const p = pt3(cx, a[0], a[1], a[2]);
  const q = pt3(cx, b[0], b[1], b[2]);
  pxLine(g, p[0], p[1], q[0], q[1], thick, color);
}

// Layer helpers for the baked sky and far backdrop.
function bgLayer(p) {
  const x0 = Math.round(-260 + 240 * p);
  const w = Math.round(580 + 800 * p);
  const { canvas, g } = makeCanvas(w, H);
  g.imageSmoothingEnabled = false;
  return { canvas, g, x0, w };
}

function blit(g, lay, cam, p) {
  const cx = cam && typeof cam.x === 'number' ? cam.x : 0;
  g.drawImage(lay.canvas, Math.round(lay.x0 - cx * p + HALF), 0);
}

// Layer-local x of a point that sits at screen x `sx` while the camera is
// centred on the stage.
function layerX(p, sx) {
  return Math.round(sx + 20 + 400 * p);
}

function sparkle(g, x, y, r, color) {
  const rr = Math.max(1, Math.round(r));
  const xx = Math.round(x);
  const yy = Math.round(y);
  px(g, xx - rr, yy, rr * 2 + 1, 1, color);
  px(g, xx, yy - rr, 1, rr * 2 + 1, color);
  if (rr > 1) px(g, xx - 1, yy - 1, 3, 3, color);
}

// A soft spiral curl, drawn with whole pixels.
function spiral(g, cx, cy, maxR, turns, color, thick = 1) {
  const steps = Math.ceil(turns * 24);
  for (let k = 0; k <= steps; k++) {
    const q = k / steps;
    const a = q * turns * Math.PI * 2;
    const r = maxR * (0.1 + 0.9 * q);
    px(g, cx + Math.cos(a) * r, cy + Math.sin(a) * r, thick, thick, color);
  }
}

// A swirl cloud: a low bank of puffs with a curl on top.
function cloud(g, cx, cy, s, body = '#f6fffd', shade = '#cdeeed', curl = '#ffffff') {
  const x = Math.round(cx);
  const y = Math.round(cy);
  blob(g, x, y, 24 * s, 6 * s, shade);
  blob(g, x - 13 * s, y - 4 * s, 11 * s, 7 * s, body);
  blob(g, x + 1 * s, y - 7 * s, 14 * s, 9 * s, body);
  blob(g, x + 14 * s, y - 3 * s, 9 * s, 6 * s, body);
  blob(g, x - 23 * s, y + 1 * s, 6 * s, 3 * s, body);
  blob(g, x + 23 * s, y + 1 * s, 6 * s, 3 * s, body);
  blob(g, x - 14 * s, y - 6 * s, 6 * s, 3 * s, '#ffffff');
  blob(g, x + 2 * s, y - 10 * s, 8 * s, 3.5 * s, '#ffffff');
  if (s >= 0.75) spiral(g, x - 2 * s, y - 15 * s, 6.5 * s, 1.7, curl, 1);
}

// ------------------------------------------------------------------ palettes

const BASE_PAL = {
  wall: '#f5edd9',
  wallL: '#fdf8ea',
  wallR: '#d8cbb1',
  beam: '#9a5d4b',
  beamHi: '#bd8270',
  beamD: '#774537',
  roof: '#cfc976',
  roofHi: '#eae496',
  roofSh: '#aea85b',
  hipL: '#ded884',
  hipR: '#a19b52',
  win: '#d264c0',
  winHi: '#f3aae3',
  winSh: '#b654a7',
  frame: '#fbf5e3',
  door: '#9b4a88',
  doorHi: '#c974b4',
  stone: '#d9c9b2',
};

const PAL = {
  cream: { ...BASE_PAL },
  butter: { ...BASE_PAL, wall: '#f9f1d0', wallL: '#fffbe6', wallR: '#ded2ad' },
  blush: { ...BASE_PAL, wall: '#f9e3e4', wallL: '#fff1f2', wallR: '#dfc2c6', door: '#7f5aa6', doorHi: '#a680c9' },
  mint: { ...BASE_PAL, wall: '#e8f2dc', wallL: '#f5fbea', wallR: '#cddabf', door: '#4f8f8a', doorHi: '#7fbdb6' },
  lilac: { ...BASE_PAL, wall: '#efe6f4', wallL: '#faf5fd', wallR: '#d3c5dc', door: '#8f5aa6', doorHi: '#b585cb' },
  rose: {
    ...BASE_PAL,
    wall: '#f8ecdf',
    wallL: '#fff7ee',
    wallR: '#dfcebb',
    roof: '#d4bd7a',
    roofHi: '#ecdaa0',
    roofSh: '#b39d5f',
    hipL: '#e2cd8c',
    hipR: '#a89458',
  },
};

// ------------------------------------------------------------------ houses

// The side wall of a house, shown on the side that faces the screen centre.
function drawSide(g, cx, X, zf, zb, h, pal, lit) {
  const col = lit ? pal.wallL : pal.wallR;
  poly3(g, cx, [[X, 0, zf], [X, 0, zb], [X, h, zb], [X, h, zf]], col);
  poly3(g, cx, [[X, 0, zf], [X, 0, zb], [X, 5, zb], [X, 5, zf]], lit ? '#eadfc6' : '#c7b89d');
  const dark = lit ? pal.beam : pal.beamD;
  const light = lit ? pal.beamHi : pal.beam;
  poly3(g, cx, [[X, h - 4, zf], [X, h - 4, zb], [X, h, zb], [X, h, zf]], dark);
  const mid = h * 0.54;
  poly3(g, cx, [[X, mid, zf], [X, mid, zb], [X, mid + 2.6, zb], [X, mid + 2.6, zf]], light);
  for (const f of [0, 1 / 3, 2 / 3, 1]) {
    let za = zf + (zb - zf) * f;
    let zc = za + 2.6;
    if (f === 1) {
      za = zb - 2.6;
      zc = zb;
    }
    poly3(g, cx, [[X, 0, za], [X, 0, zc], [X, h, zc], [X, h, za]], dark);
  }
  // Pink lattice windows along the side wall.
  for (const f of [0.17, 0.5, 0.83]) {
    const zc = zf + (zb - zf) * f;
    const wz0 = zc - 7;
    const wz1 = zc + 7;
    const wy0 = h * 0.62;
    const wy1 = h * 0.86;
    poly3(g, cx, [[X, wy0 - 2, wz0 - 2], [X, wy0 - 2, wz1 + 2], [X, wy1 + 2, wz1 + 2], [X, wy1 + 2, wz0 - 2]], pal.frame);
    poly3(g, cx, [[X, wy0, wz0], [X, wy0, wz1], [X, wy1, wz1], [X, wy1, wz0]], lit ? pal.win : '#b555a8');
    poly3(g, cx, [[X, wy0, zc - 0.7], [X, wy0, zc + 0.7], [X, wy1, zc + 0.7], [X, wy1, zc - 0.7]], pal.winHi);
    const wyh = wy0 + (wy1 - wy0) * 0.55;
    poly3(g, cx, [[X, wyh - 0.7, wz0], [X, wyh - 0.7, wz1], [X, wyh + 0.7, wz1], [X, wyh + 0.7, wz0]], pal.winHi);
  }
}

// A small dormer on the front roof slope.
function drawDormer(g, cx, xd, zf, zb, h, rh, o, pal) {
  const zE = zf - o;
  const zm = (zf + zb) * 0.5;
  const yE = h;
  const yR = h + rh;
  const zS = zE + (zm - zE) * 0.5;
  const yS = yE + (yR - yE) * 0.5;
  const hw = 12;
  const zd = zS - 2;
  const yb = yS - 6;
  const yt = yS + 14;
  const yr = yt + 11;
  const zr = zS + 8;
  if (cx < xd - hw) {
    poly3(g, cx, [[xd - hw, yb, zd], [xd - hw, yb, zr], [xd - hw, yt, zr], [xd - hw, yt, zd]], pal.wallL);
  } else if (cx > xd + hw) {
    poly3(g, cx, [[xd + hw, yb, zd], [xd + hw, yb, zr], [xd + hw, yt, zr], [xd + hw, yt, zd]], pal.wallR);
  }
  const p0 = pt3(cx, xd - hw, yt, zd);
  const p1 = pt3(cx, xd + hw, yb, zd);
  const fw = Math.max(2, Math.round(p1[0] - p0[0]));
  const fh = Math.max(2, Math.round(p1[1] - p0[1]));
  px(g, p0[0], p0[1], fw, fh, pal.wall);
  px(g, p0[0], p0[1], fw, 1, pal.beam);
  const ww = Math.max(2, Math.round(fw * 0.54));
  const wh = Math.max(2, Math.round(fh * 0.56));
  const wx = Math.round(p0[0] + (fw - ww) / 2);
  const wy = Math.round(p0[1] + (fh - wh) / 2 + 1);
  px(g, wx - 1, wy - 1, ww + 2, wh + 2, pal.beam);
  px(g, wx, wy, ww, wh, pal.win);
  px(g, wx, wy, ww, 1, pal.winHi);
  px(g, wx + Math.floor(ww / 2), wy, 1, wh, pal.winHi);
  const eL = [xd - hw - 3, yt, zd - 2];
  const eR = [xd + hw + 3, yt, zd - 2];
  const rL = [xd - hw * 0.35, yr, zr];
  const rR = [xd + hw * 0.35, yr, zr];
  const bL = [xd - hw - 3, yt, zr + 2];
  const bR = [xd + hw + 3, yt, zr + 2];
  if (cx < xd - hw) poly3(g, cx, [eL, bL, rL], pal.hipL);
  if (cx > xd + hw) poly3(g, cx, [eR, bR, rR], pal.hipR);
  poly3(g, cx, [eL, eR, rR, rL], pal.roof);
  poly3(g, cx, [[xd - hw, yt + 4, zd - 2], [xd + hw, yt + 4, zd - 2], [xd + hw * 0.6, yr, zr], [xd - hw * 0.6, yr, zr]], pal.roofHi);
  const sc = dep(zd - 2);
  for (let i = 0; i < 3; i++) {
    const X = eL[0] + ((i + 0.5) / 3) * (eR[0] - eL[0]);
    const p = pt3(cx, X, yt, zd - 2);
    blob(g, p[0], p[1] + 1.5 * sc, 4.4 * sc, 2.2 * sc, i % 2 ? pal.roofHi : pal.roof);
  }
}

// A half-timbered thatched cottage drawn as a box in perspective.
function drawHouse(g, cx, b) {
  const w = b.w;
  const h = b.h;
  const rh = b.rh;
  const zf = b.zf;
  const dp = b.dep;
  const pal = b.pal;
  const o = b.o === undefined ? 7 : b.o;
  const zB = zf + dp;
  const zm = (zf + zB) * 0.5;
  const x0 = b.x - w * 0.5;
  const x1 = b.x + w * 0.5;
  const dF = dep(zf);
  const halfView = (HALF + 20) / dF;
  if (x1 + o < cx - halfView || x0 - o > cx + halfView) return;
  const hip = b.hip === undefined ? Math.min(w * 0.28, dp * 0.45) : b.hip;
  const yE = h;
  const yR = h + rh;
  const zE = zf - o;
  const zB2 = zB + o;
  const ex0 = x0 - o;
  const ex1 = x1 + o;
  const rx0 = x0 + hip;
  const rx1 = x1 - hip;

  if (b.haze) g.globalAlpha = 0.86;

  // 1. Side wall on the side that faces the screen centre.
  if (cx < x0) drawSide(g, cx, x0, zf, zB, h, pal, true);
  else if (cx > x1) drawSide(g, cx, x1, zf, zB, h, pal, false);

  // 2. Front wall and facade details in facade units (u from left, v up).
  const fx = Math.round(VX + (x0 - cx) * dF);
  const fy = Math.round(VY + (EYE - h) * dF);
  const fw = Math.max(2, Math.round(w * dF));
  const fh = Math.max(2, Math.round(h * dF));
  const fr = (u, v, ww, vh, col) => {
    px(
      g,
      fx + u * dF,
      fy + (h - v - vh) * dF,
      Math.max(1, Math.round(ww * dF)),
      Math.max(1, Math.round(vh * dF)),
      col
    );
  };
  const fp = (u, v) => [fx + u * dF, fy + (h - v) * dF];
  px(g, fx, fy, fw, fh, pal.wall);
  // Volume shading: lit left edge, shaded right edge, ground contact strip.
  fr(0, 0, w * 0.08, h, pal.wallL);
  fr(w * 0.9, 0, w * 0.1, h, pal.wallR);
  fr(0, 0, w, 3.5, pal.wallR);

  // Timber frame.
  fr(0, h - 4, w, 4, pal.beam);
  fr(0, h - 4, w, 1, pal.beamHi);
  fr(0, 0, w, 2.6, pal.beam);
  fr(0, 0, 3.8, h, pal.beam);
  fr(1.2, 0, 1.2, h, pal.beamHi);
  fr(w - 3.8, 0, 3.8, h, pal.beam);
  const mid = h * 0.54;
  fr(0, mid, w, 2.4, pal.beam);
  const brace = Math.max(1, Math.round(1.7 * dF));
  let a = fp(3.8, mid);
  let c = fp(13, h - 4);
  pxLine(g, a[0], a[1], c[0], c[1], brace, pal.beam);
  a = fp(w - 3.8, mid);
  c = fp(w - 13, h - 4);
  pxLine(g, a[0], a[1], c[0], c[1], brace, pal.beam);

  // Upper-floor lattice windows.
  const ww = Math.max(14, w * 0.2);
  const wh = Math.max(13, h * 0.28);
  const wv = h * 0.61;
  const winAt = b.winAt || [0.25, 0.75];
  for (const f of winAt) {
    const u = w * f - ww / 2;
    fr(u - 2.6, wv - 2.6, ww + 5.2, wh + 5.2, pal.frame);
    fr(u - 1.4, wv - 1.4, ww + 2.8, wh + 2.8, pal.beam);
    fr(u, wv, ww, wh, pal.win);
    fr(u, wv + wh - Math.max(1.4, wh * 0.16), ww, Math.max(1.4, wh * 0.16), pal.winHi);
    for (let k = 1; k <= 3; k++) fr(u + (ww * k) / 4 - 0.55, wv, 1.1, wh, pal.winHi);
    for (let k = 1; k <= 3; k++) fr(u, wv + (wh * k) / 4 - 0.55, ww, 1.1, pal.winSh);
    fr(u - 4, wv - 5.6, ww + 8, 2.6, pal.beam);
    fr(u - 4, wv - 3.8, ww + 8, 1, pal.beamHi);
  }

  // Flower box under the right window.
  if (b.flower !== false) {
    const u = w * winAt[winAt.length - 1] - ww / 2 - 3;
    const v = wv - 13;
    fr(u, v, ww + 6, 4.5, pal.beam);
    fr(u, v + 4.5, ww + 6, 1, pal.beamHi);
    const n = 6;
    for (let k = 0; k < n; k++) {
      const p = fp(u + 1 + ((k + 0.5) * (ww + 4)) / n, v + 6.5);
      blob(g, p[0], p[1], 3.8 * dF, 2.8 * dF, k % 2 ? '#5cb878' : '#74c590');
      const col = ['#fffdf2', '#ffe36a', '#ff9ed8'][k % 3];
      px(g, p[0] - 1, p[1] - 2.6 * dF, Math.max(1, Math.round(2.4 * dF)), Math.max(1, Math.round(2.4 * dF)), col);
    }
  }

  // Rounded door with a stone step and a lantern.
  const dw = Math.max(13, Math.min(19, w * 0.16));
  const dh = Math.min(46, h * 0.46);
  const du = w * (b.doorAt === undefined ? 0.5 : b.doorAt) - dw / 2;
  fr(du - 4, 0, dw + 8, 3, pal.stone);
  fr(du - 4, 3, dw + 8, 1, '#ece0cc');
  fr(du - 2.6, 0, dw + 5.2, dh + 3, pal.frame);
  fr(du - 1.4, 0, dw + 2.8, dh + 1.8, pal.beam);
  fr(du, 0, dw, dh, pal.door);
  const arch = fp(du + dw / 2, dh);
  blob(g, arch[0], arch[1] - 1, (dw / 2) * dF, 3.2 * dF, pal.door);
  fr(du + 2.2, 3, 1.2, dh - 6, pal.doorHi);
  fr(du + dw - 3.4, 3, 1.2, dh - 6, '#7d3a6e');
  fr(du + dw / 2 - 2.4, dh * 0.5, 4.8, 5, pal.win);
  fr(du + dw / 2 - 2.4, dh * 0.5 + 2, 4.8, 1.1, pal.winHi);
  fr(du + dw - 4.8, dh * 0.38, 2, 2, '#ffe9a0');
  if (b.lantern !== false) {
    const lu = du - 10;
    fr(lu, dh - 1, 1.4, 6, pal.beam);
    fr(lu - 1.4, dh - 6.5, 4.4, 5.5, pal.beam);
    fr(lu - 0.6, dh - 5.4, 2.8, 3.2, '#ffe08a');
  }

  // Striped awning over the door.
  if (b.awning) {
    const au0 = Math.max(4, du - 8);
    const au1 = Math.min(w - 4, du + dw + 8);
    const ay = dh + 8;
    const out = 12;
    const droop = 5;
    const n = Math.max(6, Math.round((au1 - au0) / 5));
    for (let k = 0; k < n; k++) {
      const u0 = au0 + ((au1 - au0) * k) / n;
      const u1 = au0 + ((au1 - au0) * (k + 1)) / n;
      const col = k % 2 ? '#fff3c8' : '#f4d98a';
      poly3(g, cx, [[u0, ay, zf], [u1, ay, zf], [u1 + 1, ay - droop, zf - out], [u0 - 1, ay - droop, zf - out]], col);
    }
    const so = dep(zf - out);
    for (let k = 0; k < n; k++) {
      const X = au0 + ((au1 - au0) * (k + 0.5)) / n;
      const p = pt3(cx, X, ay - droop, zf - out);
      blob(g, p[0], p[1] + 1, ((au1 - au0) / n) * 0.62 * so, 2.4 * so, k % 2 ? '#fff3c8' : '#f4d98a');
    }
    line3(g, cx, [au0, ay, zf], [au1, ay, zf], 1, '#d9b96a');
  }

  // 3. Chimney, behind the front roof slope.
  if (b.chimney) {
    const cxp = b.x + (b.chimX === undefined ? w * 0.24 : b.chimX);
    const zc = zm + dp * 0.16;
    const hw = 5.5;
    const hd = 4.5;
    const y0 = h + rh * 0.4;
    const y1 = h + rh + 12;
    if (cx < cxp - hw) {
      poly3(g, cx, [[cxp - hw, y0, zc - hd], [cxp - hw, y0, zc + hd], [cxp - hw, y1, zc + hd], [cxp - hw, y1, zc - hd]], '#a55a49');
    } else if (cx > cxp + hw) {
      poly3(g, cx, [[cxp + hw, y0, zc - hd], [cxp + hw, y0, zc + hd], [cxp + hw, y1, zc + hd], [cxp + hw, y1, zc - hd]], '#8a4a3c');
    }
    const p0 = pt3(cx, cxp - hw, y1, zc - hd);
    const p1 = pt3(cx, cxp + hw, y0, zc - hd);
    px(g, p0[0], p0[1], Math.max(2, Math.round(p1[0] - p0[0])), Math.max(2, Math.round(p1[1] - p0[1])), '#b86754');
    px(g, p0[0], p0[1], Math.max(1, (p1[0] - p0[0]) * 0.3), Math.max(2, p1[1] - p0[1]), '#cf8672');
    const q0 = pt3(cx, cxp - hw - 1.6, y1 + 3.4, zc - hd - 1.6);
    const q1 = pt3(cx, cxp + hw + 1.6, y1, zc - hd - 1.6);
    px(g, q0[0], q0[1], Math.max(2, Math.round(q1[0] - q0[0])), Math.max(1, Math.round(q1[1] - q0[1])), '#8f5242');
    line3(g, cx, [cxp, y1 + 3, zc - hd], [cxp, y1 + 3, zc + hd], 2, '#6f3d33');
  }

  // 4. Thatched roof: hip ends first, then the big front slope.
  const EFL = [ex0, yE, zE];
  const EFR = [ex1, yE, zE];
  const EBL = [ex0, yE, zB2];
  const EBR = [ex1, yE, zB2];
  const RL = [rx0, yR, zm];
  const RR = [rx1, yR, zm];
  if (cx < ex0 + hip / 3) {
    poly3(g, cx, [EFL, EBL, RL], pal.hipL);
    for (let i = 0; i < 3; i++) {
      const f = 0.25 + i * 0.25;
      const za = zE + (zB2 - zE) * f;
      const X = ex0 + (rx0 - ex0) * (1 - Math.abs(f - 0.5) * 1.4);
      const p = pt3(cx, X, yE + rh * 0.45, za);
      px(g, p[0], p[1], 1, 1, pal.roofSh);
    }
  }
  if (cx > ex1 - hip / 3) {
    poly3(g, cx, [EFR, EBR, RR], pal.hipR);
    for (let i = 0; i < 3; i++) {
      const f = 0.25 + i * 0.25;
      const za = zE + (zB2 - zE) * f;
      const X = ex1 + (rx1 - ex1) * (1 - Math.abs(f - 0.5) * 1.4);
      const p = pt3(cx, X, yE + rh * 0.45, za);
      px(g, p[0], p[1], 1, 1, pal.roof);
    }
  }
  const sl = (t, f) => {
    const lx = ex0 + (rx0 - ex0) * t;
    const rx = ex1 + (rx1 - ex1) * t;
    return [lx + (rx - lx) * f, yE + (yR - yE) * t, zE + (zm - zE) * t];
  };
  const bandCols = [pal.roof, pal.roofHi, pal.roof, pal.roofHi];
  for (let k = 0; k < 4; k++) {
    const t0 = k / 4;
    const t1 = (k + 1) / 4;
    poly3(g, cx, [sl(t0, 0), sl(t0, 1), sl(t1, 1), sl(t1, 0)], bandCols[k]);
  }
  // Roof form: sunlit left third, shaded right quarter.
  poly3(g, cx, [sl(0.02, 0), sl(0.02, 0.3), sl(0.98, 0.3), sl(0.98, 0)], 'rgba(255,250,220,0.2)');
  poly3(g, cx, [sl(0.02, 0.74), sl(0.02, 1), sl(0.98, 1), sl(0.98, 0.74)], 'rgba(80,55,110,0.12)');
  // Ridge cap and hip seams.
  line3(g, cx, RL, RR, Math.max(2, Math.round(4 * dep(zm))), pal.roofHi);
  line3(g, cx, [RL[0], RL[1] - 1, RL[2]], [RR[0], RR[1] - 1, RR[2]], 1, pal.roof);
  line3(g, cx, RL, EFL, 1, pal.roofSh);
  line3(g, cx, RR, EFR, 1, pal.roofSh);
  // Straw strands on the front slope.
  for (let i = 0; i < 13; i++) {
    const f = (i + 0.5) / 13;
    for (const t of [0.14, 0.44, 0.7]) {
      if ((i + Math.round(t * 10)) % 3 === 0) continue;
      const p = sl(t, f);
      const s = pt3(cx, p[0], p[1], p[2]);
      px(g, s[0] - 1, s[1], 1, 2, (i + Math.round(t * 10)) % 2 ? pal.roofHi : pal.roofSh);
    }
  }
  // Scalloped thatch eave hanging over the front wall.
  const sE = dep(zE);
  const nSc = Math.max(4, Math.ceil((ex1 - ex0) / 10));
  for (let i = 0; i < nSc; i++) {
    const X = ex0 + ((i + 0.5) / nSc) * (ex1 - ex0);
    const p = pt3(cx, X, yE, zE);
    blob(g, p[0], p[1] + 1.6 * sE, 4.8 * sE, 2.7 * sE, i & 1 ? pal.roofSh : pal.roof);
    blob(g, p[0] - 0.8 * sE, p[1] + 0.4 * sE, 2.8 * sE, 1.5 * sE, pal.roofHi);
  }
  // Dormer.
  if (b.dormer) drawDormer(g, cx, b.x + (b.dormerAt === undefined ? -w * 0.1 : b.dormerAt), zf, zB, h, rh, o, pal);

  if (b.haze) g.globalAlpha = 1;
}

// ------------------------------------------------------------------ lane

// A narrow lane between two houses: side walls receding to the horizon and a
// small house closing the view. Gives the square one deep vanishing street.
function drawLane(g, cx, L) {
  const xL = L.x - L.halfW;
  const xR = L.x + L.halfW;
  const z0 = L.z0;
  const z1 = L.z1;
  const h = L.h;
  const pal = L.pal;
  const far = (xR - xL);
  if (xR < cx - (HALF + 30) / dep(z1) || xL > cx + (HALF + 30) / dep(z1)) return;

  // House at the end of the lane.
  drawHouse(g, cx, {
    x: L.x,
    w: far + 4,
    zf: z1,
    dep: 40,
    h: 100,
    rh: 34,
    pal,
    haze: true,
    flower: false,
    lantern: false,
    winAt: [0.5],
    doorAt: 0.5,
  });

  // Left wall (X = xL) faces right (+X): in shade. Right wall faces left: lit.
  const wall = (X, lit) => {
    const nearEdge = X;
    if ((lit && cx > nearEdge + 20) || (!lit && cx < nearEdge - 20)) return;
    const col = lit ? pal.wallL : pal.wallR;
    const trim = lit ? pal.beam : pal.beamD;
    poly3(g, cx, [[X, 0, z0], [X, 0, z1], [X, h, z1], [X, h, z0]], col);
    poly3(g, cx, [[X, 0, z0], [X, 0, z1], [X, 6, z1], [X, 6, z0]], lit ? '#eadfc6' : '#c7b89d');
    poly3(g, cx, [[X, h - 5, z0], [X, h - 5, z1], [X, h, z1], [X, h, z0]], trim);
    const mid = h * 0.56;
    poly3(g, cx, [[X, mid, z0], [X, mid, z1], [X, mid + 3, z1], [X, mid + 3, z0]], lit ? pal.beamHi : pal.beam);
    for (const f of [0, 0.3, 0.6, 0.9]) {
      const za = z0 + (z1 - z0) * f;
      const zc = za + 3.2;
      poly3(g, cx, [[X, 0, za], [X, 0, zc], [X, h, zc], [X, h, za]], trim);
    }
    for (const f of [0.16, 0.46, 0.76]) {
      const za = z0 + (z1 - z0) * f;
      const zb = za + 14;
      const wy0 = h * 0.64;
      const wy1 = h * 0.88;
      poly3(g, cx, [[X, wy0 - 2.5, za - 2.5], [X, wy0 - 2.5, zb + 2.5], [X, wy1 + 2.5, zb + 2.5], [X, wy1 + 2.5, za - 2.5]], pal.frame);
      poly3(g, cx, [[X, wy0, za], [X, wy0, zb], [X, wy1, zb], [X, wy1, za]], lit ? pal.win : '#b555a8');
      poly3(g, cx, [[X, wy0, (za + zb) / 2 - 0.7], [X, wy0, (za + zb) / 2 + 0.7], [X, wy1, (za + zb) / 2 + 0.7], [X, wy1, (za + zb) / 2 - 0.7]], pal.winHi);
      const wyh = (wy0 + wy1) / 2;
      poly3(g, cx, [[X, wyh - 0.7, za], [X, wyh - 0.7, zb], [X, wyh + 0.7, zb], [X, wyh + 0.7, za]], pal.winHi);
    }
    // Roof overhang sloping toward the lane.
    const dir = lit ? -1 : 1;
    const eX = X + dir * 5;
    const rX = X + dir * 26;
    const ry = h + 24;
    const eave = [[eX, h, z0], [eX, h, z1]];
    const ridge = [[rX, ry, z0 + 4], [rX, ry, z1 - 4]];
    poly3(g, cx, [eave[0], eave[1], ridge[1], ridge[0]], lit ? pal.hipL : pal.hipR);
    poly3(g, cx, [[eX, h, z0], [eX, h, z1], [eX + dir * 10, h + 11, z1], [eX + dir * 10, h + 11, z0]], lit ? pal.roofHi : pal.roof);
    for (let i = 0; i < 8; i++) {
      const z = z0 + ((i + 0.5) / 8) * (z1 - z0);
      const p = pt3(cx, eX, h, z);
      const s = dep(z);
      blob(g, p[0], p[1] + 1.4 * s, 4.6 * s, 2.4 * s, i & 1 ? pal.roofSh : pal.roof);
    }
  };
  wall(xL, false);
  wall(xR, true);
}

// ------------------------------------------------------------------ fountain

function drawPonyStatue(g, cx, cy, k) {
  const ox = cx - 2 * k;
  const oy = cy;
  const bodyC = '#cfa7e6';
  const shade = '#b186d0';
  const deep = '#8658aa';
  const hi = '#efdcf8';
  const shape = (dx, dy, rx, ry, col) => blob(g, ox + dx * k, oy + dy * k, rx * k, ry * k, col);
  const ink = (dx, dy, rx, ry) => shape(dx, dy, rx + 1.3, ry + 1.3, deep);
  const fill = (dx, dy, rx, ry, col = bodyC) => shape(dx, dy, rx, ry, col);
  const dot = (x, y, w, h, col) => px(g, ox + x * k, oy + y * k, Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)), col);

  // Tail: a wavy fall behind the rump.
  const tail = [[-17, -30, 3.5, 4], [-23, -31, 4.5, 4.5], [-28, -27, 4.5, 4.5], [-30, -21, 4, 4.5], [-28, -15, 3.5, 4], [-23, -12, 3, 3]];
  for (const t of tail) ink(t[0], t[1], t[2], t[3]);
  for (const t of tail) fill(t[0] - 0.5, t[1] - 0.5, t[2] - 0.8, t[3] - 0.8, shade);
  fill(-27, -26, 2.2, 2.2, bodyC);
  fill(-29, -20, 2, 2.2, bodyC);

  // Hind legs and hooves.
  ink(-11, -12, 3, 7);
  fill(-11, -12, 2.2, 6.2);
  ink(-5, -11, 3, 7);
  fill(-5, -11, 2.2, 6.2);
  dot(-15, -3, 6, 3, deep);
  dot(-8, -3, 6, 3, deep);
  dot(-14, -3, 4, 1, bodyC);
  dot(-7, -3, 4, 1, bodyC);

  // Barrel and chest.
  ink(-4, -24, 14, 9);
  fill(-4, -25, 13, 8);
  fill(-7, -28, 8, 4, hi);
  fill(-10, -23, 6, 4, bodyC);

  // Neck, head, ear and muzzle.
  ink(7, -30, 5.5, 7);
  fill(7, -31, 4.6, 6.2);
  ink(11, -38, 4.2, 5);
  fill(11, -39, 3.4, 4.2);
  ink(15, -47, 6.5, 5.5);
  fill(15, -48, 5.6, 4.6);
  ink(21, -45, 3.6, 2.8);
  fill(20, -46, 3.2, 2.4);
  ink(11, -53, 1.4, 2.6);
  fill(11, -53, 1, 2.2);
  ink(9, -54, 1, 1.6);
  fill(9, -54, 0.8, 1.2);

  // Mane along the neck.
  const mane = [[9, -51, 3.4, 3.4], [7, -45, 3.6, 4], [6, -39, 3.6, 4], [5, -33, 3.2, 3.6]];
  for (const m of mane) shape(m[0], m[1], m[2] + 1, m[3] + 1, deep);
  for (const m of mane) shape(m[0], m[1], m[2], m[3], '#ab7ecb');
  shape(8, -50, 1.6, 1.8, hi);
  shape(6, -44, 1.6, 2, hi);

  // Front legs: one planted on the pedestal, one lifted.
  ink(3, -14, 2.4, 6);
  fill(3, -14, 1.8, 5.4);
  ink(11, -26, 2.6, 4.2);
  fill(11, -26, 2, 3.6);
  ink(15, -27, 2.6, 2.8);
  fill(15, -27, 2, 2.2);
  ink(15, -23, 2.2, 2.6);
  fill(15, -23, 1.8, 2);
  dot(1, -7, 5, 3, deep);
  dot(2, -7, 3, 1, bodyC);
  dot(13, -21, 5, 3, deep);
  dot(14, -21, 3, 1, bodyC);

  // Face details, saddle swirl and a bright shine on the statue.
  dot(17, -50, 1, 2, deep);
  dot(23, -46, 1, 1, shade);
  dot(-8, -27, 3, 1, hi);
  dot(-6, -26, 3, 1, hi);
  dot(-4, -25, 2, 1, hi);
  sparkle(g, ox + 15 * k, oy - 42 * k, Math.max(1, 2 * k), '#fff4d0');
}

function drawFountain(g, cx, t, F) {
  const fx = F.x;
  const fz = F.z;
  const s = dep(fz);
  const bx = pt3(cx, fx, 0, fz)[0];
  if (bx < -100 || bx > W + 100) return;

  const ring = (r, Y, n) => {
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      out[i] = pt3(cx, fx + Math.cos(a) * r, Y, fz + Math.sin(a) * r);
    }
    return out;
  };
  // Front half of a cylinder wall with a lit left band and a shaded right band.
  const body = (r, yBot, yTop, base, lit, dark) => {
    const n = 14;
    const top = [];
    const bot = [];
    for (let i = 0; i <= n; i++) {
      const a = Math.PI + (i / n) * Math.PI;
      const X = fx + Math.cos(a) * r;
      const z = fz + Math.sin(a) * r;
      top.push([X, yTop, z]);
      bot.push([X, yBot, z]);
    }
    const strip = (i0, i1, col) => {
      const pts = [];
      for (let i = i0; i <= i1; i++) pts.push(top[i]);
      for (let i = i1; i >= i0; i--) pts.push(bot[i]);
      poly3(g, cx, pts, col);
    };
    strip(0, n, base);
    strip(0, 5, lit);
    strip(10, n, dark);
  };

  // Three wide stone steps.
  for (let i = 0; i < 3; i++) {
    const r = 60 - i * 7;
    const yb = i * 3.4;
    const yt = yb + 3.4;
    body(r, yb, yt, i % 2 ? '#c4aed8' : '#cdb8e0', '#e2ccef', '#a88cc0');
    fillPoly(g, ring(r, yt, 30), i % 2 ? '#dcc8ec' : '#e6d4f2');
    fillPoly(g, ring(r - 1.6, yt, 30), '#f4ecfa');
    fillPoly(g, ring(r - 4.4, yt, 30), i % 2 ? '#d8c3ea' : '#e2cff0');
  }

  // Lower basin with water.
  body(46, 10.2, 26, '#bf9bd8', '#dcc4ec', '#9870b6');
  fillPoly(g, ring(47.5, 26, 34), '#ecd9f6');
  fillPoly(g, ring(45, 26, 34), '#c9a5df');
  fillPoly(g, ring(40, 26.4, 34), '#8fd4e8');
  fillPoly(g, ring(34, 26.4, 34), '#a8e2f0');
  fillPoly(g, ring(27, 26.4, 34), '#c6f0fa');

  // Pedestal and upper bowl.
  body(10, 26, 52, '#c8a6de', '#e7d0f4', '#a27fc0');
  fillPoly(g, ring(13.5, 52, 20), '#dcc2ee');
  body(24, 52, 62, '#c19ddb', '#e0c8f0', '#9a74b8');
  fillPoly(g, ring(25.5, 62, 28), '#ecdaf6');
  fillPoly(g, ring(23, 62, 28), '#bf9cda');
  fillPoly(g, ring(19, 62.4, 28), '#8fd4e8');
  fillPoly(g, ring(14, 62.4, 28), '#c6f0fa');
  body(7.5, 62, 69, '#c8a6de', '#e7d0f4', '#a27fc0');

  // Pony statue on top.
  const p = pt3(cx, fx, 69, fz);
  drawPonyStatue(g, p[0], p[1], s * 1.02);

  // Sparkling water: sprays from the upper bowl and glints on the basin.
  for (let k = 0; k < 12; k++) {
    const a = Math.PI + ((k + 0.5) / 12) * Math.PI;
    const u = ((t * 0.02 + k * 0.37) % 1 + 1) % 1;
    const rr = 22 + 16 * u;
    const Y = 62 - 36 * u * u;
    const q = pt3(cx, fx + Math.cos(a) * rr, Y, fz + Math.sin(a) * rr * 0.9);
    g.globalAlpha = 0.85 * (1 - u * 0.5);
    px(g, q[0], q[1], 1, 2, '#e8fbff');
    g.globalAlpha = 1;
  }
  for (let i = 0; i < 5; i++) {
    const a = ((i * 1.31 + t * 0.006) % 1) * Math.PI * 2;
    const rr = 30 + (i % 3) * 3;
    const q = pt3(cx, fx + Math.cos(a) * rr, 26.6, fz + Math.sin(a) * rr);
    g.globalAlpha = 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(t * 0.06 + i * 1.7));
    px(g, q[0] - 2, q[1], 5, 1, '#ffffff');
    g.globalAlpha = 1;
  }
  const gl = pt3(cx, fx - 18, 27, fz - 24);
  g.globalAlpha = 0.4 + 0.5 * (0.5 + 0.5 * Math.sin(t * 0.09));
  sparkle(g, gl[0], gl[1], 1, '#ffffff');
  g.globalAlpha = 1;
}

// ------------------------------------------------------------------ props

const TREE_TONES = [
  ['#5cb87e', '#3f8f66', '#86d69c', '#b4ecc4'],
  ['#55b284', '#3a8a6c', '#7fd3a0', '#a9e8c4'],
  ['#68bd76', '#478f5f', '#90d898', '#bcecc0'],
];

function drawTree(g, cx, o) {
  const X = o.x;
  const z = o.z;
  const r = o.r;
  const s = dep(z);
  const [bx, by] = pt3(cx, X, 0, z);
  if (bx < -60 * s || bx > W + 60 * s) return;
  const tone = TREE_TONES[o.tone || 0];
  const th = r * 1.5;
  px(g, bx - 2.6 * s, by - th * s, Math.max(1, 5.2 * s), th * s, '#8a6248');
  px(g, bx - 2.6 * s, by - th * s, Math.max(1, 1.6 * s), th * s, '#aa7c5e');
  const cy = by - (th + r * 0.8) * s;
  blob(g, bx, cy, r * s, r * 0.92 * s, tone[0]);
  blob(g, bx + r * 0.14 * s, cy + r * 0.3 * s, r * 0.82 * s, r * 0.62 * s, tone[1]);
  blob(g, bx - r * 0.28 * s, cy - r * 0.22 * s, r * 0.64 * s, r * 0.56 * s, tone[2]);
  blob(g, bx - r * 0.42 * s, cy - r * 0.44 * s, r * 0.32 * s, r * 0.3 * s, tone[3]);
  // A few apples / blossoms.
  const cols = ['#ff9ed8', '#ffe36a', '#fffdf2'];
  for (let i = 0; i < 5; i++) {
    const a = i * 1.4 + X * 0.01;
    px(g, bx + Math.cos(a) * r * 0.58 * s, cy + Math.sin(a) * r * 0.5 * s, Math.max(1, 2 * s), Math.max(1, 2 * s), cols[(i + (o.tone || 0)) % 3]);
  }
}

function drawCypress(g, cx, o) {
  const s = dep(o.z);
  const [bx, by] = pt3(cx, o.x, 0, o.z);
  if (bx < -40 || bx > W + 40) return;
  const h = o.h;
  const rx = Math.max(2.5, h * 0.15) * s;
  px(g, bx - 1.3 * s, by - 8 * s, Math.max(1, 2.6 * s), 8 * s, '#7a5a44');
  blob(g, bx, by - (h * 0.5 + 6) * s, rx, h * 0.5 * s, '#4f9e72');
  blob(g, bx - rx * 0.28, by - (h * 0.52 + 6) * s, rx * 0.62, h * 0.46 * s, '#74c590');
  blob(g, bx - rx * 0.4, by - (h * 0.66 + 6) * s, rx * 0.32, h * 0.26 * s, '#9fe0b2');
}

function drawBush(g, cx, o) {
  const s = dep(o.z);
  const [bx, by] = pt3(cx, o.x, 0, o.z);
  if (bx < -20 || bx > W + 20) return;
  const r = o.r;
  blob(g, bx, by - r * 0.45 * s, r * s, r * 0.7 * s, o.tone ? '#4ca86c' : '#5cb878');
  blob(g, bx - r * 0.25 * s, by - r * 0.7 * s, r * 0.62 * s, r * 0.5 * s, o.tone ? '#70c48e' : '#86d69c');
  blob(g, bx - r * 0.4 * s, by - r * 0.86 * s, r * 0.3 * s, r * 0.26 * s, '#b0ecc0');
  const cols = ['#ffe36a', '#fffdf2', '#ff9ed8'];
  for (let i = 0; i < 4; i++) {
    const fx2 = bx + (i - 1.5) * r * 0.36 * s;
    const fy2 = by - (0.55 + (i % 2) * 0.3) * r * s;
    px(g, fx2 - 1, fy2 - 1, Math.max(1, Math.round(2.2 * s)), Math.max(1, Math.round(2.2 * s)), cols[(i + o.seed) % 3]);
  }
}

// A street lamp with a warm lantern and a hanging flower basket.
function drawLamp(g, cx, o, t) {
  const s = dep(o.z);
  const [bx, by] = pt3(cx, o.x, 0, o.z);
  if (bx < -30 || bx > W + 30) return;
  const H0 = 46;
  const col = '#5d4a6e';
  px(g, bx - 3.2 * s, by - 4.5 * s, 6.4 * s, 4.5 * s, '#7f5a78');
  px(g, bx - 1.3 * s, by - H0 * s, Math.max(1, Math.round(2.6 * s)), H0 * s, col);
  px(g, bx - 1.3 * s, by - H0 * s, Math.max(1, Math.round(0.9 * s)), H0 * s, '#8f7ca6');
  // Scroll arm and lantern.
  px(g, bx - 7 * s, by - (H0 - 5) * s, 14 * s, Math.max(1, Math.round(1.8 * s)), col);
  px(g, bx - 4.5 * s, by - (H0 - 5) * s, Math.max(1, Math.round(1.4 * s)), 4 * s, col);
  const lx = bx;
  const ly = by - (H0 - 11) * s;
  const flick = 0.85 + 0.15 * Math.sin(t * 0.08 + o.x);
  blob(g, lx, ly, 11 * s, 11 * s, `rgba(255,228,150,${0.2 * flick})`);
  blob(g, lx, ly, 6 * s, 6 * s, `rgba(255,228,150,${0.3 * flick})`);
  px(g, lx - 3.2 * s, ly - 4 * s, 6.4 * s, 7.5 * s, '#4d3b5e');
  px(g, lx - 2.2 * s, ly - 3 * s, 4.4 * s, 5.4 * s, '#ffe6a0');
  px(g, lx - 1.2 * s, ly - 2.2 * s, 2.4 * s, 3.4 * s, '#fff8d8');
  px(g, lx - 3.8 * s, ly - 5.6 * s, 7.6 * s, 2 * s, '#4d3b5e');
  blob(g, lx, ly - 6.4 * s, 2.4 * s, 1.8 * s, '#6b5480');
  // Hanging flower basket on the other side.
  px(g, bx + 3 * s, by - (H0 - 5) * s, Math.max(1, Math.round(1.4 * s)), 6 * s, '#8a6a5a');
  blob(g, bx + 3 * s, by - (H0 - 15) * s, 5.4 * s, 4 * s, '#5cb878');
  blob(g, bx + 2 * s, by - (H0 - 17) * s, 3.4 * s, 2.4 * s, '#86d69c');
  px(g, bx + 1 * s, by - (H0 - 19) * s, 2 * s, 2 * s, '#ff9ed8');
  px(g, bx + 4 * s, by - (H0 - 18) * s, 2 * s, 2 * s, '#ffe36a');
}

// Strings of pastel flags between the lamps.
function drawBunting(g, cx, t, lamps, z) {
  const s = dep(z);
  const top = 40;
  for (let k = 0; k < lamps.length - 1; k++) {
    const xa = lamps[k];
    const xb = lamps[k + 1];
    const span = xb - xa;
    if (span > 380) continue;
    if (xb < cx - (HALF + 30) / s || xa > cx + (HALF + 30) / s) continue;
    const n = Math.max(10, Math.round(span / 18));
    let prev = null;
    for (let i = 0; i <= n; i++) {
      const f = i / n;
      const X = xa + span * f;
      const Y = top - Math.sin(f * Math.PI) * 13 + Math.sin(t * 0.02 + X * 0.02) * 0.5;
      const p = pt3(cx, X, Y, z);
      if (prev) pxLine(g, prev[0], prev[1], p[0], p[1], 1, '#a57a8e');
      prev = p;
      if (i > 0 && i < n && i % 2 === 1) {
        const col = FLAG_COLS[(i + k) % FLAG_COLS.length];
        fillPoly(
          g,
          [[p[0] - 3 * s, p[1] - 2.8 * s], [p[0] + 3 * s, p[1] - 2.8 * s], [p[0], p[1] + 4.2 * s]],
          col
        );
      }
    }
  }
}

// ------------------------------------------------------------------ lighting

export const PONYVILLE_LIGHTING = {
  ambient: '#f1f7f3',
  ambientIntensity: 0.97,
  key: { dir: [-0.35, -0.94], color: '#fff6e2', intensity: 0.42 },
  // Dark plum edge keeps every fighter readable on the pale pastel square.
  characterOutline: { color: '#3a2244', alpha: 0.7, radius: 1 },
  lights: [
    { x: 66, y: 50, radius: 140, color: '#fff8e0', intensity: 0.38, parallax: 0.03, emissive: true },
    { x: 640, y: 128, radius: 70, color: '#f0dcff', intensity: 0.18, parallax: 1 },
    { x: 390, y: 162, radius: 50, color: '#ffe6a8', intensity: 0.2, parallax: 1 },
    { x: 900, y: 162, radius: 50, color: '#ffe6a8', intensity: 0.2, parallax: 1 },
    { x: 640, y: 244, rx: 300, ry: 42, color: '#c8f0d8', intensity: 0.1, parallax: 1 },
  ],
  fog: { color: '#e0f8f2', density: 0.05, speed: 0.08, parallax: 0.16 },
  shafts: [
    { x: -40, y: -30, angle: 0.9, length: 320, width: 22, spread: 64, color: '#fff6dc', alpha: 0.06, parallax: 0.06 },
    { x: 120, y: -40, angle: 0.98, length: 300, width: 18, spread: 54, color: '#fff6dc', alpha: 0.045, parallax: 0.1 },
  ],
};

// ------------------------------------------------------------------ stage

export class PonyvilleStage {
  constructor() {
    this.name = 'ponyville';
    this.label = 'PONYVILLE';
    this.width = STAGE_W;
    this.lighting = PONYVILLE_LIGHTING;
    this.sky = this.buildSky();
    this.far = this.buildFar();
    this.fore = this.buildFore();

    const rng = mulberry32(8080);
    this.clouds = [
      { x0: 30, y: 62, s: 0.9, speed: 0.05, ph: 0.4 },
      { x0: 190, y: 88, s: 0.66, speed: 0.035, ph: 2.1 },
      { x0: 340, y: 66, s: 1.0, speed: 0.06, ph: 3.6 },
      { x0: 120, y: 108, s: 0.58, speed: 0.028, ph: 5.0 },
      { x0: 450, y: 82, s: 0.72, speed: 0.045, ph: 1.2 },
    ];
    this.birds = [
      { x: 20, y: 72, v: 0.16, ph: 0.2 },
      { x: 90, y: 86, v: 0.13, ph: 1.9 },
      { x: 320, y: 78, v: 0.18, ph: 3.1 },
    ];
    this.butterflies = [
      { wx: 300, z: 70, ph: 0.5, col: '#ffe36a' },
      { wx: 660, z: 66, ph: 2.2, col: '#ff9ed8' },
      { wx: 1010, z: 70, ph: 3.9, col: '#ffffff' },
      { wx: 1240, z: 60, ph: 1.1, col: '#ffe36a' },
    ];
    this.petals = [];
    const pcols = ['#ffd6ec', '#ffffff', '#ffeaa0', '#f4b8d8'];
    for (let i = 0; i < 18; i++) {
      this.petals.push({
        x0: rng() * (W + 30),
        y0: rng() * (H - 30),
        fall: 0.08 + rng() * 0.22,
        ph: rng() * 6.28,
        tone: rng() < 0.5,
        col: pcols[i % pcols.length],
      });
    }

    this.objects = this.buildObjects();
    this.lamps = this.objects.filter((o) => o.type === 'lamp').map((o) => o.x).sort((a, b) => a - b);
    this.fountain = { x: 640, z: 44 };
  }

  // Every solid object in the square, sorted far to near.
  buildObjects() {
    const list = [];
    const pal = (name) => PAL[name];

    // Second row: tall roofs that peek over the front row.
    const ROW_B = [
      { x: -56, w: 158, zf: 164, dep: 46, h: 166, rh: 44, pal: 'butter', chimney: true },
      { x: 92, w: 124, zf: 178, dep: 42, h: 178, rh: 42, pal: 'blush' },
      { x: 244, w: 146, zf: 158, dep: 48, h: 164, rh: 46, pal: 'cream', dormer: true },
      { x: 392, w: 124, zf: 170, dep: 44, h: 174, rh: 42, pal: 'mint', chimney: true },
      { x: 524, w: 112, zf: 160, dep: 46, h: 166, rh: 44, pal: 'lilac' },
      { x: 760, w: 140, zf: 166, dep: 44, h: 170, rh: 44, pal: 'rose' },
      { x: 902, w: 132, zf: 152, dep: 48, h: 164, rh: 46, pal: 'cream', dormer: true },
      { x: 1040, w: 142, zf: 172, dep: 42, h: 176, rh: 42, pal: 'butter' },
      { x: 1180, w: 128, zf: 158, dep: 46, h: 168, rh: 44, pal: 'blush', chimney: true },
      { x: 1320, w: 146, zf: 166, dep: 44, h: 172, rh: 42, pal: 'rose' },
      { x: 1462, w: 132, zf: 154, dep: 46, h: 164, rh: 44, pal: 'mint' },
    ];
    // Row B keeps the same ridge height, with a taller roof and a shorter
    // wall, so the second row reads as a line of roofs over the front row.
    for (const b of ROW_B) {
      list.push({
        type: 'house',
        z: b.zf,
        haze: true,
        flower: false,
        lantern: false,
        o: 6,
        ...b,
        h: b.h - 36,
        rh: b.rh + 36,
        pal: pal(b.pal),
      });
    }

    // The lane opens between the two centre houses.
    list.push({
      type: 'lane',
      z: 100,
      x: 684,
      halfW: 38,
      z0: 100,
      z1: 172,
      h: 96,
      pal: pal('blush'),
    });

    // Front row: the main cottages.
    const ROW_A = [
      { x: -122, w: 140, zf: 94, dep: 56, h: 108, rh: 42, pal: 'cream', dormer: true, awning: true },
      { x: 22, w: 122, zf: 88, dep: 60, h: 126, rh: 46, pal: 'butter', chimney: true },
      { x: 160, w: 134, zf: 102, dep: 54, h: 98, rh: 36, pal: 'blush', dormer: true, flower: true },
      { x: 298, w: 114, zf: 90, dep: 60, h: 108, rh: 42, pal: 'mint', awning: true },
      { x: 432, w: 136, zf: 104, dep: 52, h: 104, rh: 38, pal: 'lilac', dormer: true, chimney: true },
      { x: 572, w: 126, zf: 92, dep: 58, h: 122, rh: 48, pal: 'cream', awning: true, doorAt: 0.62, winAt: [0.22, 0.78] },
      // gap 635..733 holds the lane
      { x: 798, w: 128, zf: 98, dep: 56, h: 100, rh: 38, pal: 'rose', dormer: true, flower: true },
      { x: 932, w: 134, zf: 88, dep: 60, h: 122, rh: 46, pal: 'mint', chimney: true, awning: true },
      { x: 1064, w: 118, zf: 104, dep: 52, h: 98, rh: 38, pal: 'butter', dormer: true },
      { x: 1194, w: 138, zf: 92, dep: 58, h: 116, rh: 46, pal: 'blush', awning: true, doorAt: 0.38 },
      { x: 1332, w: 124, zf: 102, dep: 54, h: 102, rh: 38, pal: 'lilac', dormer: true, chimney: true },
      { x: 1466, w: 140, zf: 90, dep: 58, h: 118, rh: 44, pal: 'cream', awning: true },
    ];
    for (const b of ROW_A) {
      list.push({ type: 'house', z: b.zf, ...b, pal: pal(b.pal) });
      // Flowering bushes at the foot of the wall.
      const n = Math.max(3, Math.round(b.w / 34));
      for (let i = 0; i < n; i++) {
        const bx = b.x - b.w * 0.42 + (i / Math.max(1, n - 1)) * b.w * 0.84;
        list.push({
          type: 'bush',
          z: b.zf - 7,
          x: bx + ((i * 13) % 7) - 3,
          r: 7 + ((i * 5 + Math.round(b.x)) % 4),
          tone: (i + Math.round(b.x)) % 2,
          seed: i + Math.round(b.x),
        });
      }
    }

    // The fountain.
    list.push({ type: 'fountain', z: 44, x: 640 });

    // Trees on the lawn strip in front of the houses.
    const TREES = [
      [40, 84, 22, 0], [206, 82, 17, 1], [352, 80, 19, 2], [498, 84, 16, 0],
      [612, 82, 18, 1], [760, 84, 18, 2], [884, 82, 20, 0], [1004, 80, 16, 1],
      [1126, 84, 19, 2], [1258, 82, 18, 0], [1388, 84, 20, 1], [1512, 82, 18, 2],
    ];
    for (const t of TREES) list.push({ type: 'tree', z: t[1], x: t[0], r: t[2], tone: t[3] });

    // Cypresses tucked beside some doors, plus two tall ones behind the roof line.
    for (const c of [[100, 86, 70], [366, 86, 64], [866, 86, 72], [1130, 86, 66], [1398, 86, 70]]) {
      list.push({ type: 'cypress', z: c[1], x: c[0], h: c[2] });
    }
    for (const c of [[-20, 118, 150], [476, 120, 158], [1012, 118, 150], [1274, 120, 156]]) {
      list.push({ type: 'cypress', z: c[1], x: c[0], h: c[2] });
    }

    // Street lamps along the far edge of the plaza.
    for (const lx of [130, 390, 900, 1160, 1420]) list.push({ type: 'lamp', z: 68, x: lx });

    list.sort((a, b) => b.z - a.z);
    return list;
  }

  // ------------------------------------------------------------------ bakes

  buildSky() {
    const lay = bgLayer(0.03);
    const g = lay.g;
    const w = lay.w;
    const grd = g.createLinearGradient(0, 0, 0, GY);
    grd.addColorStop(0, '#6ccde4');
    grd.addColorStop(0.36, '#93e2ea');
    grd.addColorStop(0.72, '#c2f2ee');
    grd.addColorStop(1, '#e4fbf3');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, GY);

    // Warm sun with a soft stepped halo, upper left.
    const sx = layerX(0.03, 66);
    const sy = 54;
    for (let r = 52; r > 12; r -= 3) {
      g.globalAlpha = 0.02 + (52 - r) * 0.003;
      blob(g, sx, sy, r, r, '#fff8d8');
    }
    g.globalAlpha = 1;
    blob(g, sx, sy, 13, 13, '#fff6cf');
    blob(g, sx - 1, sy - 1, 10, 10, '#fffbe6');

    // Baked clouds far off; the near ones drift in draw().
    cloud(g, layerX(0.03, -14), 96, 0.62, '#f2fdfb', '#cdeeed', '#ffffff');
    cloud(g, layerX(0.03, 168), 58, 0.68, '#f2fdfb', '#cdeeed', '#ffffff');
    cloud(g, layerX(0.03, 352), 46, 0.8, '#f4fffc', '#cdeeed', '#ffffff');
    cloud(g, layerX(0.03, 462), 84, 0.58, '#f2fdfb', '#cdeeed', '#ffffff');
    cloud(g, layerX(0.03, 560), 108, 0.66, '#f2fdfb', '#cdeeed', '#ffffff');
    return lay;
  }

  buildFar() {
    const p = 0.1;
    const lay = bgLayer(p);
    const g = lay.g;
    const w = lay.w;

    // Pale mountain range with bright faces and snow tips.
    const peaks = [
      { sx: -70, hw: 120, h: 96 },
      { sx: 54, hw: 108, h: 78 },
      { sx: 168, hw: 132, h: 102 },
      { sx: 316, hw: 140, h: 84 },
      { sx: 452, hw: 122, h: 98 },
      { sx: 594, hw: 112, h: 74 },
      { sx: 704, hw: 120, h: 88 },
    ];
    const base = VY - 2;
    for (const pk of peaks) {
      const x = layerX(p, pk.sx);
      for (let k = 0; k < pk.h; k++) {
        const q = k / pk.h;
        const hw = Math.max(1, Math.round(pk.hw * q));
        px(g, x - hw, base - pk.h + k, hw * 2, 1, '#b5e3df');
        px(g, x - hw, base - pk.h + k, Math.max(1, Math.round(hw * 0.52)), 1, '#cdeeea');
        if (k < pk.h * 0.2) px(g, x - hw, base - pk.h + k, hw * 2, 1, '#f0fbf8');
      }
    }
    for (let i = 0; i < 8; i++) {
      g.globalAlpha = 0.05;
      px(g, 0, base - 16 + i * 2, w, 2, '#e6fbf6');
    }
    g.globalAlpha = 1;

    // Rounded pastel hills in two bands.
    const hillsBack = [
      { sx: -70, rx: 150, ry: 40, col: '#a9dfc4' },
      { sx: 120, rx: 160, ry: 34, col: '#a2dcc0' },
      { sx: 330, rx: 170, ry: 42, col: '#a9dfc4' },
      { sx: 520, rx: 150, ry: 34, col: '#a2dcc0' },
      { sx: 700, rx: 140, ry: 40, col: '#a9dfc4' },
    ];
    for (const h of hillsBack) blob(g, layerX(p, h.sx), VY + 8, h.rx, h.ry, h.col);
    const hillsFront = [
      { sx: -40, rx: 170, ry: 28, col: '#90d4b5' },
      { sx: 210, rx: 180, ry: 26, col: '#98d9ba' },
      { sx: 450, rx: 170, ry: 30, col: '#90d4b5' },
      { sx: 660, rx: 160, ry: 26, col: '#98d9ba' },
    ];
    for (const h of hillsFront) blob(g, layerX(p, h.sx), VY + 14, h.rx, h.ry, h.col);

    // Distant village roofs on the hills.
    const vr = mulberry32(7272);
    for (let i = 0; i < 22; i++) {
      const x = Math.round(vr() * w);
      const y = VY - 6 + Math.round(vr() * 8);
      const bw = 8 + Math.round(vr() * 8);
      const bh = 4 + Math.round(vr() * 4);
      px(g, x, y - bh, bw, bh, vr() < 0.5 ? '#f3ecd8' : '#eddfe2');
      for (let k = 0; k < 4; k++) px(g, x + k, y - bh - k, bw - k * 2, 1, vr() < 0.5 ? '#cfc57a' : '#c9a2c8');
    }

    // The castle on its rise, lined up with the lane.
    const cx = layerX(p, 318);
    const cb = VY - 2;
    blob(g, cx, cb + 14, 66, 20, '#86cca9');
    blob(g, cx - 8, cb + 9, 50, 13, '#9bdabb');
    px(g, cx - 30, cb - 14, 60, 24, '#eef6f2');
    px(g, cx + 10, cb - 14, 20, 24, '#d3e6e6');
    for (let k = 0; k < 7; k++) px(g, cx - 30 + k * 9, cb - 17, 5, 3, '#eef6f2');
    // Gate.
    px(g, cx - 6, cb - 4, 12, 14, '#8f6bb0');
    blob(g, cx, cb - 4, 6, 4, '#8f6bb0');
    px(g, cx - 3, cb + 1, 6, 9, '#6f4d90');
    // Side towers and the tall keep.
    tower(g, cx - 31, cb - 10, 10, 28, 12);
    tower(g, cx + 31, cb - 10, 10, 28, 12);
    tower(g, cx - 15, cb - 10, 11, 38, 13);
    tower(g, cx + 15, cb - 10, 11, 34, 13);
    tower(g, cx, cb - 10, 13, 48, 21);
    // Flags on the two tallest roofs.
    px(g, cx, cb - 10 - 48 - 24, 1, 6, '#a97cc4');
    px(g, cx + 1, cb - 10 - 48 - 24, 5, 3, '#ff9ed8');
    px(g, cx - 15, cb - 10 - 38 - 18, 1, 6, '#a97cc4');
    px(g, cx - 14, cb - 10 - 38 - 18, 4, 3, '#ffe36a');

    // Haze at the horizon.
    for (let i = 0; i < 10; i++) {
      g.globalAlpha = 0.07;
      px(g, 0, VY - 8 + i * 2, w, 2, '#e8fbf5');
    }
    g.globalAlpha = 1;
    return lay;
  }

  buildFore() {
    const p = 1.24;
    const lay = bgLayer(p);
    const g = lay.g;
    const w = lay.w;

    // Grass strip along the bottom edge.
    px(g, 0, H - 8, w, 8, '#69a585');
    px(g, 0, H - 8, w, 2, '#8ac7a5');
    const rng = mulberry32(5252);
    for (let x = 0; x < w; x += 6) {
      const h = 4 + Math.floor(rng() * 9);
      px(g, x, H - 8 - h, 1, h, rng() < 0.5 ? '#5b9b79' : '#6cae8a');
      if (rng() < 0.3) px(g, x + 1, H - 6 - h, 1, Math.max(1, h - 2), '#7fc09a');
      if (rng() < 0.09) px(g, x + 2, H - 9 - h, 2, 2, rng() < 0.5 ? '#fffdf2' : '#ffe36a');
    }

    // Flowering bushes that frame the left and right edges of the view.
    const bush = (sx, rx, seed) => {
      const cx = layerX(p, sx);
      const brng = mulberry32(seed);
      blob(g, cx, H - 1, rx, 24, '#3f8f66');
      blob(g, cx, H - 3, rx - 3, 21, '#4aa473');
      blob(g, cx - rx * 0.35, H - 11, rx * 0.4, 11, '#62bc88');
      blob(g, cx + rx * 0.3, H - 7, rx * 0.36, 9, '#59b380');
      for (let i = 0; i < 26; i++) {
        const fx = cx + (brng() * 2 - 1) * (rx - 6);
        const fy = H - 3 - brng() * 28;
        const col = ['#ffe36a', '#fffdf2', '#ff9ed8'][i % 3];
        px(g, fx - 1, fy, 3, 1, col);
        px(g, fx, fy - 1, 1, 3, col);
        px(g, fx, fy, 1, 1, '#ffd86e');
      }
    };
    bush(-12, 46, 77);
    bush(492, 44, 99);
    return lay;
  }

  // ------------------------------------------------------------------ ground

  // Lawn base, flagstone plaza, round fountain dais and kerb.
  drawGround(g, cx) {
    // Lawn: pale near the horizon, richer toward the viewer.
    const lawn = ['#c8edd9', '#bfe9d3', '#b5e4cb', '#abdcc1', '#a2d6ba', '#99cfb3'];
    const y0 = VY - 4;
    for (let i = 0; i < lawn.length; i++) {
      const ya = Math.round(y0 + ((H - y0) * i) / lawn.length);
      const yb = Math.round(y0 + ((H - y0) * (i + 1)) / lawn.length);
      px(g, 0, ya, W, yb - ya, lawn[i]);
    }
    // Horizon haze.
    g.globalAlpha = 0.4;
    px(g, 0, VY - 4, W, 5, '#e9fcf6');
    g.globalAlpha = 1;

    // Flagstone plaza, rows compressing toward the vanishing point.
    const rows = PAVE_Z;
    const joint = '#cbb9a1';
    for (let k = 0; k < rows.length - 1; k++) {
      const zf = rows[k];
      const zn = rows[k + 1];
      const df = dep(zf);
      const dn = dep(zn);
      const yf = Math.round(VY + EYE * df);
      const yn = Math.round(VY + EYE * dn);
      const off = (k % 2) * (TILE / 2);
      const xMin = cx - (HALF + 30) / df;
      const xMax = cx + (HALF + 30) / df;
      const first = Math.floor((xMin - off) / TILE) - 1;
      const last = Math.ceil((xMax - off) / TILE) + 1;
      for (let n = first; n <= last; n++) {
        const xa = n * TILE + off;
        const xb = xa + TILE;
        const a0 = VX + (xa - cx) * df;
        const b0 = VX + (xb - cx) * df;
        const a1 = VX + (xa - cx) * dn;
        const b1 = VX + (xb - cx) * dn;
        const tone = (n + k) % 2 ? '#f0e6d0' : '#e4d6bd';
        fillPoly(g, [[a0, yf], [b0, yf], [b1, yn], [a1, yn]], tone);
        // Soft light streak on some tiles.
        if ((n * 7 + k * 3) % 5 === 0) {
          fillPoly(g, [[a0 + 4 * df, yf + 1], [b0 - 6 * df, yf + 1], [b1 - 5 * df, yn - 1], [a1 + 3 * dn, yn - 1]], 'rgba(255,255,255,0.22)');
        }
      }
      // Vertical joints.
      for (let n = first; n <= last; n++) {
        const xj = n * TILE + off;
        poly3(g, cx, [[xj - 1.1, 0, zf], [xj + 1.1, 0, zf], [xj + 1.1, 0, zn], [xj - 1.1, 0, zn]], joint);
      }
      // Row joint.
      const th = dn > 1.25 ? 2 : 1;
      px(g, 0, yf, W, th, joint);
      px(g, 0, yf + th, W, 1, 'rgba(255,255,255,0.18)');
    }

    // Round dais under the fountain: concentric flag rings and radial joints.
    const F = this.fountain;
    const ringPts = (r, a0, a1, steps) => {
      const out = [];
      for (let i = 0; i <= steps; i++) {
        const a = a0 + ((a1 - a0) * i) / steps;
        out.push([F.x + Math.cos(a) * r, 0, F.z + Math.sin(a) * r]);
      }
      return out;
    };
    const disc = (r, col) => fillPoly(g, ringPts(r, 0, Math.PI * 2, 44).map((q) => pt3(cx, q[0], 0, q[2])), col);
    const annulus = (r0, r1, col) => {
      const n = 44;
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2;
        const a1 = ((i + 1) / n) * Math.PI * 2;
        const p0 = pt3(cx, F.x + Math.cos(a0) * r0, 0, F.z + Math.sin(a0) * r0);
        const p1 = pt3(cx, F.x + Math.cos(a1) * r0, 0, F.z + Math.sin(a1) * r0);
        const p2 = pt3(cx, F.x + Math.cos(a1) * r1, 0, F.z + Math.sin(a1) * r1);
        const p3 = pt3(cx, F.x + Math.cos(a0) * r1, 0, F.z + Math.sin(a0) * r1);
        fillPoly(g, [p0, p1, p2, p3], col);
      }
    };
    if (F.x > cx - (HALF + 120) / 0.45 && F.x < cx + (HALF + 120) / 0.45) {
      disc(88, '#efe3cd');
      annulus(79, 88, '#d9c7ae');
      annulus(60, 67, '#e8c6dc');
      annulus(0, 31, '#e5d5bc');
      annulus(86, 88, 'rgba(255,255,255,0.4)');
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + 0.13;
        const p0 = pt3(cx, F.x + Math.cos(a) * 31, 0, F.z + Math.sin(a) * 31);
        const p1 = pt3(cx, F.x + Math.cos(a) * 79, 0, F.z + Math.sin(a) * 79);
        const p2 = pt3(cx, F.x + Math.cos(a + 0.035) * 79, 0, F.z + Math.sin(a + 0.035) * 79);
        const p3 = pt3(cx, F.x + Math.cos(a + 0.035) * 31, 0, F.z + Math.sin(a + 0.035) * 31);
        fillPoly(g, [p0, p1, p2, p3], '#d1bea5');
      }
    }

    // Stone kerb along the far edge of the plaza.
    const big = 900;
    fillPoly(g, projQuad(cx, [[cx - big, 2.6, PAVE_FAR], [cx + big, 2.6, PAVE_FAR], [cx + big, 2.6, PAVE_FAR + 7], [cx - big, 2.6, PAVE_FAR + 7]]), '#e4d6c0');
    fillPoly(g, projQuad(cx, [[cx - big, 0, PAVE_FAR], [cx + big, 0, PAVE_FAR], [cx + big, 2.6, PAVE_FAR], [cx - big, 2.6, PAVE_FAR]]), '#c8b69f');
    px(g, 0, Math.round(VY + EYE * dep(PAVE_FAR)) - 1, W, 1, '#a99578');
  }

  // Soft shadows thrown to the right and toward the viewer.
  drawShadows(g, cx) {
    const groundPoly = (pts) => fillPoly(g, pts.map((q) => pt3(cx, q[0], 0, q[2])), SHADOW);
    for (const o of this.objects) {
      if (o.type === 'house') {
        const x0 = o.x - o.w * 0.5;
        const x1 = o.x + o.w * 0.5;
        const dx = o.h * 0.42;
        const dz = Math.max(o.zf - o.h * 0.22, -88);
        groundPoly([[x0, 0, o.zf], [x1, 0, o.zf], [x1 + dx, 0, dz], [x0 + dx, 0, dz]]);
      } else if (o.type === 'lane') {
        const x1 = o.x + o.halfW;
        groundPoly([[x1, 0, o.z0], [x1 + 26, 0, o.z0], [x1 + 26, 0, o.z0 - 40], [x1, 0, o.z0 - 30]]);
      } else if (o.type === 'fountain') {
        const pts = [];
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          pts.push([o.x + 8 + Math.cos(a) * 64, 0, o.z + Math.sin(a) * 34]);
        }
        groundPoly(pts);
      } else if (o.type === 'tree' || o.type === 'cypress') {
        const r = o.type === 'tree' ? o.r * 0.95 : o.h * 0.2;
        const pts = [];
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          pts.push([o.x + 4 + Math.cos(a) * r, 0, o.z + Math.sin(a) * r * 0.45]);
        }
        groundPoly(pts);
      } else if (o.type === 'lamp') {
        const pts = [];
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          pts.push([o.x + 3 + Math.cos(a) * 7, 0, o.z + Math.sin(a) * 2.6]);
        }
        groundPoly(pts);
      } else if (o.type === 'bush') {
        const pts = [];
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          pts.push([o.x + 2 + Math.cos(a) * o.r, 0, o.z + Math.sin(a) * o.r * 0.4]);
        }
        groundPoly(pts);
      }
    }
  }

  // ------------------------------------------------------------------ draw

  draw(g, cam, time) {
    const t = time || 0;
    const cx = cam && typeof cam.x === 'number' ? cam.x : 640;

    blit(g, this.sky, cam, 0.03);

    // Drifting swirl clouds between the sky and the far hills.
    for (const c of this.clouds) {
      const span = W + 200;
      const x = ((((c.x0 + t * c.speed) % span) + span) % span) - 100 - (cx - 640) * 0.05;
      if (x < -80 || x > W + 80) continue;
      cloud(g, x, c.y + Math.sin(t * 0.006 + c.ph) * 2, c.s);
    }

    // Birds crossing the sky.
    for (const b of this.birds) {
      const x = Math.round((((b.x + t * b.v) % 680) + 680) % 680 - 100 - (cx - 640) * 0.05);
      const y = Math.round(b.y + Math.sin(t * 0.02 + b.ph) * 3);
      g.globalAlpha = 0.55;
      px(g, x, y, 2, 1, '#5a7d8a');
      px(g, x - 2, y - 1, 2, 1, '#5a7d8a');
      px(g, x + 2, y - 1, 2, 1, '#5a7d8a');
      g.globalAlpha = 1;
    }

    blit(g, this.far, cam, 0.1);

    this.drawGround(g, cx);
    this.drawShadows(g, cx);

    // Solid objects, far to near.
    for (const o of this.objects) {
      if (o.type === 'house') drawHouse(g, cx, o);
      else if (o.type === 'lane') drawLane(g, cx, o);
      else if (o.type === 'fountain') drawFountain(g, cx, t, o);
      else if (o.type === 'tree') drawTree(g, cx, o);
      else if (o.type === 'cypress') drawCypress(g, cx, o);
      else if (o.type === 'bush') drawBush(g, cx, o);
      else if (o.type === 'lamp') drawLamp(g, cx, o, t);
    }

    drawBunting(g, cx, t, this.lamps, 68);

    // Butterflies around the flower beds.
    for (const b of this.butterflies) {
      const s = dep(b.z);
      const wx = b.wx + Math.sin(t * 0.02 + b.ph) * 24 + Math.sin(t * 0.013 + b.ph * 2) * 10;
      const p = pt3(cx, wx, 16 + Math.cos(t * 0.026 + b.ph) * 8, b.z);
      if (p[0] < -8 || p[0] > W + 8) continue;
      const bx = Math.round(p[0]);
      const by = Math.round(p[1]);
      const flap = Math.sin(t * 0.22 + b.ph) > 0;
      g.globalAlpha = 0.9;
      if (flap) {
        px(g, bx - 2 * s, by - s, 2 * s, 2 * s, b.col);
        px(g, bx + s, by - s, 2 * s, 2 * s, b.col);
      } else {
        px(g, bx - s, by - 2 * s, 2 * s, 3 * s, b.col);
      }
      px(g, bx, by, Math.max(1, s), Math.max(1, Math.round(2 * s)), '#5a4a6a');
      g.globalAlpha = 1;
    }

    blit(g, this.fore, cam, 1.24);

    // Petals drift across the square.
    for (const p of this.petals) {
      const span = H - 20;
      const x = Math.round(((((p.x0 + Math.sin(t * 0.012 + p.ph) * 22 - cx * 0.6) % (W + 30)) + (W + 30)) % (W + 30)) - 15);
      const y = Math.round(((p.y0 + t * p.fall) % span) + 10);
      g.globalAlpha = 0.78;
      px(g, x, y, 2, 1, p.col);
      px(g, x + (p.tone ? 1 : 0), y + 1, 1, 1, p.col);
      g.globalAlpha = 1;
    }
  }

  update() {}
}

function projQuad(cx, pts) {
  const out = new Array(pts.length);
  for (let i = 0; i < pts.length; i++) {
    const q = pts[i];
    const d = Z0 / (Z0 + q[2]);
    out[i] = [VX + (q[0] - cx) * d, VY + (EYE - q[1]) * d];
  }
  return out;
}

// A round castle tower with a cone roof, a tiny window and a flag (baked).
function tower(g, x, baseY, w, h, roofH) {
  const x0 = Math.round(x - w / 2);
  px(g, x0, baseY - h, w, h, '#f2f7f3');
  px(g, x0, baseY - h, Math.max(1, Math.round(w * 0.28)), h, '#fbfdfb');
  px(g, x0 + w - Math.max(1, Math.round(w * 0.34)), baseY - h, Math.max(1, Math.round(w * 0.34)), h, '#c9dedd');
  for (let k = 0; k < roofH; k++) {
    const q = (k + 1) / roofH;
    const hw = Math.max(1, Math.round((w / 2 + 2) * Math.pow(q, 0.85)));
    px(g, x - hw, baseY - h - roofH + k, hw * 2, 1, q < 0.42 ? '#dcc4f3' : '#b98ce0');
  }
  px(g, x - Math.max(1, Math.round(w * 0.2)), baseY - h - Math.round(h * 0.55), Math.max(1, Math.round(w * 0.4)), 3, '#c9a2e8');
  px(g, x - Math.max(1, Math.round(w * 0.16)), baseY - h - Math.round(h * 0.8), Math.max(1, Math.round(w * 0.32)), 3, '#c9a2e8');
}
