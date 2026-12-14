// Text for the whole game. The fight keeps a 5x7 bitmap font, so the pixel art
// stays crisp. The front end asks for smooth text instead (setTextStyle).

const G = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  2: ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  6: ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  9: ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ',': ['00000', '00000', '00000', '00000', '01100', '00100', '01000'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  '?': ['01110', '10001', '00001', '00110', '00100', '00000', '00100'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  "'": ['00100', '00100', '00000', '00000', '00000', '00000', '00000'],
  '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
  '(': ['00010', '00100', '01000', '01000', '01000', '00100', '00010'],
  ')': ['01000', '00100', '00010', '00010', '00010', '00100', '01000'],
  '<': ['00010', '00100', '01000', '10000', '01000', '00100', '00010'],
  '>': ['01000', '00100', '00010', '00001', '00010', '00100', '01000'],
  '*': ['00000', '10101', '01110', '11111', '01110', '10101', '00000'],
  '=': ['00000', '00000', '11111', '00000', '11111', '00000', '00000'],
  '"': ['01010', '01010', '00000', '00000', '00000', '00000', '00000'],
  _: ['00000', '00000', '00000', '00000', '00000', '00000', '11111'],
};

export const GLYPH_W = 5;
export const GLYPH_H = 7;

// The front end swaps the bitmap font for a real typeface. The in-match HUD
// never does, so the fight keeps its pixel look.
const SMOOTH_FAMILY =
  '"Inter", "Segoe UI", "Helvetica Neue", "Arial Black", Arial, sans-serif';
const SMOOTH_SIZE = 7.6; // px per scale unit, close to the 7 px pixel glyphs

let STYLE = 'pixel';

export function setTextStyle(style) {
  STYLE = style === 'smooth' ? 'smooth' : 'pixel';
}

let measurer = null;

function smoothFont(size) {
  return `800 ${size}px ${SMOOTH_FAMILY}`;
}

function smoothWidth(str, size) {
  if (typeof document === 'undefined') return str.length * size * 0.58;
  if (!measurer) measurer = document.createElement('canvas').getContext('2d');
  measurer.font = smoothFont(size);
  return measurer.measureText(str).width;
}

function drawSmooth(g, str, x, y, opt) {
  const { scale, color, align, shadow, alpha, fill } = opt;
  const size = Math.max(1, Math.round(SMOOTH_SIZE * scale));
  const w = Math.ceil(smoothWidth(str, size));
  const tx = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  g.save();
  if (alpha !== 1) g.globalAlpha = alpha;
  g.font = smoothFont(size);
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  if (shadow) {
    g.shadowColor = shadow;
    g.shadowBlur = Math.max(4, size * 0.4);
  }
  g.fillStyle = fill || color;
  g.fillText(str, Math.round(tx), Math.round(y + size * 0.74));
  g.restore();
}

export function textWidth(str, scale = 1, spacing = 1) {
  const text = String(str);
  if (STYLE === 'smooth') {
    const size = Math.max(1, Math.round(SMOOTH_SIZE * scale));
    return Math.ceil(smoothWidth(text.toUpperCase(), size));
  }
  return text.length * (GLYPH_W + spacing) * scale - spacing * scale;
}

export function drawText(g, str, x, y, opt = {}) {
  const {
    scale = 1,
    color = '#ffffff',
    align = 'left',
    shadow = null,
    spacing = 1,
    alpha = 1,
    fill = null,
  } = opt;
  str = String(str).toUpperCase();
  const smooth = opt.smooth === undefined ? STYLE === 'smooth' : !!opt.smooth;
  if (smooth) {
    drawSmooth(g, str, x, y, { scale, color, align, shadow, alpha, fill });
    return;
  }
  const w = textWidth(str, scale, spacing);
  let sx = Math.round(x);
  if (align === 'center') sx = Math.round(x - w / 2);
  else if (align === 'right') sx = Math.round(x - w);
  const sy = Math.round(y);
  g.save();
  if (alpha !== 1) g.globalAlpha = alpha;
  const draw = (ox, oy, col) => {
    g.fillStyle = col;
    for (let i = 0; i < str.length; i++) {
      const glyph = G[str[i]] || G['?'];
      const gx = sx + ox + i * (GLYPH_W + spacing) * scale;
      for (let row = 0; row < 7; row++) {
        const bits = glyph[row];
        for (let col = 0; col < 5; col++) {
          if (bits[col] === '1') {
            g.fillRect(gx + col * scale, sy + oy + row * scale, scale, scale);
          }
        }
      }
    }
  };
  if (shadow) {
    draw(scale, scale, shadow);
    draw(-scale, scale, shadow);
    draw(scale, 0, shadow);
  }
  draw(0, 0, color);
  g.restore();
}

// Greedy wrap on spaces. Returns an array of lines.
export function wrapText(str, maxChars) {
  const words = String(str).split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    if (!line.length) line = word;
    else if ((line + ' ' + word).length <= maxChars) line += ' ' + word;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line.length) lines.push(line);
  return lines;
}
