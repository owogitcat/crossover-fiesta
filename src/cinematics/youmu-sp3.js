// Youmu SP3, HUNDRED PETALS, ONE CUT. A shot-timeline data file.
//
// 320 frames, 300 total damage: five echo hits (15 each, 75) in the mirage
// shot and one huge cut (225, knockdown) in the cut shot. The backdrop is
// cherryNight: a long stone stair, a huge moon, an old cherry tree, falling
// petals and blue-white fog.
//
// Voice lines are `subtitle` events with a `voice` id. Audio is not attached
// yet; the ids are stored so it can be added later.

const PETALS = ['#ffd6e7', '#fff5fa', '#ff9ec4'];

export const YOUMU_SP3 = {
  id: 'youmu-sp3',
  character: 'youmu',
  move: 'SP3',
  name: 'HUNDRED PETALS, ONE CUT',
  level: 3,
  frames: 320,
  cost: 3,
  damage: 300,
  theme: { glow: '#ffd6e7', accent: '#d8fbff' },
  orbs: { colors: ['#ffd6e7', '#fff5fa', '#ff9ec4', '#d8fbff', '#ffffff'] },

  staging: {
    attacker: { x: 500, facing: 1 },
    defender: { x: 680, facing: -1 },
  },

  cameraLimits: { x: [80, 1200], y: [-40, 140], zoom: [0.9, 4.4] },

  shots: [
    {
      id: 'calm',
      name: 'CALM',
      from: 0,
      to: 40,
      backdrop: { id: 'cherryNight', params: { fog: 0.6, petals: 0.8 } },
      camera: {
        cut: true,
        keys: [
          { at: 0, x: 590, y: 4, zoom: 1.04 },
          { at: 20, x: 594, y: 6, zoom: 1.06 },
          { at: 40, x: 598, y: 8, zoom: 1.08 },
        ],
        range: { x: [520, 700], y: [-10, 30], zoom: [1.0, 1.2] },
      },
      actor: {
        attacker: { x: 500, facing: 1, anim: 'idle', rate: 0.12 },
        defender: { x: 680, facing: -1, anim: 'idle', rate: 0.08 },
      },
      draw: {
        phantom: { x: 'attacker', dx: -58, y: 58, alpha: 0.95 },
        petals: { count: 34, speed: 0.4 },
      },
      fx: [
        { at: 4, kind: 'petals', x: 'attacker', y: 58, n: 10, colors: PETALS },
      ],
    },

    {
      id: 'two-halves',
      name: 'TWO HALVES',
      from: 40,
      to: 100,
      backdrop: { id: 'cherryNight', params: { fog: 0.45, petals: 0.9 } },
      camera: {
        cut: true,
        ease: 0.4,
        keys: [
          { at: 40, x: 512, y: 44, zoom: 2.8 },
          { at: 56, x: 516, y: 46, zoom: 3.0 },
          { at: 72, x: 600, y: 26, zoom: 1.7 },
          { at: 100, x: 620, y: 20, zoom: 1.45 },
        ],
        range: { x: [470, 760], y: [10, 70], zoom: [1.35, 3.2] },
      },
      actor: {
        attacker: { x: 500, facing: 1, anim: 'idle', rate: 0.1 },
        defender: { x: 680, facing: -1, anim: 'idle', rate: 0.08 },
      },
      draw: {
        phantom: { x: 'attacker', dx: -18, y: 58, merge: 0.75, alpha: 0.9 },
        mirages: [
          { x: 600, y: 0, facing: 1, anim: 'idle', at: 58, until: 170, alpha: 0.5 },
          { x: 640, y: 0, facing: 1, anim: 'idle', at: 62, until: 170, alpha: 0.55 },
          { x: 680, y: 0, facing: -1, anim: 'idle', at: 66, until: 170, alpha: 0.6 },
          { x: 720, y: 0, facing: -1, anim: 'idle', at: 70, until: 170, alpha: 0.55 },
          { x: 760, y: 0, facing: -1, anim: 'idle', at: 74, until: 170, alpha: 0.5 },
        ],
        petals: { count: 40, speed: 0.45 },
      },
      fx: [
        { at: 58, kind: 'ring', x: 'attacker', y: 58, color: '#d8fbff', r: 34 },
        { at: 66, kind: 'petals', x: 'attacker', y: 58, n: 18, colors: PETALS },
        { at: 74, kind: 'ring', x: 'defender', y: 54, color: '#ffd6e7', r: 54 },
      ],
    },

    {
      id: 'mirages-strike',
      name: 'THE MIRAGES STRIKE',
      from: 100,
      to: 170,
      backdrop: { id: 'cherryNight', params: { fog: 0.35, petals: 1 } },
      camera: {
        cut: true,
        preset: 'cuts',
        range: { x: [520, 820], y: [0, 90], zoom: [1.8, 3.2] },
      },
      actor: {
        attacker: { x: 500, facing: 1, anim: 'SNAP', rate: 0.28 },
        defender: { x: 680, facing: -1, anim: 'hit', hold: 0 },
      },
      draw: {
        mirages: [
          { x: 600, y: 0, facing: 1, anim: 'SNAP', at: 100, until: 110, alpha: 0.7 },
          { x: 640, y: 0, facing: 1, anim: 'SNAP', at: 100, until: 120, alpha: 0.7 },
          { x: 680, y: 0, facing: -1, anim: 'SNAP', at: 100, until: 130, alpha: 0.7 },
          { x: 720, y: 0, facing: -1, anim: 'SNAP', at: 100, until: 140, alpha: 0.7 },
          { x: 760, y: 0, facing: -1, anim: 'SNAP', at: 100, until: 150, alpha: 0.7 },
        ],
        petals: { count: 58, speed: 0.6 },
      },
      fx: [
        { at: 108, kind: 'petals', x: 'defender', y: 56, n: 22, colors: PETALS },
        { at: 118, kind: 'petals', x: 'defender', y: 56, n: 22, colors: PETALS },
        { at: 128, kind: 'petals', x: 'defender', y: 56, n: 22, colors: PETALS },
        { at: 138, kind: 'petals', x: 'defender', y: 56, n: 22, colors: PETALS },
        { at: 148, kind: 'petals', x: 'defender', y: 56, n: 22, colors: PETALS },
        { at: 108, kind: 'shake', power: 2, frames: 5 },
        { at: 128, kind: 'shake', power: 2, frames: 5 },
        { at: 148, kind: 'shake', power: 2, frames: 5 },
      ],
    },

    {
      id: 'silence',
      name: 'SILENCE',
      from: 170,
      to: 230,
      backdrop: { id: 'cherryNight', params: { fog: 0.75, petals: 0.4 } },
      camera: {
        cut: true,
        preset: 'closeUp',
        subject: 'attacker',
        dx: 0,
        height: 42,
        zoom: 3.6,
        range: { x: [470, 540], y: [28, 60], zoom: [3.0, 4.0] },
      },
      actor: {
        attacker: { x: 500, facing: 1, anim: 'idle', rate: 0.08 },
        defender: { x: 680, facing: -1, anim: 'hit', hold: 1 },
      },
      draw: {
        desaturate: { amount: 0.92 },
        petals: { count: 42, freeze: true, freezeAt: 170 },
      },
      fx: [
        { at: 200, kind: 'ring', x: 'attacker', y: 62, color: '#ffffff', r: 18 },
        { at: 200, kind: 'text', x: 'attacker', y: 96, text: 'CLICK', size: 18, color: '#d8fbff' },
      ],
    },

    {
      id: 'the-cut',
      name: 'THE CUT',
      from: 230,
      to: 270,
      backdrop: { id: 'cherryNight', params: { fog: 0.3, petals: 0.7 } },
      camera: {
        cut: true,
        ease: 0.45,
        keys: [
          { at: 230, x: 520, y: 40, zoom: 2.6 },
          { at: 240, x: 600, y: 22, zoom: 1.35 },
          { at: 250, x: 610, y: 22, zoom: 1.3 },
          { at: 270, x: 620, y: 18, zoom: 1.25 },
        ],
        range: { x: [480, 760], y: [0, 60], zoom: [1.2, 2.8] },
      },
      actor: {
        attacker: { x: 500, facing: 1, anim: 'SNAP', rate: 0.2 },
        defender: { x: 680, facing: -1, anim: 'hit', hold: 0 },
      },
      draw: {
        cut: { at: 240, hold: 14, slope: 0.28, width: 4, color: '#ffffff' },
        petals: { count: 46, speed: 0.5 },
      },
      fx: [
        { at: 240, kind: 'impact', color: '#ffffff', alpha: 0.9 },
        { at: 240, kind: 'shake', power: 6, frames: 12 },
        { at: 250, kind: 'petals', x: 'defender', y: 56, n: 30, colors: PETALS },
      ],
    },

    {
      id: 'aftermath',
      name: 'AFTERMATH',
      from: 270,
      to: 320,
      backdrop: { id: 'cherryNight', params: { fog: 0.5, petals: 0.6 } },
      camera: {
        cut: true,
        ease: 0.3,
        keys: [
          { at: 270, x: 610, y: 18, zoom: 1.3 },
          { at: 300, x: 600, y: 14, zoom: 1.2 },
          { at: 320, x: 590, y: 10, zoom: 1.15 },
        ],
        range: { x: [500, 720], y: [0, 40], zoom: [1.1, 1.4] },
      },
      actor: {
        attacker: { x: 500, facing: 1, anim: 'win', rate: 0.1 },
        defender: { x: 680, facing: -1, anim: 'hit', hold: 1, state: 'knockdown' },
      },
      draw: {
        petals: { count: 50, speed: 0.22 },
      },
      fx: [
        { at: 276, kind: 'petals', x: 'defender', y: 40, n: 16, colors: PETALS },
        { at: 300, kind: 'ring', x: 'defender', y: 8, color: '#ffd6e7', r: 30 },
      ],
    },
  ],

  hits: [
    { at: 108, dmg: 15, orb: 0 },
    { at: 118, dmg: 15, orb: 1 },
    { at: 128, dmg: 15, orb: 2 },
    { at: 138, dmg: 15, orb: 3 },
    { at: 148, dmg: 15, orb: 4 },
    { at: 250, dmg: 225, big: true, knockdown: true },
  ],

  events: [
    { type: 'subtitle', at: 6, hold: 30, text: 'I WILL END THIS WITH ONE CUT.', voice: 'intro' },
    { type: 'subtitle', at: 44, hold: 34, text: 'TWO HALVES. ONE BLADE.', voice: '236S' },
    { type: 'subtitle', at: 104, hold: 34, text: 'HUNDRED PETALS.', voice: 'SP1' },
    { type: 'subtitle', at: 232, hold: 26, text: 'ONE CUT.', voice: 'SP2' },
    { type: 'subtitle', at: 276, hold: 34, text: '...ANOTHER DUTY DONE.', voice: 'win' },
  ],
};
