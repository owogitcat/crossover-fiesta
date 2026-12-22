// Generic timed field entity (move.field). One field is centered where the
// foe stood when it was cast. Inside it the foe is slowed, jumps lower, and
// takes small damage ticks with no stun. The owner's projectiles inside gain
// bonus damage. Everything comes from the move's data block:
//
//   "field": { "frames": 150, "radius": 105, "slow": 0.6, "jumpMul": 0.75,
//              "tickEvery": 20, "tickDmg": 6, "noStun": true,
//              "projDmgMul": 1.15, "bookY": 106, "colors": {...} }

import { GROUND_LINE } from './config.js';

export function ensureFields(game) {
  if (!Array.isArray(game.fields)) game.fields = [];
  return game.fields;
}

export function spawnField(game, owner, def, x) {
  const list = ensureFields(game);
  const f = {
    owner,
    x,
    y: 0,
    def,
    frames: def.frames === undefined ? 150 : def.frames,
    radius: def.radius === undefined ? 105 : def.radius,
    slow: def.slow === undefined ? 0.4 : def.slow,
    jumpMul: def.jumpMul === undefined ? 0.75 : def.jumpMul,
    tickEvery: def.tickEvery === undefined ? 20 : def.tickEvery,
    tickDmg: def.tickDmg === undefined ? 6 : def.tickDmg,
    projDmgMul: def.projDmgMul === undefined ? 1.15 : def.projDmgMul,
    age: 0,
    nextTick: def.tickEvery === undefined ? 20 : def.tickEvery,
    done: false,
    tickCount: 0,
    inside: false,
  };
  list.push(f);
  if (game && game.vfx) {
    const c = (def.colors && def.colors.violet) || '#b07cff';
    game.vfx.ring(x, 30, c, 70);
    game.vfx.ring(x, 30, '#fff0ff', 40);
    game.vfx.burst(x, 30, 18, c);
  }
  if (game && game.camera && game.camera.shake) game.camera.shake(3, 8);
  return f;
}

export function fieldContains(fld, x, y = 0) {
  if (!fld || fld.done) return false;
  const top = (fld.def && fld.def.height) || 200;
  return Math.abs(x - fld.x) <= fld.radius && y <= top;
}

export function activeFields(game) {
  return (game && game.fields) || [];
}

// Walk speed multiplier for a fighter inside any field that is not hers.
export function fieldWalkMul(f, game) {
  let mul = 1;
  for (const fld of activeFields(game)) {
    if (fld.done || fld.owner === f) continue;
    if (fieldContains(fld, f.x, f.y || 0)) mul *= fld.slow;
  }
  return mul;
}

// Jump velocity multiplier for a fighter inside a field.
export function fieldJumpMul(f, game) {
  let mul = 1;
  for (const fld of activeFields(game)) {
    if (fld.done || fld.owner === f) continue;
    if (fieldContains(fld, f.x, f.y || 0)) mul *= fld.jumpMul;
  }
  return mul;
}

// Damage multiplier for a projectile inside its owner's field.
export function fieldProjMul(proj, game) {
  let mul = 1;
  if (!proj || !proj.owner) return mul;
  for (const fld of activeFields(game)) {
    if (fld.done || fld.owner !== proj.owner) continue;
    if (fieldContains(fld, proj.x, proj.y || 0)) mul *= fld.projDmgMul;
  }
  return mul;
}

export function updateFields(game, frozen = false) {
  const list = ensureFields(game);
  if (!list.length) return;
  for (const fld of list) {
    if (fld.done) continue;
    const foe = game.opponentOf ? game.opponentOf(fld.owner) : null;
    fld.inside = !!(foe && foe.state !== 'ko' && fieldContains(fld, foe.x, foe.y || 0));
    if (frozen) continue;
    fld.age++;
    if (fld.age > fld.frames) {
      fld.done = true;
      if (game.vfx) game.vfx.ring(fld.x, 24, (fld.def.colors && fld.def.colors.violet) || '#b07cff', 46);
      continue;
    }
    fld.nextTick--;
    if (fld.nextTick <= 0) {
      fld.nextTick = Math.max(1, fld.tickEvery);
      if (fld.inside && foe) {
        // Small tick with no stun and no hit-stop. It can still finish a round.
        const dmg = Math.max(1, Math.round(fld.tickDmg));
        const before = foe.health;
        foe.health = Math.max(0, foe.health - dmg);
        const dealt = before - foe.health;
        fld.tickCount++;
        if (dealt > 0) {
          foe.dotDamageTaken = (foe.dotDamageTaken || 0) + dealt;
          if (foe.flash < 0.4) foe.flash = 0.4;
          if (game.stats) game.stats.damage = (game.stats.damage || 0) + dealt;
          if (fld.owner) fld.owner.lastDamageDealt = dealt;
        }
        if (game.vfx) {
          const c = (fld.def.colors && fld.def.colors.pink) || '#ff9ad5';
          game.vfx.text(foe.x, (foe.y || 0) + 118, `${dmg}`, 13, c);
          game.vfx.burst(foe.x, (foe.y || 0) + 48, 4, c);
        }
        if (foe.health <= 0 && foe.knockOut) foe.knockOut(fld.owner);
      }
    }
  }
  game.fields = list.filter((fld) => !fld.done);
}

export function clearFields(game) {
  if (game) game.fields = [];
}

// Visible cosmic vortex: a purple-magenta spiral disc on the floor with an
// inner ring and orbiting star motes (procedural, frame-counter driven).
export function drawFields(g, game) {
  const list = activeFields(game);
  if (!list.length) return;
  const frame = (game && game.frame) || 0;
  for (const fld of list) {
    if (fld.done) continue;
    const col = fld.def.colors || {};
    const violet = col.violet || '#8b4fe0';
    const pink = col.pink || '#ff6ad5';
    const deep = col.deep || '#2a1466';
    const core = col.core || '#fff0ff';
    const left = Math.max(0, fld.x - fld.radius);
    const right = Math.min(game.stage ? game.stage.width : 1280, fld.x + fld.radius);
    const life = 1 - fld.age / Math.max(1, fld.frames);
    const fade = Math.min(1, fld.age / 8) * Math.min(1, life * 4 + 0.2);
    g.save();
    g.globalCompositeOperation = 'lighter';
    // Floor disc.
    for (let i = 0; i < 3; i++) {
      const k = 1 - i * 0.3;
      g.globalAlpha = (0.16 + i * 0.08) * fade;
      g.fillStyle = i === 0 ? deep : i === 1 ? violet : pink;
      g.beginPath();
      g.ellipse(fld.x, GROUND_LINE - 2, fld.radius * k, 18 * k * (0.9 + 0.1 * Math.sin(frame * 0.1 + i)), 0, 0, Math.PI * 2);
      g.fill();
    }
    // Spiraling arms.
    g.lineWidth = 1.6;
    for (let arm = 0; arm < 3; arm++) {
      g.strokeStyle = arm % 2 ? pink : core;
      g.globalAlpha = 0.5 * fade;
      g.beginPath();
      for (let s = 0; s <= 22; s++) {
        const u = s / 22;
        const rr = fld.radius * (0.12 + 0.88 * u);
        const a = frame * 0.05 + arm * 2.1 + u * 4.2;
        const x = fld.x + Math.cos(a) * rr;
        const y = GROUND_LINE - 6 - Math.sin(a) * rr * 0.22 - u * 10;
        if (s === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    }
    // Star motes orbiting the column.
    for (let i = 0; i < 12; i++) {
      const ph = frame * 0.045 + i * 0.5236;
      const rr = fld.radius * (0.35 + 0.55 * ((i * 37) % 10) / 10);
      const x = fld.x + Math.cos(ph + i) * rr;
      const h = 10 + ((i * 53) % 80) + Math.sin(frame * 0.08 + i) * 8;
      const y = GROUND_LINE - 6 - h * 0.5 - Math.sin(ph) * rr * 0.12;
      g.globalAlpha = (0.4 + 0.4 * Math.sin(frame * 0.3 + i)) * fade;
      g.fillStyle = i % 2 ? core : pink;
      g.beginPath();
      g.arc(x, y, 1.3, 0, Math.PI * 2);
      g.fill();
    }
    // Top rim ring showing the full height of the well.
    g.globalAlpha = 0.3 * fade;
    g.strokeStyle = violet;
    g.lineWidth = 1.2;
    g.beginPath();
    g.ellipse(fld.x, GROUND_LINE - 96, fld.radius * 0.7, 12, 0, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }
}
