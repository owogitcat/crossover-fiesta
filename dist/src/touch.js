// On-screen controls for phones.
//
// A phone is detected from the device itself: a touch screen with no mouse, or
// a small touch screen. A desktop never sees the pad, and the keyboard keeps
// working beside it. The pad feeds the same input path as the keys: held names
// for directions, and one edge per press for the buttons.

const root = { el: null };

// A phone or a tablet: touch first, without a mouse to go with it.
function isPhone() {
  const touchable = (navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window;
  if (!touchable) return false;
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const fine = window.matchMedia && window.matchMedia('(any-pointer: fine)').matches;
  const small = Math.min(window.innerWidth || 0, window.innerHeight || 0) < 700;
  return (coarse && !fine) || (small && (navigator.maxTouchPoints || 0) > 0);
}

export const touch = {
  on: false,
  held: new Set(),
  edges: [],

  press(name) {
    if (!this.held.has(name)) this.edges.push(name);
    this.held.add(name);
  },

  release(name) {
    this.held.delete(name);
  },

  // Fold the pad into the raw key state for one frame. The edges are the taps
  // that came and went between two frames, so a quick tap is never lost.
  into(target) {
    for (const name of this.held) target[name] = true;
    for (const name of this.edges) target[name] = true;
    this.edges.length = 0;
    return target;
  },

  clear() {
    this.held.clear();
    this.edges.length = 0;
    if (root.el) for (const b of root.el.querySelectorAll('.on')) b.classList.remove('on');
  },

  // The pad only shows while a round is on screen. Menus work by tapping.
  sync(mode) {
    if (!this.on || !root.el) return;
    const playing = mode === 'fight' || mode === 'intro' || mode === 'ko';
    root.el.classList.toggle('playing', playing);
    root.el.classList.toggle('fighting', mode === 'fight');
    // A phone needs a way back from Result, Pause, About, Changelog, Move
    // List and the other menu screens. The same button sends ESC.
    root.el.classList.toggle('menubar', !!mode && mode !== 'boot' && mode !== 'title' && !playing);
    if (!playing) this.clear();
  },
};

// One button. A finger that slides off still counts as held, because the
// element keeps the pointer until it lifts.
function bindButton(el, name) {
  const down = (e) => {
    e.preventDefault();
    if (el.setPointerCapture) {
      try {
        el.setPointerCapture(e.pointerId);
      } catch (err) {
        // A stale pointer id is not a reason to drop the press.
      }
    }
    el.classList.add('on');
    touch.press(name);
  };
  const up = (e) => {
    if (e) e.preventDefault();
    el.classList.remove('on');
    touch.release(name);
  };
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}

function button(name, label, cls) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'btn ' + cls;
  el.dataset.name = name;
  el.textContent = label;
  el.setAttribute('aria-label', label);
  bindButton(el, name);
  return el;
}

function cluster(cls) {
  const el = document.createElement('div');
  el.className = 'cluster ' + cls;
  return el;
}

function build() {
  const layer = document.createElement('div');
  layer.id = 'touch';

  const dpad = cluster('dpad');
  dpad.append(
    button('up', '▲', 'up'),
    button('left', '◀', 'left'),
    button('right', '▶', 'right'),
    button('down', '▼', 'down')
  );

  const acts = cluster('acts');
  acts.append(
    button('S', 'SPEC', 's'),
    button('P', 'SUPER', 'p'),
    button('D', 'DRIVE', 'd'),
    button('L', 'LIGHT', 'l'),
    button('M', 'MED', 'm'),
    button('H', 'HEAVY', 'h')
  );

  const menu = button('escape', 'MENU', 'menu');

  layer.append(dpad, acts, menu);
  document.body.append(layer);
  root.el = layer;
}

// Call once at boot. True when the pad was installed.
export function installTouch() {
  if (touch.on) return true;
  if (!isPhone()) return false;
  touch.on = true;
  document.body.classList.add('touch-on');
  build();
  window.addEventListener('blur', () => touch.clear());
  return true;
}
