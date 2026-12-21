// Act 1: cold open, title card, and the first six character showcase segments.
const E = require('./engine.cjs');
const X = require('./fx.cjs');
const CS = require('./charseg.cjs');
const A = require('./env_a.cjs');
const B = require('./env_b.cjs');
const C = require('./env_c.cjs');
const ENVS = { ...A, ...B, ...C };
const { W, H, F, clamp, lerp, sat, smooth, easeOut, easeInOut, backOut, prog, rng, rgba, mix, makeCam, prepCam, project, txt, wrapLines, glow, star, burst, ring, ellipse, flash, sprite } = E;

const BAR = 1.967;
const T = (k) => 0.2 + BAR * k;

// ---------------------------------------------------------------- cold open
function coldOpen(g, t, t0, t1) {
  const lt = t - t0;
  const f = sat(lt / (t1 - t0));
  const e = easeInOut(f);
  const cam = makeCam(lerp(0.8, 0.2, e), lerp(7.2, 3.4, e), lerp(-32, -15.5, e), lerp(0.05, 0.0, e), lerp(-0.07, -0.025, e), 54);
  prepCam(cam);
  A.fiesta(g, cam, t, {});
  // darkening for text readability
  const dk = g.createLinearGradient(0, 0, 0, H);
  dk.addColorStop(0, 'rgba(4,4,16,0.55)');
  dk.addColorStop(0.4, 'rgba(4,4,16,0.12)');
  dk.addColorStop(1, 'rgba(4,4,16,0.5)');
  g.fillStyle = dk;
  g.fillRect(0, 0, W, H);

  const line = (text, a, b, o = {}) => {
    if (lt < a || lt > b) return;
    const pin = prog(lt, a, a + (o.inDur || 0.5));
    const pout = prog(lt, b - 0.35, b);
    const alpha = Math.min(sat(pin * 2.2), 1 - pout);
    let size = o.size || 62;
    let spacing = o.spacing || 8;
    let full = E.measure(text, { family: o.family || F.SERIF, size, spacing });
    const maxW = 1660;
    if (full > maxW) {
      const k = maxW / full;
      size = Math.floor(size * k);
      spacing = Math.max(2, Math.floor(spacing * k));
      full = E.measure(text, { family: o.family || F.SERIF, size, spacing });
    }
    const startX = o.x !== undefined ? o.x : W / 2;
    const x0 = o.align === 'left' ? startX : startX - full / 2;
    const rev = prog(lt, a, a + (o.typeDur || 1.3));
    const y = o.y || H / 2;
    g.save();
    g.globalAlpha = alpha;
    g.beginPath();
    g.rect(x0 - 30, y - size * 1.35, (full + 60) * rev + 6, size * 2.1);
    g.clip();
    txt(g, text, x0, y, {
      family: o.family || F.SERIF,
      size,
      fill: o.fill || '#f6f0e0',
      spacing,
      stroke: o.stroke || 'rgba(4,4,18,0.85)',
      lw: o.lw || 8,
      shadow: o.glow || 'rgba(255,190,120,0.5)',
      shadowBlur: 24,
    });
    g.restore();
  };

  // top small label
  if (lt > 0.2) {
    const a = Math.min(sat((lt - 0.2) * 2), 1 - prog(lt, 7.5, 7.9));
    txt(g, 'T H E   W O R L D   B E T W E E N   A L L   F I C T I O N S', W / 2, 150, { family: F.UI, size: 32, fill: 'rgba(255,225,170,0.9)', align: 'center', alpha: a, spacing: 4 });
  }
  line('THERE IS A WORLD BETWEEN ALL FICTIONS.', 0.55, 3.05, { size: 60, y: H * 0.46, typeDur: 1.5 });
  line('IT IS CALLED FIESTA.', 3.15, 5.55, { size: 118, y: H * 0.47, typeDur: 1.0, family: F.SERIF, fill: '#ffe6a8', glow: 'rgba(255,170,90,0.75)' });
  line('LATELY, ITS STABILITY HAS BECOME... FICKLE.', 4.25, 5.9, { size: 38, y: H * 0.58, family: F.UI, weight: 'semibold', typeDur: 1.1, spacing: 6 });
  line('NOW, CHARACTERS FROM OTHER WORLDS ARE FALLING IN.', 5.95, 7.75, { size: 54, y: H * 0.87, typeDur: 1.3 });
  // build up scanline + flash at the end
  if (lt > 7.55) flash(g, '#ffffff', Math.pow(prog(lt, 7.55, 7.95), 3));
  E.letterbox(g, 86, 1);
}

// ---------------------------------------------------------------- title card
function titleCard(g, t, t0, t1) {
  const lt = t - t0;
  const f = sat(lt / (t1 - t0));
  const e = easeInOut(f);
  const cam = makeCam(lerp(0, 0.5, e), lerp(2.4, 4.6, e), lerp(-19, -12, e), lerp(-0.05, 0.04, e), lerp(0.1, 0.05, e), 50);
  prepCam(cam);
  C.fiestaStage(g, cam, t, {});
  const dk = g.createRadialGradient(W / 2, H / 2, 120, W / 2, H / 2, H * 0.85);
  dk.addColorStop(0, 'rgba(10,6,30,0.72)');
  dk.addColorStop(0.6, 'rgba(10,6,30,0.35)');
  dk.addColorStop(1, 'rgba(10,6,30,0.6)');
  g.fillStyle = dk;
  g.fillRect(0, 0, W, H);
  // logo slam
  const sl = prog(lt, 0.05, 0.34);
  if (sl > 0) {
    const sc = lerp(1.75, 1, easeOut(sl));
    const sh = (1 - sl) * 24 * Math.sin(lt * 90);
    const a = sat(sl * 2.5);
    const cx = W / 2 + sh;
    const cy = H * 0.5;
    g.save();
    g.translate(cx, cy);
    g.scale(sc, sc);
    g.globalAlpha = a;
    // speed lines behind the logo
    if (sl < 0.8) X.fxSpeed(g, 0, 0, t, '#ffffff', (1 - sl) * 0.5, 360);
    // glow
    glow(g, 0, -20, 760, '#8a6aff', 0.35);
    // offset color layers
    txt(g, 'MANNEQUIN', 14, 64, { family: F.DISPLAY, size: 320, fill: '#ff9ad8', align: 'center', spacing: 10, alpha: 0.85 });
    txt(g, 'MANNEQUIN', -12, 52, { family: F.DISPLAY, size: 320, fill: '#6ae0ff', align: 'center', spacing: 10, alpha: 0.85 });
    txt(g, 'MANNEQUIN', 0, 58, { family: F.DISPLAY, size: 320, fill: '#ffffff', align: 'center', spacing: 10, stroke: '#12082a', lw: 16 });
    g.restore();
  }
  // rule + subtitle
  const sp = prog(lt, 0.85, 1.25);
  if (sp > 0) {
    const w = 760 * easeOut(sp);
    g.fillStyle = '#ffe6a8';
    g.fillRect(W / 2 - w / 2, H * 0.62, w, 4);
    txt(g, 'C O M B O   L A B', W / 2, H * 0.62 - 22, { family: F.UI, size: 40, fill: '#ffe6a8', align: 'center', spacing: 10, alpha: sat(sp * 2) });
  }
  const tp = prog(lt, 1.35, 1.8);
  if (tp > 0) {
    txt(g, 'TWELVE FIGHTERS.  ONE FIESTA.', W / 2, H * 0.735, { family: F.DISPLAY, size: 74, fill: '#ffffff', align: 'center', spacing: 8, stroke: '#1a0c3a', lw: 10, alpha: sat(tp * 2), shadow: 'rgba(255,150,220,0.7)', shadowBlur: 26 });
  }
  // twelve colour gems
  const gp = prog(lt, 1.7, 2.5);
  if (gp > 0) {
    const cols = ['#ff5a36', '#ffe04a', '#b07dff', '#6fdcff', '#ff9ec4', '#e62a5a', '#7fe8a8', '#ffb347', '#ff8fc2', '#ff8a3c', '#ff5a7a', '#ff7a2f'];
    for (let i = 0; i < 12; i++) {
      const a = sat((gp - i / 16) * 5);
      const x = W / 2 + (i - 5.5) * 62;
      star(g, x, H * 0.825, 16 * a, 0.2 + i, cols[i], a, 4, 0.42);
    }
  }
  // entry flash + exit flash
  const fl = Math.max(lt < 0.1 ? 1 - lt / 0.1 : 0, lt > (t1 - t0) - 0.12 ? (lt - ((t1 - t0) - 0.12)) / 0.12 : 0);
  if (fl > 0) flash(g, '#ffffff', fl * 0.85);
  E.letterbox(g, 86, 1);
}

// ---------------------------------------------------------------- REIMU
const reimu = {
  id: 'reimu', env: 'shrine', total: T(9) - T(6), accent: '#ffd25e',
  cardOut: 2.35,
  lore: 'Chasing another incident, the Hakurei shrine maiden fell into FIESTA. She wants a way home before anyone adds to her workload.',
  shots: [
    { t0: 0, t1: 1.15, a: [0.3, 2.3, -7.8, 0.02, 0.03, 50], b: [0.2, 2.1, -6.2, 0.0, 0.03, 48] },
    { t0: 1.15, t1: 2.25, a: [1.1, 2.0, -5.6, -0.05, 0.02, 46], b: [-0.6, 1.9, -4.8, 0.05, 0.03, 46] },
    { t0: 2.25, t1: 3.3, a: [-0.9, 2.0, -6.2, 0.06, 0.04, 48], b: [0.6, 1.8, -4.6, -0.06, 0.02, 44] },
    { t0: 3.3, t1: 4.3, a: [0.4, 1.7, -4.6, 0.08, 0.03, 44], b: [0.2, 1.6, -3.9, -0.04, 0.04, 42] },
  ],
  cutAt: [1.15, 2.25, 3.3],
  speedAt: 2.3,
  actors: [
    { key: 'L', id: 'reimu', x: -1.6, z: 0.3, flip: false, h: 3.15,
      anims: [{ t0: 0, anim: 'intro', loop: true }, { t0: 0.95, anim: '236S' }, { t0: 2.2, anim: 'dash' }, { t0: 2.75, anim: '5H' }, { t0: 3.4, anim: '623S' }],
      moves: [] },
    { key: 'R', id: 'marisa', x: 1.75, z: 0.7, flip: true, h: 2.95,
      anims: [{ t0: 0, anim: 'idle', loop: true }, { t0: 1.55, anim: 'hit' }, { t0: 2.35, anim: 'dash' }, { t0: 2.8, anim: 'hit' }, { t0: 3.45, anim: 'launch' }],
      moves: [{ t0: 2.3, t1: 2.75, x0: 1.75, x1: 0.7, y0: 0, y1: 0 }, { t0: 3.5, t1: 4.1, x0: 0.7, x1: 4.2, y0: 0, y1: 2.2, arc: 1.0 }] },
  ],
  fx: [
    { kind: 'ring', t0: 0.95, dur: 1.4, at: 'L', color: '#ffd25e', r: 360 },
    { kind: 'shot', t: 1.3, dur: 0.42, from: 'L', to: 'R', color: '#ffd25e', shape: 'talisman' },
    { kind: 'hit', t: 1.7, at: 'R', color: '#ffd25e', size: 1.05 },
    { kind: 'word', t: 1.68, at: 'R', text: 'SEAL!', color: '#ffe066', size: 120 },
    { kind: 'speed', t: 2.25, dur: 0.45, alpha: 0.5 },
    { kind: 'slash', t: 2.62, dur: 0.4, from: 'L', to: 'R', color: '#ffd25e', size: 1.1 },
    { kind: 'hit', t: 2.72, at: 'R', color: '#ff7a5a', size: 0.95 },
    { kind: 'magic', t: 3.35, dur: 0.8, at: 'L', color: '#ffd25e', r: 200, squash: 1 },
    { kind: 'hit', t: 3.52, at: 'R', color: '#ffd25e', size: 1.25 },
    { kind: 'burst', t: 3.56, at: 'R', color: '#ffd25e', size: 0.75 },
    { kind: 'word', t: 3.55, at: 'C', text: 'DOKAN!', color: '#ffd25e', size: 140, dy: 2.05 },
  ],
  humor: { t0: 4.3, anim: 'win', quote: 'PLEASE USE THE DONATION BOX.', gag: 'coin', color: '#ffd25e', color2: '#7a2416', side: 'right', label: 'AFTER THE MATCH' },
};

// ---------------------------------------------------------------- MARISA
const marisa = {
  id: 'marisa', env: 'starfield', total: T(12) - T(9), accent: '#ffe04a',
  cardOut: 2.35,
  lore: 'An ordinary magician who fell into FIESTA mid-flight. She treats the world between fictions as a treasure hunt.',
  shots: [
    { t0: 0, t1: 1.05, a: [-0.3, 2.5, -7.2, -0.04, 0.05, 50], b: [-0.2, 2.3, -5.9, 0.0, 0.04, 48] },
    { t0: 1.05, t1: 2.2, a: [1.0, 2.2, -5.8, -0.06, 0.03, 46], b: [-0.8, 2.0, -4.8, 0.06, 0.03, 45] },
    { t0: 2.2, t1: 3.15, a: [0.8, 2.2, -5.6, 0.05, 0.05, 46], b: [-0.4, 2.0, -4.7, -0.04, 0.04, 44] },
    { t0: 3.15, t1: 4.3, a: [0.3, 2.0, -5.0, 0.0, 0.05, 46], b: [0.2, 1.8, -4.0, 0.03, 0.06, 42] },
  ],
  cutAt: [1.05, 2.2, 3.15],
  speedAt: 1.0,
  actors: [
    { key: 'L', id: 'marisa', x: -1.7, z: 0.3, flip: false, h: 3.0,
      anims: [{ t0: 0, anim: 'intro', loop: true }, { t0: 0.95, anim: 'dash' }, { t0: 1.55, anim: '5H' }, { t0: 2.2, anim: 'idle' }, { t0: 3.1, anim: 'SP1' }],
      moves: [{ t0: 0.95, t1: 1.45, x0: -1.7, x1: 0.0, y0: 0, y1: 0 }, { t0: 3.3, t1: 3.7, x0: 0.0, x1: -0.5, y0: 0, y1: 0.4, arc: 0.5 }] },
    { key: 'R', id: 'patchouli', x: 1.8, z: 0.7, flip: true, h: 3.05,
      anims: [{ t0: 0, anim: 'idle', loop: true }, { t0: 1.5, anim: 'hit' }, { t0: 2.15, anim: '236S' }, { t0: 3.35, anim: 'launch' }],
      moves: [{ t0: 1.5, t1: 2.0, x0: 1.8, x1: 2.3, y0: 0, y1: 0 }, { t0: 3.4, t1: 4.1, x0: 2.3, x1: 5.0, y0: 0, y1: 2.0, arc: 0.8 }] },
  ],
  fx: [
    { kind: 'speed', t: 0.95, dur: 0.4, alpha: 0.55 },
    { kind: 'slash', t: 1.42, dur: 0.4, from: 'L', to: 'R', color: '#ffe04a', size: 1.15 },
    { kind: 'hit', t: 1.52, at: 'R', color: '#ffe04a', size: 1.0 },
    { kind: 'word', t: 1.5, at: 'R', text: 'BONK!', color: '#ffe066', size: 118 },
    { kind: 'shot', t: 2.28, dur: 0.4, from: 'R', to: 'L', color: '#b07dff', shape: 'orb' },
    { kind: 'hit', t: 2.68, at: 'L', color: '#b07dff', size: 0.95 },
    { kind: 'magic', t: 3.1, dur: 0.9, at: 'L', color: '#ffe04a', r: 220, squash: 1 },
    { kind: 'beam', t0: 3.22, t1: 4.05, from: 'L', to: 'R', color: '#ffe04a', w: 58 },
    { kind: 'burst', t: 3.38, at: 'R', color: '#ffe04a', size: 0.85 },
    { kind: 'word', t: 3.3, at: 'C', text: 'MASTER SPARK!', color: '#ffe066', size: 108, dy: 2.5, angle: -0.05, ox: 150, oy: -30 },
  ],
  humor: { t0: 4.3, anim: 'win', quote: 'I NEVER MISS. EVER.', gag: 'star', color: '#ffd25e', color2: '#3a1a6e', side: 'left', label: 'EXHIBIT A' },
};

// ---------------------------------------------------------------- PATCHOULI
const patchouli = {
  id: 'patchouli', env: 'library', total: T(15) - T(12), accent: '#c79aff',
  cardOut: 2.35,
  lore: "The scholar of the Scarlet library fell between the shelves. She is studying FIESTA's rules from the inside.",
  shots: [
    { t0: 0, t1: 1.15, a: [0.4, 2.6, -7.4, -0.04, 0.03, 50], b: [0.0, 2.4, -5.8, 0.0, 0.03, 48] },
    { t0: 1.15, t1: 2.35, a: [-0.9, 2.2, -5.8, 0.06, 0.03, 46], b: [0.7, 2.0, -4.8, -0.06, 0.03, 45] },
    { t0: 2.35, t1: 3.3, a: [0.8, 2.1, -5.4, -0.04, 0.03, 46], b: [-0.4, 2.0, -4.6, 0.04, 0.03, 44] },
    { t0: 3.3, t1: 4.3, a: [0.3, 2.0, -5.0, 0.02, 0.04, 46], b: [0.1, 1.8, -4.0, 0.0, 0.04, 42] },
  ],
  cutAt: [1.15, 2.35, 3.3],
  actors: [
    { key: 'L', id: 'patchouli', x: -1.6, z: 0.4, flip: false, h: 3.1,
      anims: [{ t0: 0, anim: 'intro', loop: true }, { t0: 0.95, anim: '236S' }, { t0: 1.75, anim: '214S' }, { t0: 2.55, anim: '5H' }, { t0: 3.15, anim: 'SP1' }],
      moves: [] },
    { key: 'R', id: 'alice', x: 1.8, z: 0.7, flip: true, h: 3.0,
      anims: [{ t0: 0, anim: 'idle', loop: true }, { t0: 1.4, anim: 'hit' }, { t0: 1.95, anim: '236S' }, { t0: 2.65, anim: 'hit' }, { t0: 3.38, anim: 'launch' }],
      moves: [{ t0: 2.65, t1: 3.1, x0: 1.8, x1: 2.4, y0: 0, y1: 0 }, { t0: 3.42, t1: 4.1, x0: 2.4, x1: 5.2, y0: 0, y1: 2.1, arc: 0.9 }] },
  ],
  fx: [
    { kind: 'ring', t0: 0.9, dur: 2.0, at: 'L', color: '#c79aff', r: 380 },
    { kind: 'magic', t: 0.95, dur: 1.6, at: 'L', color: '#ff7d5e', r: 170, squash: 1 },
    { kind: 'shot', t: 0.98, dur: 0.42, from: 'L', to: 'R', color: '#ff7d5e', shape: 'fire' },
    { kind: 'hit', t: 1.4, at: 'R', color: '#ff7d5e', size: 1.0 },
    { kind: 'shot', t: 1.78, dur: 0.4, from: 'L', to: 'R', color: '#8fe36b', shape: 'orb' },
    { kind: 'hit', t: 2.18, at: 'R', color: '#8fe36b', size: 0.85 },
    { kind: 'shot', t: 1.98, dur: 0.42, from: 'R', to: 'L', color: '#ff9ec4', shape: 'orb' },
    { kind: 'hit', t: 2.4, at: 'L', color: '#ff9ec4', size: 0.9 },
    { kind: 'word', t: 1.38, at: 'R', text: 'FWOOSH!', color: '#ff9a6a', size: 108 },
    { kind: 'slash', t: 2.58, dur: 0.42, from: 'L', to: 'R', color: '#c79aff', size: 1.15 },
    { kind: 'hit', t: 2.7, at: 'R', color: '#c79aff', size: 1.0 },
    { kind: 'word', t: 2.68, at: 'R', text: 'BOOK!', color: '#d8b8ff', size: 112 },
    { kind: 'magic', t: 3.12, dur: 0.9, at: 'L', color: '#c79aff', r: 230, squash: 1 },
    { kind: 'beam', t0: 3.2, t1: 4.02, from: 'L', to: 'R', color: '#b07dff', w: 54 },
    { kind: 'burst', t: 3.4, at: 'R', color: '#c79aff', size: 0.85 },
  ],
  humor: { t0: 4.3, anim: 'win', quote: 'FILED UNDER: DEFEAT.', gag: 'stamp', color: '#c79aff', color2: '#2a1858', side: 'left', label: 'LIBRARY RECORD' },
};

// ---------------------------------------------------------------- CIRNO
const cirno = {
  id: 'cirno', env: 'frost', total: T(18) - T(15), accent: '#6fdcff',
  cardOut: 2.35,
  lore: 'An ice fairy who is completely sure she is the strongest being alive. She has decided that FIESTA is her new playground.',
  shots: [
    { t0: 0, t1: 1.1, a: [-0.2, 2.2, -7.2, -0.03, 0.02, 50], b: [0.0, 2.0, -5.8, 0.0, 0.02, 48] },
    { t0: 1.1, t1: 2.3, a: [0.9, 2.0, -5.6, -0.05, 0.02, 46], b: [-0.6, 1.8, -4.8, 0.05, 0.03, 46] },
    { t0: 2.3, t1: 3.3, a: [-0.8, 2.0, -5.8, 0.06, 0.03, 48], b: [0.4, 1.8, -4.6, -0.05, 0.02, 44] },
    { t0: 3.3, t1: 4.3, a: [0.4, 1.8, -4.8, 0.06, 0.03, 44], b: [0.2, 1.6, -4.0, -0.03, 0.04, 42] },
  ],
  cutAt: [1.1, 2.3, 3.3],
  actors: [
    { key: 'L', id: 'cirno', x: -1.6, z: 0.3, flip: false, h: 2.75,
      anims: [{ t0: 0, anim: 'intro', loop: true }, { t0: 0.95, anim: '236S' }, { t0: 1.75, anim: '623S' }, { t0: 2.6, anim: 'dash' }, { t0: 3.02, anim: '5H' }, { t0: 3.45, anim: '236S' }],
      moves: [{ t0: 2.6, t1: 3.0, x0: -1.6, x1: -0.2, y0: 0, y1: 0 }] },
    { key: 'R', id: 'reisen', x: 1.8, z: 0.6, flip: true, h: 3.05,
      anims: [{ t0: 0, anim: 'idle', loop: true }, { t0: 1.35, anim: 'hit' }, { t0: 2.15, anim: 'jump' }, { t0: 2.62, anim: '214S' }, { t0: 3.3, anim: 'hit' }, { t0: 3.55, anim: 'launch' }],
      moves: [{ t0: 2.15, t1: 2.6, x0: 1.8, x1: 2.1, y0: 0, y1: 1.3 }, { t0: 3.55, t1: 4.1, x0: 2.1, x1: 4.8, y0: 1.3, y1: 2.0, arc: 0.6 }] },
  ],
  fx: [
    { kind: 'shot', t: 0.98, dur: 0.42, from: 'L', to: 'R', color: '#8ad8ff', shape: 'ice' },
    { kind: 'hit', t: 1.38, at: 'R', color: '#bfefff', size: 0.95 },
    { kind: 'word', t: 1.36, at: 'R', text: 'ICE!' , color: '#a8e4ff', size: 100 },
    { kind: 'magic', t: 1.7, dur: 0.65, at: 'L', color: '#8ad8ff', r: 190, squash: 1 },
    { kind: 'hit', t: 1.92, at: 'R', color: '#bfefff', size: 1.2 },
    { kind: 'word', t: 1.9, at: 'C', text: 'SLAM!', color: '#8ad8ff', size: 136, dy: 2.0 },
    { kind: 'shot', t: 2.58, dur: 0.42, from: 'R', to: 'L', color: '#ff5a7a', shape: 'orb' },
    { kind: 'hit', t: 2.96, at: 'L', color: '#ff8aa8', size: 0.9 },
    { kind: 'slash', t: 3.05, dur: 0.42, from: 'L', to: 'R', color: '#bfefff', size: 1.1 },
    { kind: 'hit', t: 3.18, at: 'R', color: '#bfefff', size: 1.0 },
    { kind: 'magic', t: 3.4, dur: 0.8, at: 'L', color: '#8ad8ff', r: 220, squash: 1 },
    { kind: 'burst', t: 3.55, at: 'R', color: '#8ad8ff', size: 0.85 },
  ],
  humor: { t0: 4.3, anim: 'win', quote: 'NINE. THAT IS MY SCORE.', gag: 'nine', color: '#7adcff', color2: '#123e6a', side: 'right', label: 'SCORE BOARD' },
};

// ---------------------------------------------------------------- ALICE
const alice = {
  id: 'alice', env: 'puppet', total: T(21) - T(18), accent: '#ff9ec4',
  cardOut: 2.35,
  lore: 'A magician of the Forest of Magic. She fell into FIESTA with a case of dolls and is studying its strange artifacts.',
  shots: [
    { t0: 0, t1: 1.15, a: [0.3, 2.3, -7.4, -0.03, 0.02, 50], b: [0.0, 2.1, -5.8, 0.0, 0.02, 48] },
    { t0: 1.15, t1: 2.25, a: [-0.8, 2.1, -5.8, 0.05, 0.03, 46], b: [0.7, 1.9, -4.8, -0.05, 0.03, 45] },
    { t0: 2.25, t1: 3.25, a: [0.7, 2.0, -5.6, -0.04, 0.03, 46], b: [-0.5, 1.8, -4.6, 0.04, 0.03, 44] },
    { t0: 3.25, t1: 4.3, a: [0.3, 1.9, -5.0, 0.03, 0.04, 45], b: [0.1, 1.7, -4.0, -0.02, 0.04, 42] },
  ],
  cutAt: [1.15, 2.25, 3.25],
  actors: [
    { key: 'L', id: 'alice', x: -1.6, z: 0.3, flip: false, h: 3.1,
      anims: [{ t0: 0, anim: 'intro', loop: true }, { t0: 0.95, anim: '236S' }, { t0: 1.7, anim: '214S' }, { t0: 2.45, anim: '412S' }, { t0: 3.1, anim: '236S' }],
      moves: [] },
    { key: 'R', id: 'marisa', x: 1.8, z: 0.6, flip: true, h: 2.95,
      anims: [{ t0: 0, anim: 'idle', loop: true }, { t0: 1.3, anim: 'hit' }, { t0: 1.72, anim: '236S' }, { t0: 2.6, anim: 'hit' }, { t0: 3.3, anim: 'hit' }, { t0: 3.55, anim: 'launch' }],
      moves: [{ t0: 2.2, t1: 2.65, x0: 1.8, x1: 0.8, y0: 0, y1: 0 }, { t0: 3.55, t1: 4.1, x0: 0.8, x1: 4.4, y0: 0, y1: 2.0, arc: 0.9 }] },
  ],
  fx: [
    { kind: 'ring', t0: 0.92, dur: 1.8, at: 'L', color: '#8ab8ff', r: 380 },
    { kind: 'shot', t: 0.98, dur: 0.42, from: 'L', to: 'R', color: '#8ab8ff', shape: 'star' },
    { kind: 'shot', t: 1.08, dur: 0.46, from: 'L', to: 'R', color: '#ff9ec4', shape: 'star' },
    { kind: 'hit', t: 1.42, at: 'R', color: '#8ab8ff', size: 0.95 },
    { kind: 'shot', t: 1.72, dur: 0.42, from: 'R', to: 'L', color: '#ffe066', shape: 'star' },
    { kind: 'hit', t: 2.08, at: 'L', color: '#ffe066', size: 0.9 },
    { kind: 'word', t: 1.4, at: 'R', text: 'DA-DA!', color: '#ff9ec4', size: 110 },
    { kind: 'shot', t: 2.28, dur: 0.4, from: 'L', to: 'R', color: '#ff9ec4', shape: 'star' },
    { kind: 'shot', t: 2.42, dur: 0.42, from: 'L', to: 'R', color: '#8ab8ff', shape: 'star' },
    { kind: 'hit', t: 2.66, at: 'R', color: '#ff9ec4', size: 1.0 },
    { kind: 'magic', t: 3.05, dur: 0.9, at: 'L', color: '#ff9ec4', r: 220, squash: 1 },
    { kind: 'burst', t: 3.5, at: 'R', color: '#ff9ec4', size: 0.85 },
    { kind: 'word', t: 3.45, at: 'C', text: 'CURTAIN!', color: '#ffb8d6', size: 118, dy: 2.05 },
  ],
  humor: { t0: 4.3, anim: 'win', quote: "SHOW'S OVER. PLEASE RETURN THE DOLLS.", gag: 'doll', color: '#8ab8ff', color2: '#2a2a6e', side: 'right', label: 'CURTAIN CALL', font: 66 },
};

// ---------------------------------------------------------------- REMILIA
const remilia = {
  id: 'remilia', env: 'scarlet', total: T(24) - T(21), accent: '#ff4a6a',
  cardOut: 2.35,
  lore: 'The vampire mistress of the Scarlet Devil Mansion can glimpse fate itself. She came to FIESTA looking for something new.',
  shots: [
    { t0: 0, t1: 1.1, a: [0.3, 2.6, -8.2, -0.03, 0.05, 50], b: [0.0, 2.4, -6.4, 0.0, 0.04, 48] },
    { t0: 1.1, t1: 2.2, a: [0.9, 2.2, -5.8, -0.05, 0.03, 46], b: [-0.7, 2.0, -4.9, 0.06, 0.03, 45] },
    { t0: 2.2, t1: 3.25, a: [-0.8, 2.2, -5.8, 0.05, 0.04, 46], b: [0.5, 2.0, -4.7, -0.05, 0.03, 44] },
    { t0: 3.25, t1: 4.3, a: [0.3, 2.0, -5.2, 0.03, 0.04, 45], b: [0.1, 1.8, -4.1, -0.02, 0.05, 42] },
  ],
  cutAt: [1.1, 2.2, 3.25],
  actors: [
    { key: 'L', id: 'remilia', x: -1.6, z: 0.2, flip: false, h: 3.05,
      anims: [{ t0: 0, anim: 'intro', loop: true }, { t0: 0.95, anim: '236S' }, { t0: 1.75, anim: '623S' }, { t0: 2.45, anim: 'dash' }, { t0: 2.95, anim: '214S' }, { t0: 3.45, anim: '5H' }],
      moves: [{ t0: 2.45, t1: 2.9, x0: -1.6, x1: -0.4, y0: 0, y1: 0.9, arc: 0.5 }] },
    { key: 'R', id: 'youmu', x: 1.8, z: 0.6, flip: true, h: 3.1,
      anims: [{ t0: 0, anim: 'idle', loop: true }, { t0: 1.2, anim: '5H' }, { t0: 1.75, anim: 'hit' }, { t0: 2.5, anim: '236S' }, { t0: 3.15, anim: 'hit' }, { t0: 3.55, anim: 'launch' }],
      moves: [{ t0: 3.55, t1: 4.1, x0: 1.8, x1: 4.6, y0: 0, y1: 1.9, arc: 0.8 }] },
  ],
  fx: [
    { kind: 'ring', t0: 0.9, dur: 1.3, at: 'L', color: '#ff4a6a', r: 380 },
    { kind: 'shot', t: 0.98, dur: 0.42, from: 'L', to: 'R', color: '#ff4a6a', shape: 'orb' },
    { kind: 'shot', t: 1.06, dur: 0.46, from: 'L', to: 'R', color: '#9a6bff', shape: 'orb' },
    { kind: 'hit', t: 1.42, at: 'R', color: '#ff4a6a', size: 0.95 },
    { kind: 'slash', t: 1.22, dur: 0.4, from: 'R', to: 'L', color: '#7fe8a8', size: 1.1 },
    { kind: 'hit', t: 1.52, at: 'L', color: '#7fe8a8', size: 0.95 },
    { kind: 'word', t: 1.5, at: 'L', text: 'SHINK!', color: '#9affc0', size: 104 },
    { kind: 'shot', t: 1.78, dur: 0.42, from: 'L', to: 'R', color: '#e62a5a', shape: 'orb' },
    { kind: 'hit', t: 2.16, at: 'R', color: '#ff4a6a', size: 0.9 },
    { kind: 'shot', t: 2.55, dur: 0.42, from: 'R', to: 'L', color: '#ffd6e7', shape: 'orb' },
    { kind: 'hit', t: 2.92, at: 'L', color: '#ffd6e7', size: 0.85 },
    { kind: 'magic', t: 3.0, dur: 0.9, at: 'L', color: '#ff4a6a', r: 230, squash: 0.7 },
    { kind: 'slash', t: 3.42, dur: 0.42, from: 'L', to: 'R', color: '#ff4a6a', size: 1.25 },
    { kind: 'hit', t: 3.55, at: 'R', color: '#ff4a6a', size: 1.15 },
    { kind: 'burst', t: 3.55, at: 'R', color: '#e62a5a', size: 0.85 },
    { kind: 'word', t: 3.52, at: 'C', text: 'CRIMSON!', color: '#ff9ab8', size: 120, dy: 2.05 },
  ],
  humor: { t0: 4.3, anim: 'idle', quote: 'A SHORT MEAL. COME BACK WHEN YOU ARE FULLER.', gag: 'tea', color: '#ff5a6a', color2: '#3a0a20', side: 'right', label: 'TEA TIME', font: 64 },
};

module.exports = { coldOpen, titleCard, reimu, marisa, patchouli, cirno, alice, remilia, ENVS, T, BAR };
