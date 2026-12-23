// HUD in HD (960x540): portraits, slanted health bars, drive chunks, timer,
// combo counter, banners, subtitles and the debug panels.
// World-space overlays (hitboxes) still use 480x270 coordinates.

import { CHUNK, MAX_METER, MAX_DRIVE, DRIVE_CHUNKS, HEALTH_MAX, GROUND_LINE, TUNE, hitStopFrames } from './config.js';
import { drawText, wrapText, textWidth } from './font.js';
import { clamp, lerp, px } from './util.js';
import { moveReadout } from './moves.js';
import { C, SCREEN, panel, vgrad, label, chip, stripe, rgba, rr, charBust, cornerMarks, hFadeLine, diamond, sparkle } from './theme.js';
import { RAINBOW } from './vfx.js';
import { registerColor } from './dialogue.js';
import { dotCapOf } from './status.js';
import { stateDefsOf, stateModAdd } from './charstate.js';

const W = SCREEN.w;
const H = SCREEN.h;

function bust(g, cx, cy, s, pal) {
  const p = pal || { body: '#f8fafb', shade: '#d7dfe5', edge: '#3a4046', joint: '#aab3ba', dark: '#7c868e' };
  g.save();
  g.fillStyle = p.body;
  g.beginPath();
  g.moveTo(cx - 40 * s, cy + 52 * s);
  g.quadraticCurveTo(cx - 34 * s, cy + 16 * s, cx - 14 * s, cy + 10 * s);
  g.lineTo(cx + 14 * s, cy + 10 * s);
  g.quadraticCurveTo(cx + 34 * s, cy + 16 * s, cx + 40 * s, cy + 52 * s);
  g.closePath();
  g.fill();
  g.strokeStyle = p.edge;
  g.lineWidth = 2;
  g.stroke();

  g.fillStyle = p.shade;
  g.fillRect(cx - 7 * s, cy - 2 * s, 14 * s, 14 * s);

  g.fillStyle = p.body;
  rr(g, cx - 18 * s, cy - 34 * s, 36 * s, 42 * s, 13 * s);
  g.fill();
  g.strokeStyle = p.edge;
  g.lineWidth = 2;
  g.stroke();

  g.fillStyle = p.dark;
  g.fillRect(cx - 11 * s, cy - 16 * s, 22 * s, 5 * s);
  g.fillStyle = p.joint;
  g.fillRect(cx - 2 * s, cy + 14 * s, 4 * s, 4 * s);
  g.restore();
}

// A small procedural stance glyph drawn inside the badge.
function drawStanceGlyph(g, cx, cy, kind, color) {
  g.save();
  g.translate(cx, cy);
  g.fillStyle = color;
  g.strokeStyle = color;
  g.lineWidth = 1.4;
  g.lineCap = 'round';
  if (kind === 'tiger') {
    // A compact leaping tiger: body, head and extended paws.
    g.beginPath();
    g.moveTo(-7, 1);
    g.quadraticCurveTo(-2, -5, 4, -4);
    g.lineTo(8, -6);
    g.lineTo(7, 0);
    g.quadraticCurveTo(4, 4, -3, 3);
    g.closePath();
    g.fill();
    g.beginPath();
    g.moveTo(4, 2);
    g.lineTo(8, 5);
    g.moveTo(-3, 2);
    g.lineTo(-7, 6);
    g.moveTo(-6, -1);
    g.quadraticCurveTo(-9, -5, -8, -7);
    g.stroke();
  } else {
    // A crane taking off: spread wings and a rising neck.
    g.beginPath();
    g.moveTo(0, 1);
    g.quadraticCurveTo(-5, -7, -9, -6);
    g.quadraticCurveTo(-5, -2, -3, 0);
    g.quadraticCurveTo(-5, 2, -6, 4);
    g.quadraticCurveTo(-2, 3, 0, 2);
    g.closePath();
    g.fill();
    g.beginPath();
    g.moveTo(0, 1);
    g.quadraticCurveTo(5, -8, 9, -7);
    g.quadraticCurveTo(5, -3, 3, 0);
    g.quadraticCurveTo(5, 2, 6, 4);
    g.quadraticCurveTo(2, 3, 0, 2);
    g.closePath();
    g.fill();
    g.beginPath();
    g.moveTo(0, 1);
    g.lineTo(2, -3);
    g.stroke();
  }
  g.restore();
}

// Four-segment rainbow resource gauge. Exported so the debug gallery can show
// the exact HUD widget at any size (x, y, w, h in HD coordinates).
// One apple pip for the basket gauge. `filled` draws a red apple with a leaf
// and a shine; an empty slot is a dark outline of the same shape. `pop` makes
// the icon swell when the apple is freshly gained.
function drawAppleIcon(g, cx, cy, r, filled, cols, pop = 0) {
  const s = 1 + pop * 0.38;
  g.save();
  g.translate(cx, cy);
  g.scale(s, s);
  if (filled) {
    g.shadowColor = cols.fill || '#e5382e';
    g.shadowBlur = 6 + pop * 8;
    // Two lobes give the apple its wide shoulders.
    g.fillStyle = cols.fill || '#e5382e';
    g.beginPath();
    g.arc(-r * 0.3, 0, r * 0.72, 0, Math.PI * 2);
    g.arc(r * 0.3, 0, r * 0.72, 0, Math.PI * 2);
    g.fill();
    g.shadowBlur = 0;
    // Lower shade so the pip reads as round.
    g.fillStyle = 'rgba(60,10,10,0.28)';
    g.beginPath();
    g.ellipse(0, r * 0.42, r * 0.72, r * 0.3, 0, 0, Math.PI * 2);
    g.fill();
    // Leaf, stem and shine.
    g.fillStyle = cols.leaf || '#7bc043';
    g.beginPath();
    g.ellipse(r * 0.42, -r * 0.9, r * 0.42, r * 0.2, -0.55, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#5a3a1c';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(0, -r * 0.55);
    g.lineTo(r * 0.12, -r * 1.08);
    g.stroke();
    g.fillStyle = cols.shine || '#ffd34d';
    g.globalAlpha = 0.85;
    g.beginPath();
    g.ellipse(-r * 0.46, -r * 0.24, r * 0.18, r * 0.32, 0.45, 0, Math.PI * 2);
    g.fill();
  } else {
    const ec = cols.empty || '#3a2418';
    g.strokeStyle = ec;
    g.lineWidth = 1.4;
    g.globalAlpha = 0.95;
    g.beginPath();
    g.arc(-r * 0.3, 0, r * 0.72, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.arc(r * 0.3, 0, r * 0.72, 0, Math.PI * 2);
    g.stroke();
    g.globalAlpha = 0.6;
    g.beginPath();
    g.ellipse(r * 0.42, -r * 0.9, r * 0.42, r * 0.2, -0.55, 0, Math.PI * 2);
    g.stroke();
  }
  g.restore();
}

// Apple-basket resource gauge: up to three apple pips in the header band above
// the health bar, plus the label. Data: resource.style === 'basket'.
export function drawBasketGauge(g, f, mirror, pop = 0, popSeg = -1) {
  if (!f || !(f.resourceMax > 0)) return;
  const def = f.resourceDef || {};
  const cols = def.colors || {};
  const max = f.resourceMax;
  const segs = Math.max(1, Math.round(def.segments || max));
  const segMax = max / segs;
  const have = clamp(f.resource, 0, max);
  const word = have <= 1e-6 ? (def.emptyText || 'EMPTY') : (def.label || 'APPLES');
  const r = 6;
  const gap = 20;
  const right = mirror ? 840 : 448;
  const baseY = 11;
  // A dark strip keeps the pips legible on bright backdrops.
  const stripW = segs * gap + 64;
  const sx = mirror ? right - stripW : right - 20 - stripW;
  g.save();
  g.fillStyle = 'rgba(8,6,4,0.34)';
  rr(g, sx, 3, stripW, 16, 4);
  g.fill();
  g.restore();
  for (let i = 0; i < segs; i++) {
    const filled = have >= (i + 1) * segMax - 1e-6;
    const cx = mirror ? right - 14 - i * gap : right - 20 - segs * gap + 8 + i * gap;
    const p = filled && i === popSeg ? pop : 0;
    drawAppleIcon(g, cx, baseY, r, filled, cols, p);
  }
  const lx = mirror ? right - 20 - segs * gap - 26 : right - 8;
  const full = have >= max - 1e-6;
  label(g, word, lx, 6, {
    scale: 1,
    align: mirror ? 'left' : 'right',
    color: full ? (cols.label || '#ffd34d') : (have <= 1e-6 ? '#d98a7a' : C.dim),
    shadow: '#000000',
  });
}

export function drawResourceGauge(g, x, y, w, h, value, max, segments = 4, mirror = false, pulse = 0, pulseSeg = -1, labelText = 'QI') {
  if (!(max > 0)) return;
  const segs = Math.max(1, Math.round(segments));
  const segMax = max / segs;
  const gap = 3;
  const step = (w - gap * (segs - 1)) / segs;
  g.save();
  // Backing plate with a crisp rim and a soft shadow.
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.6)';
  g.shadowBlur = 6;
  g.shadowOffsetY = 2;
  g.fillStyle = 'rgba(4,7,10,0.94)';
  rr(g, x - 2, y - 2, w + 4, h + 4, 3);
  g.fill();
  g.restore();
  g.strokeStyle = 'rgba(255,255,255,0.14)';
  g.lineWidth = 1;
  rr(g, x - 1.5, y - 1.5, w + 3, h + 3, 3);
  g.stroke();
  const grd = g.createLinearGradient(x, 0, x + w, 0);
  for (let i = 0; i < RAINBOW.length; i++) grd.addColorStop(i / (RAINBOW.length - 1), RAINBOW[i]);
  for (let i = 0; i < segs; i++) {
    const sx = x + i * (step + gap);
    const cell = g.createLinearGradient(0, y, 0, y + h);
    cell.addColorStop(0, '#131c24');
    cell.addColorStop(1, '#080d12');
    g.fillStyle = cell;
    g.fillRect(sx, y, step, h);
    const fill = clamp((value - i * segMax) / segMax, 0, 1);
    if (fill > 0.001) {
      const fw = Math.max(1, Math.round(step * fill));
      const fx = mirror ? sx + step - fw : sx;
      g.save();
      g.beginPath();
      g.rect(fx, y, fw, h);
      g.clip();
      g.fillStyle = grd;
      g.fillRect(x, y, w, h);
      // Gloss band, bright top line and lower shade.
      g.fillStyle = 'rgba(255,255,255,0.4)';
      g.fillRect(x, y, w, Math.max(1, Math.round(h * 0.34)));
      g.fillStyle = 'rgba(255,255,255,0.8)';
      g.fillRect(x, y, w, 1);
      g.fillStyle = 'rgba(0,0,0,0.24)';
      g.fillRect(x, y + h - 1, w, 1);
      g.restore();
    }
    g.strokeStyle = 'rgba(120,140,160,0.45)';
    g.lineWidth = 1;
    g.strokeRect(sx + 0.5, y + 0.5, step - 1, h - 1);
    if (pulse > 0.01 && i === pulseSeg) {
      g.save();
      g.globalAlpha = Math.min(1, pulse);
      g.shadowColor = '#ffffff';
      g.shadowBlur = 12;
      g.fillStyle = 'rgba(255,255,255,0.75)';
      g.fillRect(sx, y, step, h);
      g.restore();
    }
  }
  if (labelText) {
    const val = Math.round(Math.max(0, Math.min(max, value)));
    const str = `${labelText} ${val}`;
    label(g, str, mirror ? x - 7 : x + w + 7, y - 1, {
      scale: 1,
      align: mirror ? 'right' : 'left',
      color: value >= max - 0.001 ? '#ffffff' : C.dim,
    });
  }
  g.restore();
}

// Mana gauge: a bar with a number, markers at the spell costs, a drained
// flash, teleport pips with a cooldown ring, and the barrier shell icon while
// a live beam is charging. All numbers come from the pack's resource data.
export function drawManaGauge(g, x, y, w, h, f, mirror, t) {
  if (!f || !f.resourceMax) return;
  const res = f.resourceDef || {};
  const cols = res.colors || ['#4b2a9a', '#c9a6f2', '#ff9ad5', '#fff0ff'];
  const val = clamp(f.resource, 0, f.resourceMax);
  const frac = val / f.resourceMax;
  const drained = f.drainedTimer > 0;
  const flash = drained ? 0.55 + 0.45 * Math.abs(Math.sin(t * 0.45)) : 0;
  g.save();
  // Backing plate.
  g.fillStyle = 'rgba(4,7,10,0.94)';
  rr(g, x - 2, y - 2, w + 4, h + 4, 3);
  g.fill();
  g.strokeStyle = drained ? `rgba(255,120,200,${0.5 + 0.5 * flash})` : 'rgba(255,255,255,0.14)';
  g.lineWidth = 1;
  rr(g, x - 1.5, y - 1.5, w + 3, h + 3, 3);
  g.stroke();
  // Track.
  g.fillStyle = '#120b24';
  g.fillRect(x, y, w, h);
  // Fill.
  const fw = Math.round(w * frac);
  if (fw > 0) {
    const grd = g.createLinearGradient(x, 0, x + w, 0);
    grd.addColorStop(0, cols[0] || '#4b2a9a');
    grd.addColorStop(0.55, cols[1] || '#c9a6f2');
    grd.addColorStop(0.85, cols[2] || '#ff9ad5');
    grd.addColorStop(1, cols[3] || '#fff0ff');
    const fx = mirror ? x + w - fw : x;
    g.fillStyle = grd;
    g.fillRect(fx, y, fw, h);
    g.fillStyle = 'rgba(255,255,255,0.32)';
    g.fillRect(fx, y, fw, Math.max(1, Math.round(h * 0.35)));
    if (drained) {
      g.fillStyle = `rgba(255,180,240,${0.35 * flash})`;
      g.fillRect(fx, y, fw, h);
    }
  }
  // Cost markers (20, 25 and 40 on a 100 gauge).
  const marks = Array.isArray(res.markers) ? res.markers : [];
  for (const m of marks) {
    const lx = Math.round(x + (w * m) / f.resourceMax);
    g.fillStyle = 'rgba(16,8,30,0.95)';
    g.fillRect(lx - 1, y - 1, 2, h + 2);
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.fillRect(lx, y - 1, 1, h + 2);
  }
  // Number and label.
  const num = Math.round(val);
  const name = res.label || 'MANA';
  label(g, drained ? `${name} DRAINED` : `${name} ${num}`, mirror ? x - 7 : x + w + 7, y - 2, {
    scale: 1,
    align: mirror ? 'right' : 'left',
    color: drained ? `rgba(255,170,230,${0.45 + 0.55 * flash})` : '#ffffff',
  });
  // Teleport pips and cooldown ring (generic: any pack with a blink move).
  const px0 = mirror ? x - 8 : x + w + 78;
  if (f.blinkMax > 0) {
    for (let i = 0; i < f.blinkMax; i++) {
      const cx = px0 + i * 11;
      const cy = y + h / 2;
      const on = i < f.blinkCharges;
      g.save();
      g.translate(cx, cy);
      g.rotate(Math.PI / 4);
      g.fillStyle = on ? (cols[2] || '#ff9ad5') : 'rgba(60,40,90,0.9)';
      g.fillRect(-3.5, -3.5, 7, 7);
      g.strokeStyle = on ? '#fff0ff' : 'rgba(180,150,220,0.5)';
      g.lineWidth = 1;
      g.strokeRect(-3.5, -3.5, 7, 7);
      g.restore();
    }
    if (f.blinkCd > 0 && f.blinkCdMax > 0) {
      const cx = px0 + f.blinkMax * 11 + 2;
      const cy = y + h / 2;
      const k = 1 - f.blinkCd / f.blinkCdMax;
      g.strokeStyle = 'rgba(40,20,70,0.9)';
      g.lineWidth = 2.4;
      g.beginPath();
      g.arc(cx, cy, 5, 0, Math.PI * 2);
      g.stroke();
      g.strokeStyle = cols[2] || '#ff9ad5';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(cx, cy, 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
      g.stroke();
    }
  }
  // Barrier shell icon while the live beam charges.
  if (f.liveSuperCharge && f.liveSuperCharge.isBeam && f.liveSuperCharge.shellHits > 0) {
    const cx = px0 + f.blinkMax * 11 + 16;
    const cy = y + h / 2;
    g.save();
    g.translate(cx, cy);
    g.strokeStyle = '#c9a6f2';
    g.lineWidth = 1.4;
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 3;
      const px2 = Math.cos(a) * 5.5;
      const py2 = Math.sin(a) * 5.5;
      if (i === 0) g.moveTo(px2, py2);
      else g.lineTo(px2, py2);
    }
    g.closePath();
    g.stroke();
    g.fillStyle = 'rgba(201,166,242,0.35)';
    g.fill();
    g.restore();
  }
  // Size warning pulse when the gauge nears empty.
  if (!drained && frac > 0 && frac < 0.2 && res.markers && res.markers.length >= 2 && val < res.markers[0]) {
    g.globalAlpha = 0.25 + 0.2 * Math.sin(t * 0.3);
    g.strokeStyle = '#ff9ad5';
    g.lineWidth = 1.4;
    rr(g, x - 1.5, y - 1.5, w + 3, h + 3, 3);
    g.stroke();
  }
  g.restore();
}

// Sake-gourd resource gauge: an amber bar with tier lines, a sloshing fill, a
// warning pulse above the danger line, a small gourd icon and a countdown
// ring while a blackout runs. Tier name pops when the tier changes.
export function drawGourdGauge(g, x, y, w, h, f, mirror, t, pop) {
  if (!f || !(f.resourceMax > 0)) return;
  const max = f.resourceMax;
  const val = clamp(f.resource, 0, max);
  const res = f.resourceDef || {};
  const tier = f.tierDef ? f.tierDef() : null;
  const col = (tier && tier.color) || res.color || '#ffd25e';
  const name = (tier && (tier.name || tier.id)) || res.label || 'GAUGE';
  const bl = res.blackout || {};
  const warnAt = bl.warningAt === undefined ? 270 : bl.warningAt;
  const blackout = f.blackoutTimer > 0;
  const warn = val >= warnAt || blackout;
  const iconX = mirror ? x + w + 26 : x - 26;
  const cy = y + h / 2;
  g.save();
  if (warn) {
    const pulse = 0.5 + 0.5 * Math.sin(t * 0.36);
    g.save();
    g.globalAlpha = 0.28 + 0.42 * pulse;
    g.fillStyle = blackout ? '#8a4fd0' : '#ff4a3a';
    rr(g, x - 3, y - 3, w + 6, h + 6, 4);
    g.fill();
    g.restore();
  }
  // Backing plate.
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.65)';
  g.shadowBlur = 6;
  g.shadowOffsetY = 2;
  g.fillStyle = 'rgba(5,7,11,0.95)';
  rr(g, x - 2, y - 2, w + 4, h + 4, 4);
  g.fill();
  g.restore();
  g.strokeStyle = warn ? `rgba(255,140,90,${0.55 + 0.35 * Math.sin(t * 0.36)})` : 'rgba(255,225,170,0.4)';
  g.lineWidth = 1;
  rr(g, x - 1.5, y - 1.5, w + 3, h + 3, 4);
  g.stroke();
  // Fill with a gentle slosh on the surface.
  const fw = Math.round(w * val / max);
  g.save();
  rr(g, x, y, w, h, 3);
  g.clip();
  if (fw > 0) {
    const grd = g.createLinearGradient(0, y, 0, y + h);
    grd.addColorStop(0, '#fff3c4');
    grd.addColorStop(0.45, '#ffd25e');
    grd.addColorStop(1, '#c2781e');
    g.fillStyle = grd;
    const fx = mirror ? x + w - fw : x;
    g.beginPath();
    g.moveTo(fx, y + h);
    g.lineTo(fx, y + 1 + Math.sin(t * 0.09) * 1.1);
    for (let i = 0; i <= fw; i += 7) {
      g.lineTo(fx + i, y + 1 + Math.sin(t * 0.09 + i * 0.28) * 1.2 + Math.sin(t * 0.13 + i * 0.11) * 0.8);
    }
    g.lineTo(fx + fw, y + h);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.42)';
    g.fillRect(x, y + 1, w, 1);
    g.fillStyle = 'rgba(0,0,0,0.2)';
    g.fillRect(x, y + h - 1, w, 1);
  }
  g.restore();
  // Tier lines at each tier minimum (100 and 200 on a 300 gauge).
  const tiers = f.tiers ? f.tiers() : null;
  if (tiers) {
    for (const td of tiers) {
      const m = td.min || 0;
      if (m > 0 && m < max) {
        const lx = Math.round(x + (w * m) / max);
        g.fillStyle = 'rgba(30,16,10,0.92)';
        g.fillRect(lx - 1, y, 2, h);
        g.fillStyle = 'rgba(255,255,255,0.86)';
        g.fillRect(lx, y, 1, h);
      }
    }
  }
  // Gourd icon: a dark outline, a gold body and a small pale shine.
  g.save();
  for (const pass of [0, 1]) {
    g.fillStyle = pass === 0 ? '#2a1610' : (blackout ? '#8a4fd0' : col);
    g.beginPath();
    g.arc(iconX, cy + 2, 8.5 + (pass === 0 ? 1.5 : 0), 0, Math.PI * 2);
    g.arc(iconX, cy - 6, 5 + (pass === 0 ? 1.5 : 0), 0, Math.PI * 2);
    g.fill();
    g.fillRect(iconX - 2.2 - (pass === 0 ? 1.5 : 0), cy - 14 - (pass === 0 ? 1.5 : 0), 4.4 + (pass === 0 ? 3 : 0), 4 + (pass === 0 ? 1.5 : 0));
  }
  g.fillStyle = 'rgba(255,255,255,0.6)';
  g.fillRect(iconX - 4, cy - 1, 2, 3);
  // Little string around the waist.
  g.fillStyle = '#7a2d16';
  g.fillRect(iconX - 6, cy - 3, 12, 2);
  g.restore();
  // Blackout countdown ring around the gourd.
  if (blackout) {
    const frac = clamp(f.blackoutTimer / Math.max(1, bl.frames || 70), 0, 1);
    g.save();
    g.strokeStyle = '#2a1020';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(iconX, cy, 20, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = '#ff4a3a';
    g.lineWidth = 2.4;
    g.beginPath();
    g.arc(iconX, cy, 20, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
    g.stroke();
    g.restore();
  }
  // Warning mark above the bar end.
  if (warn) {
    const pulse = 0.5 + 0.5 * Math.sin(t * 0.36);
    label(g, blackout ? 'BLACKOUT!' : '!!', mirror ? x : x + w, y - 1, {
      scale: 2,
      align: mirror ? 'left' : 'right',
      color: blackout ? '#c9a6ff' : `rgba(255,${Math.round(110 + pulse * 80)},60,1)`,
      shadow: '#220808',
    });
  }
  // Tier label, popping on a change.
  const sc = pop > 0.55 ? 2 : 1;
  label(g, name, mirror ? x : x + w, y + 11, {
    scale: sc,
    align: mirror ? 'left' : 'right',
    color: pop > 0.2 ? '#ffffff' : col,
    shadow: '#140c08',
  });
  g.restore();
}

// Stance badge with icon, tint and (for a timed stance) a countdown ring.
// Warns by flickering under 120 frames and shows a glint when Flow Shift is
// ready again.
export function drawStanceBadge(g, f, mirror, t) {
  const def = f && f.stanceDef ? f.stanceDef() : null;
  if (!def) return;
  const tint = def.tint || '#ffffff';
  const cx = mirror ? 828 : 132;
  const cy = 100;
  const dim = f.stanceTransition > 0 ? 0.5 : 1;
  g.save();
  g.globalAlpha = dim;
  // Soft aura behind the badge.
  const aura = g.createRadialGradient(cx, cy, 2, cx, cy, 24);
  aura.addColorStop(0, rgba(tint, 0.3));
  aura.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = aura;
  g.fillRect(cx - 24, cy - 24, 48, 48);
  // Icon disc with a gradient fill and a glowing rim.
  const disc = g.createRadialGradient(cx - 3, cy - 4, 1, cx, cy, 12);
  disc.addColorStop(0, 'rgba(34,48,60,0.96)');
  disc.addColorStop(1, 'rgba(6,9,13,0.94)');
  g.fillStyle = disc;
  g.beginPath();
  g.arc(cx, cy, 11.5, 0, Math.PI * 2);
  g.fill();
  g.save();
  g.shadowColor = tint;
  g.shadowBlur = 8;
  g.strokeStyle = tint;
  g.lineWidth = 1.6;
  g.beginPath();
  g.arc(cx, cy, 11.5, 0, Math.PI * 2);
  g.stroke();
  g.restore();
  drawStanceGlyph(g, cx, cy, def.icon || 'crane', tint);
  // Name.
  label(g, def.name || String(f.stance || '').toUpperCase(), mirror ? cx - 16 : cx + 16, cy - 4, {
    scale: 1,
    align: mirror ? 'right' : 'left',
    color: tint,
    shadow: '#000000',
  });
  if (def.timer && f.stanceTimer > 0) {
    const frac = clamp(f.stanceTimer / def.timer, 0, 1);
    const warn = f.stanceTimer <= 120;
    const a = warn ? 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 0.95)) : 0.95;
    g.globalAlpha = 0.25 * dim;
    g.strokeStyle = '#2b3540';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(cx, cy, 15, 0, Math.PI * 2);
    g.stroke();
    g.globalAlpha = a * dim;
    g.strokeStyle = warn ? '#ff6b4a' : tint;
    g.lineWidth = 2.5;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(cx, cy, 15, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
    g.stroke();
    // Bright dot at the moving end of the timer arc.
    const endA = -Math.PI / 2 + Math.PI * 2 * frac;
    g.fillStyle = warn ? '#ffd0c0' : '#ffffff';
    g.beginPath();
    g.arc(cx + Math.cos(endA) * 15, cy + Math.sin(endA) * 15, 2, 0, Math.PI * 2);
    g.fill();
    if (warn) {
      g.globalAlpha = a;
      g.fillStyle = '#ff6b4a';
      label(g, `TIGER ${Math.max(0, Math.ceil(f.stanceTimer / 60))}S`, mirror ? cx - 16 : cx + 16, cy + 9, {
        scale: 1,
        align: mirror ? 'right' : 'left',
        color: '#ff8a6a',
      });
    }
  } else if (f.stanceTransition > 0) {
    const frac = clamp(f.stanceTransition / 18, 0, 1);
    g.globalAlpha = 0.7;
    g.strokeStyle = '#8b98a4';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(cx, cy, 15, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
    g.stroke();
  }
  // Flow Shift glint: a small white sparkle when back + SPECIAL is available.
  const cd = (f.cooldowns && f.cooldowns['412S']) || 0;
  if (cd <= 0 && f.stanceTransition <= 0) {
    const pulse = 0.5 + 0.5 * Math.sin(t * 0.16);
    const gx = mirror ? cx - 11 : cx + 11;
    const gy = cy - 11;
    g.globalAlpha = 0.35 + pulse * 0.65;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(gx, gy - 4);
    g.lineTo(gx + 1.3, gy - 1.3);
    g.lineTo(gx + 4, gy);
    g.lineTo(gx + 1.3, gy + 1.3);
    g.lineTo(gx, gy + 4);
    g.lineTo(gx - 1.3, gy + 1.3);
    g.lineTo(gx - 4, gy);
    g.lineTo(gx - 1.3, gy - 1.3);
    g.closePath();
    g.fill();
  }
  g.restore();
}

export class HUD {
  constructor() {
    this.t1 = HEALTH_MAX;
    this.t2 = HEALTH_MAX;
    this.sub = null;
    this.comboPop = 0;
    this.resPulse = { p1: 0, p2: 0 };
    this.resPulseSeg = { p1: -1, p2: -1 };
    this.resSegs = { p1: 0, p2: 0 };
    // Tiered resource widgets: label pop and the last tier seen per side.
    this.tierPop = { p1: 0, p2: 0 };
    this.tierLast = { p1: -1, p2: -1 };
    // Portrait state per side, set by a tagged line (sweet/wicked).
    this.reg = { p1: null, p2: null };
    // Flow-window chain counter per side (data-driven parkour widgets).
    this.flowHud = { p1: { prev: 0, n: 0 }, p2: { prev: 0, n: 0 } };
    this.frame = 0;
  }

  update(game) {
    this.frame = game.frame || 0;
    this.t1 = lerp(this.t1, game.p1 ? game.p1.health : HEALTH_MAX, 0.055);
    this.t2 = lerp(this.t2, game.p2 ? game.p2.health : HEALTH_MAX, 0.055);
    if (game.combo.hits > 1 && game.combo.timer > 0) this.comboPop = Math.min(1, this.comboPop + 0.16);
    else this.comboPop = Math.max(0, this.comboPop - 0.12);
    for (const side of ['p1', 'p2']) {
      const f = game[side];
      const segs = f && f.resourceMax ? (f.resourceDef && f.resourceDef.segments) || 4 : 0;
      if (segs > 0) {
        const segMax = f.resourceMax / segs;
        const n = Math.min(segs, Math.floor(f.resource / segMax + 1e-6));
        if (n > this.resSegs[side]) {
          this.resPulse[side] = 1;
          this.resPulseSeg[side] = n - 1;
        }
        this.resSegs[side] = n;
      } else {
        this.resSegs[side] = 0;
      }
      this.resPulse[side] *= 0.86;
      if (this.resPulse[side] < 0.02) this.resPulse[side] = 0;
      // Tier change: pop the tier label for a moment.
      const ti = f && f.tiers && f.tiers() ? f.tierIndex() : -1;
      if (ti < 0) {
        this.tierLast[side] = -1;
      } else if (this.tierLast[side] !== ti) {
        if (this.tierLast[side] !== -1) this.tierPop[side] = 1;
        this.tierLast[side] = ti;
      }
      this.tierPop[side] = Math.max(0, this.tierPop[side] * 0.9 - 0.004);
    }
  }

  setSubtitle(speaker, text, color, register = null, side = null) {
    this.sub = { speaker, text, color: color || '#ffffff', register: register || null };
    if (side && register) this.reg[side] = String(register).toLowerCase();
  }

  clearSubtitle() {
    this.sub = null;
    this.reg = { p1: null, p2: null };
  }

  // ------------------------------------------------------------------ frame

  draw(g, game) {
    const p1 = game.p1;
    const p2 = game.p2;
    if (!p1 || !p2) return;

    // Red rippling tint on the side of a disoriented fighter, under the HUD.
    this.mirrorTint(g, p1, false, game.frame || 0);
    this.mirrorTint(g, p2, true, game.frame || 0);
    this.scrim(g);
    this.portrait(g, 20, 16, 84, 84, game, false);
    this.portrait(g, W - 104, 16, 84, 84, game, true);

    this.healthBar(g, 120, 26, 328, 22, p1.health, this.t1, false, p1.maxHealth);
    this.healthBar(g, 512, 26, 328, 22, p2.health, this.t2, true, p2.maxHealth);

    // The guard gauge sits right under the health, so a break is easy to read.
    this.guardBar(g, 120, 51, 328, 3, p1.guard, false, p1.guardMax);
    this.guardBar(g, 512, 51, 328, 3, p2.guard, true, p2.guardMax);

    label(g, p1.char.name, 120, 56, { scale: 2, color: C.text });
    label(g, p2.char.name, 840, 56, { scale: 2, align: 'right', color: C.text });

    // A pack with a blood gauge puts it right above the health, so the
    // THIRST reads as part of the fighter, not another meter.
    this.bloodBar(g, 120, 14, 328, 4, p1, false);
    this.bloodBar(g, 512, 14, 328, 4, p2, true);
    // A pack with a resource gauge gets four rainbow segments above health.
    this.resourceBar(g, p1, false);
    this.resourceBar(g, p2, true);
    // Brief cooldown icons for moves with a whiffHud block (a whiffed lasso).
    this.whiffCooldown(g, p1, false);
    this.whiffCooldown(g, p2, true);
    // Stance badge (icon, tint, timer ring and a ready glint for Flow Shift).
    drawStanceBadge(g, p1, false, game.frame || 0);
    drawStanceBadge(g, p2, true, game.frame || 0);

    this.driveBar(g, 120, 73, 268, 12, p1, false, game.frame || 0);
    this.driveBar(g, 572, 73, 268, 12, p2, true, game.frame || 0);

    // A spell queue pack gets its next element in the header, right of the name.
    this.elementChip(g, p1, false);
    this.elementChip(g, p2, true);
    // Status pips (chill and friends), one row per side.
    this.statusPips(g, p1, 120, 88, false);
    this.statusPips(g, p2, 840, 88, true);
    // Damage-over-time pips (burn and friends): stacks, cap and remaining time.
    this.burnPips(g, p1, 120, 100, false);
    this.burnPips(g, p2, 840, 100, true);
    // Character state badge (armed / active / spent), read from the pack.
    this.stateHud(g, p1, false, game, game.frame || 0);
    this.stateHud(g, p2, true, game, game.frame || 0);
    // Parkour widgets: D button, air budget pips and the FLOW chain counter.
    this.parkourHud(g, p1, 'p1', false, game, game.frame || 0);
    this.parkourHud(g, p2, 'p2', true, game, game.frame || 0);
    // A minion pack shows how many allies are up and how long until the next.
    // A spirit pack gets its own pip row and state label instead.
    if (p1.char.familiars && p1.char.familiars.kind === 'spirit') this.spiritPips(g, p1, 338, 88, false);
    else this.dollPips(g, p1, 338, 88, false);
    if (p2.char.familiars && p2.char.familiars.kind === 'spirit') this.spiritPips(g, p2, 622, 88, true);
    else this.dollPips(g, p2, 622, 88, true);
    // Garden widgets: plant slots, seed selector, bouquet, glide ring and the
    // Tea Bell cooldown ring. Only packs with that data draw them.
    this.gardenHud(g, p1, false, game, game.frame || 0);
    this.gardenHud(g, p2, true, game, game.frame || 0);

    this.timer(g, game);
    this.combo(g, game);
    // Super meter sits in the bottom corners, like a classic super art gauge.
    this.superBar(g, p1, false, game.frame || 0);
    this.superBar(g, p2, true, game.frame || 0);
    // Magazine widgets (ammo, reload ring, decoy and gaze icons). Only packs
    // with ammo data draw them.
    this.ammoHud(g, p1, false, game, game.frame || 0);
    this.ammoHud(g, p2, true, game, game.frame || 0);
    // The arcade score sits in the bottom corner, out of the fight.
    if (game.matchMode === 'arcade' && game.arcade) {
      label(g, `SCORE ${String(game.arcade.score || 0).padStart(6, '0')}`, W - 22, H - 30, {
        scale: 2,
        align: 'right',
        color: C.accent,
        shadow: '#000000',
      });
    }
    if (game.banner) this.banner(g, game);
    if (this.sub) this.subtitle(g, this.sub);

    if (game.flags.frames && game.mode === 'fight') this.framePanel(g, game);
    if (game.flags.moveList) this.moveList(g, game);
    if (game.settings && game.settings.inputHistory && (game.matchMode === 'training' || game.matchMode === 'tutorial')) {
      this.history(g, game);
    }
    if (game.showTrials && game.matchMode === 'training') this.trials(g);

    if (game.mode === 'fight' && !this.sub && !game.flags.moveList && !game.cinematic) this.hints(g, game);
  }

  // Rippling red tint over the half of the screen owned by a disoriented
  // fighter. Rendered under the HUD so the readouts stay clear.
  mirrorTint(g, f, mirror, t) {
    if (!f || !(f.mirrorTimer > 0)) return;
    const col = (f.mirrorDef && f.mirrorDef.color) || '#ff4a5e';
    const x0 = mirror ? W / 2 : 0;
    const w = W / 2;
    const k = Math.min(1, f.mirrorTimer / 30);
    g.save();
    const grd = g.createLinearGradient(mirror ? W : 0, 0, mirror ? W / 2 : W / 2, 0);
    grd.addColorStop(0, rgba(col, 0.22 * k));
    grd.addColorStop(1, rgba(col, 0));
    g.fillStyle = grd;
    g.fillRect(x0, 0, w, H);
    g.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const p = ((t * 0.022 + i / 4) % 1);
      const r = 40 + p * 300;
      g.globalAlpha = (1 - p) * 0.28 * k;
      g.strokeStyle = i % 2 ? '#ffffff' : col;
      g.beginPath();
      g.arc(mirror ? W - 40 : 40, H - 70, r, 0, Math.PI * 2);
      g.stroke();
    }
    g.restore();
  }

  // Magazine HUD for ammo packs. Kept compact: one row of 6 bullet pips with
  // the count (or EMPTY), and one small row of icons for decoy and gaze. A
  // reload ring with the active window arc replaces the count while reloading.
  ammoHud(g, f, mirror, game, t) {
    if (!f || !f.ammo || !f.ammoDef) return;
    const def = f.ammoDef;
    const max = def.max || 6;
    const n = f.ammo.count;
    const lun = f.ammo.lunatic || 0;
    const move = f.state === 'attack' ? f.move : null;
    const reloading = !!(move && move.reload);
    const pw = 13;
    const ph = 5;
    const gap = 3;
    const total = max * (pw + gap) - gap;
    const x0 = mirror ? W - 24 - total : 24;
    const y = H - 92;
    const slide = reloading ? Math.max(0, 1 - f.moveFrame / 6) * 10 : 0;
    const bx = x0 + (mirror ? slide : -slide);
    const align = mirror ? 'right' : 'left';
    // Bullet pips: pale gold rounds, red lunatic rounds, dark empty slots.
    const low = n > 0 && n <= 2;
    const lowFlash = low ? 0.55 + 0.45 * Math.sin(t * 0.24) : 1;
    for (let i = 0; i < max; i++) {
      const px0 = bx + i * (pw + gap);
      const on = i < n;
      const isLun = on && i >= n - lun;
      g.save();
      if (on) {
        g.globalAlpha = low ? 0.55 + 0.45 * lowFlash : 1;
        g.shadowColor = isLun ? '#ff2b45' : '#ffd6e7';
        g.shadowBlur = isLun ? 7 + 3 * Math.sin(t * 0.3) : 4;
        g.fillStyle = isLun ? '#ff2b45' : '#f2c14e';
        g.beginPath();
        g.moveTo(px0, y + 1);
        g.lineTo(px0 + 2, y);
        g.lineTo(px0 + pw, y);
        g.lineTo(px0 + pw, y + ph - 1);
        g.lineTo(px0 + pw - 2, y + ph);
        g.lineTo(px0, y + ph);
        g.closePath();
        g.fill();
        g.shadowBlur = 0;
        g.fillStyle = isLun ? '#ffd0d6' : '#fff7e2';
        g.fillRect(px0 + 2, y + 1, pw - 4, 2);
      } else {
        g.fillStyle = 'rgba(10,6,12,0.75)';
        g.fillRect(px0, y, pw, ph);
        g.strokeStyle = n === 0 ? '#ff5a6e' : C.edge;
        g.lineWidth = 1;
        g.strokeRect(px0 + 0.5, y + 0.5, pw - 1, ph - 1);
      }
      g.restore();
    }
    // Lunatic underline.
    if (lun > 0) {
      g.save();
      g.globalAlpha = 0.75 + 0.25 * Math.sin(t * 0.3);
      g.fillStyle = '#ff2b45';
      g.fillRect(mirror ? bx : bx, y + ph + 2, total, 1);
      g.restore();
    }
    const tx = mirror ? bx - 8 : bx + total + 8;
    if (reloading) {
      // Reload ring with the active window arc and a moving hand.
      const spec = move.reload === true ? {} : move.reload || {};
      const R = def.reload || {};
      const win = spec.window || R.window || [22, 31];
      const info = f.reloadInfo || {};
      const cx = mirror ? tx - 7 : tx + 7;
      const cy = y + 3;
      const r = 8;
      const frac = Math.min(1, (f.moveFrame + 1) / Math.max(1, move.total));
      const w0 = win[0] / Math.max(1, move.total);
      const w1 = Math.min(1, (win[1] + 1) / Math.max(1, move.total));
      g.save();
      g.lineWidth = 2;
      g.strokeStyle = 'rgba(255,255,255,0.22)';
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.stroke();
      g.strokeStyle = info.result === 'jam' ? '#8c959d' : info.flash ? '#7fe8ff' : '#ffd25e';
      g.shadowColor = g.strokeStyle;
      g.shadowBlur = 6;
      g.beginPath();
      g.arc(cx, cy, r, -Math.PI / 2 + w0 * Math.PI * 2, -Math.PI / 2 + w1 * Math.PI * 2);
      g.stroke();
      g.shadowBlur = 0;
      g.strokeStyle = info.result === 'perfect' ? '#ffe98a' : '#ffd6e7';
      g.beginPath();
      g.arc(cx, cy, r - 4, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
      g.stroke();
      const buf = spec.buffer === undefined ? (R.buffer === undefined ? 3 : R.buffer) : spec.buffer;
      const inside = f.moveFrame >= win[0] - buf && f.moveFrame <= win[1];
      g.fillStyle = info.result === 'perfect' ? '#ffe98a' : info.result === 'jam' ? '#8c959d' : inside ? '#ffffff' : '#ffd6e7';
      g.beginPath();
      g.arc(cx, cy, 2.2, 0, Math.PI * 2);
      g.fill();
      g.restore();
    } else {
      label(g, n === 0 ? 'EMPTY' : `${n}/${max}`, tx, y, {
        scale: 1,
        color: n === 0 ? '#ff5a6e' : lun > 0 ? '#ff5a6e' : C.dim,
        align,
        shadow: '#000000',
      });
    }
    // Icon row: decoy (purple), gaze (red eye) and disorient countdown (red
    // rings) when it is on this fighter. No text labels except the timer.
    const iy = y + 19;
    let ix = mirror ? x0 + total - 6 : x0 + 6;
    const nextX = () => {
      const cx = ix;
      ix += mirror ? -17 : 17;
      return cx;
    };
    if (f.char.decoy && f.char.moves && f.char.moves['214S']) {
      const cx = nextX();
      const live = game.decoys ? game.decoys.find((d) => !d.dead && d.owner === f && d.kind !== 'clone') : null;
      const cd = f.decoyCd || 0;
      const maxCd = (f.char.decoy && f.char.decoy.cooldown) || 120;
      g.save();
      g.lineWidth = 1.5;
      g.fillStyle = live ? 'rgba(201,166,242,0.55)' : 'rgba(10,6,12,0.8)';
      g.strokeStyle = live ? '#e6d4ff' : cd > 0 ? '#5a5560' : '#c9a6f2';
      if (live) {
        g.shadowColor = '#c9a6f2';
        g.shadowBlur = 5;
      }
      g.beginPath();
      g.arc(cx, iy, 5, 0, Math.PI * 2);
      g.fill();
      g.shadowBlur = 0;
      g.stroke();
      if (cd > 0) {
        g.strokeStyle = '#ff5a6e';
        g.beginPath();
        g.arc(cx, iy, 5, -Math.PI / 2, -Math.PI / 2 + Math.min(1, cd / maxCd) * Math.PI * 2);
        g.stroke();
      } else if (!live) {
        g.fillStyle = '#c9a6f2';
        g.beginPath();
        g.arc(cx, iy, 1.6, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
    }
    if (f.char.moves && f.char.moves['421S']) {
      const cx = nextX();
      const gazeMove = f.char.moves['421S'];
      const cost = gazeMove.cost === undefined ? 100 : gazeMove.cost;
      const hasMeter = (f.meter || 0) >= cost;
      const selfDis = (f.mirrorTimer || 0) > 0;
      const gazeUp = game.projectiles ? game.projectiles.some((p) => !p.dead && p.owner === f && p.def && (p.def.unique === 'gaze' || p.def.capTag === 'gaze')) : false;
      const ready = hasMeter && !selfDis && !gazeUp;
      g.save();
      g.strokeStyle = ready ? '#ff4a5e' : '#5a5560';
      g.fillStyle = ready ? 'rgba(255,74,94,0.35)' : 'rgba(10,6,12,0.8)';
      g.lineWidth = 1.5;
      if (ready) {
        g.shadowColor = '#ff2b45';
        g.shadowBlur = 5;
      }
      g.beginPath();
      g.ellipse(cx, iy, 5.5, 3.4, 0, 0, Math.PI * 2);
      g.fill();
      g.shadowBlur = 0;
      g.stroke();
      g.fillStyle = ready ? '#ff2b45' : '#5a5560';
      g.beginPath();
      g.arc(cx, iy, 1.6, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    if (f.mirrorTimer > 0) {
      const cx = nextX();
      const col = (f.mirrorDef && f.mirrorDef.color) || '#ff4a5e';
      g.save();
      g.strokeStyle = col;
      g.lineWidth = 1.5;
      for (let i = 0; i < 2; i++) {
        g.beginPath();
        g.ellipse(cx, iy, 2.5 + i * 3, 1.5 + i * 1.8, 0, 0, Math.PI * 2);
        g.stroke();
      }
      g.restore();
      label(g, `${(f.mirrorTimer / 60).toFixed(1)}s`, mirror ? cx - 10 : cx + 10, iy - 3, {
        scale: 1,
        color: '#ff8a97',
        align: mirror ? 'right' : 'left',
        shadow: '#000000',
      });
    }
  }

  scrim(g) {
    // A defined header band, not a smear: solid behind the bars, then a short fade.
    const grd = g.createLinearGradient(0, 0, 0, 100);
    grd.addColorStop(0, 'rgba(4,6,9,0.97)');
    grd.addColorStop(0.78, 'rgba(4,6,9,0.92)');
    grd.addColorStop(1, 'rgba(4,6,9,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, W, 100);
    // A soft glow sits under the centre of the bar, behind the clock.
    const cg = g.createRadialGradient(W / 2, 40, 4, W / 2, 40, 120);
    cg.addColorStop(0, 'rgba(47,214,230,0.10)');
    cg.addColorStop(1, 'rgba(47,214,230,0)');
    g.fillStyle = cg;
    g.fillRect(W / 2 - 120, 0, 240, 88);
    hFadeLine(g, 0, 88, W, C.accent2, 0.35);
    g.fillStyle = rgba(C.accent, 0.4);
    g.fillRect(0, 89, W, 1);
    const bot = g.createLinearGradient(0, H - 72, 0, H);
    bot.addColorStop(0, 'rgba(4,6,9,0)');
    bot.addColorStop(1, 'rgba(4,6,9,0.74)');
    g.fillStyle = bot;
    g.fillRect(0, H - 72, W, 72);
    hFadeLine(g, 0, H - 72, W, C.accent2, 0.18);
  }

  portrait(g, x, y, w, h, game, mirror) {
    const ch = mirror ? game.p2.char : game.p1.char;
    const pal = ch.palette;
    const sideColor = mirror ? C.hot : C.accent2;
    const t = (game.frame || 0) * 0.02;
    panel(g, x, y, w, h, { fill: '#0d1319', border: rgba(sideColor, 0.75), r: 7, glow: 10, glowColor: sideColor, lineWidth: 2 });
    g.save();
    rr(g, x + 2, y + 2, w - 4, h - 4, 6);
    g.clip();
    vgrad(g, x, y, w, h, rgba(sideColor, 0.26), 'rgba(0,0,0,0)');
    // Diagonal stripes.
    g.globalAlpha = 0.09;
    g.fillStyle = sideColor;
    for (let i = -h; i < w; i += 16) {
      g.beginPath();
      g.moveTo(x + i, y + h);
      g.lineTo(x + i + 7, y + h);
      g.lineTo(x + i + 7 + h, y);
      g.lineTo(x + i + h, y);
      g.closePath();
      g.fill();
    }
    // Slow light sweep across the glass.
    const sweep = ((t * 0.6) % 1) * (w + 60) - 30;
    const sg = g.createLinearGradient(sweep, 0, sweep + 26, 0);
    sg.addColorStop(0, 'rgba(255,255,255,0)');
    sg.addColorStop(0.5, 'rgba(255,255,255,0.12)');
    sg.addColorStop(1, 'rgba(255,255,255,0)');
    g.globalAlpha = 1;
    g.fillStyle = sg;
    g.fillRect(x, y, w, h);
    // Dark floor fade behind the bust.
    const fl = g.createLinearGradient(0, y + h * 0.55, 0, y + h);
    fl.addColorStop(0, 'rgba(0,0,0,0)');
    fl.addColorStop(1, 'rgba(0,0,0,0.5)');
    g.fillStyle = fl;
    g.fillRect(x, y, w, h);
    const side = mirror ? game.p2 : game.p1;
    const reg = this.reg[mirror ? 'p2' : 'p1'];
    if (!charBust(g, ch, x + w / 2, y + h * 0.5, w * 1.15, side.palette || 0, reg))
      bust(g, x + w / 2, y + h * 0.56, w / 96, pal);
    g.restore();
    // Side accent strip and corner marks.
    g.fillStyle = sideColor;
    g.fillRect(x + 12, y + h - 4, w - 24, 2);
    cornerMarks(g, x + 4, y + 4, w - 8, h - 8, rgba(sideColor, 0.7), 9, 1.5, 0.9);
    label(g, mirror ? 'P2' : 'P1', x + 8, y + 7, { scale: 1, color: sideColor });
  }

  // The next element in a pack's queue, plus the order that follows it.
  elementChip(g, f, mirror) {
    const list = f.elements;
    if (!list || !list.length) return;
    const idx = f.elementIndex % list.length;
    const el = list[idx];
    const c = el.color || C.accent2;
    const w = 134;
    const x = mirror ? 512 : 448 - w;
    panel(g, x, 56, w, 15, { fill: 'rgba(8,11,16,0.82)', border: C.edge, r: 3 });
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(x + 9, 59.5);
    g.lineTo(x + 13, 63.5);
    g.lineTo(x + 9, 67.5);
    g.lineTo(x + 5, 63.5);
    g.closePath();
    g.fill();
    label(g, 'NEXT', x + 18, 59, { scale: 1, color: 'rgba(255,255,255,0.5)' });
    label(g, el.name, x + 47, 59, { scale: 1, color: c });
    for (let i = 0; i < list.length; i++) {
      g.fillStyle = i === idx ? c : 'rgba(255,255,255,0.18)';
      g.fillRect(x + 84 + i * 8, 62, 5, 3);
    }
  }

  healthBar(g, x, y, w, h, value, trail, mirror, max) {
    const top = max || HEALTH_MAX;
    const v = clamp(value / top, 0, 1);
    const tr = clamp(trail / top, 0, 1);
    const fw = Math.round(w * v);
    const tw = Math.round(w * tr);
    const low = v <= 0.25;
    const t = this.frame || 0;
    g.save();
    // Outer plate with a soft shadow, then a beveled metal frame.
    g.shadowColor = 'rgba(0,0,0,0.6)';
    g.shadowBlur = 8;
    g.shadowOffsetY = 2;
    g.fillStyle = '#05080b';
    rr(g, x - 3, y - 3, w + 6, h + 6, 4);
    g.fill();
    g.shadowBlur = 0;
    g.shadowOffsetY = 0;
    const frame = g.createLinearGradient(0, y - 3, 0, y + h + 3);
    frame.addColorStop(0, '#788897');
    frame.addColorStop(0.5, '#3b4753');
    frame.addColorStop(1, '#182028');
    g.strokeStyle = frame;
    g.lineWidth = 2;
    rr(g, x - 2.5, y - 2.5, w + 5, h + 5, 4);
    g.stroke();
    // Inner track.
    const track = g.createLinearGradient(0, y, 0, y + h);
    track.addColorStop(0, '#2a1014');
    track.addColorStop(1, '#150a0c');
    g.fillStyle = track;
    g.fillRect(x, y, w, h);
    // Damage trail with a bright leading edge.
    if (tw > fw) {
      const tg = g.createLinearGradient(0, y, 0, y + h);
      tg.addColorStop(0, '#fff3c0');
      tg.addColorStop(0.5, C.accent);
      tg.addColorStop(1, '#b06a1a');
      g.fillStyle = tg;
      if (mirror) g.fillRect(x + w - tw, y, tw - fw, h);
      else g.fillRect(x + fw, y, tw - fw, h);
      g.fillStyle = 'rgba(255,255,255,0.75)';
      if (mirror) g.fillRect(x + w - fw - 2, y, 2, h);
      else g.fillRect(x + fw, y, 2, h);
    }
    // Live health: gradient, gloss band, bright top edge and lower shade.
    if (fw > 0) {
      g.save();
      g.beginPath();
      g.rect(mirror ? x + w - fw : x, y, fw, h);
      g.clip();
      const grd = g.createLinearGradient(0, y, 0, y + h);
      grd.addColorStop(0, '#ff9a78');
      grd.addColorStop(0.4, '#e5452e');
      grd.addColorStop(0.78, '#b52415');
      grd.addColorStop(1, '#7d150a');
      g.fillStyle = grd;
      g.fillRect(x, y, w, h);
      const gloss = g.createLinearGradient(0, y, 0, y + h * 0.52);
      gloss.addColorStop(0, 'rgba(255,255,255,0.42)');
      gloss.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gloss;
      g.fillRect(x, y, w, h * 0.52);
      g.fillStyle = 'rgba(255,255,255,0.6)';
      g.fillRect(x, y, w, 1.5);
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.fillRect(x, y + h - 2, w, 2);
      // A slow glint travels along healthy health.
      if (!low) {
        const gx = x - 60 + ((t * 1.8) % (w + 120));
        const shine = g.createLinearGradient(gx, 0, gx + 46, 0);
        shine.addColorStop(0, 'rgba(255,255,255,0)');
        shine.addColorStop(0.5, 'rgba(255,255,255,0.18)');
        shine.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = shine;
        g.fillRect(x, y, w, h);
      }
      g.restore();
    }
    // Segment ticks: dark notch with a light catch on the far side.
    for (let i = 1; i < 10; i++) {
      const tx = Math.round(x + (w * i) / 10);
      g.fillStyle = 'rgba(0,0,0,0.32)';
      g.fillRect(tx, y, 1, h);
      g.fillStyle = 'rgba(255,255,255,0.1)';
      g.fillRect(tx + 1, y, 1, h);
    }
    // Inner bevel line.
    g.strokeStyle = 'rgba(255,255,255,0.2)';
    g.lineWidth = 1;
    g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    // End cap in the side colour.
    g.fillStyle = rgba(mirror ? C.hot : C.accent2, 0.85);
    if (mirror) g.fillRect(x + w - 3, y - 3, 3, h + 6);
    else g.fillRect(x, y - 3, 3, h + 6);
    // Low health: pulsing red rim.
    if (low) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 0.3);
      g.save();
      g.globalAlpha = 0.25 + pulse * 0.3;
      g.shadowColor = C.hot;
      g.shadowBlur = 16;
      g.strokeStyle = C.hot;
      g.lineWidth = 2;
      rr(g, x - 2.5, y - 2.5, w + 5, h + 5, 4);
      g.stroke();
      g.restore();
    }
    g.restore();
  }

  guardBar(g, x, y, w, h, value, mirror, max) {
    const top = max || TUNE.guardMax;
    const v = clamp((value || 0) / top, 0, 1);
    const t = this.frame || 0;
    g.save();
    // A dark gap keeps this gauge apart from the health bar above it.
    px(g, x, y - 1, w, 1, '#05080b');
    g.fillStyle = '#0b1218';
    g.fillRect(x, y, w, h + 1);
    if (v > 0.002) {
      const fw = Math.max(1, Math.round(w * v));
      const bx = mirror ? x + w - fw : x;
      const high = v >= 0.85;
      const pulse = 0.6 + 0.4 * Math.sin(t * 0.35);
      const grd = g.createLinearGradient(0, y, 0, y + h);
      if (high) {
        grd.addColorStop(0, '#ffffff');
        grd.addColorStop(0.5, '#eaffff');
        grd.addColorStop(1, '#9adfe8');
      } else {
        grd.addColorStop(0, '#b6f6ff');
        grd.addColorStop(0.5, C.accent2);
        grd.addColorStop(1, '#127a8c');
      }
      g.fillStyle = grd;
      g.fillRect(bx, y, fw, h + 1);
      g.fillStyle = 'rgba(255,255,255,0.55)';
      g.fillRect(bx, y, fw, 1);
      // Bright cap at the growing end.
      g.fillStyle = high ? '#ffffff' : '#d6fbff';
      if (mirror) g.fillRect(bx, y, 2, h + 1);
      else g.fillRect(bx + fw - 2, y, 2, h + 1);
      if (high) {
        g.save();
        g.globalAlpha = pulse * 0.7;
        g.shadowColor = '#ffffff';
        g.shadowBlur = 8;
        g.fillStyle = '#ffffff';
        g.fillRect(bx, y, fw, h + 1);
        g.restore();
      }
    }
    // Chunk ticks for a larger guard maximum.
    if (Math.abs(top - TUNE.guardMax) > 0.001) {
      const chunks = Math.round(top / 25);
      g.fillStyle = 'rgba(0,0,0,0.5)';
      for (let i = 1; i < chunks; i++) g.fillRect(Math.round(x + (w * i) / chunks), y, 1, h + 1);
    }
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.fillRect(x, y + h + 1, w, 1);
    g.restore();
  }

  resourceBar(g, f, mirror) {
    if (!f || !f.resourceMax) return;
    const side = mirror ? 'p2' : 'p1';
    // A mana gauge: a bar with cost markers, a number, teleport pips, a
    // cooldown ring, a drained flash and the beam barrier shell icon.
    if (f.resourceDef && f.resourceDef.style === 'mana') {
      drawManaGauge(g, mirror ? 572 : 120, 10, 268, 8, f, mirror, this.frame || 0);
      return;
    }
    // A tiered gauge in gourd style gets the full sake-gourd widget.
    if (f.resourceDef && f.resourceDef.style === 'gourd') {
      drawGourdGauge(g, mirror ? 582 : 150, 8, 228, 8, f, mirror, this.frame || 0, this.tierPop[side] || 0);
      return;
    }
    // An apple basket: three apple pips that fill and pop.
    if (f.resourceDef && f.resourceDef.style === 'basket') {
      drawBasketGauge(g, f, mirror, this.resPulse[side] || 0, this.resPulseSeg[side]);
      return;
    }
    const segs = (f.resourceDef && f.resourceDef.segments) || 4;
    drawResourceGauge(
      g,
      mirror ? 572 : 120,
      11,
      268,
      6,
      f.resource,
      f.resourceMax,
      segs,
      mirror,
      this.resPulse[side],
      this.resPulseSeg[side],
      (f.resourceDef && f.resourceDef.label) || 'QI'
    );
  }

  // Brief cooldown markers for moves with a `whiffHud` block. The fighter
  // stores frames left in moveCd[id]; the icon shows a small rope loop and a
  // shrinking bar with the move label. Only packs with whiffHud data draw it.
  whiffCooldown(g, f, mirror) {
    if (!f || !f.moveCd || !f.char || !f.char.moves) return;
    const ids = Object.keys(f.moveCd);
    if (!ids.length) return;
    const farm = (f.char.vfxProfile && f.char.vfxProfile.farm) || {};
    const col = farm.rope || '#e8c06a';
    let slot = 0;
    for (const id of ids) {
      const left = f.moveCd[id] | 0;
      if (left <= 0) continue;
      const m = f.char.moves[id];
      const wh = m && m.whiffHud;
      if (!wh) continue;
      if (slot > 1) break;
      const total = Math.max(1, wh.frames || 45);
      const frac = clamp(left / total, 0, 1);
      const bx = (mirror ? 708 : 250) + slot * 80;
      const cy = 11;
      // Rope loop icon.
      g.save();
      g.fillStyle = 'rgba(8,6,4,0.34)';
      rr(g, bx, 3, 74, 16, 4);
      g.fill();
      g.strokeStyle = col;
      g.lineWidth = 1.6;
      g.beginPath();
      g.ellipse(bx + 9, cy - 1, 5, 3.6, 0, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.moveTo(bx + 13, cy + 1);
      g.quadraticCurveTo(bx + 16, cy + 4, bx + 19, cy + 2);
      g.stroke();
      // Shrinking cooldown bar.
      g.fillStyle = 'rgba(0,0,0,0.55)';
      g.fillRect(bx + 23, cy - 3, 28, 5);
      g.fillStyle = left / total > 0.35 ? col : '#d98a7a';
      g.fillRect(bx + 23, cy - 3, Math.round(28 * frac), 5);
      g.restore();
      label(g, wh.label || id, bx + 54, 6, { scale: 1, color: C.dim, shadow: '#000000' });
      slot++;
    }
  }

  // Pips for a pack's first status: filled ones are stacks, empty ones are
  // the stacks still to come. A frozen foe shows all pips lit.
  statusPips(g, f, x, y, mirror) {
    // The book grows when a foe is first hit by a status, so no pack needs to
    // list its rival's statuses.
    const book = f && f.statusBook;
    // Damage-over-time statuses draw in their own row (burnPips).
    const def = book && book.defs && book.defs.find((d) => d && d.kind !== 'dot');
    if (!def) return;
    const max = def.max || 3;
    let n = book.stacks[def.id] || 0;
    if (f.state === 'frozen') n = max;
    const c = def.color || '#bfefff';
    const size = 5;
    const gap = 4;
    const total = max * (size + gap) - gap;
    const left = mirror ? x - total : x;
    // The name sits outside the pips, never on top of them.
    const lx = mirror ? x - total - 8 : x + total + 8;
    label(g, def.name, lx, y, {
      scale: 1,
      color: n ? c : C.dim2,
      align: mirror ? 'right' : 'left',
    });
    if (f.freezeImmune > 0) {
      label(g, 'IMMUNE', mirror ? lx - 44 : lx + 44, y, {
        scale: 1,
        color: C.dim2,
        align: mirror ? 'right' : 'left',
      });
    }
    for (let i = 0; i < max; i++) {
      const px = left + i * (size + gap);
      if (i < n) {
        g.save();
        g.shadowColor = c;
        g.shadowBlur = 6;
        g.fillStyle = c;
        g.fillRect(px, y, size, size);
        g.restore();
        g.fillStyle = 'rgba(255,255,255,0.75)';
        g.fillRect(px, y, size, 1);
        g.fillStyle = 'rgba(0,0,0,0.22)';
        g.fillRect(px, y + size - 1, size, 1);
      } else {
        g.strokeStyle = C.edge;
        g.lineWidth = 1;
        g.strokeRect(px + 0.5, y + 0.5, size - 1, size - 1);
      }
    }
  }

  // Small flame mark for state and parkour widgets. Pack colours only.
  flameGlyph(g, cx, cy, r, col, glow = 0) {
    g.save();
    if (glow) {
      g.shadowColor = col;
      g.shadowBlur = glow;
    }
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(cx, cy - r * 1.5);
    g.quadraticCurveTo(cx + r * 1.25, cy - r * 0.2, cx + r * 0.6, cy + r);
    g.quadraticCurveTo(cx + r * 0.2, cy + r * 1.35, cx, cy + r);
    g.quadraticCurveTo(cx - r * 0.2, cy + r * 1.35, cx - r * 0.6, cy + r);
    g.quadraticCurveTo(cx - r * 1.25, cy - r * 0.2, cx, cy - r * 1.5);
    g.closePath();
    g.fill();
    g.restore();
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.beginPath();
    g.moveTo(cx, cy - r * 0.5);
    g.quadraticCurveTo(cx + r * 0.45, cy + r * 0.2, cx, cy + r * 0.85);
    g.quadraticCurveTo(cx - r * 0.45, cy + r * 0.2, cx, cy - r * 0.5);
    g.closePath();
    g.fill();
  }

  // Damage-over-time status row: one diamond pip per stack plus a time bar.
  // Only packs with `statuses` of kind "dot" reach this drawing.
  burnPips(g, f, x, y, mirror) {
    const book = f && f.statusBook;
    if (!book || !Array.isArray(book.defs)) return;
    const dots = book.defs.filter((d) => d && d.kind === 'dot');
    if (!dots.length) return;
    const align = mirror ? 'right' : 'left';
    let row = 0;
    for (const def of dots) {
      const id = def.id;
      const n = book.stacks[id] || 0;
      const timer = book.timers[id] || 0;
      if (n <= 0 && timer <= 0) continue;
      const src = book.srcs ? book.srcs[id] : null;
      const cap = dotCapOf(def, src);
      const max = Math.max(cap, n);
      const dur = Math.max(1, def.duration || 240);
      const c = def.color || '#ff8a3c';
      const size = 6;
      const gap = 4;
      const total = max * (size + gap) - gap;
      const yy = y + row * 13;
      const name = String(def.name || id).toUpperCase();
      const nw = textWidth(name, 1);
      const px0 = mirror ? x - nw - 8 - total : x + nw + 8;
      label(g, name, x, yy, { scale: 1, align, color: n ? c : C.dim2 });
      for (let i = 0; i < max; i++) {
        const px = px0 + i * (size + gap);
        const cx = px + size / 2;
        const on = i < n;
        g.save();
        g.beginPath();
        g.moveTo(cx, yy - 1);
        g.lineTo(px + size, yy + size / 2);
        g.lineTo(cx, yy + size + 1);
        g.lineTo(px, yy + size / 2);
        g.closePath();
        if (on) {
          g.shadowColor = c;
          g.shadowBlur = 6;
          g.fillStyle = c;
          g.fill();
          g.shadowBlur = 0;
          g.fillStyle = 'rgba(255,255,255,0.72)';
          g.fillRect(cx - 1, yy + 2, 2, 2);
        } else {
          g.strokeStyle = C.edge;
          g.lineWidth = 1;
          g.stroke();
        }
        g.restore();
      }
      // Remaining duration under the pips.
      g.fillStyle = 'rgba(0,0,0,0.55)';
      g.fillRect(px0, yy + size + 3, total, 2);
      if (n > 0) {
        const w = Math.max(1, Math.round(total * clamp(timer / dur, 0, 1)));
        g.fillStyle = rgba(c, 0.9);
        g.fillRect(mirror ? px0 + total - w : px0, yy + size + 3, w, 2);
      }
      if (n >= cap) label(g, 'MAX', px0 + total + 6, yy, { scale: 1, color: c });
      else if (cap > (def.max || 3)) label(g, `/${cap}`, px0 + total + 6, yy, { scale: 1, color: C.dim });
      row++;
    }
  }

  // Character state badge next to the name: dim when locked, READY once the
  // health threshold arms it, glowing while active, SPENT when it has ended.
  stateHud(g, f, mirror, game, t) {
    if (!f || !f.char) return;
    const defs = stateDefsOf(f.char);
    if (!defs.length) return;
    const baseX = mirror ? 840 : 120;
    const nameW = textWidth(String(f.char.name || ''), 2);
    const dir = mirror ? -1 : 1;
    let cx = mirror ? baseX - nameW - 18 : baseX + nameW + 18;
    const y = 57;
    for (const def of defs) {
      const actDef = def.activation || {};
      const col = actDef.color || (f.char.theme && f.char.theme.glow) || '#ffd25e';
      const active = !!(f.activeStates && f.activeStates[def.id]);
      const armed = !!(f.stateArmed && f.stateArmed[def.id]);
      const pending = !!(f.statePending && f.statePending.id === def.id);
      const used = !!(f.stateUsed && f.stateUsed[def.id]);
      const tag = String(actDef.bannerSub || def.name || def.id).toUpperCase();
      let text = tag;
      let colour = C.dim2;
      let glow = 0;
      if (active) {
        text = `${tag} ACTIVE`;
        colour = col;
        glow = 7 + 5 * Math.sin(t * 0.24);
      } else if (armed || pending) {
        text = `${tag} READY`;
        colour = rgba(col, 0.8 + 0.2 * Math.sin(t * 0.3));
      } else if (used) {
        text = `${tag} SPENT`;
      }
      const tw = textWidth(text, 1);
      const gx = mirror ? cx + 8 : cx + 4;
      this.flameGlyph(g, gx, y + 4, 3.4, active || armed || pending ? col : C.dim2, glow);
      label(g, text, mirror ? cx : cx + 12, y, { scale: 1, align: mirror ? 'right' : 'left', color: colour });
      cx += dir * (12 + tw + 16);
    }
  }

  // Parkour widgets: the D button with its landing cooldown, the air budget
  // pips and the FLOW window bar with the flow chain counter. Only packs that
  // define `parkour` draw them.
  parkourHud(g, f, side, mirror, game, t) {
    const pk = f && f.char && f.char.parkour;
    if (!pk) return;
    const flow = f.char.flow;
    const x0 = mirror ? W - 24 : 24;
    const y = H - 114;
    const dir = mirror ? -1 : 1;
    const align = mirror ? 'right' : 'left';
    const accent = (f.char.theme && f.char.theme.glow) || C.accent;
    // D button: bright when parkour is ready, shaded during landing cooldown.
    const cd = f.parkourCd || 0;
    const cdMax = Math.max(1, Math.round((pk.landingCooldown || 20) * 0.5), cd);
    const ready = cd <= 0;
    const kw = 24;
    const kx = mirror ? x0 - kw : x0;
    chip(g, kx, y, 'D', {
      scale: 2,
      fill: ready ? 'rgba(40,24,12,0.92)' : 'rgba(12,15,19,0.92)',
      border: ready ? accent : C.edge2,
      color: ready ? '#ffe9c0' : C.dim2,
    });
    if (!ready) {
      g.fillStyle = 'rgba(0,0,0,0.62)';
      g.fillRect(kx, y, kw, Math.round(24 * clamp(cd / cdMax, 0, 1)));
    }
    let cx = mirror ? kx - 8 : kx + kw + 8;
    label(g, 'PK', cx, y + 2, { scale: 1, align, color: ready ? C.accent : C.dim2 });
    cx += dir * (textWidth('PK', 1) + 8);
    // Air budget pips: one per air parkour action, filled while available.
    const budget = Math.max(1, Math.round(pk.airBudget || 2));
    const usedAir = clamp(f.parkourAir || 0, 0, budget);
    const filled = budget - usedAir;
    const psize = 6;
    const pgap = 3;
    for (let i = 0; i < budget; i++) {
      const px = mirror ? cx - i * (psize + pgap) - psize : cx + i * (psize + pgap);
      const on = i < filled;
      g.save();
      g.beginPath();
      g.moveTo(px + psize / 2, y + 2);
      g.lineTo(px + psize, y + 2 + psize / 2);
      g.lineTo(px + psize / 2, y + 3 + psize);
      g.lineTo(px, y + 2 + psize / 2);
      g.closePath();
      if (on) {
        g.shadowColor = accent;
        g.shadowBlur = 5;
        g.fillStyle = t !== undefined && usedAir > 0 ? accent : rgba(accent, 0.92);
        g.fill();
      } else {
        g.strokeStyle = C.edge;
        g.lineWidth = 1;
        g.stroke();
      }
      g.restore();
    }
    cx += dir * (budget * (psize + pgap) + 6);
    if (!flow) return;
    // Flow chain: each new window opened in a run adds one to the counter.
    const st = this.flowHud[side] || (this.flowHud[side] = { prev: 0, n: 0 });
    const cur = Math.max(0, f.flowTimer || 0);
    const combo = game.combo || {};
    const live = (combo.chain || 0) > 0 && combo.side === side;
    if (cur > st.prev) st.n = Math.min(99, st.n + 1);
    st.prev = cur;
    if (cur <= 0 && !live) st.n = 0;
    if (cur <= 0 && !(live && st.n > 0)) return;
    const base = Math.max(1, Math.round((flow.window || 12) + stateModAdd(f, 'flowBonus', 0)));
    label(g, 'FLOW', cx, y - 4, { scale: 1, align, color: accent });
    label(g, `x${st.n}`, cx, y + 8, { scale: 1, align, color: C.text });
    const bw = 40;
    const bx = mirror ? cx - bw : cx;
    g.fillStyle = 'rgba(0,0,0,0.6)';
    g.fillRect(bx, y + 20, bw, 3);
    const fw = Math.round(bw * clamp(cur / base, 0, 1));
    if (fw > 0) {
      g.fillStyle = accent;
      g.fillRect(mirror ? cx - fw : bx, y + 20, fw, 3);
    }
  }

  // One small glyph for a plant type, shared by the garden HUD and the seed
  // selector. Drawn from pack colours, so any pack palette works.
  plantGlyph(g, type, cx, cy, r, pal) {
    const set = (pal && pal[type]) || {};
    g.save();
    if (type === 'sunflower') {
      g.fillStyle = set.petal || '#ffd23a';
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        g.beginPath();
        g.ellipse(cx + Math.cos(a) * r * 0.62, cy + Math.sin(a) * r * 0.62, r * 0.42, r * 0.26, a, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = set.center || '#7a4a1e';
      g.beginPath();
      g.arc(cx, cy, r * 0.46, 0, Math.PI * 2);
      g.fill();
    } else if (type === 'rose') {
      g.fillStyle = set.outer || '#f06a8a';
      g.beginPath();
      g.arc(cx, cy, r * 0.8, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = set.inner || '#c22a48';
      g.beginPath();
      g.arc(cx, cy, r * 0.42, 0, Math.PI * 2);
      g.fill();
    } else if (type === 'morningGlory') {
      g.fillStyle = set.bell || '#8a7cf0';
      g.beginPath();
      g.moveTo(cx - r * 0.8, cy - r * 0.3);
      g.quadraticCurveTo(cx, cy + r * 1.1, cx + r * 0.8, cy - r * 0.3);
      g.closePath();
      g.fill();
      g.fillStyle = set.bellLight || '#d6ccff';
      g.beginPath();
      g.arc(cx, cy - r * 0.15, r * 0.28, 0, Math.PI * 2);
      g.fill();
    } else {
      g.strokeStyle = set.petal || '#c4122a';
      g.lineWidth = 1.6;
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i - 2) * 0.5;
        g.beginPath();
        g.moveTo(cx, cy + r * 0.4);
        g.quadraticCurveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.4, cx + Math.cos(a) * r * 1.1, cy + Math.sin(a) * r * 1.1);
        g.stroke();
      }
    }
    g.restore();
  }

  gardenHud(g, f, mirror, game, t) {
    if (!f || !f.char) return;
    const defs = f.char.entities || null;
    const bq = f.char.bouquet || null;
    const gl = f.char.glide && f.char.glide.ring ? f.char.glide : null;
    if (!defs && !bq && !gl) return;
    const pal = (f.char.vfxProfile && f.char.vfxProfile.garden) || {};
    const dir = mirror ? -1 : 1;
    let x = mirror ? 838 : 122;
    const y = 90;
    g.save();
    // ---- plant slots (up to four) and the selected-seed indicator
    if (defs && defs.types) {
      const limit = defs.slotLimit || 4;
      const list = ((game && game.entities) || []).filter((e) => e.owner === f && !e.wave && !e.dead);
      const size = 15;
      for (let i = 0; i < limit; i++) {
        const e = list[i];
        const cx = x + dir * (i * (size + 4)) + dir * (size / 2);
        g.fillStyle = 'rgba(6,9,12,0.72)';
        g.fillRect(cx - size / 2, y, size, size);
        g.strokeStyle = e ? (pal[e.type] && (pal[e.type].petal || pal[e.type].bell || pal[e.type].outer)) || '#ffd6e7' : C.edge;
        g.lineWidth = 1;
        g.strokeRect(cx - size / 2 + 0.5, y + 0.5, size - 1, size - 1);
        if (e) {
          // Growth: a seed is a small dot that fills the slot; a sprout shows
          // a half ring of its progress; a bloom is the full glyph.
          const growDef = e.grow || {};
          let k = 1;
          let label = 'B';
          if (e.stage === 'seed') {
            k = Math.min(1, e.stageFrame / Math.max(1, growDef.seed || 30));
            label = 'S';
            g.fillStyle = '#c9a66a';
            g.beginPath();
            g.arc(cx, y + size / 2 + 2, 2.4, 0, Math.PI * 2);
            g.fill();
          } else if (e.stage === 'sprout') {
            k = Math.min(1, e.stageFrame / Math.max(1, growDef.sprout || 30));
            label = 'P';
            g.strokeStyle = '#9dffbf';
            g.lineWidth = 2;
            g.beginPath();
            g.moveTo(cx, y + size - 3);
            g.lineTo(cx, y + size - 7 - k * 4);
            g.stroke();
          } else {
            this.plantGlyph(g, e.type, cx, y + size / 2, 5, pal);
          }
          // Growth ring around the slot.
          g.strokeStyle = e.stage === 'bloom' ? 'rgba(157,255,191,0.75)' : 'rgba(255,214,231,0.9)';
          g.lineWidth = 1.5;
          g.beginPath();
          g.arc(cx, y + size / 2, size / 2 + 2.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
          g.stroke();
          // Health pips: one per hit left.
          for (let hp = 0; hp < (e.maxHp || 0); hp++) {
            g.fillStyle = hp < e.hp ? '#9dffbf' : 'rgba(0,0,0,0.45)';
            g.fillRect(Math.round(cx - (e.maxHp * 4) / 2 + hp * 4), y + size + 1, 3, 2);
          }
        }
      }
      // Selected seed: an icon in the pack's order, with four pips.
      const order = defs.order || Object.keys(defs.types);
      const si = ((f.seedIndex || 0) % Math.max(1, order.length) + Math.max(1, order.length)) % Math.max(1, order.length);
      const sx = x + dir * (limit * (size + 4) + 6) + dir * 9;
      g.fillStyle = 'rgba(6,9,12,0.78)';
      g.fillRect(sx - 10, y - 2, 20, 20);
      g.strokeStyle = '#ffd6e7';
      g.lineWidth = 1;
      g.strokeRect(sx - 9.5, y - 1.5, 19, 19);
      this.plantGlyph(g, order[si], sx, y + 8, 6, pal);
      for (let i = 0; i < order.length; i++) {
        g.fillStyle = i === si ? '#ffd6e7' : 'rgba(255,255,255,0.22)';
        g.fillRect(sx - order.length * 2.5 + i * 5, y + 21, 3, 2);
      }
      // Tea Bell cooldown ring, when the pack has a command move with a cooldown.
      let cmdId = null;
      for (const id of Object.keys(f.char.moves || {})) {
        const mv = f.char.moves[id];
        if (mv && mv.commandAll && mv.cooldown) {
          cmdId = id;
          break;
        }
      }
      if (cmdId) {
        const mv = f.char.moves[cmdId];
        const cd = (f.cooldowns && f.cooldowns[cmdId]) || 0;
        const k = 1 - cd / Math.max(1, mv.cooldown);
        const tx = sx + dir * 22;
        g.strokeStyle = 'rgba(0,0,0,0.4)';
        g.lineWidth = 2.5;
        g.beginPath();
        g.arc(tx, y + 8, 6.5, 0, Math.PI * 2);
        g.stroke();
        g.strokeStyle = cd > 0 ? 'rgba(255,214,231,0.65)' : '#ffd6e7';
        g.beginPath();
        g.arc(tx, y + 8, 6.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
        g.stroke();
        g.fillStyle = cd > 0 ? 'rgba(255,214,231,0.5)' : '#fff5fa';
        g.beginPath();
        g.arc(tx, y + 8, 2.4, 0, Math.PI * 2);
        g.fill();
      }
      x += dir * (limit * (size + 4) + 38);
    }
    // ---- bouquet blossoms: a filled flower when ready, a ring while regrowing
    if (bq && f.blossoms && f.blossoms.length) {
      const regrow = bq.regrow || 40;
      const bcols = pal.bouquet || ['#ffd6e7', '#fff5fa', '#9dffbf', '#c4122a'];
      for (let i = 0; i < f.blossoms.length; i++) {
        const cx = x + dir * (i * 13) + dir * 6;
        const timer = f.blossoms[i];
        if (timer <= 0) {
          g.fillStyle = bcols[i % bcols.length];
          for (let n = 0; n < 5; n++) {
            const a = (n / 5) * Math.PI * 2;
            g.beginPath();
            g.ellipse(cx + Math.cos(a) * 3, y + 7 + Math.sin(a) * 3, 2.5, 1.6, a, 0, Math.PI * 2);
            g.fill();
          }
          g.fillStyle = bcols[3] || '#c4122a';
          g.beginPath();
          g.arc(cx, y + 7, 1.4, 0, Math.PI * 2);
          g.fill();
        } else {
          const k = 1 - timer / regrow;
          g.strokeStyle = 'rgba(255,255,255,0.25)';
          g.lineWidth = 1.5;
          g.beginPath();
          g.arc(cx, y + 7, 5, 0, Math.PI * 2);
          g.stroke();
          g.strokeStyle = bcols[2] || '#9dffbf';
          g.beginPath();
          g.arc(cx, y + 7, 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
          g.stroke();
        }
      }
      x += dir * (f.blossoms.length * 13 + 6);
    }
    // ---- glide ring at the end of the row
    if (gl) {
      const k = clamp(f.glideLeft / Math.max(1, gl.frames || 90), 0, 1);
      const cx = x + dir * 8;
      g.strokeStyle = 'rgba(0,0,0,0.4)';
      g.lineWidth = 2.5;
      g.beginPath();
      g.arc(cx, y + 7, 6, 0, Math.PI * 2);
      g.stroke();
      g.strokeStyle = f.gliding ? '#9dffbf' : k > 0.25 ? '#ffd6e7' : '#ff8a6a';
      g.beginPath();
      g.arc(cx, y + 7, 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
      g.stroke();
    }
    g.restore();
  }

  // Familiar pips, for a pack with `familiars`. Filled = alive, hollow = down.
  dollPips(g, f, x, y, mirror) {
    const def = f && f.char && f.char.familiars;
    if (!def) return;
    const base = (TUNE && TUNE.familiar) || {};
    const max = Math.max(1, Math.round(def.max || base.max || 2));
    const list = (f.familiars || []).slice(0, max);
    const color = def.color || '#4f8fe8';
    const trim = def.trim || C.accent;
    const size = 6;
    const gap = 4;
    const total = max * (size + gap) - gap;
    const left = mirror ? x - total : x;
    label(g, 'DOLLS', mirror ? x - total - 8 : x + total + 8, y, {
      scale: 1,
      color: f.dollCooldown > 0 ? C.dim2 : trim,
      align: mirror ? 'right' : 'left',
    });
    for (let i = 0; i < max; i++) {
      const d = list[i];
      const bx = left + i * (size + gap);
      if (d && !d.dead) {
        g.save();
        g.shadowColor = color;
        g.shadowBlur = 6;
        g.fillStyle = color;
        g.fillRect(bx, y, size, size);
        g.restore();
        g.fillStyle = 'rgba(255,255,255,0.6)';
        g.fillRect(bx, y, size, 1);
        g.fillStyle = trim;
        g.fillRect(bx, y + size - 2, size, 2);
      } else {
        g.strokeStyle = C.edge;
        g.lineWidth = 1;
        g.strokeRect(bx + 0.5, y + 0.5, size - 1, size - 1);
      }
    }
    // A thin bar under the pips counts the respawn down.
    if (!list.length && f.dollCooldown > 0) {
      const wait = Math.max(1, def.respawn || base.respawn || 300);
      const k = clamp(1 - f.dollCooldown / wait, 0, 1);
      g.fillStyle = rgba(trim, 0.55);
      g.fillRect(left, y + size - 1, Math.round(total * k), 1);
    }
  }

  // Spirit pips: three cyan lights, a state word, and a recovery ring while
  // the spirit is dispersed. A hit makes the row flicker for a few frames.
  spiritPips(g, f, x, y, mirror) {
    const def = f && f.char && f.char.familiars;
    if (!def) return;
    const d = (f.familiars || []).find((v) => v.kind === 'spirit');
    const max = Math.max(1, Math.round((d && d.maxPips) || def.pips || 3));
    const pips = d ? d.pips : max;
    const state = d ? d.state : 'heel';
    const color = def.color || '#7fe8ff';
    const trim = def.trim || '#ffd6e7';
    const size = 6;
    const gap = 4;
    const total = max * (size + gap) - gap;
    const left = mirror ? x - total : x;
    const labelX = mirror ? x - total - 8 : x + total + 8;
    const flick = d && d.flash > 0 ? 0.45 + 0.55 * Math.abs(Math.sin(d.flash * 24)) : 1;
    g.save();
    g.globalAlpha = flick;
    label(g, 'SPIRIT', labelX, y, {
      scale: 1,
      color: state === 'dispersed' ? C.dim2 : trim,
      align: mirror ? 'right' : 'left',
    });
    for (let i = 0; i < max; i++) {
      const bx = left + i * (size + gap);
      if (i < pips && state !== 'dispersed') {
        g.save();
        g.shadowColor = color;
        g.shadowBlur = 6;
        g.fillStyle = color;
        g.fillRect(bx, y, size, size);
        g.restore();
        g.fillStyle = '#ffffff';
        g.fillRect(bx, y, size, 1);
        g.fillStyle = 'rgba(0,0,0,0.2)';
        g.fillRect(bx, y + size - 1, size, 1);
      } else {
        g.strokeStyle = state === 'dispersed' ? C.dim2 : C.edge;
        g.lineWidth = 1;
        g.strokeRect(bx + 0.5, y + 0.5, size - 1, size - 1);
      }
    }
    // The state word sits under the pips, so the player can read HEEL/SENT.
    const stateText = state === 'dispersed' ? 'DISPERSED' : state.toUpperCase();
    label(g, stateText, mirror ? x : left, y + 10, {
      scale: 1,
      color: state === 'dispersed' ? C.dim2 : color,
      align: mirror ? 'right' : 'left',
    });
    if (state === 'dispersed' && d) {
      const k = clamp(1 - d.timer / Math.max(1, def.dispersedFrames || 180), 0, 1);
      const cx = mirror ? left - 6 : left + total + 6;
      g.strokeStyle = C.edge;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(cx, y + 3, 5, 0, Math.PI * 2);
      g.stroke();
      g.strokeStyle = color;
      g.beginPath();
      g.arc(cx, y + 3, 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
      g.stroke();
    }
    g.restore();
  }

  // Six-segment Drive gauge. Green when healthy, amber when low, grey with red
  // hazard hatching during Burnout. A full gauge glows and carries a shine.
  driveBar(g, x, y, w, h, f, mirror, t = 0) {
    if (!f) return;
    const value = clamp(f.drive === undefined ? MAX_DRIVE : f.drive, 0, MAX_DRIVE);
    const burnout = (f.burnout || 0) > 0;
    const segs = DRIVE_CHUNKS;
    const gap = 3;
    const skew = 3;
    const cw = (w - gap * (segs - 1)) / segs;
    const low = !burnout && value <= 200.001;
    const pulse = 0.5 + 0.5 * Math.sin(t * 0.28);
    const full = !burnout && value >= MAX_DRIVE - 0.001;
    g.save();
    // Dark plate behind the gauge, with a soft glow when it is healthy.
    g.fillStyle = 'rgba(4,8,10,0.92)';
    g.beginPath();
    g.moveTo(x - 2 + skew, y - 2);
    g.lineTo(x + w + 2 + skew, y - 2);
    g.lineTo(x + w + 2, y + h + 2);
    g.lineTo(x - 2, y + h + 2);
    g.closePath();
    g.fill();
    if (full || (f.driveFlash || 0) > 0.05) {
      g.save();
      g.globalAlpha = full ? 0.26 + pulse * 0.16 : (f.driveFlash || 0) * 0.55;
      g.shadowColor = C.drive;
      g.shadowBlur = 12;
      g.fillStyle = C.drive;
      g.fillRect(x, y, w, h);
      g.restore();
    }
    for (let i = 0; i < segs; i++) {
      const cx = mirror ? x + w - (i + 1) * cw - i * gap : x + i * (cw + gap);
      const fill = clamp((value - i * 100) / 100, 0, 1);
      // Slanted segment cell.
      g.beginPath();
      g.moveTo(cx + skew, y);
      g.lineTo(cx + cw + skew, y);
      g.lineTo(cx + cw, y + h);
      g.lineTo(cx, y + h);
      g.closePath();
      g.fillStyle = burnout ? '#1b2024' : '#0b1414';
      g.fill();
      if (fill > 0.001) {
        const fw = Math.max(1, Math.round(cw * fill));
        g.save();
        g.beginPath();
        g.moveTo(cx + skew, y);
        g.lineTo(cx + cw + skew, y);
        g.lineTo(cx + cw, y + h);
        g.lineTo(cx, y + h);
        g.closePath();
        g.clip();
        const fx = mirror ? cx + cw - fw : cx;
        const grd = g.createLinearGradient(0, y, 0, y + h);
        if (burnout) {
          grd.addColorStop(0, '#c9d0d5');
          grd.addColorStop(0.45, '#8b949c');
          grd.addColorStop(1, '#4d555c');
        } else if (low) {
          grd.addColorStop(0, '#ffe6a8');
          grd.addColorStop(0.45, pulse > 0.5 ? '#ffb347' : '#ff8a3d');
          grd.addColorStop(1, '#a84a1c');
        } else {
          grd.addColorStop(0, full ? '#f2ffe0' : '#c9ffb0');
          grd.addColorStop(0.42, full ? '#7dff9a' : '#35f08a');
          grd.addColorStop(1, full ? '#12b56a' : '#0a8a58');
        }
        g.fillStyle = grd;
        g.fillRect(fx, y, fw, h);
        // Gloss band and a bright top edge.
        g.fillStyle = 'rgba(255,255,255,0.32)';
        g.fillRect(fx, y, fw, Math.max(1, Math.round(h * 0.28)));
        g.fillStyle = 'rgba(255,255,255,0.5)';
        g.fillRect(fx, y, fw, 1);
        // Inner chevron notch, like a machined drive cell.
        if (fill > 0.55) {
          g.strokeStyle = 'rgba(3,24,18,0.5)';
          g.lineWidth = 1.5;
          g.beginPath();
          const mx = cx + cw * 0.5;
          g.moveTo(mx - 3, y + 2);
          g.lineTo(mx + 2, y + h * 0.5);
          g.lineTo(mx - 3, y + h - 2);
          g.stroke();
        }
        if (burnout) {
          // Red hazard hatching over the grey refill.
          g.strokeStyle = 'rgba(255,93,71,0.55)';
          g.lineWidth = 1.5;
          for (let k = -h; k < cw + h; k += 7) {
            g.beginPath();
            g.moveTo(cx + k, y + h);
            g.lineTo(cx + k + h, y);
            g.stroke();
          }
        }
        g.restore();
      }
      // Cell outline.
      g.beginPath();
      g.moveTo(cx + skew, y);
      g.lineTo(cx + cw + skew, y);
      g.lineTo(cx + cw, y + h);
      g.lineTo(cx, y + h);
      g.closePath();
      g.strokeStyle = burnout ? 'rgba(255,93,71,0.55)' : low ? 'rgba(255,179,71,0.7)' : 'rgba(53,240,138,0.45)';
      g.lineWidth = 1;
      g.stroke();
    }
    // A moving shine sweeps a full gauge.
    if (full) {
      const sx = x + ((t * 2.2) % (w + 80)) - 40;
      g.save();
      g.beginPath();
      g.rect(x, y, w, h);
      g.clip();
      g.globalAlpha = 0.35;
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.moveTo(sx, y);
      g.lineTo(sx + 14, y);
      g.lineTo(sx + 8, y + h);
      g.lineTo(sx - 6, y + h);
      g.closePath();
      g.fill();
      g.restore();
    }
    // Label: DRIVE / LOW / BURNOUT, stacked in the old label slot.
    const lx = mirror ? x - 10 : x + w + 10;
    const align = mirror ? 'right' : 'left';
    label(g, 'DRIVE', lx, y - 12, {
      scale: 1,
      color: burnout ? C.burnoutHot : low ? C.driveLow : C.drive,
      align,
      shadow: '#000000',
    });
    const stateText = burnout ? 'BURNOUT' : low ? 'LOW' : full ? 'MAX' : 'READY';
    label(g, stateText, lx, y + 1, {
      scale: 1,
      color: burnout ? (pulse > 0.5 ? '#ffd0c8' : C.burnoutHot) : low ? C.driveLow : C.dim,
      align,
      shadow: '#000000',
    });
    g.restore();
  }

  // Super meter: five gold pips in the bottom corner, with the level above.
  superBar(g, f, mirror, t = 0) {
    if (!f) return;
    const value = clamp(f.meter || 0, 0, MAX_METER);
    const level = Math.floor(value / CHUNK);
    const pips = 5;
    const pw = 26;
    const gap = 4;
    const h = 9;
    const total = pips * pw + (pips - 1) * gap;
    const x = mirror ? W - 24 - total : 24;
    const y = H - 42;
    const full = value >= MAX_METER - 0.001;
    const pulse = 0.5 + 0.5 * Math.sin(t * 0.18);
    g.save();
    const lx = mirror ? W - 24 : 24;
    const align = mirror ? 'right' : 'left';
    label(g, 'SUPER', lx, y - 14, { scale: 1, color: level > 0 ? C.accent : C.dim2, align, shadow: '#000000' });
    label(g, `LV ${level}`, mirror ? 24 : W - 24, y - 14, {
      scale: 1,
      color: level > 0 ? C.accent : C.dim2,
      align: mirror ? 'left' : 'right',
      shadow: '#000000',
    });
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.6)';
    g.shadowBlur = 6;
    g.shadowOffsetY = 2;
    g.fillStyle = 'rgba(4,8,10,0.9)';
    g.beginPath();
    g.moveTo(x + 4, y - 2);
    g.lineTo(x + total + 4, y - 2);
    g.lineTo(x + total, y + h + 2);
    g.lineTo(x, y + h + 2);
    g.closePath();
    g.fill();
    g.restore();
    g.strokeStyle = rgba(C.accent, 0.22);
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x + 4, y - 1.5);
    g.lineTo(x + total + 4, y - 1.5);
    g.stroke();
    for (let i = 0; i < pips; i++) {
      const cx = mirror ? x + total - (i + 1) * pw - i * gap : x + i * (pw + gap);
      const fill = clamp((value - i * CHUNK) / CHUNK, 0, 1);
      g.beginPath();
      g.moveTo(cx + 4, y);
      g.lineTo(cx + pw + 4, y);
      g.lineTo(cx + pw, y + h);
      g.lineTo(cx, y + h);
      g.closePath();
      g.fillStyle = '#0d1418';
      g.fill();
      if (fill > 0.001) {
        g.save();
        g.beginPath();
        g.moveTo(cx + 4, y);
        g.lineTo(cx + pw + 4, y);
        g.lineTo(cx + pw, y + h);
        g.lineTo(cx, y + h);
        g.closePath();
        g.clip();
        const fw = Math.max(1, Math.round(pw * fill));
        const fx = mirror ? cx + pw - fw : cx;
        const grd = g.createLinearGradient(0, y, 0, y + h);
        grd.addColorStop(0, full ? '#fff6d0' : '#ffe9a8');
        grd.addColorStop(0.45, full ? '#ffd25e' : '#f0b53c');
        grd.addColorStop(1, full ? '#ff9d2e' : '#a86a1a');
        g.fillStyle = grd;
        g.fillRect(fx, y, fw, h);
        g.fillStyle = 'rgba(255,255,255,0.4)';
        g.fillRect(fx, y, fw, 1);
        g.restore();
      }
      g.beginPath();
      g.moveTo(cx + 4, y);
      g.lineTo(cx + pw + 4, y);
      g.lineTo(cx + pw, y + h);
      g.lineTo(cx, y + h);
      g.closePath();
      g.strokeStyle = full ? rgba(C.accent, 0.85) : 'rgba(255,210,94,0.35)';
      g.lineWidth = 1;
      g.stroke();
    }
    if (full) {
      g.save();
      g.globalAlpha = 0.3 + pulse * 0.3;
      g.shadowColor = C.accent;
      g.shadowBlur = 12;
      g.fillStyle = C.accent;
      g.fillRect(x, y, total, h);
      g.restore();
    }
    g.restore();
  }

  // Blood gauge. Only packs that declare `blood` draw one.
  bloodBar(g, x, y, w, h, f, mirror) {
    const def = f.char && f.char.blood;
    if (!def || !f.bloodMax) return;
    const p = clamp(f.blood / f.bloodMax, 0, 1);
    const fw = Math.round(w * p);
    const full = p >= 1;
    g.save();
    px(g, x, y, w, h, '#1a1013');
    if (fw > 0) {
      const grd = g.createLinearGradient(0, y, 0, y + h);
      if (full) {
        grd.addColorStop(0, '#ffd0d6');
        grd.addColorStop(0.5, '#ff8290');
        grd.addColorStop(1, '#b02338');
      } else {
        grd.addColorStop(0, '#e2566a');
        grd.addColorStop(0.5, def.color || '#c42a3e');
        grd.addColorStop(1, '#6f1020');
      }
      g.fillStyle = grd;
      g.fillRect(mirror ? x + w - fw : x, y, fw, h);
      g.fillStyle = 'rgba(255,255,255,0.5)';
      g.fillRect(mirror ? x + w - fw : x, y, fw, 1);
    }
    g.fillStyle = '#3a2026';
    g.fillRect(x, y, w, 1);
    if (full) {
      g.globalAlpha = 0.5 + 0.25 * Math.sin((this.frame || 0) * 0.2);
      g.shadowColor = '#ff8290';
      g.shadowBlur = 8;
      g.fillStyle = '#ff8290';
      g.fillRect(mirror ? x + w - fw : x, y, fw, h);
    }
    g.restore();
  }

  timer(g, game) {
    const cx = W / 2;
    const t = game.frame || 0;
    // A slim centre plate behind the clock, fading into the header.
    const plate = g.createLinearGradient(cx - 74, 0, cx + 74, 0);
    plate.addColorStop(0, 'rgba(0,0,0,0)');
    plate.addColorStop(0.5, 'rgba(0,0,0,0.55)');
    plate.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = plate;
    g.fillRect(cx - 74, 2, 148, 86);
    // Practice has no clock, so the middle shows the mode instead of a count.
    if (game.practice) {
      label(g, 'TRAINING', cx, 12, { scale: 1, align: 'center', color: C.accent2 });
      g.save();
      g.strokeStyle = C.text;
      g.lineWidth = 2;
      g.shadowColor = C.accent2;
      g.shadowBlur = 7 + 3 * Math.sin(t * 0.1);
      const cy = 34;
      g.beginPath();
      g.moveTo(cx, cy);
      g.bezierCurveTo(cx - 4, cy - 10, cx - 16, cy - 10, cx - 16, cy);
      g.bezierCurveTo(cx - 16, cy + 10, cx - 4, cy + 10, cx, cy);
      g.bezierCurveTo(cx + 4, cy - 10, cx + 16, cy - 10, cx + 16, cy);
      g.bezierCurveTo(cx + 16, cy + 10, cx + 4, cy + 10, cx, cy);
      g.stroke();
      g.restore();
      label(g, 'NO CLOCK', cx, 58, { scale: 1, align: 'center', color: C.dim2 });
      hFadeLine(g, cx - 64, 79, 128, C.accent2, 0.45);
      diamond(g, cx - 68, 79, 3, C.accent2, 0.8);
      diamond(g, cx + 68, 79, 3, C.accent2, 0.8);
      return;
    }
    const secs = Math.max(0, Math.ceil(game.timer));
    const urgent = secs <= 10;
    label(g, 'TIME', cx, 10, { scale: 1, align: 'center', color: urgent ? C.hot2 : C.accent2 });
    // A backing pill makes the digits pop on bright stages.
    g.save();
    const pp = g.createLinearGradient(0, 18, 0, 64);
    pp.addColorStop(0, 'rgba(4,7,10,0.55)');
    pp.addColorStop(1, 'rgba(4,7,10,0.12)');
    g.fillStyle = pp;
    rr(g, cx - 34, 18, 68, 44, 6);
    g.fill();
    g.strokeStyle = rgba(urgent ? C.hot : C.accent2, 0.38);
    g.lineWidth = 1;
    rr(g, cx - 33.5, 18.5, 67, 43, 6);
    g.stroke();
    g.restore();
    if (urgent) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 0.35);
      g.save();
      g.globalAlpha = 0.25 + pulse * 0.35;
      g.shadowColor = C.hot;
      g.shadowBlur = 16;
      g.strokeStyle = C.hot;
      g.lineWidth = 1.5;
      rr(g, cx - 34, 18, 68, 44, 6);
      g.stroke();
      g.restore();
    }
    drawText(g, String(secs).padStart(2, '0'), cx, 22, {
      scale: 4,
      align: 'center',
      color: urgent ? '#ffd7cf' : C.text,
      shadow: urgent ? C.hot : '#000000',
    });
    hFadeLine(g, cx - 68, 79, 136, urgent ? C.hot : C.accent2, 0.45);
    diamond(g, cx - 72, 79, 3, urgent ? C.hot : C.accent2, 0.85);
    diamond(g, cx + 72, 79, 3, urgent ? C.hot : C.accent2, 0.85);
    // Arcade shows the rival and the running score in the same spot.
    if (game.matchMode === 'arcade' && game.arcade) {
      const total = game.arcadeTotal ? game.arcadeTotal() : 1;
      label(g, `RIVAL ${Math.min(game.arcadeLevel, total)} / ${total}`, cx, 66, {
        scale: 1,
        align: 'center',
        color: C.accent,
      });
      return;
    }
    label(g, 'ROUND 1', cx, 66, { scale: 1, align: 'center', color: C.dim });
  }

  combo(g, game) {
    const c = game.combo;
    if (c.hits < 2 || c.timer <= 0) return;
    if (game.settings && game.settings.combo === false) return;
    const left = c.side === 'p1';
    const pop = this.comboPop;
    const w = 214;
    const h = 96;
    const x = left ? 34 - Math.round((1 - pop) * 34) : W - 34 - w + Math.round((1 - pop) * 34);
    const y = 158;

    // A soft colour glow under the card.
    g.save();
    g.globalAlpha = 0.22 * pop;
    g.shadowColor = C.accent;
    g.shadowBlur = 24;
    g.fillStyle = rgba(C.accent, 0.6);
    rr(g, x, y, w, h, 8);
    g.fill();
    g.restore();
    panel(g, x, y, w, h, { fill: 'rgba(9,13,18,0.88)', border: rgba(C.accent, 0.6), r: 8, lineWidth: 1.5 });
    // Side accent bar with a hot white core.
    const bar = g.createLinearGradient(0, y, 0, y + h);
    bar.addColorStop(0, C.accent);
    bar.addColorStop(0.5, '#ffffff');
    bar.addColorStop(1, C.accent);
    g.fillStyle = bar;
    g.fillRect(left ? x : x + w - 4, y + 2, 4, h - 4);
    // Faint diagonal stripes inside the card.
    g.save();
    rr(g, x + 4, y + 2, w - 8, h - 4, 6);
    g.clip();
    g.globalAlpha = 0.05;
    g.fillStyle = '#ffffff';
    for (let i = -h; i < w; i += 18) {
      g.beginPath();
      g.moveTo(x + i, y + h);
      g.lineTo(x + i + 7, y + h);
      g.lineTo(x + i + 7 + h, y);
      g.lineTo(x + i + h, y);
      g.closePath();
      g.fill();
    }
    g.restore();

    const tx = left ? x + 16 : x + w - 16;
    const align = left ? 'left' : 'right';
    const numW = textWidth(String(c.hits), 5);
    drawText(g, String(c.hits), tx, y + 8, {
      scale: 5,
      align,
      color: C.text,
      shadow: '#000000',
    });
    label(g, 'HITS', left ? tx + numW + 8 : tx - numW - 8, y + 26, {
      scale: 2,
      align,
      color: C.accent,
    });
    hFadeLine(g, left ? x + 12 : x + w - 132, y + 55, 120, C.accent, 0.45);
    label(g, `${Math.round(c.damage)} DAMAGE`, tx, y + 62, {
      scale: 1,
      align,
      color: C.dim,
    });
    if (c.lastMove) {
      label(g, c.lastMove, tx, y + 76, { scale: 1, align, color: C.accent2 });
    }
    if (c.hits >= 5) {
      label(g, c.hits >= 10 ? 'INSANE' : 'NICE', tx, y - 15, {
        scale: 1,
        align,
        color: c.hits >= 10 ? C.hot2 : C.accent2,
      });
    }
  }

  banner(g, game) {
    const b = game.banner;
    const t = b.timer / b.dur;
    const a = t > 0.88 ? (1 - t) / 0.12 : t < 0.12 ? t / 0.12 : 1;
    const scale = clamp(Math.round((b.scale || 3) * 1.7), 4, 9);
    // Sit above the fighters' heads, below the HUD band, at any text size.
    const y = 190 - scale * 7;
    const bw = 760;
    const bx = Math.round((W - bw) / 2);
    g.save();
    g.globalAlpha = clamp(a, 0, 1);
    // Soft dark band behind the text, fading at the ends.
    const band = g.createLinearGradient(bx, 0, bx + bw, 0);
    band.addColorStop(0, 'rgba(0,0,0,0)');
    band.addColorStop(0.2, 'rgba(4,6,9,0.72)');
    band.addColorStop(0.8, 'rgba(4,6,9,0.72)');
    band.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = band;
    g.fillRect(bx, y - 10, bw, scale * 7 + 20);
    // A banner that names a character state (data: states[].activation.banner
    // or states[].name) gets the state-activation look: glow and embers.
    const stateOn = [game.p1, game.p2].some((f) => {
      if (!f || !f.char) return false;
      return stateDefsOf(f.char).some((d) => {
        const act = d.activation || {};
        const text = act.banner || d.name || d.id;
        return text === b.text && f.activeStates && f.activeStates[d.id];
      });
    });
    const accent = stateOn ? b.color || C.accent : C.accent;
    if (stateOn) {
      const fr = game.frame || 0;
      const pulse = 0.55 + 0.45 * Math.sin(fr * 0.3);
      const glow = g.createRadialGradient(W / 2, y + scale * 3, 12, W / 2, y + scale * 3, 320);
      glow.addColorStop(0, rgba(accent, 0.4 * pulse));
      glow.addColorStop(0.55, rgba(accent, 0.14));
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = glow;
      g.fillRect(bx, y - 34, bw, scale * 7 + 68);
      // Rising embers, deterministic per frame so a paused shot is stable.
      for (let i = 0; i < 26; i++) {
        const r1 = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
        const r2 = Math.abs(Math.sin(i * 78.233) * 12543.853) % 1;
        const phase = (fr * (0.012 + r2 * 0.018) + r1) % 1;
        const ex = bx + r1 * bw;
        const ey = y + scale * 7 + 12 - phase * (scale * 7 + 44);
        const ea = (1 - phase) * (0.45 + 0.45 * pulse);
        g.fillStyle = rgba(i % 3 === 0 ? '#fff3c0' : accent, ea);
        const es = i % 3 === 0 ? 2 : 3;
        g.fillRect(Math.round(ex), Math.round(ey), es, es);
      }
    }
    const line = g.createLinearGradient(bx, 0, bx + bw, 0);
    line.addColorStop(0, 'rgba(255,255,255,0)');
    line.addColorStop(0.5, rgba(accent, 0.95));
    line.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = line;
    g.fillRect(bx, y - 8, bw, 2);
    g.fillRect(bx, y + scale * 7 + 6, bw, stateOn ? 2 : 1);
    diamond(g, W / 2, y - 7, 4, accent, 0.95);
    diamond(g, W / 2, y + scale * 7 + 6.5, 3, accent, 0.8);
    drawText(g, b.text, W / 2, y, {
      color: b.color || C.text,
      align: 'center',
      scale,
      shadow: '#000000',
    });
    if (b.sub) {
      label(g, b.sub, W / 2, y - 16, { scale: stateOn ? 2 : 1, align: 'center', color: stateOn ? accent : C.dim });
    }
    g.restore();
  }

  subtitle(g, sub) {
    const lines = wrapText(sub.text, 52);
    const w = 760;
    const lh = 18;
    const h = 18 + lines.length * lh + 8;
    const x = Math.round((W - w) / 2);
    const y = H - 80 - h;
    const col = sub.color || C.accent;
    panel(g, x, y, w, h, { fill: 'rgba(6,9,12,0.93)', border: rgba(col, 0.5), r: 6, lineWidth: 1.5 });
    const bar = g.createLinearGradient(0, y, 0, y + h);
    bar.addColorStop(0, col);
    bar.addColorStop(1, rgba(col, 0.35));
    g.fillStyle = bar;
    g.fillRect(x, y + 1, 4, h - 2);
    label(g, sub.speaker, x + 18, y + 8, { scale: 2, color: col });
    if (sub.register) label(g, `[${sub.register}]`, x + w - 14, y + 8, { scale: 2, align: 'right', color: registerColor(sub.register) });
    hFadeLine(g, x + 14, y + 25, w - 28, col, 0.32);
    lines.forEach((line, i) => {
      label(g, line, x + 18, y + 28 + i * lh, { scale: 2, color: C.text });
    });
  }

  hints(g, game) {
    const practice = game.practice;
    // The tool keys belong to practice. A real match keeps a clean screen and
    // only names the pause key, for the first few seconds.
    if (!practice && game.frame > (game.matchStart || 0) + 300) return;
    const y = H - 28;
    let x = 20;
    const add = (key, text) => {
      const kw = chip(g, x, y, key, { scale: 2, fill: '#141b22', border: C.edge2 });
      x += kw + 10;
      label(g, text, x, y + 6, { scale: 2, color: C.dim });
      x += text.length * 12 - 2 + 18;
    };
    if (practice) {
      add('H', 'HITBOX');
      add('F', 'FRAMES');
      add('T', 'STAGE');
      // The dummy key only works in the practice modes, so only list it there.
      add('B', 'BLOCK');
      add('M', 'MOVES');
    }
    add('ESC', 'MENU');
    if (practice) label(g, `DUMMY ${game.dummyLabel}`, W - 20, y + 6, { scale: 2, align: 'right', color: C.dim });
  }

  // Most recent press first, with the direction it was made on.
  history(g, game) {
    const list = game.history || [];
    const w = 168;
    const h = 40 + 18 * 4;
    const x = 20;
    const y = H - 72 - h;
    panel(g, x, y, w, h, { fill: rgba(C.ink, 0.9), border: C.edge, r: 6 });
    label(g, 'INPUT', x + 12, y + 10, { scale: 1, color: C.accent2 });
    hFadeLine(g, x + 10, y + 21, w - 20, C.accent2, 0.4);
    for (let i = 0; i < 4; i++) {
      const token = list[i];
      if (!token) continue;
      label(g, token, x + 12, y + 26 + i * 18, { scale: 2, color: i === 0 ? C.text : C.dim });
    }
  }

  // Two example routes for the training room.
  trials(g) {
    const rows = ['5L > 5M > 5H > 2H', '2L > 2M > 2H > UP > jL > jM'];
    const w = 300;
    const h = 26 + rows.length * 20;
    const x = W - w - 20;
    const y = H - 72 - h;
    panel(g, x, y, w, h, { fill: rgba(C.ink, 0.9), border: C.edge, r: 6 });
    label(g, 'TRIALS', x + 12, y + 8, { scale: 1, color: C.accent });
    hFadeLine(g, x + 10, y + 19, w - 20, C.accent, 0.4);
    rows.forEach((r, i) => label(g, r, x + 12, y + 24 + i * 20, { scale: 1, color: C.dim }));
  }

  framePanel(g, game) {
    const p1 = game.p1;
    const p2 = game.p2;
    const rows = [];
    rows.push(['MOVE', p1.move ? p1.move.name : p1.lastHitName || 'IDLE']);
    if (p1.move) {
      const m = p1.move;
      const phase =
        p1.moveFrame < m.startup ? 'STARTUP' : p1.moveFrame < m.startup + m.active ? 'ACTIVE' : 'RECOVERY';
      rows.push(['PHASE', phase]);
      rows.push(['FRAME', `${Math.min(p1.moveFrame + 1, m.total)} / ${m.total}`]);
      rows.push(['F DATA', `${m.startup} / ${m.active} / ${m.recovery}`]);
      rows.push(['HITSTOP', `${hitStopFrames(m.hits && m.hits[0])}F`]);
      rows.push(['DMG', String(m.dmg)]);
    }
    rows.push(['ON HIT', p1.lastAdv === null ? '-' : `${p1.lastAdv >= 0 ? '+' : ''}${p1.lastAdv}`]);
    rows.push(['P2 STATE', p2.state.toUpperCase()]);
    rows.push(['P2 STUN', String(Math.max(0, p2.stun))]);

    const w = 236;
    const h = rows.length * 22 + 44;
    const x = W - w - 20;
    const y = 120;
    panel(g, x, y, w, h, { fill: rgba(C.ink, 0.9), border: C.edge, r: 6 });
    label(g, 'FRAME DATA', x + 12, y + 10, { scale: 2, color: C.accent });
    g.fillStyle = C.edge;
    g.fillRect(x + 12, y + 32, w - 24, 1);
    hFadeLine(g, x + 12, y + 33, w - 24, C.accent, 0.35);
    rows.forEach(([k, v], i) => {
      const ry = y + 40 + i * 22;
      if (i % 2 === 1) {
        g.fillStyle = 'rgba(255,255,255,0.035)';
        g.fillRect(x + 10, ry - 3, w - 20, 20);
      }
      label(g, k, x + 12, ry, { scale: 1, color: C.dim2 });
      label(g, v, x + w - 12, ry, { scale: 1, align: 'right', color: C.text });
    });
  }

  moveList(g, game) {
    const moves = game.p1.char.moves;
    const rows = moveReadout(game.p1.char);
    const w = 880;
    // A pack may list many moves: tighten the rows so the panel still fits
    // the screen. Twenty-two is the normal row height.
    const rowH = Math.min(22, Math.floor((H - 96) / rows.length));
    const h = 60 + rows.length * rowH + 6;
    const x = Math.round((W - w) / 2);
    const y = Math.round((H - h) / 2);
    panel(g, x, y, w, h, { fill: 'rgba(8,11,15,0.96)', border: C.edge, r: 8 });
    g.save();
    rr(g, x, y, w, h, 8);
    g.clip();
    // Gradient header band.
    const hd = g.createLinearGradient(0, y, 0, y + 60);
    hd.addColorStop(0, rgba(C.accent, 0.16));
    hd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = hd;
    g.fillRect(x, y, w, 60);
    const top = g.createLinearGradient(x, 0, x + w, 0);
    top.addColorStop(0, C.accent);
    top.addColorStop(0.5, '#ffffff');
    top.addColorStop(1, C.accent);
    g.fillStyle = top;
    g.fillRect(x, y, w, 3);
    g.restore();
    cornerMarks(g, x + 6, y + 6, w - 12, h - 12, rgba(C.accent, 0.55), 14, 2, 0.8);
    label(g, 'FRAME DATA', x + 20, y + 14, { scale: 3, color: C.text });
    label(g, 'SU / AC / RC  =  STARTUP / ACTIVE / RECOVERY   ·   60 FPS', x + 210, y + 20, {
      scale: 1,
      color: C.dim2,
    });
    label(g, 'M  CLOSE', x + w - 20, y + 20, { scale: 1, align: 'right', color: C.dim2 });

    const c = {
      id: x + 20,
      name: x + 76,
      cmd: x + 300,
      su: x + 496,
      ac: x + 540,
      rc: x + 584,
      dmg: x + 646,
      guard: x + 668,
      hit: x + 792,
      block: x + 866,
    };
    const hy = y + 42;
    label(g, 'MOVE', c.id, hy, { scale: 1, color: C.dim2 });
    label(g, 'NAME', c.name, hy, { scale: 1, color: C.dim2 });
    label(g, 'CMD', c.cmd, hy, { scale: 1, color: C.dim2 });
    label(g, 'SU', c.su, hy, { scale: 1, color: C.dim2, align: 'right' });
    label(g, 'AC', c.ac, hy, { scale: 1, color: C.dim2, align: 'right' });
    label(g, 'RC', c.rc, hy, { scale: 1, color: C.dim2, align: 'right' });
    label(g, 'DMG', c.dmg, hy, { scale: 1, color: C.dim2, align: 'right' });
    label(g, 'GUARD', c.guard, hy, { scale: 1, color: C.dim2 });
    label(g, 'ON HIT', c.hit, hy, { scale: 1, color: C.dim2, align: 'right' });
    label(g, 'ON BLOCK', c.block, hy, { scale: 1, color: C.dim2, align: 'right' });
    g.fillStyle = C.edge;
    g.fillRect(x + 18, hy + 12, w - 36, 1);

    const shortCmd = (m) =>
      String(m.cmd || '')
        .replace('DRIVE (IN HITSTUN)', 'D')
        .replace('SUPER', 'P')
        .replace('SPECIAL', 'S')
        .replace(/ \+ /g, '+');
    // Keep every cell inside its column: long names and inputs are cut at
    // the column edge instead of running into the next column.
    const fit = (str, maxW) => {
      let s = String(str).toUpperCase();
      while (s.length > 1 && textWidth(s, 1, 1) > maxW) s = s.slice(0, -1);
      return s;
    };
    const nameW = c.cmd - c.name - 10;
    const cmdW = c.su - 28 - c.cmd;

    rows.forEach((id, i) => {
      const m = moves[id];
      const ry = hy + 18 + i * rowH;
      if (i % 2 === 1) {
        g.fillStyle = 'rgba(255,255,255,0.03)';
        g.fillRect(x + 12, ry - 4, w - 24, rowH - 2);
      }
      const h0 = (m.hits && m.hits[0]) || m;
      const hitStun = Math.max(TUNE.minStun, Math.round((h0.hitstun || 0) + TUNE.hitstunBonus));
      const advOnHit = hitStun - (m.total - m.startup);
      const advOnBlock = (h0.blockstun || 0) - (m.total - m.startup);
      const fmt = (v) => `${v >= 0 ? '+' : ''}${v}`;
      label(g, id.toUpperCase(), c.id, ry, { scale: 1, color: C.text });
      label(g, fit(m.name, nameW), c.name, ry, { scale: 1, color: C.dim });
      label(g, fit(shortCmd(m), cmdW), c.cmd, ry, { scale: 1, color: C.dim });
      label(g, String(m.startup), c.su, ry, { scale: 1, align: 'right', color: C.text });
      label(g, String(m.active), c.ac, ry, { scale: 1, align: 'right', color: C.text });
      label(g, String(m.recovery), c.rc, ry, { scale: 1, align: 'right', color: C.text });
      label(g, String(m.dmg), c.dmg, ry, { scale: 1, align: 'right', color: C.text });
      label(g, (m.guard || 'mid').toUpperCase(), c.guard, ry, { scale: 1, color: C.text });
      label(g, fmt(advOnHit), c.hit, ry, { scale: 1, align: 'right', color: advOnHit >= 0 ? C.green : C.hot2 });
      label(g, fmt(advOnBlock), c.block, ry, { scale: 1, align: 'right', color: advOnBlock >= 0 ? C.green : C.hot2 });
    });
  }

  // ------------------------------------------------------------------ world overlay

  hitboxes(g, game) {
    if (!game.p1 || !game.p2) return;
    const GROUND = GROUND_LINE;
    const drawBox = (b, color, text, outlineOnly) => {
      g.globalAlpha = outlineOnly ? 0 : 0.24;
      if (!outlineOnly) px(g, b.x, GROUND - b.y - b.h, b.w, b.h, color);
      g.globalAlpha = 1;
      px(g, b.x, GROUND - b.y - b.h, b.w, 1, color);
      px(g, b.x, GROUND - b.y - 1, b.w, 1, color);
      px(g, b.x, GROUND - b.y - b.h, 1, b.h, color);
      px(g, b.x + b.w - 1, GROUND - b.y - b.h, 1, b.h, color);
      if (text) drawText(g, text, b.x + 2, GROUND - b.y - b.h - 8, { color });
    };
    for (const f of [game.p1, game.p2]) {
      const hb = f.hurtbox();
      drawBox({ x: hb.x, y: hb.y, w: hb.w, h: hb.h }, '#3fa9ff');
      const pb = f.pushbox();
      drawBox({ x: pb.x, y: pb.y, w: pb.w, h: pb.h }, '#8ee36b', null, true);
      if (f.state === 'attack' && f.move) {
        const hit = f.activeHit();
        if (hit) drawBox(f.boxToWorld(hit.box), '#ff4b3a', 'HIT');
      }
    }
    for (const p of game.projectiles) {
      const b = p.box();
      drawBox({ x: b.x, y: b.y - b.h / 2 + b.h / 2, w: b.w, h: b.h }, '#ffd25e');
    }
  }
}
