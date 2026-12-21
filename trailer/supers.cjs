// Chorus 1: rapid super-move montage. Each shot is one bar long.
const E = require('./engine.cjs');
const X = require('./fx.cjs');
const A = require('./env_a.cjs');
const B = require('./env_b.cjs');
const C = require('./env_c.cjs');
const ENVS = { ...A, ...B, ...C };
const { W, H, F, clamp, lerp, sat, smooth, easeOut, easeInOut, backOut, prog, rng, hash, rgba, mix, makeCam, prepCam, project, txt, glow, star, burst, ring, ellipse, flash, sprite, poly, rect } = E;

// Shared big super cut-in title.
function superTitle(g, lt, name, sub, colA, colB) {
  const pin = prog(lt, 0.0, 0.28);
  const pout = prog(lt, 1.1, 1.45);
  if (pin <= 0 || pout >= 1) return;
  const e = easeOut(pin);
  const y = H * 0.78 + pout * 60;
  g.save();
  g.globalAlpha = 1 - pout * pout;
  g.translate(lerp(-W * 0.6, 0, e) + W / 2, y);
  g.transform(1, 0, -0.22, 1, 0, 0);
  const bw = 1500;
  const gr = g.createLinearGradient(-bw / 2, 0, bw / 2, 0);
  gr.addColorStop(0, rgba(colA, 0.95));
  gr.addColorStop(0.6, rgba(colB, 0.9));
  gr.addColorStop(1, rgba(colB, 0));
  g.fillStyle = gr;
  g.fillRect(-bw / 2, -74, bw, 148);
  g.fillStyle = 'rgba(255,255,255,0.25)';
  g.fillRect(-bw / 2, -74, bw, 16);
  g.fillStyle = '#ffffff';
  g.fillRect(-bw / 2, 62, bw, 8);
  g.restore();
  g.save();
  g.globalAlpha = 1 - pout * pout;
  g.translate(lerp(-W * 0.6, 0, e), 0);
  txt(g, sub, 190, y - 62, { family: F.UI, size: 34, fill: '#1a1030', spacing: 8 });
  txt(g, name, 186, y + 48, { family: F.DISPLAY, size: 128, fill: '#ffffff', stroke: '#140a26', lw: 12, spacing: 5, shadow: rgba(colA, 0.9), shadowBlur: 26 });
  g.restore();
}

function entryExit(g, lt, dur, accent) {
  const a = Math.max(lt < 0.09 ? 1 - lt / 0.09 : 0, lt > dur - 0.1 ? (lt - (dur - 0.1)) / 0.1 : 0);
  if (a > 0) flash(g, mix(accent || '#ffffff', '#ffffff', 0.6), a * 0.92);
}

// ---- 1. Reimu: Fantasy Seal
function superReimu(g, lt, dur) {
  const cam = makeCam(0.3, 2.2, -6.2, Math.sin(lt * 2) * 0.03, 0.06, 50);
  prepCam(cam);
  A.shrine(g, cam, lt + 20, {});
  // glowing yin-yang orb
  const ox = 1180 + Math.sin(lt * 2) * 20;
  const oy = 470;
  glow(g, ox, oy, 480, '#ffd25e', 0.6);
  X.fxMagic(g, ox, oy, 300 + 30 * Math.sin(lt * 8), lt * 3, '#ffd25e', 0.9, 1);
  // orbiting talismans
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + lt * 2.5;
    const rx = ox + Math.cos(a) * (360 + 60 * Math.sin(lt * 4 + i));
    const ry = oy + Math.sin(a) * 200;
    g.save();
    g.translate(rx, ry);
    g.rotate(a + lt * 4);
    g.fillStyle = '#ffe9a8';
    g.fillRect(-14, -40, 28, 80);
    g.strokeStyle = '#d02a2a';
    g.lineWidth = 4;
    g.strokeRect(-14, -40, 28, 80);
    g.beginPath();
    g.moveTo(0, -26);
    g.lineTo(0, 26);
    g.stroke();
    glow(g, 0, 0, 60, '#ffd25e', 0.7);
    g.restore();
  }
  // yin yang disc
  ellipse(g, ox, oy, 150, 150, '#fff6d8', '#ffd25e', 8);
  g.save();
  g.beginPath();
  g.arc(ox, oy, 150, Math.PI / 2, Math.PI * 1.5);
  g.fillStyle = '#ff7a5a';
  g.fill();
  g.beginPath();
  g.arc(ox, oy - 75, 75, -Math.PI / 2, Math.PI / 2);
  g.fill();
  ellipse(g, ox, oy - 75, 24, 24, '#fff6d8');
  ellipse(g, ox, oy + 75, 24, 24, '#ff7a5a');
  g.restore();
  // hero
  const pp = backOut(sat(lt / 0.3));
  if (pp > 0) {
    g.save();
    g.translate(430, 1010);
    g.scale(pp, pp);
    glow(g, 0, -360, 380, '#ffd25e', 0.35);
    sprite(g, 'reimu', 'SP3', lt, { x: 0, y: 0, hpx: 860 });
    g.restore();
  }
  // shock burst ring expanding
  const f = sat(lt / dur);
  glow(g, ox, oy, 300 + 700 * f, '#fff0c0', (1 - f) * 0.8);
  ring(g, ox, oy, 200 + 800 * f, 18 * (1 - f) + 2, rgba('#ffffff', 1 - f));
  burst(g, ox, oy, 220 + 520 * f, 16, f * 1.2, rgba('#ffd25e', (1 - f) * 0.7));
  E.drift(g, lt + 5, { n: 40, seed: 3, colors: ['#ffe08a', '#ffd25e', '#ffffff'], size: 3.2, kind: 'spark', speed: 0.2, alpha: 0.9, dy: -0.2 });
  superTitle(g, lt, 'FANTASY SEAL', 'REIMU  •  SPIRIT SIGN', '#ffd25e', '#c03a1a');
  entryExit(g, lt, dur, '#ffd25e');
  E.letterbox(g, 86, 1);
}

// ---- 2. Marisa: Master Spark
function superMarisa(g, lt, dur) {
  const cam = makeCam(0, 5.5, -8, -0.02, 0.06, 52);
  prepCam(cam);
  A.starfield(g, cam, lt + 33, {});
  // giant beam from left to right
  const y = 470;
  const x0 = 520;
  const grow = easeOut(sat(lt / 0.3));
  const x1 = lerp(x0, W + 200, grow);
  const fl = 0.85 + 0.15 * Math.sin(lt * 50);
  // rainbow outer layers
  const cols = ['#ff5fa2', '#ffe04a', '#8affc0', '#6ad8ff', '#b08aff'];
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < cols.length; i++) {
    g.strokeStyle = rgba(cols[i], 0.45);
    g.lineWidth = (240 - i * 34) * fl;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x0, y + (i - 2) * 12);
    g.lineTo(x1, y + (i - 2) * 12);
    g.stroke();
  }
  g.strokeStyle = 'rgba(255,255,255,0.95)';
  g.lineWidth = 110 * fl;
  g.beginPath();
  g.moveTo(x0, y);
  g.lineTo(x1, y);
  g.stroke();
  // spirals along beam
  for (let i = 0; i < 14; i++) {
    const bx = x0 + ((i * 150 + lt * 900) % Math.max(1, x1 - x0));
    ellipse(g, bx, y, 150 * fl, 60 * fl, null, 'rgba(255,255,255,0.55)', 5);
  }
  glow(g, x1, y, 420, '#fff6c8', 0.95);
  glow(g, x1, y, 220, '#ffffff', 1);
  g.restore();
  // magic circle at the broom
  X.fxMagic(g, x0 + 40, y, 240, lt * 3, '#ffe04a', 0.85, 1);
  X.fxMagic(g, x0 + 40, y, 320, -lt * 2, '#ff9ac4', 0.5, 1);
  // hero
  const pp = backOut(sat(lt / 0.3));
  if (pp > 0) {
    g.save();
    g.translate(400, 1000);
    g.scale(pp, pp);
    glow(g, 0, -340, 380, '#ffe04a', 0.4);
    sprite(g, 'marisa', 'SP3', lt, { x: 0, y: 0, hpx: 880 });
    g.restore();
  }
  // sparkles
  E.drift(g, lt + 9, { n: 50, seed: 7, colors: ['#ffe066', '#ff9ac4', '#8ad8ff', '#ffffff'], size: 3.4, kind: 'spark', speed: 0.3, alpha: 0.9, dx: 0.25, dy: -0.04 });
  superTitle(g, lt, 'MASTER SPARK!!', 'MARISA  •  LOVE SIGN', '#ffe04a', '#c02a6a');
  entryExit(g, lt, dur, '#ffe04a');
  E.letterbox(g, 86, 1);
}

// ---- 3. Mokou: Undying Phoenix
function superMokou(g, lt, dur) {
  const cam = makeCam(0, 2.4, -7.5, 0.02, 0.05, 52);
  prepCam(cam);
  C.bambooFire(g, cam, lt + 50, {});
  const f = sat(lt / dur);
  // rising sun-like fire ball
  const cx = W * 0.5, cy = H * 0.42;
  glow(g, cx, cy, 520 + 120 * Math.sin(lt * 6), '#ff7a2f', 0.6);
  // vector phoenix: wings of layered flame
  g.save();
  g.translate(cx, cy);
  g.globalCompositeOperation = 'lighter';
  const flap = Math.sin(lt * 6) * 0.16;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const k = i / 5;
      const col = ['#ff3a1a', '#ff6a1a', '#ff9a2a', '#ffc04a', '#ffe08a', '#fff6d0'][i];
      const tipX = side * (360 + i * 56);
      const tipY = -250 + i * 34 - (i % 2) * 40 - flap * 260;
      const midX = side * (150 + i * 34);
      const midY = -130 - (i % 3) * 34 + i * 14 + flap * 180;
      g.fillStyle = rgba(col, 0.72);
      g.beginPath();
      g.moveTo(side * (20 + i * 10), 30 + i * 6);
      g.quadraticCurveTo(midX, midY, tipX, tipY);
      g.quadraticCurveTo(midX + side * 20, midY + 70 + i * 8, side * (30 + i * 10), 70 + i * 8);
      g.closePath();
      g.fill();
    }
  }
  // body + head
  X.flame(g, 0, 210, 260, 420, '#ff6a1a', lt * 1.4, 1);
  X.flame(g, 0, 120, 150, 260, '#ffb03a', lt * 1.7, 2);
  // tail feathers
  for (let i = -2; i <= 2; i++) {
    X.flame(g, i * 46, 330, 110, 280 - Math.abs(i) * 40, '#ff8a2a', lt * 1.2 + i, 4 + i);
  }
  g.restore();
  // embers rising
  E.drift(g, lt + 20, { n: 110, seed: 33, colors: ['#ff8a2a', '#ffe08a', '#ff4a1a', '#fff0a0'], size: 3.4, kind: 'ember', speed: 0.26, alpha: 0.95, dy: -0.3, dx: 0.04 });
  // hero
  const pp = backOut(sat(lt / 0.3));
  if (pp > 0) {
    g.save();
    g.translate(1390, 1000);
    g.scale(pp, pp);
    sprite(g, 'mokou', 'SP3_PHOENIX', lt, { x: 0, y: 0, hpx: 880, flip: true });
    g.restore();
  }
  // shock rings
  ring(g, cx, cy, 180 + 500 * f, 20 * (1 - f) + 3, rgba('#ffe08a', 1 - f));
  burst(g, cx, cy, 200 + 380 * f, 14, f, rgba('#ffb03a', (1 - f) * 0.6));
  superTitle(g, lt, 'UNDYING PHOENIX', 'MOKOU  •  FUJIYAMA VOLCANO', '#ff8a2a', '#8a1a06');
  entryExit(g, lt, dur, '#ff8a2a');
  E.letterbox(g, 86, 1);
}

// ---- 4. Cirno: Perfect Freeze
function superCirno(g, lt, dur) {
  const cam = makeCam(0, 2.2, -7.2, -0.02, 0.03, 52);
  prepCam(cam);
  A.frost(g, cam, lt + 40, {});
  // freeze overlay: frosty white flash at start
  const f = sat(lt / dur);
  // trapped foe silhouette made of ice
  const tx = 1380, ty = 960;
  const grow = easeOut(sat((lt - 0.1) / 0.35));
  if (grow > 0) {
    g.save();
    g.globalAlpha = grow;
    glow(g, tx, ty - 300, 420, '#8ae8ff', 0.55);
    // spiky ice prison
    for (let i = 0; i < 9; i++) {
      const bx = tx - 220 + i * 55;
      const bh = (240 + 160 * hash(i * 3.3)) * grow;
      E.crystal3 ? null : null;
      poly(g, [{ x: bx - 34, y: ty }, { x: bx + (i % 2 ? 20 : -10), y: ty - bh }, { x: bx + 34, y: ty }], i % 2 ? '#bfefff' : '#8ad8ff', '#ffffff', 3);
      poly(g, [{ x: bx - 6, y: ty }, { x: bx + (i % 2 ? 12 : -4), y: ty - bh * 0.92 }, { x: bx + 14, y: ty }], 'rgba(255,255,255,0.75)');
    }
    // frozen silhouette (Reisen-like blocks, abstract)
    ellipse(g, tx, ty - 270, 120, 150, 'rgba(200,245,255,0.75)', '#ffffff', 5);
    poly(g, [{ x: tx - 150, y: ty }, { x: tx - 90, y: ty - 190 }, { x: tx + 90, y: ty - 190 }, { x: tx + 150, y: ty }], 'rgba(200,245,255,0.7)', '#ffffff', 5);
    g.restore();
  }
  // snowflake crystals in the air
  for (let i = 0; i < 7; i++) {
    const sx = 200 + i * 260 + Math.sin(lt + i) * 30;
    const sy = 200 + ((i * 137) % 420);
    const R = 46 + (i % 3) * 22;
    g.save();
    g.translate(sx, sy);
    g.rotate(lt * (0.6 + i * 0.1));
    g.strokeStyle = 'rgba(230,252,255,0.85)';
    g.lineWidth = 5;
    for (let k = 0; k < 6; k++) {
      g.rotate(Math.PI / 3);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(R, 0);
      g.moveTo(R * 0.6, 0);
      g.lineTo(R * 0.8, -R * 0.24);
      g.moveTo(R * 0.6, 0);
      g.lineTo(R * 0.8, R * 0.24);
      g.stroke();
    }
    glow(g, 0, 0, R * 2, '#8ae8ff', 0.35);
    g.restore();
  }
  // hero
  const pp = backOut(sat(lt / 0.3));
  if (pp > 0) {
    g.save();
    g.translate(420, 1010);
    g.scale(pp, pp);
    glow(g, 0, -330, 360, '#8ae8ff', 0.4);
    sprite(g, 'cirno', 'SP3', lt, { x: 0, y: 0, hpx: 820 });
    g.restore();
  }
  // icy mist sweeping in
  E.drift(g, lt + 3, { n: 70, seed: 11, colors: ['#ffffff', '#d8f8ff'], size: 3.4, kind: 'snow', speed: 0.24, alpha: 0.9, dx: 0.1, dy: 0.06 });
  glow(g, W / 2, H / 2, 900, '#bfefff', 0.14 * grow);
  superTitle(g, lt, 'PERFECT FREEZE', 'CIRNO  •  ICE SIGN', '#8ae8ff', '#1a4a8a');
  entryExit(g, lt, dur, '#8ae8ff');
  E.letterbox(g, 86, 1);
}

// ---- 5. Youmu: Hundred Petals, One Cut
function superYoumu(g, lt, dur) {
  const cam = makeCam(0, 2.3, -7.4, 0.02, 0.03, 52);
  prepCam(cam);
  B.cherry(g, cam, lt + 60, {});
  // giant diagonal slash
  const f = sat(lt / dur);
  const sl = easeOut(sat(lt / 0.22));
  const x1 = 140, y1 = 880, x2 = 1800, y2 = 190;
  X.fxSlash(g, lerp(x1, x2, 0), y1, x2, y2, sat(lt / 0.5), 0.5, '#7fe8a8', 2.2);
  glow(g, W / 2, H / 2, 700, '#bfffe0', 0.3 * sl);
  // white flash cut line
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.strokeStyle = rgba('#ffffff', 0.95 * (1 - f * 0.7));
  g.lineWidth = 26 * (1 - f * 0.6) + 4;
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(lerp(x1, x2, Math.min(1, sl * 1.4)), lerp(y1, y2, Math.min(1, sl * 1.4)));
  g.stroke();
  g.strokeStyle = rgba('#7fe8a8', 0.7);
  g.lineWidth = 60 * (1 - f) + 6;
  g.stroke();
  g.restore();
  // petal explosion from the slash
  const rr = rng(31);
  for (let i = 0; i < 46; i++) {
    const u = rr();
    const bx = lerp(x1, x2, u);
    const by = lerp(y1, y2, u);
    const a = rr() * 6.28;
    const d = (60 + rr() * 380) * easeOut(f);
    const col = ['#ff9ec4', '#ffc2dc', '#ffd9e8', '#f26a9e', '#ffffff'][i % 5];
    g.save();
    g.translate(bx + Math.cos(a) * d, by + Math.sin(a) * d);
    g.rotate(a + lt * 4);
    g.globalAlpha = 0.9 * (1 - f * 0.4);
    ellipse(g, 0, 0, 16 + rr() * 14, 8 + rr() * 5, col);
    g.restore();
  }
  // hero
  const pp = backOut(sat(lt / 0.3));
  if (pp > 0) {
    g.save();
    g.translate(430, 1005);
    g.scale(pp, pp);
    glow(g, 0, -340, 360, '#7fe8a8', 0.4);
    sprite(g, 'youmu', 'SP3', lt, { x: 0, y: 0, hpx: 870 });
    g.restore();
  }
  // spirit wisp
  glow(g, 760 + Math.sin(lt * 3) * 60, 760 + Math.cos(lt * 2.4) * 40, 130, '#e8fff2', 0.7);
  ellipse(g, 760 + Math.sin(lt * 3) * 60, 760 + Math.cos(lt * 2.4) * 40, 46, 60, 'rgba(240,255,246,0.85)');
  superTitle(g, lt, 'HUNDRED PETALS, ONE CUT', 'YOUMU  •  HUMAN REALM', '#7fe8a8', '#1a6a4a');
  entryExit(g, lt, dur, '#7fe8a8');
  E.letterbox(g, 86, 1);
}

// ---- 6. Remilia: Scarlet Moon
function superRemilia(g, lt, dur) {
  const cam = makeCam(0.2, 2.5, -8, 0.02, 0.07, 52);
  prepCam(cam);
  B.scarlet(g, cam, lt + 70, {});
  const f = sat(lt / dur);
  // giant crimson spear crossing the screen
  const grow = easeOut(sat(lt / 0.25));
  const sx = 260, sy = 300, ex = 1840, ey = 840;
  const cx = lerp(sx, ex, grow), cy = lerp(sy, ey, grow);
  g.save();
  g.globalCompositeOperation = 'lighter';
  const gr = g.createLinearGradient(sx, sy, cx, cy);
  gr.addColorStop(0, 'rgba(255,60,90,0)');
  gr.addColorStop(0.5, 'rgba(255,80,110,0.8)');
  gr.addColorStop(1, 'rgba(255,200,220,0.95)');
  g.strokeStyle = gr;
  g.lineWidth = 70 * (1 - f * 0.5);
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(sx, sy);
  g.lineTo(cx, cy);
  g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.lineWidth = 20;
  g.beginPath();
  g.moveTo(sx, sy);
  g.lineTo(cx, cy);
  g.stroke();
  // spear head
  g.translate(cx, cy);
  g.rotate(Math.atan2(ey - sy, ex - sx));
  poly(g, [{ x: 110, y: 0 }, { x: -50, y: -66 }, { x: -10, y: 0 }, { x: -50, y: 66 }], '#ffd0dc', '#ff4a6a', 8);
  glow(g, 110, 0, 240, '#ff4a6a', 0.9);
  g.restore();
  // bat swarm spiral
  const rr = rng(13);
  for (let i = 0; i < 26; i++) {
    const a = lt * 2 + i * 0.7;
    const d = 200 + (i % 7) * 90;
    const bx = W / 2 + Math.cos(a) * d * 1.5;
    const by = 430 + Math.sin(a) * d * 0.7;
    E.bat ? null : null;
    // simple bat
    g.save();
    g.translate(bx, by);
    g.fillStyle = '#240612';
    g.scale(1.2 + (i % 3) * 0.4, 1.2 + (i % 3) * 0.4);
    const flap = Math.sin(lt * 16 + i) * 8;
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(-14, -10 - flap, -30, -4);
    g.lineTo(-20, 6);
    g.lineTo(0, 3);
    g.lineTo(20, 6);
    g.lineTo(30, -4);
    g.quadraticCurveTo(14, -10 - flap, 0, 0);
    g.fill();
    g.restore();
  }
  // hero
  const pp = backOut(sat(lt / 0.3));
  if (pp > 0) {
    g.save();
    g.translate(450, 1000);
    g.scale(pp, pp);
    glow(g, 0, -350, 380, '#ff4a6a', 0.42);
    sprite(g, 'remilia', 'SP3', lt, { x: 0, y: 0, hpx: 860 });
    g.restore();
  }
  burst(g, 1480, 660, 160 + 420 * f, 12, f, rgba('#ff4a6a', (1 - f) * 0.85));
  ring(g, 1480, 660, 80 + 500 * f, 18 * (1 - f) + 2, rgba('#ffb0c8', 1 - f));
  E.drift(g, lt + 8, { n: 60, seed: 21, colors: ['#ff4a6a', '#ffb0c0', '#9a6bff'], size: 3, kind: 'ember', speed: 0.26, alpha: 0.9, dy: -0.12 });
  superTitle(g, lt, 'SCARLET MOON', 'REMILIA  •  DIVINE SPEAR', '#ff5a7a', '#5a0a20');
  entryExit(g, lt, dur, '#ff5a7a');
  E.letterbox(g, 86, 1);
}

// ---- 7. Yuuka: Garden Party
function superYuuka(g, lt, dur) {
  const cam = makeCam(0, 2.3, -7.8, 0, 0.04, 52);
  prepCam(cam);
  C.garden(g, cam, lt + 30, {});
  const f = sat(lt / dur);
  // spiral storm of petals and flowers
  const cx = W * 0.56, cy = H * 0.46;
  glow(g, cx, cy, 560 + 80 * Math.sin(lt * 5), '#ff8fc2', 0.4);
  for (let i = 0; i < 70; i++) {
    const a = lt * 2.6 + i * 0.55;
    const d = 40 + (i % 14) * 46 * (0.4 + f * 0.9);
    const px = cx + Math.cos(a) * d * 1.5;
    const py = cy + Math.sin(a) * d * 0.85;
    const col = ['#ff8fc2', '#ffe066', '#9dffbf', '#ff9ec4', '#ffffff', '#c4122a'][i % 6];
    g.save();
    g.translate(px, py);
    g.rotate(a * 1.5);
    if (i % 3 === 0) {
      for (let k = 0; k < 5; k++) {
        g.rotate(Math.PI / 2.5);
        ellipse(g, 22, 0, 20, 9, col);
      }
      ellipse(g, 0, 0, 10, 10, '#ffe066');
    } else {
      ellipse(g, 0, 0, 20, 11, col);
    }
    g.restore();
  }
  // giant sunflower rising behind the storm
  const sx = cx + 60, sy = cy - 40;
  glow(g, sx, sy + 120, 460, '#9dffbf', 0.35);
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * 6.28 + lt * 0.6;
    g.save();
    g.translate(sx + Math.cos(a) * 160, sy + Math.sin(a) * 160);
    g.rotate(a);
    ellipse(g, 0, 0, 58, 22, i % 2 ? '#ffe066' : '#ffd23a', '#b06a1a', 3);
    g.restore();
  }
  ellipse(g, sx, sy, 118, 118, '#6b3a16', '#ffe066', 10);
  const pp = backOut(sat(lt / 0.3));
  if (pp > 0) {
    g.save();
    g.translate(430, 1005);
    g.scale(pp, pp);
    glow(g, 0, -350, 380, '#ff8fc2', 0.4);
    sprite(g, 'yuuka', 'SP3', lt, { x: 0, y: 0, hpx: 880 });
    g.restore();
  }
  ring(g, cx, cy, 200 + 520 * f, 18 * (1 - f) + 3, rgba('#ffe066', 1 - f));
  E.drift(g, lt + 4, { n: 70, seed: 17, colors: ['#ffb0d8', '#ffe066', '#b8ffd0', '#ffffff'], size: 4, kind: 'petal', speed: 0.22, alpha: 0.9, lighter: false, dx: 0.1, dy: -0.08 });
  superTitle(g, lt, 'GARDEN PARTY', 'YUUKA  •  FLOWER MASTER', '#ff8fc2', '#7a1a5a');
  entryExit(g, lt, dur, '#ff8fc2');
  E.letterbox(g, 86, 1);
}

// ---- 8. Suika: Banquet of Spirits
function superSuika(g, lt, dur) {
  const cam = makeCam(0, 2.4, -7.6, 0, 0.04, 52);
  prepCam(cam);
  C.festival(g, cam, lt + 44, {});
  const f = sat(lt / dur);
  // giant oni spirit burst + gourd
  const cx = W * 0.56, cy = H * 0.44;
  // coloured spirit orbs swirling
  for (let i = 0; i < 26; i++) {
    const a = lt * 2.2 + i * 0.9;
    const d = 120 + (i % 9) * 70;
    const bx = cx + Math.cos(a) * d * 1.3;
    const by = cy + Math.sin(a) * d * 0.8;
    const col = ['#ff8a3c', '#ffb347', '#b07dff', '#ffd25e', '#ffe08a'][i % 5];
    glow(g, bx, by, 110, col, 0.6);
    ellipse(g, bx, by, 34 + (i % 3) * 12, 34 + (i % 3) * 12, mix(col, '#ffffff', 0.35), rgba(col, 0.8), 4);
  }
  // giant gourd silhouette
  glow(g, cx, cy, 480, '#ffb347', 0.6 + 0.2 * Math.sin(lt * 8));
  glow(g, cx, cy - 30, 220, '#ffffff', 0.65);
  // shockwave
  ring(g, cx, cy, 160 + 700 * f, 22 * (1 - f) + 3, rgba('#ffe08a', 1 - f));
  ring(g, cx, cy, 100 + 460 * f, 16 * (1 - f) + 2, rgba('#b07dff', (1 - f) * 0.9));
  burst(g, cx, cy, 220 + 480 * f, 16, f * 1.4, rgba('#ffb347', (1 - f) * 0.75));
  const pp = backOut(sat(lt / 0.3));
  if (pp > 0) {
    g.save();
    g.translate(440, 1010);
    g.scale(pp, pp);
    glow(g, 0, -340, 400, '#ffb347', 0.42);
    sprite(g, 'suika', 'SP3', lt, { x: 0, y: 0, hpx: 880 });
    g.restore();
  }
  E.drift(g, lt + 6, { n: 80, seed: 29, colors: ['#ffd08a', '#ff9a6a', '#b08aff', '#ffe0a0'], size: 3.4, kind: 'ember', speed: 0.24, alpha: 0.9, dy: -0.16 });
  superTitle(g, lt, 'BANQUET OF SPIRITS', 'SUIKA  •  BIG EATER', '#ffb347', '#6a2aa0');
  entryExit(g, lt, dur, '#ffb347');
  E.letterbox(g, 86, 1);
}

const SUPERS = [
  { fn: superReimu, color: '#ffd25e' },
  { fn: superMarisa, color: '#ffe04a' },
  { fn: superMokou, color: '#ff8a2a' },
  { fn: superCirno, color: '#8ae8ff' },
  { fn: superYoumu, color: '#7fe8a8' },
  { fn: superRemilia, color: '#ff5a7a' },
  { fn: superYuuka, color: '#ff8fc2' },
  { fn: superSuika, color: '#ffb347' },
];

module.exports = { SUPERS };
