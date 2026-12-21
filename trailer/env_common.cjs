// Shared vector background helpers: skies, moons, clouds, far ridges and 3D props.
const E = require('./engine.cjs');
const { W, H, clamp, lerp, sat, rng, hash, rgba, mix, poly, line, poly3, line3, box3, cyl3, crystal3, project, skyDir, horizonY, glow, star, ring, ellipse } = E;

function skyGradient(g, stops) {
  const gr = g.createLinearGradient(0, 0, 0, H);
  for (const [p, c] of stops) gr.addColorStop(p, c);
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
}

function stars(g, cam, t, o = {}) {
  const n = o.n || 220;
  const r = rng(o.seed || 7);
  const cols = o.colors || ['#ffffff', '#e8f0ff', '#fff2cc', '#d8e4ff'];
  g.save();
  if (o.alpha !== undefined) g.globalAlpha = o.alpha;
  for (let i = 0; i < n; i++) {
    const az = r() * Math.PI * 2;
    const el = 0.03 + Math.pow(r(), 0.8) * 1.25;
    const sz = 0.8 + r() * (o.size || 2.2);
    const ph = r() * 6.28;
    const sp = 0.6 + r() * 2.2;
    const col = cols[Math.floor(r() * cols.length)];
    const p = skyDir(cam, az, el);
    if (!p || p.x < -20 || p.x > W + 20 || p.y < -20 || p.y > H + 20) continue;
    const tw = 0.55 + 0.45 * Math.sin(t * sp + ph);
    g.globalAlpha = (o.alpha === undefined ? 1 : o.alpha) * (0.35 + 0.65 * tw);
    if (sz > 2.4) {
      glow(g, p.x, p.y, sz * 5, col, 0.5);
      g.fillStyle = col;
      g.beginPath();
      g.arc(p.x, p.y, sz * 0.62, 0, 6.3);
      g.fill();
      g.fillRect(p.x - sz * 2.6, p.y - 0.5, sz * 5.2, 1);
      g.fillRect(p.x - 0.5, p.y - sz * 2.6, 1, sz * 5.2);
    } else {
      g.fillStyle = col;
      g.beginPath();
      g.arc(p.x, p.y, sz * 0.6, 0, 6.3);
      g.fill();
    }
  }
  g.restore();
}

// A lumpy vector moon with craters and a soft halo.
function moon(g, cam, o = {}) {
  const p = skyDir(cam, o.az === undefined ? 0.1 : o.az, o.el === undefined ? 0.45 : o.el);
  if (!p) return null;
  const R = o.r || 120;
  const col = o.color || '#fff3c8';
  const rim = o.rim || rgba(col, 0.9);
  const halo = o.halo || col;
  glow(g, p.x, p.y, R * (o.haloScale || 3.2), halo, o.haloAlpha === undefined ? 0.42 : o.haloAlpha);
  g.save();
  if (o.alpha !== undefined) g.globalAlpha = o.alpha;
  const gr = g.createRadialGradient(p.x - R * 0.3, p.y - R * 0.3, R * 0.1, p.x, p.y, R);
  gr.addColorStop(0, o.light || mix(col, '#ffffff', 0.5));
  gr.addColorStop(0.7, col);
  gr.addColorStop(1, o.shade || mix(col, '#5a3a1e', 0.3));
  g.fillStyle = gr;
  g.beginPath();
  g.arc(p.x, p.y, R, 0, Math.PI * 2);
  g.fill();
  // craters
  const r = rng(o.seed || 5);
  const n = o.craters === undefined ? 9 : o.craters;
  for (let i = 0; i < n; i++) {
    const a = r() * 6.28;
    const d = r() * 0.72 * R;
    const cr = R * (0.06 + r() * 0.16);
    const cx = p.x + Math.cos(a) * d;
    const cy = p.y + Math.sin(a) * d * 0.95;
    g.fillStyle = o.craterColor || rgba(mix(col, '#2a1a3a', 0.35), 0.32);
    g.beginPath();
    g.ellipse(cx, cy, cr, cr * (0.7 + r() * 0.3), a, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = rgba('#ffffff', 0.14);
    g.lineWidth = Math.max(1, R * 0.012);
    g.beginPath();
    g.arc(cx - cr * 0.12, cy - cr * 0.12, cr * 0.85, Math.PI * 0.9, Math.PI * 1.9);
    g.stroke();
  }
  if (o.ring) ring(g, p.x, p.y, R * 1.16, Math.max(2, R * 0.025), rgba(o.ring, 0.5), 1);
  g.strokeStyle = rim;
  g.lineWidth = Math.max(1.5, R * 0.015);
  g.beginPath();
  g.arc(p.x, p.y, R, 0, Math.PI * 2);
  g.stroke();
  g.restore();
  return { x: p.x, y: p.y, r: R };
}

// Vector cloud: a cluster of ellipses with a flat base.
function cloud(g, cam, az, el, wpx, colTop, colBot, seed = 1, alpha = 0.9, drift = 0) {
  const p = skyDir(cam, az + drift, el, 600);
  if (!p) return;
  const r = rng(seed * 31 + 7);
  const x = p.x;
  const y = p.y;
  const n = 6;
  g.save();
  g.globalAlpha *= alpha;
  const grd = g.createLinearGradient(0, y - wpx * 0.42, 0, y + wpx * 0.2);
  grd.addColorStop(0, colTop);
  grd.addColorStop(1, colBot);
  g.fillStyle = grd;
  // flat base
  g.beginPath();
  g.ellipse(x, y + wpx * 0.06, wpx * 0.62, wpx * 0.12, 0, 0, Math.PI * 2);
  g.fill();
  for (let i = 0; i < n; i++) {
    const fx = (i / (n - 1) - 0.5) * wpx * 1.15;
    const rr = wpx * (0.14 + 0.15 * Math.sin((i / (n - 1)) * Math.PI) + 0.05 * r());
    g.beginPath();
    g.arc(x + fx, y - rr * 0.35, rr, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

// Far mountain ridge as world-anchored silhouette around (ox,oz).
function ridge(g, cam, o = {}) {
  const R = o.r || 520;
  const seed = o.seed || 1;
  const cols = o.color || '#1a1630';
  const pts = [];
  const ox = o.ox || 0;
  const oz = o.oz || 0;
  const yBase = o.y || 0;
  const span = 1.35;
  const N = 46;
  for (let i = 0; i <= N; i++) {
    const az = cam.yaw - span + (i / N) * span * 2;
    const n1 = Math.sin(az * 3.1 + seed) * 0.5 + 0.5;
    const n2 = Math.sin(az * 7.7 + seed * 2.3) * 0.5 + 0.5;
    const n3 = Math.sin(az * 15.3 + seed * 4.1) * 0.5 + 0.5;
    const h = (o.base || 16) + (o.amp || 28) * (n1 * 0.62 + n2 * 0.28 + n3 * 0.1);
    const p = project(cam, ox + Math.sin(az) * R, yBase + h, oz + Math.cos(az) * R);
    if (p) pts.push(p);
  }
  if (pts.length < 2) return;
  const bottom = H + 40;
  g.beginPath();
  g.moveTo(pts[0].x, bottom);
  for (const p of pts) g.lineTo(p.x, p.y);
  g.lineTo(pts[pts.length - 1].x, bottom);
  g.closePath();
  g.fillStyle = cols;
  g.fill();
  if (o.rim) {
    g.beginPath();
    g.moveTo(pts[0].x, pts[0].y);
    for (const p of pts) g.lineTo(p.x, p.y);
    g.strokeStyle = o.rim;
    g.lineWidth = o.rimW || 2;
    g.stroke();
  }
}

// World-space point from a prop centre, local offset and yaw.
function local(cx, cz, rot, lx, lz) {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  return [cx + lx * c - lz * s, cz + lx * s + lz * c];
}

// Torii gate. opts: scale, rot (yaw), colors
function torii(g, cam, x, z, o = {}) {
  const s = o.scale || 1;
  const rot = o.rot || 0;
  const red = o.red || '#c93a2a';
  const dark = o.dark || '#2a1418';
  const top = o.top || '#3a1c20';
  // pillars
  for (const side of [-1, 1]) {
    const [px, pz] = local(x, z, rot, side * 2.2 * s, 0);
    cyl3(g, cam, px, 0, pz, 0.26 * s, 0.2 * s, 4.9 * s, { base: red, side: red, top: dark, edge: rgba('#000000', 0.35) });
    const [bx, bz] = local(x, z, rot, side * 2.2 * s, 0);
    cyl3(g, cam, bx, 0, bz, 0.36 * s, 0.34 * s, 0.5 * s, { base: dark, side: dark, top: dark }, { cap: false });
  }
  // lower beam (nuki)
  box3(g, cam, x, 3.55 * s, z, 5.6 * s, 0.26 * s, 0.3 * s, { base: red, top: red, front: red, side: mix(red, '#000', 0.2) }, { rot });
  // centre strut
  const [gx, gz] = local(x, z, rot, 0, 0);
  box3(g, cam, gx, 3.8 * s, gz, 0.34 * s, 0.7 * s, 0.24 * s, { base: dark, top: dark, front: dark }, { rot });
  // upper curved beam: three boxes stepping up at the ends
  box3(g, cam, x, 4.46 * s, z, 6.2 * s, 0.34 * s, 0.42 * s, { base: red, top: top, front: red, side: mix(red, '#000', 0.25) }, { rot });
  for (const side of [-1, 1]) {
    const [ex, ez] = local(x, z, rot, side * 3.25 * s, 0);
    box3(g, cam, ex, 4.74 * s, ez, 0.85 * s, 0.3 * s, 0.48 * s, { base: top, top: top, front: top, side: top }, { rot });
  }
  // roof cap
  box3(g, cam, x, 4.8 * s, z, 6.0 * s, 0.16 * s, 0.6 * s, { base: top, top: mix(top, '#fff', 0.12), front: top }, { rot });
  // shimenawa rope with paper shide
  if (o.rope !== false) {
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const f = i / 10;
      const lx = (f - 0.5) * 4.2 * s;
      const [rx, rz] = local(x, z, rot, lx, 0);
      pts.push([rx, (3.5 - 0.32 * Math.sin(f * Math.PI)) * s, rz]);
    }
    line3(g, cam, pts, o.ropeCol || '#e8d49a', 0.09 * s * 8, undefined);
    for (const lx of [-1.1, 0.2, 1.4]) {
      const [rx, rz] = local(x, z, rot, lx * s, 0);
      const p1 = project(cam, rx, 3.32 * s, rz);
      const p2 = project(cam, rx, 2.95 * s, rz);
      if (p1 && p2) {
        g.strokeStyle = '#f6f0e0';
        g.lineWidth = Math.max(2, 0.09 * s * p1.k);
        g.beginPath();
        g.moveTo(p1.x, p1.y);
        g.lineTo(p2.x, p2.y);
        g.stroke();
      }
    }
  }
}

// Stone lantern with a warm glow.
function stoneLantern(g, cam, x, z, o = {}) {
  const s = o.scale || 1;
  const col = o.color || '#7d8494';
  const gcol = o.glow || '#ffb050';
  cyl3(g, cam, x, 0, z, 0.42 * s, 0.34 * s, 0.26 * s, { base: col, side: col, top: mix(col, '#fff', 0.15) });
  cyl3(g, cam, x, 0.26 * s, z, 0.17 * s, 0.15 * s, 1.15 * s, { base: col, side: col });
  cyl3(g, cam, x, 1.41 * s, z, 0.42 * s, 0.44 * s, 0.16 * s, { base: col, side: col, top: mix(col, '#fff', 0.15) });
  box3(g, cam, x, 1.57 * s, z, 0.6 * s, 0.62 * s, 0.6 * s, { base: col, top: col, front: col, side: mix(col, '#000', 0.22) });
  // light window
  const pc = project(cam, x, 1.88 * s, z);
  if (pc) {
    glow(g, pc.x, pc.y, 1.7 * s * pc.k, gcol, 0.55);
    g.fillStyle = rgbs(gcol, 0.95);
    g.fillRect(pc.x - 0.17 * s * pc.k, pc.y - 0.18 * s * pc.k, 0.34 * s * pc.k, 0.36 * s * pc.k);
    g.fillStyle = 'rgba(60,20,0,0.55)';
    g.fillRect(pc.x - 0.02 * s * pc.k, pc.y - 0.18 * s * pc.k, 0.04 * s * pc.k, 0.36 * s * pc.k);
  }
  // roof cap
  crystal3(g, cam, x, 2.19 * s, z, 0.58 * s, 0.42 * s, { dark: mix(col, '#000', 0.3), light: mix(col, '#fff', 0.35), edge: 'rgba(0,0,0,0.35)' }, { sides: 4, rot: Math.PI / 4 });
  cyl3(g, cam, x, 2.58 * s, z, 0.09 * s, 0.02 * s, 0.22 * s, { base: col, side: col, top: mix(col, '#fff', 0.3) });
}
function rgbs(hex, a) {
  const { hexToRgb } = E;
  const c = hexToRgb(hex);
  return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
}

// Pine / fir tree: stacked cones.
function fir(g, cam, x, z, h, o = {}) {
  const base = o.base || '#123a2e';
  const lit = o.lit || mix(base, '#7fe0a0', 0.35);
  cyl3(g, cam, x, 0, z, h * 0.06, h * 0.04, h * 0.3, { base: o.trunk || '#3a2a1e', side: o.trunk || '#3a2a1e' });
  const tiers = o.tiers || 3;
  for (let i = 0; i < tiers; i++) {
    const f = i / tiers;
    const y = h * (0.18 + f * 0.62);
    const r = h * 0.3 * (1 - f * 0.58);
    const th = h * 0.42 * (1 - f * 0.25);
    crystal3(g, cam, x, y, z, r, th, { dark: mix(base, '#000', 0.35), light: lit, edge: rgba('#000000', 0.25) }, { sides: 7, rot: i * 0.4 });
  }
}

// Bamboo stalk: segmented cylinder + leaf sprays.
function bamboo(g, cam, x, z, h, o = {}) {
  const r = o.r || 0.11;
  const col = o.color || '#2e6b4a';
  const lit = o.lit || mix(col, '#c8ffb0', 0.35);
  const dark = o.dark || mix(col, '#000', 0.4);
  cyl3(g, cam, x, 0, z, r * 1.2, r * 0.8, h, { base: col, side: col, top: lit, edge: rgba('#000000', 0.3) }, { sides: 8 });
  // node rings
  const nodes = Math.max(3, Math.floor(h / 1.1));
  for (let i = 1; i < nodes; i++) {
    const y = (i / nodes) * h;
    const p = project(cam, x, y, z);
    if (!p) continue;
    g.save();
    g.strokeStyle = dark;
    g.lineWidth = Math.max(1, r * p.k * 0.55);
    g.beginPath();
    g.moveTo(p.x - r * 1.5 * p.k, p.y);
    g.lineTo(p.x + r * 1.5 * p.k, p.y);
    g.stroke();
    g.restore();
  }
  // leaves near the top
  const pTop = project(cam, x, h * 0.94, z);
  const pMid = project(cam, x, h * 0.8, z);
  if (pTop && o.leaves !== false) {
    const rr = rng(Math.floor(x * 37 + z * 91) + 3);
    for (const base of [pTop, pMid]) {
      for (let i = 0; i < 5; i++) {
        const a = -0.5 + rr() * 2.4 + (rr() < 0.5 ? Math.PI : 0);
        const L = (o.leaf || 0.9) * base.k * (0.6 + rr() * 0.6);
        const ex = base.x + Math.cos(a) * L;
        const ey = base.y + Math.sin(a) * L * 0.6 + L * 0.22;
        const mx = base.x + Math.cos(a) * L * 0.5;
        const my = base.y + Math.sin(a) * L * 0.5;
        g.save();
        g.fillStyle = i % 2 ? lit : col;
        g.globalAlpha *= 0.92;
        g.beginPath();
        g.moveTo(base.x, base.y);
        g.quadraticCurveTo(mx, my - L * 0.18, ex, ey);
        g.quadraticCurveTo(mx, my + L * 0.18, base.x, base.y);
        g.fill();
        g.restore();
      }
    }
  }
}

// Cherry tree: dark trunk + layered blossom clusters.
function cherryTree(g, cam, x, z, h, o = {}) {
  const trunk = o.trunk || '#2a1a22';
  const pal = o.palette || ['#ff9ec4', '#ffc2dc', '#ffd9e8', '#f26a9e'];
  cyl3(g, cam, x, 0, z, h * 0.07, h * 0.04, h * 0.55, { base: trunk, side: trunk, top: mix(trunk, pal[0], 0.3) }, { sides: 8 });
  const rr = rng(Math.floor(x * 53 + z * 17) + 11);
  const blobs = 16;
  const clusters = [];
  for (let i = 0; i < blobs; i++) {
    const a = rr() * 6.28;
    const d = Math.sqrt(rr());
    const cx = x + Math.cos(a) * d * h * 0.5;
    const cz = z + Math.sin(a) * d * h * 0.32;
    const cy = h * (0.56 + rr() * 0.38) - d * 0.06 * h;
    clusters.push([cx, cy, cz, h * (0.1 + rr() * 0.1)]);
  }
  // branches
  for (let i = 0; i < 4; i++) {
    const [bx, , bz, br] = clusters[i];
    const p1 = project(cam, x, h * 0.45, z);
    const p2 = project(cam, bx, clusters[i][1] - br * 0.2, bz);
    if (p1 && p2) {
      g.strokeStyle = trunk;
      g.lineWidth = Math.max(2, h * 0.02 * p1.k);
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(p1.x, p1.y);
      g.lineTo(p2.x, p2.y);
      g.stroke();
    }
  }
  clusters.sort((a, b) => b[2] - a[2]);
  for (const [cx, cy, cz, r] of clusters) {
    const p = project(cam, cx, cy, cz);
    if (!p) continue;
    const R = r * p.k;
    glow(g, p.x, p.y, R * 1.5, pal[3], 0.22);
    const c = pal[Math.floor(rr() * pal.length)];
    g.save();
    g.fillStyle = c;
    g.globalAlpha *= 0.95;
    for (let k = 0; k < 5; k++) {
      const a = rr() * 6.28;
      const d = rr() * R * 0.5;
      g.beginPath();
      g.arc(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d * 0.7, R * (0.45 + rr() * 0.25), 0, 6.3);
      g.fill();
    }
    g.restore();
  }
}

// Sunflower: 3D stem plus a camera-facing head.
function sunflower(g, cam, x, z, h, o = {}) {
  const stem = o.stem || '#3a7a2a';
  const petal = o.petal || '#ffd23a';
  const center = o.center || '#6b3a16';
  cyl3(g, cam, x, 0, z, 0.05, 0.035, h, { base: stem, side: stem, top: stem }, { sides: 6, shine: false });
  // leaves
  const lp = project(cam, x, h * 0.45, z);
  if (lp) {
    const k = lp.k;
    g.save();
    for (const side of [-1, 1]) {
      g.fillStyle = o.leaf || '#4b9a32';
      g.beginPath();
      g.moveTo(lp.x, lp.y);
      g.quadraticCurveTo(lp.x + side * 0.55 * k, lp.y - 0.35 * k, lp.x + side * 0.95 * k, lp.y - 0.05 * k);
      g.quadraticCurveTo(lp.x + side * 0.5 * k, lp.y + 0.15 * k, lp.x, lp.y);
      g.fill();
    }
    g.restore();
  }
  const ph = project(cam, x, h, z);
  if (!ph) return;
  const R = o.r || 0.42;
  const Rpx = R * ph.k;
  const rot = o.rot === undefined ? hash(x * 7 + z) * 6 : o.rot;
  g.save();
  g.translate(ph.x, ph.y);
  g.rotate(rot);
  // petals
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    g.save();
    g.rotate(a);
    g.fillStyle = i % 2 ? petal : mix(petal, '#ff8a1a', 0.28);
    g.beginPath();
    g.ellipse(Rpx * 1.15, 0, Rpx * 0.55, Rpx * 0.23, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  g.fillStyle = center;
  g.beginPath();
  g.arc(0, 0, Rpx * 0.62, 0, 6.3);
  g.fill();
  g.strokeStyle = rgba('#ffdf7a', 0.55);
  g.lineWidth = Math.max(1, Rpx * 0.04);
  g.beginPath();
  g.arc(0, 0, Rpx * 0.4, 0, 6.3);
  g.stroke();
  g.fillStyle = rgba('#2a1408', 0.5);
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4;
    const d = Rpx * 0.5 * Math.sqrt(i / 14);
    g.beginPath();
    g.arc(Math.cos(a) * d, Math.sin(a) * d, Rpx * 0.03, 0, 6.3);
    g.fill();
  }
  g.restore();
}

// Marble/stone column.
function pillar(g, cam, x, z, o = {}) {
  const s = o.scale || 1;
  const col = o.color || '#5a4a7a';
  const hi = o.hi || mix(col, '#fff', 0.3);
  const dark = o.dark || mix(col, '#000', 0.35);
  box3(g, cam, x, 0, z, 1.1 * s, 0.35 * s, 1.1 * s, { base: dark, top: hi, front: col, side: dark });
  cyl3(g, cam, x, 0.35 * s, z, 0.44 * s, 0.38 * s, (o.h || 7) * s, { base: col, side: col, top: hi, edge: rgba('#000000', 0.28) });
  box3(g, cam, x, (o.h || 7) * s + 0.35 * s, z, 1.05 * s, 0.3 * s, 1.05 * s, { base: col, top: hi, front: hi, side: col });
  box3(g, cam, x, (o.h || 7) * s + 0.65 * s, z, 1.35 * s, 0.24 * s, 1.35 * s, { base: col, top: hi, front: col, side: dark });
}

// Bookshelf: frame + rows of book spines.
function bookshelf(g, cam, cx, cz, w, h, rot, o = {}) {
  const d = o.d || 0.7;
  const wood = o.wood || '#3a2430';
  const woodHi = o.woodHi || '#5a3a44';
  box3(g, cam, cx, 0, cz, w, h, d, { base: wood, top: woodHi, front: wood, side: mix(wood, '#000', 0.25) }, { rot });
  const rows = o.rows || 5;
  const cols = ['#c04a5a', '#4a8ac0', '#d8a040', '#6ab06a', '#9a6ad0', '#e0d0b0', '#40a0a0', '#d06a9a'];
  const rr = rng(Math.floor(cx * 13 + cz * 7) + 5);
  const front = -d / 2 - 0.02;
  for (let r0 = 0; r0 < rows; r0++) {
    const y0 = (r0 / rows) * h + 0.12;
    const y1 = ((r0 + 1) / rows) * h - 0.08;
    // shelf board
    const [bx, bz] = local(cx, cz, rot, 0, front);
    box3(g, cam, bx, ((r0 + 1) / rows) * h - 0.1, bz, w * 0.96, 0.08, 0.12, { base: woodHi, top: woodHi, front: woodHi }, { rot });
    let lx = -w / 2 + 0.12;
    while (lx < w / 2 - 0.16) {
      const bw = 0.06 + rr() * 0.09;
      const bh = (y1 - y0) * (0.6 + rr() * 0.38);
      const col = cols[Math.floor(rr() * cols.length)];
      const tilt = rr() < 0.08 ? (rr() - 0.5) * 0.3 : 0;
      const p1 = local(cx, cz, rot, lx, front);
      const p2 = local(cx, cz, rot, lx + bw, front);
      poly3(g, cam, [[p1[0], y0, p1[1]], [p2[0], y0, p2[1]], [p2[0], y0 + bh - tilt, p2[1]], [p1[0], y0 + bh + tilt, p1[1]]], col, rgba('#000000', 0.3), 1);
      const p3 = local(cx, cz, rot, lx + bw * 0.5, front);
      poly3(g, cam, [[p1[0], y0 + bh * 0.72, p1[1]], [p2[0], y0 + bh * 0.72, p2[1]], [p2[0], y0 + bh * 0.78, p2[1]], [p1[0], y0 + bh * 0.78, p1[1]]], rgba('#ffe9a8', 0.8));
      lx += bw + 0.012;
    }
  }
}

// Floating island: rock underside, grass top, small prop.
function floatingIsland(g, cam, x, y, z, r, o = {}) {
  const col = o.rock || '#3b2f4f';
  const top = o.top || '#3fa06a';
  const sides = 10;
  const topPts = [];
  const tip = project(cam, x, y - r * 1.15, z);
  if (!tip) return;
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const p = project(cam, x + Math.cos(a) * r, y, z + Math.sin(a) * r * 0.75);
    if (p) topPts.push(p);
  }
  if (topPts.length < 3) return;
  // rock body: faceted triangles to tip
  for (let i = 0; i < sides; i++) {
    const a = topPts[i];
    const b = topPts[(i + 1) % sides];
    const shade = 0.35 + 0.4 * hash(i * 5.3 + x + z);
    poly(g, [a, b, tip], mix(mix(col, '#000', 0.4), mix(col, o.rim || '#b07dff', 0.6), shade), rgba('#000000', 0.28), 1);
  }
  // grass top
  const gr = g.createLinearGradient(0, tip.y - r, 0, tip.y);
  poly(g, topPts, top, rgba('#ffffff', 0.18), 1.5);
  poly(g, topPts, null, rgba('#ffffff', 0.2), 1.5);
  // top glow rim
  const c = project(cam, x, y, z);
  if (c && o.glow) glow(g, c.x, c.y, r * 3 * c.k, o.glow, 0.25);
  return { x: tip.x, y: tip.y, k: tip.k };
}

// Bat silhouette.
function bat(g, x, y, s, phase, col = '#1a0610', alpha = 1) {
  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y);
  g.scale(s, s);
  const flap = Math.sin(phase) * 0.5;
  g.fillStyle = col;
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(-10, -9 - flap * 8, -22, -4 - flap * 6);
  g.lineTo(-16, 1);
  g.lineTo(-11, -2);
  g.lineTo(-6, 2);
  g.quadraticCurveTo(-3, -1, 0, 2);
  g.quadraticCurveTo(3, -1, 6, 2);
  g.lineTo(11, -2);
  g.lineTo(16, 1);
  g.lineTo(22, -4 - flap * 6);
  g.quadraticCurveTo(10, -9 - flap * 8, 0, 0);
  g.fill();
  g.restore();
}

module.exports = { skyGradient, stars, moon, cloud, ridge, local, torii, stoneLantern, fir, bamboo, cherryTree, sunflower, pillar, bookshelf, floatingIsland, bat, rgbs };
