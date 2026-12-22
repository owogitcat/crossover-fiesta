// Four stages with real depth, drawn with code and whole pixels.
//
// Depth comes from layered parallax and one-point perspective:
//   sky 0.03 | far 0.18 | canopy 0.34 | mist 0.5 | trees 0.62 | floor 1 | foreground 1.14
// Static art is baked once into offscreen canvases in the constructor.
// Only mist, fireflies, light shafts and the floor lines are drawn per frame.

import { GROUND_LINE, STAGE_W, VIEW, WALL } from './config.js';
import { makeCanvas, mulberry32, px } from './util.js';
import { drawText, textWidth } from './font.js';
import { charBust } from './theme.js';
import { PonyvilleStage, PONYVILLE_LIGHTING } from './stage-ponyville.js';

const W = VIEW.w;
const H = VIEW.h;
const GY = GROUND_LINE;
const HALF = W / 2;

function blob(g, cx, cy, rx, ry, color) {
  g.fillStyle = color;
  for (let dy = -ry; dy <= ry; dy++) {
    const t = dy / (ry + 0.5);
    const hw = Math.sqrt(Math.max(0, 1 - t * t)) * rx;
    g.fillRect(Math.round(cx - hw), Math.round(cy + dy), Math.round(hw * 2), 1);
  }
}

function layer(x0, w) {
  const { canvas, g } = makeCanvas(w, H);
  g.imageSmoothingEnabled = false;
  return { canvas, g, x0, w };
}

// A background layer that covers the whole 480 wide view at every camera
// position, for any parallax factor. The camera may sit anywhere from 240 to
// 1040, so the layer starts left of the frame and runs past its right edge.
function bgLayer(p) {
  return layer(Math.round(-260 + 240 * p), Math.round(580 + 800 * p));
}

function blit(g, lay, cam, p) {
  const cx = cam && typeof cam.x === 'number' ? cam.x : 0;
  g.drawImage(lay.canvas, Math.round(lay.x0 - cx * p + HALF), 0);
}

// A stepped mountain ridge across the layer.
// A pine: a thin trunk under three stacked triangles, narrow at the top and
// wide at the bottom. Each triangle is a row of lines that grow outward.
function pine(g, x, base, h, color) {
  px(g, x, base - h, 2, h, '#161a24');
  for (let tier = 0; tier < 3; tier++) {
    const top = base - h + Math.round(h * 0.12) + tier * Math.round(h * 0.24);
    const half = Math.round(h * 0.1) + tier * Math.round(h * 0.07);
    const th = Math.max(3, Math.round(h * 0.22));
    for (let k = 0; k < th; k++) {
      const hw = Math.max(1, Math.round(half * ((k + 1) / th)));
      px(g, x + 1 - hw, top + k, hw * 2, 1, color);
    }
  }
}

// A stepped mountain ridge across the layer.
function ridge(g, x, base, w, h, color, rim) {
  for (let i = 0; i < w; i++) {
    const t = i / w;
    const hh = Math.sin(t * Math.PI) * h * (0.75 + Math.sin(t * 7.3) * 0.25);
    const py = base - Math.round(Math.max(0, hh));
    px(g, x + i, py, 1, base - py + 8, color);
    if (rim && i % 3 === 0) px(g, x + i, py, 1, 2, rim);
  }
}

// ------------------------------------------------------------------ forest

class ForestStage {
  constructor() {
    this.name = 'forest';
    this.label = 'DEEP FOREST';
    this.width = STAGE_W;

    const rng = mulberry32(20260211);

    this.midTrees = [];
    for (let i = 0; i < 14; i++) {
      const seed = Math.floor(rng() * 1e6);
      const tree = {
        x: 30 + rng() * (STAGE_W - 60),
        h: 150 + rng() * 90,
        w: 9 + rng() * 11,
        seed,
        tone: rng() < 0.5 ? 0 : 1,
        leaves: [],
        branches: [],
      };
      const tr = mulberry32(seed);
      for (let k = 0; k < 5; k++) {
        tree.leaves.push({
          dx: (tr() * 2 - 1) * 34,
          dy: -tr() * 34,
          rx: 10 + tr() * 14,
          ry: 5 + tr() * 6,
        });
      }
      for (let b = 0; b < 2; b++) {
        tree.branches.push({ at: 0.24 + tr() * 0.4, dir: tr() < 0.5 ? -1 : 1, len: 14 + tr() * 26 });
      }
      this.midTrees.push(tree);
    }

    // Foreground sits just outside the walkable stage, so it frames the view
    // from either camera extreme instead of covering the fighters.
    this.foreground = [
      { x: -44, w: 56, tone: 0 },
      { x: 46, w: 18, tone: 1 },
      { x: STAGE_W + 64, w: 60, tone: 0 },
      { x: STAGE_W + 132, w: 20, tone: 1 },
    ];
    this.foreLeaves = [];
    const frng = mulberry32(778);
    for (let i = 0; i < 10; i++) {
      const left = i % 2 === 0;
      this.foreLeaves.push({
        x: left ? -84 + frng() * 86 : STAGE_W + 30 + frng() * 120,
        y: frng() * 86,
        rx: 26 + frng() * 40,
        ry: 10 + frng() * 16,
      });
    }

    this.fireflies = [];
    const ffrng = mulberry32(4242);
    for (let i = 0; i < 34; i++) {
      this.fireflies.push({
        x: -100 + ffrng() * (STAGE_W + 200),
        y: 12 + ffrng() * 130,
        phase: ffrng() * Math.PI * 2,
        speed: 0.3 + ffrng() * 0.9,
        size: ffrng() < 0.3 ? 2 : 1,
        p: 0.72 + ffrng() * 0.25,
      });
    }

    this.mist = [];
    const mrng = mulberry32(909);
    for (let i = 0; i < 7; i++) {
      this.mist.push({
        x: mrng() * 240,
        y: 26 + mrng() * 78,
        w: 130 + mrng() * 190,
        h: 6 + mrng() * 9,
        sp: 0.05 + mrng() * 0.1,
        a: 0.05 + mrng() * 0.05,
        p: 0.42 + mrng() * 0.14,
      });
    }

    this.grass = [];
    const grng = mulberry32(99);
    for (let i = 0; i < 260; i++) {
      this.grass.push({
        x: grng() * STAGE_W,
        h: 3 + grng() * 9,
        lean: grng() * 2 - 1,
        tone: grng() < 0.5 ? 0 : 1,
      });
    }

    this.sky = this.buildSky(rng);
    this.far = this.buildFar();
    this.canopyLayer = this.buildCanopy();
    this.bushes = this.buildBushes();
    this.treesLayer = this.buildTrees();
    this.foreLayer = this.buildFore();
  }

  // Low foliage at the horizon, between the fog and the tree line.
  buildBushes() {
    const lay = layer(-200, STAGE_W + 420);
    const g = lay.g;
    const rng = mulberry32(4545);
    for (let i = 0; i < 46; i++) {
      const x = rng() * lay.w;
      const y = GY - 6 - rng() * 16;
      const rx = 16 + rng() * 30;
      blob(g, x, y, rx, 5 + rng() * 6, rng() < 0.5 ? '#0c2419' : '#0f2b1e');
      blob(g, x - rx * 0.3, y - 3, rx * 0.5, 3, '#173a26');
      for (let k = 0; k < 3; k++) {
        px(g, x + (rng() * 2 - 1) * rx, y - 6 - rng() * 10, 1, 7, '#0b2016');
      }
    }
    return lay;
  }

  // All mid trees baked into one layer: one drawImage per frame.
  buildTrees() {
    const lay = layer(-200, STAGE_W + 420);
    for (const tree of this.midTrees) {
      this.drawTree(lay.g, Math.round(tree.x + 200), GY, tree, 0);
    }
    return lay;
  }

  // Foreground silhouettes baked at a faster parallax.
  buildFore() {
    const lay = layer(-200, STAGE_W + 560);
    const g = lay.g;
    for (const f of this.foreground) {
      const x = Math.round(f.x + 200);
      const w = f.w;
      px(g, x, 0, w, H, f.tone ? '#060d0a' : '#040a08');
      px(g, x + Math.round(w * 0.18), 0, Math.max(2, Math.round(w * 0.16)), H, f.tone ? '#0a1410' : '#081110');
      px(g, x + Math.round(w * 0.7), 0, 2, H, '#020604');
      for (let i = 0; i < 12; i++) {
        px(g, x + Math.round(Math.sin(i * 2.1) * 7) + 3, 14 + i * 22, 3, 8, '#0a1712');
      }
    }
    for (const l of this.foreLeaves) {
      const x = Math.round(l.x + 200);
      blob(g, x, l.y, l.rx, l.ry, '#050c09');
      blob(g, x - l.rx * 0.2, l.y - l.ry * 0.3, l.rx * 0.6, l.ry * 0.5, '#0a1611');
    }
    return lay;
  }

  // Sky layer: dusk bands, a moon with stepped glow and static stars.
  buildSky(rng) {
    // Wide enough to cover the screen at both camera extremes.
    const lay = layer(-240, 840);
    const g = lay.g;
    const bands = ['#050a11', '#060d14', '#081219', '#0a1a1f', '#0c2325', '#0f2c29', '#133631', '#173d35'];
    for (let i = 0; i < bands.length; i++) {
      const y = Math.round((H * i) / bands.length);
      const y2 = Math.round((H * (i + 1)) / bands.length);
      px(g, 0, y, 840, y2 - y, bands[i]);
    }
    // Horizon haze.
    for (let i = 0; i < 26; i++) {
      g.globalAlpha = 0.03 + i * 0.004;
      px(g, 0, GY - 96 + i * 2, 840, 2, '#7fd6b8');
    }
    g.globalAlpha = 1;

    // Stars.
    const srng = mulberry32(5150);
    for (let i = 0; i < 150; i++) {
      const x = srng() * 840;
      const y = srng() * 150;
      const s = srng() < 0.18 ? 2 : 1;
      px(g, x, y, s, s, srng() < 0.5 ? '#cfe0dc' : '#8fa9a4');
    }

    // Moon and its stepped halo, framed by the canopy gap.
    const mx = 300;
    const my = 64;
    for (let r = 62; r > 12; r -= 3) {
      g.globalAlpha = 0.012 + (62 - r) * 0.0012;
      blob(g, mx, my, r, r, '#cfeede');
    }
    g.globalAlpha = 1;
    blob(g, mx, my, 16, 16, '#e6f0dc');
    px(g, mx + 3, my - 6, 6, 5, '#ccd9c2');
    px(g, mx - 9, my + 3, 6, 5, '#d3dfc9');
    px(g, mx - 2, my + 8, 4, 3, '#c7d4bd');

    return lay;
  }

  // Far layer: mountains, distant canopy and fogged trunks.
  buildFar() {
    const lay = layer(-200, STAGE_W + 420);
    const g = lay.g;
    const base = GY - 34;

    for (let i = 0; i < 12; i++) {
      ridge(g, -60 + i * 130, base, 190, 34 + ((i * 37) % 42), i % 2 ? '#0a1c22' : '#0b2026', '#123033');
    }
    for (let i = 0; i < 10; i++) {
      ridge(g, -120 + i * 160, base + 20, 240, 20 + ((i * 53) % 26), '#091a1f', null);
    }

    // A thin, distant canopy band keeps the sky open above the horizon.
    const crng = mulberry32(3131);
    for (let i = 0; i < 48; i++) {
      blob(g, crng() * lay.w, -2 + crng() * 26, 26 + crng() * 46, 7 + crng() * 12, crng() < 0.5 ? '#081a18' : '#0a201d');
    }

    // Fogged trunks.
    const trng = mulberry32(8080);
    for (let i = 0; i < 44; i++) {
      const x = trng() * lay.w;
      const w = 3 + trng() * 6;
      px(g, x, 24, w, GY - 34, trng() < 0.5 ? '#0b2321' : '#0d2824');
    }

    // Low fog band that ties the far layer to the floor.
    for (let i = 0; i < 12; i++) {
      g.globalAlpha = 0.05 + i * 0.004;
      px(g, 0, base - 6 + i * 2, lay.w, 2, '#8fc7b4');
    }
    g.globalAlpha = 1;
    return lay;
  }

  // Near canopy layer: dark leaf masses and hanging vines.
  buildCanopy() {
    const lay = layer(-200, STAGE_W + 420);
    const g = lay.g;
    const rng = mulberry32(6161);
    for (let i = 0; i < 32; i++) {
      blob(g, rng() * lay.w, -18 + rng() * 26, 22 + rng() * 42, 8 + rng() * 12, rng() < 0.5 ? '#07130e' : '#091a12');
    }
    for (let i = 0; i < 22; i++) {
      const x = rng() * lay.w;
      const y = 12 + rng() * 18;
      const len = 10 + rng() * 24;
      for (let k = 0; k < len; k++) px(g, x + Math.round(Math.sin(k * 0.2) * 2), y + k, 1, 1, '#173226');
      px(g, x, y + len, 2, 2, '#204634');
    }
    return lay;
  }

  // ------------------------------------------------------------------ draw

  draw(g, cam, time) {
    const t = time || 0;
    const cx = cam && typeof cam.x === 'number' ? cam.x : 0;

    blit(g, this.sky, cam, 0.03);
    blit(g, this.far, cam, 0.18);

    // Light shafts between the far and canopy layers.
    g.globalAlpha = 0.05;
    for (let i = 0; i < 4; i++) {
      const bx = Math.round(180 + i * 250 - cx * 0.24 + HALF);
      for (let k = 0; k < 74; k++) {
        px(g, bx + k * 1.7, 18 + k * 2.6, 14 + k * 0.1, 2, '#dff3d8');
      }
    }
    g.globalAlpha = 1;

    blit(g, this.canopyLayer, cam, 0.34);

    // Fog band at the horizon.
    g.globalAlpha = 0.06;
    px(g, 0, GY - 42, W, 8, '#9fd2bf');
    px(g, 0, GY - 34, W, 4, '#b9e0cf');
    g.globalAlpha = 1;

    // Drifting mist in two depths.
    for (const m of this.mist) {
      const x = Math.round(m.x - cx * m.p + HALF + Math.sin(t * 0.006 + m.y) * 16);
      g.globalAlpha = m.a;
      px(g, x, GY - m.y, m.w, m.h, '#a8ccbc');
      px(g, x + 22, GY - m.y + m.h - 2, m.w * 0.6, 2, '#d3e6da');
      g.globalAlpha = 1;
    }

    // Clearing glow behind the fighters separates them from the trees.
    for (let i = 0; i < 18; i++) {
      const w = 250 - i * 11;
      g.globalAlpha = 0.075 - i * 0.002;
      px(g, HALF - w / 2, GY - 120 + i * 6, w, 6, '#8fe0c0');
    }
    g.globalAlpha = 1;

    // Baked tree line and foreground, shifted by the camera.
    blit(g, this.bushes, cam, 0.46);
    blit(g, this.treesLayer, cam, 0.62);

    this.drawFloor(g, cx);
    this.drawGrass(g, cx);

    blit(g, this.foreLayer, cam, 1.2);

    // Fireflies, the only bright thing at floor level.
    for (const f of this.fireflies) {
      const x = Math.round(f.x - cx * f.p + HALF + Math.sin(t * 0.01 * f.speed + f.phase) * 16);
      const y = Math.round(GY - f.y + Math.cos(t * 0.013 * f.speed + f.phase) * 9);
      if (x < -6 || x > W + 6) continue;
      const a = 0.3 + 0.7 * (Math.sin(t * 0.03 * f.speed + f.phase) * 0.5 + 0.5);
      g.globalAlpha = a * 0.18;
      px(g, x - 3, y - 3, 8, 8, '#e9f5b4');
      g.globalAlpha = a;
      px(g, x, y, f.size, f.size, '#eef8c2');
      g.globalAlpha = 1;
    }

    // Vignette, heavier at the bottom so the fighters read.
    g.globalAlpha = 0.16;
    px(g, 0, 0, W, 12, '#04080a');
    g.globalAlpha = 0.26;
    px(g, 0, H - 30, W, 30, '#04080a');
    g.globalAlpha = 1;
  }

  // Perspective floor: lateral rows compress toward the horizon, while the
  // longitudinal seams splay out from the vanishing point.
  drawFloor(g, cx) {
    px(g, 0, GY, W, H - GY, '#22362a');
    // Lit pool under the fight: the floor reads as a surface, not a strip.
    for (let i = 0; i < 14; i++) {
      const w = 460 - i * 30;
      g.globalAlpha = 0.085;
      px(g, HALF - w / 2, GY + 1 + i * 2, w, 4, '#9fe8c0');
    }
    g.globalAlpha = 1;
    px(g, 0, GY, W, 2, '#7fae88');
    px(g, 0, GY + 2, W, 2, '#4e7659');
    px(g, 0, GY + 4, W, 5, '#35503e');
    px(g, 0, GY + 9, W, H - GY - 9, '#26392c');

    for (let i = 1; i <= 7; i++) {
      const t = i / 7;
      const y = Math.round(GY + Math.pow(t, 1.9) * (H - GY - 2));
      px(g, 0, y, W, 1, '#2b4333');
      px(g, 0, y + 1, W, 1, '#16241b');
    }

    const vanish = HALF;
    const step = 44;
    const first = Math.floor((cx - 420) / step) * step;
    for (let wx = first; wx <= cx + 420; wx += step) {
      const off = wx - cx;
      for (let k = 0; k <= 9; k++) {
        const t = k / 9;
        const x = Math.round(vanish + off * (0.25 + t * 2.3));
        const y = Math.round(GY + 2 + t * (H - GY - 2));
        const col = t > 0.55 ? '#37543f' : '#2c4534';
        px(g, x, y, 1, 2, col);
      }
    }

    // Leaf litter and roots on the near plane.
    for (let i = 0; i < 26; i++) {
      const wx = ((i * 137) % STAGE_W) + (i % 5) * 3;
      const x = Math.round(wx - cx + HALF);
      if (x < -8 || x > W + 8) continue;
      const y = GY + 4 + ((i * 53) % 24);
      px(g, x, y, 3 + (i % 3), 1, i % 2 ? '#3a5a44' : '#2f4a38');
    }
  }

  drawGrass(g, cx) {
    for (const b of this.grass) {
      const x = Math.round(b.x - cx + HALF);
      if (x < -4 || x > W + 4) continue;
      const col = b.tone ? '#3a5c43' : '#2f4a38';
      for (let i = 0; i < b.h; i++) {
        px(g, x + Math.round(b.lean * i * 0.6), GY - i, 1, 1, col);
      }
      px(g, x, GY, 3, 1, '#16241b');
    }
  }

  drawTree(g, x, gy, tree, time) {
    const sway = Math.sin(time * 0.005 + tree.x * 0.01) * 1.2;
    const top = Math.round(gy - tree.h + sway);
    const half = tree.w / 2;

    // Contact shadow.
    g.globalAlpha = 0.35;
    blob(g, x, gy + 1, half + 14, 4, '#050b08');
    g.globalAlpha = 1;

    // Tapered trunk with a lit edge facing the moon (left).
    const segs = 6;
    for (let i = 0; i < segs; i++) {
      const q = i / segs;
      const y0 = top + q * (gy - top);
      const y1 = top + (q + 1 / segs) * (gy - top) + 1;
      const ww = tree.w * (0.86 + q * 0.14);
      px(g, x - ww / 2, y0, ww, y1 - y0, '#17291f');
      px(g, x - ww / 2 + 2, y0, Math.max(2, ww - 5), y1 - y0, tree.tone ? '#27402f' : '#233a2b');
      px(g, x - ww / 2 + 2, y0, 2, y1 - y0, '#3d6047');
      px(g, x + ww / 2 - 2, y0, 1, y1 - y0, '#0a1510');
    }
    px(g, x - half - 7, gy - 5, tree.w + 14, 5, '#0c1712');
    px(g, x - half - 12, gy - 2, tree.w + 24, 2, '#09120e');

    for (let i = 0; i < 4; i++) {
      px(g, x - half + 3, gy - 22 - i * (tree.h / 5), 2, 6, '#16261c');
    }

    for (const b of tree.branches) {
      const by = top + b.at * tree.h;
      for (let k = 0; k < b.len; k++) {
        px(g, x + b.dir * k, by - k * 0.5, 2, 2, '#152820');
      }
      const lx = x + b.dir * b.len;
      const ly = by - b.len * 0.5;
      blob(g, lx, ly, 12, 6, '#163526');
      blob(g, lx - 1, ly - 2, 8, 3, '#224a33');
    }

    // Leaf crowns: overlapping masses, lit from the moon side.
    for (const leaf of tree.leaves) {
      const lx = x + leaf.dx + sway;
      const ly = top + 8 + leaf.dy;
      const rx = leaf.rx;
      const ry = leaf.ry;
      const base = tree.tone ? '#1b3a29' : '#183324';
      blob(g, lx, ly, rx, ry, base);
      blob(g, lx - rx * 0.62, ly + ry * 0.18, rx * 0.52, ry * 0.85, base);
      blob(g, lx + rx * 0.62, ly + ry * 0.1, rx * 0.5, ry * 0.8, base);
      blob(g, lx - 1, ly - ry * 0.3, rx * 0.72, ry * 0.5, '#1c3f2c');
      blob(g, lx - rx * 0.42, ly - ry * 0.45, rx * 0.34, ry * 0.3, '#27543a');
    }

    for (let i = 0; i < 5; i++) {
      const lx = x + Math.sin(i * 2.7) * 26;
      const lh = 5 + ((i * 37) % 11);
      px(g, lx, top + 12, 1, lh, '#1b3a2b');
    }
  }

  update() {}
}

// ------------------------------------------------------------------ training

// The training room is built as a box: a back wall above the horizon and a
// receding floor below it, so the mannequins stand inside a 3D space.
const HORIZON = 186;

class TrainingStage {
  constructor() {
    this.name = 'training';
    this.label = 'TRAINING GRID';
    this.width = STAGE_W;
    this.wall = this.buildWall();
  }

  buildWall() {
    const lay = layer(0, W);
    const g = lay.g;

    const bands = ['#fdfefe', '#fafcfd', '#f5f9fb', '#eff5f8', '#e9f0f4', '#e2ebf1'];
    for (let i = 0; i < bands.length; i++) {
      const y = Math.round((HORIZON * i) / bands.length);
      const y2 = Math.round((HORIZON * (i + 1)) / bands.length);
      px(g, 0, y, W, y2 - y, bands[i]);
    }

    // Wall grid: vertical seams plus rows that compress toward the horizon.
    for (let i = 0; i <= 20; i++) {
      const x = Math.round((i / 20) * W);
      px(g, x, 0, 1, HORIZON, '#c9d8e2');
    }
    for (let i = 1; i <= 8; i++) {
      const q = i / 8;
      const y = Math.round(HORIZON - Math.pow(q, 1.7) * HORIZON);
      g.globalAlpha = 0.5 + q * 0.4;
      px(g, 0, y, W, 1, '#d7e2e9');
    }
    g.globalAlpha = 1;

    // Structural frame: two big panels and a ceiling beam.
    px(g, 0, 0, W, 10, '#eef4f7');
    px(g, 0, 10, W, 2, '#c2d0da');
    px(g, 0, HORIZON - 26, W, 1, '#cbd8e0');
    px(g, 0, HORIZON - 6, W, 6, '#dbe6ec');

    for (const bx of [W * 0.33, W * 0.67]) {
      px(g, bx - 1, 10, 2, HORIZON - 16, '#c8d5de');
    }

    // Ceiling lights with a stepped glow.
    for (const lx of [W * 0.22, W * 0.5, W * 0.78]) {
      px(g, Math.round(lx - 36), 4, 72, 4, '#ffffff');
      px(g, Math.round(lx - 40), 3, 80, 1, '#cfe6ef');
      for (let i = 0; i < 5; i++) {
        g.globalAlpha = 0.07 - i * 0.012;
        px(g, Math.round(lx - 40 - i * 8), 8 + i * 6, 80 + i * 16, 6, '#ffffff');
      }
    }
    g.globalAlpha = 1;

    drawText(g, 'FRAME DATA LAB', 12, 14, { color: '#c3d0da', scale: 1 });
    px(g, 12, 24, 76, 1, '#d3dfe7');
    drawText(g, 'FLOOR 1F', W - 12, 14, { color: '#c3d0da', align: 'right', scale: 1 });

    return lay;
  }

  draw(g, cam, time) {
    const cx = cam && typeof cam.x === 'number' ? cam.x : 0;
    const t = time || 0;

    px(g, 0, 0, W, H, '#fbfcfd');
    g.drawImage(this.wall.canvas, 0, 0);

    // Floor slab: bright far end, slightly deeper tone at the viewer.
    const bands = ['#dbe6ee', '#d4e1ea', '#cddbe6', '#c5d5e1', '#bdcfdc', '#b5c8d6'];
    for (let i = 0; i < bands.length; i++) {
      const y = Math.round(HORIZON + ((H - HORIZON) * i) / bands.length);
      const y2 = Math.round(HORIZON + ((H - HORIZON) * (i + 1)) / bands.length);
      px(g, 0, y, W, y2 - y, bands[i]);
    }

    this.drawFloorGrid(g, cx, t);

    // Horizon seam and the accent center lane.
    px(g, 0, HORIZON - 1, W, 1, '#6f8a9c');
    px(g, 0, HORIZON, W, 1, '#a9bccb');
    g.globalAlpha = 0.35;
    px(g, 0, HORIZON + 1, W, 5, '#a9bcc9');
    g.globalAlpha = 1;
    const centerX = Math.round(STAGE_W / 2 - cx + HALF);
    if (centerX > -30 && centerX < W + 30) {
      g.globalAlpha = 0.18;
      px(g, centerX - 3, HORIZON, 7, H - HORIZON, '#2fd6e6');
      g.globalAlpha = 1;
      px(g, centerX, HORIZON, 1, H - HORIZON, '#2fd6e6');
    }

    // Distance markers, spaced in world units so they read as depth.
    const first = Math.floor((cx - W / 2 - 200) / 200) * 200;
    for (let wx = first; wx <= cx + W / 2 + 200; wx += 200) {
      if (wx < WALL || wx > STAGE_W - WALL) continue;
      const x = Math.round(wx - cx + HALF);
      const depth = Math.abs(x - HALF) / HALF;
      const y = Math.round(224 - depth * 8);
      px(g, x, y, 1, 6, '#aebfc9');
      px(g, x - 3, y + 6, 7, 1, '#c3d1da');
      drawText(g, String(wx), x, y + 10, { color: '#9fb0bd', align: 'center', scale: 1 });
    }

    // Near-floor shading under the feet row.
    g.globalAlpha = 0.3;
    px(g, 0, GY + 24, W, H - GY - 24, '#a9bcc9');
    g.globalAlpha = 1;
  }

  // One-point perspective floor. Every line converges on the vanishing point
  // at the center of the horizon, which makes the room read as a box.
  drawFloorGrid(g, cx, t) {
    const vanish = HALF;
    const step = 46;
    const first = Math.floor((cx - 520) / step) * step;
    const span = H - HORIZON;

    for (let wx = first; wx <= cx + 520; wx += step) {
      const off = wx - cx;
      for (let k = 0; k <= 12; k++) {
        const q = k / 12;
        const x = Math.round(vanish + off * (0.12 + q * 3.2));
        const y = Math.round(HORIZON + q * span);
        px(g, x, y, 1, 2, q > 0.4 ? '#8ba3b4' : '#a2b7c6');
      }
    }

    for (let i = 1; i <= 9; i++) {
      const q = i / 9;
      const y = Math.round(HORIZON + Math.pow(q, 1.6) * span);
      g.globalAlpha = 0.45 + q * 0.55;
      px(g, 0, y, W, 1, '#93aabb');
    }
    g.globalAlpha = 1;

    // A slow cyan sweep marks the floor as a live test grid.
    const sweep = ((t * 0.7) % (W + 200)) - 100;
    g.globalAlpha = 0.08;
    for (let k = 0; k < 12; k++) px(g, sweep + k * 3, HORIZON, 2, span, '#2fd6e6');
    g.globalAlpha = 1;
  }

  update() {}
}

// ------------------------------------------------------------------ sky deck

// A rooftop above a night city. The deck is the only floor; the skyline sits
// behind it in two parallax layers.
class SkyDeckStage {
  constructor() {
    this.name = 'sky';
    this.label = 'SKY DECK';
    this.width = STAGE_W;
    this.sky = this.buildSky();
    this.far = this.buildSkyline('#101a33', '#1b2a4a', 771);
    this.mid = this.buildSkyline('#0a1226', '#152040', 913);
    this.fore = this.buildFore();

    const rng = mulberry32(4242);
    this.stars = [];
    for (let i = 0; i < 80; i++) {
      this.stars.push({
        x: rng() * W,
        y: 4 + rng() * 150,
        s: rng() < 0.12 ? 2 : 1,
        p: rng() * 6.28,
        sp: 0.015 + rng() * 0.04,
      });
    }
    this.clouds = [];
    for (let i = 0; i < 4; i++) {
      this.clouds.push({
        x: rng() * 700,
        y: 34 + rng() * 74,
        w: 90 + rng() * 90,
        h: 7 + rng() * 6,
        p: 0.06 + rng() * 0.05,
        sp: 0.05 + rng() * 0.08,
      });
    }
  }

  buildSky() {
    const lay = bgLayer(0.03);
    const g = lay.g;
    const w = lay.w;
    const grd = g.createLinearGradient(0, 0, 0, GY);
    grd.addColorStop(0, '#070a1c');
    grd.addColorStop(0.45, '#141a3a');
    grd.addColorStop(0.78, '#3a2a52');
    grd.addColorStop(1, '#6a3a4a');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, GY);

    // Moon with a few craters.
    const mx = Math.round(w * 0.46);
    blob(g, mx, 50, 32, 32, '#f4ecd0');
    blob(g, mx - 6, 46, 28, 28, '#fff8e2');
    blob(g, mx + 8, 42, 5, 5, '#e2d6b4');
    blob(g, mx - 6, 58, 4, 4, '#e6dcbc');
    blob(g, mx + 16, 58, 3, 3, '#e6dcbc');

    // Warm haze near the horizon.
    for (let i = 0; i < 10; i++) {
      g.globalAlpha = 0.05;
      px(g, 0, GY - 40 + i * 4, w, 4, '#b06a6a');
    }
    g.globalAlpha = 1;
    return lay;
  }

  // A skyline that fills its whole layer, so no blank edge can show.
  buildSkyline(dark, lit, seed) {
    const lay = bgLayer(0.18);
    const g = lay.g;
    const rng = mulberry32(seed);
    let x = 0;
    while (x < lay.w) {
      const w = 18 + Math.floor(rng() * 34);
      const h = 30 + Math.floor(rng() * 90);
      const y = GY - 6 - h;
      px(g, x, y, w, h + 6, dark);
      px(g, x, y, w, 2, lit);
      for (let wy = y + 6; wy < GY - 12; wy += 7) {
        for (let wx = x + 3; wx < x + w - 3; wx += 6) {
          if (rng() < 0.45) px(g, wx, wy, 2, 2, rng() < 0.2 ? '#ffd25e' : lit);
        }
      }
      if (rng() < 0.25) px(g, x + Math.floor(w / 2), y - 10, 1, 10, lit);
      x += w + 2 + Math.floor(rng() * 8);
    }
    return lay;
  }

  buildFore() {
    const lay = bgLayer(1.2);
    const g = lay.g;
    const w = lay.w;
    px(g, 0, H - 16, w, 16, '#0a0d14');
    px(g, 0, H - 16, w, 2, '#2a3346');
    for (let x = 0; x < w; x += 46) {
      px(g, x, H - 22, 4, 22, '#141a26');
      px(g, x, H - 22, 1, 22, '#2c3648');
    }
    return lay;
  }

  draw(g, cam, time) {
    const t = time || 0;
    const cx = cam && typeof cam.x === 'number' ? cam.x : 0;

    blit(g, this.sky, cam, 0.03);

    // Stars twinkle above the city.
    for (const s of this.stars) {
      const a = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.sp + s.p));
      g.globalAlpha = a;
      px(g, Math.round(s.x - cx * 0.02), Math.round(s.y), s.s, s.s, '#dfe8ff');
    }
    g.globalAlpha = 1;

    // Slow clouds.
    for (const c of this.clouds) {
      const x = Math.round(((c.x + t * c.sp) % 760) - 140 - cx * c.p + HALF);
      g.globalAlpha = 0.1;
      px(g, x, c.y, c.w, c.h, '#9fb0d8');
      px(g, x + 12, c.y - 3, c.w * 0.6, 3, '#b8c6e8');
    }
    g.globalAlpha = 1;

    blit(g, this.far, cam, 0.18);
    blit(g, this.mid, cam, 0.34);
    this.drawDeck(g, cx);
    blit(g, this.fore, cam, 1.2);
  }

  drawDeck(g, cx) {
    px(g, 0, GY, W, H - GY, '#161b26');
    px(g, 0, GY, W, 2, '#3a4458');
    px(g, 0, GY + 2, W, 2, '#242c3c');

    // Concrete seams in world space.
    const step = 64;
    const first = Math.floor((cx - W / 2 - 80) / step) * step;
    for (let wx = first; wx <= cx + W / 2 + 80; wx += step) {
      const x = Math.round(wx - cx + HALF);
      px(g, x, GY + 4, 1, H - GY - 4, '#10141d');
    }
    for (let i = 1; i <= 4; i++) px(g, 0, GY + 6 + i * 10, W, 1, '#1d2431');

    // Painted safety line.
    px(g, 0, GY + 8, W, 1, 'rgba(255,210,94,0.25)');

    // Rooftop vents.
    for (let i = 0; i < 4; i++) {
      const x = Math.round(120 + i * 320 - cx + HALF);
      if (x < -40 || x > W + 40) continue;
      px(g, x, GY + 18, 26, 10, '#0e121a');
      px(g, x, GY + 18, 26, 1, '#2b3446');
      for (let k = 0; k < 4; k++) px(g, x + 3 + k * 6, GY + 21, 3, 5, '#1a2130');
    }
  }

  update() {}
}

// ------------------------------------------------------------------ bamboo

// A bamboo grove at dusk: warm sky, a low sun and three layers of stalks.
class BambooStage {
  constructor() {
    this.name = 'bamboo';
    this.label = 'BAMBOO DUSK';
    this.width = STAGE_W;
    this.sky = this.buildSky();
    this.far = this.buildBamboo(0.18, '#2a3a2e', '#3d5240', 515);
    this.mid = this.buildBamboo(0.4, '#1d2c22', '#2c4430', 616);
    this.near = this.buildBamboo(0.62, '#132018', '#20362a', 717);
    this.fore = this.buildFore();

    const rng = mulberry32(8181);
    this.leaves = [];
    for (let i = 0; i < 26; i++) {
      this.leaves.push({
        x: rng() * W,
        y: rng() * 180,
        p: rng() * 6.28,
        sp: 0.2 + rng() * 0.5,
        s: rng() < 0.5 ? 1 : 2,
      });
    }
  }

  buildSky() {
    const lay = bgLayer(0.03);
    const g = lay.g;
    const w = lay.w;
    const grd = g.createLinearGradient(0, 0, 0, GY);
    grd.addColorStop(0, '#241a38');
    grd.addColorStop(0.4, '#6a3a52');
    grd.addColorStop(0.72, '#c96a3a');
    grd.addColorStop(1, '#e8a05a');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, GY);

    // Low sun.
    const sx = Math.round(w * 0.46);
    blob(g, sx, 118, 36, 36, '#ffd9a0');
    blob(g, sx, 118, 30, 30, '#ffe9c4');

    // Far hills on the horizon.
    for (let x = 0; x < w; x++) {
      const h = 26 + Math.sin(x * 0.02) * 10 + Math.sin(x * 0.007 + 2) * 14;
      px(g, x, GY - h, 1, h, '#3a2a3a');
    }
    return lay;
  }

  buildBamboo(parallax, dark, lit, seed) {
    const lay = bgLayer(parallax);
    const g = lay.g;
    const rng = mulberry32(seed);
    let drawn = 0;
    while (drawn < 140) {
      drawn++;
      const x = Math.floor(rng() * lay.w);
      const w = 4 + Math.floor(rng() * 6);
      const top = 10 + Math.floor(rng() * 60);
      const col = rng() < 0.5 ? dark : lit;
      px(g, x, top, w, GY - top, col);
      px(g, x, top, 1, GY - top, lit);
      for (let y = top + 12; y < GY; y += 16 + Math.floor(rng() * 8)) {
        px(g, x - 1, y, w + 2, 1, dark);
      }
      for (let k = 0; k < 6; k++) {
        const ly = top + 6 + k * 9;
        const dir = k % 2 ? 1 : -1;
        for (let q = 0; q < 9; q++) px(g, x + dir * q, ly + Math.round(q * 0.5), 2, 1, lit);
      }
    }
    return lay;
  }

  buildFore() {
    const lay = bgLayer(1.2);
    const g = lay.g;
    const w = lay.w;
    px(g, 0, H - 10, w, 10, '#0d140e');
    for (let x = 0; x < w; x += 7) {
      const h = 4 + ((x * 13) % 9);
      px(g, x, H - 10 - h, 1, h, x % 2 ? '#1c2a1a' : '#243620');
    }
    return lay;
  }

  draw(g, cam, time) {
    const t = time || 0;
    const cx = cam && typeof cam.x === 'number' ? cam.x : 0;

    blit(g, this.sky, cam, 0.03);
    blit(g, this.far, cam, 0.18);
    blit(g, this.mid, cam, 0.4);
    blit(g, this.near, cam, 0.62);
    this.drawGround(g, cx);
    blit(g, this.fore, cam, 1.2);

    // Leaves drift down through the grove.
    for (const l of this.leaves) {
      const x = Math.round(l.x - cx * 0.5 + Math.sin(t * 0.02 + l.p) * 14);
      const y = Math.round((l.y + t * l.sp) % 200) + 10;
      g.globalAlpha = 0.6;
      px(g, x, y, l.s + 1, 1, '#e0a060');
    }
    g.globalAlpha = 1;
  }

  drawGround(g, cx) {
    px(g, 0, GY, W, H - GY, '#1a2418');
    px(g, 0, GY, W, 2, '#3d5a34');
    px(g, 0, GY + 2, W, 2, '#2a3d24');

    // Warm light on the path.
    for (let i = 0; i < 10; i++) {
      g.globalAlpha = 0.05;
      px(g, 0, GY + 6 + i * 5, W, 5, '#c9a06a');
    }
    g.globalAlpha = 1;

    // Grass tufts in world space.
    for (let i = 0; i < 40; i++) {
      const x = Math.round(((i * 97) % STAGE_W) + (i % 3) * 5 - cx + HALF);
      if (x < -4 || x > W + 4) continue;
      const h = 3 + (i % 4);
      px(g, x, GY - h, 1, h, i % 2 ? '#3d5a34' : '#2f4a2a');
    }

    // Fallen leaves.
    for (let i = 0; i < 14; i++) {
      const x = Math.round(((i * 173) % STAGE_W) - cx + HALF);
      if (x < -4 || x > W + 4) continue;
      px(g, x, GY + 6 + (i % 5) * 3, 3, 1, '#c98a4a');
    }
  }

  update() {}
}

// ------------------------------------------------------------------ shrine

// The Hakurei shrine at night: a torii gate over a gravel path, stone lanterns
// on both sides and a low moon behind the gate.
class ShrineStage {
  constructor() {
    this.name = 'shrine';
    this.label = 'SHRINE NIGHT';
    this.width = STAGE_W;
    this.sky = this.buildSky();
    this.hills = this.buildHills();
    this.gate = this.buildGate();
    this.lanterns = this.buildLanterns();
    this.fore = this.buildFore();

    const rng = mulberry32(31337);
    this.stars = [];
    for (let i = 0; i < 64; i++) {
      this.stars.push({
        x: rng() * 600,
        y: 6 + rng() * 128,
        p: rng() * 6.28,
        sp: 0.01 + rng() * 0.03,
        s: rng() < 0.15 ? 2 : 1,
      });
    }
    this.petals = [];
    for (let i = 0; i < 16; i++) {
      this.petals.push({ x: rng() * STAGE_W, y: rng() * 160, p: rng() * 6.28, sp: 0.15 + rng() * 0.4 });
    }
  }

  buildSky() {
    const lay = bgLayer(0.03);
    const g = lay.g;
    const w = lay.w;
    const grd = g.createLinearGradient(0, 0, 0, GY);
    grd.addColorStop(0, '#070b1c');
    grd.addColorStop(0.5, '#101a30');
    grd.addColorStop(0.82, '#253254');
    grd.addColorStop(1, '#4a4262');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, GY);

    // Low moon with a stepped halo.
    const mx = Math.round(w * 0.46);
    for (let r = 54; r > 12; r -= 3) {
      g.globalAlpha = 0.013 + (54 - r) * 0.001;
      blob(g, mx, 62, r, r, '#dfe8ff');
    }
    g.globalAlpha = 1;
    blob(g, mx, 62, 20, 20, '#f4f5e4');
    blob(g, mx - 6, 58, 6, 5, '#d9dfcb');
    return lay;
  }

  buildHills() {
    const lay = bgLayer(0.18);
    const g = lay.g;
    const base = GY - 20;
    for (let i = 0; i < 8; i++) {
      ridge(g, -40 + i * 150, base - 10, 220, 28 + ((i * 41) % 24), '#0b1c26', '#16323a');
    }
    // A dark tree line under the hills.
    const rng = mulberry32(2222);
    for (let i = 0; i < 30; i++) {
      const x = rng() * lay.w;
      const h = 20 + rng() * 26;
      px(g, x, GY - h, 3 + rng() * 4, h, '#08161c');
      blob(g, x + 3, GY - h, 10 + rng() * 8, 6, '#0c2026');
    }
    return lay;
  }

  // The gate stands in the middle of the stage, so it frames the fight.
  buildGate() {
    const lay = bgLayer(0.34);
    const g = lay.g;
    const cx = Math.round(lay.w * 0.5);
    const top = GY - 132;
    const col = '#8a2a22';
    const dark = '#5e1a16';
    const stone = '#2a2b36';

    // Pillars.
    for (const dx of [-92, 84]) {
      px(g, cx + dx, top, 13, GY - top, dark);
      px(g, cx + dx + 2, top, 8, GY - top, col);
      px(g, cx + dx, GY - 8, 16, 8, stone);
    }
    // Beams: a low tie beam and the long top beam with its upturn.
    px(g, cx - 108, top + 26, 216, 9, col);
    px(g, cx - 108, top + 26, 216, 3, '#a8402f');
    px(g, cx - 122, top, 244, 10, dark);
    px(g, cx - 122, top + 2, 244, 4, col);
    px(g, cx - 132, top - 5, 264, 6, '#6f231c');
    px(g, cx - 140, top - 8, 40, 4, '#5e1a16');
    px(g, cx + 100, top - 8, 40, 4, '#5e1a16');
    // Plaque.
    px(g, cx - 14, top + 34, 28, 20, '#2a2118');
    px(g, cx - 11, top + 37, 22, 14, '#c9b184');

    // The shrine hall, a low silhouette behind the gate.
    px(g, cx - 160, GY - 74, 320, 74, '#141620');
    px(g, cx - 178, GY - 84, 356, 10, '#1b1e2a');
    px(g, cx - 140, GY - 94, 280, 10, '#222634');
    px(g, cx - 92, GY - 102, 184, 8, '#2a2e3e');
    for (let i = 0; i < 6; i++) px(g, cx - 150 + i * 60, GY - 70, 6, 46, '#1c1f2a');
    return lay;
  }

  // Stone lanterns in a row, each with a warm flame.
  buildLanterns() {
    const lay = bgLayer(0.62);
    const g = lay.g;
    for (let i = 0; i < 4; i++) {
      const x = Math.round(lay.w * 0.16 + i * lay.w * 0.22);
      const top = GY - 54;
      px(g, x, top + 16, 14, GY - top - 16, '#20222c');
      px(g, x + 3, top, 8, 16, '#2c2f3a');
      px(g, x - 4, top - 8, 22, 6, '#33363f');
      px(g, x + 2, top - 2, 14, 2, '#e8b45a');
      px(g, x + 5, top + 4, 6, 8, '#ffd98a');
      g.globalAlpha = 0.07;
      blob(g, x + 7, top + 10, 16, 10, '#ffd98a');
      g.globalAlpha = 1;
    }
    return lay;
  }

  buildFore() {
    const lay = bgLayer(1.2);
    const g = lay.g;
    const w = lay.w;
    px(g, 0, H - 12, w, 12, '#0a0b12');
    for (let x = 0; x < w; x += 11) {
      const h = 5 + ((x * 17) % 11);
      px(g, x, H - 12 - h, 2, h, x % 3 ? '#141822' : '#1b2030');
    }
    return lay;
  }

  draw(g, cam, time) {
    const t = time || 0;
    const cx = cam && typeof cam.x === 'number' ? cam.x : 0;

    blit(g, this.sky, cam, 0.03);

    for (const s of this.stars) {
      const a = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * s.sp + s.p));
      g.globalAlpha = a;
      px(g, Math.round(s.x - cx * 0.02 + HALF - 300), Math.round(s.y), s.s, s.s, '#dfe8ff');
    }
    g.globalAlpha = 1;

    blit(g, this.hills, cam, 0.18);
    blit(g, this.gate, cam, 0.34);
    blit(g, this.lanterns, cam, 0.62);
    this.drawGround(g, cx);
    blit(g, this.fore, cam, 1.2);

    // Cherry petals drift across the yard.
    for (const p of this.petals) {
      const x = Math.round(p.x - cx * 0.6 + Math.sin(t * 0.012 + p.p) * 26);
      if (x < -6 || x > W + 6) continue;
      const y = Math.round(((p.y + t * p.sp) % 190) + 10);
      g.globalAlpha = 0.55;
      px(g, x, y, 2, 1, '#e8a8b8');
    }
    g.globalAlpha = 1;
  }

  drawGround(g, cx) {
    px(g, 0, GY, W, H - GY, '#3a3840');
    px(g, 0, GY, W, 2, '#6a6470');
    px(g, 0, GY + 2, W, 2, '#4a4652');
    px(g, 0, GY + 4, W, H - GY - 4, '#302e38');

    // Gravel: small stones in world space, so they slide with the camera.
    for (let i = 0; i < 220; i++) {
      const wx = ((i * 173) % STAGE_W) + (i % 7) * 2;
      const x = Math.round(wx - cx + HALF);
      if (x < -3 || x > W + 3) continue;
      const y = GY + 6 + ((i * 61) % (H - GY - 8));
      px(g, x, y, i % 4 ? 1 : 2, 1, i % 3 ? '#454350' : '#514d5a');
    }

    // Two stone slabs at the gate mouth.
    for (let i = 0; i < 2; i++) {
      const x = Math.round(640 - 40 + i * 44 - cx + HALF);
      if (x < -44 || x > W + 4) continue;
      px(g, x, GY + 4, 40, 5, '#4c4a56');
    }
  }

  update() {}
}

// ------------------------------------------------------------------ lake

// Misty Lake at dawn: pale sky, a low sun, a far island and still water that
// reflects the light.
class LakeStage {
  constructor() {
    this.name = 'lake';
    this.label = 'MISTY LAKE';
    this.width = STAGE_W;
    this.sky = this.buildSky();
    this.island = this.buildIsland();
    this.shore = this.buildShore();
    this.fore = this.buildFore();

    const rng = mulberry32(6060);
    this.ripples = [];
    for (let i = 0; i < 26; i++) {
      this.ripples.push({
        x: rng() * STAGE_W,
        y: 4 + rng() * 34,
        w: 10 + rng() * 26,
        p: rng() * 6.28,
        sp: 0.4 + rng() * 0.9,
      });
    }
    this.birds = [];
    for (let i = 0; i < 5; i++) {
      this.birds.push({ x: rng() * 600, y: 26 + rng() * 54, sp: 0.14 + rng() * 0.2, p: rng() * 6.28 });
    }
  }

  buildSky() {
    const lay = bgLayer(0.03);
    const g = lay.g;
    const w = lay.w;
    const grd = g.createLinearGradient(0, 0, 0, GY);
    grd.addColorStop(0, '#1a2038');
    grd.addColorStop(0.35, '#4a4a72');
    grd.addColorStop(0.66, '#b07a86');
    grd.addColorStop(0.86, '#e8b48a');
    grd.addColorStop(1, '#f4d8b0');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, GY);

    // Thin dawn clouds.
    const rng = mulberry32(1122);
    for (let i = 0; i < 14; i++) {
      const y = 26 + rng() * 110;
      const bw = 60 + rng() * 150;
      g.globalAlpha = 0.1 + rng() * 0.1;
      px(g, rng() * w, y, bw, 3 + rng() * 4, '#ffe0c8');
    }
    g.globalAlpha = 1;

    // Low sun on the horizon.
    const sx = Math.round(w * 0.5);
    blob(g, sx, GY - 46, 30, 30, '#fff0d0');
    blob(g, sx, GY - 46, 22, 22, '#fffce8');
    for (let i = 0; i < 12; i++) {
      g.globalAlpha = 0.05;
      px(g, 0, GY - 60 + i * 4, w, 3, '#ffd8a8');
    }
    g.globalAlpha = 1;
    return lay;
  }

  // A far island with a stand of pines, seen through haze.
  buildIsland() {
    const lay = bgLayer(0.18);
    const g = lay.g;
    const base = GY - 12;
    for (let i = 0; i < 14; i++) {
      const x = Math.round(lay.w * 0.12 + i * 52);
      const w = 90 + ((i * 31) % 60);
      blob(g, x, base, w * 0.5, 10 + ((i * 17) % 10), '#2a3048');
    }
    const rng = mulberry32(4444);
    for (let i = 0; i < 26; i++) {
      const x = Math.round(rng() * lay.w);
      const h = 30 + rng() * 44;
      pine(g, x, base, h, '#1d2438');
    }
    // A second, nearer stand of pines, a shade darker.
    for (let i = 0; i < 18; i++) {
      const x = Math.round(rng() * lay.w);
      const h = 22 + rng() * 30;
      pine(g, x, base + 4, h, '#232a3e');
    }
    // Haze band over the water line.
    for (let i = 0; i < 10; i++) {
      g.globalAlpha = 0.06;
      px(g, 0, base - 8 + i * 2, lay.w, 2, '#ffe4cc');
    }
    g.globalAlpha = 1;
    return lay;
  }

  // The near shore: a stone lip and reeds, with the water strip behind it.
  buildShore() {
    const lay = bgLayer(0.4);
    const g = lay.g;
    const w = lay.w;
    px(g, 0, GY - 14, w, 16, '#3a4a5e');
    for (let i = 0; i < 60; i++) {
      const x = Math.round((i * 61) % w);
      g.globalAlpha = 0.1 + (i % 5) * 0.03;
      px(g, x, GY - 12 + (i % 8), 18 + (i % 3) * 6, 1, '#cfe4ee');
    }
    g.globalAlpha = 1;
    const rng = mulberry32(7171);
    for (let i = 0; i < 40; i++) {
      const x = rng() * w;
      const h = 8 + rng() * 22;
      for (let k = 0; k < h; k++) px(g, x + Math.round(k * 0.4), GY - 14 - k, 1, 1, k > h - 4 ? '#6b8a6a' : '#3d5a44');
    }
    return lay;
  }

  buildFore() {
    const lay = bgLayer(1.2);
    const g = lay.g;
    const w = lay.w;
    px(g, 0, H - 14, w, 14, '#141a1e');
    for (let x = 0; x < w; x += 17) {
      const h = 6 + ((x * 13) % 13);
      px(g, x, H - 14 - h, 1, h, '#26302e');
      px(g, x + 4, H - 14 - h + 3, 1, h, '#1c2422');
    }
    return lay;
  }

  draw(g, cam, time) {
    const t = time || 0;
    const cx = cam && typeof cam.x === 'number' ? cam.x : 0;

    blit(g, this.sky, cam, 0.03);

    // Birds cross the dawn sky.
    for (const b of this.birds) {
      const x = Math.round(((b.x + t * b.sp) % 660) - 80 - cx * 0.05 + HALF);
      const y = Math.round(b.y + Math.sin(t * 0.02 + b.p) * 3);
      g.globalAlpha = 0.6;
      px(g, x, y, 3, 1, '#33405a');
      px(g, x - 2, y - 1, 2, 1, '#33405a');
      px(g, x + 3, y - 1, 2, 1, '#33405a');
      g.globalAlpha = 1;
    }

    blit(g, this.island, cam, 0.18);
    blit(g, this.shore, cam, 0.4);
    this.drawWater(g, cx, t);
    blit(g, this.fore, cam, 1.2);
  }

  // The water sits under the fighters as the floor, so it must read as wet.
  drawWater(g, cx, t) {
    px(g, 0, GY, W, H - GY, '#1f2c3e');
    px(g, 0, GY, W, 2, '#6a8ea6');
    px(g, 0, GY + 2, W, 3, '#38506a');
    px(g, 0, GY + 5, W, H - GY - 5, '#1a2634');

    // The sun's path on the water, brightest at the horizon.
    for (let i = 0; i < 16; i++) {
      const w = 120 - i * 6;
      g.globalAlpha = 0.12 - i * 0.006;
      px(g, HALF - w / 2, GY + 2 + i * 4, w, 3, '#ffd8a8');
    }
    g.globalAlpha = 1;

    // Slow ripples in world space.
    for (const r of this.ripples) {
      const x = Math.round(r.x - cx + HALF + Math.sin(t * 0.01 + r.p) * 12);
      if (x < -30 || x > W + 30) continue;
      const y = GY + 4 + r.y;
      g.globalAlpha = 0.16 + 0.1 * Math.sin(t * 0.02 * r.sp + r.p);
      px(g, x, y, r.w, 1, '#9fc6d8');
      g.globalAlpha = 1;
    }
  }

  update() {}
}

// ------------------------------------------------------------------ library

// The Scarlet library: tall shelves, arched windows and candle light.
class LibraryStage {
  constructor() {
    this.name = 'library';
    this.label = 'SCARLET LIBRARY';
    this.width = STAGE_W;
    this.wall = this.buildWall();
    this.shelves = this.buildShelves();
    this.candles = this.buildCandles();
    this.fore = this.buildFore();

    const rng = mulberry32(9191);
    this.motes = [];
    for (let i = 0; i < 30; i++) {
      this.motes.push({ x: rng() * 620, y: 20 + rng() * 150, p: rng() * 6.28, sp: 0.1 + rng() * 0.3 });
    }
  }

  buildWall() {
    const lay = bgLayer(0.03);
    const g = lay.g;
    const w = lay.w;
    const grd = g.createLinearGradient(0, 0, 0, GY);
    grd.addColorStop(0, '#1a1014');
    grd.addColorStop(0.5, '#2a1a1c');
    grd.addColorStop(1, '#3a2626');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, GY);

    // Three arched windows with night light behind them.
    for (let i = 0; i < 3; i++) {
      const x = Math.round(w * 0.14 + i * w * 0.29);
      const top = 26;
      const ww = 54;
      const hh = 96;
      px(g, x - 4, top, ww + 8, hh + 6, '#12090c');
      px(g, x, top + 8, ww, hh - 2, '#2c3a5e');
      for (let k = 0; k < 8; k++) {
        g.globalAlpha = 0.06 + k * 0.01;
        px(g, x, top + 8 + k * 11, ww, 11, '#8ea6d8');
      }
      g.globalAlpha = 1;
      // Arch and mullions.
      for (let k = 0; k < 9; k++) {
        const hw = Math.round(Math.sqrt(1 - Math.pow(1 - k / 9, 2)) * (ww / 2));
        px(g, x + ww / 2 - hw, top + k, hw * 2, 1, '#2c3a5e');
      }
      px(g, x + ww / 2 - 1, top, 2, hh, '#12090c');
      px(g, x, top + 44, ww, 2, '#12090c');
    }

    // Wall panelling.
    px(g, 0, GY - 40, w, 2, '#4a3230');
    for (let x = 0; x < w; x += 42) px(g, x, GY - 40, 1, 40, '#2e1e1e');
    return lay;
  }

  // Tall shelves at both sides, thick with books.
  buildShelves() {
    const lay = bgLayer(0.34);
    const g = lay.g;
    const rng = mulberry32(2468);
    const cols = ['#5a2a26', '#3a4a32', '#4a3a5a', '#6a4a24', '#2a3a4a', '#5a3a1a'];
    for (const side of [0.06, 0.94]) {
      const bx = Math.round(lay.w * side);
      const bw = 168;
      const x0 = side < 0.5 ? bx : bx - bw;
      px(g, x0, 16, bw, GY - 16, '#1e1216');
      for (let row = 0; row < 7; row++) {
        const y = 22 + row * 26;
        px(g, x0 + 6, y + 20, bw - 12, 4, '#2e1c1a');
        let x = x0 + 8;
        while (x < x0 + bw - 10) {
          const bwd = 3 + Math.floor(rng() * 5);
          const bh = 14 + Math.floor(rng() * 6);
          px(g, x, y + 20 - bh, bwd, bh, cols[Math.floor(rng() * cols.length)]);
          x += bwd + 1;
        }
      }
      px(g, x0, 16, 4, GY - 16, '#33201c');
      px(g, x0 + bw - 4, 16, 4, GY - 16, '#33201c');
    }
    return lay;
  }

  // Candle sconces between the shelves, each with a pool of light.
  buildCandles() {
    const lay = bgLayer(0.62);
    const g = lay.g;
    for (let i = 0; i < 4; i++) {
      const x = Math.round(lay.w * 0.3 + (i % 2) * lay.w * 0.4);
      const y = 96 + (i > 1 ? 26 : 0);
      px(g, x, y, 2, 14, '#d8c8a8');
      px(g, x - 2, y + 14, 6, 2, '#3a2a24');
      blob(g, x + 1, y - 4, 3, 5, '#ffd98a');
      g.globalAlpha = 0.1;
      blob(g, x + 1, y, 26, 20, '#ffcf7a');
      g.globalAlpha = 1;
    }
    return lay;
  }

  buildFore() {
    const lay = bgLayer(1.2);
    const g = lay.g;
    px(g, 0, H - 10, lay.w, 10, '#120a0c');
    for (let x = 0; x < lay.w; x += 27) px(g, x, H - 26, 5, 26, '#1a1012');
    return lay;
  }

  draw(g, cam, time) {
    const t = time || 0;
    const cx = cam && typeof cam.x === 'number' ? cam.x : 0;

    blit(g, this.wall, cam, 0.03);
    blit(g, this.shelves, cam, 0.34);
    blit(g, this.candles, cam, 0.62);
    this.drawFloor(g, cx);
    blit(g, this.fore, cam, 1.2);

    // Candle flicker and dust in the air.
    for (const m of this.motes) {
      const x = Math.round(m.x - cx * 0.3 + Math.sin(t * 0.014 + m.p) * 12);
      if (x < -4 || x > W + 4) continue;
      const y = Math.round(((m.y + t * m.sp) % 170) + 12);
      g.globalAlpha = 0.25 + 0.25 * Math.sin(t * 0.05 + m.p);
      px(g, x, y, 1, 1, '#ffd8a0');
    }
    g.globalAlpha = 1;
  }

  drawFloor(g, cx) {
    px(g, 0, GY, W, H - GY, '#3a241e');
    px(g, 0, GY, W, 2, '#5e3a2a');
    px(g, 0, GY + 2, W, 2, '#4a2c20');
    px(g, 0, GY + 4, W, H - GY - 4, '#2e1c18');

    // Parquet: long boards that run back toward the horizon.
    const step = 38;
    const first = Math.floor((cx - W / 2 - 40) / step) * step;
    for (let wx = first; wx <= cx + W / 2 + 40; wx += step) {
      const x = Math.round(wx - cx + HALF);
      px(g, x, GY + 2, 1, H - GY - 2, '#241410');
    }
    for (let i = 1; i <= 4; i++) px(g, 0, GY + 6 + i * 9, W, 1, '#402520');

    // A long runner rug under the fight.
    px(g, 0, GY + 16, W, 22, '#5a1a22');
    px(g, 0, GY + 16, W, 1, '#8a3a3a');
    px(g, 0, GY + 37, W, 1, '#8a3a3a');
    for (let x = 0; x < W; x += 12) {
      g.globalAlpha = 0.25;
      px(g, x, GY + 22, 4, 1, '#d8a05a');
      g.globalAlpha = 1;
    }
  }

  update() {}
}

// ------------------------------------------------------------------ fiesta's hub

// A night city with a mythical party skyline. The fight stands on the back of
// a giant floating pink whale while multicolour whales drift over the city.
// A wrestling-style billboard behind the fight shows both fighters' portraits,
// names and titles, and which side is winning right now.

function sparkle(g, x, y, r, color) {
  const rr = Math.max(1, Math.round(r));
  const xx = Math.round(x);
  const yy = Math.round(y);
  px(g, xx - rr, yy, rr * 2 + 1, 1, color);
  px(g, xx, yy - rr, 1, rr * 2 + 1, color);
  if (rr > 1) px(g, xx - 1, yy - 1, 3, 3, color);
}

function drawPartyHat(g, cx, baseY, w, h) {
  const base = Math.round(baseY);
  const half = Math.round(w / 2);
  for (let k = 0; k < h; k++) {
    const f = k / Math.max(1, h);
    const hw = Math.max(1, Math.round(half * f));
    px(g, Math.round(cx - hw), base - h + k, hw * 2, 1, Math.floor(k / 3) % 2 ? '#ffd25e' : '#ff5fa8');
  }
  px(g, Math.round(cx), base - h - 2, 2, 2, '#fff2c4');
  px(g, Math.round(cx - half), base - h + 1, 1, 2, '#fff2c4');
}

function drawBalloon(g, x, y, w, h, color, hi, t, phase, anchorX, anchorY) {
  const bob = Math.sin(t * 0.02 + phase) * 2.5;
  const xx = Math.round(x + Math.sin(t * 0.014 + phase) * 1.5);
  const yy = Math.round(y + bob);
  const rx = Math.max(2, Math.round(w / 2));
  const ry = Math.max(2, Math.round(h / 2));
  if (anchorX !== undefined && anchorY !== undefined) {
    for (let k = 0; k <= 12; k++) {
      const q = k / 12;
      const sx = Math.round(xx + (anchorX - xx) * q + Math.sin(q * Math.PI) * 3);
      const sy = Math.round(yy + ry + (anchorY - (yy + ry)) * q);
      px(g, sx, sy, 1, 1, 'rgba(255,225,245,0.45)');
    }
  }
  blob(g, xx, yy, rx, ry, color);
  blob(g, xx - 1, yy - 1, rx - 2, ry - 2, color);
  blob(g, xx - Math.max(1, Math.round(rx * 0.32)), yy - Math.max(1, Math.round(ry * 0.35)), Math.max(1, Math.round(rx * 0.28)), Math.max(1, Math.round(ry * 0.28)), hi);
  px(g, xx - 1, yy + ry, 2, 2, color);
}

// A small floating party whale in the distance, with its own colour family.
function drawBgWhale(g, x, y, s, cols, t, phase, flip) {
  const shade = cols[0];
  const body = cols[1];
  const light = cols[2];
  const dir = flip || 1;
  const bob = Math.sin(t * 0.016 + phase) * 3;
  const xx = Math.round(x + Math.sin(t * 0.006 + phase) * 2);
  const yy = Math.round(y + bob);
  const rx = Math.max(9, Math.round(26 * s));
  const ry = Math.max(4, Math.round(11 * s));

  // Soft glow around the whale.
  g.save();
  g.globalAlpha = 0.14;
  blob(g, xx, yy, rx + 8, ry + 6, body);
  g.globalAlpha = 1;

  // Tail on the far side; head on the body's dir side.
  const tx = xx - dir * Math.round(rx * 1.02);
  const ty = yy - Math.round(ry * 0.15);
  for (let k = 0; k < Math.max(3, Math.round(9 * s)); k++) {
    px(g, tx - dir * k, ty - Math.round(k * 0.4), 2, 2, shade);
  }
  blob(g, tx - dir * Math.round(5 * s), ty - Math.round(4 * s), Math.max(2, Math.round(8 * s)), Math.max(1, Math.round(2 * s)), body);
  blob(g, tx + dir * Math.round(4 * s), ty - Math.round(4 * s), Math.max(2, Math.round(8 * s)), Math.max(1, Math.round(2 * s)), body);
  blob(g, tx, ty - Math.round(1 * s), Math.max(2, Math.round(6 * s)), Math.max(1, Math.round(3 * s)), shade);

  // Body, belly and fin.
  blob(g, xx, yy, rx, ry, shade);
  blob(g, xx, yy - Math.max(1, Math.round(1.5 * s)), rx - Math.max(1, Math.round(2 * s)), ry - Math.max(1, Math.round(2 * s)), body);
  blob(g, xx + dir * Math.round(3 * s), yy + Math.max(1, Math.round(ry * 0.4)), Math.max(2, Math.round(rx * 0.7)), Math.max(1, Math.round(ry * 0.36)), light);
  blob(g, xx + dir * Math.round(1 * s), yy + Math.max(2, Math.round(ry * 0.8)), Math.max(2, Math.round(7 * s)), Math.max(1, Math.round(3 * s)), shade);
  blob(g, xx - dir * Math.round(rx * 0.25), yy - Math.max(1, Math.round(ry * 0.5)), Math.max(2, Math.round(rx * 0.45)), Math.max(1, Math.round(ry * 0.3)), light);

  // Eye and a tiny party hat.
  const ex = xx + dir * Math.round(rx * 0.58);
  const ey = yy - Math.max(1, Math.round(ry * 0.12));
  px(g, ex, ey, Math.max(1, Math.round(2 * s)), Math.max(1, Math.round(2 * s)), '#1a1030');
  px(g, ex, ey, 1, 1, '#ffffff');
  const hx = ex - dir * Math.round(2 * s);
  const hb = yy - Math.max(2, Math.round(ry * 0.7));
  drawPartyHat(g, hx, hb, Math.max(6, Math.round(10 * s)), Math.max(5, Math.round(8 * s)));

  // A balloon tied to the tail.
  drawBalloon(g, tx - dir * Math.round(4 * s), ty - Math.round(20 * s), Math.max(6, Math.round(10 * s)), Math.max(8, Math.round(12 * s)), cols[1], cols[2], t, phase + 1.3, tx, ty - 2);
  g.restore();
}

// Word wrap for the small billboard titles: words break at a hyphen or hard cut.
function wrapTitle(text, maxChars) {
  const words = String(text || '').toUpperCase().split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    let rest = word;
    while (rest.length > maxChars) {
      let cut = rest.lastIndexOf('-', maxChars - 1);
      cut = cut >= 2 ? cut + 1 : maxChars;
      if (line) {
        lines.push(line);
        line = '';
      }
      lines.push(rest.slice(0, cut));
      rest = rest.slice(cut);
    }
    if (!rest) continue;
    if (!line) line = rest;
    else if (line.length + 1 + rest.length <= maxChars) line += ' ' + rest;
    else {
      lines.push(line);
      line = rest;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

const HUB_WHALES = [
  { ax: 42, ay: 94, p: 0.05, s: 0.64, cols: ['#2fb07a', '#6ee7a0', '#dcffe9'], phase: 0.7, flip: 1 },
  { ax: 438, ay: 116, p: 0.08, s: 0.8, cols: ['#7a52d6', '#b98bff', '#f0e4ff'], phase: 2.4, flip: -1 },
  { ax: 36, ay: 148, p: 0.12, s: 0.92, cols: ['#2f8fd8', '#6fd2ff', '#d8f6ff'], phase: 4.1, flip: 1 },
  { ax: 430, ay: 180, p: 0.16, s: 0.58, cols: ['#e0a020', '#ffd25e', '#fff6cf'], phase: 5.3, flip: -1 },
];

const HUB_LANTERNS = [
  { ax: 38, p: 0.12, y0: 146, sp: 0.24, col: '#ffd28a', ph: 0.4 },
  { ax: 70, p: 0.16, y0: 132, sp: 0.18, col: '#ff9ed8', ph: 2.1 },
  { ax: 350, p: 0.16, y0: 150, sp: 0.22, col: '#ffe6a0', ph: 3.7 },
  { ax: 414, p: 0.16, y0: 150, sp: 0.2, col: '#ff8fc8', ph: 5.0 },
  { ax: 462, p: 0.2, y0: 140, sp: 0.26, col: '#ffd28a', ph: 1.2 },
];

class FiestaHubStage {
  constructor() {
    this.name = 'hub';
    this.label = "FIESTA'S HUB";
    this.width = STAGE_W;
    this.sky = this.buildSky();
    this.farCity = this.buildFarCity();
    this.midCity = this.buildMidCity();
    this.nearCity = this.buildNearCity();

    const srng = mulberry32(1212);
    this.stars = [];
    for (let i = 0; i < 46; i++) {
      this.stars.push({
        x: srng() * W,
        y: 52 + srng() * 100,
        size: srng() < 0.15 ? 2 : 1,
        p: srng() * 6.28,
        sp: 0.02 + srng() * 0.05,
        col: srng() < 0.4 ? '#ffe6f4' : srng() < 0.7 ? '#c8ecff' : '#fff4d0',
      });
    }
    this.confetti = [];
    const crng = mulberry32(3434);
    const ccols = ['#ff6aa8', '#ffd25e', '#6fe8ff', '#6ee7a0', '#b98bff', '#ff9a6a', '#fff4fb'];
    for (let i = 0; i < 34; i++) {
      this.confetti.push({
        x0: crng() * (W + 20),
        y0: crng() * (H + 24),
        speed: 0.16 + crng() * 0.5,
        phase: crng() * 6.28,
        size: crng() < 0.25 ? 2 : 1,
        depth: 0.4 + crng() * 0.8,
        col: ccols[Math.floor(crng() * ccols.length)],
      });
    }
    this.focusWash = this.buildFocusWash();
  }

  // A soft dark band that sits over the city and billboard behind the fight
  // plane. It fades out at the sides and the top, so the party scene stays
  // bright around the edges while the fighters get a calmer backdrop.
  buildFocusWash() {
    const { canvas, g } = makeCanvas(W, H);
    const v = g.createLinearGradient(0, 86, 0, GY);
    v.addColorStop(0, 'rgba(10,4,28,0)');
    v.addColorStop(0.34, 'rgba(10,4,28,0.16)');
    v.addColorStop(0.7, 'rgba(10,4,28,0.32)');
    v.addColorStop(1, 'rgba(10,4,28,0.44)');
    g.fillStyle = v;
    g.fillRect(0, 86, W, GY - 86);
    const hm = g.createLinearGradient(0, 0, W, 0);
    hm.addColorStop(0, 'rgba(0,0,0,0)');
    hm.addColorStop(0.14, 'rgba(0,0,0,1)');
    hm.addColorStop(0.86, 'rgba(0,0,0,1)');
    hm.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalCompositeOperation = 'destination-in';
    g.fillStyle = hm;
    g.fillRect(0, 0, W, H);
    return canvas;
  }

  buildSky() {
    const lay = bgLayer(0.03);
    const g = lay.g;
    const w = lay.w;
    const grd = g.createLinearGradient(0, 0, 0, GY);
    grd.addColorStop(0, '#07041a');
    grd.addColorStop(0.35, '#160b3a');
    grd.addColorStop(0.62, '#30125a');
    grd.addColorStop(0.82, '#641c72');
    grd.addColorStop(0.94, '#a2327f');
    grd.addColorStop(1, '#d9588f');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, GY);

    // Soft nebula glow behind the city.
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (const n of [
      { x: w * 0.28, y: 96, rx: 120, ry: 38, c: '#3a2a8a', a: 0.25 },
      { x: w * 0.7, y: 74, rx: 150, ry: 42, c: '#5a2070', a: 0.22 },
      { x: w * 0.52, y: 140, rx: 180, ry: 30, c: '#8a2a78', a: 0.18 },
    ]) {
      g.globalAlpha = n.a;
      blob(g, n.x, n.y, n.rx, n.ry, n.c);
    }
    g.restore();

    // Stars.
    const srng = mulberry32(8801);
    for (let i = 0; i < 210; i++) {
      const sx = srng() * w;
      const sy = srng() * 160;
      const s = srng() < 0.14 ? 2 : 1;
      const col = srng() < 0.25 ? '#ffd8f2' : srng() < 0.5 ? '#b8e8ff' : '#fff6d8';
      g.globalAlpha = 0.35 + srng() * 0.55;
      px(g, sx, sy, s, s, col);
    }
    g.globalAlpha = 1;

    // Big warm moon in the upper right.
    const mx = Math.round(w * 0.77);
    const my = 74;
    for (let r = 54; r > 20; r -= 3) {
      g.globalAlpha = 0.012 + (54 - r) * 0.001;
      blob(g, mx, my, r, r, '#ffe8c8');
    }
    g.globalAlpha = 1;
    blob(g, mx, my, 23, 23, '#ffe8c8');
    blob(g, mx - 3, my - 3, 20, 20, '#fff8e6');
    blob(g, mx + 8, my - 4, 5, 5, '#f0d8b4');
    blob(g, mx - 7, my + 7, 4, 4, '#efd6b2');
    blob(g, mx + 1, my + 10, 3, 3, '#e9cfac');

    // Warm horizon glow.
    for (let i = 0; i < 16; i++) {
      g.globalAlpha = 0.035;
      px(g, 0, GY - 46 + i * 3, w, 3, '#ff8ac8');
    }
    g.globalAlpha = 1;
    return lay;
  }

  buildFarCity() {
    const lay = bgLayer(0.14);
    const g = lay.g;
    const rng = mulberry32(4411);
    let x = -6;
    while (x < lay.w + 10) {
      const bw = 14 + Math.floor(rng() * 34);
      const bh = 30 + Math.floor(rng() * 82);
      const top = GY - bh;
      px(g, x, top, bw, bh + 12, rng() < 0.5 ? '#1a0f3c' : '#20144a');
      if (rng() < 0.3) px(g, x + Math.floor(bw / 2), top - 10, 1, 10, '#2a1a58');
      if (rng() < 0.2) blob(g, x + bw / 2, top, Math.max(2, bw * 0.4), 5, '#24164e');
      for (let wy = top + 6; wy < GY - 8; wy += 7) {
        for (let wx = x + 3; wx < x + bw - 3; wx += 5) {
          if (rng() < 0.28) px(g, wx, wy, 1, 2, rng() < 0.3 ? '#ffd68a' : rng() < 0.5 ? '#ff7ac8' : '#7fe8ff');
        }
      }
      x += bw + 1 + Math.floor(rng() * 5);
    }
    g.globalAlpha = 0.2;
    px(g, 0, GY - 26, lay.w, 26, '#3a1250');
    g.globalAlpha = 1;
    return lay;
  }

  buildMidCity() {
    const lay = bgLayer(0.26);
    const g = lay.g;
    const rng = mulberry32(6712);
    const neonCols = ['#ff4fa3', '#39d8ff', '#ffd25e', '#b98bff', '#6ee7a0'];
    let x = -10;
    let idx = 0;
    while (x < lay.w + 10) {
      const bw = 22 + Math.floor(rng() * 38);
      const bh = 44 + Math.floor(rng() * 72);
      const top = GY - bh;
      const base = ['#1d1038', '#25153f', '#180d30'][Math.floor(rng() * 3)];
      px(g, x, top, bw, bh + 20, base);
      const nc = neonCols[Math.floor(rng() * neonCols.length)];
      px(g, x - 1, top, bw + 2, 2, '#3a2058');
      if (rng() < 0.6) px(g, x + 2, top + 2, bw - 4, 1, nc);
      if (rng() < 0.35) px(g, x + Math.floor(bw / 2), top - 12, 1, 12, '#4a2a68');
      if (rng() < 0.35) px(g, x + 3, top + 8, 1, Math.floor(bh * 0.45), nc);
      for (let wy = top + 10; wy < GY - 10; wy += 8) {
        for (let wx = x + 5; wx < x + bw - 4; wx += 7) {
          if (rng() < 0.45) {
            px(g, wx, wy, 3, 4, rng() < 0.2 ? '#ff7ac8' : rng() < 0.35 ? '#7fe8ff' : '#ffd27a');
          } else if (rng() < 0.2) {
            px(g, wx, wy, 3, 4, '#2a1a48');
          }
        }
      }
      if (idx % 4 === 1) {
        const sw = Math.min(bw - 4, 46);
        px(g, x + 3, top - 12, sw + 4, 11, '#120a26');
        drawText(g, idx % 8 === 1 ? 'FIESTA' : 'HUB', x + 5, top - 10, {
          scale: 1,
          color: idx % 8 === 1 ? '#ffd25e' : '#7fe8ff',
          shadow: '#3a0a2a',
        });
      }
      if (idx % 5 === 3) {
        px(g, x + bw - 9, top + 12, 5, 16, nc);
        px(g, x + bw - 7, top + 15, 1, 10, '#fff4fa');
      }
      x += bw + 2 + Math.floor(rng() * 7);
      idx++;
    }
    g.globalAlpha = 0.22;
    for (let i = 0; i < 8; i++) px(g, 0, GY - 18 + i * 2, lay.w, 2, '#ff78b8');
    g.globalAlpha = 1;
    return lay;
  }

  buildNearCity() {
    const lay = bgLayer(0.44);
    const g = lay.g;
    const rng = mulberry32(2299);
    let x = -8;
    while (x < lay.w + 8) {
      const bw = 28 + Math.floor(rng() * 54);
      const bh = 10 + Math.floor(rng() * 20);
      const top = GY - bh;
      px(g, x, top, bw, bh + 6, rng() < 0.5 ? '#100922' : '#150c2c');
      px(g, x, top, bw, 1, rng() < 0.4 ? '#ff5fa8' : '#3a2060');
      if (rng() < 0.4) {
        px(g, x + Math.floor(bw * 0.3), top - 10, 1, 10, '#2a1850');
        px(g, x + Math.floor(bw * 0.3) - 2, top - 12, 5, 2, '#ff5fa8');
      }
      if (rng() < 0.5) px(g, x + 6 + Math.floor(rng() * (bw - 12)), top + 4, 2, 2, '#ffd68a');
      x += bw + 2 + Math.floor(rng() * 10);
    }
    return lay;
  }

  billboardX(cx) {
    return Math.round(240 + (640 - cx) * 0.12 - 158);
  }

  draw(g, cam, time, game) {
    const t = time || 0;
    const cx = cam && typeof cam.x === 'number' ? cam.x : 0;

    blit(g, this.sky, cam, 0.03);
    this.drawAurora(g, t);
    for (const s of this.stars) {
      const a = 0.25 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.sp + s.p));
      g.globalAlpha = a;
      px(g, Math.round(s.x - (cx - 640) * 0.03), Math.round(s.y), s.size, s.size, s.col);
    }
    g.globalAlpha = 1;

    blit(g, this.farCity, cam, 0.14);
    blit(g, this.midCity, cam, 0.26);
    blit(g, this.nearCity, cam, 0.44);
    this.drawBgWhales(g, cx, t);
    this.drawLanterns(g, cx, t);
    this.drawFireworks(g, cx, t);
    this.drawBillboardSupports(g, cx);
    this.drawConfetti(g, cx, t);
    // The focus wash sinks the city and glow behind the fighters. The whale,
    // billboard and balloons sit in front of it and stay bright.
    g.drawImage(this.focusWash, 0, 0);
    this.drawMainWhale(g, cx, t);
    this.drawBillboard(g, cx, t, game);
    this.drawBunting(g, cx);
    this.drawBalloons(g, cx, t);

    g.globalAlpha = 0.1;
    px(g, 0, 0, W, 10, '#05020e');
    g.globalAlpha = 1;
  }

  drawAurora(g, t) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    const bands = [
      { y: 90, amp: 16, len: 0.011, ph: 0.2, col: '#ff5ec8', a: 0.07, w: 10 },
      { y: 108, amp: 12, len: 0.015, ph: 1.9, col: '#6fe8ff', a: 0.06, w: 8 },
      { y: 126, amp: 14, len: 0.009, ph: 3.2, col: '#b98bff', a: 0.07, w: 11 },
    ];
    for (const b of bands) {
      g.globalAlpha = b.a;
      g.strokeStyle = b.col;
      g.lineWidth = b.w;
      g.beginPath();
      for (let x = -20; x <= W + 20; x += 16) {
        const y = b.y + Math.sin(x * b.len + t * 0.01 + b.ph) * b.amp;
        if (x === -20) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    }
    g.restore();
  }

  drawFireworks(g, cx, t) {
    const bursts = [
      { ax: 64, ay: 112, p: 0.06, col: '#ff8ad8', phase: 0, period: 190, r: 26 },
      { ax: 430, ay: 92, p: 0.06, col: '#ffe07a', phase: 78, period: 220, r: 30 },
      { ax: 370, ay: 172, p: 0.1, col: '#7fe8ff', phase: 142, period: 240, r: 20 },
    ];
    for (const b of bursts) {
      const k = ((t + b.phase) % b.period) / b.period;
      if (k > 0.82) continue;
      const u = k / 0.82;
      const radius = 6 + (1 - (1 - u) * (1 - u)) * b.r;
      const fade = 1 - u;
      const fx = Math.round(b.ax - (cx - 640) * b.p);
      const fy = b.ay;
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.2 * fade;
      blob(g, fx, fy, Math.round(radius * 0.72), Math.round(radius * 0.72), b.col);
      g.globalAlpha = 0.34 * fade;
      g.strokeStyle = b.col;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(fx, fy, radius, 0, Math.PI * 2);
      g.stroke();
      g.globalAlpha = 0.92 * fade;
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2 + b.phase;
        const d = radius * (i % 2 ? 0.78 : 1);
        px(g, Math.round(fx + Math.cos(ang) * d), Math.round(fy + Math.sin(ang) * d * 0.82 + u * u * 8), i % 2 ? 1 : 2, i % 2 ? 1 : 2, b.col);
        if (i % 4 === 0) {
          px(
            g,
            Math.round(fx + Math.cos(ang) * radius * 0.52),
            Math.round(fy + Math.sin(ang) * radius * 0.42 + u * u * 4),
            1,
            1,
            '#ffffff'
          );
        }
      }
      if (u < 0.45) {
        g.globalAlpha = (1 - u / 0.45) * 0.9;
        sparkle(g, fx, fy, 4, '#ffffff');
      }
      g.restore();
    }
  }

  drawBgWhales(g, cx, t) {
    for (const w of HUB_WHALES) {
      const x = w.ax - (cx - 640) * w.p;
      const y = w.ay + Math.sin(t * 0.016 + w.phase) * 3;
      drawBgWhale(g, x, y, w.s, w.cols, t, w.phase, w.flip);
    }
  }

  drawLanterns(g, cx, t) {
    for (const l of HUB_LANTERNS) {
      const x = Math.round(l.ax - (cx - 640) * l.p + Math.sin(t * 0.01 + l.ph) * 4);
      const rise = (t * l.sp + l.ph * 23) % 78;
      const y = Math.round(l.y0 + 66 - rise);
      g.save();
      g.globalAlpha = 0.16;
      blob(g, x, y, 9, 9, l.col);
      g.globalAlpha = 1;
      px(g, x - 2, y - 3, 5, 7, l.col);
      px(g, x - 1, y - 2, 3, 5, '#fff4d8');
      px(g, x, y - 5, 1, 2, '#ffd68a');
      px(g, x, y + 4, 1, 2, l.col);
      g.restore();
    }
  }

  drawBillboardSupports(g, cx) {
    const x = this.billboardX(cx);
    const y = 138;
    for (const dx of [70, 246]) {
      px(g, x + dx, y, 3, GY - y, '#1c1034');
      px(g, x + dx, y, 1, GY - y, '#4a2a70');
    }
    px(g, x + 68, y + 14, 182, 2, '#2a1750');
    px(g, x + 68, y + 38, 182, 2, '#2a1750');
    for (let k = 0; k < 5; k++) {
      px(g, x + 74 + k * 40, y + 16, 1, 22, '#3a2362');
    }
  }

  drawMainWhale(g, cx, t) {
    const body = '#ff9bd2';
    const light = '#ffc6e5';
    const hi = '#ffe8f5';
    const shade = '#dd62ab';
    const deep = '#a83d86';

    // Tail fluke rising behind the back on the right. Two passes of
    // overlapping blobs make a smooth stalk; the flukes spread like a heart.
    const tailSway = Math.sin(t * 0.012) * 3;
    const tailBaseX = 390;
    const fx = Math.round(tailBaseX + 16 + tailSway);
    const fy = 154;
    const steps = 22;
    for (let k = 0; k <= steps; k++) {
      const q = k / steps;
      const sx = Math.round(tailBaseX + q * q * 16 + tailSway * q * q);
      const sy = Math.round(GY + 2 - q * 62);
      const r = Math.round(12 - q * 6);
      blob(g, sx, sy, r, r, shade);
    }
    for (let k = 0; k <= steps; k++) {
      const q = k / steps;
      const sx = Math.round(tailBaseX + q * q * 16 + tailSway * q * q) - 1;
      const sy = Math.round(GY + 2 - q * 62) - 1;
      const r = Math.max(2, Math.round(10 - q * 6));
      blob(g, sx, sy, r, r, body);
    }
    for (let k = 1; k < steps - 2; k += 2) {
      const q = k / steps;
      const sx = Math.round(tailBaseX + q * q * 16 + tailSway * q * q) - Math.round(6 - q * 4);
      const sy = Math.round(GY + 2 - q * 62);
      blob(g, sx, sy, 2, 2, light);
    }
    blob(g, fx - 19, fy - 2, 27, 12, shade);
    blob(g, fx + 17, fy - 7, 25, 11, shade);
    blob(g, fx - 19, fy - 4, 24, 9, body);
    blob(g, fx + 17, fy - 9, 22, 8, body);
    blob(g, fx - 22, fy - 8, 15, 4, light);
    blob(g, fx + 14, fy - 12, 13, 3, light);
    blob(g, fx, fy - 1, 6, 5, deep);
    blob(g, fx - 1, fy - 3, 4, 4, body);
    sparkle(g, fx - 28, fy - 4, 3, '#fff2c4');
    sparkle(g, fx + 26, fy - 9, 2, '#fff2c4');
    // Gold ribbon tied around the tail root.
    px(g, 378, GY - 24, 28, 4, '#ffd25e');
    px(g, 380, GY - 24, 24, 1, '#fff2c4');
    px(g, 400, GY - 26, 6, 8, '#ff5fa8');
    px(g, 399, GY - 28, 4, 4, '#ffd25e');

    // Whale back: the visible strip the fighters stand on. The top edge is a
    // deeper magenta shade so pale feet and skirts read against it, with the
    // bright highlight moved just below the landing line.
    px(g, 0, GY, W, H - GY, body);
    px(g, 0, GY, W, 1, '#8f2d74');
    px(g, 0, GY + 1, W, 2, '#c94b9a');
    px(g, 0, GY + 3, W, 3, '#ee72bb');
    px(g, 0, GY + 6, W, 1, hi);
    px(g, 0, GY + 7, W, 4, body);
    px(g, 0, GY + 11, W, 4, '#f77dbd');
    px(g, 0, GY + 15, W, 8, '#e96bb0');
    px(g, 0, GY + 23, W, 20, '#d65aa3');
    px(g, 0, GY + 43, W, 20, '#c24e97');

    // Whale skin spots and twinkles along the back, clear of the landing line.
    for (let i = 0; i < 30; i++) {
      const wx = (i * 173 + 61) % 1280;
      const sx = Math.round(wx - cx + HALF);
      if (sx < -8 || sx > W + 8) continue;
      const wy = GY + 11 + ((i * 5) % 17);
      if (i % 5 === 0) {
        g.globalAlpha = 0.35 + 0.35 * Math.sin(t * 0.04 + i);
        sparkle(g, sx, wy, 2, '#fff4fa');
        g.globalAlpha = 1;
      } else {
        g.globalAlpha = 0.32;
        blob(g, sx, wy, 3 + (i % 2), 1, '#ffd8ec');
        g.globalAlpha = 1;
      }
    }

    // Whale head rising over the left end of the back, facing the fight.
    const headX = 62 - Math.sin(t * 0.012) * 1.5;
    const headY = 238 + Math.sin(t * 0.015) * 1.5;
    blob(g, headX, headY, 62, 74, shade);
    blob(g, headX + 2, headY - 2, 59, 71, body);
    blob(g, headX + 10, headY - 22, 42, 38, light);
    blob(g, headX + 14, headY - 40, 26, 22, '#ffd9ee');
    blob(g, headX + 18, headY - 56, 18, 10, hi);
    g.save();
    g.globalAlpha = 0.5;
    blob(g, headX + 46, headY - 34, 10, 5, '#ff5f9e');
    g.restore();
    const ex = Math.round(headX + 26);
    const ey = Math.round(headY - 38);
    blob(g, ex, ey, 8, 10, '#3a123e');
    blob(g, ex - 1, ey - 1, 5, 7, '#4b1a52');
    blob(g, ex - 2, ey - 5, 3, 3, '#ffffff');
    blob(g, ex + 2, ey + 1, 2, 2, '#9fe8ff');
    px(g, ex + 6, ey - 9, 4, 2, '#3a123e');
    px(g, ex + 8, ey - 11, 2, 3, '#3a123e');
    for (let k = 0; k < 26; k++) {
      const q = k / 25;
      const mx = Math.round(headX + 16 + q * 38);
      const my = Math.round(headY - 35 + Math.sin(q * Math.PI) * 4);
      px(g, mx, my, 2, 1, '#8f2a6e');
    }
    g.save();
    g.globalAlpha = 0.85;
    sparkle(g, headX + 50, headY - 42, 3, '#fff2c4');
    g.restore();
    drawPartyHat(g, headX - 6, headY - 60, 22, 24);

    // Party sparkle plume rising from the blowhole.
    for (let i = 0; i < 3; i++) {
      const q = (t * 0.012 + i * 0.33) % 1;
      const sx = Math.round(headX - 24 + Math.sin(i * 2.1 + t * 0.02) * 4);
      const sy = Math.round(headY - 66 - q * 16);
      g.globalAlpha = 0.75 * (1 - q);
      sparkle(g, sx, sy, 2, i % 2 ? '#ffffff' : '#ffe6f4');
    }
    g.globalAlpha = 1;

    // A few drifting sparkles just above the whale's back.
    for (let i = 0; i < 4; i++) {
      const bx = 132 + i * 64;
      const by = GY - 8 - (Math.sin(t * 0.02 + i * 1.7) * 0.5 + 0.5) * 14;
      g.globalAlpha = 0.3 + 0.25 * Math.sin(t * 0.05 + i);
      sparkle(g, bx, Math.round(by), 2, i % 2 ? '#ffffff' : '#ffe6f4');
      g.globalAlpha = 1;
    }
  }

  drawBillboard(g, cx, t, game) {
    const x = this.billboardX(cx);
    const y = 54;
    const w = 316;
    const h = 84;
    const p1 = game && game.p1;
    const p2 = game && game.p2;
    const ch1 = p1 && p1.char;
    const ch2 = p2 && p2.char;
    const n1 = ch1 && ch1.name ? String(ch1.name) : 'P1';
    const n2 = ch2 && ch2.name ? String(ch2.name) : 'P2';
    const hp1 = p1 && p1.maxHealth ? p1.health / p1.maxHealth : 1;
    const hp2 = p2 && p2.maxHealth ? p2.health / p2.maxHealth : 1;
    const leader = Math.abs(hp1 - hp2) < 0.001 ? 0 : hp1 > hp2 ? 1 : 2;

    // Neon glow behind the frame.
    g.save();
    g.globalAlpha = 0.18 + 0.06 * Math.sin(t * 0.06);
    px(g, x - 6, y - 6, w + 12, h + 12, '#ff4fa3');
    g.globalAlpha = 0.12;
    px(g, x - 3, y - 3, w + 6, h + 6, '#6fe8ff');
    g.restore();

    // Frame and dark board.
    px(g, x - 2, y - 2, w + 4, h + 4, '#ff4fa3');
    px(g, x, y, w, h, '#160b2a');
    px(g, x + 2, y + 2, w - 4, 1, '#6fe8ff');

    // Chasing marquee bulbs around the edge.
    const bulbCols = ['#ffd86e', '#ff7ac8', '#6fe8ff'];
    const step = Math.floor(t / 8);
    for (let i = 0; i < 30; i++) {
      px(g, x + 8 + i * 10, y - 1, 2, 2, bulbCols[(i + step) % 3]);
      px(g, x + 8 + i * 10, y + h - 1, 2, 2, bulbCols[(i + 1 + step) % 3]);
    }
    for (let i = 0; i < 8; i++) {
      const by = y + 8 + i * 9;
      px(g, x - 1, by, 2, 2, bulbCols[(i + step) % 3]);
      px(g, x + w - 1, by, 2, 2, bulbCols[(i + 2 + step) % 3]);
    }

    // Top title banner.
    drawText(g, "FIESTA'S HUB", x + w / 2, y + 4, { scale: 1, align: 'center', color: '#ffe9a8', shadow: '#3a0a2a' });
    sparkle(g, x + w / 2 - 46, y + 7, 2, '#ffe9a8');
    sparkle(g, x + w / 2 + 46, y + 7, 2, '#ffe9a8');
    const blink = Math.floor(t / 16) % 2 === 0;
    px(g, x + w - 34, y + 6, 3, 3, blink ? '#ff4fa3' : '#7a2a52');
    drawText(g, 'LIVE', x + w - 29, y + 4, { scale: 1, color: blink ? '#ff8ad8' : '#a8507e' });

    // Fighter cards and the centre winner column.
    this.drawFighterCard(g, x + 4, y + 15, 122, 54, 1, p1, n1, ch1, leader === 1);
    this.drawFighterCard(g, x + 190, y + 15, 122, 54, 2, p2, n2, ch2, leader === 2);
    this.drawWinnerColumn(g, x + 130, y + 15, 56, 54, leader, n1, n2, t);

    // Bottom strip states who is ahead right now.
    px(g, x + 4, y + 71, w - 8, 10, '#100820');
    px(g, x + 4, y + 71, w - 8, 1, 'rgba(255,233,168,0.25)');
    const winning =
      leader === 1 ? `WINNING: ${n1}` : leader === 2 ? `WINNING: ${n2}` : 'EVEN MATCH - NO LEADER YET';
    drawText(g, winning, x + w / 2, y + 73, {
      scale: 1,
      align: 'center',
      color: leader ? '#ffe9a8' : '#c8b8e0',
      shadow: '#20081a',
    });
  }

  drawFighterCard(g, x, y, w, h, side, f, name, ch, leader) {
    const sideCol = side === 1 ? '#6fe4ff' : '#ff8ad8';
    const col = leader ? '#ffd86e' : sideCol;
    px(g, x, y, w, h, leader ? '#2a1844' : '#1e1034');
    px(g, x, y, w, 1, col);
    px(g, x, y + h - 1, w, 1, col);
    px(g, x, y, 1, h, col);
    px(g, x + w - 1, y, 1, h, col);
    px(g, x + 2, y + 2, w - 4, 1, leader ? 'rgba(255,216,110,0.3)' : 'rgba(140,180,255,0.16)');
    if (leader) {
      sparkle(g, x + 4, y + 4, 2, '#fff2c4');
      sparkle(g, x + w - 5, y + 4, 2, '#fff2c4');
    }

    // Portrait.
    const px0 = x + 4;
    const py0 = y + 5;
    const ps = 34;
    px(g, px0 - 1, py0 - 1, ps + 2, ps + 2, col);
    px(g, px0, py0, ps, ps, '#0f0820');
    let drew = false;
    if (ch) drew = charBust(g, ch, px0 + ps / 2, py0 + ps / 2 + 1, ps - 2, (f && f.palette) | 0);
    if (!drew) {
      drawText(g, name.slice(0, 1) || (side === 1 ? '1' : '2'), px0 + ps / 2, py0 + 11, {
        scale: 2,
        align: 'center',
        color: sideCol,
      });
    }

    // Name and title.
    const tx = px0 + ps + 3;
    const tw = x + w - 4 - tx;
    const ns = textWidth(name, 2) <= tw ? 2 : 1;
    drawText(g, name, tx, y + 5, { scale: ns, color: leader ? '#ffe9a8' : '#fff4fb', shadow: '#1a0c2a' });
    const maxChars = Math.max(6, Math.floor((tw + 1) / 6));
    const tag = ch && ch.tag ? String(ch.tag) : 'ROUND READY';
    const lines = wrapTitle(tag, maxChars).slice(0, 3);
    let ty = y + 5 + (ns === 2 ? 16 : 11);
    for (const line of lines) {
      drawText(g, line, tx, ty, { scale: 1, color: sideCol });
      ty += 8;
    }

    // Health bar shows the live share behind the winning label.
    const frac = f && f.maxHealth ? Math.max(0, Math.min(1, f.health / f.maxHealth)) : 1;
    px(g, x + 4, y + h - 6, w - 8, 4, '#10071e');
    const fw = Math.round((w - 10) * frac);
    if (fw > 0) {
      px(g, x + 5, y + h - 5, fw, 2, leader ? '#ffd86e' : sideCol);
      px(g, x + 5, y + h - 5, fw, 1, '#fff4fa');
    }
  }

  drawWinnerColumn(g, x, y, w, h, leader, n1, n2, t) {
    px(g, x, y, w, h, '#120a26');
    px(g, x, y, w, 1, '#3a2060');
    px(g, x, y + h - 1, w, 1, '#3a2060');
    px(g, x, y, 1, h, '#3a2060');
    px(g, x + w - 1, y, 1, h, '#3a2060');
    drawText(g, "WHO'S", x + w / 2, y + 5, { scale: 1, align: 'center', color: '#c8b8e0' });
    drawText(g, 'WINNING', x + w / 2, y + 14, { scale: 1, align: 'center', color: '#ffe9a8' });
    if (leader === 0) {
      drawText(g, 'VS', x + w / 2, y + 27, { scale: 2, align: 'center', color: '#ff8ad8', shadow: '#3a0a2a' });
    } else {
      const dir = leader === 1 ? -1 : 1;
      const ax = x + w / 2;
      const ay = y + 31;
      const pulse = 0.5 + 0.5 * Math.sin(t * 0.12);
      g.save();
      g.globalAlpha = 0.35 + 0.35 * pulse;
      blob(g, ax, ay + 5, 12, 8, '#ffd86e');
      g.restore();
      g.fillStyle = '#ffd86e';
      g.beginPath();
      if (dir < 0) {
        g.moveTo(ax - 12, ay + 5);
        g.lineTo(ax - 1, ay);
        g.lineTo(ax - 1, ay + 10);
      } else {
        g.moveTo(ax + 12, ay + 5);
        g.lineTo(ax + 1, ay);
        g.lineTo(ax + 1, ay + 10);
      }
      g.closePath();
      g.fill();
      sparkle(g, ax + dir * 5, ay + 5, 3, '#fff2c4');
      drawText(g, leader === 1 ? n1 : n2, x + w / 2, y + 45, { scale: 1, align: 'center', color: '#fff4fb' });
    }
  }

  drawBunting(g, cx) {
    const x = this.billboardX(cx);
    const sag = 10;
    const span = (x1, y1, x2, y2, start) => {
      const n = 26;
      for (let i = 0; i <= n; i++) {
        const q = i / n;
        const sx = Math.round(x1 + (x2 - x1) * q);
        const sy = Math.round(y1 + (y2 - y1) * q + Math.sin(q * Math.PI) * sag);
        px(g, sx, sy, 1, 1, '#e8c8f0');
        if (i > 2 && i < n - 2 && i % 4 === 2) {
          const col = ['#ff6aa8', '#ffd25e', '#6fe8ff', '#6ee7a0', '#b98bff', '#ff9a6a'][(i + start) % 6];
          for (let k = 0; k < 7; k++) {
            const hw = Math.max(1, Math.round(4 - k * 0.5));
            px(g, sx - hw, sy + 1 + k, hw * 2, 1, col);
          }
        }
      }
    };
    span(-8, 58, x + 8, 62, 0);
    span(W + 8, 58, x + 308, 62, 3);
  }

  drawBalloons(g, cx, t) {
    const drift = (cx - 640) * 0.03;
    const sets = [
      // Left cluster tied near the whale's hat.
      { x: 65 - drift, y: 124, w: 16, h: 20, c: '#ffd25e', hc: '#fff4c8', ph: 1.4, ax: 62 - drift, ay: 186 },
      { x: 72 - drift, y: 152, w: 18, h: 22, c: '#ff6aa8', hc: '#ffd4e8', ph: 0.2, ax: 66 - drift, ay: 190 },
      { x: 14 - drift, y: 176, w: 14, h: 18, c: '#6fe8ff', hc: '#e0fbff', ph: 2.8, ax: 44 - drift, ay: 194 },
      // Right cluster tied near the tail fluke.
      { x: 428 - drift, y: 150, w: 17, h: 21, c: '#6ee7a0', hc: '#e0fff0', ph: 0.9, ax: 412 - drift, ay: 162 },
      { x: 452 - drift, y: 126, w: 15, h: 19, c: '#b98bff', hc: '#f0e6ff', ph: 2.2, ax: 416 - drift, ay: 158 },
      { x: 446 - drift, y: 166, w: 16, h: 20, c: '#ffd25e', hc: '#fff4c8', ph: 3.6, ax: 418 - drift, ay: 164 },
      // Free balloon floating above the lavender whale.
      { x: 456 - drift, y: 92, w: 14, h: 18, c: '#ff6aa8', hc: '#ffd4e8', ph: 5.1 },
    ];
    for (const b of sets) drawBalloon(g, b.x, b.y, b.w, b.h, b.c, b.hc, t, b.ph, b.ax, b.ay);
  }

  drawConfetti(g, cx, t) {
    for (const c of this.confetti) {
      const y = (c.y0 + t * c.speed) % (H + 24) - 12;
      let x = c.x0 - (cx - 640) * c.depth * 0.5 + Math.sin(t * 0.02 + c.phase) * 16;
      x = ((x % (W + 20)) + (W + 20)) % (W + 20) - 10;
      const w = c.size + (Math.floor(t * 0.05 + c.phase) % 2 ? 1 : 0);
      g.globalAlpha = 0.4 + 0.3 * Math.sin(t * 0.03 + c.phase);
      px(g, Math.round(x), Math.round(y), w, c.size, c.col);
      g.globalAlpha = 1;
    }
  }

  update() {}
}

// Lighting data for each stage: ambient colour and strength, a key light
// (direction points toward the light), fixed lights (lamps, moon, windows)
// with optional flicker, fog, and light shafts for the volumetric pass.
// x is a world x coordinate (0..1280 for parallax 1), y is screen height
// (0 top, 270 bottom, floor at 214). Lights with parallax < 1 sit in the
// background layers and move slower with the camera.
const STAGE_LIGHTING = {
  forest: {
    ambient: '#8fb3b8',
    ambientIntensity: 0.74,
    key: { dir: [-0.45, -0.9], color: '#d4efe0', intensity: 0.55 },
    lights: [
      { x: 150, y: 34, radius: 130, color: '#d8efe2', intensity: 0.5, parallax: 0.03, emissive: true },
      { x: 520, y: 156, radius: 145, color: '#8fe0c0', intensity: 0.3, parallax: 0.92 },
      { x: 780, y: 162, radius: 150, color: '#9fe8c8', intensity: 0.3, parallax: 0.92 },
      { x: 470, y: 130, radius: 26, color: '#eaffb0', intensity: 0.45, flicker: [0.5, 0.11, 0.4] },
      { x: 640, y: 100, radius: 22, color: '#eaffb0', intensity: 0.4, flicker: [0.6, 0.17, 2.1] },
      { x: 810, y: 140, radius: 24, color: '#eaffb0', intensity: 0.38, flicker: [0.5, 0.09, 4] },
    ],
    fog: { color: '#9fd0bc', density: 0.16, speed: 0.12, parallax: 0.24 },
    shafts: [
      { x: -60, y: -34, angle: 0.95, length: 360, width: 22, spread: 74, color: '#dff5e6', alpha: 0.085, parallax: 0.12 },
      { x: 80, y: -42, angle: 0.9, length: 340, width: 16, spread: 58, color: '#cfeede', alpha: 0.065, parallax: 0.18 },
      { x: 220, y: -34, angle: 0.98, length: 320, width: 14, spread: 52, color: '#dff5e6', alpha: 0.05, parallax: 0.24 },
    ],
  },
  training: {
    ambient: '#f4f7fa',
    ambientIntensity: 0.93,
    key: { dir: [0.15, -1], color: '#ffffff', intensity: 0.3 },
    lights: [
      { x: 360, y: 30, rx: 110, ry: 46, color: '#f2fbff', intensity: 0.2, emissive: true },
      { x: 640, y: 26, rx: 120, ry: 48, color: '#f2fbff', intensity: 0.22, emissive: true },
      { x: 860, y: 30, rx: 110, ry: 46, color: '#f2fbff', intensity: 0.2, emissive: true },
      { x: 640, y: 178, radius: 130, color: '#c8f4ff', intensity: 0.18 },
    ],
    fog: { color: '#dff4fb', density: 0.05, speed: 0.1, parallax: 0.15 },
    shafts: [
      { x: -20, y: -20, angle: 1.1, length: 300, width: 26, spread: 70, color: '#eaf8ff', alpha: 0.04, parallax: 0.1 },
      { x: 240, y: -20, angle: 1.0, length: 300, width: 20, spread: 60, color: '#eaf8ff', alpha: 0.035, parallax: 0.16 },
    ],
  },
  sky: {
    ambient: '#7b88b8',
    ambientIntensity: 0.7,
    key: { dir: [0.35, -0.94], color: '#d4e0ff', intensity: 0.5 },
    lights: [
      { x: 120, y: 40, radius: 110, color: '#dfe8ff', intensity: 0.5, parallax: 0.03, emissive: true },
      { x: 330, y: 96, radius: 90, color: '#ff5ea8', intensity: 0.42, parallax: 0.2, emissive: true, flicker: [0.12, 0.08, 0] },
      { x: 600, y: 108, radius: 90, color: '#5cd8ff', intensity: 0.42, parallax: 0.2, emissive: true, flicker: [0.1, 0.06, 1.2] },
      { x: 880, y: 95, radius: 85, color: '#ff5ea8', intensity: 0.36, parallax: 0.2, emissive: true, flicker: [0.14, 0.09, 2.5] },
      { x: 560, y: 150, radius: 110, color: '#ffd25e', intensity: 0.26 },
      { x: 740, y: 140, radius: 110, color: '#7fe8ff', intensity: 0.26 },
    ],
    fog: { color: '#98a8e0', density: 0.14, speed: 0.16, parallax: 0.2 },
    shafts: [
      { x: -40, y: -20, angle: 1.15, length: 320, width: 24, spread: 70, color: '#c8d8ff', alpha: 0.06, parallax: 0.16 },
      { x: 90, y: -20, angle: 1.05, length: 330, width: 22, spread: 64, color: '#bcd4ff', alpha: 0.055, parallax: 0.2 },
      { x: 400, y: -10, angle: 1.2, length: 300, width: 18, spread: 54, color: '#ffb8e0', alpha: 0.04, parallax: 0.24 },
    ],
  },
  bamboo: {
    ambient: '#c79c84',
    ambientIntensity: 0.78,
    key: { dir: [-0.9, -0.42], color: '#ffc680', intensity: 0.62 },
    lights: [
      { x: 70, y: 96, radius: 150, color: '#ffd08a', intensity: 0.62, parallax: 0.05, emissive: true },
      { x: 520, y: 130, radius: 95, color: '#ffb060', intensity: 0.3, parallax: 0.92, flicker: [0.15, 0.22, 1] },
      { x: 740, y: 138, radius: 100, color: '#ffb878', intensity: 0.28, parallax: 0.92, flicker: [0.15, 0.19, 3] },
      { x: 850, y: 110, radius: 70, color: '#ffd890', intensity: 0.3, parallax: 0.4 },
    ],
    fog: { color: '#e0a878', density: 0.15, speed: 0.18, parallax: 0.26 },
    shafts: [
      { x: -80, y: -30, angle: 0.7, length: 380, width: 24, spread: 78, color: '#ffd49a', alpha: 0.1, parallax: 0.1, flicker: [0.08, 0.05, 0] },
      { x: 60, y: -40, angle: 0.74, length: 360, width: 18, spread: 64, color: '#ffcf90', alpha: 0.08, parallax: 0.16 },
      { x: 200, y: -40, angle: 0.68, length: 340, width: 16, spread: 56, color: '#ffd49a', alpha: 0.06, parallax: 0.22 },
    ],
  },
  shrine: {
    ambient: '#8b96c4',
    ambientIntensity: 0.68,
    key: { dir: [-0.5, -0.86], color: '#c8d4ff', intensity: 0.5 },
    lights: [
      { x: 130, y: 36, radius: 105, color: '#d8e0ff', intensity: 0.48, parallax: 0.03, emissive: true },
      { x: 500, y: 118, radius: 72, color: '#ffae5a', intensity: 0.55, parallax: 0.85, flicker: [0.18, 0.24, 0], emissive: true },
      { x: 640, y: 112, radius: 76, color: '#ffb866', intensity: 0.58, parallax: 0.85, flicker: [0.16, 0.21, 1.7], emissive: true },
      { x: 790, y: 120, radius: 72, color: '#ffae5a', intensity: 0.52, parallax: 0.85, flicker: [0.2, 0.27, 3.1], emissive: true },
      { x: 640, y: 176, radius: 150, color: '#ffb86a', intensity: 0.22 },
      { x: 880, y: 100, radius: 60, color: '#ffb060', intensity: 0.4, parallax: 0.5, flicker: [0.15, 0.2, 2] },
    ],
    fog: { color: '#b0a8d8', density: 0.12, speed: 0.12, parallax: 0.22 },
    shafts: [
      { x: -50, y: -30, angle: 1.0, length: 340, width: 20, spread: 66, color: '#cdd6ff', alpha: 0.07, parallax: 0.12 },
      { x: 140, y: -40, angle: 0.96, length: 320, width: 16, spread: 54, color: '#c4d0ff', alpha: 0.05, parallax: 0.18 },
    ],
  },
  lake: {
    ambient: '#b8bcdc',
    ambientIntensity: 0.82,
    key: { dir: [-0.8, -0.6], color: '#ffd8bc', intensity: 0.5 },
    lights: [
      { x: 90, y: 112, radius: 150, color: '#ffd8b8', intensity: 0.55, parallax: 0.05, emissive: true },
      { x: 560, y: 128, rx: 120, ry: 42, color: '#ffd8b0', intensity: 0.28, parallax: 0.4 },
      { x: 760, y: 126, rx: 120, ry: 40, color: '#ffe0c0', intensity: 0.26, parallax: 0.4 },
      { x: 640, y: 148, radius: 140, color: '#d0e4ff', intensity: 0.26 },
      { x: 520, y: 150, radius: 90, color: '#ffe0c8', intensity: 0.2, parallax: 0.9 },
    ],
    fog: { color: '#d8dcf2', density: 0.17, speed: 0.14, parallax: 0.24 },
    shafts: [
      { x: -70, y: 30, angle: 0.42, length: 380, width: 22, spread: 76, color: '#ffe0c8', alpha: 0.075, parallax: 0.1 },
      { x: 40, y: 20, angle: 0.46, length: 360, width: 18, spread: 62, color: '#ffdcc0', alpha: 0.055, parallax: 0.16 },
    ],
  },
  library: {
    ambient: '#a08084',
    ambientIntensity: 0.76,
    key: { dir: [0.4, -0.9], color: '#ffc890', intensity: 0.45 },
    lights: [
      { x: 460, y: 118, radius: 68, color: '#ffb060', intensity: 0.52, parallax: 0.62, flicker: [0.22, 0.3, 0], emissive: true },
      { x: 620, y: 112, radius: 70, color: '#ffb868', intensity: 0.55, parallax: 0.62, flicker: [0.18, 0.25, 1.3], emissive: true },
      { x: 770, y: 120, radius: 68, color: '#ffb060', intensity: 0.5, parallax: 0.62, flicker: [0.24, 0.33, 2.6], emissive: true },
      { x: 880, y: 112, radius: 66, color: '#ffbe70', intensity: 0.48, parallax: 0.62, flicker: [0.2, 0.28, 4], emissive: true },
      { x: 470, y: 66, radius: 100, color: '#9fb8ff', intensity: 0.3, parallax: 0.34 },
      { x: 760, y: 62, radius: 100, color: '#a8c0ff', intensity: 0.28, parallax: 0.34 },
      { x: 640, y: 180, radius: 150, color: '#ffb878', intensity: 0.2 },
    ],
    fog: { color: '#d0b098', density: 0.1, speed: 0.1, parallax: 0.2 },
    shafts: [
      { x: 140, y: -30, angle: 1.05, length: 320, width: 20, spread: 60, color: '#b8c8ff', alpha: 0.075, parallax: 0.3 },
      { x: 360, y: -30, angle: 1.08, length: 310, width: 18, spread: 56, color: '#b8c8ff', alpha: 0.06, parallax: 0.34 },
    ],
  },
  hub: {
    ambient: '#dcc6e8',
    ambientIntensity: 0.84,
    key: { dir: [0.15, -1], color: '#fff0f8', intensity: 0.4 },
    // Dark silhouette ring keeps every fighter readable on the bright party
    // lights and the pink whale.
    characterOutline: { color: '#200620', alpha: 0.9, radius: 1 },
    lights: [
      // Billboard glow, following its 0.12 parallax.
      { x: 77, y: 96, rx: 135, ry: 48, color: '#ff9ed8', intensity: 0.26, parallax: 0.12, emissive: true, flicker: [0.04, 0.05, 0] },
      { x: 118, y: 88, rx: 66, ry: 36, color: '#6fe8ff', intensity: 0.18, parallax: 0.12, emissive: true },
      // Moon.
      { x: 212, y: 74, radius: 85, color: '#ffe6c8', intensity: 0.36, parallax: 0.03, emissive: true },
      // Pink bounce from the whale under the fighters.
      { x: 640, y: 222, rx: 200, ry: 46, color: '#ff9ed8', intensity: 0.07 },
      // City neon pools.
      { x: 30, y: 170, radius: 130, color: '#ff6aa8', intensity: 0.18, parallax: 0.26 },
      { x: 300, y: 164, radius: 120, color: '#7fe8ff', intensity: 0.14, parallax: 0.26 },
      { x: 150, y: 168, radius: 120, color: '#ffd25e', intensity: 0.14, parallax: 0.26 },
    ],
    fog: { color: '#ffb8e8', density: 0.06, speed: 0.14, parallax: 0.2 },
    shafts: [
      { x: 90, y: -30, angle: 0.95, length: 280, width: 18, spread: 56, color: '#ff9ed8', alpha: 0.06, parallax: 0.12 },
      { x: 420, y: -30, angle: 1.15, length: 280, width: 18, spread: 56, color: '#6fe8ff', alpha: 0.05, parallax: 0.12 },
    ],
  },
  ponyville: PONYVILLE_LIGHTING,
};

export function createStage(name) {
  let stage;
  if (name === 'hub') stage = new FiestaHubStage();
  else if (name === 'ponyville') stage = new PonyvilleStage();
  else if (name === 'training') stage = new TrainingStage();
  else if (name === 'sky') stage = new SkyDeckStage();
  else if (name === 'bamboo') stage = new BambooStage();
  else if (name === 'shrine') stage = new ShrineStage();
  else if (name === 'lake') stage = new LakeStage();
  else if (name === 'library') stage = new LibraryStage();
  else stage = new ForestStage();
  stage.lighting = STAGE_LIGHTING[stage.name] || STAGE_LIGHTING.forest;
  return stage;
}
