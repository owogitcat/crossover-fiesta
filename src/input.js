// Keyboard, gamepad and pointer input.
// A press waits in a buffer and keeps the direction it was made with, so a
// mashed button still comes out in the order it was pressed.

import { TUNE } from './config.js';
import { trace } from './debug.js';
import { touch } from './touch.js';

const P1_KEYS = {
  KeyA: 'left',
  KeyD: 'right',
  KeyW: 'up',
  KeyS: 'down',
  KeyJ: 'L',
  KeyK: 'M',
  KeyL: 'H',
  KeyU: 'S',
  KeyI: 'P',
  KeyO: 'D',
  Enter: 'start',
  Escape: 'escape',
  KeyH: 'hitbox',
  F1: 'debug',
  KeyF: 'frames',
  KeyB: 'block',
  KeyT: 'stage',
  KeyR: 'reset',
  KeyM: 'moves',
  KeyP: 'perf',
  KeyG: 'gallery',
  KeyV: 'replay',
  BracketLeft: 'paramPrev',
  BracketRight: 'paramNext',
};

// Player two on the same keyboard: arrows and the number pad.
const P2_KEYS = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
  Numpad4: 'L',
  Numpad5: 'M',
  Numpad6: 'H',
  Numpad8: 'S',
  Numpad9: 'P',
  Numpad0: 'D',
  NumpadEnter: 'start',
};

// Standard gamepad mapping (xbox-like).
// 9 is Start and 8 is Back on the standard mapping, so a pad can pause and
// leave a match like the keyboard can.
const PAD_BUTTONS = { 2: 'L', 3: 'M', 1: 'H', 0: 'S', 4: 'P', 5: 'D', 7: 'D', 9: 'start', 8: 'escape' };

const BUTTONS = ['L', 'M', 'H', 'S', 'P', 'D'];
const DIRS = ['left', 'right', 'up', 'down'];
// System keys also need a buffered press (menus, pause, debug toggles).
const EXTRA = [
  'start',
  'escape',
  'hitbox',
  'debug',
  'frames',
  'block',
  'stage',
  'reset',
  'moves',
  'perf',
  'gallery',
  'replay',
  'paramPrev',
  'paramNext',
];
const DEAD = 0.4;

const keys = new Set();
// Key presses land here even when the key is released between two frames.
const edges = [];
const padSeen = {};

export const pointer = { x: 0, y: 0, down: false, clicked: false, moved: false };

export function bindPointer(canvas, w, h) {
  let rect = canvas.getBoundingClientRect();
  const toLocal = (e) => {
    rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * w,
      y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * h,
    };
  };
  canvas.addEventListener('pointermove', (e) => {
    const p = toLocal(e);
    pointer.x = p.x;
    pointer.y = p.y;
    pointer.moved = true;
  });
  canvas.addEventListener('pointerdown', (e) => {
    const p = toLocal(e);
    pointer.x = p.x;
    pointer.y = p.y;
    pointer.down = true;
    pointer.clicked = true;
    if (canvas.focus) canvas.focus({ preventScroll: true });
    e.preventDefault();
  });
  const up = () => {
    pointer.down = false;
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
}

export function clearEdges() {
  edges.length = 0;
}

export function installKeyboard() {
  window.addEventListener('keydown', (e) => {
    if (!keys.has(e.code)) {
      keys.add(e.code);
      if (!e.repeat) edges.push(e.code);
    }
    if (['Tab', 'F1', 'F2', 'F3', 'F4', 'Space'].includes(e.code)) e.preventDefault();
    if (e.code === 'ArrowUp' || e.code === 'ArrowDown') e.preventDefault();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());
}

export function createInputs(pad1 = 0, pad2 = 1) {
  return { p1: new Input(P1_KEYS, pad1), p2: new Input(P2_KEYS, pad2) };
}

export class Input {
  constructor(map, padIndex = 0) {
    this.map = map;
    this.padIndex = padIndex;
    this.held = {};
    this.prev = {};
    this.frame = 0;
    this.lastPress = {};
    this.used = {};
    this.dirAt = {};
    this.queued = {};
    this.fresh = new Set();
    this.gamepadSeen = false;
  }

  readGamepad() {
    const raw = {};
    if (!navigator.getGamepads) return raw;
    const pads = navigator.getGamepads();
    const pad = pads[this.padIndex] || (this.padIndex === 0 ? Array.from(pads).find(Boolean) : null);
    if (!pad) return raw;
    this.gamepadSeen = padSeen[this.padIndex] = true;
    const ax = pad.axes[0] || 0;
    const ay = pad.axes[1] || 0;
    if (ax < -DEAD) raw.left = true;
    if (ax > DEAD) raw.right = true;
    if (ay < -DEAD) raw.up = true;
    if (ay > DEAD) raw.down = true;
    if (pad.buttons[14] && pad.buttons[14].pressed) raw.left = true;
    if (pad.buttons[15] && pad.buttons[15].pressed) raw.right = true;
    if (pad.buttons[12] && pad.buttons[12].pressed) raw.up = true;
    if (pad.buttons[13] && pad.buttons[13].pressed) raw.down = true;
    for (const [idx, name] of Object.entries(PAD_BUTTONS)) {
      if (pad.buttons[idx] && pad.buttons[idx].pressed) raw[name] = true;
    }
    return raw;
  }

  // A frozen frame does not age a buffered press: a hit-stop holds the whole
  // fight, so a press made during it still comes out when the freeze ends.
  update(frozen = false) {
    if (!frozen) this.frame++;
    this.fresh = new Set();
    const raw = {};
    for (const code of keys) {
      const name = this.map[code];
      if (name) raw[name] = true;
    }
    for (const code of edges) {
      const name = this.map[code];
      if (name) raw[name] = true;
    }
    Object.assign(raw, this.readGamepad());
    // A phone plays with the on-screen pad on player one.
    if (this.padIndex === 0) touch.into(raw);

    this.prev = this.held;
    this.held = raw;

    for (const name of [...BUTTONS, ...DIRS, ...EXTRA]) {
      if (raw[name] && !this.prev[name]) this.press(name, raw);
    }
  }

  // A press keeps the direction that was held at that exact moment.
  press(name, raw) {
    // SOCD: both directions at once is neutral, so a rolled stick or two keys
    // held together cannot pick a side behind the player's back.
    const snap = { up: !!raw.up, down: !!raw.down, left: !!raw.left, right: !!raw.right };
    if (snap.left && snap.right) snap.left = snap.right = false;
    if (snap.up && snap.down) snap.up = snap.down = false;
    const at = this.lastPress[name];
    const waiting = at !== undefined && !this.used[name] && this.frame - at <= TUNE.queueFrames;
    if (waiting) {
      this.queued[name] = { f: this.frame, dir: snap };
    } else {
      this.lastPress[name] = this.frame;
      this.used[name] = false;
      this.dirAt[name] = snap;
    }
    trace.log('BUF', `${name}${waiting ? ' QUEUED' : ''}`);
    this.fresh.add(name);
  }

  promote(name) {
    const q = this.queued[name];
    if (!q) return;
    this.queued[name] = null;
    this.lastPress[name] = q.f;
    this.dirAt[name] = q.dir;
    this.used[name] = false;
  }

  lastPressFrame(name) {
    const at = this.lastPress[name];
    return at !== undefined && !this.used[name] ? at : -999;
  }

  pressed(name) {
    if (!this.peek(name)) return false;
    this.use(name);
    return true;
  }

  peek(name) {
    // A queued press takes over when the one before it is spent or too old.
    // Without the age check a mashed press could sit in the queue and never
    // come out, which reads as an eaten input.
    const q = this.queued[name];
    if (q) {
      const stale =
        this.lastPress[name] === undefined ||
        this.used[name] ||
        this.frame - this.lastPress[name] > TUNE.bufferFrames;
      if (stale) this.promote(name);
    }
    const at = this.lastPress[name];
    return at !== undefined && !this.used[name] && this.frame - at <= TUNE.bufferFrames;
  }

  use(name) {
    const age = this.lastPress[name] !== undefined ? this.frame - this.lastPress[name] : 0;
    trace.log('USE', `${name} +${age}`);
    if (this.queued[name]) this.promote(name);
    else {
      this.used[name] = true;
      this.queued[name] = null;
    }
  }

  get pointer() {
    return pointer;
  }

  clear() {
    this.lastPress = {};
    this.used = {};
    this.queued = {};
    this.dirAt = {};
    pointer.clicked = false;
  }

  heldDir(name) {
    return !!this.held[name];
  }

  // Held directions with opposing keys already cancelled out.
  cleanHeld() {
    const h = this.held;
    return {
      up: !!h.up && !h.down,
      down: !!h.down && !h.up,
      left: !!h.left && !h.right,
      right: !!h.right && !h.left,
    };
  }

  // Snapshot of the direction saved with the last press of this button.
  dir(name) {
    if (this.dirAt[name] && !this.used[name]) return this.dirAt[name];
    return this.cleanHeld();
  }

  axis() {
    const d = this.cleanHeld();
    return { x: (d.right ? 1 : 0) - (d.left ? 1 : 0), y: (d.up ? 1 : 0) - (d.down ? 1 : 0) };
  }
}

// One object for the menus: either player's pad can pick, and the mouse is
// shared.
export function mergedInput(...inputs) {
  return {
    get pointer() {
      return inputs[0].pointer;
    },
    pressed(name) {
      let hit = false;
      for (const i of inputs) if (i.pressed(name)) hit = true;
      return hit;
    },
    peek(name) {
      return inputs.some((i) => i.peek(name));
    },
    heldDir(name) {
      return inputs.some((i) => i.heldDir(name));
    },
    axis() {
      const x = inputs.reduce((a, i) => a + i.axis().x, 0);
      const y = inputs.reduce((a, i) => a + i.axis().y, 0);
      return { x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)) };
    },
    clear() {
      for (const i of inputs) i.clear();
    },
  };
}
