// Meiling SP3, RAINBOW DRAGON FIST. A shot-timeline data file.
//
// 340 frames, 300 total damage: four flurry hits (30 each, 120 = 40%) in the
// flurry shots and one huge dragon fist (180, knockdown) at impact in shot 5.
// The backdrop is scarletGate: a stone path leading to a huge red mansion gate
// at night. Shot 5 switches the backdrop to a rainbow tunnel, and the last two
// shots return to the gate.
//
// Camera notes: y is camera height. Close shots keep y around 0-8 so the whole
// fighter stays above the subtitle bar; the cheeky wake-up close-up uses y 34.
// Wide shots centre on the midpoint so both fighters and both stance stamps
// stay in frame. The cut-in band sits above Meiling at the start.
//
// Voice lines are `subtitle` events with a `voice` id.

const RAINBOW = ['#ff6188', '#ffb340', '#ffe95c', '#6ee7a0', '#5cc8ff', '#b98bff'];

export const MEILING_SP3 = {
  id: 'meiling-sp3',
  character: 'meiling',
  move: 'SP3',
  name: 'RAINBOW DRAGON FIST',
  level: 3,
  frames: 340,
  cost: 3,
  damage: 300,
  theme: { glow: '#ffd25e', accent: '#e5452e' },
  orbs: { colors: RAINBOW },

  staging: {
    attacker: { x: 470, facing: 1 },
    defender: { x: 700, facing: -1 },
  },

  cameraLimits: { x: [80, 1200], y: [-40, 140], zoom: [0.9, 4.0] },

  shots: [
    {
      id: 'nap-time',
      name: 'NAP TIME',
      from: 0,
      to: 45,
      backdrop: { id: 'scarletGate', params: { mist: 0.5, lanterns: 0.9, tunnel: 0 } },
      camera: {
        cut: true,
        keys: [
          { at: 0, x: 560, y: 22, zoom: 1.38 },
          { at: 12, x: 566, y: 20, zoom: 1.38 },
          { at: 28, x: 578, y: 14, zoom: 1.32 },
          { at: 45, x: 585, y: 12, zoom: 1.32 },
        ],
        range: { x: [500, 740], y: [0, 60], zoom: [1.2, 1.7] },
      },
      actor: {
        attacker: { x: 470, facing: 1, anim: 'sleep', rate: 0.07 },
        defender: {
          x: 'defender',
          facing: -1,
          anim: 'walk',
          rate: 0.16,
          keys: [
            { at: 6, x: 860, y: 0 },
            { at: 40, x: 700, y: 0 },
          ],
        },
      },
      draw: {
        zzz: { x: 'attacker', dx: 20, y: 94, at: 2, until: 45, count: 4, every: 7, life: 26, color: '#d9f2ff' },
        petals: { count: 18, speed: 0.26, colors: RAINBOW },
      },
      fx: [
        { at: 8, kind: 'ring', x: 'attacker', y: 8, color: '#bfe9ff', r: 26 },
      ],
    },

    {
      id: 'wake',
      name: 'THE STANCE',
      from: 45,
      to: 60,
      backdrop: { id: 'scarletGate', params: { mist: 0.5, lanterns: 0.88, tunnel: 0 } },
      camera: {
        cut: true,
        ease: 0.34,
        keys: [
          { at: 45, x: 505, y: 34, zoom: 2.5 },
          { at: 52, x: 540, y: 22, zoom: 1.9 },
          { at: 60, x: 578, y: 12, zoom: 1.48 },
        ],
        range: { x: [460, 660], y: [0, 50], zoom: [1.3, 2.8] },
      },
      actor: {
        attacker: { x: 470, facing: 1, anim: 'stand', rate: 0.14 },
        defender: { x: 840, facing: -1, anim: 'idle', rate: 0.08 },
      },
      draw: {},
      fx: [
        { at: 46, kind: 'impact', color: '#ffe9a8', alpha: 0.3 },
        { at: 48, kind: 'ring', x: 'attacker', y: 46, color: '#ffd25e', r: 42 },
        { at: 54, kind: 'ring', x: 'attacker', y: 8, color: '#d9f2ff', r: 54 },
        { at: 48, kind: 'shake', power: 2, frames: 5 },
      ],
    },

    {
      id: 'the-stance',
      name: 'THE STANCE',
      from: 60,
      to: 100,
      backdrop: { id: 'scarletGate', params: { mist: 0.65, lanterns: 0.85, tunnel: 0 } },
      camera: {
        cut: true,
        ease: 0.16,
        keys: [
          { at: 60, x: 566, y: 8, zoom: 1.4 },
          { at: 76, x: 572, y: 10, zoom: 1.44 },
          { at: 92, x: 570, y: 8, zoom: 1.48 },
          { at: 100, x: 568, y: 6, zoom: 1.52 },
        ],
        range: { x: [500, 650], y: [-10, 50], zoom: [1.25, 1.7] },
      },
      actor: {
        attacker: {
          x: 'attacker',
          facing: 1,
          anim: 'stand',
          rate: 0.12,
          keys: [
            { at: 60, x: 470, y: 0 },
            { at: 96, x: 520, y: 0 },
          ],
        },
        defender: { x: 700, facing: -1, anim: 'idle', rate: 0.08 },
      },
      draw: {
        ink: [
          { shape: 'tiger', x: 448, y: 2, at: 61, until: 100, size: 1.0, dir: 1, color: '#ffb347', glow: '#ff6a32', alpha: 0.62 },
          { shape: 'crane', x: 668, y: 2, at: 67, until: 100, size: 0.92, dir: -1, color: '#bfe9ff', glow: '#3aa8ff', alpha: 0.6 },
        ],
        qiRings: { x: 'attacker', at: 60, until: 100, count: 8, every: 5, life: 24, rise: 100, rx: 36 },
        petals: { count: 22, speed: 0.32, colors: RAINBOW },
      },
      fx: [
        { at: 64, kind: 'ring', x: 'attacker', y: 6, color: '#ff9c66', r: 44 },
        { at: 74, kind: 'ring', x: 'attacker', y: 6, color: '#d9f2ff', r: 58 },
        { at: 78, kind: 'burst', x: 'attacker', y: 58, n: 10, color: '#ffd25e' },
        { at: 86, kind: 'ring', x: 'attacker', y: 10, color: '#ffe95c', r: 48 },
      ],
    },

    {
      id: 'flurry-palm',
      name: 'THE FLURRY',
      from: 100,
      to: 117,
      backdrop: { id: 'scarletGate', params: { mist: 0.55, lanterns: 0.9, tunnel: 0 } },
      camera: {
        cut: true,
        ease: 0.32,
        keys: [
          { at: 100, x: 634, y: 2, zoom: 1.62 },
          { at: 111, x: 638, y: 0, zoom: 1.7 },
          { at: 117, x: 640, y: 2, zoom: 1.64 },
        ],
        range: { x: [520, 790], y: [-20, 60], zoom: [1.5, 2.0] },
      },
      actor: {
        attacker: { x: 572, facing: 1, anim: 'palm', rate: 0.34 },
        defender: {
          x: 'defender',
          facing: -1,
          anim: 'hit',
          rate: 0.05,
          keys: [
            { at: 100, x: 690, y: 0 },
            { at: 111, x: 690, y: 0 },
            { at: 112, x: 694, y: 5 },
            { at: 116, x: 703, y: 0 },
            { at: 117, x: 706, y: 0 },
          ],
        },
      },
      draw: {},
      fx: [
        { at: 100, kind: 'speed', n: 8, len: 46 },
        { at: 111, kind: 'ring', x: 'defender', y: 56, color: '#ff6188', r: 48 },
        { at: 111, kind: 'burst', x: 'defender', y: 56, n: 12, color: '#ffb340' },
        { at: 111, kind: 'shake', power: 2, frames: 5 },
      ],
    },

    {
      id: 'flurry-elbow',
      name: 'THE FLURRY',
      from: 117,
      to: 134,
      backdrop: { id: 'scarletGate', params: { mist: 0.55, lanterns: 0.9, tunnel: 0 } },
      camera: {
        cut: true,
        ease: 0.32,
        keys: [
          { at: 117, x: 642, y: 2, zoom: 1.62 },
          { at: 125, x: 648, y: 0, zoom: 1.7 },
          { at: 134, x: 648, y: 2, zoom: 1.64 },
        ],
        range: { x: [520, 800], y: [-20, 60], zoom: [1.5, 2.0] },
      },
      actor: {
        attacker: { x: 578, facing: 1, anim: 'elbow', rate: 0.32 },
        defender: {
          x: 'defender',
          facing: -1,
          anim: 'hit',
          rate: 0.05,
          keys: [
            { at: 117, x: 706, y: 0 },
            { at: 125, x: 712, y: 0 },
            { at: 126, x: 716, y: 5 },
            { at: 133, x: 724, y: 0 },
            { at: 134, x: 724, y: 0 },
          ],
        },
      },
      draw: {},
      fx: [
        { at: 117, kind: 'speed', n: 8, len: 46 },
        { at: 125, kind: 'ring', x: 'defender', y: 56, color: '#ffb340', r: 50 },
        { at: 125, kind: 'burst', x: 'defender', y: 56, n: 12, color: '#ffe95c' },
        { at: 125, kind: 'shake', power: 2, frames: 5 },
      ],
    },

    {
      id: 'flurry-knee',
      name: 'THE FLURRY',
      from: 134,
      to: 151,
      backdrop: { id: 'scarletGate', params: { mist: 0.55, lanterns: 0.9, tunnel: 0 } },
      camera: {
        cut: true,
        ease: 0.32,
        keys: [
          { at: 134, x: 652, y: 0, zoom: 1.62 },
          { at: 139, x: 658, y: -2, zoom: 1.7 },
          { at: 151, x: 660, y: 2, zoom: 1.64 },
        ],
        range: { x: [530, 810], y: [-20, 60], zoom: [1.5, 2.0] },
      },
      actor: {
        attacker: { x: 584, facing: 1, anim: 'knee', rate: 0.34 },
        defender: {
          x: 'defender',
          facing: -1,
          anim: 'hit',
          rate: 0.05,
          keys: [
            { at: 134, x: 724, y: 0 },
            { at: 139, x: 728, y: 0 },
            { at: 140, x: 732, y: 5 },
            { at: 150, x: 744, y: 0 },
            { at: 151, x: 744, y: 0 },
          ],
        },
      },
      draw: {},
      fx: [
        { at: 134, kind: 'speed', n: 8, len: 46 },
        { at: 139, kind: 'ring', x: 'defender', y: 54, color: '#ffe95c', r: 50 },
        { at: 139, kind: 'burst', x: 'defender', y: 54, n: 12, color: '#6ee7a0' },
        { at: 139, kind: 'shake', power: 2, frames: 5 },
      ],
    },

    {
      id: 'flurry-kick',
      name: 'THE FLURRY',
      from: 151,
      to: 170,
      backdrop: { id: 'scarletGate', params: { mist: 0.55, lanterns: 0.9, tunnel: 0 } },
      camera: {
        cut: true,
        ease: 0.32,
        keys: [
          { at: 151, x: 668, y: 2, zoom: 1.6 },
          { at: 155, x: 674, y: 0, zoom: 1.68 },
          { at: 170, x: 684, y: 4, zoom: 1.6 },
        ],
        range: { x: [545, 820], y: [-20, 60], zoom: [1.5, 1.95] },
      },
      actor: {
        attacker: { x: 592, facing: 1, anim: 'kick', rate: 0.36 },
        defender: {
          x: 'defender',
          facing: -1,
          anim: 'hit',
          rate: 0.05,
          keys: [
            { at: 151, x: 744, y: 0 },
            { at: 155, x: 748, y: 0 },
            { at: 156, x: 752, y: 6 },
            { at: 164, x: 764, y: 0 },
            { at: 170, x: 772, y: 0 },
          ],
        },
      },
      draw: {},
      fx: [
        { at: 152, kind: 'speed', n: 10, len: 54 },
        { at: 155, kind: 'ring', x: 'defender', y: 56, color: '#5cc8ff', r: 54 },
        { at: 155, kind: 'burst', x: 'defender', y: 56, n: 14, color: '#b98bff' },
        { at: 155, kind: 'shake', power: 3, frames: 6 },
        { at: 166, kind: 'speed', n: 12, len: 60 },
      ],
    },

    {
      id: 'gathering',
      name: 'GATHERING',
      from: 170,
      to: 230,
      backdrop: { id: 'scarletGate', params: { mist: 0.9, lanterns: 0.8, tunnel: 0 } },
      camera: {
        cut: true,
        ease: 0.2,
        keys: [
          { at: 170, x: 676, y: 4, zoom: 1.24 },
          { at: 190, x: 680, y: 8, zoom: 1.32 },
          { at: 214, x: 682, y: 18, zoom: 1.42 },
          { at: 230, x: 680, y: 14, zoom: 1.44 },
        ],
        range: { x: [540, 800], y: [-10, 70], zoom: [1.15, 1.7] },
      },
      actor: {
        attacker: { x: 560, facing: 1, anim: 'gather', rate: 0.18 },
        defender: { x: 790, facing: -1, anim: 'hit', hold: 1 },
      },
      draw: {
        qiRings: { x: 'attacker', at: 170, until: 230, count: 12, every: 5, life: 24, rise: 120, rx: 34 },
        dragon: { mode: 'spiral', at: 172, to: 224, until: 234, x: 'attacker', y: 6, len: 150, amp: 46, scale: 1.22, width: 8.5 },
        petals: { count: 28, speed: 0.45, colors: RAINBOW },
      },
      fx: [
        { at: 186, kind: 'ring', x: 'attacker', y: 10, color: '#ffe95c', r: 46 },
        { at: 202, kind: 'ring', x: 'attacker', y: 16, color: '#ff9c66', r: 64 },
        { at: 218, kind: 'ring', x: 'attacker', y: 24, color: '#ffffff', r: 84 },
        { at: 220, kind: 'burst', x: 'attacker', y: 58, n: 18, color: '#ffd25e' },
        { at: 222, kind: 'shake', power: 3, frames: 8 },
      ],
    },

    {
      id: 'the-fist',
      name: 'THE FIST',
      from: 230,
      to: 290,
      backdrop: {
        id: 'scarletGate',
        params: { mist: 0.15, lanterns: 0.9, tunnel: 0 },
        keys: [
          { at: 230, params: { mist: 0.15, lanterns: 0.85, tunnel: 0.08 } },
          { at: 237, params: { mist: 0.05, lanterns: 0.55, tunnel: 0.6 } },
          { at: 244, params: { mist: 0, lanterns: 0.2, tunnel: 1 } },
        ],
      },
      camera: {
        cut: true,
        ease: 0.3,
        keys: [
          { at: 230, x: 678, y: 2, zoom: 1.5 },
          { at: 240, x: 'mid', y: 6, zoom: 1.46 },
          { at: 250, x: 'mid', y: 8, zoom: 1.42 },
          { at: 258, x: 'mid', y: 6, zoom: 1.36 },
          { at: 262, x: 'mid', y: 6, zoom: 1.5 },
          { at: 272, x: 'mid', y: 8, zoom: 1.42 },
          { at: 290, x: 'mid', y: 4, zoom: 1.28 },
        ],
        range: { x: [560, 900], y: [-10, 70], zoom: [1.2, 1.85] },
      },
      actor: {
        attacker: {
          x: 'attacker',
          facing: 1,
          anim: 'fist',
          rate: 0.26,
          keys: [
            { at: 230, x: 560, y: 0 },
            { at: 242, x: 600, y: 0 },
            { at: 250, x: 624, y: 0 },
            { at: 258, x: 640, y: 0 },
            { at: 290, x: 640, y: 0 },
          ],
        },
        defender: {
          x: 'defender',
          facing: -1,
          anim: 'hit',
          hold: 1,
          keys: [
            { at: 230, x: 800, y: 0 },
            { at: 246, x: 808, y: 0 },
            { at: 254, x: 822, y: 0 },
            { at: 258, x: 832, y: 0 },
            { at: 266, x: 864, y: 0 },
            { at: 280, x: 884, y: 0 },
            { at: 290, x: 884, y: 0 },
          ],
        },
      },
      draw: {
        dragon: { mode: 'launch', at: 240, to: 258, until: 286, x: 'attacker', offset: 26, y: 60, len: 176, amp: 20, scale: 1.6, width: 10.5 },
        petals: { count: 26, speed: 0.55, colors: RAINBOW },
      },
      holdAt: 263,
      holdLen: 10,
      fx: [
        { at: 236, kind: 'speed', n: 20, len: 80 },
        { at: 240, kind: 'speed', n: 24, len: 90 },
        { at: 240, kind: 'shake', power: 3, frames: 8 },
        { at: 250, kind: 'ring', x: 'attacker', y: 56, color: '#ffd25e', r: 42 },
        { at: 258, kind: 'petals', x: 'defender', y: 54, n: 24, colors: RAINBOW },
        { at: 259, kind: 'ring', x: 'defender', y: 54, color: '#ffb340', r: 70 },
        { at: 260, kind: 'ring', x: 'defender', y: 54, color: '#ff6188', r: 94 },
        { at: 261, kind: 'ring', x: 'defender', y: 54, color: '#5cc8ff', r: 116 },
        { at: 262, kind: 'burst', x: 'defender', y: 54, n: 22, color: '#ffd25e' },
        { at: 264, kind: 'ring', x: 'defender', y: 54, color: '#ffe95c', r: 132 },
        { at: 276, kind: 'ring', x: 'defender', y: 12, color: '#ffb340', r: 56 },
      ],
    },

    {
      id: 'back-to-work-brush',
      name: 'BACK TO WORK',
      from: 290,
      to: 312,
      backdrop: { id: 'scarletGate', params: { mist: 0.5, lanterns: 0.85, tunnel: 0 } },
      camera: {
        cut: true,
        ease: 0.25,
        keys: [
          { at: 290, x: 700, y: 10, zoom: 1.25 },
          { at: 312, x: 702, y: 8, zoom: 1.3 },
        ],
        range: { x: [600, 800], y: [0, 50], zoom: [1.1, 1.5] },
      },
      actor: {
        attacker: { x: 600, facing: 1, anim: 'brush', rate: 0.18 },
        defender: { x: 810, facing: -1, anim: 'knockdown', hold: 0, free: true },
      },
      draw: {
        petals: { count: 26, speed: 0.5, colors: RAINBOW },
      },
      fx: [
        { at: 292, kind: 'petals', x: 'attacker', y: 54, n: 18, colors: RAINBOW },
        { at: 298, kind: 'ring', x: 'attacker', y: 6, color: '#ffd25e', r: 36 },
      ],
    },

    {
      id: 'back-to-work',
      name: 'BACK TO WORK',
      from: 312,
      to: 340,
      backdrop: { id: 'scarletGate', params: { mist: 0.55, lanterns: 0.8, tunnel: 0 } },
      camera: {
        cut: false,
        ease: 0.2,
        keys: [
          { at: 312, x: 700, y: 10, zoom: 1.28 },
          { at: 340, x: 692, y: 8, zoom: 1.2 },
        ],
        range: { x: [600, 800], y: [0, 50], zoom: [1.1, 1.5] },
      },
      actor: {
        attacker: { x: 600, facing: 1, anim: 'sleep', rate: 0.07 },
        defender: { x: 810, facing: -1, anim: 'knockdown', hold: 0, free: true },
      },
      draw: {
        petals: { count: 22, speed: 0.3, colors: RAINBOW },
        zzz: { x: 'attacker', dx: 26, y: 96, at: 318, until: 340, count: 4, every: 6, life: 26, color: '#d9f2ff' },
      },
      fx: [],
    },
  ],

  hits: [
    { at: 111, dmg: 30, orb: 0 },
    { at: 125, dmg: 30, orb: 1 },
    { at: 139, dmg: 30, orb: 2 },
    { at: 155, dmg: 30, orb: 3 },
    { at: 258, dmg: 180, big: true, knockdown: true },
  ],

  events: [
    { type: 'subtitle', at: 4, hold: 38, text: "...ZZZ... OH. SOMEONE'S HERE.", voice: 'hong-sp3-1' },
    { type: 'subtitle', at: 48, hold: 48, text: 'NO ONE PASSES THIS GATE.', voice: 'hong-sp3-2' },
    { type: 'subtitle', at: 102, hold: 64, text: 'TIGER... CRANE... DRAGON!', voice: 'hong-sp3-3' },
    { type: 'subtitle', at: 174, hold: 52, text: "THIS ONE'S THE REAL THING!", voice: 'hong-sp3-4' },
    { type: 'subtitle', at: 246, hold: 42, text: 'RAINBOW DRAGON FIST!', voice: 'hong-sp3-5' },
    { type: 'subtitle', at: 294, hold: 42, text: '...OKAY. BACK TO NAPPING.', voice: 'hong-sp3-6' },
  ],
};
