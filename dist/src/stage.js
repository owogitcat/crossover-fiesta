// Four stages with real depth, drawn with code and whole pixels.
//
// Depth comes from layered parallax and one-point perspective:
//   sky 0.03 | far 0.18 | canopy 0.34 | mist 0.5 | trees 0.62 | floor 1 | foreground 1.14
// Static art is baked once into offscreen canvases in the constructor.
// Only mist, fireflies, light shafts and the floor lines are drawn per frame.

import { GROUND_LINE, STAGE_W, VIEW, WALL } from './config.js';
import { makeCanvas, mulberry32, px } from './util.js';
import { drawText } from './font.js';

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

export function createStage(name) {
  if (name === 'training') return new TrainingStage();
  if (name === 'sky') return new SkyDeckStage();
  if (name === 'bamboo') return new BambooStage();
  if (name === 'shrine') return new ShrineStage();
  if (name === 'lake') return new LakeStage();
  if (name === 'library') return new LibraryStage();
  return new ForestStage();
}
