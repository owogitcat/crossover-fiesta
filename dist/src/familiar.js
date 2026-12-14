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
// doll below draws instead.
function drawMinionArt(g, fam) {
  const spr = fam.sprites;
  if (!spr || !spr.anims) return false;
  const list = spr.anims[minionAnim(fam)] || spr.anims.idle;
  if (!list || !list.length) return false;
  const sc = spr.scale || 1;
  const fps = list[0].fps || 10;
  const f = list[Math.min(list.length - 1, Math.floor((fam.age * fps) / 60) % list.length)];
  const px = Math.round(fam.drawX === undefined ? fam.x : fam.drawX);
  const py = GROUND_LINE - Math.round(fam.drawY === undefined ? fam.y : fam.drawY);
  const bob = Math.sin((fam.age + fam.bob) * 0.09) * 2;
  const piv = f.pivot || spr.pivot || [f.sw / 2, f.sh / 2];
  g.save();
  g.translate(px, py + bob);
  if (spr.flip !== false) g.scale(fam.facing || 1, 1);
  g.imageSmoothingEnabled = true;
  // A hit lights the art up for a moment. A browser without filter support
  // simply skips the tint; the hit ring still shows.
  if (fam.flash > 0.4) g.filter = 'brightness(2.6)';
  g.drawImage(f.img, f.sx, f.sy, f.sw, f.sh, -piv[0] * sc, -piv[1] * sc, f.sw * sc, f.sh * sc);
  g.restore();
  return true;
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

// Draw the doll: its own art when the pack ships it, else a small floating
// figure in the pack's blue and gold, drawn with whole-pixel parts.
function drawMinion(g, fam) {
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
  const body = flash ? '#ffffff' : blue;
  const shade = flash ? '#ffffff' : deep;

  g.save();
  g.translate(px, py + bob);
  g.scale(dir, 1);
  g.translate(lean, 0);
  // A gold seam down the dress, then the dress itself: narrow shoulders, wide hem.
  g.fillStyle = dark;
  g.beginPath();
  g.moveTo(-7, -22);
  g.lineTo(7, -22);
  g.lineTo(12, -2);
  g.lineTo(-12, -2);
  g.closePath();
  g.fill();
  g.fillStyle = body;
  g.beginPath();
  g.moveTo(-5, -21);
  g.lineTo(5, -21);
  g.lineTo(9, -4);
  g.lineTo(-9, -4);
  g.closePath();
  g.fill();
  // Gold hem and sash.
  g.fillStyle = gold;
  g.fillRect(-10, -5, 20, 2);
  g.fillRect(-6, -17, 12, 2);
  // Legs under the hem.
  g.fillStyle = dark;
  g.fillRect(-5, -3, 3, 4);
  g.fillRect(2, -3, 3, 4);
  // Arms: they reach forward when the doll winds up a strike.
  g.fillStyle = shade;
  g.fillRect(-8, -19, 3, 10);
  g.fillRect(5 + Math.round(cinch * 6), -20, 3, 9);
  // Head, with a gold ribbon and two dark eyes.
  g.fillStyle = dark;
  g.fillRect(-8, -37, 17, 17);
  g.fillStyle = flash ? '#ffffff' : '#f5eeea';
  g.fillRect(-6, -36, 13, 14);
  g.fillStyle = dark;
  g.fillRect(-3, -31, 2, 2);
  g.fillRect(2, -31, 2, 2);
  g.fillStyle = gold;
  g.fillRect(-9, -38, 19, 3);
  g.fillRect(-7, -42, 4, 5);
  g.fillRect(3, -41, 4, 4);
  // A collar bone of gold thread.
  g.fillStyle = gold;
  g.fillRect(-5, -21, 10, 1);
  g.restore();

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

  update(game) {
    this.age++;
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
  game.vfx.text(fam.x, fam.y + 34, 'DOLL OUT', 14, def.trim);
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
    for (const d of [...f.familiars]) if (!d.dead) drawMinion(g, d);
  }
}
