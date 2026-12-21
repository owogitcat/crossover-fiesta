// Floor decals: short-lived visual marks on the ground. They never take part
// in hit detection or damage. A pack's move events add them by data.

import { GROUND_LINE } from './config.js';

// Deterministic per-seed noise, so the same stomp leaves the same crack.
function n(seed, i) {
  const x = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export class Decals {
  constructor() {
    this.items = [];
  }

  add(x, opts = {}) {
    const life = Math.max(1, Math.round(opts.life === undefined ? 120 : opts.life));
    this.items.push({
      x,
      kind: opts.kind || 'crack',
      life,
      max: life,
      scale: opts.scale === undefined ? 1 : opts.scale,
      seed: opts.seed === undefined ? this.items.length + 1 : opts.seed,
      color: opts.color || '#3a2418',
      hot: opts.hot || '#ffcf6b',
      flip: opts.flip === undefined ? (this.items.length % 2 === 0) : !!opts.flip,
    });
    if (this.items.length > 48) this.items.shift();
  }

  update() {
    for (const d of this.items) d.life--;
    this.items = this.items.filter((d) => d.life > 0);
  }

  clear() {
    this.items.length = 0;
  }

  draw(g) {
    for (const d of this.items) {
      const fade = d.life < 30 ? d.life / 30 : 1;
      const y = GROUND_LINE - 1;
      const s = d.scale;
      const dir = d.flip ? -1 : 1;
      g.save();
      g.globalAlpha = fade;
      if (d.kind === 'spill') {
        // A gold puddle of spilled sake, with a pale shine.
        g.fillStyle = d.hot;
        g.beginPath();
        g.ellipse(d.x, y, 18 * s, 4.5 * s, 0, 0, Math.PI * 2);
        g.fill();
        g.globalAlpha = fade * 0.65;
        g.fillStyle = '#fff3c4';
        g.beginPath();
        g.ellipse(d.x - 5 * s, y - 1.2 * s, 6 * s, 1.4 * s, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
        continue;
      }
      if (d.kind === 'scorch') {
        g.globalAlpha = fade * 0.4;
        g.fillStyle = '#2a160d';
        g.beginPath();
        g.ellipse(d.x, y, 38 * s, 8 * s, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
        continue;
      }
      // Crack: a dark jagged split with two branches and a warm inner edge.
      g.strokeStyle = d.color;
      g.lineWidth = Math.max(1, 2 * s);
      g.lineCap = 'round';
      const pts = [];
      for (let i = 0; i <= 6; i++) {
        const k = i / 6;
        pts.push([d.x + dir * (k - 0.5) * 92 * s, y + (n(d.seed, i) - 0.5) * 8 * s]);
      }
      g.beginPath();
      pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
      g.stroke();
      for (const b of [2, 4]) {
        const [bx, by] = pts[b];
        const [tx, ty] = pts[b + 1];
        const ang = Math.atan2(ty - by, tx - bx) + (b === 2 ? 0.85 : -0.8);
        const len = (16 + n(d.seed, b + 7) * 14) * s;
        g.beginPath();
        g.moveTo(bx, by);
        g.lineTo(bx + Math.cos(ang) * len, by + Math.sin(ang) * len * 0.35 + 3 * s);
        g.stroke();
      }
      g.strokeStyle = d.hot;
      g.globalAlpha = fade * 0.55;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(pts[1][0], pts[1][1] - s);
      g.lineTo(pts[3][0], pts[3][1] - s);
      g.lineTo(pts[5][0], pts[5][1] - s);
      g.stroke();
      g.restore();
    }
  }
}
