// Act 2 character configs: Youmu, Meiling, Yuuka, Suika, and the quiet bridge pair Reisen and Mokou.
const T2 = 2 * 1.967; // one segment length in seconds (3.934)

const youmu = {
  id: 'youmu', env: 'cherry', total: T2, accent: '#7fe8a8', cardOut: 1.72,
  lore: 'Half-phantom gardener of the Netherworld. She fell into FIESTA on patrol and wants to get home to her duties.',
  shots: [
    { t0: 0, t1: 0.85, a: [0.3, 2.3, -7.6, 0.03, 0.03, 50], b: [0.1, 2.2, -6.2, 0.0, 0.03, 48] },
    { t0: 0.85, t1: 1.7, a: [0.9, 2.1, -5.6, -0.05, 0.02, 46], b: [-0.7, 1.9, -4.7, 0.05, 0.03, 45] },
    { t0: 1.7, t1: 2.55, a: [-0.6, 1.9, -5.4, 0.05, 0.03, 46], b: [0.3, 1.7, -4.2, -0.03, 0.04, 43] },
  ],
  cutAt: [0.85, 1.7],
  actors: [
    { key: 'L', id: 'youmu', x: -1.6, z: 0.3, flip: false, h: 3.1,
      anims: [{ t0: 0, anim: 'intro', loop: true }, { t0: 0.7, anim: 'dash' }, { t0: 1.15, anim: '5H' }, { t0: 1.75, anim: '236S' }],
      moves: [{ t0: 0.7, t1: 1.1, x0: -1.6, x1: -0.2, y0: 0, y1: 0 }] },
    { key: 'R', id: 'mokou', x: 1.8, z: 0.6, flip: true, h: 3.0,
      anims: [{ t0: 0, anim: 'idle', loop: true }, { t0: 1.0, anim: '236S' }, { t0: 1.2, anim: 'hit' }, { t0: 1.85, anim: 'hit' }, { t0: 2.05, anim: 'launch' }],
      moves: [{ t0: 2.05, t1: 2.5, x0: 1.8, x1: 4.2, y0: 0, y1: 1.6, arc: 0.7 }] },
  ],
  fx: [
    { kind: 'speed', t: 0.7, dur: 0.35, alpha: 0.5 },
    { kind: 'slash', t: 1.05, dur: 0.4, from: 'L', to: 'R', color: '#7fe8a8', size: 1.15 },
    { kind: 'hit', t: 1.16, at: 'R', color: '#7fe8a8', size: 0.95 },
    { kind: 'shot', t: 0.98, dur: 0.35, from: 'R', to: 'L', color: '#ff7a2f', shape: 'fire' },
    { kind: 'hit', t: 1.38, at: 'L', color: '#ff9a5a', size: 0.85 },
    { kind: 'word', t: 1.14, at: 'R', text: 'SHINK!', color: '#9affc0', size: 104 },
    { kind: 'magic', t: 1.65, dur: 0.7, at: 'L', color: '#7fe8a8', r: 190, squash: 1 },
    { kind: 'slash', t: 1.72, dur: 0.42, from: 'L', to: 'R', color: '#ffe8f0', size: 1.35 },
    { kind: 'burst', t: 1.9, at: 'R', color: '#7fe8a8', size: 0.85 },
    { kind: 'word', t: 1.88, at: 'C', text: 'ONE CUT!', color: '#b8ffd0', size: 118, dy: 2.0 },
  ],
  humor: { t0: 2.55, anim: 'win', quote: "WE'LL SETTLE THIS AFTER MY CHORES.", gag: 'note', color: '#8ae8b0', color2: '#1a4a3e', side: 'right', font: 66, label: 'PRIORITIES' },
};

const meiling = {
  id: 'meiling', env: 'gate', total: T2, accent: '#ffb347', cardOut: 1.72,
  lore: 'Hong Meiling keeps the Scarlet Devil Mansion gate, mostly by sleeping in front of it.',
  shots: [
    { t0: 0, t1: 0.85, a: [0.4, 2.3, -7.6, 0.02, 0.03, 50], b: [0.1, 2.2, -6.2, 0.0, 0.03, 48] },
    { t0: 0.85, t1: 1.7, a: [-0.8, 2.1, -5.6, 0.05, 0.03, 46], b: [0.6, 2.0, -4.8, -0.05, 0.03, 45] },
    { t0: 1.7, t1: 2.55, a: [0.6, 2.0, -5.6, -0.04, 0.03, 46], b: [-0.3, 1.8, -4.4, 0.03, 0.04, 43] },
  ],
  cutAt: [0.85, 1.7],
  actors: [
    { key: 'L', id: 'meiling', x: -1.6, z: 0.3, flip: false, h: 3.1,
      anims: [{ t0: 0, anim: 'sleep', loop: true }, { t0: 0.62, anim: 'intro' }, { t0: 1.05, anim: 'gather' }, { t0: 1.55, anim: 'dragon' }, { t0: 1.95, anim: 'palm' }],
      moves: [] },
    { key: 'R', id: 'suika', x: 1.8, z: 0.6, flip: true, h: 2.85,
      anims: [{ t0: 0, anim: 'idle', loop: true }, { t0: 0.9, anim: 'dash' }, { t0: 1.25, anim: 'heavy' }, { t0: 1.68, anim: 'hit' }, { t0: 2.08, anim: 'launch' }],
      moves: [{ t0: 0.85, t1: 1.2, x0: 1.8, x1: 0.8, y0: 0, y1: 0 }, { t0: 2.1, t1: 2.55, x0: 0.8, x1: 4.4, y0: 0, y1: 1.9, arc: 0.8 }] },
  ],
  fx: [
    { kind: 'ring', t0: 1.0, dur: 1.0, at: 'L', color: '#ffb347', r: 380 },
    { kind: 'slash', t: 1.22, dur: 0.36, from: 'R', to: 'L', color: '#ff8a3c', size: 0.95 },
    { kind: 'hit', t: 1.33, at: 'L', color: '#ff9a5a', size: 0.85 },
    { kind: 'word', t: 1.32, at: 'L', text: 'BONK!', color: '#ffd08a', size: 100 },
    { kind: 'magic', t: 1.5, dur: 0.7, at: 'L', color: '#2fd67f', r: 200, squash: 1 },
    { kind: 'beam', t0: 1.62, t1: 2.15, from: 'L', to: 'R', color: '#ffb347', w: 44 },
    { kind: 'hit', t: 1.8, at: 'R', color: '#ffb347', size: 1.1 },
    { kind: 'burst', t: 2.02, at: 'R', color: '#2fd67f', size: 0.8 },
    { kind: 'word', t: 2.0, at: 'C', text: 'GOOD MORNING!', color: '#ffd08a', size: 108, dy: 2.0 },
  ],
  humor: { t0: 2.55, anim: 'sleep', quote: "...DON'T TELL THE MAID I WAS ASLEEP.", gag: 'zzz', color: '#ffb347', color2: '#7a2a16', side: 'right', font: 64, label: 'GATE REPORT' },
};

const yuuka = {
  id: 'yuuka', env: 'garden', total: T2, accent: '#ff8fc2', cardOut: 1.72,
  lore: 'Mistress of the flower garden at the edge of Gensokyo. She was invited to FIESTA as guest of honour, and brought her own tea set.',
  shots: [
    { t0: 0, t1: 0.85, a: [0.4, 2.3, -7.8, -0.02, 0.02, 50], b: [0.1, 2.2, -6.2, 0.0, 0.02, 48] },
    { t0: 0.85, t1: 1.7, a: [0.9, 2.1, -5.6, -0.05, 0.02, 46], b: [-0.6, 2.0, -4.8, 0.05, 0.03, 45] },
    { t0: 1.7, t1: 2.55, a: [-0.6, 1.9, -5.4, 0.04, 0.03, 46], b: [0.3, 1.8, -4.2, -0.03, 0.04, 43] },
  ],
  cutAt: [0.85, 1.7],
  actors: [
    { key: 'L', id: 'yuuka', x: -1.6, z: 0.3, flip: false, h: 3.1,
      anims: [{ t0: 0, anim: 'sit', loop: true }, { t0: 0.68, anim: 'summon1' }, { t0: 1.2, anim: 'summon2' }, { t0: 1.75, anim: 'summon3' }],
      moves: [] },
    { key: 'R', id: 'cirno', x: 1.8, z: 0.6, flip: true, h: 2.7,
      anims: [{ t0: 0, anim: 'idle', loop: true }, { t0: 0.75, anim: 'dash' }, { t0: 1.1, anim: '236S' }, { t0: 1.45, anim: 'hit' }, { t0: 1.9, anim: 'hit' }, { t0: 2.1, anim: 'launch' }],
      moves: [{ t0: 0.7, t1: 1.05, x0: 1.8, x1: 0.9, y0: 0, y1: 0 }, { t0: 2.12, t1: 2.55, x0: 0.9, x1: 4.3, y0: 0, y1: 1.9, arc: 0.8 }] },
  ],
  fx: [
    { kind: 'flower', t: 0.72, dur: 0.55, at: 'L', dy: 1.0, colors: ['#ff8fc2', '#ffe066', '#9dffbf', '#ffffff'] },
    { kind: 'shot', t: 0.92, dur: 0.38, from: 'L', to: 'R', color: '#ff8fc2', shape: 'star' },
    { kind: 'hit', t: 1.28, at: 'R', color: '#ff8fc2', size: 0.9 },
    { kind: 'hit', t: 1.5, at: 'R', color: '#9dffbf', size: 0.85 },
    { kind: 'word', t: 1.46, at: 'R', text: 'CHOMP!', color: '#ffb0d8', size: 108 },
    { kind: 'magic', t: 1.7, dur: 0.75, at: 'L', color: '#ffe066', r: 210, squash: 1 },
    { kind: 'burst', t: 1.92, at: 'R', color: '#ff8fc2', size: 0.88 },
    { kind: 'word', t: 1.9, at: 'C', text: 'GARDEN PARTY!', color: '#ffe066', size: 110, dy: 2.0 },
  ],
  humor: { t0: 2.55, anim: 'win', quote: "THEY BITE. THEY'RE VERY PROUD OF IT.", gag: 'chomp', color: '#ffb0d8', color2: '#7a1a44', side: 'right', font: 62, label: 'GARDEN RULES' },
};

const suika = {
  id: 'suika', env: 'festival', total: T2, accent: '#ffb347', cardOut: 1.72,
  lore: 'A small oni with a big gourd. She crashed into FIESTA looking for drinking partners, and thinks a fight is the best way to make friends.',
  shots: [
    { t0: 0, t1: 0.85, a: [0.3, 2.3, -7.6, -0.02, 0.03, 50], b: [0.1, 2.2, -6.2, 0.0, 0.03, 48] },
    { t0: 0.85, t1: 1.7, a: [-0.9, 2.1, -5.6, 0.05, 0.03, 46], b: [0.7, 2.0, -4.7, -0.05, 0.03, 45] },
    { t0: 1.7, t1: 2.55, a: [0.6, 2.0, -5.6, -0.04, 0.03, 46], b: [-0.2, 1.8, -4.3, 0.03, 0.04, 43] },
  ],
  cutAt: [0.85, 1.7],
  actors: [
    { key: 'L', id: 'suika', x: -1.6, z: 0.3, flip: false, h: 2.9,
      anims: [{ t0: 0, anim: 'drink', loop: true }, { t0: 0.55, anim: 'dash' }, { t0: 1.05, anim: 'heavy' }, { t0: 1.55, anim: 'groundpound' }],
      moves: [{ t0: 0.55, t1: 0.95, x0: -1.6, x1: -0.1, y0: 0, y1: 0 }] },
    { key: 'R', id: 'mokou', x: 1.8, z: 0.6, flip: true, h: 3.05,
      anims: [{ t0: 0, anim: 'idle', loop: true }, { t0: 0.85, anim: '236S' }, { t0: 1.2, anim: 'hit' }, { t0: 1.65, anim: 'hit' }, { t0: 2.05, anim: 'launch' }],
      moves: [{ t0: 2.1, t1: 2.55, x0: 1.8, x1: 4.4, y0: 0, y1: 1.9, arc: 0.8 }] },
  ],
  fx: [
    { kind: 'shot', t: 0.88, dur: 0.4, from: 'R', to: 'L', color: '#ff7a2f', shape: 'fire' },
    { kind: 'hit', t: 1.24, at: 'L', color: '#ff9a5a', size: 0.85 },
    { kind: 'ring', t0: 0.9, dur: 1.0, at: 'L', color: '#ffb347', r: 370 },
    { kind: 'slash', t: 1.02, dur: 0.4, from: 'L', to: 'R', color: '#ffb347', size: 1.15 },
    { kind: 'hit', t: 1.16, at: 'R', color: '#ffb347', size: 1.0 },
    { kind: 'word', t: 1.14, at: 'R', text: 'CHEERS!', color: '#ffd08a', size: 108 },
    { kind: 'magic', t: 1.5, dur: 0.7, at: 'L', color: '#b07dff', r: 210, squash: 1 },
    { kind: 'burst', t: 1.72, at: 'C', color: '#ffb347', size: 1.0 },
    { kind: 'word', t: 1.7, at: 'C', text: 'STOMP!', color: '#ffb347', size: 128, dy: 2.05 },
  ],
  humor: { t0: 2.55, anim: 'win', quote: "DON'T CRY, HAVE SOME SAKE!", gag: 'sake', color: '#ff9a5a', color2: '#4a1a7a', side: 'right', font: 68, label: 'AFTER PARTY' },
};

// Bridge pair: Reisen (quiet, mood flip) and Mokou (quiet, fire).
const reisen = {
  id: 'reisen', env: 'lunar', total: T2, accent: '#ff6a8a', cardOut: 1.72,
  lore: 'A lunar rabbit who would much rather keep her distance. Six rounds, a fast backdash and a stare that turns the foe around.',
  shots: [
    { t0: 0, t1: 0.9, a: [0.2, 2.2, -7.8, -0.02, 0.04, 48], b: [0.1, 2.1, -6.4, 0.0, 0.04, 47] },
    { t0: 0.9, t1: 1.75, a: [0.8, 2.0, -5.8, -0.05, 0.03, 46], b: [-0.5, 1.9, -5.0, 0.05, 0.03, 45] },
    { t0: 1.75, t1: 2.55, a: [-0.3, 1.8, -5.4, 0.03, 0.03, 46], b: [0.2, 1.7, -4.2, -0.02, 0.04, 43] },
  ],
  cutAt: [0.9, 1.75],
  actors: [
    { key: 'L', id: 'cirno', x: -1.6, z: 0.3, flip: false, h: 2.7,
      anims: [{ t0: 0, anim: 'idle', loop: true }, { t0: 0.7, anim: 'dash' }, { t0: 1.0, anim: '5H' }],
      moves: [{ t0: 0.7, t1: 1.05, x0: -1.6, x1: -0.4, y0: 0, y1: 0 }] },
    { key: 'R', id: 'reisen', x: 1.8, z: 0.6, flip: true, h: 3.05,
      anims: [{ t0: 0, anim: 'intro', loop: true }, { t0: 0.92, anim: '214S' }, { t0: 1.45, anim: 'SP1' }],
      moves: [{ t0: 0.92, t1: 1.3, x0: 1.8, x1: 2.2, y0: 0, y1: 0 }] },
  ],
  fx: [
    { kind: 'shot', t: 1.15, dur: 0.38, from: 'R', to: 'L', color: '#ff5a7a', shape: 'orb' },
    { kind: 'hit', t: 1.5, at: 'L', color: '#ff8aa8', size: 0.9 },
    { kind: 'ring', t0: 1.55, dur: 0.9, at: 'R', color: '#ff5a7a', r: 420 },
    { kind: 'magic', t: 1.65, dur: 0.8, at: 'R', color: '#ff5a7a', r: 230, squash: 1 },
    { kind: 'burst', t: 1.85, at: 'L', color: '#ff5a7a', size: 0.85 },
    { kind: 'word', t: 1.83, at: 'L', text: 'STARE!', color: '#ff9ab0', size: 110 },
  ],
  humor: {
    t0: 2.55, anim: 'idle', quote: "A-AH! I'M ONLY HERE BECAUSE I WAS TOLD TO...", quote2: "YOU DON'T WANT TO DIE... DO YOU?", switchAt: 0.62, label: 'SHY LUNAR RABBIT', label2: 'LUNATIC RED EYES',
    gag: 'eyes', color: '#ff7a9a', color2: '#24103e', side: 'left', font: 60, gagY: 800, gagX: 1180,
  },
};

const mokou = {
  id: 'mokou', env: 'bambooFire', total: T2, accent: '#ff7a2f', cardOut: 1.72,
  lore: 'Fujiwara no Mokou drank the Hourai elixir long ago and has been trying to die ever since. It never takes.',
  shots: [
    { t0: 0, t1: 0.85, a: [0.3, 2.2, -7.8, 0.02, 0.04, 48], b: [0.1, 2.1, -6.4, 0.0, 0.04, 47] },
    { t0: 0.85, t1: 1.7, a: [-0.8, 2.0, -5.8, 0.05, 0.03, 46], b: [0.6, 1.9, -4.9, -0.05, 0.03, 45] },
    { t0: 1.7, t1: 2.55, a: [0.5, 1.9, -5.6, -0.04, 0.03, 46], b: [-0.2, 1.7, -4.3, 0.03, 0.04, 43] },
  ],
  cutAt: [0.85, 1.7],
  actors: [
    { key: 'L', id: 'mokou', x: -1.6, z: 0.3, flip: false, h: 3.1,
      anims: [{ t0: 0, anim: 'intro', loop: true }, { t0: 0.62, anim: '236S' }, { t0: 1.1, anim: 'dash' }, { t0: 1.45, anim: '5H' }, { t0: 1.85, anim: '623S' }],
      moves: [{ t0: 1.1, t1: 1.4, x0: -1.6, x1: -0.3, y0: 0, y1: 0 }] },
    { key: 'R', id: 'reisen', x: 1.8, z: 0.6, flip: true, h: 3.05,
      anims: [{ t0: 0, anim: 'idle', loop: true }, { t0: 0.9, anim: '214S' }, { t0: 1.32, anim: 'hit' }, { t0: 1.8, anim: 'hit' }, { t0: 2.07, anim: 'launch' }],
      moves: [{ t0: 2.1, t1: 2.55, x0: 1.8, x1: 4.3, y0: 0, y1: 1.9, arc: 0.8 }] },
  ],
  fx: [
    { kind: 'fire', t0: 0.62, t1: 1.3, at: 'L', color: '#ff7a2f', size: 1.0 },
    { kind: 'shot', t: 0.75, dur: 0.4, from: 'L', to: 'R', color: '#ff7a2f', shape: 'fire' },
    { kind: 'hit', t: 1.1, at: 'R', color: '#ff9a5a', size: 0.9 },
    { kind: 'word', t: 1.08, at: 'R', text: 'BURN!', color: '#ffb04a', size: 108 },
    { kind: 'slash', t: 1.45, dur: 0.38, from: 'L', to: 'R', color: '#ffd25e', size: 1.05 },
    { kind: 'hit', t: 1.56, at: 'R', color: '#ffb04a', size: 0.95 },
    { kind: 'fire', t0: 1.8, t1: 2.5, at: 'R', color: '#ff5a1a', size: 1.2 },
    { kind: 'burst', t: 1.92, at: 'R', color: '#ff7a2f', size: 0.9 },
    { kind: 'word', t: 1.9, at: 'C', text: 'FLARE UP!', color: '#ffd25e', size: 112, dy: 2.0 },
  ],
  humor: { t0: 2.55, anim: 'win', quote: 'GO HOME. I HAVE SOMEONE ELSE TO BURN.', gag: 'fire', color: '#ff8a2a', color2: '#3a0c10', side: 'right', font: 66, label: 'NO. 12' },
};

module.exports = { youmu, meiling, yuuka, suika, reisen, mokou };
