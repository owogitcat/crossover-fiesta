// Generic status effects, driven entirely by character.json.
//
//   "statuses": [
//     { "id": "chill", "name": "CHILL", "color": "#bfefff", "max": 3,
//       "duration": 300,
//       "onFull": { "effect": "freeze", "frames": 36, "immune": 180 } },
//     { "id": "burn", "name": "BURN", "kind": "dot", "color": "#ff8a3c",
//       "max": 3, "duration": 240, "every": 20, "dmg": 5, "minHealth": 1 }
//   ]
//
// A hit adds stacks with "status": ["chill", 1]. At max stacks the onFull
// effect runs. A frozen fighter breaks free on the next hit, or when the
// freeze timer runs out, and then cannot be frozen again until the immunity
// window ends. That window is what keeps freeze from becoming a lock.
//
// A "dot" status (damage over time) works differently, all from its data:
//  - stacks share one timer; every new stack refreshes it, and all stacks
//    expire together when it runs out;
//  - every `every` frames it deals `dmg` per stack. It ignores combo scaling,
//    causes no hit-stop and no stun, adds no combo hit, and stops at
//    `minHealth` HP (so a burn with minHealth 1 never finishes a round);
//  - blocked hits never add it (the hit code only applies statuses on a clean
//    hit);
//  - `consumeStatus` takes every stack (DETONATE) and sets an immunity timer;
//  - the attacker's active character state can raise the cap (`statusCap`),
//    multiply tick damage (`statusTickMul`) and multiply all damage.
//  - It ticks on live frames only: hit-stop and cinematics never tick it.

export function bookFor(char) {
  const defs = char && Array.isArray(char.statuses) ? char.statuses : [];
  const byId = {};
  const stacks = {};
  const timers = {};
  const clocks = {};
  const srcs = {};
  const immune = {};
  for (const d of defs) {
    if (!d || !d.id) continue;
    byId[d.id] = d;
    stacks[d.id] = 0;
    timers[d.id] = 0;
    clocks[d.id] = 0;
    srcs[d.id] = null;
    immune[d.id] = 0;
  }
  return { defs: defs.filter((d) => d && d.id), byId, stacks, timers, clocks, srcs, immune };
}

// `defs` is the attacker's status list. The first stack on a foe copies the
// definition into the foe's book, so a defender never needs a status pack.
// `src` is the attacker who applied it (optional): a damage-over-time status
// reads the source's active character-state modifiers when it ticks.
export function addStatus(f, spec, game, defs, src = null) {
  const book = f && f.statusBook;
  if (!book || !spec) return;
  const id = Array.isArray(spec) ? spec[0] : spec;
  const count = Array.isArray(spec) ? spec[1] || 1 : 1;
  let def = book.byId[id];
  if (!def && Array.isArray(defs)) {
    def = defs.find((d) => d && d.id === id);
    if (def) {
      book.byId[id] = def;
      book.defs.push(def);
      book.stacks[id] = 0;
      book.timers[id] = 0;
      book.clocks[id] = 0;
      book.srcs[id] = null;
      book.immune[id] = 0;
    }
  }
  if (!def || f.state === 'ko' || f.state === 'frozen') return;
  // Nothing new is applied while a cinematic owns the screen.
  if (game && game.cinematic) return;
  // Damage over time: its own stack, cap, refresh and immunity rules.
  if (def.kind === 'dot') {
    addDot(f, def, count, game, src);
    return;
  }
  // An input-modifier status applies at once and has its own limits: it cannot
  // be reapplied while active, and the foe is immune for a while after it ends.
  if (def.onFull && def.onFull.effect === 'mirrorInput') {
    if (f.mirrorTimer > 0 || f.mirrorImmune > 0) return;
    if (game && game.cinematic) return;
    applyMirror(f, def, game);
    return;
  }
  // A foe who just thawed is immune, so a second freeze cannot follow the
  // first one straight away.
  if (f.freezeImmune > 0 && def.onFull) return;
  const max = def.max || 3;
  const n = Math.min(max, (book.stacks[id] || 0) + count);
  book.stacks[id] = n;
  book.timers[id] = def.duration || 240;
  if (n >= max && def.onFull) {
    book.stacks[id] = 0;
    book.timers[id] = 0;
    if (def.onFull.effect === 'freeze') freeze(f, def, game);
  }
}

function statusVisual(game, f, def, event, info) {
  const vfx = game && game.vfx;
  if (!vfx || typeof vfx.statusFx !== 'function') return;
  try {
    vfx.statusFx(f, def, event, info || {});
  } catch (err) {
    /* a visual hook never breaks the sim */
  }
}

// The stack cap can be raised by the source's active state (data: statusCap).
export function dotCapOf(def, src) {
  const base = def.max || 3;
  if (src && typeof src.statusCapFor === 'function') return Math.max(base, src.statusCapFor(def.id, base));
  return base;
}

function addDot(f, def, count, game, src) {
  const book = f.statusBook;
  const id = def.id;
  if ((book.immune[id] || 0) > 0) return;
  const cap = dotCapOf(def, src);
  const before = book.stacks[id] || 0;
  book.stacks[id] = Math.min(cap, before + count);
  book.timers[id] = def.duration || 240;
  book.srcs[id] = src || null;
  if (!before) book.clocks[id] = 0;
  statusVisual(game, f, def, before ? 'add' : 'ignite', { stacks: book.stacks[id], cap, src });
}

// Take every stack off a fighter (DETONATE). Returns the number removed.
export function consumeStatus(f, id) {
  const book = f && f.statusBook;
  if (!book) return 0;
  const n = book.stacks[id] || 0;
  if (!n) return 0;
  book.stacks[id] = 0;
  book.timers[id] = 0;
  book.clocks[id] = 0;
  book.srcs[id] = null;
  return n;
}

export function statusStacks(f, id) {
  const book = f && f.statusBook;
  return (book && book.stacks[id]) || 0;
}

export function statusImmuneLeft(f, id) {
  const book = f && f.statusBook;
  return (book && book.immune[id]) || 0;
}

export function setStatusImmunity(f, id, frames) {
  const book = f && f.statusBook;
  if (!book || !book.immune) return;
  book.immune[id] = Math.max(book.immune[id] || 0, Math.max(0, Math.round(frames || 0)));
}

// Ends every status at once (KO, round end) without starting an immunity.
export function clearStatuses(f) {
  const book = f && f.statusBook;
  if (!book) return;
  for (const def of book.defs) {
    const id = def.id;
    book.stacks[id] = 0;
    book.timers[id] = 0;
    book.clocks[id] = 0;
    book.srcs[id] = null;
    book.immune[id] = 0;
  }
}

// DISORIENT-style status: horizontal movement intents are mirrored while the
// timer runs. The fighter's intent conversion reads mirrorTimer, never the raw
// input module, so menus, pause and recorded dummy input are untouched.
export function applyMirror(f, def, game) {
  const full = def.onFull || {};
  f.mirrorTimer = def.duration || full.frames || 150;
  f.mirrorImmune = 0;
  f.mirrorDef = def;
  if (game && game.vfx) {
    const c = def.color || '#ff4a5e';
    game.vfx.ring(f.x, f.y + 88, c, 40);
    game.vfx.ring(f.x, f.y + 88, '#ffffff', 22);
    game.vfx.text(f.x, f.y + 136, def.name || 'DISORIENT', 20, c);
  }
}

// Ends the effect at once (KO, round end) without starting the immunity.
export function clearMirror(f) {
  if (!f) return;
  f.mirrorTimer = 0;
  f.mirrorImmune = 0;
  f.mirrorDef = null;
}

function freeze(f, def, game) {
  const full = def.onFull || {};
  const c = def.color || '#bfefff';
  f.state = 'frozen';
  f.stateFrame = 0;
  f.freezeFrames = full.frames || 36;
  f.freezeDef = def;
  f.move = null;
  f.vx = 0;
  f.vy = 0;
  if (game && game.vfx) {
    game.vfx.ring(f.x, 50, c, 54);
    game.vfx.ring(f.x, 50, '#ffffff', 34);
    game.vfx.burst(f.x, 52, 26, '#ffffff');
    game.vfx.text(f.x, 132, 'FROZEN', 30, c);
    game.camera.shake(3, 8);
  }
}

export function thaw(f, game, viaHit = false) {
  if (f.state !== 'frozen') return;
  const def = f.freezeDef || {};
  const full = def.onFull || {};
  const c = def.color || '#bfefff';
  f.state = f.grounded ? 'idle' : 'air';
  f.stateFrame = 0;
  f.freezeFrames = 0;
  f.freezeDef = null;
  // The immunity starts on the break, hit or timer.
  f.freezeImmune = full.immune || 180;
  if (game && game.vfx) {
    game.vfx.burst(f.x, 50, 20, c);
    game.vfx.text(f.x, 126, viaHit ? 'CRACK' : 'THAW', 18, c);
  }
}

// One tick of a damage-over-time status. Live frames only (the fighter does
// not call this during hit-stop or a cinematic).
function tickDot(f, def, game) {
  const book = f.statusBook;
  const id = def.id;
  if (!book.stacks[id]) return;
  book.timers[id]--;
  if (book.timers[id] <= 0) {
    // All stacks expire together when the shared timer runs out.
    book.stacks[id] = 0;
    book.timers[id] = 0;
    book.clocks[id] = 0;
    book.srcs[id] = null;
    statusVisual(game, f, def, 'expire', {});
    return;
  }
  book.clocks[id] = (book.clocks[id] || 0) + 1;
  const every = Math.max(1, def.every || 20);
  if (book.clocks[id] < every) return;
  book.clocks[id] = 0;
  const stacks = book.stacks[id];
  const src = book.srcs[id];
  let dmg = (def.dmg || 0) * stacks;
  if (src && typeof src.statusTickMulFor === 'function') dmg *= src.statusTickMulFor(id, 1);
  if (src && typeof src.stateDamageMul === 'function') dmg *= src.stateDamageMul();
  dmg = Math.max(1, Math.round(dmg));
  const floor = def.minHealth === undefined ? 0 : def.minHealth;
  const before = f.health;
  f.health = Math.max(floor, f.health - dmg);
  const dealt = before - f.health;
  if (dealt > 0) {
    f.dotDamageTaken = (f.dotDamageTaken || 0) + dealt;
    if (f.flash < 0.45) f.flash = 0.45;
  }
  statusVisual(game, f, def, 'tick', { stacks, dmg: dealt });
  if (f.health <= 0) {
    // Only a status with minHealth 0 can finish a round.
    f.knockOut(game && game.opponentOf ? game.opponentOf(f) : null);
  }
}

// Called once per live frame by the fighter. It ages immunity, ends a freeze
// when its timer is up, ticks damage-over-time statuses, and lets stacks fall
// off after their duration.
export function tickStatuses(f, game) {
  // No status clock runs while a cinematic owns the screen.
  if (game && game.cinematic) return;
  if (f.freezeImmune > 0) f.freezeImmune--;
  if (f.mirrorTimer > 0) {
    // Input mirror: ticks on live frames only (hit-stop returns before this).
    f.mirrorTimer--;
    if (f.mirrorTimer === 0) {
      const def = f.mirrorDef || {};
      f.mirrorImmune = def.immune === undefined ? 240 : def.immune;
      if (game && game.vfx) {
        game.vfx.ring(f.x, f.y + 88, def.color || '#ff4a5e', 30);
        game.vfx.text(f.x, f.y + 130, 'CLEAR', 16, def.color || '#ff4a5e');
      }
    }
  } else if (f.mirrorImmune > 0) {
    f.mirrorImmune--;
  }
  if (f.state === 'frozen') {
    // stateFrame is aged by the fighter, before this runs.
    if (f.stateFrame >= f.freezeFrames) thaw(f, game, false);
    return;
  }
  const book = f.statusBook;
  if (!book) return;
  if (book.immune) {
    for (const id in book.immune) if (book.immune[id] > 0) book.immune[id]--;
  }
  // A copy of the list: a status hook never changes the list, but this keeps
  // the loop safe if a pack def is shared between two fighters.
  for (const def of book.defs) {
    if (def.kind === 'dot') {
      tickDot(f, def, game);
      continue;
    }
    if (!book.stacks[def.id]) continue;
    book.timers[def.id]--;
    if (book.timers[def.id] <= 0) {
      book.stacks[def.id] = 0;
      book.timers[def.id] = 0;
    }
  }
}
