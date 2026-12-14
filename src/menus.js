// Front-end screens, styled like an arcade fighter:
//   MainMenu -> SelectScreen -> StageSelect -> VsScreen -> round
// Pause, Move List and the Training Menu live here too.
// All screens are 960x540 HD and share the same bottom control bar.

import {
  C,
  SCREEN,
  panel,
  vgrad,
  label,
  chip,
  stripe,
  scrim,
  rgba,
  rr,
  charBust,
  slantText,
  slantBar,
} from './theme.js';
import { textWidth } from './font.js';
import { sfx } from './audio.js';
import { DUMMY_MODES } from './ai.js';

const W = SCREEN.w;
const H = SCREEN.h;

const FALLBACK_CHAR = {
  name: 'MANNEQUIN',
  tag: 'TEMPLATE UNIT 01',
  palette: {
    body: '#f8fafb',
    shade: '#d7dfe5',
    edge: '#3a4046',
    joint: '#aab3ba',
    dark: '#7c868e',
  },
};

const STAGE_META = {
  forest: { name: 'DEEP FOREST', sub: 'NIGHT CANOPY / PARALLAX' },
  sky: { name: 'SKY DECK', sub: 'NIGHT CITY / ROOFTOP' },
  bamboo: { name: 'BAMBOO DUSK', sub: 'SUNSET GROVE / PARALLAX' },
  shrine: { name: 'SHRINE NIGHT', sub: 'TORII GATE / LANTERN LIGHT' },
  lake: { name: 'MISTY LAKE', sub: 'DAWN WATER / FAR ISLAND' },
  library: { name: 'SCARLET LIBRARY', sub: 'TALL SHELVES / CANDLE LIGHT' },
  training: { name: 'TRAINING GRID', sub: 'WHITE ROOM / FRAME LAB' },
};

const HINTS = [
  ['J', 'SELECT'],
  ['K', 'BACK'],
];

function charOf(game) {
  if (!game) return FALLBACK_CHAR;
  if (game.charById && game.settings) {
    const picked = game.charById(game.settings.p1Char);
    if (picked) return picked;
  }
  return game.char || FALLBACK_CHAR;
}

function rosterOf(game) {
  return game && game.roster && game.roster.length ? game.roster : [charOf(game)];
}

function stageList(game) {
  const list = (game && game.stages) || Object.keys(STAGE_META);
  return list.length ? list : Object.keys(STAGE_META);
}

function stageName(game, id) {
  const names = (game && game.stageNames) || {};
  return names[id] || (STAGE_META[id] ? STAGE_META[id].name : String(id).toUpperCase());
}

function paletteCount(game) {
  const ch = charOf(game);
  const list = ch && ch.palettes;
  return list && list.length ? list.length : 1;
}

function paletteNames(game) {
  const spr = charOf(game).sprites;
  return (spr && spr.paletteNames) || ['CLASSIC'];
}

function colorsFor(game) {
  const n = paletteCount(game);
  const s = (game && game.settings) || {};
  const c1 = (((s.p1Color | 0) % n) + n) % n;
  const c2 = ((((s.p2Color === undefined ? c1 + 1 : s.p2Color) | 0) % n) + n) % n;
  return [c1, c2];
}

function pulse(game, speed = 0.08) {
  return 0.5 + 0.5 * Math.sin(((game && game.frame) || 0) * speed);
}

// ------------------------------------------------------------------ backdrop

function backdrop(g, game, tint = C.accent2) {
  vgrad(g, 0, 0, W, H, '#0a0e13', '#040609');

  // Radial glow behind the art.
  const rg = g.createRadialGradient(W * 0.74, H * 0.44, 20, W * 0.74, H * 0.44, 620);
  rg.addColorStop(0, rgba(tint, 0.22));
  rg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, W, H);

  // Faint grid.
  g.save();
  g.strokeStyle = rgba(C.text, 0.045);
  g.lineWidth = 1;
  for (let x = 0; x < W; x += 48) {
    g.beginPath();
    g.moveTo(x + 0.5, 0);
    g.lineTo(x + 0.5, H);
    g.stroke();
  }
  for (let y = 0; y < H; y += 48) {
    g.beginPath();
    g.moveTo(0, y + 0.5);
    g.lineTo(W, y + 0.5);
    g.stroke();
  }
  g.restore();

  // Diagonal colour slashes.
  g.save();
  const drawSlash = (x, w, col, a) => {
    g.globalAlpha = a;
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(x + 30, -20);
    g.lineTo(x + w + 30, -20);
    g.lineTo(x + w - 280, H + 20);
    g.lineTo(x - 280, H + 20);
    g.closePath();
    g.fill();
  };
  drawSlash(W - 170, 26, tint, 0.35);
  drawSlash(W - 128, 12, C.text, 0.2);
  drawSlash(W - 380, 150, tint, 0.05);
  g.globalAlpha = 0.1;
  g.fillStyle = C.accent;
  g.beginPath();
  g.moveTo(-40, H);
  g.lineTo(250, -20);
  g.lineTo(360, -20);
  g.lineTo(70, H);
  g.closePath();
  g.fill();
  g.restore();

  // Scanlines.
  g.save();
  g.globalAlpha = 0.06;
  g.fillStyle = '#000000';
  for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1);
  g.restore();
}

// ------------------------------------------------------------------ art

// The full-height character render used by the menu, select and VS screens.
function charRender(g, char, cx, bottom, height, frame, opts = {}) {
  const mirror = !!opts.mirror;
  const accent = opts.accent || C.accent2;
  const palette = opts.palette | 0;
  const spr = char && char.sprites;
  const list = spr && spr.anims ? spr.anims[opts.anim || 'idle'] || spr.anims.idle : null;

  // Colour glow behind the body.
  g.save();
  const glow = g.createRadialGradient(cx, bottom - height * 0.5, 8, cx, bottom - height * 0.5, height * 0.8);
  glow.addColorStop(0, rgba(accent, 0.34));
  glow.addColorStop(0.55, rgba(accent, 0.1));
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = glow;
  g.fillRect(cx - height, bottom - height * 1.35, height * 2, height * 1.5);
  g.restore();

  if (list && list.length) {
    const fps = list[0].fps || 10;
    const idx = opts.hold
      ? Math.min(list.length - 1, opts.hold - 1)
      : Math.floor(((frame || 0) / 60) * fps) % list.length;
    const fr = list[idx];
    // A GIF pack carries a pivot per animation, so the feet land on the floor
    // line and the body stays on the panel centre.
    const piv = fr.pivot || spr.pivot;
    const floor = opts.floor || 104;
    const s = height / floor;
    const sway = Math.sin((frame || 0) * 0.018 + (mirror ? 1.6 : 0)) * 3;
    g.save();
    g.translate(cx + sway, bottom);
    g.scale(mirror ? -s : s, s);
    g.imageSmoothingEnabled = true;
    const sheet = spr.sheets ? spr.sheets[palette] || spr.sheets[0] : fr.img;
    // A soft rim makes the cut-out art read against the dark panel.
    g.shadowColor = rgba(accent, 0.9);
    g.shadowBlur = 16;
    g.drawImage(sheet, fr.sx, fr.sy, fr.sw, fr.sh, -piv[0], -piv[1], fr.sw, fr.sh);
    g.restore();
    return true;
  }
  charBust(g, char, cx, bottom - height * 0.55, height * 0.7, palette);
  return false;
}

// Same control bar on every screen.
function bottomBar(g, hints, note) {
  const y = H - 32;
  let x = 40;
  for (const [key, text] of hints) {
    const kw = chip(g, x, y, key, { scale: 1, fill: '#141b22', border: C.edge2 });
    x += kw + 10;
    label(g, text, x, y + 3, { scale: 1, color: C.dim });
    x += textWidth(text, 1) + 26;
  }
  if (note) label(g, note, W - 40, y + 3, { scale: 1, align: 'right', color: C.dim2 });
  g.fillStyle = rgba(C.edge, 0.8);
  g.fillRect(0, H - 46, W, 1);
}

// J selects, K goes back. Both players' pads can navigate.
function confirmPressed(input) {
  // J on the keyboard, A or X on a pad.
  return !!input && (input.pressed('start') || input.pressed('L') || input.pressed('S'));
}

function backPressed(input) {
  return !!input && (input.pressed('escape') || input.pressed('M') || input.pressed('H'));
}

// Mouse / touch: hover moves the cursor, a click selects.
function pointerPick(screen, input, onPick) {
  const p = input && input.pointer;
  if (!p) return false;
  const hits = screen.hits || [];
  if (!hits.length) return false;
  if (!p.moved && !p.clicked) return false;
  const hit = hits.find((h) => p.x >= h.x && p.x <= h.x + h.w && p.y >= h.y && p.y <= h.y + h.h);
  if (!hit) return false;
  if (p.moved && screen.index !== hit.i) {
    screen.index = hit.i;
    sfx.move();
  }
  if (p.clicked) {
    // Use the click up here: the menus do not clear the pointer every frame,
    // so a stale click would pick again on the next screen step.
    p.clicked = false;
    screen.index = hit.i;
    onPick(hit.i);
    return true;
  }
  return false;
}

// ------------------------------------------------------------------ main menu

const MODES = [
  {
    label: 'ARCADE',
    title: 'ARCADE',
    desc: 'BEAT EVERY RIVAL IN TURN. EACH FIGHTS ON HER HOME STAGE.',
    accent: C.hot,
    anim: 'intro',
    run: (game) => game.showSelect('arcade'),
  },
  {
    label: 'VERSUS CPU',
    title: 'VERSUS CPU',
    desc: 'PICK A COLOUR AND A STAGE. ONE ROUND, NO MERCY.',
    accent: C.accent2,
    anim: 'idle',
    run: (game) => game.showSelect('versus'),
  },
  {
    label: 'VERSUS 2P',
    title: 'VERSUS 2P',
    desc: 'TWO PLAYERS ON ONE KEYBOARD. WASD AND ARROWS.',
    accent: C.accent,
    anim: 'win',
    run: (game) => game.showSelect('twop'),
  },
  {
    label: 'TRAINING',
    title: 'TRAINING',
    desc: 'FULL METER, A DUMMY AND A LIVE COMBO COUNTER.',
    accent: C.green,
    anim: 'idle',
    run: (game) => game.showSelect('training'),
  },
  {
    label: 'HOW TO PLAY',
    title: 'HOW TO PLAY',
    desc: 'SHORT LESSONS. EACH GOAL TICKS OFF AS YOU DO IT.',
    accent: C.accent,
    anim: 'intro',
    run: (game) => game.showTutorial(),
  },
  {
    label: 'CHARACTER LESSON',
    title: 'CHARACTER LESSON',
    desc: 'EACH FIGHTER TEACHES HER SPECIALS AND SUPERS IN HER OWN WORDS.',
    accent: C.accent2,
    anim: 'intro',
    run: (game) => game.showSelect('tutorial'),
  },
  {
    label: 'OPTIONS',
    title: 'OPTIONS',
    desc: 'STAGE, COLOURS, HITBOXES AND THE CPU DUMMY.',
    accent: C.dim,
    anim: 'idle',
    run: (game) => game.showOptions('menu'),
  },
];

export class MainMenu {
  constructor(game) {
    this.index = 0;
    this.frame = 0;
    this.ease = 1;
    this.sweep = 0;
    this.hits = [];
    void game;
  }

  update(game, input) {
    this.frame++;
    this.ease = Math.min(1, this.ease + 0.12);
    this.sweep = (this.sweep + 0.012) % 1;
    if (!input) return;

    const move = (d) => {
      this.index = (this.index + d + MODES.length) % MODES.length;
      this.ease = 0;
      sfx.move();
    };
    if (input.pressed('up') || input.pressed('left')) move(-1);
    if (input.pressed('down') || input.pressed('right')) move(1);

    const pick = (i) => {
      this.index = i;
      sfx.confirm();
      MODES[i].run(game);
    };
    if (pointerPick(this, input, pick)) return;
    if (confirmPressed(input)) pick(this.index);
    else if (backPressed(input)) sfx.back();
  }

  draw(g, game) {
    const mode = MODES[this.index];
    backdrop(g, game, mode.accent);
    const ch = charOf(game);
    const t = this.frame;
    const ease = 1 - Math.pow(1 - this.ease, 3);
    const [c1] = colorsFor(game);
    this.hits = [];

    // The art slides in with an ease-out each time the choice changes.
    g.save();
    g.globalAlpha = 0.2 + 0.8 * ease;
    charRender(g, ch, W - 210 + (1 - ease) * 80, H - 64, 400, t, {
      accent: mode.accent,
      anim: mode.anim,
      floor: 108,
      palette: c1,
    });
    g.restore();

    // Huge faint name across the lower half of the art.
    g.save();
    g.globalAlpha = 0.12 + 0.03 * Math.sin(t * 0.03);
    slantText(g, ch.name || 'MANNEQUIN', W - 34, H - 176, {
      scale: 9,
      align: 'right',
      color: mode.accent,
    });
    g.restore();

    // Left slanted panel.
    const px = 40;
    const py = 100;
    const pw = 430;
    const ph = 344;
    g.save();
    slantBar(g, px, py, pw, ph, 26);
    g.fillStyle = 'rgba(6,10,14,0.86)';
    g.fill();
    g.strokeStyle = rgba(mode.accent, 0.55);
    g.lineWidth = 2;
    g.stroke();
    g.restore();

    // Big mode name, top right, plus the counter.
    slantText(g, mode.title, W - 44, 26, {
      scale: 5,
      align: 'right',
      color: C.text,
      shadow: '#000000',
    });
    label(g, `MODE ${String(this.index + 1).padStart(2, '0')} / ${String(MODES.length).padStart(2, '0')}`, W - 44, 80, {
      scale: 1,
      align: 'right',
      color: mode.accent,
    });
    g.fillStyle = rgba(mode.accent, 0.85);
    g.fillRect(W - 250, 96, 206, 2);
    label(g, ch.tag || 'TEMPLATE UNIT 01', W - 44, 104, { scale: 1, align: 'right', color: C.dim });

    // Vertical mode list. The rows shrink so every mode fits above the caption.
    const x = 66;
    const top = 112;
    const rowH = Math.min(50, Math.floor((H - 104 - top) / MODES.length));
    const barW = 368;
    const barH = Math.min(38, rowH - 8);
    MODES.forEach((m, i) => {
      const on = i === this.index;
      const y = top + i * rowH;
      const bx = x + (on ? (1 - ease) * 14 : 0);

      g.save();
      slantBar(g, bx, y, barW, barH, 13);
      if (on) {
        const grd = g.createLinearGradient(bx, 0, bx + barW, 0);
        grd.addColorStop(0, rgba(m.accent, 0.05));
        grd.addColorStop(0.55, rgba(m.accent, 0.34));
        grd.addColorStop(1, rgba(m.accent, 0.85));
        g.shadowColor = rgba(m.accent, 0.8);
        g.shadowBlur = 18;
        g.fillStyle = grd;
        g.fill();
        g.shadowBlur = 0;
        // Animated light sweep.
        g.save();
        slantBar(g, bx, y, barW, barH, 13);
        g.clip();
        const sx = bx - 90 + this.sweep * (barW + 220);
        const sg = g.createLinearGradient(sx, 0, sx + 90, 0);
        sg.addColorStop(0, 'rgba(255,255,255,0)');
        sg.addColorStop(0.5, 'rgba(255,255,255,0.4)');
        sg.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = sg;
        g.fillRect(sx, y, 90, barH);
        g.restore();
        g.strokeStyle = rgba(C.text, 0.9);
        g.lineWidth = 1;
        slantBar(g, bx, y, barW, barH, 13);
        g.stroke();
        g.fillStyle = m.accent;
        slantBar(g, bx + 2, y, 5, barH, 13);
        g.fill();
      } else {
        g.fillStyle = 'rgba(12,18,24,0.7)';
        g.fill();
        g.strokeStyle = rgba(C.edge, 0.9);
        g.lineWidth = 1;
        slantBar(g, bx, y, barW, barH, 13);
        g.stroke();
      }
      g.restore();

      slantText(g, m.label, bx + 26, y + Math.round((barH - 21) / 2), {
        scale: 3,
        color: on ? C.text : C.dim,
        shadow: on ? '#000000' : null,
      });

      if (on) {
        // Arrow marker at the right end of the bar.
        const ax = bx + barW + 14;
        const ay = y + barH / 2;
        g.fillStyle = m.accent;
        g.beginPath();
        g.moveTo(ax, ay - 9);
        g.lineTo(ax + 12, ay);
        g.lineTo(ax, ay + 9);
        g.closePath();
        g.fill();
      }

      this.hits.push({ x: bx, y, w: barW + 24, h: barH, i });
    });

    // Description caption along the bottom.
    const dx = px + 4;
    const dy = H - 108;
    slantBar(g, dx, dy, 560, 54, 18);
    g.fillStyle = 'rgba(5,8,11,0.9)';
    g.fill();
    g.strokeStyle = rgba(mode.accent, 0.5);
    g.lineWidth = 1;
    g.stroke();
    label(g, mode.desc, dx + 30, dy + 18, { scale: 1, color: C.dim });

    // Key pills.
    const hy = H - 34;
    let hx = px + 4;
    for (const [key, text] of HINTS) {
      const kw = chip(g, hx, hy, key, { scale: 2, fill: '#141b22', border: C.edge2 });
      hx += kw + 10;
      label(g, text, hx, hy + 6, { scale: 2, color: C.dim });
      hx += textWidth(text, 2) + 22;
    }
    label(g, `${stageName(game, (game.settings && game.settings.stage) || 'forest')}`, W - 44, hy + 6, {
      scale: 2,
      align: 'right',
      color: C.dim2,
    });

    void pulse;
    void stripe;
  }
}

// ------------------------------------------------------------------ select

// The pick grid is 4 columns by 3 rows. Packs fill it in roster order; every
// cell after the last pack is an empty slot and shows a question mark.
const GRID = { cols: 4, rows: 3, w: 124, h: 92, gapX: 10, gapY: 10, x: 40, y: 150 };
const GRID_CELLS = GRID.cols * GRID.rows;

export class SelectScreen {
  constructor(game, mode = 'versus') {
    this.mode = mode;
    this.index = 0;
    this.slot = 0;
    this.p2slot = 0;
    this.p2pick = false;
    this.phase = 'p1'; // p1 -> p2 / cpu -> done
    this.frame = 0;
    this.lock = 0;
    this.shake = 0;
    this.cpuSlide = 0;
    this.hold = 0;
    this.hits = [];
    this.ease = 1;
    this.roster = game && game.roster && game.roster.length ? game.roster : [charOf(game)];
    // The right side shows the next fighter until P1 locks a pick.
    this.p2slot = this.roster.length > 1 ? 1 : 0;
    void game;
  }

  get count() {
    return this.roster.length;
  }

  // The cell rect for a grid index (0 is the top left).
  cellPos(i) {
    const col = i % GRID.cols;
    const row = Math.floor(i / GRID.cols);
    return {
      x: GRID.x + col * (GRID.w + GRID.gapX),
      y: GRID.y + row * (GRID.h + GRID.gapY),
      w: GRID.w,
      h: GRID.h,
    };
  }

  update(game, input) {
    this.frame++;
    this.ease = Math.min(1, this.ease + 0.1);
    if (this.shake > 0) this.shake = Math.max(0, this.shake - 1);
    if (this.lock > 0) this.lock--;

    if (this.phase === 'done') {
      this.hold--;
      if (this.hold <= 0) {
        // Arcade takes the rival ladder, so there is no stage pick.
        if (this.mode === 'arcade') game.startArcade();
        else if (this.mode === 'tutorial') game.startCharTutorial(game.settings.p1Char);
        else game.showStage();
      }
      return;
    }

    if (this.phase === 'cpu') {
      // The CPU cursor slides onto the highlighted card and locks.
      this.cpuSlide = Math.min(1, this.cpuSlide + 0.12);
      if (this.lock === 0 && this.cpuSlide >= 1) this.lock = 18;
      if (this.lock === 12) sfx.lock();
      if (this.lock === 1) {
        // p2slot was set when P1 locked. The CPU takes that pack.
        game.settings.p2Char = this.roster[this.p2slot].id;
        this.phase = 'done';
        this.hold = 30;
      }
      return;
    }

    if (this.phase === 'lock') {
      if (this.lock === 0) {
        if (this.mode === 'twop') {
          // P1 locked first, then P2: the second lock ends the pick.
          if (this.p2pick) {
            this.phase = 'done';
            this.hold = 30;
          } else {
            this.phase = 'p2';
            this.slot = this.p2slot;
          }
        } else if (this.mode === 'tutorial') {
          // One pick is enough: the chosen fighter starts teaching right away.
          this.phase = 'done';
          this.hold = 30;
        } else {
          this.phase = 'cpu';
          this.cpuSlide = 0;
          this.slot = this.p2slot;
        }
      }
      return;
    }

    if (!input) return;
    if (this.lock > 0) return;

    // Grid movement. Left and right wrap around the row; up and down stay in
    // the column. Empty cells are skipped, so the cursor only lands on packs.
    const step = (dx, dy) => {
      const row = Math.floor(this.slot / GRID.cols);
      const col = this.slot % GRID.cols;
      if (dy) {
        const nextRow = row + dy;
        if (nextRow < 0 || nextRow >= GRID.rows) return;
        const cell = nextRow * GRID.cols + col;
        if (cell >= this.count) return;
        this.slot = cell;
        sfx.move();
        return;
      }
      for (let k = 1; k <= GRID.cols; k++) {
        const c = (col + dx * k + GRID.cols * k) % GRID.cols;
        const cell = row * GRID.cols + c;
        if (cell < this.count) {
          this.slot = cell;
          sfx.move();
          return;
        }
      }
    };
    if (input.pressed('left')) step(-1, 0);
    if (input.pressed('right')) step(1, 0);
    if (input.pressed('up')) step(0, -1);
    if (input.pressed('down')) step(0, 1);

    const pick = (i) => {
      // An empty cell holds no fighter, so it cannot be picked.
      if (i >= this.count) return;
      this.slot = i;
      this.lock = 20;
      this.shake = 14;
      sfx.lock();
      if (this.phase === 'p1') {
        game.settings.p1Char = this.roster[i].id;
        game.settings.p1Color = 0;
        // Arcade shows the first rival, not the next pack in the row.
        const rival = this.mode === 'arcade' && game.arcadeFirstRival ? game.arcadeFirstRival(this.roster[i].id) : null;
        const at = rival ? this.roster.findIndex((c) => c.id === rival) : -1;
        this.p2slot = at >= 0 ? at : (i + 1) % this.count;
        game.settings.p2Char = this.roster[this.p2slot].id;
        this.phase = 'lock';
      } else if (this.phase === 'p2') {
        game.settings.p2Char = this.roster[i].id;
        game.settings.p2Color = 0;
        this.p2pick = true;
        this.phase = 'lock';
      }
    };
    if (pointerPick(this, input, pick)) return;

    if (backPressed(input)) {
      sfx.back();
      game.showMenu();
      return;
    }
    if (confirmPressed(input)) pick(this.slot);
  }

  draw(g, game) {
    backdrop(g, game, C.hot);
    const t = this.frame;
    const p1Char =
      this.phase === 'p1'
        ? this.roster[this.slot]
        : (game.charById && game.charById(game.settings.p1Char)) || this.roster[this.slot];
    const p2Char = (this.phase === 'p2' ? this.roster[this.slot] : this.roster[this.p2slot]) || p1Char;
    const p2Locked = this.phase === 'p1' || this.phase === 'lock';
    const shakeX = this.shake > 0 ? Math.round(Math.sin(this.shake * 2.3) * 5) : 0;
    this.hits = [];

    g.save();
    g.translate(shakeX, 0);

    slantText(g, 'CHARACTER SELECT', 40, 24, { scale: 4, color: C.text, shadow: '#000000' });
    const sub =
      this.mode === 'arcade'
        ? 'PICK YOUR FIGHTER. BEAT EVERY RIVAL IN TURN.'
        : this.mode === 'training'
          ? 'PICK YOUR FIGHTER. THE DUMMY TAKES THE NEXT ONE.'
          : this.mode === 'twop'
            ? 'PLAYER ONE PICKS, THEN PLAYER TWO.'
            : this.mode === 'tutorial'
              ? 'PICK A FIGHTER. SHE TEACHES HER OWN SPECIALS AND SUPERS.'
              : 'PICK YOUR FIGHTER. THE CPU TAKES THE NEXT ONE.';
    label(g, sub, 42, 66, { scale: 1, color: C.dim });
    stripe(g, W - 320, 0, 320, 8, C.hot, 1, 40);

    // Big art on the right: the pack that the active side is choosing.
    const showChar = this.phase === 'p2' ? p2Char : p1Char;
    const showHot = this.phase === 'p2';
    charRender(g, showChar, 790, 440, 350, t, {
      accent: showHot ? C.hot : C.accent2,
      floor: 106,
      palette: 0,
    });
    // The pack's own style line: how this fighter wants to play.
    label(g, showChar.style || '', W - 40, 66, { scale: 1, align: 'right', color: showHot ? C.hot : C.accent2 });

    // Name plates, one per side.
    panel(g, 620, 452, 150, 58, { fill: 'rgba(8,12,16,0.82)', border: rgba(C.accent2, 0.7), r: 4 });
    label(g, this.phase === 'p2' ? 'P1 (LOCKED)' : 'P1', 632, 458, { scale: 1, color: C.accent2 });
    label(g, p1Char.name, 632, 470, { scale: 2, color: C.text });
    label(g, p1Char.tag || '', 632, 490, { scale: 1, color: C.dim });

    panel(g, 778, 452, 150, 58, { fill: 'rgba(8,12,16,0.82)', border: rgba(C.hot, 0.7), r: 4 });
    label(g, this.mode === 'twop' ? 'P2' : this.mode === 'versus' || this.mode === 'arcade' ? 'CPU' : 'DUMMY', 790, 458, {
      scale: 1,
      color: C.hot,
    });
    label(g, p2Locked ? '---' : p2Char.name, 790, 470, { scale: 2, color: C.text });
    label(g, p2Locked ? '' : p2Char.tag || '', 790, 490, { scale: 1, color: C.dim });

    // 4x3 grid: one cell per pack, then empty slots with a question mark.
    const active = this.slot;
    for (let i = 0; i < GRID_CELLS; i++) {
      const p = this.cellPos(i);
      const on = i === active;
      const ch = this.roster[i];
      const locked = i >= this.count || !ch;
      g.save();
      rr(g, p.x, p.y, p.w, p.h, 6);
      g.fillStyle = on && !locked ? 'rgba(24,34,44,0.95)' : 'rgba(9,13,17,0.92)';
      g.fill();
      g.lineWidth = on && !locked ? 3 : 1;
      if (locked) {
        g.setLineDash([5, 5]);
        g.strokeStyle = C.edge;
      } else {
        g.strokeStyle = on ? C.accent : C.edge;
      }
      g.stroke();
      g.setLineDash([]);
      if (locked) {
        label(g, '?', p.x + p.w / 2, p.y + 26, { scale: 5, align: 'center', color: C.edge2 });
        label(g, 'LOCKED', p.x + p.w / 2, p.y + p.h - 20, { scale: 1, align: 'center', color: C.dim2 });
      } else {
        g.save();
        rr(g, p.x + 2, p.y + 2, p.w - 4, p.h - 30, 5);
        g.clip();
        charBust(g, ch, p.x + p.w / 2, p.y + 34, 52, 0);
        g.restore();
        label(g, ch.name, p.x + p.w / 2, p.y + p.h - 28, {
          scale: 2,
          align: 'center',
          color: on ? C.text : C.dim,
        });
        label(g, ch.tag || '', p.x + p.w / 2, p.y + p.h - 11, {
          scale: 1,
          align: 'center',
          color: on ? C.accent : C.dim2,
        });
        this.hits.push({ x: p.x, y: p.y, w: p.w, h: p.h, i });
      }
      if (on) {
        g.fillStyle = locked ? C.edge2 : C.accent;
        g.fillRect(p.x + 8, p.y + p.h - 5, p.w - 16, 2);
      }
      g.restore();
    }

    // Player cursors.
    const cp = this.cellPos(active);
    this.cursor(g, cp, this.phase === 'p2' ? C.accent : C.accent2, this.phase === 'p2' ? 'P2' : 'P1');
    if (!p2Locked) {
      const cp2 = this.cellPos(this.p2slot);
      this.cursor(g, cp2, C.hot, this.mode === 'twop' ? 'P2' : 'CPU');
    }

    // Lock-in flash.
    if (this.lock > 4) {
      g.globalAlpha = Math.min(0.6, this.lock / 30);
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, W, H);
      g.globalAlpha = 1;
    }

    g.restore();

    bottomBar(
      g,
      HINTS,
      this.phase === 'p1'
        ? this.mode === 'tutorial'
          ? 'PICK A FIGHTER TO START HER LESSON'
          : 'PLAYER ONE'
        : this.phase === 'p2'
          ? 'PLAYER TWO'
          : this.phase === 'done'
            ? 'READY'
            : 'LOCKED IN'
    );
  }

  cursor(g, p, color, tag) {
    g.save();
    g.strokeStyle = color;
    g.lineWidth = 3;
    g.strokeRect(p.x - 3, p.y - 3, p.w + 6, p.h + 6);
    g.globalAlpha = 0.12;
    g.fillStyle = color;
    g.fillRect(p.x - 3, p.y - 3, p.w + 6, p.h + 6);
    g.restore();
    chip(g, p.x + 5, p.y + 5, tag, { scale: 1, fill: '#0b0f13', border: color, color });
  }
}

// ------------------------------------------------------------------ stage select

export class StageSelect {
  constructor(game) {
    this.frame = 0;
    this.stages = stageList(game);
    this.index = Math.max(0, this.stages.indexOf((game.settings && game.settings.stage) || 'forest'));
    this.hits = [];
  }

  get current() {
    return this.stages[this.index];
  }

  update(game, input) {
    this.frame++;
    if (!input) return;
    if (input.pressed('left') || input.pressed('up')) {
      this.index = (this.index + this.stages.length - 1) % this.stages.length;
      sfx.move();
    }
    if (input.pressed('right') || input.pressed('down')) {
      this.index = (this.index + 1) % this.stages.length;
      sfx.move();
    }
    const pick = (i) => {
      this.index = i;
      sfx.confirm();
      if (game.settings) game.settings.stage = this.current;
      game.applySettings();
      game.showVs();
    };
    if (pointerPick(this, input, pick)) return;
    if (backPressed(input)) {
      sfx.back();
      game.showSelect(game.pending ? game.pending.mode : 'versus');
      return;
    }
    if (confirmPressed(input)) pick(this.index);
  }

  draw(g, game) {
    backdrop(g, game, C.accent);
    const t = this.frame;
    this.hits = [];
    slantText(g, 'STAGE SELECT', 40, 24, { scale: 4, color: C.text, shadow: '#000000' });
    label(g, 'CHOOSE WHERE THE ROUND HAPPENS', 42, 66, { scale: 1, color: C.dim });

    const pw = 660;
    const ph = 288;
    const px = Math.round((W - pw) / 2);
    const py = 96;
    panel(g, px - 8, py - 8, pw + 16, ph + 16, { fill: '#0a0e12', border: C.edge, r: 6 });
    g.save();
    rr(g, px, py, pw, ph, 4);
    g.clip();
    stageArt(g, px, py, pw, ph, this.current, t);
    g.restore();
    rr(g, px, py, pw, ph, 4);
    g.strokeStyle = C.accent;
    g.lineWidth = 2;
    g.stroke();
    const meta = STAGE_META[this.current] || { sub: 'CUSTOM STAGE' };
    panel(g, px, py + ph - 54, pw, 54, { fill: 'rgba(6,9,12,0.82)', border: null, r: 0 });
    label(g, stageName(game, this.current), px + 18, py + ph - 44, { scale: 2, color: C.text });
    label(g, meta.sub, px + 18, py + ph - 20, { scale: 1, color: C.dim });

    const tw = Math.min(176, Math.floor((880 - (this.stages.length - 1) * 12) / this.stages.length));
    const th = Math.round(tw * 0.5);
    const gap = 12;
    const total = this.stages.length * tw + (this.stages.length - 1) * gap;
    const ty = 402;
    this.stages.forEach((id, i) => {
      const tx = Math.round((W - total) / 2 + i * (tw + gap));
      const on = i === this.index;
      g.save();
      slantBar(g, tx, ty, tw, th + 8, 10);
      g.fillStyle = on ? 'rgba(28,38,48,0.96)' : 'rgba(10,14,18,0.94)';
      if (on) {
        g.shadowColor = rgba(C.accent, 0.8);
        g.shadowBlur = 14;
      }
      g.fill();
      g.shadowBlur = 0;
      g.strokeStyle = on ? C.accent : C.edge;
      g.lineWidth = on ? 2 : 1;
      g.stroke();
      g.restore();
      g.save();
      rr(g, tx + 4, ty + 4, tw - 8, th - 6, 3);
      g.clip();
      stageArt(g, tx + 4, ty + 4, tw - 8, th - 6, id, t + i * 20);
      g.restore();
      label(g, stageName(game, id), tx + tw / 2 + 5, ty + th + 12, {
        scale: 1,
        align: 'center',
        color: on ? C.accent : C.dim,
      });
      this.hits.push({ x: tx, y: ty, w: tw, h: th, i });
    });

    bottomBar(g, HINTS, `${this.index + 1} / ${this.stages.length}`);
  }
}

// Stage art, drawn at any size.
function stageArt(g, x, y, w, h, id, frame) {
  const t = frame || 0;
  if (id === 'forest') {
    vgrad(g, x, y, w, h, '#081a1c', '#0f2a22');
    g.fillStyle = 'rgba(233,245,180,0.10)';
    g.beginPath();
    g.arc(x + w * 0.74, y + h * 0.26, h * 0.22, 0, Math.PI * 2);
    g.fill();
    for (let i = 0; i < 6; i++) {
      const tx = x + w * (0.08 + i * 0.17);
      const th = h * (0.5 + (i % 3) * 0.12);
      g.fillStyle = i % 2 ? '#12312a' : '#173c30';
      g.fillRect(tx, y + h - th, Math.max(3, w * 0.011), th);
      g.beginPath();
      g.ellipse(tx + w * 0.05, y + h - th, w * 0.075, h * 0.07, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#2c5a42';
    g.fillRect(x, y + h - 18, w, 18);
    g.fillStyle = 'rgba(233,245,180,0.5)';
    for (let i = 0; i < 5; i++) {
      const fx = x + w * ((i * 0.23 + 0.1) % 1);
      g.fillRect(fx, y + h - 8 + (i % 3), 2, 2);
    }
    for (let i = 0; i < 6; i++) {
      g.globalAlpha = 0.4 + 0.4 * Math.sin(t * 0.05 + i);
      g.fillStyle = '#e9f5b4';
      g.fillRect(x + w * ((i * 0.18 + 0.2) % 1), y + h * (0.3 + ((i * 0.11) % 0.5)), 2, 2);
    }
    g.globalAlpha = 1;
  } else if (id === 'sky') {
    vgrad(g, x, y, w, h, '#0a0e22', '#3a2a52');
    g.fillStyle = '#f4ecd0';
    g.beginPath();
    g.arc(x + w * 0.72, y + h * 0.24, h * 0.12, 0, Math.PI * 2);
    g.fill();
    for (let i = 0; i < 18; i++) {
      g.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(t * 0.03 + i));
      g.fillStyle = '#dfe8ff';
      g.fillRect(x + ((i * 53) % w), y + ((i * 29) % (h * 0.5)), 1, 1);
    }
    g.globalAlpha = 1;
    for (let i = 0; i < 9; i++) {
      const bw = w * 0.07;
      const bh = h * (0.18 + ((i * 7) % 5) * 0.05);
      const bx = x + i * w * 0.11;
      g.fillStyle = i % 2 ? '#101a33' : '#152040';
      g.fillRect(bx, y + h * 0.62 - bh, bw, bh + h * 0.2);
      g.fillStyle = '#ffd25e';
      for (let k = 0; k < 3; k++) {
        if ((i + k) % 3) g.fillRect(bx + 2 + k * 4, y + h * 0.62 - bh + 4 + k * 5, 1, 1);
      }
    }
    g.fillStyle = '#161b26';
    g.fillRect(x, y + h * 0.78, w, h * 0.22);
    g.fillStyle = '#3a4458';
    g.fillRect(x, y + h * 0.78, w, 2);
  } else if (id === 'bamboo') {
    vgrad(g, x, y, w, h, '#241a38', '#e8a05a');
    g.fillStyle = '#ffd9a0';
    g.beginPath();
    g.arc(x + w * 0.7, y + h * 0.55, h * 0.13, 0, Math.PI * 2);
    g.fill();
    for (let i = 0; i < 8; i++) {
      const bx = x + w * (0.04 + i * 0.13);
      const bw = 2 + (i % 3);
      g.fillStyle = i % 2 ? '#1d2c22' : '#2c4430';
      g.fillRect(bx, y + h * 0.1, bw, h * 0.8);
      for (let k = 0; k < 4; k++) g.fillRect(bx - 1, y + h * (0.2 + k * 0.16), bw + 2, 1);
    }
    g.fillStyle = '#1a2418';
    g.fillRect(x, y + h * 0.82, w, h * 0.18);
    g.fillStyle = '#3d5a34';
    g.fillRect(x, y + h * 0.82, w, 2);
  } else if (id === 'shrine') {
    vgrad(g, x, y, w, h, '#070b1c', '#4a4262');
    g.fillStyle = '#f4f5e4';
    g.beginPath();
    g.arc(x + w * 0.68, y + h * 0.26, h * 0.1, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#8a2a22';
    const gx = x + w * 0.5;
    g.fillRect(gx - w * 0.14, y + h * 0.3, Math.max(2, w * 0.02), h * 0.5);
    g.fillRect(gx + w * 0.12, y + h * 0.3, Math.max(2, w * 0.02), h * 0.5);
    g.fillRect(gx - w * 0.19, y + h * 0.3, w * 0.38, Math.max(2, h * 0.04));
    g.fillRect(gx - w * 0.22, y + h * 0.24, w * 0.44, Math.max(2, h * 0.035));
    g.fillStyle = '#3a3840';
    g.fillRect(x, y + h * 0.8, w, h * 0.2);
    g.fillStyle = '#6a6470';
    g.fillRect(x, y + h * 0.8, w, 2);
    for (let i = 0; i < 2; i++) {
      const lx = gx - w * 0.3 + i * w * 0.6;
      g.fillStyle = '#2c2f3a';
      g.fillRect(lx, y + h * 0.62, Math.max(2, w * 0.018), h * 0.18);
      g.fillStyle = '#ffd98a';
      g.fillRect(lx - 1, y + h * 0.6, Math.max(2, w * 0.03), 2);
    }
  } else if (id === 'lake') {
    vgrad(g, x, y, w, h, '#1a2038', '#f4d8b0');
    g.fillStyle = '#fffce8';
    g.beginPath();
    g.arc(x + w * 0.5, y + h * 0.62, h * 0.1, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#232a3e';
    for (let i = 0; i < 7; i++) {
      const px2 = x + w * (0.05 + i * 0.14);
      const ph2 = h * (0.1 + (i % 3) * 0.04);
      g.fillRect(px2, y + h * 0.64 - ph2, Math.max(1, w * 0.008), ph2);
    }
    g.fillStyle = '#1a2634';
    g.fillRect(x, y + h * 0.68, w, h * 0.32);
    g.fillStyle = 'rgba(255,216,168,0.5)';
    for (let i = 0; i < 6; i++) {
      const rw = w * 0.2 * (1 - i * 0.13);
      g.fillRect(x + w * 0.5 - rw / 2, y + h * 0.72 + i * h * 0.04, rw, 1);
    }
  } else if (id === 'library') {
    vgrad(g, x, y, w, h, '#1a1014', '#3a2626');
    g.fillStyle = '#2c3a5e';
    for (let i = 0; i < 3; i++) {
      const wx2 = x + w * (0.16 + i * 0.27);
      g.fillRect(wx2, y + h * 0.12, w * 0.1, h * 0.36);
      g.fillStyle = 'rgba(142,166,216,0.35)';
      g.fillRect(wx2, y + h * 0.12, w * 0.1, h * 0.36);
      g.fillStyle = '#2c3a5e';
    }
    g.fillStyle = '#1e1216';
    g.fillRect(x, y + h * 0.16, w * 0.14, h * 0.66);
    g.fillRect(x + w * 0.86, y + h * 0.16, w * 0.14, h * 0.66);
    for (let i = 0; i < 12; i++) {
      g.fillStyle = ['#5a2a26', '#3a4a32', '#4a3a5a', '#6a4a24'][i % 4];
      g.fillRect(x + 2 + (i % 6) * 4, y + h * (0.2 + Math.floor(i / 6) * 0.18), 3, h * 0.14);
    }
    g.fillStyle = '#3a241e';
    g.fillRect(x, y + h * 0.8, w, h * 0.2);
    g.fillStyle = '#5a1a22';
    g.fillRect(x, y + h * 0.86, w, h * 0.06);
  } else {
    vgrad(g, x, y, w, h, '#eef3f6', '#b9c4cd');
    g.strokeStyle = 'rgba(50,62,74,0.35)';
    g.lineWidth = 1;
    const horizon = y + h * 0.56;
    for (let i = -8; i <= 8; i++) {
      g.beginPath();
      g.moveTo(x + w / 2 + i * (w / 20), horizon);
      g.lineTo(x + w / 2 + i * (w / 3), y + h);
      g.stroke();
    }
    for (let i = 0; i < 7; i++) {
      const yy = horizon + i * i * (h / 120);
      g.beginPath();
      g.moveTo(x, yy);
      g.lineTo(x + w, yy);
      g.stroke();
    }
    g.fillStyle = '#2b3035';
    g.fillRect(x, horizon - 1, w, 2);
    g.fillStyle = 'rgba(255,255,255,0.5)';
    g.fillRect(x, y, w, h * 0.18);
  }
}

// ------------------------------------------------------------------ VS screen

export class VsScreen {
  constructor(game) {
    this.frame = 0;
    this.done = false;
    this.shake = 0;
    this.hits = [];
    void game;
  }

  update(game, input) {
    this.frame++;
    if (this.frame === 22) {
      sfx.confirm();
      game.vfx.impactFrame('#ffffff', 0.7);
      this.shake = 16;
    }
    if (this.shake > 0) this.shake--;
    // The player may skip it after about half a second.
    if (input && (confirmPressed(input) || backPressed(input)) && this.frame > 30) this.frame = 120;
    if (this.frame >= 120) {
      this.done = true;
      game.startVsMatch();
    }
  }

  draw(g, game) {
    const ch1 = (game.charById && game.charById(game.settings && game.settings.p1Char)) || charOf(game);
    const ch2 = (game.charById && game.charById(game.settings && game.settings.p2Char)) || ch1;
    const t = this.frame;
    const slide = Math.min(1, t / 22);
    const ease = 1 - Math.pow(1 - slide, 3);
    const off = Math.round((1 - ease) * 460);
    const shakeX = this.shake > 0 ? Math.round(Math.sin(this.shake * 2.4) * 6) : 0;

    vgrad(g, 0, 0, W, H, '#0a0e13', '#05070a');
    g.save();
    g.translate(shakeX, 0);

    // Split colour slabs.
    g.globalAlpha = 0.32;
    g.fillStyle = C.accent2;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(W / 2 + 60, 0);
    g.lineTo(W / 2 - 160, H);
    g.lineTo(0, H);
    g.closePath();
    g.fill();
    g.fillStyle = C.hot;
    g.beginPath();
    g.moveTo(W, 0);
    g.lineTo(W / 2 - 60, 0);
    g.lineTo(W / 2 + 160, H);
    g.lineTo(W, H);
    g.closePath();
    g.fill();
    g.globalAlpha = 1;

    // Speed streaks.
    g.save();
    g.globalAlpha = 0.16 * ease;
    g.fillStyle = C.text;
    for (let i = 0; i < 14; i++) {
      const y = ((i * 71 + t * 6) % H) - 10;
      const len = 80 + ((i * 53) % 180);
      const dir = i % 2 ? 1 : -1;
      g.fillRect(dir > 0 ? 0 : W - len, y, len, 2);
    }
    g.restore();

    charRender(g, ch1, 250 - off, H - 74, 430, t, { accent: C.accent2, floor: 106, palette: 0, anim: 'idle' });
    charRender(g, ch2, W - 250 + off, H - 74, 430, t + 20, {
      accent: C.hot,
      mirror: true,
      floor: 106,
      palette: 0,
      anim: 'idle',
    });

    g.globalAlpha = ease;
    panel(g, 60, H - 140, 250, 72, { fill: 'rgba(6,10,14,0.84)', border: rgba(C.accent2, 0.8), r: 4 });
    label(g, 'PLAYER ONE', 76, H - 130, { scale: 1, color: C.accent2 });
    label(g, ch1.name, 76, H - 110, { scale: 3, color: C.text });
    panel(g, W - 310, H - 140, 250, 72, { fill: 'rgba(6,10,14,0.84)', border: rgba(C.hot, 0.8), r: 4 });
    label(g, game.pending && game.pending.mode === 'training' ? 'DUMMY' : game.pending && game.pending.mode === 'twop' ? 'PLAYER TWO' : 'CPU', W - 294, H - 130, {
      scale: 1,
      color: C.hot,
    });
    label(g, ch2.name, W - 294, H - 110, { scale: 3, color: C.text });
    g.globalAlpha = 1;

    // VS mark, slammed in.
    if (t > 16) {
      const pop = Math.min(1, (t - 16) / 8);
      g.save();
      g.translate(W / 2, H / 2 - 50);
      g.scale(1 + (1 - pop) * 1.4, 1 + (1 - pop) * 1.4);
      g.globalAlpha = pop;
      g.fillStyle = 'rgba(4,7,10,0.76)';
      g.beginPath();
      g.moveTo(0, -66);
      g.lineTo(112, 0);
      g.lineTo(0, 66);
      g.lineTo(-112, 0);
      g.closePath();
      g.fill();
      g.strokeStyle = rgba(C.accent, 0.5);
      g.lineWidth = 2;
      g.stroke();
      label(g, 'VS', 0, -44, { scale: 8, align: 'center', color: C.accent, shadow: '#000000' });
      g.fillStyle = C.accent;
      g.fillRect(-78, 34, 156, 3);
      g.restore();
    }

    const stage = stageName(game, (game.settings && game.settings.stage) || 'forest');
    g.globalAlpha = Math.max(0, Math.min(1, (t - 40) / 20));
    label(g, stage, W / 2, H - 44, { scale: 1, align: 'center', color: C.dim });
    // A run shows which rival stands in the way.
    if (game.pending && game.pending.mode === 'arcade') {
      const total = game.arcadeTotal ? game.arcadeTotal() : 1;
      label(g, `RIVAL ${Math.min(game.arcadeLevel, total)} / ${total}`, W / 2, H - 64, {
        scale: 2,
        align: 'center',
        color: C.accent,
      });
    }
    g.globalAlpha = 1;

    g.restore();
    bottomBar(g, [['J', 'SKIP'], ['K', 'BACK']]);
  }
}

// ------------------------------------------------------------------ options

export class OptionsScreen {
  constructor(game, from = 'menu') {
    this.from = from;
    this.index = 0;
    this.frame = 0;
    this.hits = [];
    if (game && !game.settings) game.settings = {};
  }

  get rows() {
    return ['STAGE', 'P1 FIGHTER', 'P2 FIGHTER', 'DUMMY', 'HITBOXES', 'FRAME DATA', 'SCREEN SHAKE', 'SOUND', 'BACK'];
  }

  value(game, row) {
    const s = game.settings || {};
    const stages = stageList(game);
    switch (row) {
      case 'STAGE': {
        const i = Math.max(0, stages.indexOf(s.stage || 'forest'));
        return stageName(game, stages[i]);
      }
      case 'P1 FIGHTER':
        return (game.charById(s.p1Char) || charOf(game)).name;
      case 'P2 FIGHTER':
        return (game.charById(s.p2Char) || charOf(game)).name;
      case 'DUMMY':
        return DUMMY_MODES[(s.dummy | 0) % DUMMY_MODES.length];
      case 'HITBOXES':
        return s.hitbox ? 'ON' : 'OFF';
      case 'FRAME DATA':
        return s.frames ? 'ON' : 'OFF';
      case 'SCREEN SHAKE':
        return s.shake === false ? 'OFF' : 'ON';
      case 'SOUND':
        return s.sound === false ? 'OFF' : 'ON';
      default:
        return 'RETURN';
    }
  }

  change(game, row, dir) {
    const s = game.settings || (game.settings = {});
    const stages = stageList(game);
    switch (row) {
      case 'STAGE': {
        const i = Math.max(0, stages.indexOf(s.stage || 'forest'));
        s.stage = stages[(i + dir + stages.length) % stages.length];
        game.applySettings();
        break;
      }
      case 'P1 FIGHTER': {
        const list = rosterOf(game);
        const i = Math.max(0, list.findIndex((c) => c.id === s.p1Char));
        s.p1Char = list[(i + dir + list.length) % list.length].id;
        s.p1Color = 0;
        game.applyColors();
        break;
      }
      case 'P2 FIGHTER': {
        const list = rosterOf(game);
        const i = Math.max(0, list.findIndex((c) => c.id === s.p2Char));
        s.p2Char = list[(i + dir + list.length) % list.length].id;
        s.p2Color = 0;
        game.applyColors();
        break;
      }
      case 'DUMMY':
        s.dummy = ((s.dummy | 0) + (dir > 0 ? 1 : DUMMY_MODES.length - 1)) % DUMMY_MODES.length;
        break;
      case 'HITBOXES':
        s.hitbox = !s.hitbox;
        break;
      case 'FRAME DATA':
        s.frames = !s.frames;
        break;
      case 'SCREEN SHAKE':
        s.shake = s.shake === false ? true : false;
        break;
      case 'SOUND':
        s.sound = s.sound === false ? true : false;
        game.applySettings();
        break;
      default:
        break;
    }
  }

  close(game) {
    if (this.from === 'pause') game.closePause();
    else game.showMenu();
  }

  update(game, input) {
    this.frame++;
    if (!input) return;
    const rows = this.rows;
    if (input.pressed('up')) {
      this.index = (this.index + rows.length - 1) % rows.length;
      sfx.move();
    }
    if (input.pressed('down')) {
      this.index = (this.index + 1) % rows.length;
      sfx.move();
    }
    if (input.pressed('left')) this.change(game, rows[this.index], -1);
    if (input.pressed('right')) this.change(game, rows[this.index], 1);

    const pick = (i) => {
      this.index = i;
      if (rows[i] === 'BACK') {
        sfx.back();
        this.close(game);
      } else {
        sfx.confirm();
        this.change(game, rows[i], 1);
      }
    };
    if (pointerPick(this, input, pick)) return;

    if (backPressed(input)) {
      sfx.back();
      this.close(game);
      return;
    }
    if (confirmPressed(input)) pick(this.index);
  }

  draw(g, game) {
    backdrop(g, game, C.accent2);
    const t = this.frame;
    this.hits = [];
    slantText(g, 'OPTIONS', 48, 26, { scale: 5, color: C.text, shadow: '#000000' });
    label(g, 'SYSTEM SETTINGS', 50, 84, { scale: 1, color: C.dim });
    void t;

    panel(g, 230, 110, 520, 380, { fill: C.panel, border: C.edge, r: 6 });
    g.fillStyle = C.accent;
    g.fillRect(230, 110, 520, 3);

    const rows = this.rows;
    rows.forEach((row, i) => {
      const y = 132 + i * 40;
      const on = i === this.index;
      if (on) {
        g.save();
        g.globalAlpha = 0.14;
        g.fillStyle = C.accent;
        g.fillRect(238, y - 8, 504, 38);
        g.restore();
        g.fillStyle = C.accent;
        g.fillRect(238, y - 8, 4, 38);
      }
      label(g, row, 264, y, { scale: 2, color: on ? C.accent : C.text });
      if (row !== 'BACK') {
        label(g, this.value(game, row), 700, y, { scale: 2, align: 'right', color: on ? C.text : C.dim });
        if (on) {
          label(g, '<', 566, y, { scale: 2, align: 'right', color: C.dim });
          label(g, '>', 718, y, { scale: 2, color: C.dim });
        }
      } else if (on) {
        label(g, 'K', 700, y, { scale: 2, align: 'right', color: C.dim });
      }
      if (i < rows.length - 1) {
        g.fillStyle = rgba(C.edge, 0.7);
        g.fillRect(264, y + 24, 436, 1);
      }
      this.hits.push({ x: 238, y: y - 8, w: 504, h: 38, i });
    });

    bottomBar(g, [['ARROWS', 'CHANGE'], ['J', 'APPLY'], ['K', 'BACK']]);
  }
}

// ------------------------------------------------------------------ pause

export class PauseMenu {
  constructor(game) {
    this.index = 0;
    this.frame = 0;
    this.hits = [];
    void game;
  }

  get rows() {
    // Arcade has no free retry: a loss goes through the continue countdown.
    const base = ['RESUME'];
    if (!this.arcade) base.push('RESTART');
    base.push('MOVE LIST');
    if (this.training) base.push('TRAINING');
    base.push('QUIT TO MENU');
    return base;
  }

  update(game, input) {
    this.frame++;
    this.training = (game.matchMode || 'versus') === 'training';
    this.arcade = (game.matchMode || 'versus') === 'arcade';
    if (!input) return;
    const rows = this.rows;
    if (input.pressed('up')) {
      this.index = (this.index + rows.length - 1) % rows.length;
      sfx.move();
    }
    if (input.pressed('down')) {
      this.index = (this.index + 1) % rows.length;
      sfx.move();
    }

    const pick = (i) => {
      this.index = i;
      sfx.confirm();
      const row = rows[i];
      if (row === 'RESUME') game.closePause();
      else if (row === 'MOVE LIST') game.showMoveList();
      else if (row === 'TRAINING') game.showTrainingMenu();
      else if (row === 'RESTART')
        game.startMatch({
          mode: game.matchMode || 'versus',
          level: game.matchMode === 'arcade' ? game.arcadeLevel : undefined,
        });
      else if (row === 'QUIT TO MENU') game.showMenu();
    };
    if (pointerPick(this, input, pick)) return;

    if (backPressed(input)) {
      sfx.back();
      game.closePause();
      return;
    }
    if (confirmPressed(input)) pick(this.index);
  }

  draw(g, game) {
    scrim(g, 0.74);
    this.hits = [];
    const rows = this.rows;
    const h = 156 + rows.length * 44;
    const y0 = Math.round((H - h) / 2) - 30;
    panel(g, 300, y0, 360, h, { fill: C.panel, border: C.edge, r: 10, glow: 14, glowColor: C.accent2 });
    g.fillStyle = C.accent;
    g.fillRect(300, y0, 360, 4);
    slantText(g, 'PAUSED', W / 2, y0 + 22, { scale: 4, align: 'center', color: C.text });
    const mode = ((game && game.matchMode) || 'versus').toUpperCase();
    label(g, `COMBO LAB  /  ${mode}`, W / 2, y0 + 60, { scale: 1, align: 'center', color: C.dim });
    g.fillStyle = C.edge;
    g.fillRect(330, y0 + 78, 300, 1);

    rows.forEach((row, i) => {
      const y = y0 + 96 + i * 44;
      const on = i === this.index;
      if (on) {
        panel(g, 330, y - 8, 300, 34, { fill: 'rgba(255,210,94,0.12)', border: C.accent, r: 4, lineWidth: 1 });
        g.fillStyle = C.accent;
        g.fillRect(338, y + 1, 4, 16);
      }
      label(g, row, W / 2, y, { scale: 2, align: 'center', color: on ? C.accent : C.dim });
      this.hits.push({ x: 330, y: y - 8, w: 300, h: 34, i });
    });

    bottomBar(g, [['K', 'RESUME'], ['J', 'SELECT']]);
  }
}

// ------------------------------------------------------------------ move list

const CANCEL_NOTES = [
  ['CHAIN', 'A normal cancels into a stronger one.'],
  ['SPECIAL', 'SPECIAL after a normal.'],
  ['SPECIAL LINK', 'A special cancels into a special.'],
  ['GUARD CANCEL', 'SPECIAL while blocking. Costs a bar.'],
  ['COUNTER', 'Hit the foe during their startup.'],
  ['JUMP', 'UP after a ground hit.'],
  ['AIR JUMP', 'UP after an air normal.'],
  ['DRIVE', 'DRIVE after a hit. Back + DRIVE warps.'],
  ['SUPER', 'SUPER + strength ends a string.'],
];

export class MoveListScene {
  constructor(game) {
    this.frame = 0;
    this.hits = [];
    this.back = game.matchMode ? 'pause' : 'options';
    void game;
  }

  update(game, input) {
    this.frame++;
    if (!input) return;
    if (backPressed(input) || confirmPressed(input)) {
      sfx.back();
      game.closeMoveList(this.back);
    }
  }

  draw(g, game) {
    backdrop(g, game, C.accent2);
    const moves = game.p1 && game.p1.char ? game.p1.char.moves : {};
    const ids = Object.keys(moves);
    slantText(g, 'MOVE LIST', 40, 22, { scale: 5, color: C.text, shadow: '#000000' });
    label(g, 'INPUT AND A SHORT NOTE FOR EACH MOVE', 42, 76, { scale: 1, color: C.dim });
    const ch = game.p1 && game.p1.char;
    if (ch && ch.signature) {
      label(g, ch.signature, W - 40, 62, { scale: 1, align: 'right', color: C.dim2 });
    }
    if (ch && ch.style) {
      label(g, `MECHANIC  ${ch.style}`, W - 40, 76, { scale: 1, align: 'right', color: C.accent });
    }

    panel(g, 36, 96, 588, 392, { fill: 'rgba(8,11,15,0.94)', border: C.edge, r: 8 });
    let y = 108;
    for (const id of ids) {
      const m = moves[id];
      if (id === 'VANISH') continue;
      label(g, id.toUpperCase(), 52, y, { scale: 1, color: C.accent });
      label(g, m.cmd || '', 130, y, { scale: 1, color: C.dim });
      label(g, m.note || m.name || '', 300, y, { scale: 1, color: C.text });
      y += 20;
      if (y > 470) break;
    }

    panel(g, 644, 96, 280, 392, { fill: 'rgba(8,11,15,0.94)', border: C.edge, r: 8 });
    label(g, 'CANCELS', 660, 108, { scale: 2, color: C.accent });
    let cy = 132;
    for (const [k, text] of CANCEL_NOTES) {
      label(g, k, 660, cy, { scale: 1, color: C.accent2 });
      cy += 12;
      let line = '';
      for (const w of text.split(' ')) {
        if (line && (line + ' ' + w).trim().length > 32) {
          label(g, line, 660, cy, { scale: 1, color: C.dim });
          cy += 10;
          line = w;
        } else line = (line + ' ' + w).trim();
      }
      if (line) label(g, line, 660, cy, { scale: 1, color: C.dim });
      cy += 16;
    }

    bottomBar(g, [['K', 'BACK'], ['J', 'CLOSE']]);
  }
}

// ------------------------------------------------------------------ training menu

export class TrainingMenu {
  constructor(game) {
    this.index = 0;
    this.frame = 0;
    this.hits = [];
    void game;
  }

  get rows() {
    return ['DUMMY', 'INFINITE METER', 'INFINITE HEALTH', 'HITBOXES', 'INPUT HISTORY', 'COMBO TRIALS', 'RESET POSITION', 'BACK'];
  }

  value(game, row) {
    const s = game.settings || {};
    switch (row) {
      case 'DUMMY':
        return DUMMY_MODES[(s.dummy | 0) % DUMMY_MODES.length];
      case 'INFINITE METER':
        return s.infiniteMeter ? 'ON' : 'OFF';
      case 'INFINITE HEALTH':
        return s.infiniteHealth ? 'ON' : 'OFF';
      case 'HITBOXES':
        return s.hitbox ? 'ON' : 'OFF';
      case 'INPUT HISTORY':
        return s.inputHistory ? 'ON' : 'OFF';
      case 'COMBO TRIALS':
        return game.showTrials ? 'SHOWN' : 'HIDDEN';
      default:
        return '';
    }
  }

  update(game, input) {
    this.frame++;
    if (!input) return;
    const rows = this.rows;
    if (input.pressed('up')) {
      this.index = (this.index + rows.length - 1) % rows.length;
      sfx.move();
    }
    if (input.pressed('down')) {
      this.index = (this.index + 1) % rows.length;
      sfx.move();
    }
    if (input.pressed('left') || input.pressed('right')) {
      const row = rows[this.index];
      const s = game.settings;
      if (row === 'DUMMY') s.dummy = ((s.dummy | 0) + 1) % DUMMY_MODES.length;
      if (row === 'INFINITE METER') s.infiniteMeter = !s.infiniteMeter;
      if (row === 'INFINITE HEALTH') s.infiniteHealth = !s.infiniteHealth;
      if (row === 'HITBOXES') s.hitbox = !s.hitbox;
      if (row === 'INPUT HISTORY') s.inputHistory = !s.inputHistory;
      if (row === 'COMBO TRIALS') game.showTrials = !game.showTrials;
      game.applySettings();
    }

    const pick = (i) => {
      this.index = i;
      const row = rows[i];
      if (row === 'BACK') {
        sfx.back();
        game.closePause();
      } else if (row === 'RESET POSITION') {
        sfx.confirm();
        game.startMatch({ mode: 'training' });
      } else {
        sfx.confirm();
        const s = game.settings;
        if (row === 'DUMMY') s.dummy = ((s.dummy | 0) + 1) % DUMMY_MODES.length;
        if (row === 'INFINITE METER') s.infiniteMeter = !s.infiniteMeter;
        if (row === 'INFINITE HEALTH') s.infiniteHealth = !s.infiniteHealth;
        if (row === 'HITBOXES') s.hitbox = !s.hitbox;
        if (row === 'INPUT HISTORY') s.inputHistory = !s.inputHistory;
        if (row === 'COMBO TRIALS') game.showTrials = !game.showTrials;
        game.applySettings();
      }
    };
    if (pointerPick(this, input, pick)) return;

    if (backPressed(input)) {
      sfx.back();
      game.closePause();
      return;
    }
    if (confirmPressed(input)) pick(this.index);
  }

  draw(g, game) {
    scrim(g, 0.78);
    this.hits = [];
    const rows = this.rows;
    const h = 120 + rows.length * 40;
    const y0 = Math.round((H - h) / 2);
    panel(g, 290, y0, 380, h, { fill: C.panel, border: C.edge, r: 10, glow: 12, glowColor: C.green });
    g.fillStyle = C.green;
    g.fillRect(290, y0, 380, 4);
    slantText(g, 'TRAINING', W / 2, y0 + 18, { scale: 4, align: 'center', color: C.text });
    label(g, 'OPTIONS APPLY AT ONCE', W / 2, y0 + 56, { scale: 1, align: 'center', color: C.dim });

    rows.forEach((row, i) => {
      const y = y0 + 84 + i * 40;
      const on = i === this.index;
      if (on) {
        panel(g, 310, y - 8, 340, 32, { fill: 'rgba(56,211,154,0.12)', border: C.green, r: 4, lineWidth: 1 });
      }
      label(g, row, 326, y, { scale: 2, color: on ? C.green : C.dim });
      const v = this.value(game, row);
      if (v) label(g, v, 636, y, { scale: 2, align: 'right', color: on ? C.text : C.dim2 });
      this.hits.push({ x: 310, y: y - 8, w: 340, h: 32, i });
    });

    bottomBar(g, [['ARROWS', 'CHANGE'], ['J', 'APPLY'], ['K', 'BACK']]);
  }
}
