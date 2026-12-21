// Record or check the engine state hashes for every existing character.
// Captured before the Mokou engine changes, then compared after.
//   node tools/engine-baseline.mjs --write
//   node tools/engine-baseline.mjs
import fs from 'node:fs';
import { makeSim, loadPack, ScriptInput, hashState, defaultScript } from './headless.mjs';
import { AIInput } from '../src/ai.js';

const IDS = ['reimu', 'marisa', 'patchouli', 'cirno', 'alice', 'remilia', 'youmu', 'meiling', 'yuuka', 'suika', 'reisen'];
const FRAMES = 720;
const out = {};
for (const id of IDS) {
  // 1. Scripted match: every button and special input in the default script.
  const game = makeSim(loadPack(id), loadPack('mannequin'));
  const a = new ScriptInput(defaultScript(0));
  const b = new ScriptInput(defaultScript(29));
  for (let f = 0; f < FRAMES; f++) {
    game.step(a, b);
    if (game.ended) break;
  }
  out[id + ':script'] = hashState(game, FRAMES);
  // 2. CPU match against the mannequin, seeded, to cover the AI paths.
  const g2 = makeSim(loadPack(id), loadPack('mannequin'), { seed: 7 });
  const ai = new AIInput(g2, g2.p1, g2.p2, 1);
  for (let f = 0; f < 240; f++) {
    g2.step(ai, null);
    if (g2.ended) break;
  }
  out[id + ':ai'] = hashState(g2, 240);
  // 3. CPU mirror match for extra coverage of the AI read paths.
  const g3 = makeSim(loadPack(id), loadPack(id), { seed: 13 });
  const ai3a = new AIInput(g3, g3.p1, g3.p2, 2);
  const ai3b = new AIInput(g3, g3.p2, g3.p1, 2);
  for (let f = 0; f < 240; f++) {
    g3.step(ai3a, ai3b);
    if (g3.ended) break;
  }
  out[id + ':mirror'] = hashState(g3, 240);
  console.log(id.padEnd(10), out[id + ':script'].slice(0, 10), out[id + ':ai'].slice(0, 10), out[id + ':mirror'].slice(0, 10), 'hits', game.stats.hits, 'dmg', game.stats.damage);
}
const file = new URL('./engine-baseline.json', import.meta.url);
if (process.argv.includes('--write')) {
  fs.writeFileSync(file, JSON.stringify(out, null, 2));
  console.log('wrote baseline');
} else {
  const want = JSON.parse(fs.readFileSync(file, 'utf8'));
  let bad = 0;
  for (const k of Object.keys(want)) {
    if (want[k] !== out[k]) {
      bad++;
      console.log('CHANGED', k, want[k], '->', out[k]);
    }
  }
  console.log(bad ? `FAIL ${bad} hash(es) changed` : 'PASS existing character state hashes unchanged');
  process.exit(bad ? 1 : 0);
}
