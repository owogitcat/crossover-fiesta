// Vector environments, part C: sunflower garden, festival night, lunar bamboo, burning bamboo, FIESTA stage.
const E = require('./engine.cjs');
const C = require('./env_common.cjs');
const { W, H, clamp, lerp, sat, rng, hash, rgba, mix, poly, line, poly3, line3, box3, cyl3, crystal3, project, skyDir, horizonY, glow, star, ring, ellipse } = E;
const { skyGradient, stars, moon, cloud, ridge, torii, stoneLantern, fir, bamboo, cherryTree, sunflower, pillar, bookshelf, floatingIsland, bat } = C;

function rect2(g, x, y, w, h, fill, stroke, lw) {
  g.beginPath();
  g.rect(x, y, w, h);
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = lw || 1;
    g.stroke();
  }
}

// ---------------------------------------------------------------- Sunflower garden (Yuuka)
function garden(g, cam, t, o = {}) {
  skyGradient(g, [
    [0, '#2a6ad0'],
    [0.3, '#5a9ae8'],
    [0.52, '#a8d4f8'],
    [0.64, '#ffe8b0'],
    [0.7, '#ffd27a'],
    [0.75, '#7ab04a'],
    [1, '#2a5a1e'],
  ]);
  // sun
  const sp = skyDir(cam, 0.5, 0.62);
  if (sp) {
    glow(g, sp.x, sp.y, 520, '#fff0a0', 0.65);
    glow(g, sp.x, sp.y, 170, '#ffffff', 0.8);
    ellipse(g, sp.x, sp.y, 62, 62, '#fffbe0');
  }
  cloud(g, cam, -0.4, 0.4, 520, '#ffffff', '#d8ecff', 3, 0.92, t * 0.004);
  cloud(g, cam, 0.25, 0.28, 620, '#fffaf0', '#ffe0c0', 8, 0.88, -t * 0.003);
  cloud(g, cam, 0.95, 0.5, 400, '#ffffff', '#e0e8ff', 5, 0.85, t * 0.003);
  cloud(g, cam, -1.05, 0.52, 380, '#fff8f0', '#d8e4ff', 12, 0.8, t * 0.002);
  ridge(g, cam, { r: 700, base: 24, amp: 52, color: '#6a9ac0', rim: '#ffffff', rimW: 2, seed: 41, ox: 0, oz: 660 });
  ridge(g, cam, { r: 520, base: 12, amp: 30, color: '#5a8a5a', seed: 47, ox: 0, oz: 480 });
  const gh = horizonY(cam);
  const yTop = gh + 24;
  // meadow
  const gr = g.createLinearGradient(0, yTop, 0, H);
  gr.addColorStop(0, '#8ab84a');
  gr.addColorStop(0.3, '#5a9632');
  gr.addColorStop(1, '#24521c');
  g.fillStyle = gr;
  g.fillRect(0, yTop, W, H - yTop);
  // sun-dappled grass strokes
  const rr = rng(63);
  g.save();
  g.lineCap = 'round';
  for (let i = 0; i < 160; i++) {
    const gx = -16 + rr() * 32;
    const gz = 0.5 + rr() * 22;
    const p = project(cam, gx, 0, gz);
    if (!p) continue;
    const hh = (0.22 + rr() * 0.3) * p.k;
    g.strokeStyle = rr() < 0.45 ? 'rgba(190,230,120,0.5)' : 'rgba(40,100,40,0.5)';
    g.lineWidth = Math.max(1.5, 0.045 * p.k);
    g.beginPath();
    g.moveTo(p.x, p.y);
    g.quadraticCurveTo(p.x + (rr() - 0.5) * hh * 0.6, p.y - hh * 0.6, p.x + (rr() - 0.5) * hh * 0.9, p.y - hh);
    g.stroke();
  }
  g.restore();
  // sunflower field rows
  const rows = [];
  for (let zi = 0; zi < 8; zi++) {
    const z = 7 + zi * 3.4;
    for (let xi = -7; xi <= 7; xi++) {
      const x = xi * 2.1 + (zi % 2 ? 1.0 : 0) + (rr() - 0.5) * 0.5;
      if (Math.abs(x) < 2.0 && z < 13) continue;
      rows.push([x, z, 2.2 + rr() * 0.9 + zi * 0.06, rr() * 2]);
    }
  }
  rows.sort((a, b) => b[1] - a[1]);
  for (const [x, z, h, rot] of rows) {
    sunflower(g, cam, x, z, h, { r: 0.4, rot: rot + Math.sin(t * 0.7 + x) * 0.05 });
  }
  // tall foreground sunflowers framing the left and right edges
  for (const [fx, fz, fh, fr] of [[-6.2, 2.4, 4.6, 0.62], [-7.8, 3.0, 5.2, 0.66], [6.6, 2.6, 4.8, 0.62], [8.2, 3.2, 5.4, 0.68], [-4.4, 4.4, 3.9, 0.52], [4.8, 4.8, 4.1, 0.54]]) {
    sunflower(g, cam, fx, fz, fh, { r: fr, rot: 0.2 + Math.sin(t * 0.8 + fx) * 0.06, petal: '#ffd84a' });
  }
  // rose arch behind the tea table
  const arch = project(cam, -1.8, 0, 9.5);
  if (arch) {
    const k = arch.k;
    g.save();
    g.strokeStyle = '#2e6a2e';
    g.lineWidth = 0.16 * k;
    g.beginPath();
    g.moveTo(arch.x - 1.6 * k, arch.y);
    g.lineTo(arch.x - 1.6 * k, arch.y - 2.2 * k);
    g.arc(arch.x, arch.y - 2.2 * k, 1.6 * k, Math.PI, 0);
    g.lineTo(arch.x + 1.6 * k, arch.y);
    g.stroke();
    const rr2 = rng(17);
    for (let i = 0; i < 26; i++) {
      const a = Math.PI + rr2() * Math.PI;
      const r0 = 1.6 + (rr2() - 0.5) * 0.5;
      const fx = arch.x + Math.cos(a) * r0 * k;
      const fy = arch.y - 2.2 * k + Math.sin(a) * r0 * k;
      const col = rr2() < 0.4 ? '#3a8a3a' : ['#ff6a9a', '#ffd25e', '#ff9ac4', '#ffffff'][i % 4];
      ellipse(g, fx, fy, 0.2 * k, 0.2 * k, col);
    }
    g.restore();
  }
  // tea table + tea set at right foreground (vector 3D-ish)
  const tb = project(cam, 3.4, 0, 3.2);
  if (tb) {
    const k = tb.k;
    // shadow
    ellipse(g, tb.x, tb.y, 1.5 * k, 0.34 * k, 'rgba(20,40,10,0.35)');
    // table cloth
    poly(g, [{ x: tb.x - 1.1 * k, y: tb.y - 1.3 * k }, { x: tb.x + 1.1 * k, y: tb.y - 1.3 * k }, { x: tb.x + 1.35 * k, y: tb.y - 0.55 * k }, { x: tb.x - 1.35 * k, y: tb.y - 0.55 * k }], '#fff4e8', 'rgba(140,60,80,0.6)', 2);
    ellipse(g, tb.x, tb.y - 1.3 * k, 1.1 * k, 0.3 * k, '#ffffff', 'rgba(200,120,140,0.7)', 2);
    // scallop lace
    for (let i = 0; i < 9; i++) {
      ellipse(g, tb.x - 1.2 * k + (i / 8) * 2.4 * k, tb.y - 0.55 * k, 0.15 * k, 0.12 * k, '#fff4e8', 'rgba(200,120,140,0.6)', 1.5);
    }
    // teapot
    ellipse(g, tb.x - 0.25 * k, tb.y - 1.62 * k, 0.34 * k, 0.26 * k, '#ff9ec4', 'rgba(120,40,70,0.7)', 2);
    ellipse(g, tb.x - 0.25 * k, tb.y - 1.84 * k, 0.1 * k, 0.07 * k, '#ffe08a', 'rgba(120,40,70,0.7)', 2);
    g.strokeStyle = '#ff9ec4';
    g.lineWidth = 0.09 * k;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(tb.x + 0.05 * k, tb.y - 1.66 * k);
    g.quadraticCurveTo(tb.x + 0.36 * k, tb.y - 1.74 * k, tb.x + 0.4 * k, tb.y - 1.94 * k);
    g.stroke();
    g.beginPath();
    g.arc(tb.x - 0.6 * k, tb.y - 1.64 * k, 0.15 * k, Math.PI * 0.5, Math.PI * 1.5);
    g.stroke();
    // steam
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    g.lineWidth = 0.05 * k;
    for (let i = 0; i < 3; i++) {
      g.beginPath();
      g.moveTo(tb.x + 0.36 * k, tb.y - 1.98 * k);
      g.quadraticCurveTo(tb.x + (0.3 + Math.sin(t * 2 + i) * 0.12) * k, tb.y - (2.2 + i * 0.16) * k, tb.x + (0.46 + Math.sin(t * 2.4 + i) * 0.1) * k, tb.y - (2.44 + i * 0.16) * k);
      g.stroke();
    }
    // cups and saucers
    for (const cx of [-0.75, 0.68]) {
      ellipse(g, tb.x + cx * k, tb.y - 1.34 * k, 0.22 * k, 0.07 * k, '#ffffff', 'rgba(160,80,100,0.6)', 1.5);
      ellipse(g, tb.x + cx * k, tb.y - 1.46 * k, 0.13 * k, 0.11 * k, '#fff0f4', 'rgba(160,80,100,0.7)', 2);
      ellipse(g, tb.x + cx * k, tb.y - 1.5 * k, 0.09 * k, 0.04 * k, '#c87a4a');
    }
    // little vase with flower
    rect2(g, tb.x + 0.1 * k, tb.y - 1.52 * k, 0.12 * k, 0.22 * k, '#8ad0ff', 'rgba(40,70,110,0.6)', 1.5);
    g.strokeStyle = '#3a8a3a';
    g.lineWidth = 0.035 * k;
    g.beginPath();
    g.moveTo(tb.x + 0.16 * k, tb.y - 1.52 * k);
    g.lineTo(tb.x + 0.16 * k, tb.y - 1.9 * k);
    g.stroke();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * 6.28;
      ellipse(g, tb.x + 0.16 * k + Math.cos(a) * 0.09 * k, tb.y - 1.94 * k + Math.sin(a) * 0.09 * k, 0.07 * k, 0.07 * k, '#ffe08a');
    }
    ellipse(g, tb.x + 0.16 * k, tb.y - 1.94 * k, 0.06 * k, 0.06 * k, '#b05a1a');
  }
  // butterflies
  const rb = rng(15);
  for (let i = 0; i < 7; i++) {
    const bx = ((rb() * W + Math.sin(t * 0.5 + i) * 120 + t * 18) % (W + 100) + W + 100) % (W + 100) - 50;
    const by = 240 + rb() * 480 + Math.cos(t * 0.7 + i * 2) * 40;
    const flap = Math.abs(Math.sin(t * 9 + i));
    const col = ['#ffe08a', '#ff9ac4', '#8ad8ff', '#ffffff'][i % 4];
    g.save();
    g.translate(bx, by);
    g.fillStyle = col;
    g.globalAlpha = 0.9;
    g.beginPath();
    g.ellipse(-8 * flap - 2, -4, 10 * flap + 2, 8, -0.4, 0, 6.3);
    g.fill();
    g.beginPath();
    g.ellipse(8 * flap + 2, -4, 10 * flap + 2, 8, 0.4, 0, 6.3);
    g.fill();
    g.fillStyle = '#3a2a1a';
    g.fillRect(-1.5, -8, 3, 14);
    g.restore();
  }
  // warm pollen / petals drifting
  E.drift(g, t, { n: 46, seed: 26, colors: ['#fff0a0', '#ffe08a', '#ffd0e0', '#ffffff'], size: 3, kind: 'petal', speed: 0.05, alpha: 0.75, dx: 0.1, dy: 0.06, lighter: false });
  // warm light overlay
  const wl = g.createLinearGradient(W, 0, W * 0.3, H);
  wl.addColorStop(0, 'rgba(255,230,150,0.22)');
  wl.addColorStop(0.5, 'rgba(255,230,150,0.04)');
  wl.addColorStop(1, 'rgba(255,230,150,0)');
  g.fillStyle = wl;
  g.fillRect(0, 0, W, H);
}

// ---------------------------------------------------------------- Mountain festival night (Suika)
function festival(g, cam, t, o = {}) {
  skyGradient(g, [
    [0, '#060822'],
    [0.3, '#161a4e'],
    [0.5, '#3a2a70'],
    [0.62, '#8a3a6e'],
    [0.7, '#e07a5a'],
    [0.74, '#2a1430'],
    [1, '#0e0818'],
  ]);
  stars(g, cam, t, { n: 240, seed: 91 });
  moon(g, cam, { az: -0.22, el: 0.52, r: 135, color: '#ffe0a0', halo: '#ff9a4a', haloAlpha: 0.5, ring: '#ffd08a' });
  cloud(g, cam, 0.45, 0.32, 480, '#3a2460', '#c05a6a', 5, 0.7, t * 0.003);
  cloud(g, cam, -0.6, 0.26, 420, '#2a1c54', '#9a4a6a', 9, 0.6, -t * 0.002);
  ridge(g, cam, { r: 600, base: 28, amp: 64, color: '#1a1238', rim: '#8a4a7a', rimW: 2, seed: 53, ox: 0, oz: 560 });
  const gh = horizonY(cam);
  const yTop = gh + 24;
  // ground: stone festival path
  const gr = g.createLinearGradient(0, yTop, 0, H);
  gr.addColorStop(0, '#3a2a4e');
  gr.addColorStop(0.35, '#2a1e3e');
  gr.addColorStop(1, '#120c22');
  g.fillStyle = gr;
  g.fillRect(0, yTop, W, H - yTop);
  // hilltop shrine silhouette
  box3(g, cam, 0, 15, 60, 12, 4.2, 5, { base: '#1a1238', top: '#2a1e54', front: '#161030', side: '#100a26' });
  crystal3(g, cam, 0, 19.2, 60, 9, 4.0, { dark: '#120c2c', light: '#3a2a6a', edge: 'rgba(255,180,120,0.3)' }, { sides: 6, rot: 0.6 });
  torii(g, cam, 0, 50, { scale: 1.5, red: '#e0502e', top: '#2a1420', dark: '#1c0e16', rope: false });
  // festival stalls (yatai) left and right
  for (const [sx, sz, rot, col] of [[-8.5, 13, 0.5, '#b02a3a'], [9, 14, -0.5, '#2a5a9a'], [-13, 20, 0.7, '#8a4a1a'], [14, 21, -0.7, '#4a2a8a']]) {
    box3(g, cam, sx, 0, sz, 4.6, 2.6, 2.4, { base: '#2a1a2a', top: '#3a2436', front: '#241624', side: '#180e18' }, { rot });
    // striped awning
    box3(g, cam, sx, 2.6, sz, 5.2, 0.5, 3.0, { base: col, top: mix(col, '#fff', 0.15), front: col, side: mix(col, '#000', 0.3) }, { rot });
    // warm window
    const [wx, wz] = C.local(sx, sz, rot, 0, -1.26);
    const wp = project(cam, wx, 1.5, wz);
    if (wp) {
      const ww = 2.4 * wp.k, wh = 1.0 * wp.k;
      glow(g, wp.x, wp.y, ww * 1.4, '#ffb050', 0.45);
      g.fillStyle = '#ffcf7a';
      g.fillRect(wp.x - ww / 2, wp.y - wh / 2, ww, wh);
      g.fillStyle = 'rgba(120,50,20,0.6)';
      for (let i = -1; i <= 1; i++) g.fillRect(wp.x + i * ww * 0.28 - ww * 0.03, wp.y - wh / 2, ww * 0.06, wh);
      g.fillRect(wp.x - ww / 2, wp.y + wh * 0.16, ww, wh * 0.06);
    }
    // hanging lanterns on the awning corners
    for (const lx of [-2.2, 2.2]) {
      const [px, pz] = C.local(sx, sz, rot, lx, -1.5);
      const pp = project(cam, px, 2.35, pz);
      if (!pp) continue;
      const rr = 0.22 * pp.k;
      glow(g, pp.x, pp.y, rr * 3.4, '#ff9a3a', 0.6);
      ellipse(g, pp.x, pp.y, rr * 0.9, rr * 1.15, '#ffcf6a', '#c04a1a', 2);
    }
  }
  // lantern strings across the sky (catenary curves with glowing paper lanterns)
  const strings = [
    [-16, 9, 16, 9, 8.6, 2.4, 0.2],
    [-14, 16, 14, 16, 9.6, 2.0, 0.35],
    [-9, 5.5, 9, 5.5, 7.4, 2.8, 0.1],
  ];
  strings.forEach(([x1, z1, x2, z2, y, sag, hue], si) => {
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const f = i / 24;
      const x = lerp(x1, x2, f);
      const z = lerp(z1, z2, f);
      const yy = y - sag * Math.sin(f * Math.PI);
      const p = project(cam, x, yy, z);
      if (p) pts.push(p);
    }
    line(g, pts, 'rgba(30,18,30,0.9)', 4);
    const n = 11;
    for (let i = 1; i < n; i++) {
      const f = i / n;
      const x = lerp(x1, x2, f);
      const z = lerp(z1, z2, f);
      const yy = y - sag * Math.sin(f * Math.PI) - 0.28;
      const p = project(cam, x, yy, z);
      if (!p) continue;
      const sw = Math.sin(t * 1.4 + i + si) * 0.1;
      const rr = 0.2 * p.k;
      const cols = ['#ff6a4a', '#ffb04a', '#ffe08a', '#ff8ab0', '#b08aff'];
      const col = cols[(i + si * 2) % cols.length];
      glow(g, p.x + sw * rr * 2, p.y, rr * 4, col, 0.55);
      ellipse(g, p.x + sw * rr * 2, p.y, rr * 0.85, rr * 1.1, mix(col, '#ffffff', 0.35), rgba(mix(col, '#000', 0.4), 0.8), 1.5);
      g.fillStyle = rgba(mix(col, '#000', 0.45), 0.7);
      g.fillRect(p.x + sw * rr * 2 - rr * 0.45, p.y - rr * 1.3, rr * 0.9, rr * 0.2);
      g.fillRect(p.x + sw * rr * 2 - rr * 0.45, p.y + rr * 1.1, rr * 0.9, rr * 0.2);
    }
  });
  // tall banner poles left and right
  for (const side of [-1, 1]) {
    cyl3(g, cam, side * 10.5, 0, 7, 0.16, 0.12, 9.5, { base: '#3a2430', side: '#4a3040', top: '#6a4a5a' }, { sides: 8 });
    const p = project(cam, side * 10.5 - side * 0.6, 7.4, 7);
    if (p) {
      g.save();
      g.translate(p.x, p.y);
      g.fillStyle = side < 0 ? '#c0303a' : '#2a4aa0';
      g.beginPath();
      g.moveTo(-0.75 * p.k, 0);
      g.lineTo(0.75 * p.k, 0);
      g.lineTo(0.75 * p.k, 3.4 * p.k);
      g.lineTo(0, 2.8 * p.k);
      g.lineTo(-0.75 * p.k, 3.4 * p.k);
      g.closePath();
      g.fill();
      g.strokeStyle = 'rgba(255,220,140,0.75)';
      g.lineWidth = Math.max(2, 0.05 * p.k);
      g.stroke();
      g.fillStyle = '#ffe6b0';
      g.font = `bold ${0.7 * p.k}px ${E.F.SERIF}`;
      g.textAlign = 'center';
      g.fillText(side < 0 ? '祭' : '酒', 0, 1.1 * p.k);
      g.restore();
    }
  }
  // sake barrels stacked right foreground
  for (const [bx, bz, r, h, col] of [[5.6, 4.6, 0.62, 1.25, '#c8a060'], [6.95, 4.9, 0.62, 1.25, '#b8904e'], [6.25, 4.75, 0.62, 1.2, '#d0aa68']]) {
    cyl3(g, cam, bx, 0, bz, r, r, h, { base: col, side: col, top: '#e8cc90', edge: 'rgba(60,36,16,0.6)' }, { sides: 16 });
    const y0 = h * 0.9;
    const p = project(cam, bx, 0.72, bz);
    if (p) {
      const k = p.k;
      g.strokeStyle = 'rgba(80,40,20,0.7)';
      g.lineWidth = Math.max(2, 0.05 * k);
      g.beginPath();
      g.ellipse(p.x, p.y, r * k, r * 0.3 * k, 0, 0, 6.3);
      g.stroke();
      E.txt(g, '酒', p.x, p.y + 0.22 * k, { size: 0.5 * k, fill: '#8a2a1a', align: 'center', family: E.F.SERIF });
    }
  }
  // confetti / fireflies
  E.drift(g, t, { n: 50, seed: 32, colors: ['#ffd08a', '#ff9a6a', '#ffe0a0', '#ff8ab0'], size: 2.8, speed: 0.07, alpha: 0.8, dy: -0.06 });
  // warm bottom glow
  const wg = g.createLinearGradient(0, H - 280, 0, H);
  wg.addColorStop(0, 'rgba(255,140,70,0)');
  wg.addColorStop(1, 'rgba(255,140,70,0.22)');
  g.fillStyle = wg;
  g.fillRect(0, H - 280, W, 280);
  const vg = g.createRadialGradient(W / 2, H * 0.52, H * 0.36, W / 2, H * 0.52, H * 0.96);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(10,4,18,0.55)');
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);
}

// ---------------------------------------------------------------- Lunar bamboo / red moon (Reisen)
function lunar(g, cam, t, o = {}) {
  skyGradient(g, [
    [0, '#0c0620'],
    [0.3, '#22104a'],
    [0.5, '#4a1a6a'],
    [0.62, '#8a2a6e'],
    [0.7, '#d85a7a'],
    [0.74, '#2a1238'],
    [1, '#0e0820'],
  ]);
  stars(g, cam, t, { n: 260, seed: 101, colors: ['#ffe0ec', '#ffffff', '#d8c0ff'] });
  const m = moon(g, cam, { az: 0.02, el: 0.5, r: 195, color: '#ffb8c8', halo: '#ff4a8a', haloAlpha: 0.3, light: '#ffe8ee', shade: '#a03a6a', craters: 14, craterColor: 'rgba(140,40,90,0.45)', ring: '#ffd0e0' });
  cloud(g, cam, 0.42, 0.42, 520, '#3a1a5a', '#a04a8a', 4, 0.6, t * 0.003);
  cloud(g, cam, -0.5, 0.36, 460, '#2a1450', '#7a3a7a', 8, 0.55, -t * 0.002);
  ridge(g, cam, { r: 560, base: 20, amp: 50, color: '#1a0c34', rim: '#a04a8a', rimW: 2, seed: 57, ox: 0, oz: 520 });
  const gh = horizonY(cam);
  const yTop = gh + 22;
  // pale lunar ground
  const gr = g.createLinearGradient(0, yTop, 0, H);
  gr.addColorStop(0, '#6a4a8a');
  gr.addColorStop(0.3, '#46306a');
  gr.addColorStop(1, '#180e30');
  g.fillStyle = gr;
  g.fillRect(0, yTop, W, H - yTop);
  // moon reflection on the ground
  const rc = project(cam, 0.5, 0, 16);
  if (rc) {
    glow(g, rc.x, rc.y, 560, '#ff8ab0', 0.22);
  }
  // layered bamboo: far light, near dark
  const layers = [
    { z: 26, col: '#3a2258', lit: '#c07ac0', n: 16, h: [8, 12], r: 0.09 },
    { z: 17, col: '#221240', lit: '#9a5aa8', n: 12, h: [9, 13], r: 0.11 },
    { z: 10.5, col: '#140a2a', lit: '#6a3a88', n: 8, h: [10, 14], r: 0.13 },
    { z: 6.0, col: '#0c0620', lit: '#3a2258', n: 4, h: [11, 15], r: 0.16 },
  ];
  for (const L of layers) {
    const rr = rng(L.z * 7 + 3);
    for (let i = 0; i < L.n; i++) {
      const x = -19 + (i / (L.n - 1)) * 38 + (rr() - 0.5) * 1.6;
      const z = L.z + (rr() - 0.5) * 3;
      if (Math.abs(x - 0.5) < 2.6 && L.z < 12) continue;
      bamboo(g, cam, x, z, L.h[0] + rr() * (L.h[1] - L.h[0]), { color: L.col, lit: L.lit, dark: mix(L.col, '#000', 0.4), r: L.r, leaf: 0.9 });
    }
  }
  // mist ribbons near the ground
  for (let i = 0; i < 5; i++) {
    const my = H * 0.58 + i * 52;
    const mx = ((t * (14 + i * 7) + i * 500) % (W + 800)) - 400;
    const mg = g.createRadialGradient(mx, my, 0, mx, my, 520);
    mg.addColorStop(0, 'rgba(210,170,255,0.2)');
    mg.addColorStop(1, 'rgba(210,170,255,0)');
    g.fillStyle = mg;
    g.fillRect(mx - 520, my - 90, 1040, 180);
  }
  // glowing dust motes drifting up
  E.drift(g, t, { n: 60, seed: 39, colors: ['#ffb8d8', '#c8a0ff', '#ffffff', '#ffd0e0'], size: 2.8, speed: 0.05, alpha: 0.8, dy: -0.08, wobble: 60 });
  // moonbeam shafts
  g.save();
  g.globalCompositeOperation = 'lighter';
  if (m) {
    for (let i = 0; i < 4; i++) {
      const a = ((i - 1.5) / 1.5) * 0.5;
      const grd = g.createLinearGradient(m.x, m.y, m.x + Math.sin(a) * 1300, m.y + Math.cos(a) * 1300);
      grd.addColorStop(0, 'rgba(255,170,200,0.07)');
      grd.addColorStop(1, 'rgba(255,170,200,0)');
      g.fillStyle = grd;
      g.beginPath();
      g.moveTo(m.x - 60, m.y);
      g.lineTo(m.x + 60, m.y);
      g.lineTo(m.x + Math.sin(a) * 1500 + 220, m.y + 1400);
      g.lineTo(m.x + Math.sin(a) * 1500 - 220, m.y + 1400);
      g.closePath();
      g.fill();
    }
  }
  g.restore();
  const vg = g.createRadialGradient(W / 2, H * 0.5, H * 0.34, W / 2, H * 0.5, H * 0.96);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(10,4,26,0.55)');
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);
}

// ---------------------------------------------------------------- Burning bamboo forest (Mokou)
function bambooFire(g, cam, t, o = {}) {
  skyGradient(g, [
    [0, '#07040e'],
    [0.3, '#1a0a1c'],
    [0.5, '#3a1218'],
    [0.62, '#8a2a12'],
    [0.7, '#e05a1a'],
    [0.74, '#20101c'],
    [1, '#0c0612'],
  ]);
  stars(g, cam, t, { n: 110, seed: 111, colors: ['#ffd8c0', '#ffffff', '#ffb090'], alpha: 0.65 });
  moon(g, cam, { az: -0.2, el: 0.5, r: 135, color: '#ff8a5a', halo: '#ff3a1a', haloAlpha: 0.4, light: '#ffc0a0', shade: '#7a1a10', craters: 10, craterColor: 'rgba(110,20,10,0.5)' });
  cloud(g, cam, 0.4, 0.38, 560, '#1a0c14', '#8a2a1a', 4, 0.75, t * 0.004);
  cloud(g, cam, -0.5, 0.3, 500, '#160a12', '#6a2016', 9, 0.7, -t * 0.003);
  const gh = horizonY(cam);
  glow(g, W * 0.5, gh + 20, 700, '#ff6a1a', 0.4 + 0.05 * Math.sin(t * 7));
  const yTop = gh + 22;
  const gr = g.createLinearGradient(0, yTop, 0, H);
  gr.addColorStop(0, '#3a1a14');
  gr.addColorStop(0.3, '#24100e');
  gr.addColorStop(1, '#0c050a');
  g.fillStyle = gr;
  g.fillRect(0, yTop, W, H - yTop);
  // firelight pool
  const fp = project(cam, 0, 0, 9);
  if (fp) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    const fgr = g.createRadialGradient(fp.x, fp.y, 0, fp.x, fp.y, 620);
    fgr.addColorStop(0, 'rgba(255,120,40,0.38)');
    fgr.addColorStop(0.5, 'rgba(255,80,20,0.14)');
    fgr.addColorStop(1, 'rgba(255,80,20,0)');
    g.fillStyle = fgr;
    g.fillRect(0, yTop - 100, W, H - yTop + 100);
    g.restore();
  }
  // glowing cracks in the earth
  const r = rng(61);
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 10; i++) {
    let x = -10 + r() * 20;
    let z = 1 + r() * 20;
    let p = project(cam, x, 0.01, z);
    if (!p) continue;
    g.beginPath();
    g.moveTo(p.x, p.y);
    for (let k = 0; k < 5; k++) {
      x += (r() - 0.5) * 4;
      z += (r() - 0.3) * 3;
      p = project(cam, x, 0.01, z);
      if (!p) break;
      g.lineTo(p.x, p.y);
    }
    g.strokeStyle = `rgba(255,${110 + Math.floor(40 * Math.sin(t * 5 + i))},30,${0.45 + 0.2 * Math.sin(t * 6 + i)})`;
    g.lineWidth = 3.5;
    g.stroke();
  }
  g.restore();
  // distant bamboo rows, lit by fire
  const layers = [
    { z: 24, col: '#2a1420', lit: '#c04a1a', n: 14, h: [8, 12], r: 0.1 },
    { z: 15, col: '#1c0c16', lit: '#a03a14', n: 10, h: [9, 13], r: 0.12 },
    { z: 9.0, col: '#140810', lit: '#7a2a10', n: 7, h: [10, 14], r: 0.14 },
  ];
  for (const L of layers) {
    const rr = rng(L.z * 11 + 5);
    for (let i = 0; i < L.n; i++) {
      const x = -19 + (i / (L.n - 1)) * 38 + (rr() - 0.5) * 1.8;
      const z = L.z + (rr() - 0.5) * 3;
      if (Math.abs(x) < 3.0 && L.z < 12) continue;
      bamboo(g, cam, x, z, L.h[0] + rr() * (L.h[1] - L.h[0]), { color: L.col, lit: L.lit, dark: '#0a0408', r: L.r, leaf: 0.95 });
    }
  }
  // smoke plumes
  for (let i = 0; i < 6; i++) {
    const sx = ((i * 370 + t * 24) % (W + 500)) - 250;
    const sy = H * 0.42 - (i % 3) * 40 + Math.sin(t * 0.6 + i) * 14;
    const sg2 = g.createRadialGradient(sx, sy, 0, sx, sy, 300);
    sg2.addColorStop(0, 'rgba(40,20,26,0.32)');
    sg2.addColorStop(1, 'rgba(40,20,26,0)');
    g.fillStyle = sg2;
    g.fillRect(sx - 300, sy - 200, 600, 400);
  }
  // foreground dark bamboo framing
  for (const [bx, bz, bh, br] of [[-8.2, 2.2, 13, 0.2], [8.6, 2.4, 13.5, 0.2], [-9.6, 3.4, 12, 0.17], [9.8, 3.6, 12.5, 0.17]]) {
    bamboo(g, cam, bx, bz, bh, { color: '#0e060c', lit: '#5a2010', dark: '#060306', r: br, leaf: 1.0 });
  }
  // rising embers and fire flecks
  E.drift(g, t, { n: 110, seed: 43, colors: ['#ff8a2a', '#ffd25e', '#ff5a1a', '#fff0a0'], size: 3, kind: 'ember', speed: 0.11, alpha: 0.9, dy: -0.18, dx: 0.05, wobble: 60 });
  // fire glow at the bottom centre
  const bg = g.createLinearGradient(0, H - 260, 0, H);
  bg.addColorStop(0, 'rgba(255,100,30,0)');
  bg.addColorStop(1, 'rgba(255,100,30,0.3)');
  g.fillStyle = bg;
  g.fillRect(0, H - 260, W, 260);
  const vg = g.createRadialGradient(W / 2, H * 0.5, H * 0.34, W / 2, H * 0.5, H * 0.96);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(10,2,6,0.62)');
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);
}

// ---------------------------------------------------------------- Grand FIESTA stage (finale / all-character shot)
function fiestaStage(g, cam, t, o = {}) {
  skyGradient(g, [
    [0, '#05041e'],
    [0.26, '#161048'],
    [0.46, '#3a1a7a'],
    [0.6, '#8a2a8e'],
    [0.68, '#e06a8a'],
    [0.72, '#ffc07a'],
    [0.76, '#241448'],
    [1, '#0c0824'],
  ]);
  stars(g, cam, t, { n: 360, seed: 131, size: 2.4 });
  // aurora ribbons
  for (let i = 0; i < 4; i++) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    const col = ['#5affd0', '#6ab8ff', '#ff8ad8', '#ffe08a'][i];
    const y0 = 70 + i * 62 + Math.sin(cam.yaw * 2 + i) * 26;
    const gr2 = g.createLinearGradient(0, y0 - 70, 0, y0 + 90);
    gr2.addColorStop(0, rgba(col, 0));
    gr2.addColorStop(0.5, rgba(col, 0.2));
    gr2.addColorStop(1, rgba(col, 0));
    g.fillStyle = gr2;
    g.beginPath();
    g.moveTo(-40, y0 + 40);
    for (let x = -40; x <= W + 40; x += 80) {
      const yy = y0 + Math.sin(x * 0.0042 + t * 0.45 + i * 1.4) * 54 + Math.sin(x * 0.009 - t * 0.3 + i) * 24;
      g.lineTo(x, yy - 60);
    }
    for (let x = W + 40; x >= -40; x -= 80) {
      const yy = y0 + Math.sin(x * 0.0042 + t * 0.45 + i * 1.4) * 54 + Math.sin(x * 0.009 - t * 0.3 + i) * 24 + 6;
      g.lineTo(x, yy + 80);
    }
    g.closePath();
    g.fill();
    g.restore();
  }
  moon(g, cam, { az: -0.36, el: 0.56, r: 90, color: '#fff0d0', halo: '#b08aff', haloAlpha: 0.45, ring: '#ffe0b0' });
  moon(g, cam, { az: 0.46, el: 0.62, r: 54, color: '#c8f0ff', halo: '#6ab8ff', haloAlpha: 0.4, craters: 5 });
  ridge(g, cam, { r: 720, base: 24, amp: 54, color: '#241a58', rim: '#ff9ad0', rimW: 2.5, seed: 67, ox: 0, oz: 680 });
  ridge(g, cam, { r: 540, base: 10, amp: 28, color: '#180f40', seed: 71, ox: 0, oz: 500 });
  const gh = horizonY(cam);
  // floating islands either side
  for (const [x, y, z, r, col] of [[-17, 14, 52, 6.4, { rock: '#3a2c6a', top: '#4fc08a', glow: '#9ad8ff' }], [17, 16, 56, 7.0, { rock: '#472a6a', top: '#5fd08a', glow: '#ffb0e0' }], [-11, 22, 86, 4.8, { rock: '#3a2c7a', top: '#6ad0a0', glow: '#ffe08a' }], [11.5, 25, 92, 5.2, { rock: '#2e2466', top: '#54b890', glow: '#b090ff' }]]) {
    floatingIsland(g, cam, x, y + Math.sin(t * 0.5 + x) * 0.5, z, r, col);
  }
  // grand portal gate at the back of the stage
  const gx = 0, gz = 40;
  for (const side of [-1, 1]) {
    const [px, pz] = [gx + side * 12.5, gz];
    cyl3(g, cam, px, 0, pz, 1.0, 0.82, 19, { base: '#d8c8f0', side: '#c0aee8', top: '#fff4d8', edge: 'rgba(120,90,200,0.5)' }, { sides: 12 });
    box3(g, cam, px, 0, pz, 2.6, 0.9, 2.6, { base: '#9a88d0', top: '#ffe6c8', front: '#b0a0e0', side: '#7a6ab0' });
    box3(g, cam, px, 19, pz, 2.8, 0.8, 2.8, { base: '#ffd98a', top: '#fff4c8', front: '#ffe6a8', side: '#c89a4a' });
    // banner
    const bp = project(cam, px, 16.5, pz - 1.35);
    if (bp) {
      const bw = 1.1 * bp.k, bh = 6.5 * bp.k;
      g.fillStyle = side < 0 ? '#ff6a8a' : '#6ab8ff';
      g.beginPath();
      g.moveTo(bp.x - bw, bp.y - bh / 2);
      g.lineTo(bp.x + bw, bp.y - bh / 2);
      g.lineTo(bp.x + bw, bp.y + bh / 2);
      g.lineTo(bp.x, bp.y + bh / 2 - 0.8 * bp.k);
      g.lineTo(bp.x - bw, bp.y + bh / 2);
      g.closePath();
      g.fill();
      g.strokeStyle = '#ffe6a8';
      g.lineWidth = Math.max(2, 0.09 * bp.k);
      g.stroke();
    }
  }
  // glowing ring portal
  const rp = project(cam, gx, 11.5, gz + 0.5);
  if (rp) {
    const R = 8.4 * rp.k;
    glow(g, rp.x, rp.y, R * 2.2, '#ff9ad8', 0.45);
    const sw = t * 0.25;
    g.save();
    g.translate(rp.x, rp.y);
    const pg = g.createRadialGradient(0, 0, 0, 0, 0, R);
    pg.addColorStop(0, 'rgba(255,252,230,0.95)');
    pg.addColorStop(0.35, 'rgba(140,230,255,0.75)');
    pg.addColorStop(0.7, 'rgba(190,120,255,0.55)');
    pg.addColorStop(1, 'rgba(255,120,180,0.2)');
    g.fillStyle = pg;
    g.beginPath();
    g.arc(0, 0, R, 0, 6.3);
    g.fill();
    // swirling bands
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) {
      g.strokeStyle = rgba(['#ffffff', '#8af0ff', '#ffb0e0'][i % 3], 0.4);
      g.lineWidth = R * 0.035;
      g.beginPath();
      g.arc(0, 0, R * (0.2 + i * 0.12), sw + i, sw + i + 1.6);
      g.stroke();
    }
    g.restore();
    g.save();
    g.strokeStyle = '#fff2c0';
    g.lineWidth = Math.max(5, R * 0.075);
    g.beginPath();
    g.arc(rp.x, rp.y, R, 0, 6.3);
    g.stroke();
    g.strokeStyle = 'rgba(255,170,220,0.9)';
    g.lineWidth = Math.max(3, R * 0.03);
    g.beginPath();
    g.arc(rp.x, rp.y, R * 1.1, 0, 6.3);
    g.stroke();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 6.28 + sw * 0.4;
      star(g, rp.x + Math.cos(a) * R * 1.16, rp.y + Math.sin(a) * R * 1.16, R * 0.055, a, '#fff2c0', 1, 4, 0.35);
    }
    g.restore();
  }
  // crystal stage plaza
  const yTop = gh + 30;
  const gr = g.createLinearGradient(0, yTop, 0, H);
  gr.addColorStop(0, '#3a2a78');
  gr.addColorStop(0.35, '#241a58');
  gr.addColorStop(1, '#0c0828');
  g.fillStyle = gr;
  g.fillRect(0, yTop, W, H - yTop);
  // reflective light from the portal
  const pc = project(cam, 0, 0, 12);
  if (pc) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    const fgr = g.createRadialGradient(pc.x, pc.y, 0, pc.x, pc.y, 720);
    fgr.addColorStop(0, 'rgba(255,170,230,0.4)');
    fgr.addColorStop(0.45, 'rgba(140,140,255,0.16)');
    fgr.addColorStop(1, 'rgba(140,140,255,0)');
    g.fillStyle = fgr;
    g.fillRect(0, yTop - 60, W, H - yTop + 60);
    g.restore();
  }
  // concentric rings and radial lines of the plaza
  for (let ri = 0; ri < 5; ri++) {
    const rad = [3.2, 5.4, 7.8, 10.5, 14][ri];
    const pts = [];
    for (let i = 0; i <= 56; i++) {
      const a = (i / 56) * Math.PI * 2;
      const p = project(cam, Math.sin(a) * rad, 0.02, 12 + Math.cos(a) * rad * 0.85);
      if (p) pts.push(p);
    }
    line(g, pts, rgba(['#ffe6a8', '#ff9ad8', '#8ae8ff', '#c8a0ff', '#ffe6a8'][ri], 0.55), ri % 2 ? 3 : 4);
  }
  const rc = project(cam, 0, 0.03, 12);
  if (rc) {
    g.save();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 6.28 + t * 0.05;
      const p1 = project(cam, Math.sin(a) * 3.2, 0.02, 12 + Math.cos(a) * 2.7);
      const p2 = project(cam, Math.sin(a) * 14, 0.02, 12 + Math.cos(a) * 11.9);
      if (p1 && p2) {
        g.strokeStyle = 'rgba(255,230,170,0.2)';
        g.lineWidth = 2.5;
        g.beginPath();
        g.moveTo(p1.x, p1.y);
        g.lineTo(p2.x, p2.y);
        g.stroke();
      }
    }
    // central star emblem
    g.strokeStyle = 'rgba(255,230,170,0.55)';
    g.lineWidth = 4;
    g.beginPath();
    for (let i = 0; i <= 8; i++) {
      const a = (i / 8) * 6.28 + t * 0.08;
      const rr2 = i % 2 ? 1.3 : 3.0;
      const p = project(cam, Math.sin(a) * rr2, 0.02, 12 + Math.cos(a) * rr2 * 0.85);
      if (p) {
        if (i === 0) g.moveTo(p.x, p.y);
        else g.lineTo(p.x, p.y);
      }
    }
    g.stroke();
    g.restore();
  }
  // light pylons flanking the plaza
  for (const [px, pz, col] of [[-13, 22, '#4ab8e0'], [13, 22, '#e06ab8'], [-9, 15, '#e0a84a'], [9, 15, '#8a6ae0']]) {
    crystal3(g, cam, px, 0, pz, 0.7, 6.2, { dark: mix(col, '#140a30', 0.55), light: mix(col, '#ffffff', 0.45), edge: rgba(col, 0.85) }, { sides: 5, glow: col });
    crystal3(g, cam, px + 0.8, 0, pz + 0.3, 0.4, 3.6, { dark: mix(col, '#140a30', 0.6), light: mix(col, '#ffffff', 0.35), edge: rgba(col, 0.7) }, { sides: 5 });
  }
  // rising petals / stars / sparks
  E.drift(g, t, { n: 70, seed: 41, colors: ['#ffd0e4', '#fff0a0', '#a8e8ff', '#ffb0d8', '#d8c0ff'], size: 3.4, kind: 'petal', speed: 0.06, alpha: 0.85, dx: 0.06, dy: -0.07, lighter: false, wobble: 70 });
  E.drift(g, t, { n: 44, seed: 47, colors: ['#ffe08a', '#ffffff', '#8ae8ff', '#ff9ad8'], size: 2.6, kind: 'spark', speed: 0.05, alpha: 0.8, dy: -0.06 });
  const vg = g.createRadialGradient(W / 2, H * 0.52, H * 0.38, W / 2, H * 0.52, H * 0.98);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(6,4,20,0.5)');
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);
}

module.exports = { garden, festival, lunar, bambooFire, fiestaStage };
