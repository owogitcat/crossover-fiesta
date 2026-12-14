// Generic status effects, driven entirely by character.json.
//
//   "statuses": [
//     { "id": "chill", "name": "CHILL", "color": "#bfefff", "max": 3,
//       "duration": 300,
//       "onFull": { "effect": "freeze", "frames": 36, "immune": 180 } }
//   ]
//
// A hit adds stacks with "status": ["chill", 1]. At max stacks the onFull
// effect runs. A frozen fighter breaks free on the next hit, or when the
// freeze timer runs out, and then cannot be frozen again until the immunity
// window ends. That window is what keeps freeze from becoming a lock.

export function bookFor(char) {
  const defs = char && Array.isArray(char.statuses) ? char.statuses : [];
  const byId = {};
  const stacks = {};
  const timers = {};
  for (const d of defs) {
    if (!d || !d.id) continue;
    byId[d.id] = d;
    stacks[d.id] = 0;
    timers[d.id] = 0;
  }
  return { defs: defs.filter((d) => d && d.id), byId, stacks, timers };
}

// `defs` is the attacker's status list. The first stack on a foe copies the
// definition into the foe's book, so a defender never needs a status pack.
export function addStatus(f, spec, game, defs) {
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
    }
  }
  if (!def || f.state === 'ko' || f.state === 'frozen') return;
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

// Called once per live frame by the fighter. It ages immunity, ends a freeze
// when its timer is up, and lets stacks fall off after their duration.
export function tickStatuses(f, game) {
  if (f.freezeImmune > 0) f.freezeImmune--;
  if (f.state === 'frozen') {
    // stateFrame is aged by the fighter, before this runs.
    if (f.stateFrame >= f.freezeFrames) thaw(f, game, false);
    return;
  }
  const book = f.statusBook;
  if (!book) return;
  for (const def of book.defs) {
    if (!book.stacks[def.id]) continue;
    book.timers[def.id]--;
    if (book.timers[def.id] <= 0) {
      book.stacks[def.id] = 0;
      book.timers[def.id] = 0;
    }
  }
}
