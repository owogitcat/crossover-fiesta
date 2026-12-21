// Character showcase segment: 3D vector environment, 2D sprite duel, name card, lore line and comic gag card.
const E = require('./engine.cjs');
const X = require('./fx.cjs');
const { W, H, FPS, clamp, lerp, sat, smooth, easeOut, easeInOut, backOut, prog, rng, rgba, mix, makeCam, prepCam, project, spriteWorld, sprite, txt, wrapLines, glow, star, burst, ring, ellipse, poly, rect, roundRect, flash, F, CHAR_IDS } = E;

// Interpolate a camera from cfg.shots at time t.
function camAt(cfg, t) {
  const shots = cfg.shots || [];
  let s = null;
  for (const sh of shots) if (t >= sh.t0 && t < sh.t1) s = sh;
  if (!s) s = shots[shots.length - 1];
  if (!s) return makeCam(0, 2.3, -7.5, 0, 0.02, 50);
  const f = easeInOut(sat((t - s.t0) / Math.max(0.001, s.t1 - s.t0)));
  const a = s.a;
  const b = s.b || s.a;
  const v = a.map((x, i) => lerp(x, b[i], f));
  return makeCam(v[0], v[1], v[2], v[3], v[4], v[5] || 52);
}

function actorPosAt(a, t) {
  let x = a.x;
  let y = 0;
  let z = a.z;
  let rot = 0;
  for (const m of a.moves || []) {
    if (t >= m.t1) {
      x = m.x1;
      y = m.y1 || 0;
      if (m.z1 !== undefined) z = m.z1;
    } else if (t >= m.t0) {
      const f = m.ease === 'out' ? easeOut((t - m.t0) / (m.t1 - m.t0)) : easeInOut((t - m.t0) / (m.t1 - m.t0));
      x = lerp(m.x0 !== undefined ? m.x0 : x, m.x1, f);
      y = lerp(m.y0 !== undefined ? m.y0 : y, m.y1 || 0, f);
      z = lerp(m.z0 !== undefined ? m.z0 : z, m.z1 !== undefined ? m.z1 : z, f);
      if (m.arc) y += Math.sin(f * Math.PI) * m.arc;
    }
  }
  return { x, y, z, rot };
}

function actorAnimAt(a, t) {
  let cur = null;
  for (const an of a.anims || []) if (t >= an.t0) cur = an;
  if (!cur) cur = (a.anims || [])[0] || { t0: 0, anim: 'idle' };
  return cur;
}

function drawActors(g, cam, cfg, t) {
  const list = [];
  for (const a of cfg.actors || []) {
    if (t < (a.from || 0) || t >= (a.until || 1e9)) continue;
    const pos = actorPosAt(a, t);
    const an = actorAnimAt(a, t);
    const p = project(cam, pos.x, pos.y, pos.z);
    if (!p) continue;
    list.push({ a, pos, an, p });
  }
  list.sort((u, v) => v.pos.z - u.pos.z);
  for (const { a, pos, an, p } of list) {
    spriteWorld(g, cam, a.id, an.anim, t - an.t0, {
      x: pos.x,
      y: pos.y,
      z: pos.z,
      hworld: (a.h || 3.0) * 1.12,
      flip: an.flip === undefined ? a.flip : an.flip,
      rate: an.rate || 1,
      loop: an.loop,
      alpha: an.alpha === undefined ? a.alpha : an.alpha,
      frame: an.frame,
      shadow: a.shadow,
    });
  }
}

function resolvePoint(cam, cfg, at, t, dy = 1.45) {
  if (Array.isArray(at)) return project(cam, at[0], at[1], at[2]);
  if (at === 'C') {
    const l = cfg.actors && cfg.actors[0];
    const r = cfg.actors && cfg.actors[1];
    const pl = l ? actorPosAt(l, t) : { x: -1, z: 0 };
    const pr = r ? actorPosAt(r, t) : { x: 1, z: 0 };
    return project(cam, (pl.x + pr.x) / 2, ((pl.y || 0) + (pr.y || 0)) / 2 + dy, (pl.z + pr.z) / 2);
  }
  const a = (cfg.actors || []).find((x) => x.key === at) || (cfg.actors || [])[0];
  if (!a) return null;
  const p = actorPosAt(a, t);
  return project(cam, p.x, (p.y || 0) + dy, p.z);
}

function drawFx(g, cam, cfg, t) {
  let flashA = 0;
  for (const e of cfg.fx || []) {
    const age = t - e.t;
    if (e.kind === 'hit') {
      const dur = e.dur || 0.55;
      if (age < 0 || age > dur) continue;
      const p = resolvePoint(cam, cfg, e.at, t);
      if (p) X.fxHit(g, p.x, p.y, age, dur, e.color || cfg.accent, e.size || 1);
      if (age < 0.09) flashA = Math.max(flashA, 0.55 * (1 - age / 0.09));
    } else if (e.kind === 'burst') {
      const dur = e.dur || 0.8;
      if (age < 0 || age > dur) continue;
      const p = resolvePoint(cam, cfg, e.at || 'C', t);
      if (p) X.fxBurst(g, p.x, p.y, age, dur, e.color || cfg.accent, e.size || 1);
      if (age < 0.11) flashA = Math.max(flashA, 0.8 * (1 - age / 0.11));
    } else if (e.kind === 'shot') {
      if (age < 0 || age > (e.dur || 0.4)) continue;
      const p1 = resolvePoint(cam, cfg, e.from, t);
      const p2 = resolvePoint(cam, cfg, e.to, t);
      if (p1 && p2) X.fxShot(g, p1.x, p1.y, p2.x, p2.y, age / (e.dur || 0.4), e.color || cfg.accent, e.shape || 'orb', t);
    } else if (e.kind === 'beam') {
      if (t < e.t0 || t > e.t1) continue;
      const p1 = resolvePoint(cam, cfg, e.from, t);
      const p2 = resolvePoint(cam, cfg, e.to, t);
      if (p1 && p2) {
        const f = Math.min(1, (t - e.t0) / 0.16);
        X.fxBeam(g, p1.x, p1.y, p2.x, p2.y, f, e.color || cfg.accent, e.w || 46, t);
      }
    } else if (e.kind === 'slash') {
      const dur = e.dur || 0.42;
      if (age < 0 || age > dur) continue;
      const p1 = resolvePoint(cam, cfg, e.from || 'L', t);
      const p2 = resolvePoint(cam, cfg, e.to || 'R', t);
      if (p1 && p2) X.fxSlash(g, p1.x + (e.ox || 0), p1.y + (e.oy || 0), p2.x, p2.y, age, dur, e.color || cfg.accent, e.size || 1);
    } else if (e.kind === 'ring') {
      const f = (t - (e.t0 || e.t || 0)) / (e.dur || 1);
      if (f < 0 || f > 1) continue;
      const p = resolvePoint(cam, cfg, e.at || 'C', t, e.dy === undefined ? 0.05 : e.dy);
      if (p) X.fxMagic(g, p.x, p.y, (e.r || 480) * (0.5 + 0.5 * easeOut(f)), (e.rot || 0) + t * 0.8, e.color || cfg.accent, Math.min(1, f * 5) * (1 - Math.max(0, f - 0.7) / 0.3), e.squash === undefined ? 0.38 : e.squash);
    } else if (e.kind === 'magic') {
      const age2 = t - e.t;
      if (age2 < 0 || age2 > (e.dur || 1)) continue;
      const p = resolvePoint(cam, cfg, e.at || 'C', t, e.dy === undefined ? 1.5 : e.dy);
      if (p) X.fxMagic(g, p.x, p.y, e.r || 200, t * 1.5, e.color || cfg.accent, Math.min(1, age2 * 6) * (1 - Math.max(0, age2 - (e.dur || 1) * 0.7) / ((e.dur || 1) * 0.3)), e.squash === undefined ? 1 : e.squash);
    } else if (e.kind === 'lightning') {
      const dur = e.dur || 0.3;
      if (age < 0 || age > dur) continue;
      const p1 = resolvePoint(cam, cfg, e.from || 'L', t);
      const p2 = resolvePoint(cam, cfg, e.to || 'R', t);
      if (p1 && p2) X.fxLightning(g, p1.x, p1.y, p2.x, p2.y, e.color || cfg.accent, t, e.seed || 3, e.w || 9);
      if (age < 0.1) flashA = Math.max(flashA, 0.45 * (1 - age / 0.1));
    } else if (e.kind === 'fire') {
      if (t < e.t0 || t > e.t1) continue;
      const p = resolvePoint(cam, cfg, e.at || 'R', t, e.dy === undefined ? 1.0 : e.dy);
      if (p) {
        const k = p.k || 100;
        const sz = (e.size || 1) * k * 0.9;
        X.flame(g, p.x, p.y + sz * 0.5, sz * 0.9, sz * 1.1, e.color || '#ff7a2f', t, e.seed || 1);
        X.flame(g, p.x - sz * 0.4, p.y + sz * 0.6, sz * 0.6, sz * 0.7, e.color || '#ff7a2f', t * 1.2, 2 + (e.seed || 1));
        X.flame(g, p.x + sz * 0.45, p.y + sz * 0.55, sz * 0.65, sz * 0.8, e.color || '#ff7a2f', t * 1.1, 4 + (e.seed || 1));
      }
    } else if (e.kind === 'word') {
      const dur = e.dur || 0.75;
      if (age < 0 || age > dur) continue;
      const p = resolvePoint(cam, cfg, e.at || 'R', t, e.dy === undefined ? 1.85 : e.dy);
      if (p) X.fxWord(g, p.x + (e.ox || 0), p.y - 40 + (e.oy || 0), age, dur, e.text || 'BAM!', e.color || '#ffe066', e.size || 130, e.angle === undefined ? -0.12 : e.angle);
    } else if (e.kind === 'speed') {
      if (age < 0 || age > (e.dur || 0.5)) continue;
      const f = age / (e.dur || 0.5);
      X.fxSpeed(g, e.x === undefined ? W / 2 : e.x, e.y === undefined ? H * 0.45 : e.y, t, e.color || '#ffffff', (1 - f) * (e.alpha || 0.5), e.inner || 340);
    } else if (e.kind === 'flower') {
      // biting flower gag or petal blob burst near a point
      if (age < 0 || age > (e.dur || 0.6)) continue;
      const p = resolvePoint(cam, cfg, e.at || 'C', t, e.dy === undefined ? 1.2 : e.dy);
      if (!p) continue;
      const f = age / (e.dur || 0.6);
      const n = 10;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.28 + t;
        const rr = (40 + 140 * easeOut(f)) * (0.6 + 0.4 * Math.sin(i * 4));
        const col = e.colors ? e.colors[i % e.colors.length] : ['#ff8fc2', '#ffe066', '#9dffbf'][i % 3];
        glow(g, p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr, 46, col, (1 - f) * 0.7);
        ellipse(g, p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr, 16 * (1 - f * 0.4), 12 * (1 - f * 0.4), col);
      }
    }
  }
  return flashA;
}

// --- name card + lore
function drawNameCard(g, meta, cfg, t, num) {
  const inP = prog(t, 0.18, 0.55);
  const outP = prog(t, cfg.cardOut || 2.5, (cfg.cardOut || 2.5) + 0.32);
  if (inP <= 0 || outP >= 1) return;
  const slide = (1 - easeOut(inP)) * -80 + outP * 110;
  const alpha = Math.min(sat(inP * 3), 1 - outP);
  const x = 112 + slide;
  const baseY = 812;
  g.save();
  g.globalAlpha = alpha;
  // soft dark gradient backing on the left
  const bg = g.createLinearGradient(0, 560, 1100, 760);
  bg.addColorStop(0, 'rgba(4,6,16,0.82)');
  bg.addColorStop(0.6, 'rgba(4,6,16,0.45)');
  bg.addColorStop(1, 'rgba(4,6,16,0)');
  g.fillStyle = bg;
  g.fillRect(0, 600, 1200, 420);
  // accent bar
  g.fillStyle = cfg.accent;
  g.fillRect(x, baseY - 190, 10, 200);
  // number + tag
  txt(g, `FILE ${String(num).padStart(2, '0')} / 12`, x + 30, baseY - 158, { family: F.UI, size: 34, fill: cfg.accent, spacing: 5 });
  // big name
  const nameSize = meta.name.length > 9 ? 150 : 186;
  // offset shadow
  txt(g, meta.name, x + 32, baseY - 4, { family: F.DISPLAY, size: nameSize, fill: 'rgba(0,0,0,0.55)', spacing: 4 });
  txt(g, meta.name, x + 26, baseY - 10, { family: F.DISPLAY, size: nameSize, fill: '#ffffff', spacing: 4 });
  // tag line
  const nameW = Math.min(1000, E.measure(meta.name, { family: F.DISPLAY, size: nameSize, spacing: 4 }) + 26);
  txt(g, meta.tag, x + 30, baseY + 42, { family: F.UI, size: 40, fill: '#ffffff', spacing: 6 });
  const tw = E.measure(meta.tag, { family: F.UI, size: 40, spacing: 6 });
  g.fillStyle = cfg.accent;
  g.fillRect(x + 30 + tw + 22, baseY + 31, 120, 4);
  // lore typewriter
  const loreStart = 0.7;
  if (t > loreStart && cfg.lore) {
    const lines = wrapLines(g, cfg.lore, 830, { family: F.UI, size: 36 });
    const chars = Math.floor((t - loreStart) * 68);
    let used = 0;
    lines.slice(0, 2).forEach((ln, i) => {
      const show = Math.max(0, Math.min(ln.length, chars - used));
      used += ln.length + 1;
      if (show > 0) {
        txt(g, ln.slice(0, show), x + 32, baseY + 96 + i * 46, { family: F.UI, weight: 'semibold', size: 36, fill: 'rgba(240,244,255,0.94)' });
      }
    });
  }
  g.restore();
}

// --- comic gag card
function drawComic(g, cfg, meta, t) {
  const h = cfg.humor;
  const th = t - h.t0;
  const T = cfg.total - h.t0;
  const col = h.color || cfg.accent;
  const colB = h.color2 || mix(col, '#20103a', 0.65);
  // sunburst rays
  g.fillStyle = col;
  g.fillRect(0, 0, W, H);
  const cx = W * 0.5;
  const cy = H * 0.5;
  g.save();
  g.translate(cx, cy);
  g.rotate(th * 0.18);
  const n = 22;
  for (let i = 0; i < n; i++) {
    if (i % 2) continue;
    const a0 = (i / n) * Math.PI * 2;
    const a1 = ((i + 1) / n) * Math.PI * 2;
    g.fillStyle = colB;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(Math.cos(a0) * 1600, Math.sin(a0) * 1600);
    g.lineTo(Math.cos(a1) * 1600, Math.sin(a1) * 1600);
    g.closePath();
    g.fill();
  }
  g.restore();
  // halftone dots in the corners
  g.save();
  g.fillStyle = 'rgba(255,255,255,0.16)';
  for (let y = 0; y < H; y += 34) {
    for (let x = 0; x < W; x += 34) {
      const d = Math.hypot(x - cx, y - cy) / (W * 0.62);
      if (d > 0.78) {
        const rr = (d - 0.78) * 34 * 2.2;
        g.beginPath();
        g.arc(x, y, Math.max(0, rr), 0, 6.3);
        g.fill();
      }
    }
  }
  g.restore();
  // big white burst behind the character
  const side = h.side === 'left' ? -1 : 1;
  const chx = side > 0 ? 1380 : 540;
  const chy = H - 70;
  const pop = backOut(sat(th / 0.32 + 0.25));
  g.save();
  g.translate(chx, chy);
  g.scale(pop, pop);
  g.translate(-chx, -chy);
  burst(g, chx, chy - 360, 420, 16, th * 0.2, '#ffffff', 0.95);
  burst(g, chx, chy - 360, 360, 16, th * 0.2 + 0.2, mix(col, '#ffffff', 0.55), 1);
  ellipse(g, chx, chy - 6, 240, 44, 'rgba(20,10,40,0.35)');
  sprite(g, h.char || cfg.id, h.anim || 'win', th, { x: chx, y: chy, hpx: h.hpx || 880, flip: side < 0, loop: h.loop !== false });
  g.restore();
  // speech bubble on the free side
  const bubX = side > 0 ? 80 : 1000;
  const bubW = 840;
  const switched = !!(h.quote2 && th > (h.switchAt || 0.6));
  const quote = switched ? h.quote2 : h.quote;
  const fsize = h.font || 76;
  const lines = wrapLines(g, quote, bubW - 120, { family: F.COMIC, size: fsize });
  const bubH = 110 + lines.length * fsize * 0.95;
  const bubY = 150 - 20;
  const bp = backOut(sat((th - 0.18) / 0.26));
  if (bp > 0) {
    g.save();
    if (switched) g.translate(Math.sin(th * 60) * 6, 0);
    g.translate(bubX + bubW / 2, bubY + bubH / 2);
    g.scale(bp, bp);
    g.translate(-(bubX + bubW / 2), -(bubY + bubH / 2));
    // tail
    const tx = side > 0 ? bubX + bubW - 120 : bubX + 120;
    const dir = side > 0 ? 1 : -1;
    poly(g, [{ x: tx - 44 * dir, y: bubY + bubH - 8 }, { x: tx + 70 * dir, y: bubY + bubH - 8 }, { x: tx + 150 * dir, y: bubY + bubH + 130 }], '#ffffff', '#1a1030', 9);
    roundRect(g, bubX, bubY, bubW, bubH, 38, '#ffffff', '#1a1030', 10);
    // cover tail seam
    g.fillStyle = '#ffffff';
    g.fillRect(tx - 30 * dir, bubY + bubH - 12, 60, 24);
    // quote
    lines.forEach((ln, i) => {
      txt(g, ln, bubX + 60, bubY + 46 + (i + 0.72) * fsize * 0.95, { family: F.COMIC, size: fsize, fill: switched ? '#a0102a' : '#1a1030', spacing: 1 });
    });
    // speaker strip
    txt(g, meta.name, bubX + 62, bubY + bubH - 6, { family: F.UI, size: 30, fill: '#ffffff', stroke: '#1a1030', lw: 6, spacing: 5 });
    g.restore();
  }
  // gag drawing in the remaining corner
  drawGag(g, h, th, cfg, meta);
  // comic corner label
  g.save();
  g.translate(h.side === 'left' ? 330 : W - 310, 160);
  g.rotate(h.side === 'left' ? -0.06 : 0.08);
  roundRect(g, -230, -52, 460, 104, 16, '#1a1030', '#ffffff', 6);
  txt(g, (switched && h.label2) || h.label || 'MEANWHILE...', 0, 18, { family: F.UI, size: 46, fill: '#ffe066', align: 'center', spacing: 4 });
  g.restore();
}

function drawGag(g, h, th, cfg, meta) {
  const gx = h.gagX !== undefined ? h.gagX : (h.side === 'left' ? 1180 : 250);
  const gy = h.gagY !== undefined ? h.gagY : 720;
  const pop = backOut(sat((th - 0.3) / 0.3));
  if (pop <= 0) return;
  g.save();
  g.translate(gx, gy);
  g.scale(pop, pop);
  const kind = h.gag || '';
  if (kind === 'coin') {
    // offering box + falling coin
    roundRect(g, -130, 0, 260, 150, 10, '#7a4a2a', '#2a1408', 8);
    for (let i = 0; i < 5; i++) rect(g, -110 + i * 46, 12, 14, 136, '#3a1c0c');
    roundRect(g, -70, -46, 140, 52, 8, '#f2e2b8', '#2a1408', 6);
    txt(g, 'OFFER', 0, -8, { family: F.UI, size: 34, fill: '#7a2416', align: 'center' });
    const f = ((th * 1.4) % 1);
    const cy2 = -300 + f * 250;
    ellipse(g, 0, cy2, 38, 38, '#ffd25e', '#8a5a10', 8);
    txt(g, '¥', 0, cy2 + 15, { family: F.UI, size: 48, fill: '#8a5a10', align: 'center' });
    for (let i = 0; i < 3; i++) star(g, -90 + i * 90, cy2 - 30 - i * 14, 16, th * 4 + i, '#fff6c8', 1, 4, 0.3);
  } else if (kind === 'star') {
    // little missed star + sweat drop
    const f = ((th * 0.9) % 1);
    star(g, -160 + f * 420, 80 - Math.sin(f * Math.PI) * 120 - f * 120, 46, th * 6, '#ffe066', 1);
    glow(g, -160 + f * 420, 80 - Math.sin(f * Math.PI) * 120 - f * 120, 90, '#ffe066', 0.6);
    txt(g, 'miss', -30, 120, { family: F.UI, size: 44, fill: '#ffffff', stroke: '#1a1030', lw: 8, align: 'center' });
    ellipse(g, 110, -50, 26, 40, '#8ad8ff', '#1a1030', 6);
  } else if (kind === 'stamp') {
    // book filing card with a red FILED stamp
    roundRect(g, -150, -110, 300, 240, 12, '#f2e6c8', '#2a1408', 8);
    txt(g, 'TITLE', -120, -60, { family: F.UI, size: 30, fill: '#8a6a4a' });
    rect(g, -120, -44, 240, 6, '#8a6a4a');
    txt(g, 'MISTAKES', -120, 6, { family: F.UI, size: 40, fill: '#3a2410' });
    rect(g, -120, 26, 210, 6, '#8a6a4a');
    txt(g, 'BY: GUEST', -120, 74, { family: F.UI, size: 34, fill: '#3a2410' });
    const sp = backOut(sat((th - 0.65) / 0.22));
    if (sp > 0) {
      g.save();
      g.translate(40, 30);
      g.rotate(-0.22);
      g.scale(sp * 1.2, sp * 1.2);
      roundRect(g, -130, -50, 260, 84, 10, null, '#d02a2a', 10);
      txt(g, 'FILED: DEFEAT', 0, 18, { family: F.BEBAS || F.DISPLAY, size: 46, fill: '#d02a2a', align: 'center', spacing: 2 });
      g.restore();
    }
  } else if (kind === 'nine') {
    const b = 1 + 0.08 * Math.sin(th * 10);
    g.scale(b, b);
    glow(g, 0, -20, 220, '#8ad8ff', 0.5);
    ellipse(g, 0, -20, 130, 130, '#e8fbff', '#1a1030', 10);
    txt(g, '9', 0, 50, { family: F.DISPLAY, size: 230, fill: '#1a4ac0', align: 'center' });
    burst(g, 0, -20, 190, 10, th, '#ffe066', 0.75);
  } else if (kind === 'doll') {
    // a small doll waving
    const wave = Math.sin(th * 9) * 0.4;
    ellipse(g, 0, -40, 62, 62, '#ffe6d8', '#1a1030', 8);
    poly(g, [{ x: 0, y: 10 }, { x: 110, y: 190 }, { x: -110, y: 190 }], '#6ab8ff', '#1a1030', 8);
    g.save();
    g.translate(-70, 60);
    g.rotate(-0.7 + wave);
    rect(g, -16, 0, 32, 90, '#6ab8ff');
    g.restore();
    g.fillStyle = '#ffd25e';
    ellipse(g, -20, -58, 13, 17, '#1a1030');
    ellipse(g, 20, -58, 13, 17, '#1a1030');
    txt(g, '♪', 130, -40, { family: F.COMIC, size: 90, fill: '#ffffff', stroke: '#1a1030', lw: 8 });
  } else if (kind === 'zzz') {
    for (let i = 0; i < 4; i++) {
      const f = ((th * 0.55 + i * 0.25) % 1);
      txt(g, 'Z', 40 + i * 26 + f * 40, 40 - f * 220, { family: F.COMIC, size: 70 + i * 22, fill: '#ffffff', stroke: '#1a1030', lw: 8, alpha: 1 - f * 0.35, align: 'center' });
    }
  } else if (kind === 'chomp') {
    // flower with teeth chomping
    const bite = 0.5 + 0.5 * Math.sin(th * 12);
    g.save();
    g.translate(0, 20);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * 6.28;
      ellipse(g, Math.cos(a) * 120, Math.sin(a) * 120, 52, 34, i % 2 ? '#ff8fc2' : '#ffd0e4', '#1a1030', 5);
    }
    ellipse(g, 0, 0, 82, 82, '#ffe066', '#1a1030', 8);
    // sleeping chibi circle? teeth
    g.save();
    g.rotate(0.1);
    g.fillStyle = '#1a1030';
    g.beginPath();
    g.ellipse(0, 0, 62, 26 + bite * 26, 0, 0, 6.3);
    g.fill();
    g.fillStyle = '#ffffff';
    for (let i = -2; i <= 2; i++) {
      poly(g, [{ x: i * 22 - 9, y: -22 - bite * 22 }, { x: i * 22 + 9, y: -22 - bite * 22 }, { x: i * 22, y: -8 - bite * 22 }], '#ffffff');
    }
    g.restore();
    txt(g, 'CHOMP!', 0, -180, { family: F.COMIC, size: 80, fill: '#ffe066', stroke: '#1a1030', lw: 10, align: 'center' });
    g.restore();
  } else if (kind === 'tea') {
    // steaming cup
    glow(g, 0, 0, 200, '#ffd0e0', 0.5);
    ellipse(g, 0, 90, 150, 26, '#ffffff', '#1a1030', 8);
    roundRect(g, -90, -40, 180, 120, 26, '#fff4f8', '#1a1030', 8);
    ellipse(g, 0, -40, 90, 24, '#c8742a', '#1a1030', 8);
    g.strokeStyle = '#1a1030';
    g.lineWidth = 10;
    g.beginPath();
    g.arc(100, 10, 40, -1.2, 1.2);
    g.stroke();
    for (let i = 0; i < 3; i++) {
      const f = ((th * 0.6 + i * 0.33) % 1);
      g.strokeStyle = `rgba(255,255,255,${0.8 - f * 0.6})`;
      g.lineWidth = 9;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(-40 + i * 40, -70 - f * 90);
      g.quadraticCurveTo(-20 + i * 40 + Math.sin(th * 4 + i) * 22, -110 - f * 90, -40 + i * 40, -140 - f * 90);
      g.stroke();
    }
  } else if (kind === 'sake') {
    // jug + hiccup bubble
    ellipse(g, 0, 40, 110, 120, '#c8a060', '#1a1030', 8);
    rect(g, -28, -110, 56, 54, '#a87a40', '#1a1030', 8);
    ellipse(g, 0, -110, 34, 14, '#6a4020', '#1a1030', 6);
    txt(g, '酒', 0, 74, { family: F.SERIF, size: 86, fill: '#7a2416', align: 'center' });
    const f = ((th * 0.9) % 1);
    roundRect(g, 110 + f * 40, -130 - f * 60, 90, 64, 30, '#ffffff', '#1a1030', 6);
    txt(g, 'HIC!', 155 + f * 40, -86 - f * 60, { family: F.COMIC, size: 40, fill: '#1a1030', align: 'center' });
  } else if (kind === 'eyes') {
    // two glowing red eyes in the dark
    const b = 1 + 0.06 * Math.sin(th * 12);
    g.scale(b, b);
    glow(g, 0, -10, 260, '#ff2a4a', 0.6);
    for (const sx of [-70, 70]) {
      ellipse(g, sx, -10, 56, 30, '#ff2a4a', '#1a1030', 8);
      ellipse(g, sx, -10, 16, 28, '#1a1030');
      glow(g, sx, -10, 70, '#ff9ab0', 0.8);
    }
    txt(g, '...', 0, 120, { family: F.COMIC, size: 120, fill: '#ffffff', stroke: '#1a1030', lw: 8, align: 'center' });
  } else if (kind === 'fire') {
    X.flame(g, 0, 110, 200, 250, '#ff7a2f', th, 1);
    X.flame(g, -80, 120, 130, 170, '#ff9a3a', th * 1.2, 3);
    X.flame(g, 84, 124, 140, 190, '#ffb03a', th * 1.1, 5);
    txt(g, 'HOT!', 0, -150, { family: F.COMIC, size: 84, fill: '#ffe066', stroke: '#1a1030', lw: 10, align: 'center' });
  } else if (kind === 'broom') {
    // spinning broom + stars
    g.save();
    g.rotate(th * 3);
    rect(g, -14, -180, 28, 240, '#8a5a2a');
    for (let i = -5; i <= 5; i++) {
      rect(g, i * 12 - 6, 40, 12, 110, i % 2 ? '#e8cc70' : '#c8a040');
    }
    g.restore();
    for (let i = 0; i < 4; i++) star(g, Math.cos(th * 2 + i * 1.6) * 160, Math.sin(th * 2 + i * 1.6) * 120, 26, th * 3, i % 2 ? '#ffe066' : '#ff9ac4', 1);
  } else if (kind === 'sword') {
    // gleaming blade
    g.save();
    g.rotate(-0.6);
    poly(g, [{ x: -110, y: 20 }, { x: 130, y: -10 }, { x: 170, y: -34 }, { x: 130, y: 4 }, { x: -110, y: 40 }], '#e8fbff', '#1a1030', 8);
    rect(g, -150, 14, 44, 34, '#3a2a1a');
    g.restore();
    const f = ((th * 1.2) % 1);
    star(g, 100 - f * 60, -110 + f * 60, 50 * (1 - f * 0.4), th * 6, '#ffffff', 1 - f * 0.6, 4, 0.25);
  } else if (kind === 'umbrella') {
    ellipse(g, 0, -40, 170, 90, '#ff8fc2', '#1a1030', 8);
    poly(g, [{ x: -170, y: -40 }, { x: -110, y: 10 }, { x: -55, y: -40 }, { x: 0, y: 10 }, { x: 55, y: -40 }, { x: 110, y: 10 }, { x: 170, y: -40 }], '#ff8fc2', '#1a1030', 8);
    rect(g, -8, -40, 16, 200, '#3a2a1a');
    g.beginPath();
    g.arc(-38, 160, 30, 0, Math.PI);
    g.strokeStyle = '#1a1030';
    g.lineWidth = 12;
    g.stroke();
  } else if (kind === 'note') {
    // quill / book and ink
    roundRect(g, -150, -90, 300, 210, 10, '#fff4e0', '#1a1030', 8);
    for (let i = 0; i < 5; i++) rect(g, -110, -50 + i * 34, 200 - (i % 2) * 60, 8, '#8a7a6a');
    g.save();
    g.translate(110, -100);
    g.rotate(0.5);
    poly(g, [{ x: 0, y: 0 }, { x: 30, y: -20 }, { x: 150, y: -150 }, { x: 130, y: -120 }], '#ff9ac4', '#1a1030', 6);
    g.restore();
  }
  g.restore();
}

// Draw a full character showcase segment.
function drawCharSegment(g, cfg, t, num, ENVS) {
  const meta = E.charMeta(cfg.id);
  const h = cfg.humor;
  if (h && t >= h.t0) {
    drawComic(g, cfg, meta, t);
    return;
  }
  const cam = camAt(cfg, t);
  // shake from hits
  let amp = 0;
  for (const e of cfg.fx || []) {
    const age = t - (e.t !== undefined ? e.t : e.t0 || 0);
    if (age >= 0 && age < 0.42 && (e.kind === 'hit' || e.kind === 'burst' || e.kind === 'word' || e.kind === 'lightning')) {
      amp = Math.max(amp, (1 - age / 0.42) * (e.shake === undefined ? 22 : e.shake));
    }
  }
  if (amp > 0) {
    cam.shakeX = Math.sin(t * 97) * amp;
    cam.shakeY = Math.cos(t * 83) * amp;
  }
  prepCam(cam);
  const envFn = ENVS[cfg.env];
  envFn(g, cam, t, { cfg });
  drawActors(g, cam, cfg, t);
  const flashA = drawFx(g, cam, cfg, t);
  // impact frame
  if (flashA > 0) flash(g, cfg.accent ? mix(cfg.accent, '#ffffff', 0.7) : '#ffffff', flashA);
  // speed lines during the opening strike
  if (cfg.speedAt && t > cfg.speedAt && t < cfg.speedAt + 0.4) {
    const f = (t - cfg.speedAt) / 0.4;
    X.fxSpeed(g, W / 2, H * 0.42, t, '#ffffff', (1 - f) * 0.42, 300);
  }
  // card + lore
  drawNameCard(g, meta, cfg, t, num);
  // entry flash from a hard cut
  if (cfg.cutAt) {
    let cutA = 0;
    for (const ct of cfg.cutAt) {
      const a = t - ct;
      if (a >= 0 && a < 0.12) cutA = Math.max(cutA, (1 - a / 0.12) * 0.65);
    }
    if (cutA > 0) flash(g, '#ffffff', cutA);
  }
}

module.exports = { drawCharSegment, drawComic, camAt, actorPosAt, resolvePoint, drawActors, drawFx };
