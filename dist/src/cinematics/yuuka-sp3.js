// Yuuka SP3, GARDEN PARTY. A shot-timeline data file.
//
// 340 frames, 300 total damage: three vine hits (20 each, 60) in shot 3, the
// converging sunbeam (150) in shot 5, and the spider-lily ring detonation (90,
// big, knockdown) that ends it. Backdrop: sunflowerMeadow, which stays bright
// through shots 1-3, shifts to crimson for shots 4-5, and returns to blue in
// the aftermath.
//
// Subtitles carry a `voice` id (for a later audio pass) and a `register` tag
// (SWEET or WICKED). Presentation only; nothing here changes game state.

const PETALS = ['#ffd6e7', '#fff5fa', '#9dffbf', '#ffd23a'];

export const YUUKA_SP3 = {
  id: 'yuuka-sp3',
  character: 'yuuka',
  move: 'SP3',
  name: 'GARDEN PARTY',
  level: 3,
  frames: 340,
  cost: 3,
  damage: 300,
  theme: { glow: '#ffd6e7', accent: '#c4122a' },
  orbs: { colors: ['#ffd6e7', '#fff5fa', '#9dffbf', '#ffd23a', '#c4122a'] },

  staging: {
    attacker: { x: 500, facing: 1 },
    defender: { x: 690, facing: -1 },
  },

  cameraLimits: { x: [80, 1200], y: [-40, 160], zoom: [0.9, 4.6] },

  shots: [
    {
      id: 'tea-time',
      name: 'TEA TIME',
      from: 0,
      to: 45,
      backdrop: { id: 'sunflowerMeadow', params: { crimson: 0, pollen: 0.7 } },
      camera: {
        cut: true,
        keys: [
          { at: 0, x: 600, y: 8, zoom: 1.04 },
          { at: 45, x: 604, y: 8, zoom: 1.06 },
        ],
        range: { x: [520, 700], y: [-10, 30], zoom: [1.0, 1.15] },
      },
      actor: {
        attacker: { x: 470, facing: 1, anim: 'sit', rate: 0.08 },
        defender: { x: 760, facing: -1, anim: 'walk', rate: 0.2 },
      },
      draw: {
        petals: { count: 14, speed: 0.2 },
      },
      fx: [
        { at: 8, kind: 'ring', x: 'attacker', y: 34, color: '#ffd6e7', r: 16 },
        { at: 22, kind: 'petals', x: 'attacker', y: 40, n: 8, colors: PETALS },
      ],
    },

    {
      id: 'turning-heads',
      name: 'TURNING HEADS',
      from: 45,
      to: 100,
      backdrop: { id: 'sunflowerMeadow', params: { crimson: 0, pollen: 0.85 } },
      camera: {
        cut: true,
        ease: 0.3,
        keys: [
          { at: 45, x: 580, y: 34, zoom: 1.32 },
          { at: 72, x: 592, y: 30, zoom: 1.48 },
          { at: 100, x: 600, y: 28, zoom: 1.62 },
        ],
        range: { x: [520, 700], y: [10, 50], zoom: [1.2, 1.8] },
      },
      actor: {
        attacker: { x: 500, facing: 1, anim: '236S', rate: 0.16 },
        defender: { x: 690, facing: -1, anim: 'idle', rate: 0.06 },
      },
      draw: {
        props: [{ kind: 'turnWave', x: 'attacker', from: 50, to: 100, color: '#ffd83a' }],
        petals: { count: 20, speed: 0.3 },
      },
      fx: [
        { at: 56, kind: 'ring', x: 'attacker', y: 60, color: '#ffd83a', r: 26 },
        { at: 74, kind: 'ring', x: 'defender', y: 50, color: '#ffd6e7', r: 34 },
      ],
    },

    {
      id: 'the-vines',
      name: 'THE VINES',
      from: 100,
      to: 170,
      backdrop: { id: 'sunflowerMeadow', params: { crimson: 0, pollen: 0.8 } },
      camera: {
        cut: true,
        preset: 'cuts',
        range: { x: [560, 820], y: [0, 70], zoom: [1.6, 2.6] },
      },
      actor: {
        attacker: { x: 500, facing: 1, anim: 'sit', rate: 0.06 },
        defender: { x: 690, facing: -1, anim: 'hit', hold: 0 },
      },
      draw: {
        props: [
          { kind: 'vines', x: 'defender', from: 104, to: 170, n: 6, y: 34 },
        ],
        petals: { count: 22, speed: 0.4 },
      },
      fx: [
        { at: 126, kind: 'petals', x: 'defender', y: 50, n: 16, colors: PETALS },
        { at: 126, kind: 'shake', power: 2, frames: 4 },
        { at: 138, kind: 'petals', x: 'defender', y: 50, n: 16, colors: PETALS },
        { at: 138, kind: 'shake', power: 2, frames: 4 },
        { at: 150, kind: 'petals', x: 'defender', y: 54, n: 18, colors: PETALS },
        { at: 150, kind: 'shake', power: 3, frames: 5 },
        { at: 108, kind: 'ring', x: 'defender', y: 12, color: '#9dffbf', r: 30 },
      ],
    },

    {
      id: 'the-mask-slips',
      name: 'THE MASK SLIPS',
      from: 170,
      to: 230,
      backdrop: { id: 'sunflowerMeadow', params: { crimson: 1, pollen: 0.45 } },
      camera: {
        cut: true,
        preset: 'closeUp',
        subject: 'attacker',
        dx: 0,
        height: 44,
        zoom: 3.8,
        range: { x: [460, 540], y: [26, 62], zoom: [3.2, 4.4] },
      },
      actor: {
        attacker: { x: 500, facing: 1, anim: 'idle', rate: 0.05 },
        defender: { x: 690, facing: -1, anim: 'hit', hold: 1 },
      },
      draw: {
        desaturate: { amount: 0.55 },
        props: [{ kind: 'birds', x: 'attacker', n: 0, from: 170, to: 230 }],
      },
      fx: [
        { at: 186, kind: 'ring', x: 'attacker', y: 66, color: '#e5384f', r: 14 },
        { at: 214, kind: 'shake', power: 1, frames: 6 },
      ],
    },

    {
      id: 'the-harvest',
      name: 'THE HARVEST',
      from: 230,
      to: 290,
      backdrop: { id: 'sunflowerMeadow', params: { crimson: 1, pollen: 0.4 } },
      camera: {
        cut: true,
        ease: 0.35,
        keys: [
          { at: 230, x: 600, y: 14, zoom: 1.1 },
          { at: 258, x: 610, y: 26, zoom: 1.24 },
          { at: 290, x: 618, y: 42, zoom: 1.36 },
        ],
        range: { x: [520, 760], y: [0, 60], zoom: [1.0, 1.5] },
      },
      actor: {
        attacker: { x: 500, facing: 1, anim: 'SP3', rate: 0.16 },
        defender: { x: 690, facing: -1, anim: 'hit', hold: 0 },
      },
      draw: {
        props: [{ kind: 'lilyRing', x: 'defender', from: 234, to: 290, n: 8, r: 42, burstAt: 280 }],
        propsFront: [{ kind: 'beamFan', x: 'defender', y: 52, n: 9, from: 238, to: 278, color: '#ffd83a' }],
        petals: { count: 30, speed: 0.5 },
      },
      fx: [
        { at: 258, kind: 'ring', x: 'defender', y: 52, color: '#fff3c0', r: 60 },
        { at: 258, kind: 'shake', power: 4, frames: 8 },
        { at: 276, kind: 'burst', x: 'defender', y: 50, color: '#c4122a', n: 22 },
        { at: 280, kind: 'impact', color: '#ffffff', alpha: 0.95 },
        { at: 280, kind: 'shake', power: 8, frames: 14 },
        { at: 280, kind: 'petals', x: 'defender', y: 50, n: 30, colors: ['#c4122a', '#ffd6e7', '#fff5fa'] },
      ],
    },

    {
      id: 'afterwards',
      name: 'AFTERWARDS',
      from: 290,
      to: 340,
      backdrop: { id: 'sunflowerMeadow', params: { crimson: 0, pollen: 0.55 } },
      camera: {
        cut: true,
        ease: 0.3,
        keys: [
          { at: 290, x: 610, y: 24, zoom: 1.26 },
          { at: 318, x: 598, y: 14, zoom: 1.16 },
          { at: 340, x: 590, y: 10, zoom: 1.1 },
        ],
        range: { x: [500, 720], y: [0, 40], zoom: [1.05, 1.35] },
      },
      actor: {
        attacker: { x: 470, facing: 1, anim: 'sit', rate: 0.06 },
        defender: { x: 690, facing: -1, anim: 'hit', hold: 1, state: 'knockdown' },
      },
      draw: {
        props: [
          { kind: 'bloomPile', x: 'defender', from: 292, to: 340, n: 16, colors: ['#ffd6e7', '#fff5fa', '#ffd23a', '#f39ab6', '#ff9ec4'] },
        ],
        petals: { count: 24, speed: 0.18 },
      },
      fx: [
        { at: 296, kind: 'petals', x: 'defender', y: 20, n: 14, colors: PETALS },
        { at: 316, kind: 'ring', x: 'attacker', y: 30, color: '#ffd6e7', r: 16 },
      ],
    },
  ],

  hits: [
    { at: 126, dmg: 20, orb: 2 },
    { at: 138, dmg: 20, orb: 2 },
    { at: 150, dmg: 20, orb: 2 },
    { at: 258, dmg: 150, orb: 3 },
    { at: 280, dmg: 90, big: true, knockdown: true, orb: 4 },
  ],

  events: [
    {
      type: 'subtitle',
      at: 6,
      hold: 36,
      register: 'SWEET',
      voice: 'intro',
      text: 'OH, A GUEST! HOW LOVELY. SIT, SIT.',
    },
    {
      type: 'subtitle',
      at: 48,
      hold: 48,
      register: 'SWEET',
      voice: 'flowernotice',
      text: 'THEY JUST ADORE MEETING NEW PEOPLE.',
    },
    {
      type: 'subtitle',
      at: 104,
      hold: 58,
      register: 'SWEET',
      voice: 'vine',
      text: "OH, PLEASE DON'T WRIGGLE. YOU'LL SPILL THE TEA.",
    },
    {
      type: 'subtitle',
      at: 174,
      hold: 52,
      register: 'WICKED',
      voice: 'angry',
      text: "...I SAID. DON'T. WRIGGLE.",
    },
    {
      type: 'subtitle',
      at: 234,
      hold: 50,
      register: 'WICKED',
      voice: 'cinematicsuper',
      text: 'NOW. BLOOM.',
    },
    {
      type: 'subtitle',
      at: 296,
      hold: 40,
      register: 'SWEET',
      voice: 'win',
      text: "SUCH LOVELY WEATHER, DON'T YOU THINK?",
    },
  ],
};
