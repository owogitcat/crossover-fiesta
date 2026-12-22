// Mokou level 3, both versions, as shot-timeline data.
//
// UNDYING FLAME (mokou-sp3): 300 frames, 300 damage. Three cuts in shot 3
// (3 x 60), one pillar in shot 4 (40) and one large detonation in shot 5 (80).
// UNDYING PHOENIX (mokou-sp3-phoenix): 420 frames, 420 damage. Three sprint
// hits (3 x 40), four seal hits (4 x 25) and one huge impact hit (200). The
// +20 percent of the PHOENIX state is already inside these totals.
//
// Subtitles are `subtitle` events with a `voice` id that matches the pack's
// voice map (characters/touhou/mokou/character.json). The pack sets `voiceLines`.

const FLAME = '#ff8a3c';
const GOLD = '#ffd25e';
const HOT = '#fff3cc';
const ASH = ['#3a2a28', '#6a5a4e', '#ff9a3c', '#ffd25e', '#fff1dc'];
const EMBERS = ['#ff8a3c', '#ffd25e', '#e8381f', '#fff1dc'];
const PHOENIX_ASH = ['#6a5a4e', '#bfe6ff', '#ffd25e', '#fffbe8', '#3a2a28'];

// 1. UNDYING FLAME --------------------------------------------------------

export const MOKOU_SP3 = {
  id: 'mokou-sp3',
  character: 'mokou',
  move: 'SP3',
  name: 'UNDYING FLAME',
  level: 3,
  frames: 300,
  cost: 3,
  damage: 300,
  voiceLines: true,
  theme: { glow: FLAME, accent: GOLD },

  staging: {
    attacker: { x: 520, facing: 1 },
    defender: { x: 690, facing: -1 },
  },

  cameraLimits: { x: [80, 1200], y: [-30, 150], zoom: [0.9, 5.2] },

  shots: [
    // 1. 0-40: extreme close-up on one ember in the dark, pulling back to
    // Mokou with her hands in her pockets.
    {
      id: 'ember',
      name: 'ONE EMBER',
      from: 0,
      to: 40,
      backdrop: {
        id: 'bambooPyre',
        params: { fire: 0.04, dark: 0.75, sway: 0.35 },
        keys: [
          { at: 0, params: { fire: 0.04, dark: 0.78, sway: 0.35 } },
          { at: 40, params: { fire: 0.1, dark: 0.5, sway: 0.45 } },
        ],
        dim: 0.18,
      },
      camera: {
        cut: true,
        ease: 0.12,
        keys: [
          { at: 0, x: 548, y: 108, zoom: 5.0 },
          { at: 12, x: 542, y: 104, zoom: 4.2 },
          { at: 26, x: 532, y: 86, zoom: 3.1 },
          { at: 40, x: 524, y: 62, zoom: 2.3 },
        ],
        range: { x: [470, 640], y: [30, 130], zoom: [2.0, 5.2] },
      },
      actor: {
        attacker: { x: 520, facing: 1, anim: 'idle', rate: 0.06 },
        defender: { x: 690, facing: -1, anim: 'hit', hold: 0 },
      },
      draw: {
        props: [
          { kind: 'featherFall', x: 'mid', y: 20, from: 0, to: 40, n: 6, spread: 70, speed: 0.35, colors: EMBERS },
        ],
      },
      fx: [
        { at: 4, kind: 'ring', x: 'attacker', y: 78, color: FLAME, r: 14 },
        { at: 8, kind: 'ring', x: 'attacker', y: 78, color: GOLD, r: 8 },
        { at: 20, kind: 'burst', x: 'attacker', y: 78, n: 6, color: GOLD },
      ],
    },

    // 2. 40-100: a side tracking shot as she runs up a bamboo trunk and flips
    // off, her footsteps leaving burning scars and igniting the stalks.
    {
      id: 'trunk-run',
      name: 'UP THE TRUNK',
      from: 40,
      to: 100,
      backdrop: {
        id: 'bambooPyre',
        params: { fire: 0.12, dark: 0.42, sway: 0.5 },
        keys: [
          { at: 40, params: { fire: 0.12, dark: 0.42, sway: 0.5 } },
          { at: 72, params: { fire: 0.34, dark: 0.3, sway: 0.6 } },
          { at: 100, params: { fire: 0.52, dark: 0.22, sway: 0.7 } },
        ],
      },
      camera: {
        cut: true,
        ease: 0.2,
        keys: [
          { at: 40, x: 540, y: 26, zoom: 1.28 },
          { at: 58, x: 610, y: 40, zoom: 1.24 },
          { at: 76, x: 664, y: 78, zoom: 1.3 },
          { at: 90, x: 700, y: 66, zoom: 1.34 },
          { at: 100, x: 720, y: 58, zoom: 1.34 },
        ],
        range: { x: [480, 840], y: [0, 140], zoom: [1.05, 1.5] },
      },
      actor: {
        attacker: {
          facing: 1,
          anim: 'PK_WALLRUN',
          rate: 0.45,
          keys: [
            { at: 40, x: 458, y: 0 },
            { at: 56, x: 556, y: 0 },
            { at: 70, x: 600, y: 62 },
            { at: 82, x: 612, y: 138 },
            { at: 92, x: 648, y: 150 },
            { at: 100, x: 684, y: 116 },
          ],
        },
        defender: { x: 760, facing: -1, anim: 'hit', hold: 0 },
      },
      draw: {
        props: [
          { kind: 'burnLine', x: 458, y: 2, x2: 556, y2: 2, from: 40, to: 100, w: 16, color: FLAME, grow: 14 },
          { kind: 'burnLine', x: 600, y: 0, x2: 600, y2: 138, from: 58, to: 100, w: 18, color: GOLD, grow: 16 },
          { kind: 'featherFall', x: 'attacker', y: 10, from: 48, to: 100, n: 12, spread: 80, speed: 0.5, colors: EMBERS },
          { kind: 'fireWings', x: 'attacker', y: 70, from: 84, to: 100, spread: 0.6, len: 44, color: FLAME, hot: HOT },
        ],
      },
      fx: [
        { at: 56, kind: 'ring', x: 'attacker', y: 6, color: FLAME, r: 22 },
        { at: 62, kind: 'burst', x: 'attacker', y: 20, n: 8, color: GOLD },
        { at: 74, kind: 'ring', x: 'attacker', y: 60, color: FLAME, r: 26 },
        { at: 84, kind: 'burst', x: 'attacker', y: 110, n: 10, color: GOLD },
        { at: 86, kind: 'shake', power: 2, frames: 6 },
        { at: 94, kind: 'ring', x: 'attacker', y: 104, color: GOLD, r: 32 },
      ],
    },

    // 3. 100-170: three quick cuts: a wall kick, a vault off the foe's head, a
    // flame dive. Each lights a fire stack with a ring. 3 x 60 = 180.
    {
      id: 'three-cuts',
      name: 'ONE, TWO, THREE',
      from: 100,
      to: 170,
      backdrop: {
        id: 'bambooPyre',
        params: { fire: 0.56, dark: 0.18, sway: 0.65 },
        keys: [
          { at: 100, params: { fire: 0.56, dark: 0.18, sway: 0.65 } },
          { at: 170, params: { fire: 0.66, dark: 0.12, sway: 0.75 } },
        ],
      },
      camera: {
        cut: true,
        ease: 0.3,
        keys: [
          { at: 100, x: 600, y: 54, zoom: 2.25 },
          { at: 110, x: 636, y: 50, zoom: 2.45 },
          { at: 122, x: 700, y: 68, zoom: 2.25 },
          { at: 134, x: 720, y: 60, zoom: 2.4 },
          { at: 142, x: 724, y: 26, zoom: 2.0 },
          { at: 156, x: 754, y: 40, zoom: 2.45 },
          { at: 170, x: 760, y: 36, zoom: 2.4 },
        ],
        range: { x: [520, 820], y: [0, 110], zoom: [1.8, 2.8] },
      },
      actor: {
        attacker: {
          facing: 1,
          anim: 'PK_WALLKICK',
          rate: 0.4,
          keys: [
            { at: 100, x: 560, y: 64 },
            { at: 110, x: 600, y: 92 },
            { at: 122, x: 646, y: 110 },
            { at: 124, x: 692, y: 112 },
            { at: 136, x: 716, y: 104 },
            { at: 140, x: 716, y: 96 },
            { at: 156, x: 768, y: 26 },
            { at: 170, x: 772, y: 0 },
          ],
        },
        defender: { x: 760, facing: -1, anim: 'hit', rate: 0.1 },
      },
      draw: {
        props: [
          { kind: 'featherFall', x: 'mid', y: 10, from: 100, to: 170, n: 14, spread: 110, speed: 0.55, colors: EMBERS },
        ],
      },
      fx: [
        { at: 104, kind: 'ring', x: 'attacker', y: 70, color: FLAME, r: 34 },
        { at: 112, kind: 'ring', x: 'defender', y: 58, color: GOLD, r: 46 },
        { at: 112, kind: 'burst', x: 'defender', y: 58, n: 10, color: GOLD },
        { at: 124, kind: 'ring', x: 'attacker', y: 86, color: FLAME, r: 32 },
        { at: 132, kind: 'ring', x: 'defender', y: 58, color: GOLD, r: 50 },
        { at: 132, kind: 'burst', x: 'defender', y: 58, n: 12, color: FLAME },
        { at: 144, kind: 'shake', power: 4, frames: 8 },
        { at: 152, kind: 'ring', x: 'defender', y: 56, color: HOT, r: 58 },
        { at: 152, kind: 'burst', x: 'defender', y: 56, n: 14, color: GOLD },
        { at: 152, kind: 'impact', color: GOLD, alpha: 0.35 },
      ],
    },

    // 4. 170-230: she lands, a pillar of fire rises under the foe, and her fire
    // wings flare. 40 damage.
    {
      id: 'pillar',
      name: 'BURN',
      from: 170,
      to: 230,
      backdrop: {
        id: 'bambooPyre',
        params: { fire: 0.68, dark: 0.1, sway: 0.7 },
        keys: [
          { at: 170, params: { fire: 0.68, dark: 0.1, sway: 0.7 } },
          { at: 200, params: { fire: 0.86, dark: 0.04, sway: 0.8 } },
          { at: 230, params: { fire: 0.88, dark: 0.04, sway: 0.8 } },
        ],
      },
      camera: {
        cut: true,
        ease: 0.25,
        keys: [
          { at: 170, x: 670, y: 22, zoom: 1.35 },
          { at: 186, x: 694, y: 36, zoom: 1.48 },
          { at: 200, x: 702, y: 46, zoom: 1.72 },
          { at: 230, x: 712, y: 42, zoom: 1.8 },
        ],
        range: { x: [560, 840], y: [0, 100], zoom: [1.15, 2.05] },
      },
      actor: {
        attacker: {
          facing: 1,
          anim: 'idle',
          rate: 0.1,
          keys: [
            { at: 170, x: 628, y: 56 },
            { at: 184, x: 604, y: 0 },
            { at: 230, x: 600, y: 0 },
          ],
        },
        defender: { x: 700, facing: -1, anim: 'hit', hold: 1 },
      },
      draw: {
        props: [
          { kind: 'firePillar', x: 'defender', y: 0, from: 180, to: 230, h: 176, w: 52, color: FLAME, core: HOT },
          { kind: 'fireWings', x: 'attacker', y: 62, from: 194, to: 230, spread: 1, len: 66, color: FLAME, hot: HOT },
          { kind: 'featherFall', x: 'mid', y: 10, from: 186, to: 230, n: 16, spread: 120, speed: 0.65, colors: EMBERS },
        ],
      },
      fx: [
        { at: 182, kind: 'ring', x: 'defender', y: 2, color: FLAME, r: 74 },
        { at: 184, kind: 'impact', color: FLAME, alpha: 0.5 },
        { at: 184, kind: 'shake', power: 5, frames: 10 },
        { at: 195, kind: 'ring', x: 'attacker', y: 64, color: GOLD, r: 64 },
        { at: 196, kind: 'burst', x: 'attacker', y: 64, n: 20, color: GOLD },
      ],
    },

    // 5. 230-300: slow motion, a heavy kick detonates the stacks, ash feathers
    // fall, she walks away as the foe drops. 80 damage.
    {
      id: 'detonate',
      name: 'ASH FEATHERS',
      from: 230,
      to: 300,
      backdrop: {
        id: 'bambooPyre',
        params: { fire: 0.86, dark: 0.22, sway: 0.5 },
        keys: [
          { at: 230, params: { fire: 0.86, dark: 0.22, sway: 0.5 } },
          { at: 256, params: { fire: 0.94, dark: 0.16, sway: 0.5 } },
          { at: 300, params: { fire: 0.34, dark: 0.46, sway: 0.4 } },
        ],
      },
      camera: {
        cut: true,
        ease: 0.2,
        keys: [
          { at: 230, x: 702, y: 36, zoom: 1.5 },
          { at: 246, x: 716, y: 40, zoom: 1.7 },
          { at: 254, x: 708, y: 42, zoom: 1.9 },
          { at: 274, x: 642, y: 34, zoom: 1.5 },
          { at: 300, x: 546, y: 26, zoom: 1.26 },
        ],
        range: { x: [440, 840], y: [0, 90], zoom: [1.1, 2.0] },
      },
      actor: {
        attacker: {
          facing: 1,
          anim: '5H',
          rate: 0.18,
          keys: [
            { at: 230, x: 606, y: 0 },
            { at: 244, x: 654, y: 22 },
            { at: 252, x: 680, y: 16 },
            { at: 262, x: 648, y: 0 },
            { at: 300, x: 462, y: 0 },
          ],
        },
        defender: {
          facing: -1,
          anim: 'hit',
          rate: 0.2,
          keys: [
            { at: 230, x: 700, y: 0 },
            { at: 250, x: 704, y: 6 },
            { at: 262, x: 736, y: 58 },
            { at: 282, x: 772, y: 0 },
            { at: 300, x: 774, y: 0 },
          ],
        },
      },
      draw: {
        props: [
          { kind: 'firePillar', x: 'defender', y: 0, from: 244, to: 260, h: 120, w: 44, color: GOLD, core: HOT },
          { kind: 'featherFall', x: 'mid', y: 20, from: 236, to: 300, n: 26, spread: 150, speed: 0.45, colors: ASH },
          { kind: 'burnLine', x: 680, y: 2, x2: 540, y2: 2, from: 262, to: 300, w: 12, color: FLAME, grow: 26 },
        ],
      },
      fx: [
        { at: 244, kind: 'speed', n: 18, len: 72 },
        { at: 250, kind: 'impact', color: HOT, alpha: 0.65 },
        { at: 252, kind: 'shake', power: 8, frames: 14 },
        { at: 254, kind: 'petals', x: 'defender', y: 44, n: 18, colors: ASH },
        { at: 262, kind: 'ring', x: 'defender', y: 4, color: FLAME, r: 54 },
        { at: 286, kind: 'ring', x: 'defender', y: 4, color: '#6a5a4e', r: 36 },
      ],
    },
  ],

  // Three fire stacks in shot 3, one pillar hit in shot 4, one large
  // detonation in shot 5. 3 x 60 + 40 + 80 = 300.
  hits: [
    { at: 112, dmg: 60, orb: 0 },
    { at: 132, dmg: 60, orb: 1 },
    { at: 152, dmg: 60, orb: 2 },
    { at: 196, dmg: 40, orb: 3 },
    { at: 252, dmg: 80, orb: 4, big: true },
  ],

  events: [
    { type: 'subtitle', at: 6, hold: 30, text: 'YOU THINK THIS HURTS?', voice: 'l3Taunt' },
    { type: 'subtitle', at: 104, hold: 52, text: 'ONE. TWO. THREE.', voice: 'l3Count' },
    { type: 'subtitle', at: 176, hold: 26, text: 'BURN.', voice: 'l3Burn' },
    { type: 'subtitle', at: 262, hold: 36, text: "...I'LL BE BACK ON MY FEET BEFORE YOU ARE.", voice: 'l3Back' },
  ],
};

// 2. UNDYING PHOENIX ------------------------------------------------------

export const MOKOU_SP3_PHOENIX = {
  id: 'mokou-sp3-phoenix',
  character: 'mokou',
  move: 'SP3',
  name: 'UNDYING PHOENIX',
  level: 3,
  frames: 400,
  cost: 3,
  damage: 420,
  voiceLines: true,
  theme: { glow: GOLD, accent: '#bfe6ff' },

  staging: {
    attacker: { x: 520, facing: 1 },
    defender: { x: 700, facing: -1 },
  },

  cameraLimits: { x: [80, 1200], y: [-30, 150], zoom: [0.9, 5.2] },

  shots: [
    // 1. 0-45: close-up on her eyes as a gold ring ignites in the iris, the
    // bamboo going dark and swaying.
    {
      id: 'gold-iris',
      name: 'GOLD IRIS',
      from: 0,
      to: 45,
      backdrop: {
        id: 'bambooPyre',
        params: { fire: 0.06, dark: 0.8, sway: 0.85 },
        keys: [
          { at: 0, params: { fire: 0.06, dark: 0.84, sway: 0.8 } },
          { at: 22, params: { fire: 0.12, dark: 0.62, sway: 1 } },
          { at: 45, params: { fire: 0.16, dark: 0.5, sway: 0.9 } },
        ],
        dim: 0.15,
      },
      camera: {
        cut: true,
        ease: 0.14,
        keys: [
          { at: 0, x: 520, y: 84, zoom: 4.6 },
          { at: 20, x: 520, y: 84, zoom: 4.9 },
          { at: 34, x: 520, y: 82, zoom: 4.7 },
          { at: 45, x: 520, y: 78, zoom: 4.2 },
        ],
        range: { x: [480, 600], y: [56, 110], zoom: [3.8, 5.2] },
      },
      actor: {
        attacker: { x: 520, facing: 1, anim: 'SP3_PHOENIX', rate: 0.05, hold: 14 },
        defender: { x: 700, facing: -1, anim: 'hit', hold: 0 },
      },
      fx: [
        { at: 16, kind: 'ring', x: 'attacker', y: 80, color: GOLD, r: 30 },
        { at: 18, kind: 'ring', x: 'attacker', y: 80, color: HOT, r: 16 },
        { at: 20, kind: 'impact', color: GOLD, alpha: 0.45 },
        { at: 22, kind: 'burst', x: 'attacker', y: 80, n: 10, color: GOLD },
      ],
    },

    // 2. 45-110: an orbit around the foe as a wall of fire rises and Mokou
    // crouches, her fire wings unfurling one feather at a time.
    {
      id: 'unfurl',
      name: 'WINGS UNFURL',
      from: 45,
      to: 110,
      backdrop: {
        id: 'bambooPyre',
        params: { fire: 0.24, dark: 0.34, sway: 0.7 },
        keys: [
          { at: 45, params: { fire: 0.24, dark: 0.34, sway: 0.7 } },
          { at: 80, params: { fire: 0.4, dark: 0.2, sway: 0.75 } },
          { at: 110, params: { fire: 0.48, dark: 0.14, sway: 0.8 } },
        ],
      },
      camera: {
        cut: true,
        ease: 0.2,
        keys: [
          { at: 45, x: 600, y: 40, zoom: 1.7 },
          { at: 68, x: 676, y: 48, zoom: 1.86 },
          { at: 90, x: 640, y: 44, zoom: 1.76 },
          { at: 110, x: 612, y: 42, zoom: 1.8 },
        ],
        range: { x: [500, 760], y: [0, 90], zoom: [1.5, 2.1] },
      },
      actor: {
        attacker: { x: 520, facing: 1, anim: 'crouch', rate: 0.1 },
        defender: { x: 700, facing: -1, anim: 'hit', hold: 1 },
      },
      draw: {
        props: [
          { kind: 'firePillar', x: 612, y: 0, from: 48, to: 110, h: 104, w: 128, color: FLAME, core: GOLD },
          { kind: 'fireWings', x: 'attacker', y: 44, from: 58, to: 110, spread: 0.25, len: 54, color: GOLD, hot: HOT },
          { kind: 'fireWings', x: 'attacker', y: 44, from: 78, to: 110, spread: 0.6, len: 62, color: GOLD, hot: HOT },
          { kind: 'fireWings', x: 'attacker', y: 44, from: 96, to: 110, spread: 1, len: 70, color: GOLD, hot: '#bfe6ff' },
        ],
      },
      fx: [
        { at: 48, kind: 'ring', x: 612, y: 2, color: GOLD, r: 76 },
        { at: 60, kind: 'burst', x: 'attacker', y: 48, n: 8, color: GOLD },
        { at: 80, kind: 'burst', x: 'attacker', y: 50, n: 10, color: GOLD },
        { at: 98, kind: 'ring', x: 'attacker', y: 48, color: HOT, r: 54 },
        { at: 100, kind: 'burst', x: 'attacker', y: 52, n: 14, color: '#bfe6ff' },
      ],
    },

    // 3. 110-200: a full-stage parkour sprint from wall to wall at high speed,
    // with a whip-pan following her. Each contact leaves a glowing fire line.
    // 3 x 40 = 120.
    {
      id: 'sprint',
      name: 'WALL TO WALL',
      from: 110,
      to: 200,
      backdrop: {
        id: 'bambooPyre',
        params: { fire: 0.5, dark: 0.14, sway: 0.95 },
        keys: [
          { at: 110, params: { fire: 0.5, dark: 0.14, sway: 0.9 } },
          { at: 160, params: { fire: 0.64, dark: 0.08, sway: 1 } },
          { at: 200, params: { fire: 0.72, dark: 0.06, sway: 1 } },
        ],
      },
      camera: {
        cut: true,
        ease: 0.32,
        keys: [
          { at: 110, x: 520, y: 30, zoom: 1.14 },
          { at: 126, x: 1120, y: 46, zoom: 1.2 },
          { at: 140, x: 320, y: 40, zoom: 1.2 },
          { at: 154, x: 1100, y: 50, zoom: 1.25 },
          { at: 168, x: 340, y: 42, zoom: 1.2 },
          { at: 180, x: 1050, y: 50, zoom: 1.25 },
          { at: 200, x: 880, y: 40, zoom: 1.32 },
        ],
        range: { x: [240, 1180], y: [0, 110], zoom: [1.05, 1.45] },
      },
      actor: {
        attacker: {
          facing: 1,
          anim: 'PK_WALLRUN',
          rate: 0.5,
          keys: [
            { at: 110, x: 260, y: 30 },
            { at: 126, x: 1140, y: 64 },
            { at: 138, x: 170, y: 34 },
            { at: 152, x: 1130, y: 68 },
            { at: 164, x: 180, y: 36 },
            { at: 178, x: 1080, y: 64 },
            { at: 190, x: 690, y: 62 },
            { at: 200, x: 690, y: 0 },
          ],
        },
        defender: { x: 700, facing: -1, anim: 'hit', hold: 1 },
      },
      draw: {
        props: [
          { kind: 'burnLine', x: 260, y: 4, x2: 1140, y2: 4, from: 110, to: 200, w: 14, color: GOLD, grow: 16 },
          { kind: 'burnLine', x: 1140, y: 4, x2: 180, y2: 4, from: 130, to: 200, w: 14, color: FLAME, grow: 14 },
          { kind: 'burnLine', x: 170, y: 4, x2: 1100, y2: 4, from: 154, to: 200, w: 14, color: GOLD, grow: 14 },
          { kind: 'burnLine', x: 150, y: 0, x2: 150, y2: 120, from: 136, to: 200, w: 12, color: '#bfe6ff', grow: 8 },
          { kind: 'burnLine', x: 1150, y: 0, x2: 1150, y2: 130, from: 126, to: 200, w: 12, color: GOLD, grow: 8 },
          { kind: 'featherFall', x: 'mid', y: 10, from: 110, to: 200, n: 18, spread: 150, speed: 0.6, colors: PHOENIX_ASH },
        ],
      },
      fx: [
        { at: 126, kind: 'ring', x: 1140, y: 50, color: GOLD, r: 40 },
        { at: 128, kind: 'shake', power: 4, frames: 8 },
        { at: 138, kind: 'ring', x: 170, y: 44, color: FLAME, r: 40 },
        { at: 152, kind: 'shake', power: 4, frames: 8 },
        { at: 154, kind: 'ring', x: 1130, y: 52, color: GOLD, r: 44 },
        { at: 164, kind: 'shake', power: 4, frames: 8 },
        { at: 178, kind: 'ring', x: 1080, y: 50, color: HOT, r: 44 },
        { at: 180, kind: 'shake', power: 5, frames: 8 },
      ],
    },

    // 4. 200-270: top-down: the lines form a seal circle around the foe. She
    // lands at the center. Four small hits as the cage closes in. 4 x 25 = 100.
    {
      id: 'seal-circle',
      name: 'THE SEAL CLOSES',
      from: 200,
      to: 270,
      backdrop: {
        id: 'bambooPyre',
        params: { fire: 0.74, dark: 0.05, sway: 0.6 },
        keys: [
          { at: 200, params: { fire: 0.74, dark: 0.05, sway: 0.6 } },
          { at: 270, params: { fire: 0.82, dark: 0.04, sway: 0.6 } },
        ],
      },
      camera: {
        cut: true,
        ease: 0.25,
        keys: [
          { at: 200, x: 700, y: -4, zoom: 1.85 },
          { at: 230, x: 700, y: -6, zoom: 1.95 },
          { at: 252, x: 700, y: -4, zoom: 2.02 },
          { at: 270, x: 700, y: 0, zoom: 1.9 },
        ],
        range: { x: [600, 800], y: [-20, 30], zoom: [1.7, 2.2] },
      },
      actor: {
        attacker: {
          facing: 1,
          anim: 'idle',
          rate: 0.12,
          keys: [
            { at: 200, x: 690, y: 60 },
            { at: 210, x: 690, y: 0 },
            { at: 270, x: 690, y: 0 },
          ],
        },
        defender: { x: 700, facing: -1, anim: 'hit', hold: 1 },
      },
      draw: {
        props: [
          { kind: 'sealCircle', x: 'defender', y: 0, from: 200, to: 270, r: 118, n: 8, color: GOLD },
          { kind: 'firePillar', x: 'defender', y: 0, from: 212, to: 270, h: 66, w: 86, color: GOLD, core: '#bfe6ff' },
          { kind: 'featherFall', x: 'defender', y: 4, from: 200, to: 270, n: 16, spread: 130, speed: 0.5, colors: PHOENIX_ASH },
        ],
      },
      fx: [
        { at: 202, kind: 'impact', color: GOLD, alpha: 0.35 },
        { at: 218, kind: 'ring', x: 'defender', y: 40, color: GOLD, r: 52 },
        { at: 232, kind: 'ring', x: 'defender', y: 40, color: GOLD, r: 44 },
        { at: 246, kind: 'ring', x: 'defender', y: 40, color: HOT, r: 36 },
        { at: 258, kind: 'ring', x: 'defender', y: 40, color: '#bfe6ff', r: 28 },
        { at: 258, kind: 'shake', power: 4, frames: 8 },
      ],
    },

    // 5. 270-340: the sky ignites and a huge phoenix of fire descends, built
    // feather by feather with a gold-white core and a pale blue inner flame.
    // Mokou rises into it and merges.
    {
      id: 'skyfire',
      name: 'THE SKY IGNITES',
      from: 270,
      to: 340,
      backdrop: {
        id: 'bambooPyre',
        params: { fire: 0.84, dark: 0.04, sway: 0.7 },
        keys: [
          { at: 270, params: { fire: 0.84, dark: 0.04, sway: 0.7 } },
          { at: 310, params: { fire: 1, dark: 0, sway: 0.8 } },
          { at: 340, params: { fire: 1, dark: 0, sway: 0.8 } },
        ],
      },
      camera: {
        cut: true,
        ease: 0.25,
        keys: [
          { at: 270, x: 700, y: 36, zoom: 1.5 },
          { at: 290, x: 700, y: 62, zoom: 1.36 },
          { at: 320, x: 700, y: 82, zoom: 1.25 },
          { at: 340, x: 700, y: 76, zoom: 1.3 },
        ],
        range: { x: [560, 840], y: [0, 120], zoom: [1.05, 1.7] },
      },
      actor: {
        attacker: {
          facing: 1,
          anim: 'SP3_PHOENIX',
          rate: 0.3,
          keys: [
            { at: 270, x: 690, y: 0 },
            { at: 300, x: 690, y: 62 },
            { at: 330, x: 690, y: 118 },
            { at: 340, x: 690, y: 132 },
          ],
        },
        defender: { x: 700, facing: -1, anim: 'hit', hold: 1 },
      },
      draw: {
        props: [
          { kind: 'firePillar', x: 690, y: 0, from: 276, to: 340, h: 168, w: 58, color: GOLD, core: HOT },
          { kind: 'phoenix', x: 700, y: 172, from: 276, to: 340, size: 1.3 },
          { kind: 'featherFall', x: 'mid', y: 20, from: 280, to: 340, n: 26, spread: 160, speed: 0.55, colors: PHOENIX_ASH },
        ],
      },
      fx: [
        { at: 272, kind: 'impact', color: GOLD, alpha: 0.45 },
        { at: 274, kind: 'shake', power: 4, frames: 10 },
        { at: 296, kind: 'ring', x: 'attacker', y: 96, color: GOLD, r: 72 },
        { at: 318, kind: 'burst', x: 'attacker', y: 128, n: 22, color: '#bfe6ff' },
        { at: 320, kind: 'ring', x: 'attacker', y: 128, color: HOT, r: 96 },
        { at: 330, kind: 'shake', power: 7, frames: 12 },
      ],
    },

    // 6. 340-400: impact in slow motion, the stage turns white-gold, the foe is
    // consumed, then the afterglow fades to ash with her wings dissolving.
    // One huge hit. 200 damage.
    {
      id: 'impact',
      name: 'AFTERGLOW',
      from: 340,
      to: 400,
      backdrop: {
        id: 'bambooPyre',
        params: { fire: 0.98, dark: 0, sway: 0.5 },
        keys: [
          { at: 340, params: { fire: 0.98, dark: 0, sway: 0.5 } },
          { at: 352, params: { fire: 1, dark: 0, sway: 0.4 } },
          { at: 372, params: { fire: 0.5, dark: 0.3, sway: 0.35 } },
          { at: 400, params: { fire: 0.16, dark: 0.56, sway: 0.3 } },
        ],
      },
      camera: {
        cut: true,
        ease: 0.18,
        keys: [
          { at: 340, x: 700, y: 40, zoom: 1.45 },
          { at: 352, x: 700, y: 36, zoom: 1.76 },
          { at: 366, x: 700, y: 30, zoom: 1.46 },
          { at: 400, x: 690, y: 20, zoom: 1.2 },
        ],
        range: { x: [560, 840], y: [0, 90], zoom: [1.1, 1.9] },
      },
      actor: {
        attacker: {
          facing: 1,
          anim: 'idle',
          rate: 0.1,
          keys: [
            { at: 340, x: 690, y: 132 },
            { at: 350, x: 690, y: 0 },
            { at: 400, x: 690, y: 0 },
          ],
        },
        defender: {
          facing: -1,
          anim: 'hit',
          rate: 0.2,
          keys: [
            { at: 340, x: 700, y: 0 },
            { at: 352, x: 704, y: 14 },
            { at: 366, x: 740, y: 58 },
            { at: 384, x: 772, y: 0 },
            { at: 400, x: 774, y: 0 },
          ],
        },
      },
      draw: {
        props: [
          { kind: 'firePillar', x: 'defender', y: 0, from: 340, to: 366, h: 190, w: 120, color: GOLD, core: '#bfe6ff' },
          { kind: 'fireWings', x: 'attacker', y: 60, from: 340, to: 376, spread: 1, len: 76, color: GOLD, hot: HOT },
          { kind: 'featherFall', x: 'mid', y: 20, from: 350, to: 400, n: 30, spread: 170, speed: 0.42, colors: PHOENIX_ASH },
        ],
      },
      fx: [
        { at: 350, kind: 'impact', color: '#fffbe8', alpha: 1 },
        { at: 350, kind: 'shake', power: 12, frames: 20 },
        { at: 352, kind: 'speed', n: 24, len: 90 },
        { at: 356, kind: 'ring', x: 'defender', y: 40, color: HOT, r: 120 },
        { at: 358, kind: 'petals', x: 'defender', y: 48, n: 24, colors: PHOENIX_ASH },
        { at: 386, kind: 'ring', x: 'defender', y: 4, color: '#6a5a4e', r: 44 },
      ],
    },
  ],

  // Three sprint hits (3 x 40), four seal hits (4 x 25) and one huge impact
  // hit (200). 120 + 100 + 200 = 420.
  hits: [
    { at: 128, dmg: 40, orb: 0 },
    { at: 152, dmg: 40, orb: 1 },
    { at: 178, dmg: 40, orb: 2 },
    { at: 218, dmg: 25, orb: 3 },
    { at: 232, dmg: 25, orb: 4 },
    { at: 246, dmg: 25, orb: 5 },
    { at: 258, dmg: 25, orb: 6 },
    { at: 352, dmg: 200, orb: 7, big: true },
  ],

  events: [
    { type: 'subtitle', at: 4, hold: 28, text: 'NOT OVER YET.', voice: 'stateActivate' },
    { type: 'subtitle', at: 114, hold: 58, text: 'AGAIN. AGAIN. AGAIN.', voice: 'l3Count' },
    { type: 'subtitle', at: 278, hold: 54, text: 'BURN ME. BURN THEM. BURN IT ALL.', voice: 'l3Burn' },
    { type: 'subtitle', at: 368, hold: 30, text: '...HEH. I TOLD YOU. NOT OVER YET.', voice: 'l3Back' },
  ],
};

export default MOKOU_SP3;
