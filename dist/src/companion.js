// Generic floating companion entity and cosmic ribbon trail, driven by data in
// character.json (a pack's `companion` block and each move's `book` block).
// Nothing here names a character.
//
//   "companion": {
//     "kind": "book",
//     "target": { "x": 38, "y": 62 },
//     "spring": { "k": 0.07, "c": 0.26, "maxDist": 90 },
//     "flipFrames": 10,
//     "bob": { "amp": 3, "speed": 0.085 },
//     "size": { "closedW": 22, "openW": 34 },
//     "colors": { "cover": "#5a2fa8", ... },
//     "trail": { "max": 24, "idle": 6, "lag": 14, "attack": 18, "heavy": 24,
//                "colors": { "edge": "#2a1466", "violet": "#8b4fe0",
//                            "magenta": "#ff6ad5", "core": "#fff0ff" } },
//     "light": { "color": "#b07cff", "radius": 58 }
//   }
//
// Every value is simulation state and deterministic: no wall-clock time and no
// Math.random anywhere in the tick. Visual-only stars and sparkles are a pure
// function of the frame counter.

import { GROUND_LINE, WALL, STAGE_W, VIEW } from './config.js';
import { clamp, makeCanvas } from './util.js';

const EASES = {
  linear: (u) => u,
  easeIn: (u) => u * u,
  easeOut: (u) => 1 - (1 - u) * (1 - u),
  easeInOut: (u) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2),
  smooth: (u) => u * u * (3 - 2 * u),
};

export function easeNamed(name, u) {
  const fn = EASES[name] || EASES.easeInOut;
  return fn(clamp(u, 0, 1));
}

export function companionDefOf(char) {
  const c = char && char.companion;
  return c && typeof c === 'object' ? c : null;
}

function springOf(def) {
  const s = (def && def.spring) || {};
  return {
    k: s.k === undefined ? 0.07 : s.k,
    c: s.c === undefined ? 0.26 : s.c,
    maxDist: s.maxDist === undefined ? 90 : s.maxDist,
  };
}

function targetOf(def) {
  const t = (def && def.target) || {};
  return { x: t.x === undefined ? 38 : t.x, y: t.y === undefined ? 62 : t.y };
}

// Quality tier: 'high' | 'medium' | 'low'. Reads the generic vfx quality
// setting, falling back to the lighting preset when a host has no such key.
export function qualityTier(game) {
  const s = (game && game.settings) || {};
  const q = s.vfxQuality;
  if (q === 'low' || q === 'medium' || q === 'high') return q;
  if (q === 'ultra') return 'high';
  if (s.lighting === 'off') return 'low';
  if (s.lighting === 'low') return 'medium';
  return 'high';
}

// Sample one move's `book` path at frame t. Returns {x, y, rot, scale, open}.
export function sampleBookPath(book, t, from) {
  const path = (book && Array.isArray(book.path) ? book.path : []).slice().sort((a, b) => a.t - b.t);
  if (!path.length) return null;
  const ease = (book && book.ease) || 'easeInOut';
  const lerpK = (a, b, u) => ({
    x: a.x + (b.x - a.x) * u,
    y: a.y + (b.y - a.y) * u,
    rot: (a.rot || 0) + ((b.rot || 0) - (a.rot || 0)) * u,
    scale: (a.scale === undefined ? 1 : a.scale) + ((b.scale === undefined ? 1 : b.scale) - (a.scale === undefined ? 1 : a.scale)) * u,
    open: (a.open === undefined ? 0 : a.open) + ((b.open === undefined ? 0 : b.open) - (a.open === undefined ? 0 : a.open)) * u,
  });
  if (t <= path[0].t) return lerpK(path[0], path[0], 0);
  const last = path[path.length - 1];
  if (t >= last.t) {
    const k = lerpK(last, last, 0);
    if (from !== undefined) k.open = from;
    return k;
  }
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    if (t >= a.t && t <= b.t) {
      const u = easeNamed(ease, (t - a.t) / Math.max(1e-6, b.t - a.t));
      return lerpK(a, b, u);
    }
  }
  return lerpK(last, last, 0);
}

// The local hitbox centre (x forward from the fighter, y up from the feet) of
// a move's first hit box.
export function moveBoxCenter(move) {
  const b = move && move.box;
  if (!b) return null;
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

// Validation: every move with a `book` path must keep the book's centre within
// 10 px of the hitbox centre during every active frame.
export function bookAlignmentErrors(pack, tolerance = 10) {
  const errors = [];
  const moves = (pack && pack.moves) || {};
  for (const [id, m] of Object.entries(moves)) {
    if (!m || !m.book) continue;
    const book = m.book;
    if (!Array.isArray(book.path) || !book.path.length) {
      errors.push(`${id}: book.path is empty`);
      continue;
    }
    const center = moveBoxCenter(m);
    if (!center) {
      errors.push(`${id}: book path has no hitbox to align with`);
      continue;
    }
    const startup = m.startup || 0;
    const active = m.active || 1;
    // Movement moves (no hit box) leave the book on the spring path alone.
    const b = m.box || {};
    const hasBox = (b.w || 0) > 2 && (b.h || 0) > 2;
    const isAttack = (m.dmg && m.dmg > 0) || m.projectile || m.bookShots || m.field;
    if (!hasBox || !isAttack) continue;
    let worst = 0;
    let worstFrame = -1;
    for (let f = startup; f < startup + active; f++) {
      const k = sampleBookPath(book, f);
      if (!k) continue;
      const d = Math.hypot(k.x - center.x, k.y - center.y);
      if (d > worst) {
        worst = d;
        worstFrame = f;
      }
    }
    if (worst > tolerance) {
      errors.push(
        `${id}: book centre is ${worst.toFixed(1)} px from hitbox centre at frame ${worstFrame} (max ${tolerance})`
      );
    }
  }
  return errors;
}

// ---------------------------------------------------------------- simulation

export function initCompanion(f) {
  const def = companionDefOf(f.char);
  f.companion = null;
  if (!def) return null;
  const sp = springOf(def);
  const tg = targetOf(def);
  const cap = Math.max(2, (def.trail && def.trail.max) || 24);
  // A new round spawns the companion off-screen; the spring floats it in.
  const sx = def.startX === undefined ? -140 : def.startX;
  const sy = def.startY === undefined ? 92 : def.startY;
  const s = {
    def,
    facing: f.facing,
    // Spring state in fighter-local space (x forward from the fighter).
    x: sx,
    y: sy,
    vx: 0,
    vy: 0,
    // Display state after flip arc / move path / bob.
    dx: sx,
    dy: sy,
    rot: 0,
    open: 0,
    scale: 1,
    // Facing swing.
    flipT: 0,
    flipFrames: def.flipFrames === undefined ? 10 : def.flipFrames,
    // Move path playback.
    mode: 'spring',
    move: null,
    moveId: null,
    snapFrom: null,
    snapT: 0,
    active: false,
    heavy: false,
    trailLen: (def.trail && def.trail.idle) || 6,
    // Lag catch-up after a teleport (a bright streak for N frames).
    catchup: 0,
    catchupFrames: def.teleportCatchup === undefined ? 14 : def.teleportCatchup,
    // Extra override target (for a flying super, a teleport catch-up, ...).
    override: null,
    // Trail ring buffer: preallocated, no per-frame allocation.
    cap,
    head: 0,
    count: 0,
    trail: new Float32Array(cap * 4), // x, y, brightness, heavy(0/1) in world pixels
    // Sparkle pool: preallocated particles.
    sparkN: 28,
    spark: new Float32Array(28 * 5), // x, y, age, life, seed
    sparkHead: 0,
    wasKO: false,
    wasWin: false,
    flutter: 0,
    lastState: f.state,
    pushClock: 0,
    hue: 0,
  };
  f.companion = s;
  // Seed the trail with the starting position so the first draw is stable.
  return s;
}

// World centre of the companion right now.
export function companionWorld(f) {
  const s = f && f.companion;
  if (!s) return null;
  const bx = f.drawX === undefined ? f.x : f.drawX;
  const by = f.drawY === undefined ? f.y : f.drawY;
  // During a facing swing the local x is in the new facing space already.
  return { x: bx + f.facing * s.dx, y: by + s.dy };
}

// Screen-space position (world canvas uses GROUND_LINE as the floor row).
export function companionScreen(f) {
  const p = companionWorld(f);
  if (!p) return null;
  return { x: p.x, y: GROUND_LINE - p.y };
}

// Called by the fighter once per simulation frame. Pure function of state.
export function tickCompanion(f, game) {
  const s = f && f.companion;
  if (!s) return;
  const def = s.def;
  const sp = springOf(def);
  const tg = targetOf(def);
  const frame = (game && game.frame) || 0;

  // 1. Facing flip: a 10-frame swing around her front.
  if (f.facing !== s.facing) {
    s.facing = f.facing;
    // Keep the world position continuous by mirroring the local x.
    s.x = -s.x;
    s.vx = -s.vx;
    s.flipT = s.flipFrames;
  }

  // 2. Which mode are we in?
  const mv = f.state === 'attack' && f.move ? f.move : null;
  const forced = !!(s.override && s.override.force);
  const released = !!(mv && mv.book && mv.book.releaseAt !== undefined && f.moveFrame > mv.book.releaseAt);
  const moveBook = !forced && !released && mv && mv.book && Array.isArray(mv.book.path) && mv.book.path.length ? mv.book : null;
  if (moveBook) {
    if (s.moveId !== mv.id || s.move !== mv) {
      // Snap from wherever the spring left it.
      s.snapFrom = { x: s.dx, y: s.dy, rot: s.rot, scale: s.scale, open: s.open };
      s.snapT = 0;
      s.move = mv;
      s.moveId = mv.id;
      s.mode = 'move';
      s.flutter = 0;
    }
  } else if (s.mode === 'move') {
    // Released back to the spring; the spring lags it home.
    s.mode = 'spring';
    s.move = null;
    s.moveId = null;
    s.snapFrom = null;
  }
  const ko = f.state === 'ko';
  const win = f.state === 'win' || f.state === 'victory';
  const stun = f.state === 'hitstun' || f.state === 'launched' || f.state === 'blockstun' || f.state === 'grabbed';
  if (stun && s.lastState !== f.state) s.flutter = 1;
  if (s.flutter > 0) s.flutter = Math.max(0, s.flutter - 0.06);
  s.lastState = f.state;

  // 3. Target for the spring.
  let tx = f.facing * tg.x;
  let ty = tg.y;
  if (s.override) {
    const o = s.override;
    tx = o.x;
    ty = o.y;
    if (o.frames !== undefined && --s.override.frames <= 0) s.override = null;
  } else if (ko) {
    tx = f.facing * (def.koX === undefined ? -16 : def.koX);
    ty = def.koY === undefined ? 8 : def.koY;
  } else if (win) {
    tx = f.facing * (def.winX === undefined ? 26 : def.winX);
    ty = def.winY === undefined ? 68 : def.winY;
  } else if (f.state === 'crouch' && f.grounded && !(mv && mv.book)) {
    tx = f.facing * (def.crouchX === undefined ? 46 : def.crouchX);
    ty = def.crouchY === undefined ? 30 : def.crouchY;
  }

  // 4. Integrate the damped spring once per simulation frame.
  const ax = sp.k * (tx - s.x) - sp.c * s.vx;
  const ay = sp.k * (ty - s.y) - sp.c * s.vy;
  s.vx += ax;
  s.vy += ay;
  s.x += s.vx;
  s.y += s.vy;
  // A teleport or a big hit stretches the lag: clamp to maxDist from her.
  const len = Math.hypot(s.x, s.y - 40);
  if (len > sp.maxDist) {
    const k = sp.maxDist / len;
    s.x *= k;
    s.y = 40 + (s.y - 40) * k;
    // Kill outward velocity so it settles at the limit instead of sticking.
    const nx = s.x / (sp.maxDist || 1);
    const ny = (s.y - 40) / (sp.maxDist || 1);
    const vn = s.vx * nx + s.vy * ny;
    if (vn > 0) {
      s.vx -= vn * nx;
      s.vy -= vn * ny;
    }
  }

  // 5. Display pose.
  const bobAmp = (def.bob && def.bob.amp) === undefined ? 3 : def.bob.amp;
  const bobSpeed = (def.bob && def.bob.speed) === undefined ? 0.085 : def.bob.speed;
  const bob = Math.sin(frame * bobSpeed) * bobAmp;
  let dx = s.x;
  let dy = s.y;
  let rot = 0;
  let open = 0.12;
  let scale = 1;
  let trailLen = (def.trail && def.trail.idle) || 6;
  let bright = 0.25;
  s.active = false;
  s.heavy = false;

  // Idle bob only when the spring owns the book.
  if (forced && s.flipT <= 0) {
    // A forced override (a spellbook flying above the foe) owns the display.
    dx = s.x;
    dy = s.y + bob * 0.6;
    rot = -0.12 + Math.sin(frame * 0.08) * 0.05;
    open = 1;
    trailLen = (def.trail && def.trail.lag) || 14;
    bright = 0.85;
    s.active = true;
  } else if (s.flipT > 0) {
    // Swing around her on an arc that passes over the front, never through her.
    const u = 1 - s.flipT / Math.max(1, s.flipFrames);
    const R = tg.x;
    const phi = Math.PI + (0 - Math.PI) * u;
    dx = R * Math.cos(phi);
    dy = tg.y + R * Math.sin(phi) * (def.flipArc === undefined ? 0.85 : def.flipArc);
    rot = Math.sin(u * Math.PI) * 0.5 * (s.facing > 0 ? 1 : -1);
    open = 0.3;
    bright = 0.5;
    trailLen = (def.trail && def.trail.lag) || 14;
    s.flipT--;
    if (s.flipT === 0) {
      // Hand back to the spring at the front of the swing.
      s.x = R;
      s.y = tg.y;
      s.vx = 0;
      s.vy = 0;
    }
  } else if (s.mode === 'move' && s.move) {
    const m = s.move;
    const bk = m.book;
    const fridx = f.moveFrame;
    const kf = sampleBookPath(bk, fridx);
    if (kf) {
      // First two frames: snap from the spring to the first keyframe with a
      // bright streak. Visual only, never changes frame data.
      const snapK = clamp((fridx + 1) / 2, 0, 1);
      const from = s.snapFrom || kf;
      dx = from.x + (kf.x - from.x) * snapK;
      dy = from.y + (kf.y - from.y) * snapK;
      rot = (from.rot || 0) + (kf.rot - (from.rot || 0)) * snapK;
      scale = (from.scale || 1) + (kf.scale - (from.scale || 1)) * snapK;
      open = from.open + (kf.open - from.open) * snapK;
      if (snapK < 1) bright = 1.4;
      const activeFrom = m.startup || 0;
      const activeTo = activeFrom + (m.active || 0);
      s.active = fridx >= activeFrom && fridx < activeTo;
      s.heavy = !!bk.heavy || !!m.heavy;
      const T = (def.trail || {});
      trailLen = s.heavy || s.active ? T.heavy || 24 : T.attack || 18;
      bright = s.active ? 1.15 : 0.8;
      if (s.active && bk.activeOpen !== undefined) open = bk.activeOpen;
    }
  } else if (ko) {
    dx = tx;
    dy = ty + bob * 0.2;
    open = 0;
    rot = f.facing * 0.5;
    scale = 0.95;
    trailLen = 2;
    bright = 0.05;
  } else if (win) {
    dx = tx;
    dy = ty + bob * 0.5;
    open = 1;
    scale = 1.12;
    rot = Math.sin(frame * 0.05) * 0.06;
    trailLen = 8;
    bright = 0.4;
  } else if (stun || s.flutter > 0) {
    // Knocked back a little with her and flutters.
    dx = s.x;
    dy = s.y + bob * 1.4;
    rot = Math.sin(frame * 0.55) * 0.35 * s.flutter + f.facing * -0.25 * s.flutter;
    open = 0.55 + Math.sin(frame * 0.4) * 0.15;
    trailLen = (def.trail && def.trail.lag) || 14;
    bright = 0.55 + s.flutter * 0.3;
  } else {
    // Spring mode (idle, walk, jump, dash, crouch).
    const crouch = f.state === 'crouch' && f.grounded;
    dx = s.x;
    dy = s.y + bob;
    if (crouch) {
      // Opens in front of her when she crouches: she is reading.
      open = 1;
      rot = -0.22;
      scale = 1.02;
      dy = s.y + Math.sin(frame * 0.06) * 1.5;
      bright = 0.35;
      trailLen = (def.trail && def.trail.idle) || 6;
    } else {
      open = 0.14;
      rot = Math.sin(frame * 0.06) * 0.07 + clamp(-s.vy * 0.03, -0.25, 0.25);
      scale = 1;
      const speed = Math.hypot(s.vx, s.vy);
      const lagDist = Math.hypot(tx - s.x, ty - s.y);
      if (speed > 3.5 || lagDist > 16 || s.catchup > 0) {
        trailLen = (def.trail && def.trail.lag) || 14;
        bright = 0.62;
        if (s.catchup > 0) {
          bright = 0.9;
          s.catchup--;
        }
      }
    }
  }
  s.dx = dx;
  s.dy = dy;
  s.rot = rot;
  s.open = clamp(open, 0, 1);
  s.scale = scale;
  s.bright = bright;

  // 6. Push a sample into the trail ring buffer (world pixels). The trail
  // follows the book, so it also traces the spring lag.
  {
    const wx = (f.x || 0) + f.facing * dx;
    const wy = (f.y || 0) + dy;
    const h = s.head;
    s.trail[h * 4] = wx;
    s.trail[h * 4 + 1] = wy;
    s.trail[h * 4 + 2] = bright;
    s.trail[h * 4 + 3] = s.heavy ? 1 : 0;
    s.head = (h + 1) % s.cap;
    if (s.count < s.cap) s.count++;
    s.trailLen = trailLen;
  }

  // 7. Shed sparkles from the trail (pooled). Deterministic twinkle seeds.
  const shed = bright >= 0.55 && frame % (s.heavy ? 2 : bright >= 0.9 ? 3 : 6) === 0;
  if (shed) {
    const i = s.sparkHead;
    s.sparkHead = (i + 1) % s.sparkN;
    const wx = f.x + f.facing * dx + Math.sin(frame * 1.7 + i * 2.3) * 6;
    const wy = f.y + dy + Math.cos(frame * 1.3 + i * 1.9) * 6;
    s.spark[i * 5] = wx;
    s.spark[i * 5 + 1] = wy;
    s.spark[i * 5 + 2] = 0;
    s.spark[i * 5 + 3] = s.heavy ? 42 : bright >= 0.9 ? 30 : 22;
    s.spark[i * 5 + 4] = i * 1.618 + 0.37;
  }
  for (let i = 0; i < s.sparkN; i++) {
    if (s.spark[i * 5 + 3] > 0) {
      s.spark[i * 5 + 2] += 1;
      s.spark[i * 5] += Math.sin(s.spark[i * 5 + 4] * 9 + s.spark[i * 5 + 2] * 0.1) * 0.08;
      s.spark[i * 5 + 1] += 0.12;
      if (s.spark[i * 5 + 2] >= s.spark[i * 5 + 3]) s.spark[i * 5 + 3] = 0;
    }
  }
  // Collapse the trail when the book is KO'd and dim.
  if (ko) s.count = Math.min(s.count, 2);
}

// A bright streak while the companion catches up after a teleport.
export function companionCatchup(f) {
  const s = f && f.companion;
  if (!s) return;
  s.catchup = s.catchupFrames || 14;
}

// Fly the companion to a local point for a while (a super's book flies out).
export function companionOverride(f, localX, localY, frames) {
  const s = f && f.companion;
  if (!s) return;
  s.override = { x: localX, y: localY, frames };
}

export function companionHashState(f) {
  const s = f && f.companion;
  if (!s) return undefined;
  const r = (v) => Math.round(v * 1e4) / 1e4;
  return [
    r(s.x), r(s.y), r(s.vx), r(s.vy), r(s.dx), r(s.dy), r(s.rot), r(s.open), r(s.scale),
    s.mode, s.moveId || '', s.flipT, s.catchup, s.active ? 1 : 0, s.count, s.head,
    r(s.trail[s.head * 4]), r(s.trail[s.head * 4 + 1]),
  ];
}

// ---------------------------------------------------------------- rendering

let NEBULA = null;
function nebulaTexture() {
  if (NEBULA) return NEBULA;
  if (typeof document === 'undefined') return null;
  try {
    const { canvas, g } = makeCanvas(64, 16);
    g.clearRect(0, 0, 64, 16);
    // Prebaked nebula noise: deterministic sums of sines, no random.
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 64; x++) {
        const n =
          0.5 +
          0.25 * Math.sin(x * 0.31 + y * 0.9) +
          0.15 * Math.sin(x * 0.17 - y * 1.7 + 1.3) +
          0.1 * Math.sin(x * 0.71 + y * 2.3 + 0.4);
        if (n < 0.42) continue;
        const a = clamp((n - 0.42) * 2.2, 0, 1);
        g.fillStyle = `rgba(255,235,255,${a.toFixed(3)})`;
        g.fillRect(x, y, 1, 1);
      }
    }
    NEBULA = canvas;
  } catch (err) {
    NEBULA = null;
  }
  return NEBULA;
}

function trailColor(def) {
  const t = (def && def.trail) || {};
  return {
    edge: t.colors && t.colors.edge ? t.colors.edge : '#2a1466',
    violet: t.colors && t.colors.violet ? t.colors.violet : '#8b4fe0',
    magenta: t.colors && t.colors.magenta ? t.colors.magenta : '#ff6ad5',
    core: t.colors && t.colors.core ? t.colors.core : '#fff0ff',
  };
}

// Draw the cosmic ribbon trail of a companion. `g` is the world canvas.
export function drawCompanionTrail(g, f, game) {
  const s = f && f.companion;
  if (!s || s.count < 2) return;
  const tier = qualityTier(game);
  const n = Math.min(s.count, s.trailLen || s.cap);
  if (n < 2) return;
  const col = trailColor(s.def);
  const frame = (game && game.frame) || 0;
  const pts = [];
  for (let k = 0; k < n; k++) {
    const idx = ((s.head - 1 - (n - 1 - k)) % s.cap + s.cap) % s.cap;
    const x = s.trail[idx * 4];
    const y = s.trail[idx * 4 + 1];
    const b = s.trail[idx * 4 + 2];
    pts.push({ x, y: GROUND_LINE - y, b, u: k / Math.max(1, n - 1) });
  }
  const active = s.active || s.heavy;
  g.save();
  g.globalCompositeOperation = 'lighter';
  // Ribbon bands, widest to narrowest: edge -> violet -> magenta -> core.
  const bands =
    tier === 'low'
      ? [
          { c: col.violet, w: 5.5, a: 0.4 },
          { c: col.core, w: 1.8, a: 0.6 },
        ]
      : [
          { c: col.edge, w: 11, a: 0.28 },
          { c: col.violet, w: 8, a: 0.42 },
          { c: col.magenta, w: 5, a: 0.55 },
          { c: col.core, w: 2.1, a: 0.85 },
        ];
  for (const band of bands) {
    g.fillStyle = band.c;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const wa = band.w * (0.25 + 0.75 * a.u) * (0.45 + 0.55 * Math.min(1.2, a.b)) * (active ? 1.25 : 1);
      const wb = band.w * (0.25 + 0.75 * b.u) * (0.45 + 0.55 * Math.min(1.2, b.b)) * (active ? 1.25 : 1);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 1;
      const nx = -dy / d;
      const ny = dx / d;
      g.globalAlpha = band.a * (0.25 + 0.75 * a.u) * (0.4 + 0.6 * Math.min(1, a.b));
      g.beginPath();
      g.moveTo(a.x + nx * wa * 0.5, a.y + ny * wa * 0.5);
      g.lineTo(b.x + nx * wb * 0.5, b.y + ny * wb * 0.5);
      g.lineTo(b.x - nx * wb * 0.5, b.y - ny * wb * 0.5);
      g.lineTo(a.x - nx * wa * 0.5, a.y - ny * wa * 0.5);
      g.closePath();
      g.fill();
    }
  }
  g.globalAlpha = 1;
  // Nebula texture scrolling along the ribbon (medium and high tiers).
  const tex = tier === 'low' ? null : nebulaTexture();
  if (tex) {
    const scroll = (frame * 1.4) % 64;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const w = 7 * (0.3 + 0.7 * a.u);
      g.globalAlpha = 0.35 * a.u * Math.min(1, a.b);
      for (let sx = 0; sx < 2; sx++) {
        const tx = Math.floor((i * 10 + sx * 8 - scroll) % 64 + 64) % 64;
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        g.drawImage(tex, tx, 0, 8, 16, Math.round(mx - w / 2), Math.round(my - w), w, w * 2);
      }
    }
    g.globalAlpha = 1;
  }
  // Pooled sparkles.
  if (tier !== 'low') {
    const every = tier === 'medium' ? 2 : 1;
    const col2 = col.core;
    for (let i = 0; i < s.sparkN; i++) {
      if (i % every !== 0) continue;
      const life = s.spark[i * 5 + 3];
      if (life <= 0) continue;
      const age = s.spark[i * 5 + 2];
      const k = age / Math.max(1, life);
      const tw = 0.45 + 0.55 * Math.abs(Math.sin(age * 0.5 + s.spark[i * 5 + 4] * 3));
      const px = s.spark[i * 5];
      const py = GROUND_LINE - s.spark[i * 5 + 1];
      g.globalAlpha = (1 - k) * tw;
      g.fillStyle = col2;
      const r = 1.1 + (1 - k) * 1.4;
      g.beginPath();
      g.arc(px, py, r, 0, Math.PI * 2);
      g.fill();
      // A small four-point twinkle on bright stars.
      if (tw > 0.8) {
        g.fillRect(px - r * 2.4, py - 0.4, r * 4.8, 0.8);
        g.fillRect(px - 0.4, py - r * 2.4, 0.8, r * 4.8);
      }
    }
    // Constellation lines between nearby sparkles on heavy moves (high tier).
    if (tier === 'high' && s.heavy) {
      g.strokeStyle = col.core;
      g.lineWidth = 0.8;
      for (let i = 0; i < s.sparkN; i++) {
        if (s.spark[i * 5 + 3] <= 0) continue;
        for (let j = i + 1; j < s.sparkN; j++) {
          if (s.spark[j * 5 + 3] <= 0) continue;
          const ax = s.spark[i * 5];
          const ay = GROUND_LINE - s.spark[i * 5 + 1];
          const bx = s.spark[j * 5];
          const by = GROUND_LINE - s.spark[j * 5 + 1];
          const d = Math.hypot(bx - ax, by - ay);
          if (d > 8 && d < 38) {
            const fade = (1 - d / 38) * 0.5;
            g.globalAlpha = fade;
            g.beginPath();
            g.moveTo(ax, ay);
            g.lineTo(bx, by);
            g.stroke();
          }
        }
      }
    }
  }
  g.restore();
}

function starPath(g, cx, cy, r, points = 5, inner = 0.45) {
  g.beginPath();
  for (let k = 0; k < points * 2; k++) {
    const rr = k % 2 ? r * inner : r;
    const a = -Math.PI / 2 + (k * Math.PI) / points;
    const x = cx + Math.cos(a) * rr;
    const y = cy + Math.sin(a) * rr;
    if (k === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
}

// Draw the companion book itself in front of the fighter (world canvas).
export function drawCompanion(g, f, game) {
  const s = f && f.companion;
  if (!s) return;
  const def = s.def;
  const colors = def.colors || {};
  const cover = colors.cover || '#5a2fa8';
  const coverDark = colors.coverDark || '#2f1660';
  const gold = colors.gold || '#ffd25e';
  const pages = colors.pages || '#fff3d6';
  const glow = (def.light && def.light.color) || colors.glow || '#b07cff';
  const size = def.size || {};
  const closedW = size.closedW === undefined ? 22 : size.closedW;
  const openW = size.openW === undefined ? 34 : size.openW;
  const frame = (game && game.frame) || 0;

  // World position from the display pose.
  const wx = (f.drawX === undefined ? f.x : f.drawX) + f.facing * s.dx;
  const wy = (f.drawY === undefined ? f.y : f.drawY) + s.dy;
  const px = Math.round(wx);
  const py = Math.round(GROUND_LINE - wy);
  const dim = f.state === 'ko' ? 0.45 : 1;
  const away = s.flipT > s.flipFrames * 0.5 || f.state === 'ko';
  const open = s.open;
  const wBook = closedW + (openW - closedW) * open;
  const hBook = 17 * s.scale;
  const rot = s.rot + (s.active ? Math.sin(frame * 0.9) * 0.04 : 0);

  // A faint purple light in the room and on the floor under the book.
  if (game && game.vfx && game.vfx.addLight && frame % 3 === 0) {
    const L = def.light || {};
    const lit = (0.45 + open * 0.5 + (s.active ? 0.5 : 0)) * dim;
    if (L.radius) game.vfx.addLight(wx, wy, L.radius * (0.8 + open * 0.4), glow, lit, 5);
  }

  // Running sparks while a move is active or the hold is charging.
  g.save();
  g.translate(px, py);
  g.rotate(rot);
  g.globalAlpha = dim;

  if (open > 0.35) {
    // Open pose: two angled halves with fluttering pages.
    const halfW = wBook / 2;
    const flap = Math.sin(frame * 0.35) * 2 * open;
    // Back cover halves.
    g.fillStyle = coverDark;
    g.beginPath();
    g.moveTo(-halfW, -hBook / 2 + 1);
    g.lineTo(0, -hBook / 2 - 2);
    g.lineTo(0, hBook / 2 + 2);
    g.lineTo(-halfW, hBook / 2 - 1);
    g.closePath();
    g.fill();
    g.beginPath();
    g.moveTo(halfW, -hBook / 2 + 1);
    g.lineTo(0, -hBook / 2 - 2);
    g.lineTo(0, hBook / 2 + 2);
    g.lineTo(halfW, hBook / 2 - 1);
    g.closePath();
    g.fill();
    // Pages.
    g.fillStyle = pages;
    g.beginPath();
    g.moveTo(-halfW + 2, -hBook / 2 + 3);
    g.lineTo(-1, -hBook / 2 - flap * 0.4);
    g.lineTo(-1, hBook / 2 - 1);
    g.lineTo(-halfW + 2, hBook / 2 - 3);
    g.closePath();
    g.fill();
    g.beginPath();
    g.moveTo(halfW - 2, -hBook / 2 + 3);
    g.lineTo(1, -hBook / 2 + flap * 0.4);
    g.lineTo(1, hBook / 2 - 1);
    g.lineTo(halfW - 2, hBook / 2 - 3);
    g.closePath();
    g.fill();
    // Page lines.
    g.strokeStyle = colors.pageLine || '#c9a6f2';
    g.lineWidth = 0.6;
    for (let i = 0; i < 3; i++) {
      const yy = -hBook / 4 + i * 4;
      g.beginPath();
      g.moveTo(-halfW + 4, yy);
      g.lineTo(-3, yy + flap * 0.15);
      g.moveTo(3, yy + flap * 0.15);
      g.lineTo(halfW - 4, yy);
      g.stroke();
    }
    // Cover edges.
    g.strokeStyle = cover;
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(-halfW, -hBook / 2 + 1);
    g.lineTo(-halfW, hBook / 2 - 1);
    g.moveTo(halfW, -hBook / 2 + 1);
    g.lineTo(halfW, hBook / 2 - 1);
    g.stroke();
    // Star glowing between the pages.
    if (!away) {
      g.fillStyle = gold;
      g.globalAlpha = dim * (0.35 + 0.25 * Math.sin(frame * 0.4));
      starPath(g, 0, 0, 5.2);
      g.fill();
    }
  } else {
    // Closed pose: purple cover, gold spine, star emblem, page edge.
    const w = wBook * 0.62;
    g.fillStyle = coverDark;
    g.fillRect(-w / 2 - 1, -hBook / 2 + 1, w + 2, hBook);
    g.fillStyle = cover;
    g.fillRect(-w / 2, -hBook / 2, w, hBook);
    // Spine.
    g.fillStyle = gold;
    g.globalAlpha = dim * 0.85;
    g.fillRect(-w / 2, -hBook / 2, 2.2, hBook);
    g.globalAlpha = dim;
    // Page edge.
    g.fillStyle = pages;
    g.fillRect(w / 2 - 1.4, -hBook / 2 + 1.5, 1.4, hBook - 3);
    // Star emblem (front only).
    if (!away) {
      g.fillStyle = gold;
      starPath(g, 0.6, 0, 3.4 + (s.active ? 0.6 : 0));
      g.fill();
    } else {
      // Back view: a darker cover with a plain spine line.
      g.fillStyle = coverDark;
      g.fillRect(-w / 2 + 2.2, -hBook / 2 + 1, w - 3.4, hBook - 2);
    }
  }
  g.restore();

  // Glow halo when open or the move is active.
  if (open > 0.3 || s.active) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = (0.1 + open * 0.12 + (s.active ? 0.14 : 0)) * dim;
    const grad = g.createRadialGradient(px, py, 2, px, py, 26 + open * 10);
    grad.addColorStop(0, glow);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(px, py, 26 + open * 10, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  // Drained look: dim and drooped.
  if (f.drainedTimer > 0) {
    g.save();
    g.globalAlpha = 0.35;
    g.fillStyle = '#1a0f2e';
    g.beginPath();
    g.arc(px, py + 4, wBook * 0.7, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  // Charge ring around the book when holding a chargeable special.
  const mv = f.state === 'attack' && f.move ? f.move : null;
  if (mv && mv.hold && f.holdPending && f._currentInput) {
    const need = mv.hold.frames || 10;
    const held = Math.max(0, f.heldFrames ? f.heldFrames(f._currentInput, mv.hold.button || 'S') : 0);
    const k = clamp(held / need, 0, 1);
    g.save();
    g.strokeStyle = 'rgba(20,10,40,0.85)';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(px, py, 20, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = gold;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(px, py, 20, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
    g.stroke();
    g.restore();
  }
}

// World-space draw entry: trail first, then the book (in front of the body).
export function drawCompanionLayer(g, game) {
  for (const f of [game.p1, game.p2]) {
    if (f && f.companion) drawCompanionTrail(g, f, game);
  }
  for (const f of [game.p1, game.p2]) {
    if (f && f.companion) drawCompanion(g, f, game);
  }
}

// Draw one companion book at an arbitrary screen point (debug lab).
export function drawBookSample(g, x, y, scale, open, rot, colors) {
  const c = colors || {};
  g.save();
  g.translate(x, y);
  g.rotate(rot || 0);
  g.scale(scale || 1, scale || 1);
  const w = 22 + 12 * (open || 0);
  const h = 17;
  g.fillStyle = c.coverDark || '#2f1660';
  g.fillRect(-w / 2, -h / 2, w, h);
  g.fillStyle = c.cover || '#5a2fa8';
  g.fillRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2);
  g.fillStyle = c.gold || '#ffd25e';
  g.fillRect(-w / 2, -h / 2, 2.2, h);
  g.fillStyle = c.pages || '#fff3d6';
  g.fillRect(w / 2 - 2, -h / 2 + 2, 1.6, h - 4);
  g.fillStyle = c.gold || '#ffd25e';
  starPath(g, 0.6, 0, 3.4);
  g.fill();
  g.restore();
}

// Frame-cost helper: number of draw operations the companion layer issues for
// one frame at a quality tier (used by the frame-cost report and tests).
export function companionDrawBudget(f, tier) {
  const s = f && f.companion;
  if (!s) return 0;
  const n = Math.min(s.count, s.trailLen || s.cap);
  if (tier === 'low') return Math.max(0, n - 1) * 2 + 8;
  let ops = Math.max(0, n - 1) * 5 + 8;
  if (tier === 'high') {
    ops += s.sparkN * 2;
    if (s.heavy) ops += s.sparkN * 2;
  } else ops += s.sparkN;
  return ops;
}
