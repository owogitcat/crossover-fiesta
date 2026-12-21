// Generic character states, driven by character.json `states`.
//
// A state is a once-per-round mode with a trigger, a freeze, modifiers and
// replaced moves. Nothing here names a character: any pack can list a state.
//
//   "states": [{
//     "id": "phoenix", "name": "NOT OVER YET", "oncePerRound": true,
//     "trigger": { "healthPct": 0.30, "when": ["hitstunEnd", "blockstunEnd", "wakeup"], "freeze": 20 },
//     "duration": "round",
//     "activation": { "meter": 100, "banner": "NOT OVER YET", "bannerSub": "...", "color": "#ffd25e", "cue": "expL" },
//     "mods": {
//       "damageMul": 1.2, "meterGainMul": 1.25, "parkourCooldownMul": 0.5, "flowBonus": 4,
//       "statusCap": { "burn": 4 }, "statusTickMul": { "burn": 1.5 }
//     },
//     "replaceMoves": { "SP3": "SP3_PHOENIX" }
//   }]
//
// Rules:
//  - The state arms the first time the fighter's health is at or below
//    `healthPct` (never on a lethal hit). It activates when she next leaves
//    hitstun or blockstun, or on knockdown wakeup, never in the middle of a
//    combo. If a cinematic, super flash or focus hold is running, activation
//    waits for the next free frame.
//  - Both fighters freeze for `freeze` frames; when the freeze ends the fight
//    resumes in neutral. The state gives no invulnerability.
//  - It lasts until the end of the round and does not carry into the next
//    one (a new round builds new fighters). A KO, a time-up, a double KO or
//    a round end clears every armed and active state.
//  - In practice modes, refilling the dummy's health resets its states.

import { MAX_METER } from './config.js';
import { profileEvent } from './vfx-profile.js';
import { sfx } from './audio.js';

export function stateDefsOf(char) {
  const raw = char && char.states;
  if (Array.isArray(raw)) return raw.filter((s) => s && s.id);
  if (raw && typeof raw === 'object') {
    if (raw.id) return [raw];
    return Object.keys(raw)
      .filter((k) => raw[k] && typeof raw[k] === 'object')
      .map((k) => ({ id: k, ...raw[k] }));
  }
  return [];
}

export function hasStates(f) {
  return !!(f && f.stateDefs && f.stateDefs.length);
}

// True while the given state is active on this fighter.
export function stateActive(f, id) {
  return !!(f && f.activeStates && f.activeStates[id]);
}

// Multiplicative modifier from every active state (default 1).
export function stateModMul(f, key, fallback = 1) {
  let v = fallback;
  if (!f || !f.stateDefs || !f.stateDefs.length) return v;
  for (const def of f.stateDefs) {
    if (!f.activeStates[def.id]) continue;
    const m = def.mods;
    if (m && typeof m[key] === 'number') v *= m[key];
  }
  return v;
}

// Additive modifier from every active state (default 0).
export function stateModAdd(f, key, fallback = 0) {
  let v = fallback;
  if (!f || !f.stateDefs || !f.stateDefs.length) return v;
  for (const def of f.stateDefs) {
    if (!f.activeStates[def.id]) continue;
    const m = def.mods;
    if (m && typeof m[key] === 'number') v += m[key];
  }
  return v;
}

// Per-status modifier: mods[key] is a map { <statusId>: number } (default 1).
export function stateStatusMod(f, key, id, fallback = 1) {
  let v = fallback;
  if (!f || !f.stateDefs || !f.stateDefs.length) return v;
  for (const def of f.stateDefs) {
    if (!f.activeStates[def.id]) continue;
    const m = def.mods;
    // A key that ends in "Cap" is an absolute override (the higher value
    // wins); every other key is a multiplier.
    if (m && m[key] && typeof m[key][id] === 'number') {
      v = /Cap$/.test(key) ? Math.max(v, m[key][id]) : v * m[key][id];
    }
  }
  return v;
}

// The move id that replaces `id` while a state is active, or null.
export function stateReplaceMove(f, id) {
  if (!f || !f.stateDefs || !f.stateDefs.length) return null;
  for (const def of f.stateDefs) {
    if (!f.activeStates[def.id]) continue;
    const rep = def.replaceMoves && def.replaceMoves[id];
    if (rep) return rep;
  }
  return null;
}

// Arm every state whose health threshold is met (never at 0 HP).
export function armStates(f) {
  if (!hasStates(f)) return false;
  let armed = false;
  for (const def of f.stateDefs) {
    if (f.stateUsed[def.id] || f.activeStates[def.id] || f.stateArmed[def.id]) continue;
    const tr = def.trigger || {};
    const pct = tr.healthPct === undefined ? 0.3 : tr.healthPct;
    if (f.health > 0 && f.health / Math.max(1, f.maxHealth) <= pct + 1e-9) {
      f.stateArmed[def.id] = true;
      armed = true;
    }
  }
  return armed;
}

// Why: the state cannot start right now (a cinematic or a freeze owns the
// fight). It stays pending and starts on the next free frame.
function blockedNow(game) {
  if (!game) return false;
  if (game.mode !== 'fight' && game.mode !== 'training' && game.mode !== 'tutorial' && game.mode !== 'arcade' && game.mode !== 'twop' && game.mode !== 'versus') return true;
  if (game.cinematic) return true;
  if (game.focus) return true;
  if (game.liveSupers && typeof game.liveSupers.anyFlash === 'function' && game.liveSupers.anyFlash()) return true;
  return false;
}

// A transition happened (hitstunEnd / blockstunEnd / wakeup). Start the state
// if it is armed and nothing is holding the screen.
export function tryActivateState(f, opp, game, when) {
  if (!hasStates(f)) return false;
  armStates(f);
  for (const def of f.stateDefs) {
    if (!f.stateArmed[def.id] || f.stateUsed[def.id] || f.activeStates[def.id]) continue;
    const tr = def.trigger || {};
    const list = Array.isArray(tr.when) ? tr.when : ['hitstunEnd', 'blockstunEnd', 'wakeup'];
    if (!list.includes(when)) continue;
    if (!eligible(f, opp, game)) continue;
    if (blockedNow(game)) {
      f.statePending = { id: def.id, when };
      continue;
    }
    activateState(f, opp, game, def, when);
    return true;
  }
  return false;
}

function eligible(f, opp, game) {
  if (f.state === 'ko' || f.health <= 0) return false;
  if (!opp) return true;
  // Never in the middle of a combo or while the round is over.
  if (opp.state === 'ko') return false;
  if (f.state === 'hitstun' || f.state === 'launched' || f.state === 'blockstun' || f.state === 'grabbed' || f.state === 'knockdown' || f.state === 'cinematic') return false;
  if (opp.state === 'cinematic') return false;
  return true;
}

// Called on live frames: a pending activation starts as soon as the screen is
// free and the fighter is back in a neutral state.
export function tickStatePending(f, opp, game) {
  if (!f.statePending) return false;
  if (f.state === 'ko' || (opp && opp.state === 'ko')) {
    f.statePending = null;
    return false;
  }
  if (blockedNow(game)) return false;
  if (!eligible(f, opp, game)) return false;
  const def = f.stateDefs.find((d) => d.id === f.statePending.id);
  const when = f.statePending.when;
  f.statePending = null;
  if (!def || f.stateUsed[def.id] || f.activeStates[def.id]) return false;
  activateState(f, opp, game, def, when);
  return true;
}

export function activateState(f, opp, game, def, when) {
  f.stateArmed[def.id] = false;
  f.stateUsed[def.id] = true;
  f.activeStates[def.id] = true;
  f.stateSince[def.id] = game ? game.frame || 0 : 0;
  const act = def.activation || {};
  const color = act.color || (f.char.theme && f.char.theme.glow) || '#ffd25e';
  // + meter on activation: an exact amount, not scaled by meter gain.
  const meter = act.meter === undefined ? 0 : act.meter;
  if (meter > 0) f.meter = Math.min(MAX_METER, f.meter + meter);
  // Both fighters freeze for the activation beat.
  const freeze = Math.max(0, Math.round((def.trigger && def.trigger.freeze) || act.freeze || 0));
  if (freeze > 0) {
    f.hitstop = Math.max(f.hitstop || 0, freeze);
    if (opp) opp.hitstop = Math.max(opp.hitstop || 0, freeze);
    // One pending frame: on the first live frame after the freeze both
    // fighters resume in neutral.
    f.stateFreeze = 1;
  }
  if (act.banner !== false) {
    const text = act.banner || def.name || def.id.toUpperCase();
    if (game && game.setBanner) game.setBanner(text, act.bannerSub || '', act.bannerFrames || 40, act.bannerColor || color, act.bannerScale || 3);
  }
  if (game && game.vfx) {
    game.vfx.ring(f.x, (f.y || 0) + 52, color, 96);
    game.vfx.ring(f.x, (f.y || 0) + 52, '#ffffff', 58);
    game.vfx.burst(f.x, (f.y || 0) + 52, 30, color);
    if (game.camera && game.camera.shake) game.camera.shake(6, 16);
    if (game.vfx.impactFrame) game.vfx.impactFrame(color, act.flash === undefined ? 0.28 : act.flash);
  }
  if (act.cue !== null) {
    try {
      sfx.special(act.cue || 'expL', f);
      if (act.voice) sfx.voice(act.voice, f);
    } catch (err) {
      /* audio is optional in headless runs */
    }
  }
  profileEvent(game, f, 'stateActivate', { state: def, when, color });
  return true;
}

// Live-frame bookkeeping: the activation freeze ends into neutral, and the
// state's aura hook runs.
export function tickStates(f, opp, game) {
  if (!hasStates(f)) return;
  if (f.stateFreeze > 0) {
    f.stateFreeze--;
    if (f.stateFreeze === 0) {
      // Play resumes in neutral.
      if (f.state !== 'ko' && f.state !== 'cinematic') {
        f.move = null;
        f.state = f.grounded ? 'idle' : 'air';
        f.stateFrame = 0;
        f.vx = 0;
        f.vy = f.grounded ? 0 : f.vy;
      }
      if (opp && opp.state !== 'ko' && opp.state !== 'cinematic' && opp.state !== 'hitstun' && opp.state !== 'launched' && opp.state !== 'grabbed') {
        opp.move = null;
        opp.throwVictim = null;
        opp.state = opp.grounded ? 'idle' : 'air';
        opp.stateFrame = 0;
        opp.vx = 0;
        if (opp.grounded) opp.vy = 0;
      }
    }
  }
  if (f.stateFreeze > 0 || f.state === 'ko') return;
  let any = false;
  for (const def of f.stateDefs) if (f.activeStates[def.id]) any = true;
  if (!any) return;
  profileEvent(game, f, 'stateTick', {});
}

// KO, time-up and round end: nothing stays armed or active.
export function clearStatesRound(f) {
  if (!f || !f.stateDefs) return;
  for (const def of f.stateDefs) {
    f.stateArmed[def.id] = false;
    f.activeStates[def.id] = false;
  }
  f.statePending = null;
  f.stateFreeze = 0;
}

// Practice modes: when health is refilled, the state can be tried again.
export function resetStatesPractice(f) {
  if (!f || !f.stateDefs) return;
  for (const def of f.stateDefs) {
    f.stateArmed[def.id] = false;
    f.activeStates[def.id] = false;
    f.stateUsed[def.id] = false;
  }
  f.statePending = null;
  f.stateFreeze = 0;
}
