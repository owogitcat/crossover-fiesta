// Mid section: Chorus 1 super montage, Act 2 segments, comedy montage, lore tease.
const E = require('./engine.cjs');
const X = require('./fx.cjs');
const CS = require('./charseg.cjs');
const { SUPERS } = require('./supers.cjs');
const A = require('./env_a.cjs');
const B = require('./env_b.cjs');
const C = require('./env_c.cjs');
const ACT2 = require('./scenes_act2.cjs');
const ENVS = { ...A, ...B, ...C };
const { W, H, F, clamp, lerp, sat, smooth, easeOut, easeInOut, backOut, prog, rng, rgba, mix, makeCam, prepCam, project, txt, glow, star, burst, ring, ellipse, flash, sprite } = E;

function clippedLine(g, text, y, alpha, o = {}) {
  const size = o.size || 60;
  const spacing = o.spacing || 8;
  let full = E.measure(text, { family: o.family || F.SERIF, size, spacing });
  let sz = size;
  let sp = spacing;
  if (full > 1660) {
    const k = 1660 / full;
    sz = Math.floor(sz * k);
    sp = Math.max(2, Math.floor(sp * k));
    full = E.measure(text, { family: o.family || F.SERIF, size: sz, spacing: sp });
  }
  const rev = sat(o.reveal === undefined ? 1 : o.reveal);
  const x0 = (o.x === undefined ? W / 2 : o.x) - full / 2;
  g.save();
  g.globalAlpha = alpha;
  g.beginPath();
  g.rect(x0 - 20, y - sz * 1.3, (full + 40) * rev, sz * 2);
  g.clip();
  txt(g, text, x0, y, {
    family: o.family || F.SERIF, size: sz, fill: o.fill || '#f8f2e4', spacing: sp,
    stroke: o.stroke || 'rgba(4,4,18,0.85)', lw: o.lw || 8, shadow: o.glow || 'rgba(255,190,120,0.45)', shadowBlur: 22,
  });
  g.restore();
}

function register(add, charRegion, T, BAR, ENVS2, CSx) {
  // -------- Chorus 1: 8 super shots, one bar each
  SUPERS.forEach((s, i) => {
    const t0 = T(24) + i * BAR;
    add(t0, t0 + BAR, (g, t) => {
      g.save();
      try {
        s.fn(g, t - t0, BAR, i);
      } catch (e) {
        console.error('super error', i, e.stack);
      }
      g.restore();
    });
  });

  // -------- Act 2: six character segments (numbers 7..12)
  charRegion(T(32), T(34), ACT2.youmu, 7);
  charRegion(T(34), T(36), ACT2.meiling, 8);
  charRegion(T(36), T(38), ACT2.yuuka, 9);
  charRegion(T(38), T(40), ACT2.suika, 10);
  charRegion(T(40), T(42), ACT2.reisen, 11);
  charRegion(T(42), T(44), ACT2.mokou, 12);

  // -------- Comedy montage: five quick gags (2 bars)
  const gags = [
    { id: 'meiling', quote: 'FIVE MORE MINUTES...', gag: 'zzz', color: '#ffb347', color2: '#7a2a16', side: 'right', anim: 'sleep', char: 'meiling', label: 'MEANWHILE...' },
    { id: 'cirno', quote: 'NINE. THAT IS MY SCORE.', gag: 'nine', color: '#7adcff', color2: '#123e6a', side: 'left', anim: 'win', label: 'MEANWHILE...' },
    { id: 'suika', quote: "DON'T CRY, HAVE SOME SAKE!", gag: 'sake', color: '#ff9a5a', color2: '#4a1a7a', side: 'right', anim: 'drink', label: 'MEANWHILE...' },
    { id: 'yuuka', quote: "THEY BITE. THEY'RE VERY PROUD OF IT.", gag: 'chomp', color: '#ffb0d8', color2: '#7a1a44', side: 'left', anim: 'win', label: 'MEANWHILE...' },
    { id: 'reimu', quote: 'PLEASE USE THE DONATION BOX.', gag: 'coin', color: '#ffd25e', color2: '#7a2416', side: 'right', anim: 'win', label: 'MEANWHILE...' },
  ];
  const g0 = T(44);
  const gLen = (T(46) - T(44)) / gags.length;
  gags.forEach((gag, i) => {
    const t0 = g0 + i * gLen;
    add(t0, t0 + gLen, (g, t) => {
      const lt = t - t0;
      const meta = E.charMeta(gag.id);
      const cfg = { id: gag.id, accent: gag.color, total: gLen, humor: { t0: 0, ...gag } };
      CSx.drawComic(g, cfg, meta, lt + 0.18);
      // speed up pop: hide the first 0.18s of bubble delay; white flash on cut
      if (lt < 0.07) flash(g, '#ffffff', (1 - lt / 0.07) * 0.85);
      E.letterbox(g, 86, 1);
    });
  });

  // -------- Lore tease (4 bars)
  add(T(46), T(50), (g, t) => {
    const t0 = T(46);
    const lt = t - t0;
    const total = T(50) - t0;
    const f = sat(lt / total);
    const e = easeInOut(f);
    const cam = makeCam(lerp(-0.6, 0.4, e), lerp(2.4, 4.0, e), lerp(-17, -11, e), lerp(-0.04, 0.03, e), lerp(0.09, 0.05, e), 52);
    prepCam(cam);
    C.fiestaStage(g, cam, t + 20, {});
    // dark veil
    const dk = g.createRadialGradient(W / 2, H / 2, 100, W / 2, H / 2, H * 0.86);
    dk.addColorStop(0, 'rgba(8,6,26,0.78)');
    dk.addColorStop(0.62, 'rgba(8,6,26,0.5)');
    dk.addColorStop(1, 'rgba(8,6,26,0.72)');
    g.fillStyle = dk;
    g.fillRect(0, 0, W, H);
    // slow portal pulse
    glow(g, W / 2, H * 0.46, 520 + 60 * Math.sin(t * 2.2), '#b07dff', 0.2 + 0.1 * Math.sin(t * 1.8));
    E.drift(g, t, { n: 44, seed: 71, colors: ['#ffe08a', '#c8a0ff', '#8ae8ff', '#ffb0d8'], size: 3, kind: 'spark', speed: 0.06, alpha: 0.7 });

    const fade = (a, b, inn = 0.35, out = 0.3) => Math.min(sat((lt - a) / inn), 1 - sat((lt - (b - out)) / out));
    // 1. statement
    if (lt > 0.1 && lt < 2.0) {
      const a = fade(0.1, 2.0);
      txt(g, 'T H E   F I L E S   O F   F I E S T A', W / 2, 300, { family: F.UI, size: 32, fill: 'rgba(255,225,170,0.9)', align: 'center', alpha: a, spacing: 4 });
      clippedLine(g, 'EVERY FIGHTER FELL INTO FIESTA FOR A REASON.', 470, a, { size: 64, reveal: prog(lt, 0.25, 1.3) });
      txt(g, 'SOME CHASE AN INCIDENT.  SOME CHASE A GOOD FIGHT.', W / 2, 560, { family: F.UI, weight: 'semibold', size: 38, fill: 'rgba(240,240,255,0.85)', align: 'center', spacing: 4, alpha: a * prog(lt, 1.1, 1.5) });
    }
    // 2. three short lore cards
    const cards = [
      ['REIMU', 'TO FIND THE WAY HOME.', '#ffd25e', 2.0],
      ['PATCHOULI', "TO READ FIESTA'S RULES.", '#c79aff', 2.55],
      ['REMILIA', 'TO FIND SOMETHING NEW.', '#ff5a7a', 3.1],
    ];
    for (const [name, line, col, at] of cards) {
      if (lt >= at && lt < at + 0.72) {
        const a = Math.min(sat((lt - at) / 0.12), 1 - sat((lt - at - 0.55) / 0.17));
        const slide = (1 - easeOut(sat((lt - at) / 0.25))) * 60;
        g.save();
        g.globalAlpha = a;
        g.fillStyle = rgba(col, 0.95);
        g.fillRect(W / 2 - 520 + slide, 430, 10, 84);
        txt(g, name, W / 2 - 490 + slide, 470, { family: F.DISPLAY, size: 66, fill: col, spacing: 6 });
        txt(g, line, W / 2 - 490 + slide, 512, { family: F.UI, weight: 'semibold', size: 40, fill: '#ffffff', spacing: 4 });
        g.restore();
      }
    }
    // 3. big reveal
    if (lt > 3.55 && lt < 5.6) {
      const a = fade(3.55, 5.6);
      clippedLine(g, 'ONLY TOUHOU WALK FIESTA TODAY.', 440, a, { size: 74, fill: '#ffe6a8', reveal: prog(lt, 3.65, 4.5) });
    }
    if (lt > 5.5) {
      const a = Math.min(sat((lt - 5.5) / 0.3), 1);
      const shake = Math.sin(lt * 40) * 3 * sat((lt - 6.4) / 1.2);
      clippedLine(g, 'BUT THIS WILL NOT BE TRUE FOR LONG...', 500 + shake, a, { size: 84, fill: '#ffffff', glow: 'rgba(255,90,140,0.9)', reveal: prog(lt, 5.6, 6.6), stroke: 'rgba(30,4,24,0.9)' });
      glow(g, W / 2, H / 2, 400 + 600 * prog(lt, 6.2, 7.8), '#ff4a8a', 0.35 * prog(lt, 6.2, 7.8));
    }
    if (lt > total - 0.35) flash(g, '#ffffff', prog(lt, total - 0.35, total));
    E.letterbox(g, 86, 1);
  });
}

module.exports = { register, clippedLine };
