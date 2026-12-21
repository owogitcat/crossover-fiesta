// Vector environments, part A: FIESTA cold open, Hakurei shrine, starfield, library, frozen lake.
const E = require('./engine.cjs');
const C = require('./env_common.cjs');
const { W, H, clamp, lerp, sat, rng, hash, rgba, mix, poly, line, poly3, line3, box3, cyl3, crystal3, project, skyDir, horizonY, glow, star, ring, ellipse } = E;
const { skyGradient, stars, moon, cloud, ridge, torii, stoneLantern, fir, bamboo, cherryTree, sunflower, pillar, bookshelf, floatingIsland, bat } = C;

// ---------------------------------------------------------------- FIESTA cold open
function fiesta(g, cam, t, o = {}) {
  skyGradient(g, [
    [0, '#070a24'],
    [0.34, '#1c1a54'],
    [0.52, '#6b2a6e'],
    [0.62, '#e0685a'],
    [0.68, '#ffb36a'],
    [0.72, '#2a1a3e'],
    [1, '#120c22'],
  ]);
  stars(g, cam, t, { n: 320, seed: 12, alpha: 0.9 });
  moon(g, cam, { az: 0.12, el: 0.36 + (cam.pitch || 0), r: 135, color: '#ffe9b8', halo: '#ffb56a', haloAlpha: 0.5, ring: '#ffd9a0' });
  cloud(g, cam, -0.6, 0.17, 360, '#6a3468', '#ff9a6a', 3, 0.55, t * 0.004);
  cloud(g, cam, 0.56, 0.13, 420, '#502a68', '#e07a5e', 9, 0.6, t * 0.003);
  cloud(g, cam, 0.98, 0.32, 300, '#3a2260', '#a04e6a', 5, 0.5, -t * 0.002);
  ridge(g, cam, { r: 700, base: 22, amp: 46, color: '#2a1a48', rim: '#ff8a6a', rimW: 2.5, seed: 4, ox: 0, oz: 620 });
  ridge(g, cam, { r: 520, base: 8, amp: 28, color: '#1b1236', seed: 11, ox: 0, oz: 470 });
  // glow of the portal valley
  const hz = horizonY(cam);
  glow(g, W * 0.52, hz + 10, 560, '#ff9a5a', 0.35);
  // floating islands
  const isl = [
    [-16, 12, 46, 6.2, { rock: '#3a2c5a', top: '#4fc08a', glow: '#9ad8ff' }],
    [15, 15, 54, 7.5, { rock: '#472a5a', top: '#5fd08a', glow: '#ffb0e0' }],
    [-8, 20, 82, 4.6, { rock: '#3a2c6a', top: '#6ad0a0', glow: '#ffe08a' }],
    [8, 24, 96, 5.2, { rock: '#2e2456', top: '#54b890', glow: '#b090ff' }],
  ];
  for (const [x, y, z, r, col] of isl) {
    const p = floatingIsland(g, cam, x, y + Math.sin(t * 0.5 + x) * 0.4, z, r, col);
    if (!p) continue;
    // little tower or tree on top
    if (x > 0) {
      const q = project(cam, x - r * 0.2, y + Math.sin(t * 0.5 + x) * 0.4, z);
      if (q) {
        const s = r * 0.16 * q.k;
        g.fillStyle = '#e8e0ff';
        g.fillRect(q.x - s * 0.5, q.y - s * 4, s, s * 4);
        g.fillStyle = '#7f6aff';
        g.beginPath();
        g.moveTo(q.x - s * 0.9, q.y - s * 4);
        g.lineTo(q.x, q.y - s * 6.4);
        g.lineTo(q.x + s * 0.9, q.y - s * 4);
        g.fill();
        glow(g, q.x, q.y - s * 4.6, s * 4, '#ffe08a', 0.4);
        g.fillStyle = '#ffe9a0';
        g.fillRect(q.x - s * 0.16, q.y - s * 3.3, s * 0.32, s * 0.5);
      }
    } else {
      const q = project(cam, x + r * 0.15, y + Math.sin(t * 0.5 + x) * 0.4, z);
      if (q) {
        g.fillStyle = '#2a1e44';
        g.fillRect(q.x - 3, q.y - r * 0.3 * q.k, 6, r * 0.3 * q.k);
        glow(g, q.x, q.y - r * 0.45 * q.k, 46, '#8affb0', 0.4);
        ellipse(g, q.x, q.y - r * 0.45 * q.k, 28, 24, '#2f8a6a');
        ellipse(g, q.x - 20, q.y - r * 0.38 * q.k, 18, 16, '#36a07a');
        ellipse(g, q.x + 22, q.y - r * 0.4 * q.k, 18, 15, '#2a7a62');
      }
    }
  }
  // great FIESTA gate: two tall pillars + a glowing ring portal in the distance
  const gx = 0, gz = 82;
  const base = 9;
  for (const side of [-1, 1]) {
    const q1 = project(cam, gx + side * base, 0, gz);
    const q2 = project(cam, gx + side * base, 42, gz);
    if (q1 && q2) {
      g.strokeStyle = '#cbb8ff';
      g.lineWidth = Math.max(3, 1.3 * q1.k);
      g.beginPath();
      g.moveTo(q1.x, q1.y);
      g.lineTo(q2.x, q2.y);
      g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.5)';
      g.lineWidth = Math.max(1, 0.4 * q1.k);
      g.beginPath();
      g.moveTo(q1.x - 4, q1.y);
      g.lineTo(q2.x - 4, q2.y);
      g.stroke();
    }
  }
  // portal ring
  const rp = project(cam, gx, 24, gz + 1);
  if (rp) {
    const R = 12 * rp.k;
    glow(g, rp.x, rp.y, R * 2.1, '#c08aff', 0.55);
    g.save();
    g.strokeStyle = '#fff0c8';
    g.lineWidth = Math.max(4, R * 0.07);
    g.beginPath();
    g.arc(rp.x, rp.y, R, 0, 6.3);
    g.stroke();
    g.strokeStyle = 'rgba(190,240,255,0.85)';
    g.lineWidth = Math.max(2, R * 0.03);
    g.beginPath();
    g.arc(rp.x, rp.y, R * 0.84, 0.4, 5.2);
    g.stroke();
    const gr = g.createRadialGradient(rp.x, rp.y, 0, rp.x, rp.y, R * 0.85);
    gr.addColorStop(0, 'rgba(255,250,220,0.95)');
    gr.addColorStop(0.45, 'rgba(255,170,210,0.55)');
    gr.addColorStop(1, 'rgba(120,120,255,0.08)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(rp.x, rp.y, R * 0.84, 0, 6.3);
    g.fill();
    g.restore();
  }
  // falling meteors with fire tails
  const r = rng(77);
  for (let i = 0; i < 7; i++) {
    const ph = (t * (0.1 + r() * 0.06) + r()) % 1;
    const x0 = W * (0.08 + r() * 0.84);
    const y0 = -80 + ph * H * 0.9;
    const len = 130 + r() * 120;
    const col = ['#ffe08a', '#9ad8ff', '#ff9ac4', '#b8ffca'][i % 4];
    g.save();
    g.globalCompositeOperation = 'lighter';
    const gr = g.createLinearGradient(x0, y0, x0 - len * 0.55, y0 - len);
    gr.addColorStop(0, rgba(col, 0.95));
    gr.addColorStop(1, rgba(col, 0));
    g.strokeStyle = gr;
    g.lineWidth = 5 + r() * 4;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x0 - len * 0.55, y0 - len);
    g.stroke();
    glow(g, x0, y0, 34, '#ffffff', 0.8);
    g.restore();
  }
  // valley lake + mist + forest silhouettes
  const gr2 = g.createLinearGradient(0, hz - 20, 0, H);
  gr2.addColorStop(0, 'rgba(255,170,120,0.5)');
  gr2.addColorStop(0.12, '#3a2450');
  gr2.addColorStop(0.4, '#1b1438');
  gr2.addColorStop(1, '#0c0a1c');
  g.fillStyle = gr2;
  g.fillRect(0, hz - 14, W, H - hz + 14);
  // lake reflection of portal and moon
  const refl = g.createLinearGradient(0, hz, 0, hz + 260);
  refl.addColorStop(0, 'rgba(255,200,140,0.55)');
  refl.addColorStop(1, 'rgba(255,140,120,0)');
  g.save();
  g.fillStyle = refl;
  g.beginPath();
  g.ellipse(W * 0.52, hz + 46, 300, 66, 0, 0, 6.3);
  g.fill();
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 16; i++) {
    const yy = hz + 14 + i * 22;
    const ww = 60 + i * 24 + Math.sin(t * 1.6 + i) * 18;
    g.strokeStyle = `rgba(255,190,140,${0.4 - i * 0.02})`;
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(W * 0.52 - ww + Math.sin(t + i) * 12, yy);
    g.lineTo(W * 0.52 + ww + Math.cos(t * 1.2 + i) * 12, yy);
    g.stroke();
  }
  g.restore();
  // glowing shore lights
  const rl = rng(55);
  for (let i = 0; i < 26; i++) {
    const lx = rl() * W;
    const ly = hz + 6 + rl() * 46;
    glow(g, lx, ly, 10 + rl() * 14, ['#ffd08a', '#ff9ac4', '#8ae8ff'][i % 3], 0.7);
  }
  // mist bands
  for (let i = 0; i < 4; i++) {
    const my = hz + 24 + i * 34;
    const mx = ((t * (12 + i * 8) + i * 400) % (W + 700)) - 350;
    const gr = g.createRadialGradient(mx, my, 0, mx, my, 420);
    gr.addColorStop(0, 'rgba(220,180,255,0.22)');
    gr.addColorStop(1, 'rgba(220,180,255,0)');
    g.fillStyle = gr;
    g.fillRect(mx - 420, my - 90, 840, 180);
  }
  // treetops silhouette
  const rr = rng(41);
  g.fillStyle = '#0b0a1c';
  for (let i = 0; i < 34; i++) {
    const x = (i / 33) * W + (rr() - 0.5) * 30;
    const hh = 40 + rr() * 90;
    g.beginPath();
    g.moveTo(x - 34, H);
    g.lineTo(x, H - 60 - hh);
    g.lineTo(x + 34, H);
    g.fill();
  }
  g.fillStyle = '#070612';
  g.fillRect(0, H - 40, W, 40);
  // foreground cliff with a lone tree, framing the bottom right
  g.fillStyle = '#070612';
  g.beginPath();
  g.moveTo(W + 20, H);
  g.lineTo(W + 20, H - 250);
  g.quadraticCurveTo(W - 150, H - 230, W - 330, H - 130);
  g.quadraticCurveTo(W - 430, H - 80, W - 520, H);
  g.closePath();
  g.fill();
  g.fillStyle = '#0b0a1c';
  g.beginPath();
  g.moveTo(W - 300, H - 140);
  g.lineTo(W - 340, H - 330);
  g.lineTo(W - 360, H - 140);
  g.fill();
  const rr3 = rng(93);
  for (let i = 0; i < 9; i++) {
    ellipse(g, W - 350 + (rr3() - 0.5) * 220, H - 360 + (rr3() - 0.5) * 80, 44 + rr3() * 30, 30 + rr3() * 20, i % 2 ? '#0d0b20' : '#13102a');
  }
  glow(g, W - 330, H - 380, 150, '#ffb36a', 0.18);
  // foreground branch top-left
  g.save();
  g.strokeStyle = '#070612';
  g.lineWidth = 22;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-20, 30);
  g.quadraticCurveTo(180, 70, 330, 20);
  g.stroke();
  g.fillStyle = '#0d0b20';
  for (let i = 0; i < 9; i++) {
    ellipse(g, 40 + i * 36, 34 + Math.sin(i * 1.7) * 26, 34, 22, '#0d0b20');
  }
  g.restore();
}

// ---------------------------------------------------------------- Hakurei Shrine night
function shrine(g, cam, t, o = {}) {
  skyGradient(g, [
    [0, '#060b22'],
    [0.36, '#12224a'],
    [0.58, '#2a4a72'],
    [0.68, '#4a5a86'],
    [0.72, '#1a1a30'],
    [1, '#0c0e18'],
  ]);
  stars(g, cam, t, { n: 240, seed: 21 });
  moon(g, cam, { az: 0.34, el: 0.62 + cam.pitch * 0.4, r: 100, color: '#fff0c8', halo: '#9ac4ff', haloAlpha: 0.35, ring: '#cfe4ff' });
  cloud(g, cam, 0.75, 0.42, 420, '#1c2a4e', '#4a5a86', 4, 0.7, t * 0.004);
  cloud(g, cam, -0.4, 0.36, 380, '#16223e', '#3a4a76', 8, 0.55, t * 0.003);
  ridge(g, cam, { r: 600, base: 24, amp: 44, color: '#0d1630', rim: '#3a5a8a', seed: 7, ox: 0, oz: 560 });
  const gh = horizonY(cam);
  // courtyard ground
  const yTop = gh + 32;
  const gr = g.createLinearGradient(0, yTop, 0, H);
  gr.addColorStop(0, '#2c3244');
  gr.addColorStop(0.35, '#252b3a');
  gr.addColorStop(1, '#12151f');
  g.fillStyle = gr;
  g.fillRect(0, yTop, W, H - yTop);
  // stone tile grid on the ground
  g.save();
  g.strokeStyle = 'rgba(160,180,220,0.13)';
  g.lineWidth = 2;
  for (let z = 0; z <= 30; z += 2) {
    const a = project(cam, -14, 0, z);
    const b = project(cam, 14, 0, z);
    if (a && b) {
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
    }
  }
  for (let x = -14; x <= 14; x += 2) {
    const a = project(cam, x, 0, 0);
    const b = project(cam, x, 0, 30);
    if (a && b) {
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
    }
  }
  g.restore();
  // warm light pool from the shrine
  const c = project(cam, 0, 1.5, 10);
  if (c) glow(g, c.x, c.y + 80, 560, '#ffb45a', 0.3);
  // shrine building back center
  box3(g, cam, 0, 0.5, 16, 9, 4.2, 4.5, { base: '#6a2a24', top: '#8a3a2a', front: '#5a221e', side: '#40160f' });
  // steps
  for (let i = 0; i < 4; i++) {
    box3(g, cam, 0, i * 0.14, 13.4 - i * 0.5, 6.5, 0.16, 0.6, { base: '#565c6e', top: '#7d8496', front: '#454a5c', side: '#343848' });
  }
  // shrine roof (wide sloped with ridge)
  poly3(g, cam, [[-6.2, 4.6, 13.2], [6.2, 4.6, 13.2], [4.2, 7.2, 16], [-4.2, 7.2, 16]], '#243a3e', 'rgba(180,230,255,0.3)', 2);
  poly3(g, cam, [[-6.2, 4.6, 13.2], [6.2, 4.6, 13.2], [6.2, 4.3, 12.8], [-6.2, 4.3, 12.8]], '#3a2a2a', 'rgba(255,200,120,0.4)', 1.5);
  box3(g, cam, 0, 7.05, 16, 9.0, 0.35, 0.5, { base: '#1c2e34', top: '#3a5a62', front: '#243a40' });
  // hanging paper lanterns at the shrine front
  for (const lx of [-3.4, -1.2, 1.2, 3.4]) {
    const p = project(cam, lx, 3.9, 13.1);
    if (!p) continue;
    const rr = 0.26 * p.k;
    glow(g, p.x, p.y, rr * 3.4, '#ffb050', 0.55);
    ellipse(g, p.x, p.y, rr, rr * 1.25, '#ffcf7a', '#b04a1a', 2);
    g.fillStyle = '#7a2a12';
    g.fillRect(p.x - rr * 0.5, p.y - rr * 1.45, rr, rr * 0.25);
    g.fillRect(p.x - rr * 0.5, p.y + rr * 1.2, rr, rr * 0.25);
  }
  // torii gate at z=6, left of centre
  torii(g, cam, -3.6, 6.5, { scale: 1.05, rot: 0.22, red: '#d0402e', top: '#241418', dark: '#1c0f12' });
  // stone lanterns
  stoneLantern(g, cam, 4.4, 3.6, { scale: 1.15, color: '#7c8496' });
  stoneLantern(g, cam, -7.5, 7.5, { scale: 1.0, color: '#6c7486' });
  stoneLantern(g, cam, 7.4, 9.5, { scale: 0.95, color: '#6c7486' });
  // donation box (saisen-bako) at right foreground
  box3(g, cam, 3.0, 0, 2.2, 1.5, 1.05, 0.9, { base: '#5a3a24', top: '#8a5a32', front: '#6a4428', side: '#3e2818', edge: 'rgba(255,210,140,0.35)' }, { rot: -0.2 });
  for (let i = 0; i < 5; i++) {
    const [bx, bz] = C.local(3.0, 2.2, -0.2, -0.55 + i * 0.28, -0.47);
    const a = project(cam, bx, 1.06, bz);
    const b = project(cam, bx, 0.45, bz);
    if (a && b) {
      g.strokeStyle = 'rgba(30,16,8,0.6)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
    }
  }
  const sign = project(cam, 3.0, 1.2, 1.72);
  if (sign) {
    const sw = 0.42 * sign.k;
    rect2(g, sign.x - sw, sign.y - sw * 0.8, sw * 2, sw * 1.4, '#f2e2b8', '#5a3a24', 3);
    E.txt(g, 'OFFERINGS', sign.x, sign.y + sw * 0.28, { family: E.F.UI, size: sw * 0.62, fill: '#5a2416', align: 'center', weight: 'bold' });
  }
  // fireflies
  E.drift(g, t, { n: 26, seed: 9, colors: ['#ffe08a', '#ffd25e', '#fff2b0'], size: 2.6, speed: 0.05, alpha: 0.8, wobble: 60 });
  // ground mist
  const mist = g.createLinearGradient(0, H - 200, 0, H);
  mist.addColorStop(0, 'rgba(120,150,220,0)');
  mist.addColorStop(1, 'rgba(120,150,220,0.16)');
  g.fillStyle = mist;
  g.fillRect(0, H - 200, W, 200);
}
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

// ---------------------------------------------------------------- Starfall sky (Marisa)
function starfield(g, cam, t, o = {}) {
  skyGradient(g, [
    [0, '#04061c'],
    [0.3, '#0e0e3a'],
    [0.52, '#2a1a5e'],
    [0.66, '#5a2a7e'],
    [0.72, '#8a4a8e'],
    [1, '#140c2e'],
  ]);
  // milky way band
  g.save();
  const gr = g.createLinearGradient(W * 0.1, 0, W * 0.8, H * 0.7);
  gr.addColorStop(0, 'rgba(120,90,255,0)');
  gr.addColorStop(0.5, 'rgba(160,120,255,0.22)');
  gr.addColorStop(1, 'rgba(255,150,220,0)');
  g.fillStyle = gr;
  g.save();
  g.translate(W * 0.5, H * 0.4);
  g.rotate(-0.5);
  g.fillRect(-1200, -140, 2400, 280);
  g.restore();
  g.restore();
  stars(g, cam, t, { n: 420, seed: 33, size: 2.6 });
  moon(g, cam, { az: -0.42, el: 0.5, r: 150, color: '#ffe066', halo: '#ffb84a', haloAlpha: 0.45, craters: 12 });
  // big decorative constellation
  const cst = [
    [0.18, 0.2], [0.26, 0.3], [0.36, 0.26], [0.42, 0.16], [0.5, 0.22], [0.56, 0.34], [0.64, 0.3],
  ];
  g.save();
  g.strokeStyle = 'rgba(255,230,150,0.3)';
  g.lineWidth = 2;
  g.setLineDash([8, 10]);
  g.beginPath();
  cst.forEach(([fx, fy], i) => {
    const x = fx * W + Math.sin(cam.yaw) * -160 * fx;
    const y = fy * H + cam.pitch * -220;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  });
  g.stroke();
  g.restore();
  cst.forEach(([fx, fy], i) => {
    const x = fx * W + Math.sin(cam.yaw) * -160 * fx;
    const y = fy * H + cam.pitch * -220;
    glow(g, x, y, 26, '#ffe066', 0.7);
    star(g, x, y, 10 + (i % 3) * 3, i * 0.4, '#fff6c8', 1, 4, 0.3);
  });
  // shooting stars
  const r = rng(88);
  for (let i = 0; i < 5; i++) {
    const ph = (t * (0.25 + r() * 0.15) + r() * 3) % 1;
    if (ph > 0.35) continue;
    const f = ph / 0.35;
    const x0 = W * (0.15 + r() * 0.7) + f * 360;
    const y0 = H * (0.08 + r() * 0.32) + f * 180;
    const len = 90 + r() * 100;
    g.save();
    g.globalCompositeOperation = 'lighter';
    const gr2 = g.createLinearGradient(x0, y0, x0 - len, y0 - len * 0.5);
    gr2.addColorStop(0, 'rgba(255,250,220,0.95)');
    gr2.addColorStop(1, 'rgba(255,220,140,0)');
    g.strokeStyle = gr2;
    g.lineWidth = 4;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x0 - len, y0 - len * 0.5);
    g.stroke();
    glow(g, x0, y0, 22, '#fff6c8', 0.9);
    g.restore();
  }
  // cloud sea below
  const hz = horizonY(cam);
  const sea = g.createLinearGradient(0, hz - 30, 0, H);
  sea.addColorStop(0, 'rgba(200,150,255,0.0)');
  sea.addColorStop(0.18, '#6a4a9e');
  sea.addColorStop(0.55, '#3a2a6e');
  sea.addColorStop(1, '#1a1238');
  g.fillStyle = sea;
  g.fillRect(0, hz - 30, W, H - hz + 30);
  const rr = rng(15);
  for (let layer = 0; layer < 3; layer++) {
    const ly = hz + 10 + layer * 62;
    const col = ['#8a6abe', '#6a4f9e', '#4a3680'][layer];
    const colD = ['#5a4490', '#453274', '#2e2258'][layer];
    g.fillStyle = col;
    for (let i = 0; i < 14; i++) {
      const cx = ((rr() * W + t * (6 + layer * 5) * (layer % 2 ? -1 : 1)) % (W + 300) + W + 300) % (W + 300) - 150;
      const cw = 120 + rr() * 200;
      g.beginPath();
      g.ellipse(cx, ly + rr() * 18, cw, 36 + rr() * 22, 0, 0, 6.3);
      g.fill();
      g.fillStyle = colD;
      g.fillRect(cx - cw, ly + 16 + rr() * 10, cw * 2, 8);
      g.fillStyle = col;
    }
  }
  // floating magic stars and sparkles
  E.drift(g, t, { n: 46, seed: 4, colors: ['#ffe066', '#ff9ac4', '#9ad8ff', '#b8ffca'], size: 3, kind: 'spark', speed: 0.08, alpha: 0.85 });
  E.drift(g, t, { n: 30, seed: 6, colors: ['#ffe066', '#ffffff'], size: 2, speed: 0.04, alpha: 0.7 });
}

// ---------------------------------------------------------------- Great library (Patchouli)
function library(g, cam, t, o = {}) {
  // back wall
  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, '#160c28');
  gr.addColorStop(0.5, '#2a1848');
  gr.addColorStop(0.72, '#1e1034');
  gr.addColorStop(1, '#0e0820');
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
  const gh = horizonY(cam);
  // tall arched windows in the far wall
  for (const wx of [-7.5, 0, 7.5]) {
    const c = project(cam, wx, 6.2, 20);
    const top = project(cam, wx, 9.4, 20);
    const bot = project(cam, wx, 3.0, 20);
    if (!c || !top || !bot) continue;
    const k = c.k;
    const wpx = 2.5 * k;
    // window opening: night sky
    g.save();
    g.beginPath();
    g.moveTo(c.x - wpx, bot.y);
    g.lineTo(c.x - wpx, top.y + wpx);
    g.arc(c.x, top.y + wpx, wpx, Math.PI, 0);
    g.lineTo(c.x + wpx, bot.y);
    g.closePath();
    g.fillStyle = '#0a1030';
    g.fill();
    g.clip();
    // moon glow inside
    glow(g, c.x + wpx * 0.2, top.y + wpx * 0.8, wpx * 1.4, '#cfe0ff', 0.6);
    ellipse(g, c.x + wpx * 0.25, top.y + wpx * 0.8, wpx * 0.32, wpx * 0.32, '#f4f0ff');
    stars(g, { ...cam, yaw: cam.yaw - wx * 0.02 }, t, { n: 24, seed: 5 + wx, size: 1.8 });
    // mullions
    g.strokeStyle = 'rgba(20,10,30,0.85)';
    g.lineWidth = Math.max(2, 0.1 * k);
    for (let i = -1; i <= 1; i++) {
      g.beginPath();
      g.moveTo(c.x + i * wpx * 0.5, bot.y);
      g.lineTo(c.x + i * wpx * 0.5, top.y);
      g.stroke();
    }
    for (let yy = 0.25; yy < 1; yy += 0.25) {
      g.beginPath();
      g.moveTo(c.x - wpx, lerp(bot.y, top.y, yy));
      g.lineTo(c.x + wpx, lerp(bot.y, top.y, yy));
      g.stroke();
    }
    g.restore();
    g.strokeStyle = '#6a4a9a';
    g.lineWidth = Math.max(3, 0.16 * k);
    g.beginPath();
    g.moveTo(c.x - wpx, bot.y);
    g.lineTo(c.x - wpx, top.y + wpx);
    g.arc(c.x, top.y + wpx, wpx, Math.PI, 0);
    g.lineTo(c.x + wpx, bot.y);
    g.stroke();
  }
  // bookshelves along the back wall
  bookshelf(g, cam, -4.4, 17.5, 5.4, 8.6, 0, { rows: 7, d: 0.9 });
  bookshelf(g, cam, 4.4, 17.5, 5.4, 8.6, 0, { rows: 7, d: 0.9 });
  bookshelf(g, cam, -11.5, 14.5, 4.6, 8.2, 0.5, { rows: 6, d: 0.9 });
  bookshelf(g, cam, 11.5, 14.5, 4.6, 8.2, -0.5, { rows: 6, d: 0.9 });
  // floor
  const yTop = gh + 20;
  const fgr = g.createLinearGradient(0, yTop, 0, H);
  fgr.addColorStop(0, '#2a1848');
  fgr.addColorStop(0.4, '#20113a');
  fgr.addColorStop(1, '#0c0718');
  g.fillStyle = fgr;
  g.fillRect(0, yTop, W, H - yTop);
  // checkered marble floor in perspective
  g.save();
  for (let ix = -12; ix < 12; ix++) {
    for (let iz = 0; iz < 12; iz++) {
      if ((ix + iz) % 2) continue;
      const q = [
        [ix * 2, 0, iz * 2],
        [ix * 2 + 2, 0, iz * 2],
        [ix * 2 + 2, 0, iz * 2 + 2],
        [ix * 2, 0, iz * 2 + 2],
      ];
      poly3(g, cam, q, 'rgba(150,110,230,0.13)');
    }
  }
  g.restore();
  // magic circle on the floor
  for (let rr2 = 0; rr2 < 3; rr2++) {
    const rad = [4.4, 3.6, 2.2][rr2];
    const pts = [];
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const p = project(cam, Math.cos(a) * rad, 0.02, 6 + Math.sin(a) * rad);
      if (p) pts.push(p);
    }
    line(g, pts, rgba(['#b07dff', '#ffd25e', '#6fc9ff'][rr2], 0.45), 3);
  }
  const mc = project(cam, 0, 0.02, 6);
  if (mc) {
    glow(g, mc.x, mc.y, 420, '#b07dff', 0.25 + 0.06 * Math.sin(t * 2));
    // hexagram on the floor
    for (const off of [0, Math.PI / 3]) {
      const pts = [];
      for (let i = 0; i <= 3; i++) {
        const a = off + (i / 3) * Math.PI * 2 + t * 0.1;
        const p = project(cam, Math.cos(a) * 3.6, 0.02, 6 + Math.sin(a) * 3.6);
        if (p) pts.push(p);
      }
      line(g, pts, 'rgba(255,210,120,0.4)', 2.5);
    }
  }
  // pillars
  pillar(g, cam, -6.6, 8, { scale: 1.35, color: '#4a3672', hi: '#9a7ad0', h: 8 });
  pillar(g, cam, 6.6, 8, { scale: 1.35, color: '#4a3672', hi: '#9a7ad0', h: 8 });
  pillar(g, cam, -10.5, 12, { scale: 1.1, color: '#3a2a60', hi: '#7a5ab0', h: 8 });
  pillar(g, cam, 10.5, 12, { scale: 1.1, color: '#3a2a60', hi: '#7a5ab0', h: 8 });
  // candle flames on pillars and shelves
  const flames = [
    [-6.6, 8.6, 8.1], [6.6, 8.6, 8.1], [-4.4, 8.8, 17.1], [4.4, 8.8, 17.1], [-2.2, 2.4, 17], [2.2, 2.4, 17],
  ];
  flames.forEach(([fx, fy, fz], i) => {
    const p = project(cam, fx, fy, fz);
    if (!p) return;
    const fl = 0.55 + 0.25 * Math.sin(t * 9 + i * 2.3);
    glow(g, p.x, p.y, 1.9 * p.k, '#ffb050', 0.5 * fl + 0.2);
    g.fillStyle = '#ffdf8a';
    g.beginPath();
    g.ellipse(p.x, p.y - 6 * p.k, 0.09 * p.k * fl, 0.22 * p.k * fl, 0, 0, 6.3);
    g.fill();
    g.fillStyle = '#fff6d0';
    g.beginPath();
    g.ellipse(p.x, p.y - 3 * p.k, 0.05 * p.k, 0.11 * p.k, 0, 0, 6.3);
    g.fill();
  });
  // floating books orbiting in the air
  const rr = rng(57);
  for (let i = 0; i < 11; i++) {
    const ang = t * (0.25 + rr() * 0.2) + rr() * 6.3;
    const rad = 2.6 + rr() * 4.2;
    const bx = Math.cos(ang) * rad;
    const bz = 6 + Math.sin(ang) * rad * 0.6 + rr() * 2;
    const by = 2.2 + rr() * 4.6 + Math.sin(t * 1.2 + i) * 0.25;
    const p = project(cam, bx, by, bz);
    if (!p) continue;
    const s = 0.5 * p.k;
    g.save();
    g.translate(p.x, p.y);
    g.rotate(Math.sin(t * 0.9 + i) * 0.3 + (i % 2 ? 0.4 : -0.3));
    const cols = ['#c04a5a', '#4a6ac0', '#d8a040', '#6ab06a', '#9a6ad0', '#e0d0b0'];
    const col = cols[i % cols.length];
    const open = Math.sin(t * 1.3 + i * 1.7) > 0.6;
    if (open) {
      poly(g, [{ x: -s, y: 0 }, { x: -s * 1.5, y: -s * 1.1 }, { x: 0, y: -s * 0.8 }], mix(col, '#fff', 0.15), 'rgba(0,0,0,0.4)', 1.5);
      poly(g, [{ x: s, y: 0 }, { x: s * 1.5, y: -s * 1.1 }, { x: 0, y: -s * 0.8 }], col, 'rgba(0,0,0,0.4)', 1.5);
      poly(g, [{ x: -s * 0.9, y: -s * 1.0 }, { x: 0, y: -s * 0.75 }, { x: s * 0.9, y: -s * 1.0 }, { x: 0, y: -s * 0.55 }], '#f8f0e0', 'rgba(0,0,0,0.3)', 1);
    } else {
      g.fillStyle = col;
      g.fillRect(-s * 0.45, -s, s * 0.9, s * 1.3);
      g.fillStyle = mix(col, '#000', 0.3);
      g.fillRect(-s * 0.55, -s, s * 0.16, s * 1.35);
      g.fillStyle = '#ffe9a8';
      g.fillRect(-s * 0.12, -s * 0.72, s * 0.24, s * 0.5);
    }
    g.restore();
  }
  // dust motes in light shafts
  E.drift(g, t, { n: 44, seed: 13, colors: ['#d8b8ff', '#ffe0a0', '#a0e0ff'], size: 2.2, speed: 0.03, alpha: 0.65, dy: -0.04 });
  // purple ambient glow at the edges
  const vg = g.createRadialGradient(W / 2, H * 0.52, H * 0.3, W / 2, H * 0.52, H * 0.95);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(20,6,40,0.55)');
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);
}

// ---------------------------------------------------------------- Frozen Misty Lake (Cirno)
function frost(g, cam, t, o = {}) {
  skyGradient(g, [
    [0, '#031226'],
    [0.3, '#0c2e50'],
    [0.52, '#20608a'],
    [0.66, '#4a9ac0'],
    [0.72, '#c8ecf8'],
    [1, '#0e2238'],
  ]);
  stars(g, cam, t, { n: 180, seed: 44, alpha: 0.7 });
  // aurora ribbons
  for (let i = 0; i < 3; i++) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    const col = ['#3effc0', '#4ab8ff', '#b08aff'][i];
    const y0 = 80 + i * 70 + Math.sin(cam.yaw * 2 + i) * 30;
    const gr = g.createLinearGradient(0, y0 - 90, 0, y0 + 110);
    gr.addColorStop(0, rgba(col, 0));
    gr.addColorStop(0.5, rgba(col, 0.22));
    gr.addColorStop(1, rgba(col, 0));
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(-50, y0 + 60);
    for (let x = -50; x <= W + 50; x += 80) {
      const yy = y0 + Math.sin(x * 0.004 + t * 0.5 + i * 1.7) * 70 + Math.sin(x * 0.009 - t * 0.3) * 30;
      g.lineTo(x, yy - 70);
    }
    for (let x = W + 50; x >= -50; x -= 80) {
      const yy = y0 + Math.sin(x * 0.004 + t * 0.5 + i * 1.7) * 70 + Math.sin(x * 0.009 - t * 0.3) * 30 + 8;
      g.lineTo(x, yy + 90);
    }
    g.closePath();
    g.fill();
    g.restore();
  }
  moon(g, cam, { az: -0.28, el: 0.55, r: 130, color: '#e8fbff', halo: '#7adcff', haloAlpha: 0.5, ring: '#bfefff', craterColor: 'rgba(90,150,190,0.35)' });
  ridge(g, cam, { r: 620, base: 20, amp: 70, color: '#1b4a70', rim: '#a8e4ff', rimW: 3, seed: 9, ox: 0, oz: 580 });
  const hz = horizonY(cam);
  // frozen lake
  const yTop = hz + 14;
  const gr = g.createLinearGradient(0, yTop, 0, H);
  gr.addColorStop(0, '#8ad0e8');
  gr.addColorStop(0.25, '#5aa6cc');
  gr.addColorStop(0.65, '#2a6c98');
  gr.addColorStop(1, '#123c5c');
  g.fillStyle = gr;
  g.fillRect(0, yTop, W, H - yTop);
  // moon reflection on the ice
  const rc = project(cam, -4, 0, 24);
  if (rc) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    const rg = g.createLinearGradient(0, yTop, 0, H);
    rg.addColorStop(0, 'rgba(220,250,255,0.55)');
    rg.addColorStop(1, 'rgba(140,220,255,0)');
    g.fillStyle = rg;
    g.beginPath();
    g.moveTo(rc.x - 60, yTop);
    g.lineTo(rc.x + 60, yTop);
    g.lineTo(rc.x + 260, H);
    g.lineTo(rc.x - 260, H);
    g.closePath();
    g.fill();
    for (let i = 0; i < 10; i++) {
      const yy = yTop + 30 + i * 46;
      const ww = 50 + i * 22 + Math.sin(t * 2 + i) * 14;
      g.strokeStyle = 'rgba(240,253,255,0.5)';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(rc.x - ww + Math.sin(t + i) * 10, yy);
      g.lineTo(rc.x + ww + Math.cos(t * 1.3 + i) * 10, yy);
      g.stroke();
    }
    g.restore();
  }
  // ice cracks
  const r = rng(22);
  g.save();
  g.strokeStyle = 'rgba(220,250,255,0.4)';
  g.lineWidth = 2.5;
  for (let i = 0; i < 9; i++) {
    let x = -8 + r() * 16;
    let z = 1 + r() * 22;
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
    g.stroke();
  }
  g.restore();
  // snow banks left and right
  for (const side of [-1, 1]) {
    g.fillStyle = '#d8f2fb';
    g.beginPath();
    const bx = side < 0 ? -14 : 14;
    const pts = [];
    for (let z = -2; z <= 26; z += 2) {
      const p = project(cam, bx + side * (2 + Math.sin(z) * 1.2), 0, z);
      if (p) pts.push(p);
    }
    if (pts.length > 1) {
      g.moveTo(pts[0].x, H + 20);
      for (const p of pts) g.lineTo(p.x, p.y);
      g.lineTo(side < 0 ? -100 : W + 100, H + 20);
      g.closePath();
      g.fill();
    }
  }
  // icy crystal spires
  const crystals = [
    [-8, 8, 2.2, 5.6, 0.3], [-10.5, 11, 1.8, 4.2, 1.1], [8.6, 7.5, 2.4, 6.2, 0.7], [11, 12, 1.7, 4.8, 2.1],
    [-4.8, 16, 2.6, 7.4, 0.4], [5.4, 18, 3.0, 8.2, 1.7], [0.5, 26, 3.4, 9.0, 2.5], [-13, 20, 2.2, 6.6, 0.9], [14, 22, 2.4, 7.2, 0.2],
  ];
  for (const [x, z, rad, h, rot] of crystals) {
    crystal3(g, cam, x, 0, z, rad, h, { dark: '#2a6a9a', light: '#f0fdff', edge: 'rgba(230,250,255,0.75)' }, { sides: 5, rot, glow: '#8ae4ff', seed: x + z });
    // smaller companions
    crystal3(g, cam, x + rad * 0.7, 0, z + 0.4, rad * 0.5, h * 0.5, { dark: '#3a80b0', light: '#d8f8ff', edge: 'rgba(230,250,255,0.6)' }, { sides: 5, rot: rot + 1, seed: x * 2 + z });
  }
  // snowy pines
  fir(g, cam, -13, 9, 6.2, { base: '#123a4a', lit: '#c8f4ff', trunk: '#2a3a48', tiers: 3 });
  fir(g, cam, 12.5, 8.5, 5.6, { base: '#123a4a', lit: '#c8f4ff', trunk: '#2a3a48', tiers: 3 });
  fir(g, cam, 14.5, 15, 7.0, { base: '#0e3242', lit: '#b0e8ff', trunk: '#22323e', tiers: 3 });
  // snow banks in the foreground corners
  g.fillStyle = 'rgba(225,246,255,0.92)';
  g.beginPath();
  g.moveTo(0, H - 90);
  g.quadraticCurveTo(160, H - 150, 330, H);
  g.lineTo(0, H);
  g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(W, H - 80);
  g.quadraticCurveTo(W - 150, H - 140, W - 300, H);
  g.lineTo(W, H);
  g.closePath();
  g.fill();
  // snowfall
  E.drift(g, t, { n: 90, seed: 17, colors: ['#ffffff', '#d8f4ff'], size: 3.2, kind: 'snow', speed: 0.09, alpha: 0.85, dx: -0.05, dy: 0.16, wobble: 50 });
  // frosty edge glow
  const fg = g.createLinearGradient(0, 0, 0, H);
  fg.addColorStop(0, 'rgba(140,220,255,0.14)');
  fg.addColorStop(0.3, 'rgba(140,220,255,0)');
  fg.addColorStop(0.8, 'rgba(60,140,200,0)');
  fg.addColorStop(1, 'rgba(30,90,140,0.3)');
  g.fillStyle = fg;
  g.fillRect(0, 0, W, H);
}

module.exports = { fiesta, shrine, starfield, library, frost };
