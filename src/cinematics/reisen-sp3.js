// Reisen SP3, LUNATIC RED EYES. A shot-timeline data file.
//
// 330 frames, 300 total damage: six hits in the barrage shot (five rounds of
// 40 and a 100-damage finisher with a knockdown). Backdrop moonBamboo: a tall
// bamboo grove under a huge bright full moon, with a `warp` slider that shears
// the whole scene in a wavelength ripple.
//
// Voice lines are `subtitle` events with a `voice` id that matches the pack's
// voice map (characters/touhou/reisen/character.json).

const RED = '#ff2b45';
const DEEP = '#b04dff';
const PALE = '#ffd6e7';
const MOON = '#fff3c4';
const PETALS = ['#ffd6e7', '#c9a6f2', '#ff5a7a', '#fff5fa'];

// The four copies beside her in the "Five of Her" and "Wavelength" shots.
const FIVE_X = [410, 452, 500, 548, 590];

export const REISEN_SP3 = {
  id: 'reisen-sp3',
  character: 'reisen',
  move: 'SP3',
  name: 'LUNATIC RED EYES',
  level: 3,
  frames: 330,
  cost: 3,
  damage: 300,
  refillAmmo: true,
  theme: { glow: '#ff5a7a', accent: '#c9a6f2' },
  orbs: { colors: ['#ff2b45', '#ff5a7a', '#c9a6f2', '#ffd6e7', '#fff3c4', '#ffffff'] },

  staging: {
    attacker: { x: 500, facing: 1 },
    defender: { x: 660, facing: -1 },
  },

  cameraLimits: { x: [120, 1160], y: [-60, 140], zoom: [0.9, 5.2] },

  shots: [
    // 1. The Stare: slow push-in on the full moon, then a tilt down to Reisen.
    {
      id: 'the-stare',
      name: 'THE STARE',
      from: 0,
      to: 45,
      backdrop: {
        id: 'moonBamboo',
        params: { warp: 0.06, sway: 0.35, motes: 0.6, pulse: 0.12 },
        keys: [
          { at: 0, params: { warp: 0.06, sway: 0.35, motes: 0.6, pulse: 0.12 } },
          { at: 45, params: { warp: 0.16, sway: 0.5, motes: 0.7, pulse: 0.3 } },
        ],
      },
      camera: {
        cut: true,
        ease: 0.4,
        keys: [
          { at: 0, x: 528, y: 96, zoom: 2.5 },
          { at: 16, x: 524, y: 94, zoom: 2.72 },
          { at: 30, x: 560, y: 44, zoom: 1.5 },
          { at: 45, x: 578, y: 18, zoom: 1.16 },
        ],
        range: { x: [470, 700], y: [0, 110], zoom: [1.05, 2.9] },
      },
      actor: {
        attacker: { x: 500, facing: 1, anim: 'idle', rate: 0.09 },
        defender: {
          x: 660,
          facing: -1,
          anim: 'idle',
          rate: 0.08,
          keys: [
            { at: 22, x: 760 },
            { at: 40, x: 660 },
          ],
        },
      },
      draw: {
        petals: { count: 26, speed: 0.3 },
      },
      fx: [
        { at: 16, kind: 'ring', x: 'mid', y: 104, color: MOON, r: 40 },
        { at: 40, kind: 'petals', x: 'attacker', y: 40, n: 10, colors: PETALS },
      ],
    },

    // 2. Eyes Open: extreme close-up on her eyes, a ripple across the frame.
    {
      id: 'eyes-open',
      name: 'EYES OPEN',
      from: 45,
      to: 100,
      backdrop: {
        id: 'moonBamboo',
        params: { warp: 0.2, sway: 0.6, motes: 0.5, pulse: 0.5 },
        keys: [
          { at: 45, params: { warp: 0.2, sway: 0.6, motes: 0.5, pulse: 0.5 } },
          { at: 58, params: { warp: 0.88, sway: 1, motes: 0.8, pulse: 1 } },
          { at: 84, params: { warp: 0.62, sway: 0.9, motes: 0.7, pulse: 0.8 } },
          { at: 100, params: { warp: 0.45, sway: 0.7, motes: 0.6, pulse: 0.5 } },
        ],
      },
      camera: {
        cut: true,
        ease: 0.35,
        keys: [
          { at: 45, x: 505, y: 76, zoom: 4.2 },
          { at: 58, x: 506, y: 78, zoom: 4.7 },
          { at: 80, x: 506, y: 78, zoom: 4.5 },
          { at: 100, x: 508, y: 76, zoom: 4.0 },
        ],
        range: { x: [470, 560], y: [48, 100], zoom: [3.6, 5.0] },
      },
      actor: {
        attacker: { x: 500, facing: 1, anim: 'SP3', rate: 0.06, hold: 14 },
        defender: { x: 660, facing: -1, anim: 'hit', hold: 0 },
      },
      draw: {
        desaturate: { amount: 0.25 },
        petals: { count: 20, speed: 0.18 },
      },
      fx: [
        { at: 56, kind: 'impact', color: RED, alpha: 0.7 },
        { at: 56, kind: 'ring', x: 'attacker', y: 76, color: RED, r: 84 },
        { at: 57, kind: 'ring', x: 'attacker', y: 76, color: DEEP, r: 120 },
        { at: 58, kind: 'shake', power: 5, frames: 9 },
        { at: 74, kind: 'burst', x: 'attacker', y: 76, color: RED, n: 12 },
      ],
    },

    // 3. Five of Her: a wide shot, four copies fan out beside her.
    {
      id: 'five-of-her',
      name: 'FIVE OF HER',
      from: 100,
      to: 165,
      backdrop: {
        id: 'moonBamboo',
        params: { warp: 0.3, sway: 0.7, motes: 0.8, pulse: 0.45 },
        keys: [
          { at: 100, params: { warp: 0.3, sway: 0.7, motes: 0.8, pulse: 0.45 } },
          { at: 165, params: { warp: 0.42, sway: 0.95, motes: 0.9, pulse: 0.55 } },
        ],
      },
      camera: {
        cut: true,
        ease: 0.3,
        keys: [
          { at: 100, x: 548, y: 34, zoom: 1.08 },
          { at: 132, x: 556, y: 30, zoom: 1.0 },
          { at: 165, x: 570, y: 26, zoom: 1.06 },
        ],
        range: { x: [440, 760], y: [0, 60], zoom: [0.95, 1.3] },
      },
      actor: {
        attacker: { x: 500, facing: 1, anim: 'SNAP', rate: 0.12, hold: 8 },
        defender: { x: 660, facing: -1, anim: 'hit', rate: 0.1, hold: 2 },
      },
      draw: {
        mirages: [
          { x: FIVE_X[0], y: 0, facing: 1, anim: 'SNAP', at: 104, until: 225, alpha: 0.56, frame: 2, keys: [{ at: 104, x: FIVE_X[0] - 30, y: 0 }, { at: 126, x: FIVE_X[0], y: 0 }] },
          { x: FIVE_X[1], y: 0, facing: 1, anim: 'SNAP', at: 108, until: 225, alpha: 0.62, frame: 5, keys: [{ at: 108, x: FIVE_X[1] - 36, y: 0 }, { at: 128, x: FIVE_X[1], y: 0 }] },
          { x: FIVE_X[3], y: 0, facing: 1, anim: 'SNAP', at: 112, until: 225, alpha: 0.58, frame: 8, keys: [{ at: 112, x: FIVE_X[3] + 36, y: 0 }, { at: 134, x: FIVE_X[3], y: 0 }] },
          { x: FIVE_X[4], y: 0, facing: 1, anim: 'SNAP', at: 116, until: 225, alpha: 0.52, frame: 11, keys: [{ at: 116, x: FIVE_X[4] + 42, y: 0 }, { at: 138, x: FIVE_X[4], y: 0 }] },
        ],
        petals: { count: 34, speed: 0.35 },
      },
      fx: [
        { at: 104, kind: 'ring', x: 430, y: 42, color: DEEP, r: 28 },
        { at: 108, kind: 'ring', x: 472, y: 42, color: DEEP, r: 28 },
        { at: 112, kind: 'ring', x: 568, y: 42, color: DEEP, r: 28 },
        { at: 116, kind: 'ring', x: 610, y: 42, color: DEEP, r: 28 },
        { at: 126, kind: 'speed', n: 14, len: 60 },
        { at: 140, kind: 'shake', power: 2, frames: 6 },
      ],
    },

    // 4. Wavelength: POV from the foe. The view distorts and the copies swap.
    {
      id: 'wavelength',
      name: 'WAVELENGTH',
      from: 165,
      to: 225,
      backdrop: {
        id: 'moonBamboo',
        params: { warp: 0.7, sway: 1, motes: 1, pulse: 0.8 },
        keys: [
          { at: 165, params: { warp: 0.62, sway: 1, motes: 1, pulse: 0.7 } },
          { at: 186, params: { warp: 0.9, sway: 1, motes: 1, pulse: 1 } },
          { at: 206, params: { warp: 0.78, sway: 1, motes: 1, pulse: 0.85 } },
          { at: 225, params: { warp: 0.95, sway: 1, motes: 1, pulse: 1 } },
        ],
      },
      camera: {
        cut: true,
        ease: 0.4,
        keys: [
          { at: 165, x: 580, y: 58, zoom: 1.42 },
          { at: 186, x: 566, y: 54, zoom: 1.26 },
          { at: 206, x: 606, y: 58, zoom: 1.38 },
          { at: 225, x: 596, y: 54, zoom: 1.3 },
        ],
        range: { x: [430, 760], y: [0, 90], zoom: [1.1, 1.7] },
      },
      actor: {
        attacker: { x: 500, facing: 1, anim: 'SNAP', rate: 0.16, hold: 6 },
        defender: { x: 700, facing: -1, anim: 'hit', rate: 0.12, hold: 1 },
      },
      draw: {
        // A hue-shifting wash over the frame, stepping violet, red, cyan.
        wash: { colors: ['#b04dff', '#ff2b45', '#5ad7ff', '#ff5a7a', '#c9a6f2'], span: 7, alpha: 0.14 },
        mirages: [
          // Copies swap places on a fast key cycle. Each has a faint double
          // image behind it, so the eye never settles on one figure.
          { x: 420, y: 0, facing: 1, anim: 'SNAP', at: 165, until: 225, alpha: 0.6, frame: 3, keys: [{ at: 165, x: 420, y: 0 }, { at: 172, x: 596, y: 0 }, { at: 180, x: 438, y: 0 }, { at: 188, x: 610, y: 0 }, { at: 196, x: 420, y: 0 }, { at: 204, x: 588, y: 0 }, { at: 212, x: 448, y: 0 }, { at: 220, x: 604, y: 0 }, { at: 225, x: 500, y: 0 }] },
          { x: 596, y: 0, facing: 1, anim: 'SNAP', at: 165, until: 225, alpha: 0.54, frame: 7, keys: [{ at: 165, x: 596, y: 0 }, { at: 172, x: 420, y: 0 }, { at: 180, x: 598, y: 0 }, { at: 188, x: 438, y: 0 }, { at: 196, x: 604, y: 0 }, { at: 204, x: 424, y: 0 }, { at: 212, x: 590, y: 0 }, { at: 220, x: 440, y: 0 }, { at: 225, x: 500, y: 0 }] },
          { x: 470, y: 0, facing: 1, anim: 'SNAP', at: 165, until: 225, alpha: 0.5, frame: 11, keys: [{ at: 165, x: 470, y: 0 }, { at: 178, x: 548, y: 0 }, { at: 192, x: 470, y: 0 }, { at: 206, x: 552, y: 0 }, { at: 225, x: 500, y: 0 }] },
          { x: 548, y: 0, facing: 1, anim: 'SNAP', at: 165, until: 225, alpha: 0.5, frame: 14, keys: [{ at: 165, x: 548, y: 0 }, { at: 178, x: 470, y: 0 }, { at: 192, x: 552, y: 0 }, { at: 206, x: 470, y: 0 }, { at: 225, x: 500, y: 0 }] },
          // Double images, slightly offset and dimmer.
          { x: 410, y: 0, facing: 1, anim: 'SNAP', at: 165, until: 225, alpha: 0.26, frame: 6, keys: [{ at: 165, x: 410, y: 0 }, { at: 178, x: 520, y: 0 }, { at: 192, x: 430, y: 0 }, { at: 206, x: 534, y: 0 }, { at: 225, x: 486, y: 0 }] },
          { x: 610, y: 0, facing: 1, anim: 'SNAP', at: 165, until: 225, alpha: 0.26, frame: 9, keys: [{ at: 165, x: 610, y: 0 }, { at: 178, x: 486, y: 0 }, { at: 192, x: 620, y: 0 }, { at: 206, x: 500, y: 0 }, { at: 225, x: 514, y: 0 }] },
        ],
        overlayCounter: { label: 'AMMO', color: RED, x: 20, y: 20, pips: 6, values: [{ at: 0, v: 6 }] },
        petals: { count: 30, speed: 0.5 },
      },
      fx: [
        { at: 168, kind: 'ring', x: 'defender', y: 64, color: RED, r: 60 },
        { at: 180, kind: 'shake', power: 2, frames: 6 },
        { at: 196, kind: 'ring', x: 'defender', y: 64, color: DEEP, r: 70 },
        { at: 210, kind: 'shake', power: 3, frames: 6 },
        { at: 218, kind: 'speed', n: 16, len: 66 },
      ],
    },

    // 5. Barrage: whip-pan cuts, one Reisen fires each round, counter 6 -> 0.
    {
      id: 'barrage',
      name: 'BARRAGE',
      from: 225,
      to: 290,
      backdrop: {
        id: 'moonBamboo',
        params: { warp: 0.5, sway: 0.85, motes: 0.9, pulse: 0.6 },
        keys: [
          { at: 225, params: { warp: 0.5, sway: 0.85, motes: 0.9, pulse: 0.6 } },
          { at: 275, params: { warp: 0.7, sway: 1, motes: 1, pulse: 0.9 } },
          { at: 290, params: { warp: 0.4, sway: 0.7, motes: 0.8, pulse: 0.5 } },
        ],
      },
      camera: {
        cut: true,
        preset: 'cuts',
        range: { x: [380, 820], y: [10, 100], zoom: [1.5, 3.4] },
      },
      actor: {
        attacker: { x: 500, facing: 1, anim: 'SNAP', rate: 0.3, hold: 4 },
        defender: { x: 680, facing: -1, anim: 'hit', rate: 0.25, hold: 0 },
      },
      draw: {
        overlayCounter: {
          label: 'AMMO', color: RED, x: 20, y: 20, pips: 6,
          values: [
            { at: 225, v: 6 }, { at: 232, v: 5 }, { at: 242, v: 4 }, { at: 252, v: 3 },
            { at: 262, v: 2 }, { at: 272, v: 1 }, { at: 282, v: 0 },
          ],
        },
        mirages: [
          { x: 404, y: 0, facing: 1, anim: 'SNAP', at: 226, until: 240, alpha: 0.85, frame: 3 },
          { x: 566, y: 0, facing: 1, anim: 'SNAP', at: 236, until: 250, alpha: 0.85, frame: 6 },
          { x: 446, y: 0, facing: 1, anim: 'SNAP', at: 246, until: 260, alpha: 0.85, frame: 2 },
          { x: 604, y: 0, facing: 1, anim: 'SNAP', at: 256, until: 270, alpha: 0.85, frame: 5 },
          { x: 420, y: 0, facing: 1, anim: 'SNAP', at: 266, until: 280, alpha: 0.85, frame: 8 },
        ],
        petals: { count: 24, speed: 0.55 },
      },
      fx: [
        { at: 232, kind: 'impact', color: '#ffffff', alpha: 0.85 },
        { at: 232, kind: 'ring', x: 'defender', y: 58, color: RED, r: 46 },
        { at: 232, kind: 'shake', power: 4, frames: 6 },
        { at: 242, kind: 'impact', color: RED, alpha: 0.7 },
        { at: 242, kind: 'ring', x: 'defender', y: 64, color: PALE, r: 50 },
        { at: 242, kind: 'shake', power: 4, frames: 6 },
        { at: 252, kind: 'impact', color: '#ffffff', alpha: 0.85 },
        { at: 252, kind: 'ring', x: 'defender', y: 52, color: RED, r: 52 },
        { at: 252, kind: 'burst', x: 'defender', y: 56, color: DEEP, n: 12 },
        { at: 252, kind: 'shake', power: 5, frames: 6 },
        { at: 262, kind: 'impact', color: RED, alpha: 0.7 },
        { at: 262, kind: 'ring', x: 'defender', y: 60, color: PALE, r: 56 },
        { at: 262, kind: 'shake', power: 5, frames: 6 },
        { at: 272, kind: 'impact', color: '#ffffff', alpha: 0.85 },
        { at: 272, kind: 'ring', x: 'defender', y: 56, color: RED, r: 60 },
        { at: 272, kind: 'burst', x: 'defender', y: 56, color: RED, n: 14 },
        { at: 272, kind: 'shake', power: 5, frames: 6 },
        { at: 282, kind: 'impact', color: RED, alpha: 0.95 },
        { at: 282, kind: 'ring', x: 'defender', y: 54, color: '#ffffff', r: 96 },
        { at: 282, kind: 'ring', x: 'defender', y: 54, color: RED, r: 120 },
        { at: 282, kind: 'burst', x: 'defender', y: 54, color: RED, n: 28 },
        { at: 282, kind: 'petals', x: 'defender', y: 54, n: 26, colors: PETALS },
        { at: 282, kind: 'shake', power: 8, frames: 14 },
      ],
      holdAt: 282,
      holdLen: 10,
    },

    // 6. Click: the copies vanish. She slaps in a new magazine.
    {
      id: 'click',
      name: 'CLICK',
      from: 290,
      to: 330,
      backdrop: {
        id: 'moonBamboo',
        params: { warp: 0.08, sway: 0.4, motes: 0.7, pulse: 0.15 },
        keys: [
          { at: 290, params: { warp: 0.08, sway: 0.4, motes: 0.7, pulse: 0.15 } },
          { at: 330, params: { warp: 0.05, sway: 0.3, motes: 0.6, pulse: 0.1 } },
        ],
      },
      camera: {
        cut: true,
        ease: 0.3,
        keys: [
          { at: 290, x: 562, y: 26, zoom: 1.42 },
          { at: 330, x: 568, y: 22, zoom: 1.36 },
        ],
        range: { x: [470, 740], y: [0, 50], zoom: [1.3, 1.55] },
      },
      actor: {
        attacker: { x: 500, facing: 1, anim: '412S', rate: 0.26, hold: 6 },
        defender: { x: 680, facing: -1, anim: 'hit', hold: 1, state: 'knockdown' },
      },
      draw: {
        petals: { count: 28, speed: 0.22 },
      },
      fx: [
        { at: 300, kind: 'ring', x: 'attacker', y: 58, color: '#ffd76a', r: 34 },
        { at: 300, kind: 'text', x: 'attacker', y: 100, text: 'CLACK', size: 18, color: '#ffd76a' },
        { at: 302, kind: 'burst', x: 'attacker', y: 58, color: PALE, n: 10 },
        { at: 318, kind: 'ring', x: 'defender', y: 10, color: DEEP, r: 36 },
        { at: 320, kind: 'petals', x: 'defender', y: 30, n: 12, colors: PETALS },
      ],
    },
  ],

  // Six hits in the barrage shot, one per round: five rounds of 40 and a
  // larger final hit (100) that knocks the foe down. Sum = 300.
  hits: [
    { at: 232, dmg: 40, orb: 0 },
    { at: 242, dmg: 40, orb: 1 },
    { at: 252, dmg: 40, orb: 2 },
    { at: 262, dmg: 40, orb: 3 },
    { at: 272, dmg: 40, orb: 4 },
    { at: 282, dmg: 100, orb: 5, big: true, knockdown: true },
  ],

  events: [
    { type: 'subtitle', at: 6, hold: 34, text: "I-I REALLY DON'T WANT TO DO THIS...", voice: 'intro' },
    { type: 'subtitle', at: 50, hold: 34, text: 'LOOK AT ME.', voice: '421S' },
    { type: 'subtitle', at: 106, hold: 36, text: 'WHICH ONE IS REAL?', voice: '214S' },
    { type: 'subtitle', at: 171, hold: 36, text: "YOU CAN'T TELL, CAN YOU?", voice: '412S' },
    { type: 'subtitle', at: 296, hold: 30, text: "...SORRY. P-PLEASE DON'T BE MAD.", voice: 'win' },
  ],
};
