// Marisa SP3, FINAL SPARK. A shot-timeline data file.
//
// 300 frames, 300 total damage: fifteen beam ticks of 20, one every six frames,
// with the knockdown on the last one. The beam uses the same art as the classic
// path: vfx.beam, with the BEAM palette. See docs/cinematics.md.

export const MARISA_SP3 = {
  id: 'marisa-sp3',
  character: 'marisa',
  move: 'SP3',
  name: 'FINAL SPARK',
  level: 3,
  frames: 300,
  cost: 3,
  damage: 300,
  theme: { glow: '#ffd25e', accent: '#ff5ad8' },

  // Fixed marks. The foe stands at the end of the beam. Both return to legal
  // positions in the last shot and the shared finish.
  staging: {
    attacker: { x: 520, facing: 1 },
    defender: { x: 760, facing: -1 },
  },

  cameraLimits: { x: [80, 1200], y: [-40, 140], zoom: [0.9, 4.4] },

  shots: [
    {
      id: 'aim',
      name: 'TAKING AIM',
      from: 0,
      to: 40,
      backdrop: { id: 'starfield', params: { density: 0.75, glow: '#ffd8a0' }, dim: 0.25 },
      camera: {
        preset: 'closeUp',
        subject: 'attacker',
        cut: true,
        // A low angle on the boots, then a pan up past the broom to the hat.
        keys: [
          { at: 0, x: 520, y: -34, zoom: 2.8 },
          { at: 18, x: 522, y: -10, zoom: 2.9 },
          { at: 34, x: 534, y: 40, zoom: 3.0 },
          { at: 40, x: 534, y: 62, zoom: 3.0 },
        ],
        range: { x: [470, 590], y: [-40, 85], zoom: [2.2, 3.3] },
      },
      actor: {
        attacker: { x: 520, facing: 1, anim: 'idle', rate: 0 },
        defender: { x: 760, facing: -1, anim: 'hit', hold: 0 },
      },
      draw: { device: { at: 18, dx: 22, y: 62, color: '#ffd25e' } },
      fx: [
        { at: 4, kind: 'impact', color: '#ffd25e', alpha: 0.3 },
        { at: 18, kind: 'ring', x: 'attacker', y: 62, color: '#ffd25e', r: 28 },
      ],
    },

    {
      id: 'charge',
      name: 'THE CHARGE',
      from: 40,
      to: 110,
      backdrop: { id: 'starfield', params: { density: 0.95, glow: '#ff8ad8' }, dim: 0.1 },
      draw: {
        // The sky steps violet, blue, then gold while she charges.
        wash: { colors: ['#4a1f7a', '#123a6a', '#6a4a10'], span: 23, alpha: 0.22 },
        device: { dx: 22, y: 62, color: '#ffd25e' },
        charge: { at: 42, dx: 24, y: 62, starAt: 74 },
      },
      camera: {
        preset: 'closeUp',
        subject: 'attacker',
        dx: 24,
        height: 26,
        zoom: 3.4,
        cut: true,
        keys: [
          { at: 40, x: 544, y: 26, zoom: 3.4 },
          { at: 74, x: 540, y: 30, zoom: 2.8 },
          { at: 110, x: 560, y: 46, zoom: 1.9 },
        ],
        range: { x: [480, 630], y: [10, 70], zoom: [1.8, 3.5] },
      },
      actor: {
        attacker: { x: 520, facing: 1, anim: 'SP1', rate: 0.3 },
        defender: { x: 760, facing: -1, anim: 'hit', hold: 0 },
      },
      fx: [
        { at: 52, kind: 'ring', x: 'attacker', y: 62, color: '#ff5ad8', r: 48 },
        { at: 64, kind: 'ring', x: 'attacker', y: 62, color: '#7fe8ff', r: 64 },
        { at: 76, kind: 'ring', x: 'attacker', y: 62, color: '#ffd25e', r: 84 },
        { at: 76, kind: 'burst', x: 'attacker', y: 62, n: 22, color: '#ffd25e' },
        { at: 88, kind: 'impact', color: '#ffd25e', alpha: 0.4 },
        { at: 88, kind: 'shake', power: 4, frames: 10 },
      ],
    },

    {
      id: 'foe',
      name: 'THE FOE SEES IT',
      from: 110,
      to: 140,
      backdrop: { id: 'starfield', params: { density: 0.4, glow: '#ffffff' }, dim: 0.6 },
      camera: {
        preset: 'closeUp',
        subject: 'defender',
        height: 48,
        zoom: 3.4,
        cut: true,
        keys: [
          { at: 110, x: 806, y: 46, zoom: 2.9 },
          { at: 138, x: 806, y: 46, zoom: 3.5 },
          { at: 140, x: 806, y: 46, zoom: 3.5 },
        ],
        range: { x: [770, 845], y: [30, 80], zoom: [2.8, 3.6] },
      },
      actor: {
        attacker: { x: 520, facing: 1, anim: 'SP1', hold: 8 },
        defender: {
          facing: -1,
          anim: 'hit',
          hold: 0,
          keys: [
            { at: 110, x: 760 },
            { at: 128, x: 748 },
            { at: 140, x: 750 },
          ],
        },
      },
      draw: { glow: { x: 'defender', dx: 50, y: 56, r: 74, color: '#ffffff' } },
      fx: [
        { at: 112, kind: 'impact', color: '#ffffff', alpha: 0.4 },
        { at: 124, kind: 'shake', power: 2, frames: 8 },
      ],
    },

    {
      id: 'fire',
      name: 'FIRE',
      from: 140,
      to: 210,
      backdrop: { id: 'starTunnel', params: { intensity: 0.95 }, dim: 0.15 },
      camera: {
        preset: 'ots',
        cut: true,
        // Behind her shoulder: she sits at the left edge and the beam fills
        // the rest of the frame.
        keys: [
          { at: 140, x: 612, y: 40, zoom: 1.75 },
          { at: 148, x: 618, y: 42, zoom: 1.9 },
          { at: 210, x: 626, y: 46, zoom: 1.95 },
        ],
        range: { x: [590, 670], y: [10, 75], zoom: [1.6, 2.2] },
      },
      actor: {
        attacker: {
          facing: 1,
          anim: 'SP3',
          rate: 0.3,
          keys: [
            { at: 140, x: 520 },
            { at: 210, x: 516 },
          ],
        },
        defender: {
          facing: -1,
          anim: 'hit',
          hold: 1,
          keys: [
            { at: 140, x: 760 },
            { at: 210, x: 762 },
          ],
        },
      },
      draw: { beam: { at: 140, grow: 10, until: 238, fade: 16, height: 54, offset: 24 } },
      fx: [
        { at: 140, kind: 'impact', color: '#ffffff', alpha: 0.9 },
        { at: 140, kind: 'shake', power: 14, frames: 26 },
        { at: 141, kind: 'speed', n: 26, len: 90 },
        { at: 146, kind: 'impact', color: '#ffffff', alpha: 1 },
        { at: 150, kind: 'speed', n: 22, len: 80 },
        { at: 152, kind: 'ring', x: 'defender', y: 54, color: '#ffd25e', r: 80 },
        { at: 168, kind: 'impact', color: '#ffd25e', alpha: 0.35 },
        { at: 190, kind: 'speed', n: 20, len: 80 },
      ],
    },

    {
      id: 'side',
      name: 'FROM THE SIDE',
      from: 210,
      to: 260,
      // The normal stage, lit like daylight.
      backdrop: { light: 0.3 },
      camera: {
        preset: 'stage',
        cut: true,
        keys: [
          { at: 210, x: 620, y: 8, zoom: 0.98 },
          { at: 260, x: 640, y: 10, zoom: 1.02 },
        ],
        range: { x: [560, 700], y: [0, 45], zoom: [0.9, 1.2] },
      },
      actor: {
        attacker: {
          facing: 1,
          anim: 'SP3',
          hold: 4,
          keys: [
            { at: 210, x: 520 },
            { at: 240, x: 512 },
            { at: 260, x: 510 },
          ],
        },
        defender: {
          facing: -1,
          anim: 'hit',
          hold: 2,
          keys: [
            { at: 210, x: 762 },
            { at: 236, x: 766 },
            { at: 260, x: 768 },
          ],
        },
      },
      draw: {
        beam: { at: 210, grow: 1, until: 238, fade: 16, height: 54, offset: 24 },
        groove: { len: 70 },
      },
      fx: [
        { at: 212, kind: 'shake', power: 8, frames: 16 },
        { at: 216, kind: 'speed', n: 18, len: 70 },
        { at: 224, kind: 'ring', x: 'defender', y: 54, color: '#ff5ad8', r: 66 },
        { at: 236, kind: 'impact', color: '#ffffff', alpha: 1 },
      ],
    },

    {
      id: 'after',
      name: 'AFTERMATH',
      from: 260,
      to: 300,
      backdrop: { light: 0.05 },
      camera: {
        preset: 'release',
        cut: true,
        keys: [
          { at: 260, x: 630, y: 10, zoom: 1.0 },
          { at: 280, x: 612, y: 14, zoom: 1.12 },
          { at: 300, x: 610, y: 18, zoom: 1.2 },
        ],
        range: { x: [580, 665], y: [0, 50], zoom: [0.95, 1.4] },
      },
      actor: {
        attacker: { x: 508, facing: 1, anim: 'idle', rate: 0.25 },
        defender: { x: 768, facing: -1, anim: 'hit', hold: 1 },
      },
      draw: {
        device: { dx: 20, y: 58, color: '#ffd25e' },
        smoke: { x: 'attacker', dx: 20, y: 56, n: 8 },
        scorch: { x: 'defender' },
        dust: true,
      },
      fx: [
        { at: 262, kind: 'impact', color: '#ffd25e', alpha: 0.25 },
        { at: 268, kind: 'ring', x: 'defender', y: 20, color: '#ffd25e', r: 44 },
      ],
    },
  ],

  // Fifteen shared ticks of twenty, one every six frames from 152 to 236.
  // 15 x 20 = 300. The last tick lands the knockdown.
  hits: [
    { at: 152, dmg: 20 },
    { at: 158, dmg: 20 },
    { at: 164, dmg: 20 },
    { at: 170, dmg: 20 },
    { at: 176, dmg: 20 },
    { at: 182, dmg: 20 },
    { at: 188, dmg: 20 },
    { at: 194, dmg: 20 },
    { at: 200, dmg: 20 },
    { at: 206, dmg: 20 },
    { at: 212, dmg: 20 },
    { at: 218, dmg: 20 },
    { at: 224, dmg: 20 },
    { at: 230, dmg: 20 },
    { at: 236, dmg: 20, big: true },
  ],

  lines: [
    { at: 4, text: 'TIME FOR THE REAL THING!', hold: 30 },
    { at: 42, text: "THIS IS ALL I'VE GOT!", hold: 44 },
    { at: 148, text: 'FINAL SPARK!', hold: 30 },
    { at: 214, text: 'POWER, BABY!', hold: 30 },
    { at: 264, text: 'NOT BAD, HUH?', hold: 30 },
  ],
};

export default MARISA_SP3;
