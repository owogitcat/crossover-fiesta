// Record or check the level-3 engine state hashes for every existing character.
// The baseline is captured before the Youmu engine changes, then compared after.
//   node tools/youmu-baseline.mjs --write
//   node tools/youmu-baseline.mjs
import fs from 'node:fs';
import { makeSim, loadPack, ScriptInput, hashState, defaultScript } from './headless.mjs';

const IDS = ['reimu', 'marisa', 'patchouli', 'cirno', 'alice', 'remilia'];
const FRAMES = 600;
const out = {};
for (const id of IDS) {
  const game = makeSim(loadPack(id), loadPack('mannequin'));
  const a = new ScriptInput(defaultScript(0));
  const b = new ScriptInput(defaultScript(29));
  for (let f = 0; f < FRAMES; f++) {
    game.step(a, b);
    if (game.ended) break;
  }
  out[id] = hashState(game, FRAMES);
  console.log(id.padEnd(10), out[id], 'hits', game.stats.hits, 'dmg', game.stats.damage, 'state', game.p1.state, game.p2.state);
}
const file = new URL('./youmu-baseline.json', import.meta.url);
if (process.argv.includes('--write')) {
  fs.writeFileSync(file, JSON.stringify(out, null, 2));
  console.log('wrote baseline');
} else {
  const want = JSON.parse(fs.readFileSync(file, 'utf8'));
  let bad = 0;
  for (const id of IDS) if (want[id] !== out[id]) { bad++; console.log('CHANGED', id, want[id], '->', out[id]); }
  console.log(bad ? `FAIL ${bad} character(s) changed` : 'PASS existing character state hashes unchanged');
  process.exit(bad ? 1 : 0);
}
