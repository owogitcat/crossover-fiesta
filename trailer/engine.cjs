// Trailer engine: canvas, GIF sprite packs, 3D camera projection, vector VFX and text.
// Standalone. It only READS the game's character packs and music.
const fs = require('fs');
const path = require('path');
const { createCanvas, GlobalFonts, ImageData } = require(path.join(__dirname, '..', '.tools', 'node_modules', '@napi-rs/canvas'));
const omggif = require(path.join(__dirname, '..', '.tools', 'node_modules', 'omggif'));

const ROOT = path.join(__dirname, '..');
const W = 1920;
const H = 1080;
const FPS = 24;
const DURATION = 159.9;

// ------------------------------------------------------------------ fonts
const FONT_DIR = path.join(__dirname, 'fonts');
for (const f of [
  'BebasNeue-Regular.ttf',
  'Bangers-Regular.ttf',
  'CinzelDecorative-Bold.ttf',
  'CinzelDecorative-Black.ttf',
  'Rajdhani-Bold.ttf',
  'Rajdhani-SemiBold.ttf',
]) {
  try {
    GlobalFonts.registerFromPath(path.join(FONT_DIR, f));
  } catch (e) {
    console.warn('font failed', f, e.message);
  }
}
const F = {
  DISPLAY: '"Bebas Neue", "DejaVu Sans", sans-serif',
  COMIC: '"Bangers", "DejaVu Sans", sans-serif',
  SERIF: '"Cinzel Decorative", "DejaVu Serif", serif',
  UI: '"Rajdhani", "DejaVu Sans", sans-serif',
};

// ------------------------------------------------------------------ math
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const sat = (t) => clamp(t, 0, 1);
const smooth = (t) => {
  t = sat(t);
  return t * t * (3 - 2 * t);
};
const easeOut = (t) => 1 - Math.pow(1 - sat(t), 3);
const easeIn = (t) => Math.pow(sat(t), 3);
const easeInOut = (t) => {
  t = sat(t);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
const backOut = (t) => {
  t = sat(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
const prog = (t, a, b) => sat((t - a) / (b - a));
const seg = (t, a, b) => (t >= a && t < b ? (t - a) / (b - a) : t < a ? 0 : 1);
function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}
function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return [255, 255, 255];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgba(hex, a = 1) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}
function mix(hexA, hexB, t) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const c = a.map((v, i) => Math.round(lerp(v, b[i], t)));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

// ------------------------------------------------------------------ packs + sprites
const PACK_DIR = path.join(ROOT, 'characters');
const CHAR_IDS = ['reimu', 'marisa', 'patchouli', 'cirno', 'alice', 'remilia', 'youmu', 'meiling', 'yuuka', 'suika', 'reisen', 'mokou'];
const packs = new Map();
function pack(id) {
  if (!packs.has(id)) {
    packs.set(id, JSON.parse(fs.readFileSync(path.join(PACK_DIR, id, 'character.json'), 'utf8')));
  }
  return packs.get(id);
}
function charMeta(id) {
  return pack(id);
}

const animCache = new Map(); // key -> {frames:[canvas], w,h, pivot, fps, bytes, key}
let cacheBytes = 0;
const CACHE_LIMIT = 110 * 1024 * 1024;
const pinned = new Set();

function decodeGif(file) {
  const buf = fs.readFileSync(file);
  const r = new omggif.GifReader(buf);
  const w = r.width;
  const h = r.height;
  const n = r.numFrames();
  let prev = Buffer.alloc(w * h * 4);
  const out = [];
  for (let i = 0; i < n; i++) {
    const info = r.frameInfo(i);
    const cur = Buffer.from(prev);
    r.decodeAndBlitFrameRGBA(i, cur);
    out.push(Buffer.from(cur));
    if (info.disposal === 2) {
      const x0 = Math.max(0, info.x);
      const y0 = Math.max(0, info.y);
      const x1 = Math.min(w, info.x + info.width);
      const y1 = Math.min(h, info.y + info.height);
      for (let y = y0; y < y1; y++) {
        const o = (y * w + x0) * 4;
        cur.fill(0, o, o + (x1 - x0) * 4);
      }
      prev = cur;
    } else if (info.disposal === 3) {
      // restore to the frame before this one: prev stays as it was
    } else {
      prev = cur;
    }
  }
  return { w, h, frames: out };
}

function getAnim(id, name) {
  const key = id + ':' + name;
  let a = animCache.get(key);
  if (a) {
    animCache.delete(key);
    animCache.set(key, a); // LRU touch
    return a;
  }
  const p = pack(id);
  const src = p.sprite && p.sprite.sources;
  let def = src && src[name];
  if (!def) {
    if (name === 'idle') throw new Error('no idle for ' + id);
    return getAnim(id, 'idle');
  }
  if (typeof def === 'string') def = { src: def };
  const file = path.join(PACK_DIR, id, String(def.src));
  const raw = decodeGif(file);
  const total = raw.frames.length;
  let count = def.count ? Math.min(def.count, total) : total;
  if (raw.once) count = total;
  const frames = [];
  for (let i = 0; i < count; i++) {
    const c = createCanvas(raw.w, raw.h);
    const gg = c.getContext('2d');
    gg.putImageData(new ImageData(new Uint8ClampedArray(raw.frames[i].buffer, raw.frames[i].byteOffset, raw.frames[i].length), raw.w, raw.h), 0, 0);
    frames.push(c);
  }
  const bytes = raw.w * raw.h * 4 * count;
  a = {
    key,
    frames,
    w: raw.w,
    h: raw.h,
    fps: def.fps || 10,
    once: !!def.once,
    pivot: Array.isArray(def.pivot) ? def.pivot : [raw.w / 2, raw.h],
    bytes,
  };
  animCache.set(key, a);
  cacheBytes += bytes;
  // evict least recently used
  for (const [k, v] of animCache) {
    if (cacheBytes < CACHE_LIMIT) break;
    if (k === key || pinned.has(k)) continue;
    animCache.delete(k);
    cacheBytes -= v.bytes;
  }
  return a;
}

function frameOf(a, t, opt = {}) {
  const n = a.frames.length;
  if (opt.frame !== undefined && opt.frame !== null) {
    const i = typeof opt.frame === 'function' ? opt.frame(n) : opt.frame;
    return a.frames[clamp(Math.floor(i), 0, n - 1)];
  }
  const rate = opt.rate === undefined ? 1 : opt.rate;
  const start = opt.start || 0;
  let i = Math.floor(start + t * a.fps * rate);
  if (i < 0) i = 0;
  if (a.once && !opt.loop) i = Math.min(i, n - 1);
  else i = ((i % n) + n) % n;
  return a.frames[i];
}

// Screen-space sprite draw. x,y = pivot point on screen, hpx = frame height in pixels.
function sprite(g, id, anim, t, opt = {}) {
  const a = getAnim(id, anim);
  const img = frameOf(a, t, opt);
  const hpx = opt.hpx || 400;
  const s = hpx / a.h;
  const flip = opt.flip ? -1 : 1;
  const px = opt.pivotX !== undefined ? opt.pivotX : a.pivot[0];
  const py = opt.pivotY !== undefined ? opt.pivotY : a.pivot[1];
  g.save();
  if (opt.alpha !== undefined) g.globalAlpha *= opt.alpha;
  g.translate(opt.x || 0, opt.y || 0);
  if (opt.rot) g.rotate(opt.rot);
  g.scale(flip * s, s);
  if (opt.squashX) g.scale(opt.squashX, 1);
  g.imageSmoothingEnabled = false;
  g.drawImage(img, -px, -py);
  g.restore();
  return { w: a.w * s, h: a.h * s, a };
}

// World billboard sprite draw. hworld = desired frame height in world units.
function spriteWorld(g, cam, id, anim, t, opt = {}) {
  const a = getAnim(id, anim);
  const p = project(cam, opt.x || 0, opt.y || 0, opt.z || 0);
  if (!p) return null;
  const hworld = opt.hworld || 2.7;
  const hpx = (hworld * p.k) / 1; // pixels
  const img = frameOf(a, t, opt);
  const s = hpx / a.h;
  const flip = opt.flip ? -1 : 1;
  const px = opt.pivotX !== undefined ? opt.pivotX : a.pivot[0];
  const py = opt.pivotY !== undefined ? opt.pivotY : a.pivot[1];
  if (opt.shadow !== false) {
    const sh = Math.max(0.1, Math.abs(Math.sin(cam.pitch)) + 0.15);
    g.save();
    g.globalAlpha *= (opt.alpha === undefined ? 1 : opt.alpha) * 0.34;
    g.fillStyle = '#000';
    g.beginPath();
    g.ellipse(p.x, p.y, hworld * 0.42 * p.k, hworld * 0.42 * p.k * sh * 0.5, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  g.save();
  if (opt.alpha !== undefined) g.globalAlpha *= opt.alpha;
  g.translate(p.x, p.y);
  if (opt.rot) g.rotate(opt.rot);
  g.scale(flip * s, s);
  g.imageSmoothingEnabled = false;
  g.drawImage(img, -px, -py);
  g.restore();
  return { x: p.x, y: p.y, k: p.k, w: a.w * s, h: hpx };
}

// ------------------------------------------------------------------ camera + projection
function makeCam(x, y, z, yaw, pitch, fov = 52, roll = 0) {
  return { x, y, z, yaw, pitch, fov, roll, shakeX: 0, shakeY: 0, zoom: 1 };
}
function prepCam(cam) {
  const cy = Math.cos(cam.yaw);
  const sy = Math.sin(cam.yaw);
  const cp = Math.cos(cam.pitch);
  const sp = Math.sin(cam.pitch);
  const f = ((H / 2) / Math.tan(((cam.fov || 52) * Math.PI) / 360)) * (cam.zoom || 1);
  cam.m = { cy, sy, cp, sp, f, cx: W / 2 + (cam.shakeX || 0), cy0: H / 2 + (cam.shakeY || 0), roll: cam.roll || 0 };
  return cam.m;
}
function project(cam, x, y, z) {
  const m = cam.m || prepCam(cam);
  const dx = x - cam.x;
  const dy = y - cam.y;
  const dz = z - cam.z;
  const xr = dx * m.cy - dz * m.sy;
  const zr0 = dx * m.sy + dz * m.cy;
  const zc = zr0 * m.cp + dy * m.sp;
  if (zc < 0.06) return null;
  const yc = dy * m.cp - zr0 * m.sp;
  const k = m.f / zc;
  return { x: m.cx + xr * k, y: m.cy0 - yc * k, z: zc, k, sx: xr, sy: yc };
}
// A point at direction (azimuth, elevation) far away. az=0 is +z, positive az turns toward +x.
function skyDir(cam, az, el, dist = 500) {
  const ce = Math.cos(el);
  return project(cam, cam.x + Math.sin(az) * ce * dist, cam.y + Math.sin(el) * dist, cam.z + Math.cos(az) * ce * dist);
}
function horizonY(cam) {
  const p = project(cam, cam.x + Math.sin(cam.yaw) * 2000, cam.y, cam.z + Math.cos(cam.yaw) * 2000);
  return p ? p.y : H / 2;
}

// ------------------------------------------------------------------ 3D vector primitives
function poly(g, pts, fill, stroke, lw = 1.5) {
  if (!pts || pts.length < 2) return;
  g.beginPath();
  g.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
  g.closePath();
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = lw;
    g.lineJoin = 'round';
    g.stroke();
  }
}
function line(g, pts, stroke, lw = 2, dash) {
  if (!pts || pts.length < 2) return;
  g.save();
  if (dash) g.setLineDash(dash);
  g.beginPath();
  g.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
  g.strokeStyle = stroke;
  g.lineWidth = lw;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.stroke();
  g.restore();
}
function poly3(g, cam, pts, fill, stroke, lw = 1.5) {
  const pp = [];
  for (const [x, y, z] of pts) {
    const p = project(cam, x, y, z);
    if (!p) return null;
    pp.push(p);
  }
  poly(g, pp, fill, stroke, lw);
  return pp;
}
function line3(g, cam, pts, stroke, lw = 2, dash) {
  const pp = [];
  for (const [x, y, z] of pts) {
    const p = project(cam, x, y, z);
    if (!p) return;
    pp.push(p);
  }
  line(g, pp, stroke, lw, dash);
}

// Rotate a local (x,z) offset by yaw around a pivot.
function rotXZ(x, z, rot) {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  return [x * c - z * s, x * s + z * c];
}

// Axis-aligned (optionally yaw-rotated) 3D box. cx,cz is the centre, y0 the base y.
function box3(g, cam, cx, y0, cz, w, h, d, col = {}, opt = {}) {
  const rot = opt.rot || 0;
  const edges = [];
  const corners = [];
  for (const dx of [-w / 2, w / 2]) {
    for (const dz of [-d / 2, d / 2]) {
      for (const yy of [y0, y0 + h]) {
        const [rx, rz] = rotXZ(dx, dz, rot);
        corners.push([cx + rx, yy, cz + rz]);
      }
    }
  }
  // index: x(0/1), z(0/1), y(0/1) => i = xi*4 + zi*2 + yi
  const C = (xi, zi, yi) => corners[xi * 4 + zi * 2 + yi];
  const P = corners.map((c) => project(cam, c[0], c[1], c[2]));
  const camFront = cam.z < cz; // camera on the -z side
  // sort faces by average depth (descending), draw visible only
  const faces = [];
  const quad = (a, b, c2, d2, fill, stroke) => {
    if (!a || !b || !c2 || !d2) return;
    faces.push({ z: (a.z + b.z + c2.z + d2.z) / 4, pts: [a, b, c2, d2], fill, stroke });
  };
  const base = col.base || '#555';
  const top = col.top || mix(col.base || '#555', '#ffffff', 0.25);
  const front = col.front || base;
  const side = col.side || mix(base, '#000000', 0.25);
  const dark = col.dark || mix(base, '#000000', 0.45);
  const stroke = col.edge || 'rgba(0,0,0,0.35)';
  // top face
  if (cam.y > y0 + h) quad(P[1], P[3], P[7], P[5], top, stroke);
  // bottom face (rarely visible)
  if (cam.y < y0) quad(P[0], P[2], P[6], P[4], dark, stroke);
  // z faces: front is toward camera
  if (camFront) quad(P[0], P[1], P[3], P[2], front, stroke);
  else quad(P[4], P[5], P[7], P[6], dark, stroke);
  // x faces: left is the face at local -x rotated; approximate with world side relative to camera
  quad(P[0], P[1], P[5], P[4], side, stroke);
  quad(P[2], P[3], P[7], P[6], col.side2 || side, stroke);
  faces.sort((a, b) => b.z - a.z);
  for (const f of faces) poly(g, f.pts, f.fill, f.stroke, 1.2);
  edges.push(P);
  return P;
}

// Vertical cylinder (or cone when rTop=0) drawn as a convex hull with shading.
function cyl3(g, cam, x, y0, z, rBottom, rTop, h, col = {}, opt = {}) {
  const sides = opt.sides || 14;
  const rot = opt.rot || 0;
  const fill = col.side || col.base || '#888';
  const topCol = col.top || mix(col.base || '#888', '#ffffff', 0.3);
  const bottom = [];
  const topP = [];
  let any = false;
  for (let i = 0; i < sides; i++) {
    const a = rot + (i / sides) * Math.PI * 2;
    const p1 = project(cam, x + Math.cos(a) * rBottom, y0, z + Math.sin(a) * rBottom);
    const p2 = project(cam, x + Math.cos(a) * rTop, y0 + h, z + Math.sin(a) * rTop);
    if (p1) {
      bottom.push(p1);
      any = true;
    }
    if (p2) topP.push(p2);
  }
  if (!any) return;
  const all = bottom.concat(topP);
  const hull = convexHull(all);
  if (!hull.length) return;
  g.save();
  if (opt.alpha !== undefined) g.globalAlpha *= opt.alpha;
  const stroke = col.edge || 'rgba(0,0,0,0.3)';
  poly(g, hull, fill, stroke, opt.lw === undefined ? 1.2 : opt.lw);
  // vertical light stripe
  if (opt.shine !== false && all.length) {
    let minX = Infinity, maxX = -Infinity;
    for (const p of hull) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
    }
    const gr = g.createLinearGradient(minX, 0, maxX, 0);
    gr.addColorStop(0, 'rgba(0,0,0,0.28)');
    gr.addColorStop(0.32, 'rgba(255,255,255,0.22)');
    gr.addColorStop(0.55, 'rgba(255,255,255,0.02)');
    gr.addColorStop(1, 'rgba(0,0,0,0.34)');
    g.beginPath();
    g.moveTo(hull[0].x, hull[0].y);
    for (let i = 1; i < hull.length; i++) g.lineTo(hull[i].x, hull[i].y);
    g.closePath();
    g.fillStyle = gr;
    g.fill();
  }
  if (opt.cap !== false && topP.length > 2 && cam.y > y0 + h) poly(g, topP, topCol, stroke, 1);
  g.restore();
}

function convexHull(pts) {
  if (pts.length < 3) return pts.slice();
  const p = pts.slice().sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

// Faceted prism/crystal: pointed top, polygon base.
function crystal3(g, cam, x, y0, z, r, h, col = {}, opt = {}) {
  const sides = opt.sides || 5;
  const rot = opt.rot || 0;
  const tip = project(cam, x, y0 + h, z);
  if (!tip) return;
  const base = [];
  for (let i = 0; i < sides; i++) {
    const a = rot + (i / sides) * Math.PI * 2;
    const p = project(cam, x + Math.cos(a) * r, y0, z + Math.sin(a) * r);
    base.push(p);
  }
  if (base.some((b) => !b)) return;
  for (let i = 0; i < sides; i++) {
    const a = base[i];
    const b = base[(i + 1) % sides];
    const shade = 0.35 + 0.55 * hash(i * 7.3 + (opt.seed || 1));
    const c = opt.light ? mix(col.dark || '#16324a', col.light || '#e8fbff', shade) : mix(col.dark || '#222', col.light || '#fff', shade);
    poly(g, [a, b, tip], c, col.edge || 'rgba(255,255,255,0.35)', 1);
  }
  if (opt.glow) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    const gr = g.createRadialGradient(tip.x, tip.y + (tip.y - 0) / 2, 0, tip.x, (tip.y + base[0].y) / 2, Math.abs(base[0].y - tip.y) * 1.3);
    gr.addColorStop(0, rgba(opt.glow, 0.35));
    gr.addColorStop(1, rgba(opt.glow, 0));
    g.fillStyle = gr;
    g.fillRect(tip.x - 400, tip.y - 400, 800, 900);
    g.restore();
  }
}

// Ground quad fill covering the lower screen from a given depth to far.
function groundFill(g, cam, colorStops, opt = {}) {
  const near = opt.near === undefined ? 0.4 : opt.near;
  const far = opt.far === undefined ? 900 : opt.far;
  const hw = opt.halfW || 900;
  const fy = project(cam, cam.x, opt.y || 0, cam.z + far);
  const yTop = fy ? fy.y : horizonY(cam) - 40;
  const gr = g.createLinearGradient(0, yTop, 0, H);
  for (const [p, c] of colorStops) gr.addColorStop(p, c);
  g.fillStyle = gr;
  g.fillRect(0, yTop, W, H - yTop);
  return yTop;
}

// ------------------------------------------------------------------ 2D vector shape helpers
function glow(g, x, y, r, color, alpha = 1, comp = 'lighter') {
  if (r <= 0 || alpha <= 0) return;
  g.save();
  g.globalCompositeOperation = comp;
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, rgba(color, alpha));
  gr.addColorStop(0.4, rgba(color, alpha * 0.45));
  gr.addColorStop(1, rgba(color, 0));
  g.fillStyle = gr;
  g.fillRect(x - r, y - r, r * 2, r * 2);
  g.restore();
}
function starPath(g, x, y, r, rot, points = 5, inner = 0.45) {
  g.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const rr = i % 2 ? r * inner : r;
    const a = -Math.PI / 2 + rot + (i * Math.PI) / points;
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath();
}
function star(g, x, y, r, rot, color, alpha = 1, points = 5, inner = 0.45) {
  if (alpha <= 0) return;
  g.save();
  g.globalAlpha *= alpha;
  g.fillStyle = color;
  starPath(g, x, y, r, rot, points, inner);
  g.fill();
  g.restore();
}
function burst(g, x, y, r, spikes, rot, color, alpha = 1) {
  if (r <= 0 || alpha <= 0) return;
  g.save();
  g.globalAlpha *= alpha;
  g.fillStyle = color;
  g.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const rr = i % 2 ? r * 0.42 : r * (0.82 + 0.18 * hash(i * 3.1 + spikes));
    const a = rot + (i * Math.PI) / spikes;
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath();
  g.fill();
  g.restore();
}
function ring(g, x, y, r, lw, color, alpha = 1, squash = 1) {
  if (r <= 0 || alpha <= 0) return;
  g.save();
  g.globalAlpha *= alpha;
  g.strokeStyle = color;
  g.lineWidth = lw;
  g.beginPath();
  g.ellipse(x, y, r, r * squash, 0, 0, Math.PI * 2);
  g.stroke();
  g.restore();
}
function rect(g, x, y, w, h, fill, stroke, lw) {
  g.beginPath();
  g.rect(x, y, w, h);
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = lw || 1;
    g.stroke();
  }
}
function roundRect(g, x, y, w, h, r, fill, stroke, lw) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = lw || 1;
    g.stroke();
  }
}
function ellipse(g, x, y, rx, ry, fill, stroke, lw) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = lw || 1;
    g.stroke();
  }
}

// ------------------------------------------------------------------ text
function measure(text, o = {}) {
  const c = measureCanvas.getContext('2d');
  c.font = `${o.weight || 'bold'} ${o.size || 48}px ${o.family || F.DISPLAY}`;
  return c.measureText(text).width + (o.spacing || 0) * Math.max(0, [...String(text)].length - 1);
}
const measureCanvas = createCanvas(8, 8);

function txt(g, str, x, y, o = {}) {
  str = String(str);
  const size = o.size || 48;
  g.save();
  g.font = `${o.weight || 'bold'} ${size}px ${o.family || F.DISPLAY}`;
  g.textBaseline = o.baseline || 'alphabetic';
  if (o.alpha !== undefined) g.globalAlpha *= clamp(o.alpha);
  if (o.alpha !== undefined && o.alpha <= 0) {
    g.restore();
    return;
  }
  if (o.skew) {
    g.translate(x, y);
    g.transform(1, 0, o.skew, 1, 0, 0);
    x = 0;
    y = 0;
  }
  if (o.rot) {
    g.translate(x, y);
    g.rotate(o.rot);
    x = 0;
    y = 0;
  }
  const spacing = o.spacing || 0;
  const align = o.align || 'left';
  if (spacing) {
    g.translate(x, y);
    const chars = [...str];
    let total = 0;
    const widths = chars.map((ch) => {
      const w = g.measureText(ch).width;
      total += w;
      return w;
    });
    total += spacing * (chars.length - 1);
    let cx = align === 'center' ? -total / 2 : align === 'right' ? -total : 0;
    g.textAlign = 'left';
    for (let i = 0; i < chars.length; i++) {
      if (o.shadow) {
        g.shadowColor = o.shadow;
        g.shadowBlur = o.shadowBlur === undefined ? 14 : o.shadowBlur;
      }
      if (o.stroke) {
        g.lineWidth = o.lw || 6;
        g.lineJoin = 'round';
        g.strokeStyle = o.stroke;
        g.strokeText(chars[i], cx, 0);
      }
      g.shadowColor = 'transparent';
      g.fillStyle = o.fill || '#ffffff';
      g.fillText(chars[i], cx, 0);
      cx += widths[i] + spacing;
    }
  } else {
    g.textAlign = align;
    g.translate(x, y);
    if (o.shadow) {
      g.shadowColor = o.shadow;
      g.shadowBlur = o.shadowBlur === undefined ? 14 : o.shadowBlur;
      g.shadowOffsetY = o.shadowY || 0;
    }
    if (o.stroke) {
      g.lineWidth = o.lw || 6;
      g.lineJoin = 'round';
      g.strokeStyle = o.stroke;
      g.strokeText(str, 0, 0);
    }
    g.shadowColor = 'transparent';
    g.fillStyle = o.fill || '#ffffff';
    g.fillText(str, 0, 0);
    if (o.gradient) {
      const w = g.measureText(str).width;
      const gr = g.createLinearGradient(align === 'center' ? -w / 2 : align === 'right' ? -w : 0, -size * 0.8, align === 'center' ? w / 2 : align === 'right' ? 0 : w, size * 0.1);
      for (const [p, c] of o.gradient) gr.addColorStop(p, c);
      g.fillStyle = gr;
      g.fillText(str, 0, 0);
    }
  }
  g.restore();
}

function wrapLines(g, str, maxW, o = {}) {
  const c = measureCanvas.getContext('2d');
  c.font = `${o.weight || 'bold'} ${o.size || 40}px ${o.family || F.DISPLAY}`;
  const words = String(str).split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? cur + ' ' + w : w;
    if (c.measureText(test).width > maxW && cur) {
      lines.push(cur);
      cur = w;
    } else cur = test;
  }
  if (cur) lines.push(cur);
  return lines;
}

// ------------------------------------------------------------------ particles
// Screen-space drifting particles with a deterministic seed.
function drift(g, t, opt = {}) {
  const n = opt.n || 60;
  const seed = opt.seed || 1;
  const r = rng(seed * 7919 + 13);
  g.save();
  if (opt.lighter !== false) g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    const sx = r(), sy = r(), sr = r(), sp = r(), ph = r() * 6.28, sw = r();
    const speed = (opt.speed || 0.06) * (0.5 + sp);
    const dirX = opt.dx === undefined ? 0.12 : opt.dx;
    const dirY = opt.dy === undefined ? -0.1 : opt.dy;
    let x = ((sx + dirX * speed * t * 2 + Math.sin(t * (0.4 + sw) + ph) * (opt.wobble || 30) / W) * (W + 200)) - 100;
    let y = (((sy + dirY * speed * t * 2) % 1) + 1) % 1 * (H + 160) - 80;
    if (opt.vy !== undefined) y = (((sy + opt.vy * speed * t) % 1) + 1) % 1 * (H + 160) - 80;
    const sz = (opt.size || 4) * (0.4 + sr * 1.4);
    const tw = 0.55 + 0.45 * Math.sin(t * (2 + sp * 3) + ph);
    const a = (opt.alpha === undefined ? 0.8 : opt.alpha) * tw;
    const col = opt.colors ? opt.colors[Math.floor(r() * opt.colors.length)] : '#ffffff';
    const kind = opt.kind || 'dot';
    if (kind === 'dot') {
      glow(g, x, y, sz * 3, col, a * 0.6);
      ellipse(g, x, y, sz, sz, col);
    } else if (kind === 'petal') {
      g.save();
      g.globalCompositeOperation = opt.lighter === false ? 'source-over' : 'source-over';
      g.translate(x, y);
      g.rotate(t * (1 + sp) + ph);
      const rx = sz * 1.7, ry = sz * 0.8;
      g.globalAlpha *= a;
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(-rx, 0);
      g.quadraticCurveTo(0, -ry * 1.6, rx, 0);
      g.quadraticCurveTo(0, ry * 1.6, -rx, 0);
      g.fill();
      g.restore();
    } else if (kind === 'ember') {
      glow(g, x, y, sz * 4, col, a * 0.75);
      ellipse(g, x, y, sz * 0.8, sz * 0.8, '#fff5d0');
    } else if (kind === 'spark') {
      g.save();
      g.translate(x, y);
      g.rotate(t * (2 + sp * 2) + ph);
      g.globalAlpha *= a;
      g.fillStyle = col;
      g.fillRect(-sz * 2, -sz * 0.35, sz * 4, sz * 0.7);
      g.fillRect(-sz * 0.35, -sz * 2, sz * 0.7, sz * 4);
      g.restore();
    } else if (kind === 'snow') {
      ellipse(g, x, y, sz * 1.3, sz * 1.3, col);
      ellipse(g, x + Math.sin(t + ph) * 20, y + Math.cos(t * 0.7 + ph) * 14, sz * 0.7, sz * 0.7, '#ffffff');
    }
  }
  g.restore();
}

// ------------------------------------------------------------------ post
const grainTiles = [];
for (let k = 0; k < 3; k++) {
  const c = createCanvas(480, 270);
  const gg = c.getContext('2d');
  const im = gg.createImageData(480, 270);
  const r = rng(900 + k);
  for (let i = 0; i < im.data.length; i += 4) {
    const v = 90 + Math.floor(r() * 80);
    im.data[i] = v;
    im.data[i + 1] = v;
    im.data[i + 2] = v;
    im.data[i + 3] = 255;
  }
  gg.putImageData(im, 0, 0);
  grainTiles.push(c);
}
function grain(g, t, strength = 0.06) {
  const tile = grainTiles[Math.floor(t * 24) % 3];
  g.save();
  g.globalCompositeOperation = 'overlay';
  g.globalAlpha = strength;
  g.drawImage(tile, 0, 0, W, H);
  g.restore();
}
function vignette(g, strength = 0.55) {
  const gr = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.95);
  gr.addColorStop(0, 'rgba(0,0,0,0)');
  gr.addColorStop(1, `rgba(0,0,0,${strength})`);
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
}
function letterbox(g, bar = 76, alpha = 1) {
  if (alpha <= 0) return;
  g.save();
  g.globalAlpha = alpha;
  g.fillStyle = '#05060a';
  g.fillRect(0, 0, W, bar);
  g.fillRect(0, H - bar, W, bar);
  g.restore();
}
function flash(g, color, alpha) {
  if (alpha <= 0) return;
  g.save();
  g.globalAlpha = clamp(alpha);
  g.fillStyle = color;
  g.fillRect(0, 0, W, H);
  g.restore();
}
function speedLines(g, cx, cy, opt = {}) {
  const n = opt.n || 60;
  const r = rng(opt.seed || 3);
  const t = opt.t || 0;
  g.save();
  g.globalAlpha *= opt.alpha === undefined ? 1 : opt.alpha;
  g.fillStyle = opt.color || '#ffffff';
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2 + t * (opt.spin || 0.2);
    const r0 = (opt.inner || 380) + r() * 220;
    const r1 = W * (0.75 + r() * 0.5);
    const w = (opt.width || 0.012) * (0.4 + r() * 1.2);
    const x0 = cx + Math.cos(a) * r0;
    const y0 = cy + Math.sin(a) * r0;
    const x1 = cx + Math.cos(a - w) * r1;
    const y1 = cy + Math.sin(a - w) * r1;
    const x2 = cx + Math.cos(a + w) * r1;
    const y2 = cy + Math.sin(a + w) * r1;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.lineTo(x2, y2);
    g.closePath();
    g.fill();
  }
  g.restore();
}

// ------------------------------------------------------------------ cached frame helpers
function newCanvas(w = W, h = H) {
  const c = createCanvas(w, h);
  return [c, c.getContext('2d')];
}

module.exports = {
  W, H, FPS, DURATION, F, ROOT,
  clamp, lerp, sat, smooth, easeOut, easeIn, easeInOut, backOut, prog, seg, rng, hash, hexToRgb, rgba, mix,
  CHAR_IDS, pack, charMeta, getAnim, sprite, spriteWorld, animCache,
  makeCam, prepCam, project, skyDir, horizonY,
  poly, line, poly3, line3, box3, cyl3, crystal3, convexHull, groundFill, rotXZ,
  glow, star, starPath, burst, ring, rect, roundRect, ellipse,
  txt, measure, wrapLines,
  drift, grain, vignette, letterbox, flash, speedLines, newCanvas,
};
