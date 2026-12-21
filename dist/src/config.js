// Global tuning values. One place to change the feel of the game.

export const VIEW = { w: 480, h: 270 };

// The game draws every pixel at this size, so the picture stays sharp on a big
// screen. World units and the 960x540 layout do not change.
export const PIXEL_SCALE = 2;

// Screen row where the floor sits (inside the 480x270 buffer).
export const GROUND_LINE = 214;

export const FPS = 60;
export const GRAVITY = 0.84;
export const AIR_DRAG = 0.985;

// Stage limits in world pixels.
export const STAGE_W = 1280;
export const WALL = 46;

// Super meter: 5 chunks of 100.
export const MAX_METER = 500;
export const CHUNK = 100;

// Drive gauge: 6 green chunks of 100. Every chunk is one drive bar.
export const MAX_DRIVE = 600;
export const DRIVE_CHUNK = 100;
export const DRIVE_CHUNKS = 6;

export const HEALTH_MAX = 1000;

// Every combat-feel value lives here. Tune the game from this one object.
export const TUNE = {
  // Input: a press up to bufferFrames early still comes out. queueFrames keeps
  // a mashed press behind the one in use instead of losing it.
  bufferFrames: 8,
  queueFrames: 4,
  superWindow: 20,         // frames SUPER waits for the strength button

  // Super costs, in meter points (100 = one bar).
  superCost: { 1: 100, 2: 200, 3: 300 },

  // Drive costs, in drive points (100 = one drive bar).
  dashCancelCost: 100,     // DRIVE RUSH cancel off a connected hit
  vanishCost: 200,         // back + DRIVE warp
  burstCost: 200,          // DRIVE BURST escape
  driveImpactCost: 200,    // down + DRIVE armored impact
  pushblockCost: 200,      // DRIVE REVERSAL while blocking
  pushblockPush: 26,       // world pixels the attacker slides away

  // DRIVE feel. Every DRIVE action shows more than a normal move does: a flash,
  // a wider shake and a longer freeze. Drive Impact is the loudest of them.
  driveFeel: {
    burstFlash: 0.28,        // screen flash alpha when a burst fires (keep it soft)
    burstShake: 13,          // camera shake strength on a burst
    burstShakeFrames: 20,    // frames the burst shake lasts
    burstFreeze: 12,         // extra hit-stop frames on the burst
    vanishShake: 7,          // shake when a vanish warps
    dashShake: 4,            // shake on a DRIVE RUSH cancel
    pushblockShake: 7,       // shake on a Drive Reversal
    impactShake: 12,         // shake when Drive Impact lands
    impactShakeFrames: 20,   // frames the impact shake lasts
    impactFlash: 0.3,        // screen flash alpha on a Drive Impact hit
  },

  // Drive gauge rules. The gauge slowly refills after a short delay. Spending
  // the last point starts Burnout: no Drive actions until the gauge refills.
  driveRegenDelay: 50,     // frames after a spend before the gauge refills
  driveRegenRate: 0.3,     // drive points per frame (one bar about 5.5 seconds)
  burnoutFrames: 240,      // frames locked out of Drive actions (4 seconds)
  driveBlockstunPenalty: 8, // extra blockstun while burnt out
  driveImpactBlockDrain: 100, // drive shaved off a defender who blocks Drive Impact
  driveImpactBurnoutStun: 16, // extra blockstun on a burnt-out blocker
  chargeRate: 0.45,        // super meter per frame while DRIVE is held still

  // Cancels
  cancelWindow: 12,        // frames after contact you can cancel a normal
  cancelDelay: 3,          // frames after contact before the window opens
  cancelOnBlock: true,     // blocking also opens the cancel window
  cancelDuringHitstop: true,
  gatlingByStrength: true, // light -> medium -> heavy -> launcher
  chainLinks: true,        // per-move same-strength links
  autoCombo: true,         // mashing light runs the chain for you
  autoComboPace: 7,        // frames after contact the auto chain moves on
  autoComboSuper: true,    // one more light at the end spends a bar
  sameMoveLimit: 1,        // times one normal may repeat inside one combo
  sameSpecialLimit: 1,     // times one special may repeat inside one combo

  // Counter hits. A hit that lands during the foe's startup hurts more.
  counterDamage: 1.3,      // damage multiplier on a counter hit
  counterStun: 8,          // extra hitstun frames on a counter hit

  // Guard gauge. Blocked hits fill it, and a full gauge breaks the guard.
  guardMax: 100,           // gauge size
  guardRate: 0.45,         // gauge added per point of blocked damage
  guardBase: 5,            // gauge added by any blocked hit
  guardRegen: 0.3,         // gauge lost per frame while not blocking
  guardBreakStun: 64,      // frames of stagger after a guard break
  guardCancelCost: 100,    // meter spent on a guard cancel

  // Camera. The view zooms in whole steps, so the pixel art never resamples
  // between two scales. Larger step = calmer picture, fewer zoom levels.
  cameraZoomStep: 0.02,    // smallest zoom change the camera makes
  cameraZoomLerp: 0.07,    // how fast the zoom eases toward the next step
  cameraFollowY: 1.6,      // vertical follow: 1 = the pair's mid height
  cameraFollowYLerp: 0.12, // how fast the camera rises or settles back
  cameraMaxY: 160,         // highest the camera may rise, in world pixels

  // Feel
  hitstunBonus: 7,         // extra frames of hitstun on every hit
  // Hit-stop: frames the whole fight holds still after a hit, one entry per
  // strength. A light poke snaps; a heavy blow lands hard.
  hitstop: {
    light: 5,
    medium: 7,
    heavy: 10,
    launcher: 12,
    super: 14,
  },
  jumpCancelOnAnyHit: true,
  // Ground to air: a launcher chase takes a held UP or an UP pressed a few
  // frames early, and the chase stays open for the whole move after contact.
  launcherBuffer: 12,
  launcherAnyFrame: true,
  airJumps: 1,             // double jumps per air time
  superDashCancel: true,   // heavy / special -> homing dash
  superDashSpeed: 7.4,
  airDashAfterLauncher: true,

  // Air physics. A launched victim falls under hitGravity, not normal gravity,
  // so the arc is slow and high. Each extra air hit makes it fall faster.
  hitGravity: 0.45,
  hitGravityPerHit: 0.015,
  hitGravityMax: 1.3,
  airRecoverHeight: 34,    // above this height the victim flips out of hitstun
  airRecoverInvuln: 8,
  airHitstunBonus: 8,      // extra stun on a hit that lands in the air
  airHitstunDecay: 0.015,  // air stun shrinks slower than ground stun
  airHitLift: 1.6,         // small lift on an air hit, so the victim stays up
  airGravity: 0.5,         // attacker gravity during an air normal (float)
  airNormalLift: 0.6,      // small rise when an air normal starts
  airFloatFrames: 12,      // frames the attacker hangs after an air hit
  airJumpsAfterChase: 1,   // air jumps left after a chase jump
  launchStunBonus: 8,      // extra stun on a launcher, so the chase can reach

  // Movement
  jumpVel: 13.2,
  airJumpVel: 11.4,
  airJumpDrift: 3.2,
  arcadeContinue: 9,       // seconds on the arcade continue countdown
  chaseJumpMul: 1.12,      // chase jump rise: reaches the launch without overshooting
  chaseHomeFrames: 40,     // frames the chase jump steers toward the victim
  walkFwd: 2.5,
  walkBack: 1.95,
  dashFrames: 18,
  dashSpeed: 6.8,
  dashDecay: 0.93,
  airDashFrames: 15,
  airDashSpeed: 6.2,

  // Damage: each extra hit removes this much damage, down to the floor.
  damageScaleStep: 0.08,
  damageScaleMin: 0.35,
  comboTimer: 52,          // frames the counter stays up after a hit
  comboDisplay: 52,        // frames the combo card stays on screen
  hitstunDecay: 0.04,      // stun lost per extra hit in one combo
  minStun: 8,              // no hit may stun for less than this

  // Pushback and knockdown. Kept here so the feel is tunable in one place.
  pushSlide: 1.1,          // attacker slide forward on a hit
  blockPush: 0.45,         // pushback scale on a blocked or air hit
  knockdownPush: 0.8,      // pushback scale on a knock down hit
  knockdownStun: 38,       // frames on the floor before getting up
  launchShrink: 0.7,       // lowest launch height after many hits
  launchShrinkPerHit: 0.02,

  // Install super. A pack with an install level 2 keeps this buff after the cut.
  installFrames: 600,      // frames the install stays on (10 seconds)
  installStarGap: 9,       // frames between two homing stars
  installStarDamage: 26,   // damage of one homing star

  // Familiars. A pack that lists `familiars` in character.json gets up to
  // `max` small allies, each driven by these numbers. Pack fields override.
  familiar: {
    max: 2,
    start: 1,             // dolls on the field at the start of a round
    health: 80,           // a few clean hits destroy one
    respawn: 300,         // frames before a destroyed doll can be called again
    followDist: 52,       // how far behind the owner a doll floats
    spread: 22,           // extra distance for the second doll
    floatY: 78,           // hover height above the floor
    speed: 3.6,           // world pixels per frame
    hurtW: 26,            // doll hurtbox
    hurtH: 40,
    hitMeter: 6,          // meter the attacker earns for a hit on a doll
    killMeter: 30,        // meter the foe earns for destroying a doll
    damageScale: 0.85,    // damage a doll takes, so it lasts a beat longer
    attack: {
      startup: 10,        // wind-up before the doll's hit box opens
      active: 3,
      recovery: 14,
      dmg: 24,
      hitstun: 16,
      blockstun: 10,
      hitstop: 5,
      guard: 'mid',
      push: 0.6,
      range: 58,          // doll starts a swing inside this distance
      cooldown: 48,
      stop: 'light',
      box: { x: -12, y: -18, w: 34, h: 32 },
    },
  },

  // Training
  trainingMeter: 250,
  trainingRefill: 45,      // frames after the last damage before health refills
  dummyJumpEvery: 46,
};

// Which hit strength a move style belongs to. A move may set its own `stop`.
// The freeze frames per strength live in TUNE.hitstop.
const HITSTOP_STYLE = {
  punch: 'light',
  airPunch: 'light',
  low: 'light',
  punchHeavy: 'medium',
  kick: 'medium',
  airKick: 'medium',
  cast: 'medium',
  launcher: 'launcher',
  dp: 'heavy',
  dive: 'heavy',
  rush: 'heavy',
  burst: 'heavy',
  super1: 'super',
  super2: 'super',
  super3: 'super',
};

export function hitStopStrength(style) {
  return HITSTOP_STYLE[style] || 'light';
}

// Freeze frames for one hit. A hit carries its strength in `hit.stop`; a bare
// strength name also works. Attacker and victim pass the same hit, so both
// sides freeze for the same time.
export function hitStopFrames(hit) {
  const key = typeof hit === 'string' ? hit : hit && hit.stop;
  return TUNE.hitstop[key] || TUNE.hitstop.light;
}

export const BTN = {
  LIGHT: 'L',
  MEDIUM: 'M',
  HEAVY: 'H',
  SPECIAL: 'S',
  SUPER: 'P',
  DRIVE: 'D',
};

export const SUPER_NAMES = {
  1: 'NOVA BURST',
  2: 'CYCLONE RUSH',
  3: 'ZERO POINT FINALE',
};

export const COLORS = {
  white: '#f7f9fa',
  paper: '#eff2f4',
  line: '#c9d1d7',
  dim: '#8c959d',
  ink: '#2b3035',
  black: '#0b0d0f',
  hp: '#e5452e',
  hpBack: '#6d1a12',
  hpTrail: '#ffd25e',
  meter: '#2fd6e6',
  meterBack: '#123c40',
  meterFull: '#b8f6ff',
  burst: '#ffd25e',
};
