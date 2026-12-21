// Cirno SP3, PERFECT FREEZE. A shot-timeline data file.
//
// 270 frames, 300 total damage: one small freeze hit (60) in shot 3 and the
// shatter (240, knockdown) in shot 5. Both actors are drawn with their own
// pack's sprites, like the other cinematics; the shot picks the sprite
// animation and frame. Backdrop: frozenLake, with freeze 1 in the "Frozen
// Moment" shot so every particle holds still.
//
// Voice lines are `subtitle` events with a `voice` id. Audio is not attached
// yet; the ids are stored so it can be added later.
//
// See docs/cinematics.md for the fields.

export const CIRNO_SP3 = {
  id: 'cirno-sp3',
  character: 'cirno',
  move: 'SP3',
  name: 'PERFECT FREEZE',
  level: 3,
  frames: 270,
  cost: 3,
  damage: 300,
  theme: { glow: '#bfefff', accent: '#ffffff' },

  // Pale ice colour for the frozen foe's block (fighter.drawFrost reads this).
  freezeTint: '#bfefff',
  // After the scene the foe cannot be frozen again for 180 frames.
  freezeImmune: 180,

  orbs: {
    colors: ['#bfefff', '#ffffff', '#7fd8ff', '#e8fbff', '#9fe8ff', '#ffffff', '#bfefff', '#dff6ff'],
  },

  // Fixed marks for the sequence. Both fighters end on legal fight positions
  // in the last shot and the shared finish.
  staging: {
    attacker: { x: 520, facing: 1 },
    defender: { x: 680, facing: -1 },
  },

  cameraLimits: { x: [80, 1200], y: [-40, 140], zoom: [0.9, 4.4] },

  shots: [
    {
      // Big Talk: low, slightly shaky close-up on a cartoon sunburst. The
      // handheld wobble is faked with small alternating keys.
      id: 'big-talk',
      name: 'BIG TALK',
      from: 0,
      to: 40,
      backdrop: { id: 'sunburst', params: { color: '#ffd83a', rays: 16 } },
      camera: {
        cut: true,
        keys: [
          { at: 0, x: 518, y: 41, zoom: 2.44 },
          { at: 6, x: 522, y: 44, zoom: 2.49 },
          { at: 12, x: 517, y: 40, zoom: 2.45 },
          { at: 18, x: 523, y: 45, zoom: 2.51 },
          { at: 24, x: 518, y: 41, zoom: 2.46 },
          { at: 30, x: 522, y: 44, zoom: 2.5 },
          { at: 40, x: 519, y: 42, zoom: 2.47 },
        ],
        range: { x: [500, 545], y: [32, 55], zoom: [2.25, 2.65] },
      },
      actor: {
        attacker: { x: 520, facing: 1, anim: 'win', rate: 0.3 },
        defender: { x: 680, facing: -1, anim: 'hit', hold: 0 },
      },
      fx: [
        { at: 2, kind: 'impact', color: '#fff3a8', alpha: 0.25 },
        { at: 2, kind: 'shake', power: 1.5, frames: 6 },
        { at: 8, kind: 'burst', x: 'attacker', y: 78, n: 12, color: '#fff6b0' },
        { at: 20, kind: 'shake', power: 1.5, frames: 6 },
        { at: 24, kind: 'burst', x: 'attacker', y: 84, n: 12, color: '#ffffff' },
      ],
    },

    {
      // Winding Up: the frozen lake, pale sky, falling snow and the corner
      // thermometer. The camera pans quickly across her waving arms.
      id: 'winding-up',
      name: 'WINDING UP',
      from: 40,
      to: 90,
      backdrop: { id: 'frozenLake', params: { freeze: 0.35 } },
      camera: {
        cut: true,
        ease: 0.45,
        keys: [
          { at: 40, x: 474, y: 2, zoom: 1.1 },
          { at: 48, x: 506, y: 4, zoom: 1.12 },
          { at: 54, x: 552, y: 2, zoom: 1.12 },
          { at: 62, x: 486, y: 5, zoom: 1.11 },
          { at: 70, x: 546, y: 3, zoom: 1.12 },
          { at: 80, x: 512, y: 2, zoom: 1.13 },
          { at: 90, x: 522, y: 4, zoom: 1.14 },
        ],
        range: { x: [455, 570], y: [-10, 25], zoom: [1.05, 1.22] },
      },
      actor: {
        attacker: { x: 520, facing: 1, anim: '236S', rate: 0.22 },
        defender: { x: 680, facing: -1, anim: 'hit', hold: 0 },
      },
      draw: { glow: { x: 'attacker', dx: 0, y: 8, r: 46, color: '#bfefff' } },
      fx: [
        { at: 42, kind: 'ring', x: 'attacker', y: 8, color: '#bfefff', r: 36 },
        { at: 52, kind: 'burst', x: 'attacker', y: 10, n: 8, color: '#dff6ff' },
        { at: 56, kind: 'ring', x: 'attacker', y: 8, color: '#ffffff', r: 30 },
        { at: 54, kind: 'shake', power: 2, frames: 6 },
        { at: 66, kind: 'shake', power: 2, frames: 6 },
        { at: 70, kind: 'burst', x: 'attacker', y: 10, n: 8, color: '#bfefff' },
        { at: 82, kind: 'ring', x: 'attacker', y: 8, color: '#7fd8ff', r: 42 },
      ],
    },

    {
      // The Spell: fast zoom to her hands, then a two-frame snap to the foe.
      // The ring of ice crystals closes around the foe and the freeze lands.
      id: 'the-spell',
      name: 'THE SPELL',
      from: 90,
      to: 140,
      backdrop: { id: 'frozenLake', params: { freeze: 0.85 } },
      camera: {
        cut: true,
        ease: 0.5,
        keys: [
          { at: 90, x: 526, y: 30, zoom: 2.5 },
          { at: 100, x: 532, y: 20, zoom: 3.35 },
          { at: 106, x: 534, y: 20, zoom: 3.35 },
          { at: 108, x: 682, y: 38, zoom: 2.45 },
          { at: 124, x: 682, y: 40, zoom: 2.55 },
          { at: 140, x: 680, y: 38, zoom: 2.4 },
        ],
        range: { x: [500, 730], y: [10, 60], zoom: [2.3, 3.5] },
      },
      actor: {
        attacker: { x: 520, facing: 1, anim: 'SP3', rate: 0.5 },
        defender: { x: 680, facing: -1, anim: 'hit', hold: 0 },
      },
      draw: {
        orbs: 'ring',
        glow: { x: 'defender', dx: 0, y: 56, r: 70, color: '#7fd8ff' },
      },
      fx: [
        { at: 92, kind: 'ring', x: 'attacker', y: 58, color: '#bfefff', r: 44 },
        { at: 100, kind: 'burst', x: 'attacker', y: 58, n: 14, color: '#ffffff' },
        { at: 108, kind: 'speed', n: 14, len: 60 },
        { at: 116, kind: 'shake', power: 2, frames: 6 },
        { at: 118, kind: 'ring', x: 'defender', y: 54, color: '#7fd8ff', r: 78 },
        { at: 118, kind: 'burst', x: 'defender', y: 56, n: 16, color: '#dff6ff' },
      ],
    },

    {
      // Frozen Moment: the only fully static shot. Constant keys hold the
      // wide frame still, the lake backdrop is at freeze 1, and only Cirno
      // moves: she tiptoes up to the ice block.
      id: 'frozen-moment',
      name: 'FROZEN MOMENT',
      from: 140,
      to: 190,
      backdrop: { id: 'frozenLake', params: { freeze: 1 } },
      camera: {
        cut: true,
        keys: [
          { at: 140, x: 600, y: 10, zoom: 1.45 },
          { at: 190, x: 600, y: 10, zoom: 1.45 },
        ],
        range: { x: [600, 600], y: [10, 10], zoom: [1.45, 1.45] },
      },
      actor: {
        attacker: {
          facing: 1,
          anim: 'walk',
          rate: 0.12,
          keys: [
            { at: 140, x: 520 },
            { at: 168, x: 566 },
            { at: 190, x: 588 },
          ],
        },
        defender: { x: 680, facing: -1, anim: 'hit', hold: 1, state: 'frozen' },
      },
      fx: [
        { at: 150, kind: 'ring', x: 'attacker', y: 6, color: '#dff6ff', r: 16 },
        { at: 176, kind: 'ring', x: 'attacker', y: 6, color: '#dff6ff', r: 16 },
      ],
    },

    {
      // The Smash: extreme close-up on her foot, then a two-frame snap to a
      // wide side shot. The ice cracks, the kick lands and the block shatters.
      id: 'the-smash',
      name: 'THE SMASH',
      from: 190,
      to: 240,
      backdrop: { id: 'frozenLake', params: { freeze: 0.45 } },
      camera: {
        cut: true,
        ease: 0.5,
        keys: [
          { at: 190, x: 522, y: -34, zoom: 4.0 },
          { at: 202, x: 524, y: -33, zoom: 4.2 },
          { at: 204, x: 640, y: 4, zoom: 1.3 },
          { at: 222, x: 646, y: 6, zoom: 1.32 },
          { at: 240, x: 654, y: 6, zoom: 1.25 },
        ],
        range: { x: [490, 720], y: [-38, 20], zoom: [1.2, 4.3] },
      },
      actor: {
        attacker: {
          facing: 1,
          anim: '5H',
          rate: 0.2,
          keys: [
            { at: 190, x: 518 },
            { at: 204, x: 524 },
            { at: 208, x: 552 },
            { at: 216, x: 540 },
            { at: 240, x: 536 },
          ],
        },
        defender: {
          facing: -1,
          anim: 'hit',
          hold: 1,
          state: 'frozen',
          keys: [
            { at: 190, x: 680 },
            { at: 210, x: 680 },
            { at: 215, x: 716 },
            { at: 224, x: 752 },
            { at: 240, x: 768 },
          ],
        },
      },
      fx: [
        { at: 192, kind: 'ring', x: 'defender', y: 40, color: '#bfefff', r: 26 },
        { at: 196, kind: 'ring', x: 'defender', y: 62, color: '#7fd8ff', r: 32 },
        { at: 202, kind: 'ring', x: 'defender', y: 30, color: '#ffffff', r: 36 },
        { at: 206, kind: 'shake', power: 3, frames: 8 },
        { at: 212, kind: 'speed', n: 20, len: 70 },
        { at: 212, kind: 'burst', x: 'defender', y: 46, n: 22, color: '#bfefff' },
      ],
    },

    {
      // Victory Pose: hero shot from below on the normal stage, daylight wash
      // and drifting snow. Her foe has fallen behind her.
      id: 'victory-pose',
      name: 'VICTORY POSE',
      from: 240,
      to: 270,
      backdrop: { light: 0.2 },
      camera: {
        cut: true,
        keys: [
          { at: 240, x: 652, y: 20, zoom: 2.05 },
          { at: 256, x: 662, y: 14, zoom: 1.95 },
          { at: 270, x: 664, y: 10, zoom: 1.9 },
        ],
        range: { x: [620, 700], y: [0, 40], zoom: [1.8, 2.25] },
      },
      actor: {
        attacker: {
          facing: 1,
          anim: 'win',
          rate: 0.45,
          keys: [
            { at: 240, x: 640 },
            { at: 246, x: 660 },
            { at: 270, x: 660 },
          ],
        },
        defender: {
          facing: 1,
          keys: [
            { at: 240, x: 600 },
            { at: 252, x: 592 },
            { at: 270, x: 588 },
          ],
        },
      },
      draw: {
        snow: true,
        glow: { x: 'attacker', dx: 0, y: 62, r: 60, color: '#fff6d8' },
      },
      fx: [
        { at: 242, kind: 'impact', color: '#ffffff', alpha: 0.2 },
        { at: 244, kind: 'ring', x: 'attacker', y: 32, color: '#ffffff', r: 54 },
        { at: 246, kind: 'burst', x: 'attacker', y: 62, n: 18, color: '#ffffff' },
      ],
    },
  ],

  // One small hit when the freeze lands, then the shatter. 60 + 240 = 300.
  hits: [
    { at: 118, dmg: 60 },
    { at: 212, dmg: 240, big: true },
  ],

  // Every voice line, word for word, as subtitle events with a voice id.
  events: [
    { type: 'subtitle', at: 4, voice: 'cirno-sp3-1', text: "I'M THE STRONGEST! I'LL PROVE IT!", hold: 34 },
    { type: 'subtitle', at: 46, voice: 'cirno-sp3-2', text: 'PERFECT... PERFECT...', hold: 38 },
    { type: 'subtitle', at: 94, voice: 'cirno-sp3-3', text: 'PERFECT FREEZE!', hold: 38 },
    { type: 'subtitle', at: 146, voice: 'cirno-sp3-4', text: 'SEE? THIS IS WHAT I CALL GENIUS.', hold: 40 },
    { type: 'subtitle', at: 205, voice: 'cirno-sp3-5', text: 'TAKE THAT!', hold: 26 },
    { type: 'subtitle', at: 245, voice: 'cirno-sp3-6', text: "I'M A GENIUS!", hold: 22 },
  ],
};

export default CIRNO_SP3;
