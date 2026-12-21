// Screen-space vector VFX for the trailer: impacts, slashes, shots, beams, bursts, fire, text pops.
const E = require('./engine.cjs');
const { W, H, clamp, lerp, sat, rng, hash, rgba, mix, poly, line, glow, star, burst, ring, ellipse, txt, F } = E;

function fxHit(g, x, y, age, dur, color, size = 1) {
  const f = age / dur;
  if (f < 0 || f > 1) return;
  g.save();
  g.globalCompositeOperation = 'lighter';
  // white core flash
  glow(g, x, y, 200 * size * (1 - f * 0.6), '#ffffff', (1 - f) * 0.9);
  glow(g, x, y, 300 * size * (1 - f * 0.4), color, (1 - f) * 0.7);
  g.restore();
  // star spikes
  burst(g, x, y, (90 + 210 * f) * size, 10, f * 1.2 + 0.2, '#ffffff', (1 - f) * 0.95);
  burst(g, x, y, (60 + 150 * f) * size, 8, -f * 0.9, color, (1 - f) * 0.85);
  ring(g, x, y, (30 + 230 * f) * size, (1 - f) * 14 + 2, rgba(color, 1 - f), 1 - f);
  // sparks
  const r = rng(Math.floor(x * 3 + y * 7) + 5);
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 12; i++) {
    const a = r() * 6.28;
    const d0 = (20 + r() * 40) * size + f * (120 + r() * 220) * size;
    const d1 = d0 + (30 + r() * 60) * size * (1 - f);
    g.strokeStyle = rgba(i % 2 ? '#ffffff' : color, 1 - f);
    g.lineWidth = (3 + r() * 4) * size * (1 - f * 0.5);
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x + Math.cos(a) * d0, y + Math.sin(a) * d0);
    g.lineTo(x + Math.cos(a) * d1, y + Math.sin(a) * d1);
    g.stroke();
  }
  g.restore();
}

function fxSlash(g, x1, y1, x2, y2, age, dur, color, width = 1) {
  const f = age / dur;
  if (f < 0 || f > 1) return;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const curve = len * 0.22 * (f < 0.5 ? 1 : 1);
  const cx = mx + nx * curve;
  const cy = my + ny * curve;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = 1 - f;
  const w0 = 22 * width * (1 - f * 0.6);
  const w1 = 480 * width * (1 - f * 0.5);
  // trail
  g.fillStyle = rgba(color, 0.75);
  g.beginPath();
  g.moveTo(x1, y1);
  g.quadraticCurveTo(cx, cy, x1 + dx * (0.35 + 0.65 * f), y1 + dy * (0.35 + 0.65 * f));
  g.quadraticCurveTo(mx + nx * curve * 0.6, my + ny * curve * 0.6, x1, y1);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.95)';
  g.beginPath();
  g.moveTo(x1, y1);
  g.quadraticCurveTo(cx, cy, x1 + dx * (0.22 + 0.7 * f), y1 + dy * (0.22 + 0.7 * f));
  g.quadraticCurveTo(mx + nx * curve * 0.72, my + ny * curve * 0.72, x1, y1);
  g.fill();
  glow(g, x1 + dx * (0.35 + 0.65 * f), y1 + dy * (0.35 + 0.65 * f), 140 * width, color, 0.6);
  g.restore();
}

// A lumpy projectile flying from p1 to p2.
function fxShot(g, x1, y1, x2, y2, f, color, kind = 'orb', t = 0) {
  if (f < 0 || f > 1) return;
  const e = f;
  const x = lerp(x1, x2, e);
  const y = lerp(y1, y2, e) - Math.sin(e * Math.PI) * Math.min(120, Math.hypot(x2 - x1, y2 - y1) * 0.12);
  g.save();
  g.globalCompositeOperation = 'lighter';
  // trail
  const grd = g.createLinearGradient(x, y, lerp(x1, x2, Math.max(0, e - 0.3)), lerp(y1, y2, Math.max(0, e - 0.3)));
  grd.addColorStop(0, rgba(color, 0.9));
  grd.addColorStop(1, rgba(color, 0));
  g.strokeStyle = grd;
  g.lineWidth = kind === 'ice' ? 16 : 22;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(lerp(x1, x2, Math.max(0, e - 0.3)), lerp(y1, y2, Math.max(0, e - 0.3)));
  g.stroke();
  glow(g, x, y, 110, color, 0.8);
  glow(g, x, y, 50, '#ffffff', 0.95);
  g.restore();
  if (kind === 'star') {
    star(g, x, y, 44, t * 12, '#fff6c8', 1, 5, 0.46);
    star(g, x, y, 28, -t * 10, color, 0.95, 5, 0.5);
  } else if (kind === 'ice') {
    g.save();
    g.translate(x, y);
    g.rotate(Math.atan2(y2 - y1, x2 - x1));
    poly(g, [{ x: 52, y: 0 }, { x: -26, y: -22 }, { x: -10, y: 0 }, { x: -26, y: 22 }], '#e8fbff', '#8ad8ff', 3);
    g.restore();
  } else if (kind === 'talisman') {
    g.save();
    g.translate(x, y);
    g.rotate(t * 8);
    g.fillStyle = '#ffe9a8';
    g.fillRect(-16, -42, 32, 84);
    g.strokeStyle = '#c02a2a';
    g.lineWidth = 4;
    g.strokeRect(-16, -42, 32, 84);
    g.beginPath();
    g.moveTo(0, -30);
    g.lineTo(0, 26);
    g.moveTo(-8, -14);
    g.lineTo(8, -14);
    g.moveTo(-8, 2);
    g.lineTo(8, 2);
    g.stroke();
    g.restore();
  } else if (kind === 'fire') {
    flame(g, x, y, 60, 90, color, t);
  } else if (kind === 'beam') {
    // handled elsewhere
  } else {
    ellipse(g, x, y, 30, 30, '#ffffff');
    ellipse(g, x, y, 46, 46, rgba(color, 0.55));
  }
  return { x, y };
}

// Energy beam from p1 to p2, progress f 0..1, width in px.
function fxBeam(g, x1, y1, x2, y2, f, color, width = 60, t = 0) {
  if (f <= 0) return;
  const e = sat(f);
  const x = lerp(x1, x2, e);
  const y = lerp(y1, y2, e);
  const fl = 0.85 + 0.15 * Math.sin(t * 40);
  g.save();
  g.globalCompositeOperation = 'lighter';
  const w = width * fl;
  g.strokeStyle = rgba(color, 0.45);
  g.lineWidth = w * 2.1;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x, y);
  g.stroke();
  g.strokeStyle = rgba(color, 0.85);
  g.lineWidth = w;
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x, y);
  g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.95)';
  g.lineWidth = w * 0.42;
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x, y);
  g.stroke();
  // spiraling rings along the beam
  const n = Math.floor(Math.hypot(x - x1, y - y1) / 90);
  for (let i = 0; i < n; i++) {
    const k = (i + ((t * 6) % 1)) / Math.max(1, n);
    const bx = lerp(x1, x, k);
    const by = lerp(y1, y, k);
    ellipse(g, bx, by, w * 0.9, w * 0.36, null, rgba('#ffffff', 0.35), 3);
  }
  glow(g, x, y, w * 3, color, 0.95);
  glow(g, x, y, w * 1.4, '#ffffff', 0.95);
  g.restore();
}

// Expanding magic circle on the ground or in the air.
function fxMagic(g, x, y, r, rot, color, alpha = 1, squash = 0.4) {
  if (alpha <= 0 || r <= 0) return;
  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y);
  g.scale(1, squash);
  g.globalCompositeOperation = 'lighter';
  g.strokeStyle = color;
  g.lineWidth = Math.max(3, r * 0.03);
  ring(g, 0, 0, r, Math.max(3, r * 0.035), color, 1, 1);
  ring(g, 0, 0, r * 0.86, Math.max(2, r * 0.02), color, 0.85, 1);
  ring(g, 0, 0, r * 0.45, Math.max(2, r * 0.02), color, 0.8, 1);
  for (let i = 0; i < 2; i++) {
    g.save();
    g.rotate(rot + i * Math.PI / 3);
    g.beginPath();
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      const px = Math.cos(a) * r * 0.86;
      const py = Math.sin(a) * r * 0.86;
      if (k === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
    g.stroke();
    g.restore();
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - rot * 0.5;
    star(g, Math.cos(a) * r * 1.06, Math.sin(a) * r * 1.06, r * 0.05, a, '#ffffff', 0.9, 4, 0.35);
  }
  g.restore();
}

// Big radial explosion / flash.
function fxBurst(g, x, y, age, dur, color, size = 1) {
  const f = age / dur;
  if (f < 0 || f > 1) return;
  g.save();
  g.globalCompositeOperation = 'lighter';
  glow(g, x, y, (500 + 400 * f) * size, color, (1 - f) * 0.8);
  glow(g, x, y, (260 + 200 * f) * size, '#ffffff', (1 - f) * 0.85);
  g.restore();
  burst(g, x, y, (160 + 520 * f) * size, 14, f * 0.8, rgba(color, 0.9 * (1 - f)));
  burst(g, x, y, (100 + 300 * f) * size, 10, -f * 1.1, rgba('#ffffff', 0.95 * (1 - f)));
  ring(g, x, y, (60 + 560 * f) * size, (1 - f) * 26 + 3, rgba('#ffffff', 1 - f));
  ring(g, x, y, (30 + 400 * f) * size, (1 - f) * 16 + 2, rgba(color, 1 - f));
  // debris rays
  const r = rng(77 + Math.floor(size * 13));
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 22; i++) {
    const a = r() * 6.28;
    const d0 = (60 + r() * 100) * size + f * (240 + r() * 600) * size;
    const d1 = d0 + (80 + r() * 160) * size * (1 - f);
    g.strokeStyle = rgba(i % 2 ? color : '#ffffff', (1 - f) * 0.9);
    g.lineWidth = (4 + r() * 8) * size * (1 - f * 0.4);
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x + Math.cos(a) * d0, y + Math.sin(a) * d0);
    g.lineTo(x + Math.cos(a) * d1, y + Math.sin(a) * d1);
    g.stroke();
  }
  g.restore();
}

// Stylized vector flame (layered teardrops, animated).
function flame(g, x, y, w, h, color = '#ff7a2f', t = 0, seed = 0) {
  const layers = [
    [1.0, 1.0, color, 0.9],
    [0.66, 0.72, '#ffb03a', 0.95],
    [0.36, 0.46, '#fff0a0', 0.95],
  ];
  g.save();
  g.globalCompositeOperation = 'lighter';
  glow(g, x, y - h * 0.3, Math.max(w, h) * 1.4, color, 0.45);
  for (const [ws, hs, col, a] of layers) {
    const wob = Math.sin(t * 9 + seed) * w * 0.16;
    const wob2 = Math.cos(t * 13 + seed * 2) * w * 0.12;
    g.fillStyle = rgba(col, a);
    g.beginPath();
    g.moveTo(x - (w * ws) / 2, y);
    g.quadraticCurveTo(x - (w * ws) * 0.72, y - h * hs * 0.45, x + wob * 0.6, y - h * hs * 0.72);
    g.quadraticCurveTo(x + wob, y - h * hs * 0.95, x + wob2, y - h * hs);
    g.quadraticCurveTo(x + wob * 0.2, y - h * hs * 0.86, x + wob2 * 0.4 + w * ws * 0.28, y - h * hs * 0.6);
    g.quadraticCurveTo(x + (w * ws) * 0.72, y - h * hs * 0.4, x + (w * ws) / 2, y);
    g.closePath();
    g.fill();
  }
  g.restore();
}

// Jagged lightning between two points.
function fxLightning(g, x1, y1, x2, y2, color, t, seed = 1, width = 10) {
  const r = rng(seed * 17 + Math.floor(t * 18));
  const pts = [[x1, y1]];
  const n = 9;
  for (let i = 1; i < n; i++) {
    const f = i / n;
    const bx = lerp(x1, x2, f);
    const by = lerp(y1, y2, f);
    pts.push([bx + (r() - 0.5) * 110, by + (r() - 0.5) * 110]);
  }
  pts.push([x2, y2]);
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.lineJoin = 'round';
  g.lineCap = 'round';
  for (const [w, col, a] of [[width * 4, color, 0.35], [width * 2, color, 0.8], [width * 0.8, '#ffffff', 1]]) {
    g.strokeStyle = rgba(col, a);
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.stroke();
  }
  glow(g, x2, y2, 220, color, 0.9);
  g.restore();
}

// Comic impact word ("BAM!", "DOKAN!") with pop scale.
function fxWord(g, x, y, age, dur, word, color = '#ffe066', size = 130, angle = -0.1) {
  const f = age / dur;
  if (f < 0 || f > 1) return;
  const pop = f < 0.18 ? E.backOut(f / 0.18) : 1;
  const a = f > 0.75 ? 1 - (f - 0.75) / 0.25 : 1;
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.scale(pop, pop);
  g.globalAlpha *= a;
  // jagged starburst plate
  burst(g, 0, 0, size * 1.25, 12, 0.3, '#1a0c2a', 0.92);
  burst(g, 0, 0, size * 1.1, 12, 0.3, color, 1);
  burst(g, 0, 0, size * 0.82, 12, 0.3, '#fff6d8', 0.92);
  txt(g, word, 0, size * 0.26, { family: F.COMIC, size: size * 0.86, fill: '#20103a', stroke: '#ffffff', lw: size * 0.1, align: 'center', spacing: 2 });
  g.restore();
}

// Radial speed lines with a focus point (screen space).
function fxSpeed(g, cx, cy, t, color = '#ffffff', alpha = 0.5, inner = 360) {
  E.speedLines(g, cx, cy, { n: 54, seed: 5 + Math.floor(t * 12), color, alpha, inner, spin: 0.4, width: 0.008 });
}

// Super cut-in band: bold name strip that slides across.
function cutInBand(g, x, y, w, h, p, colA, colB, skew = -0.25) {
  if (p <= 0) return;
  const e = E.easeOut(p);
  g.save();
  g.translate(x, y);
  g.transform(1, 0, skew, 1, 0, 0);
  const ww = w * e;
  const gr = g.createLinearGradient(-ww / 2, 0, ww / 2, 0);
  gr.addColorStop(0, colA);
  gr.addColorStop(1, colB);
  g.fillStyle = gr;
  g.fillRect(-ww / 2, -h / 2, ww, h);
  g.fillStyle = 'rgba(255,255,255,0.22)';
  g.fillRect(-ww / 2, -h / 2, ww, h * 0.16);
  g.restore();
}

module.exports = { fxHit, fxSlash, fxShot, fxBeam, fxMagic, fxBurst, flame, fxLightning, fxWord, fxSpeed, cutInBand };
