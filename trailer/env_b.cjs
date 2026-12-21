// Vector environments, part B: puppet forest, scarlet mansion, cherry night, scarlet gate.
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

// ---------------------------------------------------------------- Forest of Magic puppet clearing (Alice)
function puppet(g, cam, t, o = {}) {
  skyGradient(g, [
    [0, '#081a30'],
    [0.28, '#123a56'],
    [0.5, '#3a6e8a'],
    [0.64, '#f0a0b0'],
    [0.7, '#ffd0a8'],
    [0.74, '#12303a'],
    [1, '#07161c'],
  ]);
  stars(g, cam, t, { n: 120, seed: 61, alpha: 0.6 });
  moon(g, cam, { az: 0.15, el: 0.42, r: 135, color: '#ffe6c0', halo: '#ffb0c8', haloAlpha: 0.4 });
  cloud(g, cam, 0.5, 0.3, 380, '#5a7a9a', '#ffc0b0', 2, 0.65, t * 0.003);
  cloud(g, cam, -0.45, 0.26, 420, '#48708e', '#e8b0b0', 6, 0.6, -t * 0.002);
  ridge(g, cam, { r: 560, base: 18, amp: 40, color: '#0e2a34', rim: '#ffc0b8', rimW: 2, seed: 13, ox: 0, oz: 520 });
  const yTop = horizonY(cam) + 18;
  const gr = g.createLinearGradient(0, yTop, 0, H);
  gr.addColorStop(0, '#3a7a62');
  gr.addColorStop(0.3, '#245a4a');
  gr.addColorStop(1, '#0c2a24');
  g.fillStyle = gr;
  g.fillRect(0, yTop, W, H - yTop);
  // clearing path
  poly3(g, cam, [[-3.2, 0.01, -2], [3.2, 0.01, -2], [1.8, 0.01, 30], [-1.8, 0.01, 30]], 'rgba(215,205,170,0.35)');
  // glowing magic threads criss-crossing the forest
  g.save();
  g.globalCompositeOperation = 'lighter';
  const rr = rng(31);
  for (let i = 0; i < 12; i++) {
    const x1 = -12 + rr() * 6;
    const z1 = 4 + rr() * 8;
    const x2 = 6 + rr() * 8;
    const z2 = 4 + rr() * 10;
    const y1 = 5 + rr() * 4;
    const y2 = 3 + rr() * 4;
    const p1 = project(cam, x1, y1, z1);
    const p2 = project(cam, x2, y2, z2);
    if (!p1 || !p2) continue;
    const col = ['#7fd8ff', '#ffb0e0', '#ffe08a'][i % 3];
    g.strokeStyle = rgba(col, 0.28 + 0.08 * Math.sin(t * 2 + i));
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(p1.x, p1.y);
    g.quadraticCurveTo((p1.x + p2.x) / 2, Math.max(p1.y, p2.y) + 90, p2.x, p2.y);
    g.stroke();
    glow(g, p2.x, p2.y, 18, col, 0.6);
  }
  g.restore();
  // hanging little dolls (vector silhouettes) on threads
  for (let i = 0; i < 5; i++) {
    const dx = -9 + i * 4.4 + Math.sin(i * 2.1) * 1.2;
    const dz = 7 + (i % 2) * 3.5;
    const dy = 5.4 + Math.sin(t * 1.4 + i) * 0.35;
    const p = project(cam, dx, dy, dz);
    if (!p) continue;
    const k = p.k;
    g.strokeStyle = 'rgba(160,230,255,0.4)';
    g.lineWidth = Math.max(1, 0.03 * k);
    g.beginPath();
    g.moveTo(p.x, 0);
    g.lineTo(p.x, p.y - 0.3 * k);
    g.stroke();
    const col = ['#8ab8ff', '#ff9ac4', '#ffd86a', '#9affc0', '#c8a0ff'][i];
    ellipse(g, p.x, p.y - 0.28 * k, 0.16 * k, 0.16 * k, '#ffe6d8', 'rgba(40,30,60,0.6)', 2);
    poly(g, [{ x: p.x, y: p.y - 0.12 * k }, { x: p.x + 0.26 * k, y: p.y + 0.34 * k }, { x: p.x - 0.26 * k, y: p.y + 0.34 * k }], col, 'rgba(40,30,60,0.6)', 2);
    glow(g, p.x, p.y + 0.1 * k, 0.7 * k, col, 0.25);
  }
  // giant trees left/right
  for (const [tx, tz, th] of [[-10, 10, 12], [-13, 15, 14], [10.5, 9, 11.5], [13.5, 14, 14.5], [-7.5, 20, 15], [8, 21, 15]]) {
    cyl3(g, cam, tx, 0, tz, th * 0.055, th * 0.035, th * 0.72, { base: '#241a2c', side: '#2c2036', top: '#4a3a5a' }, { sides: 9 });
    // canopy blobs
    const rr2 = rng(Math.floor(tx * 19 + tz * 7) + 5);
    for (let i = 0; i < 9; i++) {
      const px = tx + (rr2() - 0.5) * th * 0.6;
      const py = th * (0.62 + rr2() * 0.36);
      const pz = tz + (rr2() - 0.5) * 3;
      const p = project(cam, px, py, pz);
      if (!p) continue;
      const R = th * (0.1 + rr2() * 0.08) * p.k;
      const cols = ['#12403c', '#1a544a', '#1e6456', '#2a7a62'];
      glow(g, p.x, p.y, R * 1.4, '#ff9ac4', 0.1);
      ellipse(g, p.x, p.y, R, R * 0.8, cols[Math.floor(rr2() * cols.length)]);
    }
  }
  // giant mushrooms
  for (const [mx, mz, mh, mc] of [[-6, 5.5, 2.4, '#e04a6a'], [6.2, 6, 2.8, '#8a5ad0'], [-8.5, 9, 3.4, '#ff7aa0'], [8.8, 10.5, 3.8, '#4a9ae0']]) {
    cyl3(g, cam, mx, 0, mz, mh * 0.09, mh * 0.06, mh * 0.72, { base: '#f0e4d0', side: '#e0d0b8', top: '#fff4e0' }, { sides: 8 });
    const cap = project(cam, mx, mh * 0.78, mz);
    if (!cap) continue;
    const cw = mh * 0.42 * cap.k;
    const ch = mh * 0.24 * cap.k;
    glow(g, cap.x, cap.y, cw * 1.6, mc, 0.3);
    g.save();
    g.fillStyle = mc;
    g.beginPath();
    g.ellipse(cap.x, cap.y, cw, ch, 0, Math.PI, 0);
    g.ellipse(cap.x, cap.y, cw, ch * 0.28, 0, 0, Math.PI);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.75)';
    const rr3 = rng(Math.floor(mx * 13) + 2);
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI + 0.4 + rr3() * (Math.PI - 0.8);
      const d = rr3() * 0.8;
      g.beginPath();
      g.arc(cap.x + Math.cos(a) * cw * d, cap.y + Math.sin(a) * ch * d, cw * (0.07 + rr3() * 0.06), 0, 6.3);
      g.fill();
    }
    g.restore();
  }
  // small glowing flowers on the ground
  const rr4 = rng(19);
  for (let i = 0; i < 34; i++) {
    const fx = -11 + rr4() * 22;
    const fz = 1.5 + rr4() * 16;
    if (Math.abs(fx) < 1.6) continue;
    const p = project(cam, fx, 0.1, fz);
    if (!p) continue;
    const col = ['#ff9ac4', '#8ad8ff', '#ffe08a', '#b0ffc8'][i % 4];
    glow(g, p.x, p.y, 0.28 * p.k, col, 0.6);
    ellipse(g, p.x, p.y, 0.06 * p.k, 0.06 * p.k, col);
  }
  // butterflies / petals
  E.drift(g, t, { n: 34, seed: 23, colors: ['#ff9ac4', '#8ad8ff', '#ffe08a'], size: 3, kind: 'spark', speed: 0.05, alpha: 0.75, dx: 0.05, dy: -0.04 });
  const vg = g.createRadialGradient(W / 2, H * 0.55, H * 0.32, W / 2, H * 0.55, H * 0.95);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(4,20,26,0.55)');
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);
}

// ---------------------------------------------------------------- Scarlet Devil Mansion (Remilia)
function scarlet(g, cam, t, o = {}) {
  skyGradient(g, [
    [0, '#0c0414'],
    [0.3, '#2a0a24'],
    [0.5, '#62122c'],
    [0.62, '#a02a34'],
    [0.7, '#3a0c1e'],
    [1, '#10040c'],
  ]);
  stars(g, cam, t, { n: 190, seed: 71, colors: ['#ffd8d8', '#ffffff', '#ffb0b0'], alpha: 0.75 });
  const m = moon(g, cam, { az: 0.16, el: 0.5, r: 200, color: '#ff5a4a', halo: '#ff2a4a', haloAlpha: 0.55, light: '#ffb09a', shade: '#7a1024', craters: 12, craterColor: 'rgba(90,10,26,0.5)', ring: '#ff9a8a' });
  cloud(g, cam, -0.5, 0.34, 620, '#3a0c24', '#b02a3a', 3, 0.8, t * 0.004);
  cloud(g, cam, 0.72, 0.42, 520, '#2a0a1e', '#8a1e30', 7, 0.75, -t * 0.003);
  cloud(g, cam, 0.1, 0.24, 700, '#4a1028', '#c03a44', 11, 0.55, t * 0.002);
  ridge(g, cam, { r: 560, base: 16, amp: 34, color: '#1c0818', rim: '#a02a3a', rimW: 2, seed: 17, ox: 0, oz: 520 });
  const yTop = horizonY(cam) + 30;
  // ground
  const gr = g.createLinearGradient(0, yTop, 0, H);
  gr.addColorStop(0, '#3a1428');
  gr.addColorStop(0.35, '#2a0e1e');
  gr.addColorStop(1, '#0c0410');
  g.fillStyle = gr;
  g.fillRect(0, yTop, W, H - yTop);
  // red carpet yard path
  poly3(g, cam, [[-2.2, 0.01, -2], [2.2, 0.01, -2], [1.4, 0.01, 26], [-1.4, 0.01, 26]], 'rgba(150,24,40,0.55)', 'rgba(255,180,120,0.3)', 2);
  poly3(g, cam, [[-2.5, 0.01, -2], [-2.2, 0.01, -2], [-1.4, 0.01, 26], [-1.7, 0.01, 26]], 'rgba(215,160,70,0.45)');
  poly3(g, cam, [[2.2, 0.01, -2], [2.5, 0.01, -2], [1.7, 0.01, 26], [1.4, 0.01, 26]], 'rgba(215,160,70,0.45)');
  // mansion silhouette
  const mx = 0, mz = 34;
  const body = '#1a0a1c';
  const wall = '#2a1024';
  const roof = '#12060f';
  const win = '#ffb84a';
  // helper to draw a tower with cone roof and lit windows
  const tower = (x, z, w, h, roofH) => {
    box3(g, cam, x, 0, z, w, h, w * 0.8, { base: wall, top: '#3a1830', front: wall, side: '#160810', edge: 'rgba(255,150,120,0.18)' });
    // conical roof
    crystal3(g, cam, x, h, z, w * 0.78, roofH, { dark: roof, light: '#3a1428', edge: 'rgba(255,150,120,0.25)' }, { sides: 8, rot: 0.3 });
    // windows
    const rows = Math.max(2, Math.floor(h / 3));
    for (let r0 = 0; r0 < rows; r0++) {
      for (let c0 = -1; c0 <= 1; c0++) {
        if (hash(x * 7 + r0 * 5 + c0) < 0.3) continue;
        const p = project(cam, x + c0 * w * 0.26, 1.8 + r0 * 2.8, z - w * 0.41);
        if (!p) continue;
        const ww = 0.34 * p.k, wh = 0.7 * p.k;
        glow(g, p.x, p.y, ww * 3.2, win, 0.38);
        g.fillStyle = win;
        g.beginPath();
        g.moveTo(p.x - ww, p.y + wh / 2);
        g.lineTo(p.x - ww, p.y - wh * 0.2);
        g.arc(p.x, p.y - wh * 0.2, ww, Math.PI, 0);
        g.lineTo(p.x + ww, p.y + wh / 2);
        g.closePath();
        g.fill();
        g.strokeStyle = 'rgba(70,20,20,0.7)';
        g.lineWidth = Math.max(1, ww * 0.16);
        g.beginPath();
        g.moveTo(p.x, p.y + wh / 2);
        g.lineTo(p.x, p.y - wh * 1.1);
        g.stroke();
      }
    }
  };
  tower(-10, 36, 5, 12, 5.5);
  tower(10.5, 36, 5, 13, 6);
  tower(-5.5, 33, 4.2, 10, 4.6);
  tower(5.5, 33, 4.2, 10.5, 4.8);
  tower(0, 32, 7, 15, 0.6);
  // main clock tower top
  box3(g, cam, 0, 15.4, 32, 7.4, 0.8, 6.4, { base: '#2a1024', top: '#4a2038', front: '#2a1024', side: '#160810' });
  crystal3(g, cam, 0, 16.2, 32, 5.2, 7.5, { dark: roof, light: '#3a1428', edge: 'rgba(255,150,120,0.3)' }, { sides: 8, rot: 0.2 });
  // clock face
  const cf = project(cam, 0, 13.4, 28.75);
  if (cf) {
    const R = 1.85 * cf.k;
    glow(g, cf.x, cf.y, R * 2.6, '#ffd27a', 0.5);
    ellipse(g, cf.x, cf.y, R, R, '#ffe6a8', '#5a1a20', Math.max(3, R * 0.09));
    ellipse(g, cf.x, cf.y, R * 0.86, R * 0.86, null, 'rgba(90,26,32,0.5)', Math.max(2, R * 0.04));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.strokeStyle = '#5a1a20';
      g.lineWidth = Math.max(2, R * 0.06);
      g.beginPath();
      g.moveTo(cf.x + Math.cos(a) * R * 0.68, cf.y + Math.sin(a) * R * 0.68);
      g.lineTo(cf.x + Math.cos(a) * R * 0.82, cf.y + Math.sin(a) * R * 0.82);
      g.stroke();
    }
    const ha = -Math.PI / 2 + t * 0.05;
    const ma = -Math.PI / 2 + t * 0.6;
    g.strokeStyle = '#3a0c12';
    g.lineCap = 'round';
    g.lineWidth = Math.max(3, R * 0.09);
    g.beginPath();
    g.moveTo(cf.x, cf.y);
    g.lineTo(cf.x + Math.cos(ha) * R * 0.48, cf.y + Math.sin(ha) * R * 0.48);
    g.stroke();
    g.lineWidth = Math.max(2, R * 0.06);
    g.beginPath();
    g.moveTo(cf.x, cf.y);
    g.lineTo(cf.x + Math.cos(ma) * R * 0.7, cf.y + Math.sin(ma) * R * 0.7);
    g.stroke();
  }
  // front gate pillars and iron fence
  for (const side of [-1, 1]) {
    box3(g, cam, side * 6.4, 0, 8, 1.4, 4.4, 1.4, { base: '#3a2a36', top: '#6a5a68', front: '#4a3a46', side: '#241a24', edge: 'rgba(255,180,140,0.25)' });
    box3(g, cam, side * 6.4, 4.4, 8, 1.9, 0.4, 1.9, { base: '#2a1e28', top: '#6a5a68', front: '#3a2a36', side: '#1e141e' });
    // lamp
    const lp = project(cam, side * 6.4, 4.15, 7.25);
    if (lp) {
      glow(g, lp.x, lp.y, 1.6 * lp.k, '#ffb050', 0.65);
      ellipse(g, lp.x, lp.y, 0.2 * lp.k, 0.3 * lp.k, '#ffd88a', '#7a3a1a', 2);
    }
  }
  // iron fence posts with spear tips
  for (let side of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const fx = side * (7.8 + i * 1.25);
      const p1 = project(cam, fx, 0, 8);
      const p2 = project(cam, fx, 3.1, 8);
      if (!p1 || !p2) continue;
      g.strokeStyle = '#1a1018';
      g.lineWidth = Math.max(2, 0.09 * p1.k);
      g.beginPath();
      g.moveTo(p1.x, p1.y);
      g.lineTo(p2.x, p2.y);
      g.stroke();
      g.fillStyle = '#2a1e28';
      g.beginPath();
      g.moveTo(p2.x - 0.12 * p1.k, p2.y);
      g.lineTo(p2.x, p2.y - 0.36 * p1.k);
      g.lineTo(p2.x + 0.12 * p1.k, p2.y);
      g.fill();
    }
    line3(g, cam, [[side * 7.8, 2.6, 8], [side * 17.8, 2.6, 8]], '#1a1018', 6);
    line3(g, cam, [[side * 7.8, 0.7, 8], [side * 17.8, 0.7, 8]], '#1a1018', 6);
  }
  // dead trees
  for (const [tx, tz, th] of [[-12, 12, 7], [13, 13, 7.5]]) {
    cyl3(g, cam, tx, 0, tz, 0.3, 0.12, th * 0.6, { base: '#1a0c14', side: '#1a0c14', top: '#3a1c28' }, { sides: 7 });
    for (let i = 0; i < 5; i++) {
      const a = -1.4 + i * 0.7;
      const y0 = th * (0.4 + i * 0.06);
      line3(g, cam, [[tx, y0, tz], [tx + Math.cos(a) * 2.6, y0 + 2.0, tz]], '#1a0c14', 5);
      line3(g, cam, [[tx + Math.cos(a) * 2.6, y0 + 2.0, tz], [tx + Math.cos(a) * 3.8, y0 + 3.0, tz + 0.4]], '#1a0c14', 3);
    }
  }
  // red mist at ground
  const mist = g.createLinearGradient(0, H - 320, 0, H);
  mist.addColorStop(0, 'rgba(160,30,60,0)');
  mist.addColorStop(0.6, 'rgba(160,30,60,0.25)');
  mist.addColorStop(1, 'rgba(80,10,30,0.55)');
  g.fillStyle = mist;
  g.fillRect(0, H - 320, W, 320);
  // bats across the moon
  if (m) {
    const rr = rng(9);
    for (let i = 0; i < 12; i++) {
      const bx = m.x - 380 + rr() * 760 + Math.sin(t * (0.5 + rr()) + i) * 60;
      const by = m.y - 200 + rr() * 420 + Math.cos(t * 0.7 + i * 2) * 30;
      bat(g, bx, by, 0.9 + rr() * 0.9, t * (8 + rr() * 6) + i, '#180610', 0.85);
    }
  }
  // drifting red embers
  E.drift(g, t, { n: 36, seed: 14, colors: ['#ff5a6a', '#ffb08a', '#ff9ac4'], size: 2.4, kind: 'ember', speed: 0.07, alpha: 0.75, dy: -0.08 });
  const vg = g.createRadialGradient(W / 2, H * 0.5, H * 0.34, W / 2, H * 0.5, H * 0.95);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(16,2,10,0.6)');
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);
}

// ---------------------------------------------------------------- Hakugyokurou cherry night (Youmu)
function cherry(g, cam, t, o = {}) {
  skyGradient(g, [
    [0, '#0a0828'],
    [0.3, '#1c1a54'],
    [0.52, '#3a2a78'],
    [0.64, '#7a4a9e'],
    [0.7, '#d890b8'],
    [0.73, '#2a1a44'],
    [1, '#0e0a1c'],
  ]);
  stars(g, cam, t, { n: 200, seed: 81 });
  moon(g, cam, { az: 0.28, el: 0.58, r: 120, color: '#ffe0ec', halo: '#ff9ad0', haloAlpha: 0.45, ring: '#ffd0e4' });
  cloud(g, cam, -0.4, 0.36, 420, '#2a2258', '#6a4a98', 4, 0.6, t * 0.003);
  ridge(g, cam, { r: 600, base: 22, amp: 46, color: '#161238', rim: '#b07ad0', rimW: 2, seed: 23, ox: 0, oz: 560 });
  const gh = horizonY(cam);
  // far temple silhouette on a hill
  box3(g, cam, 1, 8, 46, 12, 4.4, 5, { base: '#1a143a', top: '#2a2050', front: '#161238', side: '#100c28' });
  crystal3(g, cam, 1, 12.4, 46, 9.0, 4.2, { dark: '#120e2c', light: '#3a2a68', edge: 'rgba(255,180,220,0.25)' }, { sides: 6, rot: 0.5 });
  // stone stairs up to the temple
  for (let i = 0; i < 10; i++) {
    box3(g, cam, 1, 0, 20 + i * 2.4, 6 - i * 0.2, 0.7 + i * 0.08, 2.4, { base: '#3a365a', top: '#6a6690', front: '#4a4670', side: '#2a2848' });
  }
  const yTop = gh + 22;
  // ground
  const gr = g.createLinearGradient(0, yTop, 0, H);
  gr.addColorStop(0, '#2c2850');
  gr.addColorStop(0.4, '#1e1a3e');
  gr.addColorStop(1, '#0e0a22');
  g.fillStyle = gr;
  g.fillRect(0, yTop, W, H - yTop);
  // stone path
  poly3(g, cam, [[-2.6, 0.01, -2], [2.6, 0.01, -2], [1.6, 0.01, 20], [0.2, 0.01, 20]], 'rgba(130,124,170,0.4)');
  // grass patches
  poly3(g, cam, [[-14, 0.005, -2], [-3, 0.005, -2], [-1.6, 0.005, 24], [-14, 0.005, 24]], 'rgba(30,70,60,0.35)');
  poly3(g, cam, [[14, 0.005, -2], [3.2, 0.005, -2], [1.8, 0.005, 24], [14, 0.005, 24]], 'rgba(30,70,60,0.35)');
  // cherry trees
  const trees = [
    [-7.2, 5, 7.6, ['#ff9ec4', '#ffc2dc', '#ffd9e8', '#f26a9e']],
    [7.6, 6, 8.2, ['#ffb0d0', '#ffd0e4', '#ffe4f0', '#f47ab0']],
    [-10.5, 11, 9.4, ['#ff8ab8', '#ffb4d4', '#ffd4e6', '#e85a96']],
    [10.8, 12, 9.8, ['#ff9ac4', '#ffc4dc', '#ffdcec', '#ee6aa4']],
    [-5.6, 19, 9.0, ['#ffa8cc', '#ffcce0', '#ffe0ee', '#f076ac']],
    [5.0, 20, 9.2, ['#ff8eba', '#ffb8d6', '#ffd6e8', '#e85e9a']],
  ];
  for (const [x, z, h, pal] of trees) {
    // glow behind blossoms
    const p = project(cam, x, h * 0.72, z);
    if (p) glow(g, p.x, p.y, h * 0.62 * p.k, '#ff9ac4', 0.16);
    cherryTree(g, cam, x, z, h, { palette: pal });
  }
  // stone lanterns
  stoneLantern(g, cam, -3.6, 3.2, { scale: 0.95, color: '#6c6888', glow: '#ffb8d8' });
  stoneLantern(g, cam, 4.2, 4.2, { scale: 0.9, color: '#6c6888', glow: '#ffb8d8' });
  // floating spirit lanterns
  const rr = rng(29);
  for (let i = 0; i < 14; i++) {
    const x = -11 + rr() * 22 + Math.sin(t * 0.4 + i) * 0.8;
    const z = 4 + rr() * 20;
    const y = 1.6 + rr() * 5.6 + Math.sin(t * 0.6 + i * 1.7) * 0.4;
    const p = project(cam, x, y, z);
    if (!p) continue;
    const col = ['#ffe08a', '#ffb0d8', '#a8e8ff', '#ffd0a0'][i % 4];
    glow(g, p.x, p.y, 0.95 * p.k, col, 0.55);
    ellipse(g, p.x, p.y, 0.14 * p.k, 0.2 * p.k, mix(col, '#ffffff', 0.5));
    g.strokeStyle = rgba(col, 0.35);
    g.lineWidth = Math.max(1, 0.03 * p.k);
    g.beginPath();
    g.moveTo(p.x, p.y + 0.2 * p.k);
    g.lineTo(p.x + Math.sin(t + i) * 0.12 * p.k, p.y + 0.7 * p.k);
    g.stroke();
  }
  // petals falling
  E.drift(g, t, { n: 90, seed: 37, colors: ['#ffb8d8', '#ffd6e8', '#ff8ebc', '#fff0f6'], size: 4.2, kind: 'petal', speed: 0.08, alpha: 0.9, dx: 0.14, dy: 0.12, lighter: false, wobble: 70 });
  // foreground branch top-left
  g.save();
  g.strokeStyle = '#180e22';
  g.lineWidth = 20;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-20, 20);
  g.quadraticCurveTo(160, 100, 360, 60);
  g.stroke();
  const rr2 = rng(7);
  for (let i = 0; i < 12; i++) {
    const bx = 20 + i * 30 + rr2() * 30;
    const by = 30 + Math.sin(i * 0.8) * 34 + rr2() * 26;
    const R = 30 + rr2() * 30;
    glow(g, bx, by, R * 1.4, '#ff9ac4', 0.22);
    ellipse(g, bx, by, R, R * 0.8, ['#ff9ec4', '#ffc2dc', '#f47ab0'][i % 3]);
  }
  g.restore();
}

// ---------------------------------------------------------------- Scarlet gate at sunset (Meiling)
function gate(g, cam, t, o = {}) {
  skyGradient(g, [
    [0, '#1a2a6a'],
    [0.28, '#3a4e9e'],
    [0.48, '#8a6ab0'],
    [0.6, '#f08a6a'],
    [0.68, '#ffd08a'],
    [0.74, '#5a3a5e'],
    [1, '#1a1224'],
  ]);
  // sun
  const sp = skyDir(cam, -0.5, 0.14);
  if (sp) {
    glow(g, sp.x, sp.y, 520, '#ffd27a', 0.55);
    ellipse(g, sp.x, sp.y, 78, 78, '#fff0c0');
  }
  cloud(g, cam, -0.3, 0.34, 560, '#ffd8b0', '#ff9a7a', 3, 0.85, t * 0.004);
  cloud(g, cam, 0.52, 0.28, 640, '#ffe0c0', '#f08a7a', 8, 0.85, -t * 0.003);
  cloud(g, cam, 0.95, 0.46, 400, '#c8a0d0', '#e07a8a', 6, 0.7, t * 0.002);
  cloud(g, cam, -0.85, 0.5, 360, '#b8a0d8', '#d890a0', 12, 0.6, t * 0.003);
  ridge(g, cam, { r: 640, base: 26, amp: 62, color: '#4a3a6e', rim: '#ffc08a', rimW: 3, seed: 31, ox: 0, oz: 600 });
  ridge(g, cam, { r: 480, base: 12, amp: 36, color: '#2e2248', seed: 37, ox: 0, oz: 450 });
  const gh = horizonY(cam);
  const yTop = gh + 26;
  // courtyard stone ground
  const gr = g.createLinearGradient(0, yTop, 0, H);
  gr.addColorStop(0, '#5a4a68');
  gr.addColorStop(0.3, '#453a56');
  gr.addColorStop(1, '#1e182c');
  g.fillStyle = gr;
  g.fillRect(0, yTop, W, H - yTop);
  // big paving slabs in perspective
  g.save();
  g.strokeStyle = 'rgba(255,210,170,0.16)';
  g.lineWidth = 3;
  for (let z = 0; z <= 24; z += 3) {
    const a = project(cam, -20, 0, z);
    const b = project(cam, 20, 0, z);
    if (a && b) {
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
    }
  }
  for (let x = -18; x <= 18; x += 3) {
    const a = project(cam, x, 0, 0);
    const b = project(cam, x, 0, 24);
    if (a && b) {
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
    }
  }
  g.restore();
  // white/red courtyard wall behind
  box3(g, cam, 0, 0, 22, 40, 5.2, 1.2, { base: '#e8dcd0', top: '#4a3a4a', front: '#d8c8b8', side: '#b09a90', edge: 'rgba(80,50,40,0.3)' });
  // grey tile cap on wall
  box3(g, cam, 0, 5.2, 22, 40, 0.6, 2.2, { base: '#3a3a4a', top: '#5a5a70', front: '#2e2e3e', side: '#24242e' });
  // Chinese gate (paifang) at z=10
  const gx = 0, gz = 10;
  const red = '#b82a26';
  const redD = '#7a1816';
  const roofG = '#1e6a5a';
  const roofGD = '#12443a';
  const gold = '#ffd25e';
  for (const side of [-1, 1]) {
    // main pillars
    cyl3(g, cam, side * 3.4, 0, gz, 0.38, 0.32, 6.4, { base: red, side: red, top: redD, edge: 'rgba(0,0,0,0.35)' }, { sides: 12 });
    cyl3(g, cam, side * 3.4, 0, gz, 0.56, 0.5, 0.55, { base: '#8a8480', side: '#8a8480', top: '#c8c2b8' }, { sides: 12 });
    // side pillars
    cyl3(g, cam, side * 5.8, 0, gz + 0.3, 0.3, 0.26, 5.2, { base: red, side: red, top: redD }, { sides: 12 });
    cyl3(g, cam, side * 5.8, 0, gz + 0.3, 0.46, 0.42, 0.45, { base: '#8a8480', side: '#8a8480', top: '#c8c2b8' }, { sides: 12 });
  }
  // cross beams
  box3(g, cam, gx, 5.2, gz, 12.6, 0.5, 0.5, { base: red, top: redD, front: red, side: redD, edge: 'rgba(255,210,120,0.35)' });
  box3(g, cam, gx, 4.3, gz, 11.0, 0.36, 0.42, { base: red, top: redD, front: red, side: redD, edge: 'rgba(255,210,120,0.3)' });
  // gold studs on beams
  for (let i = -5; i <= 5; i++) {
    const p = project(cam, gx + i * 0.95, 5.45, gz - 0.28);
    if (p) {
      ellipse(g, p.x, p.y, 0.09 * p.k, 0.09 * p.k, gold);
      glow(g, p.x, p.y, 0.22 * p.k, gold, 0.4);
    }
  }
  // central plaque
  box3(g, cam, gx, 5.6, gz - 0.1, 1.5, 0.9, 0.24, { base: '#1a2a6a', top: '#1a2a6a', front: '#1a2a6a', side: '#101a44', edge: gold });
  const pl = project(cam, gx, 6.05, gz - 0.25);
  if (pl) E.txt(g, '紅魔館', pl.x, pl.y + 0.2 * pl.k, { size: 0.52 * pl.k, fill: gold, align: 'center', family: E.F.SERIF, weight: 'bold' });
  // curved green tiled roofs: main + side roofs built from 3D strips
  const roofStrip = (cx, y0, wHalf, z, depth, lift) => {
    const pts = [
      [cx - wHalf, y0, z - depth / 2],
      [cx + wHalf, y0, z - depth / 2],
      [cx + wHalf, y0 + lift, z],
      [cx + wHalf - 0.4, y0 + lift + 0.4, z + depth / 2],
      [cx - wHalf + 0.4, y0 + lift + 0.4, z + depth / 2],
      [cx - wHalf, y0 + lift, z],
    ];
    poly3(g, cam, pts, roofG, 'rgba(0,0,0,0.4)', 2);
    // tile ridges
    for (let i = 1; i < 12; i++) {
      const lx = cx - wHalf + (i / 12) * wHalf * 2;
      line3(g, cam, [[lx, y0 + 0.02, z - depth / 2 + 0.05], [lx, y0 + lift * 0.6, z], [lx, y0 + lift + 0.38, z + depth / 2 - 0.35]], 'rgba(10,50,42,0.55)', 2.5);
    }
    // ridge beam
    box3(g, cam, cx, y0 + lift + 0.36, z + depth / 2, wHalf * 1.8, 0.26, 0.3, { base: roofGD, top: '#2a8a74', front: roofGD, side: roofGD, edge: 'rgba(255,210,120,0.35)' });
  };
  roofStrip(gx, 5.75, 7.2, gz, 2.6, 0.85);
  roofStrip(gx - 5.6, 4.9, 2.4, gz + 0.2, 2.0, 0.55);
  roofStrip(gx + 5.6, 4.9, 2.4, gz + 0.2, 2.0, 0.55);
  // upturned eave tips at roof ends
  for (const side of [-1, 1]) {
    const tip = project(cam, gx + side * 7.0, 6.4, gz);
    if (tip) {
      g.strokeStyle = gold;
      g.lineWidth = Math.max(3, 0.12 * tip.k);
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(tip.x, tip.y + 0.4 * tip.k);
      g.quadraticCurveTo(tip.x + side * 0.4 * tip.k, tip.y + 0.1 * tip.k, tip.x + side * 0.62 * tip.k, tip.y - 0.28 * tip.k);
      g.stroke();
    }
  }
  // hanging red lanterns under the gate
  for (const lx of [-2.2, 0, 2.2]) {
    const p = project(cam, lx, 3.75, gz - 0.2);
    if (!p) continue;
    const rr = 0.3 * p.k;
    g.strokeStyle = '#2a1a12';
    g.lineWidth = Math.max(2, rr * 0.08);
    g.beginPath();
    g.moveTo(p.x, p.y - rr * 2.6);
    g.lineTo(p.x, p.y - rr * 1.3);
    g.stroke();
    glow(g, p.x, p.y, rr * 3.6, '#ff8a3a', 0.55);
    ellipse(g, p.x, p.y, rr, rr * 1.2, '#ff5a3a', '#8a1a12', Math.max(2, rr * 0.08));
    ellipse(g, p.x, p.y, rr * 0.5, rr * 0.9, 'rgba(255,200,120,0.4)');
    rect2(g, p.x - rr * 0.5, p.y - rr * 1.4, rr, rr * 0.28, gold);
    rect2(g, p.x - rr * 0.5, p.y + rr * 1.12, rr, rr * 0.28, gold);
    g.strokeStyle = gold;
    g.lineWidth = Math.max(2, rr * 0.09);
    g.beginPath();
    g.moveTo(p.x, p.y + rr * 1.4);
    g.lineTo(p.x + Math.sin(t * 2 + lx) * rr * 0.12, p.y + rr * 2.3);
    g.stroke();
  }
  // trees behind wall
  fir(g, cam, -13, 16, 9, { base: '#1e3a3a', lit: '#ffb07a', trunk: '#2a1e2a', tiers: 3 });
  fir(g, cam, 13.5, 17, 9.5, { base: '#1e3a3a', lit: '#ffb07a', trunk: '#2a1e2a', tiers: 3 });
  // warm light pool + long shadows
  const lp = project(cam, 0, 0.1, 5);
  if (lp) glow(g, lp.x, lp.y, 520, '#ffb070', 0.28);
  // drifting golden dust / leaves
  E.drift(g, t, { n: 32, seed: 18, colors: ['#ffd08a', '#ffb070', '#fff0c0'], size: 3, kind: 'petal', speed: 0.05, alpha: 0.7, dx: 0.12, dy: 0.04, lighter: false });
  const vg = g.createRadialGradient(W / 2, H * 0.5, H * 0.36, W / 2, H * 0.5, H * 0.96);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(20,10,20,0.5)');
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);
}

module.exports = { puppet, scarlet, cherry, gate };
