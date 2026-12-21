// Procedural pixel-art mannequin: a small forward-kinematic skeleton drawn with whole pixels.
// Every pose is a set of joint angles, so animation is smooth and costs no art.

import { makeCanvas, pxDisc } from './util.js';
import { paletteColours } from './character.js';

export const PALETTE = {
  body: '#f8fafb',
  shade: '#c6d1da',
  edge: '#1d2429',
  joint: '#94a0aa',
  dark: '#66717a',
  accent: '#ffffff',
  ghost: '#c9d6de',
};

const TORSO = 31;
const NECK = 7;
const HEAD_R = 8;
const UPPER_ARM = 15;
const FOREARM = 14;
const HAND = 4;
const THIGH = 19;
const SHIN = 19;
const FOOT = 8;
const HIP_W = 4;

const rad = (d) => (d * Math.PI) / 180;
const dirX = (a, l) => Math.sin(rad(a)) * l;
const dirY = (a, l) => Math.cos(rad(a)) * l; // "up" in pose space

// Fighting stance: knees bent, guard up. Every attack starts and ends here,
// so the mannequin reads as a fighter instead of a standing doll.
const base = () => ({
  hipX: 0,
  hipY: 44,
  lean: 6,
  head: -2,
  armF: [30, -52],
  armB: [10, -40],
  legF: [14, -18],
  legB: [-12, -14],
  footF: 0,
  footB: 0,
  spin: 0,
  alpha: 1,
  flash: 0,
  scaleY: 1,
});

const P = (over) => Object.assign(base(), over);

export function mixPose(a, b, t) {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const out = {};
  for (const k in a) {
    const av = a[k];
    const bv = b[k];
    if (Array.isArray(av)) out[k] = [av[0] + (bv[0] - av[0]) * t, av[1] + (bv[1] - av[1]) * t];
    else out[k] = av + (bv - av) * t;
  }
  return out;
}

const ease = (t) => t * t * (3 - 2 * t);
const snap = (t) => 1 - Math.pow(1 - t, 3);

// ---------------------------------------------------------------- idle / movement

export function idlePose(time) {
  const s = Math.sin(time * 0.055);
  const s2 = Math.sin(time * 0.11);
  return P({
    hipY: 44 + s * 1.4,
    lean: 6 + s * 1.2,
    head: -2 - s * 1.5,
    armF: [30 + s2 * 3, -52 + s * 4],
    armB: [10 - s2 * 3, -40 - s * 3],
    legF: [14, -18 + s * 0.8],
    legB: [-12, -14 - s * 0.8],
  });
}

export function walkPose(time, dir) {
  const p = time * 0.22 * dir;
  const sw = Math.sin(p);
  const sw2 = Math.sin(p + Math.PI);
  return P({
    hipY: 45 + Math.abs(Math.sin(p * 2)) * 1.6,
    lean: 6,
    armF: [-sw * 22 + 6, 20],
    armB: [sw * 20 - 6, 24],
    legF: [sw * 26 + 6, -Math.abs(sw) * 24 - 6],
    legB: [sw2 * 26 + 6, -Math.abs(sw2) * 24 - 6],
    footF: sw * 8,
    footB: sw2 * 8,
  });
}

export function crouchPose(time = 0, deep = 1) {
  return P({
    hipY: 46 - 22 * deep,
    lean: 16 * deep,
    head: 4,
    legF: [54 * deep + 6, -(96 * deep + 6)],
    legB: [-48 * deep - 2, -(94 * deep + 4)],
    armF: [48 * deep + 8, -54 * deep - 8],
    armB: [-18, -30 * deep],
    footF: 6,
    footB: -4,
  });
}

export function airPose(time, vy) {
  const t = Math.sin(time * 0.14);
  return P({
    hipY: 48,
    lean: vy > 0 ? -4 : 6,
    armF: [125 + t * 6, -28],
    armB: [-95 + t * 5, -22],
    legF: [46, -76],
    legB: [-28, -52],
    footF: 16,
  });
}

export function dashPose(dir) {
  return P({
    hipY: 42,
    lean: 26 * dir,
    head: -6 * dir,
    armF: [-48 * dir, 44],
    armB: [40 * dir, 30],
    legF: [44 * dir, -18],
    legB: [-40 * dir, -34],
  });
}

export function hitPose(t) {
  return P({
    hipY: 44,
    lean: -20 - t * 10,
    head: -14,
    armF: [40, 50],
    armB: [-70, 30],
    legF: [-14, -10],
    legB: [22, -18],
    footF: -10,
  });
}

export function blockPose(crouching) {
  const c = crouching ? crouchPose(0, 0.85) : P({ hipY: 44, lean: -4 });
  return Object.assign(c, {
    armF: [66, -84],
    armB: [48, -96],
    head: 6,
  });
}

export function launchPose(t) {
  return P({
    hipY: 48,
    lean: -35,
    head: -18,
    armF: [150, -20],
    armB: [-140, 20],
    legF: [-30, -40],
    legB: [40, -50],
    spin: t * 220,
    footF: -20,
  });
}

export function knockdownPose() {
  return P({
    hipY: 9,
    lean: 84,
    head: -10,
    armF: [-70, 20],
    armB: [-100, 30],
    legF: [-30, -20],
    legB: [-5, -30],
    spin: 90,
  });
}

// A formal bow: straight legs, torso folded forward, arms at the sides.
export function bowPose() {
  return P({
    hipY: 45,
    lean: 46,
    head: 8,
    armF: [10, -6],
    armB: [-10, -6],
    legF: [4, -2],
    legB: [-4, -2],
    footF: 0,
    footB: 0,
  });
}

export function koPose() {
  return P({
    hipY: 8,
    lean: 88,
    head: 8,
    armF: [-100, 10],
    armB: [-120, 30],
    legF: [-40, -10],
    legB: [-10, -50],
    spin: 90,
    alpha: 0.92,
  });
}

// ---------------------------------------------------------------- attack keyframes

const AIR_REST = () =>
  P({
    hipY: 48,
    lean: 4,
    armF: [120, -25],
    armB: [-95, -20],
    legF: [44, -74],
    legB: [-26, -50],
  });

const SWINGS = {
  punch: {
    rest: base(),
    wind: P({ hipY: 47, lean: -6, head: -2, armF: [-36, 96], armB: [-18, 30], legF: [12, -8], legB: [-10, -6] }),
    hit: P({ hipX: 3, hipY: 47, lean: 16, head: 2, armF: [84, 4], armB: [-44, 86], legF: [22, -10], legB: [-18, -6] }),
  },
  punchHeavy: {
    rest: base(),
    wind: P({ hipX: -4, hipY: 45, lean: -14, head: -6, armF: [-58, 104], armB: [-30, 20], legF: [16, -14], legB: [-16, -10] }),
    hit: P({ hipX: 7, hipY: 48, lean: 24, head: 4, armF: [90, -2], armB: [-62, 96], legF: [30, -14], legB: [-24, -8] }),
  },
  kick: {
    rest: base(),
    wind: P({ hipY: 46, lean: -8, armF: [30, 40], armB: [-20, 40], legF: [26, -44], legB: [-10, -6] }),
    hit: P({
      hipX: -6,
      hipY: 54,
      lean: -30,
      head: 6,
      armF: [-64, 46],
      armB: [46, -30],
      legF: [88, 2],
      legB: [-16, -10],
      footF: 24,
    }),
  },
  low: {
    rest: crouchPose(0, 0.6),
    wind: P({ hipY: 34, lean: 20, legF: [40, -60], legB: [-30, -80], armF: [20, -40], armB: [-20, -20] }),
    hit: P({
      hipY: 28,
      lean: 24,
      head: 6,
      legF: [96, 4],
      legB: [-38, -104],
      armF: [40, -66],
      armB: [-40, -20],
      footF: 18,
    }),
  },
  launcher: {
    rest: crouchPose(0, 0.8),
    wind: P({ hipY: 34, lean: 24, legF: [46, -74], legB: [-34, -84], armF: [-28, 40], armB: [-16, 20] }),
    hit: P({
      hipX: 3,
      hipY: 58,
      lean: -14,
      head: -8,
      armF: [156, 6],
      armB: [-40, 70],
      legF: [14, -4],
      legB: [-18, -6],
      footF: 26,
    }),
  },
  airPunch: {
    rest: AIR_REST(),
    wind: P({ hipY: 48, lean: -6, armF: [-30, 100], armB: [-80, 20], legF: [40, -70], legB: [-24, -48] }),
    hit: P({ hipY: 49, lean: 12, armF: [86, 2], armB: [-100, 40], legF: [30, -60], legB: [-30, -40] }),
  },
  airKick: {
    rest: AIR_REST(),
    wind: P({ hipY: 48, lean: -10, legF: [16, -80], legB: [-24, -50], armF: [110, -20], armB: [-70, -10] }),
    hit: P({ hipY: 50, lean: 16, legF: [74, 2], legB: [-40, -60], armF: [-90, 30], armB: [90, 20], footF: 20 }),
  },
  dive: {
    rest: AIR_REST(),
    wind: P({ hipY: 50, lean: -10, legF: [20, -50], legB: [-30, -30], armF: [150, -30], armB: [-140, 20] }),
    hit: P({
      hipY: 44,
      lean: 34,
      head: 10,
      legF: [84, -6],
      legB: [18, -30],
      armF: [140, -20],
      armB: [-120, 20],
      footF: 24,
    }),
  },
  cast: {
    rest: base(),
    wind: P({ hipY: 45, lean: -12, armF: [-20, 110], armB: [-30, 100], legF: [18, -12], legB: [-16, -10] }),
    hit: P({ hipX: 3, hipY: 46, lean: 10, armF: [92, -4], armB: [70, 40], legF: [26, -12], legB: [-22, -8] }),
  },
  dp: {
    rest: base(),
    wind: P({ hipY: 36, lean: 20, legF: [40, -70], legB: [-30, -80], armF: [-30, 60], armB: [-16, 30] }),
    hit: P({
      hipY: 62,
      lean: -18,
      head: -10,
      armF: [160, 4],
      armB: [-60, 60],
      legF: [20, -10],
      legB: [-26, -14],
      footF: 30,
    }),
  },
  rush: {
    rest: base(),
    wind: P({ hipY: 40, lean: 26, armF: [-20, 90], armB: [-40, 60], legF: [40, -40], legB: [-36, -30] }),
    hit: P({ hipX: 4, hipY: 42, lean: 38, head: 8, armF: [30, 70], armB: [-60, 40], legF: [56, -20], legB: [-40, -24] }),
  },
  super1: {
    rest: base(),
    wind: P({ hipY: 38, lean: -18, armF: [-70, 90], armB: [-80, 100], legF: [24, -40], legB: [-24, -30] }),
    hit: P({
      hipX: 5,
      hipY: 50,
      lean: 26,
      armF: [96, -6],
      armB: [80, -10],
      legF: [40, -14],
      legB: [-34, -12],
    }),
  },
  super2: {
    rest: base(),
    wind: P({ hipY: 40, lean: 20, legF: [50, -60], legB: [-40, -40], armF: [-40, 80], armB: [40, 60] }),
    hit: P({ hipX: -4, hipY: 56, lean: -34, legF: [96, 0], legB: [-30, -20], armF: [-80, 40], armB: [70, -20], footF: 30 }),
  },
  super3: {
    rest: base(),
    wind: P({ hipY: 34, lean: -10, armF: [-50, 100], armB: [-20, 80], legF: [34, -60], legB: [-30, -50] }),
    hit: P({ hipX: 4, hipY: 48, lean: 18, head: 8, armF: [94, -2], armB: [-50, 100], legF: [30, -12], legB: [-26, -8] }),
  },
  burst: {
    rest: base(),
    wind: P({ hipY: 36, lean: 0, armF: [10, 40], armB: [-10, 40], legF: [30, -50], legB: [-30, -50] }),
    hit: P({ hipY: 50, lean: 0, armF: [140, 0], armB: [-140, 0], legF: [24, -10], legB: [-24, -10] }),
  },
  block: {
    rest: base(),
    wind: blockPose(false),
    hit: blockPose(false),
  },
  introA: {
    rest: base(),
    wind: P({ hipY: 46, lean: 6, armF: [64, -96], armB: [50, -100] }),
    hit: P({ hipX: 3, hipY: 48, lean: 12, armF: [88, -4], armB: [30, -60] }),
  },
  introB: {
    rest: base(),
    wind: P({ hipY: 44, lean: -6, armF: [-20, 30], armB: [-30, 60] }),
    hit: P({ hipX: -2, hipY: 50, lean: -14, head: -10, armF: [140, -10], armB: [-120, 20] }),
  },
  win: {
    rest: base(),
    wind: P({ hipY: 46, lean: 4, armF: [40, 20], armB: [-40, 20] }),
    hit: P({ hipY: 50, lean: -4, armF: [160, -10], armB: [-40, 30], legF: [16, -6], legB: [-16, -6] }),
  },
};

export function attackPose(style, phase, t) {
  const s = SWINGS[style] || SWINGS.punch;
  if (phase === 'startup') return mixPose(s.rest, s.wind, ease(Math.min(1, t * 1.15)));
  if (phase === 'active') {
    const push = Math.min(1, t * 3.2);
    return mixPose(s.wind, s.hit, snap(push));
  }
  const back = Math.min(1, Math.max(0, (t - 0.25) * 1.6));
  return mixPose(s.hit, s.rest, ease(back));
}

export function attackStylePhase(move, frame) {
  const startup = move.startup;
  const active = move.active;
  const total = startup + active + move.recovery;
  if (frame < startup) return ['startup', startup ? frame / startup : 1];
  if (frame < startup + active) return ['active', active ? (frame - startup) / active : 1];
  const r = Math.max(1, move.recovery);
  return ['recovery', Math.min(1, (frame - startup - active) / r)];
}

// ---------------------------------------------------------------- drawing

function thickLine(g, ax, ay, bx, by, width, color) {
  const dx = bx - ax;
  const dy = by - ay;
  const steps = Math.max(2, Math.round(Math.hypot(dx, dy)));
  const half = width / 2;
  g.fillStyle = color;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    g.fillRect(Math.round(ax + dx * t - half), Math.round(ay + dy * t - half), Math.round(width), Math.round(width));
  }
}

// Body part with a 1px dark outline so it reads against the white torso.
function limb(g, ax, ay, bx, by, width, fill, edge) {
  // A little thicker than the raw joint data: the silhouette reads at 2x.
  width = Math.max(2, Math.round(width * 1.22));
  thickLine(g, ax, ay, bx, by, width + 2, edge);
  thickLine(g, ax, ay, bx, by, width, fill);
}

function joint(g, x, y, r, color) {
  pxDisc(g, x, y, r, color);
}

function head(g, cx, cy, angle, pal) {
  // oval head, slightly egg shaped
  const rx = HEAD_R;
  const ry = HEAD_R + 2.5;
  for (let dy = -Math.ceil(ry) - 1; dy <= Math.ceil(ry) + 1; dy++) {
    const t = dy / (ry + 1);
    const hw = Math.sqrt(Math.max(0, 1 - t * t)) * (rx + 1);
    g.fillStyle = pal.edge;
    g.fillRect(Math.round(cx - hw), Math.round(cy + dy), Math.round(hw * 2), 1);
  }
  for (let dy = -Math.ceil(ry); dy <= Math.ceil(ry); dy++) {
    const t = dy / ry;
    const hw = Math.sqrt(Math.max(0, 1 - t * t)) * rx;
    g.fillStyle = pal.body;
    g.fillRect(Math.round(cx - hw), Math.round(cy + dy), Math.round(hw * 2), 1);
  }
  // face plate shade (front is +x): a soft vertical band
  g.fillStyle = pal.shade;
  g.fillRect(Math.round(cx + 1), Math.round(cy - 6), 4, 11);
  // Visor: one dark band with a cyan glint. It gives the head a front.
  g.fillStyle = pal.edge;
  g.fillRect(Math.round(cx - 4), Math.round(cy - 2), 10, 4);
  g.fillStyle = '#7fe8ff';
  g.fillRect(Math.round(cx + 2), Math.round(cy - 1), 3, 2);
  // neck seam
  g.fillStyle = pal.joint;
  g.fillRect(Math.round(cx - 3), Math.round(cy + ry - 1), 6, 2);
}

export function drawDoll(g, pose, opt = {}) {
  const pal = Object.assign({}, PALETTE, opt.palette || {});
  const facing = opt.facing || 1;
  const flash = pose.flash || 0;
  const body = flash > 0 ? '#ffffff' : pal.body;
  const shade = flash > 0 ? '#ffffff' : pal.shade;
  const edge = flash > 0 ? (flash > 0.6 ? '#ffffff' : pal.edge) : pal.edge;

  g.save();
  if (pose.alpha !== undefined && pose.alpha < 1) g.globalAlpha = pose.alpha;
  g.translate(opt.originX || 0, opt.originY || 0);
  g.scale(facing, 1);

  const spin = rad(pose.spin || 0);
  const cs = Math.cos(spin);
  const sn = Math.sin(spin);
  const rot = (x, y) => [x * cs - y * sn, x * sn + y * cs];

  const hipY = -pose.hipY;
  const lean = rad(pose.lean);
  const headA = rad(pose.lean + pose.head);

  const pelvis = [pose.hipX, hipY];
  const chest = [pelvis[0] + Math.sin(lean) * TORSO, pelvis[1] - Math.cos(lean) * TORSO];
  const neck = [chest[0] + Math.sin(headA) * NECK, chest[1] - Math.cos(headA) * NECK];
  const headC = [neck[0] + Math.sin(headA) * (HEAD_R + 3), neck[1] - Math.cos(headA) * (HEAD_R + 3)];

  const rotAbout = (p, origin) => {
    const [x, y] = rot(p[0] - origin[0], p[1] - origin[1]);
    return [x + origin[0], y + origin[1]];
  };
  const G = (p) => (pose.spin ? rotAbout(p, pelvis) : p);

  const chestG = G(chest);
  const headCG = G(headC);
  const shoulderF = chestG;
  const shoulderB = G([chest[0] - 2, chest[1] + 1]);
  const hipF = G([pelvis[0] + HIP_W, pelvis[1]]);
  const hipB = G([pelvis[0] - HIP_W, pelvis[1]]);

  // Angles are degrees from straight down, positive toward the front.
  const limbPoints = (root, angles, l1, l2, l3) => {
    const a1 = angles[0];
    const a2 = angles[0] + angles[1];
    const j1 = [root[0] + dirX(a1, l1), root[1] + dirY(a1, l1)];
    const j2 = [j1[0] + dirX(a2, l2), j1[1] + dirY(a2, l2)];
    const tip = l3 ? [j2[0] + dirX(a2, l3), j2[1] + dirY(a2, l3)] : null;
    return { j1, j2, tip };
  };

  const armFB = limbPoints(shoulderF, pose.armF, UPPER_ARM, FOREARM, HAND);
  const armBB = limbPoints(shoulderB, pose.armB, UPPER_ARM, FOREARM, HAND);
  const legFB = limbPoints(hipF, pose.legF, THIGH, SHIN);
  const legBB = limbPoints(hipB, pose.legB, THIGH, SHIN);

  const armF = { ...armFB, j1: G(armFB.j1), j2: G(armFB.j2), tip: armFB.tip && G(armFB.tip) };
  const armBk = { ...armBB, j1: G(armBB.j1), j2: G(armBB.j2), tip: armBB.tip && G(armBB.tip) };
  const legF = { ...legFB, j1: G(legFB.j1), j2: G(legFB.j2) };
  const legBk = { ...legBB, j1: G(legBB.j1), j2: G(legBB.j2) };

  // back arm + back leg first, shaded
  limb(g, shoulderB[0], shoulderB[1], armBk.j1[0], armBk.j1[1], 6, pal.shade, edge);
  limb(g, armBk.j1[0], armBk.j1[1], armBk.j2[0], armBk.j2[1], 5, pal.shade, edge);
  if (armBk.tip) limb(g, armBk.j2[0], armBk.j2[1], armBk.tip[0], armBk.tip[1], 5, pal.shade, edge);

  limb(g, hipB[0], hipB[1], legBk.j1[0], legBk.j1[1], 7, pal.shade, edge);
  limb(g, legBk.j1[0], legBk.j1[1], legBk.j2[0], legBk.j2[1], 6, pal.shade, edge);
  // back foot
  const ba = rad(pose.legB[0] + pose.legB[1] + (pose.footB || 0));
  const bf = [legBk.j2[0] + dirX(ba + 90, FOOT * 0.55), legBk.j2[1] + dirY(ba + 90, FOOT * 0.55)];
  limb(g, legBk.j2[0], legBk.j2[1], bf[0], bf[1], 4, pal.shade, edge);

  // torso: rounded chest plate over a narrower waist
  limb(g, pelvis[0], pelvis[1], chestG[0], chestG[1], 16, body, edge);
  limb(g, pelvis[0], pelvis[1] - 1, chestG[0], chestG[1] + 4, 11, shade, edge);
  thickLine(g, pelvis[0] - 4, pelvis[1], pelvis[0] + 4, pelvis[1] + 1, 12, body, edge);
  // chest seam
  thickLine(g, chestG[0] - 3, chestG[1] + 4, chestG[0] - 3, chestG[1] + 15, 1, pal.dark);
  // neck keeps the head attached in every pose
  limb(g, chestG[0], chestG[1], headCG[0], headCG[1], 6, body, edge);

  // front leg
  limb(g, hipF[0], hipF[1], legF.j1[0], legF.j1[1], 8, body, edge);
  limb(g, legF.j1[0], legF.j1[1], legF.j2[0], legF.j2[1], 7, body, edge);
  const fa = rad(pose.legF[0] + pose.legF[1] + (pose.footF || 0));
  const ff = [legF.j2[0] + dirX(fa + 90, FOOT * 0.6), legF.j2[1] + dirY(fa + 90, FOOT * 0.6)];
  limb(g, legF.j2[0], legF.j2[1], ff[0], ff[1], 5, body, edge);

  // joints
  joint(g, pelvis[0], pelvis[1], 3, pal.joint);
  joint(g, legF.j1[0], legF.j1[1], 3, pal.joint);
  joint(g, legBk.j1[0], legBk.j1[1], 3, pal.joint);
  joint(g, legF.j2[0], legF.j2[1], 3, pal.body);
  joint(g, legBk.j2[0], legBk.j2[1], 3, pal.shade);

  // head
  head(g, headCG[0], headCG[1], headA, { ...pal, body, shade, edge });

  // front arm
  limb(g, shoulderF[0], shoulderF[1], armF.j1[0], armF.j1[1], 6, body, edge);
  limb(g, armF.j1[0], armF.j1[1], armF.j2[0], armF.j2[1], 5, body, edge);
  if (armF.tip) limb(g, armF.j2[0], armF.j2[1], armF.tip[0], armF.tip[1], 5, body, edge);
  joint(g, shoulderF[0], shoulderF[1], 4, pal.joint);
  joint(g, armF.j1[0], armF.j1[1], 3, pal.body);
  joint(g, armF.j2[0], armF.j2[1], 3, pal.body);
  joint(g, shoulderB[0], shoulderB[1], 3, pal.joint);
  joint(g, armBk.j1[0], armBk.j1[1], 3, pal.shade);
  joint(g, armBk.j2[0], armBk.j2[1], 3, pal.shade);

  g.restore();
  g.globalAlpha = 1;
}

// Render a pose into a small sprite canvas. The fighter then blits this canvas,
// which keeps the pixels crisp at any camera zoom.
export function renderDollSprite(fighter) {
  if (!fighter._spr) {
    const { canvas, g } = makeCanvas(160, 160);
    fighter._spr = { canvas, g, pivotX: 80, pivotY: 148 };
  }
  const { canvas, g, pivotX, pivotY } = fighter._spr;
  g.clearRect(0, 0, canvas.width, canvas.height);
  drawDoll(g, fighter.pose, {
    facing: fighter.facing,
    originX: pivotX,
    originY: pivotY,
    // A pack without sprites wears its own palette on the mannequin.
    palette: fighter.char ? paletteColours(fighter.char, fighter.palette | 0) : fighter.palette,
  });
  return { canvas, pivotX, pivotY };
}
