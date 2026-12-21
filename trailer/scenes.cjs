// Master timeline. renderFrame(g, t) draws the whole trailer frame at global time t (seconds).
const E = require('./engine.cjs');
const CS = require('./charseg.cjs');
const A1 = require('./scenes_act1.cjs');
const { W, H, FPS, DURATION, F, clamp, lerp, sat, smooth, easeOut, easeInOut, backOut, prog, rng, rgba, mix, makeCam, prepCam, project, txt, wrapLines, glow, star, burst, ring, ellipse, flash, sprite, F: none } = E;
const BAR = 1.967;
const T = (k) => 0.2 + BAR * k;

const regions = [];
function add(t0, t1, fn) {
  regions.push({ t0, t1, fn });
}
function charRegion(t0, t1, cfg, num) {
  add(t0, t1, (g, t) => {
    const lt = t - t0;
    CS.drawCharSegment(g, cfg, lt, num, A1.ENVS);
    // film-style entry flash from black/white at the very start
    if (lt < 0.1) flash(g, '#ffffff', (1 - lt / 0.1) * 0.6);
    E.letterbox(g, 86, 1);
  });
}

// Act 0
add(0, T(4), (g, t) => A1.coldOpen(g, t, 0, T(4)));
add(T(4), T(6), (g, t) => A1.titleCard(g, t, T(4), T(6)));
// Act 1
charRegion(T(6), T(9), A1.reimu, 1);
charRegion(T(9), T(12), A1.marisa, 2);
charRegion(T(12), T(15), A1.patchouli, 3);
charRegion(T(15), T(18), A1.cirno, 4);
charRegion(T(18), T(21), A1.alice, 5);
charRegion(T(21), T(24), A1.remilia, 6);

let extra = null;
try {
  extra = require('./scenes_more.cjs');
} catch (e) {
  if (process.env.DEBUG_SCENES) console.error('scenes_more not loaded:', e.message);
}
if (extra && extra.register) extra.register(add, charRegion, T, BAR, A1.ENVS, CS);

regions.sort((a, b) => a.t0 - b.t0);

function renderFrame(g, t) {
  g.save();
  g.clearRect(0, 0, W, H);
  let r = null;
  for (const reg of regions) {
    if (t >= reg.t0 && t < reg.t1) {
      r = reg;
      break;
    }
  }
  if (!r && regions.length) r = regions[regions.length - 1];
  if (r) {
    g.save();
    try {
      r.fn(g, t);
    } catch (e) {
      console.error('frame error t=' + t.toFixed(2), e.stack);
      g.fillStyle = '#200';
      g.fillRect(0, 0, W, H);
    }
    g.restore();
  }
  // global film finish
  E.grain(g, t, 0.055);
  E.vignette(g, 0.4);
  g.restore();
}

module.exports = { renderFrame, regions, T, BAR };

if (require.main === module) {
  const m = require('./main.cjs');
  m.runCli();
}
