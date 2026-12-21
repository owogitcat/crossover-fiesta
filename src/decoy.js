// Generic illusion decoy. Driven by `decoy` in character.json and by
// `spawnDecoy` on a move. A pack without that data never creates one.
//
//   "decoy": {
//     "max": 1, "walkSpeed": 1.6, "life": 180, "xOffset": 26, "w": 26, "h": 76,
//     "cooldown": 120, "detonateFuse": 10,
//     "blast": { "dmg": 24, "hitstun": 12, "blockstun": 10, "hitstop": 4,
//                "radius": 56, "push": 2.2, "meter": 4, "meterBlock": 2 }
//   }
//
// A move spawns one with `spawnDecoy: true` or `spawnDecoy: { kind: 'squad', clones: [...] }`.
// The decoy walks forward, pops on foe contact or a foe hit, and its blast
// uses a normal hit through wantsBlock. Owner bullets pass through it; a
// lunatic round pops it and keeps flying (pierce one object).

import { GROUND_LINE, STAGE_W, WALL } from './config.js';
import { clamp } from './util.js';
import { trace } from './debug.js';
import { profileEvent } from './vfx-profile.js';
import { wantsBlock } from './combat.js';
import { drawMirageFigure } from './mirage.js';

export function decoyDef(char) {
  const d = char && char.decoy;
  return d && typeof d === 'object' ? d : null;
}

function aabb(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function liveDecoy(game, owner, kind = 'decoy') {
  for (const d of (game && game.decoys) || []) {
    if (!d.dead && d.owner === owner && d.kind === kind) return d;
  }
  return null;
}

function captureFrame(owner) {
  const spr = owner && owner.char && owner.char.sprites;
  if (!spr || !spr.anims) return null;
  const anim = spr.anims.idle || spr.anims.walk || spr.anims[Object.keys(spr.anims)[0]];
  if (!anim || !anim.length) return null;
  return anim[0];
}

function decoyBox(d) {
  return { x: d.x - d.w / 2, y: d.y, w: d.w, h: d.h };
}

export function spawnDecoy(game, owner, spec, ext = {}) {
  const def = decoyDef(owner.char);
  if (!def || !game) return null;
  if (!game.decoys) game.decoys = [];
  const s = spec && typeof spec === 'object' ? spec : {};
  const kind = s.kind || 'decoy';
  const facing = owner.facing;
  const base = {
    owner,
    facing,
    age: 0,
    y: 0,
    dead: false,
    fuse: 0,
    detonating: false,
    frame: captureFrame(owner),
    spr: owner.char.sprites || null,
    palette: owner.palette || 0,
    kind,
  };
  if (kind === 'squad') {
    const clones = Array.isArray(s.clones) && s.clones.length ? s.clones : [
      { dx: 48, angle: 0 },
      { dx: 96, angle: 1 },
      { dx: 144, angle: -1 },
    ];
    const vol = s.volley || {};
    const made = [];
    for (let i = 0; i < clones.length; i++) {
      const c = clones[i] || {};
      const count = c.count === undefined ? (vol.count === undefined ? 3 : vol.count) : c.count;
      const every = c.every === undefined ? (vol.every === undefined ? 14 : vol.every) : c.every;
      const delay = c.delay === undefined ? i * 8 : c.delay;
      const dx = c.dx === undefined ? 48 + i * 48 : c.dx;
      const vdef = {
        kind: vol.kind || 'bullet',
        speed: (c.speed === undefined ? (vol.speed === undefined ? 5.4 : vol.speed) : c.speed),
        vy: (c.vy === undefined ? (vol.vy === undefined ? 0 : vol.vy) : c.vy),
        w: vol.w || 16,
        h: vol.h || 6,
        dmg: c.dmg === undefined ? (vol.dmg === undefined ? 22 : vol.dmg) : c.dmg,
        hitstun: vol.hitstun || 14,
        blockstun: vol.blockstun || 10,
        hitstop: vol.hitstop || 5,
        guard: vol.guard || 'mid',
        push: vol.push || 2.2,
        life: vol.life || 120,
        color: vol.color || (owner.char.theme && owner.char.theme.glow) || '#ff5a6e',
        cue: vol.cue || 'energy',
        unique: 'clone:' + i,
      };
      const d = {
        ...base,
        kind: 'clone',
        id: 'clone' + i,
        x: owner.x + facing * dx,
        spawnY: c.spawnY === undefined ? (vol.spawnY === undefined ? 60 : vol.spawnY) : c.spawnY,
        w: def.w || 26,
        h: def.h || 76,
        life: c.life || s.life || 150,
        delay,
        next: delay,
        every,
        left: count,
        vdef,
        cooldown: 0,
        alpha: 0.5,
      };
      game.decoys.push(d);
      made.push(d);
    }
    profileEvent(game, owner, 'decoySpawn', { x: owner.x + facing * 60, y: 40, dir: facing, squad: true });
    trace.log('DECOY', `SQUAD SPAWN ${made.length} CLONES`);
    return made;
  }
  const dx = s.dx === undefined ? (def.xOffset === undefined ? 26 : def.xOffset) : s.dx;
  const d = {
    ...base,
    id: 'decoy',
    x: clamp(owner.x + facing * dx, WALL + 20, STAGE_W - WALL - 20),
    w: def.w || 26,
    h: def.h || 76,
    life: s.life || def.life || 180,
    speed: (s.walkSpeed === undefined ? (def.walkSpeed === undefined ? 1.6 : def.walkSpeed) : s.walkSpeed) * facing,
    detonateFuse: def.detonateFuse === undefined ? 10 : def.detonateFuse,
    cooldown: def.cooldown === undefined ? 120 : def.cooldown,
    alpha: 0.52,
  };
  game.decoys.push(d);
  profileEvent(game, owner, 'decoySpawn', { x: d.x, y: 40, dir: facing, squad: false });
  trace.log('DECOY', `SPAWN X ${Math.round(d.x)} LIFE ${d.life}`);
  return d;
}

// Neutral SPECIAL with a live decoy starts the blast fuse instead of firing.
export function tryDetonate(game, f, input) {
  if (!f || !f.inputEnabled || !input || (game && game.cinematic)) return false;
  const d = liveDecoy(game, f, 'decoy');
  if (!d || d.detonating) return false;
  // Only a neutral SPECIAL detonates. Directional specials still fire, so
  // check the direction before consuming the press.
  if (input.heldDir('up') || input.heldDir('down') || input.heldDir('left') || input.heldDir('right')) return false;
  if (!input.pressed('S')) return false;
  d.detonating = true;
  d.fuse = d.detonateFuse;
  profileEvent(game, f, 'decoyFuse', { x: d.x, y: 40, dir: d.facing, fuse: d.fuse });
  trace.log('DECOY', `DETONATE FUSE ${d.fuse}`);
  return true;
}

export function popDecoy(game, d, reason = 'hit') {
  if (!d || d.dead) return;
  d.dead = true;
  const owner = d.owner;
  const def = (owner && decoyDef(owner.char)) || {};
  const blast = def.blast || {};
  if (d.cooldown) owner.decoyCd = d.cooldown;
  const foe = game && game.opponentOf ? game.opponentOf(owner) : null;
  const bx = d.x;
  const by = 42;
  if (foe && foe.state !== 'ko' && foe.invulnTimer <= 0) {
    const radius = blast.radius === undefined ? 56 : blast.radius;
    if (Math.abs(foe.x - bx) <= radius) {
      const hit = {
        dmg: blast.dmg === undefined ? 24 : blast.dmg,
        hitstun: blast.hitstun === undefined ? 12 : blast.hitstun,
        blockstun: blast.blockstun === undefined ? 10 : blast.blockstun,
        hitstop: blast.hitstop === undefined ? 4 : blast.hitstop,
        guard: blast.guard || 'mid',
        push: blast.push === undefined ? 2.2 : blast.push,
        launch: blast.launch || null,
        knockdown: !!blast.knockdown,
        stop: 'medium',
        super: false,
      };
      const blocked = wantsBlock(foe, hit, owner, game);
      if (foe.takeHit(hit, owner, blocked)) {
        if (blocked) {
          owner.gainMeter(blast.meterBlock === undefined ? 2 : blast.meterBlock);
        } else {
          owner.gainMeter(blast.meter === undefined ? 4 : blast.meter);
          if (game.registerHit) game.registerHit(owner, foe, foe.lastDamageDealt || hit.dmg);
        }
      }
    }
  }
  profileEvent(game, owner, 'decoyPop', { x: bx, y: by, dir: d.facing, reason });
  trace.log('DECOY', `POP ${reason.toUpperCase()} (${d.kind}) X ${Math.round(bx)}`);
}

export function clearDecoys(game) {
  if (!game) return;
  if (game.decoys) game.decoys.length = 0;
  for (const side of ['p1', 'p2']) {
    const f = game[side];
    if (f) f.decoyCd = 0;
  }
}

function popReason(d) {
  return d.detonating ? 'detonate' : d.reason || 'hit';
}

export function updateDecoys(game, frozen = false) {
  if (!game) return;
  const list = game.decoys;
  if (!list || !list.length) return;
  if (game.cinematic) {
    list.length = 0;
    return;
  }
  const p1 = game.p1;
  const p2 = game.p2;
  for (let i = list.length - 1; i >= 0; i--) {
    const d = list[i];
    if (d.dead) {
      list.splice(i, 1);
      continue;
    }
    const owner = d.owner;
    const foe = owner === p1 ? p2 : p1;
    if (!owner || owner.state === 'ko') {
      popDecoy(game, d, 'owner');
      list.splice(i, 1);
      continue;
    }
    if (frozen) continue;
    d.age++;
    if (d.detonating) {
      d.fuse--;
      if (d.fuse <= 0) {
        popDecoy(game, d, 'detonate');
        list.splice(i, 1);
        continue;
      }
    }
    if (d.kind === 'decoy') {
      if (!d.detonating) {
        d.x += d.speed;
        if (d.x <= WALL + 12 || d.x >= STAGE_W - WALL - 12) {
          popDecoy(game, d, 'expire');
          list.splice(i, 1);
          continue;
        }
      }
      if (!d.detonating && d.age >= d.life) {
        popDecoy(game, d, 'expire');
        list.splice(i, 1);
        continue;
      }
      // Foe touch pops it.
      if (!d.detonating && foe && foe.state !== 'ko' && aabb(decoyBox(d), foe.hurtbox())) {
        popDecoy(game, d, 'touch');
        list.splice(i, 1);
        continue;
      }
    } else if (d.kind === 'clone') {
      if (d.age >= d.life && d.left <= 0) {
        d.dead = true;
        list.splice(i, 1);
        continue;
      }
      if (d.age >= d.next && d.left > 0) {
        d.left--;
        d.next += d.every;
        const vd = { ...d.vdef, offsetX: 0, absX: d.x + d.facing * 14, absY: d.spawnY, vy: d.vdef.vy };
        if (game.spawnShot) game.spawnShot(owner, vd);
        else game.spawnProjectile(owner, vd);
        profileEvent(game, owner, 'shot', { x: d.x + d.facing * 14, y: d.spawnY, dir: d.facing, def: vd, clone: true });
        trace.log('DECOY', `CLONE ${d.id} FIRE LEFT ${d.left}`);
        if (d.left <= 0) d.age = Math.max(d.age, d.life - 12);
      }
    }
    // A foe swing pops it.
    if (foe && foe.state === 'attack' && foe.move && foe.move.dmg > 0 && typeof foe.activeHit === 'function') {
      const swing = foe.activeHit();
      if (swing && swing.dmg > 0 && aabb(foe.boxToWorld(swing.box), decoyBox(d))) {
        popDecoy(game, d, 'struck');
        list.splice(i, 1);
        continue;
      }
    }
    // Incoming projectiles: a foe shot is consumed. Owner bullets pass through
    // unless they are lunatic rounds, which pop the decoy and keep going.
    let popped = false;
    for (const p of game.projectiles || []) {
      if (p.dead || !p.def || !(p.def.dmg > 0)) continue;
      if (!aabb(p.box(), decoyBox(d))) continue;
      if (p.owner === owner) {
        if (!p.def.lunatic) continue;
        popDecoy(game, d, 'pierce');
        popped = true;
        break;
      }
      if (!p.pierce) p.dead = true;
      popDecoy(game, d, 'shot');
      popped = true;
      break;
    }
    if (popped) list.splice(i, 1);
  }
}

export function drawDecoysWorld(g, game) {
  const list = game && game.decoys;
  const t = game.frame || 0;
  if (!list || !list.length) return;
  for (const d of list) {
    if (d.dead) continue;
    const color = (d.owner && d.owner.char.theme && d.owner.char.theme.glow) || '#ff5a7a';
    const edge = (d.owner && d.owner.char.theme && d.owner.char.theme.accent) || '#ffd6e7';
    const fuse = d.detonating ? 1 - d.fuse / Math.max(1, d.detonateFuse || 10) : 0;
    drawMirageFigure(g, {
      frame: d.frame,
      spr: d.spr,
      palette: d.palette,
      x: d.x,
      y: 0,
      facing: d.facing,
      t: t + (d.kind === 'clone' ? (d.id.charCodeAt(5) || 0) * 9 : 0),
      alpha: d.alpha,
      scale: 1,
    });
    // Ripple rings at the feet.
    g.save();
    g.globalAlpha = 0.35 + 0.15 * Math.sin(t * 0.2);
    g.strokeStyle = edge;
    g.lineWidth = 1;
    const rr = 22 + ((t * 0.7) % 14);
    g.beginPath();
    g.ellipse(d.x, GROUND_LINE - 2, rr, rr * 0.26, 0, 0, Math.PI * 2);
    g.stroke();
    // Red-violet edge light.
    g.globalAlpha = 0.22;
    g.fillStyle = color;
    g.beginPath();
    g.ellipse(d.x, GROUND_LINE - 42, 20, 44, 0, 0, Math.PI * 2);
    g.fill();
    if (d.detonating) {
      g.globalAlpha = 0.55 + 0.35 * Math.sin(t * 1.4);
      g.strokeStyle = '#ff3344';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(d.x, GROUND_LINE - 44, 30 - fuse * 16, 0, Math.PI * 2);
      g.stroke();
    }
    g.restore();
  }
  // Timer ring at the owner's feet while her decoy is live.
  for (const f of [game.p1, game.p2]) {
    if (!f) continue;
    const d = liveDecoy(game, f, 'decoy');
    if (!d) continue;
    const k = clamp(d.age / Math.max(1, d.life), 0, 1);
    const px = Math.round(f.x);
    const py = GROUND_LINE - 2;
    g.save();
    g.strokeStyle = (f.char.theme && f.char.theme.glow) || '#ff5a7a';
    g.globalAlpha = 0.85;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(px, py, 20, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - k));
    g.stroke();
    g.globalAlpha = 0.3;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 1;
    g.beginPath();
    g.arc(px, py, 24, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }
}
