// Vector series logos for the front end. Every mark is drawn from canvas
// paths, so it stays sharp at any size and needs no image file. Each logo
// has its own hand-built lettering style and an ornament that fits the series.
//
// Usage:
//   drawSeriesLogo(g, 'TOUHOU PROJECT', x, y, { h: 18, align: 'left' })
// x is the left / centre / right edge (per align) and y is the vertical centre
// of the logo box. Returns the drawn width in screen pixels.
//
// To add a new series, add a branch in seriesLogoKind / drawLogo and a draw
// function below. Unknown series names get a clean steel-cyan wordmark.

// ------------------------------------------------------------------ glyphs
// One shared uppercase stroke alphabet: glyphs live in a 60 x 100 box.
// Round caps and joins make bubble letters; butt caps and miter joins make
// sharp, carved letters. A logo picks layers, colours and weight per word.

const rad = (d) => (d * Math.PI) / 180;

function arc(cx, cy, rx, ry, a0, a1, steps = 10) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const a = rad(a0 + ((a1 - a0) * i) / steps);
    pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return pts;
}

function loop(cx, cy, rx, ry) {
  const pts = arc(cx, cy, rx, ry, -90, 270, 20);
  pts.closed = true;
  return pts;
}

const GLYPHS = {
  A: [
    [[2, 100], [30, 0], [58, 100]],
    [[11, 66], [49, 66]],
  ],
  B: [
    [[8, 0], [8, 100]],
    [[8, 0], [32, 0], [46, 8], [52, 22], [46, 36], [32, 44], [8, 44]],
    [[8, 44], [36, 44], [50, 54], [54, 68], [50, 86], [36, 100], [8, 100]],
  ],
  C: [arc(32, 50, 28, 50, -52, -308, 16)],
  D: [
    [[8, 0], [8, 100]],
    [[8, 0], [26, 0], [42, 8], [52, 24], [52, 76], [42, 92], [26, 100], [8, 100]],
  ],
  E: [
    [[54, 0], [8, 0], [8, 100], [54, 100]],
    [[8, 50], [42, 50]],
  ],
  F: [
    [[54, 0], [8, 0], [8, 100]],
    [[8, 50], [42, 50]],
  ],
  G: [
    [...arc(32, 50, 28, 50, -52, -302, 16), [54, 80], [56, 54], [34, 54]],
  ],
  H: [
    [[6, 0], [6, 100]],
    [[54, 0], [54, 100]],
    [[6, 50], [54, 50]],
  ],
  I: [[[30, 0], [30, 100]]],
  J: [[[52, 0], [52, 72], [46, 90], [32, 100], [18, 96], [6, 82]]],
  K: [
    [[8, 0], [8, 100]],
    [[54, 0], [8, 54]],
    [[23, 42], [56, 100]],
  ],
  L: [[[8, 0], [8, 100], [54, 100]]],
  M: [[[4, 100], [4, 0], [30, 54], [56, 0], [56, 100]]],
  N: [[[6, 100], [6, 0], [54, 100], [54, 0]]],
  O: [loop(30, 50, 26, 50)],
  P: [
    [[8, 0], [8, 100]],
    [[8, 0], [34, 0], [48, 10], [54, 24], [48, 40], [34, 50], [8, 50]],
  ],
  Q: [loop(30, 50, 26, 50), [[36, 70], [56, 102]]],
  R: [
    [[8, 0], [8, 100]],
    [[8, 0], [34, 0], [48, 10], [54, 24], [48, 40], [34, 50], [8, 50]],
    [[32, 50], [56, 100]],
  ],
  S: [[[52, 12], [42, 2], [24, 2], [10, 14], [10, 30], [22, 44], [40, 52], [52, 64], [52, 82], [40, 98], [22, 98], [8, 88]]],
  T: [
    [[3, 0], [57, 0]],
    [[30, 0], [30, 100]],
  ],
  U: [[[4, 0], [4, 68], ...arc(30, 68, 26, 32, 180, 0, 10), [56, 0]]],
  V: [[[4, 0], [30, 100], [56, 0]]],
  W: [[[4, 0], [16, 100], [30, 42], [44, 100], [56, 0]]],
  X: [
    [[6, 0], [54, 100]],
    [[54, 0], [6, 100]],
  ],
  Y: [
    [[4, 0], [30, 50], [56, 0]],
    [[30, 50], [30, 100]],
  ],
  Z: [[[6, 0], [54, 0], [6, 100], [54, 100]]],
  '?': [[[10, 24], [18, 8], [34, 2], [48, 12], [48, 30], [30, 48], [30, 66]], [[30, 88], [30, 90]]],
};

// Width of a word in glyph units, before the height scale is applied.
function measure(text, track = 10, space = 26) {
  let w = 0;
  for (const ch of text) {
    if (ch === ' ') w += space;
    else w += 60 + track;
  }
  return Math.max(0, w - track);
}

// Add every letter of the word to the current path. x, y are the top-left of
// the word box in local units; s = glyph height / 100.
function traceWord(g, text, x, y, s, track, space) {
  let cx = x;
  for (const ch of text) {
    if (ch === ' ') {
      cx += space * s;
      continue;
    }
    const glyph = GLYPHS[ch] || GLYPHS['?'];
    for (const path of glyph) {
      for (let k = 0; k < path.length; k++) {
        const px = cx + path[k][0] * s;
        const py = y + path[k][1] * s;
        if (k === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      if (path.closed) g.closePath();
    }
    cx += (60 + track) * s;
  }
  return cx - track * s;
}

// Draw a word with a stack of strokes, bottom layer first. Each layer can
// have its own colour or gradient, width, offset and cap / join style.
// Widths and offsets are in glyph units (100 = full letter height), so one
// style looks the same on a big title and a small subtitle.
function word(g, text, x, y, s, opt = {}) {
  const track = opt.track === undefined ? 10 : opt.track;
  const space = opt.space === undefined ? 26 : opt.space;
  const cap = opt.cap || 'butt';
  const join = opt.join || 'miter';
  const layers = opt.layers || [{ width: 10, color: '#ffffff' }];
  for (const layer of layers) {
    g.save();
    if (layer.alpha !== undefined) g.globalAlpha *= layer.alpha;
    g.lineWidth = layer.width * s;
    g.strokeStyle = layer.fill || layer.color || '#ffffff';
    g.lineCap = layer.cap || cap;
    g.lineJoin = layer.join || join;
    g.miterLimit = 3;
    g.beginPath();
    traceWord(g, text, x + (layer.dx || 0) * s, y + (layer.dy || 0) * s, s, track, space);
    g.stroke();
    g.restore();
  }
  return measure(text, track, space) * s;
}

// Four-point glint, same shape as the menu sparkles.
function glint(g, cx, cy, r, color, alpha = 1) {
  g.save();
  g.globalAlpha *= alpha;
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(cx, cy - r);
  g.quadraticCurveTo(cx, cy, cx + r, cy);
  g.quadraticCurveTo(cx, cy, cx, cy + r);
  g.quadraticCurveTo(cx, cy, cx - r, cy);
  g.quadraticCurveTo(cx, cy, cx, cy - r);
  g.closePath();
  g.fill();
  g.restore();
}

// ------------------------------------------------------------------ touhou
// Red lacquer letters with a gold rim and a dark seal, plus a torii gate.
// Carved, sharp corners; "PROJECT" sits letter-spaced underneath.

const TOUHOU_BOX = { w: 260, h: 72 };

function drawTouhou(g) {
  // Round red seal.
  const cx = 27;
  const cy = 36;
  const r = 25;
  g.save();
  g.beginPath();
  g.arc(cx, cy + 1.6, r, 0, Math.PI * 2);
  g.fillStyle = 'rgba(0,0,0,0.45)';
  g.fill();
  g.restore();
  const plate = g.createLinearGradient(0, cy - r, 0, cy + r);
  plate.addColorStop(0, '#e5403a');
  plate.addColorStop(0.5, '#a8161b');
  plate.addColorStop(1, '#650a10');
  g.save();
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fillStyle = plate;
  g.fill();
  g.lineWidth = 2.8;
  g.strokeStyle = '#ffd25e';
  g.stroke();
  g.beginPath();
  g.arc(cx, cy, r - 4.2, 0, Math.PI * 2);
  g.lineWidth = 0.9;
  g.strokeStyle = 'rgba(255,242,200,0.75)';
  g.stroke();
  // Cream torii gate inside the seal.
  g.strokeStyle = '#fff3d6';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.lineWidth = 2.6;
  g.beginPath();
  g.moveTo(cx - 15, cy - 11);
  g.quadraticCurveTo(cx, cy - 15, cx + 15, cy - 11);
  g.stroke();
  g.beginPath();
  g.moveTo(cx - 12, cy - 5);
  g.lineTo(cx + 12, cy - 5);
  g.stroke();
  g.lineWidth = 2.2;
  g.beginPath();
  g.moveTo(cx - 8, cy - 8);
  g.lineTo(cx - 9, cy + 13);
  g.moveTo(cx + 8, cy - 8);
  g.lineTo(cx + 9, cy + 13);
  g.stroke();
  g.beginPath();
  g.moveTo(cx, cy - 13);
  g.lineTo(cx, cy - 5);
  g.stroke();
  g.restore();

  // Main word: lacquer red to ember, gold rim, deep maroon outline.
  const main = g.createLinearGradient(0, 1, 0, 46);
  main.addColorStop(0, '#fff0b8');
  main.addColorStop(0.28, '#ffb347');
  main.addColorStop(0.62, '#ff5a36');
  main.addColorStop(1, '#b3121f');
  word(g, 'TOUHOU', 58, 1, 0.44, {
    track: 18,
    cap: 'butt',
    join: 'miter',
    layers: [
      { width: 27, color: 'rgba(20,2,2,0.5)', dx: 3, dy: 5 },
      { width: 24, color: '#340608' },
      { width: 18.5, color: '#ffdf8a' },
      { width: 11.5, fill: main },
    ],
  });

  // Subtitle: warm cream letters, red edge, wide tracking.
  word(g, 'PROJECT', 58, 51, 0.175, {
    track: 110,
    space: 26,
    cap: 'butt',
    join: 'miter',
    layers: [
      { width: 23, color: 'rgba(20,2,2,0.45)', dx: 2, dy: 3 },
      { width: 21, color: '#340608' },
      { width: 15.5, color: '#ffd25e' },
      { width: 9.5, color: '#fff7e6' },
    ],
  });

  // Gold glints by the top right.
  glint(g, 250, 8, 4.6, '#ffd25e');
  glint(g, 240, 22, 2.6, '#fff3d6', 0.9);
  glint(g, 255, 28, 2.2, '#ff8a5c', 0.85);
}

// ------------------------------------------------------------------ pony
// Bubbly round letters with a pink to violet candy gradient, white gloss
// rim, deep plum outline, and a cutie-mark cluster of stars.

const PONY_BOX = { w: 310, h: 48 };

function drawPony(g) {
  const grad = g.createLinearGradient(0, 8, 0, 38);
  grad.addColorStop(0, '#ffe9fb');
  grad.addColorStop(0.18, '#ffb3f0');
  grad.addColorStop(0.5, '#ff6ad5');
  grad.addColorStop(0.78, '#b57bff');
  grad.addColorStop(1, '#7b4fe0');
  word(g, 'MY LITTLE PONY', 3, 8, 0.29, {
    track: 18,
    space: 28,
    cap: 'round',
    join: 'round',
    layers: [
      { width: 27, color: 'rgba(42,12,66,0.5)', dx: 3, dy: 5 },
      { width: 23, color: '#3a1052' },
      { width: 16.5, color: '#fff6ff' },
      { width: 10, fill: grad },
    ],
  });

  // Cutie-mark stars: one big gold star, smaller pink and violet glints.
  const star = (cx, cy, r, color, alpha = 1) => {
    g.save();
    g.globalAlpha *= alpha;
    g.fillStyle = '#3a1052';
    g.beginPath();
    g.arc(cx, cy + 0.8, r * 0.9, 0, Math.PI * 2);
    g.fill();
    g.restore();
    glint(g, cx, cy, r, color, alpha);
  };
  star(295, 13, 9, '#ffd25e');
  star(295, 13, 4.4, '#fff6ff', 0.95);
  star(304, 31, 3.6, '#ff8ae2');
  star(286, 4, 2.6, '#c9a6f2');
  star(3, 11, 3.4, '#ffd25e');
  star(2, 38, 2.4, '#ff8ae2');
}

// ------------------------------------------------------------------ fallback
// Clean steel-cyan mark for any series without its own art yet.

const GENERIC_BOX = { w: 160, h: 72 };

function genericWidth(text) {
  return Math.ceil(measure(text, 18, 26) * 0.52 + 16);
}

function drawGeneric(g, text, dim) {
  const w = genericWidth(text);
  const grad = g.createLinearGradient(0, 10, 0, 62);
  if (dim) {
    grad.addColorStop(0, '#9aa4ae');
    grad.addColorStop(0.5, '#6d7a86');
    grad.addColorStop(1, '#3d4852');
  } else {
    grad.addColorStop(0, '#f4fbff');
    grad.addColorStop(0.5, '#9fe8f2');
    grad.addColorStop(1, '#2fa9c4');
  }
  word(g, text, 8, 10, 0.52, {
    track: 18,
    space: 26,
    cap: 'butt',
    join: 'miter',
    layers: [
      { width: 27, color: 'rgba(0,0,0,0.4)', dx: 2, dy: 4 },
      { width: 24, color: dim ? '#11171c' : '#0c2029' },
      { width: 15, fill: grad },
    ],
  });
  g.save();
  g.strokeStyle = dim ? '#48545e' : '#2fd6e6';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(8, 68);
  g.lineTo(Math.max(12, w - 8), 68);
  g.stroke();
  g.restore();
}

// ------------------------------------------------------------------ exports

export function seriesLogoKind(series) {
  const s = String(series || '').toUpperCase();
  if (s.includes('TOUHOU')) return 'touhou';
  if (s.includes('PONY') || s.includes('MY LITTLE')) return 'pony';
  return 'generic';
}

// Size of the logo box at a given height. Use it to lay out a row of logos.
export function seriesLogoSize(series, h = 24) {
  const kind = seriesLogoKind(series);
  const box = kind === 'touhou' ? TOUHOU_BOX : kind === 'pony' ? PONY_BOX : { w: genericWidth(String(series || 'SERIES').toUpperCase()), h: GENERIC_BOX.h };
  const k = h / box.h;
  return { w: box.w * k, h };
}

export function seriesLogoWidth(series, h = 24) {
  return seriesLogoSize(series, h).w;
}

// Draw one series logo. opt: h (logo height in px), align ('left'|'center'|
// 'right' on x), alpha, dim (gray fallback for an unreleased series).
export function drawSeriesLogo(g, series, x, y, opt = {}) {
  const h = Math.max(4, opt.h || 24);
  const kind = seriesLogoKind(series);
  const size = seriesLogoSize(series, h);
  const k = h / (kind === 'touhou' ? TOUHOU_BOX.h : kind === 'pony' ? PONY_BOX.h : GENERIC_BOX.h);
  const align = opt.align || 'left';
  const left = align === 'center' ? x - size.w / 2 : align === 'right' ? x - size.w : x;
  const top = opt.valign === 'top' ? y : y - h / 2;
  g.save();
  g.globalAlpha *= opt.alpha === undefined ? 1 : opt.alpha;
  g.translate(left, top);
  g.scale(k, k);
  if (kind === 'touhou') drawTouhou(g);
  else if (kind === 'pony') drawPony(g);
  else drawGeneric(g, String(series || 'SERIES').toUpperCase(), !!opt.dim);
  g.restore();
  return size.w;
}
