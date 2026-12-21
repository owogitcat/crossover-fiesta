// Finale: team clash, flash-card build, all-12 rise, beam clashes, all-character shots, end card, outro.
const E = require('./engine.cjs');
const X = require('./fx.cjs');
const CS = require('./charseg.cjs');
const A = require('./env_a.cjs');
const B = require('./env_b.cjs');
const C = require('./env_c.cjs');
const ENVS = { ...A, ...B, ...C };
const { W, H, F, clamp, lerp, sat, smooth, easeOut, easeInOut, backOut, prog, rng, rgba, mix, makeCam, prepCam, project, txt, glow, star, burst, ring, ellipse, flash, sprite, poly } = E;

const CAST = [
  ['reimu', '#ffd25e', 'REIMU'],
  ['marisa', '#ffe04a', 'MARISA'],
  ['patchouli', '#c79aff', 'PATCHOULI'],
  ['cirno', '#6fdcff', 'CIRNO'],
  ['alice', '#ff9ec4', 'ALICE'],
  ['remilia', '#ff5a7a', 'REMILIA'],
  ['youmu', '#7fe8a8', 'YOUMU'],
  ['meiling', '#ffb347', 'MEILING'],
  ['yuuka', '#ff8fc2', 'YUUKA'],
  ['suika', '#ff8a3c', 'SUIKA'],
  ['reisen', '#ff6a8a', 'REISEN'],
  ['mokou', '#ff7a2f', 'MOKOU'],
];

// Lineup positions for the 12 fighters (a shallow V across the plaza).
function lineupPos(i) {
  const k = i - 5.5;
  const x = k * 1.5;
  const z = 0.6 + Math.abs(k) * 0.5 + (i % 2) * 0.3;
  return [x, z];
}

// ---------------------------------------------------------------- team clashes (before the chorus)
function registerFinal(add, charRegion, T, BAR) {
  const teamShots = [
    {
      env: 'fiestaStage', title: 'CLASH 01', accent: '#ffd25e',
      camA: [0, 3.1, -12.2, -0.04, 0.02, 54], camB: [0.3, 2.6, -8.6, 0.03, 0.03, 50],
      actors: [
        { key: 'L1', id: 'reimu', x: -3.3, z: 0.1, flip: false, h: 3.1, anims: [{ t0: 0, anim: '236S' }, { t0: 1.2, anim: '5H' }, { t0: 2.1, anim: '623S' }, { t0: 3.0, anim: '236S' }] },
        { key: 'L2', id: 'suika', x: -1.5, z: 1.5, flip: false, h: 2.9, anims: [{ t0: 0, anim: 'heavy' }, { t0: 1.3, anim: 'groundpound' }, { t0: 2.2, anim: 'heavy' }, { t0: 3.1, anim: '5H' }], moves: [{ t0: 0.9, t1: 1.25, x0: -1.4, x1: 0.1, y0: 0, y1: 0 }, { t0: 2.4, t1: 2.8, x0: 0.1, x1: -1.4, y0: 0, y1: 0 }] },
        { key: 'R1', id: 'remilia', x: 3.3, z: 0.1, flip: true, h: 3.05, anims: [{ t0: 0, anim: '236S' }, { t0: 1.25, anim: '623S' }, { t0: 2.15, anim: '214S' }, { t0: 3.0, anim: '5H' }] },
        { key: 'R2', id: 'meiling', x: 1.5, z: 1.5, flip: true, h: 3.1, anims: [{ t0: 0, anim: 'gather' }, { t0: 1.3, anim: 'dragon' }, { t0: 2.2, anim: 'palm' }, { t0: 3.1, anim: 'kick' }], moves: [{ t0: 0.85, t1: 1.2, x0: 1.4, x1: -0.2, y0: 0, y1: 0 }, { t0: 2.4, t1: 2.75, x0: -0.2, x1: 1.4, y0: 0, y1: 0 }] },
      ],
      fx: [
        { kind: 'shot', t: 0.5, dur: 0.4, from: 'L1', to: 'R1', color: '#ffd25e', shape: 'talisman' },
        { kind: 'hit', t: 0.92, at: 'R1', color: '#ffd25e', size: 0.95 },
        { kind: 'slash', t: 1.25, dur: 0.36, from: 'R2', to: 'L2', color: '#2fd67f', size: 1.0 },
        { kind: 'hit', t: 1.36, at: 'L2', color: '#ffb347', size: 0.9 },
        { kind: 'word', t: 0.9, at: 'R1', text: 'SEAL!', color: '#ffe066', size: 104 },
        { kind: 'magic', t: 1.4, dur: 1.0, at: 'L2', color: '#ffb347', r: 220, squash: 0.5 },
        { kind: 'burst', t: 1.9, at: 'R2', color: '#ffb347', size: 0.9 },
        { kind: 'word', t: 1.88, at: 'C', text: 'DONATION DRIVE!', color: '#ffd25e', size: 108, dy: 2.2 },
        { kind: 'shot', t: 2.3, dur: 0.4, from: 'R1', to: 'L1', color: '#ff4a6a', shape: 'orb' },
        { kind: 'hit', t: 2.72, at: 'L1', color: '#ff4a6a', size: 0.95 },
        { kind: 'beam', t0: 2.95, t1: 3.8, from: 'L1', to: 'R1', color: '#ffd25e', w: 46 },
        { kind: 'burst', t: 3.2, at: 'R1', color: '#2fd67f', size: 0.95 },
        { kind: 'word', t: 3.15, at: 'C', text: 'CLASH!', color: '#ffe066', size: 140, dy: 2.5 },
      ],
    },
    {
      env: 'fiestaStage', title: 'CLASH 02', accent: '#c79aff',
      camA: [1.6, 2.8, -11.4, -0.1, 0.02, 52], camB: [-0.8, 2.5, -8.4, 0.08, 0.03, 48],
      actors: [
        { key: 'L1', id: 'marisa', x: -3.3, z: 0.1, flip: false, h: 3.0, anims: [{ t0: 0, anim: '236S' }, { t0: 1.15, anim: 'dash' }, { t0: 1.7, anim: '5H' }, { t0: 2.5, anim: '236S' }, { t0: 3.1, anim: '5H' }], moves: [{ t0: 1.15, t1: 1.6, x0: -2.9, x1: -0.5, y0: 0, y1: 0 }] },
        { key: 'L2', id: 'alice', x: -1.5, z: 1.5, flip: false, h: 3.1, anims: [{ t0: 0, anim: '236S' }, { t0: 1.3, anim: '412S' }, { t0: 2.3, anim: '214S' }, { t0: 3.1, anim: '236S' }] },
        { key: 'R1', id: 'patchouli', x: 3.3, z: 0.1, flip: true, h: 3.1, anims: [{ t0: 0, anim: '236S' }, { t0: 1.2, anim: '214S' }, { t0: 2.2, anim: '5H' }, { t0: 3.0, anim: '412S' }] },
        { key: 'R2', id: 'youmu', x: 1.5, z: 1.5, flip: true, h: 3.1, anims: [{ t0: 0, anim: 'dash' }, { t0: 0.9, anim: '5H' }, { t0: 1.9, anim: '236S' }, { t0: 2.8, anim: '5H' }], moves: [{ t0: 0.55, t1: 0.95, x0: 1.4, x1: -0.3, y0: 0, y1: 0 }, { t0: 2.2, t1: 2.6, x0: -0.3, x1: 1.4, y0: 0, y1: 0 }] },
      ],
      fx: [
        { kind: 'shot', t: 0.45, dur: 0.36, from: 'L2', to: 'R1', color: '#8ab8ff', shape: 'star' },
        { kind: 'shot', t: 0.58, dur: 0.38, from: 'L2', to: 'R1', color: '#ff9ec4', shape: 'star' },
        { kind: 'hit', t: 0.86, at: 'R1', color: '#c79aff', size: 0.9 },
        { kind: 'slash', t: 1.0, dur: 0.36, from: 'R2', to: 'L1', color: '#7fe8a8', size: 1.1 },
        { kind: 'hit', t: 1.14, at: 'L1', color: '#7fe8a8', size: 0.9 },
        { kind: 'word', t: 1.12, at: 'L1', text: 'SHINK!', color: '#9affc0', size: 104 },
        { kind: 'shot', t: 1.35, dur: 0.38, from: 'L1', to: 'R2', color: '#ffe04a', shape: 'star' },
        { kind: 'hit', t: 1.7, at: 'R2', color: '#ffe04a', size: 0.95 },
        { kind: 'slash', t: 1.7, dur: 0.36, from: 'L1', to: 'R1', color: '#ffe04a', size: 1.05 },
        { kind: 'burst', t: 2.2, at: 'C', color: '#c79aff', size: 0.95 },
        { kind: 'word', t: 2.18, at: 'C', text: 'SPELL CARD!', color: '#d8b8ff', size: 104, dy: 2.2 },
        { kind: 'shot', t: 2.5, dur: 0.4, from: 'R1', to: 'L1', color: '#ff7d5e', shape: 'fire' },
        { kind: 'hit', t: 2.9, at: 'L1', color: '#ff9a5a', size: 0.9 },
        { kind: 'shot', t: 2.6, dur: 0.4, from: 'L2', to: 'R2', color: '#ff9ec4', shape: 'star' },
        { kind: 'hit', t: 2.98, at: 'R2', color: '#ff9ec4', size: 0.9 },
        { kind: 'magic', t: 3.0, dur: 0.9, at: 'C', color: '#c79aff', r: 320, squash: 0.5 },
        { kind: 'burst', t: 3.4, at: 'C', color: '#8ab8ff', size: 0.95 },
      ],
    },
    {
      env: 'fiestaStage', title: 'CLASH 03', accent: '#8ae8ff',
      camA: [-1.6, 2.7, -11.2, 0.1, 0.02, 52], camB: [0.9, 2.5, -8.4, -0.07, 0.03, 48],
      actors: [
        { key: 'L1', id: 'cirno', x: -3.3, z: 0.1, flip: false, h: 2.75, anims: [{ t0: 0, anim: '236S' }, { t0: 1.1, anim: '623S' }, { t0: 2.1, anim: '236S' }, { t0: 3.0, anim: '5H' }] },
        { key: 'L2', id: 'reisen', x: -1.5, z: 1.5, flip: false, h: 3.05, anims: [{ t0: 0, anim: '214S' }, { t0: 1.2, anim: '214S' }, { t0: 2.2, anim: 'SP1' }, { t0: 3.1, anim: '214S' }] },
        { key: 'R1', id: 'mokou', x: 3.3, z: 0.1, flip: true, h: 3.1, anims: [{ t0: 0, anim: '236S' }, { t0: 1.15, anim: 'dash' }, { t0: 1.7, anim: '5H' }, { t0: 2.6, anim: '623S' }, { t0: 3.2, anim: '236S' }], moves: [{ t0: 1.15, t1: 1.6, x0: 2.9, x1: 0.5, y0: 0, y1: 0 }] },
        { key: 'R2', id: 'remilia', x: 1.5, z: 1.5, flip: true, h: 3.05, anims: [{ t0: 0, anim: '236S' }, { t0: 1.3, anim: '214S' }, { t0: 2.3, anim: '623S' }, { t0: 3.1, anim: '236S' }] },
      ],
      fx: [
        { kind: 'shot', t: 0.4, dur: 0.38, from: 'L1', to: 'R1', color: '#8ad8ff', shape: 'ice' },
        { kind: 'shot', t: 0.55, dur: 0.38, from: 'L2', to: 'R2', color: '#ff5a7a', shape: 'orb' },
        { kind: 'hit', t: 0.8, at: 'R1', color: '#bfefff', size: 0.9 },
        { kind: 'hit', t: 0.94, at: 'R2', color: '#ff8aa8', size: 0.9 },
        { kind: 'fire', t0: 1.0, t1: 2.1, at: 'R1', color: '#ff7a2f', size: 1.0 },
        { kind: 'word', t: 0.78, at: 'R1', text: 'ICE!', color: '#a8e4ff', size: 102 },
        { kind: 'slash', t: 1.5, dur: 0.38, from: 'R1', to: 'L2', color: '#ff9a3a', size: 1.05 },
        { kind: 'hit', t: 1.62, at: 'L2', color: '#ffb04a', size: 0.92 },
        { kind: 'word', t: 1.6, at: 'L2', text: 'BURN!', color: '#ffb04a', size: 102 },
        { kind: 'shot', t: 1.75, dur: 0.4, from: 'R2', to: 'L1', color: '#e62a5a', shape: 'orb' },
        { kind: 'hit', t: 2.12, at: 'L1', color: '#ff4a6a', size: 0.9 },
        { kind: 'burst', t: 2.35, at: 'C', color: '#8ad8ff', size: 0.95 },
        { kind: 'word', t: 2.33, at: 'C', text: 'FREEZE!', color: '#bfefff', size: 130, dy: 2.2 },
        { kind: 'magic', t: 2.7, dur: 1.0, at: 'L1', color: '#8ad8ff', r: 260, squash: 0.5 },
        { kind: 'burst', t: 3.3, at: 'C', color: '#ff7a2f', size: 1.05 },
        { kind: 'word', t: 3.25, at: 'C', text: 'CLASH!', color: '#ffe066', size: 148, dy: 2.6 },
      ],
    },
  ];
  const tTeams = T(50);
  const teamLen = (T(56) - tTeams) / 3;
  teamShots.forEach((cfg, i) => {
    const t0 = tTeams + i * teamLen;
    add(t0, t0 + teamLen, (g, t) => {
      const lt = t - t0;
      const f = easeInOut(sat(lt / teamLen));
      const v = cfg.camA.map((x, k) => lerp(x, cfg.camB[k], f));
      const cam = makeCam(v[0], v[1], v[2], v[3], v[4], v[5]);
      let amp = 0;
      for (const e of cfg.fx) {
        const age = lt - (e.t !== undefined ? e.t : e.t0 || 0);
        if (age >= 0 && age < 0.4 && (e.kind === 'hit' || e.kind === 'burst' || e.kind === 'word')) amp = Math.max(amp, (1 - age / 0.4) * 20);
      }
      if (amp > 0) {
        cam.shakeX = Math.sin(t * 97) * amp;
        cam.shakeY = Math.cos(t * 83) * amp;
      }
      prepCam(cam);
      C.fiestaStage(g, cam, t, {});
      const fakeCfg = { actors: cfg.actors, fx: cfg.fx, accent: cfg.accent };
      CS.drawActors(g, cam, fakeCfg, lt);
      const fl = CS.drawFx(g, cam, fakeCfg, lt);
      if (fl > 0) flash(g, '#ffffff', fl);
      if (lt < 0.09) flash(g, '#ffffff', (1 - lt / 0.09) * 0.8);
      // corner title
      txt(g, cfg.title, 110, 150, { family: F.DISPLAY, size: 58, fill: cfg.accent, spacing: 8 });
      txt(g, 'ALL-OUT CLASH', 112, 190, { family: F.UI, size: 28, fill: '#ffffff', spacing: 6 });
      E.letterbox(g, 86, 1);
    });
  });

  // -------- Build: 12 flash cards (4 bars)
  const cards = [
    ['reimu', '5H', 'SEAL!', '#ffd25e'],
    ['marisa', '5H', 'BONK!', '#ffe04a'],
    ['patchouli', '236S', 'FWOOSH!', '#c79aff'],
    ['cirno', '623S', 'SLAM!', '#8ad8ff'],
    ['alice', '236S', 'DA-DA!', '#ff9ec4'],
    ['remilia', '623S', 'SLASH!', '#ff5a7a'],
    ['youmu', '5H', 'SHINK!', '#7fe8a8'],
    ['meiling', '623S', 'DOKAN!', '#ffb347'],
    ['yuuka', '236S', 'CHOMP!', '#ff8fc2'],
    ['suika', '214S', 'STOMP!', '#ff8a3c'],
    ['reisen', '214S', 'STARE!', '#ff6a8a'],
    ['mokou', '623S', 'BURN!', '#ff7a2f'],
  ];
  const c0 = T(56);
  const cLen = (T(60) - c0) / cards.length;
  cards.forEach((c, i) => {
    const t0 = c0 + i * cLen;
    add(t0, t0 + cLen, (g, t) => {
      const lt = t - t0;
      const f = sat(lt / cLen);
      const cam = makeCam(lerp(0.3, -0.2, f), 1.75, lerp(-6.6, -5.2, f), lerp(-0.03, 0.03, f), 0.03, 46);
      prepCam(cam);
      C.fiestaStage(g, cam, t, {});
      const fakeCfg = {
        accent: c[3],
        actors: [{ key: 'L', id: c[0], x: -0.9, z: 0.4, flip: false, h: 3.4, shadow: false, anims: [{ t0: 0, anim: c[1], loop: true }] }],
        fx: [
          { kind: 'hit', t: 0.14, at: [1.7, 1.4, 0.3], color: c[3], size: 1.05 },
          { kind: 'burst', t: 0.3, at: [1.7, 1.4, 0.3], color: c[3], size: 0.8 },
          { kind: 'word', t: 0.12, at: [1.7, 1.9, 0.3], text: c[2], color: c[3], size: 112 },
        ],
      };
      CS.drawActors(g, cam, fakeCfg, lt + 0.12);
      const fl = CS.drawFx(g, cam, fakeCfg, lt + 0.12);
      if (fl > 0) flash(g, '#ffffff', fl * 0.8);
      // coloured edge rays
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.25;
      burst(g, 1480, 520, 520 + 60 * f, 14, lt * 2, c[3], 0.7);
      g.restore();
      // name strip
      txt(g, c[0].toUpperCase(), 108, H - 140, { family: F.DISPLAY, size: 84, fill: '#ffffff', spacing: 5, stroke: '#140a26', lw: 10 });
      txt(g, 'FIESTA FILE  /  ATTACK', 112, H - 104, { family: F.UI, size: 26, fill: c[3], spacing: 6 });
      if (lt < 0.06 || lt > cLen - 0.06) flash(g, '#ffffff', 0.7);
      E.letterbox(g, 86, 1);
    });
  });

  // -------- All twelve arrive (T(60) -> T(63.5)) then white build to T(64)
  const rise0 = T(60);
  const rise1 = T(64);
  add(rise0, T(63.4), (g, t) => {
    const lt = t - rise0;
    const dur = T(63.4) - rise0;
    const f = easeInOut(sat(lt / dur));
    const cam = makeCam(lerp(0.3, -0.2, f), lerp(2.2, 3.8, f), lerp(-7.6, -13.2, f), lerp(-0.04, 0.02, f), lerp(0.04, -0.01, f), 52);
    prepCam(cam);
    C.fiestaStage(g, cam, t, {});
    // actors appear one by one on the beat
    const order = [0, 11, 5, 1, 10, 6, 4, 7, 2, 9, 3, 8];
    for (let i = 0; i < 12; i++) {
      const idx = order[i];
      const at = 0.25 + i * 0.21;
      if (lt < at) continue;
      const [id, col, name] = CAST[idx];
      const [x, z] = lineupPos(idx);
      const pop = backOut(sat((lt - at) / 0.22));
      const p = project(cam, x, 0.9, z);
      if (!p) continue;
      if (p.x < -160 || p.x > W + 160) continue;
      const k = p.k;
      glow(g, p.x, p.y, 1.5 * k, col, 0.35 * (1 - sat((lt - at - 0.5) / 1.2)));
      g.save();
      g.translate(p.x, p.y);
      g.scale(pop, pop);
      g.translate(-p.x, -p.y);
      spriteWorldLocal(g, cam, id, 'intro', (lt - at) * 0.9, { x, z, hworld: 3.1, flip: false });
      g.restore();
      ring(g, p.x, p.y + 0.1 * k, (60 + 120 * sat((lt - at) / 0.35)) * 0.7, 5, rgba(col, 0.8 * (1 - sat((lt - at) / 0.5))));
      // floating name
      const na = sat((lt - at) / 0.2) * (1 - sat((lt - at - 0.9) / 0.5));
      if (na > 0) {
        txt(g, name, p.x, p.y - 3.55 * k * (0.9 + 0.1 * pop), { family: F.DISPLAY, size: 34, fill: col, align: 'center', spacing: 2, stroke: '#120822', lw: 6, alpha: na });
      }
    }
    // centre caption
    const ca = Math.min(sat((lt - 0.5) / 0.4), 1 - sat((lt - (dur - 0.5)) / 0.4));
    if (ca > 0) {
      txt(g, 'TWELVE FIGHTERS.', W / 2, 172, { family: F.DISPLAY, size: 96, fill: '#ffffff', align: 'center', spacing: 8, stroke: '#140a2e', lw: 10, alpha: ca, shadow: 'rgba(255,140,220,0.8)', shadowBlur: 24 });
    }
    E.letterbox(g, 86, 1);
  });
  // white build bar
  add(T(63.4), rise1, (g, t) => {
    const lt = (t - T(63.4)) / (rise1 - T(63.4));
    const cam = makeCam(0, 3.6, -12.2, 0, 0.0, 52);
    prepCam(cam);
    C.fiestaStage(g, cam, t, {});
    for (let i = 0; i < 12; i++) {
      const [id] = CAST[i];
      const [x, z] = lineupPos(i);
      spriteWorldLocal(g, cam, id, 'idle', t, { x, z, hworld: 3.1, flip: false });
    }
    X.fxSpeed(g, W / 2, H * 0.45, t, '#ffffff', 0.4 + 0.4 * lt, 200);
    glow(g, W / 2, H * 0.45, 500 + 800 * lt, '#ffffff', 0.5 + 0.5 * lt);
    flash(g, '#ffffff', Math.pow(lt, 1.6));
    E.letterbox(g, 86, 1);
  });

  // -------- Final beam clash shots (Chorus 2), 4 bars
  const clashes = [
    { L: ['reimu', 'SP1', '#ffd25e'], R: ['remilia', 'SP1', '#ff5a7a'], word: 'SPIRIT vs FATE', accent: '#ffb347', camA: [0, 2.6, -10.5, 0.0, 0.05, 48], camB: [0.2, 2.2, -6.6, 0.03, 0.04, 44] },
    { L: ['marisa', 'SP3', '#ffe04a'], R: ['patchouli', 'SP1', '#c79aff'], word: 'SPARK vs ELEMENTS', accent: '#ffe04a', camA: [1.4, 2.8, -10.5, -0.08, 0.05, 48], camB: [0.6, 2.2, -6.8, -0.03, 0.04, 44] },
    { L: ['cirno', 'SP3', '#8ae8ff'], R: ['mokou', 'SP3_PHOENIX', '#ff8a2a'], word: 'ICE vs FIRE', accent: '#8ae8ff', camA: [-1.4, 2.8, -10.5, 0.08, 0.05, 48], camB: [-0.5, 2.2, -6.8, 0.03, 0.04, 44] },
    { L: ['youmu', 'SP3', '#7fe8a8'], R: ['meiling', 'SP3', '#ffb347'], word: 'BLADE vs FIST', accent: '#7fe8a8', camA: [0, 2.4, -9.5, 0.0, 0.04, 48], camB: [0, 2.0, -5.4, 0.0, 0.05, 42], final: true },
  ];
  clashes.forEach((cfg, i) => {
    const t0 = T(64) + i * BAR;
    add(t0, t0 + BAR, (g, t) => {
      const lt = t - t0;
      const dur = BAR;
      const f = easeInOut(sat(lt / dur));
      const v = cfg.camA.map((x, k) => lerp(x, cfg.camB[k], f));
      const amp = 8 + f * 22;
      const cam = makeCam(v[0], v[1], v[2], v[3], v[4], v[5]);
      cam.shakeX = Math.sin(t * 93) * amp;
      cam.shakeY = Math.cos(t * 79) * amp;
      prepCam(cam);
      C.fiestaStage(g, cam, t, {});
      // two fighters pushing their beams
      const fakeCfg = {
        accent: cfg.accent,
        actors: [
          { key: 'L', id: cfg.L[0], x: -1.9, z: 0.4, flip: false, h: 3.2, shadow: false, anims: [{ t0: 0, anim: cfg.L[1], loop: true }] },
          { key: 'R', id: cfg.R[0], x: 1.9, z: 0.4, flip: true, h: 3.2, shadow: false, anims: [{ t0: 0, anim: cfg.R[1], loop: true }] },
        ],
        fx: [],
      };
      CS.drawActors(g, cam, fakeCfg, lt + 0.1);
      const pl = project(cam, -1.25, 1.6, 0.4);
      const pr = project(cam, 1.25, 1.6, 0.4);
      const pc = project(cam, 0, 1.65, 0.4);
      if (pl && pr && pc) {
        const grow = easeOut(sat(lt / 0.28));
        // opposing beams into the centre
        X.fxBeam(g, pl.x - 120, pl.y, pc.x, pc.y, grow, cfg.L[2], 40 + 8 * Math.sin(t * 30), t);
        X.fxBeam(g, pr.x + 120, pr.y, pc.x, pc.y, grow, cfg.R[2], 40 + 8 * Math.sin(t * 33), t);
        // pulsing centre orb
        const orbR = 150 + 50 * Math.sin(t * 22) + f * 160;
        glow(g, pc.x, pc.y, orbR * 2.2, cfg.L[2], 0.55);
        glow(g, pc.x, pc.y, orbR * 1.9, cfg.R[2], 0.55);
        glow(g, pc.x, pc.y, orbR * 1.1, '#ffffff', 0.9);
        for (let k = 0; k < 5; k++) ring(g, pc.x, pc.y, orbR * (0.6 + k * 0.22) + 40 * Math.sin(t * 8 + k), 6, rgba(k % 2 ? cfg.L[2] : cfg.R[2], 0.55), 1);
        // sparks flying out
        const rr = rng(31 + i * 7);
        g.save();
        g.globalCompositeOperation = 'lighter';
        for (let k = 0; k < 26; k++) {
          const a = rr() * 6.28 + t * (0.4 + rr() * 0.8);
          const d0 = orbR * (0.9 + rr() * 0.5) + ((t * 500 + k * 60) % 240);
          g.strokeStyle = rgba(k % 2 ? '#ffffff' : (k % 3 ? cfg.L[2] : cfg.R[2]), 0.75);
          g.lineWidth = 4 + rr() * 4;
          g.lineCap = 'round';
          g.beginPath();
          g.moveTo(pc.x + Math.cos(a) * d0, pc.y + Math.sin(a) * d0);
          g.lineTo(pc.x + Math.cos(a) * (d0 + 50 + rr() * 50), pc.y + Math.sin(a) * (d0 + 50 + rr() * 50));
          g.stroke();
        }
        g.restore();
      }
      X.fxSpeed(g, W / 2, H * 0.45, t, '#ffffff', 0.22 + f * 0.2, 420);
      // title
      txt(g, cfg.word, W / 2, 168, { family: F.DISPLAY, size: 84, fill: '#ffffff', align: 'center', spacing: 8, stroke: '#140a2e', lw: 10, shadow: rgba(cfg.accent, 0.9), shadowBlur: 26 });
      txt(g, `FINAL CLASH 0${i + 1}`, W / 2, 212, { family: F.UI, size: 28, fill: cfg.accent, align: 'center', spacing: 8 });
      if (lt < 0.08) flash(g, '#ffffff', (1 - lt / 0.08) * 0.9);
      if (!cfg.final && lt > dur - 0.09) flash(g, '#ffffff', prog(lt, dur - 0.09, dur));
      if (cfg.final) {
        const bu = prog(lt, dur - 0.45, dur);
        glow(g, W / 2, H * 0.45, 300 + 1400 * bu, '#ffffff', bu * 0.95);
        flash(g, '#ffffff', Math.pow(bu, 1.8));
      }
      E.letterbox(g, 86, 1);
    });
  });

  // -------- All-character shot (T(68) -> T(74), 6 bars)
  const all0 = T(68);
  const all1 = T(74);
  const allMid = all0 + (all1 - all0) * 0.5;
  add(all0, allMid, (g, t) => {
    const lt = t - all0;
    const dur = allMid - all0;
    const f = easeInOut(sat(lt / dur));
    // slow crane from a close low angle to a wide view
    const cam = makeCam(lerp(1.3, 0.0, f), lerp(1.9, 2.9, f), lerp(-8.2, -11.8, f), lerp(-0.06, 0.0, f), lerp(0.03, 0.01, f), 52);
    prepCam(cam);
    C.fiestaStage(g, cam, t, {});
    // fighters standing in line, idle / intro
    const poses = ['intro', 'idle', 'win', 'intro', 'idle', 'intro', 'win', 'idle', 'win', 'idle', 'intro', 'idle'];
    for (let i = 0; i < 12; i++) {
      const [id, col, name] = CAST[i];
      const [x, z] = lineupPos(i);
      const p = project(cam, x, 1.2, z);
      if (!p) continue;
      const k = p.k;
      const bob = Math.sin(t * 2.2 + i * 1.3) * 0.12;
      // coloured aura behind each fighter
      glow(g, p.x, p.y - 0.2 * k, 1.4 * k, col, 0.34 + 0.06 * Math.sin(t * 3 + i));
      spriteWorldLocal(g, cam, id, poses[i], t + i * 0.37, { x, z, y: bob, hworld: 3.25, flip: false });
      // name plate under each fighter
      const plateY = p.y + 0.55 * k;
      txt(g, name, p.x, plateY, { family: F.DISPLAY, size: Math.max(20, Math.round(0.19 * k)), fill: '#ffffff', align: 'center', spacing: 2, stroke: '#120822', lw: 5 });
      g.fillStyle = col;
      g.fillRect(p.x - 0.35 * k, plateY + 0.06 * k, 0.7 * k, Math.max(2, 0.03 * k));
    }
    // titles
    const a1 = Math.min(sat((lt - 1.0) / 0.5), 1 - sat((lt - (dur - 0.5)) / 0.4));
    if (a1 > 0) {
      txt(g, 'TWELVE FIGHTERS.', W / 2, 162, { family: F.DISPLAY, size: 104, fill: '#ffffff', align: 'center', spacing: 10, stroke: '#140a2e', lw: 12, alpha: a1, shadow: 'rgba(255,140,220,0.85)', shadowBlur: 28 });
      txt(g, 'O N E   F I E S T A', W / 2, 210, { family: F.UI, size: 40, fill: '#ffe6a8', align: 'center', spacing: 10, alpha: a1 });
    }
    if (lt < 0.14) flash(g, '#ffffff', (1 - lt / 0.14) * 0.9);
    E.letterbox(g, 86, 1);
  });
  add(allMid, all1, (g, t) => {
    const lt = t - allMid;
    const dur = all1 - allMid;
    const f = easeInOut(sat(lt / dur));
    // orbit around and push in
    const cam = makeCam(lerp(-1.0, 0.9, f), lerp(2.4, 2.0, f), lerp(-11.2, -8.4, f), lerp(0.09, -0.08, f), lerp(0.03, 0.02, f), 50);
    prepCam(cam);
    C.fiestaStage(g, cam, t, {});
    const attacks = ['5H', '236S', '236S', '623S', '236S', '623S', '5H', '623S', '236S', '214S', '214S', '623S'];
    for (let i = 0; i < 12; i++) {
      const [id, col, name] = CAST[i];
      const [x, z] = lineupPos(i);
      const at = 0.3 + (i % 6) * 0.14 + Math.floor(i / 6) * 0.24;
      const popped = lt >= at;
      const pop = popped ? backOut(sat((lt - at) / 0.24)) : 0;
      const p = project(cam, x, 1.2, z);
      if (!p) continue;
      const k = p.k;
      if (popped) {
        const ba = 1 - sat((lt - at - 0.2) / 0.6);
        glow(g, p.x, p.y, (1.8 + 1.4 * (1 - ba)) * k, col, 0.4 * ba + 0.12);
        if (lt - at < 0.35) burst(g, p.x, p.y - 1.4 * k, (0.9 + 1.3 * sat((lt - at) / 0.3)) * k, 12, lt * 3 + i, rgba(col, 1 - sat((lt - at) / 0.35)));
      }
      g.save();
      g.translate(p.x, p.y);
      g.scale(popped ? pop : 1, popped ? pop : 1);
      g.translate(-p.x, -p.y);
      spriteWorldLocal(g, cam, id, popped ? attacks[i] : 'win', popped ? lt - at : t + i * 0.3, { x, z, hworld: 3.3, flip: false });
      g.restore();
      txt(g, name, p.x, p.y + 0.55 * k, { family: F.DISPLAY, size: Math.max(20, Math.round(0.19 * k)), fill: '#ffffff', align: 'center', spacing: 2, stroke: '#120822', lw: 5, alpha: popped ? 1 : 0.8 });
    }
    // rising energy & text
    const a2 = Math.min(sat((lt - 0.4) / 0.4), 1 - sat((lt - (dur - 0.45)) / 0.4));
    if (a2 > 0) {
      txt(g, 'ENTER FIESTA.', W / 2, 190, { family: F.DISPLAY, size: 150, fill: '#ffffff', align: 'center', spacing: 12, stroke: '#140a2e', lw: 14, alpha: a2, shadow: 'rgba(255,180,120,0.9)', shadowBlur: 34 });
    }
    E.drift(g, t + 30, { n: 60, seed: 91, colors: ['#ffe08a', '#ff9ad8', '#8ae8ff', '#ffffff'], size: 3.4, kind: 'spark', speed: 0.2, alpha: 0.85, dy: -0.16 });
    if (lt > dur - 0.3) flash(g, '#ffffff', prog(lt, dur - 0.3, dur));
    if (lt < 0.08) flash(g, '#ffffff', (1 - lt / 0.08) * 0.9);
    E.letterbox(g, 86, 1);
  });

  // -------- End card (T(74) -> T(79)) and outro
  const end0 = T(74);
  const end1 = T(79);
  add(end0, end1, (g, t) => {
    const lt = t - end0;
    const dur = end1 - end0;
    const f = sat(lt / dur);
    const cam = makeCam(0, lerp(3.0, 4.2, f), lerp(-18, -13, f), 0, 0.06, 54);
    prepCam(cam);
    C.fiestaStage(g, cam, t, {});
    const dk = g.createRadialGradient(W / 2, H / 2, 120, W / 2, H / 2, H * 0.9);
    dk.addColorStop(0, 'rgba(10,6,30,0.72)');
    dk.addColorStop(0.62, 'rgba(10,6,30,0.5)');
    dk.addColorStop(1, 'rgba(10,6,30,0.8)');
    g.fillStyle = dk;
    g.fillRect(0, 0, W, H);
    const fadeOut = 1 - sat((lt - (dur - 1.5)) / 1.3);
    g.save();
    g.globalAlpha = fadeOut;
    // logo
    const sl = prog(lt, 0.15, 0.5);
    if (sl > 0) {
      const sc = lerp(1.4, 1, easeOut(sl));
      g.save();
      g.translate(W / 2, 360);
      g.scale(sc, sc);
      g.globalAlpha = fadeOut * sat(sl * 2.4);
      glow(g, 0, -20, 700, '#8a6aff', 0.35);
      txt(g, 'MANNEQUIN', 12, 52, { family: F.DISPLAY, size: 268, fill: '#ff9ad8', align: 'center', spacing: 10, alpha: 0.85 });
      txt(g, 'MANNEQUIN', -10, 42, { family: F.DISPLAY, size: 268, fill: '#6ae0ff', align: 'center', spacing: 10, alpha: 0.85 });
      txt(g, 'MANNEQUIN', 0, 48, { family: F.DISPLAY, size: 268, fill: '#ffffff', align: 'center', spacing: 10, stroke: '#12082a', lw: 14 });
      g.restore();
      txt(g, 'C O M B O   L A B', W / 2, 428, { family: F.UI, size: 40, fill: '#ffe6a8', align: 'center', spacing: 10, alpha: fadeOut * sat(sl * 2.4) });
    }
    // rule
    const rp = prog(lt, 0.7, 1.1);
    if (rp > 0) {
      const w = 760 * easeOut(rp);
      g.fillStyle = '#ffe6a8';
      g.fillRect(W / 2 - w / 2, 452, w, 4);
    }
    // tagline
    const tp = prog(lt, 1.0, 1.45);
    if (tp > 0) {
      txt(g, 'TWELVE FIGHTERS.  ONE FIESTA.', W / 2, 552, { family: F.DISPLAY, size: 86, fill: '#ffffff', align: 'center', spacing: 8, stroke: '#1a0c3a', lw: 10, alpha: sat(tp * 2), shadow: 'rgba(255,150,220,0.75)', shadowBlur: 28 });
    }
    // cast list, two rows
    const cp = prog(lt, 1.5, 2.6);
    if (cp > 0) {
      for (let i = 0; i < 12; i++) {
        const [id, col, name] = CAST[i];
        const a = sat((cp - i * 0.05) * 4);
        const row = i < 6 ? 0 : 1;
        const colIdx = i % 6;
        const x = W / 2 + (colIdx - 2.5) * 256;
        const y = 656 + row * 58;
        g.save();
        g.globalAlpha = fadeOut * a;
        g.fillStyle = col;
        g.fillRect(x - 100, y - 30, 6, 30);
        txt(g, name, x - 84, y, { family: F.DISPLAY, size: 38, fill: '#ffffff', spacing: 3 });
        txt(g, ['SPIRIT', 'STAR', 'ELEMENTS', 'ICE', 'DOLLS', 'BLOOD', 'SWORD', 'QI', 'FLOWERS', 'ONI', 'MOON', 'FIRE'][i], x - 84, y + 22, { family: F.UI, size: 20, fill: col, spacing: 4 });
        g.restore();
      }
    }
    // welcome line
    const wp = prog(lt, 3.4, 3.9);
    if (wp > 0) {
      const sh = Math.sin(t * 2) * 0.02;
      glow(g, W / 2, 850, 420, '#ffb36a', 0.3);
      txt(g, 'WELCOME TO FIESTA.', W / 2, 866, { family: F.SERIF, size: 62, fill: '#ffe6a8', align: 'center', spacing: 10, alpha: sat(wp * 1.8), stroke: 'rgba(20,8,40,0.9)', lw: 8, shadow: 'rgba(255,170,90,0.8)', shadowBlur: 28, rot: sh });
    }
    g.restore();
    // bottom small print
    const bp = prog(lt, 3.9, 4.4);
    if (bp > 0) {
      txt(g, 'MANNEQUIN  —  COMBO LAB  •  A FIESTA STORY', W / 2, H - 112, { family: F.UI, size: 26, fill: 'rgba(255,255,255,0.7)', align: 'center', spacing: 6, alpha: sat(bp) * fadeOut });
    }
    if (lt < 0.35) flash(g, '#ffffff', (1 - lt / 0.35) * 0.95);
    if (lt > dur - 0.9) flash(g, '#000000', sat((lt - (dur - 0.9)) / 0.85));
  });
  add(end1, 159.9, (g, t) => {
    const lt = t - end1;
    g.fillStyle = '#000000';
    g.fillRect(0, 0, W, H);
    const a = Math.min(sat(lt / 0.6), 1 - sat((lt - 2.4) / 1.6));
    if (a > 0) {
      glow(g, W / 2, H / 2, 420, '#6a5aff', 0.12 * a);
      txt(g, 'MANNEQUIN', W / 2, H / 2 + 10, { family: F.DISPLAY, size: 120, fill: '#ffffff', align: 'center', spacing: 12, alpha: a * 0.9 });
      txt(g, 'C O M B O   L A B', W / 2, H / 2 + 56, { family: F.UI, size: 28, fill: '#ffe6a8', align: 'center', spacing: 8, alpha: a * 0.8 });
    }
  });
}

// Local world sprite helper (so we can scale about a point).
const { spriteWorld } = E;
function spriteWorldLocal(g, cam, id, anim, t, opt) {
  return spriteWorld(g, cam, id, anim, t, opt);
}

module.exports = { registerFinal, CAST };
