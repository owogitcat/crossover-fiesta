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
  cornerMarks,
  hFadeLine,
  diamond,
  vignette,
  sparkle,
} from './theme.js';
import { textWidth } from './font.js';
import { TUNE } from './config.js';
import {
  artFor,
  paletteCountOf,
  paletteNamesOf,
  paletteInfoOf,
  paletteTableOf,
  slotColourHex,
  slotIsEdited,
  setCustomSlot,
  customSpecOf,
  customIndexFor,
  invalidatePalette,
  saveCustomPalette,
  paletteTextOf,
  applyPaletteText,
} from './character.js';
import { moveReadout } from './moves.js';
import { sfx } from './audio.js';
import { DUMMY_MODES } from './ai.js';
import { LIGHT_LEVELS, LIGHT_LABELS } from './lighting.js';
import { drawSeriesLogo } from './logos.js';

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
  hub: { name: "FIESTA'S HUB", sub: 'PINK WHALE / NEON NIGHTLIFE' },
  ponyville: { name: 'PONYVILLE', sub: 'PASTEL SQUARE / PONY STATUE' },
  training: { name: 'TRAINING GRID', sub: 'WHITE ROOM / FRAME LAB' },
};

const HINTS = [
  ['ARROWS', 'MOVE'],
  ['J', 'SELECT'],
  ['K', 'BACK'],
];

const SELECT_HINTS = [
  ['ARROWS', 'MOVE'],
  ['J', 'SELECT'],
  ['Q / E', 'COLOR'],
  ['R', 'RANDOM'],
  ['K', 'BACK'],
];

const mod = (v, n) => (((v | 0) % n) + n) % n;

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

function paletteNames(game) {
  return paletteNamesOf(charOf(game));
}

// The line under a palette name: its character reference, or its colour note.
function paletteSubLine(info) {
  if (!info) return '';
  if (info.ref) return `REF / ${info.ref}`;
  return info.note || '';
}

// Palette index for each side. Each fighter counts its own pack's colours, and
// both sides fall back to the base palette. Player two is never forced to an
// alt colour; it keeps whatever palette the player picks for it.
function colorsFor(game) {
  const s = (game && game.settings) || {};
  const p1Char = (game && game.charById && game.charById(s.p1Char)) || charOf(game);
  const p2Char = (game && game.charById && game.charById(s.p2Char)) || p1Char;
  const n1 = paletteCountOf(p1Char);
  const n2 = paletteCountOf(p2Char);
  const c1 = (((s.p1Color | 0) % n1) + n1) % n1;
  const c2 = ((((s.p2Color === undefined ? 0 : s.p2Color) | 0) % n2) + n2) % n2;
  return [c1, c2];
}

function pulse(game, speed = 0.08) {
  return 0.5 + 0.5 * Math.sin(((game && game.frame) || 0) * speed);
}

// Ease-of-use tiers: 5 is the easiest to learn, 1 is the hardest.
const EASE_LABELS = { 5: 'BEGINNER', 4: 'EASY', 3: 'MEDIUM', 2: 'HARD', 1: 'EXPERT' };

function easeOfUseOf(ch) {
  const e = ch && ch.easeOfUse;
  if (!e || typeof e !== 'object') return null;
  const level = Math.max(1, Math.min(5, Math.round(Number(e.level) || 0)));
  const label = String(e.label || EASE_LABELS[level] || '');
  if (!label) return null;
  return { level, label };
}

// One row: heading, a five-pip meter and the tier word.
function drawEaseOfUse(g, ease, x, y, color = C.accent2) {
  const head = 'EASE OF USE';
  label(g, head, x, y, { scale: 1, color: C.dim2 });
  let px = x + textWidth(head, 1) + 10;
  for (let i = 0; i < 5; i++) {
    g.fillStyle = i < ease.level ? color : 'rgba(255,255,255,0.14)';
    rr(g, px, y, 12, 6, 2);
    g.fill();
    px += 15;
  }
  label(g, ease.label, px + 4, y, { scale: 1, color: C.accent });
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

  // A slow diagonal light sweep across the glass.
  const t = (game && game.frame) || 0;
  g.save();
  const sw = ((t * 0.0016) % 1) * (W + 400) - 200;
  const sg = g.createLinearGradient(sw, 0, sw + 180, H * 0.35);
  sg.addColorStop(0, 'rgba(255,255,255,0)');
  sg.addColorStop(0.5, 'rgba(255,255,255,0.035)');
  sg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = sg;
  g.beginPath();
  g.moveTo(sw, 0);
  g.lineTo(sw + 180, 0);
  g.lineTo(sw + 380, H);
  g.lineTo(sw + 200, H);
  g.closePath();
  g.fill();
  // Drifting motes of light.
  for (let i = 0; i < 26; i++) {
    const mx = (i * 173 + Math.sin(t * 0.006 + i * 1.3) * 36) % W;
    const my = H + 20 - ((i * 67 + t * (0.2 + (i % 5) * 0.06)) % (H + 40));
    const a = 0.12 + 0.22 * Math.abs(Math.sin(t * 0.02 + i * 1.7));
    sparkle(g, mx, my, 1.6 + (i % 3) * 0.8, i % 3 === 0 ? tint : C.text, a);
  }
  g.restore();

  // Scanlines.
  g.save();
  g.globalAlpha = 0.06;
  g.fillStyle = '#000000';
  for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1);
  g.restore();

  // Vignette and corner brackets frame every menu screen.
  vignette(g, 0.42);
  cornerMarks(g, 12, 12, W - 24, H - 24, rgba(tint, 0.55), 22, 2, 0.75);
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

  // Floor shadow and accent ring anchor the figure to the ground.
  g.save();
  const fg = g.createRadialGradient(cx, bottom - 4, 2, cx, bottom - 4, height * 0.26);
  fg.addColorStop(0, 'rgba(0,0,0,0.62)');
  fg.addColorStop(0.6, 'rgba(0,0,0,0.28)');
  fg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = fg;
  g.beginPath();
  g.ellipse(cx, bottom - 4, height * 0.27, height * 0.055, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = rgba(accent, 0.45);
  g.lineWidth = 1.5;
  g.beginPath();
  g.ellipse(cx, bottom - 4, height * 0.22, height * 0.045, 0, 0, Math.PI * 2);
  g.stroke();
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
    const sheet = artFor(spr, fr.img, palette);
    // A soft rim makes the cut-out art read against the dark panel.
    g.shadowColor = rgba(accent, 0.9);
    g.shadowBlur = 16;
    g.drawImage(sheet, fr.sx, fr.sy, fr.sw, fr.sh, -piv[0], -piv[1], fr.sw, fr.sh);
    g.restore();
    // Small glints drift around the figure.
    const tf = frame || 0;
    for (let i = 0; i < 5; i++) {
      const px = cx + Math.sin(tf * 0.5 + i * 2.1) * height * 0.24;
      const py = bottom - height * (0.3 + ((i * 0.19 + ((tf * 0.004 + i * 0.13) % 0.6)) % 0.6));
      const a = 0.25 + 0.45 * Math.abs(Math.sin(tf * 0.03 + i * 1.9));
      sparkle(g, px, py, 2.2 + (i % 2), accent, a);
    }
    return true;
  }
  charBust(g, char, cx, bottom - height * 0.55, height * 0.7, palette);
  return false;
}

// Same control bar on every screen.
function bottomBar(g, hints, note) {
  const y = H - 32;
  // A dark band with an accent line keeps the hint row readable on any art.
  const band = g.createLinearGradient(0, H - 46, 0, H);
  band.addColorStop(0, 'rgba(4,6,9,0)');
  band.addColorStop(0.4, 'rgba(4,6,9,0.72)');
  band.addColorStop(1, 'rgba(4,6,9,0.92)');
  g.fillStyle = band;
  g.fillRect(0, H - 46, W, 46);
  hFadeLine(g, 0, H - 46, W, C.accent2, 0.35);
  let x = 40;
  for (const [key, text] of hints) {
    const kw = chip(g, x, y, key, { scale: 1, fill: '#141b22', border: C.edge2 });
    x += kw + 10;
    label(g, text, x, y + 3, { scale: 1, color: C.dim });
    x += textWidth(text, 1) + 26;
  }
  if (note) label(g, note, W - 40, y + 3, { scale: 1, align: 'right', color: C.dim2 });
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
    desc: 'RANDOM RIVALS AND RANDOM STAGES. SET THE MATCH COUNT IN OPTIONS.',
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
    label: 'LESSONS',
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
  {
    label: 'ABOUT',
    title: 'ABOUT FIESTA',
    desc: 'GAME LORE, CHARACTER LORE AND FUTURE PLANS.',
    accent: C.accent,
    anim: 'idle',
    run: (game) => game.showAbout(),
  },
  {
    label: 'CHANGELOG',
    title: 'CHANGELOG',
    desc: 'EVERY CHANGE AND ADDITION, PLUS A TEASE OF WHAT COMES NEXT.',
    accent: C.accent2,
    anim: 'idle',
    run: (game) => game.showChangelog(),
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

    // Two columns: up/down wraps inside the column, left/right swaps column.
    const cols = [
      [0, 1, 2, 3],
      [4, 5, 6, 7, 8],
    ];
    const col = this.index < 4 ? 0 : 1;
    const row = this.index - (col === 0 ? 0 : 4);
    const move = (i) => {
      if (i === this.index) return;
      this.index = i;
      this.ease = 0;
      sfx.move();
    };
    // Read each pressed key once: pressed() spends the input.
    const up = input.pressed('up');
    const down = input.pressed('down');
    const left = input.pressed('left');
    const right = input.pressed('right');
    if (up || down) {
      const ids = cols[col];
      const dir = down ? 1 : -1;
      move(ids[(row + dir + ids.length) % ids.length]);
    }
    if (left || right) {
      const ids = cols[col === 0 ? 1 : 0];
      move(ids[Math.min(row, ids.length - 1)]);
    }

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

    // Roster banner: the new fighter announcement across the top of the menu.
    {
      const pulse = 0.7 + 0.3 * Math.sin(t * 0.12);
      const hot = Math.floor(t / 24) % 2 ? '#fff0ff' : '#ff9ad5';
      slantBar(g, 56, 10, W - 112, 28, 8);
      g.fillStyle = 'rgba(28,12,56,0.92)';
      g.fill();
      g.strokeStyle = rgba('#ff9ad5', 0.55 + 0.35 * pulse);
      g.lineWidth = 1;
      g.stroke();
      label(g, `OH MY FRICKEN GOD IT'S TWILIGHT SPARKLE??? WHAT???`, W / 2, 18, { scale: 2, align: 'center', color: hot, shadow: '#000000' });
    }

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

    // Left slanted panel: two columns so every mode gets a big, easy row.
    const px = 40;
    const py = 96;
    const pw = 544;
    const ph = 376;
    g.save();
    slantBar(g, px, py, pw, ph, 26);
    g.fillStyle = 'rgba(6,10,14,0.9)';
    g.fill();
    g.strokeStyle = rgba(mode.accent, 0.55);
    g.lineWidth = 2;
    g.stroke();
    // Glossy top sheen inside the slanted panel.
    g.save();
    slantBar(g, px, py, pw, ph, 26);
    g.clip();
    const sh = g.createLinearGradient(0, py, 0, py + ph);
    sh.addColorStop(0, rgba(mode.accent, 0.18));
    sh.addColorStop(0.3, 'rgba(255,255,255,0.03)');
    sh.addColorStop(1, 'rgba(0,0,0,0.25)');
    g.fillStyle = sh;
    g.fillRect(px, py, pw, ph);
    g.fillStyle = 'rgba(255,255,255,0.16)';
    g.fillRect(px + 30, py + 1, pw - 60, 1);
    g.restore();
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

    // Two columns of roomy mode buttons.
    const COLS = [
      { title: 'PLAY', ids: [0, 1, 2, 3], x: 60 },
      { title: 'LEARN & MORE', ids: [4, 5, 6, 7, 8], x: 322 },
    ];
    const top = 142;
    const rowH = 48;
    const barW = 224;
    const barH = 40;
    COLS.forEach((col) => {
      const active = col.ids.includes(this.index);
      label(g, col.title, col.x + 4, 114, { scale: 1, color: active ? mode.accent : C.dim2 });
      const tw = textWidth(col.title, 1);
      g.fillStyle = rgba(mode.accent, active ? 0.45 : 0.2);
      g.fillRect(col.x + tw + 14, 119, barW - tw - 14, 1);
      col.ids.forEach((i, row) => {
        const m = MODES[i];
        const on = i === this.index;
        const y = top + row * rowH;
        const bx = col.x + (on ? (1 - ease) * 12 : 0);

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

        slantText(g, m.label, bx + 22, y + Math.round((barH - 21) / 2), {
          scale: 3,
          color: on ? C.text : active ? C.text : C.dim,
          shadow: on ? '#000000' : null,
        });

        if (on) {
          // Arrow marker at the right end of the bar.
          const ax = bx + barW + 12;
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
    });

    // Description caption inside the bottom of the panel.
    const dx = 56;
    const dy = 396;
    slantBar(g, dx, dy, 500, 54, 18);
    const dg = g.createLinearGradient(dx, 0, dx + 500, 0);
    dg.addColorStop(0, 'rgba(5,8,11,0.96)');
    dg.addColorStop(0.6, rgba(mode.accent, 0.14));
    dg.addColorStop(1, 'rgba(5,8,11,0.9)');
    g.fillStyle = dg;
    g.fill();
    g.strokeStyle = rgba(mode.accent, 0.5);
    g.lineWidth = 1;
    g.stroke();
    diamond(g, dx + 17, dy + 27, 4, mode.accent, 0.95);
    label(g, mode.desc, dx + 28, dy + 21, { scale: 1, color: C.dim });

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

// A pack can name its series in character.json (`series`). Fighters of the
// same series share a section on the select grid, so a new series only needs
// a `series` line in its packs. Packs without one share a general section.
const OTHER_SERIES = 'OTHER SERIES';

function seriesNameOf(ch) {
  const s = ch && ch.series;
  return typeof s === 'string' && s.trim() ? s.trim().toUpperCase() : OTHER_SERIES;
}

// Select grid: four slanted cells per row, grouped under series headers.
const SEL = {
  cols: 4,
  x: 234,
  w: 120,
  h: 76,
  gx: 4,
  gy: 5,
  skew: 6,
  headerH: 20,
  headerGap: 6,
  sectionGap: 6,
  top: 62,
  futureH: 26,
  gridW: 4 * 120 + 3 * 4,
  viewY: 62,
  viewH: 322,
  scrollW: 10,
};

// A slanted card shape: top edge shifted right, bottom edge on the left.
function slantPath(g, x, y, w, h, skew) {
  g.beginPath();
  g.moveTo(x + skew, y);
  g.lineTo(x + w, y);
  g.lineTo(x + w - skew, y + h);
  g.lineTo(x, y + h);
  g.closePath();
}

// Shorten text with two dots so it fits a width at one scale.
function fitText(str, maxW, scale = 1) {
  const s = String(str || '');
  if (!s || textWidth(s, scale) <= maxW) return s;
  let out = s;
  while (out.length > 1 && textWidth(`${out}..`, scale) > maxW) out = out.slice(0, -1);
  return `${out.trimEnd()}..`;
}

// Card tag text: one line when it fits, otherwise two lines that each fit the
// card. A lone short word on the second line moves one word down with it.
function cardTagLines(str, maxW) {
  const s = String(str || '').trim();
  if (!s) return [];
  if (textWidth(s, 1) <= maxW) return [s];
  const words = s.split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && textWidth(next, 1) > maxW) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  if (lines.length === 2 && lines[1].indexOf(' ') < 0 && textWidth(lines[1], 1) < maxW * 0.6) {
    const head = lines[0].split(' ');
    if (head.length > 1) {
      const a = head.slice(0, -1).join(' ');
      const b = `${head[head.length - 1]} ${lines[1]}`;
      if (textWidth(a, 1) <= maxW && textWidth(b, 1) <= maxW) return [a, b];
    }
  }
  return lines.slice(0, 2).map((l) => fitText(l, maxW, 1));
}

// Select backdrop: torn diagonal shards like an arena poster. The left shard
// belongs to player one (cyan) and the right shard to the other side (red).
function selectBackdrop(g, game, tint) {
  vgrad(g, 0, 0, W, H, '#0b1118', '#04060a');
  const rg = g.createRadialGradient(W / 2, 240, 30, W / 2, 240, 430);
  rg.addColorStop(0, rgba(C.accent2, 0.14));
  rg.addColorStop(0.55, 'rgba(229,69,46,0.06)');
  rg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, W, H);

  const shard = (pts, fill) => {
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  };
  const white = '#eef2f5';

  // Dark side wedges.
  const gl = g.createLinearGradient(0, 0, 260, 0);
  gl.addColorStop(0, 'rgba(32,45,58,0.96)');
  gl.addColorStop(0.7, 'rgba(14,21,29,0.9)');
  gl.addColorStop(1, 'rgba(6,9,13,0.15)');
  shard([[0, 0], [150, 0], [238, H], [0, H]], gl);
  const gr = g.createLinearGradient(W, 0, W - 260, 0);
  gr.addColorStop(0, 'rgba(58,28,27,0.96)');
  gr.addColorStop(0.7, 'rgba(26,15,17,0.9)');
  gr.addColorStop(1, 'rgba(6,9,13,0.15)');
  shard([[W, 0], [W - 150, 0], [W - 238, H], [W, H]], gr);

  // Bright slashes behind the art, like torn paper.
  const ls = g.createLinearGradient(0, 0, 150, H);
  ls.addColorStop(0, rgba(white, 0.22));
  ls.addColorStop(0.6, rgba(C.accent2, 0.08));
  ls.addColorStop(1, 'rgba(47,214,230,0)');
  shard([[52, 0], [116, 0], [204, H], [140, H]], ls);
  shard([[140, 0], [150, 0], [238, H], [228, H]], rgba(C.accent2, 0.75));

  const rs = g.createLinearGradient(W, 0, W - 150, H);
  rs.addColorStop(0, rgba(white, 0.22));
  rs.addColorStop(0.6, rgba(C.hot, 0.1));
  rs.addColorStop(1, 'rgba(229,69,46,0)');
  shard([[W - 52, 0], [W - 116, 0], [W - 204, H], [W - 140, H]], rs);
  shard([[W - 140, 0], [W - 150, 0], [W - 238, H], [W - 228, H]], rgba(C.hot, 0.78));

  // Thin white shards slicing through the centre.
  shard([[206, 0], [222, 0], [286, 330], [270, 330]], rgba(white, 0.1));
  shard([[738, 0], [754, 0], [690, 330], [674, 330]], rgba(white, 0.1));

  // Faint diagonal guide lines across the centre column.
  g.save();
  g.strokeStyle = rgba(white, 0.04);
  g.lineWidth = 1;
  for (let x = -200; x < W + 200; x += 56) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x + 320, H);
    g.stroke();
  }
  g.restore();

  // Drifting motes of light.
  const t = (game && game.frame) || 0;
  g.save();
  for (let i = 0; i < 22; i++) {
    const mx = (i * 173 + Math.sin(t * 0.006 + i * 1.3) * 36 + W) % W;
    const my = H + 20 - ((i * 67 + t * (0.2 + (i % 5) * 0.06)) % (H + 40));
    const a = 0.1 + 0.2 * Math.abs(Math.sin(t * 0.02 + i * 1.7));
    sparkle(g, mx, my, 1.6 + (i % 3) * 0.8, i % 3 === 0 ? tint : white, a);
  }
  g.restore();

  // Scanlines, a dark bottom fade and the frame marks.
  g.save();
  g.globalAlpha = 0.05;
  g.fillStyle = '#000000';
  for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1);
  g.restore();
  const bf = g.createLinearGradient(0, 400, 0, H);
  bf.addColorStop(0, 'rgba(4,6,10,0)');
  bf.addColorStop(1, 'rgba(4,6,10,0.85)');
  g.fillStyle = bf;
  g.fillRect(0, 400, W, H - 400);
  vignette(g, 0.42);
  cornerMarks(g, 12, 12, W - 24, H - 24, rgba(tint, 0.55), 22, 2, 0.75);
}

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
    this.randomHover = false;
    this.roster = game && game.roster && game.roster.length ? game.roster : [charOf(game)];
    // The right side shows the next fighter until P1 locks a pick.
    this.p2slot = this.roster.length > 1 ? 1 : 0;
    // Each side keeps its own palette pick. Q / E changes the active side,
    // and both sides start on the base palette.
    const s = (game && game.settings) || {};
    this.p1Color = Math.max(0, s.p1Color | 0);
    this.p2Color = s.p2Color === undefined ? 0 : Math.max(0, s.p2Color | 0);
    this.scroll = 0;
    this.drag = null;
    // A wheel roll from an earlier screen must not scroll the list on entry.
    if (game && game.ui && game.ui.pointer) game.ui.pointer.wheel = 0;
    this.sections = this.buildSections();
    this.layout = this.buildLayout();
    this.revealSlot(this.slot);
  }

  get count() {
    return this.roster.length;
  }

  // Shared pointer code moves `index`; the grid stores its cursor in `slot`.
  get index() {
    return this.slot;
  }

  set index(v) {
    this.slot = v;
  }

  // Group the roster by series, in roster order. When the roster has only one
  // series so far, a locked "other series" section shows where later
  // fighters from other worlds will go.
  buildSections() {
    const map = new Map();
    this.roster.forEach((ch, i) => {
      const name = seriesNameOf(ch);
      if (!map.has(name)) map.set(name, []);
      map.get(name).push(i);
    });
    const sections = [...map.entries()].map(([name, items]) => ({ name, items, future: false }));
    if (sections.length < 2 && !map.has(OTHER_SERIES)) {
      sections.push({ name: OTHER_SERIES, items: [], future: true });
    }
    return sections;
  }

  // Place every section, fighter card and placeholder in one pass. The result
  // is shared by movement in update() and by draw().
  buildLayout() {
    const sections = [];
    const rows = [];
    const cells = new Array(this.roster.length).fill(null);
    let y = SEL.top;
    for (const sec of this.sections) {
      const sy = y;
      const gridTop = sy + SEL.headerH + SEL.headerGap;
      let futureBar = null;
      let teaser = null;
      const rowsOfSec = [];
      if (sec.future) {
        futureBar = { x: SEL.x, y: gridTop, w: SEL.gridW, h: SEL.futureH };
        y = gridTop + SEL.futureH + SEL.sectionGap;
      } else {
        const nRows = Math.max(1, Math.ceil(sec.items.length / SEL.cols));
        for (let r = 0; r < nRows; r++) {
          const rowY = gridTop + r * (SEL.h + SEL.gy);
          const rowCells = [];
          for (let c = 0; c < SEL.cols; c++) {
            const k = r * SEL.cols + c;
            const x = SEL.x + c * (SEL.w + SEL.gx);
            if (k < sec.items.length) {
              const idx = sec.items[k];
              const cell = { i: idx, col: c, x, y: rowY, w: SEL.w, h: SEL.h, section: sec.name };
              cells[idx] = cell;
              rowCells.push(cell);
            } else if (k === sec.items.length) {
              // The next open slot in this series: a coming-soon card.
              teaser = { x, y: rowY, w: SEL.w, h: SEL.h };
            }
          }
          if (rowCells.length) rows.push({ section: sec.name, cells: rowCells });
          rowsOfSec.push({ y: rowY, cells: rowCells });
        }
        y = gridTop + nRows * SEL.h + (nRows - 1) * SEL.gy + SEL.sectionGap;
      }
      sections.push({ name: sec.name, future: sec.future, count: sec.items.length, y: sy, gridTop, rows: rowsOfSec, futureBar, teaser });
    }
    // The roster scrolls inside a fixed window. The detail strip and the
    // random button stay in place below it.
    const contentH = Math.max(0, y - SEL.sectionGap - SEL.top);
    const view = { x: SEL.x, y: SEL.viewY, w: SEL.gridW, h: SEL.viewH };
    const scrollTrack = { x: SEL.x + SEL.gridW + 6, y: SEL.viewY, w: SEL.scrollW, h: SEL.viewH };
    const infoBox = { x: SEL.x, y: SEL.viewY + SEL.viewH + 8, w: SEL.gridW, h: 58 };
    const randomBox = { x: W / 2 - 120, y: infoBox.y + infoBox.h + 6, w: 240, h: 28 };
    return { sections, rows, cells, contentH, view, scrollTrack, infoBox, randomBox };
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
        } else if (this.mode === 'versus') {
          // Versus CPU: P1 also picks the CPU fighter. After that pick the CPU
          // cursor slides onto the card and locks, as it did before.
          if (this.p2pick) {
            this.phase = 'cpu';
            this.cpuSlide = 0;
            this.slot = this.p2slot;
          } else {
            this.phase = 'cpuPick';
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
    // The scrollbar works during the lock flash as well.
    this.updateScroll(input);
    if (this.drag) return;
    if (this.lock > 0) return;

    // Grid movement. Left and right wrap around the current row. Up and down
    // stay in the column and can cross into the next series section. Locked
    // cards are not in the layout, so the cursor only lands on fighters.
    const moveH = (dir) => {
      const cell = this.layout.cells[this.slot];
      if (!cell) return;
      const row = this.layout.rows.find((r) => r.cells.some((c) => c.i === this.slot));
      if (!row) return;
      const at = row.cells.findIndex((c) => c.i === this.slot);
      const next = row.cells[(at + dir + row.cells.length) % row.cells.length];
      if (next && next.i !== this.slot) {
        this.slot = next.i;
        this.revealSlot(this.slot);
        sfx.move();
      }
    };
    const moveV = (dir) => {
      const cur = this.layout.cells[this.slot];
      if (!cur) return;
      const at = this.layout.rows.findIndex((r) => r.cells.some((c) => c.i === this.slot));
      if (at < 0) return;
      const row = this.layout.rows[at + dir];
      if (!row) return;
      const next = row.cells.find((c) => c.col === cur.col);
      if (next) {
        this.slot = next.i;
        this.revealSlot(this.slot);
        sfx.move();
      }
    };
    if (input.pressed('left')) moveH(-1);
    if (input.pressed('right')) moveH(1);
    if (input.pressed('up')) moveV(-1);
    if (input.pressed('down')) moveV(1);
    if (input.pressed('palPrev')) {
      this.cycleColor(-1);
      sfx.move();
    }
    if (input.pressed('palNext')) {
      this.cycleColor(1);
      sfx.move();
    }

    // Random fighter: the R key or the green button under the grid.
    const random = () => this.randomPick(game);
    if (input.pressed('reset')) random();

    // Mouse and touch. A click on a card picks it; a click on the random
    // button picks a random fighter for the active side.
    const p = input.pointer;
    if (p && (p.moved || p.clicked)) {
      const hit = (this.hits || []).find((h) => p.x >= h.x && p.x <= h.x + h.w && p.y >= h.y && p.y <= h.y + h.h);
      this.randomHover = !!(hit && hit.kind === 'random');
      if (hit) {
        if (hit.kind === 'random') {
          if (p.clicked) {
            p.clicked = false;
            random();
          }
        } else if (hit.kind === 'cell') {
          if (p.moved && this.slot !== hit.i) {
            this.slot = hit.i;
            sfx.move();
          }
          if (p.clicked) {
            p.clicked = false;
            this.pick(game, hit.i);
            return;
          }
        }
      }
    }

    if (backPressed(input)) {
      if (this.phase === 'cpuPick') {
        // Back to the P1 pick: the same player chooses both fighters.
        sfx.back();
        this.phase = 'p1';
        this.p2pick = false;
        this.slot = Math.max(0, this.roster.findIndex((c) => c.id === game.settings.p1Char));
        this.revealSlot(this.slot);
        return;
      }
      sfx.back();
      game.showMenu();
      return;
    }
    if (confirmPressed(input)) this.pick(game, this.slot);
  }

  // Lock the card at index i for the side that is picking now.
  pick(game, i) {
    if (!(i >= 0) || i >= this.count) return;
    this.slot = i;
    this.revealSlot(i);
    this.lock = 20;
    this.shake = 14;
    sfx.lock();
    if (this.phase === 'p1') {
      game.settings.p1Char = this.roster[i].id;
      game.settings.p1Color = mod(this.p1Color, paletteCountOf(this.roster[i]));
      // Arcade shows the first rival, not the next pack in the row.
      const rival = this.mode === 'arcade' && game.arcadeFirstRival ? game.arcadeFirstRival(this.roster[i].id) : null;
      const at = rival ? this.roster.findIndex((c) => c.id === rival) : -1;
      this.p2slot = at >= 0 ? at : (i + 1) % this.count;
      game.settings.p2Char = this.roster[this.p2slot].id;
      game.settings.p2Color = mod(this.p2Color, paletteCountOf(this.roster[this.p2slot]));
      this.phase = 'lock';
    } else if (this.phase === 'p2' || this.phase === 'cpuPick') {
      game.settings.p2Char = this.roster[i].id;
      game.settings.p2Color = mod(this.p2Color, paletteCountOf(this.roster[i]));
      this.p2slot = i;
      this.p2pick = true;
      this.phase = 'lock';
    }
  }

  // Pick a random fighter for the active side. It uses the same lock flow as
  // a normal pick, so arcade rivals and palettes work the same way.
  randomPick(game) {
    if (this.phase !== 'p1' && this.phase !== 'p2' && this.phase !== 'cpuPick') return false;
    if (!this.count || this.lock > 0) return false;
    const i = Math.min(this.count - 1, Math.floor(Math.random() * this.count));
    this.pick(game, i);
    return true;
  }

  draw(g, game) {
    const t = this.frame;
    const p1Char =
      this.phase === 'p1'
        ? this.roster[this.slot]
        : (game.charById && game.charById(game.settings.p1Char)) || this.roster[this.slot];
    const onP2Side = this.phase === 'p2' || this.phase === 'cpuPick';
    const p2Char = (onP2Side ? this.roster[this.slot] : this.roster[this.p2slot]) || p1Char;
    const c1 = mod(this.p1Color, paletteCountOf(p1Char));
    const c2 = mod(this.p2Color, paletteCountOf(p2Char));
    const p2Locked = this.phase === 'p1' || this.phase === 'lock';
    const shakeX = this.shake > 0 ? Math.round(Math.sin(this.shake * 2.3) * 5) : 0;
    const activeTint = onP2Side ? C.hot : C.accent2;
    const showChar = onP2Side ? p2Char : p1Char;
    const showHot = onP2Side;
    const activeIdx = onP2Side ? c2 : c1;
    this.hits = [];

    selectBackdrop(g, game, activeTint);

    g.save();
    g.translate(shakeX, 0);

    // Big art on both sides: player one on the left, the other side on the
    // right. The right art waits behind a question mark until it is chosen.
    this.drawSideChar(g, p1Char, c1, 'left', t, false);
    this.drawSideChar(g, p2Char, c2, 'right', t, p2Locked);

    // Title and the mode line.
    stripe(g, 36, 18, 170, 5, C.accent2, 0.9, 14);
    stripe(g, W - 206, 18, 170, 5, C.hot, 0.9, 14);
    slantText(g, 'CHARACTER SELECT', W / 2, 8, { scale: 4, align: 'center', color: C.text, shadow: '#000000' });
    const arcadeN = game && game.arcadePickCount ? game.arcadePickCount() : 5;
    const sub =
      this.mode === 'arcade'
        ? `PICK YOUR FIGHTER. ${arcadeN} RANDOM MATCH${arcadeN === 1 ? '' : 'ES'} AHEAD. SET THE COUNT IN OPTIONS.`
        : this.mode === 'training'
          ? 'PICK YOUR FIGHTER. THE DUMMY TAKES THE NEXT ONE.'
          : this.mode === 'twop'
            ? 'PLAYER ONE PICKS, THEN PLAYER TWO.'
            : this.mode === 'tutorial'
              ? 'PICK A FIGHTER. SHE TEACHES HER OWN SPECIALS AND SUPERS.'
              : this.phase === 'cpuPick'
                ? 'PICK THE CPU FIGHTER. YOU CHOOSE YOUR OPPONENT.'
                : 'PICK YOUR FIGHTER, THEN PICK THE CPU FIGHTER.';
    label(g, sub, W / 2, 46, { scale: 1, align: 'center', color: C.dim });

    // Series sections and their fighter cards scroll inside the roster window.
    const view = this.layout.view;
    const sc = Math.round(this.scroll);
    g.save();
    g.beginPath();
    g.rect(view.x - 2, view.y, view.w + 4, view.h);
    g.clip();
    g.translate(0, -sc);
    for (const sec of this.layout.sections) {
      this.drawSectionHeader(g, sec, activeTint);
      if (sec.futureBar) this.drawFutureBar(g, sec.futureBar);
      if (sec.teaser) this.drawTeaserCell(g, sec.teaser, t);
    }
    for (const cell of this.layout.cells) {
      if (cell) this.drawCell(g, cell, c1, c2, onP2Side, activeTint);
    }
    g.restore();
    // Hit areas for the cards that are inside the roster window.
    for (const cell of this.layout.cells) {
      if (!cell) continue;
      const top = Math.max(cell.y - sc, view.y);
      const bot = Math.min(cell.y - sc + cell.h, view.y + view.h);
      if (bot > top) this.hits.push({ kind: 'cell', i: cell.i, x: cell.x, y: top, w: cell.w, h: bot - top });
    }
    this.drawScrollbar(g, activeTint);

    // Detail strip for the fighter under the cursor, then the random button.
    this.drawInfo(g, showChar, activeIdx, showHot, activeTint);
    this.drawRandom(g, t);

    // Name plates, one per side.
    this.drawPlates(g, p1Char, p2Char, onP2Side, p2Locked);

    // Player cursors.
    const cp = this.layout.cells[this.slot];
    const cpuPick = this.phase === 'cpuPick';
    const cpuTag = this.mode === 'twop' ? 'P2' : 'CPU';
    if (cp) this.cursor(g, cp, this.phase === 'p2' ? C.accent : cpuPick ? C.hot : C.accent2, onP2Side ? cpuTag : 'P1');
    // While P1 is still picking, a second cursor shows where the CPU will start.
    if (this.phase === 'p1') {
      const cp2 = this.layout.cells[this.p2slot];
      if (cp2) this.cursor(g, cp2, C.hot, cpuTag);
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
      SELECT_HINTS,
      this.phase === 'p1'
        ? this.mode === 'tutorial'
          ? 'PICK A FIGHTER TO START HER LESSON'
          : 'PLAYER ONE'
        : this.phase === 'p2'
          ? 'PLAYER TWO'
          : this.phase === 'cpuPick'
            ? 'CHOOSE THE CPU FIGHTER'
            : this.phase === 'done'
              ? 'READY'
              : 'LOCKED IN'
    );
  }

  // Big side art: player one on the left, the other side on the right.
  drawSideChar(g, char, palette, side, frame, ghost) {
    const left = side === 'left';
    const cx = left ? 112 : W - 112;
    const accent = left ? C.accent2 : C.hot;
    g.save();
    if (ghost) g.globalAlpha = 0.28;
    charRender(g, char, cx, 434, 330, frame, { accent, floor: 104, palette, mirror: !left });
    g.restore();
    if (ghost) {
      slantText(g, '?', cx, 176, { scale: 9, align: 'center', color: rgba(accent, 0.85), shadow: '#000000' });
      label(g, 'WAITING', cx, 250, { scale: 1, align: 'center', color: rgba(accent, 0.85) });
    }
  }

  // Section header bar, one per series.
  drawSectionHeader(g, sec, tint) {
    const x = SEL.x;
    const w = SEL.gridW;
    const y = sec.y;
    const h = SEL.headerH;
    const skew = 8;
    g.save();
    if (sec.future) {
      g.fillStyle = 'rgba(12,17,23,0.92)';
    } else {
      const grd = g.createLinearGradient(x, 0, x + w, 0);
      grd.addColorStop(0, rgba(tint, 0.34));
      grd.addColorStop(0.55, rgba(tint, 0.1));
      grd.addColorStop(1, 'rgba(12,17,23,0.6)');
      g.fillStyle = grd;
    }
    slantPath(g, x, y, w, h, skew);
    g.fill();
    g.lineWidth = 1;
    g.strokeStyle = sec.future ? rgba(C.edge2, 0.6) : rgba(tint, 0.7);
    slantPath(g, x, y, w, h, skew);
    g.stroke();
    g.restore();
    // Known series get a vector wordmark; the empty future slot stays plain.
    if (sec.future) label(g, sec.name, x + 20, y + 4, { scale: 2, color: C.dim, shadow: '#000000' });
    else drawSeriesLogo(g, sec.name, x + 22, y + h / 2, { h: 17 });
    const note = sec.future ? 'COMING SOON' : `${sec.count} FIGHTER${sec.count === 1 ? '' : 'S'}`;
    label(g, note, x + w - 12, y + 7, { scale: 1, align: 'right', color: sec.future ? C.dim2 : tint });
  }

  // A slim locked bar for a series that has no fighters yet.
  drawFutureBar(g, p) {
    g.save();
    slantPath(g, p.x, p.y, p.w, p.h, SEL.skew);
    g.fillStyle = 'rgba(10,15,20,0.72)';
    g.fill();
    g.setLineDash([6, 5]);
    g.lineWidth = 1;
    g.strokeStyle = rgba(C.edge2, 0.9);
    g.stroke();
    g.restore();
    label(g, 'FUTURE FIGHTERS FROM OTHER SERIES ARRIVE HERE', p.x + p.w / 2, p.y + 9, {
      scale: 1,
      align: 'center',
      color: C.dim,
    });
  }

  // The next open slot of a series: a teaser card with no name or art.
  drawTeaserCell(g, p, t) {
    const k = 0.55 + 0.45 * Math.sin(t * 0.08);
    g.save();
    g.shadowColor = rgba(C.hot2, 0.45 + 0.35 * k);
    g.shadowBlur = 10 + 8 * k;
    slantPath(g, p.x, p.y, p.w, p.h, SEL.skew);
    const bg = g.createLinearGradient(0, p.y, 0, p.y + p.h);
    bg.addColorStop(0, 'rgba(42,18,12,0.95)');
    bg.addColorStop(1, 'rgba(10,8,9,0.96)');
    g.fillStyle = bg;
    g.fill();
    g.restore();
    g.save();
    slantPath(g, p.x, p.y, p.w, p.h, SEL.skew);
    g.setLineDash([5, 4]);
    g.lineWidth = 1.5;
    g.strokeStyle = rgba(C.hot2, 0.55 + 0.35 * k);
    g.stroke();
    g.restore();
    label(g, '?', p.x + p.w / 2, p.y + 10, {
      scale: 5,
      align: 'center',
      color: rgba(C.hot2, 0.75 + 0.25 * k),
      shadow: '#000000',
    });
    label(g, 'COMING SOON', p.x + p.w / 2, p.y + p.h - 18, { scale: 1, align: 'center', color: C.hot2 });
  }

  // One fighter card: slanted body, portrait, name and tag.
  drawCell(g, cell, c1, c2, onP2Side, activeTint) {
    const ch = this.roster[cell.i];
    if (!ch) return;
    const on = cell.i === this.slot;
    const cx = cell.x + cell.w / 2;
    g.save();
    if (on) {
      g.shadowColor = rgba(activeTint, 0.9);
      g.shadowBlur = 14 + 4 * pulse(this.frame, 0.1);
    } else {
      g.shadowColor = 'rgba(0,0,0,0.55)';
      g.shadowBlur = 8;
      g.shadowOffsetY = 3;
    }
    slantPath(g, cell.x, cell.y, cell.w, cell.h, SEL.skew);
    const bg = g.createLinearGradient(0, cell.y, 0, cell.y + cell.h);
    if (on) {
      bg.addColorStop(0, rgba(activeTint, 0.34));
      bg.addColorStop(0.55, 'rgba(18,27,36,0.96)');
      bg.addColorStop(1, 'rgba(8,12,16,0.96)');
    } else {
      bg.addColorStop(0, 'rgba(20,29,39,0.96)');
      bg.addColorStop(1, 'rgba(8,12,16,0.96)');
    }
    g.fillStyle = bg;
    g.fill();
    g.restore();

    // Portrait and the dark band behind the name.
    g.save();
    slantPath(g, cell.x, cell.y, cell.w, cell.h, SEL.skew);
    g.clip();
    const sh = g.createLinearGradient(0, cell.y, 0, cell.y + cell.h * 0.6);
    sh.addColorStop(0, 'rgba(255,255,255,0.08)');
    sh.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = sh;
    g.fillRect(cell.x, cell.y, cell.w, cell.h);
    const pal = on ? (onP2Side ? c2 : c1) : 0;
    charBust(g, ch, cx, cell.y + 18, 37, pal);
    const nb = g.createLinearGradient(0, cell.y + cell.h - 44, 0, cell.y + cell.h);
    nb.addColorStop(0, 'rgba(4,7,10,0)');
    nb.addColorStop(0.42, 'rgba(4,7,10,0.86)');
    nb.addColorStop(1, 'rgba(4,7,10,0.97)');
    g.fillStyle = nb;
    g.fillRect(cell.x, cell.y + cell.h - 44, cell.w, 44);
    g.restore();

    g.save();
    slantPath(g, cell.x, cell.y, cell.w, cell.h, SEL.skew);
    g.lineWidth = on ? 2.5 : 1;
    g.strokeStyle = on ? activeTint : 'rgba(70,84,95,0.9)';
    g.stroke();
    g.restore();

    // The card leans, so its centre moves left near the bottom. Text follows
    // that shift, which keeps long lines clear of the slanted edges.
    const tx = cx - 2;
    const nameW = cell.w - SEL.skew - 8;
    label(g, fitText(ch.name, nameW, 2), tx, cell.y + cell.h - 41, {
      scale: 2,
      align: 'center',
      color: on ? C.text : C.dim,
      shadow: '#000000',
    });
    // Tags use one line when they fit and two lines when they do not, so no
    // word is cut and no text leaves the card.
    const tags = cardTagLines(ch.tag, nameW);
    const tagColor = on ? activeTint : C.dim2;
    if (tags.length > 1) {
      label(g, tags[0], tx, cell.y + cell.h - 28, { scale: 1, align: 'center', color: tagColor });
      label(g, tags[1], tx, cell.y + cell.h - 17, { scale: 1, align: 'center', color: tagColor });
    } else if (tags[0]) {
      label(g, tags[0], tx, cell.y + cell.h - 19, { scale: 1, align: 'center', color: tagColor });
    }
  }

  // Scrollbar helpers. The roster window can be shorter than its content
  // when more series join, so the list scrolls inside it.
  scrollMax() {
    return Math.max(0, this.layout.contentH - this.layout.view.h);
  }

  setScroll(v) {
    this.scroll = Math.max(0, Math.min(this.scrollMax(), v));
  }

  // Keep the highlighted card fully inside the roster window. A card in the
  // first row of a section brings its section header in with it.
  revealSlot(i) {
    const cell = this.layout.cells[i];
    if (!cell) return;
    const v = this.layout.view;
    const m = 4;
    const top = cell.y - this.scroll;
    const sec = this.layout.sections.find((s) => s.name === cell.section);
    const firstRow = !!sec && cell.y === sec.gridTop;
    if (top < v.y + m) {
      const keep = cell.y - (v.y + m);
      this.setScroll(firstRow ? Math.min(sec.y - v.y, keep) : keep);
    } else if (top + cell.h > v.y + v.h - m) {
      this.setScroll(cell.y + cell.h - (v.y + v.h - m));
    }
  }

  scrollMetrics() {
    const v = this.layout.view;
    const t = this.layout.scrollTrack;
    const max = this.scrollMax();
    const thumbH = Math.max(30, Math.round((t.h * v.h) / Math.max(v.h, this.layout.contentH)));
    const span = t.h - thumbH;
    const thumbY = max > 0 ? Math.round(t.y + span * (this.scroll / max)) : t.y;
    return { max, thumbH, thumbY, track: t };
  }

  dragTo(thumbTop, m) {
    const t = m.track;
    const span = t.h - m.thumbH;
    if (span <= 0) return;
    const k = Math.max(0, Math.min(1, (thumbTop - t.y) / span));
    this.setScroll(k * m.max);
  }

  // Scrollbar input: drag the thumb, click the track or roll the wheel.
  updateScroll(input) {
    const p = input && input.pointer;
    if (!p) return;
    const m = this.scrollMetrics();
    const t = m.track;
    const overTrack = p.x >= t.x - 4 && p.x <= t.x + t.w + 4 && p.y >= t.y && p.y <= t.y + t.h;
    const onThumb = overTrack && p.y >= m.thumbY && p.y <= m.thumbY + m.thumbH;
    if (m.max > 0) {
      if (p.clicked && overTrack) {
        // Grab the thumb where it was clicked, or centre it on a track click.
        const grab = onThumb ? p.y - m.thumbY : Math.min(p.y - t.y, m.thumbH / 2);
        this.drag = { grab };
        if (!onThumb) this.dragTo(p.y - grab, m);
        p.clicked = false;
        p.moved = false;
      } else if (this.drag) {
        if (p.down) this.dragTo(p.y - this.drag.grab, m);
        else this.drag = null;
      }
      if (p.wheel) this.setScroll(this.scroll + p.wheel * 0.5);
    } else {
      this.drag = null;
    }
    p.wheel = 0;
  }

  // Vertical scrollbar for the roster: a track and a thumb sized to the list.
  drawScrollbar(g, tint) {
    const m = this.scrollMetrics();
    const t = m.track;
    const active = m.max > 0;
    g.save();
    rr(g, t.x, t.y, t.w, t.h, 5);
    g.fillStyle = 'rgba(8,12,16,0.8)';
    g.fill();
    g.lineWidth = 1;
    g.strokeStyle = rgba(tint, active ? 0.4 : 0.25);
    g.stroke();
    const x = t.x + 2;
    const w = t.w - 4;
    if (active) {
      g.shadowColor = rgba(tint, 0.6);
      g.shadowBlur = 6;
    }
    const grd = g.createLinearGradient(0, m.thumbY, 0, m.thumbY + m.thumbH);
    grd.addColorStop(0, active ? '#f2fbff' : C.edge2);
    grd.addColorStop(1, active ? tint : C.dim2);
    rr(g, x, m.thumbY, w, m.thumbH, 3);
    g.fillStyle = grd;
    g.fill();
    g.shadowBlur = 0;
    // Grip marks in the middle of the thumb.
    g.fillStyle = 'rgba(4,8,12,0.6)';
    const gx = x + w / 2;
    const gy = m.thumbY + m.thumbH / 2;
    for (let i = -1; i <= 1; i++) g.fillRect(Math.round(gx) - 1, Math.round(gy) + i * 3 - 0.5, 3, 1);
    g.restore();
  }

  // Detail strip under the grid: ease of use, palette name and note, style
  // line and the pack credit line.
  drawInfo(g, ch, idx, showHot, tint) {
    const b = this.layout.infoBox;
    panel(g, b.x, b.y, b.w, b.h, { fill: 'rgba(8,12,16,0.9)', border: rgba(tint, 0.5), r: 6 });
    const x = b.x + 14;
    const right = b.x + b.w - 14;
    const ease = easeOfUseOf(ch);
    if (ease) drawEaseOfUse(g, ease, x, b.y + 8, tint);
    const names = paletteNamesOf(ch);
    label(g, `COLOR / ${names[idx] || names[0]}`, right, b.y + 8, {
      scale: 1,
      align: 'right',
      color: C.text,
      shadow: '#000000',
    });
    const style = fitText(ch.style || '', b.w * 0.46, 1);
    if (style) label(g, style, x, b.y + 25, { scale: 1, color: showHot ? C.hot : C.accent2 });
    const sub = paletteSubLine(paletteInfoOf(ch, idx));
    if (sub) {
      label(g, fitText(sub, b.w * 0.5, 1), right, b.y + 25, {
        scale: 1,
        align: 'right',
        color: showHot ? C.hot : C.accent2,
        shadow: '#000000',
      });
    }
    if (ch.disclaimer) {
      label(g, fitText(ch.disclaimer, b.w - 28, 1), x, b.y + 41, { scale: 1, color: C.dim2 });
    }
  }

  // The green random fighter button under the grid.
  drawRandom(g, t) {
    const r = this.layout.randomBox;
    const on = this.randomHover;
    const k = 0.75 + 0.25 * Math.sin(t * 0.1);
    g.save();
    g.shadowColor = rgba(C.green, on ? 0.9 : 0.45 + 0.25 * k);
    g.shadowBlur = on ? 18 : 10 + 4 * k;
    slantPath(g, r.x, r.y, r.w, r.h, 10);
    const grd = g.createLinearGradient(0, r.y, 0, r.y + r.h);
    grd.addColorStop(0, on ? '#6ff2c2' : '#38d39a');
    grd.addColorStop(1, on ? '#2bbd88' : '#1b8c66');
    g.fillStyle = grd;
    g.fill();
    g.restore();
    g.save();
    slantPath(g, r.x, r.y, r.w, r.h, 10);
    g.lineWidth = on ? 2 : 1.5;
    g.strokeStyle = '#d9fff0';
    g.stroke();
    g.restore();
    chip(g, r.x + 20, r.y + 6, 'R', { scale: 1, fill: 'rgba(4,22,17,0.78)', border: '#d9fff0', color: '#eafff6' });
    label(g, 'RANDOM FIGHTER', r.x + r.w / 2 + 14, r.y + 7, { scale: 2, align: 'center', color: '#04161b' });
    this.hits.push({ kind: 'random', x: r.x, y: r.y, w: r.w, h: r.h });
  }

  // Name plates at the bottom corners.
  drawPlates(g, p1Char, p2Char, onP2Side, p2Locked) {
    const lw = 216;
    const lx = 14;
    label(g, onP2Side ? 'P1 / LOCKED' : 'P1 / CHOOSING', lx + 6, 410, { scale: 1, color: C.accent2 });
    g.save();
    slantPath(g, lx, 422, lw, 28, 10);
    const lg = g.createLinearGradient(0, 422, 0, 450);
    lg.addColorStop(0, '#7ff2fb');
    lg.addColorStop(1, C.accent2);
    g.fillStyle = lg;
    g.fill();
    g.restore();
    label(g, fitText(p1Char.name, lw - 34, 2), lx + 16, 427, { scale: 2, color: '#04161b' });
    panel(g, lx + 6, 452, lw - 6, 24, { fill: 'rgba(8,12,16,0.9)', border: rgba(C.accent2, 0.45), r: 4 });
    label(g, fitText(p1Char.tag || '', lw - 28, 1), lx + 16, 460, { scale: 1, color: C.dim });

    const rw = 216;
    const rx = W - 14 - rw;
    const role = this.mode === 'twop' ? 'P2' : this.mode === 'versus' || this.mode === 'arcade' ? 'CPU' : 'DUMMY';
    const state = p2Locked ? 'WAITING' : onP2Side ? 'CHOOSING' : 'LOCKED';
    label(g, `${role} / ${state}`, rx + rw - 6, 410, { scale: 1, align: 'right', color: C.hot });
    g.save();
    slantPath(g, rx, 422, rw, 28, 10);
    const rg2 = g.createLinearGradient(0, 422, 0, 450);
    rg2.addColorStop(0, '#ff8a6a');
    rg2.addColorStop(1, C.hot);
    g.fillStyle = rg2;
    g.fill();
    g.restore();
    label(g, fitText(p2Locked ? '---' : p2Char.name, rw - 34, 2), rx + rw - 16, 427, {
      scale: 2,
      align: 'right',
      color: '#ffffff',
    });
    panel(g, rx, 452, rw - 6, 24, { fill: 'rgba(8,12,16,0.9)', border: rgba(C.hot, 0.45), r: 4 });
    label(g, fitText(p2Locked ? '' : p2Char.tag || '', rw - 28, 1), rx + rw - 16, 460, {
      scale: 1,
      align: 'right',
      color: C.dim,
    });
  }

  // Cycle the palette of the side that is picking right now.
  cycleColor(dir) {
    const side = this.phase === 'p2' || this.phase === 'cpuPick' ? 'p2' : 'p1';
    const ch = this.roster[this.slot];
    if (!ch) return;
    const n = paletteCountOf(ch);
    if (side === 'p2') this.p2Color = mod(this.p2Color + dir, n);
    else this.p1Color = mod(this.p1Color + dir, n);
  }

  cursor(g, p, color, tag) {
    const k = 0.5 + 0.5 * Math.sin((this.frame || 0) * 0.14);
    const pad = 3;
    g.save();
    g.shadowColor = color;
    g.shadowBlur = 8 + k * 6;
    slantPath(g, p.x - pad, p.y - pad, p.w + pad * 2, p.h + pad * 2, SEL.skew);
    g.strokeStyle = color;
    g.lineWidth = 2.5;
    g.stroke();
    g.restore();
    g.save();
    slantPath(g, p.x - pad, p.y - pad, p.w + pad * 2, p.h + pad * 2, SEL.skew);
    const grd = g.createLinearGradient(0, p.y, 0, p.y + p.h);
    grd.addColorStop(0, rgba(color, 0.22));
    grd.addColorStop(1, rgba(color, 0.02));
    g.fillStyle = grd;
    g.fill();
    g.restore();
    chip(g, p.x + SEL.skew + 4, p.y + 4, tag, { scale: 1, fill: '#0b0f13', border: color, color });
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
    panel(g, px - 8, py - 8, pw + 16, ph + 16, { fill: '#0a0e12', border: rgba(C.accent, 0.7), r: 6, glow: 16, glowColor: C.accent });
    g.save();
    rr(g, px, py, pw, ph, 4);
    g.clip();
    stageArt(g, px, py, pw, ph, this.current, t);
    // Bottom fade keeps the stage label readable over bright art.
    const bf = g.createLinearGradient(0, py + ph - 70, 0, py + ph);
    bf.addColorStop(0, 'rgba(0,0,0,0)');
    bf.addColorStop(1, 'rgba(0,0,0,0.55)');
    g.fillStyle = bf;
    g.fillRect(px, py + ph - 70, pw, 70);
    g.restore();
    rr(g, px, py, pw, ph, 4);
    g.strokeStyle = C.accent;
    g.lineWidth = 2;
    g.stroke();
    cornerMarks(g, px - 5, py - 5, pw + 10, ph + 10, C.accent, 20, 2.5, 0.85);
    const meta = STAGE_META[this.current] || { sub: 'CUSTOM STAGE' };
    panel(g, px, py + ph - 54, pw, 54, { fill: 'rgba(6,9,12,0.82)', border: null, r: 0, shadow: false });
    label(g, stageName(game, this.current), px + 18, py + ph - 44, { scale: 2, color: C.text });
    label(g, meta.sub, px + 18, py + ph - 20, { scale: 1, color: C.dim });
    diamond(g, px + pw - 22, py + ph - 27, 4, C.accent, 0.9);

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
  } else if (id === 'hub') {
    vgrad(g, x, y, w, h, '#0a0524', '#5a1a72');
    for (let i = 0; i < 14; i++) {
      g.globalAlpha = 0.4 + 0.5 * Math.abs(Math.sin(t * 0.04 + i));
      g.fillStyle = i % 3 ? '#ffe6f4' : '#9fe8ff';
      g.fillRect(x + ((i * 37) % w), y + 2 + ((i * 19) % (h * 0.35)), 1, 1);
    }
    g.globalAlpha = 1;
    g.fillStyle = '#ffe8c8';
    g.beginPath();
    g.arc(x + w * 0.86, y + h * 0.2, Math.max(2, h * 0.09), 0, Math.PI * 2);
    g.fill();
    // Far skyline.
    for (let i = 0; i < 12; i++) {
      const bw = w / 12;
      const bh = h * (0.14 + ((i * 5) % 4) * 0.045);
      g.fillStyle = i % 2 ? '#1c1040' : '#2a1458';
      g.fillRect(x + i * bw, y + h * 0.72 - bh, bw + 0.5, bh + h * 0.28);
      if (i % 2) {
        g.fillStyle = i % 3 ? '#ffd25e' : '#ff7ac8';
        g.fillRect(x + i * bw + bw * 0.3, y + h * 0.72 - bh + 3, 1.5, 1.5);
      }
    }
    // Background whales.
    g.fillStyle = '#b98bff';
    g.beginPath();
    g.ellipse(x + w * 0.8, y + h * 0.45, w * 0.055, h * 0.035, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#6fd2ff';
    g.beginPath();
    g.ellipse(x + w * 0.12, y + h * 0.56, w * 0.06, h * 0.038, 0, 0, Math.PI * 2);
    g.fill();
    // Match billboard.
    const bx = x + w * 0.27;
    const by = y + h * 0.15;
    const bw2 = w * 0.46;
    const bh2 = h * 0.25;
    g.fillStyle = '#ff4fa3';
    g.fillRect(bx - 1.5, by - 1.5, bw2 + 3, bh2 + 3);
    g.fillStyle = '#160b2a';
    g.fillRect(bx, by, bw2, bh2);
    g.fillStyle = '#ffd86e';
    g.fillRect(bx + bw2 * 0.05, by + bh2 * 0.22, bw2 * 0.24, bh2 * 0.56);
    g.fillStyle = '#6fe4ff';
    g.fillRect(bx + bw2 * 0.08, by + bh2 * 0.32, bw2 * 0.18, bh2 * 0.34);
    g.fillStyle = '#ff8ad8';
    g.fillRect(bx + bw2 * 0.71, by + bh2 * 0.22, bw2 * 0.24, bh2 * 0.56);
    g.fillStyle = '#ffe9a8';
    g.fillRect(bx + bw2 * 0.43, by + bh2 * 0.35, bw2 * 0.14, bh2 * 0.3);
    g.fillStyle = '#1c1034';
    g.fillRect(bx + bw2 * 0.15, by + bh2, 2, Math.max(1, h * 0.72 - (by + bh2) + 2));
    g.fillRect(bx + bw2 * 0.82, by + bh2, 2, Math.max(1, h * 0.72 - (by + bh2) + 2));
    // Pink whale floor and tail.
    g.fillStyle = '#ff9bd2';
    g.beginPath();
    g.ellipse(x + w * 0.5, y + h * 1.04, w * 0.62, h * 0.36, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffd4ea';
    g.fillRect(x, y + h * 0.8, w, Math.max(1.5, h * 0.035));
    g.fillStyle = '#ff6aa8';
    g.beginPath();
    g.moveTo(x + w * 0.88, y + h * 0.86);
    g.lineTo(x + w * 1.0, y + h * 0.56);
    g.lineTo(x + w * 0.88, y + h * 0.66);
    g.closePath();
    g.fill();
    g.fillStyle = '#3a123e';
    g.beginPath();
    g.arc(x + w * 0.16, y + h * 0.96, Math.max(1.5, h * 0.04), 0, Math.PI * 2);
    g.fill();
    // Party balloons at the edges.
    const bcols = ['#ffd25e', '#6fe8ff', '#ff6aa8', '#6ee7a0'];
    const bxs = [0.08, 0.17, 0.82, 0.91];
    const bys = [0.3, 0.42, 0.22, 0.36];
    for (let i = 0; i < 4; i++) {
      g.fillStyle = bcols[i];
      g.beginPath();
      g.arc(x + w * bxs[i], y + h * bys[i], Math.max(1.5, h * 0.045), 0, Math.PI * 2);
      g.fill();
    }
  } else if (id === 'ponyville') {
    // Pastel sky, swirl clouds, thatched cottages and the pony fountain.
    vgrad(g, x, y, w, h, '#7fd8e4', '#ddf8f0');
    g.fillStyle = '#fff6d8';
    g.beginPath();
    g.arc(x + w * 0.14, y + h * 0.2, Math.max(2, h * 0.08), 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#f2fdfb';
    for (const c of [[0.32, 0.22, 0.08], [0.38, 0.18, 0.05], [0.8, 0.28, 0.09], [0.86, 0.24, 0.05]]) {
      g.beginPath();
      g.ellipse(x + w * c[0], y + h * c[1], w * c[2], h * c[2] * 0.7, 0, 0, Math.PI * 2);
      g.fill();
    }
    // Far hills.
    g.fillStyle = '#93d5b5';
    g.beginPath();
    g.ellipse(x + w * 0.24, y + h * 0.72, w * 0.34, h * 0.22, 0, 0, Math.PI * 2);
    g.ellipse(x + w * 0.78, y + h * 0.72, w * 0.36, h * 0.2, 0, 0, Math.PI * 2);
    g.fill();
    // Thatched cottage.
    const cottage = (hx, hw, hh) => {
      const base = y + h * 0.74;
      g.fillStyle = '#f6efdb';
      g.fillRect(hx, base - hh, hw, hh);
      g.fillStyle = '#9a5d4b';
      g.fillRect(hx, base - hh, Math.max(1, hw * 0.07), hh);
      g.fillRect(hx + hw - Math.max(1, hw * 0.07), base - hh, Math.max(1, hw * 0.07), hh);
      g.fillRect(hx, base - hh * 0.52, hw, Math.max(1, h * 0.014));
      g.fillStyle = '#d264c0';
      g.fillRect(hx + hw * 0.18, base - hh * 0.82, hw * 0.24, hh * 0.3);
      g.fillRect(hx + hw * 0.6, base - hh * 0.82, hw * 0.24, hh * 0.3);
      g.fillStyle = '#9b4a88';
      g.fillRect(hx + hw * 0.42, base - hh * 0.42, hw * 0.18, hh * 0.42);
      g.fillStyle = '#cfc976';
      g.beginPath();
      g.ellipse(hx + hw * 0.5, base - hh, hw * 0.64, hh * 0.46, 0, Math.PI, Math.PI * 2);
      g.fill();
      g.fillStyle = '#e5df8e';
      g.beginPath();
      g.ellipse(hx + hw * 0.44, base - hh - hh * 0.14, hw * 0.34, hh * 0.2, 0, Math.PI, Math.PI * 2);
      g.fill();
    };
    cottage(x + w * 0.02, w * 0.17, h * 0.36);
    cottage(x + w * 0.2, w * 0.15, h * 0.32);
    cottage(x + w * 0.63, w * 0.18, h * 0.38);
    cottage(x + w * 0.83, w * 0.15, h * 0.32);
    // Fountain and pony statue.
    const fx = x + w * 0.46;
    const fb = y + h * 0.76;
    g.fillStyle = '#b28fce';
    g.beginPath();
    g.ellipse(fx, fb, w * 0.085, h * 0.04, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#d4b6e8';
    g.beginPath();
    g.ellipse(fx, fb - h * 0.02, w * 0.064, h * 0.028, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#c9a8df';
    g.fillRect(fx - w * 0.018, fb - h * 0.21, w * 0.036, h * 0.18);
    g.fillStyle = '#c59bdb';
    g.beginPath();
    g.ellipse(fx - w * 0.005, fb - h * 0.26, w * 0.036, h * 0.065, 0, 0, Math.PI * 2);
    g.ellipse(fx + w * 0.022, fb - h * 0.33, w * 0.022, h * 0.04, 0, 0, Math.PI * 2);
    g.ellipse(fx - w * 0.042, fb - h * 0.23, w * 0.026, h * 0.032, 0, 0, Math.PI * 2);
    g.fill();
    // Grass floor, stepping stones and flowers.
    g.fillStyle = '#a5d3b4';
    g.fillRect(x, y + h * 0.72, w, h * 0.28);
    g.fillStyle = '#7ab698';
    g.fillRect(x, y + h * 0.72, w, Math.max(1, h * 0.014));
    g.fillStyle = '#c9e8d5';
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      g.ellipse(x + w * (0.1 + i * 0.2), y + h * (0.82 + (i % 2) * 0.08), w * 0.036, h * 0.016, 0, 0, Math.PI * 2);
      g.fill();
    }
    for (let i = 0; i < 8; i++) {
      g.fillStyle = ['#ffe36a', '#fffdf2', '#ff9ed8'][i % 3];
      g.fillRect(x + w * (0.06 + i * 0.12), y + h * (0.78 + (i % 3) * 0.03), 2, 2);
    }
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
    const [c1, c2] = colorsFor(game);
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

    // Central clash glow behind the VS diamond.
    const cg = g.createRadialGradient(W / 2, H / 2 - 40, 10, W / 2, H / 2 - 40, 300);
    cg.addColorStop(0, 'rgba(255,255,255,0.18)');
    cg.addColorStop(0.4, rgba(C.accent, 0.12));
    cg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = cg;
    g.fillRect(W / 2 - 300, 0, 600, H);

    charRender(g, ch1, 250 - off, H - 74, 430, t, { accent: C.accent2, floor: 106, palette: c1, anim: 'idle' });
    charRender(g, ch2, W - 250 + off, H - 74, 430, t + 20, {
      accent: C.hot,
      mirror: true,
      floor: 106,
      palette: c2,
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
    drawSeriesLogo(g, ch1.series, 300, H - 126, { h: 13, align: 'right' });
    drawSeriesLogo(g, ch2.series, W - 72, H - 126, { h: 13, align: 'right' });
    g.globalAlpha = 1;

    // VS mark, slammed in.
    if (t > 16) {
      const pop = Math.min(1, (t - 16) / 8);
      g.save();
      g.translate(W / 2, H / 2 - 50);
      g.scale(1 + (1 - pop) * 1.4, 1 + (1 - pop) * 1.4);
      g.globalAlpha = pop;
      // Slow rays behind the diamond.
      g.save();
      g.rotate(t * 0.01);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        g.strokeStyle = rgba(i % 2 ? C.hot : C.accent2, 0.35);
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(Math.cos(a) * 84, Math.sin(a) * 84);
        g.lineTo(Math.cos(a) * (150 + pop * 20), Math.sin(a) * (150 + pop * 20));
        g.stroke();
      }
      g.restore();
      // Glowing diamond plate with a beveled inner rim.
      const dg = g.createLinearGradient(0, -66, 0, 66);
      dg.addColorStop(0, 'rgba(16,22,30,0.94)');
      dg.addColorStop(1, 'rgba(4,7,10,0.92)');
      g.save();
      g.shadowColor = C.accent;
      g.shadowBlur = 26;
      g.fillStyle = dg;
      g.beginPath();
      g.moveTo(0, -66);
      g.lineTo(112, 0);
      g.lineTo(0, 66);
      g.lineTo(-112, 0);
      g.closePath();
      g.fill();
      g.restore();
      g.strokeStyle = rgba(C.accent, 0.85);
      g.lineWidth = 2.5;
      g.beginPath();
      g.moveTo(0, -66);
      g.lineTo(112, 0);
      g.lineTo(0, 66);
      g.lineTo(-112, 0);
      g.closePath();
      g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.25)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(0, -56);
      g.lineTo(96, 0);
      g.lineTo(0, 56);
      g.lineTo(-96, 0);
      g.closePath();
      g.stroke();
      g.save();
      g.shadowColor = C.accent;
      g.shadowBlur = 18;
      label(g, 'VS', 0, -44, { scale: 8, align: 'center', color: C.accent, shadow: '#000000' });
      g.restore();
      g.fillStyle = C.accent;
      g.fillRect(-78, 34, 156, 3);
      diamond(g, 0, 0, 7, C.hot, 0.95);
      diamond(g, -88, 0, 5, C.accent2, 0.9);
      diamond(g, 88, 0, 5, C.accent2, 0.9);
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
    vignette(g, 0.35);
    bottomBar(g, [['J / K', 'SKIP']]);
  }
}

// ------------------------------------------------------------------ colors

// Per-fighter palette editor, in the style of a MUGEN palette editor. The base
// sprite art becomes a grid of colour slots. Pick a slot, then set its red,
// green and blue values: every sprite, the portrait and the preview update as
// the colour changes. RESET SLOT puts one slot back to its base colour.
const GRID_COLS = 12;
const GRID_ROWS = 5;
const GRID_PAGE = GRID_COLS * GRID_ROWS;
const RGB_STEP = 8;
const CH_NAMES = ['r', 'g', 'b'];
const CH_LABELS = ['R', 'G', 'B'];
const CH_COLOURS = ['#ff6b5e', '#53e08f', '#5aa8ff'];

// Copy text to the clipboard. An old copy command is the fallback when the
// browser blocks the clipboard API, for example inside a frame.
async function copyText(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (err) {
    /* fall through to the old copy command */
  }
  try {
    const prev = document.activeElement;
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    if (prev && prev.focus) prev.focus();
    return !!ok;
  } catch (err) {
    return false;
  }
}

// A dark text box over the screen with action buttons. Keys typed in the box
// stay in the box and do not reach the game controls.
function openPaletteModal({ title, text, readonly, buttons, placeholder }) {
  const wrapEl = document.createElement('div');
  wrapEl.className = 'pal-modal';
  const box = document.createElement('div');
  box.className = 'pal-box';
  const head = document.createElement('div');
  head.className = 'pal-title';
  head.textContent = title;
  const ta = document.createElement('textarea');
  ta.className = 'pal-text';
  ta.spellcheck = false;
  ta.readOnly = !!readonly;
  ta.value = text || '';
  if (placeholder) ta.placeholder = placeholder;
  const status = document.createElement('div');
  status.className = 'pal-status';
  const row = document.createElement('div');
  row.className = 'pal-row';
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    wrapEl.remove();
  };
  const setStatus = (msg) => {
    status.textContent = msg || '';
  };
  for (const b of buttons) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `pal-btn${b.primary ? ' primary' : ''}`;
    btn.textContent = b.label;
    btn.addEventListener('click', () => b.onClick(ta, setStatus, close));
    row.append(btn);
  }
  wrapEl.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  });
  box.append(head, ta, status, row);
  wrapEl.append(box);
  document.body.append(wrapEl);
  ta.focus();
  if (readonly) ta.select();
  return {
    close,
    setStatus,
    textarea: ta,
    get closed() {
      return closed;
    },
  };
}

export class ColorScreen {
  constructor(game, side = 'p1', from = 'options') {
    this.side = side === 'p2' ? 'p2' : 'p1';
    this.from = from;
    this.frame = 0;
    this.index = 0;
    this.focus = 'grid';
    this.hits = [];
    const s = (game && game.settings) || {};
    const want = this.side === 'p2' ? s.p2Char : s.p1Char;
    this.char = (game && game.charById && game.charById(want)) || charOf(game);
    this.spr = this.char && this.char.sprites;
    this.table = paletteTableOf(this.char);
    this.spec = customSpecOf(this.char);
    this.customIndex = customIndexFor(this.char);
    this.pdown = false;
    this.holdDir = 0;
    this.holdFrames = 0;
    this.modal = null;
    this.flashText = '';
    this.flashUntil = 0;
    if (this.spec) {
      if (!this.spec.map || typeof this.spec.map !== 'object') this.spec.map = {};
      // A visit to the editor puts this side on its custom palette.
      if (this.customIndex >= 0) {
        game.settings[this.side === 'p2' ? 'p2Color' : 'p1Color'] = this.customIndex;
        game.applyColors();
      }
    }
  }

  get sideColor() {
    return this.side === 'p2' ? C.hot : C.accent2;
  }

  get page() {
    return Math.floor(this.index / GRID_PAGE);
  }

  get pages() {
    return Math.max(1, Math.ceil(this.table.length / GRID_PAGE));
  }

  get entry() {
    return this.table[this.index];
  }

  channel() {
    return CH_NAMES.indexOf(this.focus);
  }

  rgbAt(i) {
    const e = this.table[i];
    if (!e) return [0, 0, 0];
    const hex = this.spec ? slotColourHex(this.spec, e) : e.hex;
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  hexAt(i) {
    const e = this.table[i];
    if (!e) return '#000000';
    return this.spec ? slotColourHex(this.spec, e) : e.hex;
  }

  editedAt(i) {
    const e = this.table[i];
    return !!e && !!this.spec && slotIsEdited(this.spec, e);
  }

  editedCount() {
    let n = 0;
    for (const e of this.table) if (this.spec && slotIsEdited(this.spec, e)) n++;
    return n;
  }

  apply(game) {
    if (!this.spec || this.customIndex < 0) return;
    invalidatePalette(this.spr, this.customIndex);
    game.settings[this.side === 'p2' ? 'p2Color' : 'p1Color'] = this.customIndex;
    game.applyColors();
    // The browser keeps the colours for the next page load.
    saveCustomPalette(this.char);
  }

  setChannel(game, ch, value) {
    const e = this.entry;
    if (!e || !this.spec) return;
    const v = Math.max(0, Math.min(255, Math.round(Number(value) || 0)));
    const rgb = this.rgbAt(this.index);
    if (rgb[ch] === v) return;
    rgb[ch] = v;
    setCustomSlot(this.spec, e, rgb[0], rgb[1], rgb[2]);
    this.apply(game);
  }

  nudge(game, ch, dir) {
    const rgb = this.rgbAt(this.index);
    this.setChannel(game, ch, rgb[ch] + dir * RGB_STEP);
  }

  setFromBar(game, hit, x) {
    const t = Math.max(0, Math.min(1, (x - hit.bx) / Math.max(1, hit.bw)));
    this.setChannel(game, hit.ch, Math.round(t * 255));
  }

  resetSlot(game) {
    const e = this.entry;
    if (!e || !this.spec || !this.spec.map) return;
    if (Object.prototype.hasOwnProperty.call(this.spec.map, e.i)) {
      delete this.spec.map[e.i];
      this.apply(game);
    }
  }

  resetAll(game) {
    if (!this.spec) return;
    this.spec.map = {};
    this.apply(game);
  }

  flash(msg) {
    this.flashText = msg;
    this.flashUntil = this.frame + 180;
  }

  // Show the custom palette as text and copy it to the clipboard.
  openExport() {
    sfx.confirm();
    const edited = this.editedCount();
    const modal = openPaletteModal({
      title: `EXPORT PALETTE / ${this.char.name}`,
      text: paletteTextOf(this.char),
      readonly: true,
      buttons: [
        {
          label: 'COPY TEXT',
          primary: true,
          onClick: (ta, setStatus) => {
            copyText(ta.value).then((ok) =>
              setStatus(ok ? 'COPIED TO CLIPBOARD' : 'COPY FAILED / SELECT THE TEXT AND PRESS CTRL+C')
            );
          },
        },
        { label: 'CLOSE', onClick: (ta, setStatus, close) => close() },
      ],
    });
    this.modal = modal;
    modal.setStatus(edited ? 'COPY THIS TEXT TO SHARE THE PALETTE' : 'NO EDITED SLOTS YET');
    copyText(paletteTextOf(this.char)).then((ok) => {
      if (modal.closed) return;
      if (ok) modal.setStatus('COPIED TO CLIPBOARD');
      else modal.setStatus(edited ? 'PRESS COPY TEXT, OR SELECT THE TEXT AND PRESS CTRL+C' : 'NO EDITED SLOTS YET');
    });
  }

  // Paste share text and replace the custom palette with it.
  openImport(game) {
    sfx.confirm();
    const modal = openPaletteModal({
      title: `IMPORT PALETTE / ${this.char.name}`,
      text: '',
      readonly: false,
      placeholder: 'PASTE PALETTE TEXT HERE',
      buttons: [
        {
          label: 'APPLY',
          primary: true,
          onClick: (ta, setStatus, close) => {
            const res = applyPaletteText(this.char, ta.value);
            if (!res.ok) {
              sfx.back();
              setStatus(res.error || 'CANNOT READ THIS TEXT');
              return;
            }
            this.apply(game);
            sfx.confirm();
            this.flash(`IMPORTED ${res.count} COLOR${res.count === 1 ? '' : 'S'}`);
            close();
          },
        },
        { label: 'CANCEL', onClick: (ta, setStatus, close) => close() },
      ],
    });
    modal.setStatus('PASTE THE PALETTE TEXT, THEN PRESS APPLY');
    this.modal = modal;
  }

  // Move the slot cursor inside the grid. Up and down keep the column and stop
  // at the first or last row, so the cursor never lands on an empty cell.
  moveSlot(dRow, dCol) {
    const n = this.table.length;
    if (!n) return false;
    if (dCol) {
      this.index = mod(this.index + dCol, n);
      return true;
    }
    const col = this.index % GRID_COLS;
    const row = Math.floor(this.index / GRID_COLS);
    const target = row + dRow;
    if (target < 0) return false;
    if (target > Math.floor((n - 1) / GRID_COLS)) return false;
    this.index = Math.min(n - 1, target * GRID_COLS + col);
    return true;
  }

  close(game) {
    if (this.modal) {
      this.modal.close();
      this.modal = null;
    }
    sfx.back();
    game.showOptions(this.from);
  }

  update(game, input) {
    this.frame++;
    if (!input) return;
    const p = input.pointer;
    const down = !!(p && p.down);
    const clicked = !!(p && (p.clicked || (down && !this.pdown)));
    this.pdown = down;
    // The text box takes the input while it is open.
    if (this.modal && !this.modal.closed) return;

    if (backPressed(input)) {
      this.close(game);
      return;
    }
    if (!this.table.length || !this.spec) {
      if (confirmPressed(input)) this.close(game);
      return;
    }

    const ch = this.channel();

    // Up and down move through the grid, the RGB rows and the reset rows.
    if (input.pressed('up')) {
      if (this.focus === 'grid') {
        if (this.moveSlot(-1, 0)) sfx.move();
      } else if (this.focus === 'r') {
        this.focus = 'import';
        sfx.move();
      } else if (this.focus === 'g') {
        this.focus = 'r';
        sfx.move();
      } else if (this.focus === 'b') {
        this.focus = 'g';
        sfx.move();
      } else if (this.focus === 'resetSlot') {
        this.focus = 'b';
        sfx.move();
      } else if (this.focus === 'resetAll') {
        this.focus = 'resetSlot';
        sfx.move();
      } else if (this.focus === 'export') {
        this.focus = 'resetAll';
        sfx.move();
      } else {
        this.focus = 'export';
        sfx.move();
      }
    }
    if (input.pressed('down')) {
      if (this.focus === 'grid') {
        if (!this.moveSlot(1, 0)) this.focus = 'r';
        sfx.move();
      } else if (this.focus === 'r') {
        this.focus = 'g';
        sfx.move();
      } else if (this.focus === 'g') {
        this.focus = 'b';
        sfx.move();
      } else if (this.focus === 'b') {
        this.focus = 'resetSlot';
        sfx.move();
      } else if (this.focus === 'resetSlot') {
        this.focus = 'resetAll';
        sfx.move();
      } else if (this.focus === 'resetAll') {
        this.focus = 'export';
        sfx.move();
      } else if (this.focus === 'export') {
        this.focus = 'import';
        sfx.move();
      } else {
        this.focus = 'r';
        sfx.move();
      }
    }

    // Left and right move the slot cursor in the grid and set a value on an RGB
    // row. Holding the key on an RGB row repeats the change.
    const edgeL = input.pressed('left');
    const edgeR = input.pressed('right');
    const edge = edgeR && !edgeL ? 1 : edgeL && !edgeR ? -1 : 0;
    if (edge) {
      if (this.focus === 'grid') {
        this.moveSlot(0, edge);
        sfx.move();
      } else if (ch >= 0) {
        this.nudge(game, ch, edge);
        sfx.move();
      }
    }
    const heldL = input.heldDir('left');
    const heldR = input.heldDir('right');
    const held = heldL && !heldR ? -1 : heldR && !heldL ? 1 : 0;
    if (ch >= 0 && held && !edge && this.holdDir === held) {
      this.holdFrames++;
      if (this.holdFrames > 18 && this.holdFrames % 3 === 0) {
        this.nudge(game, ch, held);
        sfx.move();
      }
    } else if (held && (edge || this.holdDir !== held)) {
      this.holdDir = held;
      this.holdFrames = 0;
    } else if (!held) {
      this.holdDir = 0;
      this.holdFrames = 0;
    }

    // J opens the RGB rows from the grid, steps across the rows, and resets.
    if (confirmPressed(input)) {
      if (this.focus === 'grid') {
        this.focus = 'r';
        sfx.confirm();
      } else if (this.focus === 'r') {
        this.focus = 'g';
        sfx.confirm();
      } else if (this.focus === 'g') {
        this.focus = 'b';
        sfx.confirm();
      } else if (this.focus === 'b') {
        this.focus = 'r';
        sfx.confirm();
      } else if (this.focus === 'resetSlot') {
        sfx.confirm();
        this.resetSlot(game);
      } else if (this.focus === 'resetAll') {
        sfx.confirm();
        this.resetAll(game);
      } else if (this.focus === 'export') {
        this.openExport();
      } else if (this.focus === 'import') {
        this.openImport(game);
      }
    }

    // Mouse and touch: click or drag a bar to set it, hover or click a cell to
    // pick it, click a reset row to apply it.
    if (p && (p.moved || clicked)) {
      const hit = this.hits.find((h) => p.x >= h.x && p.x <= h.x + h.w && p.y >= h.y && p.y <= h.y + h.h);
      if (hit) {
        if (hit.kind === 'slider') {
          if (down) {
            const was = this.focus;
            this.focus = CH_NAMES[hit.ch];
            this.setFromBar(game, hit, p.x);
            if (clicked && was !== this.focus) sfx.confirm();
          }
        } else if (hit.kind === 'cell') {
          if (clicked) {
            this.index = hit.i;
            this.focus = 'grid';
            sfx.move();
          } else if (p.moved && (this.index !== hit.i || this.focus !== 'grid')) {
            this.index = hit.i;
            this.focus = 'grid';
            sfx.move();
          }
        } else if (hit.kind === 'resetSlot' || hit.kind === 'resetAll') {
          if (clicked) {
            this.focus = hit.kind;
            sfx.confirm();
            if (hit.kind === 'resetSlot') this.resetSlot(game);
            else this.resetAll(game);
          } else if (p.moved && this.focus !== hit.kind) {
            this.focus = hit.kind;
            sfx.move();
          }
        } else if (hit.kind === 'export' || hit.kind === 'import') {
          if (clicked) {
            this.focus = hit.kind;
            if (hit.kind === 'export') this.openExport();
            else this.openImport(game);
          } else if (p.moved && this.focus !== hit.kind) {
            this.focus = hit.kind;
            sfx.move();
          }
        }
      }
    }
  }

  draw(g, game) {
    const sideColor = this.sideColor;
    backdrop(g, game, sideColor);
    const t = this.frame;
    this.hits = [];
    const n = this.table.length;
    const ch = this.channel();
    const rgb = this.rgbAt(this.index);

    slantText(g, 'PALETTE EDITOR', 40, 22, { scale: 4, color: C.text, shadow: '#000000' });
    label(g, this.side === 'p2' ? 'PLAYER TWO' : 'PLAYER ONE', 42, 78, { scale: 1, color: sideColor });
    label(g, `${this.char.name} / ${n} COLOR SLOTS / MUGEN-STYLE EDITOR`, 136, 78, { scale: 1, color: C.dim });

    // Left panel: the palette grid, the RGB bars and the reset rows.
    const X = 32;
    const Y = 98;
    const PW = 552;
    const PH = 388;
    panel(g, X, Y, PW, PH, { fill: C.panel, border: rgba(sideColor, 0.55), r: 8, glow: 14, glowColor: sideColor });
    g.save();
    rr(g, X, Y, PW, PH, 8);
    g.clip();
    const hd = g.createLinearGradient(0, Y, 0, Y + 46);
    hd.addColorStop(0, rgba(sideColor, 0.2));
    hd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = hd;
    g.fillRect(X, Y, PW, 46);
    g.restore();
    g.fillStyle = sideColor;
    g.fillRect(X, Y, PW, 3);
    cornerMarks(g, X + 6, Y + 6, PW - 12, PH - 12, rgba(sideColor, 0.5), 14, 2, 0.8);

    label(g, 'COLOR SLOTS', X + 19, Y + 15, { scale: 2, color: C.text });
    if (this.pages > 1) {
      label(g, `PAGE ${this.page + 1} / ${this.pages}`, X + PW - 20, Y + 19, { scale: 1, align: 'right', color: C.dim });
    } else {
      label(g, `${this.editedCount()} OF ${n} EDITED`, X + PW - 20, Y + 19, { scale: 1, align: 'right', color: C.dim });
    }

    // The grid shows one page of slots. A corner mark flags a changed slot.
    const GX = X + 19;
    const GY = Y + 46;
    const CW = 40;
    const CH = 30;
    const GAP = 3;
    const RGAP = 4;
    const start = this.page * GRID_PAGE;
    const end = Math.min(n, start + GRID_PAGE);
    if (!n) {
      label(g, 'NO SPRITE COLOR SLOTS', X + PW / 2, Y + 150, { scale: 2, align: 'center', color: C.dim });
    }
    for (let i = start; i < end; i++) {
      const k = i - start;
      const cx = GX + (k % GRID_COLS) * (CW + GAP);
      const cy = GY + Math.floor(k / GRID_COLS) * (CH + RGAP);
      const onSlot = i === this.index;
      const gridOn = onSlot && this.focus === 'grid';
      rr(g, cx, cy, CW, CH, 3);
      g.fillStyle = this.hexAt(i);
      g.fill();
      g.lineWidth = 1;
      g.strokeStyle = 'rgba(0,0,0,0.45)';
      rr(g, cx + 0.5, cy + 0.5, CW - 1, CH - 1, 3);
      g.stroke();
      if (this.editedAt(i)) {
        g.save();
        g.beginPath();
        g.moveTo(cx + CW - 11, cy + 1);
        g.lineTo(cx + CW - 1, cy + 1);
        g.lineTo(cx + CW - 1, cy + 11);
        g.closePath();
        g.fillStyle = sideColor;
        g.fill();
        g.restore();
      }
      if (onSlot) {
        const k2 = gridOn ? 0.72 + 0.28 * Math.sin(t * 0.12) : 0.55;
        g.lineWidth = gridOn ? 2.5 : 1.5;
        g.strokeStyle = rgba(sideColor, k2);
        rr(g, cx - 2, cy - 2, CW + 4, CH + 4, 5);
        g.stroke();
      }
      this.hits.push({ kind: 'cell', i, x: cx, y: cy, w: CW, h: CH });
    }

    g.fillStyle = rgba(C.edge, 0.7);
    g.fillRect(X + 19, 316, PW - 38, 1);

    // R, G and B bars for the selected slot. Click or drag a bar to set it.
    const barX = X + 60;
    const barW = 398;
    for (let c = 0; c < 3; c++) {
      const y = 324 + c * 28;
      const on = this.focus === CH_NAMES[c];
      if (on) {
        const grd = g.createLinearGradient(X + 12, 0, X + PW - 12, 0);
        grd.addColorStop(0, rgba(sideColor, 0.24));
        grd.addColorStop(0.7, rgba(sideColor, 0.08));
        grd.addColorStop(1, rgba(sideColor, 0.16));
        g.fillStyle = grd;
        rr(g, X + 12, y - 4, PW - 24, 26, 4);
        g.fill();
        g.strokeStyle = rgba(sideColor, 0.5);
        g.lineWidth = 1;
        rr(g, X + 12.5, y - 3.5, PW - 25, 25, 4);
        g.stroke();
        g.fillStyle = sideColor;
        g.fillRect(X + 12, y - 4, 4, 26);
      }
      label(g, CH_LABELS[c], X + 26, y + 1, { scale: 2, color: on ? C.accent : CH_COLOURS[c] });
      const ty = y + 5;
      rr(g, barX, ty, barW, 14, 4);
      g.fillStyle = '#0a0e12';
      g.fill();
      g.strokeStyle = on ? rgba(sideColor, 0.7) : 'rgba(255,255,255,0.14)';
      g.lineWidth = 1;
      rr(g, barX + 0.5, ty + 0.5, barW - 1, 13, 4);
      g.stroke();
      const v = rgb[c];
      const fillW = Math.max(0, Math.min(barW, (v / 255) * barW));
      if (fillW > 0.5) {
        g.save();
        rr(g, barX, ty, barW, 14, 4);
        g.clip();
        const grd = g.createLinearGradient(barX, 0, barX + barW, 0);
        grd.addColorStop(0, rgba(CH_COLOURS[c], 0.45));
        grd.addColorStop(1, rgba(CH_COLOURS[c], 0.95));
        g.fillStyle = grd;
        g.fillRect(barX, ty, fillW, 14);
        g.restore();
      }
      const knobX = Math.max(barX, Math.min(barX + barW - 6, barX + fillW - 3));
      g.fillStyle = C.text;
      rr(g, knobX, ty - 2, 6, 18, 2);
      g.fill();
      if (on) {
        g.strokeStyle = rgba(sideColor, 0.9);
        g.lineWidth = 1.5;
        rr(g, knobX - 1, ty - 3, 8, 20, 3);
        g.stroke();
      }
      label(g, String(v), X + PW - 22, y + 1, { scale: 2, align: 'right', color: on ? C.text : C.dim });
      this.hits.push({ kind: 'slider', ch: c, bx: barX, bw: barW, x: barX - 8, y: y - 6, w: barW + 16, h: 28 });
    }

    g.fillStyle = rgba(C.edge, 0.7);
    g.fillRect(X + 19, 410, PW - 38, 1);

    // Reset rows: put the selected slot, or every slot, back to base art.
    const resetRows = [
      { kind: 'resetSlot', label: 'RESET SLOT', note: `SLOT ${String(this.index + 1).padStart(2, '0')}`, y: 418 },
      { kind: 'resetAll', label: 'RESET ALL', note: `${this.editedCount()} EDITED`, y: 448 },
    ];
    for (const b of resetRows) {
      const on = this.focus === b.kind;
      if (on) {
        const grd = g.createLinearGradient(X + 12, 0, X + PW - 12, 0);
        grd.addColorStop(0, rgba(sideColor, 0.24));
        grd.addColorStop(0.7, rgba(sideColor, 0.08));
        grd.addColorStop(1, rgba(sideColor, 0.16));
        g.fillStyle = grd;
        rr(g, X + 12, b.y, PW - 24, 28, 4);
        g.fill();
        g.strokeStyle = rgba(sideColor, 0.5);
        g.lineWidth = 1;
        rr(g, X + 12.5, b.y + 0.5, PW - 25, 27, 4);
        g.stroke();
        g.fillStyle = sideColor;
        g.fillRect(X + 12, b.y, 4, 28);
      }
      label(g, b.label, X + 26, b.y + 7, { scale: 2, color: on ? C.accent : C.text });
      label(g, b.note, X + PW - 22, b.y + 10, { scale: 1, align: 'right', color: C.dim });
      this.hits.push({ kind: b.kind, x: X + 12, y: b.y, w: PW - 24, h: 28 });
    }

    // Right panel: live preview and the slot's base and new colours.
    const RX = 600;
    const RY = 98;
    const RW = 328;
    panel(g, RX, RY, RW, PH, { fill: C.panel, border: rgba(sideColor, 0.55), r: 8, glow: 14, glowColor: sideColor });
    g.save();
    rr(g, RX, RY, RW, PH, 8);
    g.clip();
    const hd2 = g.createLinearGradient(0, RY, 0, RY + 46);
    hd2.addColorStop(0, rgba(sideColor, 0.2));
    hd2.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = hd2;
    g.fillRect(RX, RY, RW, 46);
    g.restore();
    g.fillStyle = sideColor;
    g.fillRect(RX, RY, RW, 3);
    cornerMarks(g, RX + 6, RY + 6, RW - 12, PH - 12, rgba(sideColor, 0.5), 14, 2, 0.8);
    label(g, 'LIVE PREVIEW', RX + RW / 2, RY + 15, { scale: 1, align: 'center', color: C.dim });
    const idx = this.customIndex >= 0 ? this.customIndex : 0;
    charRender(g, this.char, RX + RW / 2, 346, 236, t, { accent: sideColor, floor: 104, palette: idx, anim: 'idle' });

    const info = this.entry;
    const baseHex = info ? info.hex : '#000000';
    const curHex = info ? this.hexAt(this.index) : '#000000';
    label(g, info ? `SLOT ${this.index + 1} / ${n}` : 'NO SLOTS', RX + 16, 362, { scale: 2, color: C.text });
    if (info && this.editedAt(this.index)) {
      label(g, 'EDITED', RX + RW - 16, 366, { scale: 1, align: 'right', color: sideColor });
    } else if (info) {
      label(g, 'BASE', RX + RW - 16, 366, { scale: 1, align: 'right', color: C.dim });
    }
    label(g, 'BASE', RX + 16, 388, { scale: 1, color: C.dim });
    rr(g, RX + 16, 400, 108, 22, 4);
    g.fillStyle = baseHex;
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.3)';
    g.lineWidth = 1;
    rr(g, RX + 16.5, 400.5, 107, 21, 4);
    g.stroke();
    label(g, baseHex.toUpperCase(), RX + 134, 404, { scale: 2, color: C.dim });
    label(g, 'NEW', RX + 16, 428, { scale: 1, color: sideColor });
    rr(g, RX + 16, 440, 108, 22, 4);
    g.fillStyle = curHex;
    g.fill();
    g.strokeStyle = rgba(sideColor, 0.7);
    g.lineWidth = 1;
    rr(g, RX + 16.5, 440.5, 107, 21, 4);
    g.stroke();
    label(g, curHex.toUpperCase(), RX + 134, 444, { scale: 2, color: C.text });

    // Export and import the custom palette as text.
    const textBtns = [
      { kind: 'export', label: 'EXPORT TEXT', x: RX + 16, y: 466, w: 142, h: 18 },
      { kind: 'import', label: 'IMPORT TEXT', x: RX + 170, y: 466, w: 142, h: 18 },
    ];
    for (const b of textBtns) {
      const on = this.focus === b.kind;
      rr(g, b.x, b.y, b.w, b.h, 3);
      g.fillStyle = on ? rgba(sideColor, 0.28) : 'rgba(255,255,255,0.05)';
      g.fill();
      g.lineWidth = 1;
      g.strokeStyle = on ? rgba(sideColor, 0.85) : 'rgba(255,255,255,0.2)';
      rr(g, b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1, 3);
      g.stroke();
      label(g, b.label, b.x + b.w / 2, b.y + 5, { scale: 1, align: 'center', color: on ? C.text : C.dim });
      this.hits.push({ kind: b.kind, x: b.x, y: b.y, w: b.w, h: b.h });
    }

    let hints;
    if (!n) hints = [['K', 'BACK']];
    else if (this.focus === 'grid') hints = [['ARROWS', 'PICK SLOT'], ['J', 'EDIT RGB'], ['K', 'BACK']];
    else if (ch >= 0)
      hints = [['LEFT / RIGHT', 'SET VALUE'], ['UP / DOWN', 'NEXT ROW'], ['J', 'NEXT COLOR'], ['K', 'BACK']];
    else if (this.focus === 'export' || this.focus === 'import')
      hints = [['UP / DOWN', 'MOVE'], ['J', 'OPEN TEXT BOX'], ['K', 'BACK']];
    else hints = [['UP / DOWN', 'MOVE'], ['J', 'RESET'], ['K', 'BACK']];
    const note =
      this.flashText && this.frame < this.flashUntil
        ? this.flashText
        : this.side === 'p2'
          ? 'PLAYER TWO'
          : 'PLAYER ONE';
    bottomBar(g, hints, note);
  }
}

// ------------------------------------------------------------------ options

const OPTION_CPU = [
  ['NORMAL', 1],
  ['HARD', 2],
  ['EXPERT', 3],
];
const OPTION_TIME = [
  ['60', 60],
  ['99', 99],
  ['120', 120],
];
const OPTION_HIT_SOUNDS = [
  ['DEFAULT', ''],
  ['BOTH', 'both'],
  ['CHARACTER', 'pack'],
  ['REGULAR', 'regular'],
];

function cycleOption(list, value, dir) {
  const i = list.findIndex((x) => x[1] === value);
  const at = i < 0 ? 0 : i;
  return list[(at + dir + list.length) % list.length][1];
}

// Options are split across tabs so each page stays short. BACK is the last
// row on every page.
const OPTION_TABS = [
  { name: 'FIGHTERS', rows: ['STAGE', 'P1 FIGHTER', 'P1 COLOR', 'P2 FIGHTER', 'P2 COLOR', 'DUMMY'] },
  { name: 'MATCH', rows: ['ARCADE MATCHES', 'CPU LEVEL', 'ROUND TIME', 'KEEP MAGAZINE'] },
  { name: 'AUDIO', rows: ['SOUND', 'MUSIC', 'HIT SOUNDS'] },
  { name: 'VIDEO', rows: ['LIGHTING', 'VFX QUALITY', 'REDUCE FLASHING', 'SCREEN SHAKE'] },
  { name: 'HUD', rows: ['HITBOXES', 'FRAME DATA', 'COMBO COUNTER'] },
];

const OPTION_NOTES = {
  STAGE: 'THE STAGE FOR VERSUS AND CPU MATCHES.',
  'P1 FIGHTER': 'THE FIRST FIGHTER.',
  'P1 COLOR': 'COLOR FOR PLAYER ONE.',
  'P2 FIGHTER': 'THE SECOND FIGHTER OR THE CPU RIVAL.',
  'P2 COLOR': 'COLOR FOR PLAYER TWO.',
  DUMMY: 'HOW THE TRAINING DUMMY BEHAVES.',
  'ARCADE MATCHES': 'HOW MANY RANDOM MATCHES AN ARCADE RUN HAS.',
  'CPU LEVEL': 'HOW HARD THE CPU FIGHTS.',
  'ROUND TIME': 'SECONDS IN ONE ROUND.',
  'KEEP MAGAZINE': 'REFILL AMMO EVERY ROUND OR KEEP THE MAGAZINE.',
  SOUND: 'ALL SOUND EFFECTS.',
  MUSIC: 'STAGE AND MENU MUSIC.',
  'HIT SOUNDS': 'THE SOUND SET FOR HITS.',
  LIGHTING: 'STAGE LIGHT QUALITY.',
  'VFX QUALITY': 'DETAIL LEVEL FOR TRAILS AND LIVE BEAMS.',
  'REDUCE FLASHING': 'DIMMER FLASHES FOR SCREEN COMFORT.',
  'SCREEN SHAKE': 'CAMERA SHAKE ON HITS AND SUPERS.',
  HITBOXES: 'SHOW HITBOXES IN TRAINING AND PRACTICE.',
  'FRAME DATA': 'SHOW THE FRAME DATA PANEL IN A FIGHT.',
  'COMBO COUNTER': 'SHOW THE COMBO COUNTER.',
  BACK: 'RETURN TO THE PREVIOUS MENU.',
};

export class OptionsScreen {
  constructor(game, from = 'menu') {
    this.from = from;
    this.tab = 0;
    this.index = 0;
    this.frame = 0;
    this.hits = [];
    if (game && !game.settings) game.settings = {};
  }

  get rows() {
    const tab = OPTION_TABS[this.tab] || OPTION_TABS[0];
    return [...tab.rows, 'BACK'];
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
      case 'P1 COLOR': {
        const names = paletteNamesOf(game.charById(s.p1Char) || charOf(game));
        return names[(((s.p1Color | 0) % names.length) + names.length) % names.length];
      }
      case 'P2 COLOR': {
        const names = paletteNamesOf(game.charById(s.p2Char) || charOf(game));
        return names[(((s.p2Color | 0) % names.length) + names.length) % names.length];
      }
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
      case 'MUSIC':
        return s.music === false ? 'OFF' : 'ON';
      case 'HIT SOUNDS': {
        const row = OPTION_HIT_SOUNDS.find((x) => x[1] === (s.hitSounds || ''));
        return row ? row[0] : 'DEFAULT';
      }
      case 'ARCADE MATCHES': {
        const n = game.arcadePickCount ? game.arcadePickCount() : Math.max(1, Math.min(20, Math.round(Number(s.arcadeMatches) || 5)));
        return `${n} MATCH${n === 1 ? '' : 'ES'}`;
      }
      case 'CPU LEVEL': {
        const row = OPTION_CPU.find((x) => x[1] === (s.cpuLevel || 1));
        return row ? row[0] : 'NORMAL';
      }
      case 'ROUND TIME':
        return String(Number(s.roundTime) || 99);
      case 'COMBO COUNTER':
        return s.combo === false ? 'OFF' : 'ON';
      case 'LIGHTING':
        return LIGHT_LABELS[s.lighting || 'high'] || 'HIGH';
      case 'VFX QUALITY':
        return String(s.vfxQuality || 'high').toUpperCase();
      case 'REDUCE FLASHING':
        return s.reduceFlash ? 'ON' : 'OFF';
      case 'KEEP MAGAZINE':
        return s.ammoPersist ? 'BETWEEN ROUNDS' : 'REFILL EACH ROUND';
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
      case 'P1 COLOR': {
        const n = paletteCountOf(game.charById(s.p1Char) || charOf(game));
        s.p1Color = ((((s.p1Color | 0) + dir) % n) + n) % n;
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
      case 'P2 COLOR': {
        const n = paletteCountOf(game.charById(s.p2Char) || charOf(game));
        s.p2Color = ((((s.p2Color | 0) + dir) % n) + n) % n;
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
      case 'MUSIC':
        s.music = s.music === false ? true : false;
        game.applySettings();
        break;
      case 'HIT SOUNDS':
        s.hitSounds = cycleOption(OPTION_HIT_SOUNDS, s.hitSounds || '', dir);
        game.applySettings();
        break;
      case 'ARCADE MATCHES': {
        const cur = game.arcadePickCount ? game.arcadePickCount() : Math.max(1, Math.min(20, Math.round(Number(s.arcadeMatches) || 5)));
        s.arcadeMatches = ((cur - 1 + dir + 20) % 20) + 1;
        break;
      }
      case 'CPU LEVEL':
        s.cpuLevel = cycleOption(OPTION_CPU, s.cpuLevel || 1, dir);
        game.applySettings();
        break;
      case 'ROUND TIME':
        s.roundTime = cycleOption(OPTION_TIME, Number(s.roundTime) || 99, dir);
        game.applySettings();
        break;
      case 'COMBO COUNTER':
        s.combo = s.combo === false ? true : false;
        break;
      case 'LIGHTING': {
        const i = Math.max(0, LIGHT_LEVELS.indexOf(s.lighting || 'high'));
        s.lighting = LIGHT_LEVELS[(i + dir + LIGHT_LEVELS.length) % LIGHT_LEVELS.length];
        game.applySettings();
        break;
      }
      case 'VFX QUALITY': {
        const list = ['high', 'medium', 'low'];
        const i = Math.max(0, list.indexOf(s.vfxQuality || 'high'));
        s.vfxQuality = list[(i + dir + list.length) % list.length];
        break;
      }
      case 'REDUCE FLASHING':
        s.reduceFlash = !s.reduceFlash;
        game.applySettings();
        break;
      case 'KEEP MAGAZINE':
        s.ammoPersist = !s.ammoPersist;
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
    const n = OPTION_TABS.length;
    // Q / E switch tabs. The row cursor goes back to the top of the page.
    const goTab = (to) => {
      const next = ((to % n) + n) % n;
      if (next === this.tab) return;
      this.tab = next;
      this.index = 0;
      sfx.move();
    };
    if (input.pressed('palPrev')) goTab(this.tab - 1);
    if (input.pressed('palNext')) goTab(this.tab + 1);

    const rows = this.rows;
    if (this.index >= rows.length) this.index = rows.length - 1;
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
      const row = rows[i];
      if (row === 'BACK') {
        sfx.back();
        this.close(game);
      } else if (row === 'P1 COLOR' || row === 'P2 COLOR') {
        // J opens the custom palette editor for that side. Left and right
        // still cycle the ready-made palettes.
        const side = row === 'P2 COLOR' ? 'p2' : 'p1';
        const ch = game.charById(side === 'p2' ? game.settings.p2Char : game.settings.p1Char) || charOf(game);
        if (customSpecOf(ch)) {
          sfx.confirm();
          game.showColorEditor(side, this.from);
        } else {
          sfx.confirm();
          this.change(game, row, 1);
        }
      } else {
        sfx.confirm();
        this.change(game, rows[i], 1);
      }
    };

    // Mouse and touch: a click on a tab opens it, a click on a row picks it.
    const p = input.pointer;
    if (p && (p.moved || p.clicked)) {
      const hit = (this.hits || []).find(
        (h) => p.x >= h.x && p.x <= h.x + h.w && p.y >= h.y && p.y <= h.y + h.h
      );
      if (hit) {
        if (hit.kind === 'tab') {
          if (hit.i !== this.tab) {
            this.tab = hit.i;
            this.index = 0;
            if (p.moved) sfx.move();
          }
          if (p.clicked) p.clicked = false;
        } else if (hit.kind === 'row') {
          if (this.index !== hit.i) {
            this.index = hit.i;
            if (p.moved) sfx.move();
          }
          if (p.clicked) {
            p.clicked = false;
            pick(hit.i);
            return;
          }
        }
      }
    }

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

    // Tabs, in the same style as the Move List and About screens.
    const ty = 104;
    const th = 26;
    let tx = 36;
    OPTION_TABS.forEach((tabDef, i) => {
      const name = tabDef.name;
      const tw = textWidth(name, 1) + 34;
      const on = i === this.tab;
      g.save();
      if (on) {
        g.shadowColor = rgba(C.accent, 0.8);
        g.shadowBlur = 12;
        const tg = g.createLinearGradient(0, ty, 0, ty + th);
        tg.addColorStop(0, '#ffe89a');
        tg.addColorStop(1, C.accent);
        g.fillStyle = tg;
      } else {
        g.fillStyle = 'rgba(14,19,25,0.94)';
      }
      slantBar(g, tx, ty, tw, th, 8);
      g.fill();
      g.shadowBlur = 0;
      g.lineWidth = 1;
      g.strokeStyle = on ? C.accent : C.edge;
      slantBar(g, tx, ty, tw, th, 8);
      g.stroke();
      g.restore();
      label(g, name, tx + tw / 2 + 3, ty + 10, { scale: 1, align: 'center', color: on ? '#0b0f13' : C.dim });
      this.hits.push({ x: tx, y: ty, w: tw + 8, h: th, i, kind: 'tab' });
      tx += tw + 12;
    });

    panel(g, 36, 140, 888, 348, { fill: 'rgba(8,11,15,0.94)', border: rgba(C.accent, 0.5), r: 8 });
    g.save();
    rr(g, 36, 140, 888, 348, 8);
    g.clip();
    const hd = g.createLinearGradient(0, 140, 0, 240);
    hd.addColorStop(0, rgba(C.accent, 0.14));
    hd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = hd;
    g.fillRect(36, 140, 888, 100);
    g.restore();
    g.fillStyle = C.accent;
    g.fillRect(36, 140, 888, 3);
    cornerMarks(g, 42, 146, 876, 336, rgba(C.accent, 0.4), 14, 2, 0.7);

    const rows = this.rows;
    if (this.index >= rows.length) this.index = rows.length - 1;
    const rowH = 40;
    const rowX = 48;
    const rowW = 864;
    const valRight = 884;
    rows.forEach((row, i) => {
      const y = 178 + i * rowH;
      const on = i === this.index;
      if (on) {
        const grd = g.createLinearGradient(rowX, 0, rowX + rowW, 0);
        grd.addColorStop(0, rgba(C.accent, 0.24));
        grd.addColorStop(0.7, rgba(C.accent, 0.08));
        grd.addColorStop(1, rgba(C.accent, 0.16));
        g.fillStyle = grd;
        rr(g, rowX, y - 9, rowW, rowH - 4, 5);
        g.fill();
        g.strokeStyle = rgba(C.accent, 0.5);
        g.lineWidth = 1;
        rr(g, rowX + 0.5, y - 8.5, rowW - 1, rowH - 5, 5);
        g.stroke();
        g.fillStyle = C.accent;
        g.fillRect(rowX, y - 9, 4, rowH - 4);
      }
      label(g, row, rowX + 22, y, { scale: 2, color: on ? C.accent : C.text });
      if (row !== 'BACK') {
        const val = this.value(game, row);
        label(g, val, valRight, y, { scale: 2, align: 'right', color: on ? C.text : C.dim });
        if (on) {
          const k = 0.65 + 0.35 * Math.sin(t * 0.12);
          const arrowX = valRight - textWidth(val, 2) - 16;
          label(g, '<', arrowX, y, { scale: 2, align: 'right', color: rgba(C.accent, k) });
          label(g, '>', valRight + 18, y, { scale: 2, color: rgba(C.accent, k) });
        }
      } else if (on) {
        label(g, 'K', valRight, y, { scale: 2, align: 'right', color: C.dim });
      }
      if (i < rows.length - 1) {
        g.fillStyle = rgba(C.edge, 0.7);
        g.fillRect(rowX + 22, y + 18, rowW - 44, 1);
      }
      this.hits.push({ x: rowX, y: y - 9, w: rowW, h: rowH - 4, i, kind: 'row' });
    });

    // One-line note for the selected row, under a divider.
    const row = rows[this.index];
    g.fillStyle = rgba(C.edge, 0.85);
    g.fillRect(56, 448, 848, 1);
    hFadeLine(g, 56, 449, 848, C.accent, 0.3);
    const colorRow = row === 'P1 COLOR' || row === 'P2 COLOR';
    let note = OPTION_NOTES[row] || '';
    let sideNote = '';
    if (colorRow) {
      const s = game.settings || {};
      const sideChar = game.charById(row === 'P1 COLOR' ? s.p1Char : s.p2Char) || charOf(game);
      const sidePal = row === 'P1 COLOR' ? s.p1Color : s.p2Color;
      sideNote = paletteSubLine(paletteInfoOf(sideChar, sidePal)) || 'J OPENS THE PALETTE EDITOR';
    }
    label(g, note, 60, 460, { scale: 1, color: C.dim });
    if (sideNote) label(g, sideNote, 900, 460, { scale: 1, align: 'right', color: C.accent2 });
    bottomBar(
      g,
      [['Q / E', 'TAB'], ['ARROWS', 'CHANGE'], ['J', colorRow ? 'EDIT SLOTS' : 'APPLY'], ['K', 'BACK']],
      `${this.tab + 1} / ${OPTION_TABS.length}`
    );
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
    panel(g, 300, y0, 360, h, { fill: C.panel, border: rgba(C.accent2, 0.55), r: 10, glow: 16, glowColor: C.accent2 });
    g.save();
    rr(g, 300, y0, 360, h, 10);
    g.clip();
    const phd = g.createLinearGradient(0, y0, 0, y0 + 110);
    phd.addColorStop(0, rgba(C.accent2, 0.22));
    phd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = phd;
    g.fillRect(300, y0, 360, 110);
    g.restore();
    g.fillStyle = C.accent;
    g.fillRect(300, y0, 360, 4);
    cornerMarks(g, 306, y0 + 6, 348, h - 12, rgba(C.accent2, 0.5), 12, 2, 0.75);
    slantText(g, 'PAUSED', W / 2, y0 + 22, { scale: 4, align: 'center', color: C.text });
    const mode = ((game && game.matchMode) || 'versus').toUpperCase();
    label(g, `COMBO LAB  /  ${mode}`, W / 2, y0 + 60, { scale: 1, align: 'center', color: C.dim });
    hFadeLine(g, 330, y0 + 78, 300, C.accent, 0.45);

    rows.forEach((row, i) => {
      const y = y0 + 96 + i * 44;
      const on = i === this.index;
      if (on) {
        const rg = g.createLinearGradient(330, 0, 630, 0);
        rg.addColorStop(0, 'rgba(255,210,94,0.24)');
        rg.addColorStop(0.5, 'rgba(255,210,94,0.08)');
        rg.addColorStop(1, 'rgba(255,210,94,0.2)');
        panel(g, 330, y - 8, 300, 34, { fill: rg, border: C.accent, r: 4, lineWidth: 1, shadow: false });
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

const ML_TABS = ['MECHANICS', 'NORMALS', 'SPECIALS', 'SUPERS', 'SYSTEM'];
const ML_NORMALS = ['5L', '5M', '5H', '2L', '2M', '2H', 'jL', 'jM', 'jH', 'jS'];
const ML_BOX = { x: 52, y: 154, w: 856, right: 908, bottom: 480 };

// Tabs for one pack: a pack with parkour moves gets a PARKOUR tab and a pack
// with flow data gets a FLOW tab. Packs without that data keep the base five.
function mlTabs(ch) {
  const moves = (ch && ch.moves) || {};
  const parkour = Object.keys(moves).some((id) => moves[id] && (moves[id].parkour || /^PK_/.test(id)));
  const tabs = ['MECHANICS', 'NORMALS', 'SPECIALS'];
  if (parkour) tabs.push('PARKOUR');
  tabs.push('SUPERS', 'SYSTEM');
  if (ch && ch.flow) tabs.push('FLOW');
  return tabs;
}

// Advantage from the pack numbers: stun left when the first active frame
// connects minus the frames the attacker still has to recover.
function moveAdv(m) {
  if (!m || !(m.hitstun > 0)) return null;
  const tail = (m.active || 0) + (m.recovery || 0);
  const hit = Math.round((m.hitstun || 0) + (TUNE.hitstunBonus || 0) - tail);
  const blk = m.blockstun > 0 ? Math.round((m.blockstun || 0) - tail) : null;
  return { hit, blk };
}

// Cancel routes for a move row: flow follow-ups and variants first, then the
// normal chain, gatling, special, super and jump flags from the pack.
function moveCancels(ch, m) {
  const parts = [];
  const id = m.id;
  const flow = ch && ch.flow;
  if (m.flowOnly) {
    // A flow variant is its own attack; name only its cancel flags below.
  } else if (flow) {
    const follow = flow.follow && flow.follow[id];
    if (Array.isArray(follow) && follow.length) parts.push(`FLOW ${follow.join(' ')}`);
    const vars = [];
    for (const [btn, v] of Object.entries(flow.variants || {})) {
      if (v && v.from === id) vars.push(`${btn}>${String(v.id).replace(/^.*@/, '').toUpperCase()}`);
    }
    if (vars.length) parts.push(`FLOW ${vars.join(' ')}`);
  }
  if (Array.isArray(m.chain) && m.chain.length) parts.push(`CHAIN ${m.chain.join(' ')}`);
  if (Array.isArray(m.gatling) && m.gatling.length) parts.push(`GAT ${m.gatling.join(' ')}`);
  if (m.specialCancel) parts.push('SPECIAL');
  if (m.superCancel) parts.push('SUPER');
  if (m.jumpCancel) parts.push('JUMP');
  return parts.join(' · ');
}

// Extra table line for packs with flow or parkour data: advantage and
// cancels. Packs without that data keep the old two-line rows.
function moveMeta(ch, m) {
  if (!ch || (!ch.flow && !ch.parkour)) return '';
  if (m.id === 'BURST' || m.id === 'VANISH' || m.id === 'DRIVE_IMPACT') return '';
  const bits = [];
  const adv = moveAdv(m);
  if (adv) bits.push(`ADV ${adv.hit >= 0 ? '+' : ''}${adv.hit}${adv.blk === null ? '' : ` / ${adv.blk >= 0 ? '+' : ''}${adv.blk}`}`);
  const can = moveCancels(ch, m);
  if (can) bits.push(can);
  return bits.join('  ·  ');
}

// Short rule lines for the SYSTEM tab: states, statuses, parkour limits and
// flow rules, read straight from the pack.
function packRuleLines(ch) {
  const out = [];
  const states = Array.isArray(ch && ch.states) ? ch.states : [];
  for (const st of states) {
    const tr = st.trigger || {};
    const act = st.activation || {};
    const mods = st.mods || {};
    const bits = [];
    if (tr.healthPct !== undefined) bits.push(`AT ${Math.round(tr.healthPct * 100)}% HP OR LESS`);
    if (Array.isArray(tr.when) && tr.when.length) bits.push(`ON ${tr.when.map((w) => String(w).replace(/([A-Z])/g, ' $1').toUpperCase()).join(' / ')}`);
    if (tr.freeze) bits.push(`${tr.freeze}F FREEZE`);
    if (act.meter) bits.push(`+${act.meter} METER`);
    if (mods.damageMul) bits.push(`DMG x${mods.damageMul}`);
    if (mods.meterGainMul) bits.push(`METER x${mods.meterGainMul}`);
    if (mods.parkourCooldownMul) bits.push(`LANDING CD x${mods.parkourCooldownMul}`);
    if (mods.flowBonus) bits.push(`FLOW +${mods.flowBonus}F`);
    for (const [k, v] of Object.entries(mods.statusCap || {})) bits.push(`${String(k).toUpperCase()} CAP ${v}`);
    for (const [k, v] of Object.entries(mods.statusTickMul || {})) bits.push(`${String(k).toUpperCase()} TICK x${v}`);
    for (const [k, v] of Object.entries(st.replaceMoves || {})) bits.push(`${k} -> ${v}`);
    bits.push(st.oncePerRound ? 'ONCE PER ROUND' : st.duration === 'round' ? 'LASTS THE ROUND' : '');
    out.push([`STATE: ${st.name || st.id}`, bits.filter(Boolean).join(' · ')]);
  }
  for (const st of Array.isArray(ch && ch.statuses) ? ch.statuses : []) {
    const bits = [];
    if (st.kind) bits.push(String(st.kind).toUpperCase());
    if (st.max) bits.push(`MAX ${st.max} STACKS`);
    if (st.dmg) bits.push(`${st.dmg} DMG EVERY ${st.every || 20}F`);
    if (st.duration) bits.push(`${st.duration}F TIMER`);
    if (st.minHealth !== undefined) bits.push(`STOPS AT ${st.minHealth} HP`);
    if (st.onFull) bits.push(`FULL: ${String(st.onFull.effect || '').toUpperCase()}`);
    out.push([`STATUS: ${st.name || st.id}`, bits.join(' · ')]);
  }
  if (ch && ch.parkour) {
    const pk = ch.parkour;
    out.push(['PARKOUR LIMITS', `AIR BUDGET ${pk.airBudget} · ${pk.comboLimit} PER COMBO · +${pk.comboScaleStep} SCALE EACH · ${pk.landingCooldown}F LANDING COOLDOWN · TAP <=${pk.tapMax}F · HOLD >${pk.holdMin}F = METER`]);
  }
  if (ch && ch.flow) {
    const fl = ch.flow;
    const vars = Object.entries(fl.variants || {}).map(([k, v]) => `${k} AFTER ${v.from}`).join(', ');
    out.push(['FLOW', `${fl.window || 12}F WINDOW · FOLLOW LISTED INTO PARKOUR AND AIR SPECIALS${vars ? ` · VARIANTS: ${vars}` : ''}`]);
  }
  return out;
}

const CANCEL_NOTES = [
  ['CHAIN', 'A normal cancels into a stronger one.'],
  ['SPECIAL', 'SPECIAL after a normal.'],
  ['SPECIAL LINK', 'A special cancels into a special.'],
  ['GUARD CANCEL', 'SPECIAL while blocking. Costs a bar.'],
  ['COUNTER', 'Hit the foe during their startup.'],
  ['JUMP / AIR JUMP', 'UP after a ground or air hit.'],
  ['DRIVE RUSH', 'DRIVE after a hit. Back + DRIVE vanishes.'],
  ['DRIVE IMPACT', 'DOWN + DRIVE. Armored lunge. 2 bars.'],
  ['DRIVE REVERSAL', 'DRIVE while blocking. 2 bars.'],
  ['SUPER', 'SUPER + strength ends a string.'],
];

// Wrap smooth text to a pixel width at a given font scale.
function wrapText(text, maxW, scale = 1) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (line && textWidth(next, scale) > maxW) {
      lines.push(line);
      line = w;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

// Portrait card: the same bust the HUD uses, in a clipped frame with a glow.
function portraitCard(g, ch, x, y, w, h, palette = 0, color = C.accent2) {
  panel(g, x, y, w, h, { fill: '#0d1319', border: rgba(color, 0.7), r: 6, glow: 10, glowColor: color, lineWidth: 2 });
  g.save();
  rr(g, x + 2, y + 2, w - 4, h - 4, 5);
  g.clip();
  vgrad(g, x, y, w, h, rgba(color, 0.26), 'rgba(0,0,0,0)');
  g.globalAlpha = 0.1;
  g.fillStyle = color;
  for (let i = -h; i < w; i += 20) {
    g.beginPath();
    g.moveTo(x + i, y + h);
    g.lineTo(x + i + 9, y + h);
    g.lineTo(x + i + 9 + h, y);
    g.lineTo(x + i + h, y);
    g.closePath();
    g.fill();
  }
  g.globalAlpha = 1;
  // Floor fade behind the bust.
  const fl = g.createLinearGradient(0, y + h * 0.55, 0, y + h);
  fl.addColorStop(0, 'rgba(0,0,0,0)');
  fl.addColorStop(1, 'rgba(0,0,0,0.45)');
  g.fillStyle = fl;
  g.fillRect(x, y, w, h);
  if (!charBust(g, ch, x + w / 2, y + h * 0.52, w * 1.15, palette)) {
    const initial = String((ch && ch.name) || '?').slice(0, 1);
    label(g, initial, x + w / 2, y + h / 2 - 14, { scale: 4, align: 'center', color });
  }
  g.restore();
  cornerMarks(g, x + 4, y + 4, w - 8, h - 8, rgba(color, 0.75), 10, 1.5, 0.9);
}

// Split the moveset into the tabs. Rekka follow-ups belong to their first
// special, which the mechanics tab describes. Rows come from the pack's own
// move list, so pack-specific moves appear and inherited base placeholders,
// stance variants and helper moves do not.
function moveGroups(ch) {
  const moves = (ch && ch.moves) || {};
  const normals = [];
  const specials = [];
  const supers = [];
  const system = [];
  const parkour = [];
  const readout = moveReadout(ch);
  const listed = new Set(readout);
  // Later stages of a special (236S2, 214S2, 236S3L...) belong to the first
  // one. A stage-1 move with a number in its id (214S1) stays in the list
  // when the pack has no unnumbered base for it.
  const staged = new Set();
  for (const id of readout) {
    const m = { ...moves[id], id };
    const cmd = String(m.cmd || '').toUpperCase();
    if (ML_NORMALS.includes(id)) normals.push(m);
    else if (m.parkour || /^PK_/.test(id)) parkour.push(m);
    else if (id === 'BURST' || id === 'VANISH' || id === 'DRIVE_IMPACT') system.push(m);
    else if (m.level || /^SP\d/.test(id) || cmd.startsWith('SUPER')) supers.push(m);
    else if (cmd.includes('SPECIAL') || /^\d+S/.test(cmd)) {
      const fam = id.match(/^(\d+S)(\d.*)$/);
      if (fam) {
        if (listed.has(fam[1]) || staged.has(fam[1])) continue;
        staged.add(fam[1]);
      }
      specials.push(m);
    }
  }
  const rank = (m) => m.level || Number(String(m.id).replace(/^SP/, '')) || 1;
  supers.sort((a, b) => rank(a) - rank(b));
  const sysOrder = { DRIVE_IMPACT: 0, BURST: 1, VANISH: 2 };
  system.sort((a, b) => (sysOrder[a.id] ?? 9) - (sysOrder[b.id] ?? 9));
  // Flow variants (2M after PK_SLIDE and friends) belong under the parkour
  // moves, named by the button and the parkour action that opens them.
  const flow = ch && ch.flow;
  if (flow && flow.variants) {
    for (const [btn, v] of Object.entries(flow.variants)) {
      const vm = v && moves[v.id];
      if (!vm) continue;
      parkour.push({ ...vm, id: v.id, cmd: `${btn} AFTER ${v.from}`, flowOnly: true });
    }
  }
  return { normals, specials, supers, system, parkour };
}

function statText(m) {
  const dmg = m && m.dmg > 0 ? String(m.dmg) : '-';
  const startup = m && m.startup !== undefined ? `${m.startup}F` : '-';
  return `${dmg} / ${startup}`;
}

// Cut a table cell at its column edge instead of letting it run into the
// next column.
function fitCell(str, maxW, scale) {
  let s = String(str).toUpperCase();
  while (s.length > 1 && textWidth(s, scale, 1) > maxW) s = s.slice(0, -1);
  return s;
}

function characterMechanics(ch) {
  if (ch && Array.isArray(ch.mechanics) && ch.mechanics.length) return ch.mechanics;
  if (ch && ch.signature) return [{ name: 'SIGNATURE', text: ch.signature }];
  return [{ name: 'NO NOTES', text: 'THIS FIGHTER HAS NO MECHANIC NOTES YET.' }];
}

// One table of moves: name, input, damage and startup, wrapped description.
function drawMoveTable(g, rows, y, opt = {}) {
  const { x, w, right, bottom } = ML_BOX;
  const inputX = x + 214;
  const statX = x + 486;
  const descX = x + 494;
  const descW = right - descX;
  label(g, 'NAME', x, y + 2, { scale: 1, color: C.dim2 });
  label(g, 'INPUT', inputX, y + 2, { scale: 1, color: C.dim2 });
  label(g, 'DMG / START', statX, y + 2, { scale: 1, align: 'right', color: C.dim2 });
  label(g, 'DESCRIPTION', descX, y + 2, { scale: 1, color: C.dim2 });
  g.fillStyle = rgba(C.edge, 0.85);
  g.fillRect(x, y + 14, w, 1);
  hFadeLine(g, x, y + 15, w, C.accent2, 0.45);
  let cy = y + 22;
  for (let ri = 0; ri < rows.length; ri++) {
    const m = rows[ri];
    const meta = opt.pack ? moveMeta(opt.pack, m) : '';
    const metaLines = meta ? wrapText(meta, descW, 1) : [];
    const lines = metaLines.concat(wrapText(m.note || '', descW, 1));
    const two = lines.length > 1 || opt.bars;
    const h = Math.max(two ? 32 : 30, lines.length * 11 + 14);
    if (cy + h > bottom) break;
    // Zebra rows separate each entry at a glance.
    if (ri % 2 === 1) {
      g.fillStyle = 'rgba(255,255,255,0.035)';
      rr(g, x - 8, cy - 4, w + 16, h - 2, 4);
      g.fill();
    }
    label(g, fitCell(String(m.name || m.id || ''), inputX - x - 10, 2), x, cy, { scale: 2, color: opt.color || C.text });
    label(g, fitCell(String(m.cmd || '-'), statX - inputX - 10, 1), inputX, cy + 4, { scale: 1, color: C.accent2 });
    if (opt.bars) {
      const lv = m.level || Number(String(m.id).replace(/^SP/, '')) || 1;
      label(g, `${lv} BAR${lv > 1 ? 'S' : ''}`, inputX, cy + 15, { scale: 1, color: C.accent });
    }
    label(g, statText(m), statX, cy + 4, { scale: 1, align: 'right', color: C.dim });
    let ly = cy + 4;
    let mi = 0;
    for (const line of lines) {
      label(g, line, descX, ly, { scale: 1, color: mi < metaLines.length ? C.accent2 : C.text });
      ly += 11;
      mi++;
    }
    g.fillStyle = rgba(C.edge, 0.35);
    g.fillRect(x, cy + h - 3, w, 1);
    cy += h;
  }
  return cy;
}

export class MoveListScene {
  constructor(game) {
    this.frame = 0;
    this.index = 0;
    this.hits = [];
    this.back = game.matchMode ? 'pause' : 'options';
  }

  update(game, input) {
    this.frame++;
    if (!input) return;
    const n = mlTabs(charOf(game) || FALLBACK_CHAR).length;
    if (input.pressed('left')) {
      this.index = (this.index + n - 1) % n;
      sfx.move();
    }
    if (input.pressed('right')) {
      this.index = (this.index + 1) % n;
      sfx.move();
    }
    const pick = (i) => {
      if (this.index !== i) sfx.move();
      this.index = i;
    };
    if (pointerPick(this, input, pick)) return;
    if (backPressed(input) || confirmPressed(input)) {
      sfx.back();
      game.closeMoveList(this.back);
    }
  }

  draw(g, game) {
    backdrop(g, game, C.accent2);
    const ch = charOf(game) || FALLBACK_CHAR;
    const pal = game.p1 && game.p1.char && game.p1.char.id === ch.id ? game.p1.palette || 0 : 0;
    const glow = (ch.theme && ch.theme.glow) || C.accent2;
    const tab = this.index;
    this.hits = [];

    // Header: portrait card, title, name and tag, style on the right.
    portraitCard(g, ch, 36, 12, 84, 84, pal, C.accent2);
    slantText(g, 'MOVE LIST', 140, 14, { scale: 4, color: C.text, shadow: '#000000' });
    label(g, ch.name || 'FIGHTER', 140, 58, { scale: 2, color: C.accent });
    const nameW = textWidth(String(ch.name || ''), 2);
    if (ch.tag) label(g, ch.tag, 140 + nameW + 14, 62, { scale: 1, color: C.dim });
    if (ch.style) label(g, ch.style, ML_BOX.right, 22, { scale: 2, align: 'right', color: C.accent2 });

    // Tabs.
    const ty = 104;
    const th = 26;
    let tx = 36;
    const tabs = mlTabs(ch);
    tabs.forEach((name, i) => {
      const tw = textWidth(name, 1) + 34;
      const on = i === tab;
      g.save();
      if (on) {
        g.shadowColor = rgba(C.accent, 0.8);
        g.shadowBlur = 12;
        const tg = g.createLinearGradient(0, ty, 0, ty + th);
        tg.addColorStop(0, '#ffe89a');
        tg.addColorStop(1, C.accent);
        g.fillStyle = tg;
      } else {
        g.fillStyle = 'rgba(14,19,25,0.94)';
      }
      slantBar(g, tx, ty, tw, th, 8);
      g.fill();
      g.shadowBlur = 0;
      g.lineWidth = 1;
      g.strokeStyle = on ? C.accent : C.edge;
      slantBar(g, tx, ty, tw, th, 8);
      g.stroke();
      g.restore();
      label(g, name, tx + tw / 2 + 3, ty + 10, { scale: 1, align: 'center', color: on ? '#0b0f13' : C.dim });
      this.hits.push({ x: tx, y: ty, w: tw + 8, h: th, i });
      tx += tw + 12;
    });

    // Content panel.
    panel(g, 36, 140, 888, 348, { fill: 'rgba(8,11,15,0.94)', border: rgba(C.accent, 0.5), r: 8 });
    g.save();
    rr(g, 36, 140, 888, 348, 8);
    g.clip();
    const mh = g.createLinearGradient(0, 140, 0, 240);
    mh.addColorStop(0, rgba(C.accent, 0.14));
    mh.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = mh;
    g.fillRect(36, 140, 888, 100);
    g.restore();
    g.fillStyle = C.accent;
    g.fillRect(36, 140, 888, 3);
    cornerMarks(g, 42, 146, 876, 336, rgba(C.accent, 0.4), 14, 2, 0.7);

    const { x, y } = ML_BOX;
    const tabName = tabs[tab] || tabs[0];
    if (tabName === 'MECHANICS') this.drawMechanics(g, ch, pal, glow);
    else if (tabName === 'NORMALS') {
      drawMoveTable(g, moveGroups(ch).normals, y, { pack: ch });
    } else if (tabName === 'SPECIALS') {
      drawMoveTable(g, moveGroups(ch).specials, y, { pack: ch });
    } else if (tabName === 'PARKOUR') {
      drawMoveTable(g, moveGroups(ch).parkour, y, { pack: ch });
    } else if (tabName === 'SUPERS') {
      const end = drawMoveTable(g, moveGroups(ch).supers, y, { color: C.accent, bars: true, pack: ch });
      label(g, 'PRESS SUPER, THEN L, M OR H. EACH LEVEL COSTS THAT MANY SUPER BARS.', x, Math.min(end + 16, ML_BOX.bottom - 10), {
        scale: 1,
        color: C.dim,
      });
    } else if (tabName === 'FLOW') {
      this.drawFlow(g, ch);
    } else {
      this.drawSystem(g, ch);
    }

    bottomBar(g, [['LEFT / RIGHT', 'TAB'], ['K', 'BACK'], ['J', 'CLOSE']], `${tab + 1} / ${tabs.length}`);
  }

  drawMechanics(g, ch, pal, glow) {
    const { x, y, right, bottom } = ML_BOX;
    const textW = 560;
    let cy = y;
    label(g, 'STYLE', x, cy, { scale: 1, color: C.dim2 });
    label(g, ch.style || 'BALANCED', x, cy + 11, { scale: 2, color: C.accent });
    cy += 36;
    if (ch.signature) {
      label(g, 'SIGNATURE', x, cy, { scale: 1, color: C.dim2 });
      cy += 11;
      for (const line of wrapText(ch.signature, textW, 1)) {
        label(g, line, x, cy, { scale: 1, color: C.text });
        cy += 11;
      }
      cy += 10;
    }
    for (const m of characterMechanics(ch)) {
      if (cy + 30 > bottom) break;
      label(g, String(m.name || ''), x, cy, { scale: 2, color: C.accent2 });
      cy += 18;
      for (const line of wrapText(m.text || '', textW, 1)) {
        if (cy + 10 > bottom) break;
        label(g, line, x, cy, { scale: 1, color: C.dim });
        cy += 11;
      }
      cy += 8;
    }

    // Large portrait on the right, with the name and tag under it.
    const pw = 244;
    const px = right - pw;
    const ph = 226;
    portraitCard(g, ch, px, y, pw, ph, pal, glow);
    label(g, ch.name || 'FIGHTER', px + pw / 2, y + ph + 12, { scale: 2, align: 'center', color: C.text });
    if (ch.tag) label(g, ch.tag, px + pw / 2, y + ph + 34, { scale: 1, align: 'center', color: C.dim });
  }

  drawSystem(g, ch) {
    const { x, y, w, bottom } = ML_BOX;
    const groups = moveGroups(ch);
    let cy = y;
    for (const m of groups.system) {
      if (cy + 30 > bottom) break;
      label(g, String(m.name || m.id), x, cy, { scale: 2, color: C.text });
      label(g, String(m.cmd || '-'), x + 184, cy + 4, { scale: 1, color: C.accent2 });
      label(g, statText(m), x + 448, cy + 4, { scale: 1, align: 'right', color: C.dim });
      const lines = wrapText(m.note || '', 400, 1);
      let ly = cy + 4;
      for (const line of lines) {
        label(g, line, x + 456, ly, { scale: 1, color: C.text });
        ly += 11;
      }
      cy += Math.max(30, lines.length * 11 + 14);
    }
    g.fillStyle = rgba(C.edge, 0.85);
    g.fillRect(x, cy, w, 1);
    cy += 12;
    // Pack rules (states, statuses, parkour limits, flow) come first: they
    // are this fighter's own rules. Packs without them skip this block.
    const rules = packRuleLines(ch);
    const colW = 420;
    if (rules.length) {
      const cols = [cy, cy];
      for (const [k, text] of rules) {
        // Shortest column first keeps the two columns level.
        const col = cols[0] <= cols[1] ? 0 : 1;
        const cx = x + col * (colW + 16);
        let ey = cols[col];
        label(g, k, cx, ey, { scale: 1, color: C.accent2 });
        ey += 12;
        for (const line of wrapText(text, colW - 8, 1)) {
          if (ey + 10 > bottom) break;
          label(g, line, cx, ey, { scale: 1, color: C.dim });
          ey += 10;
        }
        cols[col] = ey + 8;
      }
      cy = Math.max(cols[0], cols[1]);
      if (cy > bottom - 24) return;
      g.fillStyle = rgba(C.edge, 0.5);
      g.fillRect(x, cy, w, 1);
      cy += 10;
    }
    label(g, 'CANCELS', x, cy, { scale: 2, color: C.accent });
    cy += 22;
    const startY = cy;
    const rowH = 34;
    const maxRows = Math.max(1, Math.floor((bottom - startY) / rowH));
    CANCEL_NOTES.forEach(([k, text], i) => {
      const col = i < 5 ? 0 : 1;
      const row = i % 5;
      if (row >= maxRows) return;
      const cx = x + col * (colW + 16);
      let ey = startY + row * rowH;
      label(g, k, cx, ey, { scale: 1, color: C.accent2 });
      for (const line of wrapText(text, colW - 8, 1)) {
        label(g, line, cx, ey + 12, { scale: 1, color: C.dim });
        ey += 10;
      }
    });
  }

  // FLOW tab: the follow-up tree for every parkour action, then the flow
  // variants. Drawn only for packs with `flow` data.
  drawFlow(g, ch) {
    const { x, y, w, bottom } = ML_BOX;
    const flow = ch.flow || {};
    const follow = flow.follow || {};
    const moves = ch.moves || {};
    const keys = Object.keys(follow);
    let cy = y;
    const head = `FLOW WINDOW ${flow.window || 12}F${flow.bonusFrames ? ` (+${flow.bonusFrames}F IN A STATE)` : ''} — FOLLOW-UPS AFTER EACH PARKOUR ACTION`;
    label(g, head, x, cy, { scale: 1, color: C.dim2 });
    cy += 16;
    g.fillStyle = rgba(C.edge, 0.85);
    g.fillRect(x, cy, w, 1);
    hFadeLine(g, x, cy + 1, w, C.accent2, 0.4);
    cy += 10;
    const colW = Math.floor((w - 24) / 2);
    const rowsPerCol = Math.max(1, Math.ceil(keys.length / 2));
    const variants = Object.entries(flow.variants || {});
    const varRows = Math.ceil(variants.length / 2);
    const avail = bottom - cy - (variants.length ? 34 + varRows * 26 : 0);
    const rowH = Math.max(18, Math.min(28, Math.floor(avail / rowsPerCol)));
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const col = Math.floor(i / rowsPerCol);
      const row = i % rowsPerCol;
      const cx = x + col * (colW + 24);
      const ry = cy + row * rowH;
      const mv = moves[k] || {};
      label(g, k, cx, ry, { scale: 2, color: C.accent });
      if (mv.cmd) label(g, String(mv.cmd), cx, ry + 15, { scale: 1, color: C.dim2 });
      label(g, '>', cx + 100, ry, { scale: 2, color: C.dim2 });
      const lineW = colW - 118;
      const out = [];
      let line = '';
      for (const id of follow[k] || []) {
        const next = line ? `${line}  ${id}` : id;
        if (line && textWidth(next, 1) > lineW) {
          out.push(line);
          line = id;
        } else {
          line = next;
        }
      }
      if (line) out.push(line);
      out.slice(0, 2).forEach((ln, li) => label(g, ln, cx + 116, ry + 1 + li * 11, { scale: 1, color: C.text }));
      g.fillStyle = rgba(C.edge, 0.25);
      g.fillRect(cx, ry + rowH - 4, colW, 1);
    }
    cy += rowsPerCol * rowH + 4;
    if (!variants.length || cy > bottom - 30) return;
    label(g, 'FLOW VARIANTS', x, cy, { scale: 1, color: C.accent });
    cy += 14;
    for (let i = 0; i < variants.length; i++) {
      const [btn, v] = variants[i];
      const vm = moves[v.id] || {};
      const col = i % 2;
      const row = Math.floor(i / 2);
      const cx = x + col * (colW + 24);
      const ry = cy + row * 24;
      if (ry + 20 > bottom) break;
      label(g, `${v.from} + ${btn}`, cx, ry, { scale: 2, color: C.text });
      label(g, `-> ${vm.name || v.id} (${v.id})`, cx + 2, ry + 15, { scale: 1, color: C.accent2 });
    }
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
    panel(g, 290, y0, 380, h, { fill: C.panel, border: rgba(C.green, 0.55), r: 10, glow: 14, glowColor: C.green });
    g.save();
    rr(g, 290, y0, 380, h, 10);
    g.clip();
    const thd = g.createLinearGradient(0, y0, 0, y0 + 100);
    thd.addColorStop(0, rgba(C.green, 0.22));
    thd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = thd;
    g.fillRect(290, y0, 380, 100);
    g.restore();
    g.fillStyle = C.green;
    g.fillRect(290, y0, 380, 4);
    cornerMarks(g, 296, y0 + 6, 368, h - 12, rgba(C.green, 0.5), 12, 2, 0.75);
    slantText(g, 'TRAINING', W / 2, y0 + 18, { scale: 4, align: 'center', color: C.text });
    label(g, 'OPTIONS APPLY AT ONCE', W / 2, y0 + 56, { scale: 1, align: 'center', color: C.dim });

    rows.forEach((row, i) => {
      const y = y0 + 84 + i * 40;
      const on = i === this.index;
      if (on) {
        const rg = g.createLinearGradient(310, 0, 650, 0);
        rg.addColorStop(0, 'rgba(56,211,154,0.26)');
        rg.addColorStop(0.5, 'rgba(56,211,154,0.08)');
        rg.addColorStop(1, 'rgba(56,211,154,0.2)');
        panel(g, 310, y - 8, 340, 32, { fill: rg, border: C.green, r: 4, lineWidth: 1, shadow: false });
        g.fillStyle = C.green;
        g.fillRect(314, y, 4, 16);
      }
      label(g, row, 326, y, { scale: 2, color: on ? C.green : C.dim });
      const v = this.value(game, row);
      if (v) label(g, v, 636, y, { scale: 2, align: 'right', color: on ? C.text : C.dim2 });
      this.hits.push({ x: 310, y: y - 8, w: 340, h: 32, i });
    });

    bottomBar(g, [['ARROWS', 'CHANGE'], ['J', 'APPLY'], ['K', 'BACK']]);
  }
}

// ------------------------------------------------------------------ about

const ABOUT_TABS = ['GAME LORE', 'CHARACTERS', 'FUTURE PLANS'];
const ABOUT_BOX = { x: 52, y: 154, w: 856, right: 908, bottom: 480 };

const ABOUT_GAME_LORE = [
  'There is a world that exists in between all fiction and common knowledge. It is called FIESTA.',
  'FIESTA is an alternate universe with a large open world, lovely forests, and artifacts from other worlds.',
  'The stability of FIESTA has been fickle lately. Fiction characters are falling into the legendary world of FIESTA.',
];

const ABOUT_FUTURE_PLANS = [
  {
    name: 'THE ROSTER',
    text: 'Only Touhou characters are in FIESTA right now. This will not be true for long... but for now, Touhou is the main focus.',
  },
  {
    name: 'ONLINE MODE',
    text: 'We have plans for an online mode.',
  },
  {
    name: 'STORY MODE',
    text: 'We have plans for a story mode campaign in FIESTA.',
  },
];

export class AboutScreen {
  constructor(game) {
    this.tab = 0;
    this.charIndex = 0;
    this.frame = 0;
    this.hits = [];
    void game;
  }

  chars(game) {
    return rosterOf(game);
  }

  update(game, input) {
    this.frame++;
    if (!input) return;
    const n = ABOUT_TABS.length;
    if (input.pressed('left')) {
      this.tab = (this.tab + n - 1) % n;
      sfx.move();
    }
    if (input.pressed('right')) {
      this.tab = (this.tab + n + 1) % n;
      sfx.move();
    }
    const chars = this.chars(game);
    if (this.tab === 1 && chars.length) {
      if (input.pressed('up')) {
        this.charIndex = (this.charIndex + chars.length - 1) % chars.length;
        sfx.move();
      }
      if (input.pressed('down')) {
        this.charIndex = (this.charIndex + 1) % chars.length;
        sfx.move();
      }
    }

    const p = input.pointer;
    if (p && (p.moved || p.clicked)) {
      const hit = (this.hits || []).find(
        (h) => p.x >= h.x && p.x <= h.x + h.w && p.y >= h.y && p.y <= h.y + h.h
      );
      if (hit) {
        if (hit.kind === 'tab' && this.tab !== hit.i) {
          this.tab = hit.i;
          if (p.moved) sfx.move();
        }
        if (hit.kind === 'char' && this.charIndex !== hit.i) {
          this.charIndex = hit.i;
          if (p.moved) sfx.move();
        }
        if (p.clicked) p.clicked = false;
      }
    }

    if (backPressed(input) || confirmPressed(input)) {
      sfx.back();
      game.showMenu();
    }
  }

  draw(g, game) {
    backdrop(g, game, C.accent);
    const chars = this.chars(game);
    if (this.charIndex >= chars.length) this.charIndex = 0;
    const ch = chars[this.charIndex] || charOf(game);
    const tab = this.tab;
    this.hits = [];

    portraitCard(g, ch, 36, 12, 84, 84, 0, (ch.theme && ch.theme.glow) || C.accent2);
    slantText(g, 'ABOUT', 140, 14, { scale: 4, color: C.text, shadow: '#000000' });
    label(g, 'FIESTA', 140, 60, { scale: 2, color: C.accent });
    label(g, 'THE WORLD BETWEEN FICTIONS', 212, 64, { scale: 1, color: C.dim });

    const ty = 104;
    const th = 26;
    let tx = 36;
    ABOUT_TABS.forEach((name, i) => {
      const tw = textWidth(name, 1) + 34;
      const on = i === tab;
      g.save();
      if (on) {
        g.shadowColor = rgba(C.accent, 0.8);
        g.shadowBlur = 12;
        const tg = g.createLinearGradient(0, ty, 0, ty + th);
        tg.addColorStop(0, '#ffe89a');
        tg.addColorStop(1, C.accent);
        g.fillStyle = tg;
      } else {
        g.fillStyle = 'rgba(14,19,25,0.94)';
      }
      slantBar(g, tx, ty, tw, th, 8);
      g.fill();
      g.shadowBlur = 0;
      g.lineWidth = 1;
      g.strokeStyle = on ? C.accent : C.edge;
      slantBar(g, tx, ty, tw, th, 8);
      g.stroke();
      g.restore();
      label(g, name, tx + tw / 2 + 3, ty + 10, { scale: 1, align: 'center', color: on ? '#0b0f13' : C.dim });
      this.hits.push({ x: tx, y: ty, w: tw + 8, h: th, i, kind: 'tab' });
      tx += tw + 12;
    });

    panel(g, 36, 140, 888, 348, { fill: 'rgba(8,11,15,0.94)', border: rgba(C.accent, 0.5), r: 8 });
    g.save();
    rr(g, 36, 140, 888, 348, 8);
    g.clip();
    const ah = g.createLinearGradient(0, 140, 0, 240);
    ah.addColorStop(0, rgba(C.accent, 0.14));
    ah.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = ah;
    g.fillRect(36, 140, 888, 100);
    g.restore();
    g.fillStyle = C.accent;
    g.fillRect(36, 140, 888, 3);
    cornerMarks(g, 42, 146, 876, 336, rgba(C.accent, 0.4), 14, 2, 0.7);

    if (tab === 0) this.drawGameLore(g);
    else if (tab === 1) this.drawCharacters(g, game);
    else this.drawFuturePlans(g);

    const hints =
      tab === 1
        ? [['LEFT / RIGHT', 'TAB'], ['UP / DOWN', 'CHARACTER'], ['K', 'BACK']]
        : [['LEFT / RIGHT', 'TAB'], ['K', 'BACK']];
    bottomBar(g, hints, `${tab + 1} / ${ABOUT_TABS.length}`);
  }

  drawGameLore(g) {
    const { x, y, right, bottom } = ABOUT_BOX;
    const w = right - x;
    label(g, 'THE WORLD BETWEEN FICTIONS', x, y, { scale: 1, color: C.dim2 });
    slantText(g, 'FIESTA', x, y + 14, { scale: 6, color: C.accent, shadow: '#000000' });
    let cy = y + 86;
    for (const para of ABOUT_GAME_LORE) {
      for (const line of wrapText(para, w, 2)) {
        if (cy + 24 > bottom) break;
        label(g, line, x, cy, { scale: 2, color: C.text });
        cy += 24;
      }
      cy += 14;
    }
  }

  drawFuturePlans(g) {
    const { x, y, right, bottom } = ABOUT_BOX;
    const w = right - x;
    slantText(g, 'WHAT COMES NEXT', x, y, { scale: 4, color: C.accent, shadow: '#000000' });
    let cy = y + 56;
    ABOUT_FUTURE_PLANS.forEach((item, i) => {
      label(g, `0${i + 1}  ${item.name}`, x, cy, { scale: 2, color: C.accent2 });
      cy += 22;
      for (const line of wrapText(item.text, w, 2)) {
        if (cy + 24 > bottom) break;
        label(g, line, x, cy, { scale: 2, color: C.text });
        cy += 24;
      }
      cy += 16;
    });
  }

  drawCharacters(g, game) {
    const { x, y, right, bottom } = ABOUT_BOX;
    const chars = this.chars(game);
    const listW = 232;
    const rowH = Math.min(44, Math.floor((bottom - y) / Math.max(1, chars.length)));
    chars.forEach((ch, i) => {
      const on = i === this.charIndex;
      const ry = y + i * rowH;
      if (on) {
        panel(g, x, ry, listW, rowH - 4, { fill: 'rgba(255,210,94,0.12)', border: C.accent, r: 4, lineWidth: 1 });
        g.fillStyle = C.accent;
        g.fillRect(x + 4, ry + 5, 4, rowH - 14);
      }
      label(g, ch.name || 'FIGHTER', x + 16, ry + 5, { scale: 2, color: on ? C.accent : C.dim });
      label(g, ch.tag || '', x + 16, ry + 21, { scale: 1, color: on ? C.text : C.dim2 });
      this.hits.push({ x, y: ry, w: listW, h: rowH - 4, i, kind: 'char' });
    });

    const ch = chars[this.charIndex] || charOf(game);
    const px = x + listW + 24;
    const rightW = right - px;
    const glow = (ch.theme && ch.theme.glow) || C.accent2;
    portraitCard(g, ch, px, y, 112, 112, 0, glow);
    label(g, ch.name || 'FIGHTER', px + 128, y + 4, { scale: 3, color: C.text });
    if (ch.tag) label(g, ch.tag, px + 130, y + 36, { scale: 1, color: C.dim });
    if (ch.style) label(g, ch.style, px + 130, y + 52, { scale: 1, color: C.accent2 });
    if (ch.series) drawSeriesLogo(g, ch.series, right, y + 12, { h: 16, align: 'right' });
    g.fillStyle = rgba(C.edge, 0.85);
    g.fillRect(px, y + 126, rightW, 1);
    const lore = ch.lore || ch.signature || 'NO LORE YET.';
    const ease = easeOfUseOf(ch);
    const footer = (ease ? 14 : 0) + (ch.disclaimer ? 14 : 0);
    let cy = y + 140;
    for (const line of wrapText(lore, rightW, 2)) {
      if (cy + 24 > bottom - footer) break;
      label(g, line, px, cy, { scale: 2, color: C.text });
      cy += 24;
    }
    let fy = bottom;
    if (ch.disclaimer) {
      fy -= 14;
      label(g, ch.disclaimer, px, fy, { scale: 1, color: C.dim });
    }
    if (ease) {
      fy -= 14;
      drawEaseOfUse(g, ease, px, fy, C.accent2);
    }
  }
}

// ------------------------------------------------------------------ changelog

const CHANGELOG_TABS = ['FIGHTERS', 'GAME', 'VISUALS', 'SYSTEMS', 'FIXES', 'COMING NEXT'];

const CHANGELOG_PAGES = [
  [
    {
      name: 'ROSTER',
      items: [
        'Twelve fighters: eleven from Gensokyo (Reimu, Marisa, Patchouli, Cirno, Alice, Remilia, Youmu, Meiling, Yuuka, Suika, Reisen) and Twilight Sparkle from My Little Pony.',
        'Each has her own moves, mechanics, supers, voices and lore.',
      ],
    },
    {
      name: 'NEW FIGHTER: TWILIGHT SPARKLE',
      items: [
        'Student of Magic: a studious mage-zoner with a floating spellbook that is always with her.',
        'Mana gauge (100): regens 0.3 a frame, 0.12 while blocking, 0 for 40 frames after a cast. At 0 she is DRAINED for 60 frames.',
        'Specials: 236S MAGIC MISSILE (hold S to charge), 214S TELEPORT, 623S LEVITATE (airborne foes only), 412S ARCANE BARRIER.',
        'VANISH is ARCANE STEP; BURST is MANA PULSE. Supers: STAR BARRAGE, GRAVITY WELL and STARLIGHT CONVERGENCE.',
        'STARLIGHT CONVERGENCE is a live Level 3 beam: it plays in real time with the HUD and timer on. 20 flash, 50 charge, 12 telegraph, 140 beam, 36 recovery.',
        'A live beam debug lab steps through its phases and lets you choose the foe behavior.',
      ],
    },
    {
      name: 'NEW FIGHTER: HONG MEILING',
      items: [
        'Gatekeeper of the Scarlet Gate: a durable close-range fighter.',
        '412S FLOW SHIFT swaps CRANE and TIGER; TIGER lasts 540 frames.',
        'Gate Guard catches mids and highs. Hold S for qi specials.',
        'Supers: Rainbow Palm, Twin Guardian and Rainbow Dragon Fist.',
      ],
    },
    {
      name: 'NEW FIGHTER: YOUMU KONPAKU',
      items: [
        'Half-phantom swordswoman with a phantom partner and mirage decoys.',
        'Supers: Fleeting Petals, Twin Cut and Hundred Petals, One Cut.',
      ],
    },
  ],
  [
    {
      name: 'SCREENS',
      items: [
        'Character select: new shard layout, side art, palettes and a RANDOM FIGHTER button (R).',
        'About: game lore, character lore and future plans.',
        'Changelog: this list, plus a tease of the next fighter.',
      ],
    },
    {
      name: 'MODES',
      items: [
        'Arcade: a fully random run of rivals, stages and rival colours. Set the match count from 1 to 20 in Options.',
        'Versus CPU, Versus 2P, Training, How To Play and Character Lessons.',
        'Training: dummy modes, infinite meter and health, input history, combo trials.',
        'Character Lesson: each fighter teaches her own specials and supers.',
      ],
    },
    {
      name: 'STAGES & SOUND',
      items: [
        'Nine stages, each with its own look and music loop.',
        'New stage: Ponyville. A pastel town square with a pony statue fountain and thatched cottages.',
      ],
    },
  ],
  [
    {
      name: 'LIGHTING',
      items: [
        'Dynamic lighting on every stage: ambient light, lamps, fog, light shafts and rim light.',
        'Lighting quality: Off, Low, High or Ultra. Reduce Flashing is also in Options.',
        'VFX quality: High, Medium or Low for companion trails and live beams. High keeps the nebula ribbon, sparkles and constellations; Low is a plain gradient.',
        'Cosmic trail and star-burst hit effects follow the spellbook; the book casts a faint purple point light.',
      ],
    },
    {
      name: 'CINEMATICS',
      items: [
        'Shot-timeline level 3 supers for Reimu, Marisa, Cirno, Alice, Youmu and Meiling.',
        "Alice's level 3 is now Marionette Judgment, a puppet-theater finisher.",
        'New backdrops: Scarlet Gate, Sunburst, Cherry Night, Puppet Theater and Frozen Lake.',
      ],
    },
    {
      name: 'EFFECTS',
      items: [
        'New petal, ghost wisp, slash bloom, mirage shatter, spirit and rainbow qi effects.',
        "Fiesta's Hub: darker fight backdrop, fighter outlines and calmer confetti.",
        "Alice's dolls and intro now draw with her doll sprite art.",
        'Cinematic gallery: new backdrops, Youmu effects and the Meiling lab.',
      ],
    },
  ],
  [
    {
      name: 'NEW MECHANICS',
      items: [
        'Drive gauge: six green bars for Drive Impact, Drive Rush, Reversal, Burst and Vanish.',
        'Empty the Drive gauge and Burnout locks Drive for four seconds. Blocked hits hold longer.',
        'Drive Impact (DOWN + DRIVE) is armored, drains drive on block and wall-splats a burnt-out foe.',
        'Spirit familiar: follows, sweeps, catches, posts, returns and disperses.',
        'Spirit HUD: three pips, a state label and a recovery ring while dispersed.',
        'Mirage decoys: bait melee hits, shatter, echo on normals and allow a snap.',
        'Character VFX profiles: packs set their own petal, spirit, hit and burst effects.',
        'Stances, qi gauge, hold-S upgrades, catch moves and armor windows.',
      ],
    },
    {
      name: 'AI & ENGINE',
      items: [
        "Youmu's CPU uses Phantom Catch, Sweep, Post Strike and Return Slash.",
        "Meiling's CPU uses Gate Guard on pressure, shifts to TIGER and holds S for qi specials.",
        'Foes use projectiles and lows vs counters and wait out the window after a reaction delay. Engine code names no fighter.',
      ],
    },
  ],
  [
    {
      name: 'FIGHTER FIXES',
      items: [
        "Youmu's neutral special no longer fires a hidden extra orb from the base moveset.",
        "Remilia's neutral special also no longer fires that hidden orb.",
        'CPU Youmu no longer spams Special. Her phantom tools now share a cooldown.',
      ],
    },
    {
      name: 'BALANCE',
      items: [
        'Hong Meiling joins as a durable close-range fighter. Her frame data is original to this engine.',
        'Youmu: faster 5H, a true five-hit SP1, better Catch and Return Slash, wider 623S.',
        'The other seven fighters keep their gameplay. State-hash tests prove it.',
      ],
    },
    {
      name: 'TOOLS',
      items: [
        'Pack validator, Meiling and Youmu test suites, cinematic test and headless match runner.',
        'Meiling voice files use the hong prefix; Youmu voice lines use simple file names.',
        'Balance report: seeded AI win rates, damage per bar and ordered tuning notes.',
      ],
    },
  ],
];

const CHANGELOG_NEXT = [
  'One last fighter from Gensokyo is on her way. She closes the Touhou chapter of FIESTA.',
  'She has walked through fire for a very long time, and she does not stay down.',
  'MY LITTLE PONY is here: Twilight Sparkle joins the roster with Ponyville as her home stage.',
  'The rest of the Mane 6 are on the way. Six ponies, six very different lessons. Keep practicing.',
];

export class ChangelogScreen {
  constructor(game) {
    this.tab = 0;
    this.frame = 0;
    this.hits = [];
    void game;
  }

  update(game, input) {
    this.frame++;
    if (!input) return;
    const n = CHANGELOG_TABS.length;
    if (input.pressed('left')) {
      this.tab = (this.tab + n - 1) % n;
      sfx.move();
    }
    if (input.pressed('right')) {
      this.tab = (this.tab + n + 1) % n;
      sfx.move();
    }

    const p = input.pointer;
    if (p && (p.moved || p.clicked)) {
      const hit = (this.hits || []).find(
        (h) => p.x >= h.x && p.x <= h.x + h.w && p.y >= h.y && p.y <= h.y + h.h
      );
      if (hit) {
        if (this.tab !== hit.i) {
          this.tab = hit.i;
          if (p.moved) sfx.move();
        }
        if (p.clicked) p.clicked = false;
      }
    }

    if (backPressed(input) || confirmPressed(input)) {
      sfx.back();
      game.showMenu();
    }
  }

  draw(g, game) {
    backdrop(g, game, C.accent2);
    const ch = charOf(game);
    const tab = this.tab;
    this.hits = [];

    portraitCard(g, ch, 36, 12, 84, 84, 0, (ch.theme && ch.theme.glow) || C.accent2);
    slantText(g, 'CHANGELOG', 140, 14, { scale: 4, color: C.text, shadow: '#000000' });
    label(g, 'FIESTA', 140, 60, { scale: 2, color: C.accent2 });
    label(g, 'EVERY CHANGE, EVERY ADDITION', 212, 64, { scale: 1, color: C.dim });

    const ty = 104;
    const th = 26;
    let tx = 36;
    CHANGELOG_TABS.forEach((name, i) => {
      const tw = textWidth(name, 1) + 34;
      const on = i === tab;
      g.save();
      if (on) {
        g.shadowColor = rgba(C.accent2, 0.8);
        g.shadowBlur = 12;
        const tg = g.createLinearGradient(0, ty, 0, ty + th);
        tg.addColorStop(0, '#c8fbff');
        tg.addColorStop(1, C.accent2);
        g.fillStyle = tg;
      } else {
        g.fillStyle = 'rgba(14,19,25,0.94)';
      }
      slantBar(g, tx, ty, tw, th, 8);
      g.fill();
      g.shadowBlur = 0;
      g.lineWidth = 1;
      g.strokeStyle = on ? C.accent2 : C.edge;
      slantBar(g, tx, ty, tw, th, 8);
      g.stroke();
      g.restore();
      label(g, name, tx + tw / 2 + 3, ty + 10, { scale: 1, align: 'center', color: on ? '#07161a' : C.dim });
      this.hits.push({ x: tx, y: ty, w: tw + 8, h: th, i });
      tx += tw + 12;
    });

    panel(g, 36, 140, 888, 348, { fill: 'rgba(8,11,15,0.94)', border: rgba(C.accent2, 0.5), r: 8 });
    g.save();
    rr(g, 36, 140, 888, 348, 8);
    g.clip();
    const chd = g.createLinearGradient(0, 140, 0, 240);
    chd.addColorStop(0, rgba(C.accent2, 0.14));
    chd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = chd;
    g.fillRect(36, 140, 888, 100);
    g.restore();
    g.fillStyle = C.accent2;
    g.fillRect(36, 140, 888, 3);
    cornerMarks(g, 42, 146, 876, 336, rgba(C.accent2, 0.4), 14, 2, 0.7);

    if (tab < CHANGELOG_PAGES.length) this.drawPage(g, CHANGELOG_PAGES[tab]);
    else this.drawComingNext(g);

    bottomBar(g, [['LEFT / RIGHT', 'TAB'], ['K', 'BACK']], `${tab + 1} / ${CHANGELOG_TABS.length}`);
  }

  drawPage(g, page) {
    const { x, y, right, bottom } = ABOUT_BOX;
    const w = right - x;
    let cy = y;
    for (const sec of page) {
      if (cy + 22 > bottom) break;
      label(g, sec.name, x, cy, { scale: 2, color: C.accent });
      g.fillStyle = rgba(C.accent, 0.35);
      g.fillRect(x, cy + 16, w, 1);
      cy += 22;
      for (const item of sec.items) {
        const lines = wrapText(item, w - 18, 2);
        if (cy + lines.length * 20 > bottom) break;
        label(g, '-', x + 1, cy, { scale: 2, color: C.accent2 });
        for (const line of lines) {
          label(g, line, x + 16, cy, { scale: 2, color: C.text });
          cy += 20;
        }
        cy += 4;
      }
      cy += 8;
    }
  }

  drawComingNext(g) {
    const { x, y, right, bottom } = ABOUT_BOX;
    const w = right - x;
    label(g, 'NEXT CHALLENGER', x, y, { scale: 1, color: C.dim2 });
    slantText(g, 'MORE TO COME', x, y + 14, { scale: 6, color: C.accent2, shadow: '#000000' });
    // The roadmap tag: the coming fighter is teased, never named.
    label(g, 'THE FINAL TOUHOU CHALLENGER', right, y + 18, { scale: 2, align: 'right', color: C.hot2 });
    label(g, 'NEXT SERIES: MY LITTLE PONY', right, y + 42, { scale: 2, align: 'right', color: C.accent2 });
    label(g, 'COMING SOON', right, y + 64, { scale: 1, align: 'right', color: C.dim });
    let cy = y + 102;
    for (const para of CHANGELOG_NEXT) {
      for (const line of wrapText(para, w, 2)) {
        if (cy + 24 > bottom) break;
        label(g, line, x, cy, { scale: 2, color: C.text });
        cy += 24;
      }
      cy += 12;
    }
  }
}
