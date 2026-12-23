// Applejack SP3, SWEET APPLE ACRES STAMPEDE. A shot-timeline data file.
//
// 280 frames, 300 total damage: four apple-rain hits (4 x 45 = 180) in the
// trunk-buck shot (90-170) and one stampede hit (120, knockdown) in the last
// shot (230-280). The foe ends in a knockdown. Backdrop: appleOrchard, a dawn
// orchard with rows of apple trees, apples on the boughs and a far fence.
//
// Voice lines are `subtitle` events with a `voice` id (aj-sp3-1 .. aj-sp3-3);
// `voiceLines: true` plays the recorded line that matches each id through
// sfx.voice, the same path as every other pack line.
//
// Shot list:
//   0-40    hat tip at dawn, then she looks at the foe      line 1
//   40-90   low whip-pan across tree rows, lasso drag      (no hit)
//   90-170  trunk buck, slow-motion apple rain, 4 hits     (4 x 45)
//   170-230 apple carts and barrels roll in, zoom-in       line 2
//   230-280 stampede hit, freeze frame, she dusts her hat  line 3 (120)
//
// See docs/cinematics.md for the fields.

export const APPLEJACK_SP3 = {
  id: 'applejack-sp3',
  character: 'applejack',
  move: 'SP3',
  name: 'SWEET APPLE ACRES STAMPEDE',
  level: 3,
  frames: 280,
  cost: 3,
  damage: 300,
  theme: { glow: '#ff8a1f', accent: '#ffd34d' },
  voiceLines: true,

  // Fixed marks for the sequence.
  staging: {
    attacker: { x: 520, facing: 1 },
    defender: { x: 680, facing: -1 },
  },

  cameraLimits: { x: [80, 1200], y: [-40, 140], zoom: [0.9, 4.4] },

  shots: [
    {
      // 0-40: close-up at dawn. She tips her hat, then turns her eyes to the
      // foe. The cut-in card with the move name covers these 40 frames.
      id: 'hat-tip',
      name: 'HAT TIP AT DAWN',
      from: 0,
      to: 40,
      backdrop: { id: 'appleOrchard', params: { dawn: 0.9, dust: 0, warm: 0.8 } },
      camera: {
        cut: true,
        keys: [
          { at: 0, x: 516, y: 44, zoom: 2.6 },
          { at: 10, x: 520, y: 46, zoom: 2.66 },
          { at: 22, x: 522, y: 44, zoom: 2.62 },
          { at: 32, x: 534, y: 44, zoom: 2.48 },
          { at: 40, x: 544, y: 44, zoom: 2.4 },
        ],
        range: { x: [490, 560], y: [30, 60], zoom: [2.2, 2.8] },
      },
      actor: {
        attacker: { x: 520, facing: 1, anim: 'intro', rate: 0.32 },
        defender: { x: 680, facing: -1, anim: 'idle', hold: 0 },
      },
      draw: {
        propsFront: [
          { kind: 'glint', from: 6, to: 24, x: 'attacker', y: 88, color: '#fff3c4', size: 1.2 },
        ],
      },
      fx: [
        { at: 6, kind: 'ring', x: 'attacker', y: 84, color: '#fff3c4', r: 30 },
        { at: 8, kind: 'petals', x: 'attacker', y: 80, n: 8, colors: ['#f2d27a', '#ffd34d', '#ffb347'] },
        { at: 30, kind: 'shake', power: 1.5, frames: 5 },
      ],
    },

    {
      // 40-90: a fast low whip-pan over the rows of trees. She throws the
      // lasso and drags the foe along the floor to the trunk.
      id: 'whip-pan',
      name: 'WHIP-PAN LASSO',
      from: 40,
      to: 90,
      backdrop: { id: 'appleOrchard', params: { dawn: 1, dust: 0.15, warm: 0.9 } },
      camera: {
        cut: true,
        ease: 0.55,
        keys: [
          { at: 40, x: 392, y: 26, zoom: 1.62 },
          { at: 48, x: 470, y: 18, zoom: 1.36 },
          { at: 58, x: 600, y: 15, zoom: 1.3 },
          { at: 66, x: 712, y: 18, zoom: 1.34 },
          { at: 74, x: 804, y: 30, zoom: 1.62 },
          { at: 80, x: 852, y: 40, zoom: 1.95 },
          { at: 90, x: 858, y: 40, zoom: 2 },
        ],
        range: { x: [330, 880], y: [8, 50], zoom: [1.2, 2.2] },
      },
      actor: {
        attacker: {
          facing: 1,
          anim: '214S',
          rate: 0.3,
          keys: [
            { at: 40, x: 520 },
            { at: 62, x: 620 },
            { at: 78, x: 730 },
            { at: 90, x: 742 },
          ],
        },
        defender: {
          facing: -1,
          anim: 'hit',
          rate: 0.25,
          keys: [
            { at: 40, x: 680 },
            { at: 56, x: 680 },
            { at: 66, x: 740 },
            { at: 78, x: 820 },
            { at: 88, x: 836 },
            { at: 90, x: 836 },
          ],
        },
      },
      fx: [
        { at: 44, kind: 'speed', n: 16, len: 60 },
        { at: 56, kind: 'ring', x: 'defender', y: 44, color: '#ffd34d', r: 40 },
        { at: 58, kind: 'shake', power: 3, frames: 8 },
        { at: 72, kind: 'speed', n: 14, len: 50 },
        { at: 84, kind: 'shake', power: 2, frames: 6 },
      ],
    },

    {
      // 90-170: she bucks the trunk (x 800). Apples rain down in slow motion
      // and each hit sends the foe bouncing between the two trunks (x 800 and
      // x 960). The shake grows with every hit. Four hits of 45 = 180.
      id: 'trunk-buck',
      name: 'TRUNK BUCK',
      from: 90,
      to: 170,
      backdrop: { id: 'appleOrchard', params: { dawn: 1, dust: 0.2, warm: 0.85 } },
      camera: {
        cut: true,
        keys: [
          { at: 90, x: 842, y: 36, zoom: 1.56 },
          { at: 104, x: 856, y: 32, zoom: 1.46 },
          { at: 128, x: 872, y: 30, zoom: 1.4 },
          { at: 152, x: 878, y: 30, zoom: 1.36 },
          { at: 170, x: 876, y: 30, zoom: 1.34 },
        ],
        range: { x: [820, 940], y: [12, 60], zoom: [1.25, 1.75] },
      },
      actor: {
        attacker: {
          facing: 1,
          anim: '412S',
          rate: 0.26,
          keys: [
            { at: 90, x: 742 },
            { at: 112, x: 744 },
            { at: 130, x: 742 },
            { at: 170, x: 742 },
          ],
        },
        defender: {
          facing: -1,
          anim: 'hit',
          rate: 0.3,
          keys: [
            { at: 90, x: 836, y: 0 },
            { at: 112, x: 836, y: 0 },
            { at: 119, x: 922, y: 44 },
            { at: 126, x: 922, y: 0 },
            { at: 133, x: 836, y: 44 },
            { at: 140, x: 836, y: 0 },
            { at: 147, x: 922, y: 44 },
            { at: 154, x: 922, y: 0 },
            { at: 162, x: 900, y: 26 },
            { at: 170, x: 890, y: 0 },
          ],
        },
      },
      draw: {
        props: [
          {
            kind: 'appleRain',
            from: 98,
            to: 170,
            x: 870,
            spread: 170,
            n: 30,
            slowFrom: 108,
            slowTo: 166,
            colors: ['#e5382e', '#7bc043', '#ffd34d'],
          },
        ],
      },
      fx: [
        { at: 100, kind: 'ring', x: 'attacker', y: 34, color: '#e8c06a', r: 42 },
        { at: 112, kind: 'ring', x: 'defender', y: 46, color: '#ffd34d', r: 40 },
        { at: 112, kind: 'shake', power: 4, frames: 8 },
        { at: 112, kind: 'petals', x: 'defender', y: 48, n: 8, colors: ['#e5382e', '#7bc043', '#ffd34d'] },
        { at: 126, kind: 'ring', x: 'defender', y: 46, color: '#ffd34d', r: 46 },
        { at: 126, kind: 'shake', power: 6, frames: 9 },
        { at: 126, kind: 'petals', x: 'defender', y: 48, n: 10, colors: ['#e5382e', '#7bc043', '#ffd34d'] },
        { at: 140, kind: 'ring', x: 'defender', y: 46, color: '#ffd34d', r: 52 },
        { at: 140, kind: 'shake', power: 8, frames: 11 },
        { at: 140, kind: 'petals', x: 'defender', y: 48, n: 12, colors: ['#e5382e', '#7bc043', '#ffd34d'] },
        { at: 154, kind: 'ring', x: 'defender', y: 46, color: '#fff3c4', r: 60 },
        { at: 154, kind: 'shake', power: 11, frames: 13 },
        { at: 154, kind: 'petals', x: 'defender', y: 48, n: 16, colors: ['#f2d27a', '#e5382e', '#7bc043', '#ffd34d'] },
      ],
    },

    {
      // 170-230: a herd of wooden apple carts and barrels rolls in from the
      // right in the distance. The camera rumbles and zooms in.
      id: 'harvest-coming',
      name: 'HERE COMES THE HARVEST',
      from: 170,
      to: 230,
      backdrop: {
        id: 'appleOrchard',
        params: { dawn: 1, dust: 0.25, warm: 0.7 },
        keys: [
          { at: 170, params: { dawn: 1, dust: 0.25, warm: 0.7 } },
          { at: 230, params: { dawn: 0.9, dust: 0.95, warm: 0.55 } },
        ],
      },
      camera: {
        cut: true,
        keys: [
          { at: 170, x: 900, y: 24, zoom: 1.26 },
          { at: 176, x: 898, y: 25, zoom: 1.3 },
          { at: 182, x: 902, y: 23, zoom: 1.34 },
          { at: 188, x: 899, y: 25, zoom: 1.38 },
          { at: 194, x: 900, y: 24, zoom: 1.42 },
          { at: 200, x: 897, y: 26, zoom: 1.47 },
          { at: 206, x: 900, y: 23, zoom: 1.52 },
          { at: 212, x: 898, y: 25, zoom: 1.57 },
          { at: 218, x: 899, y: 24, zoom: 1.61 },
          { at: 224, x: 898, y: 25, zoom: 1.64 },
          { at: 230, x: 892, y: 26, zoom: 1.66 },
        ],
        range: { x: [870, 930], y: [10, 50], zoom: [1.2, 1.75] },
      },
      actor: {
        attacker: { x: 742, facing: 1, anim: 'idle', hold: 0 },
        defender: { x: 890, facing: -1, anim: 'hit', rate: 0.2 },
      },
      draw: {
        props: [
          { kind: 'stampede', from: 170, to: 238, x: 1180, speed: 2.4, n: 5, scale: 0.85 },
        ],
      },
      fx: [
        { at: 174, kind: 'shake', power: 2, frames: 8 },
        { at: 186, kind: 'shake', power: 2.5, frames: 8 },
        { at: 198, kind: 'shake', power: 3, frames: 8 },
        { at: 210, kind: 'shake', power: 3.5, frames: 8 },
        { at: 222, kind: 'shake', power: 4, frames: 8 },
      ],
    },

    {
      // 230-280: wide shot. The stampede hits the foe at frame 252 in a burst
      // of juice and straw (120 damage, knockdown). A 10-frame hold pins the
      // freeze frame, then she dusts her hat. Line 3.
      id: 'stampede',
      name: 'SWEET APPLE ACRES',
      from: 230,
      to: 280,
      backdrop: {
        id: 'appleOrchard',
        params: { dawn: 0.85, dust: 0.95, warm: 0.6 },
        keys: [
          { at: 230, params: { dawn: 0.85, dust: 0.95, warm: 0.6 } },
          { at: 280, params: { dawn: 0.9, dust: 0.35, warm: 0.7 } },
        ],
      },
      camera: {
        cut: true,
        keys: [
          { at: 230, x: 806, y: 24, zoom: 1.28 },
          { at: 242, x: 820, y: 22, zoom: 1.24 },
          { at: 250, x: 828, y: 20, zoom: 1.22 },
          { at: 252, x: 830, y: 20, zoom: 1.2 },
          { at: 262, x: 830, y: 20, zoom: 1.2 },
          { at: 280, x: 838, y: 20, zoom: 1.22 },
        ],
        range: { x: [760, 880], y: [5, 45], zoom: [1.15, 1.45] },
      },
      actor: {
        attacker: { x: 742, facing: 1, anim: 'win', rate: 0.25 },
        defender: {
          facing: -1,
          anim: 'hit',
          hold: 0,
          keys: [
            { at: 230, x: 890, y: 0 },
            { at: 252, x: 890, y: 0 },
            { at: 258, x: 916, y: 14 },
            { at: 266, x: 926, y: 0 },
            { at: 280, x: 930, y: 0 },
          ],
        },
      },
      holdAt: 252,
      holdLen: 10,
      draw: {
        propsFront: [
          { kind: 'stampede', from: 230, to: 268, x: 1046, speed: 5.4, n: 5, scale: 1.08 },
          {
            kind: 'strawBurst',
            from: 252,
            to: 280,
            x: 'defender',
            y: 46,
            n: 32,
            colors: ['#e5382e', '#7bc043', '#ffd34d'],
            straw: ['#f2d27a', '#e8c06a', '#c9a24a'],
          },
        ],
      },
      fx: [
        { at: 244, kind: 'shake', power: 5, frames: 10 },
        { at: 252, kind: 'impact', color: '#fff3c4', alpha: 0.7 },
        { at: 252, kind: 'shake', power: 14, frames: 20 },
        { at: 252, kind: 'ring', x: 'defender', y: 46, color: '#fff3c4', r: 90 },
        { at: 252, kind: 'petals', x: 'defender', y: 48, n: 26, colors: ['#e5382e', '#7bc043', '#ffd34d'] },
        { at: 268, kind: 'ring', x: 'attacker', y: 80, color: '#fff3c4', r: 34 },
        { at: 270, kind: 'petals', x: 'attacker', y: 80, n: 10, colors: ['#f2d27a', '#ffd34d', '#ffb347'] },
      ],
    },
  ],

  // Four apple-rain hits (45 each) and one stampede hit (120). 180 + 120 = 300.
  hits: [
    { at: 112, dmg: 45 },
    { at: 126, dmg: 45 },
    { at: 140, dmg: 45 },
    { at: 154, dmg: 45 },
    { at: 252, dmg: 120, big: true },
  ],

  // Three voice lines, word for word, as subtitle events with a voice id.
  events: [
    { type: 'subtitle', at: 4, voice: 'aj-sp3-1', text: 'WE CAN DO THIS THE EASY WAY, OR THE FARM WAY.', hold: 34 },
    { type: 'subtitle', at: 176, voice: 'aj-sp3-2', text: 'HERE COMES THE HARVEST!', hold: 46 },
    { type: 'subtitle', at: 258, voice: 'aj-sp3-3', text: "ALL IN A DAY'S WORK.", hold: 22 },
  ],
};

export default APPLEJACK_SP3;
