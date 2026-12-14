// Shared HD UI language for the HUD and the menus. All UI coordinates are
// 960x540. The world stays 480x270 and is upscaled 2x, so the game art keeps
// its pixels while the interface can use thin lines, gradients and glow.

import { drawText, textWidth } from './font.js';

export const SCREEN = { w: 960, h: 540 };

export const C = {
  bg: '#07090b',
  ink: '#0b0f13',
  panel: '#11161c',
  panel2: '#182028',
  edge: '#2b3540',
  edge2: '#46545f',
  text: '#eef2f5',
  dim: '#8b98a4',
  dim2: '#5f6b76',
  accent: '#ffd25e',
  accent2: '#2fd6e6',
  hot: '#e5452e',
  hot2: '#ff8a6a',
  green: '#38d39a',
  drive: '#ffd25e',
  meter: '#2fd6e6',
};

export function rgba(hex, a) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export function rr(g, x, y, w, h, r = 8) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + rad, y);
  g.lineTo(x + w - rad, y);
  g.quadraticCurveTo(x + w, y, x + w, y + rad);
  g.lineTo(x + w, y + h - rad);
  g.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  g.lineTo(x + rad, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - rad);
  g.lineTo(x, y + rad);
  g.quadraticCurveTo(x, y, x + rad, y);
  g.closePath();
}

export function panel(g, x, y, w, h, opt = {}) {
  const {
    fill = C.panel,
    border = C.edge,
    r = 8,
    alpha = 1,
    glow = 0,
    glowColor = C.accent,
    lineWidth = 2,
  } = opt;
  g.save();
  g.globalAlpha = alpha;
  if (glow) {
    g.shadowColor = glowColor;
    g.shadowBlur = glow;
  }
  rr(g, x, y, w, h, r);
  g.fillStyle = fill;
  g.fill();
  g.shadowBlur = 0;
  if (border) {
    g.lineWidth = lineWidth;
    g.strokeStyle = border;
    g.stroke();
  }
  g.restore();
}

export function vgrad(g, x, y, w, h, c1, c2) {
  const grd = g.createLinearGradient(0, y, 0, y + h);
  grd.addColorStop(0, c1);
  grd.addColorStop(1, c2);
  g.fillStyle = grd;
  g.fillRect(x, y, w, h);
}

// A cut-corner bar shape: flat left edge, angled right edge.
export function cutRect(g, x, y, w, h, cut = 10) {
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + w - cut, y);
  g.lineTo(x + w, y + h);
  g.lineTo(x, y + h);
  g.closePath();
}

export function stripe(g, x, y, w, h, color, alpha = 1, slant = 24) {
  g.save();
  g.globalAlpha = alpha;
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x + slant, y);
  g.lineTo(x + w, y);
  g.lineTo(x + w - slant, y + h);
  g.lineTo(x, y + h);
  g.closePath();
  g.fill();
  g.restore();
}

export function label(g, str, x, y, opt = {}) {
  drawText(g, str, x, y, {
    scale: opt.scale || 2,
    color: opt.color || C.text,
    align: opt.align || 'left',
    shadow: opt.shadow || null,
    alpha: opt.alpha === undefined ? 1 : opt.alpha,
    spacing: opt.spacing === undefined ? 1 : opt.spacing,
  });
}

export function chip(g, x, y, text, opt = {}) {
  const scale = opt.scale || 2;
  const w = String(text).length * 6 * scale - scale + 12;
  const h = 7 * scale + 10;
  panel(g, x, y, w, h, { fill: opt.fill || C.panel2, border: opt.border || C.edge2, r: 4 });
  label(g, text, x + w / 2, y + 5, { align: 'center', scale, color: opt.color || C.text });
  return w;
}

// Bold italic type for the front end. The bitmap font has no italic cut, so
// shear it: the top of each glyph leans forward.
export function slantText(g, str, x, y, opt = {}) {
  const scale = opt.scale || 2;
  const w = textWidth(str, scale, 1) + scale;
  let sx = x;
  if (opt.align === 'center') sx = x - w / 2;
  else if (opt.align === 'right') sx = x - w;
  g.save();
  g.translate(sx, y);
  g.transform(1, 0, -0.22, 1, 0, 0);
  drawText(g, str, 0, 0, { ...opt, align: 'left', scale });
  g.restore();
  return w;
}

// Slanted bar: flat top and bottom, edges at the same angle.
export function slantBar(g, x, y, w, h, skew = 14) {
  g.beginPath();
  g.moveTo(x + skew, y);
  g.lineTo(x + w + skew, y);
  g.lineTo(x + w, y + h);
  g.lineTo(x, y + h);
  g.closePath();
}

// Dim the whole frame behind a menu.
export function scrim(g, alpha = 0.72) {
  g.fillStyle = rgba(C.bg, alpha);
  g.fillRect(0, 0, SCREEN.w, SCREEN.h);
}

// Character portrait: use the real sprite head when the pack has one.
// Returns false when there is no sprite, so callers fall back to a code bust.
export function charBust(g, char, cx, cy, size, palette = 0) {
  const spr = char && char.sprites;
  if (!spr || !spr.anims || !spr.anims.idle || !spr.anims.idle.length) return false;
  // A GIF pack ships a ready-made head crop, so no pivot math is needed.
  if (spr.portrait) {
    const p = spr.portrait;
    const s = Math.min((size * 1.15) / p.sw, (size * 1.15) / p.sh);
    g.save();
    g.imageSmoothingEnabled = true;
    g.drawImage(
      p.img,
      p.sx,
      p.sy,
      p.sw,
      p.sh,
      Math.round(cx - (p.sw * s) / 2),
      Math.round(cy - (p.sh * s) / 2),
      Math.round(p.sw * s),
      Math.round(p.sh * s)
    );
    g.restore();
    return true;
  }
  const fr = spr.anims.idle[0];
  const sheet = spr.sheets ? spr.sheets[palette | 0] || spr.sheets[0] : fr.img;
  const pivot = spr.pivot || [spr.frameW / 2, spr.frameH - 1];
  const s = size / 68;
  g.save();
  g.imageSmoothingEnabled = true;
  g.translate(Math.round(cx), Math.round(cy));
  g.scale(s, s);
  // Put the head, not the feet, in the middle of the frame. The art is anchored
  // on the body centre, so the pivot already sits under the head.
  g.drawImage(sheet, fr.sx, fr.sy, fr.sw, fr.sh, -pivot[0], -(pivot[1] - 85), fr.sw, fr.sh);
  g.restore();
  return true;
}
