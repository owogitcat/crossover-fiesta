// Small headless game loop for pack tests and the balance sim.
// It runs the real Fighter, projectiles, familiars, combat and AI with a stub
// canvas-free game object. No DOM and no rendering.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { buildMoveset } from '../src/moves.js';
import { TUNE, STAGE_W } from '../src/config.js';
import { Fighter } from '../src/fighter.js';
import { resolveCombat, Projectile } from '../src/combat.js';
import { updateFamiliars, seedFamiliars } from '../src/familiar.js';
import { updateMirageSystem } from '../src/mirage.js';
import { updateDecoys } from '../src/decoy.js';
import { clearMirror, clearStatuses } from '../src/status.js';
import { clearStatesRound, resetStatesPractice } from '../src/charstate.js';
import { shotFor } from '../src/cinematic/shots.js';
import { updateProfileVfx } from '../src/vfx-profile.js';
import { updateEntities, clearEntities } from '../src/entities.js';
import { mulberry32 } from '../src/util.js';
import { LiveSupers } from '../src/live-super.js';
import { Decals } from '../src/decals.js';
import { updateFields, clearFields } from '../src/field.js';

if (!globalThis.window) globalThis.window = globalThis;

const noop = () => {};
const vfxStub = new Proxy(
  {},
  {
    get() {
      return noop;
    },
  }
);
const cameraStub = { shake: noop, hitZoom: noop, x: STAGE_W / 2, yOffset: 0, zoom: 1, free: false };

// Load a pack as a playable character without decoding any sprites.
export function packPath(id) {
  const touhou = path.join(process.cwd(), 'characters', 'touhou', id, 'character.json');
  return fs.existsSync(touhou) ? touhou : path.join(process.cwd(), 'characters', id, 'character.json');
}

export function loadPack(id) {
  const file = packPath(id);
  const pack = JSON.parse(fs.readFileSync(file, 'utf8'));
  return {
    ...pack,
    id: pack.id || id,
    moves: buildMoveset(pack.moves || {}),
    sprites: null,
    familiarSprites: null,
  };
}

export function makeSim(p1Char, p2Char, opts = {}) {
  const game = {
    mode: 'fight',
    matchMode: opts.matchMode || 'versus',
    practice: false,
    frame: 0,
    frozen: false,
    cinematic: null,
    projectiles: [],
    traps: [],
    decoys: [],
    entities: [],
    fields: [],
    finalBlow: null,
    combo: { hits: 0, damage: 0, side: 'p1', timer: 0, chain: 0, flowerHits: 0 },
    stats: { maxCombo: 0, damage: 0, hits: 0 },
    stage: { width: STAGE_W },
    vfx: vfxStub,
    camera: cameraStub,
    settings: { infiniteMeter: false, infiniteHealth: false, ammoPersist: !!opts.ammoPersist, vfxQuality: opts.vfxQuality || 'high' },
    ended: false,
    ko: null,
    hits: [],
    hitTotal: 0,
    timer: 99,
    timeUpPending: false,
    timeUpWait: 0,
    mode: 'fight',
    winner: null,
    doubleKO: false,
    resultReason: null,
    roundOver: false,
    liveSupers: new LiveSupers(),
    decals: new Decals(),
    scaledDamage(attacker, hit) {
      const hits = this.combo.side === attacker.side ? this.combo.chain || 0 : 0;
      // Every parkour action used in this combo adds to the scaling step.
      let pkStep = 0;
      if (attacker.parkourUsed && attacker.parkourUsed.length && hits > 0) {
        const step = attacker.char.parkour && attacker.char.parkour.comboScaleStep !== undefined ? attacker.char.parkour.comboScaleStep : 0.04;
        pkStep = attacker.parkourUsed.length * step;
      }
      let scale = Math.max(TUNE.damageScaleMin, Math.min(1, 1 - hits * TUNE.damageScaleStep - pkStep));
      if (hit.scaleFloor !== undefined) scale = Math.max(scale, hit.scaleFloor);
      let dmg = hit.dmg * scale;
      // Active character state damage bonus (identity without states).
      if (attacker.stateDamageMul) dmg *= attacker.stateDamageMul();
      if (!hit.noTierMul && attacker.tierDmgMul) dmg *= attacker.tierDmgMul();
      if (attacker.move && attacker.move.bloodCost && attacker.bloodSpent === false) dmg *= 0.7;
      // Flower combo cap: every hit past the cap costs extra flower scaling.
      if (hit.flower && this.combo.side === attacker.side) {
        const fd = (attacker.char && attacker.char.entities) || {};
        const cap = fd.flowerComboCap === undefined ? 3 : fd.flowerComboCap;
        const pen = fd.flowerComboPenalty === undefined ? 0.12 : fd.flowerComboPenalty;
        const prior = this.combo.flowerHits || 0;
        if (prior >= cap) dmg *= Math.pow(1 - pen, prior - cap + 1);
      }
      return Math.max(1, Math.round(dmg));
    },
    registerHit(attacker, defender, dmg, flower = false) {
      const chained = !!(defender && defender.comboChained);
      if (this.combo.side !== attacker.side || this.combo.timer <= 0 || !chained) {
        this.combo.side = attacker.side;
        this.combo.hits = 0;
        this.combo.damage = 0;
        this.combo.chain = 0;
        this.combo.flowerHits = 0;
      }
      this.combo.chain = (this.combo.chain || 0) + 1;
      this.combo.hits++;
      if (flower) this.combo.flowerHits = (this.combo.flowerHits || 0) + 1;
      this.combo.damage += Math.round(dmg);
      this.combo.timer = (attacker.char && attacker.char.comboWindow) || TUNE.comboDisplay || 52;
      attacker.comboHits = this.combo.hits;
      this.stats.maxCombo = Math.max(this.stats.maxCombo, this.combo.hits);
      this.stats.damage += Math.round(dmg);
      this.stats.hits++;
      this.hits.push({ side: attacker.side, move: attacker.move ? attacker.move.id : 'echo', dmg: Math.round(dmg), chain: this.combo.chain, frame: this.frame, flower: !!flower });
      this.hitTotal += Math.round(dmg);
    },
    clearEntities() {
      clearEntities(this);
    },
    clearFields() {
      clearFields(this);
    },
    scaled: noop,
    opponentOf(f) {
      return f === this.p1 ? this.p2 : this.p1;
    },
    spawnProjectile(owner, def) {
      const count = Math.max(1, def.count || 1);
      for (let i = 0; i < count; i++) {
        const d = { ...def };
        if (count > 1) {
          const k = (i / (count - 1)) * 2 - 1;
          d.spawnY = (def.spawnY || 60) + k * (def.spreadY || 0);
          d.vy = (def.vy || 0) + k * (def.spreadV || 0);
        }
        if (Array.isArray(def.colors) && def.colors.length) d.color = def.colors[i % def.colors.length];
        this.projectiles.push(new Projectile(owner, d));
      }
    },
    spawnShot(owner, def) {
      this.projectiles.push(new Projectile(owner, { ...def }));
    },
    setBanner: noop,
    superCutIn: noop,
    startCinematic(attacker, defender, level, shotId) {
      // Resolve the shot the same way the real Cinematic constructor does, so
      // tests can read which dataset a pack variant selected.
      const mv = attacker && attacker.move;
      const variant = shotId || (mv && mv.cinematicVariant) || (attacker && attacker.char && attacker.char.cinematicVariant) || null;
      const data = level === 3 ? shotFor(attacker && attacker.char && attacker.char.id, 'SP3', variant) : null;
      this.cinematic = { level, shotId, shot: data ? data.id : null, started: true };
      this.ended = false;
    },
    onKO(loser, winner) {
      if (this.mode === 'ko') {
        if (this.winner === loser) {
          this.doubleKO = true;
          this.winner = null;
          this.resultReason = 'DOUBLE KO';
          this.ko = { loser, winner: null, double: true };
          for (const f of [this.p1, this.p2]) {
            if (!f) continue;
            clearMirror(f);
            clearStatuses(f);
            clearStatesRound(f);
          }
        }
        return;
      }
      this.mode = 'ko';
      this.ended = true;
      this.ko = { loser, winner };
      this.winner = winner;
      this.resultReason = 'KO';
      if (this.p1) this.p1.inputEnabled = false;
      if (this.p2) this.p2.inputEnabled = false;
      for (const f of [this.p1, this.p2]) {
        if (!f) continue;
        clearStatuses(f);
        clearStatesRound(f);
      }
    },
    finishTimeUp() {
      this.timeUpPending = false;
      this.timer = 0;
      this.liveSupers.clear();
      this.mode = 'result';
      this.roundOver = true;
      const a = this.p1.health;
      const b = this.p2.health;
      this.winner = a === b ? null : a > b ? this.p1 : this.p2;
      this.resultReason = 'TIME';
      for (const f of [this.p1, this.p2]) {
        if (!f) continue;
        f.inputEnabled = false;
        clearMirror(f);
        clearStatuses(f);
        clearStatesRound(f);
      }
    },
    timeUp() {
      this.timer = 0;
      if (this.liveSupers.pendingRound() && !this.practice && !this.timeUpPending) {
        this.timeUpPending = true;
        this.timeUpWait = 0;
        return;
      }
      this.finishTimeUp();
    },
    startMatch: noop,
  };
  const mk = (char, side, x, facing, isPlayer) => {
    const f = new Fighter({ char, game, side, x, facing, isPlayer });
    seedFamiliars(f);
    return { f };
  };
  game.p1 = mk(p1Char, 'p1', STAGE_W / 2 - 56, 1, true).f;
  game.p2 = mk(p2Char, 'p2', STAGE_W / 2 + 56, -1, false).f;
  if (opts.seed !== undefined) {
    const rng = mulberry32(opts.seed);
    Math.random = rng;
  }
  game.act = function act(input1, input2) {
    // Small helpers for tests: press a button on one or both fighters.
    return { input1, input2 };
  };
  game.step = function step(input1, input2) {
    this.frame++;
    // A live super's opening flash freezes both fighters, the clock and the
    // timer. Only the live-super system and decals tick.
    if (this.liveSupers.anyFlash()) {
      this.frozen = true;
      this.p1.hitstop = 0;
      this.p2.hitstop = 0;
      this.liveSupers.update(this, false);
      this.decals.update();
      return this.ended;
    }
    // The round clock waits up to 120 frames for an orb in the air.
    if (this.timeUpPending) {
      this.timeUpWait++;
      if (!this.liveSupers.pendingRound() || this.timeUpWait >= 240) {
        this.finishTimeUp();
        return this.ended;
      }
    }
    if (this.matchMode !== 'practice' && this.mode === 'fight' && !this.timeUpPending) {
      this.timer -= 1 / 60;
      if (this.timer <= 0) {
        this.timeUp();
        if (this.mode !== 'fight' || this.timeUpPending) return this.ended;
      }
    }
    const fz = this.p1.hitstop > 0 || this.p2.hitstop > 0;
    this.frozen = fz;
    if (input1 && input1.beginFrame) input1.beginFrame(this);
    if (input2 && input2.beginFrame) input2.beginFrame(this);
    this.p1.autoBlock = false;
    this.p2.autoBlock = false;
    const koBeat = this.mode === 'ko';
    if (koBeat) {
      // The KO beat mirrors the real game: the winner strikes the win pose.
      this.koFrame = (this.koFrame || 0) + 1;
      if (this.koFrame === 50 && this.winner) {
        this.winner.state = 'win';
        this.winner.stateFrame = 0;
      }
    }
    const in1 = koBeat ? NULL_INPUT : input1 || NULL_INPUT;
    const in2 = koBeat ? NULL_INPUT : input2 || NULL_INPUT;
    this.p1.update(this.p2, in1, this);
    this.p2.update(this.p1, in2, this);
    // Separate grounded pushboxes unless a move passes through the foe.
    const thru = (f) => {
      const pt = f.state === 'attack' && f.move && f.move.passThrough;
      if (!pt) return false;
      if (pt === true) return true;
      return f.moveFrame >= (pt.from || 0) && f.moveFrame <= (pt.to === undefined ? 99999 : pt.to);
    };
    if (!koBeat && this.p1.grounded && this.p2.grounded && !thru(this.p1) && !thru(this.p2)) {
      const d = this.p2.x - this.p1.x;
      const min = 42;
      if (Math.abs(d) < min) {
        const dir = d >= 0 ? 1 : -1;
        const need = min - Math.abs(d);
        const c1 = this.p1.state === 'cling';
        const c2 = this.p2.state === 'cling';
        if (!(c1 && c2)) {
          if (c1) {
            this.p2.x += dir * need;
            this.p2.clampX();
          } else if (c2) {
            this.p1.x -= dir * need;
            this.p1.clampX();
          } else {
            const push = (need / 2) * dir;
            this.p1.x -= push;
            this.p2.x += push;
            this.p1.clampX();
            this.p2.clampX();
          }
        }
      }
    }
    updateFamiliars(this, this.frozen);
    updateMirageSystem(this, this.frozen);
    updateDecoys(this, this.frozen);
    updateProfileVfx(this, this.frozen);
    updateEntities(this, this.frozen);
    updateFields(this, this.frozen);
    if (!koBeat) resolveCombat(this, this.frozen);
    this.liveSupers.update(this, this.frozen);
    if (!this.frozen) this.decals.update();
    if (this.combo.timer > 0) {
      this.combo.timer--;
      if (this.combo.timer === 0) {
        this.combo.hits = 0;
        this.combo.damage = 0;
        this.combo.chain = 0;
        this.combo.flowerHits = 0;
      }
    }
    return this.ended;
  };
  return game;
}

export const NULL_INPUT = {
  frame: 0,
  heldDir: () => false,
  axis: () => ({ x: 0, y: 0 }),
  dir: () => ({}),
  pressed: () => false,
  peek: () => false,
  pressedRaw() { return false; },
  clear() {},
};

// A scripted input: a function or table decides the press/held keys each frame.
export class ScriptInput {
  constructor(fn) {
    this.fn = fn;
    this.frame = 0;
    this.held = {};
    this._new = {};
  }
  beginFrame(game) {
    this.frame++;
    this.held = {};
    this._new = {};
    const out = this.fn ? this.fn(this.frame, game, this) || {} : {};
    for (const k of out.hold || []) this.held[k] = true;
    for (const k of out.press || []) {
      this.held[k] = true;
      this._new[k] = true;
    }
  }
  heldDir(name) {
    return !!this.held[name];
  }
  dir() {
    return this.held;
  }
  axis() {
    return {
      x: (this.held.right ? 1 : 0) - (this.held.left ? 1 : 0),
      y: (this.held.up ? 1 : 0) - (this.held.down ? 1 : 0),
    };
  }
  pressed(name) {
    if (this._new[name]) {
      delete this._new[name];
      return true;
    }
    return false;
  }
  peek(name) {
    return !!this._new[name];
  }
  use(name) {
    delete this._new[name];
  }
  clear() {
    this._new = {};
  }
}

export function hashState(game, frames) {
  const r = (v) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v);
  const f = (x) => ({
    x: r(x.x),
    y: r(x.y),
    vx: r(x.vx),
    vy: r(x.vy),
    facing: x.facing,
    state: x.state,
    stateFrame: x.stateFrame,
    health: r(x.health),
    meter: r(x.meter),
    move: x.move ? x.move.id : null,
    moveFrame: x.moveFrame,
    hitstop: x.hitstop,
    stun: x.stun,
    guard: r(x.guard),
    invulnTimer: x.invulnTimer,
    jumpsLeft: x.jumpsLeft,
    airJumpUsed: x.airJumpUsed,
    airDashUsed: x.airDashUsed,
    freezeImmune: x.freezeImmune,
    comboUsed: (x.comboUsed || []).slice(),
    // A pack's companion state is hashed only when the pack has one, so the
    // frozen baseline for every other character stays identical.
    companion: x.companion
      ? [
          Math.round(x.companion.x * 1e4) / 1e4,
          Math.round(x.companion.y * 1e4) / 1e4,
          Math.round(x.companion.vx * 1e4) / 1e4,
          Math.round(x.companion.vy * 1e4) / 1e4,
          Math.round(x.companion.rot * 1e4) / 1e4,
          Math.round(x.companion.open * 1e4) / 1e4,
          x.companion.mode,
          x.companion.flipT,
          x.companion.head,
          x.companion.count,
        ]
      : undefined,
    familiars: (x.familiars || []).map((d) => ({
      x: r(d.x),
      y: r(d.y),
      hp: d.hp,
      dead: d.dead,
      mode: d.mode,
      swing: d.swing,
      cooldown: d.cooldown,
    })),
  });
  const body = {
    frame: frames,
    p1: f(game.p1),
    p2: f(game.p2),
    // The baseline shape is frozen: only the original fields are hashed, so
    // new per-pack combo counters cannot move an existing character's hash.
    combo: {
      hits: game.combo.hits,
      damage: game.combo.damage,
      side: game.combo.side,
      timer: game.combo.timer,
      chain: game.combo.chain,
    },
    shots: game.projectiles.map((p) => ({ x: r(p.x), y: r(p.y), vx: r(p.vx), vy: r(p.vy), life: p.life, dead: p.dead })),
  };
  return crypto.createHash('sha1').update(JSON.stringify(body)).digest('hex');
}

export function defaultScript(offset = 0) {
  const acts = [
    { at: 6, press: ['L'] },
    { at: 14, press: ['L'] },
    { at: 24, press: ['M'] },
    { at: 36, press: ['H'] },
    { at: 52, hold: ['down'], press: ['M'] },
    { at: 64, hold: ['down'], press: ['H'] },
    { at: 84, press: ['S'] },
    { at: 126, hold: ['right'], press: ['S'] },
    { at: 166, hold: ['left'], press: ['S'] },
    { at: 198, hold: ['down'], press: ['S'] },
    { at: 232, hold: ['right'], press: ['D'] },
    { at: 270, press: ['up'] },
    { at: 280, press: ['M'] },
    { at: 300, press: ['S'] },
    { at: 320, press: ['L'], hold: ['down'] },
    { at: 350, press: ['up'] },
    { at: 362, press: ['L'] },
    { at: 374, press: ['M'] },
    { at: 388, press: ['H'] },
    { at: 410, press: ['P', 'L'] },
    { at: 470, press: ['L'] },
    { at: 486, press: ['M'] },
    { at: 500, press: ['S'] },
  ];
  return (frame) => {
    const f = ((frame - 1 - offset) % 540) + 1;
    const out = { hold: [], press: [] };
    // A short approach before each cycle's attacks.
    if (f < 80) out.hold.push('right');
    for (const a of acts) {
      if (f === a.at) {
        for (const k of a.hold || []) out.hold.push(k);
        for (const k of a.press || []) out.press.push(k);
      }
    }
    return out;
  };
}
