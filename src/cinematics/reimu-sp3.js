// Reimu SP3, FANTASY SEAL. A shot-timeline data file.
//
// 330 frames, 300 total damage: eight orbs at 25 each, then the detonation at
// 100. The defender ends in a knockdown. Every camera move is declared here,
// and every line is the line from the shot list, word for word.
//
// See docs/cinematics.md for the fields.

export const REIMU_SP3 = {
  id: 'reimu-sp3',
  character: 'reimu',
  move: 'SP3',
  name: 'FANTASY SEAL',
  level: 3,
  frames: 330,
  // Cost is checked by the fighter (TUNE.superCost[3] = 3 bars) before the
  // swing lands. This value is here so the data is self-describing.
  cost: 3,
  damage: 300,
  theme: { glow: '#e5384f', accent: '#ffffff' },

  // Fixed marks for the sequence. Both fighters return to legal positions in
  // the last shot and the shared finish.
  staging: {
    attacker: { x: 600, facing: 1 },
    defender: { x: 700, facing: -1 },
  },

  cameraLimits: { x: [80, 1200], y: [-40, 140], zoom: [0.9, 4.0] },

  shots: [
    {
      id: 'challenge',
      name: 'THE CHALLENGE',
      from: 0,
      to: 40,
      // No backdrop: the stage itself, pushed almost to black.
      backdrop: { dim: 0.66, vignette: '#5a0a14' },
      camera: {
        preset: 'face',
        cut: false,
        ease: 0.18,
        keys: [
          { at: 0, zoom: 2.0, y: 36 },
          { at: 34, zoom: 3.25, y: 40 },
          { at: 40, zoom: 3.3, y: 42 },
        ],
        range: { x: [530, 680], y: [0, 90], zoom: [1.5, 3.5] },
      },
      actor: {
        attacker: { x: 600, facing: 1, anim: 'idle', rate: 0 },
        defender: { x: 700, facing: -1, anim: 'hit', hold: 0 },
      },
      draw: { talismanHold: true },
      fx: [
        { at: 2, kind: 'impact', color: '#ffffff', alpha: 0.5 },
        { at: 8, kind: 'shake', power: 3, frames: 8 },
      ],
    },

    {
      id: 'path',
      name: 'SHRINE PATH',
      from: 40,
      to: 90,
      backdrop: { id: 'toriiVoid', params: { glow: '#ff4a35', density: 0.72 }, dim: 0.12 },
      camera: {
        preset: 'path',
        cut: true,
        keys: [
          { at: 40, x: 742, y: 4, zoom: 1.06 },
          { at: 78, x: 742, y: 8, zoom: 1.16 },
          { at: 90, x: 742, y: 8, zoom: 1.16 },
        ],
        range: { x: [650, 830], y: [0, 40], zoom: [1.0, 1.3] },
      },
      actor: {
        attacker: {
          facing: 1,
          anim: 'walk',
          rate: 0.3,
          keys: [
            { at: 40, x: 690 },
            { at: 58, x: 646 },
            { at: 90, x: 646 },
          ],
        },
        defender: { x: 762, facing: -1, anim: 'hit', hold: 0 },
      },
      draw: { chains: true },
      fx: [
        { at: 42, kind: 'impact', color: '#ff4a35', alpha: 0.3 },
        { at: 44, kind: 'shake', power: 2, frames: 8 },
        { at: 56, kind: 'ring', x: 'defender', y: 56, color: '#ffd25e', r: 48 },
      ],
    },

    {
      id: 'orbs',
      name: 'THE ORBS',
      from: 90,
      to: 150,
      backdrop: { id: 'toriiVoid', params: { glow: '#ff3b30', density: 0.45 }, dim: 0.3 },
      camera: {
        preset: 'orbit',
        cut: true,
        range: { x: [560, 840], y: [10, 90], zoom: [1.9, 2.7] },
      },
      actor: {
        attacker: { x: 560, facing: 1, anim: 'idle', rate: 0 },
        defender: { x: 700, facing: -1, anim: 'hit', hold: 1 },
      },
      draw: { orbs: 'ring' },
      fx: [
        { at: 92, kind: 'impact', color: '#e5384f', alpha: 0.5 },
        { at: 94, kind: 'shake', power: 5, frames: 10 },
        { at: 98, kind: 'ring', x: 'defender', y: 56, color: '#ffffff', r: 70 },
        { at: 120, kind: 'ring', x: 'defender', y: 104, color: '#ffd25e', r: 54 },
      ],
    },

    {
      id: 'strikes',
      name: 'THE STRIKES',
      from: 150,
      to: 230,
      backdrop: { id: 'toriiVoid', params: { glow: '#ff8a1e', density: 0.3 }, dim: 0.42 },
      camera: {
        preset: 'cuts',
        cut: true,
        range: { x: [520, 850], y: [0, 95], zoom: [1.7, 3.2] },
      },
      actor: {
        attacker: { x: 470, facing: 1, anim: 'idle', rate: 0 },
        defender: { x: 700, facing: -1, anim: 'hit', rate: 0 },
      },
      counter: true,
      draw: { orbs: 'strike' },
      fx: [
        { at: 150, kind: 'impact', color: '#ffffff', alpha: 0.4 },
        { at: 150, kind: 'shake', power: 4, frames: 10 },
      ],
    },

    {
      id: 'seal',
      name: 'THE SEAL',
      from: 230,
      to: 290,
      // A high, wide shot: the closest the flat camera gets to top down.
      backdrop: { id: 'toriiVoid', params: { glow: '#ffd0e0', density: 0.2 }, dim: 0.55 },
      camera: {
        preset: 'seal',
        cut: true,
        keys: [
          { at: 230, x: 700, y: 8, zoom: 1.7 },
          { at: 258, x: 700, y: 0, zoom: 1.9 },
          { at: 262, x: 700, y: -6, zoom: 2.05 },
          { at: 274, x: 730, y: -4, zoom: 2.0 },
          { at: 290, x: 728, y: -2, zoom: 2.05 },
        ],
        range: { x: [600, 800], y: [-30, 40], zoom: [1.6, 2.6] },
      },
      actor: {
        attacker: {
          facing: 1,
          anim: 'SP3',
          rate: 0.22,
          keys: [
            { at: 230, x: 470 },
            { at: 258, x: 470 },
            { at: 262, x: 756 },
            { at: 264, x: 760 },
            { at: 290, x: 760 },
          ],
        },
        defender: { x: 700, facing: -1, anim: 'hit', hold: 1 },
      },
      draw: { orbs: 'merge', floorSeal: true, sealBack: true },
      fx: [
        { at: 232, kind: 'impact', color: '#ffffff', alpha: 0.4 },
        { at: 234, kind: 'shake', power: 4, frames: 10 },
        { at: 262, kind: 'impact', color: '#ffffff', alpha: 0.75 },
        { at: 262, kind: 'shake', power: 6, frames: 12 },
        { at: 262, kind: 'burst', x: 'attacker', y: 52, n: 18, color: '#e5384f' },
        { at: 264, kind: 'ring', x: 'defender', y: 56, color: '#ffffff', r: 64 },
      ],
    },

    {
      id: 'release',
      name: 'RELEASE',
      from: 290,
      to: 330,
      // Dark shrine until the white flash, then the normal stage returns
      // with the talismans still coming down.
      backdrop: { id: 'toriiVoid', params: { glow: '#ff3b30', density: 0.35 }, dim: 0.55, clearAt: 303 },
      camera: {
        preset: 'release',
        cut: true,
        keys: [
          { at: 290, x: 745, y: 10, zoom: 1.16 },
          { at: 296, x: 748, y: 8, zoom: 1.05 },
          { at: 302, x: 714, y: 16, zoom: 1.42 },
          { at: 312, x: 745, y: 12, zoom: 1.22 },
          { at: 330, x: 748, y: 10, zoom: 1.16 },
        ],
        range: { x: [630, 820], y: [0, 60], zoom: [1.0, 1.8] },
      },
      actor: {
        attacker: {
          facing: 1,
          anim: 'jump',
          rate: 0.4,
          keys: [
            { at: 290, x: 790, y: 26 },
            { at: 300, x: 792, y: 30 },
            { at: 312, x: 794, y: 0 },
            { at: 330, x: 794, y: 0 },
          ],
        },
        defender: {
          facing: -1,
          anim: 'hit',
          hold: 1,
          keys: [
            { at: 290, x: 700, y: 0 },
            { at: 302, x: 694, y: 0 },
            { at: 316, x: 660, y: 0 },
            { at: 330, x: 656, y: 0 },
          ],
        },
      },
      hold: true,
      draw: { orbs: 'drop', talismanRain: true },
      fx: [
        { at: 290, kind: 'impact', color: '#ffffff', alpha: 0.5 },
        { at: 290, kind: 'shake', power: 5, frames: 12 },
        { at: 300, kind: 'speed', n: 20, len: 80 },
      ],
    },
  ],

  // Eight orb hits, then the detonation. 8 x 25 + 100 = 300.
  hits: [
    { at: 156, dmg: 25, orb: 0 },
    { at: 166, dmg: 25, orb: 1 },
    { at: 175, dmg: 25, orb: 2 },
    { at: 183, dmg: 25, orb: 3 },
    { at: 191, dmg: 25, orb: 4 },
    { at: 198, dmg: 25, orb: 5 },
    { at: 205, dmg: 25, orb: 6 },
    { at: 211, dmg: 25, orb: 7 },
    { at: 302, dmg: 100, big: true },
  ],

  // Every line from the shot list, word for word. The counter speeds up as the
  // gaps between the hits get shorter.
  lines: [
    { at: 4, text: "THAT'S ENOUGH. YOU'VE CAUSED ENOUGH TROUBLE.", hold: 34 },
    { at: 104, text: 'FANTASY SEAL!', hold: 40 },
    { at: 156, text: 'ONE.', hold: 10 },
    { at: 166, text: 'TWO.', hold: 9 },
    { at: 175, text: 'THREE.', hold: 8 },
    { at: 183, text: 'FOUR.', hold: 8 },
    { at: 191, text: 'FIVE.', hold: 7 },
    { at: 198, text: 'SIX.', hold: 7 },
    { at: 205, text: 'SEVEN.', hold: 6 },
    { at: 211, text: 'EIGHT.', hold: 10 },
    { at: 274, text: 'AND STAY SEALED.', hold: 16 },
    { at: 306, text: 'GOOD. NOW GO HOME.', hold: 24 },
  ],
};

export default REIMU_SP3;
