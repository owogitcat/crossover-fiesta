// The fighter: state machine, movement, cancels and rendering.
// One character only for now, but every number comes from its move table.

import { GROUND_LINE, GRAVITY, WALL, STAGE_W, HEALTH_MAX, MAX_METER, TUNE, hitStopFrames } from './config.js';
import { canGatling, AUTO_CHAIN } from './moves.js';
import { bookFor, tickStatuses, thaw } from './status.js';
import { clamp, lerp } from './util.js';
import { sfx } from './audio.js';
import { trace } from './debug.js';
import * as Doll from './doll.js';
import { doDollAction } from './familiar.js';

// One picture per sprite frame and palette, kept so an afterimage can be made
// without drawing the art again on every hit.
const SPRITE_SNAPS = new WeakMap();

const NEUTRAL = new Set(['idle', 'walk', 'crouch', 'air']);
const CANCELABLE = new Set(['idle', 'walk', 'crouch', 'air', 'dash', 'dashback', 'airdash', 'landing']);

export class Fighter {
  constructor(opts) {
    this.char = opts.char;
    // Per-pack movement. A pack may be faster or slower than the base fighter.
    this.stats = { walk: 1, dash: 1, jump: 1, airDash: 1, ...(this.char.stats || {}) };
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
    // A pack with a blood gauge (THIRST) enters with some in the tank.
    const blood = this.char.blood || null;
    this.bloodMax = blood ? blood.max || 100 : 0;
    this.blood = blood ? (blood.start !== undefined ? blood.start : this.bloodMax) : 0;
    this.bloodSpent = true;
    this.state = 'idle';
    this.stateFrame = 0;
    this.move = null;
    this.moveFrame = 0;
    this.hitIds = new Set();
    // Hits a move may take without flinching. A pack sets it per move.
    this.armorLeft = 0;
    this.projectileSpawned = false;
    this.hitstop = 0;
    this.stun = 0;
    this.invulnTimer = 0;
    this.flash = 0;
    this.animClock = 0;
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
    // A glide lets the fighter slow the fall for a set number of frames.
    this.gliding = false;
    this.glideLeft = (this.char.glide && this.char.glide.frames) || 0;
    this.headJumpCd = 0;
    // Familiars (dolls) belong to the pack. A pack without them keeps an empty
    // list, so every other fighter pays nothing for the feature.
    this.familiars = [];
    this.dollCooldown = 0;
    this.dollDone = false;
    // Loaded familiar art, shared by every doll this fighter calls.
    this.familiarSprites = (this.char && this.char.familiarSprites) || null;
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
    if (this.state === 'knockdown' || this.state === 'ko') return 30;
    if (this.state === 'crouch') return 66;
    if (this.state === 'attack' && this.move && this.move.stance === 'crouch') return 70;
    if (!this.grounded) return 88;
    return 96;
  }

  // ------------------------------------------------------------------ update

  update(opp, input, game) {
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
    // The guard gauge refills while the fighter is not stuck blocking.
    if (this.guard > 0 && this.state !== 'blockstun') {
      this.guard = Math.max(0, this.guard - TUNE.guardRegen);
    }
    if (this.comboTimer > 0) this.comboTimer--;
    // A destroyed doll stays down for a while, even across a neutral reset.
    if (this.dollCooldown > 0 && !game.frozen) this.dollCooldown--;
    if (input) {
      this.blockHeld = input.heldDir(this.facing > 0 ? 'left' : 'right');
      this.crouchHeld = input.heldDir('down');
      // Keep an UP press alive for a few frames, so the chase jump does not
      // need the press on the exact contact frame. Read it without eating the
      // edge, or the jump itself never sees the press.
      const upEdge = input.peek ? input.peek('up') : input.pressed('up');
      if (upEdge) this.upBuffer = TUNE.launcherBuffer;
      else if (this.upBuffer > 0) this.upBuffer--;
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
      this.updatePose(game);
      return;
    }
    this.animClock++;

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

    // An element belongs to the spell that cast it, never to the next move.
    if (this.state !== 'attack' && this.element) this.element = null;
    if (this.burn) this.burnTick(game);
    if (this.slowTimer > 0) this.slowTimer--;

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
        // A command grab holds the foe in the air, then throws them down.
        if (!this.grabbedBy || this.grabbedBy.state !== 'attack') {
          this.releaseGrab(false);
          break;
        }
        this.vx = 0;
        this.vy = 0;
        this.y = 24 + Math.sin(this.stateFrame * 0.25) * 2;
        this.x = this.grabbedBy.x + this.grabbedBy.facing * 38;
        this.facing = -this.grabbedBy.facing;
        this.clampX();
        // Snap the render point too, or the held foe smears behind the hands.
        this.snapshotPos();
        this.holdTimer--;
        if (this.holdTimer <= 0) this.releaseGrab(true);
        break;
      case 'attack':
        this.attackTick(opp, input, game);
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
      default:
        this.neutralTick(opp, input, game);
        break;
    }

    this.physics(game);
    this.updatePose(game);
  }

  physics(game) {
    if (this.state === 'frozen') {
      this.vx = 0;
      this.vy = 0;
      return;
    }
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
      if (this.grabbedFoe) {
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
      this.landTimer = m.dive ? 12 : 6;
      this.move = null;
      if (m.dive) {
        game.vfx.dust(this.x, 0, 0, 12, '#ffffff');
        game.camera.shake(3, 6);
      }
    } else if (this.state === 'airdash' || this.state === 'air') {
      this.state = 'landing';
      this.stateFrame = 0;
      this.landTimer = 4;
      game.vfx.dust(this.x, 0, this.vx > 0 ? 1 : -1, 6, '#e8eef2');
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

    if (this.resolveFinisherWait(input)) return;

    const down = input.heldDir('down');
    this.crouchHeld = down;
    const ax = input.axis().x;
    this.gliding = false;

    if (this.trySuper(input, opp, game)) return;

    if (input.pressed('S')) {
      if (this.doSpecial(input, game)) return;
    }

    const btn = readButton(input);
    if (btn) {
      const held = dirHeld(input, btn);
      const id = this.grounded ? (held.down ? '2' : '5') + btn : 'j' + btn;
      if (this.startMove(id)) return;
    }

    // Hold DRIVE still to charge meter. A tap still dashes.
    if (input.heldDir('D') && this.meter < MAX_METER) {
      this.gainMeter(TUNE.chargeRate);
      if (this.animClock % 9 === 0) game.vfx.burst(this.x, 66, 2, '#ffd25e');
    }

    if (input.pressed('D')) {
      if (this.startDash(ax === 0 || ax === this.facing ? 'forward' : 'back')) return;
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
        this.x += ax * (ax === this.facing ? TUNE.walkFwd : TUNE.walkBack) * this.stats.walk * this.slowMul;
      } else {
        this.state = 'idle';
        this.vx = 0;
      }
    } else {
      this.state = 'air';
      // A free double jump in the air, like the reference. The short delay
      // keeps the jump press that started the first jump from using it up.
      if (this.inputEnabled && this.stateFrame > 6 && input.pressed('up') && this.airJumpUsed < TUNE.airJumps) {
        this.startAirJump(input);
      }
      // Hold UP while falling to glide. The pack sets the fall speed and the
      // frames of glide per air time.
      const gl = this.char.glide;
      if (gl && this.inputEnabled && this.glideLeft > 0 && this.vy < 1 && input.heldDir('up')) {
        this.gliding = true;
        this.glideLeft--;
        this.x += ax * (gl.drift || 1.4);
        if (this.animClock % 5 === 0) {
          const c = (this.char.theme && this.char.theme.glow) || '#bfefff';
          game.vfx.burst(this.x - this.facing * 8, this.y + 22, 2, c);
        }
      }
    }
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
      this.vy = TUNE.jumpVel * TUNE.chaseJumpMul * this.stats.jump;
      this.chaseHome = TUNE.chaseHomeFrames;
      // Keep one air jump for the juggle after the chase jump.
      this.airJumpUsed = Math.max(0, TUNE.airJumps - TUNE.airJumpsAfterChase);
    } else {
      this.vy = TUNE.jumpVel * this.stats.jump;
      this.vx = this.jumpDir * 3.4;
      // A normal jump starts clean: no chase steering, no leftover hang.
      this.chaseHome = 0;
      this.airFloat = 0;
    }
    this.chaseJump = false;
    this.jumpFrames = 3;
    this.airJumpUsed = 0;
    this.y = 0.01;
    this.glideLeft = (this.char.glide && this.char.glide.frames) || 0;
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

  startDash(dir) {
    if (!this.grounded) {
      if (this.airDashUsed) return false;
      this.airDashUsed = true;
      this.state = 'airdash';
      this.stateFrame = 0;
      this.vy = 0;
      this.move = null;
      this.game.vfx.dust(this.x, this.y, this.facing, 8, '#e8eef2');
      return true;
    }
    this.state = dir === 'back' ? 'dashback' : 'dash';
    this.stateFrame = 0;
    this.vx = 0;
    this.move = null;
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
    this.game.vfx.dust(this.x, 0, dir === 'back' ? -this.facing : this.facing, 6, '#e8eef2');
    return true;
  }

  // A short homing dash toward the foe. Used as a cancel off a heavy or special.
  startChaseDash() {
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
  }

  // Air normal jump cancel: one double jump per air time.
  startAirJump(input) {
    if (this.airJumpUsed >= TUNE.airJumps) return false;
    this.airJumpUsed++;
    this.state = 'air';
    this.stateFrame = 0;
    this.move = null;
    this.vy = TUNE.airJumpVel * this.stats.jump;
    const dir = input ? input.axis().x : 0;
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
    const dur = TUNE.dashFrames;
    const speed = TUNE.dashSpeed * (back ? 0.78 : 1) * this.stats.dash * this.slowMul;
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
    if (back && this.stateFrame === 2) this.invulnTimer = Math.max(this.invulnTimer, 6);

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
        this.jumpDir = input.axis().x;
        this.jumpFrames = 3;
        this.chaseJump = false;
        return;
      }
    }
    if (this.stateFrame > dur + 2) {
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
    if (this.stateFrame <= TUNE.airDashFrames) {
      this.x +=
        this.facing *
        TUNE.airDashSpeed *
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
    this.vy = Math.max(this.vy, -1);
    if (this.stateFrame > TUNE.airDashFrames + 1) this.state = 'air';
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
  doSpecial(input, game) {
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
      }
      if (rid && this.char.moves[rid] && this.startMove(rid)) {
        sfx.special(this.char.moves[rid].sound || 'slashM', this);
        return true;
      }
    }
    const d = dirHeld(input, 'S');
    const fwd = this.facing > 0 ? d.right : d.left;
    const back = this.facing > 0 ? d.left : d.right;
    let id = '236S';
    if (d.down) id = '214S';
    else if (fwd) id = '623S';
    else if (back && this.char.moves['412S']) id = '412S';
    // A pack may give each special its own cue.
    const mv = this.char.moves[id];
    sfx.special((mv && mv.sound) || 'energy', this);
    return this.startMove(id);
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
    const special = /^(236|623|214|412)S$/.test(id);
    if (!/^[25j][LMH]$/.test(id) && !special) return true;
    const opp = this.game ? this.game.opponentOf(this) : null;
    const c = this.game ? this.game.combo : null;
    // "In a combo" means the counter is live for this fighter, or the victim is
    // still in stun. The combo counter is the definition players see on screen.
    const live = c && c.chain > 0 && c.side === this.side;
    const inStun =
      opp && (opp.state === 'hitstun' || opp.state === 'launched' || opp.state === 'blockstun');
    if (!live && !inStun) this.comboUsed.length = 0;
    const limit = special ? TUNE.sameSpecialLimit : TUNE.sameMoveLimit;
    const used = this.comboUsed.filter((m) => m === id).length;
    if (used >= limit) return false;
    this.comboUsed.push(id);
    return true;
  }

  startMove(id, opts = {}) {
    const move = this.char.moves[id];
    if (!move) return false;
    if (this.state === 'ko' || this.state === 'launched' || this.state === 'knockdown') return false;
    if (move.stance === 'air' && this.grounded) return false;
    if (move.stance !== 'air' && !this.grounded && !opts.ignoreStance) return false;
    if (move.cost && this.meter < move.cost) return false;
    if (!this.canUseMove(id)) return false;
    if (move.cost) this.meter -= move.cost;
    if (move.invuln) this.invulnTimer = Math.max(this.invulnTimer, move.invuln[1]);
    // A grab is decided once per move: the hits that follow do not try again.
    this.grabDenied = false;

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
    this.hitIds.clear();
    this.armorLeft = move.armor || 0;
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
    this.connected = false;
    this.contactFrame = -1;
    this.wallBounced = false;
    if (this.grounded) this.vx = 0;
    // An air normal gives a small lift, so the attacker stays with the victim.
    if (!this.grounded && move.stance === 'air' && /^j[LMH]$/.test(id)) {
      this.vy = Math.max(this.vy, TUNE.airNormalLift);
    }
    this.lastHitName = move.name;
    // A rekka series remembers where it is.
    const rk = this.char.rekka;
    if (rk && rk.stages) {
      const at = rk.stages.indexOf(id);
      const fin = !!rk.finisher && Object.values(rk.finisher).includes(id);
      if (at >= 0) {
        this.rekkaStage = at + 1;
        this.rekkaUntil = (this.game.frame || 0) + move.total + (rk.window || 14);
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
    trace.log('ATK', id);
    return true;
  }

  attackTick(opp, input, game) {
    const att = this.move;
    if (!att) {
      this.toNeutral();
      return;
    }

    if (input && this.inputEnabled) {
      this.tryCancels(opp, input, game);
      // A cancel can start a new move on this same frame. The rest of this tick
      // belongs to the old move, so stop: no free frame, no stale effects.
      if (this.state !== 'attack' || this.move !== att) return;
    }
    const m = att;
    // Her theme leaves a small swarm behind every swing.
    if (this.char.theme && this.char.theme.bats && m.startup > 0 && this.moveFrame % 6 === 0) {
      game.vfx.bats(this.x - this.facing * 18, this.y + 34 + (this.moveFrame % 12), 2, {
        dir: -this.facing, color: this.char.theme.glow, spread: 6, life: 26,
      });
    }

    if (m.moveSelf && this.moveFrame < m.moveSelf.frames) {
      this.vx = m.moveSelf.vx * this.facing;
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
    if (m.warp && this.moveFrame === m.startup) this.doWarp(m.warp, game);
    // A projectile may carry a negative `at`, so a built object (a snowman)
    // appears before the swing that sends it off.
    const spawnAt = m.startup + ((m.projectile && m.projectile.at) || 0);
    if (m.projectile && this.moveFrame >= spawnAt && !this.projectileSpawned) {
      // The element overrides the base shot. A move picks which map it reads
      // (`spell` for a cast, `field` for a lingering zone) with elementKey.
      let def = m.projectile;
      const over = this.element && this.element[m.elementKey || 'spell'];
      if (over) def = { ...def, ...over, color: this.element.color || def.color, cue: def.cue || this.element.cue };
      game.spawnProjectile(this, def);
      this.projectileSpawned = true;
    }
    // A pack may give a move a familiar command. `doll.at` chooses the frame;
    // the default is the first active frame.
    if (m.doll && !this.dollDone && this.moveFrame >= (m.doll.at === undefined ? m.startup : m.doll.at)) {
      this.dollDone = true;
      doDollAction(this, m.doll, game);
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

    this.moveFrame++;
    if (this.moveFrame >= m.total) {
      if (!this.connected) this.gainMeter(m.meter ? m.meter.whiff || 0 : 0);
      this.endMove();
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
    if (opp) {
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
    game.vfx.text(this.x, 118, star ? 'STAR STEP' : 'WARP', 22, glow);
    // A warp must not draw a smear across the stage, so skip the blend once.
    this.snapshotPos();
    void warp;
  }

  // Let go of a held foe: thrown means it becomes a slam.
  releaseGrab(thrown) {
    const holder = this.grabbedBy;
    const t = this.grabThrow || { vx: 5, vy: 7 };
    this.grabbedBy = null;
    this.stateFrame = 0;
    if (holder) holder.grabbedFoe = null;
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

  endMove() {
    this.move = null;
    this.vx *= 0.35;
    this.state = this.grounded ? 'idle' : 'air';
    this.stateFrame = 0;
  }

  tryCancels(opp, input, game) {
    const m = this.move;
    if (!m) return;
    if (this.resolveFinisherWait(input)) return;
    const connected = this.connected;
    // The window opens on contact (hit or block). A move may set its own size.
    const since = this.contactFrame >= 0 ? this.moveFrame - this.contactFrame : 999;
    const win = m.cancelWin !== undefined ? m.cancelWin : TUNE.cancelWindow;
    // A short pause after contact, so a link does not fire on the same breath
    // as the hit it replaces.
    const delay = TUNE.cancelDelay || 0;
    const inWindow = connected && since >= delay && since <= win;
    const heavy = /^[25j]H$/.test(m.id);
    const special = m.id.endsWith('S');
    const back = input.heldDir(this.facing > 0 ? 'left' : 'right');

    // Peek DRIVE and spend it only when a branch below really fires. Spending
    // it here would eat every dash press made during an attack, even a whiff.
    const drive = input.peek('D');

    // VANISH: back + DRIVE spends a bar to warp out of anything that connected.
    if (drive && inWindow && back && this.meter >= TUNE.vanishCost) {
      if (this.startMove('VANISH', { ignoreStance: true })) {
        input.pressed('D');
        const feel = TUNE.driveFeel || {};
        this.flash = 1;
        this.game.vfx.impactFrame('#dfe8ff', 0.34);
        this.game.vfx.ring(this.x, 52, '#ffffff', 52);
        this.game.vfx.text(this.x, 126, 'VANISH', 26, '#dfe8ff');
        this.game.camera.shake(feel.vanishShake || 7, 10);
        trace.log('CANCEL', 'VANISH');
        return;
      }
    }

    // HOMING DASH: a connected heavy or special flies straight at the foe.
    if (TUNE.superDashCancel && drive && inWindow && (heavy || special)) {
      input.pressed('D');
      this.startChaseDash();
      trace.log('CANCEL', `HOMING ${m.id}`);
      return;
    }

    // DRIVE: dash cancel a connected normal or special.
    if (drive && inWindow && this.grounded && this.meter >= TUNE.dashCancelCost) {
      input.pressed('D');
      this.meter -= TUNE.dashCancelCost;
      this.startDash('forward');
      trace.log('CANCEL', `DASH ${m.id}`);
      game.vfx.ring(this.x + this.facing * 30, 50, '#ffffff', 14);
      game.vfx.text(this.x, 120, 'DASH CANCEL', 16, '#f7f9fa');
      game.camera.shake((TUNE.driveFeel && TUNE.driveFeel.dashShake) || 4, 6);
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
    if (
      this.char.rekka &&
      this.char.rekka.stages &&
      this.rekkaStage > 0 &&
      (this.game.frame || 0) <= this.rekkaUntil &&
      input.pressed('S')
    ) {
      if (this.doSpecial(input, game)) {
        trace.log('CANCEL', 'REKKA');
        return;
      }
    }

    // SPECIAL cancel. Normals cancel into a special, and a connected special
    // may link into another special. That link is the main combo route.
    if (m.specialCancel !== false && inWindow && input.pressed('S')) {
      if (this.doSpecial(input, game)) {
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
    // PUSH BLOCK: DRIVE while guarding shoves the attacker away. It costs half
    // a bar and ends the blockstun, so a corner trap has an answer.
    if (
      this.state === 'blockstun' &&
      this.grounded &&
      input &&
      this.inputEnabled &&
      input.pressed('D') &&
      this.meter >= TUNE.pushblockCost
    ) {
      const attacker = game.opponentOf(this);
      this.meter -= TUNE.pushblockCost;
      this.flash = 1;
      this.stun = 0;
      this.state = 'idle';
      this.stateFrame = 0;
      this.vx = 0;
      if (attacker) {
        // Push away from the guard: the attacker keeps sliding back.
        const dir = attacker.x >= this.x ? 1 : -1;
        attacker.x += dir * TUNE.pushblockPush;
        attacker.vx = dir * 2.2;
        attacker.clampX();
      }
      game.vfx.ring(this.x, 56, '#4fb7ff', 44);
      game.vfx.ring(this.x, 56, '#ffffff', 26);
      game.vfx.impactFrame('#4fb7ff', 0.32);
      game.vfx.text(this.x, 128, 'PUSH BLOCK', 26, '#4fb7ff');
      game.camera.shake((TUNE.driveFeel && TUNE.driveFeel.pushblockShake) || 7, 12);
        sfx.guard(this);
      return;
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

    if (this.state === 'hitstun' && this.grounded && input && this.inputEnabled && input.pressed('D') && this.meter >= TUNE.burstCost) {
      // Start the move first, so a refused burst never charges the meter.
      if (!this.startMove('BURST')) return;
      const feel = TUNE.driveFeel || {};
      this.meter -= TUNE.burstCost;
      this.flash = 1;
      this.invulnTimer = 16;
      this.stun = 0;
      // The burst is the loudest DRIVE action: a gold flash, two rings, a
      // freeze and a hard shake, so the escape reads across the screen.
      game.vfx.impactFrame('#ffd25e', feel.burstFlash === undefined ? 0.28 : feel.burstFlash);
      game.vfx.ring(this.x, 50, '#ffffff', 86);
      game.vfx.ring(this.x, 50, '#ffd25e', 58);
      game.vfx.burst(this.x, 50, 28, '#ffd25e');
      game.vfx.text(this.x, 136, 'BURST!', 34, '#ffd25e');
      game.camera.shake(feel.burstShake || 13, feel.burstShakeFrames || 20);
      this.hitstop = Math.max(this.hitstop, feel.burstFreeze || 12);
      sfx.special('expH', this);
      return;
    }

    this.stun--;
    this.vx *= this.grounded ? 0.86 : 0.995;
    if (this.stun <= 0) {
      this.stun = 0;
      if (!this.grounded && this.y > TUNE.airRecoverHeight) this.airRecover(game);
      else if (!this.grounded) this.state = 'air';
      else this.state = 'idle';
      this.stateFrame = 0;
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
    // No invulnerability here: a fighter who flips out of stun can still be
    // hit, so an air combo never dies in the middle for no visible reason.
    this.vx *= 0.3;
    this.vy = Math.min(this.vy, 2);
    this.juggle = 0;
    this.chaseHome = 0;
    game.vfx.ring(this.x, this.y + 40, '#ffffff', 34);
    game.vfx.text(this.x, this.y + 92, 'RECOVER', 16, '#ffffff');
  }

  knockdownTick() {
    this.stun--;
    if (this.stun <= 0 && this.grounded) {
      this.state = 'idle';
      this.stateFrame = 0;
      this.invulnTimer = 12;
      this.vx = 0;
      this.juggle = 0;
    }
  }

  takeHit(hit, attacker, blocked) {
    if (this.invulnTimer > 0 || this.state === 'ko') return false;
    // The next hit cracks the ice: the freeze ends and the hit still lands.
    if (this.state === 'frozen') thaw(this, this.game, true);
    if (this.state === 'grabbed') return false;

    // Armor: a move with `armor` eats the hit and keeps swinging. The body
    // still takes the damage, so the trade is real but the frame data holds.
    if (!blocked && this.armorLeft > 0 && this.state === 'attack' && this.move && this.move.armor) {
      this.armorLeft--;
      const dmg = this.game.scaledDamage(attacker, hit);
      this.lastDamageDealt = dmg;
      this.health = Math.max(0, this.health - dmg);
      this.flash = 1;
      this.hitstop = Math.max(this.hitstop, 5);
      const c = (this.char.theme && this.char.theme.glow) || '#ffd25e';
      this.game.vfx.text(this.x, 126, 'ARMOR', 22, c);
      this.game.vfx.ring(this.x, 54, c, 40);
      this.game.vfx.impactFrame(c, 0.18);
      if (this.health <= 0) this.knockOut(attacker);
      return true;
    }

    // A hit only continues a combo when this fighter was still in stun. Damage
    // scaling and hitstun decay read this flag, not the on-screen counter.
    const chained =
      this.state === 'hitstun' ||
      this.state === 'launched' ||
      this.state === 'blockstun' ||
      this.state === 'knockdown';
    this.comboChained = chained;
    if (!chained) this.game.combo.chain = 0;

    // Being hit ends the attacker's combo history.
    this.comboUsed.length = 0;
    const chip = blocked ? Math.max(1, Math.round(hit.dmg * 0.08)) : 0;
    this.hitstop = hitStopFrames(hit);
    this.flash = 1;
    // Knockback reads this in every branch below. A pack that left `push` out
    // must not push NaN into the victim's speed.
    const kbPush = Number.isFinite(hit.push) ? hit.push : 0;

    if (blocked) {
      if (this.isPlayer && this.game.tut) this.game.tut.block = true;
      this.health -= chip;
      this.lastDamageDealt = chip;
      // Every block costs guard. A full gauge breaks the guard wide open.
      this.guard = Math.min(
        TUNE.guardMax,
        this.guard + TUNE.guardBase + Math.max(0, hit.dmg) * TUNE.guardRate
      );
      this.state = 'blockstun';
      this.stateFrame = 0;
      this.stun = hit.blockstun;
      this.vx = kbPush * TUNE.blockPush * attacker.facing;
      this.gainMeter(hit.dmg > 0 ? 5 : 3);
      if (this.health <= 0) this.knockOut(attacker);
      if (this.guard >= TUNE.guardMax && this.health > 0) this.guardBreak(attacker);
      return true;
    }

    const dmg = this.game.scaledDamage(attacker, hit);
    this.lastDamageDealt = dmg;
    this.health = Math.max(0, this.health - dmg);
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
      this.vy = hit.launch.y * Math.max(TUNE.launchShrink, 1 - chain * TUNE.launchShrinkPerHit);
      this.vx = hit.launch.x * attacker.facing;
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
    this.state = 'ko';
    this.stateFrame = 0;
    this.move = null;
    this.vy = 5.2;
    this.vx = -this.facing * 3.2;
    this.y = Math.max(this.y, 0.01);
    this.koTimer = 0;
    sfx.ko(this);
    this.game.onKO(this, attacker);
  }

  gainMeter(v) {
    this.meter = Math.min(MAX_METER, this.meter + v);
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
    this.armorLeft = 0;
    this.finisherWait = 0;
    this.state = this.grounded ? 'idle' : 'air';
    this.stateFrame = 0;
    this.move = null;
    this.vx = 0;
  }

  // ------------------------------------------------------------------ boxes

  hurtbox() {
    const h = this.hurtHeight;
    const w = this.state === 'knockdown' || this.state === 'ko' ? 46 : this.state === 'crouch' ? 34 : 30;
    return { x: this.x - w / 2, y: this.y, w, h };
  }

  pushbox() {
    return { x: this.x - 17, y: this.y, w: 34, h: 88 };
  }

  boxToWorld(b) {
    const left = this.facing > 0 ? this.x + b.x : this.x - b.x - b.w;
    return { x: left, y: this.y + b.y, w: b.w, h: b.h };
  }

  activeHit() {
    if (this.state !== 'attack' || !this.move) return null;
    for (const h of this.move.hits) {
      if (this.moveFrame >= h.start && this.moveFrame < h.end && !this.hitIds.has(h.id)) {
        return h;
      }
    }
    return null;
  }

  // The box that is live this frame, used or not. A fragile wall reads this:
  // the swing that touched the foe still breaks the wall beside it.
  swingHit() {
    if (this.state !== 'attack' || !this.move) return null;
    for (const h of this.move.hits) {
      if (this.moveFrame >= h.start && this.moveFrame < h.end) return h;
    }
    return null;
  }

  // ------------------------------------------------------------------ pose / render

  updatePose(game) {
    const t = this.animClock;
    let pose;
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

  render(g) {
    this.drawBody(g);
    this.drawFrost(g);
  }

  drawBody(g) {
    // Whole world pixels, or the art jitters between two pixels.
    const px = Math.round(this.drawX === undefined ? this.x : this.drawX);
    const py = Math.round(GROUND_LINE - (this.drawY === undefined ? this.y : this.drawY));
    const spr = this.char.sprites;
    if (spr) {
      const f = this.assetFrame();
      if (f) {
        g.save();
        g.translate(px, py);
        if (spr.flip) g.scale(this.facing, 1);
        const sc = spr.scale || 1;
        // A GIF pack works out its own pivot per animation, because every file
        // is cropped differently.
        const piv = f.frame.pivot || spr.pivot;
        const sheet = spr.sheets ? spr.sheets[this.palette | 0] || spr.sheets[0] : f.frame.img;
        g.imageSmoothingEnabled = true;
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
        this.drawShield(g);
        return;
      }
    }
    const { canvas, pivotX, pivotY } = Doll.renderDollSprite(this);
    g.drawImage(canvas, px - pivotX, py - pivotY);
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
    const c = (def && def.color) || (this.char.theme && this.char.theme.glow) || '#bfefff';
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
    const sc = spr.scale || 1;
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
      c.drawImage(fr.img, fr.sx, fr.sy, fr.sw, fr.sh, 0, 0, w, h);
      snap = { canvas, pivotX: piv[0] * sc, pivotY: piv[1] * sc };
      cache.set(key, snap);
    }
    return { canvas: snap.canvas, pivotX: snap.pivotX, pivotY: snap.pivotY, back: !!spr.flip && this.facing < 0 };
  }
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
