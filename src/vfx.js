// Pixel VFX: sparks, dust, rings, speed lines, afterimages and floating text.
// Also the shared paper talisman and yin-yang orb art used by Reimu's supers.

import { GROUND_LINE } from './config.js';
import { drawText } from './font.js';

export function drawTalisman(g, x, y, h = 16, rot = 0, alpha = 1) {
  const w = Math.max(5, Math.round(h * 0.62));
  g.save();
  g.globalAlpha = alpha;
  g.translate(Math.round(x), Math.round(GROUND_LINE - y));
  g.rotate(rot);
  // A warm paper slip with a soft edge and a tiny corner fold.
  g.fillStyle = '#251713';
  g.fillRect(-w / 2 - 1, -h / 2 - 1, w + 2, h + 2);
  const paper = g.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
  paper.addColorStop(0, '#fffdf2');
  paper.addColorStop(1, '#efe3c6');
  g.fillStyle = paper;
  g.fillRect(-w / 2, -h / 2, w, h);
  g.fillStyle = 'rgba(120,90,50,0.22)';
  g.fillRect(w / 2 - 2, -h / 2, 2, 3);
  // Red brush glyph: a stem, two cross bars and a seal dot.
  g.fillStyle = '#d8261c';
  g.fillRect(-1, -h / 2 + 3, 2, Math.round(h) - 6);
  const bar = Math.max(2, Math.round(w * 0.55));
  g.fillRect(-Math.round(bar / 2) - 1, -h / 2 + Math.round(h * 0.3), bar + 2, 1);
  g.fillRect(-Math.round(bar / 2) - 1, -h / 2 + Math.round(h * 0.62), bar + 2, 1);
  g.fillStyle = '#7c2bd6';
  g.fillRect(-2, h / 2 - 5, 4, 3);
  g.restore();
}

export function drawOrb(g, x, y, r, alpha = 1, spin = 0) {
  g.save();
  g.globalAlpha = alpha;
  g.translate(Math.round(x), Math.round(GROUND_LINE - y));
  // A soft violet aura lifts the orb off the background.
  const aura = glowTex('#c9a6f2');
  if (aura) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = alpha * 0.45;
    g.drawImage(aura, -r * 2.2, -r * 2.2, r * 4.4, r * 4.4);
    g.restore();
  }
  // Pearl body with a top-left highlight.
  const body = g.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
  body.addColorStop(0, '#ffffff');
  body.addColorStop(0.6, '#f4f1f7');
  body.addColorStop(1, '#c7bfd6');
  g.fillStyle = body;
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.fill();
  g.save();
  g.rotate(spin);
  g.fillStyle = '#1b2026';
  g.beginPath();
  g.arc(0, 0, r, -Math.PI / 2, Math.PI / 2);
  g.closePath();
  g.fill();
  g.fillStyle = '#f7f9fa';
  g.beginPath();
  g.arc(0, -r / 2, r / 2, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#1b2026';
  g.beginPath();
  g.arc(0, r / 2, r / 2, 0, Math.PI * 2);
  g.fill();
  // A small glint on the ink half.
  g.fillStyle = 'rgba(255,255,255,0.5)';
  g.beginPath();
  g.arc(-r * 0.32, -r * 0.62, r * 0.14, 0, Math.PI * 2);
  g.fill();
  g.restore();
  // Bright glass rim and lavender outer ring.
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.lineWidth = 1;
  g.beginPath();
  g.arc(0, 0, Math.max(0.5, r - 0.5), Math.PI * 1.05, Math.PI * 1.75);
  g.stroke();
  g.strokeStyle = 'rgba(201,166,242,0.9)';
  g.lineWidth = 1.2;
  g.beginPath();
  g.arc(0, 0, r + 1.5, 0, Math.PI * 2);
  g.stroke();
  g.restore();
}

const rand = (a, b) => a + Math.random() * (b - a);

// Cached soft radial glow, keyed by colour. Drawing a tiny glow sprite is much
// cheaper than building a gradient for every spark on every frame.
const GLOWS = new Map();
function glowTex(color) {
  const key = typeof color === 'string' ? color : '#ffffff';
  let c = GLOWS.get(key);
  if (c) return c;
  if (typeof document === 'undefined') return null;
  c = document.createElement('canvas');
  c.width = 48;
  c.height = 48;
  const x = c.getContext('2d');
  if (!x) return null;
  const gr = x.createRadialGradient(24, 24, 0, 24, 24, 24);
  gr.addColorStop(0, 'rgba(255,255,255,0.78)');
  gr.addColorStop(0.25, 'rgba(255,255,255,0.38)');
  gr.addColorStop(0.6, 'rgba(255,255,255,0.10)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, 48, 48);
  x.globalCompositeOperation = 'source-in';
  x.fillStyle = key;
  x.fillRect(0, 0, 48, 48);
  GLOWS.set(key, c);
  return c;
}

// Additive soft halo around a point, in screen coordinates.
function softGlow(g, x, y, r, color, alpha) {
  if (!(alpha > 0.004) || !(r > 0)) return;
  const tex = glowTex(color);
  if (!tex) return;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = Math.min(1, alpha);
  g.drawImage(tex, x - r, y - r, r * 2, r * 2);
  g.restore();
}

// Six-stop rainbow. Marisa's trail and star shots cycle through it.
export const RAINBOW = ['#ff6188', '#ffb340', '#ffe95c', '#6ee7a0', '#5cc8ff', '#b98bff'];
const PETAL_FALLBACK = ['#ffd6e7', '#fff5fa', '#ff9ec4'];
const GHOST_FALLBACK = ['#d8fbff', '#ffffff'];

// Saturated rainbow for a beam. The particle trail keeps the softer palette.
const BEAM_COLORS = ['#ff2d55', '#ff9500', '#ffe600', '#1fe06a', '#00a8ff', '#9b5cff'];

// Paint palettes for the Drive system. Each is main / hot / deep / light /
// accent / dark so a splash reads like layered ink instead of one flat blob.
const PAINT_PALETTES = {
  impact: { main: '#2ff07f', hot: '#e6ff4f', deep: '#065a44', light: '#f3fff6', accent: '#27d8ff', dark: '#03261f' },
  rush: { main: '#20dfff', hot: '#8dffb6', deep: '#0a4668', light: '#effdff', accent: '#35f08a', dark: '#04202e' },
  burst: { main: '#ffe047', hot: '#ff9a2e', deep: '#b8204b', light: '#fff9df', accent: '#ff4d7a', dark: '#43101e' },
  reversal: { main: '#2ed3ff', hot: '#ffffff', deep: '#1555b5', light: '#e8fdff', accent: '#7dffc0', dark: '#071d45' },
  burnout: { main: '#707a82', hot: '#ff6a55', deep: '#252b31', light: '#d9dee2', accent: '#ff9a8a', dark: '#0b0e12' },
};

// Resolve a paint palette: a named key, an object from a pack (theme.driveRush),
// or nothing, which falls back to the named palette. A partial object fills in
// the missing stops from the fallback, so a pack can change only a few colours.
export function resolvePaintPalette(p, fallbackKey = 'rush') {
  const base = PAINT_PALETTES[fallbackKey] || PAINT_PALETTES.rush;
  if (!p) return base;
  if (typeof p === 'string') return PAINT_PALETTES[p] || base;
  if (typeof p !== 'object') return base;
  return { ...base, ...p };
}

// Deterministic noise for paint shapes, so one splash never flickers as it ages.
function hash01(seed, i = 0) {
  const v = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

function paintBlob(g, rx, ry, seed, lobes = 16, phase = 0) {
  g.beginPath();
  for (let i = 0; i < lobes; i++) {
    const a = phase + (i / lobes) * Math.PI * 2;
    const j = 0.62 + hash01(seed, i + 200) * 0.62;
    const x = Math.cos(a) * rx * j;
    const y = Math.sin(a) * ry * j;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
  g.fill();
}

// The colour partway between two rainbow stops. A streak that uses this flows
// through the spectrum instead of jumping from one band to the next.
export function rainbowAt(t) {
  const n = RAINBOW.length;
  const base = Math.floor(t);
  const k = t - base;
  const a = RAINBOW[((base % n) + n) % n];
  const b = RAINBOW[(((base + 1) % n) + n) % n];
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (sh) =>
    Math.round(((pa >> sh) & 255) * (1 - k) + ((pb >> sh) & 255) * k)
      .toString(16)
      .padStart(2, '0');
  return `#${ch(16)}${ch(8)}${ch(0)}`;
}

// One tinted copy per (picture, colour). Sprite frames are static, so a ghost
// is made once and reused for the rest of the match.
const TINTS = new WeakMap();
function tintCanvas(src, color) {
  let map = TINTS.get(src);
  if (!map) {
    map = new Map();
    TINTS.set(src, map);
  }
  const hit = map.get(color);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = Math.max(1, src.width);
  c.height = Math.max(1, src.height);
  const x = c.getContext('2d');
  if (!x) return src;
  x.drawImage(src, 0, 0);
  // Keep some of the art's own shading, then wash the rest with the colour.
  x.globalCompositeOperation = 'source-atop';
  x.globalAlpha = 0.8;
  x.fillStyle = color;
  x.fillRect(0, 0, c.width, c.height);
  x.globalAlpha = 1;
  map.set(color, c);
  return c;
}

// A five-point star in world space (y is height above the ground line).
export function drawStar(g, x, y, r, rot = 0, color = '#ffd25e', alpha = 1) {
  g.save();
  g.globalAlpha *= alpha;
  g.translate(Math.round(x), Math.round(GROUND_LINE - y));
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
  // A soft halo makes the star shine; the body keeps a clean bright rim.
  g.save();
  g.globalCompositeOperation = 'lighter';
  const tex = glowTex(color);
  if (tex) {
    g.globalAlpha = 0.4 * alpha;
    g.drawImage(tex, -r * 2.2, -r * 2.2, r * 4.4, r * 4.4);
  }
  g.restore();
  g.fillStyle = color;
  g.fill();
  g.strokeStyle = '#fff6d8';
  g.lineWidth = 1;
  g.stroke();
  g.restore();
}

const NO_DOLL_OPT = {};

// Draw one frame of a doll sprite pack (the `familiarSprites` object built by
// loadSprites). (x, y) is the screen point of the frame's pivot. The same art
// serves field familiars, the puppet-theater backdrop, the intro doll ring,
// thrown dolls and the SP3 doll cast.
// opt: { dir, anim, frame, alpha, scale, bob, spin, flash, glow }
export function drawDollArt(g, spr, x, y, opt) {
  if (!spr || !spr.anims) return false;
  const o = opt || NO_DOLL_OPT;
  const anims = spr.anims;
  const list = (o.anim && anims[o.anim]) || anims.idle || anims.fly || anims.walk;
  if (!list || !list.length) return false;
  const sc = (spr.scale || 1) * (o.scale || 1);
  let raw = Math.floor(o.frame || 0);
  if (raw < 0) raw = 0;
  const f = list[raw % list.length];
  const piv = f.pivot || spr.pivot || [f.sw / 2, f.sh / 2];
  const glow = o.glow || 0;
  const baseA = o.alpha === undefined ? 1 : Math.max(0, Math.min(1, o.alpha));

  g.save();
  g.translate(Math.round(x), Math.round(y + (o.bob || 0)));
  if (o.spin) g.rotate(o.spin);
  if (baseA < 1) g.globalAlpha = baseA;
  // A white halo while the doll charges up for its finale.
  if (glow > 0) {
    g.globalAlpha = baseA * 0.14 * glow;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(0, 0, 20 + 8 * glow, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = baseA;
  }
  if (spr.flip !== false) g.scale(o.dir || 1, 1);
  g.imageSmoothingEnabled = true;
  // A hit lights the art up; a finale charge turns it a white silhouette.
  // A browser without filter support simply skips the tint.
  if (glow > 0.55) g.filter = 'brightness(0) invert(1)';
  else if (o.flash > 0.4) g.filter = 'brightness(2.6)';
  g.drawImage(f.img, f.sx, f.sy, f.sw, f.sh, -piv[0] * sc, -piv[1] * sc, f.sw * sc, f.sh * sc);
  g.restore();
  return true;
}

const NO_PUPPET_OPT = {};

// Procedural string puppet: the blue-and-gold doll the familiar system draws,
// now shared with cinematic casts. Head, dress, limbs, gold ribbon, dark eyes
// and an optional weapon: 'lance', 'sword', 'shield' or 'cannon'.
// (x, y) is the hem, in screen pixels; the doll is about 44 pixels tall.
export function drawPuppet(g, x, y, opt) {
  const o = opt || NO_PUPPET_OPT;
  const dir = o.dir || 1;
  const scale = o.scale || 1;
  const glow = o.glow || 0;
  const white = glow > 0.55;
  const flash = !!o.flash;
  const edge = white ? '#dfe8ff' : o.edge || '#0b1226';
  const body = white || flash ? '#ffffff' : o.body || '#4f8fe8';
  const shade = white || flash ? '#ffffff' : o.shade || '#1f4185';
  const face = white || flash ? '#ffffff' : o.face || '#f5eeea';
  const accent = o.accent || '#ffd25e';
  const reach = o.armReach || 0;

  g.save();
  g.translate(Math.round(x), Math.round(y + (o.bob || 0)));
  if (scale !== 1) g.scale(scale, scale);
  // A white halo while the doll charges up for its finale.
  if (glow > 0) {
    g.globalAlpha = 0.2 * glow;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(0, -21, 24 + 7 * glow, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
  }
  g.scale(dir, 1);
  g.translate(reach * 6, 0);

  // Dress: narrow shoulders, wide hem, a gold seam and hem.
  g.fillStyle = edge;
  g.beginPath();
  g.moveTo(-7, -22);
  g.lineTo(7, -22);
  g.lineTo(12, -2);
  g.lineTo(-12, -2);
  g.closePath();
  g.fill();
  g.fillStyle = body;
  g.beginPath();
  g.moveTo(-5, -21);
  g.lineTo(5, -21);
  g.lineTo(9, -4);
  g.lineTo(-9, -4);
  g.closePath();
  g.fill();
  g.fillStyle = accent;
  g.fillRect(-10, -5, 20, 2);
  g.fillRect(-6, -17, 12, 2);
  // Legs under the hem.
  g.fillStyle = edge;
  g.fillRect(-5, -3, 3, 4);
  g.fillRect(2, -3, 3, 4);
  // Arms: the front arm reaches forward on a strike.
  g.fillStyle = shade;
  g.fillRect(-8, -19, 3, 10);
  g.fillRect(5 + Math.round(reach * 6), -20, 3, 9);
  // Head, ribbon and two dark eyes.
  g.fillStyle = edge;
  g.fillRect(-8, -37, 17, 17);
  g.fillStyle = face;
  g.fillRect(-6, -36, 13, 14);
  g.fillStyle = edge;
  g.fillRect(-3, -31, 2, 2);
  g.fillRect(2, -31, 2, 2);
  g.fillStyle = accent;
  g.fillRect(-9, -38, 19, 3);
  g.fillRect(-7, -42, 4, 5);
  g.fillRect(3, -41, 4, 4);
  g.fillRect(-5, -21, 10, 1);

  // Eyes glint just before a doll strikes.
  const glint = o.glint || 0;
  if (glint > 0) {
    g.globalAlpha = Math.min(1, 0.35 + 0.65 * glint);
    g.fillStyle = '#ffffff';
    g.fillRect(2, -31, 2, 2);
    if (glint > 0.72) {
      g.fillRect(1, -32, 4, 1);
      g.fillRect(1, -29, 4, 1);
    }
    g.globalAlpha = 1;
  }

  // Weapons in the doll's front hand.
  const w = o.weapon;
  if (w === 'lance') {
    g.fillStyle = accent;
    g.fillRect(6, -28, 34, 2);
    g.fillStyle = '#e8f1ff';
    g.beginPath();
    g.moveTo(40, -31);
    g.lineTo(51, -27);
    g.lineTo(40, -23);
    g.closePath();
    g.fill();
    g.fillStyle = shade;
    g.fillRect(34, -26, 5, 4);
  } else if (w === 'sword') {
    g.save();
    g.translate(7, -20);
    g.rotate(-0.95);
    g.fillStyle = '#e8f1ff';
    g.fillRect(0, -2, 19, 3);
    g.fillStyle = '#ffffff';
    g.fillRect(0, -2, 19, 1);
    g.fillStyle = accent;
    g.fillRect(-1, -5, 3, 9);
    g.fillStyle = edge;
    g.fillRect(-6, -1, 5, 2);
    g.restore();
  } else if (w === 'shield') {
    g.fillStyle = edge;
    g.fillRect(4, -31, 11, 18);
    g.fillStyle = body;
    g.fillRect(6, -29, 9, 14);
    g.fillStyle = accent;
    g.fillRect(6, -23, 9, 2);
    g.fillRect(9, -24, 3, 4);
  } else if (w === 'cannon') {
    g.fillStyle = edge;
    g.fillRect(8, -31, 15, 6);
    g.fillStyle = shade;
    g.fillRect(8, -31, 15, 2);
    g.fillStyle = accent;
    g.fillRect(22, -33, 3, 10);
    g.fillRect(11, -30, 2, 5);
    g.fillRect(9, -14, 6, 2);
  }
  g.restore();
}

// ---------------------------------------------------------------- ink + dragon
// Ink-brush stance silhouettes and the rainbow dragon. Exported so the debug
// gallery and the shot-timeline cinematic can reuse the same procedural art.

function brushStroke(g, pts, w) {
  g.save();
  g.strokeStyle = g.fillStyle;
  g.lineWidth = w;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  for (let i = 0; i < pts.length; i += 2) {
    if (i === 0) g.moveTo(pts[i], pts[i + 1]);
    else g.lineTo(pts[i], pts[i + 1]);
  }
  g.stroke();
  g.restore();
}

// x, feetY are screen-space coordinates of the feet; dir mirrors the stamp.
export function drawInkStampShape(g, x, feetY, kind, scale, dir, alpha, color, glow) {
  if (!(alpha > 0)) return;
  g.save();
  g.translate(Math.round(x), Math.round(feetY));
  g.scale((dir || 1) * scale, scale);
  g.globalAlpha = alpha;
  const c = color || '#1a1420';
  if (glow) {
    g.shadowColor = glow;
    g.shadowBlur = 16;
  }
  g.fillStyle = c;
  if (kind === 'tiger') {
    // A leaping tiger: stretched body, reaching paws, arched tail.
    brushStroke(g, [-34, -40, -54, -58, -66, -50, -52, -72, -38, -78], 6);
    g.beginPath();
    g.moveTo(-38, -38);
    g.quadraticCurveTo(-20, -64, 14, -70);
    g.quadraticCurveTo(36, -76, 46, -62);
    g.quadraticCurveTo(30, -44, 4, -40);
    g.quadraticCurveTo(-18, -34, -38, -38);
    g.closePath();
    g.fill();
    // Head with ears and jaw.
    g.beginPath();
    g.moveTo(32, -78);
    g.lineTo(44, -92);
    g.lineTo(48, -78);
    g.lineTo(64, -78);
    g.lineTo(68, -64);
    g.lineTo(54, -54);
    g.lineTo(38, -58);
    g.closePath();
    g.fill();
    // Front and back legs extended in the leap.
    brushStroke(g, [24, -48, 46, -34, 62, -30], 7);
    brushStroke(g, [10, -46, 24, -24, 38, -18], 6);
    brushStroke(g, [-24, -42, -52, -28, -70, -22], 7);
    brushStroke(g, [-12, -40, -28, -18, -44, -8], 6);
    // Brush dry-edge streaks and a cut stripe.
    g.globalAlpha = alpha * 0.45;
    brushStroke(g, [-20, -58, 12, -64, 34, -60], 2);
    brushStroke(g, [12, -76, 26, -88, 40, -86], 3);
    g.globalAlpha = alpha * 0.75;
    g.fillRect(-4, -70, 5, 12);
    g.fillRect(10, -72, 4, 12);
    g.fillRect(22, -70, 4, 10);
  } else {
    // A crane taking off: spread wings, long neck/beak and trailing legs.
    g.beginPath();
    g.moveTo(-6, -46);
    g.quadraticCurveTo(8, -58, 22, -54);
    g.quadraticCurveTo(12, -40, -4, -38);
    g.closePath();
    g.fill();
    // Left wing: high sweep with feather tips.
    g.beginPath();
    g.moveTo(-2, -48);
    g.quadraticCurveTo(-32, -92, -78, -86);
    g.quadraticCurveTo(-58, -72, -44, -66);
    g.quadraticCurveTo(-62, -62, -70, -50);
    g.quadraticCurveTo(-42, -58, -22, -54);
    g.lineTo(-4, -42);
    g.closePath();
    g.fill();
    // Right wing: raised and slightly higher.
    g.beginPath();
    g.moveTo(2, -50);
    g.quadraticCurveTo(28, -98, 76, -98);
    g.quadraticCurveTo(56, -82, 46, -74);
    g.quadraticCurveTo(64, -74, 78, -64);
    g.quadraticCurveTo(48, -66, 28, -58);
    g.lineTo(4, -42);
    g.closePath();
    g.fill();
    // Neck and head, curving forward.
    brushStroke(g, [12, -50, 26, -68, 38, -80, 48, -82], 4.5);
    g.beginPath();
    g.moveTo(44, -86);
    g.lineTo(64, -80);
    g.lineTo(46, -76);
    g.closePath();
    g.fill();
    // Tail feathers and thin trailing legs.
    brushStroke(g, [-4, -42, -16, -34, -25, -24], 4);
    brushStroke(g, [-2, -38, -8, -16, -12, -2], 2);
    brushStroke(g, [4, -38, 10, -16, 6, -2], 2);
    // Feather flecks.
    g.globalAlpha = alpha * 0.45;
    brushStroke(g, [-18, -74, -44, -76, -62, -72], 2);
    brushStroke(g, [22, -84, 46, -86, 64, -84], 2);
  }
  g.restore();
}

function dragonGradient(g, x0, y0, x1, y1) {
  const grd = g.createLinearGradient(x0, y0, x1, y1);
  for (let i = 0; i < RAINBOW.length; i++) grd.addColorStop(i / (RAINBOW.length - 1), RAINBOW[i]);
  return grd;
}

// A long sine-wave dragon with a gradient body and a horned head. World coords:
// x is stage x, y is height above the floor. mode 'spiral' rises from (x, y);
// mode 'sweep' has its head at (x, y) with the body trailing behind `dir`.
export function drawRainbowDragon(g, o) {
  const alpha = o.alpha === undefined ? 1 : o.alpha;
  if (!(alpha > 0)) return;
  const len = o.len || 112;
  const amp = o.amp || 17;
  const scale = o.scale || 1;
  const t = o.t || 0;
  const dir = o.dir || 1;
  const width = o.width || 8;
  const N = 40;
  const pts = [];
  for (let i = 0; i <= N; i++) {
    const k = i / N;
    if (o.mode === 'sweep') {
      const px = o.x - dir * (1 - k) * len;
      const py = o.y + Math.sin(k * Math.PI * 3.2 + t * 0.22) * amp * (0.15 + 0.85 * k);
      pts.push([px, GROUND_LINE - py, 0.3 + 0.7 * k]);
    } else {
      const px = o.x + Math.sin(k * Math.PI * 4.2 + t * 0.16) * amp * (0.35 + 0.65 * k);
      const py = o.y + k * len;
      pts.push([px, GROUND_LINE - py, 0.3 + 0.7 * k]);
    }
  }
  const hx = pts[N][0];
  const hy = pts[N][1];
  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';

  // Dorsal fins run along the back, behind the body core.
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = alpha * 0.9;
  for (let i = 2; i < N - 2; i += 2) {
    const p = pts[i];
    const q = pts[i + 1];
    const dx = q[0] - p[0];
    const dy = q[1] - p[1];
    const dl = Math.hypot(dx, dy) || 1;
    const nx = -dy / dl;
    const ny = dx / dl;
    const side = ny > 0 ? -1 : 1;
    const fl = (5 + 3 * ((i + Math.floor(t * 0.2)) % 2)) * scale * p[2];
    g.fillStyle = RAINBOW[(i + 3) % RAINBOW.length];
    g.beginPath();
    g.moveTo(p[0], p[1]);
    g.lineTo(p[0] + nx * side * fl * 0.7 - dx * 0.25, p[1] + ny * side * fl * 0.7 - dy * 0.25);
    g.lineTo(q[0], q[1]);
    g.closePath();
    g.fill();
  }

  // Additive outer glow, gradient core, bright spine highlight.
  const passes = [
    { mul: 2.2, a: 0.26, c: null, comp: 'lighter' },
    { mul: 1.0, a: 1.0, c: 'grad', comp: 'source-over' },
    { mul: 0.32, a: 0.72, c: '#fffbe8', comp: 'source-over' },
  ];
  for (const pass of passes) {
    g.globalCompositeOperation = pass.comp;
    g.globalAlpha = alpha * pass.a;
    if (pass.c === 'grad') {
      g.strokeStyle = dragonGradient(g, pts[0][0], pts[0][1], pts[N][0], pts[N][1]);
    } else if (pass.c) {
      g.strokeStyle = pass.c;
    } else {
      g.strokeStyle = RAINBOW[N % RAINBOW.length];
    }
    for (let i = 1; i <= N; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      g.lineWidth = Math.max(0.6, width * scale * b[2] * pass.mul);
      g.beginPath();
      g.moveTo(a[0], a[1]);
      g.lineTo(b[0], b[1]);
      g.stroke();
    }
  }
  // Scales along the flank.
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = alpha * 0.6;
  for (let i = 4; i < N - 1; i += 3) {
    const p = pts[i];
    g.fillStyle = i % 2 ? 'rgba(255,255,255,0.8)' : 'rgba(30,20,70,0.4)';
    g.beginPath();
    g.arc(p[0], p[1] - width * scale * p[2] * 0.1, Math.max(0.8, 1.5 * scale * p[2]), 0, Math.PI * 2);
    g.fill();
  }
  // Tail tuft: a fan of rainbow strands at the far end.
  const tail = pts[0];
  const tn = pts[2];
  const tdx = tail[0] - tn[0];
  const tdy = tail[1] - tn[1];
  const tl = Math.hypot(tdx, tdy) || 1;
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 5; i++) {
    const a = (i - 2) * 0.28;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const ux = (tdx / tl) * ca - (tdy / tl) * sa;
    const uy = (tdx / tl) * sa + (tdy / tl) * ca;
    g.globalAlpha = alpha * 0.8;
    g.strokeStyle = RAINBOW[(i + 1) % RAINBOW.length];
    g.lineWidth = 2.4 * scale;
    g.beginPath();
    g.moveTo(tail[0], tail[1]);
    g.lineTo(tail[0] + ux * 18 * scale, tail[1] + uy * 18 * scale);
    g.stroke();
  }

  // Head: flowing mane, antlers, snout with jaw and teeth, whiskers and eye.
  g.globalCompositeOperation = 'source-over';
  const r = 7.5 * scale;
  g.save();
  g.translate(hx, hy);
  if (o.mode === 'sweep') {
    const heading = Math.atan2(hy - pts[N - 1][1], hx - pts[N - 1][0]);
    g.rotate(heading);
    if (heading > Math.PI / 2 || heading < -Math.PI / 2) g.scale(1, -1);
  } else {
    g.scale(dir >= 0 ? 1 : -1, 1);
  }
  // Flowing mane behind the head.
  for (let i = 0; i < 5; i++) {
    const ma = (i - 2) * 0.34;
    g.globalAlpha = alpha * 0.92;
    g.fillStyle = RAINBOW[(i + 2) % RAINBOW.length];
    g.beginPath();
    g.moveTo(-r * 0.2, -r * 0.4);
    g.quadraticCurveTo(-r * 1.5, Math.sin(ma) * r * 1.4 - r * 0.2, -r * 2.4, Math.sin(ma) * r * 2.2 + Math.cos(t * 0.3 + i) * r * 0.2);
    g.quadraticCurveTo(-r * 1.0, Math.sin(ma) * r * 0.9, -r * 0.2, r * 0.3);
    g.closePath();
    g.fill();
  }
  g.globalAlpha = alpha;
  // Antlers.
  g.strokeStyle = '#ffe27a';
  g.lineWidth = 1.7 * scale;
  g.lineCap = 'round';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(r * 0.05, -r * 0.6 * s);
    g.quadraticCurveTo(-r * 0.5, -r * 1.7 * s, -r * 1.25, -r * 2.2 * s);
    g.moveTo(-r * 0.45, -r * 1.35 * s);
    g.lineTo(-r * 0.05, -r * 1.95 * s);
    g.stroke();
  }
  // Snout.
  g.fillStyle = dragonGradient(g, -r * 0.6, -r, r * 2.7, r);
  g.beginPath();
  g.moveTo(-r * 0.6, -r * 0.8);
  g.quadraticCurveTo(r * 0.6, -r * 1.05, r * 1.7, -r * 0.55);
  g.quadraticCurveTo(r * 2.6, -r * 0.35, r * 2.7, 0.05 * r);
  g.quadraticCurveTo(r * 2.2, r * 0.35, r * 1.3, r * 0.3);
  g.lineTo(-r * 0.55, r * 0.5);
  g.closePath();
  g.fill();
  // Lower jaw with an open mouth.
  g.fillStyle = '#fff6df';
  g.beginPath();
  g.moveTo(r * 0.25, r * 0.35);
  g.quadraticCurveTo(r * 1.2, r * 0.55, r * 2.2, r * 0.35);
  g.quadraticCurveTo(r * 1.6, r * 1.15, r * 0.45, r * 0.95);
  g.closePath();
  g.fill();
  g.fillStyle = '#3a1430';
  g.beginPath();
  g.ellipse(r * 0.9, r * 0.62, r * 0.62, r * 0.2, 0.05, 0, Math.PI * 2);
  g.fill();
  // Teeth.
  g.fillStyle = '#fff7e0';
  for (let i = 0; i < 3; i++) {
    const tx = r * (0.75 + i * 0.4);
    g.beginPath();
    g.moveTo(tx, r * 0.41);
    g.lineTo(tx + r * 0.1, r * 0.78);
    g.lineTo(tx + r * 0.2, r * 0.42);
    g.closePath();
    g.fill();
  }
  // Nostril, eye and brow.
  g.fillStyle = '#3a1430';
  g.beginPath();
  g.arc(r * 2.3, -r * 0.2, r * 0.12, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.ellipse(r * 0.72, -r * 0.38, r * 0.36, r * 0.3, -0.15, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#1b1230';
  g.beginPath();
  g.ellipse(r * 0.82, -r * 0.38, r * 0.17, r * 0.24, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(r * 0.77, -r * 0.46, r * 0.06, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#ffe27a';
  g.lineWidth = 1.4 * scale;
  g.beginPath();
  g.moveTo(r * 0.3, -r * 0.82);
  g.quadraticCurveTo(r * 0.85, -r * 0.95, r * 1.15, -r * 0.62);
  g.stroke();
  // Whiskers.
  g.strokeStyle = '#ffffff';
  g.lineWidth = 1.1 * scale;
  g.beginPath();
  g.moveTo(r * 2.1, -r * 0.1);
  g.quadraticCurveTo(r * 3.2, -r * 0.5, r * 3.8, r * 0.25);
  g.moveTo(r * 1.9, r * 0.05);
  g.quadraticCurveTo(r * 2.9, r * 0.9, r * 3.4, r * 1.7);
  g.moveTo(r * 1.5, -r * 0.85);
  g.quadraticCurveTo(r * 1.9, -r * 1.7, r * 2.7, -r * 2.1);
  g.stroke();
  g.restore();
  g.restore();
}

export class VFX {
  constructor() {
    this.particles = [];
    this.sparks = [];
    this.texts = [];
    this.rings = [];
    this.after = [];
    this.arcs = [];
    this.slashes = [];
    // Vampire kit: a scatter of bats that flap and drift away, and the gates
    // of hell that open behind a connected spear.
    this.batSwarm = [];
    this.gateFx = [];
    // Live chain segments: a whip that links two points for a few frames.
    this.chains = [];
    // Whip sweeps: the chain swings around her body, three times.
    this.whips = [];
    // Ice kit: shards, ribbons, a hammer, falling rain and weather snow.
    this.ice = [];
    this.ribbons = [];
    this.hammers = [];
    this.rain = [];
    this.snow = [];
    // Meiling kit: ink stamps, qi ribbons, block ripples, armor rings, floor
    // cracks, catch whiffs and live rainbow dragons. All generic visual state.
    this.inkStamps = [];
    this.qiRibbons = [];
    this.ripples = [];
    this.faintRings = [];
    this.metalRings = [];
    this.cracks = [];
    this.dragons = [];
    // Drive kit: layered paint splashes and speed ribbons for Rush, Impact,
    // Reversal, Burst and Burnout. Every item is deterministic and pooled.
    this.paint = [];
    this.rushes = [];
    // Cartoon kit: comic lettering, fighting-cloud puffs, sake drops, ground
    // ripple rings and paper-lantern wisps. Visual only, driven by pack data.
    this.comics = [];
    this.clouds = [];
    this.sakeDrops = [];
    this.groundRings = [];
    this.wisps = [];
    this.weather = 0;
    this.weatherColor = '#ffffff';
    this.flash = 0;
    this.flashColor = '#ffffff';
    this.time = 0;
    // Photosensitivity: when on, full-screen flashes are dimmer and rate limited.
    this.reduceFlash = false;
    this.flashCooldown = 0;
    // Pooled dynamic lights: fixed count, no objects made per spawn. Nearby
    // lights merge inside addLight.
    this.lightPool = [];
    for (let i = 0; i < 32; i++) {
      this.lightPool.push({ on: false, x: 0, y: 0, r: 20, color: '#ffffff', i: 1, life: 0, max: 1 });
    }
    // Pooled cherry petals and ghost wisps. A pack's vfxProfile drives the
    // colours and counts; the pool keeps the cost flat on every quality level.
    this.petals = [];
    for (let i = 0; i < 320; i++) {
      this.petals.push({
        on: false, x: 0, y: 0, vx: 0, vy: 0, g: 0.012, drag: 0.985,
        age: 0, life: 0, max: 1, size: 3, color: '#ffd6e7', rot: 0, rotV: 0,
        phase: 0, drift: 0.25, flip: 0, flipV: 0.12, glow: false, shape: 0,
      });
    }
    this.petalCap = 250;
    this.petalCursor = 0;
    this.petalActive = 0;
    // Ejected shell casings: a small fixed pool, capped and dropped on Low.
    this.shells = [];
    this.shellCap = 12;
    this.shellsEnabled = true;
    // Farm kit: pooled droplets, hay flecks, glints and live lasso ropes. They
    // are fixed-size pools like petals, so a busy round makes no garbage.
    this.farmBits = [];
    for (let i = 0; i < 180; i++) {
      this.farmBits.push({ on: false, x: 0, y: 0, vx: 0, vy: 0, g: 0.12, age: 0, life: 0, size: 2, color: '#ffffff', kind: 0, rot: 0, rotV: 0 });
    }
    this.farmCursor = 0;
    this.farmActive = 0;
    this.ropes = [];
    this.glints = [];
  }

  // One pooled farm bit: kind 0 is a juice droplet, 1 a hay fleck, 2 a glint
  // spark. Returns false when the pool is full.
  spawnFarmBit(x, y, vx, vy, life, size, color, kind, g = 0.12, rotV = 0) {
    const pool = this.farmBits;
    for (let n = 0; n < pool.length; n++) {
      const i = (this.farmCursor + n) % pool.length;
      const b = pool[i];
      if (b.on) continue;
      b.on = true;
      b.x = x; b.y = y; b.vx = vx; b.vy = vy; b.g = g;
      b.age = 0; b.life = life; b.size = size; b.color = color; b.kind = kind;
      b.rot = (i * 1.7) % 6.28; b.rotV = rotV;
      this.farmCursor = (i + 1) % pool.length;
      return true;
    }
    return false;
  }

  // Juice droplets in the pack's apple colours, with a quick ring and a glow.
  juiceSplash(x, y, dir = 1, colors = null) {
    const cols = colors && colors.length ? colors : ['#e02b2b', '#7bc043', '#ffd34d'];
    const n = 14;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const a = -0.5 + t * 2.2;
      const sp = 1.6 + ((i * 7) % 5) * 0.5;
      const vx = Math.cos(a) * sp * dir + ((i * 13) % 5 - 2) * 0.22;
      const vy = Math.abs(Math.sin(a)) * sp + 1 + ((i * 5) % 4) * 0.3;
      this.spawnFarmBit(x + (t - 0.5) * 8, y + ((i * 3) % 5), vx, vy, 16 + (i % 5) * 4, i % 4 === 0 ? 3 : 2, cols[i % cols.length], 0, 0.16, (i % 2 ? 1 : -1) * 0.2);
    }
    this.ring(x, y, cols[0], 22);
    this.addLight(x, y, 32, cols[cols.length - 1], 0.55, 8);
  }

  // Hay and straw flecks kicked up by a heavy swing, with a soft dust puff.
  hayKick(x, y, dir = 1, colors = null, count = 9) {
    const cols = colors && colors.length ? colors : ['#f2d27a', '#e8c06a', '#c9a24a'];
    const n = Math.max(1, count | 0);
    for (let i = 0; i < n; i++) {
      const a = -0.4 + (i / Math.max(1, n - 1)) * 1.9;
      const sp = 1.2 + ((i * 5) % 4) * 0.55;
      const vx = Math.cos(a) * sp * dir + ((i * 11) % 3 - 1) * 0.3;
      const vy = Math.sin(a) * sp * 0.9 + 0.7;
      this.spawnFarmBit(x, y + ((i * 7) % 6), vx, vy, 16 + (i % 5) * 4, 3 + (i % 3), cols[i % cols.length], 1, 0.09, dir * (0.1 + (i % 4) * 0.05));
    }
    this.dust(Math.max(0, x - dir * 6), Math.max(0, y - 22), dir, Math.max(3, Math.round(n * 0.5)), cols[1]);
  }

  // A warm four-point glint and halo, used for the hat-tip dodge.
  hatGlint(x, y, color = '#fff3c4', dir = 1) {
    this.glints.push({ x, y, color: color || '#fff3c4', dir, age: 0, dur: 20 });
    if (this.glints.length > 14) this.glints.shift();
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      this.spawnFarmBit(x, y, Math.cos(a) * 1.5, Math.sin(a) * 1.2 + 0.4, 14 + i * 2, 2, color || '#fff3c4', 2, 0.04);
    }
    this.ring(x, y, color || '#fff3c4', 20);
    this.addLight(x, y, 42, color || '#fff3c4', 0.85, 10);
  }

  // A taut lasso rope from the attacker to the dragged foe. The rope reads
  // live positions every frame, so it stays attached while the foe travels.
  // Both objects only need x, y (feet) and the attacker a facing.
  lassoPull(attacker, defender, frames = 10) {
    if (!attacker || !defender) return null;
    const farm = (attacker.char && attacker.char.vfxProfile && attacker.char.vfxProfile.farm) || {};
    const hold = Math.max(1, frames | 0);
    const rope = { att: attacker, def: defender, ax: attacker.x + (attacker.facing || 1) * 26, ay: (attacker.y || 0) + 34, age: 0, hold, dur: hold + 6, color: farm.rope || '#e8c06a' };
    this.ropes.push(rope);
    if (this.ropes.length > 8) this.ropes.shift();
    return rope;
  }

  // Quality follows the lighting setting. Off means no petals at all.
  setQuality(level) {
    this.petalCap = level === 'off' ? 0 : level === 'low' ? 90 : level === 'ultra' ? 320 : 250;
    this.shellsEnabled = level !== 'off' && level !== 'low';
    if (!this.shellsEnabled) this.shells.length = 0;
  }

  update() {
    this.time++;
    if (this.flash > 0) this.flash -= 0.16;
    if (this.flashCooldown > 0) this.flashCooldown--;
    for (let i = 0; i < this.lightPool.length; i++) {
      const l = this.lightPool[i];
      if (!l.on) continue;
      l.life--;
      if (l.life <= 0) l.on = false;
    }
    for (const p of this.particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy -= p.g;
      p.vx *= 0.97;
      p.life--;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const s of this.sparks) s.age++;
    this.sparks = this.sparks.filter((s) => s.age < s.dur);
    for (const r of this.rings) {
      r.age++;
      r.r += r.speed;
    }
    this.rings = this.rings.filter((r) => r.age < r.dur);
    for (const s of this.shells) {
      s.x += s.vx;
      s.y += s.vy;
      s.vy -= s.g;
      s.rot += s.spin;
      if (s.y <= 0 && s.vy < 0) {
        s.y = 0;
        if (s.bounces > 0) {
          s.bounces--;
          s.vy = Math.abs(s.vy) * 0.42;
          s.vx *= 0.55;
        } else {
          s.vy = 0;
          s.vx *= 0.7;
        }
      }
      s.age++;
      s.life--;
    }
    if (this.shells.length) this.shells = this.shells.filter((s) => s.life > 0);
    for (const t of this.texts) {
      t.age++;
      t.y += t.vy;
      t.vy *= 0.92;
    }
    this.texts = this.texts.filter((t) => t.age < t.dur);
    for (const c of this.comics) c.age++;
    this.comics = this.comics.filter((c) => c.age < c.dur);
    for (const c of this.clouds) c.age++;
    this.clouds = this.clouds.filter((c) => c.age < c.dur);
    for (const d of this.sakeDrops) {
      d.x += d.vx;
      d.y += d.vy;
      d.vy -= d.g;
      d.vx *= 0.985;
      d.age++;
    }
    this.sakeDrops = this.sakeDrops.filter((d) => d.age < d.dur);
    for (const r of this.groundRings) r.age++;
    this.groundRings = this.groundRings.filter((r) => r.age < r.dur);
    for (const w of this.wisps) w.t++;
    this.wisps = this.wisps.filter((w) => w.t < w.dur);
    for (const a of this.after) a.a -= a.fade;
    this.after = this.after.filter((a) => a.a > 0.05);
    for (const a of this.arcs) a.age++;
    this.arcs = this.arcs.filter((a) => a.age < a.dur);
    for (const s of this.slashes) s.age++;
    this.slashes = this.slashes.filter((s) => s.age < s.dur);
    for (const s of this.inkStamps) s.age++;
    this.inkStamps = this.inkStamps.filter((s) => s.age < s.dur);
    for (const q of this.qiRibbons) q.age++;
    this.qiRibbons = this.qiRibbons.filter((q) => q.age < q.dur);
    for (const r of this.ripples) r.age++;
    this.ripples = this.ripples.filter((r) => r.age < r.dur);
    for (const r of this.faintRings) r.age++;
    this.faintRings = this.faintRings.filter((r) => r.age < r.dur);
    for (const r of this.metalRings) r.age++;
    this.metalRings = this.metalRings.filter((r) => r.age < r.dur);
    for (const d of this.dragons) d.age++;
    this.dragons = this.dragons.filter((d) => d.age < d.dur);
    for (const p of this.paint) p.age++;
    this.paint = this.paint.filter((p) => p.age < p.dur);
    for (const r of this.rushes) r.age++;
    this.rushes = this.rushes.filter((r) => r.age < r.dur);
    // Farm kit: pooled droplets, hay flecks, glints and live lasso ropes.
    let farmLive = 0;
    for (let i = 0; i < this.farmBits.length; i++) {
      const b = this.farmBits[i];
      if (!b.on) continue;
      b.age++;
      b.x += b.vx;
      b.y += b.vy;
      b.vy -= b.g;
      b.vx *= 0.97;
      b.rot += b.rotV;
      if (b.age >= b.life || b.y < -8) b.on = false;
      else farmLive++;
    }
    this.farmActive = farmLive;
    for (const r of this.glints) r.age++;
    this.glints = this.glints.filter((g) => g.age < g.dur);
    for (const r of this.ropes) r.age++;
    this.ropes = this.ropes.filter((r) => r.age < r.dur);

    for (const b of this.batSwarm) {
      b.age++;
      // A bat drifts on a slow wave, so a swarm never looks like a spray of dots.
      b.x += b.vx + Math.sin(b.age * 0.6 + b.phase) * 0.35 * b.dir;
      b.y += b.vy;
      b.vy -= b.g;
      b.vx *= 0.985;
    }
    this.batSwarm = this.batSwarm.filter((b) => b.age < b.life);
    for (const ch of this.chains) ch.age++;
    this.chains = this.chains.filter((ch) => ch.age < ch.life);
    for (const w of this.whips) w.age++;
    this.whips = this.whips.filter((w) => w.age < w.life);

    // A gate opens on frame 6, so the swarm arrives just after the iron moves.
    for (const gate of this.gateFx) {
      gate.age++;
      if (gate.age === 6) {
        this.bats(gate.x, gate.y + 30, 10, { color: gate.color, dir: gate.dir, spread: 30, speed: 2.2, life: 40 });
      }
    }
    this.gateFx = this.gateFx.filter((gate) => gate.age < gate.life);

    for (const sh of this.ice) {
      sh.x += sh.vx;
      sh.y += sh.vy;
      sh.vy -= sh.g;
      sh.rot += sh.spin;
      sh.life--;
    }
    this.ice = this.ice.filter((s) => s.life > 0);
    for (const r of this.ribbons) r.age++;
    this.ribbons = this.ribbons.filter((r) => r.age < r.dur);
    for (const h of this.hammers) h.age++;
    this.hammers = this.hammers.filter((h) => h.age < h.dur);
    for (const d of this.rain) {
      d.x += d.vx;
      d.y -= d.vy;
      d.life--;
      // A drop that reaches the floor splashes into three small chips.
      if (d.y <= 4 && d.delay <= 0) {
        d.life = 0;
        for (let i = 0; i < 3; i++) {
          this.ice.push({
            x: d.x + rand(-3, 3),
            y: 2,
            vx: rand(-1.4, 1.4),
            vy: rand(0.8, 2.2),
            g: 0.24,
            rot: rand(0, 3),
            spin: rand(-0.3, 0.3),
            life: Math.round(rand(8, 16)),
            size: rand(1.5, 2.6),
            color: d.color,
          });
        }
      }
    }
    this.rain = this.rain.filter((d) => d.life > 0 && d.y > -10);
    // Weather snow drifts across the whole screen, not one fighter.
    if (this.weather > 0) {
      this.weather--;
      const n = this.weather > 60 ? 3 : 1;
      for (let i = 0; i < n; i++) {
        this.snow.push({
          x: rand(0, 960),
          y: rand(240, 330),
          vx: rand(-0.35, 0.35),
          vy: rand(0.25, 0.75),
          ph: rand(0, Math.PI * 2),
          size: Math.random() < 0.3 ? 2 : 1,
          color: this.weatherColor,
        });
      }
    }
    for (const f of this.snow) {
      f.ph += 0.05;
      f.x += f.vx + Math.sin(f.ph) * 0.3;
      f.y -= f.vy;
    }
    this.snow = this.snow.filter((f) => f.y > -20 && f.x > -20 && f.x < 980);
    // Petals flutter with a sine drift and a small 3D flip.
    let live = 0;
    for (let i = 0; i < this.petals.length; i++) {
      const p = this.petals[i];
      if (!p.on) continue;
      p.age++;
      p.x += p.vx + Math.sin(p.age * 0.07 + p.phase) * p.drift;
      p.y += p.vy;
      p.vy -= p.g;
      p.vx *= p.drag;
      p.rot += p.rotV;
      p.flip = Math.sin(p.age * p.flipV + p.phase);
      p.life--;
      if (p.life <= 0 || p.y < -12) p.on = false;
      else live++;
    }
    this.petalActive = live;
  }

  // ---------------------------------------------------------------- petals

  // One pooled petal. `shape` 0 is a curved cherry petal, 1 a ghost wisp.
  spawnPetal(x, y, vx, vy, life, size, color, shape = 0, glow = false) {
    if (!this.petalCap) return;
    if (this.petalActive >= this.petalCap) return;
    const pool = this.petals;
    let slot = -1;
    for (let n = 0; n < pool.length; n++) {
      const i = (this.petalCursor + n) % pool.length;
      if (!pool[i].on) {
        slot = i;
        this.petalCursor = (i + 1) % pool.length;
        break;
      }
    }
    if (slot < 0) return;
    const p = pool[slot];
    p.on = true;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.g = shape === 1 ? 0.004 : 0.012;
    p.drag = shape === 1 ? 0.975 : 0.985;
    p.age = 0;
    p.life = life;
    p.max = life;
    p.size = size;
    p.color = color;
    p.rot = (x * 0.07 + y * 0.11) % 6.283;
    p.rotV = (shape === 1 ? 0.02 : 0.06) * (x % 2 ? 1 : -1);
    p.phase = (x + y) * 0.05;
    p.drift = shape === 1 ? 0.12 : 0.3;
    p.flip = 0;
    p.flipV = 0.1 + (size % 3) * 0.02;
    p.glow = glow;
    p.shape = shape;
    this.petalActive++;
  }

  petalBurst(x, y, count, colors, opts = null) {
    if (!this.petalCap) return;
    const n = Math.max(1, Math.round(count * Math.min(1, this.petalCap / 250)));
    const list = colors && colors.length ? colors : PETAL_FALLBACK;
    const up = opts && opts.up !== undefined ? opts.up : 1.2;
    const spread = opts && opts.spread !== undefined ? opts.spread : 2.2;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (x % 1) * 0.7;
      const sp = spread * (0.45 + ((i * 37) % 10) / 12);
      this.spawnPetal(
        x + Math.cos(a) * 3,
        y + Math.sin(a) * 3,
        Math.cos(a) * sp,
        Math.sin(a) * sp * 0.7 + up,
        34 + (i % 5) * 7,
        2 + (i % 3),
        list[i % list.length],
        0,
        i % 4 === 0
      );
    }
  }

  petalFan(x, y, dir, count, colors, opts = null) {
    if (!this.petalCap) return;
    const n = Math.max(1, Math.round(count * Math.min(1, this.petalCap / 250)));
    const list = colors && colors.length ? colors : PETAL_FALLBACK;
    const spread = opts && opts.spread !== undefined ? opts.spread : 0.7;
    for (let i = 0; i < n; i++) {
      const a = -spread / 2 + (i / Math.max(1, n - 1)) * spread;
      const sp = 1.4 + (i % 4) * 0.55;
      this.spawnPetal(
        x,
        y,
        dir * Math.cos(a) * sp,
        Math.sin(a) * sp + 0.7,
        30 + (i % 4) * 6,
        2 + (i % 3),
        list[i % list.length],
        0,
        i % 3 === 0
      );
    }
  }

  petalRing(x, y, count, colors, radius = 22) {
    if (!this.petalCap) return;
    const n = Math.max(1, Math.round(count * Math.min(1, this.petalCap / 250)));
    const list = colors && colors.length ? colors : PETAL_FALLBACK;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      this.spawnPetal(
        x + Math.cos(a) * radius,
        y + Math.sin(a) * radius * 0.55,
        Math.cos(a) * 0.5,
        Math.sin(a) * 0.35 + 0.5,
        42 + (i % 4) * 8,
        2 + (i % 2),
        list[i % list.length],
        0,
        i % 3 === 0
      );
    }
  }

  ghostWisp(x, y, dir, colors) {
    if (!this.petalCap) return;
    const list = colors && colors.length ? colors : GHOST_FALLBACK;
    this.spawnPetal(x - dir * 4, y + 2, -dir * 0.35, 0.35, 26, 3, list[0], 1, true);
    if (this.petalActive < this.petalCap - 1) {
      this.spawnPetal(x - dir * 9, y - 2, -dir * 0.2, 0.5, 22, 2, list[1] || list[0], 1, false);
    }
  }

  drawPetal(g, p) {
    const fade = Math.min(1, p.life / 12);
    const x = Math.round(p.x);
    const y = Math.round(GROUND_LINE - p.y);
    const s = p.size;
    g.save();
    g.translate(x, y);
    g.rotate(p.rot);
    if (p.shape === 1) {
      // A pale ghost flame: halo, outer teardrop, inner core and a white wick.
      if (typeof document !== 'undefined') {
        const tex = glowTex(p.color);
        if (tex) {
          g.globalCompositeOperation = 'lighter';
          g.globalAlpha = fade * 0.45;
          g.drawImage(tex, -s * 3, -s * 3.4, s * 6, s * 6.4);
          g.globalCompositeOperation = 'source-over';
        }
      }
      g.globalAlpha = fade * 0.85;
      g.fillStyle = p.color;
      g.beginPath();
      g.moveTo(0, -s * 2.1);
      g.quadraticCurveTo(s * 1.4, -s * 0.2, 0, s * 1.5);
      g.quadraticCurveTo(-s * 1.4, -s * 0.2, 0, -s * 2.1);
      g.fill();
      g.globalAlpha *= 0.75;
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.ellipse(0, s * 0.1, s * 0.5, s * 0.9, 0, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = fade * 0.9;
      g.fillRect(-1, -Math.round(s * 0.7), 2, Math.max(2, Math.round(s * 1.2)));
    } else {
      // A curved cherry petal with a soft halo, shaded half and vein.
      const flip = 0.45 + 0.55 * Math.abs(p.flip);
      if (p.glow && typeof document !== 'undefined') {
        const tex = glowTex(p.color);
        if (tex) {
          g.save();
          g.globalCompositeOperation = 'lighter';
          g.globalAlpha = fade * 0.35;
          g.drawImage(tex, -s * 3, -s * 3, s * 6, s * 6);
          g.restore();
        }
      }
      g.globalAlpha = fade * 0.94;
      g.scale(flip, 1);
      g.fillStyle = p.color;
      g.beginPath();
      g.moveTo(0, -s * 1.55);
      g.bezierCurveTo(s * 1.55, -s * 0.75, s * 1.15, s * 0.95, s * 0.2, s * 1.45);
      g.quadraticCurveTo(0, s * 1.05, -s * 0.2, s * 1.45);
      g.bezierCurveTo(-s * 1.2, s * 0.85, -s * 1.45, -s * 0.6, 0, -s * 1.55);
      g.fill();
      // Light half and darker crease.
      g.globalAlpha = fade * 0.4;
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.moveTo(0, -s * 1.35);
      g.bezierCurveTo(s * 1.05, -s * 0.6, s * 0.8, s * 0.55, s * 0.1, s * 1.1);
      g.quadraticCurveTo(s * 0.2, -s * 0.2, 0, -s * 1.35);
      g.fill();
      g.globalAlpha = fade * 0.5;
      g.strokeStyle = 'rgba(255,255,255,0.8)';
      g.lineWidth = 0.7;
      g.beginPath();
      g.moveTo(0, -s * 1.1);
      g.quadraticCurveTo(s * 0.35, 0, 0, s * 1.05);
      g.stroke();
    }
    g.restore();
  }

  // ---------------------------------------------------------------- lights

  // Add a light to the pool. A light near an active one merges into it (same
  // slot, bigger radius, longer life). A full pool replaces its weakest slot.
  addLight(x, y, r, color = '#ffffff', intensity = 1, life = 10) {
    // Reject bad values and keep the radius in a sane range, so one bad
    // argument can never turn a swing into a screen-wide flash.
    if (!Number.isFinite(x) || !Number.isFinite(y)) return -1;
    if (!Number.isFinite(r) || !(r > 0) || !(intensity > 0) || !(life > 0)) return -1;
    if (r > 220) r = 220;
    if (intensity > 1.2) intensity = 1.2;
    if (typeof color !== 'string') color = '#ffffff';
    const pool = this.lightPool;
    for (let i = 0; i < pool.length; i++) {
      const l = pool[i];
      if (!l.on) continue;
      const dx = l.x - x;
      const dy = l.y - y;
      if (dx * dx + dy * dy < 24 * 24) {
        if (intensity > l.i) l.color = color;
        if (r > l.r) l.r = r;
        if (intensity > l.i) l.i = intensity;
        if (life > l.max) l.max = life;
        if (life > l.life) l.life = life;
        l.x = (l.x + x) * 0.5;
        l.y = (l.y + y) * 0.5;
        return i;
      }
    }
    let slot = -1;
    let worst = 1e9;
    for (let i = 0; i < pool.length; i++) {
      const l = pool[i];
      if (!l.on) {
        slot = i;
        break;
      }
      const score = (l.life / l.max) * l.i;
      if (score < worst) {
        worst = score;
        slot = i;
      }
    }
    if (slot < 0) return -1;
    const l = pool[slot];
    l.on = true;
    l.x = x;
    l.y = y;
    l.r = r;
    l.color = color;
    l.i = intensity;
    l.life = life;
    l.max = life;
    return slot;
  }

  // ---------------------------------------------------------------- spawners

  hitSpark(x, y, dir, power = 1) {
    // Strength sets the colour: light is pale blue, heavy is gold. Pure white
    // stays rare, so hits read clearly without washing out the fighters.
    const color = power >= 1.4 ? '#ffc857' : power >= 0.95 ? '#ffe2a8' : '#d2ecff';
    this.addLight(x, y, power >= 1.4 ? 60 : 40, color, 0.65, 12);
    this.sparks.push({ x, y, dir, power, age: 0, dur: power > 1.2 ? 14 : 9, color });
    const n = Math.round(6 + power * 7);
    for (let i = 0; i < n; i++) {
      const a = rand(-1.1, 1.1) + (dir > 0 ? 0 : Math.PI);
      const sp = rand(1.6, 6) * power;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp + rand(0, 1.6),
        g: 0.18,
        life: Math.round(rand(9, 20)),
        size: Math.random() < 0.35 ? 2 : 1,
        color: Math.random() < 0.78 ? color : '#fff3da',
        glow: i % 4 === 0,
        star: i % 6 === 0,
      });
    }
    this.rings.push({ x, y, r: 2, speed: 2.6 * power, age: 0, dur: 11, color });
    this.rings.push({
      x,
      y,
      r: 1,
      speed: 1.5 * power,
      age: 0,
      dur: 8,
      color: power >= 1.4 ? '#ffe0a0' : '#d8ecff',
    });
  }

  damageText(x, y, dmg, color = '#ffffff') {
    this.texts.push({ x, y, str: String(dmg), dur: 26, color, age: 0, vy: 0.9 });
  }

  blockSpark(x, y, dir, power = 1) {
    this.addLight(x, y, 38, '#cfe3f2', 0.6, 8);
    this.sparks.push({ x, y, dir, power: power * 0.8, age: 0, dur: 7, guard: true });
    for (let i = 0; i < 8; i++) {
      const a = rand(0, Math.PI * 2);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * rand(1, 3.4),
        vy: Math.sin(a) * rand(1, 3),
        g: 0.1,
        life: Math.round(rand(6, 12)),
        size: 1,
        color: '#d9f6ff',
        glow: i % 2 === 0,
      });
    }
  }

  dust(x, y, dir, count = 8, color = '#e8eef2') {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: x + rand(-8, 8),
        y: y + rand(0, 5),
        vx: rand(-1.4, 1.4) + dir * rand(0.2, 1.6),
        vy: rand(0.2, 1.8),
        g: 0.02,
        life: Math.round(rand(10, 24)),
        size: Math.random() < 0.4 ? 2 : 1,
        color,
      });
    }
  }

  burst(x, y, count = 12, color = '#ffffff') {
    this.addLight(x, y, 24 + count * 1.7, color, 0.8, 12);
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2);
      const sp = rand(0.8, 4);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        g: 0.12,
        life: Math.round(rand(6, 16)),
        size: Math.random() < 0.25 ? 2 : 1,
        color,
        glow: i % 4 === 0,
        star: i % 6 === 0,
      });
    }
  }

  // A short rainbow streak. phase picks where in the spectrum it starts. Each
  // mote gets a halo, and some of them sparkle, so the streak has depth.
  rainbowTrail(x, y, phase = 0, count = 2, spread = 8) {
    for (let i = 0; i < count; i++) {
      const k = count > 1 ? i / (count - 1) : 0;
      const r = Math.random();
      this.particles.push({
        x: x + rand(-3, 3),
        y: y + rand(-spread, spread),
        vx: rand(-0.7, 0.7),
        vy: rand(-0.4, 0.9),
        g: 0,
        life: Math.round(rand(22, 44)),
        size: r < 0.2 ? 3 : r < 0.6 ? 2 : 1,
        color: rainbowAt(phase * 0.6 + k * 1.4),
        glow: true,
        star: r < 0.35,
      });
    }
  }

  // A swept rainbow band: six short arcs that trail a swing, then fade. A few
  // of these in a row read as one long rainbow slash.
  rainbowArc(x, y, radius = 24, dir = 1, phase = 0, alpha = 1) {
    this.arcs.push({ x, y, r: radius, dir, phase, alpha, age: 0, dur: 12 });
  }

  // Six rings, one per colour, that spread out together.
  rainbowRing(x, y, maxR = 40, phase = 0) {
    this.addLight(x, y, 30 + maxR, rainbowAt(phase), 0.6, 14);
    for (let i = 0; i < RAINBOW.length; i++) {
      this.rings.push({
        x,
        y,
        r: 2 + i * 1.5,
        speed: maxR / (16 + i * 2),
        age: 0,
        dur: 16 + i * 2,
        color: rainbowAt(phase + i * 0.9),
      });
    }
  }

  // A brushed tiger/crane silhouette stamped behind the fighter. y is world
  // height of the feet (normally 0). It fades over `dur` frames.
  inkStamp(x, y, kind, color, dir, dur = 42) {
    this.inkStamps.push({ x, y: y || 0, kind: kind || 'crane', color: color || '#1a1420', dir: dir || 1, age: 0, dur });
  }

  // Flowing qi ribbons around a point: a few open rainbow curves that curl and
  // fade. Used for qi auras, upgraded specials and the full-gauge shimmer.
  qiRibbonSwirl(x, y, phase = 0, radius = 18, count = 3, life = 18) {
    for (let i = 0; i < count; i++) {
      this.qiRibbons.push({
        x,
        y,
        radius: radius + (i % 3) * 4,
        phase: phase + i * 1.9,
        color: RAINBOW[i % RAINBOW.length],
        age: 0,
        dur: life + i * 3,
      });
    }
    this.addLight(x, y, radius * 2.2, rainbowAt(phase), 0.55, Math.max(8, Math.round(life * 0.7)));
  }

  // A green-white block ripple: nested expanding ellipses at the guard point.
  ripple(x, y, colors) {
    this.ripples.push({ x, y, colors: colors && colors.length ? colors : ['#6ee7a0', '#ffffff'], age: 0, dur: 24 });
  }

  // A faint ring that dissipates after a whiffed catch.
  faintRing(x, y, color, maxR = 42) {
    this.faintRings.push({ x, y, color: color || '#ffffff', age: 0, dur: 28, r: 8, maxR });
  }

  // A gold flash and metallic ring for absorb armor.
  metallicRing(x, y, color) {
    this.metalRings.push({ x, y, color: color || '#ffd25e', age: 0, dur: 26, r: 20 });
    this.addLight(x, y, 64, color || '#ffd25e', 0.9, 12);
  }

  // A persistent floor crack under a heavy hit. It stays for the rest of the
  // round until VFX.clear(); the oldest cracks drop once the list is full.
  crack(x) {
    const id = Math.round(x);
    if (this.cracks.some((c) => Math.abs(c.x - id) < 16)) return;
    this.cracks.push({ x: id, seed: this.cracks.length + 3 });
    if (this.cracks.length > 18) this.cracks.shift();
  }

  // A live rainbow dragon that spirals up with its owner, or sweeps with the
  // stored start point. `dur` fades it out.
  summonDragon(owner, opts = {}) {
    this.dragons.push({
      owner: owner || null,
      x: opts.x || 0,
      y: opts.y || 0,
      dir: opts.dir || (owner ? owner.facing : 1),
      mode: opts.mode || 'spiral',
      vivid: !!opts.vivid,
      len: opts.len || 112,
      amp: opts.amp || 17,
      scale: opts.scale || 1,
      width: opts.width || 8,
      age: 0,
      dur: opts.dur || 46,
    });
  }

  // A puff of star dust in the theme colour.
  starBurst(x, y, count = 6, color = '#ffd25e') {
    this.addLight(x, y, 30 + count * 2, color, 0.7, 10);
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2);
      const sp = rand(0.6, 3.2);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        g: 0.04,
        life: Math.round(rand(8, 18)),
        size: i % 3 === 0 ? 2 : 1,
        color: i % 2 ? color : '#ffffff',
        glow: true,
        star: i % 2 === 0,
      });
    }
  }

  // ---------------------------------------------------------------- ice kit

  // Angular shards that fly out and spin. The pack glow picks the colour.
  iceShard(x, y, dir, count = 6, color = '#bfefff', speed = 1) {
    this.addLight(x, y, 34 + count, color, 0.55, 8);
    for (let i = 0; i < count; i++) {
      const a = rand(-1.3, 1.3) + (dir > 0 ? 0 : Math.PI);
      const sp = rand(1.2, 4.2) * speed;
      this.ice.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp + rand(0.4, 2),
        g: 0.16,
        rot: rand(0, Math.PI * 2),
        spin: rand(-0.35, 0.35),
        life: Math.round(rand(14, 30)),
        size: rand(2, 4.5) * (Math.random() < 0.25 ? 1.5 : 1),
        color: Math.random() < 0.3 ? '#ffffff' : color,
      });
    }
  }

  // A hit made of ice: shards, a frost ring, a white flash and a cold spark.
  iceSplash(x, y, dir, power = 1, color = '#bfefff') {
    this.addLight(x, y, 56, color, 0.9, 12);
    this.iceShard(x, y, dir, Math.round(6 + power * 7), color, power);
    this.rings.push({ x, y, r: 3, speed: 2.4 * power, age: 0, dur: 12, color });
    this.rings.push({ x, y, r: 1, speed: 1.4 * power, age: 0, dur: 9, color: '#ffffff' });
    this.sparks.push({ x, y, dir, power: power * 0.9, age: 0, dur: 8, color: '#eaffff' });
    // A crystalline cross that flashes once.
    this.arcs.push({ x, y, r: 12 * power, dir, phase: 0, alpha: 0.8, age: 0, dur: 8, frost: true });
  }

  // A ribbon of ice that turns around the fighter. Used by the spin moves.
  spinRibbon(x, y, r = 30, dir = 1, color = '#9fe8ff', dur = 16, tilt = 1) {
    this.addLight(x, y, r * 1.6, color, 0.6, dur);
    this.ribbons.push({ x, y, r, dir, color, age: 0, dur, tilt });
  }

  // A big ice hammer: the head lands at (x, y), the haft runs back to the hands.
  iceHammer(x, y, dir, color = '#bfefff', dur = 22) {
    this.addLight(x, y, 84, color, 0.8, dur);
    this.hammers.push({ x, y, dir, color, age: 0, dur });
  }

  // Rain of ice: long thin streaks that fall over a zone and splash.
  iceRainZone(x, halfWidth = 90, dur = 60, color = '#bfefff') {
    this.addLight(x, 80, halfWidth * 1.4, color, 0.5, Math.min(40, dur));
    const n = Math.round(dur / 1.2);
    for (let i = 0; i < n; i++) {
      this.rain.push({
        x: x + rand(-halfWidth, halfWidth),
        y: rand(150, 300),
        vx: rand(-0.8, 0.8),
        vy: rand(7, 11),
        len: rand(12, 26),
        delay: Math.round(rand(0, dur)),
        life: 260,
        color: Math.random() < 0.25 ? '#ffffff' : color,
      });
    }
  }

  // Weather snow, for the calm after a freeze finish.
  snowfall(dur = 600, color = '#ffffff') {
    this.weather = Math.max(this.weather, dur);
    this.weatherColor = color;
  }

  // A claw of ice closing on the foe: three crystals and a cold ring.
  iceGrip(x, y, dir, color = '#bfefff') {
    this.arcs.push({ x, y, r: 16, dir, phase: 0, alpha: 1, age: 0, dur: 10, frost: true });
    for (let i = 0; i < 3; i++) {
      this.ice.push({
        x: x + dir * (6 + i * 4),
        y: y + i * 8 - 8,
        vx: dir * rand(0.4, 1.2),
        vy: rand(0.2, 0.9),
        g: 0.01,
        rot: rand(0, 3),
        spin: 0.1,
        life: 22,
        size: 5,
        color,
      });
    }
    this.rings.push({ x, y, r: 4, speed: 2, age: 0, dur: 12, color });
  }

  // A small twinkle on a frozen foe.
  frostSpark(x, y, color = '#dff6ff') {
    this.ice.push({
      x: x + rand(-18, 18),
      y: y + rand(10, 90),
      vx: rand(-0.15, 0.15),
      vy: rand(0.05, 0.3),
      g: 0,
      rot: rand(0, 1.5),
      spin: 0.05,
      life: Math.round(rand(20, 34)),
      size: rand(2, 3.4),
      color,
      twinkle: true,
    });
  }

  ring(x, y, color = '#ffffff', maxR = 30) {
    this.addLight(x, y, 24 + maxR * 0.5, color, 0.65, 12);
    this.rings.push({ x, y, r: 2, speed: maxR / 16, age: 0, dur: 16, color });
  }

  // ---- gunner effects: muzzle flash, shell casings, click, reload rings,
  // moon crescent, gaze flash and disorient waves. All procedural and driven
  // by the pack's vfxProfile through vfx-profile.js.
  muzzleFlash(x, y, dir = 1, o = {}) {
    const core = o.core || '#fff0f2';
    const glow = o.glow || '#ff2b45';
    const star = o.star || '#ffd6e7';
    const smoke = o.smoke || '#d9c7e8';
    const cy = GROUND_LINE - y;
    this.addLight(x, y, 46, glow, 0.9, 8);
    this.rings.push({ x, y, r: 2, speed: 2.2, age: 0, dur: 7, color: core });
    for (let i = 0; i < 7; i++) {
      const a = (i % 2 ? 0.4 : -0.4) + rand(-0.25, 0.25);
      const sp = rand(1.6, 3.4);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp * dir,
        vy: Math.sin(a) * sp,
        g: 0.06,
        life: Math.round(rand(5, 10)),
        size: i % 3 === 0 ? 2 : 1,
        color: i % 3 === 0 ? core : glow,
        glow: true,
        star: i === 0,
      });
    }
    // A small star at the tip and a puff of smoke. The cloud carries the same
    // puffs / bits fields as cloudPuff, so drawClouds can read it.
    this.slashes.push({ x: x + dir * 4, y, dir, size: 0.6, color: star, age: 0, dur: 5, streak: true });
    const puffs = [];
    for (let i = 0; i < 4; i++) {
      const a = 0.7 + i * 0.6;
      puffs.push({
        x: (Math.cos(a) * 9 - i * 3) * dir,
        y: Math.sin(a) * 5 - 2,
        r: 4.2 - i * 0.6,
        col: i % 2 ? smoke : '#ffffff',
      });
    }
    this.clouds.push({ x: x + dir * 8, y: y + 2, dir, age: 0, dur: 18, size: 0.34, puffs, bits: [], drift: 0.4, color: smoke });
    if (this.clouds.length > 10) this.clouds.shift();
  }

  shellEject(x, y, dir = 1, o = {}) {
    if (!this.shellsEnabled) return;
    if (this.shells.length >= this.shellCap) this.shells.shift();
    this.shells.push({
      x,
      y,
      vx: -dir * rand(1.1, 1.9) + dir * 0.4,
      vy: rand(2.4, 3.4),
      g: 0.24,
      rot: rand(0, Math.PI * 2),
      spin: rand(0.25, 0.5) * (Math.random() < 0.5 ? 1 : -1),
      age: 0,
      life: 46,
      bounces: 1,
      color: o.color || '#f2c14e',
    });
  }

  clickFx(x, y, dir = 1, o = {}) {
    const c = o.color || '#ffd6e7';
    this.addLight(x, y, 18, c, 0.5, 6);
    this.rings.push({ x, y, r: 2, speed: 1.1, age: 0, dur: 10, color: c });
    for (let i = 0; i < 3; i++) {
      this.particles.push({
        x,
        y,
        vx: dir * rand(0.5, 1.4) * (i - 1 || 1),
        vy: rand(-0.6, 0.9),
        g: 0.05,
        life: Math.round(rand(4, 7)),
        size: 1,
        color: o.spark || '#ffb347',
        glow: true,
        star: true,
      });
    }
  }

  reloadRing(x, y, color = '#ff5a7a', r = 26) {
    this.rings.push({ x, y, r: 2, speed: r / 14, age: 0, dur: 14, color });
    this.rings.push({ x, y, r: 2, speed: (r * 0.6) / 14, age: 0, dur: 12, color: '#ffffff' });
  }

  crescentGlow(x, y, o = {}) {
    const c = o.color || '#fff3c4';
    const r = o.r || 34;
    const cy = GROUND_LINE - y;
    this.addLight(x, y, r * 2.2, o.glow || c, 0.55, 12);
    this.rings.push({ x, y, r: r * 0.6, speed: 0.7, age: 0, dur: 22, color: c });
    for (let i = 0; i < 6; i++) {
      const a = -0.5 + i * 0.55;
      this.particles.push({
        x: x + Math.cos(a) * r * 0.5,
        y: y + Math.sin(a) * r * 0.5,
        vx: rand(-0.15, 0.15),
        vy: rand(0.05, 0.3),
        g: -0.01,
        life: Math.round(rand(14, 24)),
        size: 2,
        color: c,
        glow: true,
        star: false,
      });
    }
    void cy;
  }

  disorientRings(x, y, o = {}) {
    const c = o.color || '#ff2b45';
    for (let i = 0; i < 3; i++) {
      this.rings.push({ x: x + rand(-10, 10), y: y + i * 6, r: 2 + i * 3, speed: 1.5 + i * 0.4, age: 0, dur: 16 + i * 4, color: i === 1 ? '#ffffff' : c });
    }
    this.addLight(x, y, 30, c, 0.6, 8);
  }

  gazeFlash(x, y, dir = 1, o = {}) {
    const c = o.color || '#ff2b45';
    this.addLight(x, y, 24, c, 0.8, 8);
    this.rings.push({ x, y, r: 2, speed: 1.6, age: 0, dur: 8, color: c });
    for (let i = 0; i < 4; i++) {
      this.particles.push({
        x: x + dir * 4,
        y,
        vx: dir * rand(0.6, 1.8),
        vy: rand(-0.4, 0.6),
        g: 0.02,
        life: Math.round(rand(5, 9)),
        size: 1,
        color: i % 2 ? '#ffffff' : c,
        glow: true,
        star: true,
      });
    }
  }

  // Called from a projectile onHitFx as (x, y, dir, color) or directly with an
  // options object. The chromatic pulse respects Reduce flashing.
  gazeHit(x, y, dir = 1, color = '#ff2b45') {
    const o = dir && typeof dir === 'object' ? dir : {};
    const c = typeof color === 'string' ? color : '#ff2b45';
    this.impactFrame('#ff2b45', o.reduce ? 0.12 : 0.24);
    this.rings.push({ x, y, r: 3, speed: 3.2, age: 0, dur: 16, color: c });
    this.rings.push({ x, y, r: 2, speed: 1.8, age: 0, dur: 14, color: '#c9a6f2' });
    this.rings.push({ x: x - 4, y, r: 2, speed: 2.4, age: 0, dur: 12, color: '#7fe8ff' });
    this.addLight(x, y, 48, c, 0.8, 10);
  }

  decoySpawnFx(x, y, o = {}) {
    const c = o.edge || '#ff5a7a';
    this.rings.push({ x, y, r: 3, speed: 1.8, age: 0, dur: 14, color: c });
    this.rings.push({ x, y, r: 2, speed: 1.1, age: 0, dur: 12, color: o.core || '#c9a6f2' });
  }

  decoyPopFx(x, y, o = {}) {
    const c = o.shard || '#fff0f5';
    const e = o.edge || '#ff5a7a';
    this.rings.push({ x, y, r: 4, speed: 2.6, age: 0, dur: 16, color: e });
    this.rings.push({ x, y, r: 2, speed: 1.6, age: 0, dur: 12, color: c });
    this.addLight(x, y, 44, e, 0.8, 10);
    for (let i = 0; i < 14; i++) {
      const a = rand(0, Math.PI * 2);
      const sp = rand(1.2, 3.6);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp + 0.6,
        g: 0.1,
        life: Math.round(rand(10, 22)),
        size: i % 3 === 0 ? 2 : 1,
        color: i % 2 ? c : e,
        glow: true,
        star: true,
      });
    }
  }

  drawShells(g) {
    for (const s of this.shells) {
      const a = Math.min(1, s.life / 10);
      const cy = GROUND_LINE - s.y;
      g.save();
      g.globalAlpha = a;
      g.translate(Math.round(s.x), Math.round(cy));
      g.rotate(s.rot);
      g.fillStyle = s.color;
      g.fillRect(-2, -1, 4, 2);
      g.fillStyle = '#fff3c4';
      g.fillRect(1, -1, 1, 2);
      g.restore();
    }
  }

  text(x, y, str, dur = 24, color = '#ffffff') {
    this.texts.push({ x, y, str, dur, color, age: 0, vy: 0.5 });
  }

  slash(x, y, dir, size = 1, color = '#ffffff') {
    // Some old calls pass (color, length) in the last two slots. Convert those
    // to a compact slash, so they never make a NaN or a very large glow.
    let sz = size;
    let col = color;
    if (typeof size === 'string' && typeof color === 'number') {
      col = size;
      sz = color / 24;
    } else {
      if (typeof col !== 'string') col = '#ffffff';
      if (typeof sz !== 'number' || !Number.isFinite(sz) || sz <= 0) sz = 1;
      else if (sz >= 8) sz = sz / 24;
    }
    if (!Number.isFinite(sz) || sz <= 0) sz = 1;
    sz = Math.max(1, Math.min(2.6, sz));
    this.addLight(x, y, 32 * sz, col, 0.55, 8);
    this.slashes.push({ x, y, dir: dir >= 0 ? 1 : -1, size: sz, color: col, age: 0, dur: 9 });
  }

  speedLines(dir, count = 10, yBase = 60) {
    for (let i = 0; i < count; i++) {
      this.slashes.push({
        x: rand(0, 480),
        y: rand(yBase - 40, yBase + 90),
        dir,
        size: rand(1, 2.2),
        color: '#ffffff',
        age: 0,
        dur: 8,
        streak: true,
      });
    }
  }

  // Leave a picture of the fighter behind. rainbow picks a point in the
  // spectrum, so a run of ghosts reads as one rainbow tail.
  afterimage(fighter, opts = {}) {
    const snap = fighter.snapshot();
    if (!snap) return;
    // Round the phase to 12 steps, so a long match reuses the same few tints.
    const color = opts.rainbow == null ? opts.tint : rainbowAt(Math.round(opts.rainbow * 12) / 12);
    this.after.push({
      canvas: color ? tintCanvas(snap.canvas, color) : snap.canvas,
      pivotX: snap.pivotX,
      pivotY: snap.pivotY,
      back: !!snap.back,
      x: fighter.x + (opts.dx || 0),
      y: fighter.y + (opts.dy || 0),
      a: opts.alpha || 0.5,
      fade: opts.fade || 0.09,
    });
  }

  // The gates of hell open: two iron pillars, red light between them, bats out.
  gates(x, y, dir = 1, color = '#e5384f') {
    this.gateFx.push({ x, y, dir, color, age: 0, life: 70 });
  }

  drawGate(g, gate) {
    const c = gate.color || '#e5384f';
    const px = Math.round(gate.x);
    const py = Math.round(GROUND_LINE - gate.y);
    const top = py - 122;
    // Fade in over 12 frames and out over the last 20, so the gate never pops.
    const a = Math.min(1, gate.age / 12) * Math.min(1, (gate.life - gate.age) / 20);
    const open = Math.min(1, gate.age / 18);
    // A red aura leaks out over the floor.
    softGlow(g, px, py - 46, 120, c, a * 0.38);
    softGlow(g, px, py, 96, c, a * 0.3);
    g.save();
    g.globalAlpha = a;
    // The tear between the pillars: layered light, brighter at the centre.
    const gap = 30 + open * 16;
    const grd = g.createLinearGradient(0, top, 0, py + 24);
    grd.addColorStop(0, 'rgba(20,4,8,0)');
    grd.addColorStop(0.28, 'rgba(120,18,34,0.55)');
    grd.addColorStop(0.52, c);
    grd.addColorStop(0.78, 'rgba(60,8,20,0.8)');
    grd.addColorStop(1, 'rgba(10,2,4,0)');
    g.fillStyle = grd;
    g.fillRect(px - gap, top, gap * 2, 148);
    // A hot core slit flickers inside the gap.
    const flick = 0.55 + 0.3 * Math.sin(gate.age * 0.9) + 0.15 * Math.sin(gate.age * 2.3);
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = a * flick * 0.7;
    const core = g.createLinearGradient(0, top + 20, 0, py);
    core.addColorStop(0, 'rgba(255,150,120,0)');
    core.addColorStop(0.5, 'rgba(255,170,140,0.58)');
    core.addColorStop(1, 'rgba(255,90,90,0)');
    g.fillStyle = core;
    g.fillRect(px - gap * 0.34, top + 20, gap * 0.68, 116);
    g.restore();
    // Two iron pillars, with bevels, rivets and a crimson edge facing the gap.
    for (const side of [-1, 1]) {
      const bx = px + side * 58 - 14;
      g.globalAlpha = a;
      g.fillStyle = '#100810';
      g.fillRect(bx, top, 28, 148);
      g.fillStyle = '#2a1420';
      g.fillRect(bx + 3, top, 22, 148);
      g.fillStyle = 'rgba(255,255,255,0.08)';
      g.fillRect(bx + 3, top, 3, 148);
      // Cap and base blocks.
      g.fillStyle = '#1c0d16';
      g.fillRect(bx - 4, top - 8, 36, 12);
      g.fillRect(bx - 4, py + 4, 36, 14);
      g.fillStyle = 'rgba(255,255,255,0.12)';
      g.fillRect(bx - 4, top - 8, 36, 2);
      g.fillRect(bx - 4, py + 4, 36, 2);
      // Rivets down the pillar.
      g.fillStyle = 'rgba(255,255,255,0.22)';
      for (let i = 0; i < 6; i++) g.fillRect(bx + 11, top + 10 + i * 23, 3, 3);
      // Crimson inner edge.
      g.globalAlpha = a * 0.95;
      g.fillStyle = c;
      g.fillRect(side < 0 ? bx + 24 : bx, top, 3, 148);
      g.globalAlpha = a * 0.4;
      g.fillRect(side < 0 ? bx + 21 : bx + 3, top, 6, 148);
    }
    // Runes climb the gate as glowing diamonds.
    for (let i = 0; i < 6; i++) {
      const ry = top + 128 - ((gate.age * 1.6 + i * 26) % 128);
      const rx = px - 22 + (i % 3) * 22;
      const ra = a * (0.45 + 0.55 * Math.abs(Math.sin((gate.age + i * 9) * 0.12)));
      g.globalAlpha = ra;
      g.fillStyle = '#ffb36b';
      g.save();
      g.translate(Math.round(rx), Math.round(ry));
      g.rotate(Math.PI / 4);
      g.fillRect(-3, -3, 6, 6);
      g.fillStyle = '#fff0c4';
      g.fillRect(-1.5, -1.5, 3, 3);
      g.restore();
    }
    // Embers drift up from the gate mouth.
    g.fillStyle = '#ffd9a0';
    for (let i = 0; i < 5; i++) {
      const life = ((gate.age * 1.8 + i * 17) % 44) / 44;
      const ex = px + Math.sin(gate.age * 0.12 + i * 2.1) * 26;
      const ey = py - 6 - life * 104;
      g.globalAlpha = a * (1 - life) * 0.9;
      g.fillRect(Math.round(ex), Math.round(ey), 2, 2);
    }
    g.restore();
  }

  // A whip sweep: the chain swings around her from behind to the front.
  // sweep 0, 1, 2 gives the three turns of a three-hit whip super.
  chainWhip(x, y, dir, color = '#e5384f', sweep = 0, life = 16) {
    this.whips.push({ x, y, dir, color, sweep, age: 0, life });
  }

  drawWhip(g, w) {
    const k = w.age / w.life;
    const dir = w.dir;
    const cx = w.x;
    const cy = GROUND_LINE - w.y;
    const a0 = -2.5 + w.sweep * 0.25;
    const a = a0 + 3.3 * k;
    const R = 96;
    const hx = cx + dir * 12;
    const hy = cy - 46;
    const tx = cx + dir * Math.cos(a) * R;
    const ty = cy - Math.sin(a) * R - 6;
    const mx = (hx + tx) / 2 + dir * 14;
    const my = Math.min(hy, ty) - 30;
    const fade = Math.min(1, (1 - k) * 2.4);
    const N = 18;
    softGlow(g, tx, ty, 30, w.color, fade * 0.28);
    g.save();
    g.globalAlpha = fade;
    // A smear behind the swing: two fading arcs trace the path.
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.strokeStyle = w.color;
    g.lineCap = 'round';
    for (let j = 1; j <= 2; j++) {
      g.globalAlpha = fade * (0.12 - j * 0.04);
      g.lineWidth = 8 - j * 2;
      g.beginPath();
      g.arc(cx, cy - 6, R, -a - 0.16 * j, -a + 0.10, true);
      g.stroke();
    }
    g.restore();
    // Dark under-chain for contrast, then oval links with glints on top.
    const pts = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const it = 1 - t;
      pts.push([it * it * hx + 2 * it * t * mx + t * t * tx, it * it * hy + 2 * it * t * my + t * t * ty]);
    }
    g.strokeStyle = '#200c14';
    g.lineWidth = 6;
    g.lineJoin = 'round';
    g.beginPath();
    for (let i = 0; i <= N; i++) {
      if (i === 0) g.moveTo(pts[i][0], pts[i][1]);
      else g.lineTo(pts[i][0], pts[i][1]);
    }
    g.stroke();
    for (let i = 0; i <= N; i++) {
      const p = pts[i];
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[Math.min(N, i + 1)];
      g.save();
      g.translate(Math.round(p[0]), Math.round(p[1]));
      g.rotate(Math.atan2(p1[1] - p0[1], p1[0] - p0[0]));
      const s = i > N - 3 ? 6 : 5;
      g.fillStyle = i % 2 ? '#f4e8dc' : w.color;
      g.beginPath();
      g.ellipse(0, 0, s, s * 0.62, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.5)';
      g.fillRect(-1.5, -s * 0.45, s * 0.7, 1.4);
      g.strokeStyle = 'rgba(20,8,12,0.6)';
      g.lineWidth = 0.8;
      g.beginPath();
      g.ellipse(0, 0, s, s * 0.62, 0, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }
    // The tip weight leads the swing, with a small glow.
    softGlow(g, tx, ty, 18, w.color, fade * 0.4);
    g.fillStyle = '#2a1018';
    g.beginPath();
    g.arc(Math.round(tx), Math.round(ty), 6, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = w.color;
    g.beginPath();
    g.arc(Math.round(tx), Math.round(ty), 4.4, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(Math.round(tx) - 1.4, Math.round(ty) - 1.4, 1.6, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  // A chain between two points, redrawn every frame so it reads as one whip.
  chain(ax, ay, bx, by, color = '#e5384f', life = 6) {
    this.chains.push({ ax, ay, bx, by, color, age: 0, life });
  }

  drawChain(g, ch) {
    const t = 1 - ch.age / ch.life;
    const ax = ch.ax;
    const ay = GROUND_LINE - ch.ay;
    const bx = ch.bx;
    const by = GROUND_LINE - ch.by;
    const N = 16;
    const fade = Math.max(0, Math.min(1, t * 1.6));
    softGlow(g, (ax + bx) * 0.5, (ay + by) * 0.5 - 8, Math.max(24, Math.abs(bx - ax) * 0.45), ch.color, fade * 0.18);
    g.save();
    g.globalAlpha = fade;
    const pts = [];
    for (let i = 0; i <= N; i++) {
      const k = i / N;
      pts.push([ax + (bx - ax) * k, ay + (by - ay) * k + Math.sin(k * Math.PI) * 16]);
    }
    // Dark core, coloured glow, then bright oval links.
    g.lineJoin = 'round';
    g.strokeStyle = '#2a1018';
    g.lineWidth = 5;
    g.beginPath();
    for (let i = 0; i <= N; i++) {
      if (i === 0) g.moveTo(pts[i][0], pts[i][1]);
      else g.lineTo(pts[i][0], pts[i][1]);
    }
    g.stroke();
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = fade * 0.2;
    g.strokeStyle = ch.color;
    g.lineWidth = 8;
    g.beginPath();
    for (let i = 0; i <= N; i++) {
      if (i === 0) g.moveTo(pts[i][0], pts[i][1]);
      else g.lineTo(pts[i][0], pts[i][1]);
    }
    g.stroke();
    g.restore();
    for (let i = 0; i <= N; i++) {
      const p = pts[i];
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[Math.min(N, i + 1)];
      g.save();
      g.translate(Math.round(p[0]), Math.round(p[1]));
      g.rotate(Math.atan2(p1[1] - p0[1], p1[0] - p0[0]));
      g.fillStyle = i % 2 ? ch.color : '#f4e8dc';
      g.beginPath();
      g.ellipse(0, 0, 3.2, 2.2, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.45)';
      g.fillRect(-1, -1.5, 2, 1);
      g.restore();
    }
    g.restore();
  }

  // A swirl of bats. They flap, drift out, and fade.
  bats(x, y, count = 10, opts = {}) {
    const color = opts.color || '#e5384f';
    const dir = opts.dir || 1;
    const spread = opts.spread === undefined ? 10 : opts.spread;
    const speed = opts.speed === undefined ? 1.4 : opts.speed;
    const life = opts.life || 30;
    const up = opts.up === undefined ? 0.6 : opts.up;
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2);
      this.batSwarm.push({
        x: x + rand(-spread, spread),
        y: y + rand(-spread, spread),
        vx: Math.cos(a) * speed * rand(0.5, 1.5) + dir * speed * 0.5,
        vy: Math.sin(a) * speed * 0.7 + up,
        g: rand(0.02, 0.06),
        life: Math.round(life * rand(0.7, 1.25)),
        age: 0,
        size: 2 + Math.floor(Math.random() * 3),
        color,
        dir,
        phase: rand(0, Math.PI * 2),
      });
    }
  }

  // Blood out of a fresh wound: droplets with gravity, then short stains.
  bloodSplat(x, y, count = 8, opts = {}) {
    const base = opts.color || '#c42a3e';
    // Three shades, so a splash reads as blood and not as a red circle.
    const mix = [base, '#8d1526', '#ff6b7d', '#8d1526'];
    const dir = opts.dir || 1;
    const spread = opts.spread === undefined ? 8 : opts.spread;
    const power = opts.power || 1;
    const groundBias = opts.ground !== false;
    for (let i = 0; i < count; i++) {
      const a = rand(-1.1, 0.5);
      const sp = rand(0.8, 3.2) * power;
      this.particles.push({
        x: x + rand(-spread, spread),
        y: y + rand(-4, 4),
        vx: Math.cos(a) * sp * dir + rand(-0.4, 0.4),
        vy: (groundBias ? -Math.abs(Math.sin(a)) * sp * 0.7 : rand(-1, 1)) + rand(0.2, 1),
        g: 0.12,
        life: Math.round(rand(14, 30)),
        size: Math.random() < 0.3 ? 3 : 2,
        color: mix[i % mix.length],
        glow: false,
      });
    }
    // Dark splats on the floor under the wound.
    const n = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < n; i++) {
      this.rings.push({
        x: x + dir * rand(-6, 18),
        y: rand(0, 4),
        r: rand(2, 6),
        speed: 0.5,
        age: 0,
        dur: Math.round(rand(16, 26)),
        color: i % 2 ? '#8d1526' : '#5d0f1b',
      });
    }
  }

  // ---------------------------------------------------------------- drive kit

  // A layered paint explosion, inspired by ink splashes: fat center blob, bright
  // core, long jagged streaks, flying droplets and white brush glints.
  paintSplash(x, y, dir = 1, opts = {}) {
    // opts.pal can be a pack's palette object; opts.palette is a named key.
    const pal = resolvePaintPalette(opts.pal || opts.palette, 'impact');
    const power = opts.power || 1;
    const seed = opts.seed !== undefined ? opts.seed : Math.round(x * 0.37 + y * 0.73 + this.time * 0.13);
    this.paint.push({
      x,
      y,
      dir: dir >= 0 ? 1 : -1,
      pal,
      power,
      age: 0,
      dur: opts.dur || Math.round(30 + power * 8),
      seed,
      blocked: !!opts.blocked,
    });
    this.addLight(x, y, 48 + power * 26, pal.main, 0.9, 12);
  }

  // A brush ribbon behind a fighter during a drive dash. Spawned every frame
  // of the dash, so a run of them reads as one long paint trail.
  driveRushTrail(x, y, dir = 1, power = 1, pal = null) {
    this.rushes.push({
      x,
      y,
      dir: dir >= 0 ? 1 : -1,
      power,
      age: 0,
      dur: 14,
      seed: this.time * 0.7 + x * 0.11 + y * 0.17,
      pal: resolvePaintPalette(pal, 'rush'),
      kind: 'trail',
    });
  }

  // The burst at the start of a Drive Rush or cancel: paint behind the launch,
  // a pair of rings and a spray of chips.
  driveRushBurst(x, y, dir = 1, power = 1, pal = null) {
    const paint = resolvePaintPalette(pal, 'rush');
    this.paintSplash(x, y, dir, { pal: paint, power: 0.85 * power, dur: 26 });
    this.rushes.push({
      x,
      y,
      dir: dir >= 0 ? 1 : -1,
      power: 1.35 * power,
      age: 0,
      dur: 18,
      seed: x * 0.13 + y * 0.07 + this.time * 0.3,
      pal: paint,
      kind: 'burst',
    });
    this.ring(x, y, paint.light, 46);
    this.burst(x, y, 12, paint.hot);
  }

  // Wind-up streaks pulled toward the fighter before Drive Impact fires.
  driveCharge(x, y, dir = 1, k = 0) {
    this.rushes.push({
      x,
      y,
      dir: dir >= 0 ? 1 : -1,
      power: 0.6 + k * 0.8,
      age: 0,
      dur: 10,
      seed: this.time * 0.5 + k * 9,
      pal: PAINT_PALETTES.impact,
      kind: 'charge',
    });
    this.addLight(x, y, 34 + k * 30, '#b9ff5e', 0.45 + k * 0.35, 6);
  }

  // Burnout: a grey and red ink burst with a cracked ring.
  burnout(x, y, dir = 1) {
    this.paintSplash(x, y, dir, { palette: 'burnout', power: 1.15, dur: 38 });
    this.ring(x, y, '#ff6a55', 60);
    this.ring(x, y, '#8b949c', 38);
    this.burst(x, y, 20, '#9aa3aa');
    this.addLight(x, y, 70, '#ff5a47', 0.7, 14);
  }

  // ------------------------------------------------------------ cartoon kit

  // Big comic-book lettering: outlined, tilted and bounced once on arrival.
  comicText(x, y, str, color = '#ffd25e', opts = {}) {
    this.comics.push({
      x, y, str: String(str), color,
      age: 0,
      dur: opts.dur || 38,
      rot: opts.rot === undefined ? ((this.comics.length % 2 ? 1 : -1) * 0.13) : opts.rot,
      scale: opts.scale || 2,
      hold: opts.hold === undefined ? 4 : opts.hold,
    });
    if (this.comics.length > 12) this.comics.shift();
  }

  // A fighting-cloud puff: rounded cream blobs with an outline, plus tiny
  // stars, fists or gourds spinning out of it.
  cloudPuff(x, y, dir = 1, opts = {}) {
    const size = opts.size || 1;
    const n = opts.puffs || 9;
    const cols = opts.colors || ['#fff8e8', '#ffe9c2', '#fffdf5'];
    const puffs = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.4;
      const r = (6 + ((i * 7) % 5) * 2.2) * size;
      puffs.push({
        x: Math.cos(a) * r * 1.25 * dir,
        y: Math.sin(a) * r * 0.8 - 2 * size,
        r: (9 + ((i * 5) % 4) * 3) * size,
        col: cols[i % cols.length],
      });
    }
    const kinds = opts.kinds || ['star', 'fist', 'gourd', 'star'];
    const bits = [];
    const bn = opts.bits === undefined ? 4 : opts.bits;
    for (let i = 0; i < bn; i++) {
      const a = -0.9 + i * 0.62;
      bits.push({
        a,
        kind: kinds[i % kinds.length],
        spin: (i % 2 ? 1 : -1) * (0.1 + i * 0.02),
        dist: (30 + i * 7) * size,
        col: opts.bitColors ? opts.bitColors[i % opts.bitColors.length] : '#ffd25e',
      });
    }
    this.clouds.push({
      x, y, dir, size, puffs, bits, age: 0, dur: opts.dur || 26,
      drift: opts.drift === undefined ? 0.4 : opts.drift,
      color: cols[0],
    });
    if (this.clouds.length > 10) this.clouds.shift();
  }

  // Sake splash: gold droplets flying out of the gourd. dir 0 sprays both ways.
  sakeSplash(x, y, dir = 1, count = 10, opts = {}) {
    const color = opts.color || '#ffd25e';
    const hot = opts.hot || '#fff3c4';
    for (let i = 0; i < count; i++) {
      const k = i / Math.max(1, count - 1);
      const side = dir === 0 ? (i % 2 ? 1 : -1) : dir;
      const ang = -0.55, spread = 1.5;
      const a = ang + (k - 0.5) * spread * side;
      const sp = (1.2 + ((i * 3) % 5) * 0.45) * (opts.power || 1);
      this.sakeDrops.push({
        x, y,
        vx: Math.cos(a) * sp * 1.6 + side * 0.6,
        vy: Math.sin(a) * sp + 1.3,
        g: 0.16,
        age: 0,
        dur: 22 + (i % 5) * 3,
        size: (i % 3 === 0 ? 3 : 2) * (opts.size || 1),
        color: i % 3 === 0 ? hot : color,
      });
    }
    if (this.sakeDrops.length > 90) this.sakeDrops.splice(0, this.sakeDrops.length - 90);
  }

  // A ground ripple with a dust crescent and a few small rocks.
  stompShock(x, dir = 1, power = 1, opts = {}) {
    const color = opts.color || '#ffcf6b';
    const dustColor = opts.dust || '#efe0c6';
    this.groundRings.push({ x, age: 0, dur: 24, power, dir, color });
    this.groundRings.push({ x, age: -5, dur: 22, power: power * 0.7, dir, color: '#ffffff' });
    this.dust(x, 6, dir, Math.round(10 * power), dustColor);
    this.dust(x - dir * 14, 2, -dir, Math.round(6 * power), dustColor);
    for (let i = 0; i < 6; i++) {
      const s = i % 2 ? 1 : -1;
      this.particles.push({
        x: x + s * (4 + i * 3),
        y: 4 + (i % 3) * 2,
        vx: s * (0.5 + (i % 3) * 0.4) + dir * 0.35,
        vy: 1.8 + (i % 4) * 0.55 * power,
        g: 0.18,
        life: 22 + i * 2,
        size: 2 + (i % 2),
        color: i % 3 === 0 ? '#ffcf6b' : '#8a6a4e',
        glow: false,
      });
    }
    for (let i = 0; i < 4; i++) {
      this.ring(x + dir * (12 + i * 10), 12 + (i % 2) * 6, color, 18 + i * 5);
    }
  }

  // A wisp of lantern flame that streams from one point to another.
  spiritWisp(fx, fy, tx, ty, color = '#ffe2a0', dur = 20) {
    this.wisps.push({ x0: fx, y0: fy, tx, ty, t: 0, dur, color, wob: (this.wisps.length % 5) - 2 });
    if (this.wisps.length > 60) this.wisps.shift();
  }

  impactFrame(color = '#ffffff', alpha = 0.55) {
    // Keep full-screen flashes soft, so the fight stays readable under them.
    let a = Math.max(0, Math.min(0.5, alpha * 0.55));
    if (this.reduceFlash) {
      // Reduce flashing: at most one soft flash per 20 frames (3 per second).
      if (this.flashCooldown > 0) return;
      a = Math.min(a, 0.1);
      this.flashCooldown = 20;
    }
    this.flash = Math.max(this.flash, a);
    // A flash needs a real colour. Anything else would leave the last fill on
    // the context and wash the whole screen in it.
    this.flashColor = typeof color === 'string' ? color : '#ffffff';
  }

  // ---------------------------------------------------------------- drawing

  drawBack(g) {
    // Cracks sit on the floor for the rest of the round.
    if (this.cracks.length) {
      g.save();
      for (const c of this.cracks) {
        const s = c.seed || 1;
        // Dark fissure with a jagged center and branching arms.
        g.strokeStyle = 'rgba(10,8,12,0.82)';
        g.lineCap = 'round';
        g.lineWidth = 2.4;
        g.beginPath();
        g.moveTo(c.x - 2, GROUND_LINE - 2);
        g.lineTo(c.x - 9, GROUND_LINE - 1);
        g.lineTo(c.x - 19, GROUND_LINE + 1);
        g.moveTo(c.x + 1, GROUND_LINE - 2);
        g.lineTo(c.x + 9, GROUND_LINE - 1);
        g.lineTo(c.x + 17, GROUND_LINE);
        g.moveTo(c.x - 6, GROUND_LINE - 1);
        g.lineTo(c.x - 4 - (s % 3), GROUND_LINE - 5);
        g.moveTo(c.x + 7, GROUND_LINE - 1);
        g.lineTo(c.x + 10 + (s % 4), GROUND_LINE - 5);
        g.stroke();
        // Thin pale edge under the crack, like chipped stone.
        g.strokeStyle = 'rgba(255,255,255,0.3)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(c.x - 18, GROUND_LINE + 2);
        g.lineTo(c.x - 4, GROUND_LINE + 1);
        g.lineTo(c.x + 15, GROUND_LINE + 1);
        g.stroke();
        // A small dust mote sits in each crack.
        g.fillStyle = 'rgba(220,210,190,0.35)';
        g.fillRect(c.x - 12 + (s % 5), GROUND_LINE - 3, 2, 2);
      }
      g.restore();
    }
    // Stance silhouettes sit behind the fighters.
    for (const s of this.inkStamps) {
      const k = s.age / s.dur;
      const fade = k < 0.16 ? k / 0.16 : 1 - (k - 0.16) / 0.84;
      drawInkStampShape(g, s.x, GROUND_LINE - s.y - 6, s.kind, 1.2 + k * 0.18, s.dir, fade * 0.62, s.color);
    }
    // The rainbow dragon coils behind its owner.
    for (const d of this.dragons) {
      const k = d.age / d.dur;
      const fade = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
      const ox = d.owner ? d.owner.x : d.x;
      const oy = d.owner ? d.owner.y : d.y;
      drawRainbowDragon(g, {
        mode: d.mode,
        x: ox + d.dir * 6,
        y: oy + 10,
        t: d.age,
        dir: d.dir,
        len: d.len,
        amp: d.amp,
        scale: d.scale,
        width: d.width,
        alpha: Math.min(1, fade * (d.vivid ? 1 : 0.8)),
      });
    }
    // The gates sit behind the fighters and everything else in the field.
    for (const gate of this.gateFx) this.drawGate(g, gate);
    // A hammer swings behind its owner, so her hands read as holding it.
    for (const h of this.hammers) this.drawHammer(g, h);
    // Drive speed ribbons sit behind the fighters, under their afterimages.
    for (const r of this.rushes) this.drawRush(g, r);
    for (const a of this.after) {
      const px = Math.round(a.x);
      const py = Math.round(GROUND_LINE - a.y);
      g.save();
      g.globalAlpha = a.a;
      // Mirror about the fighter, the same point the live art flips around.
      if (a.back) {
        g.translate(px, py);
        g.scale(-1, 1);
        g.translate(-px, -py);
      }
      g.drawImage(a.canvas, px - a.pivotX, py - a.pivotY);
      g.restore();
    }
    g.globalAlpha = 1;
  }

  draw(g) {
    this.drawGroundRings(g);
    this.drawWisps(g);
    for (const r of this.rings) {
      const t = r.age / r.dur;
      const fade = Math.max(0, 1 - t);
      const rr = Math.max(1, r.r);
      const cx = r.x;
      const cy = GROUND_LINE - r.y;
      // Small marks (blood stains, chips) read better as soft blotches.
      if (rr < 8) {
        g.save();
        g.globalAlpha = fade * 0.8;
        g.fillStyle = r.color;
        g.beginPath();
        g.ellipse(cx, cy, rr, rr * 0.55, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
        continue;
      }
      // A soft glow halo gives the ring volume without washing out the scene.
      softGlow(g, cx, cy, rr * 0.9 + 6, r.color, fade * 0.2);
      g.save();
      g.globalCompositeOperation = 'lighter';
      // Wide faint band, crisp core ring, then a thin pale inner edge.
      g.globalAlpha = fade * 0.2;
      g.strokeStyle = r.color;
      g.lineWidth = Math.max(2, rr * 0.16);
      g.beginPath();
      g.arc(cx, cy, rr, 0, Math.PI * 2);
      g.stroke();
      g.globalAlpha = fade * 0.8;
      g.lineWidth = 1.6;
      g.beginPath();
      g.arc(cx, cy, rr, 0, Math.PI * 2);
      g.stroke();
      g.globalAlpha = fade * 0.38;
      g.strokeStyle = '#ffffff';
      g.lineWidth = 0.7;
      g.beginPath();
      g.arc(cx, cy, Math.max(0.5, rr - 0.8), 0, Math.PI * 2);
      g.stroke();
      // Sparkle beads ride the rim.
      const n = Math.min(12, 5 + Math.round(rr * 0.22));
      g.fillStyle = '#ffffff';
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + t * 1.4;
        g.globalAlpha = fade * (i % 2 ? 0.5 : 0.28);
        g.fillRect(Math.round(cx + Math.cos(a) * rr) - 1, Math.round(cy + Math.sin(a) * rr) - 1, 2, 2);
      }
      g.restore();
    }

    for (const a of this.arcs) {
      if (a.frost) this.drawFrostArc(g, a);
      else this.drawArc(g, a);
    }

    for (const r of this.ribbons) this.drawRibbon(g, r);

    // Block ripples: three nested green-white arcs spreading from the guard.
    for (const r of this.ripples) {
      const k = r.age / r.dur;
      const cx = Math.round(r.x);
      const cy = Math.round(GROUND_LINE - r.y);
      const c0 = r.colors[0] || '#6ee7a0';
      softGlow(g, cx, cy, 26 + k * 30, c0, (1 - k) * 0.28);
      g.save();
      g.translate(cx, cy);
      g.globalCompositeOperation = 'lighter';
      // Soft inner disc flash.
      g.globalAlpha = (1 - k) * 0.12;
      g.fillStyle = c0;
      g.beginPath();
      g.ellipse(0, 0, 10 + k * 24, (10 + k * 24) * 0.72, 0, 0, Math.PI * 2);
      g.fill();
      for (let j = 0; j < 3; j++) {
        const rad = 8 + k * (28 + j * 14);
        g.globalAlpha = (1 - k) * (0.7 - j * 0.18);
        g.strokeStyle = r.colors[j % r.colors.length];
        g.lineWidth = 3.2 - j * 0.8;
        g.beginPath();
        g.ellipse(0, 0, rad, rad * 0.72, 0, 0, Math.PI * 2);
        g.stroke();
      }
      g.globalAlpha = (1 - k) * 0.4;
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1;
      g.beginPath();
      g.ellipse(0, 0, 8 + k * 30, (8 + k * 30) * 0.72, 0, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }
    // A whiffed catch leaves one thin ring that breaks up as it fades.
    for (const r of this.faintRings) {
      const k = r.age / r.dur;
      const cx = Math.round(r.x);
      const cy = GROUND_LINE - r.y;
      const rad = r.r + k * (r.maxR - r.r);
      softGlow(g, cx, cy, rad + 6, r.color, (1 - k) * 0.18);
      g.save();
      g.globalAlpha = (1 - k) * 0.6;
      g.strokeStyle = r.color;
      g.lineWidth = 1.4;
      for (let i = 0; i < 16; i++) {
        if (i % 3 === (Math.floor(r.age / 6) % 3) && k > 0.55) continue;
        const a0 = (i / 16) * Math.PI * 2 + k * 0.3;
        g.beginPath();
        g.moveTo(cx + Math.cos(a0) * rad * 0.92, cy + Math.sin(a0) * rad * 0.6);
        g.lineTo(cx + Math.cos(a0 + 0.2) * rad, cy + Math.sin(a0 + 0.2) * rad * 0.65);
        g.stroke();
      }
      g.restore();
    }
    // Metallic armor rings: bright gold rim, rotating dashes and star glints.
    for (const r of this.metalRings) {
      const k = r.age / r.dur;
      const cx = Math.round(r.x);
      const cy = GROUND_LINE - r.y;
      const rad = r.r + k * 30;
      const fade = 1 - k;
      softGlow(g, cx, cy, rad + 12, r.color || '#ffd25e', fade * 0.45);
      g.save();
      g.translate(cx, cy);
      g.globalCompositeOperation = 'lighter';
      // Wide gold band, crisp rim, inner steel ring.
      g.globalAlpha = fade * 0.35;
      g.strokeStyle = r.color || '#ffd25e';
      g.lineWidth = 7;
      g.beginPath();
      g.arc(0, 0, rad, 0, Math.PI * 2);
      g.stroke();
      g.globalAlpha = fade;
      g.strokeStyle = '#fff3c4';
      g.lineWidth = 2.4;
      g.beginPath();
      g.arc(0, 0, rad, 0, Math.PI * 2);
      g.stroke();
      g.globalAlpha = fade * 0.75;
      g.strokeStyle = '#b9c6d4';
      g.lineWidth = 1;
      g.beginPath();
      g.arc(0, 0, Math.max(1, rad - 5), 0, Math.PI * 2);
      g.stroke();
      // Rotating dashes and eight star glints.
      g.strokeStyle = '#ffe9a8';
      g.lineWidth = 2;
      for (let i = 0; i < 8; i++) {
        const a0 = (i / 8) * Math.PI * 2 + k * 0.8;
        g.globalAlpha = fade * 0.8;
        g.beginPath();
        g.arc(0, 0, rad, a0, a0 + 0.18);
        g.stroke();
      }
      g.fillStyle = '#ffffff';
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + k * 0.8;
        const gx = Math.round(Math.cos(a) * rad);
        const gy = Math.round(Math.sin(a) * rad);
        g.globalAlpha = fade;
        g.fillRect(gx - 1, gy - 1, 3, 3);
        g.globalAlpha = fade * 0.6;
        g.fillRect(gx - 3, gy, 7, 1);
        g.fillRect(gx, gy - 3, 1, 7);
      }
      g.restore();
    }
    // Qi ribbons: glowing rainbow curves flowing around the fists and specials.
    for (const q of this.qiRibbons) {
      const k = q.age / q.dur;
      const fade = Math.max(0, 1 - k);
      const cx = Math.round(q.x);
      const cy = Math.round(GROUND_LINE - q.y);
      softGlow(g, cx, cy, q.radius * 1.8 + 8, q.color, fade * 0.35);
      g.save();
      g.translate(cx, cy);
      g.globalCompositeOperation = 'lighter';
      g.lineCap = 'round';
      const a0 = q.phase + q.age * 0.28;
      const path = (j, i) => {
        const s = i / 10;
        const ang = a0 + j * Math.PI + s * 2.2;
        const rr = q.radius * (0.72 + 0.28 * Math.sin(s * Math.PI)) * (1 + k * 0.35);
        return [Math.cos(ang) * rr, Math.sin(ang) * rr * 0.55 - k * 8 + Math.sin(s * 6 + q.phase) * 3];
      };
      // Wide soft glow pass.
      g.strokeStyle = q.color;
      for (let j = 0; j < 2; j++) {
        g.globalAlpha = fade * 0.28;
        g.lineWidth = 7;
        g.beginPath();
        for (let i = 0; i <= 10; i++) {
          const p = path(j, i);
          if (i === 0) g.moveTo(p[0], p[1]);
          else g.lineTo(p[0], p[1]);
        }
        g.stroke();
      }
      // Colour strand with a white inner core.
      for (let j = 0; j < 2; j++) {
        g.strokeStyle = q.color;
        g.globalAlpha = fade * 0.9;
        g.lineWidth = 2.4;
        g.beginPath();
        for (let i = 0; i <= 10; i++) {
          const p = path(j, i);
          if (i === 0) g.moveTo(p[0], p[1]);
          else g.lineTo(p[0], p[1]);
        }
        g.stroke();
        g.strokeStyle = '#ffffff';
        g.globalAlpha = fade * 0.6;
        g.lineWidth = 1;
        g.stroke();
        // Leading bead at the tip of each strand.
        const tip = path(j, 10);
        g.fillStyle = '#ffffff';
        g.globalAlpha = fade * 0.9;
        g.beginPath();
        g.arc(tip[0], tip[1], 2, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
    }

    for (const d of this.rain) {
      if (d.delay > 0) {
        d.delay--;
        continue;
      }
      const x = Math.round(d.x);
      const y = Math.round(GROUND_LINE - d.y);
      // A cold glow at the head of the drop.
      softGlow(g, x, y, 9, d.color, 0.4);
      g.fillStyle = d.color;
      // Two pixels wide and fading down the streak: reads as rain, not a dot.
      for (let i = 0; i < d.len; i++) {
        g.globalAlpha = 0.95 * (1 - i / d.len);
        g.fillRect(x - Math.round(d.vx * i * 0.4), y - i, 2, 1);
      }
      g.globalAlpha = 0.9;
      g.fillStyle = '#ffffff';
      g.fillRect(x, y, 2, 2);
      g.globalAlpha = 0.28;
      g.fillRect(x - 2, y - 1, 6, 2);
      g.globalAlpha = 1;
    }

    for (const f of this.snow) {
      const x = Math.round(f.x);
      const y = Math.round(f.y);
      g.globalAlpha = 0.9;
      g.fillStyle = f.color;
      if (f.size > 1) {
        // Larger flakes are tiny six-point sparkles.
        g.fillRect(x - 1, y, 4, 1);
        g.fillRect(x, y - 1, 1, 4);
        g.fillRect(x - 1, y - 1, 1, 1);
        g.fillRect(x + 2, y + 2, 1, 1);
      } else {
        g.fillRect(x, y, 1, 1);
      }
    }
    g.globalAlpha = 1;

    for (const s of this.ice) {
      const x = s.x;
      const y = GROUND_LINE - s.y;
      const fade = Math.min(1, s.life / 10);
      const r = s.size;
      softGlow(g, x, y, r * 2.2 + 3, s.color, fade * 0.45);
      g.save();
      g.globalAlpha = fade;
      g.translate(Math.round(x), Math.round(y));
      g.rotate(s.rot);
      // A four-sided crystal: base fill, bright facet, dark facet and edge.
      g.fillStyle = s.color;
      g.beginPath();
      g.moveTo(0, -r * 1.25);
      g.lineTo(r * 0.68, 0);
      g.lineTo(0, r * 1.25);
      g.lineTo(-r * 0.68, 0);
      g.closePath();
      g.fill();
      g.globalAlpha = fade * 0.7;
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.moveTo(0, -r * 1.25);
      g.lineTo(r * 0.68, 0);
      g.lineTo(0, r * 0.15);
      g.closePath();
      g.fill();
      g.globalAlpha = fade * 0.4;
      g.fillStyle = '#2b7fa8';
      g.beginPath();
      g.moveTo(0, r * 0.15);
      g.lineTo(-r * 0.68, 0);
      g.lineTo(0, r * 1.25);
      g.closePath();
      g.fill();
      g.globalAlpha = fade * 0.85;
      g.strokeStyle = '#ffffff';
      g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(0, -r * 1.25);
      g.lineTo(r * 0.68, 0);
      g.lineTo(0, r * 1.25);
      g.lineTo(-r * 0.68, 0);
      g.closePath();
      g.stroke();
      g.globalAlpha = fade * 0.8;
      g.fillStyle = '#ffffff';
      g.fillRect(-1, -Math.round(r * 0.6), 1.2, Math.round(r * 1.2));
      if (s.twinkle) {
        g.globalAlpha = fade * 0.85;
        g.fillRect(-r * 1.4, -0.6, r * 2.8, 1.2);
        g.fillRect(-0.6, -r * 1.4, 1.2, r * 2.8);
      }
      g.restore();
    }
    g.globalAlpha = 1;

    // A live chain reads in front of the fighters, not behind them.
    for (const ch of this.chains) this.drawChain(g, ch);
    for (const w of this.whips) this.drawWhip(g, w);

    for (const s of this.slashes) {
      this.drawSlash(g, s);
    }

    // Drive paint splashes sit above the fighters and under the sparks/text.
    for (const p of this.paint) this.drawPaint(g, p);

    for (const p of this.particles) {
      const x = p.x;
      const y = GROUND_LINE - p.y;
      const fade = Math.min(1, p.life / 8);
      const spd = Math.hypot(p.vx, p.vy);
      // Fast motes leave a short tapered trail behind them.
      if (spd > 1.4) {
        g.globalAlpha = fade * 0.45;
        g.strokeStyle = p.color;
        g.lineWidth = Math.max(1, p.size * 0.8);
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(x - p.vx * 2.2, y + p.vy * 2.2);
        g.lineTo(x, y);
        g.stroke();
      }
      if (p.glow) softGlow(g, x, y, 7 + p.size * 2.6, p.color, fade * 0.38);
      g.globalAlpha = fade;
      g.fillStyle = p.color;
      if (p.glow) {
        // Glowing motes read as colored beads rather than bright white squares.
        g.beginPath();
        g.arc(x, y, Math.max(1, p.size * 0.62), 0, Math.PI * 2);
        g.fill();
        g.globalAlpha = fade * 0.5;
        g.fillStyle = '#ffffff';
        g.fillRect(Math.round(x) - 0.5, Math.round(y) - 0.5, 1.4, 1.4);
      } else {
        const px0 = Math.round(x);
        const py0 = Math.round(y);
        g.fillRect(px0, py0, p.size, p.size);
        // Top-left glint makes each mote read as a tiny crystal.
        if (p.size > 1) {
          g.fillStyle = 'rgba(255,255,255,0.55)';
          g.fillRect(px0, py0, 1, 1);
        }
      }
      // A small four-point sparkle on the freshest motes.
      if (p.star) {
        g.globalAlpha = fade * 0.55;
        g.fillStyle = '#ffffff';
        g.fillRect(Math.round(x) - 3, Math.round(y), 6, 1);
        g.fillRect(Math.round(x), Math.round(y) - 3, 1, 6);
      }
    }
    g.globalAlpha = 1;

    for (let i = 0; i < this.petals.length; i++) {
      const p = this.petals[i];
      if (p.on) this.drawPetal(g, p);
    }

    for (const s of this.sparks) {
      this.drawSpark(g, s);
    }

    // Bats draw over the sparks, so a swarm stays readable.
    for (const b of this.batSwarm) {
      const x = b.x;
      const y = GROUND_LINE - b.y;
      const fade = Math.min(1, (b.life - b.age) / 8);
      const flap = Math.sin(b.age * 0.6 + b.phase);
      const s = b.size + 1.5;
      softGlow(g, x, y - 1, 9 + b.size * 2, b.color, fade * 0.22);
      g.save();
      g.translate(Math.round(x), Math.round(y));
      g.globalAlpha = fade;
      // Two curved wings that beat and tilt with the flap.
      g.fillStyle = b.color;
      for (const side of [-1, 1]) {
        g.beginPath();
        g.moveTo(side * 0.6, -0.5);
        g.quadraticCurveTo(side * s * 0.9, -s * (1.5 + flap * 0.7), side * s * 1.9, -s * (0.8 + flap * 0.9));
        g.quadraticCurveTo(side * s * 1.25, -s * 0.1, side * s * 0.7, s * 0.3);
        g.closePath();
        g.fill();
      }
      // Bright body and a warm eye glint.
      g.fillStyle = '#1a0a12';
      g.beginPath();
      g.ellipse(0, 0, 1.7, 2.3, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ffd9a0';
      g.fillRect(-1, -1, 1, 1);
      g.fillRect(1, -1, 1, 1);
      g.restore();
    }
    g.globalAlpha = 1;

    this.drawShells(g);
    this.drawSakeDrops(g);
    this.drawClouds(g);
    this.drawFarm(g);

    for (const t of this.texts) {
      const a = t.age > t.dur - 8 ? (t.dur - t.age) / 8 : 1;
      const tx = Math.round(t.x);
      const ty = Math.round(GROUND_LINE - t.y);
      softGlow(g, tx, ty + 8, 34, t.color, a * 0.3);
      drawText(g, t.str, tx, ty, {
        color: t.color,
        align: 'center',
        shadow: '#14181b',
        alpha: a,
        scale: 1,
      });
    }
    this.drawComics(g);
  }

  drawGroundRings(g) {
    for (const r of this.groundRings) {
      if (r.age < 0) continue;
      const k = r.age / r.dur;
      const fade = 1 - k;
      const rx = (18 + k * 78) * r.power;
      const cx = r.x + r.dir * k * 20 * r.power;
      const cy = GROUND_LINE - 2;
      g.save();
      g.globalAlpha = fade * 0.75;
      g.strokeStyle = r.color;
      g.lineWidth = Math.max(1, 3.4 * (1 - k) * r.power);
      g.beginPath();
      g.ellipse(cx, cy, rx, rx * 0.22, 0, 0, Math.PI * 2);
      g.stroke();
      g.globalAlpha = fade * 0.38;
      g.fillStyle = r.color;
      g.beginPath();
      g.ellipse(cx, cy + 2, rx * 0.78, rx * 0.13, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  }

  drawWisps(g) {
    for (const w of this.wisps) {
      const k = Math.min(1, w.t / Math.max(1, w.dur));
      const e = k * k * (3 - 2 * k);
      const mx = (w.x0 + w.tx) / 2 + w.wob * 16;
      const my = (w.y0 + w.ty) / 2 - 24;
      const x = Math.round((1 - e) * (1 - e) * w.x0 + 2 * (1 - e) * e * mx + e * e * w.tx);
      const y = Math.round(GROUND_LINE - ((1 - e) * (1 - e) * w.y0 + 2 * (1 - e) * e * my + e * e * w.ty));
      const a = Math.sin(k * Math.PI);
      g.save();
      g.globalAlpha = Math.max(0, a);
      softGlow(g, x, y, 11, w.color, a * 0.5);
      // Paper-lantern flame: a gold teardrop with a pale core.
      g.fillStyle = w.color;
      g.beginPath();
      g.moveTo(x, y - 7);
      g.quadraticCurveTo(x + 5, y + 1, x, y + 4);
      g.quadraticCurveTo(x - 5, y + 1, x, y - 7);
      g.fill();
      g.fillStyle = '#fff8dc';
      g.beginPath();
      g.ellipse(x, y + 1, 1.6, 2.6, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  }

  // Farm kit: lasso ropes, hat-tip glints, then the pooled droplets, hay and
  // glint sparks. Everything sits in ground coordinates (y up from the floor).
  drawFarm(g) {
    for (const r of this.ropes) {
      const att = r.att || {};
      const def = r.def || {};
      const dir = att.facing || 1;
      const ax = Math.round(r.ax);
      const ay = Math.round(GROUND_LINE - r.ay);
      let bx = Math.round(def.x === undefined ? r.ax + dir * 70 : def.x - dir * 4);
      let by = Math.round(GROUND_LINE - ((def.y || 0) + 30));
      // While the pull runs the rope snaps taut; after it goes slack and fades.
      const taut = r.age <= r.hold ? 1 : 0;
      const fade = r.age > r.hold ? Math.max(0, 1 - (r.age - r.hold) / Math.max(1, r.dur - r.hold)) : 1;
      const mx = (ax + bx) / 2;
      const my = (ay + by) / 2 + (taut ? 3 : 10 + Math.sin(r.age * 0.5) * 3);
      g.save();
      g.globalAlpha = fade;
      g.lineCap = 'round';
      softGlow(g, bx, by, 16, r.color, 0.2 * fade);
      g.strokeStyle = '#3a2410';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(ax, ay);
      g.quadraticCurveTo(mx, my, bx, by);
      g.stroke();
      g.strokeStyle = r.color;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(ax, ay);
      g.quadraticCurveTo(mx, my, bx, by);
      g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.55)';
      g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(ax, ay - 1);
      g.quadraticCurveTo(mx, my - 1, bx, by - 1);
      g.stroke();
      // A small loop of rope closes on the foe.
      g.strokeStyle = r.color;
      g.lineWidth = 2;
      g.beginPath();
      g.ellipse(bx, by, 7, 5, 0, 0, Math.PI * 2);
      g.stroke();
      g.strokeStyle = '#3a2410';
      g.lineWidth = 1;
      g.beginPath();
      g.ellipse(bx, by, 7, 5, 0, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }
    for (const s of this.glints) {
      const k = s.age / s.dur;
      const cx = Math.round(s.x);
      const cy = Math.round(GROUND_LINE - s.y);
      const grow = Math.sin(Math.min(1, k * 2) * Math.PI * 0.5);
      const fade = 1 - Math.max(0, (k - 0.55) / 0.45);
      softGlow(g, cx, cy, 20 * grow + 6, s.color, 0.45 * fade);
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = Math.max(0, fade);
      g.fillStyle = s.color;
      // Four-point star: a long vertical ray and a shorter cross ray.
      const R = 16 * grow + 3;
      g.beginPath();
      g.moveTo(cx, cy - R);
      g.quadraticCurveTo(cx + 1.6, cy - 1.6, cx + R * 0.62, cy);
      g.quadraticCurveTo(cx + 1.6, cy + 1.6, cx, cy + R);
      g.quadraticCurveTo(cx - 1.6, cy + 1.6, cx - R * 0.62, cy);
      g.quadraticCurveTo(cx - 1.6, cy - 1.6, cx, cy - R);
      g.closePath();
      g.fill();
      g.fillStyle = '#ffffff';
      g.globalAlpha = Math.max(0, fade) * 0.9;
      g.beginPath();
      g.arc(cx, cy, 2 + 1.5 * grow, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    for (const b of this.farmBits) {
      if (!b.on) continue;
      const fade = Math.min(1, (b.life - b.age) / 5);
      const cx = Math.round(b.x);
      const cy = Math.round(GROUND_LINE - b.y);
      g.save();
      g.globalAlpha = Math.max(0, fade);
      if (b.kind === 0) {
        // Juice droplet: a round bead with a bright highlight.
        g.fillStyle = b.color;
        g.beginPath();
        g.ellipse(cx, cy, b.size, b.size * 0.88, b.rot * 0.3, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.75)';
        g.fillRect(cx - 1, cy - b.size + 1, 1, 1);
      } else if (b.kind === 1) {
        // Hay fleck: a short straw line that tumbles as it flies.
        g.translate(cx, cy);
        g.rotate(b.rot);
        g.strokeStyle = b.color;
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(-b.size, 0);
        g.lineTo(b.size, 0);
        g.stroke();
        g.strokeStyle = 'rgba(255,250,220,0.6)';
        g.lineWidth = 0.8;
        g.beginPath();
        g.moveTo(-b.size, -0.6);
        g.lineTo(b.size, -0.6);
        g.stroke();
      } else {
        // Glint spark: a tiny diamond of light.
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = b.color;
        const s = b.size + 1;
        g.beginPath();
        g.moveTo(cx, cy - s * 1.6);
        g.lineTo(cx + s * 0.7, cy);
        g.lineTo(cx, cy + s * 1.6);
        g.lineTo(cx - s * 0.7, cy);
        g.closePath();
        g.fill();
      }
      g.restore();
    }
  }

  drawSakeDrops(g) {
    for (const d of this.sakeDrops) {
      const fade = Math.min(1, (d.dur - d.age) / 6);
      const x = Math.round(d.x);
      const y = Math.round(GROUND_LINE - d.y);
      g.save();
      g.globalAlpha = Math.max(0, fade);
      g.fillStyle = d.color;
      g.beginPath();
      g.arc(x, y, d.size, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#fffdf0';
      g.fillRect(x - 1, y - 2, 1, 1);
      g.restore();
    }
  }

  drawClouds(g) {
    for (const c of this.clouds) {
      const k = c.age / c.dur;
      const fade = 1 - Math.max(0, (k - 0.62) / 0.38);
      const grow = 1 + Math.sin(Math.min(1, k * 2.4) * Math.PI * 0.5) * 0.35;
      const cx = c.x + c.dir * k * 18 * (c.drift || 0);
      const cy = GROUND_LINE - c.y - k * 6;
      g.save();
      g.globalAlpha = Math.max(0, Math.min(1, fade));
      // Outline pass, then the cream puffs, then a soft belly shadow.
      for (const pass of [0, 1]) {
        for (const p of c.puffs || []) {
          g.fillStyle = pass === 0 ? '#3a2a24' : p.col;
          const r = p.r * grow + (pass === 0 ? 2 : 0);
          g.beginPath();
          g.arc(Math.round(cx + p.x * grow), Math.round(cy + p.y * grow), r, 0, Math.PI * 2);
          g.fill();
        }
      }
      g.globalAlpha *= 0.35;
      g.fillStyle = '#e8b878';
      g.beginPath();
      g.ellipse(cx, cy + 10 * c.size, 26 * c.size * grow, 5 * c.size, 0, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = Math.max(0, Math.min(1, fade));
      // Bits spin out along arcs from the centre.
      for (const b of c.bits || []) {
        const a = b.a + k * b.spin * 5;
        const d = 8 + c.size * b.dist * (0.35 + k * 1.1);
        const bx = Math.round(cx + Math.cos(a) * d * c.dir);
        const by = Math.round(cy - 4 + Math.sin(a) * d * 0.8 - k * 8);
        g.save();
        g.translate(bx, by);
        g.rotate(k * b.spin * 12);
        g.fillStyle = '#3a2a24';
        if (b.kind === 'fist') {
          g.fillRect(-5, -4, 10, 8);
          g.fillStyle = b.col;
          g.fillRect(-4, -3, 8, 5);
          g.fillStyle = '#3a2a24';
          g.fillRect(4, -3, 3, 3);
        } else if (b.kind === 'gourd') {
          g.beginPath();
          g.arc(0, 2, 4, 0, Math.PI * 2);
          g.arc(0, -3, 2.4, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = b.col;
          g.beginPath();
          g.arc(0, 2, 2.8, 0, Math.PI * 2);
          g.arc(0, -3, 1.4, 0, Math.PI * 2);
          g.fill();
        } else {
          // Five-point star.
          g.beginPath();
          for (let i = 0; i < 10; i++) {
            const rr = i % 2 ? 2.8 : 6;
            const aa = -Math.PI / 2 + (i * Math.PI) / 5;
            const px2 = Math.cos(aa) * rr;
            const py2 = Math.sin(aa) * rr;
            if (i === 0) g.moveTo(px2, py2);
            else g.lineTo(px2, py2);
          }
          g.closePath();
          g.fill();
          g.fillStyle = b.col;
          g.beginPath();
          g.arc(0, 0, 2.6, 0, Math.PI * 2);
          g.fill();
        }
        g.restore();
      }
      g.restore();
    }
  }

  drawComics(g) {
    for (const c of this.comics) {
      const tx = Math.round(c.x);
      const ty = Math.round(GROUND_LINE - c.y - c.age * 0.55);
      const hold = c.age < c.hold;
      const t = c.age / c.dur;
      // Quick overshoot, settle, then shrink and fade at the end.
      const pop = hold ? 1.32 : c.age < c.hold + 6 ? 1.18 - ((c.age - c.hold) / 6) * 0.2 : 1;
      const out = t > 0.78 ? 1 - (t - 0.78) / 0.22 : 1;
      const alpha = Math.max(0, Math.min(1, out * 1.4));
      const rot = c.rot + Math.sin(c.age * 0.35) * 0.05;
      g.save();
      g.translate(tx, ty);
      g.rotate(rot);
      g.scale(pop, pop);
      g.globalAlpha = alpha;
      // A pale comic burst behind the word.
      if (hold || c.age < c.hold + 5) {
        g.globalAlpha = alpha * 0.5;
        g.fillStyle = '#fff3c4';
        g.beginPath();
        const spikes = 12;
        for (let i = 0; i < spikes * 2; i++) {
          const rr = i % 2 ? 19 : 27;
          const aa = (i * Math.PI) / spikes;
          const px2 = Math.cos(aa) * rr * (0.75 + c.str.length * 0.16);
          const py2 = Math.sin(aa) * rr * 0.62;
          if (i === 0) g.moveTo(px2, py2);
          else g.lineTo(px2, py2);
        }
        g.closePath();
        g.fill();
      }
      g.globalAlpha = alpha;
      // Thick dark outline by stamping offsets, then the bright fill.
      for (const [ox, oy] of [[-2, 0], [2, 0], [0, -2], [0, 2], [-2, -2], [2, 2], [-2, 2], [2, -2]]) {
        drawText(g, c.str, ox, oy, { color: '#1c1116', align: 'center', scale: c.scale });
      }
      drawText(g, c.str, 0, 0, { color: c.color, align: 'center', scale: c.scale });
      g.restore();
    }
  }

  drawSpark(g, s) {
    const t = s.age / s.dur;
    const grow = 1 + t * 2.6;
    const p = s.power * grow;
    const x = Math.round(s.x);
    const y = Math.round(GROUND_LINE - s.y);
    const fade = 1 - t;
    const color = s.guard ? '#d9f6ff' : s.color || '#ffe2a8';
    // Halo under the star: soft and colored, so hit frames stay readable.
    softGlow(g, x, y, 13 * p + 6, s.guard ? '#7fd8ee' : color, fade * 0.38);
    g.save();
    g.translate(x, y);
    g.rotate((s.age % 2 ? 1 : -1) * 0.06 + (s.guard ? 0.78 : 0));
    g.globalAlpha = fade;
    // Long cardinal flares, then shorter diagonal rays.
    const h = 6.5 * p;
    g.fillStyle = s.guard ? '#5fb9cc' : '#8e9aa2';
    g.fillRect(-h - 2, -1.5, h * 2 + 4, 3);
    g.fillRect(-1.5, -h - 2, 3, h * 2 + 4);
    g.fillStyle = color;
    g.fillRect(-h, -1, h * 2, 2);
    g.fillRect(-1, -h, 2, h * 2);
    const d = Math.round(3.4 * p);
    for (let i = 0; i < 4; i++) {
      const sx = i < 2 ? -1 : 1;
      const sy = i % 2 === 0 ? -1 : 1;
      for (let k = 0; k <= d; k++) {
        g.globalAlpha = fade * (0.75 - (k / (d + 1)) * 0.45);
        g.fillRect(sx * (k + 2), sy * (k + 2), 1.4, 1.4);
      }
    }
    // Colored core with a small white glint and a colored ring.
    g.globalAlpha = fade;
    g.fillStyle = s.guard ? '#bff0ff' : color;
    g.beginPath();
    g.arc(0, 0, 3.1 * Math.min(1.4, p * 0.8), 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = fade * 0.85;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(0, 0, 1.5 * Math.min(1.3, p * 0.75), 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = fade * 0.85;
    g.strokeStyle = color;
    g.lineWidth = 1.1;
    g.beginPath();
    g.arc(0, 0, 5.5 * Math.min(1.5, p * 0.75), 0, Math.PI * 2);
    g.stroke();
    g.restore();
    // A guard flash shows a small hexagonal shield crack.
    if (s.guard) {
      g.save();
      g.translate(x, y);
      g.globalAlpha = fade * 0.85;
      g.strokeStyle = '#d9f6ff';
      g.lineWidth = 1.4;
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.52;
        const rr = 9 + t * 14;
        const px = Math.cos(a) * rr;
        const py = Math.sin(a) * rr;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
      g.stroke();
      g.restore();
    }
    g.globalAlpha = 1;
  }

  drawArc(g, a) {
    const t = a.age / a.dur;
    const fade = Math.max(0, 1 - t);
    const r = a.r * (0.8 + t * 0.5);
    const cx = Math.round(a.x);
    const cy = Math.round(GROUND_LINE - a.y);
    softGlow(g, cx, cy, r + 12, rainbowAt(a.phase + 0.5), fade * 0.32 * a.alpha);
    g.save();
    g.translate(cx, cy);
    g.scale(a.dir, 1);
    g.globalCompositeOperation = 'lighter';
    g.lineCap = 'round';
    const start = -1.15 + t * 1.5;
    // Wide glow pass under the strands.
    for (let i = 0; i < RAINBOW.length; i++) {
      g.globalAlpha = 0.22 * fade * a.alpha;
      g.strokeStyle = rainbowAt(a.phase + i * 0.8);
      g.lineWidth = 7;
      g.beginPath();
      g.arc(0, 0, Math.max(2, r - i * 2.2), start + i * 0.06, start + i * 0.06 + 1.6);
      g.stroke();
    }
    // Crisp rainbow strands.
    for (let i = 0; i < RAINBOW.length; i++) {
      g.globalAlpha = 0.95 * fade * a.alpha;
      g.strokeStyle = rainbowAt(a.phase + i * 0.8);
      g.lineWidth = 2.6 - i * 0.16;
      g.beginPath();
      g.arc(0, 0, Math.max(2, r - i * 2.2), start + i * 0.06, start + i * 0.06 + 1.6);
      g.stroke();
    }
    // White leading edge on the outside of the sweep.
    g.globalAlpha = 0.8 * fade * a.alpha;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 1.4;
    g.beginPath();
    g.arc(0, 0, Math.max(2, r + 3), start + 0.2, start + 1.5);
    g.stroke();
    // Glints at the leading tip.
    g.fillStyle = '#ffffff';
    const tip = start + 1.5;
    for (let i = 0; i < 3; i++) {
      const rr = Math.max(2, r + 3 - i * 7);
      g.globalAlpha = fade * (0.9 - i * 0.25) * a.alpha;
      g.fillRect(Math.round(Math.cos(tip) * rr) - 1, Math.round(Math.sin(tip) * rr) - 1, 2 + (i === 0 ? 2 : 0), 2);
    }
    g.restore();
  }

  drawSlash(g, s) {
    if (!s || typeof s.color !== 'string' || !Number.isFinite(s.size) || s.size <= 0) return;
    const sz = Math.min(3, s.size);
    const t = s.age / s.dur;
    const fade = Math.max(0, 1 - t);
    const x = s.x;
    const y = GROUND_LINE - s.y;
    if (s.streak) {
      // A comet streak: faint tail, bright head.
      const w = 26 * s.size * (0.7 + t * 0.6);
      const h = 1.4 + s.size;
      const tx = x - s.dir * w * 0.15;
      const grd = g.createLinearGradient(tx, 0, tx + s.dir * w, 0);
      grd.addColorStop(0, 'rgba(255,255,255,0)');
      grd.addColorStop(0.55, s.color);
      grd.addColorStop(1, '#ffffff');
      g.save();
      g.globalAlpha = fade * 0.9;
      g.fillStyle = grd;
      g.fillRect(Math.min(tx, tx + s.dir * w), Math.round(y), w, Math.round(h));
      g.restore();
      g.globalAlpha = 1;
      return;
    }
    const R = 27 * sz * (0.55 + t * 0.75);
    const cx = Math.round(x);
    const cy = Math.round(y);
    softGlow(g, cx, cy, R * 1.1 + 5, s.color, fade * 0.3);
    g.save();
    g.translate(cx, cy);
    g.scale(s.dir, 1);
    g.globalCompositeOperation = 'lighter';
    g.lineCap = 'round';
    // Wide coloured crescent, crisp core, then a thin pale cutting edge ahead.
    const a0 = -0.95 + t * 0.25;
    const a1 = 0.95 + t * 0.1;
    g.globalAlpha = fade * 0.28;
    g.strokeStyle = s.color;
    g.lineWidth = 9 * sz * (1 - t * 0.5);
    g.beginPath();
    g.arc(0, 0, R, a0, a1);
    g.stroke();
    g.globalAlpha = fade * 0.85;
    g.lineWidth = 3.2 * sz * (1 - t * 0.4);
    g.beginPath();
    g.arc(0, 0, R, a0 + 0.08, a1 - 0.08);
    g.stroke();
    g.globalAlpha = fade * 0.45;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 1.1;
    g.beginPath();
    g.arc(0, 0, R + 2.5 * sz * 0.3, a0 + 0.2, a1 - 0.2);
    g.stroke();
    // Pixel chips flick off the arc.
    g.fillStyle = '#ffffff';
    for (let i = 0; i < 3; i++) {
      const ang = a0 + ((i + 0.5) / 3) * (a1 - a0);
      g.globalAlpha = fade * 0.5;
      g.fillRect(Math.round(Math.cos(ang) * (R + 4)), Math.round(Math.sin(ang) * (R + 4)), 2, 2);
    }
    g.restore();
    g.globalAlpha = 1;
  }

  // A frost arc: an icy crescent with crystal spikes and a cold glow.
  drawFrostArc(g, a) {
    const t = a.age / a.dur;
    const fade = Math.max(0, 1 - t);
    const r = a.r * (0.9 + t * 0.8);
    const cx = Math.round(a.x);
    const cy = Math.round(GROUND_LINE - a.y);
    softGlow(g, cx + a.dir * r * 0.4, cy, r + 10, '#bfefff', fade * 0.45 * a.alpha);
    g.save();
    g.translate(cx, cy);
    g.scale(a.dir, 1);
    g.globalCompositeOperation = 'lighter';
    g.lineCap = 'round';
    // Icy crescent: wide cold glow, crisp rim, white edge.
    g.globalAlpha = fade * 0.3 * a.alpha;
    g.strokeStyle = '#9fe8ff';
    g.lineWidth = 7;
    g.beginPath();
    g.arc(0, 0, r, -0.9, 0.9);
    g.stroke();
    g.globalAlpha = fade * 0.95 * a.alpha;
    g.strokeStyle = '#eaffff';
    g.lineWidth = 2.2;
    g.beginPath();
    g.arc(0, 0, r, -0.9, 0.9);
    g.stroke();
    g.globalAlpha = fade * 0.85 * a.alpha;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 1;
    g.beginPath();
    g.arc(0, 0, r + 2, -0.75, 0.75);
    g.stroke();
    // Crystal spikes along the crescent.
    for (let i = -2; i <= 2; i++) {
      const ang = i * 0.36 + (i % 2 ? t * 0.12 : 0);
      const sx = Math.cos(ang) * r;
      const sy = Math.sin(ang) * r;
      const sp = (i === 0 ? 7 : 5) * (1 - t * 0.4);
      g.globalAlpha = fade * a.alpha;
      g.fillStyle = '#cfefff';
      g.beginPath();
      g.moveTo(sx - Math.sin(ang) * sp, sy + Math.cos(ang) * sp);
      g.lineTo(sx + Math.cos(ang) * sp * 0.9, sy + Math.sin(ang) * sp * 0.9);
      g.lineTo(sx + Math.sin(ang) * sp, sy - Math.cos(ang) * sp);
      g.lineTo(sx - Math.cos(ang) * sp * 0.5, sy - Math.sin(ang) * sp * 0.5);
      g.closePath();
      g.fill();
      g.fillStyle = '#ffffff';
      g.fillRect(sx - 1, sy - 1, 2, 2);
    }
    g.restore();
  }

  // A turning ice ribbon: a ring that orbits and stretches.
  drawRibbon(g, r) {
    const t = r.age / r.dur;
    const fade = Math.max(0, 1 - t);
    const rad = r.r * (0.7 + t * 0.6);
    const cx = Math.round(r.x);
    const cy = Math.round(GROUND_LINE - r.y);
    softGlow(g, cx, cy, rad + 14, r.color, fade * 0.4);
    g.save();
    g.translate(cx, cy);
    g.globalCompositeOperation = 'lighter';
    g.lineCap = 'round';
    // Glow arcs behind each icy strand.
    for (let i = 0; i < 3; i++) {
      const start = r.age * 0.4 * r.dir + i * 2.1;
      g.globalAlpha = fade * (0.22 - i * 0.05);
      g.strokeStyle = r.color;
      g.lineWidth = 7 - i;
      g.beginPath();
      g.ellipse(0, 0, Math.max(1, rad - i * 5), Math.max(0.5, (rad - i * 5) * 0.55 * r.tilt), 0, start, start + 1.3);
      g.stroke();
    }
    // Crisp strands: white lead, then colour.
    for (let i = 0; i < 3; i++) {
      const start = r.age * 0.4 * r.dir + i * 2.1;
      g.globalAlpha = fade * (0.9 - i * 0.22);
      g.strokeStyle = i === 0 ? '#ffffff' : r.color;
      g.lineWidth = 3 - i * 0.6;
      g.beginPath();
      g.ellipse(0, 0, Math.max(1, rad - i * 5), Math.max(0.5, (rad - i * 5) * 0.55 * r.tilt), 0, start, start + 1.3);
      g.stroke();
    }
    g.globalAlpha = fade * 0.5;
    g.strokeStyle = r.color;
    g.lineWidth = 1;
    g.beginPath();
    g.ellipse(0, 0, rad + 4, (rad + 4) * 0.5 * r.tilt, 0, 0, Math.PI * 2);
    g.stroke();
    // A few frost flecks orbit the ribbon.
    g.fillStyle = '#ffffff';
    for (let i = 0; i < 4; i++) {
      const a = r.age * 0.22 * r.dir + i * 1.6;
      g.globalAlpha = fade * 0.8;
      g.fillRect(Math.cos(a) * (rad + 6) - 1, Math.sin(a) * (rad + 6) * 0.5 * r.tilt - 1, 2, 2);
    }
    g.restore();
  }

  // The hammer: a haft from the hands to the head, and a faceted block of ice.
  drawHammer(g, h) {
    const t = h.age / h.dur;
    // Wind up behind the shoulder, then slam through the ground.
    const swing = t < 0.35 ? -1.2 * (t / 0.35) : -1.2 + ((t - 0.35) / 0.65) * 2.6;
    const cx = Math.round(h.x - h.dir * 34);
    const cy = GROUND_LINE - h.y - 40;
    const len = 54;
    softGlow(g, cx + h.dir * len, cy, 40, h.color, 0.35 + t * 0.25);
    g.save();
    g.translate(cx, cy);
    g.rotate(swing * h.dir);
    // Haft with a wrapped grip and a bright top edge.
    g.fillStyle = '#5d3f28';
    g.fillRect(0, -3, len, 6);
    g.fillStyle = '#8a6240';
    g.fillRect(0, -3, len, 3);
    g.fillStyle = '#c9a36a';
    g.fillRect(0, -3, len, 1);
    g.fillStyle = '#3c2718';
    for (let i = 0; i < 4; i++) g.fillRect(6 + i * 9, -3, 2, 6);
    // Head.
    g.translate(len, 0);
    const headGrd = g.createLinearGradient(-12, -20, 14, 20);
    headGrd.addColorStop(0, '#ffffff');
    headGrd.addColorStop(0.35, h.color);
    headGrd.addColorStop(1, '#5fa9c9');
    g.fillStyle = headGrd;
    g.fillRect(-12, -20, 26, 40);
    g.fillStyle = 'rgba(255,255,255,0.85)'; 
    g.fillRect(-12, -20, 26, 4);
    g.fillRect(-12, -20, 4, 40);
    g.fillStyle = 'rgba(80,150,190,0.5)';
    g.fillRect(6, -20, 8, 40);
    // Facets and a crack, so the head reads as a block of ice, not a slab.
    g.fillStyle = 'rgba(255,255,255,0.4)';
    g.beginPath();
    g.moveTo(-12, -2);
    g.lineTo(2, -20);
    g.lineTo(2, -6);
    g.lineTo(-12, 10);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.95)';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(2, -18);
    g.lineTo(-3, -2);
    g.lineTo(4, 8);
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.fillRect(-6, -14, 3, 24);
    g.fillStyle = '#ffffff';
    g.fillRect(9, -8, 2, 2);
    g.restore();
    // Cold impact glow and floor frost as the head lands.
    if (t > 0.55) {
      const k = (t - 0.55) / 0.45;
      softGlow(g, h.x, GROUND_LINE - h.y - 6, 46 + k * 30, '#cfefff', (1 - k) * 0.8);
      g.globalAlpha = (1 - k) * 0.8;
      g.fillStyle = '#ffffff';
      g.fillRect(Math.round(h.x) - 28, GROUND_LINE - h.y - 8, 56, 4);
      g.fillStyle = '#bfefff';
      for (let i = 0; i < 5; i++) {
        const sx = h.x + (i - 2) * (10 + k * 12);
        g.fillRect(Math.round(sx), GROUND_LINE - h.y - 4 - (i % 2) * 3, 2, 6);
      }
      g.globalAlpha = 1;
    }
  }

  // ------------------------------------------------------------ shot helpers
  // Effects a cinematic shot can call by name. The particle helpers above
  // (ring, hitSpark, speedLines, starBurst, iceShard, iceSplash, afterimage,
  // impactFrame, text) are reused by the gallery and by the shot player.

  // Screen-space letterbox. w and h are the target space, so the same call
  // works on the 480x270 buffer and on the 960x540 overlay.
  letterbox(g, w, h, bar, alpha = 1) {
    const b = Math.round(bar);
    if (b <= 0) return;
    g.save();
    g.globalAlpha = alpha;
    g.fillStyle = '#060708';
    g.fillRect(0, 0, w, b);
    g.fillRect(0, h - b, w, b);
    g.restore();
  }

  // A character cut-in: a slanted band, a silhouette bust in the fighter's
  // colour, the move name and a short line under it.
  cutIn(g, x, y, w, h, o) {
    const color = (o && o.color) || '#ffd25e';
    const name = (o && o.name) || 'LEVEL 3';
    const sub = (o && o.sub) || '';
    const slide = (o && o.slide) || 0;
    // The name text scales, so a smaller band can still use this helper.
    const scale = (o && o.scale) || 3;
    const off = 1 - slide;
    g.save();
    g.beginPath();
    g.moveTo(x, y + h * off);
    g.lineTo(x + w - 34, y + h * off);
    g.lineTo(x + w, y + h);
    g.lineTo(x, y + h);
    g.closePath();
    g.fillStyle = 'rgba(6,8,12,0.9)';
    g.fill();
    g.strokeStyle = color;
    g.lineWidth = 2;
    g.stroke();
    // Two speed stripes inside the band.
    g.globalAlpha = 0.22;
    g.fillStyle = color;
    for (let i = 0; i < 3; i++) {
      g.fillRect(x + 96 + i * 18, y + h * off + 8, 4, h - 16);
    }
    g.globalAlpha = 1;
    // A bust: head, shoulders and a hard highlight.
    const bx = x + 54;
    const by = y + h - 8;
    g.fillStyle = color;
    g.beginPath();
    g.arc(bx, by - h * 0.62, h * 0.2, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(bx - h * 0.3, by);
    g.lineTo(bx - h * 0.16, by - h * 0.36);
    g.lineTo(bx + h * 0.16, by - h * 0.36);
    g.lineTo(bx + h * 0.3, by);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.5)';
    g.fillRect(bx - 3, by - h * 0.8, 6, h * 0.16);
    drawText(g, name, x + 128, y + h * off + 14, {
      scale,
      color: '#f7f9fa',
      shadow: '#000000',
    });
    if (sub) {
      drawText(g, sub, x + 130, y + h * off + h - 22, {
        scale: 1,
        color,
        shadow: '#000000',
      });
    }
    g.restore();
  }

  // Magic circles: glowing rings, a rotating dashed halo, a polygon and a
  // soft core, turned by rot. y is height above the floor.
  magicCircle(g, x, y, r, o) {
    const colors = (o && o.colors) || RAINBOW;
    const rot = (o && o.rot) || 0;
    const n = (o && o.n) || colors.length;
    const alpha = (o && o.alpha) === undefined ? 0.85 : o.alpha;
    const cx = Math.round(x);
    const cy = GROUND_LINE - y;
    softGlow(g, cx, cy, r * 1.3, colors[0], alpha * 0.4);
    g.save();
    g.translate(cx, cy);
    // A faint tinted disc inside the circle.
    const disc = g.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
    disc.addColorStop(0, 'rgba(255,255,255,0.05)');
    disc.addColorStop(0.75, 'rgba(255,255,255,0.03)');
    disc.addColorStop(1, 'rgba(255,255,255,0)');
    g.globalAlpha = alpha;
    g.fillStyle = disc;
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.fill();
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.rotate(rot);
    g.lineCap = 'round';
    // Glowing rings with a bright core line.
    for (let i = 0; i < colors.length; i++) {
      const rr = r * (0.62 + (i / colors.length) * 0.38);
      g.globalAlpha = alpha * 0.22;
      g.strokeStyle = colors[i];
      g.lineWidth = 5;
      g.beginPath();
      g.arc(0, 0, rr, 0, Math.PI * 2);
      g.stroke();
      g.globalAlpha = alpha;
      g.lineWidth = 1.8;
      g.beginPath();
      g.arc(0, 0, rr, 0, Math.PI * 2);
      g.stroke();
    }
    // Rotating dashed halo outside the rings.
    g.strokeStyle = colors[0];
    g.lineWidth = 2;
    for (let i = 0; i < 12; i++) {
      const a0 = (i / 12) * Math.PI * 2;
      g.globalAlpha = alpha * 0.7;
      g.beginPath();
      g.arc(0, 0, r * 1.06, a0, a0 + 0.24);
      g.stroke();
    }
    // Spokes of the polygon, with a star glint at each point.
    g.lineWidth = 1.2;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const b = ((i + 1) / n) * Math.PI * 2;
      g.strokeStyle = colors[i % colors.length];
      g.globalAlpha = alpha * 0.8;
      g.beginPath();
      g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      g.lineTo(Math.cos(b) * r, Math.sin(b) * r);
      g.stroke();
      const vx = Math.cos(a) * r;
      const vy = Math.sin(a) * r;
      g.fillStyle = colors[i % colors.length];
      g.globalAlpha = alpha;
      g.fillRect(vx - 2, vy - 2, 4, 4);
      g.fillStyle = '#ffffff';
      g.fillRect(vx - 0.8, vy - 0.8, 1.6, 1.6);
      g.globalAlpha = alpha * 0.5;
      g.fillRect(vx - 5, vy - 0.6, 10, 1.2);
      g.fillRect(vx - 0.6, vy - 5, 1.2, 10);
    }
    // Inner triangle for the larger circles.
    if (n >= 3) {
      g.globalAlpha = alpha * 0.5;
      g.strokeStyle = colors[1 % colors.length];
      g.lineWidth = 1;
      g.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 - Math.PI / 2;
        const px = Math.cos(a) * r * 0.86;
        const py = Math.sin(a) * r * 0.86;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
      g.stroke();
    }
    g.restore();
    // A soft pulsing core.
    g.save();
    g.globalCompositeOperation = 'lighter';
    const core = g.createRadialGradient(0, 0, 0, 0, 0, r * 0.4);
    core.addColorStop(0, colors[0]);
    core.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = alpha * 0.5;
    g.fillStyle = core;
    g.beginPath();
    g.arc(0, 0, r * 0.4, 0, Math.PI * 2);
    g.fill();
    g.restore();
    g.restore();
  }

  // A ring of yin-yang orbs, spun by spin. y is height above the floor.
  orbRing(g, x, y, n, r, spin, alpha = 1) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + spin;
      drawOrb(g, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.72, 6, alpha, spin * 2 + i);
    }
  }

  // One rainbow beam: six bands round a white core, with a hot flare at the
  // muzzle. x is world x, y is screen y, dir is 1 or -1, grow is 0..1.
  beam(g, x, y, dir, len, grow, t) {
    if (grow <= 0) return;
    const H = 118 * grow;
    const bands = BEAM_COLORS;
    const bh = H / bands.length;
    g.save();
    g.translate(Math.round(x), Math.round(y));
    g.scale(dir, 1);
    // Wide soft halo around the whole beam.
    const halo = g.createLinearGradient(0, 0, len, 0);
    halo.addColorStop(0, 'rgba(255,255,255,0.28)');
    halo.addColorStop(0.7, 'rgba(255,255,255,0.12)');
    halo.addColorStop(1, 'rgba(255,255,255,0)');
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = halo;
    g.fillRect(0, -H * 0.78, len, H * 1.56);
    g.restore();
    // Bands shimmer by a small wave, so the beam reads as flowing energy.
    for (let i = 0; i < bands.length; i++) {
      const c = bands[(i + Math.floor(t * 0.14)) % bands.length];
      g.globalAlpha = 0.92 * grow;
      g.fillStyle = c;
      const wave = Math.sin(t * 0.3 + i * 0.9) * 2 * grow;
      g.fillRect(0, -H / 2 + bh * i + wave * 0.2, len, bh + 1);
    }
    // Bright top and bottom rims.
    g.globalAlpha = 0.95 * grow;
    g.fillStyle = '#ffffff';
    g.fillRect(0, -H / 2, len, 2.2);
    g.fillRect(0, H / 2 - 2.2, len, 2.2);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.25 * grow;
    g.fillStyle = bands[(Math.floor(t * 0.1) + 2) % bands.length];
    g.fillRect(0, -H / 2, len, H);
    g.globalAlpha = 0.95 * grow;
    g.fillStyle = '#ffffff';
    g.fillRect(0, -5 * grow, len, 10 * grow);
    g.globalAlpha = 0.3 * grow;
    g.fillRect(0, -13 * grow, len, 26 * grow);
    // Streaks of light race down the beam.
    for (let i = 0; i < 24; i++) {
      const px = (i * 71 + t * 11) % len;
      const py = -H / 2 + ((i * 37) % Math.max(1, Math.round(H)));
      g.fillStyle = i % 2 ? '#ffffff' : RAINBOW[(i + Math.floor(t * 0.2)) % RAINBOW.length];
      const s = i % 3 === 0 ? 4 : 2;
      g.globalAlpha = 0.9 * grow;
      g.fillRect(px, py, s, s);
      if (i % 4 === 0) g.fillRect(px - 6, py + 1, 6, 1);
    }
    // Rainbow pulse rings travel along the beam.
    g.globalAlpha = 0.55 * grow;
    for (let i = 0; i < 6; i++) {
      const rx = (t * 14 + i * (len / 6)) % len;
      g.strokeStyle = RAINBOW[(i + Math.floor(t * 0.2)) % RAINBOW.length];
      g.lineWidth = 2.2;
      g.beginPath();
      g.ellipse(rx, 0, 6 + (i % 2) * 4, H * 0.5, 0, 0, Math.PI * 2);
      g.stroke();
    }
    // Muzzle flare: stacked petals of light.
    for (let i = bands.length - 1; i >= 0; i--) {
      g.globalAlpha = (0.36 - i * 0.045) * grow;
      g.fillStyle = bands[i];
      g.beginPath();
      const fr = Math.max(1, (30 - i * 3.4) * grow + Math.sin(t * 0.5 + i) * 2.4);
      g.arc(0, 0, fr, 0, Math.PI * 2);
      g.fill();
    }
    // Spikes on the muzzle.
    g.globalAlpha = 0.7 * grow;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 1.6;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + t * 0.06;
      const r0 = 12 * grow;
      const r1 = (20 + (i % 2) * 10) * grow + Math.sin(t * 0.4 + i) * 3;
      g.beginPath();
      g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
      g.stroke();
    }
    g.globalAlpha = 0.95 * grow;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(0, 0, 11 * grow, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  // A held freeze frame: a cold wash, hard white edges and corner brackets.
  // t is the frame count; color is the tint of the frame.
  holdFrame(g, w, h, t, color = '#ffffff') {
    const pulse = 0.75 + 0.25 * Math.sin(t * 0.4);
    g.save();
    g.globalAlpha = 0.16 * pulse;
    g.fillStyle = color;
    g.fillRect(0, 0, w, h);
    g.globalAlpha = 0.5 * pulse;
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, 2);
    g.fillRect(0, h - 2, w, 2);
    g.fillRect(0, 0, 2, h);
    g.fillRect(w - 2, 0, 2, h);
    // Corner brackets.
    g.globalAlpha = 0.9;
    const m = 14;
    const s = 26;
    g.fillRect(m, m, s, 2);
    g.fillRect(m, m, 2, s);
    g.fillRect(w - m - s, m, s, 2);
    g.fillRect(w - m, m, 2, s);
    g.fillRect(m, h - m, s, 2);
    g.fillRect(m, h - m - s, 2, s);
    g.fillRect(w - m - s, h - m, s, 2);
    g.fillRect(w - m, h - m - s, 2, s);
    g.restore();
  }

  // A heavy shockwave ring: a bright core with two slower bands behind it.
  // y is height above the floor.
  shockwave(g, x, y, r, color = '#ffd25e', alpha = 1) {
    if (r <= 1) return;
    const cx = Math.round(x);
    const cy = GROUND_LINE - y;
    softGlow(g, cx, cy, r * 1.3 + 14, color, alpha * 0.35);
    g.save();
    g.translate(cx, cy);
    g.globalCompositeOperation = 'lighter';
    // Outer glow band, four crisp rings and rim sparkles.
    g.globalAlpha = alpha * 0.16;
    g.strokeStyle = color;
    g.lineWidth = 14;
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.stroke();
    for (let i = 0; i < 4; i++) {
      g.globalAlpha = alpha * (0.62 - i * 0.13);
      g.strokeStyle = i === 0 ? '#ffffff' : color;
      g.lineWidth = 3.2 - i * 0.6;
      g.beginPath();
      // A small ring must not pass a negative radius to arc().
      g.arc(0, 0, Math.max(1, r - i * 7), 0, Math.PI * 2);
      g.stroke();
    }
    g.fillStyle = '#ffffff';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + r * 0.01;
      g.globalAlpha = alpha * (i % 2 ? 0.8 : 0.45);
      g.fillRect(Math.round(Math.cos(a) * r) - 1, Math.round(Math.sin(a) * r) - 1, 2, 2);
    }
    g.restore();
  }

  // A deterministic shatter: shards fly out from the point as t grows, so the
  // same frame always looks the same. y is height above the floor.
  shatter(g, x, y, n, spread, t, color = '#bfefff') {
    const cx = Math.round(x);
    const cy = GROUND_LINE - y;
    g.save();
    g.translate(cx, cy);
    // A white core and cold halo for the first frames, so the break reads at once.
    if (t < 10) {
      softGlow(g, 0, 0, 24 + t * 4, color, 0.7 * (1 - t / 10));
      g.globalAlpha = 0.85 * (1 - t / 10);
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(0, 0, 12 + t * 3, 0, Math.PI * 2);
      g.fill();
    }
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996;
      const sp = 0.6 + (i % 5) * 0.18;
      const d = 6 + t * sp * 3.2;
      const size = Math.max(2, 9 - t * 0.08) * (1 + (i % 3) * 0.45);
      const fade = Math.max(0, 1 - t * 0.014) * (i % 2 ? 0.85 : 1);
      g.save();
      g.translate(Math.cos(a) * d, Math.sin(a) * d * 0.75 + t * t * 0.012);
      g.rotate(a + t * 0.04);
      g.globalAlpha = fade;
      g.fillStyle = i % 4 === 0 ? '#ffffff' : color;
      g.beginPath();
      g.moveTo(0, -size);
      g.lineTo(size * 0.62, size);
      g.lineTo(-size * 0.5, size * 0.8);
      g.closePath();
      g.fill();
      // Bright facet and glint on each shard.
      g.globalAlpha = fade * 0.55;
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.moveTo(0, -size);
      g.lineTo(size * 0.62, size);
      g.lineTo(0, size * 0.25);
      g.closePath();
      g.fill();
      g.globalAlpha = fade * 0.8;
      g.fillRect(-0.6, -size * 0.7, 1.2, size * 1.2);
      g.restore();
    }
    g.restore();
  }

  // A chalkboard popup: dark green board, wood frame, chalk lines and text.
  // o = { text, sub, color, alpha }.
  chalkboard(g, x, y, w, h, o) {
    const color = (o && o.color) || '#eaf6e8';
    const alpha = (o && o.alpha) === undefined ? 1 : o.alpha;
    g.save();
    g.globalAlpha = alpha;
    g.fillStyle = '#5a3a20';
    g.fillRect(x - 6, y - 6, w + 12, h + 12);
    g.fillStyle = '#6f4a28';
    g.fillRect(x - 6, y - 6, w + 12, 3);
    g.fillStyle = '#1d3a2c';
    g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(255,255,255,0.04)';
    for (let i = 0; i < 6; i++) g.fillRect(x + 6, y + 10 + i * (h / 6), w - 12, 1);
    if (o && o.text) {
      drawText(g, o.text, x + w / 2, y + h * 0.28, {
        scale: 3,
        color,
        align: 'center',
        shadow: 'rgba(0,0,0,0.35)',
      });
    }
    if (o && o.sub) {
      drawText(g, o.sub, x + w / 2, y + h * 0.62, {
        scale: 2,
        color,
        align: 'center',
      });
    }
    // A chalk circle and arrow, as if someone worked it out on the board.
    g.strokeStyle = color;
    g.globalAlpha = alpha * 0.65;
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(x + w * 0.78, y + h * 0.7, 22, 14, -0.3, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.moveTo(x + w * 0.3, y + h * 0.78);
    g.lineTo(x + w * 0.5, y + h * 0.74);
    g.lineTo(x + w * 0.46, y + h * 0.68);
    g.stroke();
    g.restore();
  }

  drawFlash(g) {
    if (this.flash > 0.01) {
      g.globalAlpha = Math.min(0.45, this.flash);
      g.fillStyle = this.flashColor;
      g.fillRect(0, 0, g.canvas.width, g.canvas.height);
      g.globalAlpha = 1;
    }
  }

  drawRush(g, r) {
    const pal = r.pal || PAINT_PALETTES.rush;
    const t = r.age / r.dur;
    const fade = Math.max(0, 1 - t);
    const cy = GROUND_LINE - r.y;
    const len = (52 + (r.power || 1) * 44) * (0.65 + t * 0.5);
    g.save();
    g.translate(Math.round(r.x), Math.round(cy));
    g.scale(r.dir, 1);
    if (r.kind === 'charge') {
      // Energy pulled inward toward the fighter as Drive Impact winds up.
      g.globalCompositeOperation = 'lighter';
      g.strokeStyle = pal.hot;
      g.lineCap = 'round';
      for (let i = 0; i < 5; i++) {
        const y = -30 + i * 14 + Math.sin((r.seed + r.age) * 0.7 + i) * 4;
        const start = -len * (0.7 + (i % 3) * 0.15);
        g.globalAlpha = fade * 0.5;
        g.lineWidth = 2.5;
        g.beginPath();
        g.moveTo(start, y);
        g.lineTo(start + len * 0.55, y * 0.8);
        g.stroke();
      }
      g.restore();
      return;
    }
    // Soft additive glow under the ribbons.
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) {
      const oy = -24 + i * 12 + (hash01(r.seed, i) - 0.5) * 6;
      const length = len * (0.75 + hash01(r.seed, i + 10) * 0.55);
      const width = (12 + hash01(r.seed, i + 20) * 12) * (r.power || 1) * (0.45 + fade * 0.55);
      g.globalAlpha = fade * 0.2;
      g.fillStyle = i % 2 ? pal.main : pal.accent;
      g.beginPath();
      g.moveTo(4, oy - width * 0.5);
      g.lineTo(-length, oy);
      g.lineTo(4, oy + width * 0.5);
      g.closePath();
      g.fill();
    }
    g.restore();
    // Long tapered paint ribbons streaming behind the dash.
    for (let i = 0; i < 5; i++) {
      const oy = -24 + i * 12 + (hash01(r.seed, i) - 0.5) * 6;
      const length = len * (0.75 + hash01(r.seed, i + 10) * 0.55);
      const width = (6 + hash01(r.seed, i + 20) * 9) * (r.power || 1) * (0.45 + fade * 0.55);
      const wob = (hash01(r.seed, i + 30) - 0.5) * 14;
      g.globalAlpha = fade * (i % 2 === 0 ? 0.8 : 0.62);
      g.fillStyle = i % 4 === 0 ? pal.hot : i % 4 === 1 ? pal.main : i % 4 === 2 ? pal.deep : pal.accent;
      g.beginPath();
      g.moveTo(6, oy - width * 0.45);
      g.quadraticCurveTo(-length * 0.45, oy + wob - width * 0.35, -length, oy + wob * 0.4);
      g.lineTo(-length * 0.72, oy + wob + width * 0.15);
      g.quadraticCurveTo(-length * 0.32, oy + width * 0.5, 4, oy + width * 0.45);
      g.closePath();
      g.fill();
    }
    g.globalAlpha = fade * 0.85;
    g.strokeStyle = pal.light;
    g.lineWidth = 2;
    g.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const oy = -18 + i * 16;
      g.beginPath();
      g.moveTo(-4, oy);
      g.lineTo(-len * (0.8 + i * 0.12), oy + (i - 1) * 4);
      g.stroke();
    }
    g.restore();
  }

  drawPaint(g, p) {
    const t = p.age / p.dur;
    const grow = t < 0.2 ? t / 0.2 : 1;
    const fade = t < 0.2 ? 1 : Math.pow(Math.max(0, 1 - (t - 0.2) / 0.8), 1.25);
    if (!(fade > 0.01)) return;
    const pal = p.pal;
    const sc = p.power * (0.72 + grow * 0.42);
    const cx = p.x + p.dir * (4 + t * p.power * 18);
    const cy = GROUND_LINE - p.y;
    g.save();
    g.translate(Math.round(cx), Math.round(cy));
    g.scale(p.dir, 1);
    const N = 14 + Math.round(4 * p.power);
    const R = 25 * sc;
    // Additive glow behind the splash, so the paint lights the air around it.
    const aura = glowTex(pal.main);
    if (aura) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = fade * 0.4;
      g.drawImage(aura, -R * 4.2, -R * 3.4, R * 8.4, R * 6.8);
      g.restore();
    }
    // Two passes of jagged brush streaks: a dark offset shadow, then colour.
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < N; i++) {
        const u = hash01(p.seed, i);
        const v = hash01(p.seed, i + 31);
        const w = hash01(p.seed, i + 67);
        const ang = -1.18 + u * 2.36;
        const len = (38 + v * 92) * sc * (pass === 0 ? 1.16 : 1);
        const r0 = 6 + w * 14 * sc;
        const width = (5 + hash01(p.seed, i + 95) * 9) * p.power * (0.5 + grow * 0.5);
        const dx = Math.cos(ang);
        const dy = Math.sin(ang);
        const nx = -dy;
        const ny = dx;
        const tipX = dx * len;
        const tipY = dy * len;
        const midX = dx * len * 0.56 + nx * (w - 0.5) * 16;
        const midY = dy * len * 0.56 + ny * (w - 0.5) * 16;
        g.fillStyle = pass === 0 ? pal.dark : i % 5 === 0 ? pal.hot : i % 3 === 0 ? pal.accent : i % 2 ? pal.main : pal.deep;
        g.globalAlpha = fade * (pass === 0 ? 0.5 : 0.86);
        g.beginPath();
        g.moveTo(dx * r0 + nx * width * 0.55, dy * r0 + ny * width * 0.55);
        g.lineTo(midX + nx * width * 0.42, midY + ny * width * 0.42);
        g.lineTo(tipX, tipY);
        g.lineTo(midX - nx * width * 0.28, midY - ny * width * 0.28);
        g.lineTo(dx * r0 - nx * width * 0.45, dy * r0 - ny * width * 0.45);
        g.closePath();
        g.fill();
      }
    }
    // Main paint blob, bright core and a white brush glint.
    g.globalAlpha = fade * 0.94;
    g.fillStyle = pal.dark;
    paintBlob(g, R * 1.18, R * 0.92, p.seed + 1, 18, 0.2);
    g.fillStyle = pal.main;
    paintBlob(g, R, R * 0.72, p.seed + 2, 18, 0.4);
    g.fillStyle = pal.hot;
    g.globalAlpha = fade * 0.82;
    paintBlob(g, R * 0.62, R * 0.44, p.seed + 3, 14, 0.8);
    g.globalAlpha = fade * 0.9;
    g.fillStyle = pal.light;
    g.beginPath();
    g.ellipse(-R * 0.22, -R * 0.2, R * 0.34, R * 0.11, -0.5, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.ellipse(R * 0.16, R * 0.14, R * 0.2, R * 0.06, -0.65, 0, Math.PI * 2);
    g.fill();
    // Flying droplets.
    const drops = 12 + Math.round(6 * p.power);
    for (let i = 0; i < drops; i++) {
      const a = hash01(p.seed, i + 150) * Math.PI * 2;
      const dist = (24 + hash01(p.seed, i + 190) * 90) * sc * (0.45 + t * 0.85);
      const dr = (1.6 + hash01(p.seed, i + 230) * 4.2) * p.power * (1 - t * 0.35);
      const px = Math.cos(a) * (dist + 8);
      const py = Math.sin(a) * dist * 0.78;
      g.globalAlpha = fade * (0.85 - (i % 3) * 0.12);
      g.fillStyle = i % 4 === 0 ? pal.hot : i % 4 === 1 ? pal.main : i % 4 === 2 ? pal.deep : pal.light;
      g.beginPath();
      g.ellipse(px, py, dr, dr * 0.68, a, 0, Math.PI * 2);
      g.fill();
    }
    // Sharp white slash lines through the splash.
    g.globalAlpha = fade * 0.75;
    g.strokeStyle = pal.light;
    g.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const a = -0.9 + hash01(p.seed, i + 300) * 1.8;
      const l = (44 + hash01(p.seed, i + 310) * 56) * sc;
      g.lineWidth = (1.5 + hash01(p.seed, i + 320) * 2) * p.power;
      g.beginPath();
      g.moveTo(Math.cos(a) * 10, Math.sin(a) * 10);
      g.lineTo(Math.cos(a) * l, Math.sin(a) * l);
      g.stroke();
    }
    // A quick shock ring races outward from the impact.
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = fade * 0.35;
    g.strokeStyle = pal.light;
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(0, 0, R * (1.2 + t * 2.2), R * (0.9 + t * 1.6), 0, 0, Math.PI * 2);
    g.stroke();
    g.restore();
    g.restore();
  }

  clear() {
    this.particles.length = 0;
    this.sparks.length = 0;
    this.texts.length = 0;
    this.rings.length = 0;
    this.after.length = 0;
    this.arcs.length = 0;
    this.slashes.length = 0;
    this.batSwarm.length = 0;
    this.gateFx.length = 0;
    this.chains.length = 0;
    this.whips.length = 0;
    this.ice.length = 0;
    this.ribbons.length = 0;
    this.hammers.length = 0;
    this.rain.length = 0;
    this.snow.length = 0;
    this.inkStamps.length = 0;
    this.qiRibbons.length = 0;
    this.ripples.length = 0;
    this.faintRings.length = 0;
    this.metalRings.length = 0;
    this.cracks.length = 0;
    this.dragons.length = 0;
    this.paint.length = 0;
    this.rushes.length = 0;
    this.comics.length = 0;
    this.clouds.length = 0;
    for (const b of this.farmBits) b.on = false;
    this.farmActive = 0;
    this.ropes.length = 0;
    this.glints.length = 0;
    this.sakeDrops.length = 0;
    this.groundRings.length = 0;
    this.wisps.length = 0;
    this.shells.length = 0;
    this.weather = 0;
    for (let i = 0; i < this.petals.length; i++) this.petals[i].on = false;
    this.petalActive = 0;
    this.flash = 0;
    this.flashCooldown = 0;
    for (let i = 0; i < this.lightPool.length; i++) this.lightPool[i].on = false;
  }
}

// A swirling orb of spirit energy: milky gold and violet bands, tiny sake
// gourds and oni faces drifting inside, a bright core and a thin halo.
// World pixels, centre at (cx, cy) with y measured up from the floor.
export function drawSpiritOrb(g, cx, cy, radius, t, def = {}) {
  const x = Math.round(cx);
  const y = Math.round(GROUND_LINE - cy);
  const r = Math.max(4, radius);
  const gold = def.gold || '#ffd25e';
  const violet = def.violet || '#8a4fd0';
  const cream = def.cream || '#fff6dc';
  g.save();
  // Soft halo, then the body.
  const halo = g.createRadialGradient(x, y, r * 0.3, x, y, r * 1.75);
  halo.addColorStop(0, 'rgba(255,236,170,0.5)');
  halo.addColorStop(0.45, 'rgba(180,120,230,0.26)');
  halo.addColorStop(1, 'rgba(120,70,190,0)');
  g.fillStyle = halo;
  g.fillRect(x - r * 2, y - r * 2, r * 4, r * 4);
  const body = g.createRadialGradient(x - r * 0.25, y - r * 0.3, r * 0.1, x, y, r);
  body.addColorStop(0, '#fffdf2');
  body.addColorStop(0.42, cream);
  body.addColorStop(0.72, gold);
  body.addColorStop(0.92, '#c98ae8');
  body.addColorStop(1, violet);
  g.fillStyle = body;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.save();
  g.beginPath();
  g.arc(x, y, r * 0.97, 0, Math.PI * 2);
  g.clip();
  // Swirling bands.
  for (let i = 0; i < 5; i++) {
    const a0 = t * 0.05 + i * 1.26;
    g.globalAlpha = 0.24 + (i % 2) * 0.1;
    g.strokeStyle = i % 2 ? violet : '#fff3c4';
    g.lineWidth = Math.max(1.4, r * 0.13);
    g.beginPath();
    g.arc(x, y, r * (0.35 + i * 0.13), a0, a0 + 2.1);
    g.stroke();
  }
  // Tiny gourds drifting inside.
  g.globalAlpha = 0.9;
  for (let i = 0; i < 5; i++) {
    const a = t * 0.035 + i * 1.34;
    const rr = r * (0.3 + (i % 3) * 0.2);
    const gx = x + Math.cos(a) * rr;
    const gy = y + Math.sin(a * 1.3) * rr * 0.7;
    g.fillStyle = '#c47a1e';
    g.beginPath();
    g.arc(gx, gy + 2, Math.max(2, r * 0.12), 0, Math.PI * 2);
    g.arc(gx, gy - 2, Math.max(1.4, r * 0.08), 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffe7a6';
    g.fillRect(Math.round(gx - 1), Math.round(gy + 1), 2, 2);
  }
  // Tiny oni faces: violet blob, two pale horns, gold eyes and a grin.
  for (let i = 0; i < 3; i++) {
    const a = -t * 0.028 + i * 2.1 + 0.5;
    const rr = r * 0.52;
    const fx = Math.round(x + Math.cos(a) * rr);
    const fy = Math.round(y + Math.sin(a) * rr * 0.62);
    const s = Math.max(1, r * 0.07);
    g.globalAlpha = 0.72;
    g.fillStyle = '#6f3fb4';
    g.beginPath();
    g.arc(fx, fy, 4 * s, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#fff0c4';
    g.beginPath();
    g.moveTo(fx - 3 * s, fy - 3 * s);
    g.lineTo(fx - 5 * s, fy - 6 * s);
    g.lineTo(fx - 1 * s, fy - 4 * s);
    g.closePath();
    g.moveTo(fx + 3 * s, fy - 3 * s);
    g.lineTo(fx + 5 * s, fy - 6 * s);
    g.lineTo(fx + 1 * s, fy - 4 * s);
    g.closePath();
    g.fill();
    g.fillStyle = '#ffd25e';
    g.fillRect(fx - 2 * s, fy - 1 * s, 1.4 * s, 1.4 * s);
    g.fillRect(fx + 1 * s, fy - 1 * s, 1.4 * s, 1.4 * s);
    g.fillStyle = '#fff6dc';
    g.fillRect(fx - 2 * s, fy + 2 * s, 4 * s, 1.2 * s);
  }
  g.restore();
  // Bright core and crisp rim.
  g.globalAlpha = 0.85;
  g.fillStyle = '#fffdf4';
  g.beginPath();
  g.arc(x - r * 0.08, y - r * 0.1, Math.max(1.5, r * 0.24), 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 0.9;
  g.strokeStyle = '#fff3c4';
  g.lineWidth = 1.4;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.stroke();
  g.restore();
}

// Target ring on the floor: amber while it tracks, pulsing red once locked.
export function drawTargetRing(g, x, radius, t, lock) {
  const cx = Math.round(x);
  const cy = GROUND_LINE - 2;
  const col = lock ? '#ff4a3a' : '#ffd25e';
  const pulse = lock ? 0.72 + 0.28 * Math.sin(t * 0.55) : 0.8;
  g.save();
  g.globalAlpha = pulse;
  g.strokeStyle = '#2a1410';
  g.lineWidth = 4;
  g.beginPath();
  g.ellipse(cx, cy, radius, radius * 0.26, 0, 0, Math.PI * 2);
  g.stroke();
  g.strokeStyle = col;
  g.lineWidth = 2.4;
  g.beginPath();
  g.ellipse(cx, cy, radius, radius * 0.26, 0, 0, Math.PI * 2);
  g.stroke();
  // Inner dashed ring.
  g.setLineDash([6, 5]);
  g.lineWidth = 1.4;
  g.beginPath();
  g.ellipse(cx, cy, radius * 0.72, radius * 0.18, 0, t * 0.04, Math.PI * 2 + t * 0.04);
  g.stroke();
  g.setLineDash([]);
  // Four inward ticks.
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + (lock ? 0 : t * 0.02);
    const ex = cx + Math.cos(a) * radius;
    const ey = cy + Math.sin(a) * radius * 0.26;
    const ix = cx + Math.cos(a) * radius * 0.78;
    const iy = cy + Math.sin(a) * radius * 0.26 * 0.78;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(ex, ey);
    g.lineTo(ix, iy);
    g.stroke();
  }
  // Soft danger glow on the floor when locked.
  if (lock) {
    g.globalAlpha = 0.2 * pulse;
    g.fillStyle = '#ff4a3a';
    g.beginPath();
    g.ellipse(cx, cy, radius, radius * 0.26, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}
