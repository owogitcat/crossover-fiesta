// Drive Burst cannot escape a super attack. Run: node tools/burst-super-test.mjs
// A clean hit from a super move, a super shot or a super plant volley sets
// Fighter.superHit on the victim until their stun ends; stunTick refuses Burst
// while it is set. Normal combos still allow Burst.
import { makeSim, loadPack, ScriptInput } from './headless.mjs';
import { MAX_DRIVE } from '../src/config.js';

let fails = 0;
function check(ok, label) {
  console.log(`${ok ? '  ok  ' : '  FAIL'} ${label}`);
  if (!ok) fails++;
}

const man = loadPack('mannequin');
// The victim presses DRIVE every frame of grounded hitstun. The log records
// presses made while the super lock is on, and any Burst that comes from one.
const mash = { lockedPresses: 0, fromLocked: 0, fromFree: 0, lastPressLocked: false };
const mashD = new ScriptInput((f, game) => {
  mash.lastPressLocked = false;
  const me = game && game.p2;
  if (!me || me.state !== 'hitstun' || !me.grounded) return {};
  if (me.superHit) {
    mash.lockedPresses++;
    mash.lastPressLocked = true;
  }
  return { press: ['D'] };
});
const burstStarted = (f) => f.state === 'attack' && f.move && f.move.id === 'BURST';
function stepMash(g) {
  g.step(null, mashD);
  if (burstStarted(g.p2)) {
    if (mash.lastPressLocked) mash.fromLocked++;
    else mash.fromFree++;
  }
}
function resetLog() {
  mash.lockedPresses = 0;
  mash.fromLocked = 0;
  mash.fromFree = 0;
  mash.lastPressLocked = false;
}

// 1. Control: a normal hit can still be burst, and the lock stays off.
{
  resetLog();
  const g = makeSim(loadPack('youmu'), man);
  g.p1.x = 450;
  g.p2.x = 500;
  g.p2.drive = MAX_DRIVE;
  g.p1.startMove('5H');
  let lockedFrames = 0;
  for (let f = 0; f < 60; f++) {
    stepMash(g);
    if (g.p2.superHit) lockedFrames++;
  }
  check(lockedFrames === 0, 'a normal hit does not set the super lock');
  check(mash.fromFree > 0, 'DRIVE BURST still escapes a normal combo');
  check(mash.fromLocked === 0 && g.p2.drive < MAX_DRIVE, 'the burst spends drive on a normal combo');
}

// 2. Melee multi-hit super: Youmu SP1.
{
  resetLog();
  const g = makeSim(loadPack('youmu'), man);
  g.p1.x = 450;
  g.p2.x = 505;
  g.p2.drive = MAX_DRIVE;
  g.p1.startMove('SP1');
  let lockedFrames = 0;
  let lastLocked = -1;
  for (let f = 0; f < 400; f++) {
    stepMash(g);
    if (g.p2.superHit) { lockedFrames++; lastLocked = f; }
  }
  check(lockedFrames > 0 && mash.lockedPresses > 0, `Youmu SP1 locks Burst while it hits (${lockedFrames} frames, ${mash.lockedPresses} DRIVE presses refused)`);
  check(mash.fromLocked === 0 && g.p2.drive === MAX_DRIVE, 'no burst and no drive spent during Youmu SP1');
  check(lastLocked >= 0 && lastLocked < 399 && !g.p2.superHit, 'the lock clears when the super stun ends');
}

// 3. Super plant volley: Yuuka SP1 (Flower Season).
{
  resetLog();
  const g = makeSim(loadPack('yuuka'), man);
  g.p1.x = 330;
  g.p2.x = 480;
  g.p2.drive = MAX_DRIVE;
  g.p1.startMove('SP1');
  let lockedFrames = 0;
  for (let f = 0; f < 100; f++) {
    stepMash(g);
    if (g.p2.superHit) lockedFrames++;
  }
  check(lockedFrames > 0 && mash.lockedPresses > 0, `Yuuka SP1 flower volley locks Burst while it hits (${lockedFrames} frames, ${mash.lockedPresses} DRIVE presses refused)`);
  check(mash.fromLocked === 0, 'no burst out of the Yuuka SP1 volley');
}

// 4. Super wave: Yuuka SP2 (Garden Overgrowth).
{
  resetLog();
  const g = makeSim(loadPack('yuuka'), man);
  g.p1.x = 300;
  g.p2.x = 520;
  g.p2.drive = MAX_DRIVE;
  g.p1.startMove('SP2');
  let lockedFrames = 0;
  for (let f = 0; f < 140; f++) {
    stepMash(g);
    if (g.p2.superHit) lockedFrames++;
  }
  check(lockedFrames > 0 && mash.lockedPresses > 0, `Yuuka SP2 wave locks Burst while it hits (${lockedFrames} frames, ${mash.lockedPresses} DRIVE presses refused)`);
  check(mash.fromLocked === 0 && g.p2.drive === MAX_DRIVE, 'no burst and no drive spent during the Yuuka SP2 wave');
}

// 5. Super shot: Patchouli SP1 (Arcane Beam).
{
  resetLog();
  const g = makeSim(loadPack('patchouli'), man);
  g.p1.x = 300;
  g.p2.x = 540;
  g.p2.drive = MAX_DRIVE;
  g.p1.startMove('SP1');
  let lockedFrames = 0;
  for (let f = 0; f < 140; f++) {
    stepMash(g);
    if (g.p2.superHit) lockedFrames++;
  }
  check(lockedFrames > 0 && mash.lockedPresses > 0, `Patchouli SP1 beam locks Burst while it hits (${lockedFrames} frames, ${mash.lockedPresses} DRIVE presses refused)`);
  check(mash.fromLocked === 0 && g.p2.drive === MAX_DRIVE, 'no burst and no drive spent during the Patchouli SP1 beam');
}

console.log(fails ? `FAIL: ${fails} check(s) failed` : 'PASS: burst is locked during supers and still works on normal hits');
process.exit(fails ? 1 : 0);
