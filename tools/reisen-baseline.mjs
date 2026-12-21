// Record or check the engine state hashes for every existing character.
// Captured before the Reisen engine changes, then compared after.
//   node tools/reisen-baseline.mjs --write
//   node tools/reisen-baseline.mjs
import fs from 'node:fs';
import { makeSim, loadPack, ScriptInput, hashState, defaultScript } from './headless.mjs';
import { AIInput } from '../src/ai.js';

const IDS = ['reimu', 'marisa', 'patchouli', 'cirno', 'alice', 'remilia', 'youmu', 'meiling', 'yuuka', 'suika'];
const FRAMES = 600;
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
  console.log(id.padEnd(10), out[id + ':script'], out[id + ':ai'], 'hits', game.stats.hits, 'dmg', game.stats.damage);
}
const file = new URL('./reisen-baseline.json', import.meta.url);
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
