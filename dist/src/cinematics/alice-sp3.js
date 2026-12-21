// Alice SP3, MARIONETTE JUDGMENT. A shot-timeline data file.
//
// 330 frames, 300 total damage: seven doll strikes in the dance (28 each, 196)
// and a three-beat firework chain in the finale (30 + 36 + 38, 104). The last
// firework is the knockdown. Backdrop: puppetTheater, with its curtain opening
// animated on shot 1 and closing on shot 6.
//
// Alice and the foe are drawn with their own pack's sprites, like the other
// cinematics; the shot picks the sprite animation and frame. The cast is drawn
// with the shared doll art (vfx.drawPuppet, the same figure Alice's familiars
// use) in Alice's pack palette.
//
// Voice lines are `subtitle` events with a `voice` id. Audio is not attached
// yet; the ids are stored so it can be added later.

const WEAPONS = ['lance', 'sword', 'shield', 'cannon'];

// Shot 2: two rows of dolls hanging from the rafters, lowering one by one.
function castDolls() {
  const list = [];
  for (let i = 0; i < 14; i++) {
    const x = 450 + i * 30;
    const hang = 178;
    const low = 114 + (i % 3) * 10;
    list.push({
      at: 50,
      x,
      y: hang,
      weapon: WEAPONS[i % 4],
      anim: 'idle',
      dir: x < 650 ? 1 : -1,
      string: true,
      glint: true,
      hang: true,
      keys: [
        { at: 52 + i * 3, x, y: hang },
        { at: 70 + i * 3, x, y: low },
        { at: 92 + i * 2, x, y: low + 6 },
      ],
    });
  }
  for (let i = 0; i < 8; i++) {
    const x = 472 + i * 52;
    const hang = 186;
    const low = 150 + (i % 2) * 10;
    list.push({
      at: 50,
      x,
      y: hang,
      weapon: WEAPONS[(i + 1) % 4],
      anim: 'idle',
      dir: x < 650 ? 1 : -1,
      string: true,
      glint: true,
      hang: true,
      keys: [
        { at: 58 + i * 4, x, y: hang },
        { at: 78 + i * 4, x, y: low },
      ],
    });
  }
  return list;
}

// Shot 3: dolls fly in from all sides; the last four come through the flats.
const BINDING_DOLLS = [
  { at: 112, weapon: 'lance', anim: 'fly', dir: 1, glint: true, keys: [{ at: 112, x: 430, y: 150 }, { at: 126, x: 596, y: 84 }, { at: 170, x: 598, y: 78 }] },
  { at: 114, weapon: 'sword', anim: 'fly', dir: -1, glint: true, keys: [{ at: 114, x: 870, y: 130 }, { at: 128, x: 706, y: 78 }, { at: 170, x: 704, y: 74 }] },
  { at: 118, weapon: 'shield', anim: 'fly', dir: 1, glint: true, keys: [{ at: 118, x: 520, y: 250 }, { at: 132, x: 606, y: 128 }, { at: 170, x: 608, y: 112 }] },
  { at: 120, weapon: 'cannon', anim: 'fly', dir: -1, glint: true, keys: [{ at: 120, x: 780, y: 255 }, { at: 134, x: 694, y: 124 }, { at: 170, x: 692, y: 112 }] },
  { at: 138, weapon: 'sword', anim: 'fly', dir: 1, glint: true, keys: [{ at: 138, x: 440, y: 120 }, { at: 150, x: 590, y: 56 }, { at: 170, x: 592, y: 58 }] },
  { at: 140, weapon: 'lance', anim: 'fly', dir: -1, glint: true, keys: [{ at: 140, x: 860, y: 110 }, { at: 152, x: 710, y: 58 }, { at: 170, x: 708, y: 58 }] },
  { at: 146, weapon: 'cannon', anim: 'fly', dir: 1, glint: true, keys: [{ at: 146, x: 430, y: 70 }, { at: 158, x: 618, y: 44 }, { at: 170, x: 618, y: 44 }] },
  { at: 148, weapon: 'shield', anim: 'fly', dir: -1, glint: true, keys: [{ at: 148, x: 870, y: 70 }, { at: 160, x: 682, y: 44 }, { at: 170, x: 682, y: 44 }] },
];

// Shot 4: seven dolls, one strike each, at ten-frame intervals.
const DANCE_HITS = [182, 192, 202, 212, 222, 232, 242];
const DANCE_HOMES = [
  [596, 98],
  [650, 124],
  [706, 94],
  [588, 46],
  [714, 44],
  [602, 10],
  [704, 8],
];

function danceDolls() {
  return DANCE_HITS.map((ht, i) => {
    const hx = DANCE_HOMES[i][0];
    const hy = DANCE_HOMES[i][1];
    const tx = 650 + (i % 2 ? -18 : 18);
    const ty = 56 + (i % 3) * 6;
    return {
      at: 170,
      weapon: WEAPONS[i % 4],
      anim: i % 2 ? 'attack2' : 'attack',
      animAt: ht - 2,
      rate: 0.6,
      dir: hx < 650 ? 1 : -1,
      glint: true,
      keys: [
        { at: ht - 12, x: hx, y: hy },
        { at: ht - 2, x: hx, y: hy },
        { at: ht, x: tx, y: ty },
        { at: ht + 2, x: tx + (i % 2 ? -4 : 4), y: ty },
        { at: ht + 11, x: hx, y: hy },
      ],
    };
  });
}

function danceFx() {
  const list = [];
  DANCE_HITS.forEach((ht, i) => {
    const dx = i % 2 ? -18 : 18;
    const y = 58 + (i % 3) * 6;
    list.push({ at: ht, kind: 'ring', x: 'defender', dx, y, color: i % 2 ? '#ffd25e' : '#ffffff', r: 36 });
    list.push({ at: ht, kind: 'burst', x: 'defender', dx, y, n: 9, color: i % 3 === 0 ? '#9fd0ff' : '#fff3c4' });
  });
  return list;
}

// Shot 5: eight dolls close a ring around the foe, glow white, and burst in
// three groups on the three firework hits (282, 289, 296).
const RING_X = [58, 41, 0, -41, -58, -41, 0, 41];
const RING_Y = [0, 18, 26, 18, 0, -18, -26, -18];

function finaleDolls() {
  return RING_X.map((dx, i) => {
    const rx = 650 + dx;
    const ry = 46 + RING_Y[i];
    const sx = i % 2 ? 890 : 410;
    const sy = 30 + i * 11;
    return {
      at: 252,
      weapon: WEAPONS[(i + 2) % 4],
      anim: 'fly',
      dir: dx < 0 ? 1 : dx > 0 ? -1 : i < 4 ? 1 : -1,
      glint: true,
      glowAt: 268,
      until: i < 3 ? 282 : i < 6 ? 289 : 296,
      keys: [
        { at: 252, x: sx, y: sy },
        { at: 260, x: rx + (sx < 650 ? -20 : 20), y: ry + 6 },
        { at: 268, x: rx, y: ry },
      ],
    };
  });
}

export const ALICE_SP3 = {
  id: 'alice-sp3',
  character: 'alice',
  move: 'SP3',
  name: 'MARIONETTE JUDGMENT',
  level: 3,
  frames: 330,
  cost: 3,
  damage: 300,
  theme: { glow: '#ffd25e', accent: '#9fd0ff' },

  // Doll strike flashes are white with pale gold and blue traces.
  orbs: {
    colors: ['#ffffff', '#fff3c4', '#bfefff', '#ffffff', '#ffe9a8', '#dff6ff', '#ffffff', '#bfefff'],
  },

  // Fixed marks: Alice stage left, the foe centre stage.
  staging: {
    attacker: { x: 500, facing: 1 },
    defender: { x: 650, facing: -1 },
  },

  cameraLimits: { x: [80, 1200], y: [-40, 140], zoom: [0.9, 4.4] },

  shots: [
    {
      // Curtain Up: the proscenium from the audience, dead still. The velvet
      // curtains open on the little puppet theater; Alice stands stage left
      // with raised hands and silver threads running up out of the frame.
      id: 'curtain-up',
      name: 'CURTAIN UP',
      from: 0,
      to: 50,
      backdrop: {
        id: 'puppetTheater',
        params: { open: 0.08, lamps: 1 },
        keys: [
          { at: 0, params: { open: 0.08, lamps: 1 } },
          { at: 34, params: { open: 0.94, lamps: 1 } },
        ],
      },
      camera: {
        cut: true,
        ease: 1,
        keys: [{ at: 0, x: 640, y: 44, zoom: 1.0 }],
        range: { x: [640, 640], y: [44, 44], zoom: [1.0, 1.0] },
      },
      actor: {
        attacker: { x: 500, facing: 1, anim: '236S', rate: 0.12 },
        defender: { x: 650, facing: -1, anim: 'idle', hold: 0 },
      },
      draw: {
        strings: { x: 'attacker', n: 4, y: 64, spread: 8, top: 600 },
      },
      fx: [
        { at: 2, kind: 'impact', color: '#ffe9a8', alpha: 0.22 },
        { at: 4, kind: 'shake', power: 1.5, frames: 6 },
        { at: 12, kind: 'ring', x: 'mid', y: 10, color: '#ffd25e', r: 76 },
        { at: 22, kind: 'ring', x: 'mid', y: 10, color: '#ffd25e', r: 92 },
        { at: 36, kind: 'impact', color: '#ffe9a8', alpha: 0.18 },
      ],
    },

    {
      // The Cast: a slow crane from the stage floor up to the rafters. The
      // cast hangs in the dark and lowers one by one, each with a weapon.
      id: 'the-cast',
      name: 'THE CAST',
      from: 50,
      to: 110,
      backdrop: {
        id: 'puppetTheater',
        params: { open: 0.94, lamps: 0.45 },
        dim: 0.24,
      },
      camera: {
        cut: true,
        ease: 0.18,
        keys: [
          { at: 50, x: 640, y: 44, zoom: 1.0 },
          { at: 66, x: 640, y: 58, zoom: 1.03 },
          { at: 88, x: 640, y: 96, zoom: 1.1 },
          { at: 110, x: 640, y: 112, zoom: 1.14 },
        ],
        range: { x: [630, 650], y: [40, 122], zoom: [0.98, 1.18] },
      },
      actor: {
        attacker: { x: 500, facing: 1, anim: '236S', rate: 0.1 },
        defender: { x: 650, facing: -1, anim: 'idle', hold: 0 },
      },
      draw: {
        strings: { x: 'attacker', n: 4, y: 64, spread: 8, top: 600 },
        dolls: castDolls(),
      },
      fx: [
        { at: 52, kind: 'impact', color: '#ffe9a8', alpha: 0.18 },
        { at: 56, kind: 'shake', power: 1.5, frames: 8 },
        { at: 70, kind: 'ring', x: 'mid', y: 40, color: '#ffd25e', r: 88 },
        { at: 84, kind: 'shake', power: 1.5, frames: 6 },
        { at: 92, kind: 'ring', x: 'mid', y: 30, color: '#9fd0ff', r: 70 },
      ],
    },

    {
      // The Binding: quick cuts close on the foe. Dolls fly in from every side,
      // more pour through the torn flats, and the threads pull the foe up into
      // a stiff guard.
      id: 'the-binding',
      name: 'THE BINDING',
      from: 110,
      to: 170,
      backdrop: {
        id: 'puppetTheater',
        params: { open: 0.94, lamps: 0.5 },
        dim: 0.2,
      },
      camera: {
        cut: true,
        ease: 0.3,
        keys: [
          { at: 110, x: 650, y: 34, zoom: 2.35 },
          { at: 126, x: 652, y: 34, zoom: 2.35 },
          { at: 128, x: 612, y: 56, zoom: 2.7 },
          { at: 140, x: 614, y: 54, zoom: 2.7 },
          { at: 142, x: 690, y: 24, zoom: 2.5 },
          { at: 152, x: 690, y: 24, zoom: 2.5 },
          { at: 154, x: 650, y: 70, zoom: 2.9 },
          { at: 164, x: 650, y: 68, zoom: 2.85 },
          { at: 166, x: 652, y: 48, zoom: 2.3 },
          { at: 170, x: 652, y: 48, zoom: 2.3 },
        ],
        range: { x: [590, 720], y: [10, 95], zoom: [2.1, 3.1] },
      },
      actor: {
        attacker: { x: 500, facing: 1, anim: '623S', rate: 0.15 },
        defender: {
          facing: -1,
          anim: 'block',
          hold: 0,
          keys: [
            { at: 110, x: 650, y: 0 },
            { at: 142, x: 650, y: 0 },
            { at: 154, x: 650, y: 16 },
            { at: 166, x: 648, y: 18 },
            { at: 170, x: 648, y: 16 },
          ],
        },
      },
      draw: {
        chains: true,
        dolls: BINDING_DOLLS,
      },
      fx: [
        { at: 112, kind: 'impact', color: '#ffe9a8', alpha: 0.2 },
        { at: 126, kind: 'shake', power: 2, frames: 6 },
        { at: 138, kind: 'impact', color: '#ffd25e', alpha: 0.4 },
        { at: 138, kind: 'shake', power: 6, frames: 10 },
        { at: 138, kind: 'ring', x: 'defender', y: 40, color: '#ffd25e', r: 120 },
        { at: 138, kind: 'burst', x: 'defender', y: 60, n: 18, color: '#f6ecd4' },
        { at: 144, kind: 'ring', x: 'defender', y: 56, color: '#ffffff', r: 70 },
        { at: 150, kind: 'ring', x: 'defender', y: 56, color: '#ffd25e', r: 54 },
        { at: 154, kind: 'shake', power: 3, frames: 8 },
        { at: 154, kind: 'speed', n: 14, len: 50 },
        { at: 162, kind: 'burst', x: 'defender', y: 60, n: 14, color: '#9fd0ff' },
        { at: 166, kind: 'ring', x: 'defender', y: 50, color: '#ffffff', r: 60 },
      ],
    },

    {
      // Dance of the Dolls: the camera cuts to a new angle on every strike.
      // Each doll dashes in on its turn, the foe jerks on its strings, and the
      // lights step blue, gold, red with every hit.
      id: 'dance-of-the-dolls',
      name: 'DANCE OF THE DOLLS',
      from: 170,
      to: 250,
      backdrop: {
        id: 'puppetTheater',
        params: { open: 0.94, lamps: 0.7 },
        dim: 0.14,
      },
      camera: {
        cut: true,
        ease: 0.5,
        preset: 'cuts',
        range: { x: [590, 720], y: [0, 95], zoom: [1.7, 3.2] },
      },
      actor: {
        attacker: {
          facing: 1,
          anim: '236S',
          rate: 0.1,
          keys: [
            { at: 170, x: 500 },
            { at: 182, x: 504 },
            { at: 192, x: 498 },
            { at: 202, x: 504 },
            { at: 212, x: 497 },
            { at: 222, x: 504 },
            { at: 232, x: 498 },
            { at: 242, x: 504 },
            { at: 250, x: 500 },
          ],
        },
        defender: {
          facing: -1,
          anim: 'walk',
          rate: 0.08,
          keys: [
            { at: 170, x: 650, y: 0 },
            { at: 182, x: 656, y: 2 },
            { at: 188, x: 648, y: 0 },
            { at: 192, x: 642, y: 4 },
            { at: 198, x: 652, y: 0 },
            { at: 202, x: 657, y: 2 },
            { at: 208, x: 646, y: 0 },
            { at: 212, x: 641, y: 4 },
            { at: 218, x: 651, y: 1 },
            { at: 222, x: 657, y: 2 },
            { at: 228, x: 646, y: 0 },
            { at: 232, x: 642, y: 4 },
            { at: 238, x: 652, y: 0 },
            { at: 242, x: 656, y: 2 },
            { at: 250, x: 650, y: 0 },
          ],
        },
      },
      draw: {
        wash: { colors: ['#3b7bff', '#ffd25e', '#e5384f'], span: 10, alpha: 0.22 },
        dolls: danceDolls(),
      },
      fx: danceFx(),
    },

    {
      // Grand Finale: the camera pushes in on Alice's hands, then cuts wide.
      // The house goes dark but for a spotlight on the foe; the dolls close a
      // ring, turn white, and burst in three waves like fireworks.
      id: 'grand-finale',
      name: 'GRAND FINALE',
      from: 250,
      to: 300,
      backdrop: {
        id: 'puppetTheater',
        params: { open: 0.94, lamps: 0.15 },
        dim: 0.66,
      },
      camera: {
        cut: true,
        ease: 0.26,
        keys: [
          { at: 250, x: 552, y: 8, zoom: 1.42 },
          { at: 264, x: 526, y: 20, zoom: 3.25 },
          { at: 272, x: 526, y: 20, zoom: 3.55 },
          { at: 274, x: 650, y: 16, zoom: 1.62 },
          { at: 284, x: 650, y: 16, zoom: 1.74 },
          { at: 300, x: 650, y: 18, zoom: 1.82 },
        ],
        range: { x: [480, 720], y: [0, 45], zoom: [1.4, 3.8] },
      },
      actor: {
        attacker: { x: 500, facing: 1, anim: '412S', rate: 0.6 },
        defender: { x: 650, facing: -1, anim: 'block', hold: 0 },
      },
      draw: {
        glow: { x: 'defender', dx: 0, y: 58, r: 88, color: '#fff3c4' },
        dolls: finaleDolls(),
      },
      fx: [
        { at: 254, kind: 'ring', x: 'attacker', y: 46, color: '#ffd25e', r: 30 },
        { at: 264, kind: 'shake', power: 1.5, frames: 6 },
        { at: 274, kind: 'ring', x: 'defender', y: 58, color: '#fff3c4', r: 86 },
        { at: 282, kind: 'ring', x: 'defender', y: 58, color: '#ffe9a8', r: 90 },
        { at: 282, kind: 'burst', x: 'defender', y: 58, n: 26, color: '#ffd25e' },
        { at: 282, kind: 'burst', x: 'defender', y: 62, n: 14, color: '#ffffff' },
        { at: 282, kind: 'shake', power: 4, frames: 10 },
        { at: 289, kind: 'ring', x: 'defender', y: 58, color: '#bfefff', r: 100 },
        { at: 289, kind: 'burst', x: 'defender', y: 58, n: 28, color: '#9fd0ff' },
        { at: 289, kind: 'burst', x: 'defender', y: 62, n: 14, color: '#ffffff' },
        { at: 289, kind: 'shake', power: 4, frames: 10 },
        { at: 296, kind: 'ring', x: 'defender', y: 58, color: '#9fd0ff', r: 130 },
        { at: 296, kind: 'burst', x: 'defender', y: 58, n: 34, color: '#ffd25e' },
        { at: 296, kind: 'burst', x: 'defender', y: 60, n: 24, color: '#ffffff' },
        { at: 296, kind: 'shake', power: 6, frames: 12 },
      ],
    },

    {
      // Bow: back to the still audience view. The curtains close, paper scraps
      // and thread ends drift down, Alice bows, and the foe slumps to the floor.
      id: 'bow',
      name: 'BOW',
      from: 300,
      to: 330,
      backdrop: {
        id: 'puppetTheater',
        params: { open: 0.94, lamps: 1 },
        keys: [
          { at: 300, params: { open: 0.94, lamps: 1 } },
          { at: 328, params: { open: 0.06, lamps: 0.7 } },
        ],
      },
      camera: {
        cut: true,
        ease: 1,
        keys: [{ at: 300, x: 640, y: 44, zoom: 1.0 }],
        range: { x: [640, 640], y: [44, 44], zoom: [1.0, 1.0] },
      },
      actor: {
        attacker: { x: 500, facing: 1, anim: 'win', rate: 0.3 },
        defender: {
          facing: -1,
          keys: [
            { at: 300, x: 650, y: 14 },
            { at: 312, x: 638, y: 0 },
            { at: 330, x: 636, y: 0 },
          ],
        },
      },
      draw: { scraps: true },
      fx: [
        { at: 302, kind: 'ring', x: 'attacker', y: 34, color: '#ffd25e', r: 40 },
        { at: 306, kind: 'burst', x: 'attacker', y: 30, n: 10, color: '#ffe9a8' },
        { at: 310, kind: 'impact', color: '#ffe9a8', alpha: 0.16 },
        { at: 318, kind: 'ring', x: 'attacker', y: 44, color: '#9fd0ff', r: 46 },
      ],
    },
  ],

  // Seven doll strikes in the dance (28 each = 196) and three firework hits
  // (30 + 36 + 38 = 104). 196 + 104 = 300. The last firework is the knockdown.
  hits: [
    { at: 182, dmg: 28, orb: 0 },
    { at: 192, dmg: 28, orb: 1 },
    { at: 202, dmg: 28, orb: 2 },
    { at: 212, dmg: 28, orb: 3 },
    { at: 222, dmg: 28, orb: 4 },
    { at: 232, dmg: 28, orb: 5 },
    { at: 242, dmg: 28, orb: 6 },
    { at: 282, dmg: 30 },
    { at: 289, dmg: 36 },
    { at: 296, dmg: 38, big: true },
  ],

  // Every voice line, word for word, as subtitle events with a voice id.
  events: [
    { type: 'subtitle', at: 6, voice: 'alice-sp3-1', text: 'THE CURTAIN RISES.', hold: 34 },
    { type: 'subtitle', at: 54, voice: 'alice-sp3-2', text: 'MY LITTLE ACTORS, TAKE YOUR PLACES.', hold: 46 },
    { type: 'subtitle', at: 114, voice: 'alice-sp3-3', text: 'NOW. DANCE FOR ME.', hold: 38 },
    { type: 'subtitle', at: 174, voice: 'alice-sp3-4', text: 'ONE STEP LEFT. ONE STEP RIGHT. AND THE FINAL BOW.', hold: 68 },
    { type: 'subtitle', at: 254, voice: 'alice-sp3-5', text: '...AND SO, THE END.', hold: 38 },
    { type: 'subtitle', at: 303, voice: 'alice-sp3-6', text: 'THANK YOU FOR YOUR ATTENTION.', hold: 25 },
  ],
};

export default ALICE_SP3;
