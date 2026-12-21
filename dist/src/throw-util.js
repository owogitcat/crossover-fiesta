// Shared throw-tech break: both fighters slide 40 px apart and spend 20
// frames neutral, with no damage. Used by the grab window and by the
// simultaneous-throw check.

import { sfx } from './audio.js';
import { trace } from './debug.js';

export function throwTechBreak(attacker, defender, game) {
  if (!attacker || !defender) return false;
  const dir = attacker.facing >= 0 ? 1 : -1;
  defender.grabbedBy = null;
  attacker.grabbedFoe = null;
  defender.grabSeq = null;
  attacker.throwVictim = null;
  attacker.throwSeq = null;
  // Both slide apart 40 px (each moves 40 px away from the other).
  attacker.x -= dir * 40;
  defender.x += dir * 40;
  attacker.clampX();
  defender.clampX();
  for (const f of [attacker, defender]) {
    f.state = 'landing';
    f.stateFrame = 0;
    f.landTimer = 20;
    f.move = null;
    f.moveFrame = 0;
    f.vx = 0;
    f.vy = 0;
    f.connected = false;
    f.grabbedFoe = null;
    f.grabbedBy = null;
    f.grabSeq = null;
  }
  if (game && game.vfx) {
    const mx = (attacker.x + defender.x) / 2;
    game.vfx.cloudPuff(mx, 48, dir, { size: 0.8, bits: 2, dur: 20 });
    game.vfx.comicText(mx, 114, 'TECH!', '#9fe8ff', { scale: 2, dur: 30, hold: 3 });
    game.vfx.ring(mx, 50, '#bfefff', 46);
    game.vfx.ring(mx, 50, '#ffffff', 26);
  }
  if (game && game.camera) game.camera.shake(2, 5);
  sfx.special('techCue', attacker);
  trace.log('THROW', `TECH by ${defender.side} (both slide 40px apart, 20f neutral)`);
  return true;
}
