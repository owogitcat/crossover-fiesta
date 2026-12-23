// A small CPU opponent and the training dummies. Both speak the same input
// interface as the keyboard, so the fighter code does not know who is pressing.

import { trace } from './debug.js';
import { TUNE, STAGE_W, WALL } from './config.js';
import { canVault } from './parkour.js';

export const DUMMY_MODES = ['STAND', 'CROUCH', 'JUMP', 'BLOCK', 'CPU'];

// A slow special is a move the CPU can punish in recovery: a throw, a stomp
// wave, or a move whose events place a wave, a pillar or a projectile.
function isSlowSpecial(m) {
  if (!m) return false;
  if (m.throw || m.landWave || Array.isArray(m.chainWindow)) return true;
  return Array.isArray(m.events) && m.events.some((e) => e && (e.wave || e.pillar || e.projectile));
}

export class AIInput {
  // level 1 is the normal CPU. Arcade raises it with each rival.
  constructor(game, me, foe, level = 1) {
    this.game = game;
    this.me = me;
    this.foe = foe;
    this.level = Math.max(1, Math.min(3, level | 0));
    this.frame = 0;
    this.held = {};
    this.buf = {};
    this.cooldown = 24;
    this.blockTimer = 0;
    this.walkDir = 0;
    // A direction that must stay held for a few frames, so a buffered SPECIAL
    // comes out as 214S or 412S instead of the neutral 236S.
    this.holdDir = null;
    this.holdTimer = 0;
    // A held button, for packs whose specials upgrade after N held frames.
    this.holdBut = null;
    this.holdButTimer = 0;
    // Generic capability flags read from the packs, never from an id.
    const moves = (me && me.char && me.char.moves) || {};
    const foeMoves = (foe && foe.char && foe.char.moves) || {};
    this.gateId = Object.keys(moves).find((id) => moves[id] && moves[id].catch) || null;
    this.shiftId = Object.keys(moves).find((id) => moves[id] && moves[id].stanceToggle) || null;
    this.foeGateId = Object.keys(foeMoves).find((id) => foeMoves[id] && foeMoves[id].catch) || null;
    const rawStances = me && me.char && me.char.stances;
    const list = Array.isArray(rawStances) ? rawStances : rawStances && Array.isArray(rawStances.list) ? rawStances.list : rawStances && rawStances.id ? [rawStances] : [];
    const home =
      list.find((s) => s.default) ||
      (rawStances && rawStances.default && list.find((s) => s.id === rawStances.default)) ||
      list[0] || null;
    this.homeStance = home ? home.id : null;
    // Neutral SPECIAL is a projectile only when the pack's mapping says so.
    const proj = moves['236S'];
    const neutral = me && me.char && me.char.specialInput ? me.char.specialInput.neutral : '236S';
    this.projectileSpecial = proj && proj.projectile && neutral === '236S' ? '236S' : null;
    // Counters against a catch pack need a human-like reaction delay.
    this.gateCd = 0;
    this.shiftLock = 0;
    this.gateWinActive = false;
    this.gateReactAt = 0;
    // Garden CPU: a short think delay keeps reactions in a human range.
    this.gardenThinkCd = 0;
    // Enemy swing read: the CPU notices a new attack after a short delay and
    // rolls block / reversal once per swing, not once per frame.
    this.swingLive = false;
    this.swingMove = null;
    this.swingReactAt = 0;
    this.swingBlock = false;
    this.swingGuard = false;
    // Burst: one roll per stun, so combos are not broken at random every frame.
    this.burstRolled = false;
    this.burstAt = 0;
    this.burstGo = false;
    this.gateWinPunish = false;
    // Last own state, so the CPU can make a wake-up or post-block guess.
    this.lastMeState = '';
    this.rushGuessAt = 0;
    // Resource pack reads: tier gauge, a gain move, a command throw, a stomp
    // chain and a live Level 3. Everything is data, never a character id.
    const res = me && me.char && me.char.resource ? me.char.resource : null;
    const findMove = (pred) => Object.keys(moves).find((id) => moves[id] && pred(moves[id]));
    this.tierList = res && Array.isArray(res.tiers) && res.tiers.length ? res.tiers : null;
    const blackoutTier = this.tierList ? this.tierList.find((t) => t && (t.id === 'blackout' || t.min === res.max)) : null;
    this.blackoutAt = blackoutTier ? Number(blackoutTier.min) || Number(res.max) || 0 : 0;
    this.gainMove = findMove((m) => m.resourceGain && !m.throw) || null;
    this.gainAmount = this.gainMove ? Number(moves[this.gainMove].resourceGain) || 0 : 0;
    // A gain that would reach the blackout tier is never pressed.
    this.gainCeiling = this.blackoutAt && this.gainAmount ? this.blackoutAt - this.gainAmount : 0;
    this.throwId = findMove((m) => m.throw && m.throw.range !== undefined) || null;
    this.throwRange = this.throwId ? Number(moves[this.throwId].throw.range) || 48 : 0;
    this.chainMoveId = findMove((m) => Array.isArray(m.chainWindow)) || null;
    this.chainMove = null;
    this.chainAsked = false;
    // Farthest ground wave reach of the stomp chain, so the CPU does not
    // stomp at a foe the wave cannot touch.
    this.stompReach = 0;
    const rk = (me && me.char && me.char.rekka) || null;
    const stageIds = rk && Array.isArray(rk.stages) ? rk.stages : this.chainMoveId ? [this.chainMoveId] : [];
    for (const id of stageIds) {
      const m = moves[id];
      if (!m) continue;
      for (const e of m.events || []) if (e && e.wave) this.stompReach = Math.max(this.stompReach, Number(e.wave.range) || 0);
      if (m.landWave) this.stompReach = Math.max(this.stompReach, Number(m.landWave.range) || 0);
    }
    if (!this.stompReach) this.stompReach = 240;
    this.liveSuperId = findMove((m) => m.liveSuper) || null;
    // Throw defense and live-super reads work for any pack that uses them.
    this.techHolder = null;
    this.techAt = -1;
    this.techGo = false;
    this.foeThrowLive = false;
    this.foeThrowMove = null;
    this.throwJumpAt = -1;
    this.throwJumpGo = false;
    this.superSeen = null;
    this.superReactAt = 0;
    this.superJumpedFor = null;
    this.ringTraceFor = null;
    this.waveHopAt = 0;
    this.blockedUntil = 0;
    // Magazine packs: a gunner brain for the CPU, and reaction reads for the
    // opponent facing one. Both run only when a pack has an `ammo` block, so
    // every existing matchup keeps its old behaviour.
    this.decisions = [];
    this.gunner = !!(me && me.char && me.char.ammo && me.ammo);
    this.gunnerReload = null;
    this.gunnerFlashFor = null;
    this.gunnerCd = 0;
    this.foeGunner = !!(foe && foe.char && foe.char.ammo && foe.ammo);
    this.agSeen = null;
    this.agReactAt = 0;
    this.agCd = 0;
    this.agRoll = 0;
    this.agEmptyLogged = false;
    this.agEmptyAt = 0;
    // A projectile special the CPU can fire from range (no ammo cost).
    const projPick = (id) => moves[id] && moves[id].projectile && moves[id].projectile.dmg > 0 && moves[id].ammoCost === undefined && moves[id].projectile.kind !== 'beam';
    this.projSpId = projPick('236S') ? '236S' : projPick('SNAP') ? 'SNAP' : projPick('jS') ? 'jS' : null;
    // Parkour packs: a data-driven brain for any pack with
    // `ai.archetype === 'parkour'` and a `parkour` block, plus reads for the
    // opponent of any pack that has a `parkour` block. Packs without either
    // never enter these paths, so every other matchup keeps its old flow.
    this.parkour = !!(me && me.char && me.char.ai && me.char.ai.archetype === 'parkour' && me.char.parkour);
    this.foeParkour = !!(foe && foe.char && foe.char.parkour);
    this.pkCd = 0;
    this.pkGuard = 0;
    this.pkPick = null;
    this.pkSeenFlow = null;
    this.apSeen = null;
    this.apReactAt = 0;
    this.apCd = 0;
    this.apRoll = 0;
    // Companion spell packs: a zoner brain for the CPU and reaction reads for
    // the opponent facing one. Both run only when a pack has a `companion`.
    this.zoner = !!(me && me.char && me.char.companion && me.char.ai && me.char.ai.archetype === 'zoner');
    this.foeZoner = !!(foe && foe.char && foe.char.companion && foe.char.ai && foe.char.ai.archetype === 'zoner');
    this.zCd = 0;
    this.zBarrierFor = null;
    this.zBarrierAt = 0;
    this.zJumpReadFor = null;
    this.zJumpReadAt = 0;
    this.zJumpReadGo = false;
    this.azSeenBeam = null;
    this.azBeamReactAt = 0;
    this.azBeamAct = 'block';
    this.azDrainKey = null;
    this.azDrainReactAt = 0;
    this.azTeleSeen = null;
    this.azTeleReactAt = 0;
    // Brawler packs: a close-range brain for the CPU and reads for the
    // opponent facing one. Both run only when a pack sets
    // `ai.archetype === 'brawler'`, so every other matchup keeps its old flow.
    this.brawler = !!(me && me.char && me.char.ai && me.char.ai.archetype === 'brawler');
    this.foeBrawler = !!(foe && foe.char && foe.char.ai && foe.char.ai.archetype === 'brawler');
    this.brawlCd = 0;
    this.brawlLassoCd = 0;
    this.brawlRangeCd = 0;
    this.brawlNeedClose = false;
    this.brawlTurtle = 0;
    this.abShotSeen = null;
    this.abShotReactAt = 0;
    this.abShotJumped = false;
    this.abTellMove = null;
    this.abTellAt = 0;
    this.abTellJumped = null;
    this.abLassoSeen = null;
    this.abLassoReactAt = 0;
    this.abCd = 0;
  }

  note(text) {
    if (!this.decisions) this.decisions = [];
    this.decisions.push(text);
    if (this.decisions.length > 40) this.decisions.shift();
    trace.log('AI', text);
  }

  // ---------------------------------------------------------------- magazine brain
  // CPU with a magazine (data: char.ammo). Keeps distance, fires Snap Shots,
  // uses Tri-Burst on a jump or an advance, holds two rounds under pressure,
  // reloads only when safe, times the active reload with human error, baits
  // with the decoy, and gazes only from long range with a clear line.
  gunnerThink() {
    const me = this.me;
    const foe = this.foe;
    const game = this.game;
    const def = me.char.ammo;
    const ammo = me.ammo;
    if (!ammo) return;
    const moves = me.char.moves || {};
    const reloadId = def.reloadMove;
    const R = def.reload || {};
    const win = R.window || [22, 31];
    const buf = R.buffer === undefined ? 3 : R.buffer;
    const max = def.max;
    const dist = Math.abs(foe.x - me.x);
    const dir = foe.x >= me.x ? 1 : -1;
    const fwd = dir > 0 ? 'right' : 'left';
    const back = dir > 0 ? 'left' : 'right';
    const hold = (k) => { this.held[k] = true; };
    if (this.cooldown > 0) this.cooldown--;
    if (this.gunnerCd > 0) this.gunnerCd--;

    const foeAtk = foe.state === 'attack' && foe.move;
    const incoming = (game.projectiles || []).find((p) => !p.dead && p.owner === foe && p.def && p.def.dmg > 0 && Math.abs(p.x - me.x) < 210);
    const liveOwnDecoy = (game.decoys || []).find((d) => !d.dead && d.owner === me && d.kind === 'decoy');
    const foeDecoy = (game.decoys || []).find((d) => !d.dead && d.owner === foe && d.kind === 'decoy');

    // ---- reload in progress: time the second press, maybe jam.
    if (me.state === 'attack' && me.move && me.move.id === reloadId) {
      const plan = this.gunnerReload;
      // The first frame of the reload marks the plan live, so the timed press
      // below can fire on the chosen move frame.
      if (plan && !plan.started) plan.started = true;
      if (plan && plan.started && me.moveFrame >= plan.at && !plan.done) {
        plan.done = true;
        this.press('S');
        this.note(`RELOAD PRESS F${me.moveFrame} ${plan.miss ? 'MISTIMED' : 'IN WINDOW'} (AMMO ${ammo.count}/${max})`);
      }
      const bc = R.cancelBlockFrame === undefined ? 34 : R.cancelBlockFrame;
      if (me.moveFrame >= bc && (foeAtk || incoming)) hold(back);
      return;
    }
    if (this.gunnerReload) {
      if (this.gunnerReload.started || this.frame > this.gunnerReload.frame + 3) this.gunnerReload = null;
      else this.gunnerReload.started = true;
    }

    // ---- dry click: cancel into the reload on frame 8.
    if (me.state === 'attack' && me.move && me.move.dryClick) {
      if (me.moveFrame >= (me.move.cancelAt || 8)) {
        this.press('S');
        this.note(`DRY CLICK - RELOAD CANCEL (AMMO 0/${max})`);
      }
      return;
    }

    // ---- flash reload from a connected normal.
    if (me.state === 'attack' && me.move && me.connected && !me.move.reload && ammo.count < max && this.gunnerFlashFor !== me.move && me.contactFrame >= 0 && me.moveFrame >= me.contactFrame + 3 && /^[25][LMH]/.test(me.move.id)) {
      this.gunnerFlashFor = me.move;
      hold(back);
      this.press('S');
      this.note(`FLASH RELOAD FROM ${me.move.id} (AMMO ${ammo.count}/${max})`);
      return;
    }
    if (me.state === 'attack') {
      // Mid-move: keep walking back only if the foe is already swinging close.
      if (foeAtk && dist < 150) hold(back);
      return;
    }
    const neutral = me.state === 'idle' || me.state === 'walk' || me.state === 'crouch';
    if (!neutral) return;

    // ---- guard first.
    if (foeAtk && dist < 150) {
      hold(back);
      if (foe.move.guard === 'low') hold('down');
      return;
    }
    if (incoming && dist < 170) {
      hold(back);
      return;
    }

    const foeDown = foe.state === 'knockdown' || (foe.state === 'launched' && foe.y > 30);
    const foeAir = !foe.grounded || foe.y > 18 || foe.state === 'launched' || foe.state === 'air';
    const foeAdvancing = Math.abs(foe.vx || 0) > 0.8 && Math.sign(foe.vx || 0) === -dir;
    const reserve = dist < 170 ? 2 : 0;
    const canShoot = ammo.count > reserve;

    // ---- supers: SP1 dumps the magazine at close-mid range, SP2 covers mid
    // range with clones, SP3 finishes a foe up close.
    if (this.cooldown <= 0 && !game.cinematic) {
      const sp3 = moves.SP3;
      const sp2 = moves.SP2;
      const sp1 = moves.SP1;
      if (me.meter >= 300 && sp3 && dist < 150 && !foeDown && Math.random() < 0.6) {
        this.press('P');
        this.press('H');
        this.cooldown = 60;
        this.note(`SP3 LUNATIC RED EYES (DIST ${Math.round(dist)}PX, AMMO ${ammo.count}/${max})`);
        return;
      }
      if (me.meter >= 200 && sp2 && dist >= 120 && dist < 440 && !liveOwnDecoy && Math.random() < 0.5) {
        this.press('P');
        this.press('M');
        this.cooldown = 50;
        this.note(`SP2 PHANTOM SQUAD (DIST ${Math.round(dist)}PX, AMMO ${ammo.count}/${max})`);
        return;
      }
      if (me.meter >= 100 && sp1 && ammo.count >= 2 && dist >= 70 && dist < 330 && !foeDown && Math.random() < 0.55) {
        this.press('P');
        this.press('L');
        this.cooldown = 40;
        this.note(`SP1 MAGAZINE DUMP (AMMO ${ammo.count}/${max}, DIST ${Math.round(dist)}PX)`);
        return;
      }
    }

    // ---- reload: when the foe is far, down, or she is empty and has room.
    const emptyNow = ammo.count === 0;
    const reloadSafe =
      (dist > 210 && ammo.count < max) ||
      (foeDown && dist > 130 && ammo.count < max) ||
      (emptyNow && (dist > 55 || foeDown || foe.state === 'stun' || foe.state === 'blockstun' || foe.state === 'hitstun'));
    const reloadReady = this.cooldown <= 0 || (emptyNow && dist > 55);
    if (reloadSafe && reloadReady && reloadId && moves[reloadId]) {
      const r = Math.random();
      const acc = 0.62 + (this.level - 1) * 0.08;
      let at;
      let miss = false;
      if (r < acc) at = win[0] + Math.floor(Math.random() * Math.max(1, win[1] - win[0]));
      else if (r < acc + 0.18) {
        miss = true;
        at = Math.max(2, win[0] - buf - 2 - Math.floor(Math.random() * 3));
      } else {
        miss = true;
        // One or two frames after the window: the press still lands on the jam
        // frame instead of after the normal resolution.
        at = win[1] + 1 + Math.floor(Math.random() * 2);
      }
      this.gunnerReload = { at, miss, done: false, started: false, frame: this.frame };
      this.cooldown = 24;
      hold(back);
      this.press('S');
      this.note(`RELOAD (AMMO ${ammo.count}/${max}, FOE ${Math.round(dist)}PX${foeDown ? ' DOWN' : ''}, TIMING F${at}${miss ? ' MISS' : ''})`);
      return;
    }

    // ---- gaze: long range, clear line, not while disoriented, one at a time.
    const gazeMove = moves['421S'];
    const gazeTag = gazeMove && gazeMove.projectile ? gazeMove.projectile.unique : null;
    const gazeLive = gazeTag && (game.projectiles || []).some((p) => !p.dead && p.owner === me && p.def && p.def.unique === gazeTag);
    const clearLine = !foeDecoy && !(game.projectiles || []).some((p) => !p.dead && p.owner === me && Math.abs(p.x - (me.x + foe.x) / 2) < 120);
    // Long range for the gaze means near its 220 px maximum, with a clear line.
    if (gazeMove && me.meter >= (gazeMove.cost || 100) && dist > 170 && dist < 220 && !gazeLive && !me.mirrorTimer && this.cooldown <= 0 && clearLine && Math.random() < 0.6) {
      this.holdKeys('S', ['down', back], back, 3);
      this.cooldown = 50;
      this.note(`GAZE FROM RANGE (DIST ${Math.round(dist)}PX, METER ${Math.round(me.meter)}, LINE CLEAR)`);
      return;
    }

    // ---- decoy: bait an approach, then detonate if the foe comes close.
    if (!liveOwnDecoy && moves['214S'] && me.decoyCd <= 0 && dist > 130 && dist < 380 && this.cooldown <= 0 && Math.random() < 0.42) {
      this.holdKeys('S', ['down'], 'down', 3);
      this.cooldown = 34;
      this.note(`DECOY BAIT (DIST ${Math.round(dist)}PX, AMMO ${ammo.count}/${max})`);
      return;
    }
    if (liveOwnDecoy && !liveOwnDecoy.detonating && foeDecoy !== liveOwnDecoy && dist < 125 && this.cooldown <= 0) {
      this.press('S');
      this.cooldown = 26;
      this.note(`DETONATE DECOY (FOE ${Math.round(dist)}PX)`);
      return;
    }

    // ---- tri-burst when the foe jumps or walks forward.
    if (canShoot && !liveOwnDecoy && moves['236S'] && ammo.count >= 3 && dist > 140 && dist < 520 && (foeAir || foeAdvancing) && this.cooldown <= 0 && Math.random() < 0.72) {
      this.holdKeys('S', [fwd, 'down'], fwd, 3);
      this.cooldown = 30;
      this.note(`TRI-BURST (${foeAir ? 'FOE JUMPED' : 'FOE ADVANCING'}, DIST ${Math.round(dist)}PX, AMMO ${ammo.count}/${max})`);
      return;
    }

    // ---- snap shot poke from mid range.
    if (canShoot && !liveOwnDecoy && dist > 100 && dist < 560 && this.cooldown <= 0 && Math.random() < 0.52) {
      this.press('S');
      this.cooldown = 20;
      this.note(`SNAP SHOT (DIST ${Math.round(dist)}PX, AMMO ${ammo.count}/${max}${reserve ? `, RESERVE 2` : ''})`);
      return;
    }

    // ---- backhop shot out of pressure (still hops when empty).
    if (moves['623S'] && me.grounded && dist < 105 && this.cooldown <= 0 && (foeAtk || Math.random() < 0.4)) {
      this.holdKeys('S', [fwd], fwd, 2);
      this.cooldown = 30;
      this.note(`BACKHOP SHOT (PRESSURE ${Math.round(dist)}PX, AMMO ${ammo.count}/${max})`);
      return;
    }

    // ---- weak melee only when the foe is in her face and the gun is low.
    if (dist < 62 && this.cooldown <= 0 && (ammo.count <= 2 || foe.state === 'blockstun')) {
      this.press('L');
      this.cooldown = 14;
      this.note(`MELEE JAB (DIST ${Math.round(dist)}PX, AMMO ${ammo.count}/${max})`);
      return;
    }

    // ---- spacing: stay back, dash away when crowded, close in only at range.
    if (dist < 215) {
      hold(back);
      if (this.gunnerCd <= 0 && (dist < 125 || (ammo.count === 0 && dist < 195))) {
        this.held[back] = true;
        this.press('D');
        this.gunnerCd = ammo.count === 0 ? 26 : 40;
        this.cooldown = Math.max(this.cooldown, 6);
        this.note(`BACKDASH (DIST ${Math.round(dist)}PX, AMMO ${ammo.count}/${max})`);
      }
    } else if (dist > 430) {
      hold(fwd);
    } else if (Math.random() < 0.35) {
      hold(this.gunnerCd > 20 ? back : fwd);
    }
  }

  // ---------------------------------------------------------------- against a gunner
  // CPU facing a magazine pack: dashes in when the magazine is empty or she is
  // reloading, jumps incoming bullets, blocks gaze, and pops or ignores the
  // decoy from range. Every read waits a human reaction delay.
  antiGunnerThink(foeDist) {
    const me = this.me;
    const foe = this.foe;
    const game = this.game;
    const fdef = foe.char.ammo;
    const fammo = foe.ammo;
    if (!fdef || !fammo) return false;
    const moves = me.char.moves || {};
    const dir = foe.x >= me.x ? 1 : -1;
    const fwd = dir > 0 ? 'right' : 'left';
    const back = dir > 0 ? 'left' : 'right';
    const max = fdef.max;
    const agCd = () => this.agCd;
    const setCd = (n) => { this.agCd = n; };
    const hold = (k) => { this.held[k] = true; };
    if (this.agCd > 0) this.agCd--;
    const neutral = me.state === 'idle' || me.state === 'walk' || me.state === 'crouch';

    const projs = (game.projectiles || []).filter((p) => !p.dead && p.owner === foe && p.def && p.def.dmg > 0);
    const gaze = projs.find((p) => p.def.kind === 'gaze' || p.def.unique === 'gaze') || null;
    const bullet = projs.find((p) => (p.def.capTag === 'shot' || p.def.kind === 'bullet') && (p.vx || 0) * (me.x - p.x) > 0) || null;
    const decoy = (game.decoys || []).find((d) => !d.dead && d.owner === foe && d.kind === 'decoy') || null;
    const reloading = foe.state === 'attack' && foe.move && foe.move.reload;
    const gazeTell = foe.state === 'attack' && foe.move && foe.move.projectile && foe.move.projectile.unique === 'gaze';
    const empty = fammo.count === 0;

    // ---- reaction reads. Each new threat starts its own short delay.
    const threat = gaze ? 'gaze' : gazeTell ? 'gazetell' : bullet ? 'bullet' : reloading ? 'reload' : empty ? 'empty' : decoy ? 'decoy' : null;
    if (threat !== this.agSeen) {
      this.agSeen = threat;
      this.agRoll = Math.random();
      if (threat) {
        this.agReactAt = this.frame + 7 + Math.floor(Math.random() * 7) - (this.level - 1);
        if (threat === 'empty') this.note(`FOE EMPTY (AMMO 0/${max}) - REACTING IN ${Math.max(1, this.agReactAt - this.frame)}F`);
        else if (threat === 'reload') this.note(`FOE RELOADING (AMMO ${fammo.count}/${max}) - REACTING IN ${Math.max(1, this.agReactAt - this.frame)}F`);
        else if (threat === 'gaze') this.note(`GAZE SEEN - REACTING IN ${Math.max(1, this.agReactAt - this.frame)}F`);
        else if (threat === 'bullet') this.note(`BULLET SEEN - REACTING IN ${Math.max(1, this.agReactAt - this.frame)}F`);
        else if (threat === 'decoy') this.note(`DECOY SEEN AT ${Math.round(Math.abs(decoy.x - me.x))}PX - REACTING IN ${Math.max(1, this.agReactAt - this.frame)}F`);
      }
    }
    const reacted = this.frame >= this.agReactAt;

    // ---- gaze tell: guard before the beam is out.
    if (gazeTell && foeDist < 300) {
      hold(back);
      return true;
    }
    if (gaze) {
      if (!reacted) return false;
      if (neutral || me.state === 'block') {
        hold(back);
        if (this.agSeen !== 'gaze:blocked') {
          this.agSeen = 'gaze:blocked';
          this.note(`BLOCK GAZE (DIST ${Math.round(foeDist)}PX)`);
        }
        return true;
      }
      return false;
    }

    // ---- incoming bullet: jump it when it is slow enough to see, else guard.
    if (bullet) {
      if (!reacted) return false;
      const bd = Math.abs(bullet.x - me.x);
      if (bd < 210 && me.grounded && neutral && agCd() <= 0 && this.agRoll < 0.72) {
        this.press('up');
        setCd(20);
        this.note(`JUMP BULLET (TRAVEL ${Math.round(bd)}PX, AMMO ${fammo.count}/${max})`);
        return true;
      }
      hold(back);
      if (this.agSeen !== 'bullet:blocked' && this.agSeen === 'bullet') {
        this.agSeen = 'bullet:blocked';
        this.note(`GUARD BULLET (AMMO ${fammo.count}/${max})`);
      }
      return true;
    }

    // ---- reload punish: close the gap, strike when close.
    if (reloading) {
      if (!reacted) return false;
      if (neutral && agCd() <= 0) {
        if (foeDist > 110) {
          this.held[fwd] = true;
          this.press('D');
          setCd(34);
          this.note(`PUNISH RELOAD - DASH IN (AMMO ${fammo.count}/${max})`);
          return true;
        }
        this.press('H');
        setCd(22);
        this.note(`PUNISH RELOAD - HEAVY (DIST ${Math.round(foeDist)}PX)`);
        return true;
      }
      if (neutral && foeDist > 110) {
        hold(fwd);
        return true;
      }
      return false;
    }

    // ---- empty magazine: rush in.
    if (empty) {
      if (!reacted) return false;
      if (neutral && agCd() <= 0) {
        if (foeDist > 110) {
          this.held[fwd] = true;
          this.press('D');
          setCd(34);
          this.note(`DASH IN ON EMPTY MAGAZINE (AMMO 0/${max}, DIST ${Math.round(foeDist)}PX)`);
          return true;
        }
        this.press('M');
        setCd(24);
        this.note(`PRESSURE EMPTY MAGAZINE (AMMO 0/${max}, DIST ${Math.round(foeDist)}PX)`);
        return true;
      }
      if (neutral && foeDist > 110) {
        hold(fwd);
        return true;
      }
      return false;
    }

    // ---- decoy: pop it from range with a projectile, or ignore it.
    if (decoy) {
      if (!reacted) return false;
      const dd = Math.abs(decoy.x - me.x);
      if (this.agSeen === 'decoy') {
        this.agSeen = 'decoy:read';
        if (this.agRoll < 0.55 && this.projSpId && dd > 110 && neutral && agCd() <= 0) {
          setCd(38);
          if (this.projSpId === '236S') this.holdKeys('S', [fwd, 'down'], fwd, 3);
          else this.holdKeys('S', [], null, 0);
          this.note(`POP DECOY FROM RANGE (DIST ${Math.round(dd)}PX, ${this.projSpId})`);
          return true;
        }
        this.note(`IGNORE DECOY (DIST ${Math.round(dd)}PX, AMMO ${fammo.count}/${max})`);
      }
      return false;
    }
    return false;
  }

  // ---------------------------------------------------------------- parkour brain
  // CPU for a pack with `ai.archetype === 'parkour'` and a `parkour` block.
  // Reads only pack data (library, detonateAt, useFireOnBlock, slidesUnderShots,
  // springOver, wallEscape, vaultAfterLauncher), the flow block and the engine
  // parkour state. No character id appears in this code.

  // Tap the parkour button D with the given keys held on the press frame.
  // The engine resolves the tap on the release frame, so one frame is enough.
  pkDtap(keys) {
    this.press('D');
    this.held.D = true;
    for (const k of keys || []) if (k) this.held[k] = true;
  }

  // Can a parkour action start right now? Mirrors the engine limits: cooldown,
  // once per combo (while the combo is live), the air budget and the move list.
  pkCan(id) {
    const me = this.me;
    const foe = this.foe;
    const moves = me.char.moves || {};
    const m = moves[id];
    if (!m) return false;
    if ((me.parkourCd || 0) > 0) return false;
    const pk = me.char.parkour || {};
    const combo = this.game.combo;
    const live =
      (combo && combo.chain > 0 && combo.side === me.side) ||
      (foe && (foe.state === 'hitstun' || foe.state === 'launched' || foe.state === 'blockstun'));
    if (m.parkour) {
      const used = live ? me.parkourUsed || [] : [];
      if (used.includes(id)) return false;
      if (m.parkour.budget && (me.parkourAir || 0) >= (pk.airBudget === undefined ? 2 : pk.airBudget)) return false;
      if (m.parkour.airFlip && me.airFlipUsed) return false;
    }
    return true;
  }

  // Type of a status stack the pack can apply (the first damage-over-time id
  // in its `statuses` list). Null for packs without one.
  pkDotId() {
    const list = (this.me && this.me.char && this.me.char.statuses) || [];
    const d = list.find((s) => s && s.kind === 'dot' && s.id);
    return d ? d.id : null;
  }

  // A listed follow-up in the open flow window. Returns true when it pressed.
  pkFlowPick(me, foe, dist, fwd) {
    const moves = me.char.moves || {};
    const fl = me.char.flow || {};
    const list = (fl.follow && fl.follow[me.flowFrom]) || [];
    if (!list.length) return false;
    const air = !me.grounded;
    const dot = this.pkDotId();
    const burn = dot && foe.statusBook && foe.statusBook.stacks ? foe.statusBook.stacks[dot] || 0 : 0;
    const ai = me.char.ai || {};
    const detonateAt = ai.detonateAt === undefined ? 2 : ai.detonateAt;
    // Variant ids a normal resolves to in this flow (data: flow.variants).
    const variantOf = (id) => {
      const vars = fl.variants || {};
      const v = vars[id];
      const arr = Array.isArray(v) ? v : v ? [v] : [];
      for (const e of arr) if (e && e.from === me.flowFrom && e.id && moves[e.id]) return e.id;
      return null;
    };
    const open = (id) => (moves[id] && list.includes(id)) || !!variantOf(id);
    // Detonate first when the foe carries enough stacks.
    if (burn >= detonateAt && moves['623S'] && moves['623S'].detonate && !air && dist <= 112 && open('623S') && this.pkCd <= 0) {
      this.pkCd = 10;
      this.held[fwd] = true;
      this.press('S');
      this.note(`FLOW ${me.flowFrom} > 623S DETONATE (${dot.toUpperCase()} ${burn})`);
      return true;
    }
    const pkKeys = { PK_SPRING: ['up'], PK_SLIDE: [fwd], PK_TUNNEL: ['down'], PK_HOP: [], PK_VAULT: [], PK_AIRFLIP: [], PK_DIVE_H: [], PK_DIVE_L: [] };
    const order = air
      ? ['jM', 'jH', 'jL', 'jS', 'PK_VAULT', 'PK_AIRFLIP']
      : ['2M', '5H', '5L', '5M', '2L', '623S', '214S', '236S', 'PK_SPRING', 'PK_SLIDE', 'PK_TUNNEL', 'PK_HOP'];
    for (const id of order) {
      if (!open(id)) continue;
      const base = variantOf(id) || id;
      const m = moves[base];
      if (!m) continue;
      if (m.cost && me.meter < m.cost) continue;
      if (m.stance === 'air' && !air) continue;
      if (m.stance && m.stance !== 'air' && air) continue;
      if (m.parkour) {
        if (!this.pkCan(base) || this.pkCd > 0) continue;
        if (base === 'PK_CLING') continue;
        // A vault only starts with the foe's head under her feet.
        if (base === 'PK_VAULT') {
          const v = m.parkour.vault === true || !m.parkour.vault ? null : m.parkour.vault;
          if (!canVault(me, foe, v)) continue;
        }
        this.pkCd = 8;
        this.pkDtap(pkKeys[base] || []);
        this.note(`FLOW ${me.flowFrom} > ${base}`);
        return true;
      }
      if (this.pkCd > 0) continue;
      this.pkCd = 6;
      const btn = base === 'jS' ? 'S' : base[base.length - 1];
      if (base[0] === '2') this.held.down = true;
      this.press(btn);
      this.note(`FLOW ${me.flowFrom} > ${base}${burn && m.detonate ? ` DETONATE (${dot.toUpperCase()} ${burn})` : ''}`);
      return true;
    }
    return false;
  }

  parkourThink() {
    const me = this.me;
    const foe = this.foe;
    const game = this.game;
    const ai = me.char.ai || {};
    const pk = me.char.parkour || {};
    const moves = me.char.moves || {};
    const dir = foe.x >= me.x ? 1 : -1;
    const fwd = dir > 0 ? 'right' : 'left';
    const back = dir > 0 ? 'left' : 'right';
    const dist = Math.abs(foe.x - me.x);
    const lvl = this.level - 1;
    const hold = (k) => { this.held[k] = true; };
    if (this.pkCd > 0) this.pkCd--;
    if (this.pkGuard > 0) this.pkGuard--;

    // ---- react to a new enemy swing once, after a human-like delay.
    const swing = foe.state === 'attack' && foe.move && foe.move.dmg > 0 && !foe.move.projectile;
    if (!swing) {
      this.swingLive = false;
      this.swingMove = null;
    } else if (!this.swingLive || foe.move !== this.swingMove) {
      this.swingLive = true;
      this.swingMove = foe.move;
      this.swingReactAt = this.frame + Math.max(4, 9 - lvl * 2) + Math.floor(Math.random() * 5);
      this.swingBlock = Math.random() < (ai.blockChance === undefined ? 0.5 + lvl * 0.15 : ai.blockChance);
    }

    const st = me.state;
    if (st === 'ko' || st === 'hitstun' || st === 'grabbed' || st === 'knockdown' || st === 'launched' || st === 'frozen' || st === 'cinematic' || st === 'seated' || st === 'jumpsquat' || st === 'dash' || st === 'dashback' || st === 'airdash') return;
    if (this.pkGuard > 0) {
      hold(back);
      if (foe.move && foe.move.guard === 'low') hold('down');
      return;
    }
    if (me.hitstop > 0) return;

    const dot = this.pkDotId();
    const burn = dot && foe.statusBook && foe.statusBook.stacks ? foe.statusBook.stacks[dot] || 0 : 0;
    const detonateAt = ai.detonateAt === undefined ? 2 : ai.detonateAt;
    const airBudget = pk.airBudget === undefined ? 2 : pk.airBudget;
    const wallNear = me.x < WALL + 70 || me.x > STAGE_W - WALL - 70;

    // ---- wall cling: kick off, run up the wall or dive at the foe.
    if (st === 'cling') {
      if (this.pkCd > 0) return;
      this.pkCd = 8;
      if (dist > 250 || foe.state === 'ko') {
        // Release the toward-wall key to drop back to the ground.
        this.note('PARKOUR CLING DROP');
        this.held = {};
        return;
      }
      if (moves.PK_WALLKICK && (dist < 170 || foe.y > 40) && Math.random() < 0.5) {
        this.press('D');
        this.note(`PARKOUR WALL KICK (DIST ${Math.round(dist)}PX)`);
        return;
      }
      if (moves.PK_WALLRUN && Math.random() < 0.5) {
        this.held.up = true;
        this.press('D');
        this.note(`PARKOUR WALL RUN (DIST ${Math.round(dist)}PX)`);
        return;
      }
      if (moves.PK_DIVE_H && dist < 220) {
        this.press('H');
        this.note(`PARKOUR PLUNGING KICK (DIST ${Math.round(dist)}PX)`);
        return;
      }
      return;
    }

    const attacking = st === 'attack' && me.move;

    // ---- attack: flow follow-ups and strings.
    if (attacking) {
      const m = me.move;
      if (me.flowTimer > 0) {
        if (this.pkFlowPick(me, foe, dist, fwd)) return;
        // No listed follow-up fits yet: keep the direction toward the foe
        // through the move so a spring or flip lands on them.
        if (!me.grounded && (me.vy !== 0 || m.hop)) hold(dist > 30 ? fwd : null);
        return;
      }
      if (m.parkour) return;
      const since = me.contactFrame >= 0 ? me.moveFrame - me.contactFrame : -1;
      if (me.connected && since >= 4 && this.pkCd <= 0) {
        if (!me.grounded) {
          if (/^j[LM]$/.test(m.id) && moves.jH) {
            this.pkCd = 6;
            this.press('H');
            this.note(`AIR STRING ${m.id} > jH`);
            return;
          }
          if (/^j[LMH]$/.test(m.id) && moves.jS && foe.y < me.y - 6 && Math.random() < 0.5) {
            this.pkCd = 8;
            this.press('S');
            this.note(`AIR STRING ${m.id} > jS DIVE`);
            return;
          }
          return;
        }
        if (m.id === '5L' || m.id === '2L') {
          this.pkCd = 5;
          this.press('M');
          this.note(`COMBO ${m.id} > 5M`);
          return;
        }
        if (m.id === '5M' || m.id === '2M') {
          this.pkCd = 5;
          this.press('H');
          this.note(`COMBO ${m.id} > 5H`);
          return;
        }
        if (/^[25]H/.test(m.id)) {
          if (burn >= detonateAt && moves['623S'] && moves['623S'].detonate && dist <= 112) {
            this.pkCd = 8;
            this.held[fwd] = true;
            this.press('S');
            this.note(`COMBO ${m.id} > 623S DETONATE (${dot.toUpperCase()} ${burn})`);
            return;
          }
          if (moves['236S'] && moves['236S'].projectile && dist <= 230 && Math.random() < 0.6) {
            this.pkCd = 8;
            this.press('S');
            this.note(`COMBO ${m.id} > 236S`);
            return;
          }
        }
      }
      return;
    }

    if (st === 'blockstun' || st === 'landing' || st === 'wakeup') {
      if (st === 'blockstun' && me.grounded) hold(back);
      return;
    }

    const groundedNeutral = me.grounded && (st === 'idle' || st === 'walk' || st === 'crouch');
    const airNeutral = !me.grounded && st === 'air';
    if (!groundedNeutral && !airNeutral) return;

    // ---- airborne neutral: vault over the foe, cling to a wall, swing, dive.
    if (airNeutral) {
      const vMove = moves.PK_VAULT;
      const vdef = vMove && vMove.parkour ? (vMove.parkour.vault === true || !vMove.parkour.vault ? null : vMove.parkour.vault) : null;
      if (vMove && this.pkCan('PK_VAULT') && this.pkCd <= 0 && canVault(me, foe, vdef) && (ai.vaultAfterLauncher || foe.state === 'launched' || foe.state === 'hitstun')) {
        this.pkCd = 10;
        this.pkDtap([]);
        this.note(`PARKOUR VAULT (FOE ${String(foe.state).toUpperCase()}, AIR ${me.parkourAir || 0}/${airBudget})`);
        return;
      }
      if (ai.wallEscape && wallNear && moves.PK_CLING && (me.parkourAir || 0) < airBudget && this.pkCd <= 0) {
        const wallKey = me.x < STAGE_W / 2 ? 'left' : 'right';
        const toward = me.x < STAGE_W / 2 ? me.x <= WALL + 30 : me.x >= STAGE_W - WALL - 30;
        if (toward) {
          this.pkCd = 12;
          this.pkDtap([wallKey]);
          this.note('PARKOUR WALL CLING');
          return;
        }
      }
      // Swing when the foe is at her height and in reach.
      if (this.pkCd <= 0 && me.vy <= 1.5 && dist < 92 && foe.y < me.y + 30 && foe.y + 96 > me.y - 24) {
        this.pkCd = 10;
        this.press(dist < 70 && Math.random() < 0.5 ? 'L' : Math.random() < 0.5 ? 'M' : 'H');
        this.note(`AIR SWING (DIST ${Math.round(dist)}PX, Y ${Math.round(me.y)})`);
        return;
      }
      // Above the foe and close: dive with the air special.
      if (this.pkCd <= 0 && moves.jS && dist < 70 && me.y > foe.y + 60 && me.vy < 2) {
        this.pkCd = 12;
        this.press('S');
        this.note(`AIR DIVE jS (DIST ${Math.round(dist)}PX)`);
        return;
      }
      if (dist > 44) hold(fwd);
      return;
    }

    // ---- grounded neutral: plain guard first, then the parkour game plan.
    if (this.swingLive && this.swingBlock && this.frame >= this.swingReactAt && dist < 112) {
      this.swingBlock = false;
      this.pkGuard = 14 + Math.floor(Math.random() * 8) + lvl * 2;
      this.note(`PARKOUR GUARD (DIST ${Math.round(dist)}PX)`);
      hold(back);
      if (foe.move && foe.move.guard === 'low') hold('down');
      return;
    }

    // Enemy shots and fire fields: slide under when the pack says so.
    const shots = (game.projectiles || []).filter((p) => !p.dead && p.owner === foe && p.def);
    const shot = shots.find((p) => {
      const dx = me.x - p.x;
      const toward = p.vx ? dx * p.vx > 0 : true;
      const reach = p.def.kind === 'field' ? 170 : 250;
      return Math.abs(dx) < reach && toward && (p.def.dmg > 0 || p.def.kind === 'field');
    });
    if (shot && this.pkCd <= 0 && ((me.parkourCd || 0) <= 0)) {
      if (ai.slidesUnderShots && moves.PK_SLIDE && this.pkCan('PK_SLIDE') && Math.abs(shot.x - me.x) > 20) {
        this.pkCd = 22;
        this.pkDtap([fwd]);
        this.note(`PARKOUR SLIDE UNDER ${shot.def.kind === 'field' ? 'FIELD' : 'SHOT'} (DIST ${Math.round(Math.abs(shot.x - me.x))}PX)`);
        return;
      }
      if (ai.springOver && moves.PK_SPRING && this.pkCan('PK_SPRING') && Math.random() < 0.5) {
        this.pkCd = 22;
        this.pkDtap(['up', fwd]);
        this.note('PARKOUR SPRING OVER SHOT');
        return;
      }
    }

    // Punish a landed parkour action during its landing cooldown.
    if ((foe.parkourCd || 0) > 0 && dist < 170 && this.pkCd <= 0) {
      if (dist > 96) {
        hold(fwd);
        return;
      }
      this.pkCd = 16;
      this.press(dist < 64 ? 'L' : 'H');
      this.note(`PUNISH PARKOUR LANDING (CD ${foe.parkourCd}F, DIST ${Math.round(dist)}PX)`);
      return;
    }

    // Cornered with the foe close: spring over them or tunnel through.
    if (ai.wallEscape && wallNear && dist < 150 && this.pkCd <= 0 && foe.state !== 'ko') {
      if (moves.PK_SPRING && this.pkCan('PK_SPRING') && Math.random() < 0.5) {
        this.pkCd = 24;
        this.pkDtap(['up', fwd]);
        this.note(`PARKOUR WALL ESCAPE SPRING (X ${Math.round(me.x)})`);
        return;
      }
      if (moves.PK_TUNNEL && this.pkCan('PK_TUNNEL') && Math.random() < 0.7) {
        this.pkCd = 24;
        this.pkDtap(['down']);
        this.note(`PARKOUR WALL ESCAPE TUNNEL (X ${Math.round(me.x)})`);
        return;
      }
    }

    // Supers: SP3 up close, SP1/SP2 from range, only with meter to pay.
    if (!game.cinematic && this.pkCd <= 0 && foe.state !== 'ko') {
      const cost = TUNE.superCost || {};
      if (moves.SP3 && me.meter >= (cost[3] || 300) && dist < 130 && Math.random() < 0.7) {
        this.pkCd = 60;
        this.press('P');
        this.press('H');
        this.note(`PARKOUR SP3 (DIST ${Math.round(dist)}PX, METER ${Math.round(me.meter)})`);
        return;
      }
      if (moves.SP2 && me.meter >= (cost[2] || 200) && dist >= 120 && dist <= 430 && Math.random() < 0.4) {
        this.pkCd = 50;
        this.press('P');
        this.press('M');
        this.note(`PARKOUR SP2 (DIST ${Math.round(dist)}PX, METER ${Math.round(me.meter)})`);
        return;
      }
      if (moves.SP1 && me.meter >= (cost[1] || 100) && dist >= 80 && dist <= 440 && Math.random() < 0.45) {
        this.pkCd = 40;
        this.press('P');
        this.press('L');
        this.note(`PARKOUR SP1 (DIST ${Math.round(dist)}PX, METER ${Math.round(me.meter)})`);
        return;
      }
    }

    // Fire game: detonate stacked status damage, then apply more stacks.
    const fireNeutral = foe.state !== 'ko' && (foe.state !== 'blockstun' || ai.useFireOnBlock);
    const detId = moves['623S'] && moves['623S'].detonate ? '623S' : null;
    if (fireNeutral && dot && this.pkCd <= 0 && detId && burn >= detonateAt && dist <= 108) {
      this.pkCd = 26;
      this.held[fwd] = true;
      this.press('S');
      this.note(`PARKOUR DETONATE 623S (${dot.toUpperCase()} ${burn} STACKS, DIST ${Math.round(dist)}PX)`);
      return;
    }
    if (fireNeutral && dot && this.pkCd <= 0) {
      const fieldId = moves['214S'] && moves['214S'].projectile && moves['214S'].projectile.kind === 'field' && (moves['214S'].status || moves['214S'].projectile.status) ? '214S' : null;
      const shotId = moves['236S'] && moves['236S'].projectile && moves['236S'].projectile.dmg > 0 && (moves['236S'].projectile.status || moves['236S'].status) ? '236S' : null;
      if (fieldId && dist >= 24 && dist <= 150 && Math.random() < 0.5) {
        this.pkCd = 24;
        this.held.down = true;
        this.press('S');
        this.note(`PARKOUR FIRE FIELD 214S (${dot.toUpperCase()} ${burn} STACKS, DIST ${Math.round(dist)}PX)`);
        return;
      }
      if (shotId && dist >= 120 && dist <= 470 && Math.random() < 0.5) {
        this.pkCd = 22;
        this.press('S');
        this.note(`PARKOUR FIRE SHOT 236S (${dot.toUpperCase()} ${burn} STACKS, DIST ${Math.round(dist)}PX)`);
        return;
      }
    }

    // Parkour approach: spring over the foe, slide in, tunnel through or hop.
    if (this.pkCd <= 0 && foe.state !== 'ko') {
      if (ai.springOver && moves.PK_SPRING && this.pkCan('PK_SPRING') && dist >= 120 && dist <= 330 && Math.random() < 0.32) {
        this.pkCd = 26;
        this.pkDtap(['up', fwd]);
        this.note(`PARKOUR SPRING IN (DIST ${Math.round(dist)}PX)`);
        return;
      }
      if (moves.PK_SLIDE && this.pkCan('PK_SLIDE') && dist >= 110 && dist <= 260 && Math.random() < 0.28) {
        this.pkCd = 24;
        this.pkDtap([fwd]);
        this.note(`PARKOUR SLIDE IN (DIST ${Math.round(dist)}PX)`);
        return;
      }
      if (moves.PK_TUNNEL && this.pkCan('PK_TUNNEL') && dist >= 56 && dist <= 150 && Math.random() < 0.14) {
        this.pkCd = 24;
        this.pkDtap(['down']);
        this.note(`PARKOUR TUNNEL IN (DIST ${Math.round(dist)}PX)`);
        return;
      }
      if (moves.PK_HOP && this.pkCan('PK_HOP') && dist >= 90 && dist <= 210 && Math.random() < 0.1 && (me.parkourAir || 0) < airBudget) {
        this.pkCd = 22;
        this.pkDtap([]);
        this.note(`PARKOUR HOP IN (DIST ${Math.round(dist)}PX)`);
        return;
      }
    }

    // Normals: walk in, then a close string that the engine gatlings.
    if (dist > 96) {
      hold(fwd);
      return;
    }
    if (this.pkCd > 0) {
      if (dist > 62) hold(fwd);
      return;
    }
    this.pkCd = Math.max(8, 16 - lvl * 4) + Math.floor(Math.random() * 10);
    const r = Math.random();
    if (dist < 62) {
      if (r < 0.3) this.press('L');
      else if (r < 0.55) this.press('M');
      else if (r < 0.8) {
        this.held.down = true;
        this.press(r < 0.9 ? 'M' : 'L');
      } else this.press('H');
      this.note(`PARKOUR CLOSE NORMAL (DIST ${Math.round(dist)}PX)`);
      return;
    }
    if (r < 0.45) {
      this.press('M');
    } else if (r < 0.75) {
      hold(fwd);
      this.press('H');
    } else {
      hold(fwd);
      if (Math.random() < 0.5) this.press('up');
    }
  }

  // ---------------------------------------------------------------- against parkour
  // Reads for any CPU facing a pack with a `parkour` block: guard the high
  // vault and dive, crouch-guard a ground parkour approach, do not press slow
  // buttons into an open flow window, and punish the landing cooldown.
  antiParkourThink(foeDist) {
    const me = this.me;
    const foe = this.foe;
    const dir = foe.x >= me.x ? 1 : -1;
    const fwd = dir > 0 ? 'right' : 'left';
    const back = dir > 0 ? 'left' : 'right';
    const hold = (k) => { this.held[k] = true; };
    if (this.apCd > 0) this.apCd--;
    const neutral = me.grounded && (me.state === 'idle' || me.state === 'walk' || me.state === 'crouch');
    const foeFlow = foe.flowTimer > 0 && foeDist < 170;
    const foeAir = !foe.grounded && (foe.y > 36 || foe.state === 'launched' || foe.state === 'air') && foeDist < 190;
    const foeLow = foe.state === 'attack' && foe.move && foe.move.parkour && !foe.move.parkour.air && foeDist < 190;
    const foeLanding = (foe.parkourCd || 0) > 0 && foeDist < 180;
    const threat = foeFlow ? 'flow' : foeAir ? 'air' : foeLow ? 'low' : foeLanding ? 'landing' : null;
    if (threat !== this.apSeen) {
      this.apSeen = threat;
      this.apRoll = Math.random();
      this.apReactAt = threat ? this.frame + Math.max(3, 7 - (this.level - 1)) + Math.floor(Math.random() * 5) : 0;
      if (threat === 'landing') this.note(`FOE PARKOUR LANDING (COOLDOWN ${foe.parkourCd}F, DIST ${Math.round(foeDist)}PX)`);
      else if (threat === 'air') this.note(`FOE AIRBORNE - GUARD HIGH (DIST ${Math.round(foeDist)}PX)`);
      else if (threat === 'flow') this.note(`FOE FLOW WINDOW OPEN (${foe.flowTimer}F FROM ${foe.flowFrom || '?'}) - NO SLOW BUTTONS`);
      else if (threat === 'low') this.note(`FOE PARKOUR APPROACH LOW (${String(foe.move.id).toUpperCase()}) - GUARD LOW`);
    }
    if (!threat) return false;
    const reacted = this.frame >= this.apReactAt;
    if (threat === 'landing') {
      if (!reacted) return false;
      if (neutral && this.apCd <= 0) {
        if (foeDist > 96) {
          hold(fwd);
          return true;
        }
        this.apCd = 20;
        this.press(foeDist < 60 ? 'L' : 'H');
        this.note(`PUNISH PARKOUR LANDING - ${foeDist < 60 ? 'JAB' : 'HEAVY'}`);
        return true;
      }
      return false;
    }
    if (threat === 'flow') {
      // Wait out the flow window behind a guard instead of feeding a button.
      if (me.state === 'attack' || !me.grounded) return false;
      if (neutral || me.state === 'blockstun') {
        hold(back);
        return true;
      }
      return false;
    }
    if (threat === 'air') {
      if (!reacted || this.apRoll > 0.85) return false;
      if (me.grounded && (neutral || me.state === 'blockstun')) {
        hold(back);
        return true;
      }
      return false;
    }
    if (threat === 'low') {
      if (!reacted || this.apRoll > 0.75) return false;
      if (neutral || me.state === 'blockstun') {
        hold('down');
        hold(back);
        return true;
      }
      return false;
    }
    return false;
  }

  // ---------------------------------------------------------------- brawler brain
  // CPU for a pack with `ai.archetype === 'brawler'`: walk in behind strong
  // normals, lasso a turtle, toss only with apples to spare, and use the rear
  // kick against a cross-up. Packs without the archetype never enter here.
  brawlerThink() {
    const me = this.me;
    const foe = this.foe;
    const ai = me.char.ai || {};
    const moves = me.char.moves || {};
    const dir = foe.x >= me.x ? 1 : -1;
    const fwd = dir > 0 ? 'right' : 'left';
    const back = dir > 0 ? 'left' : 'right';
    const dist = Math.abs(foe.x - me.x);
    const hold = (k) => { if (k) this.held[k] = true; };
    const lvl = this.level - 1;
    if (this.brawlCd > 0) this.brawlCd--;
    if (this.brawlLassoCd > 0) this.brawlLassoCd--;
    if (this.brawlRangeCd > 0) this.brawlRangeCd--;
    const st = me.state;
    if (st === 'ko' || st === 'hitstun' || st === 'grabbed' || st === 'knockdown' || st === 'launched' || st === 'frozen' || st === 'cinematic' || st === 'seated' || st === 'jumpsquat' || st === 'dash' || st === 'dashback') return;
    if (me.hitstop > 0) return;
    const neutral = me.grounded && (st === 'idle' || st === 'walk' || st === 'crouch');
    const keep = ai.keepResource === undefined ? 1 : ai.keepResource;
    // How long the foe has been blocking (counted every frame, even while we
    // are in a move, so a blocked lasso still reads as a turtle next time).
    const blocking = foe.blockHeld || foe.autoBlock || foe.state === 'blockstun';
    this.brawlTurtle = blocking ? (this.brawlTurtle || 0) + 1 : 0;
    // After a ranged tool (toss or stomp) she closes the gap again before the
    // next ranged tool, so she never camps at full-screen distance.
    if (dist <= 135) this.brawlNeedClose = false;
    // A held charge is building: do not press anything else until it lets go.
    if (this.holdBut === 'S' && this.holdButTimer > 0) return;

    // ---- react to a new enemy swing once, after a human-like delay.
    const swing = foe.state === 'attack' && foe.move && foe.move.dmg > 0 && !foe.move.projectile;
    if (!swing) {
      this.swingLive = false;
      this.swingMove = null;
    } else if (!this.swingLive || foe.move !== this.swingMove) {
      this.swingLive = true;
      this.swingMove = foe.move;
      this.swingReactAt = this.frame + Math.max(4, 9 - lvl * 2) + Math.floor(Math.random() * 5);
      this.swingBlock = Math.random() < 0.5 + lvl * 0.15;
    }
    if (swing && this.frame >= this.swingReactAt && me.grounded && (neutral || st === 'blockstun') && (dist < 160 || st === 'blockstun')) {
      if (this.swingBlock) {
        if (foe.move.guard === 'low') hold('down');
        hold(back);
        return;
      }
    }

    const attacking = st === 'attack' && me.move;
    if (attacking) {
      const m = me.move;
      // A charged stomp lets go when its timer runs out; do not press into it.
      if (m.charge) return;
      const since = me.contactFrame >= 0 ? me.moveFrame - me.contactFrame : -1;
      if (me.connected && !me.contactBlocked && since >= 3 && this.brawlCd <= 0) {
        if (!me.grounded) {
          if (m.id === 'jL' && moves.jM) { this.brawlCd = 4; this.press('M'); this.note('BRAWL AIR jL > jM'); return; }
          if (m.id === 'jM' && moves.jH) { this.brawlCd = 4; this.press('H'); this.note('BRAWL AIR jM > jH'); return; }
          return;
        }
        if (m.id === '5L' || m.id === '2L') { this.brawlCd = 4; this.press('M'); this.note(`BRAWL CHAIN ${m.id} > 5M`); return; }
        if (m.id === '5M' || m.id === '2M') { this.brawlCd = 4; this.press('H'); this.note(`BRAWL CHAIN ${m.id} > 5H`); return; }
        if (m.id === '5H' && moves['236S'] && me.resource >= 1 && dist < 240) {
          this.brawlCd = 8;
          this.press('S');
          this.note(`BRAWL CHAIN 5H > 236S (APPLES ${Math.floor(me.resource)})`);
          return;
        }
        if (m.id === '2H') {
          this.brawlCd = 6;
          this.press('up');
          hold(fwd);
          this.note('BRAWL CHASE JUMP');
          return;
        }
      }
      return;
    }

    // ---- air: a normal in range, else an apple drop with an apple to spare.
    if (!me.grounded) {
      if (dist < 96 && this.brawlCd <= 0) {
        this.brawlCd = 6;
        this.press(dist < 60 ? 'L' : 'H');
        this.note(`BRAWL AIR NORMAL (DIST ${Math.round(dist)}PX)`);
        return;
      }
      if (moves.jS && me.resource > keep && this.brawlCd <= 0) {
        this.brawlCd = 16;
        this.press('S');
        this.note(`BRAWL jS APPLE DROP (APPLES ${Math.floor(me.resource)})`);
        return;
      }
      return;
    }

    // ---- cross-up or jump-in: the rear kick (Back Buck) answers both.
    const crossed = (foe.x - me.x) * me.facing < 0;
    const aerial = !foe.grounded && foe.y > 18 && dist < 104;
    const antiId = ai.antiCrossup && moves[ai.antiCrossup] ? ai.antiCrossup : ai.antiAir && moves[ai.antiAir] ? ai.antiAir : '2H';
    if ((crossed || aerial) && dist < 108 && moves[antiId] && neutral && this.brawlCd <= 0) {
      this.brawlCd = 14;
      if (crossed) {
        this.holdKeys('H', ['down'], 'down', 2);
        this.note(`BACK BUCK ANTI-CROSSUP (${antiId} DIST ${Math.round(dist)}PX)`);
      } else {
        this.holdKeys('H', ['down'], 'down', 2);
        this.note(`ANTI-AIR ${antiId} (DIST ${Math.round(dist)}PX)`);
      }
      return;
    }

    // ---- lasso: on a blocker's turtle, or to pull a foe just outside melee.
    const lassoId = ai.lasso && moves[ai.lasso] ? ai.lasso : null;
    if (lassoId && this.brawlLassoCd <= 0 && neutral && foe.grounded && foe.state !== 'ko' && foe.state !== 'knockdown') {
      const lb = moves[lassoId].box || { x: 0, w: 120 };
      const lassoRange = (lb.x || 0) + (lb.w || 0) + 18;
      const turtle = this.brawlTurtle >= 6;
      const gap = dist > 86 && dist <= lassoRange;
      if (turtle || gap) {
        this.brawlLassoCd = 34 + (ai.lassoGap || 0) + Math.floor(Math.random() * 22);
        this.holdKeys('S', ['down'], 'down', 2);
        this.note(turtle ? 'LASSO ON TURTLE' : `LASSO PULL-IN (DIST ${Math.round(dist)}PX)`);
        return;
      }
    }

    // ---- charged stomp from mid or far range. Never in a foe's face.
    const stompId = ai.stomp && moves[ai.stomp] ? ai.stomp : null;
    const stompMin = ai.stompMin === undefined ? 120 : ai.stompMin;
    const stompMax = ai.stompMax === undefined ? 300 : ai.stompMax;
    if (stompId && neutral && foe.grounded && foe.state !== 'ko' && foe.state !== 'knockdown' && this.brawlCd <= 0 && this.brawlRangeCd <= 0 && !this.brawlNeedClose && dist >= stompMin && dist <= stompMax && Math.random() < 0.45) {
      let charge = 12 + Math.floor(Math.random() * 8);
      if (dist > 250) charge = 38 + Math.floor(Math.random() * 6);
      else if (dist > 160) charge = 24 + Math.floor(Math.random() * 10);
      this.brawlCd = 46;
      this.brawlRangeCd = 60;
      this.brawlNeedClose = true;
      this.holdKeys('S', [back], back, 2);
      this.holdBut = 'S';
      // Hold through the startup (the charge only counts once the move starts).
      this.holdButTimer = charge + 12;
      this.note(`CHARGED STOMP (HOLD ${charge}F, DIST ${Math.round(dist)}PX)`);
      return;
    }

    // ---- supers: level 3 up close, level 2 at lasso range, level 1 in reach.
    const cost1 = TUNE.superCost[1];
    const cost2 = TUNE.superCost[2];
    const cost3 = TUNE.superCost[3];
    if (neutral && foe.state !== 'ko' && foe.state !== 'knockdown' && this.brawlCd <= 0) {
      if (moves.SP3 && cost3 && me.meter >= cost3 && dist < 132) {
        this.brawlCd = 20 + (ai.superGap || 0);
        this.press('P');
        this.press('H');
        this.note('SUPER L3 SWEET APPLE ACRES STAMPEDE');
        return;
      }
      if (moves.SP2 && cost2 && me.meter >= cost2 && dist >= 96 && dist <= 210) {
        this.brawlCd = 20 + (ai.superGap || 0);
        this.press('P');
        this.press('M');
        this.note('SUPER L2 ROUND-UP');
        return;
      }
      if (moves.SP1 && cost1 && me.meter >= cost1 && dist <= 140) {
        this.brawlCd = 20 + (ai.superGap || 0);
        this.press('P');
        this.press('L');
        this.note('SUPER L1 APPLE HEADBUTT');
        return;
      }
    }

    // ---- apple toss from range: never spend the last apple at long range.
    const tossId = ai.toss && moves[ai.toss] ? ai.toss : '236S';
    if (moves[tossId] && neutral && dist > 170 && this.brawlCd <= 0 && this.brawlRangeCd <= 0 && !this.brawlNeedClose && me.resource >= keep + 1) {
      this.brawlCd = 22 + Math.floor(Math.random() * 14);
      this.brawlRangeCd = 45;
      this.brawlNeedClose = true;
      this.press('S');
      this.note(`APPLE TOSS (APPLES ${Math.floor(me.resource)})`);
      return;
    }

    // ---- footsies: close the gap, then start a chain.
    const pref = Array.isArray(ai.preferredRange) ? ai.preferredRange : [32, 84];
    const hi = pref[1] === undefined ? 84 : pref[1];
    if (dist > hi) {
      hold(fwd);
      return;
    }
    if (this.brawlCd <= 0 && foe.state !== 'ko' && foe.state !== 'knockdown') {
      this.brawlCd = 9 + (ai.attackGap || 0) + Math.floor(Math.random() * 7);
      if (dist > 58) this.press('M');
      else this.press('L');
      this.note(`${dist > 58 ? 'HOOF HOOK' : 'HOOF JAB'} (DIST ${Math.round(dist)}PX)`);
      return;
    }
  }

  // Reads for any CPU facing a pack with `ai.archetype === 'brawler'`: jump
  // an apple toss after a reaction delay and punish a whiffed lasso. Both reads
  // work for any pack whose shot uses `kind: 'apple'` or bounce data and whose
  // move carries `whiffHud`.
  antiBrawlerThink(foeDist) {
    const me = this.me;
    const foe = this.foe;
    const hold = (k) => { if (k) this.held[k] = true; };
    const dir = foe.x >= me.x ? 1 : -1;
    const fwd = dir > 0 ? 'right' : 'left';
    const neutral = me.grounded && (me.state === 'idle' || me.state === 'walk' || me.state === 'crouch');
    if (this.abCd > 0) this.abCd--;

    // ---- apple toss wind-up: wait the reaction delay, then jump the shot.
    const shots = (this.game.projectiles || []).filter(
      (p) => !p.dead && p.owner === foe && p.def && (p.def.kind === 'apple' || p.def.bounceMax !== undefined || p.def.bounceDmg !== undefined)
    );
    const tell = foe.state === 'attack' && foe.grounded && foe.move && foe.move.projectile && !foe.connected && !shots.length &&
      Math.abs(foe.x - me.x) > 90 && Math.abs(foe.x - me.x) < 330;
    if (tell) {
      if (this.abTellMove !== foe.move) {
        this.abTellMove = foe.move;
        this.abTellAt = this.frame + this.reactionOf(foe, 10, 16);
        this.note(`APPLE TOSS WIND-UP (DIST ${Math.round(Math.abs(foe.x - me.x))}PX)`);
      }
      if (this.frame < this.abTellAt) return true;
      if (neutral) {
        this.abTellMove = null;
        this.abTellJumped = foe.move;
        this.press('up');
        this.note('JUMP OVER APPLE TOSS');
        return true;
      }
      return true;
    }
    if (this.abTellMove && !tell) this.abTellMove = null;

    // ---- apple toss inbound: read, wait, jump over it.
    const shot = shots.find((p) => (p.vx || 0) * (me.x - p.x) > 0 && Math.abs(p.x - me.x) < 190 && Math.abs(p.x - me.x) > 24);
    if (!shot) {
      this.abShotSeen = null;
      this.abShotJumped = false;
    } else {
      if (this.abShotSeen !== shot) {
        this.abShotSeen = shot;
        this.abShotReactAt = this.frame + this.reactionOf(foe, 10, 16);
        this.abShotJumped = false;
        this.note(`APPLE TOSS INBOUND (DIST ${Math.round(Math.abs(shot.x - me.x))}PX)`);
      }
      if (!this.abShotJumped && Math.abs(shot.x - me.x) > 44) {
        // Keep the frame while the read is cooking (or while our own move
        // finishes): the generic brain must not wander off mid-read.
        if (this.frame < this.abShotReactAt) return true;
        if (neutral) {
          this.abShotJumped = true;
          this.press('up');
          this.note('JUMP OVER APPLE TOSS');
          return true;
        }
        return true;
      }
    }

    // ---- whiffed lasso: wait for the reaction delay, then walk in and punish.
    const lassoWhiff =
      foe.state === 'attack' && foe.move && foe.move.whiffHud && !foe.connected &&
      foe.moveFrame >= foe.move.startup + foe.move.active;
    if (lassoWhiff) {
      if (this.abLassoSeen !== foe.move) {
        this.abLassoSeen = foe.move;
        this.abLassoReactAt = this.frame + this.reactionOf(foe, 10, 16);
        this.note(`LASSO WHIFF - REACT IN ${Math.max(0, this.abLassoReactAt - this.frame)}F`);
      }
      if (this.frame < this.abLassoReactAt) return true;
      if (!neutral) return true;
      if (foeDist > 96) {
        hold(fwd);
        return true;
      }
      if (this.abCd <= 0) {
        this.abCd = 18;
        this.press(foeDist < 64 ? 'L' : 'H');
        this.note('PUNISH WHIFFED LASSO');
        return true;
      }
      return true;
    } else if (this.abLassoSeen) {
      this.abLassoSeen = null;
    }
    return false;
  }

  gateCatchMove() {
    const id = this.gateId;
    const me = this.me;
    if (!id || !me || !me.char.moves) return null;
    const def = me.stanceDef ? me.stanceDef() : null;
    const vid = (def && def.variants && def.variants[id]) || id;
    const m = me.char.moves[vid];
    return m && m.catch ? m : null;
  }

  // ---------------------------------------------------------------- input api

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
    this.buf[name] = this.frame + 3;
  }

  // Scripted motion input: hold the listed keys on the press frame, then keep
  // one direction for a few more frames so the special comes out as intended.
  holdKeys(button, dirs, keepDir, keepFrames) {
    for (const d of dirs || []) if (d) this.held[d] = true;
    if (keepDir) {
      this.holdDir = keepDir;
      this.holdTimer = keepFrames || 2;
    }
    this.press(button);
  }

  // Human reaction delay from a pack's `ai.reaction` band, in frames.
  reactionOf(f, lo = 10, hi = 16) {
    const r = f && f.char && f.char.ai && f.char.ai.reaction;
    if (Array.isArray(r) && r.length === 2) return Math.round(r[0] + Math.random() * (r[1] - r[0]));
    return lo + Math.floor(Math.random() * (hi - lo + 1));
  }

  // ---------------------------------------------------------------- zoner brain
  // CPU for a pack with a floating companion and `ai.archetype === 'zoner'`.
  // Everything comes from data: the hold special, the blink, the air-only
  // anti-air, the barrier, the shot-list super, the field super and the live
  // beam. A pack without these blocks never enters here.
  zonerThink() {
    const me = this.me;
    const foe = this.foe;
    const game = this.game;
    const moves = me.char.moves || {};
    const dist = Math.abs(foe.x - me.x);
    const dir = foe.x >= me.x ? 1 : -1;
    const fwd = dir > 0 ? 'right' : 'left';
    const back = dir > 0 ? 'left' : 'right';
    const hold = (k) => { this.held[k] = true; };
    const R = this.reactionOf(me);
    const mana = me.resource === undefined ? 100 : me.resource;
    if (this.cooldown > 0) this.cooldown--;
    if (this.zCd > 0) this.zCd--;

    // ---- live beam in progress: aim the band and release early if the foe left it.
    const beam = ((game.liveSupers && game.liveSupers.items) || []).find((it) => it && it.isBeam && !it.done && it.owner === me);
    if (beam) {
      if (beam.phase === 'beam') {
        const c = beam.aimCenter;
        const half = beam.thicknessAt(beam.phaseFrame) / 2;
        const foeY = (foe.y || 0) + 30;
        const ahead = (foe.x - beam.bookPoint().x) * me.facing > 0;
        const inBand = ahead && foeY >= c - half - 4 && foeY <= c + half + 4 && foe.state !== 'ko';
        if (foeY < c - 2) hold('down');
        else if (foeY > c + 2) hold('up');
        if (!inBand && beam.phaseFrame >= beam.def.earlyRelease.after + 4 && this.cooldown <= 0) {
          this.press('S');
          this.cooldown = 12;
          this.note('BEAM EARLY RELEASE - FOE LEFT THE BAND');
        }
      }
      return;
    }
    if (me.state === 'charge') return;
    if (me.state === 'attack') {
      if (foe.state === 'attack' && foe.move && foe.move.dmg > 0 && dist < 140) hold(back);
      return;
    }
    if (me.state === 'dizzy' || me.state === 'hitstun' || me.state === 'blockstun' || me.state === 'launched') return;
    if (!(me.state === 'idle' || me.state === 'walk' || me.state === 'crouch')) return;

    const foeDown = foe.state === 'knockdown' || (foe.state === 'launched' && foe.y > 20);
    const foeAir = !foe.grounded || (foe.y || 0) > 16;
    const nearWall = me.x < 90 || me.x > STAGE_W - 90;

    // ---- barrier against a projectile in flight, after a reaction delay.
    const incoming = (game.projectiles || []).find((p) => !p.dead && p.owner === foe && p.def && p.def.dmg > 0 && Math.abs(p.x - me.x) < 150);
    if (incoming && moves['412S'] && !me.barrier && mana >= 25 && this.zCd <= 0) {
      if (this.zBarrierFor !== incoming) {
        this.zBarrierFor = incoming;
        this.zBarrierAt = this.frame + R;
      }
      if (this.frame >= this.zBarrierAt) {
        this.holdKeys('S', [back], back, 2);
        this.zCd = 24;
        this.cooldown = 20;
        this.zBarrierFor = null;
        this.note('ARCANE BARRIER vs PROJECTILE');
        return;
      }
    }
    // ---- block a swing or a projectile when close.
    if (foe.state === 'attack' && foe.move && foe.move.dmg > 0 && !foe.move.projectile && dist < 140) {
      hold(back);
      if (foe.move.guard === 'low') hold('down');
      return;
    }
    if (incoming && dist < 150) {
      hold(back);
      return;
    }

    // ---- levitate only on a read jumper: delayed, rolled once per jump.
    if (foeAir && foe.y > 24 && dist < 110 && moves['623S'] && mana >= 15 && !foeDown) {
      if (this.zJumpReadFor !== foe) {
        this.zJumpReadFor = foe;
        this.zJumpReadAt = this.frame + R + 2;
        this.zJumpReadGo = Math.random() < 0.45 + (this.level - 1) * 0.15;
      }
      if (this.zJumpReadGo && this.frame >= this.zJumpReadAt && this.zCd <= 0) {
        this.holdKeys('S', [fwd], fwd, 3);
        this.zCd = 30;
        this.cooldown = 26;
        this.zJumpReadGo = false;
        this.note(`LEVITATE READ (FOE AIR ${Math.round(foe.y)}PX)`);
        return;
      }
    } else if (!foeAir) {
      this.zJumpReadFor = null;
    }

    // ---- teleport away from corner pressure (down + S, then hold forward so
    // the blink picks the held direction; down-forward + S is the missile).
    if (nearWall && dist < 120 && !foeDown && moves['214S'] && mana >= 20 && me.blinkCharges > 0 && this.zCd <= 0 && Math.random() < 0.5 && (foe.state === 'attack' || dist < 95 || Math.abs(foe.vx || 0) > 0.6)) {
      this.holdKeys('S', ['down'], fwd, 2);
      this.zCd = 40;
      this.cooldown = 30;
      this.note('TELEPORT OUT OF CORNER PRESSURE');
      return;
    }

    // ---- drained: no spells, so retreat and guard.
    if (me.drainedTimer > 0) {
      if (dist < 170) hold(back);
      else if (dist > 300) hold(fwd);
      return;
    }

    // ---- supers: the finisher first (supers cost no mana, so the mana floor
    // does not gate it), then SP1/SP2. While the meter is high the CPU mostly
    // saves for SP3 instead of spending it on the cheaper supers.
    const floor = me.char.ai.manaFloor === undefined ? 40 : me.char.ai.manaFloor;
    if (this.cooldown <= 0) {
      const sp3 = moves.SP3;
      const sp2 = moves.SP2;
      const sp1 = moves.SP1;
      if (me.meter >= 300 && sp3 && (foeDown || dist > 380) && Math.random() < 0.5) {
        this.press('P');
        this.press('H');
        this.cooldown = 60;
        this.note(`SP3 ${foeDown ? 'ON KNOCKDOWN' : `AT LONG RANGE (${Math.round(dist)}PX)`}`);
        return;
      }
      if (mana > floor && me.meter < 300) {
        const save = me.meter >= 200 ? 0.1 : 0.32;
        if (me.meter >= 200 && sp2 && dist > 120 && dist < 420 && Math.random() < save) {
          this.press('P');
          this.press('M');
          this.cooldown = 46;
          this.note('SP2 GRAVITY WELL');
          return;
        }
        if (me.meter >= 100 && sp1 && dist > 140 && dist < 360 && !foeDown && Math.random() < save) {
          this.press('P');
          this.press('L');
          this.cooldown = 40;
          this.note('SP1 STAR BARRAGE');
          return;
        }
      }
    }

    // ---- magic missile: charged on a turtle, tap otherwise.
    const missile = moves['236S'];
    if (missile && this.cooldown <= 0 && this.zCd <= 0 && dist > 150 && !foeDown && mana >= 8) {
      const turtle = foe.state === 'blockstun' || foe.state === 'crouch' || (foe.blockHeld && dist > 200);
      const charge = turtle && moves['236S_CH'] && mana >= 16 && Math.random() < 0.55;
      if (charge) {
        this.holdKeys('S', ['down', fwd], fwd, 3);
        this.holdBut = 'S';
        this.holdButTimer = 15 + R;
        this.holdDir = fwd;
        this.holdTimer = 5;
        this.cooldown = 44;
        this.zCd = 22;
        this.note('CHARGED MAGIC MISSILE ON TURTLE');
        return;
      }
      if (Math.random() < 0.5) {
        this.holdKeys('S', ['down', fwd], fwd, 3);
        this.cooldown = 24;
        this.note('MAGIC MISSILE');
        return;
      }
    }

    // ---- normals at close range (clean, medium range, not fast).
    if (dist < 96 && this.cooldown <= 0) {
      if (dist < 62) {
        this.press('L');
        this.cooldown = 16;
        this.note('PAGE FLICK');
        return;
      }
      this.press('M');
      this.cooldown = 22;
      this.note('BOOK CROSS');
      return;
    }

    // ---- spacing: keep the preferred range.
    const pref = me.char.ai.preferredRange || [230, 420];
    if (dist < pref[0]) hold(back);
    else if (dist > pref[1]) hold(fwd);
  }

  // ------------------------------------------------------------ anti-zoner reads
  // Reaction reads for any CPU fighting a companion spell pack: attack her
  // during the beam charge, block or leave the band, burst out, punish a
  // drained caster or a teleport. Every read waits a human reaction delay.
  antiZonerThink() {
    const me = this.me;
    const foe = this.foe;
    const game = this.game;
    const dist = Math.abs(foe.x - me.x);
    const dir = foe.x >= me.x ? 1 : -1;
    const fwd = dir > 0 ? 'right' : 'left';
    const back = dir > 0 ? 'left' : 'right';
    const hold = (k) => { this.held[k] = true; };
    if (this.cooldown > 0) this.cooldown--;
    const R = this.reactionOf(foe);
    const neutral = me.state === 'idle' || me.state === 'walk' || me.state === 'crouch' || me.state === 'blockstun';

    const beam = ((game.liveSupers && game.liveSupers.items) || []).find((it) => it && it.isBeam && !it.done && it.owner === foe);
    if (beam) {
      if (this.azSeenBeam !== beam) {
        this.azSeenBeam = beam;
        this.azBeamReactAt = this.frame + R;
        this.azBeamAct = Math.random() < 0.5 ? 'block' : 'jump';
      }
      if (this.frame < this.azBeamReactAt) return true;
      if (beam.phase === 'charge' || beam.phase === 'telegraph') {
        if (dist < 150 && neutral && this.cooldown <= 0) {
          hold(fwd);
          this.press(dist < 70 ? 'L' : 'M');
          this.cooldown = 14;
          this.note('ATTACK TWILIGHT DURING THE BEAM CHARGE');
          return true;
        }
        if (neutral) {
          if (dist > 150) hold(fwd);
          if (beam.phase === 'telegraph' && this.azBeamAct === 'block') hold(back);
          return true;
        }
        return false;
      }
      if (beam.phase === 'beam') {
        if (me.state === 'hitstun' || me.state === 'launched') {
          if (!me.superHit && me.canSpendDrive && me.canSpendDrive(TUNE.burstCost) && this.cooldown <= 0) {
            this.press('D');
            this.cooldown = 20;
            this.note('BURST OUT OF THE BEAM');
            return true;
          }
          return false;
        }
        if (neutral && this.azBeamAct === 'block') {
          hold(back);
          const c = beam.aimCenter;
          const half = beam.thicknessAt(beam.phaseFrame) / 2;
          if ((me.y || 0) + 30 > c - half + 12) hold('down');
          return true;
        }
        if (neutral && this.azBeamAct === 'jump') {
          if (beam.aimCenter > 74) hold('down');
          else if (me.grounded) {
            this.press('up');
            this.azBeamAct = 'block';
          }
          return true;
        }
      }
      return false;
    }
    this.azSeenBeam = null;

    // ---- punish drained Twilight: rush in and press a button.
    if (foe.drainedTimer > 0) {
      if (this.azDrainReactAt <= 0) this.azDrainReactAt = this.frame + R;
      if (this.frame < this.azDrainReactAt) return false;
      if (neutral && this.cooldown <= 0) {
        if (dist > 70) {
          hold(fwd);
          return true;
        }
        this.press(this.level >= 2 ? 'M' : 'L');
        this.cooldown = 12;
        this.azDrainReactAt = this.frame + 30;
        this.note('PUNISH DRAINED CASTER');
        return true;
      }
      return false;
    }
    this.azDrainReactAt = 0;

    // ---- punish a teleport: attack the landing after a reaction delay.
    if (foe.state === 'attack' && foe.move && foe.move.blink) {
      if (this.azTeleSeen !== foe.move) {
        this.azTeleSeen = foe.move;
        this.azTeleReactAt = this.frame + R;
      }
      if (this.frame < this.azTeleReactAt) return false;
      if (neutral && this.cooldown <= 0) {
        if (dist > 120) {
          hold(fwd);
          return true;
        }
        this.press('M');
        this.cooldown = 14;
        this.note('PUNISH TELEPORT');
        return true;
      }
      return false;
    }
    this.azTeleSeen = null;
    return false;
  }

  // ---------------------------------------------------------------- thinking

  update() {
    this.frame++;
    this.held = {};
    if (this.holdTimer > 0) {
      this.held[this.holdDir] = true;
      this.holdTimer--;
    }
    if (this.holdButTimer > 0) {
      this.held[this.holdBut] = true;
      this.holdButTimer--;
      if (this.holdButTimer <= 0) this.holdBut = null;
    }
    const me = this.me;
    const foe = this.foe;
    if (!me || !foe) return;
    if (me.state === 'ko' || this.game.mode !== 'fight' || this.game.cinematic) return;

    const foeDist = Math.abs(foe.x - me.x);
    const foeDir = foe.x >= me.x ? 1 : -1;
    const prevMeState = this.lastMeState || '';
    this.lastMeState = me.state;

    // Brawler packs: close-range CPU brain and anti-brawler reads, data-gated.
    // These run before the zoner/gunner/parkour reads so a brawler CPU always
    // keeps its own brain, and any CPU facing her reads her toss and lasso.
    if (this.brawler) return this.brawlerThink();
    if (this.foeBrawler && this.antiBrawlerThink(foeDist)) return;
    // Magazine packs: the CPU gunner (or an opponent facing one) runs its own
    // read. Packs without `ammo` never enter here and keep the old flow.
    if (this.gunner) return this.gunnerThink();
    if (this.foeGunner && this.antiGunnerThink(foeDist)) return;
    // Companion spell packs: zoner CPU and anti-zoner reads, data-gated.
    if (this.zoner) return this.zonerThink();
    if (this.foeZoner && this.antiZonerThink()) return;
    if (this.parkour) return this.parkourThink();
    if (this.foeParkour && this.antiParkourThink(foeDist)) return;

    // Read a new enemy swing once, after a human-like delay. Blocking and
    // reversals use this read, so the CPU cannot answer a button on frame one
    // or roll a fresh chance on every frame the attack is out.
    const lvl = this.level - 1;
    const swing = foe.state === 'attack' && foe.move && foe.move.dmg > 0 && !foe.move.projectile;
    if (!swing) {
      this.swingLive = false;
      this.swingMove = null;
    } else if (!this.swingLive || foe.move !== this.swingMove) {
      this.swingLive = true;
      this.swingMove = foe.move;
      this.swingReactAt = this.frame + Math.max(4, 8 - lvl * 2) + Math.floor(Math.random() * 5);
      // A slow heavy swing is easier to read than a fast jab.
      const slowRead = (foe.move.startup || 0) >= 11 ? 0.35 : 0;
      this.swingBlock = Math.random() < 0.32 + lvl * 0.14 + slowRead;
      this.swingGuard = Math.random() < 0.4 + lvl * 0.12;
    }

    // Dolls are targets too. The CPU looks for the nearest live doll of its
    // foe, and a close one becomes the thing to hit: a doll has no guard, so
    // one clean hit spends its life. A far doll is left alone.
    let doll = null;
    let dollDist = 100 + (this.level - 1) * 24;
    for (const d of this.foe.familiars || []) {
      if (d.dead) continue;
      // A fighter always faces its foe, so only a doll on that side is in reach
      // of a swing. A doll behind the CPU is left for the foe's own pushback.
      if ((d.x - me.x) * (foe.x - me.x) <= 0) continue;
      const dd = Math.abs(d.x - me.x);
      // The human stays the first concern when it stands closer than the doll.
      if (dd < dollDist && dd < foeDist + 24) {
        dollDist = dd;
        doll = d;
      }
    }
    // A posted spirit is a real threat and a real target. It is not a doll,
    // but it has the same hurtbox rules while it is away from its owner.
    let posted = null;
    let postedDist = 150;
    for (const d of this.foe.familiars || []) {
      if (d.dead || d.kind !== 'spirit' || d.state !== 'posted') continue;
      const dd = Math.abs(d.x - me.x);
      if (dd < postedDist) {
        postedDist = dd;
        posted = d;
      }
    }
    if (posted) {
      doll = posted;
      dollDist = postedDist;
      trace.log('AI', 'TARGET POSTED PHANTOM');
    }
    // Enemy plants are real targets. A growing garden is the main threat, so a
    // CPU rival steps in and breaks the plants it can reach, but it never
    // chases a plant behind itself and never walks into Morning Glory range.
    if (foe.char.entities && !doll && (this.game.entities || []).length) {
      const foePlants = this.game.entities.filter((e) => e.owner === foe && !e.wave && !e.dead && e.stage !== 'seed');
      const blooms = foePlants.filter((e) => e.stage === 'bloom').length;
      let best = null;
      let bestScore = 1e9;
      for (const e of foePlants) {
        // Only plants on the foe's side are on the way in.
        if ((e.x - me.x) * (foe.x - me.x) <= 0) continue;
        const dd = Math.abs(e.x - me.x);
        // A bloomed Morning Glory punishes anyone who walks into its 50px trap.
        if (e.type === 'morningGlory' && e.stage === 'bloom' && dd < 64) continue;
        const prio = e.type === 'sunflower' ? 70 : e.type === 'spiderLily' ? 50 : e.type === 'morningGlory' ? 16 : 30;
        const score = dd - prio - (e.stage === 'sprout' ? 24 : 0);
        if (score < bestScore) {
          bestScore = score;
          best = e;
        }
      }
      const worthIt = foe.state !== 'seated' && foe.state !== 'ko' && (foePlants.length >= 2 || blooms >= 1 || (this.level >= 2 && foePlants.length >= 1));
      if (best && worthIt && Math.abs(best.x - me.x) < 240) {
        doll = best;
        dollDist = Math.abs(best.x - me.x);
        trace.log('AI', `TARGET PLANT ${best.type} (${foePlants.length} UP, ${blooms} BLOOM)`);
      }
    }
    // Mirages are bait: the AI never targets them and never swings at them.

    const target = doll || foe;
    const dist = Math.abs(target.x - me.x);
    const dir = target.x >= me.x ? 1 : -1;
    const fwd = dir > 0 ? 'right' : 'left';
    const back = foeDir > 0 ? 'left' : 'right';

    if (this.cooldown > 0) this.cooldown--;
    if (this.gateCd > 0) this.gateCd--;
    if (this.shiftLock > 0) this.shiftLock--;

    // Throw tech: L pressed inside the tech window, after a short reaction
    // delay and on a level-based guess.
    if (me.state === 'grabbed') {
      if (me.throwTechWindow > 0) {
        if (me.grabbedBy !== this.techHolder || this.techAt < 0) {
          this.techHolder = me.grabbedBy;
          const delay = Math.max(1, 4 - (this.level - 1)) + Math.floor(Math.random() * 3);
          this.techAt = this.frame + delay;
          this.techGo = Math.random() < 0.35 + (this.level - 1) * 0.2;
          trace.log('AI', `GRABBED - TECH READ IN ${delay}F`);
        }
        if (this.techGo && this.frame >= this.techAt && me.throwTechWindow > 0) {
          this.techGo = false;
          this.techAt = -1;
          this.press('L');
          trace.log('AI', 'THROW TECH');
          return;
        }
      }
      return;
    }
    if (this.techHolder && me.state !== 'grabbed') {
      this.techHolder = null;
      this.techAt = -1;
      this.techGo = false;
    }

    // ---- Live super counterplay. A pack with a live Level 3 puts a real-time
    // threat on the field. The CPU reads it after a short delay and reacts.
    const supers = (this.game.liveSupers && this.game.liveSupers.items) || [];
    const foeSuper = supers.find((ls) => ls.owner === foe && !ls.done) || null;
    if (foeSuper !== this.superSeen) {
      this.superSeen = foeSuper;
      this.superJumpedFor = null;
      this.ringTraceFor = null;
      this.superReactAt = this.frame + 6 + Math.floor(Math.random() * 8);
    }
    // Own live super: hold the charge, but release early once two hits have
    // been absorbed, so a third blow does not break the orb.
    const myCharge = me.liveSuperCharge || null;
    if (me.state === 'charge' && (myCharge || me.liveSuperFlash)) {
      if (
        myCharge && myCharge.phase === 'charge' &&
        myCharge.charge >= myCharge.minCharge && myCharge.chargeAbsorbed >= 2
      ) {
        this.press('S');
        trace.log('AI', `LIVE SUPER EARLY RELEASE (${myCharge.chargeAbsorbed} ABSORBED)`);
      }
      return;
    }
    if (foeSuper && this.frame >= this.superReactAt) {
      if (foeSuper.phase === 'charge') {
        // The charge has armor for two hits. A throw breaks it at once, and a
        // third single hit breaks it too.
        const neutralNow = (me.state === 'idle' || me.state === 'walk' || me.state === 'crouch') && me.grounded;
        if (neutralNow && this.cooldown <= 0 && foeDist < 92) {
          if (this.throwId && foeDist <= this.throwRange + 12) {
            this.cooldown = 26;
            this.holdKeys('S', ['down', fwd], 'down', 2);
            trace.log('AI', 'LIVE SUPER CHARGE - COMMAND THROW');
            return;
          }
          this.cooldown = 10;
          this.press(dist < 70 ? 'M' : 'H');
          trace.log('AI', 'ATTACK THE LIVE SUPER CHARGE');
          return;
        }
      } else if (foeSuper.phase === 'tracking') {
        // The ring locks where the foe stood. Run for the nearest safe side;
        // near the end of the lock, hop so the blast passes underneath.
        const def = foeSuper.def || {};
        const radius = def.radius || 130;
        const shock = def.shockRadius || radius + 50;
        const tx = foeSuper.targetX;
        const need = shock + 20;
        const lo = WALL + 6;
        const hi = STAGE_W - WALL - 6;
        const leftOk = tx - need >= lo;
        const rightOk = tx + need <= hi;
        let side;
        if (leftOk && rightOk) side = me.x <= tx ? tx - need : tx + need;
        else if (leftOk) side = tx - need;
        else if (rightOk) side = tx + need;
        else side = me.x < tx ? lo : hi;
        const away = side >= me.x ? 'right' : 'left';
        if (me.grounded && (me.state === 'idle' || me.state === 'walk' || me.state === 'crouch')) {
          const lockEnd = (def.trackFrames || 60) + (def.lockFrames || 30);
          if (foeSuper.phaseFrame >= lockEnd - 16 && this.superJumpedFor !== foeSuper && Math.abs(me.x - tx) <= radius) {
            this.superJumpedFor = foeSuper;
            this.held[away] = true;
            this.press('up');
            trace.log('AI', 'LIVE SUPER RING - JUMP OUT');
            return;
          }
          this.held[away] = true;
          if (this.ringTraceFor !== foeSuper) {
            this.ringTraceFor = foeSuper;
            trace.log('AI', 'LIVE SUPER RING - RUN OUT');
          }
          return;
        }
      }
    }

    // Read a throw attempt. A command throw loses to a jump, so the CPU hops
    // out after a short reaction when it can; a tech is pressed in the window.
    const foeThrowMove = foe.state === 'attack' && foe.move && foe.move.throw ? foe.move : null;
    if (!foeThrowMove) {
      this.foeThrowLive = false;
      this.foeThrowMove = null;
    } else if (!this.foeThrowLive || this.foeThrowMove !== foeThrowMove) {
      this.foeThrowLive = true;
      this.foeThrowMove = foeThrowMove;
      const delay = Math.max(1, 3 - (this.level - 1)) + Math.floor(Math.random() * 2);
      this.throwJumpAt = this.frame + delay;
      this.throwJumpGo = Math.random() < 0.45 + (this.level - 1) * 0.15;
      trace.log('AI', `THROW READ - REACT IN ${delay}F`);
    }
    if (
      foeThrowMove && this.throwJumpGo && me.grounded &&
      (me.state === 'idle' || me.state === 'walk' || me.state === 'crouch') &&
      this.frame >= this.throwJumpAt && this.frame <= this.throwJumpAt + 6 &&
      foeDist <= (foeThrowMove.throw.range || 48) + 18
    ) {
      this.throwJumpGo = false;
      this.held[back] = true;
      this.press('up');
      trace.log('AI', 'JUMP OUT OF THROW RANGE');
      return;
    }

    // A block that just ended leaves a short opening: a slow special that was
    // blocked at close range is still in recovery.
    if (prevMeState === 'blockstun') this.blockedUntil = this.frame + 8;

    // Punish the recovery of a whiffed or blocked command throw or stomp.
    if (
      foe.state === 'attack' && foe.move && isSlowSpecial(foe.move) &&
      foe.moveFrame >= foe.move.startup + (foe.move.active || 0) &&
      (!foe.connected || this.frame <= this.blockedUntil) &&
      me.grounded &&
      (me.state === 'idle' || me.state === 'walk' || me.state === 'crouch')
    ) {
      const afterBlock = foe.connected;
      const endFrame = foe.move.startup + (foe.move.active || 0) + (foe.move.recovery || 0);
      if (foeDist <= 96 && endFrame - foe.moveFrame >= 6) {
        this.cooldown = 14;
        this.held.down = true;
        this.press(foeDist < 58 ? 'L' : afterBlock ? 'M' : 'H');
        trace.log('AI', afterBlock ? 'PUNISH BLOCKED SPECIAL' : 'PUNISH WHIFFED SPECIAL');
        return;
      }
      if (foeDist <= 170) {
        this.held[fwd] = true;
        return;
      }
    }

    // A blocked normal that still has recovery left is free to punish too.
    if (
      this.frame <= this.blockedUntil && foe.state === 'attack' && foe.move &&
      me.grounded &&
      (me.state === 'idle' || me.state === 'walk' || me.state === 'crouch')
    ) {
      const endFrame = foe.move.startup + (foe.move.active || 0) + (foe.move.recovery || 0);
      if (foeDist <= 96 && endFrame - foe.moveFrame >= 6) {
        this.cooldown = 12;
        this.press(foeDist < 58 ? 'L' : 'M');
        trace.log('AI', 'PUNISH BLOCKED ATTACK');
        return;
      }
    }

    // A whiffed normal in recovery is also open. Multi-hit moves, supers and
    // throws keep their own rules and are not punished here.
    if (
      foe.state === 'attack' && foe.move && !isSlowSpecial(foe.move) &&
      !(foe.move.hits && foe.move.hits.length) && !foe.move.multi && !foe.move.liveSuper &&
      foe.moveFrame >= foe.move.startup + (foe.move.active || 0) && !foe.connected &&
      me.grounded &&
      (me.state === 'idle' || me.state === 'walk' || me.state === 'crouch')
    ) {
      const endFrame = foe.move.startup + (foe.move.active || 0) + (foe.move.recovery || 0);
      if (foeDist <= 96 && endFrame - foe.moveFrame >= 6) {
        this.cooldown = 10;
        this.held.down = true;
        this.press(foeDist < 58 ? 'L' : 'H');
        trace.log('AI', 'PUNISH WHIFFED ATTACK');
        return;
      }
      if (foeDist <= 170) {
        this.held[fwd] = true;
        return;
      }
    }

    // Ground waves are low projectiles: crouch-blocking one keeps the CPU on
    // the ground, so a stomp chain cannot catch it in the air or on landing.
    for (const p of this.game.projectiles || []) {
      const wdef = p.def || {};
      if (p.dead || p.owner !== foe || wdef.kind !== 'wave' || wdef.groundedOnly === false) continue;
      const dx = me.x - p.x;
      const coming = p.vx ? dx * p.vx > 0 : true;
      const range = 96;
      if (!coming || Math.abs(dx) > range || Math.abs(dx) < 4) continue;
      if (me.state !== 'idle' && me.state !== 'walk' && me.state !== 'crouch' && me.state !== 'blockstun') continue;
      if (!me.grounded) continue;
      if (!this.lowBlockLogged) {
        this.lowBlockLogged = true;
        trace.log('AI', 'BLOCK LOW WAVE');
      }
      this.held.down = true;
      this.held[back] = true;
      return;
    }
    this.lowBlockLogged = false;

    // A phantom sweep is a travelling hit. Step out of its path: jump it or
    // walk away, instead of standing in the line.
    for (const d of this.foe.familiars || []) {
      if (d.dead || d.kind !== 'spirit' || d.state !== 'sent' || d.sentKind !== 'sweep') continue;
      const towardMe = (d.targetX - d.x) * (me.x - d.x) > 0;
      if (!towardMe || Math.abs(d.x - me.x) > 150) continue;
      trace.log('AI', 'AVOID SWEEP');
      if (me.grounded && Math.random() < 0.45) {
        this.press('up');
        return;
      }
      this.held[back] = true;
      return;
    }

    // ---- Garden pack CPU. Data-driven: only a pack with `entities` runs this.
    // It keeps distance, glides away when rushed, plants only in safe moments,
    // picks the seed that answers the foe, rings Tea Bell when blooms cover
    // the foe, and picnics only when the foe is far and two plants are up.
    const gardenDef = me.char.entities || null;
    if (gardenDef && gardenDef.types) {
      const order = gardenDef.order || Object.keys(gardenDef.types);
      const moves = me.char.moves || {};
      const findMove = (pred) => Object.keys(moves).find((id) => moves[id] && pred(moves[id]));
      const chooseId = findMove((m) => m.chooseSeed);
      const sowId = findMove((m) => m.sow);
      const bellId = findMove((m) => m.commandAll && m.cooldown);
      const picnicId = findMove((m) => m.seat);
      const parryId = moves['623S'] ? '623S' : null;
      const myEnts = ((this.game.entities) || []).filter((e) => e.owner === me && !e.wave && !e.dead);
      const blooms = myEnts.filter((e) => e.stage === 'bloom');
      const inNeutral = (me.state === 'idle' || me.state === 'walk' || me.state === 'crouch') && me.grounded;
      const foeBusy = foe.state === 'attack' && foe.move && foe.move.dmg > 0 && foeDist < 130;
      const foeRushing = foe.state === 'dash' || foe.state === 'airdash' || foeBusy || foeDist < 92;
      if (this.gardenThinkCd > 0) this.gardenThinkCd--;
      // Stand up out of the picnic as soon as the foe closes in.
      if (me.state === 'seated' && me.stateFrame >= 10 && foeDist < 210) {
        this.held[back] = true;
        trace.log('AI', 'LEAVE PICNIC - FOE CLOSE');
        this.gardenThinkCd = 4;
        return;
      }
      // Reversal: 623S after a slow swing is read, as a wake-up and post-block
      // guess when the foe stands close, or as an approach read on a foe that
      // walks straight in. It is a risky read, not a reaction to every button,
      // so fast pokes and blockstrings beat it.
      const readReversal = foe.state === 'attack' && foe.move && foe.move.dmg > 0 && foeDist < 88 && this.frame >= this.swingReactAt && this.swingGuard;
      const recovered = inNeutral && foeDist < 92 && (prevMeState === 'blockstun' || prevMeState === 'hitstun' || prevMeState === 'knockdown' || prevMeState === 'launched');
      const guessReversal = recovered && Math.random() < 0.45 + lvl * 0.1;
      // A foe walking straight in is an approach read: sometimes meet it with
      // 623S, at most once every 30 frames, instead of only backing off.
      let rushReversal = false;
      if (inNeutral && this.gateCd <= 0 && this.frame >= this.rushGuessAt && foeDist < 120 && foeDist > 48 && foe.state === 'walk' && (foe.x - me.x) * foe.facing < 0) {
        this.rushGuessAt = this.frame + 30;
        rushReversal = Math.random() < 0.55 + lvl * 0.05;
      }
      if (parryId && inNeutral && this.gateCd <= 0 && (readReversal || guessReversal || rushReversal)) {
        this.gateCd = 90;
        this.held[fwd] = true;
        this.holdDir = fwd;
        this.holdTimer = 3;
        this.press('S');
        trace.log('AI', 'YUUKA 623S REVERSAL (SWING READ)');
        return;
      }
      // Glide away when the foe jumps in or closes in while she is airborne.
      if (!me.grounded && me.state === 'air' && me.char.glide && me.vy <= 0 && me.glideLeft > 10 && foeDist < 160 && (foe.state === 'attack' || !foe.grounded)) {
        this.held.up = true;
        this.held[back] = true;
        trace.log('AI', 'GLIDE AWAY');
        return;
      }
      if (this.gardenThinkCd > 0) return;
      // Seed choice: Morning Glory against a walker or dasher, Rose against a
      // jumper, Sunflower at long range, Spider Lily as a trap near the corner.
      let want = null;
      if (!foe.grounded || foe.state === 'jump') want = 'rose';
      else if (foe.state === 'dash' || foe.state === 'airdash' || (foe.state === 'walk' && foeDist < 160)) want = 'morningGlory';
      else if (foeDist > 240) want = 'sunflower';
      else if (foe.x < 200 || foe.x > 1080) want = 'spiderLily';
      if (want && !order.includes(want)) want = null;
      const curIdx = ((me.seedIndex || 0) % order.length + order.length) % order.length;
      const wantIdx = want ? order.indexOf(want) : -1;
      const slotMax = gardenDef.slotLimit || 4;
      const canSow = !!sowId && inNeutral && !foeRushing && !foeBusy && myEnts.length < slotMax && foeDist > 100;
      // Only cycle the seed when she is about to plant, not while she is running.
      if (wantIdx >= 0 && curIdx !== wantIdx && chooseId && canSow && this.cooldown <= 0) {
        this.held[back] = true;
        this.holdDir = back;
        this.holdTimer = 3;
        this.press('S');
        this.cooldown = 14;
        this.gardenThinkCd = 2;
        trace.log('AI', `YUUKA SELECT ${want.toUpperCase()} (${foe.grounded ? 'GROUND' : 'AIR'} FOE ${Math.round(foeDist)}PX)`);
        return;
      }
      // Plant only in a safe moment: never while the foe is rushing in.
      if (canSow && this.cooldown <= 0) {
        const lastPlant = myEnts.length >= 1 && foeDist < 200 && Math.random() < 0.6;
        if (myEnts.length < 2 || lastPlant) {
          const far = foeDist > 220;
          // 236S is down-forward + SPECIAL in this engine's input map.
          this.held.down = true;
          this.held[fwd] = true;
          this.holdDir = 'down';
          this.holdTimer = 2;
          this.holdBut = 'S';
          this.holdButTimer = far ? 12 : 3;
          this.press('S');
          this.cooldown = 24 + Math.floor(Math.random() * 16);
          this.gardenThinkCd = 6;
          trace.log('AI', `YUUKA SOW ${order[curIdx]} ${far ? 'FAR' : 'NEAR'} (${myEnts.length}/${slotMax} PLANTS, FOE ${Math.round(foeDist)}PX)`);
          return;
        }
      }
      // Tea Bell when a bloomed flower covers the foe and the bell is ready.
      if (bellId && inNeutral && blooms.length && ((me.cooldowns && me.cooldowns[bellId]) || 0) <= 0 && this.cooldown <= 0) {
        const covered = blooms.some((e) => {
          const atk = e.def.attack || {};
          const d = Math.abs(foe.x - e.x);
          if (atk.trigger === 'proximity') return d <= (atk.range || 60) + 24;
          return d <= (atk.range || 240);
        });
        if (covered && foe.state !== 'ko') {
          this.press('S');
          this.cooldown = 30;
          this.gardenThinkCd = 10;
          trace.log('AI', `YUUKA TEA BELL (${blooms.length} BLOOM READY)`);
          return;
        }
      }
      // Picnic only when the foe is far away and she has at least 2 plants.
      if (picnicId && inNeutral && myEnts.length >= 2 && !foeRushing && foe.state !== 'attack') {
        const need = (moves[picnicId].minFoeDist || 140) + 80;
        if (foeDist > need && this.cooldown <= 0 && Math.random() < 0.6) {
          this.held.down = true;
          this.holdDir = 'down';
          this.holdTimer = 2;
          this.press('S');
          this.cooldown = 36;
          this.gardenThinkCd = 10;
          trace.log('AI', `YUUKA PICNIC (FOE ${Math.round(foeDist)}PX, ${myEnts.length} PLANTS)`);
          return;
        }
      }
      // Supers: SP3 up close, SP1 when two blooms are ready and the bell is down,
      // SP2 at mid range. Each press waits out a short think delay.
      if (inNeutral && !foeBusy && this.cooldown <= 0 && me.meter >= 100) {
        if (me.meter >= 300 && moves['SP3'] && foeDist < 120 && !foeRushing && Math.random() < 0.5) {
          this.press('P');
          this.press('H');
          this.cooldown = 40;
          this.gardenThinkCd = 12;
          trace.log('AI', 'YUUKA SP3 GARDEN PARTY');
          return;
        }
        if (me.meter >= TUNE.superCost[1] && moves['SP1'] && blooms.length >= 2 && ((me.cooldowns && me.cooldowns[bellId]) || 0) > 0 && foeDist < 400 && Math.random() < 0.6) {
          this.press('P');
          this.press('L');
          this.cooldown = 36;
          this.gardenThinkCd = 10;
          trace.log('AI', `YUUKA SP1 FLOWER SEASON (${blooms.length} BLOOMS)`);
          return;
        }
        if (me.meter >= TUNE.superCost[2] && moves['SP2'] && foeDist > 160 && foeDist < 460 && Math.random() < 0.3) {
          this.press('P');
          this.press('M');
          this.cooldown = 44;
          this.gardenThinkCd = 12;
          trace.log('AI', 'YUUKA SP2 GARDEN OVERGROWTH');
          return;
        }
      }
      // Keep distance: walk or jump back when the foe is close and not committed.
      if ((me.state === 'idle' || me.state === 'walk') && foeDist < 130 && !foeBusy) {
        this.held[back] = true;
        trace.log('AI', 'YUUKA KEEP DISTANCE');
        return;
      }
    }

    // A stance pack's own CPU plays the neutral game by data: stay in the home
    // stance, counter close pressure, shift to the timed stance after a
    // knockdown or a blocked hit, and spend qi on held specials.
    const isGatePack = !!(me.char.stances && this.gateId);
    if (isGatePack) {
      const home = this.homeStance;
      const inNeutral = me.state === 'idle' || me.state === 'walk' || me.state === 'crouch';
      const canShiftNow =
        !!this.shiftId &&
        ((me.cooldowns && me.cooldowns[this.shiftId]) || 0) <= 0 &&
        me.stanceTransition <= 0 &&
        this.shiftLock <= 0 &&
        me.state !== 'ko' &&
        me.state !== 'hitstun' &&
        me.state !== 'blockstun' &&
        me.state !== 'launched' &&
        me.state !== 'knockdown' &&
        me.state !== 'frozen' &&
        me.state !== 'grabbed';
      const shiftable = canShiftNow && (inNeutral || (me.state === 'attack' && me.move && me.moveFrame >= me.move.startup));
      const pressShift = (why) => {
        this.shiftLock = 30;
        this.held[back] = true;
        this.holdDir = back;
        this.holdTimer = 3;
        this.press('S');
        trace.log('AI', why);
      };
      // Return home when the timed stance is about to run out or qi is low.
      if (me.stance && me.stance !== home && shiftable) {
        if (me.stanceTimer > 0 && me.stanceTimer <= 60) {
          pressShift(`STANCE ${me.stanceTimer}F LEFT - SHIFT ${String(home).toUpperCase()}`);
          return;
        }
        if (me.resourceMax && me.resource < 10) {
          pressShift(`QI LOW (${Math.round(me.resource)}) - SHIFT ${String(home).toUpperCase()}`);
          return;
        }
      }
      // Counter close pressure in the home stance, but never into a projectile.
      const gate = this.gateCatchMove();
      if (gate && me.stance === home && inNeutral && this.gateCd <= 0) {
        const incoming = (this.game.projectiles || []).some(
          (p) => !p.dead && p.owner === foe && p.vx && (p.x - me.x) * p.vx < 0 && Math.abs(p.x - me.x) < 220
        );
        const meleeThreat =
          foe.state === 'attack' && foe.move && foe.move.dmg > 0 && !foe.move.projectile && foeDist < 92 && !incoming;
        // Counter only after the swing is read and on a level-based guess, so
        // the CPU does not hold Gate Guard against every close button.
        if (meleeThreat && this.frame >= this.swingReactAt && this.swingGuard) {
          this.gateCd = 90;
          this.press('S');
          trace.log('AI', 'CLOSE PRESSURE - GATE GUARD');
          return;
        }
        if (incoming && foeDist < 150) {
          trace.log('AI', 'PROJECTILE INCOMING - NO GATE GUARD');
        }
      }
      // Shift to the timed stance after a knockdown or when the foe blocks.
      if (me.stance === home && shiftable) {
        if (foe.state === 'knockdown') {
          pressShift('FOE KNOCKED DOWN - SHIFT TIGER');
          return;
        }
        if (foe.state === 'blockstun') {
          pressShift('FOE BLOCKING - SHIFT TIGER');
          return;
        }
      }
      // Spend qi on a held special from close-mid range in the timed stance.
      if (
        me.stance && me.stance !== home &&
        inNeutral && me.grounded && me.resource >= 25 &&
        this.cooldown <= 0 && foeDist >= 56 && foeDist <= 150 &&
        Math.random() < 0.2
      ) {
        this.held.down = true;
        this.held[fwd] = true;
        this.holdDir = 'down';
        this.holdTimer = 2;
        this.holdBut = 'S';
        this.holdButTimer = 12;
        this.held.S = true;
        this.press('S');
        this.cooldown = 36;
        trace.log('AI', 'QI SPECIAL - HOLD S FOR QI VERSION');
        return;
      }
    }

    // Against a pack that can catch a hit, read the counter window after a
    // short reaction delay. Once known, never press a mid/high normal into it:
    // use a projectile at range, a low up close, or simply wait it out.
    const foeCatch = foe.state === 'attack' && foe.move && foe.move.catch ? foe.move.catch : null;
    if (!foeCatch) this.gateWinActive = false;
    if (foeCatch) {
      const c = foeCatch;
      const start = c.start === undefined ? foe.move.startup : c.start;
      const end = start + (c.frames || foe.move.active);
      const inWin = foe.moveFrame >= start && foe.moveFrame < end;
      if (inWin && !this.gateWinActive) {
        this.gateWinActive = true;
        const delay = Math.max(5, 13 - (this.level - 1) * 2) + Math.floor(Math.random() * 5);
        this.gateReactAt = this.frame + delay;
        // Not every counter window is punished: the CPU guesses like a player.
        this.gateWinPunish = Math.random() < 0.5 + (this.level - 1) * 0.15;
        trace.log('AI', `COUNTER WINDOW SEEN - REACT IN ${delay}F`);
      } else if (!inWin && this.gateWinActive) {
        this.gateWinActive = false;
      }
      if (inWin && this.frame >= this.gateReactAt && this.gateWinPunish) {
        if (this.frame === this.gateReactAt) trace.log('AI', 'COUNTER WINDOW KNOWN - NO BUTTONS');
        const canAct = (me.state === 'idle' || me.state === 'walk' || me.state === 'crouch') && me.grounded;
        if (canAct && foeDist >= 46 && this.projectileSpecial && ((me.cooldowns && me.cooldowns[this.projectileSpecial]) || 0) <= 0) {
          this.press('S');
          trace.log('AI', 'COUNTER WINDOW - USE PROJECTILE');
          return;
        }
        if (canAct && foeDist < 74 && me.char.moves['2M']) {
          this.held.down = true;
          this.holdDir = 'down';
          this.holdTimer = 2;
          this.press('M');
          trace.log('AI', 'COUNTER WINDOW - USE LOW');
          return;
        }
        if (canAct && foeDist < 74 && me.char.moves['2L']) {
          this.held.down = true;
          this.holdDir = 'down';
          this.holdTimer = 2;
          this.press('L');
          trace.log('AI', 'COUNTER WINDOW - USE LOW');
          return;
        }
        this.held[back] = true;
        return;
      }
    }

    // A spirit pack's own CPU uses the phantom on purpose. These are data
    // checks, not a character id: any pack with a spirit familiar gets them.
    const spirit = (me.familiars || []).find((d) => !d.dead && d.kind === 'spirit');
    if (spirit && me.char.familiars && me.char.familiars.kind === 'spirit') {
      // After a launcher, send the phantom to catch the foe in the air.
      if (me.state === 'attack' && me.move && me.move.launch && me.connected &&
          spirit.state === 'heel' && spirit.pips > 0 && this.cooldown <= 0) {
        this.cooldown = 10;
        this.press('S');
        trace.log('AI', 'SPIRIT CATCH');
        return;
      }
      // A posted phantom strikes on its own, but a manual strike is faster.
      if (spirit.state === 'posted' && spirit.postedBy === 'post' &&
          Math.abs(spirit.x - foe.x) < 70 && this.cooldown <= 0) {
        this.cooldown = 12;
        this.press('S');
        trace.log('AI', 'POST STRIKE');
        return;
      }
      // A sweep that has connected can return for the second hit.
      if (spirit.state === 'posted' && spirit.postedBy === 'sweep' && spirit.hitDone && this.cooldown <= 0) {
        this.cooldown = 12;
        this.press('S');
        trace.log('AI', 'RETURN SLASH');
        return;
      }
      // Neutral sweep at range, on its own cooldown so the CPU mixes it with
      // her sword instead of leaning on it every time the foe is close.
      if (spirit.state === 'heel' && me.grounded && foeDist >= 64 && foeDist <= 180 &&
          foe.state !== 'attack' && this.cooldown <= 0 && Math.random() < 0.2) {
        this.cooldown = 60;
        this.press('S');
        trace.log('AI', 'SPIRIT SWEEP');
        return;
      }
      // Post the phantom at mid range, then recall it when the foe leaves.
      if (spirit.state === 'heel' && foeDist > 90 && foeDist < 190 && this.cooldown <= 0 && Math.random() < 0.25) {
        this.cooldown = 45;
        this.held.down = true;
        this.holdDir = 'down';
        this.holdTimer = 3;
        this.press('S');
        trace.log('AI', 'SPIRIT POST');
        return;
      }
      if (spirit.state === 'posted' && foeDist > 130 && this.cooldown <= 0) {
        this.cooldown = 24;
        this.held.down = true;
        this.holdDir = 'down';
        this.holdTimer = 3;
        this.press('S');
        trace.log('AI', 'SPIRIT RECALL');
        return;
      }
      // Mirage Step is only safe when the foe is not already swinging.
      if (spirit.state === 'heel' && me.grounded && foeDist > 70 && foeDist < 150 &&
          me.mirageDashCd <= 0 && foe.state !== 'attack' && this.cooldown <= 0 && Math.random() < 0.12) {
        this.cooldown = 45;
        this.held[back] = true;
        this.holdDir = back;
        this.holdTimer = 3;
        this.press('S');
        trace.log('AI', 'MIRAGE STEP SAFE');
        return;
      }
    }

    // ---- Resource pack CPU. Data-driven: a pack with a tiered resource gets a
    // gauge plan (gain below a cap, never tip into blackout), a command grab on
    // block and close pressure, a chained stomp against distant or falling
    // foes, and a live Level 3 from far away or on wake-up.
    if (this.tierList && (this.gainMove || this.throwId || this.chainMoveId || this.liveSuperId)) {
      const inNeutral = (me.state === 'idle' || me.state === 'walk' || me.state === 'crouch') && me.grounded;
      // A chained stomp: S inside each chain window continues the series.
      const chainWin =
        me.state === 'attack' && me.move && Array.isArray(me.move.chainWindow) ? me.move.chainWindow : null;
      if (chainWin && me.move !== this.chainMove) {
        this.chainMove = me.move;
        this.chainAsked = false;
      }
      if (
        chainWin && !this.chainAsked &&
        me.moveFrame >= chainWin[0] && me.moveFrame <= chainWin[1] - 2
      ) {
        this.chainAsked = true;
        this.press('S');
        trace.log('AI', 'STOMP CHAIN');
        return;
      }
      if (!chainWin) {
        this.chainMove = null;
        this.chainAsked = false;
      }
      if (inNeutral) {
        const gainReady = !!this.gainMove && ((me.cooldowns && me.cooldowns[this.gainMove]) || 0) <= 0;
        const safeGain = this.gainCeiling > 0 && me.resource + this.gainAmount < this.blackoutAt;
        const foeOut =
          foe.state === 'knockdown' || foe.state === 'hitstun' || foe.state === 'launched' ||
          ((foe.state === 'idle' || foe.state === 'walk' || foe.state === 'crouch' || foe.state === 'blockstun') &&
            foeDist > 200);
        // Gain below 160 and never in reach of blackout.
        if (gainReady && this.cooldown <= 0 && me.resource < 160 && safeGain && foeOut) {
          this.cooldown = 18;
          this.holdKeys('S', [back], back, 3);
          trace.log('AI', `SWIG (BOOZE ${Math.round(me.resource)} TO ${Math.round(me.resource + this.gainAmount)})`);
          return;
        }
        // Live Level 3: far away or straight out of a knockdown.
        const superCost = TUNE.superCost[3] || 300;
        const wakeup = prevMeState === 'knockdown';
        if (
          this.liveSuperId && me.meter >= superCost && this.cooldown <= 0 &&
          foe.state !== 'ko' && (foeDist >= STAGE_W / 3 || wakeup)
        ) {
          this.cooldown = 40;
          this.press('P');
          this.press('H');
          trace.log('AI', `LIVE SUPER LEVEL 3 (${wakeup ? 'WAKE-UP' : 'FAR'})`);
          return;
        }
        // Command grab: on a blocking foe or as close pressure, never on a jumper.
        const grabReach = this.throwRange + (this.tierList.length > 1 && me.resource >= 100 ? 8 : 0);
        const foeHittable =
          foe.grounded && foe.state !== 'knockdown' && foe.state !== 'hitstun' && foe.state !== 'launched';
        const blocking = foe.state === 'blockstun' || foe.blockHeld || foe.autoBlock;
        const closePressure =
          foeDist <= this.throwRange + 6 &&
          (foe.state === 'idle' || foe.state === 'walk' || foe.state === 'crouch' || foe.state === 'attack');
        if (this.throwId && this.cooldown <= 0 && foeHittable && foeDist <= grabReach && (blocking || closePressure)) {
          this.cooldown = 26 + Math.floor(Math.random() * 10);
          this.holdKeys('S', ['down', fwd], 'down', 2);
          trace.log('AI', `COMMAND GRAB (${blocking ? 'ON BLOCK' : 'CLOSE PRESSURE'})`);
          return;
        }
        // Stomp: a ground wave at distant foes and at a jumper coming down.
        if (this.chainMoveId && this.cooldown <= 0 && foe.state !== 'ko') {
          const reach = Math.min(240, this.stompReach * (me.tierMod ? me.tierMod('waveRangeMul', 1) : 1));
          const landing = !foe.grounded && foe.vy < 0 && foe.y < 80 && foeDist < reach;
          const distant = foe.grounded && foeDist >= 96 && foeDist <= reach;
          if (landing || distant) {
            this.cooldown = 24 + Math.floor(Math.random() * 10);
            this.holdKeys('S', ['down'], 'down', 2);
            trace.log('AI', landing ? 'STOMP AT LANDING FOE' : 'STOMP AT DISTANT FOE');
            return;
          }
        }
      }
    }

    // Block a close attack the CPU has read: one roll per swing, after the
    // reaction delay, so it cannot parry every button the player presses.
    if (this.blockTimer > 0) {
      this.blockTimer--;
      this.held[back] = true;
      return;
    }
    if (
      this.swingLive &&
      this.swingBlock &&
      foeDist < 96 &&
      this.frame >= this.swingReactAt &&
      me.grounded &&
      (me.state === 'idle' || me.state === 'walk' || me.state === 'crouch' || me.state === 'blockstun')
    ) {
      this.swingBlock = false;
      this.blockTimer = 14 + Math.floor(Math.random() * 8) + (this.level - 1) * 2;
      this.held[back] = true;
      trace.log('AI', 'BLOCK CLOSE ATTACK');
      return;
    }

    // Panic burst: one decision per stun, after a short beat, and rare on the
    // normal CPU. It no longer rolls every frame, so combos hold.
    if (me.state === 'hitstun') {
      if (!this.burstRolled) {
        this.burstRolled = true;
        this.burstAt = this.frame + 8 + Math.floor(Math.random() * 6);
        this.burstGo =
          !me.superHit &&
          me.canSpendDrive &&
          me.canSpendDrive(TUNE.burstCost) &&
          Math.random() < 0.06 + (this.level - 1) * 0.06;
      }
      if (this.burstGo && this.frame >= this.burstAt && !me.superHit) {
        this.burstGo = false;
        this.press('D');
        trace.log('AI', 'PANIC BURST');
        return;
      }
    } else {
      this.burstRolled = false;
      this.burstGo = false;
    }

    // Airborne: swing on the way down, when a grounded target is in reach.
    if (!me.grounded) {
      if (me.state === 'air' && me.vy <= 0 && me.y < 76 && dist < 56 && Math.random() < 0.3) {
        const b = Math.random() < 0.5 ? 'L' : 'M';
        this.press(b);
        trace.log('AI', `AIR SWING ${b}`);
      }
      return;
    }

    // Walk to the doll or plant and strike it down. A doll that floats high
    // needs a jump first; a Morning Glory is broken from just outside its
    // 50px trigger, so the CPU never walks into the vines.
    if (doll) {
      const isPlant = !!doll.def && !doll.dead && doll.stage !== undefined;
      if (isPlant) {
        const mg = doll.type === 'morningGlory' && doll.stage === 'bloom';
        if (mg && dist < 72) {
          // Poke it from outside the trigger with a long low or a shot.
          if (this.cooldown <= 0 && me.char.moves['2M']) {
            this.cooldown = 16;
            this.held.down = true;
            this.holdDir = 'down';
            this.holdTimer = 2;
            this.press('M');
            trace.log('AI', 'BREAK MORNING GLORY FROM RANGE');
            return;
          }
          this.held[back] = true;
          trace.log('AI', 'HOLD OUTSIDE MORNING GLORY');
          return;
        }
      }
      if (dist > 34) {
        this.held[fwd] = true;
        return;
      }
      if (this.cooldown > 0) return;
      this.cooldown = Math.max(6, 12 - (this.level - 1) * 3) + Math.floor(Math.random() * 8);
      if (doll.y > 62) {
        this.press('up');
        return;
      }
      if (isPlant) trace.log('AI', `BREAK PLANT ${doll.type}`);
      this.press(Math.random() < 0.5 ? 'M' : 'H');
      return;
    }
    // Rush a seated gardener, or one whose garden is almost gone.
    if (foe.char.entities && (foe.state === 'seated' || (((this.game.entities) || []).filter((e) => e.owner === foe && !e.wave && !e.dead).length <= 1))) {
      if (dist > 60) {
        this.held[fwd] = true;
        trace.log('AI', foe.state === 'seated' ? 'RUSH SEATED FOE' : 'RUSH LOW-GARDEN FOE');
        return;
      }
    }

    // Respect a live armor window: one swing is absorbed, then the armored
    // move hits back. Wait for the read, guard the move, then punish it.
    if (
      foe.state === 'attack' && foe.move && foe.move.armor && foeDist < 130 &&
      me.grounded && (me.state === 'idle' || me.state === 'walk' || me.state === 'crouch')
    ) {
      const win = foe.armorWindow(foe.move.armor);
      const endActive = (foe.move.startup || 0) + (foe.move.active || 0);
      const from = win && win.from !== undefined ? win.from : 0;
      const to = win && win.to !== undefined ? Math.min(win.to, endActive) : endActive;
      if (foe.moveFrame <= to + 2 && foe.moveFrame + 10 >= from) {
        if (this.frame >= this.swingReactAt) this.held[back] = true;
        return;
      }
    }

    // Close the gap.
    if (dist > 96) {
      this.held[fwd] = true;
      trace.log('AI', 'WALK IN');
      return;
    }

    if (this.cooldown > 0) {
      if (dist > 62) this.held[fwd] = true;
      return;
    }

    // A higher rival waits less between attacks.
    const rest = (this.level - 1) * 6;
    this.cooldown = Math.max(8, 18 - rest) + Math.floor(Math.random() * Math.max(12, 26 - rest));
    const r = Math.random();

    // A pack that can catch hits loses to projectiles and lows, so a CPU rival
    // leans on both when it sees one.
    if (this.foeGateId) {
      if (dist >= 70 && me.grounded && this.projectileSpecial && ((me.cooldowns && me.cooldowns[this.projectileSpecial]) || 0) <= 0) {
        this.press('S');
        trace.log('AI', 'PROJECTILE VS COUNTER STANCE');
        return;
      }
      if (dist < 62) {
        const r2 = Math.random();
        if (r2 < 0.55) {
          this.held.down = true;
          this.holdDir = 'down';
          this.holdTimer = 2;
          this.press(r2 < 0.28 ? 'M' : 'L');
          trace.log('AI', 'LOW VS COUNTER STANCE');
          return;
        }
      }
    }

    // A doll pack calls and commands its dolls with SPECIAL: the CPU uses the
    // same button a player does, so no doll logic lives in the AI. Spirit
    // packs already have their own timed commands above, so this branch does
    // not add an extra SPECIAL press for them.
    if (me.char.familiars && me.char.familiars.kind !== 'spirit' && r < 0.3) {
      this.press('S');
      return;
    }

    // Sometimes just hold space instead of attacking.
    if (r < 0.18) {
      if (dist > 58) this.held[fwd] = true;
      return;
    }

    // A later rival brings out Drive Impact in close range.
    if (
      this.level >= 2 &&
      dist > 46 &&
      dist < 96 &&
      foe.grounded &&
      foe.state !== 'attack' &&
      me.canSpendDrive &&
      me.canSpendDrive(TUNE.driveImpactCost) &&
      Math.random() < 0.016 * this.level
    ) {
      this.cooldown = 36;
      this.held.down = true;
      this.holdDir = 'down';
      this.holdTimer = 2;
      this.press('D');
      trace.log('AI', 'DRIVE IMPACT');
      return;
    }

    // A later rival rushes in with Drive Rush.
    if (this.level >= 2 && dist < 96 && Math.random() < 0.02 * this.level) {
      this.press('D');
      return;
    }

    if (dist < 54) {
      if (r < 0.28) {
        this.held.down = true;
        this.press('L');
      } else if (r < 0.52) {
        this.press('L');
      } else if (r < 0.72) {
        this.held.down = true;
        this.press('M');
      } else if (r < 0.88) {
        this.held.down = true;
        this.press('H');
      } else {
        this.press('M');
      }
      return;
    }

    if (dist < 82) {
      if (r < 0.4) {
        this.press('M');
      } else if (r < 0.72) {
        this.held[fwd] = true;
        this.press('H');
      } else {
        // Jump in.
        this.held[fwd] = true;
        this.press('up');
      }
      return;
    }

    this.held[fwd] = true;
    if (r < 0.22) this.press('D');
  }
}

// A training dummy: one behaviour, no thinking. It still counts as an input
// source, so the fighter update does not need a special case.
export class DummyInput {
  constructor(game, behaviour = 'stand') {
    this.game = game;
    this.behaviour = behaviour;
    this.frame = 0;
    this.held = {};
    this.buf = {};
  }

  get blocks() {
    return this.behaviour === 'block';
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

  update() {
    this.frame++;
    this.held = {};
    const me = this.game ? this.game.p2 : null;
    if (!me || me.state === 'ko' || this.game.mode !== 'fight') return;
    if (this.behaviour === 'crouch') this.held.down = true;
    if (this.behaviour === 'jump' && me.grounded && this.frame % 46 === 0) {
      this.buf.up = this.frame + 3;
    }
  }
}
