// Persistent familiars: small allies that follow their owner, hold a spot,
// attack on their own, and can be knocked out.
//
// Everything is data. A pack lists `familiars` in character.json and the engine
// reads it here; no character is named in this file. The pack supplies the
// numbers, the command names ride on moves (`"doll": { "act": "summon" }`), and
// the same code serves any future minion character.

import { GROUND_LINE, TUNE, hitStopFrames } from './config.js';
import { clamp } from './util.js';
import { wantsBlock } from './combat.js';
import { sfx } from './audio.js';
import { drawPuppet, drawDollArt } from './vfx.js';
import { profileEvent } from './vfx-profile.js';

// Merge the pack's familiar block over the TUNE defaults. A pack only lists
// what it wants to change.
export function familiarDef(fighter) {
  const pack = fighter && fighter.char && fighter.char.familiars;
  if (!pack) return null;
  const base = TUNE.familiar;
  const out = { ...base, ...pack };
  out.attack = { ...base.attack, ...(pack.attack || {}) };
  out.attack.box = { ...base.attack.box, ...((pack.attack && pack.attack.box) || {}) };
  out.max = Math.max(1, Math.round(out.max));
  out.start = clamp(Math.round(out.start === undefined ? base.start : out.start), 0, out.max);
  return out;
}

// A move may require a live companion. A dispersed spirit or a doll on
// cooldown makes the move refuse to start.
export function hasUsableFamiliar(owner) {
  const def = familiarDef(owner);
  if (!def) return false;
  for (const d of owner.familiars || []) {
    if (d.dead) continue;
    if (d.kind === 'spirit' && d.state === 'dispersed') continue;
    return true;
  }
  return false;
}

// Which art a doll shows. A pose set by a command wins; otherwise the walk of
// its life picks the picture: approach, swing, hover.
function minionAnim(fam) {
  if (fam.pose) return fam.pose;
  if (fam.swing >= 0) {
    if (fam.foeAir) return 'air';
    return fam.swingCount % 2 ? 'attack' : 'attack2';
  }
  if (fam.mode === 'attack') return 'walk';
  if (fam.mode === 'stay') return 'idle';
  return fam.moving ? 'fly' : 'idle';
}

// A familiar pack may ship GIF art for its dolls. It is drawn from the doll's
// centre, flipped to face the way the doll faces. No art means the procedural
// doll below draws instead. The frame routine lives in vfx.js so every doll in
// the game (field, intro, thrown, backdrop, SP3 cast) draws the same art.
const MINION_ART_OPT = { dir: 1, anim: null, frame: 0, flash: 0, bob: 0, alpha: 1, scale: 1, spin: 0, glow: 0 };
function drawMinionArt(g, fam) {
  const spr = fam.sprites;
  if (!spr || !spr.anims) return false;
  const anim = minionAnim(fam);
  const list = spr.anims[anim] || spr.anims.idle;
  if (!list || !list.length) return false;
  const fps = list[0].fps || 10;
  const o = MINION_ART_OPT;
  o.dir = fam.facing || 1;
  o.anim = anim;
  o.frame = Math.floor((fam.age * fps) / 60);
  o.flash = fam.flash;
  o.bob = Math.sin((fam.age + fam.bob) * 0.09) * 2;
  o.alpha = 1;
  o.scale = 1;
  o.spin = 0;
  o.glow = 0;
  return drawDollArt(g, spr, fam.drawX === undefined ? fam.x : fam.drawX, GROUND_LINE - (fam.drawY === undefined ? fam.y : fam.drawY), o);
}

// The string from her hand to the doll. A pack may ship a line image; without
// one the engine draws a dashed gold thread.
function drawTether(g, fam) {
  const px = Math.round(fam.drawX === undefined ? fam.x : fam.drawX);
  const py = GROUND_LINE - Math.round(fam.drawY === undefined ? fam.y : fam.drawY);
  const dir = fam.facing || 1;
  const pal = fam.owner.char.palette || {};
  const gold = fam.def.trim || pal.accent || '#ffd25e';
  const ox = Math.round(fam.owner.drawX === undefined ? fam.owner.x : fam.owner.drawX) + 8 * dir;
  const oy = GROUND_LINE - Math.round(fam.owner.drawY === undefined ? fam.owner.y : fam.owner.y) - 52;
  const spr = fam.sprites;
  const line = spr && spr.anims && spr.anims.string;
  if (line && line.length) {
    const f = line[0];
    const dx = px - ox;
    const dy = py - 10 - oy;
    const len = Math.hypot(dx, dy) || 1;
    g.save();
    g.globalAlpha = clamp(0.9 - len / 700, 0.15, 0.6);
    g.translate(ox, oy);
    g.rotate(Math.atan2(dy, dx));
    g.imageSmoothingEnabled = true;
    g.drawImage(f.img, f.sx, f.sy, f.sw, f.sh, 0, -f.sh * 0.7, len, f.sh * 1.4);
    g.restore();
    return;
  }
  // Dashed thread, fading with distance.
  const d = Math.hypot(px - ox, py - oy);
  const alpha = clamp(0.34 - d / 900, 0.07, 0.3);
  g.save();
  g.globalAlpha = alpha;
  g.strokeStyle = gold;
  g.lineWidth = 1;
  for (let i = 0; i < d; i += 7) {
    const t0 = i / d;
    const t1 = Math.min(1, (i + 3) / d);
    const pt = (t) => {
      const cx = (ox + px) / 2;
      const cy = Math.min(oy, py) - 12;
      const x = (1 - t) * (1 - t) * ox + 2 * (1 - t) * t * cx + t * t * px;
      const y = (1 - t) * (1 - t) * oy + 2 * (1 - t) * t * cy + t * t * (py - 38);
      return [x, y];
    };
    const a = pt(t0);
    const b = pt(t1);
    g.beginPath();
    g.moveTo(a[0], a[1]);
    g.lineTo(b[0], b[1]);
    g.stroke();
  }
  g.restore();
}

// A procedural spirit half: a glowing pink core inside a pale cyan-white halo,
// with a ghost flame tail and a few cherry petals. No sprite is needed.
function drawSpirit(g, fam) {
  const def = fam.def || {};
  const px = Math.round(fam.drawX === undefined ? fam.x : fam.drawX);
  const py = Math.round(GROUND_LINE - (fam.drawY === undefined ? fam.y : fam.drawY));
  const t = fam.age;
  const dir = fam.facing || 1;
  const core = def.core || '#ffb6d5';
  const glow = def.color || '#d8fbff';
  const trim = def.trim || '#ffffff';
  g.save();
  if (fam.state === 'dispersed') {
    const k = Math.max(0, fam.timer / Math.max(1, def.dispersedFrames || 180));
    for (let i = 0; i < 7; i++) {
      const a = i * 1.7 + t * 0.05;
      const r = 10 + i * 4 + Math.sin(t * 0.08 + i) * 3;
      const x = px + Math.cos(a) * r;
      const y = py + Math.sin(a * 1.3) * r * 0.6 - 8;
      g.globalAlpha = 0.18 + 0.5 * k;
      g.fillStyle = i % 2 ? glow : core;
      g.beginPath();
      g.ellipse(x, y, 2.5, 5, a, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    return;
  }
  const bob = Math.sin(t * 0.09) * 2;
  // Ghost flame tail, behind the body.
  g.globalAlpha = 0.35;
  g.fillStyle = glow;
  for (let i = 1; i <= 4; i++) {
    const tx = px - dir * i * 4 + Math.sin(t * 0.12 + i) * 2;
    const ty = py + bob + i * 3;
    g.beginPath();
    g.ellipse(tx, ty, 5 - i * 0.7, 8 - i, 0, 0, Math.PI * 2);
    g.fill();
  }
  // Halo.
  g.globalAlpha = 0.2;
  g.fillStyle = glow;
  g.beginPath();
  g.arc(px, py + bob, 15 + Math.sin(t * 0.1) * 1.5, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 0.55;
  g.strokeStyle = glow;
  g.lineWidth = 1;
  g.beginPath();
  g.arc(px, py + bob, 11, 0, Math.PI * 2);
  g.stroke();
  // Pink core and white centre.
  g.globalAlpha = 0.95;
  g.fillStyle = core;
  g.beginPath();
  g.arc(px, py + bob, 7, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = trim;
  g.beginPath();
  g.arc(px - 1, py + bob - 1, 3, 0, Math.PI * 2);
  g.fill();
  // Two tiny eyes, so the spirit reads as a partner, not a projectile.
  g.fillStyle = '#3b2a3a';
  g.fillRect(px - 3, py + bob - 1, 1, 2);
  g.fillRect(px + 2, py + bob - 1, 1, 2);
  // A petal or two orbiting the core.
  for (let i = 0; i < 2; i++) {
    const a = t * 0.05 + i * Math.PI;
    g.globalAlpha = 0.7;
    g.fillStyle = i ? '#fff5fa' : '#ff9ec4';
    g.beginPath();
    g.ellipse(px + Math.cos(a) * 13, py + bob + Math.sin(a) * 6, 2.5, 1.3, a, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

// Draw the doll: its own art when the pack ships it, else a small floating
// figure in the pack's blue and gold, drawn with whole-pixel parts.
function drawMinion(g, fam) {
  if (fam.kind === 'spirit') {
    drawSpirit(g, fam);
    return;
  }
  if (drawMinionArt(g, fam)) {
    drawTether(g, fam);
    return;
  }
  const def = fam.def;
  const pal = (fam.owner.char && fam.owner.char.palette) || {};
  const blue = def.color || pal.body || '#4f8fe8';
  const deep = pal.shade || '#1f4185';
  const gold = def.trim || pal.accent || '#ffd25e';
  const dark = pal.edge || '#0e1730';
  const px = Math.round(fam.drawX === undefined ? fam.x : fam.drawX);
  const py = GROUND_LINE - Math.round(fam.drawY === undefined ? fam.y : fam.drawY);
  const dir = fam.facing || 1;
  const flash = fam.flash > 0.5;
  const bob = Math.sin((fam.age + fam.bob) * 0.09) * 2;
  const cinch = fam.swing >= 0 ? Math.min(1, fam.swing / Math.max(1, fam.def.attack.startup)) : 0;
  const lean = cinch * 6 * dir;
  // The doll art lives in vfx.js so cinematic casts draw the same figure.
  drawPuppet(g, px, py + bob, {
    dir,
    body: blue,
    shade: deep,
    edge: dark,
    accent: gold,
    armReach: cinch,
    flash,
  });

  drawTether(g, fam);
}

export class Familiar {
  constructor(owner, def, slot) {
    this.owner = owner;
    this.def = def;
    this.slot = slot;
    this.maxHp = def.health;
    this.hp = def.health;
    this.x = owner.x - owner.facing * (def.followDist + slot * def.spread);
    this.y = def.floatY + slot * 8;
    this.prevX = this.x;
    this.prevY = this.y;
    this.drawX = this.x;
    this.drawY = this.y;
    this.facing = owner.facing;
    this.mode = 'follow';
    this.anchorX = this.x;
    this.anchorY = this.y;
    this.cooldown = 0;
    this.swing = -1;
    this.age = 0;
    this.flash = 0;
    this.bob = Math.random() * 6;
    this.dead = false;
    // Optional art for this doll, loaded with the fighter pack.
    this.sprites = owner.familiarSprites || (owner.char && owner.char.familiarSprites) || null;
    // A spirit companion uses the same owner, hurtbox and draw hooks as a doll,
    // but its state machine is the pack's `familiars.kind: "spirit"` block.
    this.kind = def.kind || 'doll';
    this.state = 'heel';
    this.stateFrame = 0;
    this.timer = 0;
    this.pips = Math.max(1, Math.round(def.pips || 3));
    this.maxPips = this.pips;
    this.heelOffset = def.heelOffset === undefined ? 34 : def.heelOffset;
    this.heelHeight = def.heelHeight === undefined ? 56 : def.heelHeight;
    this.postedBy = null;
    this.anchorX = this.x;
    this.anchorY = this.y;
    this.sentKind = null;
    this.hitDone = false;
    this.pathDone = false;
    this.action = null;
    this.attackCd = 0;
    this.targetX = this.x;
    this.targetY = this.y;
    // A command may hold a picture for a moment (the launcher pose, a throw).
    this.pose = null;
    this.poseTimer = 0;
    this.moving = false;
    this.foeAir = false;
    this.swingCount = 0;
  }

  get alive() {
    return !this.dead;
  }

  // A small body, so a stray poke can catch a doll that sits in front of her.
  hurtbox() {
    // A heeled or dispersed spirit has no hurtbox. A doll always has one.
    if (this.kind === 'spirit' && (this.state === 'heel' || this.state === 'dispersed')) return null;
    const w = this.def.hurtW;
    const h = this.def.hurtH;
    return { x: this.x - w / 2, y: this.y - h / 2, w, h };
  }

  snapshot() {
    this.prevX = this.x;
    this.prevY = this.y;
  }

  setRenderPos(t) {
    this.drawX = this.prevX + (this.x - this.prevX) * t;
    this.drawY = this.prevY + (this.y - this.prevY) * t;
  }

  // A doll has no guard. Each hit that touches it spends a little of its life,
  // and the attacker earns meter. The hit-stop is skipped so a two-doll pincer
  // does not freeze the fight twice in one breath.
  takeHit(game, dmg, attacker) {
    if (this.dead) return false;
    if (this.kind === 'spirit') return this.takeSpiritHit(game, dmg, attacker);
    this.hp -= Math.max(1, Math.round(dmg));
    this.flash = 1;
    if (attacker) attacker.gainMeter(this.def.hitMeter);
    game.vfx.burst(this.x, this.y, 4, this.def.trim);
    game.vfx.ring(this.x, this.y, this.def.color, 18);
    if (this.hp <= 0) {
      this.die(game);
      return true;
    }
    sfx.dollHit();
    return true;
  }

  // A dead doll leaves the field. The owner cannot call it back for `respawn`
  // frames, and the foe keeps the meter the doll gave away.
  die(game) {
    if (this.dead) return;
    this.dead = true;
    this.owner.familiars = this.owner.familiars.filter((d) => d !== this);
    this.owner.dollCooldown = this.def.respawn;
    const foe = game.opponentOf(this.owner);
    if (foe) foe.gainMeter(this.def.killMeter);
    game.vfx.burst(this.x, this.y, 16, this.def.color);
    game.vfx.ring(this.x, this.y, this.def.trim, 42);
    game.vfx.ring(this.x, this.y, '#ffffff', 24);
    game.vfx.text(this.x, this.y + 32, 'DOLL DOWN', 14, this.def.trim);
    sfx.dollBreak();
  }

  // The strike itself: one hit in front of the doll. Alice is credited, so the
  // combo counter and damage scaling read the doll like one of her own moves.
  strike(game) {
    const foe = game.opponentOf(this.owner);
    if (!foe || foe.state === 'ko' || foe.invulnTimer > 0) return;
    const a = this.def.attack;
    const b = a.box;
    const box = {
      x: this.facing > 0 ? this.x + b.x : this.x - b.x - b.w,
      y: this.y + b.y,
      w: b.w,
      h: b.h,
    };
    if (!aabb(box, foe.hurtbox())) return;
    const hit = {
      dmg: a.dmg,
      hitstun: a.hitstun,
      blockstun: a.blockstun,
      hitstop: a.hitstop,
      guard: a.guard || 'mid',
      push: a.push === undefined ? 0.6 : a.push,
      launch: a.launch || null,
      knockdown: !!a.knockdown,
      stop: a.stop || 'light',
    };
    const blocked = wantsBlock(foe, hit, this.owner, game);
    if (!foe.takeHit(hit, this.owner, blocked)) return;
    this.owner.hitstop = Math.max(this.owner.hitstop, hitStopFrames(hit));
    const dir = this.facing;
    if (blocked) {
      game.vfx.blockSpark(box.x + box.w / 2, box.y + box.h / 2, dir, 0.7);
      foe.gainMeter(3);
    } else {
      game.registerHit(this.owner, foe, foe.lastDamageDealt || hit.dmg);
      game.vfx.hitSpark(box.x + box.w / 2, box.y + box.h / 2, dir, 0.8);
      game.vfx.damageText(box.x + box.w / 2, box.y + box.h / 2, foe.lastDamageDealt || hit.dmg, '#9fd0ff');
      game.vfx.ring(box.x + box.w / 2, box.y + box.h / 2, this.def.trim, 26);
    }
    this.owner.connected = true;
    game.camera.shake(blocked ? 1 : 1.6, 4);
  }

  // ---------------------------------------------------------------- spirit

  takeSpiritHit(game, dmg, attacker) {
    if (this.state === 'heel' || this.state === 'dispersed' || this.pips <= 0) return false;
    this.pips--;
    this.flash = 1;
    if (attacker) attacker.gainMeter(this.def.hitMeter || 4);
    if (game.vfx) {
      game.vfx.burst(this.x, this.y, 6, this.def.color || '#d8fbff');
      game.vfx.ring(this.x, this.y, this.def.trim || '#ffd6e7', 20);
      game.vfx.text(this.x, this.y + 26, 'SPIRIT ' + this.pips, 12, this.def.trim || '#ffd6e7');
    }
    if (this.pips <= 0) this.disperse(game);
    else sfx.dollHit();
    return true;
  }

  disperse(game) {
    this.state = 'dispersed';
    this.stateFrame = 0;
    this.timer = Math.max(1, Math.round(this.def.dispersedFrames || 180));
    this.action = null;
    this.postedBy = null;
    this.sentKind = null;
    if (game.vfx) {
      game.vfx.burst(this.x, this.y, 18, this.def.color || '#d8fbff');
      game.vfx.ring(this.x, this.y, this.def.trim || '#ffd6e7', 48);
      game.vfx.text(this.x, this.y + 30, 'SPIRIT DISPERSED', 16, this.def.trim || '#ffd6e7');
    }
    profileEvent(game, this.owner, 'phantomDisperse', { fam: this });
    sfx.dollBreak();
  }

  snapHeel() {
    this.state = 'heel';
    this.stateFrame = 0;
    this.action = null;
    this.postedBy = null;
    this.sentKind = null;
    this.hitDone = false;
    this.pathDone = false;
    const h = this.heelTarget();
    this.x = h.x;
    this.y = h.y;
  }

  heelTarget() {
    const o = this.owner;
    return {
      x: o.x - o.facing * this.heelOffset,
      y: o.y + this.heelHeight + Math.sin(this.age * 0.08) * 4,
    };
  }

  moveToward(tx, ty, speed) {
    const dx = tx - this.x;
    const dy = ty - this.y;
    const d = Math.hypot(dx, dy);
    if (d > 0.01) {
      const step = Math.min(speed, d);
      this.x += (dx / d) * step;
      this.y += (dy / d) * step;
    }
    return d;
  }

  spiritHit(game, hit, box) {
    const foe = game.opponentOf(this.owner);
    if (!foe || foe.state === 'ko' || foe.invulnTimer > 0) return false;
    const hb = foe.hurtbox();
    if (!hb) return false;
    if (!(box.x < hb.x + hb.w && box.x + box.w > hb.x && box.y < hb.y + hb.h && box.y + box.h > hb.y)) return false;
    const blocked = wantsBlock(foe, hit, this.owner, game);
    if (!foe.takeHit(hit, this.owner, blocked)) return false;
    this.owner.hitstop = Math.max(this.owner.hitstop, hitStopFrames(hit));
    this.owner.connected = true;
    const cx = this.x;
    const cy = this.y;
    if (blocked) {
      if (game.vfx) {
        game.vfx.blockSpark(cx, cy, this.owner.facing, 0.8);
        profileEvent(game, this.owner, 'block', { x: cx, y: cy, dir: this.owner.facing });
      }
      foe.gainMeter(3);
      this.owner.gainMeter(2);
    } else {
      game.registerHit(this.owner, foe, foe.lastDamageDealt || hit.dmg);
      if (game.vfx) {
        game.vfx.hitSpark(cx, cy, this.owner.facing, hit.dmg >= 40 ? 1.2 : 0.8);
        game.vfx.damageText(cx, cy + 14, foe.lastDamageDealt || hit.dmg, '#d8fbff');
        game.vfx.ring(cx, cy, this.def.trim || '#ffd6e7', 26);
      }
      profileEvent(game, this.owner, 'hit', { x: cx, y: cy, dir: this.owner.facing });
      this.owner.gainMeter(5);
    }
    game.camera.shake(blocked ? 1 : 2, 5);
    return true;
  }

  hitDef(kind) {
    const h = (this.def.hits && this.def.hits[kind]) || {};
    const base = {
      sweep: { dmg: 40, hitstun: 22, blockstun: 14, hitstop: 6, guard: 'mid', push: 2, stop: 'medium' },
      return: { dmg: 40, hitstun: 24, blockstun: 14, hitstop: 6, guard: 'mid', push: 1.4, launch: { x: 0.4, y: 8.2 }, stop: 'medium' },
      catch: { dmg: 30, hitstun: 24, blockstun: 12, hitstop: 5, guard: 'mid', push: 0.2, launch: { x: 0.2, y: 6.2 }, stop: 'medium' },
      post: { dmg: 45, hitstun: 24, blockstun: 14, hitstop: 7, guard: 'mid', push: 1.4, stop: 'medium' },
    }[kind] || {};
    return { ...base, ...h };
  }

  startSweep(game) {
    const d = this.def;
    this.state = 'sent';
    this.sentKind = 'sweep';
    this.stateFrame = 0;
    this.hitDone = false;
    this.pathDone = false;
    this.postedBy = null;
    this.action = null;
    const dir = this.owner.facing;
    const reach = Math.min(d.tether || 220, d.sweepDistance || 200);
    this.targetX = clamp(this.owner.x + dir * reach, 60, game.stage.width - 60);
    this.targetY = this.owner.y + (d.sweepHeight === undefined ? 56 : d.sweepHeight);
    this.facing = dir;
    if (game.vfx) {
      game.vfx.ring(this.x, this.y, d.trim || '#ffd6e7', 24);
      game.vfx.burst(this.x, this.y, 8, d.color || '#d8fbff');
    }
    sfx.dollSend();
  }

  startCatch(game) {
    const d = this.def;
    const foe = game.opponentOf(this.owner);
    this.state = 'sent';
    this.sentKind = 'catch';
    this.stateFrame = 0;
    this.hitDone = false;
    this.pathDone = false;
    this.postedBy = null;
    this.action = null;
    this.targetX = foe ? foe.x : this.owner.x + this.owner.facing * 80;
    this.targetY = foe ? Math.max(20, foe.y + 42) : 60;
    this.facing = this.owner.facing;
    if (game.vfx) game.vfx.ring(this.x, this.y, d.trim || '#ffd6e7', 26);
    sfx.dollSend();
  }

  startPost(game, auto = true) {
    const d = this.def;
    this.autoStrike = auto !== false;
    const dir = this.owner.facing;
    const reach = Math.min(d.tether || 220, d.postDistance === undefined ? 70 : d.postDistance);
    this.state = 'posted';
    this.postedBy = 'post';
    this.stateFrame = 0;
    this.action = null;
    this.attackCd = 0;
    this.x = clamp(this.owner.x + dir * reach, 60, game.stage.width - 60);
    this.y = this.owner.y + (d.postHeight === undefined ? 58 : d.postHeight);
    this.anchorX = this.x;
    this.anchorY = this.y;
    this.facing = dir;
    if (game.vfx) {
      game.vfx.ring(this.x, this.y, d.trim || '#ffd6e7', 30);
      game.vfx.text(this.x, this.y + 28, 'SPIRIT POST', 14, d.trim || '#ffd6e7');
    }
    sfx.dollSend();
  }

  startPostStrike(game) {
    if (this.action || this.attackCd > 0) return false;
    this.action = { kind: 'post', frame: 0, hitDone: false };
    this.attackCd = Math.max(1, Math.round(this.def.postCooldown || 90));
    if (game.vfx) game.vfx.ring(this.x, this.y, this.def.trim || '#ffd6e7', 24);
    sfx.dollStrike();
    return true;
  }

  startReturnSlash(game) {
    this.state = 'returning';
    this.stateFrame = 0;
    this.action = { kind: 'return', frame: 0, hitDone: false };
    this.postedBy = null;
    if (game.vfx) game.vfx.ring(this.x, this.y, this.def.trim || '#ffd6e7', 28);
    sfx.dollSend();
  }

  startRecall(game) {
    this.state = 'returning';
    this.stateFrame = 0;
    this.action = null;
    this.postedBy = null;
    if (game.vfx) game.vfx.ring(this.x, this.y, this.def.color || '#d8fbff', 20);
  }

  spiritCommand(cmd, game, spec = null) {
    if (this.state === 'dispersed') return false;
    if (cmd === 'sweep') {
      if (this.state === 'heel') {
        const foe = game.opponentOf(this.owner);
        // A launched foe is met in the air: this is Spirit Catch.
        if (foe && !foe.grounded && foe.y > 16) this.startCatch(game);
        else this.startSweep(game);
        return true;
      }
      if (this.state === 'posted' && this.postedBy === 'post') return this.startPostStrike(game);
      if (this.state === 'sent' || this.state === 'posted') {
        if (this.hitDone || this.pathDone || this.state === 'posted') {
          this.startReturnSlash(game);
          return true;
        }
      }
      return false;
    }
    if (cmd === 'post') {
      if (this.state === 'heel') {
        this.startPost(game, !spec || spec.auto !== false);
        return true;
      }
      this.startRecall(game);
      return true;
    }
    if (cmd === 'recall') {
      if (this.state === 'heel') return false;
      this.startRecall(game);
      return true;
    }
    return false;
  }

  updateSpirit(game) {
    const d = this.def;
    if (this.flash > 0) this.flash = Math.max(0, this.flash - 0.12);
    if (this.attackCd > 0) this.attackCd--;
    const owner = this.owner;
    if (owner.state === 'ko' || owner.state === 'knockdown') {
      if (this.state !== 'heel') this.snapHeel();
      return;
    }
    this.stateFrame++;
    if (this.age % 3 === 0) profileEvent(game, owner, 'phantomTick', { fam: this });
    const foe = game.opponentOf(owner);

    if (this.state === 'heel') {
      const h = this.heelTarget();
      this.moveToward(h.x, h.y, d.speed || 7);
      this.facing = owner.facing;
      return;
    }

    if (this.state === 'sent') {
      if (this.sentKind === 'sweep') {
        if (!this.pathDone) {
          const dist = this.moveToward(this.targetX, this.targetY, d.sweepSpeed || 9);
          if (dist < 2) this.pathDone = true;
        }
        const start = d.sweepStart === undefined ? 4 : d.sweepStart;
        const active = d.sweepActive === undefined ? 10 : d.sweepActive;
        if (!this.hitDone && this.stateFrame >= start && this.stateFrame <= start + active) {
          const box = { x: this.x - 24, y: this.y - 24, w: 48, h: 48 };
          if (this.spiritHit(game, this.hitDef('sweep'), box)) this.hitDone = true;
        }
        if (this.pathDone) {
          this.state = 'posted';
          this.postedBy = 'sweep';
          this.stateFrame = 0;
          this.action = null;
          this.anchorX = this.x;
          this.anchorY = this.y;
        }
      } else if (this.sentKind === 'catch') {
        if (foe) {
          this.targetX = foe.x;
          this.targetY = Math.max(20, foe.y + 42);
        }
        const dist = this.moveToward(this.targetX, this.targetY, d.catchSpeed || 15);
        if (!this.hitDone && (dist < 26 || this.stateFrame >= 18)) {
          const box = { x: this.x - 26, y: this.y - 26, w: 52, h: 52 };
          if (this.spiritHit(game, this.hitDef('catch'), box)) this.hitDone = true;
        }
        if (this.hitDone || this.stateFrame >= 26) {
          if (this.hitDone) {
            this.state = 'posted';
            this.postedBy = 'catch';
            this.stateFrame = 0;
            this.action = null;
            this.anchorX = this.x;
            this.anchorY = this.y;
          } else {
            this.startRecall(game);
          }
        }
      }
      return;
    }

    if (this.state === 'posted') {
      this.x = this.anchorX + Math.sin(this.age * 0.05) * 1.5;
      this.y = this.anchorY + Math.sin(this.age * 0.08) * 2;
      if (this.postedBy === 'post') {
        if (this.action) {
          this.action.frame++;
          const start = d.postStartup === undefined ? 12 : d.postStartup;
          const active = d.postActive === undefined ? 4 : d.postActive;
          const recovery = d.postRecovery === undefined ? 18 : d.postRecovery;
          if (!this.action.hitDone && this.action.frame >= start && this.action.frame < start + active) {
            const box = { x: this.x - 20, y: 0, w: 40, h: Math.max(60, this.y + 40) };
            if (this.spiritHit(game, this.hitDef('post'), box)) this.action.hitDone = true;
          }
          if (this.action.frame >= start + active + recovery) this.action = null;
        } else if (this.autoStrike !== false && this.attackCd <= 0 && foe && foe.state !== 'ko') {
          const range = d.autoRange === undefined ? 60 : d.autoRange;
          if (Math.abs(foe.x - this.x) <= range) this.startPostStrike(game);
        }
      }
      return;
    }

    if (this.state === 'returning') {
      if (this.action && this.action.kind === 'return') {
        this.action.frame++;
        const start = d.returnStartup === undefined ? 4 : d.returnStartup;
        const active = d.returnActive === undefined ? 8 : d.returnActive;
        if (!this.action.hitDone && this.action.frame >= start && this.action.frame < start + active) {
          const box = { x: this.x - 28, y: this.y - 30, w: 56, h: 60 };
          if (this.spiritHit(game, this.hitDef('return'), box)) this.action.hitDone = true;
        }
      }
      const h = this.heelTarget();
      const dist = this.moveToward(h.x, h.y, d.returnSpeed || 12);
      this.facing = owner.facing;
      if (dist < 8) {
        this.state = 'heel';
        this.stateFrame = 0;
        this.action = null;
        this.postedBy = null;
      }
      return;
    }

    if (this.state === 'dispersed') {
      this.timer--;
      if (this.timer <= 0) {
        this.pips = this.maxPips;
        this.snapHeel();
        if (game.vfx) {
          game.vfx.ring(this.x, this.y, d.trim || '#ffd6e7', 36);
          game.vfx.text(this.x, this.y + 26, 'SPIRIT BACK', 14, d.trim || '#ffd6e7');
        }
      }
    }
  }

  update(game) {
    this.age++;
    if (this.kind === 'spirit') {
      this.updateSpirit(game);
      return;
    }
    // A KO ends the show: the dolls go limp instead of hitting a beaten foe.
    if (this.owner.state === 'ko') return;
    const fromX = this.x;
    const fromY = this.y;
    if (this.flash > 0) this.flash = Math.max(0, this.flash - 0.12);
    if (this.cooldown > 0) this.cooldown--;
    if (this.poseTimer > 0 && --this.poseTimer === 0) this.pose = null;
    const foe = game.opponentOf(this.owner);
    this.foeAir = !!foe && foe.y > 20;
    const a = this.def.attack;

    // A swing runs startup, active and recovery on its own clock.
    if (this.swing >= 0) {
      this.swing++;
      if (this.swing === a.startup) this.strike(game);
      if (this.swing >= a.startup + a.active + a.recovery) this.swing = -1;
    }

    let tx;
    let ty;
    if (this.mode === 'stay') {
      tx = this.anchorX;
      ty = this.anchorY;
    } else if (this.mode === 'attack' && foe) {
      // Close in on the far side of the foe, so the doll and Alice pinch.
      const side = foe.x >= this.owner.x ? 1 : -1;
      this.facing = side;
      tx = foe.x - side * 34;
      ty = Math.max(28, foe.y + 44);
    } else {
      const back = -this.owner.facing;
      this.facing = this.owner.facing;
      tx = this.owner.x + back * (this.def.followDist + this.slot * this.def.spread);
      ty = this.owner.y + this.def.floatY + this.slot * 8;
    }

    // Ease toward the spot at a fixed speed. A doll never teleports unless a
    // command says so, so its path is readable.
    const dx = tx - this.x;
    const dy = ty - this.y;
    const d = Math.hypot(dx, dy);
    if (d > 1) {
      const step = Math.min(this.def.speed, d);
      this.x += (dx / d) * step;
      this.y += (dy / d) * step;
    }
    if (this.y < 4) this.y = 4;

    // Attack mode keeps swinging on a cooldown, so two dolls make real pressure.
    if (this.mode === 'attack' && this.swing < 0 && this.cooldown <= 0 && foe && foe.state !== 'ko') {
      const near = Math.abs(foe.x - this.x) < a.range && Math.abs(foe.y + 44 - this.y) < 52;
      if (near) {
        this.swing = 0;
        this.swingCount++;
        this.cooldown = a.cooldown;
        game.vfx.ring(this.x, this.y, this.def.trim, 16);
        sfx.dollStrike();
      }
    }
    this.moving = Math.hypot(this.x - fromX, this.y - fromY) > 0.4;
  }
}

function aabb(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

// Call one doll. The lowest free slot decides where it floats.
export function spawnFamiliar(owner, game) {
  const def = familiarDef(owner);
  if (!def) return null;
  if ((owner.familiars || []).length >= def.max) return null;
  if (owner.dollCooldown > 0) return null;
  const used = new Set((owner.familiars || []).map((d) => d.slot));
  let slot = 0;
  while (used.has(slot)) slot++;
  if (!owner.familiars) owner.familiars = [];
  const fam = new Familiar(owner, def, slot);
  owner.familiars.push(fam);
  game.vfx.ring(fam.x, fam.y, def.trim, 28);
  game.vfx.burst(fam.x, fam.y, 10, def.color);
  game.vfx.text(fam.x, fam.y + 34, def.callText || 'DOLL OUT', 14, def.trim);
  sfx.dollCall();
  return fam;
}

// Put the opening dolls on the field at the start of a round.
export function seedFamiliars(fighter) {
  const def = familiarDef(fighter);
  fighter.familiars = [];
  fighter.dollCooldown = 0;
  if (!def) return;
  for (let i = 0; i < def.start; i++) {
    const fam = new Familiar(fighter, def, i);
    fighter.familiars.push(fam);
  }
}

function nearest(owner, x) {
  const list = owner.familiars || [];
  let best = null;
  let bestD = Infinity;
  for (const d of list) {
    if (d.dead) continue;
    const dist = Math.abs(d.x - x);
    if (dist < bestD) {
      bestD = dist;
      best = d;
    }
  }
  return best;
}

function commandAll(owner, mode) {
  for (const d of owner.familiars || []) {
    if (d.dead) continue;
    d.mode = mode;
    if (mode === 'stay') {
      d.anchorX = d.x;
      d.anchorY = d.y;
    }
    d.swing = -1;
  }
}

// One move field drives the whole doll toolkit. `spec.act` names the command:
//   summon  call a doll, or send the pair forward when both are already out
//   attack  send every doll at the foe
//   stay    hold this spot and attack anything in range
//   follow  come back to Alice
//   lift    snap a doll above her, for the anti-air
//   swap    trade places with a doll (the cross-up)
//   pincer  put a doll behind the foe
//   volley  every doll fires the move's projectile
export function doDollAction(owner, spec, game) {
  if (!spec || !spec.act) return false;
  const def = familiarDef(owner);
  if (!def) return false;
  const alive = (owner.familiars || []).filter((d) => !d.dead);
  if (def.kind === 'spirit') {
    const d = alive.find((x) => x.kind === 'spirit');
    if (!d) return false;
    return d.spiritCommand(spec.act, game, spec);
  }
  switch (spec.act) {
    case 'summon': {
      if (spawnFamiliar(owner, game)) return true;
      // Both dolls are out (or one is on cooldown): the button becomes a command.
      commandAll(owner, 'attack');
      game.vfx.text(owner.x, 122, 'SEND', 16, def.trim);
      return true;
    }
    case 'attack':
      commandAll(owner, 'attack');
      game.vfx.text(owner.x, 122, alive.length ? 'DOLLS ATTACK' : 'NO DOLLS', 14, def.trim);
      if (alive.length) sfx.dollSend();
      return true;
    case 'stay':
      commandAll(owner, 'stay');
      return true;
    case 'follow':
      commandAll(owner, 'follow');
      return true;
    case 'lift': {
      const d = nearest(owner, owner.x);
      if (!d) return false;
      d.x = owner.x + owner.facing * 10;
      d.y = 118;
      d.mode = 'attack';
      d.swing = -1;
      d.pose = 'launcher';
      d.poseTimer = 40;
      game.vfx.ring(d.x, d.y, def.trim, 30);
      sfx.dollSend();
      return true;
    }
    case 'swap': {
      const d = nearest(owner, owner.x);
      if (!d) return false;
      const from = owner.x;
      const dollX = d.x;
      owner.x = clamp(dollX, 60, game.stage.width - 60);
      d.x = from;
      d.y = Math.max(20, d.y);
      d.mode = 'stay';
      d.anchorX = d.x;
      d.anchorY = d.y;
      d.swing = -1;
      owner.snapshotPos();
      game.vfx.ring(from, 52, def.color, 40);
      game.vfx.ring(dollX, 52, def.trim, 40);
      game.vfx.burst(dollX, 52, 14, '#ffffff');
      game.vfx.text(owner.x, 122, 'SWAP', 16, def.trim);
      sfx.special('warp', owner);
      return true;
    }
    case 'pincer': {
      const foe = game.opponentOf(owner);
      const d = nearest(owner, owner.x);
      if (!d || !foe) return false;
      const side = foe.x >= owner.x ? 1 : -1;
      d.x = foe.x + side * 40;
      d.y = Math.max(30, foe.y + 44);
      d.mode = 'attack';
      d.cooldown = 0;
      d.swing = -1;
      game.vfx.ring(d.x, d.y, def.trim, 34);
      return true;
    }
    case 'volley': {
      const p = spec.projectile;
      if (!p) return false;
      let fired = 0;
      for (const d of alive) {
        const dir = foeFacing(d, game);
        d.facing = dir;
        d.swing = 0;
        d.swingCount++;
        d.pose = 'attack2';
        d.poseTimer = 20;
        d.cooldown = def.attack.cooldown;
        game.spawnShot(owner, { ...p, absX: d.x + dir * 8, absY: d.y });
        fired++;
      }
      // A pack may let her throw one needle herself when no doll is up.
      if (!fired && spec.fallback) {
        game.spawnShot(owner, p);
        fired = 1;
      }
      if (!fired) game.vfx.text(owner.x, 122, 'NO DOLLS', 14, def.trim);
      return fired > 0;
    }
    default:
      return false;
  }
}

function foeFacing(fam, game) {
  const foe = game.opponentOf(fam.owner);
  if (!foe) return fam.facing;
  return foe.x >= fam.x ? 1 : -1;
}

export function updateFamiliars(game, frozen = false) {
  if (frozen || game.cinematic) return;
  for (const f of [game.p1, game.p2]) {
    if (!f || !f.familiars) continue;
    for (const d of [...f.familiars]) {
      if (!d.dead) d.update(game);
    }
  }
}

export function drawFamiliars(game, g) {
  for (const f of [game.p1, game.p2]) {
    if (!f || !f.familiars) continue;
    for (const d of [...f.familiars]) {
      if (d.dead) continue;
      if (d.kind === 'spirit' && game.cinematic) continue;
      drawMinion(g, d);
    }
  }
}
