// The fighter: state machine, movement, cancels and rendering.
// One character only for now, but every number comes from its move table.

import { GROUND_LINE, GRAVITY, WALL, STAGE_W, HEALTH_MAX, MAX_METER, MAX_DRIVE, TUNE, hitStopFrames } from './config.js';
import { canGatling, AUTO_CHAIN } from './moves.js';
import { bookFor, tickStatuses, thaw, clearMirror, clearStatuses, consumeStatus, statusStacks, setStatusImmunity, addStatus } from './status.js';
import { stateDefsOf, stateModMul, stateModAdd, stateStatusMod, stateReplaceMove, armStates, tryActivateState, tickStatePending, tickStates, clearStatesRound, resetStatesPractice, activateState, hasStates } from './charstate.js';
import { parkourDef, flowDef, tickParkourButton, startParkourAction, parkourAllowed, onParkourStart, parkourMoveTick, parkourOnContact, parkourTryFlowCancel, parkourOnLand, clingTick, resetAirParkour, resetParkourCombo, openFlow, flowResolve, wallLo, wallHi } from './parkour.js';
import { initAmmo, ammoDef, planAmmoMove, tickVolley, ammoInputTick, refillAtActiveEnd } from './ammo.js';
import { tryDetonate, spawnDecoy } from './decoy.js';
import { clamp, lerp } from './util.js';
import { sfx } from './audio.js';
import { trace } from './debug.js';
import * as Doll from './doll.js';
import { doDollAction, hasUsableFamiliar } from './familiar.js';
import { tryMirageSnap, mirageOnMoveStart, mirageOnDash, mirageHasType } from './mirage.js';
import { profileEvent } from './vfx-profile.js';
import { characterOutline } from './lighting.js';
import { cycleSeed, selectedType, spawnEntity, sowAt, commandEntities, flowerSeason, overgrowth } from './entities.js';
import { throwTechBreak } from './throw-util.js';
import { artFor } from './character.js';
import { initCompanion, tickCompanion, drawCompanion, drawCompanionTrail } from './companion.js';
import { initSpells, tickSpells, spellDeny, spellStart, tickBlink, startBarrier, absorbBarrier, tickBookShots, tickFieldCast, drawSpellOverlay } from './spells.js';
import { fieldWalkMul, fieldJumpMul } from './field.js';

// One picture per sprite frame and palette, kept so an afterimage can be made
// without drawing the art again on every hit.
const SPRITE_SNAPS = new WeakMap();

const TAU = Math.PI * 2;
const NEUTRAL = new Set(['idle', 'walk', 'crouch', 'air']);
const CANCELABLE = new Set(['idle', 'walk', 'crouch', 'air', 'dash', 'dashback', 'airdash', 'landing']);
// Idle voice defaults: a pack with `voice.idle` hums after this long a calm
// ground stretch (idle, walk or crouch), with this chance each window.
const IDLE_VOICE = { after: 300, chance: 0.5, states: ['idle', 'walk', 'crouch'], volume: 0.8 };

export class Fighter {
  constructor(opts) {
    this.char = opts.char;
    // Per-pack movement. A pack may be faster or slower than the base fighter.
    this.stats = { walk: 1, dash: 1, jump: 1, airDash: 1, ...(this.char.stats || {}) };
    // Guard and hurtbox scales: a durable pack guards longer and is easier to hit.
    this.guardMax = TUNE.guardMax * (this.stats.guardMax === undefined ? 1 : this.stats.guardMax);
    this.guardRegen = TUNE.guardRegen * (this.stats.guardRegen === undefined ? 1 : this.stats.guardRegen);
    this.hurtScale = this.stats.hurtboxScale === undefined ? 1 : this.stats.hurtboxScale;
    // A wide-only hurtbox: width and height scale separately. Packs without
    // the new keys keep the old behaviour (both follow hurtboxScale).
    this.hurtHeightScale = this.stats.hurtHeightScale === undefined ? this.hurtScale : this.stats.hurtHeightScale;
    this.hurtWScale = this.stats.hurtWidthScale === undefined ? this.hurtScale : this.stats.hurtWidthScale;
    // A pack may take more or less chip damage on block. Default is 1.
    this.chipTaken = this.stats.chipTaken === undefined ? 1 : this.stats.chipTaken;
    this.fallGravityMul = this.stats.fallGravityMul === undefined ? 1 : this.stats.fallGravityMul;
    this.riseGravityMul = this.stats.riseGravityMul === undefined ? 1 : this.stats.riseGravityMul;
    // A gentle air-float: scales gravity for the free air state only.
    this.airGravityMul = this.stats.airGravityMul === undefined ? 1 : this.stats.airGravityMul;
    // Generic input-mirror status state (DISORIENT) and ammo magazine state.
    this.mirrorTimer = 0;
    this.mirrorImmune = 0;
    this.mirrorDef = null;
    // A pack may gain meter faster or slower than the roster. Default is 1.
    this.meterScale = this.char.meterGain === undefined ? 1 : this.char.meterGain;
    this.game = opts.game;
    this.side = opts.side || 'p1';
    this.isPlayer = !!opts.isPlayer;
    this.x = opts.x;
    this.facing = opts.facing || 1;
    this.y = 0;
    // Used to blend two sim steps into one smooth picture.
    this.prevX = this.x;
    this.prevY = this.y;
    this.drawX = this.x;
    this.drawY = this.y;
    this.vx = 0;
    this.vy = 0;
    // Packs may trade health for reach or spells. Default is the roster bar.
    this.maxHealth = Math.max(1, Math.round(HEALTH_MAX * (this.char.healthScale || 1)));
    this.health = this.maxHealth;
    this.meter = 0;
    // Drive gauge: 6 bars for Drive Impact, Rush, Reversal, Burst and Vanish.
    this.drive = MAX_DRIVE;
    this.burnout = 0;
    this.driveRegenWait = 0;
    this.driveFlash = 0;
    this.driveGainFlash = 0;
    this.driveMsgCd = 0;
    // Set when a clean super hit lands: Drive Burst is locked until the stun ends.
    this.superHit = false;
    // A pack with a blood gauge (THIRST) enters with some in the tank.
    const blood = this.char.blood || null;
    this.bloodMax = blood ? blood.max || 100 : 0;
    this.blood = blood ? (blood.start !== undefined ? blood.start : this.bloodMax) : 0;
    this.bloodSpent = true;
    // Generic resource gauge (QI). A pack lists `resource` with max, segments,
    // colours and gain/loss rules; packs without it keep max 0 and pay nothing.
    const res = this.char.resource || null;
    this.resourceDef = res && Number.isFinite(res.max) ? res : null;
    this.resourceMax = this.resourceDef ? this.resourceDef.max : 0;
    this.resource = this.resourceDef ? (this.resourceDef.start || 0) : 0;
    this.resourceIdleTick = 0;
    // Tiered resource state: decay clock, blackout, hiccups, tier-change pop.
    this.resourceDecayTick = 0;
    this.resourceHitComboGain = 0;
    this.blackoutTimer = 0;
    this.dizzyTimer = 0;
    this.hiccupClock = 0;
    this.subtitleTimer = 0;
    this.ownedSubtitle = null;
    this.blackoutSeen = false;
    // Generic command-throw state (throw.tech window, protection, sequence).
    this.throwTechLock = 0;
    this.throwTechAt = -1;
    this.throwSeq = null;
    this.techPressed = false;
    // Live super state: charge link and release pose timer.
    this.liveSuperCharge = null;
    this.liveSuperFlash = null;
    this.liveSuperPose = 0;
    this._currentInput = null;
    // Cartoon render hook timers (squash on landings and stomps, overshoot).
    this.squashTimer = 0;
    this.stompSquash = 0;
    this.stopSquash = 0;
    this._lastMoveSpeed = 0;
    this.moveGaveResource = false;
    this.contactBlocked = false;
    // Generic stances. A pack lists `stances`; a stance maps button ids to
    // variant move ids and may carry a timer. Packs without it stay neutral.
    const rawStances = this.char.stances;
    const stanceList = Array.isArray(rawStances)
      ? rawStances
      : rawStances && Array.isArray(rawStances.list)
        ? rawStances.list
        : rawStances && rawStances.id
          ? [rawStances]
          : [];
    this.stanceDefs = stanceList;
    this.stanceById = {};
    for (const st of stanceList) this.stanceById[st.id] = st;
    const startStance =
      stanceList.find((st) => st.default) ||
      (rawStances && rawStances.default && this.stanceById[rawStances.default]) ||
      stanceList[0] ||
      null;
    this.stance = startStance ? startStance.id : null;
    this.stanceTimer = startStance && startStance.timer ? startStance.timer : 0;
    this.stanceTint = startStance && startStance.tint ? startStance.tint : null;
    this.stanceTransition = 0;
    // Hold-special state, catch freeze state and the close-combat outline.
    this.holdCounts = {};
    this.holdPending = false;
    this.holdResolved = true;
    this.pendingCatch = null;
    this.catchGlow = 0;
    this.catchColor = '#ff3b30';
    this.state = 'idle';
    this.stateFrame = 0;
    this.move = null;
    this.moveFrame = 0;
    this.hitIds = new Set();
    // Hit ids that actually connected (hit or block) this move, and how many
    // streamed shots were fired, so a chained super can gate what comes next.
    this.hitDone = new Set();
    this.projFired = 0;
    // Hits a move may take without flinching. A pack sets it per move.
    this.armorLeft = 0;
    this.parkourTap = null;
    this.projectileSpawned = false;
    this.hitstop = 0;
    this.stun = 0;
    this.invulnTimer = 0;
    this.flash = 0;
    this.animClock = 0;
    // Idle voice timer: calm ground frames since the last break. A pack's
    // voice.idle line plays sometimes once it fills up.
    this.idleVoiceFrames = 0;
    this.idleVoiceCount = 0;
    // Element queue. A spell casts the element at elementIndex, then advances.
    this.elements = Array.isArray(this.char.elements) && this.char.elements.length ? this.char.elements : null;
    this.elementIndex = 0;
    this.element = null;
    // Status effects, both read from hit data.
    this.burn = null;
    this.slowTimer = 0;
    this.slowScale = 1;
    this.jumpsLeft = 1;
    this.airJumpUsed = 0;
    this.airDashUsed = false;
    this.jumpFrames = 3;
    this.chaseJump = false;
    // Frames left on an UP press, so a launcher chase is forgiving.
    this.upBuffer = 0;
    this.chaseHome = 0;
    this.connected = false;
    this.comboHits = 0;
    this.comboDamage = 0;
    this.comboTimer = 0;
    this.lastAdv = null;
    this.lastHitName = '';
    this.palette = this.char.palette;
    this.pose = Doll.idlePose(0);
    this.autoBlock = false;
    this.crouchHeld = false;
    this.blockHeld = false;
    // Generic companion entity (floating book) and spell state (mana, blink,
    // barrier). Packs without the data get null state and zero cost.
    initSpells(this);
    initCompanion(this);
    this.lastDamageDealt = 0;
    this.wallBounced = false;
    this.introStyle = 'introA';
    this.introFrames = 60;
    this.landTimer = 0;
    this.jumpDir = 0;
    this.koTimer = 0;
    this.winTimer = 0;
    this.inputEnabled = true;
    // Cinematics drive the sprite directly through this override.
    this.animOverride = null;
    // How many times this fighter was hit while airborne. It caps juggles.
    this.juggle = 0;
    // Frames the attacker hangs in the air after a hit.
    this.airFloat = 0;
    // Frame of the last connected hit, used for the cancel window.
    this.contactFrame = -1;
    // Charge build, whiff-HUD cooldown and pull-travel state. Packs that do
    // not use the matching move data keep these at rest.
    this.chargeFrames = 0;
    this.chargeLevel = 0;
    this.charging = false;
    this.moveCd = {};
    this.pullTravel = null;
    // Normals already used in the current combo. Blocks the same-move loop.
    this.comboUsed = [];
    // Set when a chain or a chase jump is used, for the How To Play goals.
    this.chainUsed = null;
    this.chaseUsed = false;
    // Colour palette index (alternate costumes).
    this.palette = 0;
    // Frames left on an install super, and the gap between its homing stars.
    this.installTimer = 0;
    this.installStarGap = 0;
    // Guard gauge. Blocked hits fill it, and a full gauge breaks the guard.
    this.guard = 0;
    // Status effects from the pack (chill, freeze), and the freeze immunity
    // window that keeps a freeze from chaining into a lock.
    // Start empty: statuses come from the hits that land, so a pack never
    // carries its own chill bar into a match.
    this.statusBook = bookFor(null);
    this.freezeImmune = 0;
    this.freezeFrames = 0;
    this.freezeDef = null;
    this.frozenKO = false;
    // Character states (`states` in the pack): once-per-round modes with a
    // trigger, a freeze and modifiers. Packs without them keep empty maps.
    this.stateDefs = stateDefsOf(this.char);
    this.activeStates = {};
    this.stateArmed = {};
    this.stateUsed = {};
    this.stateSince = {};
    this.statePending = null;
    this.stateFreeze = 0;
    // Parkour and flow state (`parkour` / `flow` in the pack).
    this.parkourCd = 0;
    this.parkourAir = 0;
    this.airFlipUsed = false;
    this.parkourUsed = [];
    this.airParkour = false;
    this.flowTimer = 0;
    this.flowFrom = null;
    this.parkourTap = null;
    this.parkourLock = false;
    this.parkourCrossed = false;
    this.parkourBounced = false;
    this.wallReboundAt = 0;
    this.wallReboundUntil = 0;
    this.parkourVxLeft = null;
    this.parkourWall = null;
    this.cling = null;
    this.vaultRefunded = false;
    this.wallRebound = false;
    this.wallRebounded = false;
    this.parkourKills = 0;
    // Cinematic staging: draw the mannequin instead of the pack's sprites,
    // and an optional colour for the frozen ice block.
    this.cinematicMannequin = false;
    this.freezeTint = null;
    // A glide lets the fighter slow the fall for a set number of frames.
    this.gliding = false;
    this.glideLeft = (this.char.glide && this.char.glide.frames) || 0;
    // Garden state (packs with `entities` in character.json).
    this.seedIndex = 0;
    this.sproutDone = false;
    // Bouquet blossoms: 0 = ready, >0 = frames until regrow.
    const bq = this.char.bouquet || null;
    this.bouquetDef = bq;
    this.blossoms = bq ? new Array(Math.max(1, bq.slots || 3)).fill(0) : [];
    this.blossomSlot = 0;
    // Seated state (a move with a `seat` block, such as a picnic).
    this.seatDef = null;
    this.seatedTime = 0;
    this.headJumpCd = 0;
    // Familiars (dolls) belong to the pack. A pack without them keeps an empty
    // list, so every other fighter pays nothing for the feature.
    this.familiars = [];
    this.dollCooldown = 0;
    this.dollDone = false;
    // Loaded familiar art, shared by every doll this fighter calls.
    this.familiarSprites = (this.char && this.char.familiarSprites) || null;
    // Generic companion, mirage and move-cooldown state. Packs without those
    // blocks keep empty lists and zero timers.
    this.mirages = [];
    this.cooldowns = {};
    this.mirageDashCd = 0;
    // Frames left until the pack's grounded dash is ready again. A pack sets
    // `dash.cooldown`; a pack without it can dash every time.
    this.dashCd = 0;
    this.snapWindow = 0;
    this.fastFallHeld = false;
    // Magazine, volley and reload state. Packs without `ammo` stay at null.
    this.ammoDef = ammoDef(this.char);
    initAmmo(this);
  }

  get airJumpLimit() {
    return this.stats.airJumps === undefined ? TUNE.airJumps : Math.max(0, Math.round(this.stats.airJumps));
  }

  get airDashEnabled() {
    if (this.char && this.char.airDash === false) return false;
    return this.stats.airDash !== 0;
  }

  get grounded() {
    return this.y <= 0.0001;
  }

  // Remember this frame, then blend it with the next one for the draw.
  snapshotPos() {
    this.prevX = this.x;
    this.prevY = this.y;
  }

  setRenderPos(t) {
    this.drawX = this.prevX + (this.x - this.prevX) * t;
    this.drawY = this.prevY + (this.y - this.prevY) * t;
  }

  get hurtHeight() {
    // A pack's generic `body` block overrides the mannequin's box.
    const b = this.char && this.char.body;
    if (b) {
      if (this.state === 'knockdown' || this.state === 'ko') return b.downH === undefined ? 24 : b.downH;
      if (this.state === 'crouch') return b.crouchH === undefined ? 41 : b.crouchH;
      if (this.state === 'attack' && this.move && this.move.stance === 'crouch') return b.crouchAtkH === undefined ? (b.crouchH === undefined ? 41 : b.crouchH) + 2 : b.crouchAtkH;
      if (!this.grounded) return b.airH === undefined ? Math.round((b.hurtH === undefined ? 60 : b.hurtH) * 0.92) : b.airH;
      return b.hurtH === undefined ? 60 : b.hurtH;
    }
    if (this.state === 'knockdown' || this.state === 'ko') return 30;
    if (this.state === 'seated') return 78;
    if (this.state === 'crouch') return 66;
    if (this.state === 'attack' && this.move && this.move.stance === 'crouch') return 70;
    if (!this.grounded) return 88;
    return 96;
  }

  // ------------------------------------------------------------------ update

  update(opp, input, game) {
    this._currentInput = input;
    // A hit freezes the whole fight, so the install clock holds still too.
    if (this.installTimer > 0 && !game.frozen) {
      this.installTimer--;
      if (this.installStarGap > 0) this.installStarGap--;
      // A rainbow aura marks the install for as long as it lasts.
      if (this.animClock % 5 === 0 && this.char.theme && this.char.theme.trail) {
        game.vfx.rainbowTrail(this.x, this.y + 26, this.animClock * 0.2, 2, 28);
      }
      // A ring of all six colours pulses out of her while the buff runs.
      if (this.installTimer % 30 === 0 && this.char.theme && this.char.theme.trail) {
        game.vfx.rainbowRing(this.x, this.y + 40, 44, this.installTimer * 0.05);
      }
      if (this.installTimer === 0) {
        game.vfx.text(this.x, 128, 'INSTALL OVER', 24, '#ffd25e');
      }
    }
    if (this.flash > 0) this.flash = Math.max(0, this.flash - 0.1);
    if (this.catchGlow > 0) this.catchGlow--;
    // The guard gauge refills while the fighter is not stuck blocking.
    if (this.guard > 0 && this.state !== 'blockstun') {
      this.guard = Math.max(0, this.guard - this.guardRegen);
    }
    if (this.comboTimer > 0) this.comboTimer--;
    // A destroyed doll stays down for a while, even across a neutral reset.
    if (this.dollCooldown > 0 && !game.frozen) this.dollCooldown--;
    if (!game.frozen) {
      for (const k in this.cooldowns) if (this.cooldowns[k] > 0) this.cooldowns[k]--;
      for (const k in this.moveCd) if (this.moveCd[k] > 0) this.moveCd[k]--;
      if (this.decoyCd > 0) this.decoyCd--;
      if (this.dashCd > 0) this.dashCd--;
      if (this.mirageDashCd > 0) this.mirageDashCd--;
      if (this.snapWindow > 0) this.snapWindow--;
      if (this.parkourCd > 0) this.parkourCd--;
      if (this.flowTimer > 0) {
        this.flowTimer--;
        if (this.flowTimer === 0) this.flowFrom = null;
      }
      // A spent blossom regrows on its own timer, like a small cooldown.
      for (let i = 0; i < this.blossoms.length; i++) if (this.blossoms[i] > 0) this.blossoms[i]--;
    }
    if (input) {
      this.blockHeld = input.heldDir(this.facing > 0 ? 'left' : 'right');
      this.crouchHeld = input.heldDir('down');
      this.fastFallHeld = this.crouchHeld;
      // Keep an UP press alive for a few frames, so the chase jump does not
      // need the press on the exact contact frame. Read it without eating the
      // edge, or the jump itself never sees the press.
      const upEdge = input.peek ? input.peek('up') : input.pressed('up');
      if (upEdge) this.upBuffer = TUNE.launcherBuffer;
      else if (this.upBuffer > 0) this.upBuffer--;
      // Count held frames here too, so scripted inputs and the CPU get the
      // same hold-special behaviour as the keyboard without extra plumbing.
      for (const b of ['L', 'M', 'H', 'S', 'P', 'D']) {
        if (input.heldDir(b)) this.holdCounts[b] = (this.holdCounts[b] || 0) + 1;
        else this.holdCounts[b] = 0;
      }
    }

    if (this.hitstop > 0) {
      this.hitstop--;
      // Both fighters freeze for the same time. A cancel or a jump cancel is
      // read here, but the new move only starts to tick when the freeze ends,
      // so neither fighter gets a head start and the art stops as well.
      if (this.state === 'attack' && this.move && this.connected && input && this.inputEnabled) {
        const att = this.move;
        if (TUNE.cancelDuringHitstop) this.tryCancels(opp, input, game);
        if (
          this.move === att &&
          this.state === 'attack' &&
          this.grounded &&
          this.wantsChase(input, att) &&
          (att.jumpCancel || att.launch || TUNE.jumpCancelOnAnyHit)
        ) {
          this.startJumpCancel(input);
        }
      }
      // A catch freeze ends straight into its retaliation, with no extra gap.
      if (this.hitstop <= 0 && this.pendingCatch) {
        const id = this.pendingCatch;
        this.pendingCatch = null;
        this.startMove(id, { rawId: true, ignoreStance: true, ignoreTransition: true });
      }
      this.updatePose(game);
      return;
    }
    this.animClock++;
    this._currentInput = input;
    if (this.liveSuperPose > 0) this.liveSuperPose--;
    tickSpells(this, game);
    if (this.companion) tickCompanion(this, game);

    if (this.state === 'ko') {
      this.koTimer++;
      this.vy -= GRAVITY * 0.8;
      this.y = Math.max(0, this.y + this.vy);
      this.x += this.vx;
      this.vx *= 0.9;
      this.clampX();
      this.updatePose(game);
      return;
    }

    if (this.invulnTimer > 0) this.invulnTimer--;
    this.stateFrame++;
    tickStatuses(this, game);
    tickStates(this, opp, game);
    if (tickStatePending(this, opp, game)) {
      this.updatePose(game);
      return;
    }
    armStates(this);
    this.tickStance(game);
    this.tickResourceTier(game);
    this.tickDrive(game);
    // Disorient: a mirrored ghost trails the fighter while the status runs.
    if (this.mirrorTimer > 0 && game.frame % 5 === 0 && game.vfx && game.vfx.afterimage) {
      const md = this.mirrorDef || {};
      game.vfx.afterimage(this, { tint: md.color || '#ff4a5e', alpha: 0.3, fade: 0.14 });
    }

    // An element belongs to the spell that cast it, never to the next move.
    if (this.state !== 'attack' && this.element) this.element = null;
    if (this.burn) this.burnTick(game);
    if (this.slowTimer > 0) this.slowTimer--;

    // A queued mirage snap wins over the normal SPECIAL press inside its window.
    if (this.inputEnabled && input && !this.cinematicMannequin && tryMirageSnap(game, this, input)) {
      // Snap started a move; fall through so the new move ticks this frame.
    }

    switch (this.state) {
      case 'hitstun':
      case 'blockstun':
        this.stunTick(opp, input, game);
        break;
      case 'launched':
        this.launchTick(game);
        break;
      case 'knockdown':
        this.knockdownTick();
        break;
      case 'frozen':
        // Held in the ice block. No input, no gravity, no attack.
        this.vx = 0;
        this.vy = 0;
        if (this.stateFrame % 9 === 0) {
          game.vfx.frostSpark(this.x, 20, (this.char.theme && this.char.theme.glow) || '#dff6ff');
        }
        break;
      case 'grabbed':
        this.holdTick(game, input);
        break;
      case 'charge':
        // Live-super charge: rooted, releases with SPECIAL after the minimum.
        this.vx = 0;
        break;
      case 'dizzy':
        this.dizzyTimer--;
        this.stun = this.dizzyTimer;
        this.vx *= 0.85;
        if (this.dizzyTimer <= 0) {
          this.dizzyTimer = 0;
          this.toNeutral();
        }
        break;
      case 'hiccup':
        this.hiccupTick(opp, input, game);
        break;
      case 'attack':
        this.attackTick(opp, input, game);
        break;
      case 'seated':
        this.seatedTick(opp, input, game);
        break;
      case 'jumpsquat':
        // UP + SPECIAL is pressed a frame or two after UP, so let the special
        // cancel the jump squat instead of eating the press.
        if (this.inputEnabled && input && input.pressed('S') && this.doSpecial(input, game)) break;
        if (this.stateFrame >= this.jumpFrames) this.doJump();
        break;
      case 'landing':
        this.landTimer--;
        if (this.landTimer <= 0) this.toNeutral();
        break;
      case 'dash':
      case 'dashback':
        this.dashTick(opp, input, game);
        break;
      case 'airdash':
        this.airDashTick(input, game);
        break;
      case 'intro':
        if (this.stateFrame >= this.introFrames) this.toNeutral();
        break;
      case 'win':
        break;
      case 'cling':
        clingTick(this, opp, input, game);
        break;
      default:
        this.neutralTick(opp, input, game);
        break;
    }

    this.physics(game);
    // Cartoon render timers: decay the land/stomp squash and catch a sudden
    // stop so the sprite can overshoot and settle.
    if (this.squashTimer > 0) this.squashTimer--;
    if (this.stompSquash > 0) this.stompSquash--;
    const spd = Math.abs(this.vx);
    if (this.grounded && this._lastMoveSpeed > 1.2 && spd < 0.35 && ['idle', 'walk', 'crouch'].includes(this.state)) {
      this.stopSquash = 1;
    }
    this._lastMoveSpeed = spd;
    if (this.stopSquash > 0) this.stopSquash *= 0.8;
    if (this.stopSquash < 0.02) this.stopSquash = 0;
    this.tickIdleVoice(game);
    if (this.stanceTransition > 0) this.stanceTransition--;
    this.updatePose(game);
  }

  // Idle voice: a pack's `voice.idle` line plays sometimes after a long calm
  // stretch on the ground. Idle, walking and crouching all count, so a fighter
  // who keeps pacing or holds a crouch for too long still hums now and then.
  // The counter is plain fight state; the "sometimes" roll is a fixed hash of
  // the frame, so the same inputs always give the same fight.
  tickIdleVoice(game) {
    const voice = this.char.voice;
    if (!voice || !voice.idle || !game || game.cinematic) return false;
    const cfg = this.char.idleVoice || {};
    const states = Array.isArray(cfg.states) && cfg.states.length ? cfg.states : IDLE_VOICE.states;
    if (!this.grounded || !states.includes(this.state)) {
      this.idleVoiceFrames = 0;
      return false;
    }
    this.idleVoiceFrames++;
    const after = Math.max(30, Math.round(cfg.after === undefined ? IDLE_VOICE.after : cfg.after));
    if (this.idleVoiceFrames < after) return false;
    this.idleVoiceFrames = 0;
    this.idleVoiceCount++;
    const chance = cfg.chance === undefined ? IDLE_VOICE.chance : cfg.chance;
    const seed = (((game.frame || 0) + 1) * 2654435761 + (this.side === 'p2' ? 40503 : 0)) >>> 0;
    const roll = ((seed >>> 8) % 1000) / 1000;
    if (roll >= chance) return false;
    const vol = cfg.volume === undefined ? IDLE_VOICE.volume : cfg.volume;
    return sfx.voice('idle', this, { vol });
  }

  physics(game) {
    if (this.state === 'frozen') {
      this.vx = 0;
      this.vy = 0;
      return;
    }
    // Parkour data pins her in place (wall run, flip hover); the cling state
    // moves itself. Neither falls.
    if (this.parkourLock || this.state === 'cling') return;
    const wasAir = !this.grounded;
    if (this.airFloat > 0) this.airFloat--;
    // A chase jump steers toward the victim for a few frames, then lets go.
    if (this.chaseHome > 0) {
      this.chaseHome--;
      const opp = game.opponentOf(this);
      if (opp) {
        const tx = opp.x - this.facing * 30;
        this.vx = lerp(this.vx, clamp((tx - this.x) * 0.25, -6, 6), 0.4);
        // Ease off once the attacker is above the victim, and never climb
        // far past them: the chase jump is there to meet the launch, not to
        // leave the screen.
        if (this.y > opp.y + 8 && this.vy < 0) this.vy *= 0.82;
        const cap = Math.max(0, opp.vy || 0);
        if (this.y > opp.y + 8 && this.vy > cap) this.vy = cap;
      }
    }
    if (this.y > 0 || this.vy > 0) {
      // Air hitstun uses its own lighter gravity, so a launch makes a slow, high
      // arc. Each extra air hit makes the victim fall a little faster.
      let grav = GRAVITY;
      if (this.state === 'hitstun' || this.state === 'launched') {
        const k = clamp(1 + this.juggle * TUNE.hitGravityPerHit, 1, TUNE.hitGravityMax);
        grav = TUNE.hitGravity * k;
      } else if (this.state === 'attack') {
        // Air normals float, so the attacker can stay with a juggled victim.
        grav *= this.move && this.move.grav !== undefined ? this.move.grav : TUNE.airGravity;
      } else if (this.state === 'air' && this.airFloat > 0) {
        // Just after an air hit, hang for a moment so the next button connects.
        grav = TUNE.airGravity;
        if (this.vy > 1.2) this.vy = 1.2;
      }
      // Per-pack jump feel: a slow, high rise and a heavier fall. Packs without
      // these stats keep the default gravity exactly.
      if (this.state === 'air' && this.airGravityMul !== 1) grav *= this.airGravityMul;
      if (this.state === 'air' && this.vy > 0 && this.riseGravityMul !== 1) grav *= this.riseGravityMul;
      if (this.vy < 0 && this.state !== 'hitstun' && this.state !== 'launched' && this.fallGravityMul !== 1) {
        grav *= this.fallGravityMul;
      }
      // Air stall: rise a little, hang, then plunge straight down (stomp drop).
      const st = this.state === 'attack' && this.move && this.move.airStall ? this.move.airStall : null;
      const rf = this.moveFrame;
      const riseN = st ? st.riseFrames || 0 : 0;
      const hangN = st ? st.hangFrames || 0 : 0;
      if (st && rf < riseN) {
        this.vy = st.riseVy === undefined ? 2.2 : st.riseVy;
        this.y = Math.max(this.y, 0.01);
      } else if (st && rf < riseN + hangN) {
        this.vy = 0;
        this.y = Math.max(this.y, 0.01);
      } else if (st && !this.grounded) {
        this.vy = -Math.abs(st.diveVy === undefined ? 9 : st.diveVy);
        this.vx = (st.diveVx || 0) * this.facing;
      } else if (this.grabbedFoe) {
        // A command grab holds both fighters up. Without this the holder would
        // land mid-hold and the move would end before the throw lands.
        this.vy = 0;
      } else {
        this.vy = Math.max(this.vy - grav, -16);
        // A glide caps the fall for as long as it lasts.
        if (this.gliding && this.char.glide) {
          this.vy = Math.max(this.vy, -(this.char.glide.fallSpeed || 1.2));
        }
      }
      if (this.state === 'air' && this.fastFallHeld && this.vy < 0 && (this.stats.fastFall || 1) > 1) {
        this.vy = Math.max(-18, this.vy - GRAVITY * ((this.stats.fastFall || 1) - 1));
      }
      this.y += this.vy;
      this.vx *= 0.998;
    }
    this.x += this.vx;
    if (this.grounded) this.vx *= 0.72;
    if (this.y <= 0) {
      this.y = 0;
      if (wasAir) this.onLand(game);
      this.vy = 0;
    }
    this.headStomp(game);
    this.clampX();
  }

  // Jump on the foe's head and bounce off it. Pure movement: small damage, a
  // short cooldown, and one air jump back so the follow-up is easy.
  headStomp(game) {
    const hj = this.char.headJump;
    if (this.headJumpCd > 0) this.headJumpCd--;
    if (!hj || this.headJumpCd > 0 || this.state !== 'air' || this.vy >= 0) return;
    const opp = game.opponentOf(this);
    if (!opp || opp.state === 'ko' || !opp.grounded) return;
    if (Math.abs(this.x - opp.x) > (hj.width || 24)) return;
    const dy = this.y - opp.y;
    if (dy < 66 || dy > 106) return;
    this.y = opp.y + 106;
    this.vy = hj.bounce || 8.4;
    this.vx *= 0.5;
    this.airJumpUsed = 0;
    this.airDashUsed = false;
    this.headJumpCd = hj.cooldown || 26;
    game.vfx.ring(this.x, this.y + 4, '#bfefff', 22);
    game.vfx.text(this.x, this.y + 34, 'BOUNCE', 14, '#bfefff');
    if (hj.dmg) {
      const hit = {
        dmg: hj.dmg,
        hitstun: 8,
        blockstun: 6,
        hitstop: 4,
        guard: 'high',
        push: 0.4,
        stop: 'light',
        color: '#bfefff',
      };
      opp.takeHit(hit, this, false);
    }
  }

  clampX() {
    // A number that is not finite can never be a place on the stage. Put the
    // fighter back on the floor instead of letting the value spread.
    if (!Number.isFinite(this.x)) this.x = STAGE_W / 2;
    if (!Number.isFinite(this.vx)) this.vx = 0;
    const left = WALL + 18;
    const right = STAGE_W - WALL - 18;
    if (this.x < left) {
      this.x = left;
      if (this.state === 'launched' && this.vx < -2 && !this.wallBounced) this.wallBounce(1);
    }
    if (this.x > right) {
      this.x = right;
      if (this.state === 'launched' && this.vx > 2 && !this.wallBounced) this.wallBounce(-1);
    }
  }

  wallBounce(dir) {
    this.wallBounced = true;
    this.vx = dir * 2.4;
    this.vy = Math.max(this.vy, 4.2);
    this.hitstop = hitStopFrames('heavy');
    this.game.camera.shake(5, 10);
    this.game.vfx.dust(this.x, 70, dir, 10, '#ffffff');
    this.game.vfx.text(this.x, 110, 'WALL BOUNCE', 18);
  }

  onLand(game) {
    this.juggle = 0;
    if (this.state === 'launched' || this.state === 'hitstun') {
      this.state = 'knockdown';
      this.stateFrame = 0;
      this.stun = TUNE.knockdownStun;
      this.vx *= 0.25;
      game.vfx.dust(this.x, 0, 0, 14, '#ffffff');
      game.camera.shake(4, 8);
    } else if (this.state === 'ko') {
      this.vx *= 0.3;
    } else if (this.state === 'attack' && this.move) {
      const m = this.move;
      this.state = 'landing';
      this.stateFrame = 0;
      this.landTimer = m.landTimer !== undefined ? m.landTimer : m.dive ? (m.landRecovery === undefined ? 12 : m.landRecovery) : 6;
      // A dive special may leave a shockwave on landing like a stomp. Read the
      // move before it is cleared.
      const landWave = m.dive && m.landWave ? m.landWave : null;
      profileEvent(game, this, 'moveLand', { move: m, id: m.id, x: this.x });
      this.move = null;
      if (m.dive) {
        game.vfx.dust(this.x, 0, 0, 12, '#ffffff');
        game.camera.shake(3, 6);
      }
      if (landWave) {
        this.spawnWave(landWave, game);
        this.stompFeedback(game, landWave, this.x);
      }
    } else if (this.state === 'airdash' || this.state === 'air') {
      this.state = 'landing';
      this.stateFrame = 0;
      this.landTimer = 4;
      game.vfx.dust(this.x, 0, this.vx > 0 ? 1 : -1, 6, '#e8eef2');
    }
    // Cartoon squash on any landing. Packs without the deform profile skip it.
    const deform = this.char.vfxProfile && this.char.vfxProfile.deform;
    if (deform) {
      this.squashTimer = deform.landFrames || 10;
      sfx.special('landCue', this);
    }
    this.airDashUsed = false;
    this.airJumpUsed = 0;
    this.jumpsLeft = 1;
    this.gliding = false;
    this.glideLeft = (this.char.glide && this.char.glide.frames) || 0;
    this.headJumpCd = 0;
    // A chase jump and an air hit hang must not change the next jump.
    this.chaseHome = 0;
    this.airFloat = 0;
    parkourOnLand(this, game);
  }

  // ------------------------------------------------------------------ neutral

  // The finisher pick: a fresh press, or a button still held from the normal
  // that started inside the rekka window. Without the held key, a button
  // pressed before SPECIAL would start its normal and pick nothing.
  finisherPick(input) {
    return readButton(input) || ['H', 'M', 'L'].find((b) => input.heldDir(b)) || null;
  }

  // A finisher press with no button waits up to three frames for one, so the
  // SPECIAL and the button may come in either order. True means a finisher
  // started, or the fighter is still waiting for the button.
  resolveFinisherWait(input) {
    if (!(this.finisherWait > 0)) return false;
    const pick = this.finisherPick(input);
    this.finisherWait--;
    if (!pick && this.finisherWait > 0) return true;
    this.finisherWait = 0;
    const rk = this.char.rekka;
    const id = rk && rk.finisher ? rk.finisher[pick || rk.default || 'L'] : null;
    if (id && this.startMove(id)) {
      sfx.special(this.char.moves[id].sound || 'slashM', this);
      return true;
    }
    return false;
  }

  neutralTick(opp, input, game) {
    if (this.grounded) this.faceOpponent(opp);

    if (!this.inputEnabled) {
      this.state = 'idle';
      return;
    }
    // The stance-return transition locks every action for its full length.
    if (this.stanceTransition > 0) {
      this.state = this.grounded ? 'idle' : 'air';
      this.vx = 0;
      return;
    }

    if (this.resolveFinisherWait(input)) return;

    const down = input.heldDir('down');
    this.crouchHeld = down;
    // Intent conversion: a mirrored fighter reads left and right swapped.
    // Facing, blocking (blockHeld) and special motions read the raw input.
    const rawAx = input.axis().x;
    const ax = this.mirrorTimer > 0 ? -rawAx : rawAx;
    // Older glide packs close on every neutral frame; the newer rules keep
    // the parasol open until UP is released.
    if (!this.char.glide || !this.char.glide.closeOnRelease) this.gliding = false;

    if (this.trySuper(input, opp, game)) return;

    // A pack with parkour maps DRIVE to movement instead, so it has no
    // Drive Impact and no dash.
    const pk = parkourDef(this.char);
    // DRIVE IMPACT: down + DRIVE (consumed here so it never becomes a dash).
    if (!pk && down && input.peek('D')) {
      input.pressed('D');
      if (this.startDriveImpact(game)) return;
    }

    // A live decoy turns a neutral SPECIAL into the blast fuse. Peek first so
    // a normal SPECIAL press is never eaten when there is no decoy.
    if (this.ammo && input.peek('S') && tryDetonate(game, this, input)) return;

    if (input.pressed('S')) {
      if (this.doSpecial(input, game)) return;
    }

    const btn = readButton(input);
    if (btn) {
      const held = dirHeld(input, btn);
      const id = this.grounded ? (held.down ? '2' : '5') + btn : 'j' + btn;
      if (this.startMove(id)) return;
    }

    // DRIVE: a parkour pack resolves a tap as a parkour action and a hold as
    // meter charge. Every other pack charges on a hold and dashes on a tap.
    if (pk) {
      const dr = tickParkourButton(this, opp, input, game);
      if (dr === 'started') return;
    } else {
      // Hold DRIVE still to charge meter. A tap still dashes.
      if (input.heldDir('D') && this.meter < MAX_METER) {
        this.gainMeter(TUNE.chargeRate);
        if (this.animClock % 9 === 0) game.vfx.burst(this.x, 66, 2, '#ffd25e');
      }

      if (input.pressed('D')) {
        if (this.startDash(ax === 0 || ax === this.facing ? 'forward' : 'back')) return;
      }
    }

    if (this.grounded && input.pressed('up')) {
      this.state = 'jumpsquat';
      this.stateFrame = 0;
      this.vx = 0;
      this.jumpDir = ax;
      this.jumpFrames = 3;
      this.chaseJump = false;
      return;
    }

    if (this.grounded) {
      if (down) {
        this.state = 'crouch';
        this.vx = 0;
      } else if (ax !== 0) {
        this.state = 'walk';
        this.vx = 0;
        const fwd = ax === this.facing;
        const wm = fwd ? this.stats.walk : (this.stats.walkBack === undefined ? this.stats.walk : this.stats.walkBack);
        this.x += ax * (fwd ? TUNE.walkFwd : TUNE.walkBack) * wm * this.slowMul * fieldWalkMul(this, this.game);
      } else {
        this.state = 'idle';
        this.vx = 0;
      }
    } else {
      this.state = 'air';
      // A free double jump in the air, like the reference. The short delay
      // keeps the jump press that started the first jump from using it up.
      if (this.inputEnabled && this.stateFrame > 6 && input.pressed('up') && this.airJumpUsed < this.airJumpLimit) {
        this.startAirJump(input);
      }
      // Hold UP while falling to glide. The pack sets the fall speed and the
      // frames of glide per air time.
      this.tickGlide(input, ax, game);
    }
  }

  // Generic glide. A pack's `glide` block sets the numbers. Newer flags add
  // the full rules: `afterApex` (open only at or after the apex),
  // `closeOnRelease`, `fastFallClose`, `ceiling` (highest open height),
  // `cancelAirRecovery` (glide out of an air normal's recovery). Packs without
  // those flags keep the old behaviour.
  canOpenGlide(input) {
    const gl = this.char.glide;
    if (!gl || !this.inputEnabled || this.glideLeft <= 0) return false;
    if (this.grounded || this.state !== 'air') return false;
    if (!input || !input.heldDir('up')) return false;
    if (gl.afterApex) {
      if (this.vy > 0.01) return false;
      if (gl.ceiling !== undefined && this.y > gl.ceiling) return false;
    } else if (this.vy >= 1) return false;
    return true;
  }

  tickGlide(input, ax, game) {
    const gl = this.char.glide;
    if (!gl) return;
    if (this.gliding) {
      // Release UP closes the parasol; DOWN drops out of it.
      if (gl.closeOnRelease && !(input && input.heldDir('up'))) this.gliding = false;
      else if (gl.fastFallClose && input && input.pressed('down')) {
        this.gliding = false;
        this.vy = Math.min(this.vy, -(gl.fastFallSpeed || 4.5));
        if (game.vfx) game.vfx.burst(this.x, this.y + 50, 6, '#ffffff');
      } else if (this.glideLeft <= 0) this.gliding = false;
    }
    if (!this.gliding) {
      if (!this.canOpenGlide(input)) return;
      this.gliding = true;
      if (gl.openVfx !== false && game && game.vfx) {
        const garden = this.char.vfxProfile && this.char.vfxProfile.garden;
        const cols = garden && garden.parasol;
        if (cols && cols.length) {
          game.vfx.petalBurst(this.x, this.y + 70, 10, cols, { up: 0.4, spread: 1.8 });
          game.vfx.ring(this.x, this.y + 58, cols[0], 28);
        } else {
          // A pack with no parasol opens with its own theme colour, not petals.
          const c = (this.char.theme && this.char.theme.glow) || '#ffffff';
          game.vfx.ring(this.x, this.y + 58, c, 26);
          game.vfx.burst(this.x, this.y + 58, 10, c);
        }
      }
    }
    this.glideLeft--;
    // A controlled parasol kills the old air speed: left/right is the only
    // drift at `drift` per frame while it is open.
    if (gl.closeOnRelease) this.vx = 0;
    this.x += ax * (gl.drift || 1.4);
    if (this.animClock % 5 === 0) {
      const c = (this.char.theme && this.char.theme.glow) || '#bfefff';
      game.vfx.burst(this.x - this.facing * 8, this.y + 22, 2, c);
      if (gl.trail && game.vfx.spawnPetal) {
        const cols = (this.char.vfxProfile && this.char.vfxProfile.garden && this.char.vfxProfile.garden.parasol) || ['#ffd6e7'];
        game.vfx.spawnPetal(this.x - this.facing * 6, this.y + 30, -this.facing * 0.3, 0.1, 30, 2, cols[this.animClock % cols.length], 0, false);
      }
    }
  }

  // Drive costs may be overridden per pack (`driveCosts`), so a pack can pay
  // one bar for a vanish or a burst without touching the roster default.
  driveCost(kind) {
    const over = this.char.driveCosts;
    if (over && over[kind] !== undefined) return over[kind];
    const key = kind === 'reversal' ? 'pushblock' : kind === 'rush' ? 'dashCancel' : kind === 'impact' ? 'driveImpact' : kind;
    if (over && over[key] !== undefined) return over[key];
    if (kind === 'vanish') return TUNE.vanishCost;
    if (kind === 'burst') return TUNE.burstCost;
    if (kind === 'impact') return TUNE.driveImpactCost;
    if (kind === 'reversal') return TUNE.pushblockCost;
    return TUNE.dashCancelCost;
  }

  // Seated state (picnic): she cannot move, plants grow faster, she gains a
  // little meter, and the parasol shields her from shots that come from above.
  // After `minFrames` any direction or button stands her up with no penalty.
  seatedTick(opp, input, game) {
    this.seatedTime++;
    const seat = this.seatDef || {};
    if (seat.meterPerFrame && this.meter < MAX_METER) this.gainMeter(seat.meterPerFrame);
    if (this.animClock % 10 === 0 && game.vfx) {
      const g = this.char.vfxProfile && this.char.vfxProfile.garden;
      const cols = (g && g.picnic) || ['#fff6c8', '#ffd6e7', '#9dffbf'];
      if (game.vfx.addLight) game.vfx.addLight(this.x + this.facing * 16, 42, 42, cols[0] || '#fff6c8', 0.5, 10);
      if (game.vfx.spawnPetal) {
        game.vfx.spawnPetal(this.x + this.facing * 12, 66, (this.animClock % 20 ? 0.1 : -0.1), 0.2, 30, 2, cols[(this.animClock / 10) % cols.length | 0], 0, false);
      }
    }
    if (this.grounded) {
      this.vx = 0;
      this.vy = 0;
    }
    const min = seat.minFrames === undefined ? 10 : seat.minFrames;
    if (this.stateFrame < min || !input || !this.inputEnabled) return;
    const dir = input.axis();
    // peek() so the press is still there for the action below (doSpecial, trySuper, readButton).
    const anyBtn = input.peek('S') || input.peek('D') || input.peek('P') || input.peek('L') || input.peek('M') || input.peek('H');
    if (!anyBtn && dir.x === 0 && dir.y === 0) return;
    // Stand up and act on the same frame. No penalty, no extra recovery.
    this.leaveSeat(game);
    if (input.pressed('S') && this.doSpecial(input, game)) return;
    // trySuper reads SUPER itself, so do not spend the press first.
    if (this.trySuper(input, opp, game)) return;
    const btn = readButton(input);
    if (btn) {
      const id = this.grounded ? (input.heldDir('down') ? '2' : '5') + btn : 'j' + btn;
      if (this.startMove(id)) return;
    }
    if (input.pressed('D')) {
      if (this.startDash(dir.x === 0 || dir.x === this.facing ? 'forward' : 'back')) return;
    }
    if (dir.y > 0 && this.grounded) {
      this.state = 'jumpsquat';
      this.stateFrame = 0;
      this.vx = 0;
      this.jumpDir = dir.x;
      this.jumpFrames = 3;
      this.chaseJump = false;
      return;
    }
    this.neutralTick(opp, input, game);
  }

  leaveSeat(game) {
    this.seatDef = null;
    this.seatedTime = 0;
    this.state = 'idle';
    this.stateFrame = 0;
    if (game && game.vfx) game.vfx.burst(this.x, 24, 4, '#ffd6e7');
    trace.log('GARDEN', 'LEAVE SEAT');
  }

  faceOpponent(opp) {
    if (!opp) return;
    const dir = opp.x > this.x ? 1 : opp.x < this.x ? -1 : this.facing;
    this.facing = dir;
  }

  doJump() {
    const chase = this.chaseJump;
    this.state = 'air';
    this.stateFrame = 0;
    if (chase) {
      this.chaseUsed = true;
      // The chase jump rises as fast as the launcher sends the victim, so the
      // two arcs meet. It then homes for a short while.
      const opp = this.game.opponentOf(this);
      this.vx = opp ? clamp((opp.x - this.x) / 18, -4.5, 4.5) : this.facing * 2.4;
      this.vy = TUNE.jumpVel * TUNE.chaseJumpMul * this.stats.jump * this.fieldJumpMul();
      this.chaseHome = TUNE.chaseHomeFrames;
      // Keep one air jump for the juggle after the chase jump.
      this.airJumpUsed = Math.max(0, this.airJumpLimit - TUNE.airJumpsAfterChase);
    } else {
      this.vy = TUNE.jumpVel * this.stats.jump * this.fieldJumpMul();
      this.vx = this.jumpDir * 3.4;
      // A normal jump starts clean: no chase steering, no leftover hang.
      this.chaseHome = 0;
      this.airFloat = 0;
      this.airJumpUsed = 0;
    }
    this.chaseJump = false;
    this.jumpFrames = 3;
    this.y = 0.01;
    this.glideLeft = (this.char.glide && this.char.glide.frames) || 0;
    // A ground jump starts a fresh air time for the parkour air budget. A
    // chase jump is not a grounded jump, so it keeps the current budget.
    if (!chase) resetAirParkour(this);
    this.parkourTap = null;
    this.game.vfx.dust(this.x, 0, 0, 6, '#e8eef2');
    sfx.jump(chase ? 'sp' : 'normal', this);
  }

  // A chase jump takes a fresh UP press, or a held or buffered UP on a move
  // that is meant to launch. Every other move still needs the press.
  wantsChase(input, m) {
    if (!input) return false;
    if (input.pressed('up')) return true;
    if (!m || !(m.jumpCancel || m.launch)) return false;
    return input.heldDir('up') || this.upBuffer > 0;
  }

  // Jump out of a connected launcher: 1 frame of squat, then a chase jump.
  startJumpCancel(input) {
    this.upBuffer = 0;
    this.state = 'jumpsquat';
    this.stateFrame = 0;
    this.jumpDir = input ? input.axis().x : 0;
    this.jumpFrames = 1;
    this.chaseJump = true;
    this.move = null;
    this.vx = 0;
    this.vy = 0;
    // A chase jump gives the air dash back, so the follow-up is easy.
    if (TUNE.airDashAfterLauncher) this.airDashUsed = false;
  }

  // Drive Impact: an armored lunge paid from the Drive gauge. Down + DRIVE.
  startDriveImpact(game) {
    if (!this.grounded) return false;
    const cost = this.driveCost('impact');
    if (!this.canSpendDrive(cost)) {
      this.denyDrive(game);
      return false;
    }
    if (!this.startMove('DRIVE_IMPACT', { ignoreStance: true, rawId: true })) return false;
    this.spendDrive(cost, game);
    const feel = TUNE.driveFeel || {};
    if (game && game.vfx) {
      const c = '#c8ff56';
      game.vfx.ring(this.x, 52, c, 44);
      game.vfx.ring(this.x, 52, '#35f08a', 26);
      game.vfx.burst(this.x, 52, 16, c);
      game.vfx.text(this.x, 138, 'DRIVE IMPACT', 24, c);
      game.vfx.impactFrame(c, 0.14);
      game.camera.shake(4, 8);
      void feel;
    }
    sfx.special('expL', this);
    trace.log('DRIVE', 'IMPACT');
    return true;
  }

  startDash(dir) {
    // A pack with `dash: false` gives up the dash (parkour replaces it).
    if (this.char.dash === false) return false;
    if (!this.grounded) {
      if (!this.airDashEnabled) return false;
      if (this.airDashUsed) return false;
      this.airDashUsed = true;
      this.state = 'airdash';
      this.stateFrame = 0;
      this.vy = 0;
      this.move = null;
      this.game.vfx.dust(this.x, this.y, this.facing, 8, '#e8eef2');
      return true;
    }
    // A pack may give its grounded dash a cooldown in frames.
    const cd = Math.max(0, Math.round(Number(this.char.dash && this.char.dash.cooldown) || 0));
    if (cd && this.dashCd > 0) return false;
    this.state = dir === 'back' ? 'dashback' : 'dash';
    this.stateFrame = 0;
    this.vx = 0;
    this.move = null;
    if (cd) this.dashCd = cd;
    // A data-driven backdash invulnerability window: frames [from, to].
    if (dir === 'back' && this.stats.backdashInvuln) {
      const bi = this.stats.backdashInvuln;
      this.invulnTimer = Math.max(this.invulnTimer, Math.max(1, bi[1] - bi[0] + 1));
    }
    // A pack may blink instead of running. All of it is data.
    const tel = this.char.dash && this.char.dash.type === 'teleport' ? this.char.dash : null;
    if (tel) {
      const c = tel.color || '#b07dff';
      const from = this.x;
      const dist = (tel.distance || 90) * (dir === 'back' ? -1 : 1);
      this.x = clamp(this.x + dist * this.facing, WALL, STAGE_W - WALL);
      this.invulnTimer = Math.max(this.invulnTimer, tel.invuln === undefined ? 5 : tel.invuln);
      this.game.vfx.ring(from, 50, c, 46);
      this.game.vfx.burst(from, 50, 20, c);
      this.game.vfx.ring(this.x, 50, c, 58);
      this.game.vfx.burst(this.x, 50, 26, '#ffffff');
      this.game.vfx.afterimage(this, { tint: c, alpha: 0.5, fade: 0.12 });
      sfx.special('elec', this);
      return true;
    }
    const rushDir = dir === 'back' ? -this.facing : this.facing;
    if (this.char.sound && this.char.sound.dashCue) sfx.special('dashCue', this);
    const rushPal = this.driveRushPalette;
    this.game.vfx.dust(this.x, 0, rushDir, 6, (rushPal && rushPal.light) || '#d8ffe9');
    this.game.vfx.driveRushTrail(this.x - rushDir * 10, this.y + 34, rushDir, dir === 'back' ? 0.5 : 0.9, rushPal);
    this.game.vfx.ring(this.x, 12, (rushPal && rushPal.accent) || '#8dffb6', dir === 'back' ? 16 : 22);
    if (dir !== 'back') {
      mirageOnDash(this.game, this);
      profileEvent(this.game, this, 'dashStart', { dir: this.facing });
    }
    return true;
  }

  // A short homing dash toward the foe. Used as a cancel off a heavy or special.
  startChaseDash() {
    if (this.char.dash === false) return false;
    if (!this.grounded && !this.airDashEnabled) return false;
    const opp = this.game.opponentOf(this);
    if (opp) this.facing = opp.x >= this.x ? 1 : -1;
    if (this.grounded) {
      this.state = 'dash';
      this.vy = 0;
    } else {
      this.state = 'airdash';
      this.airDashUsed = true;
      this.vy = Math.max(this.vy, 0.5);
    }
    this.stateFrame = 0;
    this.move = null;
    this.vx = 0;
    this.game.vfx.ring(this.x, this.y + 50, '#2fd6e6', 22);
    this.game.vfx.text(this.x, 122, 'HOMING DASH', 14, '#2fd6e6');
    return true;
  }

  // Air normal jump cancel: one double jump per air time.
  startAirJump(input) {
    if (this.airJumpUsed >= this.airJumpLimit) return false;
    this.airJumpUsed++;
    this.state = 'air';
    this.stateFrame = 0;
    this.move = null;
    this.vy = TUNE.airJumpVel * this.stats.jump * this.fieldJumpMul();
    const dirRaw = input ? input.axis().x : 0;
    const dir = this.mirrorTimer > 0 ? -dirRaw : dirRaw;
    this.vx = dir * TUNE.airJumpDrift;
    this.y = Math.max(this.y, 0.01);
    this.airDashUsed = false;
    this.glideLeft = (this.char.glide && this.char.glide.frames) || 0;
    this.game.vfx.ring(this.x, this.y + 40, '#ffffff', 18);
    sfx.jump('air', this);
    return true;
  }

  dashTick(opp, input, game) {
    // A teleport dash has already moved her. Hold the pose for a few frames.
    if (this.char.dash && this.char.dash.type === 'teleport') {
      if (this.stateFrame >= 5) this.toNeutral();
      return;
    }
    const back = this.state === 'dashback';
    const dur =
      back && this.stats.backdashFrames !== undefined
        ? Math.max(1, this.stats.backdashFrames)
        : this.stats.dashFrames === undefined
          ? TUNE.dashFrames
          : Math.max(1, this.stats.dashFrames);
    const recover = back && this.stats.backdashRecover !== undefined ? this.stats.backdashRecover : this.stats.dashRecover || 0;
    const speed =
      TUNE.dashSpeed *
      (back ? (this.stats.backdashSpeed === undefined ? 0.78 * this.stats.dash : this.stats.backdashSpeed) : this.stats.dash) *
      this.slowMul;
    const dir = back ? -this.facing : this.facing;
    if (this.stateFrame <= dur) {
      this.x += dir * speed * Math.pow(TUNE.dashDecay, this.stateFrame);
    }
    // A char with theme.trail leaves a rainbow behind every dash step.
    if (this.char.theme && this.char.theme.trail) {
      game.vfx.rainbowTrail(this.x - dir * 12, this.y + 32, this.stateFrame * 1.7, 4, 34);
      if (this.stateFrame % 3 === 0) {
        game.vfx.afterimage(this, { rainbow: this.stateFrame * 0.5, alpha: 0.42, fade: 0.08 });
      }
    }
    // Drive Rush paint ribbons stream behind every forward dash and backdash,
    // in the character's own colours (theme.driveRush).
    const rushPal = this.driveRushPalette;
    const rushTint = (rushPal && (rushPal.accent || rushPal.main)) || '#7dffc4';
    if (back) {
      if (this.stateFrame % 2 === 0) game.vfx.driveRushTrail(this.x + this.facing * 10, this.y + 32, -this.facing, 0.55, rushPal);
    } else {
      game.vfx.driveRushTrail(this.x - this.facing * 14, this.y + 34, this.facing, 0.9, rushPal);
      if (this.stateFrame % 4 === 0) game.vfx.afterimage(this, { tint: rushTint, alpha: 0.34, fade: 0.11 });
    }
    // Legacy backdash invulnerability. A pack with stats.backdashInvuln sets
    // its own window in startDash instead.
    if (back && this.stateFrame === 2 && !this.stats.backdashInvuln) this.invulnTimer = Math.max(this.invulnTimer, 6);
    if (this.stateFrame % 2 === 0) profileEvent(this.game, this, 'dashTick', { dir });

    if (input && this.inputEnabled) {
      if (this.trySuper(input, opp, game)) return;
      if (input.pressed('S') && this.doSpecial(input, game)) return;
      const btn = readButton(input);
      if (btn) {
        const id = (input.heldDir('down') ? '2' : '5') + btn;
        if (this.startMove(id)) return;
      }
      if (input.pressed('D')) {
        this.state = 'air';
        this.stateFrame = 0;
        this.vy = 11.2;
        this.vx = dir * 3.4;
        return;
      }
      if (input.pressed('up')) {
        this.state = 'jumpsquat';
        this.stateFrame = 0;
        const jx = input.axis().x;
        this.jumpDir = this.mirrorTimer > 0 ? -jx : jx;
        this.jumpFrames = 3;
        this.chaseJump = false;
        return;
      }
    }
    if (this.stateFrame > dur + 2 + recover) {
      // A pack may turn its forward dash into a launch into the air.
      const air = !back && this.char.dash && this.char.dash.toAir;
      if (air) {
        const c = (this.char.theme && this.char.theme.glow) || '#e5384f';
        this.state = 'air';
        this.stateFrame = 0;
        this.vy = air.vy || 8;
        this.vx = this.facing * (air.vx || 3);
        this.airDashUsed = false;
        this.glideLeft = (this.char.glide && this.char.glide.frames) || 0;
        this.y = Math.max(this.y, 0.01);
        game.vfx.bats(this.x, this.y + 30, 10, { dir: this.facing, color: c, spread: 18, speed: 1.8, life: 28 });
        game.vfx.ring(this.x, 10, c, 36);
        game.camera.shake(2, 6);
        return;
      }
      this.toNeutral();
    }
  }

  airDashTick(input, game) {
    // A pack may shorten or lengthen its air dash with `stats.airDashFrames`
    // and `stats.airDashSpeed`; packs without them keep the TUNE values.
    const adFrames = this.stats.airDashFrames === undefined ? TUNE.airDashFrames : this.stats.airDashFrames;
    const adSpeed = this.stats.airDashSpeed === undefined ? TUNE.airDashSpeed : this.stats.airDashSpeed;
    if (this.stateFrame <= adFrames) {
      this.x +=
        this.facing *
        adSpeed *
        this.stats.airDash *
        this.slowMul *
        Math.pow(0.94, this.stateFrame);
    }
    if (this.char.theme && this.char.theme.trail) {
      game.vfx.rainbowTrail(this.x, this.y + 34, this.stateFrame * 1.7, 4, 34);
      if (this.stateFrame % 3 === 0) {
        game.vfx.afterimage(this, { rainbow: this.stateFrame * 0.55, alpha: 0.42, fade: 0.08 });
      }
    }
    const airPal = this.driveRushPalette;
    game.vfx.driveRushTrail(this.x - this.facing * 12, this.y + 32, this.facing, 0.85, airPal);
    if (this.stateFrame % 4 === 0) game.vfx.afterimage(this, { tint: (airPal && (airPal.accent || airPal.main)) || '#7dffc4', alpha: 0.32, fade: 0.11 });
    this.vy = Math.max(this.vy, -1);
    if (this.stateFrame > adFrames + 1) this.state = 'air';
    if (input && this.inputEnabled) {
      if (this.trySuper(input, null, game)) return;
      if (input.pressed('S')) {
        if (this.startMove('jS')) return;
      }
      const btn = readButton(input);
      if (btn && this.startMove('j' + btn)) return;
    }
  }

  // ------------------------------------------------------------------ specials and supers

  // No motion inputs: SPECIAL plus a direction picks the move.
  //   SPECIAL            amulet
  //   FORWARD + SPECIAL  rising anti-air
  //   BACK + SPECIAL     spinning hurricane kick (packs that have 412S)
  //   DOWN + SPECIAL     boundary warp
  //   AIR + SPECIAL      dive kick
  doSpecial(input, game, opts = {}) {
    if (!this.grounded) {
      // A pack may name its own air special, or give the air its own four,
      // one per direction. Without either, the dive is the default.
      const ad = dirHeld(input, 'S');
      const afwd = this.facing > 0 ? ad.right : ad.left;
      const aback = this.facing > 0 ? ad.left : ad.right;
      const picks = ad.down ? ['j214S'] : afwd ? ['j623S'] : aback ? ['j412S'] : ['j236S'];
      picks.push('jS');
      let airId = this.char.airSpecial || 'jS';
      for (const p of picks) if (this.char.moves[p]) { airId = p; break; }
      const airMove = this.char.moves[airId];
      sfx.special((airMove && airMove.sound) || 'energy', this);
      return this.startMove(airId);
    }
    // Rekka: SPECIAL again inside the window continues the series. On the last
    // press the button picks the finisher.
    const rk = this.char.rekka;
    if (rk && rk.stages && this.rekkaStage > 0 && (this.game.frame || 0) <= this.rekkaUntil) {
      let rid = null;
      if (this.rekkaStage < rk.stages.length) rid = rk.stages[this.rekkaStage];
      else if (rk.finisher) {
        const btn = this.finisherPick(input);
        if (btn) rid = rk.finisher[btn];
        else {
          // No button yet: the press may land a frame or two later.
          this.finisherWait = 3;
          return true;
        }
      } else if (this.state === 'attack') {
        // The series is complete and has no finisher. A press while the last
        // stage still plays must not skip its recovery and restart the chain.
        return true;
      }
      if (rid && this.char.moves[rid] && this.startMove(rid)) {
        sfx.special(this.char.moves[rid].sound || 'slashM', this);
        return true;
      }
    }
    const d = dirHeld(input, 'S');
    const fwd = this.facing > 0 ? d.right : d.left;
    const back = this.facing > 0 ? d.left : d.right;
    const id = this.specialChoice(input);
    // A pack may give each special its own cue.
    const mv = this.char.moves[id];
    if (!mv) return false;
    sfx.special(mv.sound || 'energy', this);
    return this.startMove(id, opts);
  }

  // Direction + SPECIAL picks the special. A pack may remap the five slots
  // with `specialInput`, so a neutral SPECIAL can be a counter stance while
  // down+forward still casts the orb. Packs without the map keep the old order.
  specialChoice(input) {
    const d = dirHeld(input, 'S');
    const fwd = this.facing > 0 ? d.right : d.left;
    const back = this.facing > 0 ? d.left : d.right;
    const map = this.char.specialInput;
    if (map) {
      let key = null;
      if (d.down && fwd && map.downForward) key = map.downForward;
      else if (d.down && back && map.backDown) key = map.backDown;
      else if (d.down && map.down) key = map.down;
      else if (fwd && map.forward) key = map.forward;
      else if (back && map.back) key = map.back;
      else if (map.neutral) key = map.neutral;
      if (key) return key;
    }
    if (d.down) return '214S';
    if (fwd) return '623S';
    if (back && this.char.moves['412S']) return '412S';
    return '236S';
  }

  // Spend meter on a super. Levels are picked with SUPER + strength.
  useSuper(level, opp, game) {
    const cost = TUNE.superCost[level];
    const target = opp || game.opponentOf(this);
    if (!cost || this.meter < cost || game.cinematic) return false;
    if (!target || target.state === 'ko') return false;
    // A pack may play levels 1 and 2 as moves (a spell, a field) instead of a cut.
    if (level < 3 && this.char.supers === 'moves') {
      const id = 'SP' + level;
      if (!this.char.moves[id]) return false;
      this.meter -= cost;
      if (!this.startMove(id, { ignoreStance: true })) {
        this.meter += cost;
        return false;
      }
      const sm = this.char.moves[id];
      if (sm && sm.sound) sfx.special(sm.sound, this);
      // A tiered resource can burn off on a Level 1 or 2 super. Packs without
      // loss.onSuper lose nothing (Meiling is unchanged).
      this.loseResource(this.resourceLoss('onSuper'));
      // A lesson can name the super it wants to see.
      if (this.game.tut) {
        this.game.tut.super = true;
        this.game.tut[`use:SP${level}`] = true;
      }
      if (this.game.superCutIn) this.game.superCutIn(this, id, level);
      return true;
    }
    this.meter -= cost;
    // Level 1 and 2 run as a cinematic, so the lesson goal is set here: a
    // cinematic never becomes this.move.
    if (this.game.tut) {
      this.game.tut.super = true;
      this.game.tut[`use:SP${level}`] = true;
    }
    sfx.special('expL', this);
    if (level === 3) return this.startMove('SP3', { ignoreStance: true });
    // A cutscene super never runs startMove, so the line plays here.
    sfx.voice('SP' + level, this);
    game.startCinematic(this, target, level);
    // Report success: the cinematic owns the fighters until it ends.
    return true;
  }

  trySuper(input, opp, game) {
    if (!this.inputEnabled) return false;
    // SUPER must be pressed with the strength button, give or take a few
    // frames. A held SUPER never turns a normal into a super.
    const win = TUNE.superWindow || 4;
    let pFresh = false;
    if (input.lastPressFrame) {
      const pAt = input.lastPressFrame('P');
      pFresh = pAt >= 0 && input.frame - pAt <= win;
    } else if (input.peek) {
      // Scripted inputs (the CPU) have no press history, so a live press counts.
      pFresh = input.peek('P');
    }
    if (!pFresh) return false;
    let level = 0;
    let strength = '';
    if (input.peek('H')) {
      level = 3;
      strength = 'H';
    } else if (input.peek('M')) {
      level = 2;
      strength = 'M';
    } else if (input.peek('L')) {
      level = 1;
      strength = 'L';
    }
    if (!level) return false;
    // A pack may make level 1 or 2 a move that starts in the air.
    if (!this.grounded) {
      const air = this.char.supers === 'moves' ? this.char.moves['SP' + level] : null;
      if (!air || air.stance !== 'air') return false;
    }
    if (this.meter < TUNE.superCost[level]) {
      // Spend only SUPER: the strength press still becomes a normal attack.
      input.pressed('P');
      game.vfx.text(this.x, 120, 'NOT ENOUGH METER', 24, '#ffd25e');
      return false;
    }
    if (input.use) input.use('P');
    else input.pressed('P');
    input.pressed(strength);
    return this.useSuper(level, opp, game);
  }

  // ------------------------------------------------------------------ moves

  // One normal may appear only TUNE.sameMoveLimit times inside one combo. A slow
  // mash therefore cannot loop the same light attack forever.
  canUseMove(id) {
    // Specials repeat only a set number of times per combo, so a short special
    // cannot loop the same route forever.
    const base = id.includes('@') ? id.slice(0, id.indexOf('@')) : id;
    const special = /^(236|623|214|412)S(@|$)/.test(id);
    if (!/^[25j][LMH](@|$)/.test(id) && !special) return true;
    // A companion command is not a new attack: pressing it again recalls or
    // strikes with the ally already on the field. It may repeat inside a combo.
    const mv = this.char.moves[id];
    // A reload is a utility action, not an attack: it is never limited by the
    // same-special-in-one-combo rule.
    if (mv && mv.reload) return true;
    if (mv && mv.doll && (this.familiars || []).some((d) => !d.dead && d.kind === 'spirit' && d.state !== 'heel' && d.state !== 'dispersed')) {
      return true;
    }
    const opp = this.game ? this.game.opponentOf(this) : null;
    const c = this.game ? this.game.combo : null;
    // "In a combo" means the counter is live for this fighter, or the victim is
    // still in stun. The combo counter is the definition players see on screen.
    const live = c && c.chain > 0 && c.side === this.side;
    const inStun =
      opp && (opp.state === 'hitstun' || opp.state === 'launched' || opp.state === 'blockstun');
    if (!live && !inStun) {
      this.comboUsed.length = 0;
      resetParkourCombo(this);
    }
    const limit = special ? TUNE.sameSpecialLimit : (mv && mv.repeat ? Math.max(1, Math.round(mv.repeat)) : TUNE.sameMoveLimit);
    // A stance variant ("5M@tiger") is its own attack, so Flow Shift lets the
    // same button appear again in one combo. Packs without variants are unchanged.
    const used = this.comboUsed.filter((m) => m === id).length;
    if (used >= limit) return false;
    this.comboUsed.push(id);
    return true;
  }

  startMove(id, opts = {}) {
    // A stance maps the pressed move to a variant when one exists.
    if (!opts.rawId && this.stance) {
      const def = this.stanceDef();
      const alt = def && def.variants && def.variants[id];
      if (alt && this.char.moves[alt]) id = alt;
    }
    // Flow: inside a flow window a listed move resolves to its variant
    // (`variants: { "2M": { "from": "PK_SLIDE", "id": "2M@slide" } }`).
    if (!opts.rawId && !opts.stanceOnly) {
      const fv = flowResolve(this, id);
      if (fv) id = fv;
    }
    // A character state can replace a move (`replaceMoves`).
    const rep = stateReplaceMove(this, id);
    if (rep && this.char.moves[rep]) id = rep;
    let move = this.char.moves[id];
    if (!move) return false;
    // An empty resource basket: a move with `manaCost` and `emptyVariant` comes
    // out as its harmless fallback instead of being denied.
    if (move.manaCost > 0 && move.emptyVariant && this.resource < move.manaCost) {
      const em = this.char.moves[move.emptyVariant];
      if (em) {
        id = move.emptyVariant;
        move = em;
      }
    }
    // A moved special can shorten itself when it is cancelled from a
    // hit-confirmed normal at a high enough resource tier (Gourd Swig).
    if (move.tierShorten && opts.hitConfirmed && this.tierIndex() >= (move.tierShorten.minTier || 0)) {
      const total = Math.max(move.startup + move.active, move.tierShorten.total || move.total);
      move = { ...move, total, recovery: Math.max(0, total - move.startup - move.active) };
      if (this.game && this.game.vfx) this.game.vfx.text(this.x, 132, move.tierShorten.text || 'QUICK SIP', 16, this.resourceDef && this.resourceDef.color);
    }
    // A bouquet move spends one blossom. With the bouquet empty it comes out
    // as the pack's weak fallback move, so there is never a dead button.
    let blossomSlot = -1;
    if (move.spendsBlossom && this.blossoms.length) {
      const idx = this.blossoms.findIndex((v) => v <= 0);
      if (idx >= 0) blossomSlot = idx;
      else {
        const emptyId = this.bouquetDef && this.bouquetDef.emptyMove;
        const em = emptyId && this.char.moves[emptyId];
        if (!em) return false;
        move = em;
        id = emptyId;
      }
    }
    if (move.disabled) return false;
    // Generic spell gates: mana cost, drained lock and blink charges.
    {
      const deny = spellDeny(this, move);
      if (deny) {
        if (this.game && this.game.vfx) this.game.vfx.text(this.x, 128, deny, 18, (this.resourceDef && this.resourceDef.color) || '#b07cff');
        return false;
      }
    }
    // Parkour rules: budget, once-per-combo, cooldown, wall and vault checks.
    if (move.parkour && !parkourAllowed(this, id, move)) return false;
    // Disorient rule for a pack's gaze: not usable while she is disoriented.
    if (move.notWhileMirrored && this.mirrorTimer > 0) return false;
    // Magazine and reload rules: ammo cost, partial volley, dry click,
    // empty fallback and the active-reload window state.
    if (this.ammo) {
      const plan = planAmmoMove(this, id, move, opts || {}, this.game);
      if (!plan) return false;
      if (plan.move !== move) move = plan.move;
      if (plan.id !== id) id = plan.id;
      this._ammoPlan = plan;
    } else {
      this._ammoPlan = null;
    }
    // A unique projectile (a gaze beam) cannot be on screen twice.
    if (move.projectile && move.projectile.unique && this.game && (this.game.projectiles || []).some((p) => !p.dead && p.owner === this && p.def && p.def.unique === move.projectile.unique)) {
      return false;
    }
    // A decoy: one at a time and no recast during its cooldown.
    if (move.spawnDecoy) {
      const sd = move.spawnDecoy === true ? {} : move.spawnDecoy;
      const kind = sd.kind || 'decoy';
      if (kind === 'decoy' && this.decoyCd > 0) return false;
      if (this.game && (this.game.decoys || []).some((d) => !d.dead && d.owner === this && (kind === 'decoy' || d.kind === 'decoy'))) return false;
    }
    // A move may refuse to start when the resource is too full (a swig that
    // would tip into a blackout). Data: move.resourceBelow.
    if (move.resourceBelow !== undefined && this.resource >= move.resourceBelow) {
      if (this.game && this.game.vfx) {
        this.game.vfx.text(this.x, 128, move.tooFull || 'TOO FULL!', 18, (this.resourceDef && this.resourceDef.color) || '#ffd25e');
      }
      return false;
    }
    if (this.stanceTransition > 0 && !opts.ignoreTransition) return false;
    if (move.requiresFamiliar && !hasUsableFamiliar(this)) return false;
    if ((this.cooldowns[id] || 0) > 0) return false;
    if (move.mirage && mirageHasType(this, move.mirage.type)) return false;
    if (this.state === 'ko' || this.state === 'launched' || this.state === 'knockdown') return false;
    if (this.state === 'seated') return false;
    if (move.stance === 'air' && this.grounded) return false;
    if (move.stance !== 'air' && !this.grounded && !opts.ignoreStance) return false;
    if (move.cost && this.meter < move.cost) return false;
    // Some moves need room: a picnic cannot start with the foe in her face.
    if (move.minFoeDist) {
      const opp = this.game && this.game.opponentOf ? this.game.opponentOf(this) : null;
      if (opp && opp.state !== 'ko' && Math.abs(opp.x - this.x) < move.minFoeDist) {
        if (this.game.vfx) this.game.vfx.text(this.x, 126, move.tooClose || 'TOO CLOSE', 18, '#ffd6e7');
        return false;
      }
    }
    if (!this.canUseMove(id)) return false;
    if (move.cost) this.meter -= move.cost;
    if (blossomSlot >= 0) {
      this.blossoms[blossomSlot] = (this.bouquetDef && this.bouquetDef.regrow) || 40;
      this.blossomSlot = blossomSlot;
      if (this.game && this.game.vfx) {
        const p = this.bouquetPos(blossomSlot);
        const cols = (this.char.vfxProfile && this.char.vfxProfile.garden && this.char.vfxProfile.garden.bouquet) || ['#ffd6e7', '#fff5fa', '#ffffff'];
        this.game.vfx.petalBurst(p.x, p.y, 5, cols, { up: 0.4, spread: 1.4 });
      }
    }
    if (move.cooldown && !move.mirage) this.cooldowns[id] = move.cooldown;
    if (move.invuln) this.invulnTimer = Math.max(this.invulnTimer, move.invuln[1]);
    // A grab is decided once per move: the hits that follow do not try again.
    this.grabDenied = false;
    this.moveGaveResource = false;
    this.contactBlocked = false;
    this.throwVictim = null;

    // A super may hold the whole fight for a beat. Both fighters stop, so the
    // freeze costs neither player a frame. Data: move.superFreeze (frames).
    if (move.superFreeze) {
      const n = Math.max(1, Math.round(move.superFreeze));
      this.hitstop = Math.max(this.hitstop, n);
      const opp = this.game && this.game.opponentOf ? this.game.opponentOf(this) : null;
      if (opp) opp.hitstop = Math.max(opp.hitstop, n);
      if (this.game.vfx) {
        this.game.vfx.impactFrame((this.char.theme && this.char.theme.glow) || '#ffffff', 0.55);
      }
    }

    // Casting takes the next element from the pack's queue and advances it.
    this.element = null;
    if (move.elementCast && this.elements) {
      const i = this.elementIndex % this.elements.length;
      const el = this.elements[i];
      this.elementIndex = (i + 1) % this.elements.length;
      this.element = el;
      if (el.cue) sfx.special(el.cue, this);
      trace.log('CAST', el.id);
    }

    // The air of the swing, first frame. Every striking style makes one.
    sfx.swing(move.style, this);

    // A pack may record a shout for this move. Silent when it has none.
    sfx.voice(id, this);

    this.state = 'attack';
    this.stateFrame = 0;
    this.move = move;
    this.moveFrame = 0;
    this.chargeFrames = 0;
    this.chargeLevel = 0;
    this.charging = false;
    this.plungeDone = false;
    // Capture the copy after the pose changes, so it holds the first frame of
    // the move rather than the idle she left behind.
    if (move.mirage) mirageOnMoveStart(this.game, this, move, id);
    this.hitIds.clear();
    this.hitDone.clear();
    this.projFired = 0;
    this.armorLeft = this.initArmor(move);
    this.holdPending = false;
    this.holdResolved = !move.hold;
    // THIRST: a special costs blood. A dry cast still comes out, but weak.
    this.bloodSpent = true;
    if (move.bloodCost && this.bloodMax) {
      if (this.blood >= move.bloodCost) {
        this.blood -= move.bloodCost;
        const bc = (this.char.blood && this.char.blood.color) || '#c42a3e';
        this.game.vfx.bloodSplat(this.x + this.facing * 14, 56, 3, { color: bc, dir: this.facing, spread: 4, power: 0.5 });
      } else {
        this.bloodSpent = false;
        this.game.vfx.text(this.x, 134, 'THIRSTY', 18, '#ff8a97');
      }
    }
    this.projectileSpawned = false;
    this.dollDone = false;
    this.decoyDone = false;
    this.gazeFxDone = false;
    this.bookShotsFired = 0;
    this.fieldCastDone = false;
    spellStart(this, move);
    this._ammoRefilledFor = null;
    this.volley = this._ammoPlan && this._ammoPlan.volley ? this._ammoPlan.volley : null;
    this.reloadInfo = this._ammoPlan && this._ammoPlan.reloadInfo ? this._ammoPlan.reloadInfo : null;
    this._ammoPlan = null;
    this.connected = false;
    this.contactFrame = -1;
    this.eventDone = new Set();
    this.wallBounced = false;
    if (this.grounded) this.vx = 0;
    // A flow window belongs to the parkour move that opened it; a new
    // non-parkour move closes it. `faceOpp` turns her toward the foe on the
    // first frame (a flow variant that hits behind her after a cross-under).
    if (!move.parkour) {
      this.flowTimer = 0;
      this.flowFrom = null;
    }
    if (move.faceOpp) {
      const fo = this.game && this.game.opponentOf ? this.game.opponentOf(this) : null;
      if (fo && fo.x !== this.x) this.facing = fo.x > this.x ? 1 : -1;
    }
    this.parkourCrossed = false;
    this.parkourVxLeft = null;
    this.wallRebounded = false;
    this.wallRebound = false;
    this.wallReboundAt = 0;
    this.wallReboundUntil = 0;
    if (move.parkour) onParkourStart(this, id, move, this.game, opts);
    // An air normal gives a small lift, so the attacker stays with the victim.
    if (!this.grounded && move.stance === 'air' && /^j[LMH]$/.test(id)) {
      this.vy = Math.max(this.vy, TUNE.airNormalLift);
    }
    // A move may close the parasol, or open a fresh glide budget.
    if (this.char.glide && this.char.glide.closeOnRelease) this.gliding = false;
    if (move.glideReset && this.char.glide) this.glideLeft = this.char.glide.frames || this.glideLeft;
    this.sproutDone = false;
    this.lastHitName = move.name;
    // A flow-shift move changes stance as it starts; a forced-stance super
    // returns the pack to its home stance for the recovery and after it.
    if (move.stanceToggle) this.toggleStance();
    if (move.forcesStance && this.stance !== move.forcesStance) {
      this.setStance(move.forcesStance, { full: true, transition: 0, reason: 'move' });
    }
    // A rekka series remembers where it is.
    const rk = this.char.rekka;
    if (rk && rk.stages) {
      const at = rk.stages.indexOf(id);
      const fin = !!rk.finisher && Object.values(rk.finisher).includes(id);
      if (at >= 0) {
        this.rekkaStage = at + 1;
        // A stage may name its own chain window [first, last] relative to the
        // move start. Without it the old whole-move window applies.
        this.rekkaUntil = (this.game.frame || 0) + (Array.isArray(move.chainWindow) ? move.chainWindow[1] : move.total + (rk.window || 14));
        // Tell the player the series can continue, so the follow-up is not a
        // secret.
        if (at + 1 < rk.stages.length || rk.finisher) {
          this.game.vfx.text(this.x, 142, 'SPECIAL AGAIN', 14, '#ffd25e');
        }
      } else if (fin || (this.game.frame || 0) > this.rekkaUntil) {
        // A finisher closes the series. A normal that starts inside the window
        // keeps it alive, so the button pressed before SPECIAL can still pick
        // a finisher.
        this.rekkaStage = 0;
        this.rekkaUntil = 0;
      }
    }
    // A live super starts its real-time sequence. It takes over the state
    // machine from here (flash, then charge) with no cinematic.
    if (move.liveSuper && this.game && this.game.liveSupers) {
      this.game.liveSupers.start(this, move);
      trace.log('ATK', id);
      return true;
    }
    trace.log('ATK', id);
    return true;
  }

  attackTick(opp, input, game) {
    let att = this.move;
    if (!att) {
      this.toNeutral();
      return;
    }

        if (input && this.inputEnabled) {
      // Magazine inputs come first: the active-reload press, its 3-frame
      // buffer and the dry-click cancel must not start another special.
      if (this.ammo) {
        const ar = ammoInputTick(this, this.move, input, game);
        if (ar || this.state !== 'attack' || !this.move) return;
        if (this.move !== att) {
          att = this.move;
        }
      }
      // Flow cancels: inside a parkour flow window, a listed move starts at
      // once and the running parkour move ends (its data may open a new one).
      if (this.flowTimer > 0) {
        if (parkourTryFlowCancel(this, opp, input, game)) return;
        if (this.state !== 'attack' || this.move !== att) return;
      }
      this.updateHoldUpgrade(input, game);
      if (this.state !== 'attack' || !this.move) return;
      att = this.move;
      this.tryCancels(opp, input, game);
      // A cancel can start a new move on this same frame. The rest of this tick
      // belongs to the old move, so stop: no free frame, no stale effects.
      if (this.state !== 'attack' || this.move !== att) return;
    }
    const m = att;
    // Generic data-driven spell hooks: blink, barrier, book shots, field cast.
    if (m.blink) tickBlink(this, m, input, game);
    if (m.barrier && this.moveFrame === m.startup) startBarrier(this, m);
    if (m.bookShots) tickBookShots(this, m, game);
    if (m.field) tickFieldCast(this, m, game);
    // A scripted command throw keeps the attacker in this move while the
    // victim is held. It deals its damage and releases on scripted frames.
    if (this.throwVictim) {
      this.throwActorTick(game);
      return;
    }
    // One-time move events, keyed by frame: shockwaves, floor decals, healing
    // pillars, stomps, comic lettering and camera hits. Pure data.
    if (Array.isArray(m.events)) {
      for (const ev of m.events) {
        if (ev.frame === this.moveFrame && !(this.eventDone && this.eventDone.has(ev))) {
          if (!this.eventDone) this.eventDone = new Set();
          this.eventDone.add(ev);
          this.runMoveEvent(ev, game);
        }
      }
    }
    // A move may feed the resource at one frame (Gourd Swig).
    if (m.resourceGain && !this.moveGaveResource && this.moveFrame >= (m.resourceFrame === undefined ? m.startup + m.active - 1 : m.resourceFrame)) {
      this.moveGaveResource = true;
      this.gainResource(m.resourceGain, 'move');
    }
    // Ammo volleys (one shot per scheduled frame) and super refills.
    if (this.ammo) {
      tickVolley(this, m, game);
      refillAtActiveEnd(this, m);
    }
    // Glide-cancel out of the recovery of an air normal. Glide cannot start
    // during the startup; it opens only once the active frames are done.
    const glc = this.char.glide;
    if (
      m.stance === 'air' && glc && glc.cancelAirRecovery && this.inputEnabled && input && !this.grounded &&
      this.moveFrame >= m.startup + m.active && this.glideLeft > 0 && input.heldDir('up')
    ) {
      const ax = input.axis().x;
      this.endMove();
      this.state = 'air';
      this.stateFrame = 0;
      this.tickGlide(input, ax, game);
      return;
    }
    profileEvent(game, this, 'attackTick', { move: m, frame: this.moveFrame });
    // A catch window that closed without taking a hit leaves a faint ring.
    if (m.catch && this.moveFrame === m.startup + m.active) {
      profileEvent(game, this, 'catchWhiff', { x: this.x, y: this.y, dir: this.facing, move: m });
    }
    // A move may raise a short HUD icon when its active frames end with no
    // contact at all (data: move.whiffHud).
    if (m.whiffHud && !this.connected && this.moveFrame === m.startup + m.active) {
      if (!this.moveCd) this.moveCd = {};
      this.moveCd[m.id] = m.whiffHud.frames === undefined ? 30 : m.whiffHud.frames;
      profileEvent(game, this, 'whiff', { x: this.x, y: this.y, dir: this.facing, move: m });
    }
    // Her theme leaves a small swarm behind every swing.
    if (this.char.theme && this.char.theme.bats && m.startup > 0 && this.moveFrame % 6 === 0) {
      game.vfx.bats(this.x - this.facing * 18, this.y + 34 + (this.moveFrame % 12), 2, {
        dir: -this.facing, color: this.char.theme.glow, spread: 6, life: 26,
      });
    }

    // Parkour move data: wall-run pin, air-flip hover, travel cut, whiff cross.
    if (m.parkour) parkourMoveTick(this, game);
    // A move may rebound off the stage wall and turn around (Inferno Run).
    if (m.wallRebound && !this.wallRebounded && this.moveFrame >= (m.wallRebound.from || 0)) {
      const lo = wallLo();
      const hi = wallHi();
      if ((this.facing < 0 && this.x <= lo + 0.5) || (this.facing > 0 && this.x >= hi - 0.5)) {
        this.wallRebounded = true;
        this.wallRebound = true;
        this.wallReboundAt = this.moveFrame;
        this.wallReboundUntil = this.moveFrame + (m.wallRebound.frames || 0);
        this.facing = -this.facing;
        trace.log('PARKOUR', `WALL REBOUND ${m.id}`);
        profileEvent(game, this, 'wallRebound', { x: this.x, y: this.y + 40, dir: this.facing, move: m });
      }
    }
    if (m.moveSelf && this.moveFrame < m.moveSelf.frames) {
      if (m.moveSelf.at === undefined || this.moveFrame >= m.moveSelf.at) this.vx = m.moveSelf.vx * this.facing;
    } else if (m.moveSelf && this.wallRebound && this.moveFrame < this.wallReboundUntil) {
      // After a wall rebound the run keeps going the other way.
      this.vx = m.moveSelf.vx * this.facing;
    } else if (m.moveSelf && m.stopAtEnd && this.moveFrame === m.moveSelf.frames) {
      // A data-driven step ends where it says, instead of sliding on momentum.
      this.vx = 0;
    }
    // Small forward step on normals: attacks cover ground and feel less static.
    if (m.step && this.moveFrame < m.step.frames) {
      this.vx = Math.max(this.vx, m.step.vx) * this.facing;
    }
    // A diagonal dive: the air special drives her down and forward.
    if (m.dive && m.diveVx && this.moveFrame < m.startup + m.active) {
      this.vx = m.diveVx * this.facing;
    }
    if (m.riseSelf && this.moveFrame === m.startup) {
      this.vy = m.riseSelf;
      this.y = Math.max(this.y, 0.01);
    }
    // A plunging air move drives her down at a chosen frame (data: move.plunge),
    // so a downward stomp lands quickly and recovers on the floor.
    if (m.plunge && !this.plungeDone && this.moveFrame >= (m.plunge.at === undefined ? m.startup : m.plunge.at)) {
      this.plungeDone = true;
      this.vy = -Math.abs(m.plunge.vy === undefined ? 10 : m.plunge.vy);
      this.vx = this.facing * (m.plunge.vx === undefined ? 0 : m.plunge.vx);
      this.y = Math.max(this.y, 0.01);
    }
    if (m.warp && this.moveFrame === m.startup) {
      const before = this.x;
      this.doWarp(m.warp, game);
      // Petal Step can leave a planted sprout or two behind.
      const ls = m.leaveSprouts;
      if (ls && this.char.entities) {
        const n = Math.max(1, ls.count || 2);
        const typeId = ls.type && ls.type !== 'selected' ? ls.type : selectedType(this);
        for (let i = 0; i < n; i++) {
          const px = before + (this.x - before) * ((i + 1) / (n + 1));
          spawnEntity(game, this, typeId, px, { stage: ls.stage || 'sprout', temp: !!ls.temp, life: ls.life });
        }
        trace.log('GARDEN', `PETAL STEP SPROUTS ${n}`);
      }
    }
    // Seed selector: cycles the chosen flower type. Not a hit.
    if (m.chooseSeed && this.moveFrame === Math.max(0, m.startup - 1)) {
      cycleSeed(this, m.chooseSeed === -1 ? -1 : 1);
      const t = selectedType(this);
      if (game.vfx) {
        game.vfx.ring(this.x, 54, '#ffd6e7', 26);
        game.vfx.text(this.x, 122, (t || '').toUpperCase(), 14, '#ffd6e7');
      }
      trace.log('GARDEN', `SEED ${t}`);
    }
    // Sow: plant the selected seed where it lands. A held button goes farther.
    if (m.sow && this.moveFrame === m.startup) {
      const far = m.sow.holdDist !== undefined && input && this.heldFrames(input, m.sow.button || 'S') >= (m.sow.holdFrames || 8);
      const dist = far ? m.sow.holdDist : m.sow.dist === undefined ? 150 : m.sow.dist;
      const typeId = m.sow.type && m.sow.type !== 'selected' ? m.sow.type : selectedType(this);
      const ent = sowAt(game, this, this.x + this.facing * dist, typeId);
      if (game.vfx) {
        const cols = (this.char.vfxProfile && this.char.vfxProfile.garden && this.char.vfxProfile.garden.seed) || ['#e6f7d8', '#ffd6e7'];
        game.vfx.burst(this.x + this.facing * 20, 58, 5, cols[0]);
      }
      trace.log('GARDEN', `SOW ${typeId} ${ent ? Math.round(ent.x) : '?'}`);
    }
    // Air seed: plants the selected seed where it lands, up to farDist away.
    if (m.spawnEntity && !this.sproutDone && this.moveFrame >= m.startup) {
      this.sproutDone = true;
      const sp = m.spawnEntity;
      let dist = sp.dist === undefined ? 120 : sp.dist;
      if (sp.farDist !== undefined) {
        const fwd = input && (this.facing > 0 ? input.heldDir('right') : input.heldDir('left'));
        if (fwd || Math.abs(this.vx) > 1.5) dist = sp.farDist;
      }
      if (sp.maxDist !== undefined) dist = Math.min(dist, sp.maxDist);
      const typeId = sp.type && sp.type !== 'selected' ? sp.type : selectedType(this);
      sowAt(game, this, this.x + this.facing * dist, typeId, { life: sp.life });
      trace.log('GARDEN', `AIR SEED ${typeId}`);
    }
    // A command: all flowers answer at once (Tea Bell or an equivalent).
    if (m.commandAll && this.moveFrame === m.startup) {
      const n = commandEntities(game, this, m.commandAll === true ? {} : m.commandAll);
      if (game.vfx) {
        game.vfx.ring(this.x, 52, '#ffd6e7', 44);
        game.vfx.ring(this.x, 52, '#ffffff', 26);
        game.vfx.text(this.x, 130, m.text || m.name || 'COMMAND', 20, '#ffd6e7');
      }
      trace.log('GARDEN', `COMMAND ${m.id} ${n}`);
    }
    // Super commands: Flower Season (SP1) and Garden Overgrowth (SP2).
    if (m.superCommand && this.moveFrame === m.startup) {
      if (m.superCommand === 'flowerSeason') flowerSeason(game, this, m.superOpts || {});
      else if (m.superCommand === 'overgrowth') overgrowth(game, this, m.superOpts || {});
      if (game.vfx) {
        const c = (this.char.theme && this.char.theme.glow) || '#ffd6e7';
        game.vfx.ring(this.x, 50, c, 60);
        game.vfx.burst(this.x, 46, 22, c);
      }
      trace.log('GARDEN', `SUPER ${m.superCommand}`);
    }
    // A projectile may carry a negative `at`, so a built object (a snowman)
    // appears before the swing that sends it off.
    const spawnAt = m.startup + ((m.projectile && m.projectile.at) || 0);
    if (m.projectile && m.ammoCost === undefined) {
      const pdef = m.projectile;
      // A finisher marked `afterHit` only fires if the move's last body hit
      // connected (hit or block), so a super sequence stops on a whiff.
      let gate = true;
      if (pdef.afterHit) {
        const hits = m.hits || [];
        const last = hits[hits.length - 1];
        if (last && this.hitDone && this.hitDone.has(last.id)) gate = true;
        else gate = !last || this.moveFrame < last.end ? null : false;
      }
      if (gate !== null) {
        const count = pdef.count || 1;
        const every = Math.max(0, pdef.every || 0);
        // A counted shot with `every` fires one at a time, one every `every`
        // frames, so the burst reads as a sequence of shots.
        const streamed = gate && every > 0 && count > 1;
        const due = streamed || (gate && !this.projectileSpawned && this.moveFrame >= spawnAt);
        if (due) {
          // The element overrides the base shot. A move picks which map it
          // reads (`spell` for a cast, `field` for a lingering zone).
          let def = pdef;
          const over = this.element && this.element[m.elementKey || 'spell'];
          if (over) def = { ...def, ...over, color: this.element.color || def.color, cue: def.cue || this.element.cue };
          if (streamed) {
            let guardCount = 0;
            while (this.projFired < count && this.moveFrame >= spawnAt + this.projFired * every && guardCount++ < 16) {
              const k = (this.projFired / (count - 1)) * 2 - 1;
              const shot = {
                ...def,
                count: 1,
                spawnY: (def.spawnY || 60) + k * (def.spreadY || 0),
                vy: (def.vy || 0) + k * (def.spreadV || 0),
              };
              if (Array.isArray(def.colors) && def.colors.length) shot.color = def.colors[this.projFired % def.colors.length];
              game.spawnProjectile(this, shot);
              this.projFired++;
            }
            if (this.projFired >= count) this.projectileSpawned = true;
          } else {
            game.spawnProjectile(this, def);
            this.projectileSpawned = true;
          }
        }
        if (gate === false) this.projectileSpawned = true;
      }
    }
    // Illusion decoy or clone squad: spawned on the first active frame.
    if (m.spawnDecoy && !this.decoyDone && this.moveFrame >= (m.spawnDecoy.at === undefined ? m.startup : m.spawnDecoy.at)) {
      this.decoyDone = true;
      spawnDecoy(game, this, m.spawnDecoy);
    }
    // A pack may give a move a familiar command. `doll.at` chooses the frame;
    // the default is the first active frame.
    if (m.doll && !this.dollDone && this.moveFrame >= (m.doll.at === undefined ? m.startup : m.doll.at)) {
      this.dollDone = true;
      doDollAction(this, m.doll, game);
    }
    // Drive Impact wind-up and dash: pulled-in streaks, then a paint launch.
    if (m.fx === 'driveImpact') {
      if (this.moveFrame < m.startup) {
        if (this.moveFrame % 2 === 0) {
          const k = this.moveFrame / Math.max(1, m.startup);
          game.vfx.driveCharge(this.x + this.facing * 6, this.y + 50, this.facing, k);
        }
      } else if (this.moveFrame === m.startup) {
        game.vfx.driveRushBurst(this.x, this.y + 38, this.facing, 1.15, this.driveRushPalette);
        game.vfx.ring(this.x + this.facing * 28, 52, '#c8ff56', 48);
        game.vfx.ring(this.x + this.facing * 28, 52, '#ffffff', 28);
        game.camera.shake(4, 8);
      }
      if (this.moveFrame >= m.startup && this.moveFrame <= m.startup + m.active) {
        game.vfx.driveRushTrail(this.x - this.facing * 12, this.y + 34, this.facing, 1.1, this.driveRushPalette);
        if (this.moveFrame % 2 === 0) game.vfx.afterimage(this, { tint: '#b9ff7a', alpha: 0.42, fade: 0.1 });
      }
    }
    // Gaze tell: an eye flash a set number of frames before the beam fires.
    if (m.gazeTell && this.moveFrame === Math.max(0, m.startup - m.gazeTell)) {
      profileEvent(game, this, 'gazeTell', { x: this.x + this.facing * 16, y: this.y + 78, dir: this.facing });
    }
    if (m.fx === 'gaze' && !this.gazeFxDone && this.moveFrame === m.startup) {
      this.gazeFxDone = true;
      profileEvent(game, this, 'gazeFire', { x: this.x + this.facing * 22, y: this.y + 78, dir: this.facing });
    }
    // Per-move effect. A rainbow sweep and a star poke read differently at once.
    if (m.fx && this.moveFrame >= m.startup - 1 && this.moveFrame <= m.startup + m.active) {
      const tipX = this.x + this.facing * (m.box ? m.box.x + m.box.w * 0.6 : 26);
      if (m.fx === 'rainbow') {
        const swing = Math.max(0, this.moveFrame - m.startup);
        game.vfx.rainbowTrail(tipX, this.y + 48, this.moveFrame, 3, 20);
        game.vfx.rainbowArc(tipX, this.y + 48, 28 + swing * 5, this.facing, this.moveFrame * 0.5);
        // Three tinted echoes trail the body, so the swing leaves a rainbow.
        if (this.moveFrame % 3 === 0) {
          for (let k = 1; k <= 3; k++) {
            game.vfx.afterimage(this, {
              rainbow: this.moveFrame * 0.5 - k * 1.7,
              alpha: 0.52 - k * 0.11,
              fade: 0.075,
              dx: -this.facing * 11 * k,
            });
          }
        }
      } else if (m.fx === 'arcSlash') {
        // A crescent of arcane light, trailing glyph sparks.
        const c = (this.char.theme && this.char.theme.glow) || '#b07dff';
        const k = clamp((this.moveFrame - m.startup + 1) / Math.max(1, m.active + 3), 0, 1);
        const tip = this.x + this.facing * (28 + k * 64);
        game.vfx.slash(tip, this.y + 52, this.facing, 2.2 + k * 1.1, c);
        game.vfx.slash(tip - this.facing * 14, this.y + 64, this.facing, 1.4 + k * 0.8, '#ffffff');
        game.vfx.burst(tip, this.y + 52, 4, c);
        if (this.moveFrame % 2 === 0) game.vfx.ring(tip, this.y + 54, c, 30 + k * 26);
      } else if (m.fx === 'starfall') {
        // A shooting star: a bright head, a dust tail, a rainbow spark.
        const sx0 = this.x - this.facing * 14;
        game.vfx.starBurst(sx0, this.y + 40, 3, '#ffd25e');
        game.vfx.afterimage(this, { tint: '#ffd25e', alpha: 0.42, fade: 0.1 });
        game.vfx.ring(this.x, this.y + 42, '#fff3c4', 22);
        game.vfx.burst(sx0, this.y + 40, 2, '#ffffff');
      } else if (m.fx === 'charge') {
        // A spell winding up: rings pull in, glyphs orbit, she shakes.
        const c = (this.char.theme && this.char.theme.glow) || '#b07dff';
        const k = clamp(this.moveFrame / Math.max(1, m.startup), 0, 1);
        if (this.moveFrame % 2 === 0) {
          game.vfx.ring(this.x + this.facing * 18, this.y + 54, c, 26 + (1 - k) * 30);
          game.vfx.starBurst(this.x + this.facing * 18, this.y + 54, 2, c);
        }
        game.vfx.afterimage(this, { tint: c, alpha: 0.28, fade: 0.05 });
      } else if (m.fx === 'spin') {
        const glow = (this.char.theme && this.char.theme.glow) || '#9fe8ff';
        if (this.moveFrame % 3 === 0) {
          game.vfx.ring(this.x, 24, glow, 30);
          game.vfx.burst(this.x + this.facing * 12, 30, 4, glow);
          game.vfx.afterimage(this, { tint: glow, alpha: 0.34, fade: 0.09 });
        }
      } else if (m.fx === 'ice') {
        // Cold sparks off the strike: shards, a frost ring, a hard glint.
        const c = (this.char.theme && this.char.theme.glow) || '#bfefff';
        game.vfx.iceShard(tipX, this.y + 48, this.facing, 2, c, 0.9);
        if (this.moveFrame % 3 === 0) game.vfx.ring(tipX, this.y + 48, c, 20);
      } else if (m.fx === 'iceSpin') {
        // A turning ribbon of ice with shards peeling off it.
        const c = (this.char.theme && this.char.theme.glow) || '#9fe8ff';
        const cy = this.y + 46;
        const k = Math.max(0, this.moveFrame - m.startup);
        if (this.moveFrame % 2 === 0) {
          game.vfx.spinRibbon(this.x, cy, 28 + k * 1.8, this.facing, c, 14, 1);
          game.vfx.iceShard(this.x, cy, this.facing, 2, c, 1.1);
          game.vfx.afterimage(this, { tint: c, alpha: 0.3, fade: 0.1 });
        }
      } else if (m.fx === 'iceHammer') {
        // A hammer of ice comes down where the swing lands.
        const c = (this.char.theme && this.char.theme.glow) || '#bfefff';
        // One frame before the active box: the hit's hitstop freezes the
        // fighter, so the spawn frame must land before contact.
        if (this.moveFrame === Math.max(0, m.startup - 1)) {
          const hx = this.x + this.facing * 52;
          game.vfx.iceHammer(hx, 8, this.facing, c, 26);
          game.vfx.iceShard(hx, 12, this.facing, 8, c, 1.4);
          game.vfx.ring(hx, 10, '#ffffff', 54);
          game.camera.shake(4, 10);
        }
      } else if (m.fx === 'iceRain') {
        // The sky opens over the foe and icicles fall for the whole super.
        const c = (this.char.theme && this.char.theme.glow) || '#bfefff';
        if (this.moveFrame === Math.max(0, m.startup - 1)) {
          const foe = game.opponentOf(this);
          game.vfx.iceRainZone(foe ? foe.x : this.x + this.facing * 120, 130, 84, c);
          game.vfx.ring(this.x, 90, c, 70);
        }
        if (this.moveFrame % 6 === 0) game.vfx.ring(this.x + this.facing * 40, 100, c, 28);
      } else if (m.fx === 'grab') {
        // A claw of ice closes where the hands land.
        const c = (this.char.theme && this.char.theme.glow) || '#bfefff';
        if (this.moveFrame === m.startup + m.active) {
          const foe = game.opponentOf(this);
          const gx = foe ? foe.x : this.x + this.facing * 30;
          game.vfx.iceGrip(gx, 44, this.facing, c);
        }
      } else if (m.fx === 'bats' || m.fx === 'bat') {
        // A swarm boils out of her sleeve and chases the swing.
        const c = (this.char.theme && this.char.theme.glow) || '#e5384f';
        if (this.moveFrame === m.startup) {
          game.vfx.bats(tipX, this.y + 52, 14, { dir: this.facing, color: c, spread: 28, speed: 2.1, life: 34 });
          game.vfx.bats(this.x, this.y + 30, 7, { dir: -this.facing, color: c, spread: 12, life: 26 });
          game.vfx.ring(tipX, this.y + 52, c, 30);
          game.vfx.bloodSplat(tipX, this.y + 50, 6, { color: '#8d1526', dir: this.facing, spread: 12, power: 0.9 });
          game.camera.shake(2.6, 7);
        }
        if (this.moveFrame % 4 === 0 && this.moveFrame > m.startup) {
          game.vfx.bats(tipX - this.facing * 12, this.y + 48, 2, { dir: this.facing, color: c, spread: 12, life: 24 });
        }
      } else if (m.fx === 'blood') {
        // Claw work: a red arc, then drops on the floor.
        const c = (this.char.theme && this.char.theme.glow) || '#e5384f';
        if (this.moveFrame === m.startup) {
          game.vfx.slash(tipX, this.y + 54, this.facing, c, 46);
          game.vfx.slash(tipX - this.facing * 10, this.y + 64, this.facing, 24, '#ffffff');
          game.vfx.bloodSplat(tipX, this.y + 52, 12, { color: '#c42a3e', dir: this.facing, spread: 16, power: 1.3 });
          game.vfx.ring(tipX, this.y + 54, c, 26);
          game.camera.shake(2.4, 6);
        }
        if (this.moveFrame === m.startup + 3) {
          game.vfx.bloodSplat(this.x + this.facing * 50, 10, 4, { color: '#8d1526', dir: this.facing, spread: 6, power: 0.6 });
        }
      } else if (m.fx === 'spear') {
        // The scarlet lance: a long red streak with blood on the tip.
        const c = (this.char.theme && this.char.theme.glow) || '#e5384f';
        if (this.moveFrame >= m.startup - 2 && this.moveFrame <= m.startup + 4) {
          game.vfx.burst(tipX, this.y + 56, 4, c);
          game.vfx.ring(tipX, this.y + 56, '#ffffff', 18);
          game.vfx.slash(tipX, this.y + 56, this.facing, c, 54);
        }
        if (this.moveFrame === m.startup + 2) {
          game.vfx.bloodSplat(tipX, this.y + 54, 14, { color: '#c42a3e', dir: this.facing, spread: 18, power: 1.4 });
          game.vfx.bats(tipX, this.y + 58, 8, { dir: this.facing, color: c, spread: 20, life: 30 });
          game.vfx.impactFrame(c, 0.2);
          game.camera.shake(5, 11);
        }
      } else if (m.fx === 'chain') {
        // Three full turns of the chain, one per hit. Each sweep starts a few
        // frames before its hit, so the tip lands with the damage.
        const c = (this.char.theme && this.char.theme.glow) || '#e5384f';
        const foe = game.opponentOf(this);
        const tx = foe ? foe.x : this.x + this.facing * 96;
        for (let i = 0; i < m.hits.length; i++) {
          const hit = m.hits[i];
          if (this.moveFrame === Math.max(0, hit.start - 7)) {
            game.vfx.chainWhip(this.x, this.y + 46, this.facing, c, i, 16);
            game.vfx.ring(this.x + this.facing * 44, this.y + 50, c, 26);
          }
          if (this.moveFrame === hit.start) {
            game.vfx.impactFrame(c, 0.15);
            game.vfx.ring(tx, this.y + 52, c, 44);
            game.camera.shake(4, 9);
          }
        }
        if (this.moveFrame % 6 === 0 && this.moveFrame > m.startup) {
          game.vfx.slash(tx, this.y + 54, this.facing, c, 58);
          game.vfx.bloodSplat(tx, this.y + 52, 5, { color: '#c42a3e', dir: this.facing, spread: 9, power: 0.9 });
          game.vfx.bats(tx, this.y + 56, 3, { dir: this.facing, color: c, spread: 14, life: 24 });
        }
      } else if (m.fx === 'cage') {
        // SCARLET CAGE: a live chain spears the foe, a ring of links snaps shut
        // around them, and the cage bursts into bats and blood.
        const c = (this.char.theme && this.char.theme.glow) || '#e5384f';
        const foe = game.opponentOf(this);
        const tx = foe ? foe.x : this.x + this.facing * 96;
        const ty = (foe ? foe.y : 0) + 48;
        const hx = this.x + this.facing * 16;
        const hy = this.y + 52;
        // The tether: one chain from her hand to the foe, redrawn every frame.
        // It starts on the first frame the effect gate allows, so the chain
        // already reaches the foe when the cage closes.
        if (this.moveFrame >= m.startup - 1 && this.moveFrame <= m.startup + m.active + 6) {
          game.vfx.chain(hx, hy, tx, ty, c, 3);
        }
        // The cage closes first, then it is dragged shut on each hit. The frame
        // stays inside the effect gate, or the cage would never appear.
        const closeAt = Math.max(
          m.startup - 1,
          m.hits.length > 1 ? m.hits[1].start - 6 : m.startup - 1
        );
        if (this.moveFrame === Math.max(0, closeAt)) {
          const R = 44;
          for (let i = 0; i < 6; i++) {
            const a0 = (i / 6) * Math.PI * 2;
            const a1 = a0 + Math.PI / 3;
            game.vfx.chain(tx + Math.cos(a0) * R, ty + Math.sin(a0) * R, tx + Math.cos(a1) * R, ty + Math.sin(a1) * R, c, 22);
          }
          game.vfx.chain(tx, ty + R, tx, ty - R, c, 22);
          game.vfx.ring(tx, ty, c, 62);
          game.vfx.ring(tx, ty, '#ffffff', 38);
          game.vfx.impactFrame(c, 0.2);
          game.camera.shake(5, 10);
        }
        for (let i = 0; i < m.hits.length; i++) {
          const hit = m.hits[i];
          const last = i === m.hits.length - 1;
          if (this.moveFrame === hit.start) {
            game.vfx.impactFrame(c, last ? 0.42 : 0.16);
            game.vfx.ring(tx, ty, c, 36 + i * 14);
            game.vfx.ring(tx, ty, '#ffffff', 22 + i * 8);
            game.vfx.bloodSplat(tx, ty, last ? 18 : 8, { color: '#c42a3e', dir: this.facing, spread: last ? 22 : 12, power: last ? 1.6 : 1 });
            game.vfx.bats(tx, ty, last ? 20 : 6, { dir: this.facing, color: c, spread: last ? 30 : 16, speed: 2.2, life: last ? 38 : 26 });
            game.vfx.slash(tx, ty, this.facing, last ? 2.6 : 1.6, c);
            game.camera.shake(last ? 9 : 4, last ? 16 : 9);
          }
        }
        // The last whip swing and a spray of speed lines close the super.
        if (this.moveFrame === m.hits[m.hits.length - 1].start - 6) {
          game.vfx.chainWhip(this.x, this.y + 46, this.facing, c, 2, 16);
        }
        if (this.moveFrame === m.hits[m.hits.length - 1].start) {
          game.vfx.speedLines(this.facing, 14, 70);
        }
        if (this.moveFrame % 5 === 0 && this.moveFrame > m.startup) {
          game.vfx.bats(tx - this.facing * 14, ty, 3, { dir: this.facing, color: '#8d1526', spread: 18, life: 26 });
        }
      } else if (m.fx === 'swarm') {
        // She bursts into a swarm for the uppercut, then the bats follow her up.
        const c = (this.char.theme && this.char.theme.glow) || '#e5384f';
        if (this.moveFrame === Math.max(0, m.startup - 2)) {
          game.vfx.bats(this.x, this.y + 40, 24, { dir: this.facing, color: c, spread: 26, speed: 2.6, life: 34 });
          game.vfx.ring(this.x, this.y + 46, c, 44);
          game.vfx.burst(this.x, this.y + 46, 16, c);
        }
        if (this.moveFrame > m.startup && this.moveFrame % 3 === 0) {
          game.vfx.bats(this.x + this.facing * 10, this.y + 40, 4, { dir: this.facing, color: c, spread: 22, life: 26 });
          game.vfx.bloodSplat(this.x + this.facing * 20, this.y + 44, 2, { color: '#8d1526', dir: this.facing, spread: 10, power: 0.6 });
        }
        if (this.moveFrame === m.startup) {
          game.camera.shake(4, 9);
          game.vfx.impactFrame(c, 0.14);
        }
      } else if (m.fx === 'mist') {
        // She becomes a red mist: the body stays, the air fills with bats.
        const c = (this.char.theme && this.char.theme.glow) || '#e5384f';
        if (this.moveFrame === m.startup - 1) {
          game.vfx.bats(this.x, this.y + 44, 20, { dir: this.facing, color: c, spread: 36, speed: 2.3, life: 38 });
          game.vfx.burst(this.x, this.y + 44, 22, c);
          game.vfx.ring(this.x, this.y + 44, c, 48);
          game.vfx.ring(this.x, this.y + 44, '#ffffff', 28);
          game.vfx.bloodSplat(this.x, this.y + 40, 8, { color: '#c42a3e', dir: this.facing, spread: 20, power: 1.2 });
          game.camera.shake(4, 9);
        }
        if (this.moveFrame % 5 === 0) {
          game.vfx.bats(this.x - this.facing * 10, this.y + 40, 3, { dir: this.facing, color: '#8d1526', spread: 14, life: 30 });
        }
      } else {
        game.vfx.starBurst(tipX, this.y + 56, 2, (this.char.theme && this.char.theme.glow) || '#ffd25e');
      }
    }

    // CHARGE RELEASE (data: move.charge). While the charge button is held at
    // the charge frame the move clock stands still and the charge builds; the
    // release frame (or the cap) lets the move go on at the level reached.
    let holdCharge = false;
    const ch = m.charge;
    if (ch && this.moveFrame === (ch.at === undefined ? m.startup : ch.at)) {
      const held = input ? this.heldFrames(input, ch.button || 'S') : 0;
      const maxC = ch.max === undefined ? 30 : ch.max;
      if (held > 0 && this.chargeFrames < maxC) {
        this.chargeFrames++;
        let lv = 0;
        const lvls = Array.isArray(ch.levels) ? ch.levels : [];
        for (let i = 0; i < lvls.length; i++) {
          if (this.chargeFrames >= (lvls[i].at === undefined ? 0 : lvls[i].at)) lv = i;
        }
        this.chargeLevel = lv;
        this.charging = true;
        holdCharge = true;
        profileEvent(game, this, 'chargeTick', {
          x: this.x, y: this.y, dir: this.facing, move: m,
          frame: this.chargeFrames, level: lv, duration: maxC,
        });
      } else if (this.charging) {
        this.charging = false;
        profileEvent(game, this, 'chargeRelease', {
          x: this.x, y: this.y, dir: this.facing, move: m,
          frame: this.chargeFrames, level: this.chargeLevel,
        });
      }
    }
    // A held special waits on its last startup frame until the hold resolves;
    // a tap has already released and advances at full speed.
    if (!this.holdPending && !holdCharge) this.moveFrame++;
    // A travel move and a wall rebound may keep the move alive past `total`.
    const endAt = Math.max(
      m.total,
      this.wallReboundUntil || 0,
      m.moveSelf && m.moveSelf.at !== undefined ? Math.max(0, m.moveSelf.frames) : 0
    );
    if (this.moveFrame >= endAt) {
      this.wallReboundUntil = 0;
      if (!this.connected) this.gainMeter(m.meter ? m.meter.whiff || 0 : 0);
      if (m.seat) {
        // The move ends into the seated state (picnic).
        this.move = null;
        this.state = 'seated';
        this.stateFrame = 0;
        this.seatedTime = 0;
        this.seatDef = m.seat;
        this.vx = 0;
        this.vy = 0;
        if (game.vfx) {
          const g = this.char.vfxProfile && this.char.vfxProfile.garden;
          const cols = (g && g.picnic) || ['#fff6c8', '#ffd6e7', '#9dffbf'];
          game.vfx.petalBurst(this.x, 12, 8, cols, { up: 0.4, spread: 1.6 });
          game.vfx.ring(this.x, 10, cols[0] || '#fff6c8', 36);
        }
        trace.log('GARDEN', 'SEATED');
      } else this.endMove();
    }
  }

  // Frames a button has been held, from the input layer or the fallback count.
  heldFrames(input, button) {
    const fromInput = input && input.heldFrames ? input.heldFrames(button) : 0;
    const fromCount = this.holdCounts[button] || 0;
    let n = Math.max(fromInput, fromCount);
    if (!n && input && input.heldDir(button)) n = 1;
    return n;
  }

  // HOLD SPECIAL: on the N-th held frame, while still in startup, swap the
  // move for its empowered variant and spend the resource. A press still
  // starts the base move on its very first frame; a tap never waits.
  updateHoldUpgrade(input, game) {
    const att = this.move;
    if (!att || !att.hold || this.holdResolved) return;
    const h = att.hold;
    const btn = h.button || 'S';
    const held = this.heldFrames(input, btn);
    if (held <= 0) {
      this.holdResolved = true;
      this.holdPending = false;
      return;
    }
    const need = h.frames || 10;
    if (held >= need) {
      this.holdResolved = true;
      this.holdPending = false;
      const cost = h.cost || 0;
      const vm = this.char.moves[h.variant];
      if (vm && this.resource >= cost) {
        if (cost) this.resource = Math.max(0, this.resource - cost);
        this.swapMove(vm, h.variant);
        if (game) profileEvent(game, this, 'qiSpend', { x: this.x, y: this.y, dir: this.facing, move: vm, id: h.variant });
        trace.log('QI', `UPGRADE ${h.variant}`);
      } else if (h.deniedText && game && game.vfx) {
        game.vfx.text(this.x, 126, h.deniedText, 16, '#ffd25e');
      }
      return;
    }
    // Only a move whose startup ends before the hold threshold needs to wait
    // on its last startup frame; longer startups upgrade in place naturally.
    if (need > att.startup && this.moveFrame + 1 >= att.startup) this.holdPending = true;
    else this.holdPending = false;
  }

  swapMove(move, id) {
    this.move = move;
    this.moveFrame = 0;
    this.hitIds.clear();
    this.hitDone.clear();
    this.projFired = 0;
    this.projectileSpawned = false;
    this.dollDone = false;
    this.bookShotsFired = 0;
    this.fieldCastDone = false;
    this.connected = false;
    this.contactFrame = -1;
    this.armorLeft = this.initArmor(move);
    this.holdPending = false;
    this.holdResolved = true;
    this.lastHitName = move.name;
    if (this.grounded) this.vx = 0;
    sfx.voice(id, this);
  }

  initArmor(move) {
    const arm = move && move.armor;
    if (!arm) return 0;
    if (typeof arm === 'object') return arm.hits === undefined ? 1 : arm.hits;
    return arm;
  }

  // Armor objects use frame windows and exclude multi-hit moves and supers by
  // default. A plain number keeps the old roster behaviour unchanged.
  // The frame window for armor, honouring an optional tier list. A pack can
  // give a move armor only at higher resource tiers, with a wider window at
  // each tier: armor.tierFrom + armor.tierWindows [{tier, from, to}].
  armorWindow(arm) {
    if (!arm || typeof arm !== 'object') return null;
    if (!Array.isArray(arm.tierWindows)) return { from: arm.from, to: arm.to };
    const ti = this.tierIndex();
    if (ti < (arm.tierFrom === undefined ? 1 : arm.tierFrom)) return null;
    let best = null;
    for (const w of arm.tierWindows) {
      const wt = w.tier === undefined ? 0 : w.tier;
      if (ti >= wt && (!best || wt >= (best.tier === undefined ? 0 : best.tier))) best = w;
    }
    return best ? { from: best.from, to: best.to } : null;
  }

  canArmorHit(hit, attacker) {
    const arm = this.move && this.move.armor;
    if (!arm || !(this.armorLeft > 0) || this.state !== 'attack') return false;
    if (typeof arm !== 'object') return true;
    const win = this.armorWindow(arm);
    if (!win) return false;
    if (win.from !== undefined && this.moveFrame < win.from) return false;
    if (win.to !== undefined && this.moveFrame >= win.to) return false;
    const ex = Array.isArray(arm.excludes) ? arm.excludes : ['multi', 'super'];
    const am = attacker && attacker.move;
    if (am) {
      const aid = am.id.includes('@') ? am.id.slice(0, am.id.indexOf('@')) : am.id;
      const isSuper = !!am.level || /^SP\d/.test(aid) || !!am.cinematic || !!am.cinematicOnHit;
      if (ex.includes('super') && isSuper) return false;
      const multi = (am.hits && am.hits.length > 1) || (am.multi && am.multi.length);
      if (ex.includes('multi') && multi) return false;
      if (ex.includes('grab') && (hit.grab || hit.unblockable)) return false;
      if (ex.includes('throw') && (hit.throw || hit.grab || hit.unblockable || am.throw)) return false;
    }
    if (hit.throw && ex.includes('throw')) return false;
    return true;
  }

  // ------------------------------------------------------------------ stances / resource

  stanceDef() {
    return this.stance ? this.stanceById[this.stance] || null : null;
  }

  // Enter a stance. A timed stance starts with its full timer; `transition`
  // locks actions for that many live frames (used when TIGER ends).
  setStance(id, opts = {}) {
    const def = this.stanceById[id];
    if (!def) return false;
    const prev = this.stance;
    if (prev === id) {
      if (opts.full && def.timer) this.stanceTimer = def.timer;
      return false;
    }
    this.stance = id;
    this.stanceTint = def.tint || null;
    this.stanceTimer = def.timer ? def.timer : 0;
    this.stanceTransition = opts.transition || 0;
    this.resourceIdleTick = 0;
    if (this.game && this.game.vfx) {
      profileEvent(this.game, this, 'stanceChange', {
        x: this.x,
        y: this.y,
        dir: this.facing,
        stance: id,
        prev,
        def,
        reason: opts.reason || 'shift',
      });
    }
    trace.log('STANCE', `${prev || '-'}>${id}${opts.reason ? ' ' + opts.reason : ''}`);
    return true;
  }

  toggleStance() {
    const list = this.stanceDefs;
    if (!list || list.length < 2) return false;
    const cur = this.stanceDef();
    const nextId =
      (cur && cur.toggleTo) ||
      list[(list.indexOf(cur) + 1) % list.length].id;
    return this.setStance(nextId, { reason: 'shift' });
  }

  endStance(reason) {
    const def = this.stanceDef();
    if (!def) return false;
    const nextId = def.onEnd || (this.stanceDefs[0] && this.stanceDefs[0].id) || null;
    if (!nextId) return false;
    return this.setStance(nextId, { transition: def.transition || 0, reason });
  }

  // A hit taken in a stance with hitEnds drops the stance at once.
  hitEndsStance() {
    const def = this.stanceDef();
    if (def && def.hitEnds) this.endStance('hit');
  }

  // A landed hit or block extends a timed stance, up to its maximum.
  noteStanceContact(blocked) {
    const def = this.stanceDef();
    if (!def || !def.timer) return;
    const ext = blocked ? def.extendOnBlock : def.extendOnHit;
    if (!ext) return;
    this.stanceTimer = Math.min(def.maxTimer || def.timer, this.stanceTimer + ext);
  }

  // Called once per live frame. Ticks the stance timer and the resource's
  // passive gain while in the required stance and not attacking.
  tickStance(game) {
    const def = this.stanceDef();
    if (def && def.timer && this.state !== 'ko') {
      if (this.stanceTimer > 0) {
        this.stanceTimer--;
        if (this.stanceTimer <= 0 && this.stanceDef() === def) this.endStance('expire');
      }
    }
    const res = this.resourceDef;
    const gain = res && res.gain;
    if (
      gain &&
      gain.idleStance &&
      this.stance === gain.idleStance &&
      this.state !== 'attack' &&
      this.state !== 'ko'
    ) {
      this.resourceIdleTick++;
      if (this.resourceIdleTick >= (gain.idleEvery || 20)) {
        this.resourceIdleTick = 0;
        this.gainResource(gain.idle === undefined ? 1 : gain.idle, 'idle');
      }
    } else {
      this.resourceIdleTick = 0;
    }
  }

  gainResource(v, reason) {
    if (!this.resourceMax || !(v > 0)) return;
    const before = this.resource;
    this.resource = Math.min(this.resourceMax, this.resource + v);
    if (before < this.resourceMax && this.resource >= this.resourceMax) {
      if (this.game && this.game.vfx) {
        this.game.vfx.text(this.x, 130, (this.resourceDef.fullText || 'RESOURCE FULL'), 18, this.resourceDef.color || '#ffffff');
      }
      profileEvent(this.game, this, 'resourceFull', { x: this.x, y: this.y + 48, dir: this.facing });
      // BLACKOUT: a tiered gauge that reaches its top knocks the owner dizzy,
      // then resets to a lower value. Data: resource.blackout.
      if (this.tiers() && this.blackoutTimer <= 0 && this.state !== 'ko') {
        const bl = this.resourceDef.blackout || {};
        const frames = bl.frames === undefined ? 70 : bl.frames;
        const col = this.resourceDef.color || '#ffd25e';
        this.startDizzy(frames, 'blackout');
        this.blackoutTimer = frames;
        this.hiccupClock = 0;
        if (this.game && this.game.vfx) {
          this.game.vfx.ring(this.x, 70, '#ffd25e', 60);
          this.game.vfx.ring(this.x, 70, '#8a4fd0', 38);
          this.game.vfx.cloudPuff(this.x, 62, this.facing, { size: 0.8, bits: 3 });
          this.game.vfx.comicText(this.x, 148, bl.text || 'BLACKOUT!', '#ffd25e', { scale: 2, dur: 46, hold: 5 });
          this.game.vfx.impactFrame('#ffd25e', 0.22);
        }
        if (this.game && this.game.camera) this.game.camera.shake(5, 12);
        sfx.special('blackoutCue', this);
        // The first blackout shows a subtitle line.
        const line = bl.line;
        if (line && this.game && this.game.hud) {
          this.game.hud.setSubtitle(this.char.name, line, col, null, this.side);
          this.subtitleTimer = bl.lineFrames || 150;
          this.ownedSubtitle = line;
        }
        trace.log('RES', `BLACKOUT ${frames}f at ${Math.round(this.resource)}`);
      }
    }
    trace.log('RES', `${reason || 'gain'} +${v} = ${Math.round(this.resource)}`);
  }

  loseResource(v) {
    if (!this.resourceMax || !(v > 0)) return;
    this.resource = Math.max(0, this.resource - v);
    trace.log('RES', `loss -${v} = ${Math.round(this.resource)}`);
  }

  resourceGain(key, fallback = 0) {
    const g = this.resourceDef && this.resourceDef.gain;
    return g && Number.isFinite(g[key]) ? g[key] : fallback;
  }

  resourceLoss(key, fallback = 0) {
    const l = this.resourceDef && this.resourceDef.loss;
    return l && Number.isFinite(l[key]) ? l[key] : fallback;
  }

  // ------------------------------------------------------------ resource tiers

  tiers() {
    return this.resourceDef && Array.isArray(this.resourceDef.tiers) && this.resourceDef.tiers.length
      ? this.resourceDef.tiers
      : null;
  }

  computeTier(res = this.resource) {
    const list = this.tiers();
    if (!list) return 0;
    let idx = 0;
    for (let i = 0; i < list.length; i++) {
      if (res >= (list[i].min || 0)) idx = i;
    }
    return idx;
  }

  tierIndex() {
    return this.tiers() ? this.computeTier(this.resource) : 0;
  }

  tierDef() {
    const list = this.tiers();
    if (!list) return null;
    return list[Math.min(this.tierIndex(), list.length - 1)] || null;
  }

  tierDmgMul() {
    const d = this.tierDef();
    return d && Number.isFinite(d.dmgMul) ? d.dmgMul : 1;
  }

  incomingDamageMul() {
    const bl = this.resourceDef && this.resourceDef.blackout;
    return this.blackoutTimer > 0 && bl ? (bl.damageTakenMul === undefined ? 1.1 : bl.damageTakenMul) : 1;
  }

  guardGainMul() {
    const d = this.tierDef();
    return d && Number.isFinite(d.guardGainMul) ? d.guardGainMul : 1;
  }

  tierMod(key, fallback = 0) {
    const d = this.tierDef();
    return d && Number.isFinite(d[key]) ? d[key] : fallback;
  }

  // +booze when she takes a clean hit, capped per combo. A loss is still
  // applied to packs that use `loss.onHitTaken` (Meiling's old rule).
  onHitTakenResource(chained) {
    if (!this.resourceDef) return;
    const lossV = this.resourceLoss('onHitTaken');
    if (lossV > 0) this.loseResource(lossV);
    const gainV = this.resourceGain('onHitTaken');
    if (gainV > 0) {
      if (!chained) this.resourceHitComboGain = 0;
      const cap = this.resourceGain('onHitTakenComboCap', Infinity);
      const add = Math.min(gainV, Math.max(0, cap - this.resourceHitComboGain));
      if (add > 0) {
        this.resourceHitComboGain += add;
        this.gainResource(add, 'hitTaken');
      }
    }
  }

  startDizzy(frames, reason = '') {
    this.state = 'dizzy';
    this.stateFrame = 0;
    this.dizzyTimer = Math.max(1, Math.round(frames));
    this.stun = this.dizzyTimer;
    this.move = null;
    this.grabbedFoe = null;
    this.liveSuperCharge = null;
    this.liveSuperFlash = null;
    this.throwSeq = null;
    this.vx *= 0.2;
    trace.log('STATE', `dizzy ${this.dizzyTimer}f ${reason}`);
  }

  startHiccup(game) {
    const tier = this.tierDef();
    const res = this.resourceDef || {};
    const color = (tier && tier.color) || res.color || '#ffd25e';
    this.state = 'hiccup';
    this.stateFrame = 0;
    this.move = null;
    this.vx = 0;
    this.vy = 1.9;
    this.y = Math.max(this.y, 0.01);
    if (game && game.vfx) {
      game.vfx.burst(this.x + this.facing * 8, 92, 5, color);
      game.vfx.text(this.x, 132, 'HICC!', 18, color);
      game.vfx.ring(this.x, 92, color, 18);
    }
    sfx.special('hiccupCue', this);
    trace.log('RES', 'HICCUP 14f');
  }

  hiccupTick(opp, input, game) {
    // Any attack input cancels it after frame 6; the press is kept by peek so
    // the next frame starts the attack.
    if (this.stateFrame >= 6 && input && this.inputEnabled) {
      const attack = ['L', 'M', 'H', 'S', 'P'].some((b) => (input.peek ? input.peek(b) : input.pressed(b)));
      if (attack) {
        this.toNeutral();
        return;
      }
    }
    if (this.stateFrame >= 14 && this.grounded) this.toNeutral();
  }

  // Once per live frame: throw protection, subtitle lifetime, blackout
  // countdown, passive decay, hiccups and the tier-change log.
  tickResourceTier(game) {
    if (this.throwTechLock > 0) this.throwTechLock--;
    if (this.subtitleTimer > 0) {
      this.subtitleTimer--;
      if (this.subtitleTimer === 0 && this.ownedSubtitle && game && game.hud) {
        if (game.hud.sub && game.hud.sub.text === this.ownedSubtitle) game.hud.clearSubtitle();
        this.ownedSubtitle = null;
      }
    }
    const res = this.resourceDef;
    if (!res || this.resourceMax <= 0) return;
    if (this.blackoutTimer > 0) {
      this.blackoutTimer--;
      if (this.blackoutTimer <= 0) {
        this.blackoutTimer = 0;
        const bl = res.blackout || {};
        this.resource = bl.resetTo === undefined ? Math.round(this.resourceMax / 2) : bl.resetTo;
        this.resourceDecayTick = 0;
        this.hiccupClock = 0;
        this.resourceHitComboGain = 0;
        trace.log('RES', `blackout over -> ${Math.round(this.resource)}`);
        if (game && game.vfx) {
          game.vfx.ring(this.x, 60, res.color || '#ffd25e', 46);
          game.vfx.text(this.x, 134, bl.overText || 'SOBERED UP', 18, res.color || '#ffd25e');
        }
      }
    }
    if (this.state === 'ko') return;
    // Passive decay: only while she is not attacking, charging or held.
    const dec = res.decay;
    if (dec && dec.amount) {
      const busy = this.state === 'attack' || this.state === 'charge' || this.state === 'grabbed' || this.liveSuperCharge;
      if (!busy) {
        this.resourceDecayTick++;
        if (this.resourceDecayTick >= (dec.every || 20)) {
          this.resourceDecayTick = 0;
          this.loseResource(dec.amount);
        }
      } else {
        this.resourceDecayTick = 0;
      }
    }
    // Hiccups: only in a tier that names hiccupEvery, only idle or walking
    // and never while holding guard (a held block still reads as idle).
    const tier = this.tierDef();
    const every = tier && tier.hiccupEvery;
    const guarding = !!(this.blockHeld || this.autoBlock);
    if (every && this.blackoutTimer <= 0) {
      if (this.grounded && !guarding && (this.state === 'idle' || this.state === 'walk')) {
        this.hiccupClock++;
        if (this.hiccupClock >= every) {
          this.hiccupClock = 0;
          this.startHiccup(game);
        }
      }
    } else {
      this.hiccupClock = 0;
    }
    // Tier-change log for the debug overlay.
    const ti = this.tierIndex();
    if (this._lastTier !== ti) {
      this._lastTier = ti;
      const td = this.tierDef();
      if (td) trace.log('RES', `tier -> ${td.name || td.id || ti}`);
    }
  }

  // Reimu's boundary warp: leave a ring, reappear on the far side of the foe.
  doWarp(warp, game) {
    const opp = game.opponentOf(this);
    const from = this.x;
    const glow = (this.char.theme && this.char.theme.glow) || '#c9a6f2';
    game.vfx.ring(from, 40, glow, 30);
    game.vfx.burst(from, 50, 18, glow);
    if (this.char.theme && this.char.theme.trail) {
      game.vfx.rainbowTrail(from, 40, 3, 8, 18);
      game.vfx.rainbowArc(from, 46, 20, this.facing, 1.2);
      game.vfx.afterimage(this, { rainbow: 2, alpha: 0.5, fade: 0.07 });
    }
    if (warp && warp.away) {
      // A step away from the foe: land at a fixed distance, inside the stage.
      const dir = opp ? (opp.x >= this.x ? 1 : -1) : this.facing;
      let nx = this.x - dir * warp.away;
      if (nx < WALL + 20 || nx > STAGE_W - WALL - 20) nx = this.x + dir * warp.away;
      this.x = clamp(nx, WALL + 20, STAGE_W - WALL - 20);
      if (opp) this.facing = opp.x >= this.x ? 1 : -1;
    } else if (opp) {
      const dir = opp.x >= this.x ? 1 : -1;
      this.facing = -dir;
      this.x = opp.x + dir * 36;
      this.clampX();
    }
    const star = this.char.theme && this.char.theme.motif === 'star';
    game.vfx.impactFrame(glow, 0.25);
    game.vfx.ring(this.x, 40, '#ffffff', 34);
    game.vfx.burst(this.x, 50, 18, '#ffffff');
    if (star) game.vfx.starBurst(this.x, 54, 14, glow);
    game.vfx.text(this.x, 118, (warp && warp.text) || (star ? 'STAR STEP' : 'WARP'), 22, glow);
    // A warp must not draw a smear across the stage, so skip the blend once.
    this.snapshotPos();
    profileEvent(game, this, 'warpArrive', { x: this.x, y: this.y, move: this.move });
    void warp;
  }

  // Let go of a held foe: thrown means it becomes a slam.
  releaseGrab(thrown) {
    const holder = this.grabbedBy;
    const t = this.grabThrow || { vx: 5, vy: 7 };
    this.grabbedBy = null;
    this.grabSeq = null;
    this.throwTechWindow = 0;
    this.stateFrame = 0;
    if (holder) {
      holder.grabbedFoe = null;
      if (holder.throwVictim === this) holder.throwVictim = null;
    }
    if (thrown) {
      // The throw slams the floor: blood, a burst of bats, a flash and a
      // wide shake. Without it a suplex reads as a quiet drop.
      if (this.game && this.game.vfx) {
        const vfx = this.game.vfx;
        const c = (this.char.theme && this.char.theme.glow) || '#e5384f';
        vfx.bloodSplat(this.x, 56, 12, { color: '#c42a3e', dir: holder ? holder.facing : 1, spread: 15, power: 1.5 });
        vfx.bats(this.x, 46, 12, { dir: 1, color: c, spread: 24, life: 30 });
        vfx.ring(this.x, 20, c, 62);
        vfx.ring(this.x, 20, '#ffffff', 40);
        vfx.slash(this.x, 30, 1, 2.4, c);
        vfx.impactFrame(c, 0.3);
        vfx.text(this.x, 120, 'SUPLEX', 24, c);
        if (this.game.camera) this.game.camera.shake(9, 16);
      }
      this.state = 'launched';
      this.stun = 30;
      this.vx = (holder ? holder.facing : 1) * t.vx;
      this.vy = t.vy;
      this.y = Math.max(this.y, 1);
      this.juggle++;
    } else {
      this.state = 'idle';
      this.y = 0;
    }
  }

  setAnim(name, frame) {
    this.animOverride = { name, frame: Math.max(0, Math.round(frame || 0)) };
  }

  clearAnim() {
    this.animOverride = null;
  }

  // ---------------------------------------------------- move events / throws

  // Fire one data-driven move event. Every key is optional; nothing here is
  // tied to a character id.
  runMoveEvent(ev, game) {
    const vfx = game && game.vfx;
    const color = (this.char.theme && this.char.theme.glow) || '#ffd25e';
    if (ev.cue) sfx.special(ev.cue, this);
    if (ev.tell) {
      // A stomp wind-up tell: visible pose is the move sprite; this adds a
      // ground flash, a pulsing ring and bold lettering. Reactable by design.
      const t = ev.tell;
      const tc = t.color || color;
      if (vfx) {
        vfx.ring(this.x + this.facing * 22, 10, tc, 78);
        vfx.ring(this.x + this.facing * 22, 10, '#ffffff', 44);
        vfx.stompShock(this.x + this.facing * 16, this.facing, 0.7, { color: tc });
        vfx.comicText(this.x, 156, t.text || 'QUAKE!', tc, { scale: 2, dur: 21, hold: 2 });
      }
      if (game && game.camera) game.camera.shake(3, 8);
    }
    if (ev.wave) {
      // A charge move swaps in the numbers of the level reached (data:
      // charge.levels[].wave). A plain wave uses the event exactly as written.
      const ch = this.move && this.move.charge;
      const lv = ch && this.chargeLevel > 0 && ch.levels ? ch.levels[this.chargeLevel] : null;
      const wv = lv && lv.wave ? { ...ev.wave, ...lv.wave } : ev.wave;
      this.spawnWave(wv, game);
      const wx = this.x + this.facing * (wv.offsetX === undefined ? 22 : wv.offsetX);
      if (ev.stomp && this.char.vfxProfile && this.char.vfxProfile.farm) {
        // Farm packs draw their own dust trail, shock ring and fire palette.
        profileEvent(game, this, 'stomp', {
          x: this.x, y: this.y, dir: this.facing, move: this.move,
          level: this.chargeLevel || 0, wave: wv, range: wv.range || 120,
        });
        this.stompSquash = 12;
        this.squashTimer = 10;
        if (game.camera) game.camera.shake(4 + (this.chargeLevel || 0) * 1.5, 10);
        sfx.special('stompCue', this);
      } else {
        this.stompFeedback(game, wv, wx);
      }
    }
    if (ev.pillar) {
      const p = ev.pillar;
      const foe = game.opponentOf(this);
      const absX = p.at === 'foe' && foe ? foe.x : this.x + this.facing * (p.offsetX || 0);
      const o = this;
      const def = {
        ...p,
        at: undefined,
        offsetX: undefined,
        absX,
        absY: p.absY === undefined ? 50 : p.absY,
        speed: 0,
        grey: undefined,
        life: p.life || 9,
        w: p.w || 48,
        h: p.h || 100,
        color: p.color || color,
        superShot: false,
      };
      game.spawnProjectile(this, def);
      if (vfx) {
        vfx.stompShock(absX, o.facing, 1.1, { color: p.color || color });
        vfx.ring(absX, 30, p.color || color, 80);
        vfx.ring(absX, 30, '#ffffff', 46);
        vfx.cloudPuff(absX, 26, o.facing, { size: 1, bits: 3 });
        if (p.comic) vfx.comicText(absX, 138, p.comic, p.color || color, { scale: 2, dur: 38 });
        if (game.decals) game.decals.add(absX, { kind: 'crack', life: 120, color: p.crack || '#3a2418', hot: p.color || color });
      }
      if (game.camera) game.camera.shake(p.shakeAmp || 7, p.shakeFrames || 12);
    }
    if (ev.decal) {
      const d = ev.decal;
      if (game && game.decals) {
        const dx = this.x + this.facing * (d.offsetX || 0);
        game.decals.add(dx, {
          kind: d.kind || 'crack',
          life: d.life || 120,
          scale: d.scale || 1,
          color: d.color || '#3a2418',
          hot: d.hot || color,
        });
      }
    }
    if (ev.cloud && vfx) {
      const c = ev.cloud;
      vfx.cloudPuff(this.x + this.facing * (c.offsetX || 0), c.y === undefined ? 44 : c.y, this.facing, { size: c.size || 1, bits: c.bits });
    }
    if (ev.comic && vfx) {
      const c = ev.comic;
      vfx.comicText(this.x + this.facing * (c.offsetX || 0), c.y === undefined ? 122 : c.y, c.text, c.color || color, { scale: c.scale || 2, dur: c.dur || 38, hold: c.hold });
    }
    if (ev.text && vfx) {
      const t = ev.text;
      vfx.text(this.x + this.facing * (t.offsetX || 0), t.y === undefined ? 124 : t.y, t.text, t.dur || 24, t.color || color);
    }
    if (ev.sake && vfx) {
      const s = ev.sake;
      const sx = ev.sake.at === 'gourd' ? this.x + this.facing * 44 : this.x + this.facing * (s.offsetX === undefined ? 18 : s.offsetX);
      const sy = s.at === 'gourd' ? this.y + 92 : this.y + (s.y === undefined ? 64 : s.y);
      vfx.sakeSplash(sx, sy, s.dir === undefined ? this.facing : s.dir, s.count || 10, { color: s.color || color, power: s.power || 1 });
      if (s.puddle && game.decals) game.decals.add(this.x + this.facing * 26, { kind: 'spill', life: 120, scale: s.puddleScale || 1, hot: s.color || color });
    }
    if (ev.shake && game.camera) game.camera.shake(ev.shake.amp || 6, ev.shake.frames || 10);
    if (ev.stomp) {
      this.stompSquash = 12;
      this.squashTimer = 10;
    }
  }

  // A low ground shockwave. The wave travels range px at speed px/frame, hits
  // only grounded foes and is blocked low (jumping avoids it).
  spawnWave(wv, game) {
    if (!wv || !game || !game.spawnProjectile) return null;
    const color = wv.color || (this.char.theme && this.char.theme.glow) || '#ffd25e';
    const speed = wv.speed || 4;
    const range = (wv.range || 120) * this.tierMod('waveRangeMul', 1);
    const life = Math.ceil(range / Math.max(0.1, speed)) + (wv.lifePad || 0);
    const def = {
      kind: 'wave',
      speed,
      dmg: wv.dmg === undefined ? 50 : wv.dmg,
      hitstun: wv.hitstun === undefined ? 24 : wv.hitstun,
      blockstun: wv.blockstun === undefined ? 18 : wv.blockstun,
      hitstop: wv.hitstop === undefined ? 8 : wv.hitstop,
      guard: wv.guard || 'low',
      push: wv.push === undefined ? 2.2 : wv.push,
      // A pack may set how much guard a blocked wave adds. Missing uses the
      // engine default (blocked damage based).
      guardDamage: wv.guardDamage,
      knockdown: wv.knockdown !== false,
      groundedOnly: wv.groundedOnly !== false,
      w: wv.w || 32,
      h: wv.h || 24,
      spawnY: wv.spawnY === undefined ? 12 : wv.spawnY,
      offsetX: wv.offsetX === undefined ? 22 : wv.offsetX,
      life,
      color,
      cue: wv.cue || null,
      superShot: wv.superShot,
      stop: wv.stop || 'medium',
      launch: wv.launch || null,
    };
    game.spawnProjectile(this, def);
    trace.log('WAVE', `${this.side} range ${Math.round(range)} speed ${speed} dmg ${def.dmg} life ${life}`);
    return def;
  }

  // Visual punch for a stomp: ground ripple, dust, comic lettering, a bump
  // and an optional floor crack. Profile colours are read from the pack.
  stompFeedback(game, wv, x) {
    const prof = this.char.vfxProfile || {};
    const pal = prof.stomp || prof.palette || {};
    const color = (wv && (wv.comicColor || wv.color)) || pal.gold || (this.char.theme && this.char.theme.glow) || '#ffd25e';
    const vfx = game && game.vfx;
    if (vfx) {
      vfx.stompShock(x, this.facing, (wv && wv.power) || 1, { color, dust: pal.dust || '#efe0c6' });
      vfx.dust(this.x, 2, 0, 6, pal.dust || '#efe0c6');
      const word = (wv && (wv.comic || wv.word)) || pal.word || 'STOMP!';
      if (word) vfx.comicText(this.x + this.facing * 10, 118, word, color, { scale: 2, dur: 34, hold: 3 });
      if (pal.sake) vfx.sakeSplash(this.x + this.facing * 20, 10, this.facing, 6, { color: pal.sake, power: 0.8 });
    }
    if (game && game.decals) {
      game.decals.add(x, { kind: 'crack', life: wv && wv.decalLife ? wv.decalLife : 120, color: pal.crack || '#3a2418', hot: color });
    }
    if (game && game.camera) game.camera.shake((wv && wv.shake) || 6, 12);
    this.stompSquash = 12;
    this.squashTimer = 10;
    sfx.special('stompCue', this);
    sfx.voice('stomp', this);
  }

  // Held victim tick. Legacy grabs (grab data) keep their old hold. Scripted
  // throws follow the attacker's sequence and can be teched with L.
  holdTick(game, input) {
    const holder = this.grabbedBy;
    if (!holder) {
      this.releaseGrab(false);
      return;
    }
    const seq = this.grabSeq;
    if (!seq) {
      if (holder.state !== 'attack') {
        this.releaseGrab(false);
        return;
      }
      this.vx = 0;
      this.vy = 0;
      this.y = 24 + Math.sin(this.stateFrame * 0.25) * 2;
      this.x = holder.x + holder.facing * 38;
      this.facing = -holder.facing;
      this.clampX();
      this.snapshotPos();
      this.holdTimer--;
      if (this.holdTimer <= 0) this.releaseGrab(true);
      return;
    }
    const def = seq.def || {};
    // Throw tech: L within techFrames of being grabbed breaks it.
    if (this.throwTechWindow > 0) {
      const inp = input || this._currentInput;
      const pressL = !!(inp && this.inputEnabled && (inp.peek ? inp.peek('L') : inp.pressed ? inp.pressed('L') : false));
      if (pressL) {
        this.throwTechWindow = 0;
        throwTechBreak(holder, this, game);
        return;
      }
      this.throwTechWindow--;
    }
    if (holder.state !== 'attack' || holder.throwVictim !== this) {
      // The holder was interrupted: the victim is dropped to neutral.
      this.grabSeq = null;
      this.grabbedBy = null;
      this.state = 'idle';
      this.stateFrame = 0;
      this.y = 0;
      this.vx = 0;
      this.vy = 0;
      return;
    }
    const t = seq.t;
    this.vx = 0;
    this.vy = 0;
    this.facing = -holder.facing;
    if (t < 12) {
      // Lift: held up and out in front.
      const k = t / 11;
      this.x = holder.x + holder.facing * (30 + 6 * Math.sin(k * Math.PI));
      this.y = 24 + k * 58;
    } else if (t < (def.bounceFrame || 30)) {
      // Overhead, then swung down into the floor for the slam.
      const k = Math.min(1, (t - 12) / 8);
      this.x = holder.x + holder.facing * (26 + k * 16);
      this.y = 82 - k * 74;
    }
    this.clampX();
    this.snapshotPos();
  }

  // Attacker side of a scripted throw: lift (0-11), swing down, slam (20),
  // bounce (30) and release. Deterministic and frame-counted.
  throwActorTick(game) {
    const v = this.throwVictim;
    if (!v || v.grabbedBy !== this || v.state !== 'grabbed' || !v.grabSeq) {
      this.throwVictim = null;
      return;
    }
    const seq = v.grabSeq;
    const def = seq.def || {};
    const slamFrame = def.slamFrame === undefined ? 20 : def.slamFrame;
    const bounceFrame = def.bounceFrame === undefined ? 30 : def.bounceFrame;
    const color = def.slamColor || (this.char.theme && this.char.theme.glow) || '#ffd25e';
    if (!seq.slammed && seq.t >= slamFrame) {
      seq.slammed = true;
      const hit = {
        dmg: def.dmg === undefined ? 130 : def.dmg,
        hitstun: 26,
        blockstun: 0,
        hitstop: def.hitstop === undefined ? 10 : def.hitstop,
        guard: 'mid',
        push: 2.4,
        knockdown: true,
      };
      const dmg = Math.max(1, Math.round(game.scaledDamage(this, hit) * v.incomingDamageMul()));
      v.lastDamageDealt = dmg;
      v.health = Math.max(0, v.health - dmg);
      v.comboChained = true;
      v.flash = 1;
      v.hitstop = Math.max(v.hitstop, hit.stop || hit.hitstop);
      this.hitstop = Math.max(this.hitstop, hit.hitstop);
      this.connected = true;
      if (this.contactFrame < 0) this.contactFrame = this.moveFrame;
      if (game.registerHit) game.registerHit(this, v, dmg);
      const fx = this.x + this.facing * 38;
      if (game.vfx) {
        game.vfx.cloudPuff(fx, 30, this.facing, { size: 1.25, puffs: 11, bits: 5, bitColors: [color, '#ffffff', '#8a4fd0', '#ffd25e'] });
        game.vfx.comicText(fx, 112, def.slamText || 'WHAM!', color, { scale: 2, dur: 40, hold: 4 });
        game.vfx.ring(fx, 24, color, 70);
        game.vfx.ring(fx, 24, '#ffffff', 40);
        game.vfx.stompShock(fx, this.facing, 1.1, { color });
        game.vfx.dust(fx, 4, 0, 10, '#efe0c6');
        if (def.sake) game.vfx.sakeSplash(fx, 16, 0, 10, { color: def.sake, power: 1.1 });
        game.vfx.impactFrame(color, 0.3);
      }
      if (game.decals) game.decals.add(fx, { kind: 'crack', life: 120, color: '#3a2418', hot: color });
      if (game.camera) game.camera.shake(8, 16);
      sfx.special(def.slamCue || 'expL', this);
      trace.log('THROW', `SLAM dmg ${dmg} hp ${Math.round(v.health)}`);
      if (v.health <= 0) {
        v.grabbedBy = null;
        v.grabSeq = null;
        this.grabbedFoe = null;
        this.throwVictim = null;
        v.knockOut(this);
        return;
      }
    }
    if (seq.t >= bounceFrame) {
      // Let go: the victim pops off the floor and lands as a knockdown.
      v.grabbedBy = null;
      v.grabSeq = null;
      this.grabbedFoe = null;
      this.throwVictim = null;
      v.throwTechWindow = 0;
      v.state = 'launched';
      v.stateFrame = 0;
      v.stun = 30;
      v.vx = this.facing * (def.bounceVx === undefined ? 1.8 : def.bounceVx);
      v.vy = def.bounceVy === undefined ? 5.4 : def.bounceVy;
      v.y = Math.max(v.y, 8);
      v.juggle++;
      v.superHit = false;
      if (game.vfx) {
        game.vfx.dust(v.x, 4, this.facing, 8, '#efe0c6');
        game.vfx.ring(v.x, 16, color, 38);
        game.vfx.cloudPuff(v.x, 26, this.facing, { size: 0.7, bits: 2, dur: 20 });
      }
      // The attacker is free to recover when the bounce starts.
      if (this.move) this.moveFrame = Math.max(this.moveFrame, Math.min(this.move.total - 1, bounceFrame));
      sfx.special('bounceCue', this);
      trace.log('THROW', 'BOUNCE released into knockdown arc');
      return;
    }
    seq.t++;
  }

  endMove() {
    // A throw that somehow outlived its move lets the victim go free.
    if (this.throwVictim) {
      const v = this.throwVictim;
      this.throwVictim = null;
      v.grabbedBy = null;
      v.grabSeq = null;
      if (v.state === 'grabbed') {
        v.state = 'idle';
        v.stateFrame = 0;
        v.y = 0;
      }
    }
    const ended = this.move;
    this.move = null;
    this.holdPending = false;
    this.holdResolved = true;
    this.parkourLock = false;
    this.parkourVxLeft = null;
    this.parkourWall = null;
    this.parkourBounced = false;
    this.wallReboundUntil = 0;
    this.vx *= 0.35;
    // `autoFace`: a cross-under move ends facing the foe again.
    if (ended && ended.autoFace) {
      const opp = this.game && this.game.opponentOf ? this.game.opponentOf(this) : null;
      if (opp && opp.x !== this.x) this.facing = opp.x > this.x ? 1 : -1;
    }
    this.state = this.grounded ? 'idle' : 'air';
    this.stateFrame = 0;
  }

  // Vanish: back + DRIVE on a connected hit, or back + DRIVE on the ground
  // for a pack with parkour. Spends drive only when the warp starts.
  startVanish(game) {
    if (!this.canSpendDrive(this.driveCost('vanish'))) {
      this.denyDrive(game);
      return false;
    }
    if (!this.startMove('VANISH', { ignoreStance: true })) return false;
    this.spendDrive(this.driveCost('vanish'), game);
    const feel = TUNE.driveFeel || {};
    const dv = this.char.driveVanish || {};
    const vcol = dv.color || '#dfe8ff';
    this.flash = 1;
    game.vfx.impactFrame(vcol, 0.3);
    if (dv.fx === 'fire' && game.vfx.fire) {
      // A pack may restyle VANISH as a column of flame.
      game.vfx.fire(this, 'vanish', { x: this.x, y: 50, dir: this.facing, color: vcol });
      game.vfx.ring(this.x, 52, vcol, 52);
    } else if (dv.fx === 'cloud') {
      // A pack may restyle VANISH as a cloud of mist.
      game.vfx.cloudPuff(this.x, 50, this.facing, { size: 0.95, bits: 3, colors: dv.colors, bitColors: dv.bitColors });
      game.vfx.ring(this.x, 52, vcol, 52);
      if (dv.sake) game.vfx.sakeSplash(this.x, 46, 0, 8, { color: dv.sake, power: 0.8 });
    } else {
      game.vfx.paintSplash(this.x, this.y + 52, this.facing, { palette: 'rush', pal: this.driveRushPalette, power: 0.95 });
      game.vfx.ring(this.x, 52, '#ffffff', 52);
    }
    game.vfx.text(this.x, 126, (this.char.moves.VANISH && this.char.moves.VANISH.text) || dv.text || 'VANISH', 24, vcol);
    game.camera.shake(feel.vanishShake || 7, 10);
    trace.log('CANCEL', 'VANISH');
    return true;
  }

  tryCancels(opp, input, game) {
    const m = this.move;
    if (!m) return;
    if (this.stanceTransition > 0) return;
    if (this.resolveFinisherWait(input)) return;
    const connected = this.connected;
    // The window opens on contact (hit or block). A move may set its own size.
    const since = this.contactFrame >= 0 ? this.moveFrame - this.contactFrame : 999;
    const win = m.cancelWin !== undefined ? m.cancelWin : TUNE.cancelWindow;
    // A short pause after contact, so a link does not fire on the same breath
    // as the hit it replaces.
    const delay = TUNE.cancelDelay || 0;
    const inWindow = connected && since >= delay && since <= win;
    const baseId = m.id.includes('@') ? m.id.slice(0, m.id.indexOf('@')) : m.id;
    const heavy = /^[25j]H$/.test(baseId);
    const special = baseId.endsWith('S');
    const back = input.heldDir(this.facing > 0 ? 'left' : 'right');

    // Peek DRIVE and spend it only when a branch below really fires. Spending
    // it here would eat every dash press made during an attack, even a whiff.
    const drive = input.peek('D');

    // VANISH: back + DRIVE spends drive to warp out of anything that connected.
    if (drive && inWindow && back) {
      input.pressed('D');
      this.startVanish(game);
      return;
    }

    // DRIVE RUSH: a connected heavy or special flies straight at the foe.
    if (TUNE.superDashCancel && drive && inWindow && (heavy || special)) {
      input.pressed('D');
      if (!this.canSpendDrive(this.driveCost('rush'))) {
        this.denyDrive(game);
        return;
      }
      if (this.startChaseDash()) {
        this.spendDrive(this.driveCost('rush'), game);
        const feel = TUNE.driveFeel || {};
        game.vfx.driveRushBurst(this.x, this.y + 40, this.facing, 1, this.driveRushPalette);
        game.vfx.text(this.x, 120, 'DRIVE RUSH', 18, '#c8ff56');
        game.camera.shake(feel.dashShake || 4, 6);
        trace.log('CANCEL', `RUSH ${m.id}`);
      }
      return;
    }

    // DRIVE RUSH: dash cancel a connected normal or special.
    if (drive && inWindow && this.grounded) {
      input.pressed('D');
      if (!this.canSpendDrive(this.driveCost('rush'))) {
        this.denyDrive(game);
        return;
      }
      if (this.startDash('forward')) {
        this.spendDrive(this.driveCost('rush'), game);
        const feel = TUNE.driveFeel || {};
        trace.log('CANCEL', `RUSH ${m.id}`);
        game.vfx.driveRushBurst(this.x, this.y + 40, this.facing, 1, this.driveRushPalette);
        game.vfx.text(this.x, 120, 'DRIVE RUSH', 18, '#c8ff56');
        game.camera.shake(feel.dashShake || 4, 6);
      }
      return;
    }

    // SUPER cancel (any move with superCancel).
    if (m.superCancel !== false && inWindow && this.trySuper(input, opp, game)) {
      trace.log('CANCEL', `SUPER ${m.id}`);
      return;
    }

    // REKKA. A series stays open even after a normal starts, so the finisher
    // button may land a frame before the SPECIAL press. Without this the
    // button starts its normal and the series dies.
    const chainWin = Array.isArray(m.chainWindow) ? m.chainWindow : null;
    const inChainWin = !chainWin || (this.moveFrame >= chainWin[0] && this.moveFrame <= chainWin[1]);
    if (
      this.char.rekka &&
      this.char.rekka.stages &&
      this.rekkaStage > 0 &&
      inChainWin &&
      (this.game.frame || 0) <= this.rekkaUntil &&
      input.pressed('S')
    ) {
      if (this.doSpecial(input, game)) {
        trace.log('CANCEL', 'REKKA');
        return;
      }
    }

    // SPECIAL cancel. Normals cancel into a special, and a connected special
    // may link into another special. That link is the main combo route. A move
    // with `cancelWhiff` may also be cancelled into a special that carries it
    // during active/recovery even when the normal touched nothing.
    let whiffOk = false;
    let anyRec = false;
    const normalNow = /^[25j][LMH](@|$)/.test(m.id);
    if (!inWindow && normalNow && m.specialCancel !== false && this.grounded && this.moveFrame >= m.startup) {
      // Any grounded normal can be cancelled into a special that carries
      // `cancelWhiff` (Flow Shift) during active/recovery, hit or not.
      const pick = this.specialChoice(input);
      const pm = this.char.moves[pick];
      whiffOk = !!(pm && pm.cancelWhiff);
    }
    // A special with `cancelAnyRecovery` can be chosen out of any grounded
    // move's recovery, hit or miss (a seed selector, for example).
    if (!inWindow && m.specialCancel !== false && this.grounded && this.moveFrame >= m.startup) {
      const pick2 = this.specialChoice(input);
      const pm2 = this.char.moves[pick2];
      anyRec = !!(pm2 && pm2.cancelAnyRecovery);
    }
    if (m.specialCancel !== false && (inWindow || whiffOk || anyRec) && input.pressed('S')) {
      // A move may restrict its cancel: only from a clean, hit-confirmed normal
      // at a minimum resource tier (Gourd Swig's quick sip).
      const pickNow = this.specialChoice(input);
      const pmNow = this.char.moves[pickNow];
      const nc = pmNow && pmNow.normalCancel;
      const allowNC = !nc || (normalNow && inWindow && !this.contactBlocked && this.tierIndex() >= (nc.minTier || 0));
      if (allowNC && this.doSpecial(input, game, { hitConfirmed: inWindow && !this.contactBlocked, contactNormal: inWindow && normalNow, fromId: m.id })) {
        trace.log('CANCEL', `SPECIAL ${m.id}`);
        if (special) game.vfx.text(this.x, 124, 'SPECIAL LINK', 26, '#9fe8ff');
        return;
      }
    }

    // AUTO COMBO: mashing light walks the chain at a fixed pace, so a slow mash
    // still gets the full string.
    if (inWindow && TUNE.autoCombo && AUTO_CHAIN[m.id] && (input.heldDir('L') || input.peek('L'))) {
      if (since >= TUNE.autoComboPace) {
        if (input.peek('L')) readButton(input);
        if (this.startMove(AUTO_CHAIN[m.id])) {
          trace.log('CANCEL', `AUTO ${m.id}>${AUTO_CHAIN[m.id]}`);
          return;
        }
      }
    }

    // One more light at the end of the string turns into a level 1 super.
    if (inWindow && TUNE.autoComboSuper && m.id === '2H' && input.peek('L') && this.meter >= TUNE.superCost[1]) {
      readButton(input);
      if (this.useSuper(1, opp, game)) {
        trace.log('CANCEL', 'AUTO SUPER');
        return;
      }
    }

    // GATLING: any normal into a stronger one, or a listed same-strength link.
    if (inWindow) {
      const btn = peekButton(input);
      if (btn) {
        const held = dirHeld(input, btn);
        const id = this.grounded ? (held.down ? '2' : '5') + btn : 'j' + btn;
        if (canGatling(m.id, id, this.char.moves, TUNE)) {
          readButton(input);
          if (this.startMove(id)) {
            this.chainUsed = m.id;
            trace.log('CANCEL', `GATLING ${m.id}>${id}`);
            game.vfx.text(this.x, 122, id.toUpperCase(), 10, '#d7dfe5');
            return;
          }
        }
      }
    }

    // JUMP cancel on any connected ground hit (this is the launcher chase).
    // A launcher stays chaseable after the cancel window closes, so the press
    // can come late and still work.
    const chaseMove = !!(m.jumpCancel || m.launch);
    // A launcher keeps the chase open after its cancel window. Any other move
    // needs the usual window plus a fresh UP press.
    const jumpOk = chaseMove ? inWindow || TUNE.launcherAnyFrame : TUNE.jumpCancelOnAnyHit;
    if (connected && this.grounded && jumpOk && this.wantsChase(input, m)) {
      trace.log('CANCEL', `JUMP ${m.id}`);
      this.startJumpCancel(input);
      return;
    }

    // Air normals jump cancel into a double jump.
    if (connected && !this.grounded && /^j[LMH]$/.test(m.id) && input.pressed('up')) {
      trace.log('CANCEL', `AIR JUMP ${m.id}`);
      this.startAirJump(input);
      return;
    }
  }

  // ------------------------------------------------------------------ damage / stun

  stunTick(opp, input, game) {
    // A lasso pull travels one step along the rope each stunned frame.
    if (this.pullTravel) this.tickPull();
    // DRIVE REVERSAL: DRIVE while guarding spends two bars to break the
    // pressure. It strikes the attacker, launches on hit and pushes on whiff.
    if (this.state === 'blockstun' && this.grounded && input && this.inputEnabled && input.pressed('D')) {
      if (!this.canSpendDrive(this.driveCost('reversal'))) {
        this.denyDrive(game);
      } else {
        const attacker = game.opponentOf(this);
        this.spendDrive(this.driveCost('reversal'), game);
        this.flash = 1;
        this.stun = 0;
        this.state = 'idle';
        this.stateFrame = 0;
        this.vx = 0;
        let hitLanded = false;
        if (attacker) {
          // Face the attacker and strike if they are in close range.
          this.facing = attacker.x >= this.x ? 1 : -1;
          if (Math.abs(attacker.x - this.x) < 118 && attacker.state !== 'ko') {
            const revHit = {
              dmg: 55,
              hitstun: 26,
              blockstun: 18,
              hitstop: 12,
              stop: 'heavy',
              guard: 'mid',
              push: 8,
              launch: { x: 3.6, y: 4.8 },
              color: '#35f08a',
            };
            hitLanded = attacker.takeHit(revHit, this, false);
            if (hitLanded) {
              const dmg = attacker.lastDamageDealt || revHit.dmg;
              game.registerHit(this, attacker, dmg);
              sfx.hitSound('rush', dmg, this);
              this.connected = true;
              this.contactFrame = 0;
            }
          }
          if (!hitLanded) {
            // Push away from the guard: the attacker keeps sliding back.
            const dir = attacker.x >= this.x ? 1 : -1;
            attacker.x += dir * TUNE.pushblockPush;
            attacker.vx = dir * 2.2;
            attacker.clampX();
          }
        }
        const feel = TUNE.driveFeel || {};
        game.vfx.paintSplash(this.x + this.facing * 26, this.y + 54, this.facing, {
          palette: 'reversal',
          power: hitLanded ? 1.35 : 1.0,
        });
        game.vfx.ring(this.x, 56, '#35f08a', 54);
        game.vfx.ring(this.x, 56, '#ffffff', 30);
        game.vfx.impactFrame('#8ff0ff', 0.22);
        game.vfx.text(this.x, 132, 'DRIVE REVERSAL', 22, '#9dffbf');
        game.camera.shake(feel.pushblockShake || 7, 12);
        this.hitstop = Math.max(this.hitstop || 0, 6);
        sfx.guard(this);
        trace.log('DRIVE', 'REVERSAL');
        return;
      }
    }

    // GUARD CANCEL: SPECIAL while blocking spends a bar to strike back.
    if (
      this.state === 'blockstun' &&
      this.grounded &&
      input &&
      this.inputEnabled &&
      input.pressed('S') &&
      this.meter >= TUNE.guardCancelCost
    ) {
      const id = this.char.moves['623S'] ? '623S' : '236S';
      if (this.startMove(id, { ignoreStance: true })) {
        this.meter -= TUNE.guardCancelCost;
        this.stun = 0;
        this.flash = 1;
        this.invulnTimer = Math.max(this.invulnTimer, 12);
        game.vfx.impactFrame('#7fe8ff', 0.32);
        game.vfx.ring(this.x, 54, '#7fe8ff', 52);
        game.vfx.text(this.x, 128, 'GUARD CANCEL', 28, '#7fe8ff');
        game.camera.shake(5, 9);
        sfx.guard(this);
        return;
      }
    }

    // DRIVE BURST escapes a combo. A clean hit from a super attack locks it
    // (superHit), so a super cannot be burst through.
    if (this.state === 'hitstun' && this.grounded && !this.superHit && input && this.inputEnabled && input.pressed('D')) {
      if (!this.canSpendDrive(this.driveCost('burst'))) {
        this.denyDrive(game);
      } else if (this.startMove('BURST')) {
        // Spend only after the move starts, so a refused burst costs nothing.
        const feel = TUNE.driveFeel || {};
        this.spendDrive(this.driveCost('burst'), game);
        this.flash = 1;
        this.invulnTimer = 16;
        this.stun = 0;
        // The burst is the loudest escape: a paint explosion, two rings, a
        // freeze and a hard shake, so the escape reads across the screen.
        const db = this.char.driveBurst || {};
        const bcol = db.color || '#ffe047';
        game.vfx.impactFrame(bcol, feel.burstFlash === undefined ? 0.28 : feel.burstFlash);
        if (db.fx === 'fire' && game.vfx.fire) {
          // A pack may restyle BURST as a flare of its own element.
          game.vfx.fire(this, 'burst', { x: this.x, y: 50, dir: this.facing, color: bcol });
        } else if (db.fx === 'cloud') {
          // A pack may restyle BURST as a cartoon-cloud shockwave.
          game.vfx.cloudPuff(this.x, 48, this.facing, { size: 1.55, puffs: 12, bits: 5, colors: db.colors, bitColors: db.bitColors, dur: 30 });
          if (db.sake) game.vfx.sakeSplash(this.x, 40, 0, 12, { color: db.sake, power: 1.2 });
        } else {
          game.vfx.paintSplash(this.x, this.y + 50, this.facing, { palette: 'burst', power: 1.45 });
        }
        game.vfx.ring(this.x, 50, '#ffffff', 86);
        game.vfx.ring(this.x, 50, bcol, 58);
        game.vfx.burst(this.x, 50, 28, bcol);
        game.vfx.text(this.x, 136, db.text || 'DRIVE BURST!', 30, bcol);
        game.camera.shake(feel.burstShake || 13, feel.burstShakeFrames || 20);
        this.hitstop = Math.max(this.hitstop, feel.burstFreeze || 12);
        sfx.special('expH', this);
        return;
      }
    }

    this.stun--;
    this.vx *= this.grounded ? 0.86 : 0.995;
    if (this.stun <= 0) {
      const was = this.state;
      this.stun = 0;
      this.superHit = false;
      if (!this.grounded && this.y > TUNE.airRecoverHeight) this.airRecover(game);
      else if (!this.grounded) this.state = 'air';
      else this.state = 'idle';
      this.stateFrame = 0;
      // A live-beam shell break leaves her dizzy once the breaking hit's stun ends.
      if (this.beamDizzyPending > 0 && this.grounded) {
        const n = this.beamDizzyPending;
        this.beamDizzyPending = 0;
        this.startDizzy(n, 'beamBreak');
      }
      // A character state armed by the damage can start now, out of stun.
      tryActivateState(this, opp, game, was === 'blockstun' ? 'blockstunEnd' : 'hitstunEnd');
    }
  }

  // A launched victim hangs on the light hit gravity. When the stun runs out
  // high in the air, they flip out and become free again.
  launchTick(game) {
    this.stun--;
    this.vx *= 0.995;
    if (this.stun <= 0) {
      this.stun = 0;
      if (this.y > TUNE.airRecoverHeight) this.airRecover(game);
    }
  }

  airRecover(game) {
    this.state = 'air';
    this.stateFrame = 0;
    this.superHit = false;
    // No invulnerability here: a fighter who flips out of stun can still be
    // hit, so an air combo never dies in the middle for no visible reason.
    this.vx *= 0.3;
    this.vy = Math.min(this.vy, 2);
    this.juggle = 0;
    this.chaseHome = 0;
    game.vfx.ring(this.x, this.y + 40, '#ffffff', 34);
    game.vfx.text(this.x, this.y + 92, 'RECOVER', 16, '#ffffff');
    tryActivateState(this, game && game.opponentOf ? game.opponentOf(this) : null, game, 'hitstunEnd');
  }

  knockdownTick() {
    this.stun--;
    if (this.stun <= 0 && this.grounded) {
      this.state = 'idle';
      this.stateFrame = 0;
      this.superHit = false;
      this.invulnTimer = 12;
      // Six frames of throw protection after waking up from a knockdown.
      this.throwTechLock = 6;
      this.vx = 0;
      this.juggle = 0;
      tryActivateState(this, this.game && this.game.opponentOf ? this.game.opponentOf(this) : null, this.game, 'wakeup');
    }
  }

  takeHit(hit, attacker, blocked) {
    if (this.invulnTimer > 0 || this.state === 'ko') return false;
    // A pending D tap belongs to the neutral that was interrupted.
    this.parkourTap = null;
    // The next hit cracks the ice: the freeze ends and the hit still lands.
    if (this.state === 'frozen') thaw(this, this.game, true);
    if (this.state === 'grabbed') return false;
    // A live beam's barrier shell: one hit absorbed, then throws and multi-hit
    // attacks break it. Handled before any damage or stun is applied.
    if (this.liveSuperCharge && this.liveSuperCharge.isBeam) {
      if (this.liveSuperCharge.onOwnerHit(hit, attacker, this.game)) return false;
    }
    // A barrier shell (move.barrier) eats one melee or projectile hit.
    if (this.barrier && absorbBarrier(this, hit, attacker, this.game)) return false;
    // Live-super charge armor: two single hits are absorbed at no stun, each
    // feeding the orb. A third hit, any throw, a multi-hit attack or a super
    // breaks the charge and sets off the orb's small self-blast.
    if (!blocked && this.liveSuperCharge && this.state === 'charge') {
      const lc = this.liveSuperCharge;
      const am = attacker && attacker.move;
      const aid = am && am.id ? (am.id.includes('@') ? am.id.slice(0, am.id.indexOf('@')) : am.id) : '';
      const isThrow = !!(hit.throw || hit.grab || hit.unblockable || (am && am.throw));
      const isSuper = !!hit.super || !!(am && (am.level || /^SP\d/.test(aid) || am.cinematic || am.cinematicOnHit || am.liveSuper));
      const multi = !!(am && ((am.hits && am.hits.length > 1) || (am.multi && am.multi.length)));
      if (isThrow || isSuper || multi || lc.armorLeft <= 0) {
        // The incoming blow still lands; the collapse adds its own blast.
        lc.breakCharge(this.game, attacker, hit);
        return true;
      }
      lc.armorLeft--;
      const rawA = this.game.scaledDamage(attacker, hit);
      const dmgA = Math.max(1, Math.round(rawA * 0.5 * this.incomingDamageMul()));
      this.lastDamageDealt = dmgA;
      this.health = Math.max(0, this.health - dmgA);
      this.flash = 1;
      this.hitstop = Math.max(this.hitstop, Math.min(6, hitStopFrames(hit)));
      lc.absorb(this.game, attacker, hit);
      profileEvent(this.game, this, 'armor', { x: this.x, y: 64, dir: this.facing, move: this.move, flash: '#ffd25e' });
      if (this.health <= 0) this.knockOut(attacker);
      return true;
    }
    // A seated fighter is knocked out of her seat by any clean hit.
    if (!blocked && this.state === 'seated') {
      this.seatDef = null;
      this.seatedTime = 0;
    }
    // A proxy attack from a normal is cancelled if she is hit in its startup.
    // Flower attacks started by a command keep going on their own.
    if (!blocked && this.state === 'attack' && this.move && this.move.proxyInterrupt && this.moveFrame < this.move.startup) {
      this.move = null;
      this.proxyBroken = true;
    }

    // Armor: a move with `armor` eats the hit and keeps swinging. A plain
    // number keeps the old roster behaviour; an object adds a frame window,
    // a damage scale and exclusions for multi-hit moves and supers.
    if (!blocked && this.canArmorHit(hit, attacker)) {
      const arm = this.move.armor;
      const isObj = arm && typeof arm === 'object';
      this.armorLeft--;
      const raw = this.game.scaledDamage(attacker, hit);
      const dmg = Math.max(1, Math.round((isObj
        ? raw * (arm.damageScale === undefined ? 0.5 : arm.damageScale)
        : raw) * this.incomingDamageMul()));
      this.lastDamageDealt = dmg;
      this.health = Math.max(0, this.health - dmg);
      this.flash = 1;
      this.hitstop = Math.max(this.hitstop, hitStopFrames(hit));
      if (isObj) {
        const c = (arm.vfx && arm.vfx.flash) || '#ffd25e';
        if (this.move && this.move.id === 'DRIVE_IMPACT' && this.game && this.game.vfx) {
          const g = this.game;
          g.vfx.paintSplash(this.x + this.facing * 16, 54, this.facing, { palette: 'impact', power: 0.7 });
          g.vfx.ring(this.x, 54, '#c8ff56', 58);
          g.vfx.ring(this.x, 54, '#ffffff', 34);
          g.vfx.burst(this.x, 54, 12, '#35f08a');
          g.vfx.text(this.x, 126, 'ARMOR', 22, '#c8ff56');
          g.camera.shake(3, 6);
        }
        profileEvent(this.game, this, 'armor', { x: this.x, y: 54, dir: this.facing, move: this.move, flash: c });
        this.onHitTakenResource(false);
        this.hitEndsStance();
      } else {
        const c = (this.char.theme && this.char.theme.glow) || '#ffd25e';
        this.game.vfx.text(this.x, 126, 'ARMOR', 22, c);
        this.game.vfx.ring(this.x, 54, c, 40);
        this.game.vfx.impactFrame(c, 0.18);
      }
      if (this.health <= 0) this.knockOut(attacker);
      return true;
    }

    // A new hit cancels any pull in progress; the new knockback takes over.
    this.pullTravel = null;
    // A hit only continues a combo when this fighter was still in stun. Damage
    // scaling and hitstun decay read this flag, not the on-screen counter.
    const chained =
      this.state === 'hitstun' ||
      this.state === 'launched' ||
      this.state === 'blockstun' ||
      this.state === 'knockdown';
    // A clean hit breaks any stomp chain in progress (armor returned above).
    this.rekkaStage = 0;
    this.rekkaUntil = 0;
    this.comboChained = chained;
    if (!chained) this.game.combo.chain = 0;

    // Being hit ends the attacker's combo history.
    this.comboUsed.length = 0;
    resetParkourCombo(this);
    const chipMul = hit.chipMul === undefined ? 0.08 : hit.chipMul;
    const chip = blocked ? Math.max(1, Math.round(hit.dmg * chipMul * this.chipTaken * this.incomingDamageMul())) : 0;
    this.hitstop = hitStopFrames(hit);
    this.flash = 1;
    // Knockback reads this in every branch below. A pack that left `push` out
    // must not push NaN into the victim's speed.
    const kbPush = Number.isFinite(hit.push) ? hit.push : 0;
    // A clean hit from a super attack locks Drive Burst until the stun ends.
    if (!blocked && hit.super) this.superHit = true;

    if (blocked) {
      if (this.isPlayer && this.game.tut) this.game.tut.block = true;
      this.health -= chip;
      armStates(this);
      this.lastDamageDealt = chip;
      // Every block costs guard. A full gauge breaks the guard wide open.
      const guardAdd = hit.guardDamage === undefined
        ? TUNE.guardBase + Math.max(0, hit.dmg) * TUNE.guardRate
        : hit.guardDamage;
      this.guard = Math.min(this.guardMax, this.guard + guardAdd * this.guardGainMul());
      this.state = 'blockstun';
      this.stateFrame = 0;
      // Burnout makes every blocked hit hold longer, so the lockout hurts.
      this.stun = Math.max(0, hit.blockstun + (this.burnout > 0 ? TUNE.driveBlockstunPenalty || 0 : 0));
      this.vx = (hit.blockPush !== undefined ? hit.blockPush : kbPush * TUNE.blockPush) * attacker.facing;
      this.gainMeter(hit.dmg > 0 ? 5 : 3);
      this.gainResource(this.resourceGain('onBlock'), 'block');
      if (this.health <= 0) this.knockOut(attacker);
      if (this.guard >= this.guardMax && this.health > 0) this.guardBreak(attacker);
      return true;
    }

    const dmg = Math.max(1, Math.round((hit.fixedDmg ? hit.dmg : this.game.scaledDamage(attacker, hit)) * this.incomingDamageMul()));
    this.lastDamageDealt = dmg;
    this.health = Math.max(0, this.health - dmg);
    armStates(this);
    // A clean normal feeds the attacker's resource; the victim loses some and
    // drops out of a fragile stance such as TIGER.
    if (attacker) {
      const am = attacker.move;
      const aid = am && am.id ? (am.id.includes('@') ? am.id.slice(0, am.id.indexOf('@')) : am.id) : '';
      if (/^[25j][LMH]$/.test(aid)) attacker.gainResource(attacker.resourceGain('onNormalHit'), 'normalHit');
    }
    this.onHitTakenResource(chained);
    this.hitEndsStance();
    // THIRST held before this hit. A grab reads this value, so the blood a
    // drain move drinks cannot pay for its own grab on the same hit.
    const bloodBefore = attacker && Number.isFinite(attacker.blood) ? attacker.blood : 0;
    // Blood: only clean hits fill the attacker's THIRST. A drain move drinks.
    if (attacker && attacker.gainBlood) {
      const gain = hit.bloodGain !== undefined
        ? hit.bloodGain
        : attacker.char.blood ? attacker.char.blood.onHit || 0 : 0;
      attacker.gainBlood(gain);
      if (hit.drain) {
        attacker.health = Math.min(attacker.maxHealth, attacker.health + hit.drain);
        attacker.gainBlood(Math.round(hit.drain * 1.5));
        this.game.vfx.bloodSplat(this.x, 58, 9, { color: '#8d1526', dir: -attacker.facing, spread: 9, power: 1.1 });
      }
    }
    this.comboTimer = 50;
    if (hit.cue) sfx.special(hit.cue, attacker);
    // A pack may carry a line for taking a heavy hit. A light poke stays quiet,
    // so a long combo does not turn into a stream of shouts.
    if (dmg >= 40) sfx.voice('hurt', this);
    // Status effects are plain data on the hit: fire burns, water slows.
    if (hit.burn) {
      this.burn = { timer: hit.burn.frames || 60, every: hit.burn.every || 20, dmg: hit.burn.dmg || 3, tick: 0 };
    }
    // A slow makes the feet heavy: walk, dash and air dash lose speed while
    // the timer runs. A second hit keeps the longest timer and the strongest
    // scale, so stacked shots never shorten an existing slow.
    if (hit.slow) {
      const frames = hit.slow.frames || 60;
      const scale = hit.slow.scale || 0.6;
      if (this.slowTimer <= 0) this.slowScale = scale;
      else this.slowScale = Math.min(this.slowScale, scale);
      this.slowTimer = Math.max(this.slowTimer, frames);
      const c = (attacker.char.theme && attacker.char.theme.glow) || '#bfefff';
      this.game.vfx.text(this.x, 126, hit.slow.name || 'SLOW', 22, c);
      this.game.vfx.ring(this.x, 30, c, 34);
    }
    // A command grab takes hold instead of knocking back. The attacker keeps
    // her move running; the hold timer decides when the foe is thrown.
    const grabNeed = hit.grab && hit.grabBlood ? hit.grabBlood.need || 0 : 0;
    // One decision per move. Without this, a multi-hit grab drinks blood on
    // its first hit and pays for its own grab on the next one.
    if (hit.grab && !blocked && bloodBefore < grabNeed) attacker.grabDenied = true;
    if (hit.grab && !blocked && !attacker.grabDenied) {
      if (hit.grabBlood && hit.grabBlood.cost) {
        attacker.blood = Math.max(0, attacker.blood - hit.grabBlood.cost);
      }
      this.state = 'grabbed';
      this.stateFrame = 0;
      this.stun = 0;
      this.vx = 0;
      this.vy = 0;
      this.y = Math.max(this.y, 12);
      this.grabbedBy = attacker;
      this.holdTimer = hit.grab.hold || 22;
      this.grabThrow = hit.grab.throw || { vx: 5, vy: 7 };
      attacker.grabbedFoe = this;
      if (this.isPlayer && this.game.tut) this.game.tut.super = this.game.tut.super;
      if (this.health <= 0) this.knockOut(attacker);
      return true;
    }

    // Hitstun and launch height shrink as the chain grows. This is what ends
    // long strings: every extra hit gives the victim less time to be hit again.
    // Air hits keep more stun, so a juggle lasts longer than a ground string.
    const chain = this.game.combo.side === attacker.side ? this.game.combo.chain || 0 : 0;
    const airHit = !this.grounded;
    const decay = Math.max(0.5, 1 - chain * (airHit ? TUNE.airHitstunDecay : TUNE.hitstunDecay));
    const stunFor = (base) =>
      Math.max(
        TUNE.minStun,
        Math.round((base + TUNE.hitstunBonus + (airHit ? TUNE.airHitstunBonus : 0)) * decay)
      );

    if (hit.launch) {
      this.state = 'launched';
      this.stateFrame = 0;
      // A launcher holds the victim up long enough for the chase jump.
      this.stun = stunFor(hit.hitstun + TUNE.launchStunBonus);
      const lx = Number.isFinite(hit.launch.x) ? hit.launch.x : 0;
      const ly = Number.isFinite(hit.launch.y) ? hit.launch.y : 6;
      this.vy = ly * Math.max(TUNE.launchShrink, 1 - chain * TUNE.launchShrinkPerHit);
      this.vx = lx * attacker.facing;
      this.y = Math.max(this.y, 0.01);
      this.wallBounced = false;
      this.juggle++;
    } else if (!this.grounded) {
      this.state = 'hitstun';
      this.stateFrame = 0;
      this.stun = stunFor(hit.hitstun);
      // Keep the victim's arc. A small lift stops them dropping out of reach.
      this.vy = Math.max(this.vy, TUNE.airHitLift);
      this.vx = kbPush * TUNE.blockPush * attacker.facing;
      this.juggle++;
    } else if (hit.knockdown) {
      this.state = 'launched';
      this.stateFrame = 0;
      this.stun = stunFor(hit.hitstun);
      this.vy = 4.6;
      this.vx = kbPush * TUNE.knockdownPush * attacker.facing;
      this.y = 0.01;
      this.juggle++;
    } else {
      this.state = 'hitstun';
      this.stateFrame = 0;
      this.stun = stunFor(hit.hitstun);
      this.vx = kbPush * attacker.facing;
    }

    this.gainMeter(5);
    if (this.health <= 0) this.knockOut(attacker);
    return true;
  }

  // 1 while a water spell has the feet heavy, otherwise 1.
  get slowMul() {
    return this.slowTimer > 0 ? this.slowScale : 1;
  }

  // Paint colours for this character's Drive Rush trail and burst. Packs list
  // `theme.driveRush`; a pack without it uses the shared rush palette.
  get driveRushPalette() {
    const p = this.char.theme && this.char.theme.driveRush;
    return p && typeof p === 'object' ? p : null;
  }

  // Burn ticks on a timer and is frozen by hit-stop like everything else.
  burnTick(game) {
    const b = this.burn;
    b.timer--;
    b.tick++;
    if (b.tick >= b.every) {
      b.tick = 0;
      this.health = Math.max(0, this.health - b.dmg);
      this.lastDamageDealt = b.dmg;
      this.flash = Math.max(this.flash, 0.5);
      game.vfx.burst(this.x + (Math.random() * 18 - 9), this.y + 46, 4, '#ff7d5e');
      if (this.health <= 0) {
        this.knockOut(game.opponentOf(this));
        return;
      }
    }
    if (b.timer <= 0) this.burn = null;
  }

  // The guard gauge filled up: the blocker is left wide open.
  guardBreak(attacker) {
    this.guard = 0;
    this.state = 'hitstun';
    this.stateFrame = 0;
    this.stun = TUNE.guardBreakStun;
    this.vx = (attacker ? attacker.facing : 1) * 2.4;
    this.flash = 1;
    const g = this.game;
    g.vfx.impactFrame('#7fe8ff', 0.45);
    g.vfx.ring(this.x, 54, '#7fe8ff', 130);
    g.vfx.burst(this.x, 54, 34, '#ffffff');
    g.vfx.text(this.x, 134, 'GUARD BREAK', 38, '#7fe8ff');
    g.camera.shake(9, 16);
    sfx.special('expH', this);
  }

  knockOut(attacker) {
    // Practice modes never end a round. The health comes back a moment later.
    if (this.game.practice) {
      this.health = Math.max(1, this.health);
      return;
    }
    this.health = 0;
    // A KO drops any grab links, so neither side keeps a stale hold.
    if (this.grabbedBy) {
      this.grabbedBy.grabbedFoe = null;
      if (this.grabbedBy.throwVictim === this) this.grabbedBy.throwVictim = null;
      this.grabbedBy = null;
    }
    if (this.grabbedFoe) {
      this.grabbedFoe.grabbedBy = null;
      this.grabbedFoe.grabSeq = null;
      this.grabbedFoe.state = 'idle';
      this.grabbedFoe.y = 0;
      this.grabbedFoe = null;
      this.throwVictim = null;
    }
    // A live super's charge link ends here; its orb pick-up is handled by the
    // live-super system (charge collapses, an orb already falling still lands).
    this.liveSuperCharge = null;
    this.liveSuperFlash = null;
    this.liveSuperPose = 0;
    this.throwSeq = null;
    this.throwVictim = null;
    this.grabSeq = null;
    this.throwTechWindow = 0;
    // Disorient ends at once on a KO, with no immunity left behind.
    clearMirror(this);
    // Statuses (burn) and character states end at KO, with no timer left.
    clearStatuses(this);
    clearStatesRound(this);
    this.cling = null;
    this.parkourLock = false;
    this.parkourWall = null;
    this.parkourTap = null;
    this.volley = null;
    this.reloadInfo = null;
    this.state = 'ko';
    this.stateFrame = 0;
    this.move = null;
    this.superHit = false;
    this.vy = 5.2;
    this.vx = -this.facing * 3.2;
    this.y = Math.max(this.y, 0.01);
    this.koTimer = 0;
    sfx.ko(this);
    this.game.onKO(this, attacker);
  }

  gainMeter(v) {
    // An active character state can scale every meter gain (data: meterGainMul).
    const mul = hasStates(this) ? stateModMul(this, 'meterGainMul', 1) : 1;
    this.meter = Math.min(MAX_METER, this.meter + v * this.meterScale * mul);
  }

  // Active-state status rules read by the generic status system.
  statusCapFor(id, base) {
    return Math.max(base, stateStatusMod(this, 'statusCap', id, base));
  }

  statusTickMulFor(id, base) {
    return stateStatusMod(this, 'statusTickMul', id, base);
  }

  stateDamageMul() {
    return hasStates(this) ? stateModMul(this, 'damageMul', 1) : 1;
  }

  // ---------------------------------------------------------------- drive gauge

  canSpendDrive(cost) {
    return this.burnout <= 0 && this.drive >= cost;
  }

  // Spend drive for an action. Spending the last point starts Burnout.
  spendDrive(cost, game) {
    if (!(cost > 0)) return true;
    if (!this.canSpendDrive(cost)) return false;
    this.drive = Math.max(0, this.drive - cost);
    this.driveFlash = 1;
    this.driveRegenWait = TUNE.driveRegenDelay || 50;
    // Fractional regen means an exact zero is rare: spending down to under one
    // point is the last bar, so it starts Burnout.
    if (this.drive <= 1) this.enterBurnout(game);
    return true;
  }

  // Shave drive off a defender without a cost check (Drive Impact on block).
  drainDrive(amount, game) {
    if (!(amount > 0) || this.burnout > 0) return;
    this.drive = Math.max(0, this.drive - amount);
    this.driveFlash = 1;
    this.driveRegenWait = TUNE.driveRegenDelay || 50;
    if (this.drive <= 1) this.enterBurnout(game);
  }

  enterBurnout(game) {
    if (this.burnout > 0) return;
    this.drive = 0;
    this.burnout = TUNE.burnoutFrames || 240;
    if (game && game.vfx) {
      game.vfx.burnout(this.x, this.y + 50, this.facing);
      game.vfx.text(this.x, 164, 'BURNOUT!', 30, '#ff6a55');
      game.vfx.impactFrame('#ff5a47', 0.16);
      game.camera.shake(6, 12);
    }
    trace.log('DRIVE', 'BURNOUT');
  }

  // The gauge refills slowly in neutral. In Burnout it refills for the whole
  // lockout, grey on the HUD, and no Drive action can be spent until it ends.
  tickDrive(game) {
    if (this.driveFlash > 0) this.driveFlash = Math.max(0, this.driveFlash - 0.08);
    if (this.driveGainFlash > 0) this.driveGainFlash = Math.max(0, this.driveGainFlash - 0.08);
    if (this.burnout > 0) {
      this.burnout--;
      const total = Math.max(1, TUNE.burnoutFrames || 240);
      this.drive = MAX_DRIVE * clamp(1 - this.burnout / total, 0, 1);
      if (this.burnout === 0) {
        this.drive = MAX_DRIVE;
        this.driveRegenWait = 0;
        this.driveGainFlash = 1;
        if (game && game.vfx) {
          game.vfx.ring(this.x, 54, '#35f08a', 48);
          game.vfx.text(this.x, 130, 'DRIVE RECOVERED', 20, '#9dffbf');
        }
      }
      return;
    }
    if (this.driveRegenWait > 0) {
      this.driveRegenWait--;
      return;
    }
    if (this.drive < MAX_DRIVE) {
      this.drive = Math.min(MAX_DRIVE, this.drive + (TUNE.driveRegenRate || 0.3));
    }
  }

  denyDrive(game) {
    if (!game || !game.vfx) return;
    const now = game.frame || 0;
    if (this.driveMsgCd && now < this.driveMsgCd) return;
    this.driveMsgCd = now + 34;
    game.vfx.text(this.x, 124, this.burnout > 0 ? 'BURNOUT' : 'NO DRIVE', 18, '#ff8a6a');
  }

  // Blood is the pack's own resource. Clean hits fill it; specials spend it.
  gainBlood(v) {
    if (!this.bloodMax || !v) return;
    const before = this.blood;
    this.blood = Math.min(this.bloodMax, this.blood + v);
    if (before < this.bloodMax && this.blood >= this.bloodMax && this.game.vfx) {
      this.game.vfx.text(this.x, 130, 'FULL MOON', 20, '#ff6b7d');
      this.game.vfx.bats(this.x, this.y + 44, 8, { color: (this.char.blood && this.char.blood.color) || '#e5384f' });
    }
  }

  toNeutral() {
    this.juggle = 0;
    this.superHit = false;
    this.armorLeft = 0;
    this.finisherWait = 0;
    this.state = this.grounded ? 'idle' : 'air';
    this.stateFrame = 0;
    this.move = null;
    this.parkourLock = false;
    this.parkourVxLeft = null;
    this.parkourTap = null;
    this.parkourBounced = false;
    this.wallReboundUntil = 0;
    this.cling = null;
    this.vx = 0;
  }

  // ------------------------------------------------------------------ boxes

  // Low-profile frames from data: move.hurtScale { height, from, to }.
  hurtProfileScale() {
    const m = this.state === 'attack' ? this.move : null;
    const hp = m && m.hurtScale;
    if (!hp || hp.height === undefined) return 1;
    const from = hp.from || 0;
    const to = hp.to === undefined ? 99999 : hp.to;
    return this.moveFrame >= from && this.moveFrame <= to ? hp.height : 1;
  }

  hurtbox() {
    const hs = (this.hurtHeightScale === undefined ? 1 : this.hurtHeightScale) * this.hurtProfileScale();
    const ws = this.hurtWScale === undefined ? 1 : this.hurtWScale;
    // The true hurtbox. The parasol art never changes it, so the hitbox view
    // (F1) shows exactly what can be hit. Width and height can scale apart.
    const h = this.hurtHeight * hs;
    const b = this.char && this.char.body;
    if (b) {
      const downW = b.hurtWDown === undefined ? Math.round((b.hurtW === undefined ? 36 : b.hurtW) * 1.2) : b.hurtWDown;
      const crouchW = b.hurtWCrouch === undefined ? (b.hurtW === undefined ? 36 : b.hurtW) : b.hurtWCrouch;
      const baseW = this.state === 'knockdown' || this.state === 'ko' ? downW : this.state === 'crouch' ? crouchW : b.hurtW === undefined ? 36 : b.hurtW;
      const w = baseW * ws;
      return { x: this.x - w / 2, y: this.y, w, h };
    }
    const w = (this.state === 'knockdown' || this.state === 'ko' ? 46 : this.state === 'crouch' ? 34 : 30) * ws;
    return { x: this.x - w / 2, y: this.y, w, h };
  }

  // Projectiles test against this box instead of the true hurtbox. A body
  // block may set `shotH` so shots tuned for the mannequin still connect;
  // without it the true hurtbox is used, so other packs are unchanged.
  shotHurtbox() {
    const hb = this.hurtbox();
    const b = this.char && this.char.body;
    if (!b || b.shotH === undefined) return hb;
    return { x: hb.x, y: hb.y, w: hb.w, h: Math.max(hb.h, b.shotH) };
  }

  // Pull: drag this fighter toward the attacker over a few frames. The path
  // stops short of the attacker's pushbox and never leaves the stage.
  startPull(attacker, amount, frames, game) {
    if (!attacker || !(amount > 0)) return;
    const f = Math.max(1, Math.round(frames || 1));
    const dir = attacker.x <= this.x ? -1 : 1; // travel direction toward the attacker
    const pwA = attacker.pushbox ? attacker.pushbox().w : 34;
    const pwD = this.pushbox ? this.pushbox().w : 34;
    const gap = Math.max(44, (pwA + pwD) / 2 + 2);
    const lo = WALL + pwD / 2 + 2;
    const hi = STAGE_W - WALL - pwD / 2 - 2;
    let target = this.x + dir * amount * (this.grounded ? 1 : 0.45);
    if (dir < 0) target = Math.max(target, attacker.x + gap);
    else target = Math.min(target, attacker.x - gap);
    target = Math.min(hi, Math.max(lo, target));
    this.pullTravel = { from: this.x, to: target, frames: f, t: 0, att: attacker };
    if (game && game.vfx && game.vfx.lassoPull) game.vfx.lassoPull(attacker, this, f);
  }

  tickPull() {
    const pt = this.pullTravel;
    if (!pt) return;
    pt.t++;
    const k = Math.min(1, pt.t / pt.frames);
    this.x = pt.from + (pt.to - pt.from) * k;
    // Never cross the attacker or leave the stage, even if the attacker moves.
    const pwD = this.pushbox ? this.pushbox().w : 34;
    if (pt.att) {
      const pwA = pt.att.pushbox ? pt.att.pushbox().w : 34;
      const gap = Math.max(44, (pwA + pwD) / 2 + 2);
      if (pt.att.x <= this.x) this.x = Math.max(this.x, pt.att.x + gap);
      else this.x = Math.min(this.x, pt.att.x - gap);
    }
    this.x = Math.min(STAGE_W - WALL - pwD / 2 - 2, Math.max(WALL + pwD / 2 + 2, this.x));
    if (pt.t >= pt.frames) this.pullTravel = null;
  }

  pushbox() {
    const b = this.char && this.char.body;
    if (b) {
      const pw = b.pushW === undefined ? (b.hurtW === undefined ? 36 : b.hurtW) : b.pushW;
      return { x: this.x - pw / 2, y: this.y, w: pw, h: b.hurtH === undefined ? 60 : b.hurtH };
    }
    return { x: this.x - 17, y: this.y, w: 34, h: 88 };
  }

  boxToWorld(b) {
    if (b && b.absolute) return { x: b.x, y: b.y, w: b.w, h: b.h };
    const left = this.facing > 0 ? this.x + b.x : this.x - b.x - b.w;
    return { x: left, y: this.y + b.y, w: b.w, h: b.h };
  }

  // A hitbox behind the fighter (a rear kick). It mirrors with the facing,
  // exactly like the front box does.
  backBoxWorld(b) {
    const left = this.facing > 0 ? this.x - b.x - b.w : this.x + b.x;
    return { x: left, y: this.y + b.y, w: b.w, h: b.h };
  }

  // Where blossom `i` floats around the fighter. Deterministic: it reads the
  // animation clock, never Math.random.
  bouquetPos(i) {
    const n = Math.max(1, this.blossoms.length || (this.bouquetDef && this.bouquetDef.slots) || 3);
    const ph = this.animClock * 0.045 + ((i % n) / n) * Math.PI * 2;
    return {
      x: this.x + Math.cos(ph) * 24 + this.facing * 4,
      y: this.y + 74 + Math.sin(ph * 1.3) * 6,
    };
  }

  // The world box for a proxy hit: a hitbox that spawns away from the fighter,
  // anchored to the ground, to a bouquet blossom or to a planted entity.
  proxyBox(h) {
    const o = h.origin || {};
    const b = h.box || { x: 0, y: 0, w: 20, h: 20 };
    if (o.type === 'bouquet') {
      // The hit always lands in front of her, at the blossom's height. The
      // orbit itself is visual only, so an air normal never whiffs because a
      // blossom happened to drift behind her back.
      const slot = o.slot === 'used' || o.slot === undefined ? this.blossomSlot : o.slot;
      const front = o.dx === undefined ? (b.x || 28) : o.dx;
      const cy = this.y + 74 + Math.sin(this.animClock * 0.09 + (slot || 0) * 2.1) * 4;
      const cx = this.x + this.facing * front;
      return { x: cx - b.w / 2, y: cy + (b.y || 0), w: b.w, h: b.h, absolute: true };
    }
    if (o.type === 'entity') {
      const list = (this.game && this.game.entities) || [];
      const e =
        list.find((v) => v.owner === this && !v.wave && (v.type === o.id || v.id === o.id)) ||
        list.find((v) => v.owner === this && !v.wave);
      if (e) {
        const cx = e.x + (o.dx === undefined ? 0 : this.facing * o.dx);
        return { x: cx - b.w / 2, y: e.y + (b.y || 0), w: b.w, h: b.h, absolute: true };
      }
    }
    // Ground anchor: a fixed distance ahead of the fighter, on the floor.
    const cx = this.x + this.facing * ((o.dx || 0) + (b.x || 0));
    return { x: cx - b.w / 2, y: (o.y !== undefined ? o.y : 0) + (b.y || 0), w: b.w, h: b.h, absolute: true };
  }

  activeHit() {
    if (this.state !== 'attack' || !this.move) return null;
    const mod = this.hitMods();
    for (const h of this.move.hits) {
      // A sequence hit waits for the previous hit to connect (hit or block).
      if (h.afterHit && !(this.hitDone && this.hitDone.has(h.id - 1))) continue;
      // A hit may require, or be barred by, a boolean move flag on the fighter
      // (for example `onlyIf: "wallRebound"`).
      if (h.onlyIf && !this[h.onlyIf]) continue;
      if (h.unless && this[h.unless]) continue;
      // A hit marked `afterRebound` is live only after a wall rebound.
      let hs = h.start;
      let he = h.end;
      if (h.afterRebound) {
        if (!this.wallRebound || !this.wallReboundAt) continue;
        hs = this.wallReboundAt;
        he = hs + (h.len || 24);
      }
      if (this.moveFrame >= hs && this.moveFrame < he && !this.hitIds.has(h.id)) {
        // A proxy hit is built in world space and passes straight to tryHit,
        // so connected, contactFrame, gatlings, cancels and meter all behave
        // exactly as they do for a normal body hit.
        let out = h;
        if (h.origin) out = { ...h, box: this.proxyBox(h) };
        // A charging move's live body hit takes the numbers of its level.
        const cch = this.move.charge;
        if (cch && this.chargeLevel > 0 && cch.levels && cch.levels[this.chargeLevel]) {
          const cl = cch.levels[this.chargeLevel];
          out = {
            ...out,
            dmg: cl.dmg !== undefined ? cl.dmg : out.dmg,
            hitstun: cl.hitstun !== undefined ? cl.hitstun : out.hitstun,
            blockstun: cl.blockstun !== undefined ? cl.blockstun : out.blockstun,
          };
        }
        // Resource tiers can widen normal reach and grow hitboxes.
        if ((mod.reach || mod.hitboxMul !== 1) && !h.origin && out.box) {
          const b = out.box;
          const bw = Math.max(1, Math.round(b.w * mod.hitboxMul + mod.reach));
          const bh = Math.max(1, Math.round(b.h * mod.hitboxMul));
          out = { ...out, box: { ...b, w: bw, h: bh, y: b.y - Math.round((bh - b.h) / 2) } };
        }
        return out;
      }
    }
    return null;
  }

  // Resource-tier hit modifiers, read from data. Normals get the reach bonus;
  // every hitbox accepts the size multiplier. Packs without tiers return the
  // identity and change nothing.
  hitMods() {
    const d = this.tierDef ? this.tierDef() : null;
    if (!d) return { reach: 0, hitboxMul: 1 };
    const id = this.move && this.move.id ? this.move.id : '';
    const base = id.includes('@') ? id.slice(0, id.indexOf('@')) : id;
    const normal = /^[25j][LMH]$/.test(base);
    return {
      reach: normal && Number.isFinite(d.reach) ? d.reach : 0,
      hitboxMul: Number.isFinite(d.hitboxMul) ? d.hitboxMul : 1,
    };
  }

  // The box that is live this frame, used or not. A fragile wall reads this:
  // the swing that touched the foe still breaks the wall beside it.
  swingHit() {
    if (this.state !== 'attack' || !this.move) return null;
    for (const h of this.move.hits) {
      if (h.afterHit && !(this.hitDone && this.hitDone.has(h.id - 1))) continue;
      if (h.afterRebound) {
        if (!this.wallRebound || !this.wallReboundAt) continue;
        if (this.moveFrame >= this.wallReboundAt && this.moveFrame < this.wallReboundAt + (h.len || 24)) return h;
        continue;
      }
      if (this.moveFrame >= h.start && this.moveFrame < h.end) return h;
    }
    return null;
  }

  // ------------------------------------------------------------------ pose / render

  updatePose(game) {
    const t = this.animClock;
    let pose;
    // A shot-timeline cinematic can stage a mannequin actor. Its pose comes
    // from the animation name and frame the shot sets, not from the sim state.
    if (this.cinematicMannequin && this.animOverride) {
      pose = cinematicDollPose(this.char, this.animOverride);
      pose.flash = this.flash;
      this.pose = pose;
      return;
    }
    switch (this.state) {
      case 'attack': {
        if (!this.move) {
          pose = Doll.idlePose(t);
          break;
        }
        const [phase, p] = Doll.attackStylePhase(this.move, this.moveFrame);
        pose = Doll.attackPose(this.move.style, phase, p);
        break;
      }
      case 'walk':
        pose = Doll.walkPose(t, this.vx >= 0 ? 1 : 1);
        break;
      case 'crouch':
        pose = Doll.crouchPose(t, 1);
        break;
      case 'jumpsquat':
        pose = Doll.crouchPose(t, 0.7);
        break;
      case 'air':
      case 'airdash':
        pose = Doll.airPose(t, this.vy);
        break;
      case 'dash':
      case 'dashback':
        pose = Doll.dashPose(this.state === 'dashback' ? -1 : 1);
        break;
      case 'hitstun':
        pose = Doll.hitPose(Math.min(1, this.stateFrame / 5));
        break;
      case 'blockstun':
        // A shield pack does not animate a guard. The shield is drawn instead.
        pose = this.char.shield ? Doll.idlePose(t) : Doll.blockPose(this.crouchHeld);
        break;
      case 'launched':
        pose = Doll.launchPose(this.stateFrame * 0.06);
        break;
      case 'knockdown':
        pose = Doll.knockdownPose();
        break;
      case 'ko':
        pose = Doll.koPose();
        break;
      case 'landing':
        pose = Doll.crouchPose(t, 0.45);
        break;
      case 'seated':
        pose = Doll.crouchPose(t, 0.9);
        break;
      case 'intro': {
        const p = Math.min(1, this.stateFrame / Math.max(1, this.introFrames));
        const phase = p < 0.35 ? 'startup' : p < 0.75 ? 'active' : 'recovery';
        const local = p < 0.35 ? p / 0.35 : p < 0.75 ? (p - 0.35) / 0.4 : (p - 0.75) / 0.25;
        pose = Doll.attackPose(this.introStyle, phase, local);
        break;
      }
      case 'win':
        pose = Doll.attackPose('win', 'active', Math.min(1, this.stateFrame / 40));
        break;
      default:
        pose = Doll.idlePose(t);
        break;
    }
    pose.flash = this.flash;
    this.pose = pose;
  }

  animName() {
    // After a live super is released, her idle keeps the throwing pose for a
    // short beat without taking control away.
    if (this.liveSuperPose > 0 && (this.state === 'idle' || this.state === 'walk')) return 'sp3release';
    if (this.state === 'dizzy') return 'dizzy';
    if (this.state === 'hiccup') return 'hiccup';
    if (this.state === 'charge') return 'charge';
    switch (this.state) {
      case 'attack':
        return this.move ? this.move.id : 'idle';
      case 'cinematic':
        return 'idle';
      case 'walk':
        // Hold back and the walk cycle runs backwards.
        return this.vx * this.facing < -0.2 ? 'walkback' : 'walk';
      case 'crouch':
      case 'jumpsquat':
        return 'crouch';
      case 'air':
      case 'airdash':
        return this.vy > 0 ? 'jump' : 'fall';
      case 'dash':
      case 'dashback':
        return 'dash';
      case 'hitstun':
        return 'hit';
      case 'blockstun':
        return this.crouchHeld ? 'crouchblock' : 'block';
      case 'launched':
        return 'launch';
      case 'knockdown':
        return 'knockdown';
      case 'ko':
        return 'ko';
      case 'intro':
        return 'intro';
      case 'win':
        return 'win';
      case 'seated':
        return 'sit';
      default:
        return 'idle';
    }
  }

  assetFrame() {
    const spr = this.char.sprites;
    if (!spr) return null;
    const list = this.animOverride
      ? spr.anims[this.animOverride.name] || spr.anims.idle
      : spr.anims[this.animName()] || spr.anims.idle;
    if (!list || !list.length) return null;
    let idx = 0;
    if (this.animOverride) {
      idx = Math.min(list.length - 1, this.animOverride.frame);
    } else if (this.state === 'attack' && this.move) {
      // Frame data drives the attack art, so the swing lands on the active box.
      if (this.move.anim && spr.anims[this.move.anim]) {
        const list2 = spr.anims[this.move.anim];
        const idx2 = Math.min(list2.length - 1, Math.floor((this.moveFrame / Math.max(1, this.move.total)) * list2.length));
        return { frame: list2[idx2], spr };
      }
      const p = this.moveFrame / Math.max(1, this.move.total);
      idx = Math.min(list.length - 1, Math.floor(p * list.length));
    } else if (list.once) {
      const fps = list[0].fps || 12;
      idx = Math.min(list.length - 1, Math.floor((this.stateFrame / 60) * fps));
    } else {
      const fps = list[0].fps || 10;
      idx = Math.floor((this.animClock / 60) * fps) % list.length;
    }
    return { frame: list[idx], spr };
  }

  // Procedural props from pack data: the parasol (open while gliding or
  // seated, folded on her back otherwise), the picnic blanket and tea set,
  // and the orbiting bouquet blossoms. Visual only: none of it has a hitbox.
  drawProps(g) {
    const px = Math.round(this.drawX === undefined ? this.x : this.drawX);
    const py = Math.round(GROUND_LINE - (this.drawY === undefined ? this.y : this.drawY));
    const dir = this.facing;
    const t = this.animClock;
    const garden = (this.char.vfxProfile && this.char.vfxProfile.garden) || {};
    const gl = this.char.glide;
    // ---- magazine readout on the gun hand: one dot per loaded round.
    // The opponent can read her ammo without looking at the HUD.
    if (this.ammo && this.ammoDef) {
      const def = this.ammoDef;
      const max = def.max;
      const hx = px + dir * (def.handX === undefined ? 26 : def.handX);
      const hy = py - (def.handY === undefined ? 58 : def.handY);
      const loaded = this.ammo.count;
      const lun = this.ammo.lunatic;
      g.save();
      for (let i = 0; i < max; i++) {
        const lx = hx - dir * (i * 4);
        const on = i < loaded;
        const isLun = on && i >= loaded - lun;
        g.globalAlpha = on ? 0.95 : 0.3;
        g.fillStyle = on ? (isLun ? '#ff2b45' : (def.pipColor || '#ffd6e7')) : '#3a2a36';
        if (on) {
          g.shadowColor = isLun ? '#ff2b45' : (def.pipColor || '#ffd6e7');
          g.shadowBlur = 4;
        }
        g.fillRect(Math.round(lx), Math.round(hy - 1), 2, 2);
      }
      g.shadowBlur = 0;
      g.restore();
    }
    // ---- disorient rings above the head.
    if (this.mirrorTimer > 0) {
      const dc = (this.mirrorDef && this.mirrorDef.color) || '#ff4a5e';
      const hx = px;
      const hy = py - (this.hurtHeight || 88) - 18;
      g.save();
      for (let i = 0; i < 3; i++) {
        const k = ((t * 0.05 + i / 3) % 1);
        g.globalAlpha = 0.75 * (1 - k);
        g.strokeStyle = i === 1 ? '#ffffff' : dc;
        g.lineWidth = 2;
        g.beginPath();
        g.ellipse(hx, hy, 10 + k * 22, 4 + k * 8, 0, 0, TAU);
        g.stroke();
      }
      g.globalAlpha = 0.9;
      g.fillStyle = dc;
      g.beginPath();
      g.arc(hx, hy, 5, 0, TAU);
      g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(hx, hy, 2, 0, TAU);
      g.fill();
      g.restore();
    }
    // ---- picnic blanket, teacup, fireflies and a music note
    if (this.state === 'seated') {
      const pc = garden.picnic || {};
      const cols = pc.blanket || ['#ffd6e7', '#fff5fa', '#9dffbf'];
      g.save();
      g.fillStyle = cols[0];
      g.beginPath();
      g.ellipse(px, py, 46, 12, 0, 0, TAU);
      g.fill();
      g.save();
      g.beginPath();
      g.ellipse(px, py, 46, 12, 0, 0, TAU);
      g.clip();
      g.fillStyle = cols[1];
      for (let i = -4; i <= 4; i++) {
        for (let j = -1; j <= 1; j++) {
          if ((i + j) % 2 === 0) g.fillRect(px + i * 11 - 5, py + j * 8 - 4, 10, 8);
        }
      }
      g.restore();
      const tx = px + dir * 20;
      const ty = py - 20;
      g.fillStyle = '#fff5fa';
      g.fillRect(tx - 5, ty - 5, 10, 8);
      g.fillStyle = pc.tea || '#c98a5a';
      g.fillRect(tx - 4, ty - 4, 8, 2);
      g.strokeStyle = '#ffd6e7';
      g.lineWidth = 1;
      g.beginPath();
      g.arc(tx + 6, ty - 1, 3, -1, 1);
      g.stroke();
      for (let i = 0; i < 2; i++) {
        g.globalAlpha = 0.5 + 0.3 * Math.sin(t * 0.12 + i);
        g.fillStyle = '#ffffff';
        const sx = tx - 2 + i * 4 + Math.sin(t * 0.1 + i) * 1.5;
        g.fillRect(Math.round(sx), ty - 12 - ((t + i * 7) % 10), 1, 3);
      }
      g.globalAlpha = 1;
      for (let i = 0; i < 3; i++) {
        const a = t * 0.05 + i * 2.1;
        g.globalAlpha = 0.6 + 0.3 * Math.sin(t * 0.2 + i);
        g.fillStyle = '#f6ff9a';
        g.fillRect(Math.round(px + Math.cos(a) * (26 + i * 6)), Math.round(py - 30 + Math.sin(a * 1.7) * 12), 2, 2);
      }
      const note = Math.floor((t / 40) % 3);
      g.globalAlpha = 0.7;
      g.fillStyle = pc.note || '#ffd6e7';
      g.fillRect(Math.round(px + dir * (26 + note * 4)), Math.round(py - 46 - note * 5), 2, 6);
      g.fillRect(Math.round(px + dir * (26 + note * 4)), Math.round(py - 46 - note * 5), 5, 2);
      g.restore();
    }
    // ---- parasol: pastel pink with a tiny crimson lining
    if (gl && gl.parasol) {
      const pcols = garden.parasol || ['#ffd6e7', '#fff5fa', '#c4122a'];
      const open = this.gliding || this.state === 'seated';
      const cx = px + dir * (this.state === 'seated' ? 10 : 0);
      g.save();
      if (open) {
        const cy = this.state === 'seated' ? py - 78 : py - 86;
        const rw = 30;
        const rh = 16;
        g.fillStyle = pcols[2] || '#c4122a';
        g.beginPath();
        g.ellipse(cx, cy + 2, rw, rh, 0, 0, Math.PI);
        g.fill();
        g.fillStyle = pcols[0] || '#ffd6e7';
        g.beginPath();
        g.moveTo(cx - rw, cy);
        g.quadraticCurveTo(cx, cy - rh * 1.9, cx + rw, cy);
        g.closePath();
        g.fill();
        g.fillStyle = pcols[1] || '#fff5fa';
        for (let i = -2; i <= 2; i++) {
          g.beginPath();
          g.moveTo(cx, cy - rh * 1.75);
          g.quadraticCurveTo(cx + i * 9, cy - rh * 0.7, cx + i * 12, cy);
          g.lineTo(cx + i * 12 + 4, cy);
          g.quadraticCurveTo(cx + i * 7 + 3, cy - rh * 0.7, cx, cy - rh * 1.35);
          g.closePath();
          g.fill();
        }
        g.strokeStyle = '#c98a5a';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(cx, py - 46);
        g.stroke();
        // The glide ring: remaining glide frames, drawn on the canopy.
        if (gl.ring && gl.frames) {
          const k = clamp(this.glideLeft / gl.frames, 0, 1);
          g.strokeStyle = 'rgba(0,0,0,0.35)';
          g.lineWidth = 2;
          g.beginPath();
          g.arc(cx, cy - 2, rw * 0.82, Math.PI, Math.PI * 2);
          g.stroke();
          g.strokeStyle = k > 0.25 ? '#9dffbf' : '#ff8a6a';
          g.beginPath();
          g.arc(cx, cy - 2, rw * 0.82, Math.PI, Math.PI + Math.PI * k);
          g.stroke();
        }
      } else {
        g.strokeStyle = pcols[0] || '#ffd6e7';
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(px - dir * 10, py - 64);
        g.lineTo(px - dir * 16, py - 22);
        g.stroke();
        g.fillStyle = pcols[2] || '#c4122a';
        g.fillRect(Math.round(px - dir * 11) - 1, py - 68, 3, 4);
      }
      g.restore();
    }
    // ---- bouquet blossoms orbiting her
    if (this.blossoms.length) {
      const bcols = garden.bouquet || ['#ffd6e7', '#fff5fa', '#9dffbf', '#c4122a'];
      const regrow = (this.bouquetDef && this.bouquetDef.regrow) || 40;
      for (let i = 0; i < this.blossoms.length; i++) {
        const p = this.bouquetPos(i);
        const bx = Math.round(p.x);
        const by = Math.round(GROUND_LINE - p.y);
        const timer = this.blossoms[i];
        g.save();
        g.translate(bx, by);
        if (timer <= 0) {
          g.globalAlpha = 0.35;
          g.fillStyle = bcols[1] || '#fff5fa';
          g.beginPath();
          g.arc(-dir * 5, 2, 2.4, 0, TAU);
          g.fill();
          g.globalAlpha = 1;
          g.fillStyle = bcols[i % bcols.length];
          for (let n = 0; n < 5; n++) {
            const a = (n / 5) * TAU + t * 0.03 + i;
            g.beginPath();
            g.ellipse(Math.cos(a) * 3.4, Math.sin(a) * 3.4, 2.6, 1.7, a, 0, TAU);
            g.fill();
          }
          g.fillStyle = bcols[3] || '#c4122a';
          g.beginPath();
          g.arc(0, 0, 1.5, 0, TAU);
          g.fill();
        } else {
          const k = 1 - timer / regrow;
          g.globalAlpha = 0.3 + 0.3 * k;
          g.fillStyle = bcols[2] || '#9dffbf';
          g.beginPath();
          g.ellipse(0, 0, 2.6, 1.5, 0.4, 0, TAU);
          g.fill();
          g.globalAlpha = 0.7;
          g.strokeStyle = bcols[1] || '#fff5fa';
          g.lineWidth = 1;
          g.beginPath();
          g.arc(0, 0, 5, -Math.PI / 2, -Math.PI / 2 + TAU * k);
          g.stroke();
          if (timer === 1) {
            g.globalAlpha = 1;
            g.fillStyle = '#ffffff';
            g.fillRect(-1, -1, 2, 2);
          }
        }
        g.restore();
      }
    }
  }

  fieldJumpMul() {
    return this.game ? fieldJumpMul(this, this.game) : 1;
  }

  render(g) {
    this.drawBody(g);
    // Companion trail and book sit in front of her body; spell overlays are
    // drawn only for packs that use barrier / field data.
    if (this.companion) {
      drawCompanionTrail(g, this, this.game);
      drawCompanion(g, this, this.game);
    }
    drawSpellOverlay(g, this, this.game);
    this.drawFrost(g);
    // A pack's VFX layer may draw behind/over the sprite (phoenix wings).
    if (this.game && this.game.vfx && this.game.vfx.fighterRender) this.game.vfx.fighterRender(g, this);
    this.drawCartoonStatus(g);
  }

  // Per-pack squash and stretch, anchored at the feet. Scale is quantised in
  // small steps and drawn with nearest-neighbour so pixel edges stay crisp.
  // Packs without vfxProfile.deform get no transform at all.
  deformState() {
    const prof = this.char.vfxProfile;
    const d = prof && prof.deform;
    if (!d) return null;
    let sx = 1, sy = 1, rot = 0;
    const js = d.jumpStretch || 0;
    const fs = d.fallStretch || 0;
    if ((this.state === 'air' || (this.state === 'attack' && !this.grounded)) && this.vy > 0.6) {
      const k = clamp(this.vy / 13, 0, 1);
      sy += js * k;
      sx -= js * 0.6 * k;
    } else if (!this.grounded && this.vy < -1 && (this.state === 'air' || this.state === 'attack')) {
      sy += fs;
      sx -= fs * 0.5;
    }
    if (this.squashTimer > 0) {
      const k = this.squashTimer / (d.landFrames || 10);
      sy -= (d.landSquash || 0.12) * k;
      sx += (d.landSquash || 0.12) * 0.8 * k;
    }
    if (this.stompSquash > 0) {
      const k = this.stompSquash / 12;
      sy -= (d.stompSquash || 0.2) * k;
      sx += (d.stompSquash || 0.2) * 0.9 * k;
    }
    // DRUNK (tier 2 and up): a constant lean plus a slow wobble.
    const ti = this.tiers() ? this.tierIndex() : 0;
    if (ti >= 2 && this.state !== 'charge' && this.state !== 'dizzy' && this.state !== 'ko') {
      const wob = Math.sin(this.animClock * 0.11);
      rot = (d.drunkLean || 0.05) + wob * (d.drunkWobble || 0.045);
      sx *= 1 + wob * (d.wobble || 0.025);
      sy *= 1 - wob * (d.wobble || 0.025);
    }
    if (this.stopSquash > 0) {
      const k = this.stopSquash;
      sy -= (d.stopOvershoot || 0.08) * k;
      sx += (d.stopOvershoot || 0.08) * k;
    }
    if (this.state === 'hiccup') {
      sy += 0.06;
      sx -= 0.04;
    }
    // Quantise into small steps; the draw snaps to whole pixels.
    const step = d.step || 0.02;
    sx = 1 + Math.round(clamp((sx - 1) / step, -12, 14)) * step;
    sy = 1 + Math.round(clamp((sy - 1) / step, -12, 16)) * step;
    rot = Math.round(clamp(rot, -0.14, 0.14) / 0.01) * 0.01;
    return { sx, sy, rot };
  }

  // Procedural status icons above the head: spinning stars for dizzy or
  // blackout, a hiccup bubble, and (for packs that ask) sweat drops when the
  // foe is nearly KO'd. Visual only.
  drawCartoonStatus(g) {
    const px = Math.round(this.drawX === undefined ? this.x : this.drawX);
    const py = Math.round(GROUND_LINE - (this.drawY === undefined ? this.y : this.drawY));
    const prof = this.char.vfxProfile || {};
    const t = this.animClock;
    const headY = py - 104;
    if (this.state === 'dizzy' || this.blackoutTimer > 0) {
      const col = prof.dizzyColor || '#ffd25e';
      for (let i = 0; i < 5; i++) {
        const a = t * 0.13 + (i / 5) * Math.PI * 2;
        const sx2 = px + Math.cos(a) * 24;
        const sy2 = headY - 6 + Math.sin(a) * 7;
        const big = Math.sin(a) > 0 ? 1 : 0.72;
        g.save();
        g.translate(Math.round(sx2), Math.round(sy2));
        g.rotate(t * 0.06 + i);
        g.globalAlpha = 0.65 + 0.35 * big;
        g.fillStyle = '#2a1418';
        for (const pass of [0, 1]) {
          g.fillStyle = pass === 0 ? '#2a1418' : col;
          g.beginPath();
          for (let k = 0; k < 10; k++) {
            const rr = (k % 2 ? 2.6 : 6) * big + (pass === 0 ? 1.2 : 0);
            const aa = -Math.PI / 2 + (k * Math.PI) / 5;
            const qx = Math.cos(aa) * rr;
            const qy = Math.sin(aa) * rr;
            if (k === 0) g.moveTo(qx, qy);
            else g.lineTo(qx, qy);
          }
          g.closePath();
          g.fill();
        }
        g.restore();
      }
    }
    if (this.state === 'hiccup') {
      const bx = px + this.facing * 22;
      const by = headY + 4 - Math.min(8, this.stateFrame * 0.5);
      g.save();
      g.globalAlpha = 0.92;
      g.fillStyle = '#fff6dc';
      g.strokeStyle = '#3a2a24';
      g.lineWidth = 1.4;
      g.beginPath();
      g.arc(bx, by, 8, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.beginPath();
      g.arc(bx + this.facing * 10, by - 5, 3, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.restore();
    }
    const st = prof.statusIcons && prof.statusIcons.sweat;
    if (st && this.game && this.game.opponentOf) {
      const foe = this.game.opponentOf(this);
      if (foe && foe.maxHealth && foe.health / foe.maxHealth <= (st.belowFoeHp || 0.25) && foe.state !== 'ko') {
        const col = st.color || '#bfe8ff';
        for (let i = 0; i < 2; i++) {
          const ph = ((t * 0.5 + i * 22) % 44) / 44;
          const dx = px - this.facing * (16 + i * 12) + Math.sin(t * 0.1 + i) * 2;
          const dy = headY + 8 + ph * 20;
          g.save();
          g.globalAlpha = 0.85 * (1 - ph * 0.5);
          g.fillStyle = col;
          g.beginPath();
          g.moveTo(Math.round(dx), Math.round(dy - 6));
          g.quadraticCurveTo(Math.round(dx) + 4, Math.round(dy + 1), Math.round(dx), Math.round(dy + 3));
          g.quadraticCurveTo(Math.round(dx) - 4, Math.round(dy + 1), Math.round(dx), Math.round(dy - 6));
          g.fill();
          g.fillStyle = '#ffffff';
          g.fillRect(Math.round(dx) - 1, Math.round(dy), 1, 2);
          g.restore();
        }
      }
    }
  }

  drawBody(g) {
    // Whole world pixels, or the art jitters between two pixels.
    const px = Math.round(this.drawX === undefined ? this.x : this.drawX);
    const py = Math.round(GROUND_LINE - (this.drawY === undefined ? this.y : this.drawY));
    const spr = this.cinematicMannequin ? null : this.char.sprites;
    const lighting = this.game && this.game.lighting;
    // Stages can ask for a dark edge behind the sprite to keep it readable.
    const stage = this.game && this.game.stage;
    const outline = stage && stage.lighting && stage.lighting.characterOutline;
    const stanceDef = this.stanceDef();
    // A stance may turn its edge glow off with `edgeGlow: false`.
    const stanceGlow = stanceDef && stanceDef.tint && stanceDef.edgeGlow !== false && this.catchGlow <= 0 ? stanceDef.tint : null;
    // Data-driven props: parasol, picnic set and bouquet. No hitbox, no state.
    this.drawProps(g);
    if (spr) {
      const f = this.assetFrame();
      if (f) {
        const sc = (spr.scale || 1) * ((this.char.body && this.char.body.renderScale) || 1);
        // A GIF pack works out its own pivot per animation, because every file
        // is cropped differently.
        const piv = f.frame.pivot || spr.pivot;
        const sheet = artFor(spr, f.frame.img, this.palette);
        const art = {
          img: sheet,
          sx: f.frame.sx,
          sy: f.frame.sy,
          sw: f.frame.sw,
          sh: f.frame.sh,
          px,
          py,
          facing: spr.flip ? this.facing : 1,
          scale: sc,
          pivotX: piv[0],
          pivotY: piv[1],
          smooth: true,
        };
        if (stanceGlow) {
          try {
            characterOutline(g, art, { color: stanceGlow, alpha: 0.4, radius: 2 });
          } catch (err) {
            // A missing glow must never stop the fighter from drawing.
          }
        }
        // Pack-level cartoon outline (thick on High and Ultra, thin fallback on
        // Low or Off). Packs without vfxProfile.outline draw nothing extra.
        const packOutline = this.char.vfxProfile && this.char.vfxProfile.outline;
        if (packOutline && typeof packOutline === 'object') {
          const lowQ = !lighting || lighting.failed || lighting.level === 'low' || lighting.level === 'off';
          try {
            characterOutline(g, art, {
              color: packOutline.color || '#2a1420',
              alpha: lowQ ? 0.58 : (packOutline.alpha === undefined ? 0.9 : packOutline.alpha),
              radius: lowQ ? 1 : (packOutline.radius || 2.4),
            });
          } catch (err) {
            // A missing outline must never stop the fighter from drawing.
          }
        }
        if (outline) {
          try {
            characterOutline(g, art, outline);
          } catch (err) {
            // A missing outline must never stop the fighter from drawing.
          }
        }
        if (this.catchGlow > 0) {
          try {
            characterOutline(g, art, { color: this.catchColor, alpha: 0.95, radius: 2 });
          } catch (err) {
            // A missing catch outline must never stop the fighter from drawing.
          }
        }
        const df = this.deformState();
        const dOn = df && (df.sx !== 1 || df.sy !== 1 || df.rot !== 0);
        g.save();
        g.translate(px, py);
        if (dOn) {
          if (df.rot) g.rotate(df.rot * this.facing);
          g.scale(spr.flip ? this.facing * df.sx : df.sx, df.sy);
        } else if (spr.flip) {
          g.scale(this.facing, 1);
        }
        g.imageSmoothingEnabled = !dOn;
        g.drawImage(
          sheet,
          f.frame.sx,
          f.frame.sy,
          f.frame.sw,
          f.frame.sh,
          -piv[0] * sc,
          -piv[1] * sc,
          f.frame.sw * sc,
          f.frame.sh * sc
        );
        g.restore();
        // Rim light, ambient tint and hit flash, masked from the sprite alpha.
        // The sprite itself is untouched.
        if (lighting && lighting.on) {
          try {
            lighting.character(g, this, art);
          } catch (err) {
            lighting.failed = true;
            lighting.on = false;
          }
        }
        this.drawShield(g);
        return;
      }
    }
    const { canvas, pivotX, pivotY } = Doll.renderDollSprite(this);
    const art = {
      img: canvas,
      sx: 0,
      sy: 0,
      sw: canvas.width,
      sh: canvas.height,
      px,
      py,
      facing: 1,
      scale: 1,
      pivotX,
      pivotY,
      smooth: false,
    };
    if (outline) {
      try {
        characterOutline(g, art, outline);
      } catch (err) {
        // A missing outline must never stop the fighter from drawing.
      }
    }
    g.drawImage(canvas, px - pivotX, py - pivotY);
    if (lighting && lighting.on) {
      try {
        lighting.character(g, this, art);
      } catch (err) {
        lighting.failed = true;
        lighting.on = false;
      }
    }
    this.drawShield(g);
  }

  // A pack with a shield draws its guard: no mannequin guard pose, just light.
  drawShield(g) {
    const sh = this.char.shield;
    if (!sh || this.state !== 'blockstun') return;
    const x = Math.round(this.drawX === undefined ? this.x : this.drawX) + this.facing * 22;
    const y = GROUND_LINE - Math.round(this.drawY === undefined ? this.y : this.drawY) - 52;
    const r = 30 * (1 + Math.sin(this.stateFrame * 0.3) * 0.05);
    const c = sh.color || '#b07dff';
    g.save();
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 3;
      const hx = x + Math.cos(a) * r;
      const hy = y + Math.sin(a) * r * 1.12;
      if (i === 0) g.moveTo(hx, hy);
      else g.lineTo(hx, hy);
    }
    g.closePath();
    g.fillStyle = 'rgba(255,255,255,0.10)';
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = c;
    g.globalAlpha = 0.9;
    g.stroke();
    g.globalAlpha = 0.35;
    g.lineWidth = 1;
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 3;
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * r * 0.82, y + Math.sin(a) * r * 0.92);
    }
    g.stroke();
    g.restore();
  }

  // Frost: a faint icy edge while stacks sit on the foe, and a solid ice block
  // while frozen. Both print from the pack's status data.
  drawFrost(g) {
    const book = this.statusBook;
    const def = book && book.defs && book.defs[0];
    const n = def ? book.stacks[def.id] || 0 : 0;
    const frozen = this.state === 'frozen' || this.frozenKO;
    if (!n && !frozen) return;
    const px = Math.round(this.drawX === undefined ? this.x : this.drawX);
    const py = GROUND_LINE - Math.round(this.drawY === undefined ? this.y : this.drawY);
    // A freeze KO needs no status stack, so fall back to the pack glow.
    const c = this.freezeTint || (def && def.color) || (this.char.theme && this.char.theme.glow) || '#bfefff';
    g.save();
    if (!frozen) {
      g.globalAlpha = 0.14 + n * 0.1;
      g.fillStyle = c;
      g.fillRect(px - 22, py - 92, 4, 92);
      g.fillRect(px + 18, py - 92, 4, 92);
      g.globalAlpha = 0.9;
      g.fillStyle = '#ffffff';
      for (let i = 0; i < n; i++) g.fillRect(px - 14 + i * 10, py - 104, 6, 3);
      g.restore();
      return;
    }
    // A real block of ice: faceted slabs, a bright rim, trapped bubbles and
    // cracks that creep while she is held.
    const w = 68;
    const h = 112;
    const x = Math.round(px - w / 2);
    const y = Math.round(py - h);
    const f = this.stateFrame || 0;
    g.save();
    // Cold body, lighter toward the top.
    g.globalAlpha = 0.32;
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
    g.globalAlpha = 0.16;
    g.fillStyle = '#ffffff';
    g.fillRect(x + 2, y + 2, w - 4, Math.round(h * 0.42));
    // Two big facets catch the light in different directions.
    g.globalAlpha = 0.2;
    g.fillStyle = '#f2fdff';
    g.beginPath();
    g.moveTo(x + 5, y + 3);
    g.lineTo(x + Math.round(w * 0.52), y + 3);
    g.lineTo(x + Math.round(w * 0.3), y + h - 6);
    g.lineTo(x + 5, y + Math.round(h * 0.62));
    g.closePath();
    g.fill();
    g.globalAlpha = 0.24;
    g.fillStyle = '#79c6e6';
    g.beginPath();
    g.moveTo(x + w - 5, y + 6);
    g.lineTo(x + w - 5, y + Math.round(h * 0.7));
    g.lineTo(x + Math.round(w * 0.66), y + h - 4);
    g.lineTo(x + Math.round(w * 0.6), y + 8);
    g.closePath();
    g.fill();
    // A specular streak down the front.
    g.globalAlpha = 0.55;
    g.fillStyle = '#ffffff';
    g.fillRect(x + 8, y + 8, 3, Math.round(h * 0.5));
    g.fillRect(x + 13, y + 6, 2, Math.round(h * 0.3));
    // Bubbles and grit, frozen in place.
    g.globalAlpha = 0.5;
    for (let i = 0; i < 9; i++) {
      const bx = x + 6 + ((i * 37) % (w - 12));
      const by = y + 10 + ((i * 53) % (h - 22));
      g.fillRect(bx, by, i % 3 === 0 ? 2 : 1, 1);
    }
    // Rim: white outside, a cold line inside.
    g.globalAlpha = 0.95;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 2;
    g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    g.globalAlpha = 0.45;
    g.strokeStyle = c;
    g.lineWidth = 1;
    g.strokeRect(x + 3.5, y + 3.5, w - 7, h - 7);
    // Cracks creep wider the longer she is held.
    g.globalAlpha = 0.75;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x + 12, y + 10);
    g.lineTo(x + 26, y + 38);
    g.lineTo(x + 18, y + 60);
    g.lineTo(x + 30, y + h - 10);
    g.moveTo(x + 26, y + 38);
    g.lineTo(x + 44, y + 30);
    g.moveTo(x + w - 12, y + 12);
    g.lineTo(x + w - 30, y + 44);
    g.lineTo(x + w - 36, y + 70);
    if (f > 10) {
      g.moveTo(x + w - 30, y + 44);
      g.lineTo(x + w - 14, y + 58);
    }
    if (f > 24) {
      g.moveTo(x + 18, y + 60);
      g.lineTo(x + 6, y + 74);
    }
    g.stroke();
    // The frozen puddle at her feet.
    g.globalAlpha = 0.4;
    g.fillStyle = c;
    g.fillRect(x - 8, py - 4, w + 16, 4);
    g.globalAlpha = 0.7;
    g.fillStyle = '#ffffff';
    g.fillRect(x - 6, py - 4, w + 12, 1);
    g.restore();
  }

  // Snapshot for afterimages.
  snapshot() {
    if (this.char.sprites) return this.spriteSnapshot();
    const { canvas, pivotX, pivotY } = Doll.renderDollSprite(this);
    return { canvas, pivotX, pivotY, back: false };
  }

  // A GIF pack has one picture per frame. Cut that frame into its own canvas
  // once, so a ghost costs a single draw from then on.
  spriteSnapshot() {
    const f = this.assetFrame();
    if (!f) return null;
    const fr = f.frame;
    const spr = f.spr;
    if (!fr || !fr.img) return null;
    const sc = (spr.scale || 1) * ((this.char.body && this.char.body.renderScale) || 1);
    const piv = fr.pivot || spr.pivot || [0, 0];
    let cache = SPRITE_SNAPS.get(fr);
    if (!cache) {
      cache = new Map();
      SPRITE_SNAPS.set(fr, cache);
    }
    const key = this.palette | 0;
    let snap = cache.get(key);
    if (!snap) {
      const w = Math.max(1, Math.round(fr.sw * sc));
      const h = Math.max(1, Math.round(fr.sh * sc));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const c = canvas.getContext('2d');
      if (!c) return null;
      c.imageSmoothingEnabled = true;
      c.drawImage(artFor(spr, fr.img, key), fr.sx, fr.sy, fr.sw, fr.sh, 0, 0, w, h);
      snap = { canvas, pivotX: piv[0] * sc, pivotY: piv[1] * sc };
      cache.set(key, snap);
    }
    return { canvas: snap.canvas, pivotX: snap.pivotX, pivotY: snap.pivotY, back: !!spr.flip && this.facing < 0 };
  }
}

// Pose for a mannequin actor in a shot-timeline cinematic. Attack names use
// the pack move's own style and loop, so one anim name keeps the body moving.
// Generic acting names that map straight to a mannequin swing style. A pack
// move with its own style wins; these let a cinematic ask for a gesture on a
// pack whose moves carry no style name.
const CINE_STYLES = {
  punch: { style: 'punch', startup: 8, active: 4, recovery: 10 },
  kick: { style: 'kick', startup: 9, active: 5, recovery: 10 },
  low: { style: 'low', startup: 8, active: 4, recovery: 10 },
  cast: { style: 'cast', startup: 10, active: 6, recovery: 12 },
  dp: { style: 'dp', startup: 8, active: 5, recovery: 13 },
  rush: { style: 'rush', startup: 8, active: 5, recovery: 13 },
  super1: { style: 'super1', startup: 12, active: 6, recovery: 14 },
  super2: { style: 'super2', startup: 12, active: 6, recovery: 14 },
  super3: { style: 'super3', startup: 14, active: 6, recovery: 16 },
  burst: { style: 'burst', startup: 8, active: 5, recovery: 12 },
};

function cinematicDollPose(char, ov) {
  const name = ov && ov.name;
  const frame = ov && ov.frame ? ov.frame : 0;
  const moves = (char && char.moves) || {};
  if (name === 'knockdown') return Doll.knockdownPose();
  if (name === 'launch') return Doll.launchPose(frame * 0.06);
  if (name === 'hit') return Doll.hitPose(Math.min(1, 0.35 + frame * 0.12));
  if (name === 'walk') return Doll.walkPose(frame * 1.2, 1);
  if (name === 'block') return Doll.blockPose(false);
  if (name === 'bow') return Doll.bowPose();
  if (name === 'win') return Doll.attackPose('win', 'active', Math.min(1, (frame % 40) / 40));
  if (!name || name === 'idle') return Doll.idlePose(frame);
  const m = moves[name];
  if (m && m.style && m.style !== 'none') {
    const total = m.total || (m.startup || 0) + (m.active || 0) + (m.recovery || 0) || 1;
    const local = frame % total;
    const [phase, p] = Doll.attackStylePhase(m, local);
    return Doll.attackPose(m.style, phase, p);
  }
  const st = CINE_STYLES[name];
  if (st) {
    const total = st.startup + st.active + st.recovery;
    const local = frame % total;
    const [phase, p] = Doll.attackStylePhase(st, local);
    return Doll.attackPose(st.style, phase, p);
  }
  return Doll.idlePose(frame);
}

// The direction held when a button was pressed (falls back to what is held).
function dirHeld(input, name) {
  if (input.dir) return input.dir(name);
  return input.held || {};
}

function readButton(input) {
  if (input.peek('H')) {
    input.pressed('H');
    return 'H';
  }
  if (input.peek('M')) {
    input.pressed('M');
    return 'M';
  }
  if (input.peek('L')) {
    input.pressed('L');
    return 'L';
  }
  return '';
}

function peekButton(input) {
  if (input.peek('H')) return 'H';
  if (input.peek('M')) return 'M';
  if (input.peek('L')) return 'L';
  return '';
}
