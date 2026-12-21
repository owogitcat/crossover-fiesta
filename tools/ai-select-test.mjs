// CPU fairness and the VS CPU character pick.
// Run: node tools/ai-select-test.mjs
import fs from 'node:fs';
import { SelectScreen } from '../src/menus.js';
import { makeSim, loadPack, ScriptInput } from './headless.mjs';
import { AIInput } from '../src/ai.js';
import { MAX_DRIVE } from '../src/config.js';
import { trace } from '../src/debug.js';
import { mulberry32 } from '../src/util.js';

let fails = 0;
function check(ok, label) {
  console.log(`${ok ? '  ok  ' : '  FAIL'} ${label}`);
  if (!ok) fails++;
}

// ------------------------------------------------------------------ select screen
const IDS = ['reimu', 'marisa', 'patchouli', 'cirno', 'alice', 'remilia', 'youmu', 'meiling', 'yuuka'];
function fakeGame() {
  const roster = IDS.map((id) => ({ id, name: id.toUpperCase(), tag: id }));
  return {
    roster,
    settings: { p1Char: 'reimu', p2Char: 'marisa', p1Color: 0, p2Color: 0 },
    charById(id) { return roster.find((c) => c.id === id) || roster[0]; },
    showMenu() { this.menuShown = (this.menuShown || 0) + 1; },
    showStage() { this.stageShown = (this.stageShown || 0) + 1; },
    startArcade() { this.arcade = true; },
    startCharTutorial() { this.tutorial = true; },
  };
}
const IDLE = { pressed: () => false, pointer: null };
const KEY = (name) => ({ pressed: (k) => k === name, pointer: null });
function until(sc, game, pred, cap = 100) {
  let n = 0;
  while (!pred() && n++ < cap) sc.update(game, IDLE);
  return n;
}

{
  // VS CPU: P1 picks, then the same player picks the CPU fighter.
  const g = fakeGame();
  const sc = new SelectScreen(g, 'versus');
  sc.update(g, KEY('right'));
  sc.update(g, KEY('right')); // patchouli
  sc.update(g, KEY('L'));
  check(g.settings.p1Char === 'patchouli' && sc.phase === 'lock', 'P1 pick sets the player fighter and locks');
  until(sc, g, () => sc.phase !== 'lock');
  check(sc.phase === 'cpuPick', 'VS CPU opens the CPU fighter pick after P1 locks');
  check(g.settings.p2Char === 'cirno', 'the CPU cursor starts on the next fighter as the default');
  sc.update(g, KEY('down')); // cirno (3) -> meiling (7)
  check(sc.slot === 7, 'the CPU cursor moves with the same controls');
  sc.update(g, KEY('L'));
  check(g.settings.p2Char === 'meiling', 'the player chooses the CPU fighter');
  until(sc, g, () => sc.phase !== 'lock');
  check(sc.phase === 'cpu', 'the CPU lock-in animation runs');
  until(sc, g, () => sc.phase === 'done', 200);
  check(sc.phase === 'done' && g.settings.p2Char === 'meiling', 'the CPU keeps the chosen fighter after the lock');
  check(g.settings.p1Char === 'patchouli', 'the player fighter is unchanged');
  until(sc, g, () => !!g.stageShown, 200);
  check(!!g.stageShown, 'stage select opens after both picks');
}

{
  // Back in the CPU pick returns to the P1 pick, not the main menu.
  const g = fakeGame();
  const sc = new SelectScreen(g, 'versus');
  sc.update(g, KEY('L')); // reimu
  until(sc, g, () => sc.phase !== 'lock');
  check(sc.phase === 'cpuPick', 'CPU pick opens for Reimu');
  sc.update(g, KEY('right'));
  sc.update(g, KEY('escape'));
  check(sc.phase === 'p1' && !g.menuShown, 'back returns to the P1 pick and keeps the menu open');
  check(sc.slot === 0, 'the cursor returns to the P1 fighter');
  sc.update(g, KEY('right'));
  sc.update(g, KEY('L'));
  until(sc, g, () => sc.phase !== 'lock');
  check(sc.phase === 'cpuPick', 'P1 can pick again and choose the CPU fighter');
}

{
  // The CPU can mirror the player fighter.
  const g = fakeGame();
  const sc = new SelectScreen(g, 'versus');
  sc.update(g, KEY('L')); // reimu; CPU starts on marisa
  until(sc, g, () => sc.phase !== 'lock');
  sc.update(g, KEY('left')); // wraps back to reimu
  check(sc.slot === 0, 'the CPU cursor can return to the player fighter');
  sc.update(g, KEY('L'));
  until(sc, g, () => sc.phase === 'done', 200);
  check(g.settings.p2Char === 'reimu', 'the CPU can mirror the player fighter');
}

{
  // 2P, arcade and training keep their old flows.
  const g2 = fakeGame();
  const s2 = new SelectScreen(g2, 'twop');
  s2.update(g2, KEY('L'));
  until(s2, g2, () => s2.phase !== 'lock');
  check(s2.phase === 'p2', '2P still goes to the P2 pick');
  s2.update(g2, KEY('right'));
  s2.update(g2, KEY('L'));
  until(s2, g2, () => s2.phase === 'done', 200);
  check(g2.settings.p2Char === 'patchouli', '2P pick still sets the P2 fighter');

  const ga = fakeGame();
  const sa = new SelectScreen(ga, 'arcade');
  sa.update(ga, KEY('L'));
  until(sa, ga, () => sa.phase !== 'lock');
  check(sa.phase === 'cpu', 'arcade keeps the automatic rival pick');
  until(sa, ga, () => sa.phase === 'done', 200);
  check(ga.settings.p2Char === 'marisa', 'arcade rival is still the next ladder fighter');

  const gt = fakeGame();
  const st = new SelectScreen(gt, 'training');
  st.update(gt, KEY('L'));
  until(st, gt, () => st.phase !== 'lock');
  check(st.phase === 'cpu', 'training keeps the automatic dummy pick');
}

// ------------------------------------------------------------------ AI fairness
{
  const aiSrc = fs.readFileSync('src/ai.js', 'utf8');
  check(/swingReactAt/.test(aiSrc) && /gateWinPunish/.test(aiSrc), 'ai.js has a swing reaction read and a counter-window guess');
  check(!/Math\.random\(\) < 0\.05 \+ \(this\.level - 1\) \* 0\.04/.test(aiSrc), 'ai.js has no per-frame block roll on the first frames of an attack');
}

{
  // Level 1 CPU versus a player pressing a slow heavy (Patchouli 5H, 14f
  // startup) at close range. Blocks must come after a reaction delay, and
  // must not stop every swing.
  const seed = 4242;
  Math.random = mulberry32(seed);
  const g = makeSim(loadPack('patchouli'), loadPack('marisa'), { seed });
  const ai = new AIInput(g, g.p2, g.p1, 1);
  const human = new ScriptInput((f, game) => {
    game.p1.x = game.p2.x - 58;
    game.p1.facing = 1;
    if (game.p1.state === 'idle' && f % 48 === 1) return { press: ['H'] };
    return {};
  });
  let prevState = g.p1.state;
  let swingStart = -1;
  let prevBt = 0;
  let swings = 0;
  let blocks = 0;
  let minDelay = 999;
  for (let f = 0; f < 3000; f++) {
    ai.update();
    g.step(human, ai);
    if (g.p1.state === 'attack' && prevState !== 'attack') {
      swings++;
      swingStart = f;
    }
    if (ai.blockTimer > prevBt + 4) {
      blocks++;
      if (swingStart >= 0) minDelay = Math.min(minDelay, f - swingStart);
    }
    prevState = g.p1.state;
    prevBt = ai.blockTimer;
  }
  check(swings >= 8, `the CPU sees several swings (${swings})`);
  check(blocks > 0 && blocks < swings * 0.75, `the normal CPU does not block every swing (${blocks}/${swings})`);
  check(minDelay >= 8, `the first block comes after a human-like reaction delay (${minDelay} frames)`);
}

{
  // Panic burst is one guess per stun, not a roll every frame.
  const logs = [];
  const prevSink = trace.sink;
  trace.sink = (k, t) => { if (k === 'AI' && /PANIC BURST/.test(t)) logs.push(t); };
  const g = makeSim(loadPack('reimu'), loadPack('marisa'), { seed: 991 });
  const ai = new AIInput(g, g.p2, g.p1, 1);
  const human = new ScriptInput((f, game) => {
    game.p1.x = game.p2.x - 50;
    game.p1.facing = 1;
    game.p2.drive = MAX_DRIVE;
    if (game.p1.state === 'idle' && f % 30 === 1) return { press: ['M'] };
    return {};
  });
  let stuns = 0;
  let prev = g.p2.state;
  for (let f = 0; f < 1600; f++) {
    ai.update();
    g.step(human, ai);
    if (g.p2.state === 'hitstun' && prev !== 'hitstun') stuns++;
    prev = g.p2.state;
  }
  trace.sink = prevSink;
  check(stuns >= 8, `the CPU is put in hitstun many times (${stuns})`);
  check(logs.length <= Math.floor(stuns * 0.25), `panic burst is rare on the normal CPU (${logs.length} bursts in ${stuns} stuns)`);
}

console.log(fails ? `FAIL: ${fails} check(s) failed` : 'PASS: CPU fairness reads and the VS CPU fighter pick work');
process.exit(fails ? 1 : 0);
