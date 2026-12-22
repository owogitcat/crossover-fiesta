// Every roster character has its own Drive Rush paint palette.
// Run: node tools/drive-rush-test.mjs
// The palette lives in each pack as theme.driveRush: main / hot / deep / light /
// accent / dark. VFX resolve it, and the Fighter passes it to its dash trails.
import fs from 'node:fs';
import { VFX, resolvePaintPalette } from '../src/vfx.js';
import { makeSim, loadPack } from './headless.mjs';

let fails = 0;
function check(ok, label) {
  console.log(`${ok ? '  ok  ' : '  FAIL'} ${label}`);
  if (!ok) fails++;
}

const STOPS = ['main', 'hot', 'deep', 'light', 'accent', 'dark'];
const index = JSON.parse(fs.readFileSync('characters/index.json', 'utf8'));
const packs = {};
const mains = new Map();
for (const id of index.characters) {
  const pack = JSON.parse(fs.readFileSync(`characters/touhou/${id}/character.json`, 'utf8'));
  packs[id] = pack;
  const pal = pack.theme && pack.theme.driveRush;
  const okShape =
    !!pal &&
    STOPS.every((k) => typeof pal[k] === 'string' && /^#[0-9a-f]{6}$/i.test(pal[k])) &&
    Object.keys(pal).length === STOPS.length;
  check(okShape, `${id}: theme.driveRush has the six hex colours`);
  if (pal && pal.main) {
    const key = pal.main.toLowerCase();
    check(!mains.has(key), `${id}: main colour ${pal.main} is unique${mains.has(key) ? ` (also ${mains.get(key)})` : ''}`);
    mains.set(key, id);
  }
}

// A missing palette falls back to the shared rush palette; a partial one keeps
// the shared stops it does not list.
const rush = resolvePaintPalette('rush');
check(resolvePaintPalette(null) === rush, 'no palette resolves to the shared rush palette');
check(resolvePaintPalette('nope') === rush, 'an unknown palette key resolves to the shared rush palette');
const part = resolvePaintPalette({ main: '#123456' });
check(part.main === '#123456' && part.hot === rush.hot, 'a partial palette keeps the other shared stops');

// VFX colour plumbing: trail, burst paint, ribbons, ring and chips.
const vfx = new VFX();
const reimuPal = packs.reimu.theme.driveRush;
vfx.driveRushTrail(100, 30, 1, 1, reimuPal);
check(vfx.rushes[0].pal.main === reimuPal.main && vfx.rushes[0].pal.light === reimuPal.light, 'driveRushTrail uses the character palette');
vfx.rushes.length = 0;
vfx.paint.length = 0;
vfx.rings.length = 0;
vfx.particles.length = 0;
vfx.driveRushBurst(100, 30, 1, 1, reimuPal);
check(vfx.paint[0].pal.main === reimuPal.main, 'driveRushBurst paint splash uses the character palette');
check(vfx.rushes[0].pal.deep === reimuPal.deep, 'driveRushBurst ribbons use the character palette');
check(vfx.rings[0].color === reimuPal.light, 'driveRushBurst ring uses the character light colour');
check(vfx.particles.some((p) => p.color === reimuPal.hot), 'driveRushBurst chips use the character hot colour');
vfx.rushes.length = 0;
vfx.driveRushTrail(100, 30, 1, 1);
check(vfx.rushes[0].pal === rush, 'driveRushTrail without a palette uses the shared rush palette');

// The Fighter passes its pack palette to the dash trail and afterimage.
{
  const g = makeSim(loadPack('reimu'), loadPack('mannequin'));
  const calls = [];
  g.vfx = new Proxy({}, {
    get(t, k) {
      return (...args) => calls.push([String(k), args]);
    },
  });
  g.p1.startDash('forward');
  for (let f = 0; f < 4; f++) g.step(null, null);
  const trails = calls.filter(([k]) => k === 'driveRushTrail');
  check(trails.length > 0, 'Reimu dash emits drive rush trails');
  check(trails.every(([, a]) => a[4] && a[4].main === reimuPal.main), 'Reimu dash trail carries her driveRush palette');
  const tints = calls.filter(([k]) => k === 'afterimage').map(([, a]) => a[1] && a[1].tint);
  check(tints.length > 0 && tints.every((c) => c === reimuPal.accent), 'Reimu dash afterimage tint uses her accent colour');
  const rings = calls.filter(([k]) => k === 'ring');
  check(rings.some(([, a]) => a[2] === reimuPal.accent), 'Reimu dash start ring uses her accent colour');
}

console.log(fails ? `FAIL: ${fails} check(s) failed` : 'PASS: every character has a unique drive rush palette, wired into the dash paint');
process.exit(fails ? 1 : 0);
