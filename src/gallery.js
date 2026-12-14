// F1 cinematic gallery: every procedural backdrop and every shot effect, live,
// with sliders for the parameters. Opened with G while the F1 overlay is on.
// Arrow keys move the list and the value; [ and ] pick the slider; Enter jumps
// between the backdrop list and the effect list.

import { VIEW, GROUND_LINE } from './config.js';
import { drawText } from './font.js';
import { ids, paramsOf, get as getBackdrop } from './cinematic/backdrops.js';
import { RAINBOW } from './vfx.js';

const LABELS = {
  starfield: 'STARFIELD',
  toriiVoid: 'TORII VOID',
  starTunnel: 'STAR TUNNEL',
  puppetTheater: 'PUPPET THEATER',
  frozenLake: 'FROZEN LAKE',
  libraryNight: 'LIBRARY NIGHT',
  redMoonNight: 'RED MOON NIGHT',
};

// The camera the backdrops are drawn around. One object, so a preview never
// allocates.
const STUB = { camera: { x: VIEW.w / 2 } };

// The effect list. Each entry reuses a helper in vfx.js.
const EFFECTS = [
  {
    id: 'letterbox',
    name: 'LETTERBOX BARS',
    params: [{ key: 'bar', label: 'BAR HEIGHT', min: 0, max: 1, step: 0.05, def: 0.5 }],
    draw(g, vfx, t, p) {
      vfx.letterbox(g, VIEW.w, VIEW.h, 6 + 40 * p.bar);
    },
  },
  {
    id: 'cutIn',
    name: 'CHARACTER CUT-IN',
    params: [
      { key: 'slide', label: 'SLIDE', min: 0, max: 1, step: 0.05, def: 1 },
      { key: 'glow', label: 'TONE', kind: 'color', colors: ['#ffd25e', '#7fe8ff', '#e5384f', '#b98bff'] },
    ],
    draw(g, vfx, t, p) {
      vfx.cutIn(g, 16, 54, 448, 132, {
        name: 'FANTASY SEAL',
        sub: 'LEVEL 3 SUPER',
        color: p.glow,
        slide: p.slide,
      });
    },
  },
  {
    id: 'magicCircle',
    name: 'MAGIC CIRCLES',
    params: [{ key: 'size', label: 'RADIUS', min: 0, max: 1, step: 0.05, def: 0.5 }],
    draw(g, vfx, t, p) {
      vfx.magicCircle(g, 240, 118, 54 + 78 * p.size, {
        colors: RAINBOW,
        rot: t * 0.02,
        n: 6,
        alpha: 0.9,
      });
    },
  },
  {
    id: 'orbRing',
    name: 'RING OF ORBS',
    params: [{ key: 'size', label: 'RADIUS', min: 0, max: 1, step: 0.05, def: 0.5 }],
    draw(g, vfx, t, p) {
      vfx.orbRing(g, 240, 118, 8, 40 + 62 * p.size, t * 0.02, 1);
    },
  },
  {
    id: 'beam',
    name: 'RAINBOW BEAM',
    params: [{ key: 'grow', label: 'GROW', min: 0.1, max: 1, step: 0.05, def: 0.9 }],
    draw(g, vfx, t, p) {
      vfx.beam(g, 46, GROUND_LINE - 118, 1, 400, p.grow, t);
    },
  },
  {
    id: 'speedLines',
    name: 'SPEED LINES',
    params: [{ key: 'count', label: 'COUNT', min: 0, max: 1, step: 0.05, def: 0.4 }],
    draw(g, vfx, t, p) {
      if (t % 6 === 0) vfx.speedLines(1, 6 + Math.round(p.count * 26), 60);
      vfx.draw(g);
    },
  },
  {
    id: 'holdFrame',
    name: 'HOLD FRAME',
    params: [{ key: 'tint', label: 'TINT', kind: 'color', colors: ['#ffffff', '#ffd25e', '#bfefff', '#e5384f'] }],
    draw(g, vfx, t, p) {
      vfx.holdFrame(g, VIEW.w, VIEW.h, t, p.tint);
    },
  },
  {
    id: 'flash',
    name: 'FLASH',
    params: [{ key: 'alpha', label: 'ALPHA', min: 0.05, max: 1, step: 0.05, def: 0.6 }],
    draw(g, vfx, t, p) {
      if (t % 30 === 0) vfx.impactFrame('#ffffff', p.alpha);
      vfx.drawFlash(g);
    },
  },
  {
    id: 'shockwave',
    name: 'SHOCKWAVE RING',
    params: [{ key: 'speed', label: 'SPEED', min: 0.2, max: 2, step: 0.1, def: 1 }],
    draw(g, vfx, t, p) {
      const r = 10 + ((t * p.speed) % 70) * 4.2;
      vfx.shockwave(g, 240, 96, r, '#ffd25e', 1 - ((t * p.speed) % 70) / 70);
    },
  },
  {
    id: 'shatter',
    name: 'SHATTER',
    params: [{ key: 'spread', label: 'SPREAD', min: 0.2, max: 1, step: 0.05, def: 0.6 }],
    draw(g, vfx, t, p) {
      vfx.shatter(g, 240, 100, 8 + Math.round(p.spread * 22), 60 * p.spread, t % 90, '#bfefff');
    },
  },
  {
    id: 'chalkboard',
    name: 'CHALKBOARD POPUP',
    params: [{ key: 'size', label: 'SIZE', min: 0.5, max: 1, step: 0.05, def: 0.8 }],
    draw(g, vfx, t, p, game) {
      const w = 400 * p.size;
      const h = 168 * p.size;
      vfx.chalkboard(g, (VIEW.w - w) / 2, 52, w, h, {
        text: 'SHOW YOUR WORK',
        sub: '5L 5M 5H > SEAL',
        color: '#eaf6e8',
      });
    },
  },
];

function defaults(params) {
  const v = {};
  for (const p of params) v[p.key] = p.kind === 'color' ? p.colors[0] : p.def;
  return v;
}

export class Gallery {
  constructor() {
    this.open = false;
    this.index = 0;
    this.param = 0;
    this.t = 0;
    this.slots = [];
    for (const id of ids()) {
      const params = paramsOf(id);
      this.slots.push({ kind: 'backdrop', id, name: LABELS[id] || id, params, values: defaults(params) });
    }
    for (const e of EFFECTS) {
      this.slots.push({ kind: 'effect', id: e.id, name: e.name, params: e.params, values: defaults(e.params), draw: e.draw });
    }
    this.backdrops = this.slots.filter((s) => s.kind === 'backdrop').length;
  }

  toggle() {
    this.open = !this.open;
    this.t = 0;
  }

  select(i) {
    const n = this.slots.length;
    this.index = ((i % n) + n) % n;
    this.param = 0;
    this.t = 0;
  }

  // Enter jumps to the other section, so both lists are one key away.
  other() {
    if (this.index < this.backdrops) this.select(this.backdrops);
    else this.select(0);
  }

  adjust(dir) {
    const slot = this.slots[this.index];
    const p = slot.params[this.param];
    if (!p) return;
    const v = slot.values;
    if (p.kind === 'color') {
      const at = p.colors.indexOf(v[p.key]);
      const next = ((at + dir) % p.colors.length + p.colors.length) % p.colors.length;
      v[p.key] = p.colors[next];
      return;
    }
    const step = p.step || 0.05;
    v[p.key] = Math.min(p.max, Math.max(p.min, v[p.key] + dir * step));
    if (p.count) v[p.key] = Math.round(v[p.key]);
  }

  update(game) {
    const inp = game.input;
    this.t++;
    if (inp.pressed('down')) this.select(this.index + 1);
    if (inp.pressed('up')) this.select(this.index - 1);
    if (inp.pressed('paramNext')) this.param = (this.param + 1) % Math.max(1, this.slots[this.index].params.length);
    if (inp.pressed('paramPrev')) {
      const n = Math.max(1, this.slots[this.index].params.length);
      this.param = (this.param + n - 1) % n;
    }
    if (inp.pressed('right')) this.adjust(1);
    if (inp.pressed('left')) this.adjust(-1);
    if (inp.pressed('start')) {
      this.other();
    }
  }

  // ---------------------------------------------------------------- drawing

  panel(g, x, y, w, h) {
    g.fillStyle = 'rgba(6,9,13,0.9)';
    g.fillRect(x, y, w, h);
    g.strokeStyle = '#2a3640';
    g.lineWidth = 1;
    g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }

  draw(g, game) {
    const W = 960;
    const H = 540;
    g.save();
    g.fillStyle = 'rgba(3,5,8,0.95)';
    g.fillRect(0, 0, W, H);

    drawText(g, 'CINEMATIC GALLERY', 22, 14, { scale: 2, color: '#f7f9fa', shadow: '#000000' });
    drawText(g, 'G CLOSE   UP/DOWN PICK   [ ] SLIDER   LEFT/RIGHT VALUE   ENTER SWAP LIST', 22, 38, {
      scale: 1,
      color: '#8c959d',
    });

    // The list.
    this.panel(g, 18, 58, 306, 420);
    let y = 68;
    drawText(g, 'BACKDROPS', 30, y, { scale: 1, color: '#7fe8ff' });
    y += 18;
    for (let i = 0; i < this.slots.length; i++) {
      if (i === this.backdrops) {
        y += 8;
        drawText(g, 'EFFECTS', 30, y, { scale: 1, color: '#7fe8ff' });
        y += 18;
      }
      const s = this.slots[i];
      const on = i === this.index;
      if (on) {
        g.fillStyle = 'rgba(127,232,255,0.16)';
        g.fillRect(24, y - 3, 294, 18);
        g.fillStyle = '#7fe8ff';
        g.fillRect(24, y - 3, 3, 18);
      }
      drawText(g, s.name, 34, y, {
        scale: 1,
        color: on ? '#ffffff' : '#c2cbd2',
      });
      drawText(g, s.kind === 'backdrop' ? 'BG' : 'FX', 320, y, {
        scale: 1,
        align: 'right',
        color: on ? '#7fe8ff' : '#5f6a72',
      });
      y += 19;
    }

    // Preview.
    const slot = this.slots[this.index];
    const px = 344;
    const py = 58;
    const pw = 588;
    const ph = 331;
    const s = pw / VIEW.w;
    g.save();
    g.beginPath();
    g.rect(px, py, pw, ph);
    g.clip();
    g.translate(px, py);
    g.scale(s, s);
    if (slot.kind === 'backdrop') {
      const fn = getBackdrop(slot.id);
      if (fn) fn(g, STUB, this.t, slot.values);
    } else if (slot.draw) {
      slot.draw(g, game.vfx, this.t, slot.values, game);
    }
    g.restore();
    g.strokeStyle = '#2a3640';
    g.lineWidth = 1;
    g.strokeRect(px + 0.5, py + 0.5, pw - 1, ph - 1);
    drawText(g, slot.name, px + 8, py + ph + 8, { scale: 2, color: '#f7f9fa', shadow: '#000000' });
    drawText(
      g,
      slot.kind === 'backdrop' ? 'BG  480X270  T=' + this.t : 'FX  T=' + this.t,
      px + pw - 8,
      py + ph + 12,
      { scale: 1, align: 'right', color: '#8c959d' }
    );

    // Sliders.
    let sy = py + ph + 34;
    if (!slot.params.length) {
      drawText(g, 'NO PARAMETERS', px + 8, sy + 4, { scale: 1, color: '#5f6a72' });
    }
    for (let i = 0; i < slot.params.length; i++) {
      const p = slot.params[i];
      const on = i === this.param;
      drawText(g, p.label, px + 8, sy, { scale: 1, color: on ? '#ffffff' : '#8c959d' });
      const bx = px + 190;
      const bw = 260;
      const v = slot.values[p.key];
      const k = p.kind === 'color' ? p.colors.indexOf(v) / Math.max(1, p.colors.length - 1) : (v - p.min) / (p.max - p.min);
      g.fillStyle = 'rgba(255,255,255,0.1)';
      g.fillRect(bx, sy + 2, bw, 8);
      g.fillStyle = on ? '#7fe8ff' : '#4a5560';
      g.fillRect(bx, sy + 2, Math.max(2, bw * Math.max(0, Math.min(1, k))), 8);
      if (p.kind === 'color') {
        g.fillStyle = v;
        g.fillRect(bx + bw + 12, sy, 16, 12);
        drawText(g, v.toUpperCase(), bx + bw + 36, sy + 2, { scale: 1, color: '#c2cbd2' });
      } else {
        drawText(g, p.count ? String(v) : v.toFixed(2), bx + bw + 12, sy, {
          scale: 1,
          color: '#c2cbd2',
        });
      }
      sy += 26;
    }

    drawText(g, 'BACKDROPS DRAW IN THE 480X270 WORLD. PRESS F1 TO LEAVE THE DEBUG TOOLS.', 22, 516, {
      scale: 1,
      color: '#5f6a72',
    });
    g.restore();
  }
}
