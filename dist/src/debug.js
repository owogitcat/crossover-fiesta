// F1 debug overlay: boxes in the world, live frame state, and the last events.
// Nothing here changes how the fight runs. It only reads state and draws.

import { GROUND_LINE, TUNE, STAGE_W, WALL } from './config.js';
import { drawText } from './font.js';
import { px } from './util.js';
import { Gallery } from './gallery.js';
import { REPLAYS, getShot } from './cinematic/shots.js';
import { hurtboxOf, waveBoxes } from './entities.js';
import { addStatus, clearStatuses, consumeStatus, statusStacks } from './status.js';
import { armStates, tryActivateState } from './charstate.js';
import { profileEvent } from './vfx-profile.js';

// FX LAB: run one entry of a pack's `vfxProfile.fxLab` list on the live match.
// Each entry is { id, kind, ... } and every pack with that list gets the lab.
// Returns the entry id. Safe headless (no DOM, stub vfx).
export function runFxLab(game, char, index) {
  const p1 = game && game.p1;
  const p2 = game && game.p2;
  if (!p1) return null;
  const prof = (char && char.vfxProfile) || (p1.char && p1.char.vfxProfile) || {};
  const list = Array.isArray(prof.fxLab) ? prof.fxLab : [];
  if (!list.length) return null;
  const i = (((index | 0) % list.length) + list.length) % list.length;
  const e = list[i] || {};
  const dir = p1.facing || 1;
  const farm = prof.farm || {};
  const gy = p1.y || 0;
  const vfx = game.vfx || {};
  const ex = p1.x + dir * (e.dx === undefined ? 0 : e.dx);
  const ey = e.y === undefined ? gy + 48 : gy + e.y;
  const move = e.move && p1.char && p1.char.moves ? p1.char.moves[e.move] : null;
  const kind = e.kind || 'profile';
  if (kind === 'profile') {
    const ev = e.event || 'hit';
    if (ev === 'slash') {
      // A swing: emit the startup attackTick (hay at the strike tip) and the slash.
      if (move) {
        profileEvent(game, p1, 'attackTick', { move, frame: move.startup });
        const d = { move, x: ex, y: gy, dir };
        if (move.box) {
          d.reach = move.box.x + move.box.w * 0.6;
          d.height = move.box.y + move.box.h * 0.5;
        }
        profileEvent(game, p1, 'slash', d);
      }
    } else {
      const data = {
        x: ex,
        y: ey,
        dir,
        move,
        frame: e.frame === undefined ? (move ? move.startup : 0) : e.frame,
        heavy: !!e.heavy,
        level: e.level,
        range: e.range,
      };
      if (ev === 'hit') {
        data.foeX = ex;
        data.moveId = e.move;
        data.heavy = true;
      } else if (ev === 'chargeTick' || ev === 'chargeRelease') {
        data.duration = (move && move.charge && move.charge.max) || 44;
        if (ev === 'chargeRelease' && e.level === undefined && move && move.charge && move.charge.levels) {
          let lv = 0;
          for (let k = 0; k < move.charge.levels.length; k++) if (move.charge.levels[k].at <= (e.frame || 0)) lv = k;
          data.level = lv;
        }
      } else if (ev === 'stomp') {
        data.range = e.range === undefined ? (move && move.events && move.events[0] && move.events[0].wave ? move.events[0].wave.range : 46) : e.range;
      }
      profileEvent(game, p1, ev, data);
    }
  } else if (kind === 'vfx') {
    if (e.call === 'juiceSplash' && vfx.juiceSplash) vfx.juiceSplash(ex, ey, dir, farm.juice);
    else if (e.call === 'hatGlint' && vfx.hatGlint) vfx.hatGlint(ex, ey, farm.glint, dir);
    else if (e.call === 'hayKick' && vfx.hayKick) vfx.hayKick(ex, ey, dir, farm.hay, 10);
    else if (e.call === 'lassoPull' && vfx.lassoPull) {
      const target = { x: p1.x + dir * (e.dx === undefined ? 90 : e.dx), y: gy, facing: -dir, char: p2 && p2.char };
      vfx.lassoPull({ x: p1.x, y: gy, facing: dir, char: p1.char }, target, e.frames === undefined ? 18 : e.frames);
    }
  } else if (kind === 'move') {
    if (move) {
      const total = (move.startup || 0) + (move.active || 0);
      for (let f = 0; f <= total; f++) profileEvent(game, p1, 'attackTick', { move, frame: f });
      // A projectile move also throws its shot, so the apple can be watched.
      if (move.projectile && game.spawnProjectile) game.spawnProjectile(p1, move.projectile);
      // A stomp move plays its shockwave effect right away.
      for (const evn of move.events || []) {
        if (evn && evn.stomp) {
          profileEvent(game, p1, 'stomp', {
            x: p1.x, y: gy, dir, move, level: 0,
            range: evn.wave ? evn.wave.range : 46,
            wave: evn.wave,
          });
        }
      }
    }
  } else if (kind === 'hud') {
    const act = e.action;
    if (act === 'basketFull') {
      if (p1.resourceMax) p1.resource = p1.resourceMax;
    } else if (act === 'basketHalf') {
      if (p1.resourceMax) p1.resource = Math.max(1, Math.round(p1.resourceMax / 3));
    } else if (act === 'basketEmpty') {
      p1.resource = 0;
      if (p1.startMove && p1.state === 'idle' && p1.grounded !== false) p1.startMove('236S_EMPTY', { ignoreStance: true });
    } else if (act === 'ropeCd') {
      if (!p1.moveCd) p1.moveCd = {};
      const wh = p1.char && p1.char.moves && p1.char.moves['214S'] && p1.char.moves['214S'].whiffHud;
      p1.moveCd['214S'] = (wh && wh.frames) || 45;
    }
    // warmRim: the rim light is always on; nothing to set.
  } else if (kind === 'sp3') {
    if (game.replayCinematic) game.replayCinematic('applejack-sp3');
    else if (game.startCinematic) game.startCinematic(p1, p2, 3);
  }
  return e.id || null;
}

const KIND_COLOR = {
  ATK: '#ffd25e',
  HIT: '#ff6b5a',
  BLOCK: '#9fb3c0',
  CANCEL: '#7fe8a0',
  BUF: '#7fe8ff',
  USE: '#8c959d',
  SYS: '#ffffff',
};

// Modules call trace.log(). The sink is set by the overlay, so the cost while
// the overlay exists is one boolean check and one array push.
export const trace = {
  sink: null,
  log(kind, text) {
    if (this.sink) this.sink(kind, text);
  },
};

const COL = {
  hurt: '#3fa9ff',
  push: '#8ee36b',
  hit: '#ff4b3a',
  idleHit: '#ffd25e',
  proj: '#ffd25e',
  p1: '#f7f9fa',
  p2: '#ffd25e',
  line: '#3a4650',
  panel: 'rgba(6,9,12,0.86)',
  dim: '#8c959d',
  text: '#f7f9fa',
  key: '#8c959d',
};

// ---- Live super lab (N). A hands-on range for any pack with a live Level 3:
// pick the foe behavior and the phase to start from, then step frame by frame.
// Nothing here is tied to one pack: it finds the pack by its `liveSuper` move.
const LAB_FOES = ['IDLE', 'BLOCK', 'RUN OUT', 'JUMP OUT', 'ATTACK CHARGE'];
const LAB_STARTS = ['FLASH', 'CHARGE', 'AIR', 'TRACK', 'LOCK', 'IMPACT'];
// Live beam lab (non-cinematic level 3): phase start picker and foe behaviors.
const BEAM_STARTS = ['FLASH', 'CHARGE', 'TELEGRAPH', 'BEAM', 'RECOVERY'];
const BEAM_FOES = ['IDLE', 'BLOCK', 'RUN OUT', 'JUMP OUT', 'ATTACK CHARGE', 'CROUCH', 'JUMP IN', 'BURST'];
const LAB_RUNS = ['STEP', 'AUTO'];
// Lab kinds. A kind is listed only when a pack in the roster has the data it
// needs: a liveSuper move, a shot-timeline cinematic, a fire profile or a
// parkour block.
const PARKOUR_P1 = ['CENTER GROUND', 'NEAR RIGHT WALL', 'HIGH AIR'];
const PARKOUR_FOE = ['CENTER GROUND', 'NEAR RIGHT WALL', 'IN THE CORNER', 'AIRBORNE'];
const PARKOUR_PHOENIX = ['OFF', 'ARMED LOW HP', 'TRIGGER'];
// Spell lab (HUD and VFX): one entry per effect the companion / resource pack
// can show, driven by data (companion + resource blocks), not by a character.
const SPELL_FX = ['MISSILE', 'CHARGED MISSILE', 'TELEPORT', 'LEVITATE', 'BARRIER', 'SP1 STAR BARRAGE', 'SP2 GRAVITY WELL', 'LOW MANA', 'DRAINED', 'COSMIC HIT FX', 'RESET'];

// The scripted foe. It answers only with the chosen behavior and always uses
// the same button a player would.
class LabFoeInput {
  constructor(game, behavior = 0, beamLab = false) {
    this.game = game;
    this.behavior = behavior;
    this.beamLab = !!beamLab;
    this.jumpAt = -1;
    this.frame = 0;
    this.held = {};
    this.buf = {};
    this.cool = 0;
    this.cycle = 0;
    this.jumpedFor = null;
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
    const at = this.buf[name];
    if (at !== undefined && at >= this.frame) {
      delete this.buf[name];
      return true;
    }
    return false;
  }

  peek(name) {
    const at = this.buf[name];
    return at !== undefined && at >= this.frame;
  }

  clear() {
    this.buf = {};
  }

  press(name) {
    this.buf[name] = this.frame + 2;
  }

  update() {
    this.frame++;
    this.held = {};
    if (this.cool > 0) this.cool--;
    const game = this.game;
    const me = game.p2;
    const foe = game.p1;
    if (!me || !foe || me.state === 'ko') return;
    const items = (game.liveSupers && game.liveSupers.items) || [];
    const ls = items.find((x) => x.owner === foe && !x.done) || null;
    const p1Left = foe.x <= me.x;
    const away = p1Left ? 'right' : 'left';
    const toward = p1Left ? 'left' : 'right';
    const dist = Math.abs(me.x - foe.x);
    const grounded = me.grounded;
    const neutral = (me.state === 'idle' || me.state === 'walk' || me.state === 'crouch') && grounded;
    const b = this.behavior;

    // ---- live beam foe behaviors (BEAM LAB), by phase name.
    if (this.beamLab) {
      const phase = ls && ls.phase;
      const live = phase === 'charge' || phase === 'telegraph' || phase === 'beam';
      if (b === 1) {
        // BLOCK: hold guard against the band.
        if (ls && live && (neutral || me.state === 'blockstun')) this.held[away] = true;
        return;
      }
      if (b === 2) {
        // RUN OUT: run away from the book across the stage.
        if (ls && live && neutral) this.held[away] = true;
        return;
      }
      if (b === 3) {
        // JUMP OUT: hop away again and again.
        if (ls && live && neutral && this.cool <= 0) {
          this.held[away] = true;
          this.press('up');
          this.cool = 26;
        }
        return;
      }
      if (b === 4) {
        // ATTACK CHARGE: walk in and hit the caster during the charge.
        if (!ls || phase !== 'charge' || !neutral) return;
        if (dist > 66) {
          this.held[toward] = true;
          return;
        }
        if (this.cool > 0) return;
        this.cool = 11;
        this.press(['L', 'M', 'H'][this.cycle % 3]);
        this.cycle++;
        return;
      }
      if (b === 5) {
        // CROUCH: stay low.
        if (neutral) this.held.down = true;
        return;
      }
      if (b === 6) {
        // JUMP IN: hop toward the caster and press a button in the air.
        if (!ls || (phase !== 'charge' && phase !== 'telegraph')) return;
        if (neutral && this.cool <= 0) {
          this.held[toward] = true;
          this.press('up');
          this.jumpAt = this.frame + 8;
          this.cool = 40;
          return;
        }
        if (!grounded && this.frame === this.jumpAt) this.press('M');
        return;
      }
      if (b === 7) {
        // BURST: press DRIVE in hitstun as soon as a tick lands.
        if ((me.state === 'hitstun' || me.state === 'launched') && this.cool <= 0) {
          this.press('D');
          this.cool = 20;
        }
        return;
      }
      return;
    }

    if (b === 1) {
      // BLOCK: hold guard while the orb is charging, in the air, tracking or
      // dropping, so the guard is still up on the landing frame.
      if (
        ls && (ls.phase === 'charge' || ls.phase === 'air' || ls.phase === 'tracking' || ls.phase === 'impact') &&
        (neutral || me.state === 'blockstun')
      ) {
        this.held[away] = true;
      }
      return;
    }

    if (b === 2 || b === 3) {
      // RUN OUT / JUMP OUT: the ring only locks near the end, so the foe runs
      // for the roomiest side and hops just before the lock ends.
      if (!ls || ls.phase !== 'tracking' || !neutral) return;
      const def = ls.def || {};
      const radius = def.radius || 130;
      const shock = def.shockRadius || radius + 50;
      const need = shock + 20;
      const tx = ls.targetX;
      const lo = WALL + 6;
      const hi = STAGE_W - WALL - 6;
      const leftOk = tx - need >= lo;
      const rightOk = tx + need <= hi;
      let side;
      if (leftOk && rightOk) side = me.x <= tx ? tx - need : tx + need;
      else if (leftOk) side = tx - need;
      else if (rightOk) side = tx + need;
      else side = me.x < tx ? lo : hi;
      const dir = side >= me.x ? 'right' : 'left';
      if (b === 2) this.held[dir] = true;
      const lockEnd = (def.trackFrames || 60) + (def.lockFrames || 30);
      if (
        ls.phaseFrame >= lockEnd - 16 && this.jumpedFor !== ls &&
        Math.abs(me.x - tx) <= radius
      ) {
        this.jumpedFor = ls;
        if (b === 3) this.held[dir] = true;
        this.press('up');
      }
      return;
    }

    if (b === 4) {
      // ATTACK CHARGE: walk in and hit the armored charge with a fresh button
      // each time, since the same move does not chain into itself.
      if (!ls || ls.phase !== 'charge' || foe.state !== 'charge' || !neutral) return;
      if (dist > 66) {
        this.held[toward] = true;
        return;
      }
      if (this.cool > 0) return;
      this.cool = 11;
      this.press(['L', 'M', 'H'][this.cycle % 3]);
      this.cycle++;
    }
  }
}

export class LiveSuperLab {
  constructor(game) {
    this.game = game;
    this.open = false;
    this.kinds = [];
    this.kind = 0;
    this.live = null;
    this.liveMoveId = null;
    this.shotPacks = [];
    this.shotPackIndex = 0;
    this.shotIndex = 0;
    this.firePack = null;
    this.parkourPack = null;
    this.beamPack = null;
    this.beamMoveId = null;
    this.trailPack = null;
    this.trailIndex = 0;
    this.spellPack = null;
    this.spellIndex = 0;
    // FX LAB: the first pack with a non-empty `vfxProfile.fxLab` list.
    this.fxPack = null;
    this.fxIndex = 0;
    this.trailAutoIdx = 0;
    this.trailTimer = 0;
    this.beamFoeBeh = 0;
    this.foeIds = [];
    this.foeIndex = 0;
    this.startIndex = 0;
    this.runIndex = 0;
    this.row = 0;
    this.advance = false;
    this.steps = 0;
    this.msg = '';
    this.burnStacks = 0;
    this.foeBlock = false;
    this.parkour = { p1: 0, p2: 0, air: 0, flow: 0, phoenix: 0 };
  }

  // Find the packs that own each lab, by data only.
  scan() {
    const packs = (this.game.roster || []).filter(Boolean);
    this.live = null;
    this.liveMoveId = null;
    for (const c of packs) {
      const moves = c.moves || {};
      const id = Object.keys(moves).find((m) => moves[m] && moves[m].liveSuper);
      if (id) {
        this.live = c;
        this.liveMoveId = id;
        break;
      }
    }
    // Shot-timeline cinematics: every move that names a `cinematicVariant`
    // dataset, in move order (SP3, then the state variant when one exists).
    this.shotPacks = [];
    for (const c of packs) {
      const moves = c.moves || {};
      const shots = [];
      const seen = new Set();
      for (const mid of Object.keys(moves)) {
        const m = moves[mid];
        const v = m && m.cinematicVariant;
        const shot = v ? getShot(v) : null;
        if (shot && !seen.has(v)) {
          seen.add(v);
          shots.push({
            id: v,
            moveId: mid,
            name: shot.name || mid,
            frames: shot.frames || 0,
            damage: shot.damage || 0,
            shotCount: (shot.shots || []).length,
            hitCount: (shot.hits || []).length,
            eventCount: (shot.events || []).length,
          });
        }
      }
      if (!shots.length && c.cinematicVariant) {
        const shot = getShot(c.cinematicVariant);
        if (shot) {
          shots.push({
            id: c.cinematicVariant,
            moveId: 'SP3',
            name: shot.name || 'SP3',
            frames: shot.frames || 0,
            damage: shot.damage || 0,
            shotCount: (shot.shots || []).length,
            hitCount: (shot.hits || []).length,
            eventCount: (shot.events || []).length,
          });
        }
      }
      if (shots.length) this.shotPacks.push({ pack: c, shots });
    }
    this.firePack = packs.find((c) => c.vfxProfile && c.vfxProfile.fire) || null;
    this.parkourPack = packs.find((c) => c.parkour && c.flow) || null;
    // A live beam (liveSuper.kind === 'beam') and a companion trail pack.
    this.beamPack = null;
    this.beamMoveId = null;
    for (const c of packs) {
      const moves = c.moves || {};
      const id = Object.keys(moves).find((m) => moves[m] && moves[m].liveSuper && moves[m].liveSuper.kind === 'beam');
      if (id) {
        this.beamPack = c;
        this.beamMoveId = id;
        break;
      }
    }
    this.trailPack = packs.find((c) => c.companion) || null;
    this.spellPack = packs.find((c) => c && c.companion && c.resource) || null;
    this.fxPack = packs.find((c) => c && c.vfxProfile && Array.isArray(c.vfxProfile.fxLab) && c.vfxProfile.fxLab.length) || null;
    this.kinds = [];
    if (this.live) this.kinds.push('LIVE SUPER');
    if (this.beamPack) this.kinds.push('BEAM LAB');
    if (this.shotPacks.length) this.kinds.push('SHOT CINEMATIC');
    if (this.firePack) this.kinds.push('FIRE LAB');
    if (this.parkourPack) this.kinds.push('PARKOUR LAB');
    if (this.trailPack) this.kinds.push('TRAIL LAB');
    if (this.spellPack) this.kinds.push('SPELL LAB');
    if (this.fxPack) this.kinds.push('FX LAB');
    if (!this.kinds.length) this.kinds.push('LIVE SUPER');
    if (this.kind >= this.kinds.length) this.kind = 0;
    // Default foe list for the live super pack. restart() recomputes it for
    // the active lab kind.
    this.foeIds = this.live ? packs.filter((c) => c && c.id !== this.live.id).map((c) => c.id) : [];
  }

  toggle(game) {
    if (game) this.game = game;
    if (this.open) {
      this.open = false;
      this.advance = false;
      return;
    }
    this.scan();
    if (!this.kinds.length) return;
    this.open = true;
    this.row = 0;
    this.runIndex = this.kindName() === 'LIVE SUPER' ? 0 : 1;
    this.restart();
  }

  kindName() {
    return this.kinds[this.kind] || 'LIVE SUPER';
  }

  currentShotPack() {
    const n = this.shotPacks.length;
    return n ? this.shotPacks[((this.shotPackIndex % n) + n) % n] : null;
  }

  currentShot() {
    const sp = this.currentShotPack();
    if (!sp) return null;
    const n = sp.shots.length;
    return sp.shots[((this.shotIndex % n) + n) % n];
  }

  packFor() {
    const kind = this.kindName();
    if (kind === 'LIVE SUPER') return this.live;
    if (kind === 'SHOT CINEMATIC') {
      const sp = this.currentShotPack();
      return sp ? sp.pack : null;
    }
    if (kind === 'FIRE LAB') return this.firePack;
    if (kind === 'PARKOUR LAB') return this.parkourPack;
    if (kind === 'BEAM LAB') return this.beamPack;
    if (kind === 'TRAIL LAB') return this.trailPack;
    if (kind === 'SPELL LAB') return this.spellPack;
    if (kind === 'FX LAB') return this.fxPack;
    return null;
  }

  // Moves that carry a companion book path (the trail lab cycles these).
  trailMoves() {
    const pack = this.trailPack;
    const moves = (pack && pack.moves) || {};
    const out = [];
    for (const id of Object.keys(moves)) {
      const m = moves[id];
      if (!m || m.disabled || m.liveSuper) continue;
      if (m.book && Array.isArray(m.book.path) && m.book.path.length) out.push({ id, move: m });
    }
    return out;
  }

  restart() {
    const game = this.game;
    if (!this.kinds.length) this.scan();
    const kind = this.kindName();
    const pack = this.packFor();
    if (!pack) return;
    const packs = (game.roster || []).filter(Boolean);
    this.foeIds = packs.filter((c) => c && c.id !== pack.id).map((c) => c.id);
    const n = this.foeIds.length || 1;
    const foeId = this.foeIds.length ? this.foeIds[((this.foeIndex % n) + n) % n] : pack.id;
    game.settings.p1Char = pack.id;
    game.settings.p2Char = foeId;
    game.startMatch({ mode: 'training' });
    const p1 = game.p1;
    const p2 = game.p2;
    // A fixed pair of spots: the foe can walk, hop, block or attack the charge.
    p1.x = STAGE_W / 2 - 170;
    p2.x = STAGE_W / 2 + 50;
    p1.facing = 1;
    p2.facing = -1;
    p1.vx = 0;
    p2.vx = 0;
    p1.y = 0;
    p2.y = 0;
    p1.meter = 500;
    p1.drive = 600;
    if (game.camera) game.camera.reset((p1.x + p2.x) / 2);
    game.dummyMode = -1;
    game.dummyInput = new LabFoeInput(game, kind === 'BEAM LAB' ? this.beamFoeBeh : this.foeIndex, kind === 'BEAM LAB');
    this.steps = 0;
    this.advance = false;
    this.msg = '';
    this.burnStacks = 0;
    this.foeBlock = false;
    this.parkour = { p1: 0, p2: 0, air: 0, flow: 0, phoenix: 0 };
    if (kind === 'LIVE SUPER') {
      p1.useSuper(3, p2, game);
      const ls = game.liveSupers.items[game.liveSupers.items.length - 1] || null;
      this.jumpTo(ls);
    } else if (kind === 'BEAM LAB') {
      p1.useSuper(3, p2, game);
      const ls = game.liveSupers.items[game.liveSupers.items.length - 1] || null;
      this.jumpToBeam(ls);
      this.msg = 'PHASE ' + BEAM_STARTS[this.startIndex % BEAM_STARTS.length] + ' / FOE ' + BEAM_FOES[this.beamFoeBeh % BEAM_FOES.length];
    } else if (kind === 'TRAIL LAB') {
      game.setTutorialDummy(0);
      p1.x = STAGE_W / 2 - 110;
      p2.x = STAGE_W / 2 + 50;
      if (p1.resourceMax) p1.resource = p1.resourceMax;
      p1.meter = 500;
      p1.drive = 600;
      this.trailTimer = 0;
      this.trailAutoIdx = 0;
      const list = this.trailMoves();
      this.msg = 'ALL MOVE TRAILS: ' + list.length + ' MOVES' + (this.trailIndex > 0 && list[this.trailIndex - 1] ? ' / ' + list[this.trailIndex - 1].id : '');
      if (this.trailIndex > 0 && list[this.trailIndex - 1]) this.playTrailMove(game, list[this.trailIndex - 1].id);
    } else if (kind === 'SPELL LAB') {
      game.setTutorialDummy(0);
      if (p1.resourceMax) p1.resource = p1.resourceMax;
      p1.meter = 500;
      p1.drive = 600;
      this.msg = 'SPELL LAB: PICK AN EFFECT, THEN PRESS LEFT/RIGHT ON TRIGGER';
    } else if (kind === 'SHOT CINEMATIC') {
      const shot = this.currentShot();
      if (shot) {
        const ok = game.replayCinematic(shot.id);
        this.msg = ok ? 'PLAYING ' + shot.id : 'REPLAY REFUSED (MODE ' + game.mode + ')';
      }
    } else if (kind === 'FIRE LAB') {
      game.setTutorialDummy(0);
      p1.meter = 500;
      this.msg = 'BURN STACKS ON THE FOE / DETONATE / SPAWN FIRE';
    } else if (kind === 'PARKOUR LAB') {
      game.setTutorialDummy(0);
      p1.meter = 500;
      this.msg = 'USE THE BUTTONS. Z STEPS ONE FRAME IN STEP MODE.';
    } else if (kind === 'FX LAB') {
      game.setTutorialDummy(0);
      if (p1.resourceMax) p1.resource = p1.resourceMax;
      p1.meter = 500;
      p1.drive = 600;
      this.fxIndex = 0;
      this.msg = 'FX LAB: PICK AN EFFECT, THEN PRESS LEFT/RIGHT ON TRIGGER';
    }
  }

  // Start a live beam at the picked phase: FLASH, CHARGE, TELEGRAPH, BEAM or
  // RECOVERY. The foe behavior comes from BEAM_FOES through LabFoeInput.
  jumpToBeam(ls) {
    if (!ls || !ls.isBeam) return;
    const at = BEAM_STARTS[this.startIndex % BEAM_STARTS.length];
    if (at === 'FLASH') return;
    ls.beginCharge();
    if (at === 'CHARGE') return;
    ls.beginTelegraph();
    if (at === 'TELEGRAPH') return;
    ls.beginBeam();
    if (at === 'BEAM') return;
    // RECOVERY: skip to the end of the beam.
    ls.phase = 'recovery';
    ls.phaseFrame = 0;
    ls.remaining = 0;
    if (ls.owner && ls.owner.companion) ls.owner.companion.override = null;
  }

  // Spell lab: run the picked HUD/VFX effect on the live match.
  spellRun(g) {
    const p1 = g.p1;
    const p2 = g.p2;
    if (!p1 || !p2) return;
    const i = ((this.spellIndex % SPELL_FX.length) + SPELL_FX.length) % SPELL_FX.length;
    const fx = SPELL_FX[i];
    const res = p1.resourceDef || {};
    const pack = this.spellPack || {};
    const reset = () => {
      p1.x = STAGE_W / 2 - 170; p1.y = 0; p1.vx = 0; p1.vy = 0; p1.facing = 1;
      p1.state = 'idle'; p1.stateFrame = 0; p1.move = null; p1.moveFrame = 0; p1.stun = 0; p1.hitstop = 0;
      p1.resource = p1.resourceMax || 100; p1.meter = 500; p1.castLock = 0; p1.drainedTimer = 0;
      p1.blinkCharges = p1.blinkMax || 0; p1.blinkCd = 0; p1.barrier = null;
      if (p1.companion) p1.companion.override = null;
      p2.x = STAGE_W / 2 + 30; p2.y = 0; p2.vx = 0; p2.vy = 0; p2.facing = -1;
      p2.state = 'idle'; p2.stateFrame = 0; p2.move = null; p2.stun = 0; p2.health = p2.maxHealth;
    };
    reset();
    if (fx === 'MISSILE') p1.startMove('236S', {});
    else if (fx === 'CHARGED MISSILE') p1.startMove('236S_CH', {});
    else if (fx === 'TELEPORT') {
      // Center stage so the backward blink has room to land.
      p1.x = STAGE_W / 2; p2.x = STAGE_W / 2 + 220;
      p1.startMove('214S', {});
    } else if (fx === 'LEVITATE') {
      p2.x = p1.x + 40; p2.y = 70; p2.vy = 0; p2.state = 'air';
      p1.startMove('623S', {});
    } else if (fx === 'BARRIER') p1.startMove('412S', {});
    else if (fx === 'SP1 STAR BARRAGE') p1.startMove('SP1', {});
    else if (fx === 'SP2 GRAVITY WELL') p1.startMove('SP2', {});
    else if (fx === 'LOW MANA') p1.resource = 10;
    else if (fx === 'DRAINED') {
      p1.resource = 0;
      p1.castLock = (res.regen && res.regen.castLockFrames) || 40;
      p1.drainedTimer = (res.drained && res.drained.frames) || 60;
      p1.drainedFlash = 1;
    } else if (fx === 'COSMIC HIT FX' && g.vfx) {
      const t = (pack.moves && pack.moves['5M'] && pack.moves['5M'].book && pack.moves['5M'].book.trail) || {};
      const cols = t.colors || (pack.palette || {});
      const core = cols.core || pack.palette && pack.palette.ghost || '#fff0fb';
      const mag = cols.magenta || pack.palette && pack.palette.accent || '#ff5fd2';
      const vio = cols.violet || pack.palette && pack.palette.body || '#7b3fe4';
      if (g.vfx.burst) { g.vfx.burst(p2.x, 54, 16, core); g.vfx.burst(p2.x, 54, 10, mag); }
      if (g.vfx.ring) { g.vfx.ring(p2.x, 54, vio, 46); g.vfx.ring(p2.x + 16, 54, core, 26); }
      if (g.vfx.hitSpark) g.vfx.hitSpark(p2.x, 54, 1, 1.2);
    }
    this.msg = 'SPELL LAB: ' + fx;
  }

  // Trail lab: start one move directly so its book path and trail play.
  playTrailMove(game, id) {
    const p1 = game.p1;
    if (!p1) return;
    p1.x = STAGE_W / 2 - 110;
    p1.vx = 0;
    p1.facing = 1;
    if (p1.resourceMax) p1.resource = p1.resourceMax;
    p1.meter = 500;
    p1.startMove(id, {});
    this.msg = 'TRAIL ' + id;
  }

  trailAuto(game) {
    const p1 = game && game.p1;
    if (!p1 || p1.state === 'ko') return;
    const list = this.trailMoves();
    if (!list.length) return;
    if (this.trailIndex > 0) return;
    if (this.trailTimer > 0) {
      this.trailTimer--;
      return;
    }
    const neutral = p1.state === 'idle' || p1.state === 'walk' || p1.state === 'crouch';
    if (!neutral) return;
    const pick = list[this.trailAutoIdx % list.length];
    this.trailAutoIdx++;
    this.playTrailMove(game, pick.id);
    this.trailTimer = (pick.move.startup || 0) + (pick.move.active || 0) + (pick.move.recovery || 0) + 34;
  }

  // Start the live-super sequence at the picked phase instead of waiting.
  jumpTo(ls) {
    const game = this.game;
    if (!ls) return;
    const at = LAB_STARTS[this.startIndex];
    if (at === 'FLASH') return;
    ls.beginCharge();
    if (at === 'CHARGE') return;
    ls.charge = at === 'AIR' ? ls.minCharge : ls.maxCharge;
    ls.release(game);
    if (at === 'AIR') return;
    ls.phase = 'tracking';
    ls.phaseFrame = at === 'LOCK' ? ls.def.trackFrames || 60 : 0;
    ls.target = game.p2;
    ls.targetX = ls.targetXNow();
    if (at === 'IMPACT') {
      ls.phase = 'impact';
      ls.phaseFrame = 0;
      ls.impactAge = 0;
      ls.locked = true;
    }
  }

  // ------------------------------------------------------------ fire lab

  fireDefs() {
    const pack = this.packFor();
    return (pack && Array.isArray(pack.statuses) && pack.statuses) || [];
  }

  fireStateDef() {
    const pack = this.packFor();
    const list = (pack && pack.states) || [];
    return list[0] || null;
  }

  stateOn() {
    const def = this.fireStateDef();
    const p1 = this.game.p1;
    return !!(def && p1 && p1.activeStates && p1.activeStates[def.id]);
  }

  burnId() {
    const defs = this.fireDefs();
    return defs.length ? defs[0].id : null;
  }

  // The stack cap shown to the user: the status base, raised to the active
  // state's absolute cap (a state may list a larger cap for a status id).
  burnCap() {
    const defs = this.fireDefs();
    if (!defs.length) return 0;
    const id = defs[0].id;
    let cap = defs[0].max || 3;
    const def = this.fireStateDef();
    const p1 = this.game.p1;
    const mods = def && p1 && p1.activeStates && p1.activeStates[def.id] ? def.mods : null;
    if (mods && mods.statusCap && typeof mods.statusCap[id] === 'number') cap = Math.max(cap, mods.statusCap[id]);
    return cap;
  }

  toggleState(g) {
    const def = this.fireStateDef();
    const p1 = g.p1;
    if (!def || !p1) return;
    const on = !this.stateOn();
    if (on) p1.activeStates[def.id] = true;
    else delete p1.activeStates[def.id];
    p1.stateUsed[def.id] = on;
    const sys = g.vfx && g.vfx.fireSys;
    if (on && sys) sys.effect('stateActivate', p1.x, 0, { gold: true, dir: p1.facing });
    this.setBurn(g, 0);
    this.msg = on ? 'PHOENIX STATE ON (CAP 4, GOLD FIRE)' : 'PHOENIX STATE OFF';
  }

  setBurn(g, d) {
    const id = this.burnId();
    const p1 = g.p1;
    const p2 = g.p2;
    if (!id || !p1 || !p2) return;
    const cap = this.burnCap();
    const n = Math.max(0, Math.min(cap, this.burnStacks + d));
    clearStatuses(p2);
    if (n > 0) addStatus(p2, [id, n], g, this.fireDefs(), p1);
    this.burnStacks = statusStacks(p2, id);
    this.msg = 'BURN ' + this.burnStacks + ' / ' + cap + ' STACKS (TICKS IN 20F)';
  }

  detonate(g) {
    const id = this.burnId();
    const p1 = g.p1;
    const p2 = g.p2;
    if (!id || !p1 || !p2) return;
    const n = consumeStatus(p2, id);
    const sys = g.vfx && g.vfx.fireSys;
    if (sys && n > 0) sys.handle(g, p1, 'detonate', { x: p2.x, y: p2.y + 46, stacks: n });
    this.burnStacks = 0;
    this.msg = n > 0 ? 'DETONATE ' + n + ' STACK(S)' : 'NO BURN TO DETONATE';
  }

  fireFx(g, which) {
    const p1 = g.p1;
    const p2 = g.p2;
    const sys = g.vfx && g.vfx.fireSys;
    if (!p1 || !p2 || !sys) return;
    const gold = this.stateOn();
    if (which === 'pillar') {
      sys.effect('pillar', p2.x, 0, { gold });
      sys.effect('groundFire', p2.x, 0, { gold });
      this.msg = '214S VFX AT THE FOE';
    } else {
      sys.effect('rise', p2.x, 30, { gold, dir: p1.facing });
      sys.effect('featherBurst', p2.x, 40, { gold, dir: p1.facing, count: 10 });
      this.msg = '623S VFX AT THE FOE';
    }
  }

  setBlock(g) {
    this.foeBlock = !this.foeBlock;
    g.setTutorialDummy(this.foeBlock ? 3 : 0);
    this.msg = this.foeBlock ? 'FOE HOLDS GUARD: BURN NEVER APPLIES ON BLOCK' : 'FOE STANDS STILL';
  }

  // --------------------------------------------------------- parkour lab

  flowOpen() {
    return !!(this.game && this.game.p1 && this.game.p1.flowTimer > 0);
  }

  parkourAir() {
    return this.game && this.game.p1 ? this.game.p1.parkourAir || 0 : 0;
  }

  airMax() {
    const pk = (this.packFor() || {}).parkour || {};
    return pk.airBudget === undefined ? 2 : pk.airBudget;
  }

  parkourSet(g, key, d) {
    const p1 = g.p1;
    const p2 = g.p2;
    const pack = this.packFor() || {};
    const pk = pack.parkour || {};
    if (!p1 || !p2) return;
    if (key === 'p1') {
      const n = PARKOUR_P1.length;
      this.parkour.p1 = (((this.parkour.p1 + d) % n) + n) % n;
      p1.y = 0;
      p1.vy = 0;
      p1.vx = 0;
      p1.move = null;
      p1.parkourWall = null;
      p1.parkourLock = false;
      p1.state = 'idle';
      if (this.parkour.p1 === 0) {
        p1.x = STAGE_W / 2 - 170;
        p1.facing = 1;
      } else if (this.parkour.p1 === 1) {
        p1.x = STAGE_W - WALL - 30;
        p1.facing = -1;
      } else {
        p1.x = STAGE_W / 2 - 60;
        p1.y = 150;
        p1.state = 'air';
      }
      if (g.camera) g.camera.reset((p1.x + p2.x) / 2);
      this.msg = 'P1 AT ' + PARKOUR_P1[this.parkour.p1];
    } else if (key === 'p2') {
      const n = PARKOUR_FOE.length;
      this.parkour.p2 = (((this.parkour.p2 + d) % n) + n) % n;
      p2.y = 0;
      p2.vy = 0;
      p2.vx = 0;
      p2.move = null;
      p2.state = 'idle';
      if (this.parkour.p2 === 0) {
        p2.x = STAGE_W / 2 + 50;
        p1.x = STAGE_W / 2 - 170;
        p1.facing = 1;
        p2.facing = -1;
      } else if (this.parkour.p2 === 1) {
        p2.x = STAGE_W - WALL - 40;
        p1.x = STAGE_W - WALL - 190;
        p1.facing = 1;
        p2.facing = -1;
      } else if (this.parkour.p2 === 2) {
        p2.x = STAGE_W - WALL - 34;
        p1.x = STAGE_W - WALL - 110;
        p1.facing = 1;
        p2.facing = -1;
      } else {
        p1.x = STAGE_W / 2 - 90;
        p1.facing = 1;
        p2.x = STAGE_W / 2 + 40;
        p2.facing = -1;
        p2.y = 90;
        p2.state = 'air';
      }
      if (g.camera) g.camera.reset((p1.x + p2.x) / 2);
      this.msg = 'FOE AT ' + PARKOUR_FOE[this.parkour.p2];
    } else if (key === 'air') {
      const max = this.airMax();
      p1.parkourAir = ((this.parkourAir() + d + max + 1) % (max + 1) + (max + 1)) % (max + 1);
      this.msg = 'AIR PARKOUR USED ' + p1.parkourAir + ' / ' + max;
    } else if (key === 'flow') {
      const follow = Object.keys((pack.flow && pack.flow.follow) || {});
      if (this.flowOpen()) {
        p1.flowTimer = 0;
        p1.flowFrom = null;
        this.msg = 'FLOW WINDOW CLOSED';
      } else if (follow.length) {
        p1.flowFrom = follow[0];
        p1.flowTimer = (pack.flow && pack.flow.window) || 12;
        this.msg = 'FLOW OPEN FROM ' + follow[0];
      }
    } else if (key === 'phoenix') {
      const def = (pack.states && pack.states[0]) || null;
      const n = PARKOUR_PHOENIX.length;
      if (!def) return;
      this.parkour.phoenix = (((this.parkour.phoenix + d) % n) + n) % n;
      if (this.parkour.phoenix === 0) {
        delete p1.activeStates[def.id];
        p1.stateUsed[def.id] = false;
        p1.stateArmed[def.id] = false;
        p1.statePending = null;
        p1.health = p1.maxHealth;
        this.msg = 'PHOENIX OFF';
      } else {
        delete p1.activeStates[def.id];
        p1.stateUsed[def.id] = false;
        p1.stateArmed[def.id] = false;
        const pct = def.trigger && def.trigger.healthPct !== undefined ? def.trigger.healthPct : 0.3;
        p1.health = Math.max(1, Math.round(p1.maxHealth * Math.max(0.05, pct - 0.05)));
        armStates(p1);
        this.msg = 'PHOENIX ARMED AT ' + Math.round((p1.health / p1.maxHealth) * 100) + '% HP';
        if (this.parkour.phoenix === 2) {
          const ok = tryActivateState(p1, p2, g, 'hitstunEnd');
          this.msg = ok ? 'PHOENIX TRIGGERED' : 'PHOENIX NOT TRIGGERED';
        }
      }
    }
  }

  // ------------------------------------------------------------- rows

  rows(game) {
    const out = [];
    const kind = this.kindName();
    const pack = this.packFor();
    const foeN = this.foeIds.length;
    const foeRow = {
      label: 'FOE',
      value: foeN ? this.foeIds[((this.foeIndex % foeN) + foeN) % foeN] : '-',
      change: (d) => {
        if (!foeN) return;
        this.foeIndex = (((this.foeIndex + d) % foeN) + foeN) % foeN;
        this.restart();
      },
    };
    out.push({
      label: 'KIND',
      value: kind,
      change: (d) => {
        const n = this.kinds.length;
        this.kind = (((this.kind + d) % n) + n) % n;
        this.row = 0;
        this.runIndex = this.kindName() === 'LIVE SUPER' ? 0 : 1;
        this.restart();
      },
    });
    out.push({ label: 'PACK', value: pack ? pack.name || pack.id : '-' });
    if (kind === 'LIVE SUPER') {
      out.push({ label: 'MOVE', value: this.liveMoveId || '-' });
      out.push(foeRow);
      out.push({
        label: 'START AT',
        value: LAB_STARTS[this.startIndex],
        change: (d) => {
          const n = LAB_STARTS.length;
          this.startIndex = (((this.startIndex + d) % n) + n) % n;
          this.restart();
        },
      });
    } else if (kind === 'BEAM LAB') {
      out.push({ label: 'MOVE', value: this.beamMoveId || '-' });
      out.push(foeRow);
      out.push({
        label: 'FOE BEHAVIOR',
        value: BEAM_FOES[((this.beamFoeBeh % BEAM_FOES.length) + BEAM_FOES.length) % BEAM_FOES.length],
        change: (d) => {
          const n = BEAM_FOES.length;
          this.beamFoeBeh = (((this.beamFoeBeh + d) % n) + n) % n;
          this.restart();
        },
      });
      out.push({
        label: 'START AT',
        value: BEAM_STARTS[this.startIndex % BEAM_STARTS.length],
        change: (d) => {
          const n = BEAM_STARTS.length;
          this.startIndex = (((this.startIndex + d) % n) + n) % n;
          this.restart();
        },
      });
    } else if (kind === 'TRAIL LAB') {
      const list = this.trailMoves();
      const pick = this.trailIndex > 0 ? list[this.trailIndex - 1] : null;
      out.push({
        label: 'MOVE',
        value: pick ? pick.id + '  ' + (pick.move.name || '') : 'ALL MOVES (AUTO)',
        change: (d) => {
          const n = list.length + 1;
          this.trailIndex = (((this.trailIndex + d) % n) + n) % n;
          this.restart();
        },
      });
      out.push(foeRow);
    } else if (kind === 'SPELL LAB') {
      const i = ((this.spellIndex % SPELL_FX.length) + SPELL_FX.length) % SPELL_FX.length;
      out.push({
        label: 'EFFECT',
        value: SPELL_FX[i],
        change: (d) => {
          const n = SPELL_FX.length;
          this.spellIndex = (((this.spellIndex + d) % n) + n) % n;
        },
      });
      out.push({ label: 'TRIGGER', value: 'PRESS LEFT/RIGHT', change: (d, g) => this.spellRun(g) });
      out.push(foeRow);
    } else if (kind === 'SHOT CINEMATIC') {
      const shot = this.currentShot();
      out.push({
        label: 'SHOT',
        value: shot ? shot.id + '  ' + shot.name : '-',
        change: (d) => {
          const sp = this.currentShotPack();
          const n = sp ? sp.shots.length : 1;
          this.shotIndex = (((this.shotIndex + d) % n) + n) % n;
          this.restart();
        },
      });
      out.push({
        label: 'SHOT PACK',
        value: this.shotPacks.length ? this.currentShotPack().pack.name || this.currentShotPack().pack.id : '-',
        change: (d) => {
          const n = this.shotPacks.length;
          if (!n) return;
          this.shotPackIndex = (((this.shotPackIndex + d) % n) + n) % n;
          this.shotIndex = 0;
          this.restart();
        },
      });
      out.push(foeRow);
      out.push({ label: 'REPLAY', value: 'ENTER', change: () => this.restart() });
    } else if (kind === 'FIRE LAB') {
      const st = this.fireStateDef();
      out.push(foeRow);
      out.push({
        label: 'STATE ' + (st ? st.id.toUpperCase() : ''),
        value: this.stateOn() ? 'ACTIVE (GOLD)' : 'OFF',
        change: (d, g) => this.toggleState(g),
      });
      out.push({
        label: 'BURN STACKS',
        value: this.burnStacks + ' / ' + this.burnCap(),
        change: (d, g) => this.setBurn(g, d),
      });
      out.push({
        label: 'DETONATE',
        value: this.burnStacks > 0 ? 'TAKE ' + this.burnStacks + ' STACKS' : 'NO BURN',
        change: (d, g) => this.detonate(g),
      });
      out.push({ label: '214S VFX', value: 'SPAWN', change: (d, g) => this.fireFx(g, 'pillar') });
      out.push({ label: '623S VFX', value: 'SPAWN', change: (d, g) => this.fireFx(g, 'rise') });
      out.push({
        label: 'FOE BLOCK',
        value: this.foeBlock ? 'HOLDS GUARD' : 'OFF',
        change: (d, g) => this.setBlock(g),
      });
    } else if (kind === 'FX LAB') {
      const list = (pack && pack.vfxProfile && pack.vfxProfile.fxLab) || [];
      const n = list.length || 1;
      const i = ((this.fxIndex % n) + n) % n;
      out.push({
        label: 'EFFECT',
        value: list.length ? list[i].id : '-',
        change: (d) => {
          if (!list.length) return;
          this.fxIndex = (((this.fxIndex + d) % list.length) + list.length) % list.length;
        },
      });
      out.push({
        label: 'TRIGGER',
        value: 'PRESS LEFT/RIGHT',
        change: (d, g) => {
          const id = runFxLab(g, pack, i);
          this.msg = 'FX LAB: ' + (id || 'NOTHING');
        },
      });
      out.push(foeRow);
      out.push({
        label: 'HUD RESET',
        value: 'REFILL BASKET',
        change: (d, g) => {
          const p1 = g && g.p1;
          if (p1) {
            if (p1.resourceMax) p1.resource = p1.resourceMax;
            if (p1.moveCd) p1.moveCd = {};
            this.msg = 'FX LAB: RESET';
          }
        },
      });
    } else if (kind === 'PARKOUR LAB') {
      out.push(foeRow);
      out.push({
        label: 'P1 SPOT',
        value: PARKOUR_P1[this.parkour.p1],
        change: (d, g) => this.parkourSet(g, 'p1', d),
      });
      out.push({
        label: 'FOE SPOT',
        value: PARKOUR_FOE[this.parkour.p2],
        change: (d, g) => this.parkourSet(g, 'p2', d),
      });
      out.push({
        label: 'AIR BUDGET USED',
        value: this.parkourAir() + ' / ' + this.airMax(),
        change: (d, g) => this.parkourSet(g, 'air', d),
      });
      out.push({
        label: 'FLOW WINDOW',
        value: this.flowOpen() ? 'OPEN ' + (game.p1.flowTimer | 0) + 'F' : 'CLOSED',
        change: (d, g) => this.parkourSet(g, 'flow', d),
      });
      out.push({
        label: 'PHOENIX STATE',
        value: PARKOUR_PHOENIX[this.parkour.phoenix],
        change: (d, g) => this.parkourSet(g, 'phoenix', d),
      });
    }
    out.push({
      label: 'RUN',
      value: LAB_RUNS[this.runIndex],
      change: (d) => {
        this.runIndex = (this.runIndex + d + LAB_RUNS.length) % LAB_RUNS.length;
        this.advance = false;
      },
    });
    return out;
  }

  update(game) {
    const inp = game.input;
    const rows = this.rows(game);
    if (this.row >= rows.length) this.row = rows.length - 1;
    if (inp.pressed('down')) this.row = (this.row + 1) % rows.length;
    if (inp.pressed('up')) this.row = (this.row + rows.length - 1) % rows.length;
    const d = inp.pressed('right') ? 1 : inp.pressed('left') ? -1 : 0;
    if (d) {
      const r = rows[this.row];
      if (r && r.change) r.change(d, game);
    }
    if (inp.pressed('start')) this.restart();
    if (this.kindName() === 'TRAIL LAB' && LAB_RUNS[this.runIndex] === 'AUTO') this.trailAuto(game);
  }

  // In STEP mode the fight holds still until Z asks for one frame.
  holds() {
    if (!this.open || LAB_RUNS[this.runIndex] !== 'STEP') return false;
    if (this.advance) {
      this.advance = false;
      this.steps++;
      return false;
    }
    return true;
  }

  stepOnce() {
    if (!this.open) return;
    if (LAB_RUNS[this.runIndex] !== 'STEP') this.runIndex = 0;
    this.advance = true;
  }

  tips(kind) {
    if (kind === 'SHOT CINEMATIC') {
      return [
        'SHOT  picks the level 3 dataset (SP3, then its state variant).',
        'ENTER replays the shot from the start. V in the debug view cycles REPLAYS.',
        'The shot runs to its own timeline; the opening strike is scripted.',
        'Swap list left/right on SHOT or SHOT PACK to load another one.',
      ];
    }
    if (kind === 'FIRE LAB') {
      return [
        'BURN STACKS adds or removes stacks on the foe (ticks every 20 frames).',
        'STATE turns the pack state on, so the burn cap rises and fire turns gold.',
        'DETONATE takes every stack off the foe and plays the burst.',
        '214S / 623S VFX spawn the eruption and rising kick fire at the foe.',
        'FOE BLOCK swaps the foe to the guard dummy.',
      ];
    }
    if (kind === 'BEAM LAB') {
      return [
        'START AT jumps to FLASH, CHARGE, TELEGRAPH, BEAM or RECOVERY.',
        'FOE BEHAVIOR: IDLE, BLOCK, RUN OUT, JUMP OUT, ATTACK CHARGE, CROUCH, JUMP IN or BURST.',
        'FOE picks the opponent pack. MOVE is the live beam super (data: liveSuper.kind beam).',
        'STEP: Z advances one frame (including flash and hit-stop). AUTO: real time.',
        'The shell absorbs the first hit and delays the next tick 12 frames; a throw or multi-hit breaks it.',
      ];
    }
    if (kind === 'SPELL LAB') {
      return [
        'EFFECT picks a HUD/VFX effect; TRIGGER (left/right) plays it on the live match.',
        'Covers mana bar + markers, LOW MANA, DRAINED flash, teleport pips, charge ring, barrier icon and shield, all spells and the cosmic hit burst/ring.',
        'EFFECT is driven by the pack data (companion + resource blocks), so any pack with those blocks gets the lab.',
        'STEP: Z advances one frame. AUTO: real time.',
      ];
    }
    if (kind === 'FX LAB') {
      return [
        'EFFECT picks a pack effect from vfxProfile.fxLab; TRIGGER (left/right) plays it.',
        'Covers hay, juice, glint, apple bounce, rope, stomp, charge, fire, basket and rope cooldown.',
        'The list is data in the pack, so any pack with a vfxProfile.fxLab array gets this lab.',
        'HUD RESET refills the basket and clears the rope cooldown.',
        'STEP: Z advances one frame. AUTO: real time.',
      ];
    }
    if (kind === 'TRAIL LAB') {
      return [
        'MOVE: ALL MOVES (AUTO) cycles every move with a book path, or pick one move.',
        'Shows the book spring, the 2-frame snap, the move path, the ribbon trail and the sparkles.',
        'VFX QUALITY in Options sets High (nebula, sparkles, constellations), Medium or Low.',
        'The state hash includes the book position, so the same input always gives the same trail.',
        'STEP: Z advances one frame. AUTO: real time.',
      ];
    }
    if (kind === 'PARKOUR LAB') {
      return [
        'P1 SPOT puts her on the ground, at the right wall or high in the air.',
        'FOE SPOT sets the vault target: ground, wall, corner or airborne.',
        'AIR BUDGET USED sets how many air parkour actions are already spent.',
        'FLOW WINDOW sets the timer open last (the first follow list).',
        'PHOENIX STATE arms the pack state at low health, or fires the trigger.',
      ];
    }
    return [
      'IDLE  stands still. BLOCK  holds guard against the blast.',
      'RUN OUT  runs for the roomiest side during the ring.',
      'JUMP OUT  hops just before the ring locks.',
      'ATTACK CHARGE  walks in and hits the charge until it breaks.',
      'A charge takes two armored hits; the third single hit breaks it.',
      'A throw breaks the charge at once. The ring locks at 60 frames.',
      'The blast hits only below y 100. Foes in the air fly over it.',
      'STEP: Z advances one frame. AUTO: the fight runs normally.',
    ];
  }

  draw(g, game) {
    const W = 960;
    const H = 540;
    const kind = this.kindName();
    const full = kind === 'LIVE SUPER' || kind === 'SHOT CINEMATIC' || kind === 'BEAM LAB' || kind === 'TRAIL LAB';
    g.save();
    if (full) {
      g.fillStyle = 'rgba(3,5,8,0.95)';
      g.fillRect(0, 0, W, H);
    }
    drawText(g, 'DEBUG LAB   ' + kind, 22, 14, { scale: 2, color: '#f7f9fa', shadow: '#000000' });
    drawText(g, 'UP/DOWN ROW   LEFT/RIGHT CHANGE   ENTER RESTART   Z STEP   N CLOSE', 22, 38, {
      scale: 1,
      color: '#8c959d',
    });
    const y = 62;
    const h = full ? 446 : 452;
    const x = 24;
    const w = 430;
    g.fillStyle = full ? 'rgba(8,12,18,0.92)' : 'rgba(6,9,12,0.88)';
    g.fillRect(x, y, w, h);
    g.strokeStyle = '#2a3640';
    g.lineWidth = 1;
    g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

    const rows = this.rows(game);
    let ry = y + 12;
    for (let i = 0; i < rows.length; i++) {
      const on = i === this.row;
      if (on) {
        g.fillStyle = 'rgba(127,232,255,0.16)';
        g.fillRect(x + 6, ry - 3, w - 12, 20);
      }
      drawText(g, rows[i].label, x + 14, ry, { scale: 1, color: on ? '#ffffff' : '#8c959d' });
      drawText(g, String(rows[i].value), x + 150, ry, { scale: 1, color: on ? '#7fe8ff' : '#c2cbd2' });
      ry += 22;
    }
    ry += 8;
    if (this.msg) {
      drawText(g, this.msg, x + 14, ry, { scale: 1, color: '#ffd25e' });
      ry += 20;
    }
    for (const tip of this.tips(kind)) {
      drawText(g, tip, x + 14, ry, { scale: 1, color: '#aab4bc' });
      ry += 17;
    }
    if (!full) {
      const p1 = game.p1;
      const p2 = game.p2;
      const line = (t) => {
        drawText(g, t, x + 14, ry, { scale: 1, color: '#c2cbd2' });
        ry += 17;
      };
      ry += 6;
      if (p1) {
        line(
          'P1 ' + p1.state + '  x ' + Math.round(p1.x) + '  y ' + Math.round(p1.y) +
            '  air ' + (p1.parkourAir || 0) + '/' + this.airMax() +
            '  flow ' + (p1.flowTimer || 0) + '  cd ' + (p1.parkourCd || 0)
        );
      }
      if (p2) {
        const id = this.burnId();
        const st = id ? statusStacks(p2, id) : 0;
        line('P2 ' + p2.state + '  x ' + Math.round(p2.x) + '  hp ' + Math.round(p2.health) + '  burn ' + st);
      }
      line('STEP CLOCK ' + this.steps + '   RUN ' + LAB_RUNS[this.runIndex]);
    }

    if (full) {
      const ls = ((game.liveSupers && game.liveSupers.items) || []).find((o) => !o.done) || null;
      const rx = 470;
      const rw = 466;
      const ry0 = 62;
      g.fillStyle = 'rgba(8,12,18,0.92)';
      g.fillRect(rx, ry0, rw, h);
      g.strokeStyle = '#2a3640';
      g.strokeRect(rx + 0.5, ry0 + 0.5, rw - 1, h - 1);
      drawText(g, kind === 'LIVE SUPER' ? 'LIVE STATE' : kind === 'BEAM LAB' ? 'BEAM STATE' : kind === 'TRAIL LAB' ? 'TRAIL STATE' : 'SHOT STATE', rx + 14, ry0 + 12, { scale: 2, color: '#ffd25e' });
      let ty = ry0 + 44;
      const line = (k, v, col) => {
        drawText(g, k, rx + 14, ty, { scale: 1, color: '#8c959d' });
        drawText(g, String(v), rx + 156, ty, { scale: 1, color: col || '#f7f9fa' });
        ty += 21;
      };
      if (kind === 'LIVE SUPER') {
        if (!ls) {
          line('PHASE', 'no live super (press ENTER)', '#8c959d');
        } else {
          const def = ls.def || {};
          const trackEnd = (def.trackFrames || 60) + (def.lockFrames || 30);
          const chargeReady = ls.charge >= ls.minCharge;
          line('PHASE', ls.phase.toUpperCase(), '#ffd25e');
          line('PHASE FRAME', ls.phaseFrame);
          line(
            'CHARGE',
            `${Math.round(ls.charge)} / ${ls.maxCharge}${chargeReady ? '  RELEASABLE' : '  MIN ' + ls.minCharge}`,
            chargeReady ? '#9fe8ff' : '#f7f9fa'
          );
          line('POWER', ls.phase === 'charge' || ls.phase === 'flash' ? 'charging' : `release ${ls.releaseCharge}`);
          line(
            'ARMOR',
            `${ls.armorLeft} LEFT / ${ls.chargeAbsorbed} ABSORBED`,
            ls.armorLeft > 0 ? '#c9a6ff' : '#ff7a3c'
          );
          line('TARGET X', Math.round(ls.targetX), ls.locked ? '#ff6b5a' : '#ffd25e');
          line(
            'RING',
            ls.phase === 'tracking'
              ? ls.locked
                ? `LOCKED ${Math.max(0, trackEnd - ls.phaseFrame)}F LEFT`
                : 'TRACKING'
              : '-'
          );
          let res = '-';
          if (ls.result) {
            const r = ls.result;
            res = (r.blocked ? 'BLOCKED' : r.hit ? (r.shock ? 'SHOCKWAVE' : 'CLEAN HIT') : 'MISS') + `  ${r.base || 0} BASE`;
          }
          line('RESULT', res, ls.result && ls.result.hit ? (ls.result.blocked ? '#9fe8ff' : '#ff7a3c') : '#c2cbd2');
          line('WAIT', ls.waiting || ls.waitReason ? `${ls.waitReason || 'wait'} ${ls.waiting || 0}F` : '-');
        }
      } else if (kind === 'BEAM LAB') {
        if (!ls || !ls.isBeam) {
          line('PHASE', 'no live beam (press ENTER)', '#8c959d');
        } else {
          line('PHASE', ls.phase.toUpperCase(), '#ffd25e');
          line('PHASE FRAME', ls.phaseFrame);
          line('REMAINING', ls.remaining + ' / ' + ls.def.beamFrames);
          line('AIM CENTER', ls.aimCenter.toFixed(1) + '  (45-85)');
          line('THICKNESS', ls.thicknessAt(ls.phaseFrame).toFixed(1));
          line('SHELL', ls.shellHits + ' HIT LEFT / NEXT TICK DELAY ' + ls.delayNextTick);
          line('TICKS', `${ls.tickIndex} / ${ls.def.damage.ticks}  LANDED ${ls.ticksLanded}  BLOCKED ${ls.ticksBlocked}  MISSED ${ls.ticksMissed}`, '#9fe8ff');
          line('DAMAGE', `${ls.damageDealt}  (last tick ${ls.tickDamages.length ? ls.tickDamages[ls.tickDamages.length - 1] : 0})`, '#ff7a3c');
        }
      } else if (kind === 'TRAIL LAB') {
        const list = this.trailMoves();
        const pick = this.trailIndex > 0 ? list[this.trailIndex - 1] : null;
        line('MOVE', pick ? pick.id : 'ALL MOVES', '#ffd25e');
        line('MODE', LAB_RUNS[this.runIndex]);
        const b = game.p1 && game.p1.companion;
        if (b) {
          line('BOOK LOCAL', `${b.dx.toFixed(1)}, ${b.dy.toFixed(1)}  OPEN ${b.open.toFixed(2)}`);
          line('BOOK MODE', b.mode + (b.moveId ? ' ' + b.moveId : ''));
          line('TRAIL', `${b.count} / ${b.trailLen} samples`);
        }
      } else if (kind === 'SPELL LAB') {
        const p1 = game.p1 || {};
        const i = ((this.spellIndex % SPELL_FX.length) + SPELL_FX.length) % SPELL_FX.length;
        line('EFFECT', SPELL_FX[i], '#ffd25e');
        line('MANA', `${p1.resource === undefined ? '-' : p1.resource.toFixed(1)} / ${p1.resourceMax || '-'}  DRAINED ${p1.drainedTimer || 0}F`);
        line('PIPS', `${p1.blinkCharges === undefined ? '-' : p1.blinkCharges} / ${p1.blinkMax || 0}  COOLDOWN ${p1.blinkCd || 0}F`);
        line('SHELL', p1.barrier ? `${p1.barrier.framesLeft}F LEFT` : (p1.liveSuperCharge ? 'BEAM SHELL' : 'none'));
        line('MODE', LAB_RUNS[this.runIndex]);
      } else {
        const shot = this.currentShot();
        if (!shot) {
          line('SHOT', 'no shot dataset', '#8c959d');
        } else {
          line('SHOT ID', shot.id, '#ffd25e');
          line('NAME', shot.name);
          line('MOVE', shot.moveId);
          line('FRAMES', shot.frames);
          line('DAMAGE', shot.damage);
          line('SHOTS', shot.shotCount);
          line('HITS', shot.hitCount);
          line('EVENTS', shot.eventCount);
          const cin = game.cinematic;
          line('PLAYING', cin ? 'YES' : 'no (ENTER replays)', cin ? '#7fe8a0' : '#8c959d');
          if (cin) {
            const f = cin.frame === undefined ? cin.t : cin.frame;
            line('CINEMATIC FRAME', f === undefined ? '-' : f + ' / ' + shot.frames, '#ffd25e');
          }
          line('MATCH MODE', game.mode);
        }
      }
      line('STEP CLOCK', this.steps);
      line('P1', `x ${Math.round(game.p1.x)}  hp ${game.p1.health}  ${game.p1.state}`);
      line('P2', `x ${Math.round(game.p2.x)}  hp ${game.p2.health}  ${game.p2.state}`);
      drawText(g, 'Z = ONE FRAME', rx + 14, ry0 + h - 26, { scale: 2, color: '#7fe8ff' });
    }
    g.restore();
  }
}

export class DebugView {
  constructor(game) {
    this.game = game;
    this.visible = false;
    // The small timing readout, toggled with P.
    this.perfVisible = false;
    this.events = [];
    // The backdrop and effect gallery (G). It draws over the debug panels.
    this.gallery = new Gallery();
    // The live-super lab (N): scripted foe, phase picker and frame stepping.
    this.lab = new LiveSuperLab(game);
    // Shot-timeline cinematics that can be replayed from here (V).
    this.replays = REPLAYS;
    this.replayIndex = 0;
    // Debug view (Y): draw the light buffer alone instead of the lit world.
    this.lightView = false;
    trace.sink = (kind, text) => this.note(kind, text);
  }

  toggle() {
    this.visible = !this.visible;
    // A fresh log on open keeps the frames readable.
    this.events.length = 0;
    trace.log('SYS', this.visible ? 'DEBUG ON (F1)' : 'DEBUG OFF');
  }

  toggleGallery() {
    if (this.lab && this.lab.open) this.lab.open = false;
    this.gallery.toggle();
    if (this.gallery.open) this.visible = true;
  }

  toggleLab(game) {
    if (this.gallery.open) this.gallery.toggle();
    this.lab.toggle(game);
    if (this.lab.open) this.visible = true;
  }

  // Gallery and lab keys are read before the fighters see them.
  update(game) {
    if (this.gallery.open) this.gallery.update(game);
    else if (this.lab && this.lab.open) this.lab.update(game);
  }

  // Play the listed shot-timeline cinematic. It costs no meter. Each press
  // plays the one on screen, then moves to the next for the following press.
  replay(game) {
    if (!this.replays.length) return;
    const r = this.replays[this.replayIndex];
    if (!r) return;
    if (game.replayCinematic(r.id)) {
      trace.log('SYS', 'REPLAY ' + r.label);
      this.replayIndex = (this.replayIndex + 1) % this.replays.length;
    }
  }

  note(kind, text) {
    const frame = this.game ? this.game.frame : 0;
    this.events.unshift({ frame, kind, text: String(text) });
    if (this.events.length > 10) this.events.length = 10;
  }

  // ---------------------------------------------------------------- world boxes

  box(g, b, color, fill) {
    const y = GROUND_LINE - b.y - b.h;
    if (fill) {
      g.globalAlpha = fill;
      px(g, b.x, y, b.w, b.h, color);
      g.globalAlpha = 1;
    }
    px(g, b.x, y, b.w, 1, color);
    px(g, b.x, y + b.h - 1, b.w, 1, color);
    px(g, b.x, y, 1, b.h, color);
    px(g, b.x + b.w - 1, y, 1, b.h, color);
  }

  // Called inside the world transform, so 480x270 coordinates apply.
  drawBoxes(g, game) {
    g.save();
    g.globalAlpha = 1;
    for (const f of [game.p1, game.p2]) {
      if (!f) continue;
      const hurt = f.hurtbox();
      this.box(g, hurt, COL.hurt, 0.16);
      this.box(g, f.pushbox(), COL.push, 0);
      if (f.state === 'attack' && f.move && f.move.hits) {
        for (const h of f.move.hits) {
          // Red is live this frame, amber is the same box outside its window.
          // A proxy hit is drawn where it really is (ground, blossom or plant).
          const live = f.moveFrame >= h.start && f.moveFrame < h.end && !f.hitIds.has(h.id);
          const wb = h.origin ? f.proxyBox(h) : h.box;
          this.box(g, f.boxToWorld(wb), live ? COL.hit : COL.idleHit, live ? 0.4 : 0);
        }
      }
      drawText(g, f.side.toUpperCase(), f.x - 6, GROUND_LINE - f.y - hurt.h - 10, {
        scale: 1,
        color: f === game.p1 ? COL.p1 : COL.p2,
      });
    }
    for (const p of game.projectiles) {
      const b = p.box();
      this.box(g, { x: b.x, y: b.y, w: b.w, h: b.h }, COL.proj, 0.2);
    }
    // Stage entities: their true hurtboxes (a seed shows none) and the live
    // strike box while a flower attack is active.
    for (const e of game.entities || []) {
      if (e.dead) continue;
      if (e.wave) {
        for (const b of waveBoxes(e)) this.box(g, { x: b.x, y: GROUND_LINE - b.y - b.h, w: b.w, h: b.h }, COL.hit, 0.16);
        continue;
      }
      const hb = hurtboxOf(e);
      if (hb) this.box(g, { x: hb.x, y: GROUND_LINE - hb.y - hb.h, w: hb.w, h: hb.h }, COL.hurt, 0.16);
      if (e.strike && e.strike.hits && !e.strike.hitIds.size) {
        const atk = e.def.attack || {};
        const b = atk.box || { w: 60, h: 40, y: 10 };
        if (atk.beam) {
          const w = b.w || 300;
          this.box(g, { x: e.facing > 0 ? e.x + 10 : e.x - 10 - w, y: GROUND_LINE - (b.y || 40) - (b.h || 24), w, h: b.h || 24 }, COL.hit, 0.3);
        } else {
          const w = b.w || 60;
          this.box(g, { x: e.x + e.facing * (b.dx || 0) - w / 2, y: GROUND_LINE - (b.y === undefined ? 10 : b.y) - (b.h || 40), w, h: b.h || 40 }, COL.hit, 0.3);
        }
      }
    }
    g.restore();
  }

  // ---------------------------------------------------------------- screen panel

  panel(g, x, y, w, h) {
    g.save();
    g.fillStyle = COL.panel;
    g.fillRect(x, y, w, h);
    g.strokeStyle = COL.line;
    g.lineWidth = 1;
    g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    g.restore();
  }

  // Name of the animation and the sheet cell in use.
  animLabel(f) {
    const spr = f.char && f.char.sprites;
    if (!spr || !f.assetFrame) return '-';
    const res = f.assetFrame();
    if (!res) return '-';
    const name = f.animOverride ? f.animOverride.name : f.animName();
    const list = (spr.anims && (spr.anims[name] || spr.anims.idle)) || [];
    const pos = list.findIndex((fr) => fr.sx === res.frame.sx && fr.sy === res.frame.sy);
    const fw = spr.frameW || 1;
    const fh = spr.frameH || 1;
    const img = spr.sheets && spr.sheets[0];
    // A GIF strip has one row and no sheet cells, so the frame number is enough.
    if (!img) return `${name.toUpperCase()} ${pos + 1}/${list.length}`;
    const cols = Math.max(1, Math.floor(img.width / fw));
    const cell = Math.floor(res.frame.sy / fh) * cols + Math.floor(res.frame.sx / fw);
    return `${name.toUpperCase()} ${pos + 1}/${list.length} C${cell}`;
  }

  status(f) {
    const m = f.move;
    const stunStates = ['hitstun', 'blockstun', 'launched', 'knockdown'];
    const stun = stunStates.includes(f.state) ? f.stun : 0;
    let cancel = '-';
    if (f.state === 'attack' && m && f.connected && f.contactFrame >= 0) {
      const win = m.cancelWin !== undefined ? m.cancelWin : 0;
      const since = f.moveFrame - f.contactFrame;
      const delay = TUNE.cancelDelay || 0;
      const left = win - since;
      cancel = since < delay ? `WAIT ${delay - since}` : left >= 0 ? `+${left}/${win}` : 'CLOSED';
    }
    return {
      state: f.state.toUpperCase() + (f.state === 'attack' && m ? ` ${m.id}` : ''),
      anim: this.animLabel(f),
      frame: m && f.state === 'attack' ? `${Math.min(f.moveFrame + 1, m.total)}/${m.total}` : '-',
      stateFrame: String(f.stateFrame),
      stun: String(stun),
      hitstop: String(f.hitstop),
      cancel,
      adv: f.lastAdv === null || f.lastAdv === undefined ? '-' : `${f.lastAdv >= 0 ? '+' : ''}${f.lastAdv}`,
      juggle: String(f.juggle),
    };
  }

  fighterPanel(g, x, y, w, f) {
    const h = 84;
    this.panel(g, x, y, w, h);
    const s = this.status(f);
    drawText(g, `${f.side.toUpperCase()}  ${s.state}`, x + 10, y + 8, {
      scale: 1,
      color: f === this.game.p1 ? COL.p1 : COL.p2,
    });
    drawText(g, `DRIVE ${Math.round(f.drive || 0)}  SUPER ${Math.round(f.meter)}  HP ${Math.round(f.health)}`, x + w - 10, y + 8, {
      scale: 1,
      align: 'right',
      color: COL.key,
    });
    const rows = [
      ['ANIM', s.anim, 'STATE F', s.stateFrame],
      ['MOVE F', s.frame, 'HITSTOP', s.hitstop],
      ['HITSTUN', s.stun, 'CANCEL', s.cancel],
      ['ON HIT', s.adv, 'JUGGLE', s.juggle],
    ];
    rows.forEach(([k1, v1, k2, v2], i) => {
      const ry = y + 24 + i * 14;
      drawText(g, k1, x + 10, ry, { scale: 1, color: COL.key });
      drawText(g, v1, x + 62, ry, { scale: 1, color: COL.text });
      drawText(g, k2, x + 214, ry, { scale: 1, color: COL.key });
      drawText(g, v2, x + 272, ry, { scale: 1, color: COL.text });
    });
  }

  eventLog(g, x, y, w) {
    const rows = 10;
    const h = 22 + rows * 13;
    this.panel(g, x, y, w, h);
    drawText(g, 'EVENT LOG  (NEWEST FIRST)', x + 10, y + 7, { scale: 1, color: COL.key });
    for (let i = 0; i < rows; i++) {
      const e = this.events[i];
      const ry = y + 22 + i * 13;
      if (!e) continue;
      drawText(g, `F${e.frame}`, x + 10, ry, { scale: 1, color: COL.dim });
      drawText(g, e.kind, x + 58, ry, { scale: 1, color: KIND_COLOR[e.kind] || COL.text });
      drawText(g, e.text, x + 112, ry, { scale: 1, color: COL.text });
    }
  }

  // Called on the HD layer (960x540), after the HUD.
  drawPanel(g, game) {
    if (!this.visible || !game.p1 || !game.p2) return;
    // A cinematic owns the screen: no debug panels or labs over the cut.
    if (game.cinematic) return;
    if (this.gallery.open) {
      this.gallery.draw(g, game);
      return;
    }
    if (this.lab && this.lab.open) {
      this.lab.draw(g, game);
      return;
    }
    this.fighterPanel(g, 16, 104, 400, game.p1);
    this.fighterPanel(g, 544, 104, 400, game.p2);
    this.eventLog(g, 16, 196, 400);
    const r = this.replays[this.replayIndex];
    drawText(g, 'F1 CLOSES   H BOXES   G GALLERY   Y LIGHT BUFFER', 560, 506, {
      scale: 1,
      align: 'right',
      color: COL.dim,
    });
    if (r) {
      drawText(g, 'V REPLAY  ' + r.label, 560, 520, {
        scale: 1,
        align: 'right',
        color: COL.key,
      });
    }
  }

  // Small timing readout (P). Shows how long a frame took, how many sim steps
  // ran in it, and how many steps were dropped because the game fell behind.
  drawPerf(g, game) {
    const p = game.perf || {};
    const x = 16;
    const y = 344;
    const w = 320;
    const h = 144;
    this.panel(g, x, y, w, h);
    drawText(g, 'TIMING  (P)', x + 12, y + 10, { scale: 2, color: COL.key });
    const frameMs = p.frameMs === undefined ? 0 : p.frameMs;
    const avgMs = p.avgMs === undefined ? 0 : p.avgMs;
    drawText(g, `FRAME ${frameMs.toFixed(2)} MS`, x + 12, y + 34, { scale: 2, color: COL.text });
    drawText(g, `AVG ${avgMs.toFixed(2)} MS`, x + 12, y + 54, { scale: 2, color: COL.text });
    drawText(
      g,
      `STEPS ${p.steps === undefined ? 0 : p.steps}   DROPPED ${p.dropped === undefined ? 0 : p.dropped}`,
      x + 12,
      y + 74,
      { scale: 2, color: COL.text }
    );
    drawText(
      g,
      `BLEND ${(p.alpha === undefined ? 1 : p.alpha).toFixed(2)}`,
      x + 12,
      y + 94,
      { scale: 2, color: COL.dim }
    );
    const L = game.lighting;
    if (L) {
      const ms = L.ms || 0;
      drawText(g, `LIGHT ${ms.toFixed(2)} MS  ${L.label}  ${L.drawn || 0} LIGHTS`, x + 12, y + 112, {
        scale: 1,
        color: COL.dim,
      });
      drawText(
        g,
        `BUF ${L.tBuf.toFixed(2)}  APPLY ${L.tApply.toFixed(2)}  CHAR ${L.tChar.toFixed(2)}  VOL ${L.tVol.toFixed(2)}  SH ${L.tShadow.toFixed(2)}`,
        x + 12,
        y + 124,
        { scale: 1, color: COL.dim }
      );
    }
  }
}
