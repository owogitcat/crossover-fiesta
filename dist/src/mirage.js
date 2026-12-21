// Generic decoy copies, driven by a pack's `mirages` block.
//
// A mirage is a frozen copy of the owner's pose. It has no hurtbox, so shots
// pass through it. A melee hitbox that touches it shatters it into petals.
// A connected normal makes one live mirage echo a small delayed slash. The
// pack may also let a move snap the owner to the copy.
//
// Nothing here names a character. A pack without `mirages` pays one empty
// array check per frame.

import { GROUND_LINE, STAGE_W, WALL } from './config.js';
import { clamp } from './util.js';
import { wantsBlock } from './combat.js';
import { trace } from './debug.js';
import { profileEvent } from './vfx-profile.js';
import { artFor } from './character.js';

const DEFAULTS = {
  lifetime: 60,
  max: 2,
  echoDelay: 14,
  echoScale: 0.2,
  snap: { move: 'SNAP', window: 30, invuln: 4 },
  cooldownMove: '412S',
  cooldown: 45,
};

export function mirageDef(char) {
  const raw = char && char.mirages;
  if (!raw) return null;
  const out = { ...DEFAULTS, ...raw };
  out.snap = { ...DEFAULTS.snap, ...(raw.snap || {}) };
  out.max = Math.max(1, Math.round(out.max));
  out.lifetime = Math.max(1, Math.round(out.lifetime));
  return out;
}

function ensure(f) {
  if (!f.mirages) f.mirages = [];
  return f.mirages;
}

export function mirageHasType(f, type) {
  if (!f || !f.mirages) return false;
  for (const m of f.mirages) if (m.type === type) return true;
  return false;
}

function removeMirage(game, owner, m, reason) {
  const list = ensure(owner);
  const at = list.indexOf(m);
  if (at < 0) return;
  list.splice(at, 1);
  const def = mirageDef(owner.char);
  if (def && m.type === 'step' && def.cooldownMove) {
    owner.cooldowns[def.cooldownMove] = Math.max(owner.cooldowns[def.cooldownMove] || 0, def.cooldown);
  }
  if (game && game.vfx) {
    profileEvent(game, owner, 'mirageEnd', { x: m.x, y: 42, reason });
    if (reason === 'bait' || reason === 'snap') {
      game.vfx.ring(m.x, 8, '#ffd6e7', 34);
      game.vfx.ring(m.x, 8, '#ffffff', 20);
    }
  }
}

export function createMirage(game, owner, type, opts = {}) {
  const def = mirageDef(owner.char);
  if (!def) return null;
  const list = ensure(owner);
  // One copy per type. A new one replaces the old copy of that type.
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].type === type) removeMirage(game, owner, list[i], 'replace');
  }
  while (list.length >= def.max) removeMirage(game, owner, list[0], 'limit');
  const res = owner.assetFrame ? owner.assetFrame() : null;
  const m = {
    type,
    x: opts.x === undefined ? owner.x : opts.x,
    y: opts.y === undefined ? owner.y : opts.y,
    facing: opts.facing === undefined ? owner.facing : opts.facing,
    age: 0,
    life: def.lifetime,
    maxLife: def.lifetime,
    alpha: opts.alpha === undefined ? 0.72 : opts.alpha,
    scale: opts.scale === undefined ? 1 : opts.scale,
    echoed: false,
    echoAt: -1,
    echoDmg: 0,
    echoGuard: 'mid',
    frame: res ? res.frame : null,
    spr: res ? res.spr : null,
    palette: owner.palette | 0,
  };
  list.push(m);
  profileEvent(game, owner, 'mirageSpawn', { x: m.x, y: 42 });
  return m;
}

// A move may leave a copy at the spot where it starts.
export function mirageOnMoveStart(game, owner, move, id) {
  const spec = move && move.mirage;
  if (!spec) return null;
  const def = mirageDef(owner.char);
  if (!def) return null;
  const m = createMirage(game, owner, spec.type || 'step', {
    x: owner.x,
    y: owner.y,
    facing: owner.facing,
  });
  if (m && (spec.type || 'step') === 'step') {
    owner.snapWindow = def.snap.window;
    if (game && game.vfx) game.vfx.text(owner.x, 128, 'S: SNAP', 14, '#ffd6e7');
  }
  void id;
  return m;
}

// A forward dash may leave a copy, on a fixed cooldown. No random timing.
export function mirageOnDash(game, owner) {
  const def = mirageDef(owner.char);
  if (!def || !def.dash) return null;
  if (owner.mirageDashCd > 0 || mirageHasType(owner, 'dash')) return null;
  const m = createMirage(game, owner, 'dash', { x: owner.x, y: owner.y, facing: owner.facing });
  owner.mirageDashCd = Math.max(1, Math.round(def.dash.cooldown || 30));
  return m;
}

// S inside the step window: warp to the copy and start the snap slash.
export function tryMirageSnap(game, owner, input) {
  if (!owner || owner.snapWindow <= 0 || !input || !input.peek || !input.peek('S')) return false;
  const def = mirageDef(owner.char);
  if (!def) return false;
  let m = null;
  for (const c of owner.mirages || []) if (c.type === 'step') m = c;
  if (!m) return false;
  // A snap is an action, not an escape. Stun, ice, grabs and launched states
  // must keep the S press instead of warping into an attack.
  if (['hitstun', 'blockstun', 'frozen', 'grabbed', 'ko', 'launched', 'knockdown', 'seated', 'win', 'intro'].includes(owner.state)) return false;
  if (!input.pressed('S')) return false;
  const move = owner.char.moves && owner.char.moves[def.snap.move];
  if (!move) return false;
  const foe = game.opponentOf(owner);
  const from = owner.x;
  const old = { x: owner.x, y: owner.y, vx: owner.vx, vy: owner.vy, facing: owner.facing };
  owner.x = clamp(m.x, WALL + 18, STAGE_W - WALL - 18);
  owner.y = 0;
  owner.vx = 0;
  owner.vy = 0;
  owner.facing = foe ? (foe.x >= owner.x ? 1 : -1) : owner.facing;
  // Start the slash before spending the copy, so a refused snap changes nothing.
  if (!owner.startMove(def.snap.move, { ignoreStance: true })) {
    owner.x = old.x;
    owner.y = old.y;
    owner.vx = old.vx;
    owner.vy = old.vy;
    owner.facing = old.facing;
    return false;
  }
  owner.invulnTimer = Math.max(owner.invulnTimer, def.snap.invuln || 4);
  owner.snapWindow = 0;
  removeMirage(game, owner, m, 'snap');
  if (game.vfx) {
    game.vfx.ring(from, 46, '#ffd6e7', 40);
    game.vfx.ring(owner.x, 46, '#ffffff', 32);
    game.vfx.burst(owner.x, 48, 14, '#ffd6e7');
    game.vfx.text(owner.x, 126, 'MIRAGE SNAP', 22, '#ffd6e7');
  }
  profileEvent(game, owner, 'mirageSpawn', { x: owner.x, y: 42 });
  trace.log('SPECIAL', 'MIRAGE SNAP');
  return true;
}

// A melee hitbox that touches a copy breaks it and absorbs that swing.
export function mirageBait(game, owner, box) {
  if (!owner || !owner.mirages || !owner.mirages.length) return false;
  for (let i = owner.mirages.length - 1; i >= 0; i--) {
    const m = owner.mirages[i];
    const hb = { x: m.x - 17, y: 0, w: 34, h: 96 };
    if (box.x < hb.x + hb.w && box.x + box.w > hb.x && box.y < hb.y + hb.h && box.y + box.h > hb.y) {
      removeMirage(game, owner, m, 'bait');
      return true;
    }
  }
  return false;
}

// A connected normal arms one echo per live copy.
export function mirageOnNormalHit(game, attacker, defender, hit) {
  if (!attacker || !attacker.mirages || !attacker.mirages.length) return;
  if (!attacker.move || !/^[25j][LMH]$/.test(attacker.move.id)) return;
  const def = mirageDef(attacker.char);
  if (!def) return;
  for (const m of attacker.mirages) {
    if (m.echoed) continue;
    m.echoed = true;
    m.echoAt = game.frame + def.echoDelay;
    m.echoDmg = Math.max(1, Math.round((hit.dmg || 0) * def.echoScale));
    m.echoGuard = hit.guard || 'mid';
  }
  void defender;
}

function releaseEcho(game, owner, m) {
  const foe = game.opponentOf(owner);
  if (!foe || foe.state === 'ko' || foe.invulnTimer > 0) return;
  const dir = foe.x >= m.x ? 1 : -1;
  const box = { x: dir > 0 ? m.x : m.x - 90, y: 4, w: 90, h: 88 };
  const hb = foe.hurtbox();
  if (!(box.x < hb.x + hb.w && box.x + box.w > hb.x && box.y < hb.y + hb.h && box.y + box.h > hb.y)) return;
  const hit = {
    dmg: m.echoDmg,
    hitstun: 12,
    blockstun: 9,
    hitstop: 4,
    guard: m.echoGuard || 'mid',
    push: 1.2,
    stop: 'light',
    unblockable: false,
  };
  const blocked = wantsBlock(foe, hit, owner, game);
  if (!foe.takeHit(hit, owner, blocked)) return;
  owner.hitstop = Math.max(owner.hitstop, 4);
  if (blocked) {
    if (game.vfx) {
      game.vfx.blockSpark(m.x + dir * 18, 54, dir, 0.6);
      profileEvent(game, owner, 'block', { x: m.x + dir * 18, y: 54, dir });
    }
    foe.gainMeter(2);
    owner.gainMeter(2);
  } else {
    game.registerHit(owner, foe, foe.lastDamageDealt || hit.dmg);
    if (game.vfx) {
      game.vfx.hitSpark(m.x + dir * 18, 54, dir, 0.7);
      game.vfx.damageText(m.x + dir * 18, 66, foe.lastDamageDealt || hit.dmg, '#ffd6e7');
      game.vfx.ring(m.x + dir * 18, 54, '#ffd6e7', 22);
    }
    profileEvent(game, owner, 'echo', { x: m.x + dir * 18, y: 54, dir });
    owner.gainMeter(3);
  }
  game.camera.shake(1.2, 4);
}

export function updateMirageSystem(game, frozen = false) {
  if (!game || game.cinematic) return;
  for (const f of [game.p1, game.p2]) {
    if (!f || !f.mirages || !f.mirages.length) continue;
    if (f.state === 'ko') {
      f.mirages.length = 0;
      continue;
    }
    if (frozen) continue;
    for (let i = f.mirages.length - 1; i >= 0; i--) {
      const m = f.mirages[i];
      m.age++;
      if (m.echoAt >= 0 && game.frame >= m.echoAt) {
        m.echoAt = -1;
        releaseEcho(game, f, m);
      }
      if (m.age >= m.life) removeMirage(game, f, m, 'expire');
    }
  }
}

export function clearMirages(game) {
  for (const f of [game.p1, game.p2]) {
    if (f && f.mirages) f.mirages.length = 0;
    if (f) f.snapWindow = 0;
  }
}

// ---------------------------------------------------------------- drawing

function sheetOf(spr, frame, palette) {
  if (!spr) return null;
  return artFor(spr, frame && frame.img, palette);
}

// Draw a wavering double image from a captured sprite frame. The canvas has no
// distortion pass, so the copy is cut into horizontal slices and each slice is
// offset by a sine wave. A pink/white edge glow and a ground ripple sell it.
export function drawMirageFigure(g, o) {
  const frame = o.frame;
  const spr = o.spr;
  const t = o.t || 0;
  const alpha = o.alpha === undefined ? 0.72 : o.alpha;
  const scale = o.scale === undefined ? 1 : o.scale;
  const x = Math.round(o.x);
  const feet = Math.round(GROUND_LINE - (o.y || 0));
  // Ground ripple.
  g.save();
  g.globalAlpha = 0.28 + 0.1 * Math.sin(t * 0.18);
  g.strokeStyle = '#ffd6e7';
  g.lineWidth = 1;
  g.beginPath();
  g.ellipse(x, feet - 1, 24 + Math.sin(t * 0.2) * 3, 6, 0, 0, Math.PI * 2);
  g.stroke();
  g.globalAlpha = 0.16;
  g.strokeStyle = '#ffffff';
  g.beginPath();
  g.ellipse(x, feet - 1, 16, 4, 0, 0, Math.PI * 2);
  g.stroke();
  g.restore();

  if (!frame || !spr) {
    // A pack without art still gets a readable ghost silhouette.
    g.save();
    g.globalAlpha = alpha * 0.55;
    g.fillStyle = '#ffd6e7';
    g.beginPath();
    g.ellipse(x, feet - 48, 12, 34, 0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.arc(x, feet - 84, 9, 0, Math.PI * 2);
    g.fill();
    g.restore();
    return;
  }
  const sheet = sheetOf(spr, frame, o.palette || 0) || frame.img;
  if (!sheet) return;
  const sw = frame.sw;
  const sh = frame.sh;
  const pivot = frame.pivot || spr.pivot || [sw / 2, sh - 1];
  const destW = sw * scale;
  const destH = sh * scale;
  const left = -pivot[0] * scale;
  const top = -pivot[1] * scale;
  const wob = 0.62 + 0.12 * Math.sin(t * 0.22);
  g.save();
  g.translate(x, feet);
  if ((o.facing || 1) < 0) g.scale(-1, 1);
  g.imageSmoothingEnabled = true;
  // Edge glow first, then the sliced body.
  g.save();
  g.globalAlpha = alpha * 0.32 * wob;
  g.globalCompositeOperation = 'lighter';
  g.shadowColor = '#ff9ec4';
  g.shadowBlur = 9;
  g.drawImage(sheet, frame.sx, frame.sy, sw, sh, left, top, destW, destH);
  g.restore();
  g.globalAlpha = alpha * wob;
  try {
    g.filter = 'saturate(0.35) brightness(1.28)';
  } catch (err) {
    /* older canvas: the alpha and slices still read */
  }
  const bands = 10;
  for (let i = 0; i < bands; i++) {
    const sy0 = frame.sy + Math.floor((i * sh) / bands);
    const sh0 = Math.max(1, Math.floor(sh / bands));
    const dy = top + (destH * i) / bands;
    const dh = destH / bands + 1;
    const wave = Math.sin(t * 0.26 + i * 0.9) * 1.8;
    g.drawImage(sheet, frame.sx, sy0, sw, sh0, left + wave, dy, destW, dh);
  }
  g.filter = 'none';
  g.restore();
}

// A copy for a cinematic, built from a pack's sprite set.
export function drawMirageChar(g, char, x, height, facing, t, opts = {}) {
  const spr = char && char.sprites;
  if (!spr || !spr.anims) {
    drawMirageFigure(g, { x, y: height, facing, t, alpha: opts.alpha, scale: opts.scale });
    return;
  }
  const list = spr.anims[opts.anim || 'idle'] || spr.anims.idle;
  if (!list || !list.length) return;
  const frame = list[Math.min(list.length - 1, Math.max(0, Math.floor(opts.frame || 0)))];
  drawMirageFigure(g, {
    frame,
    spr,
    palette: opts.palette || 0,
    x,
    y: height,
    facing,
    t,
    alpha: opts.alpha,
    scale: opts.scale,
  });
}

export function drawMiragesWorld(g, game) {
  const t = game.frame || 0;
  for (const f of [game.p1, game.p2]) {
    if (!f || !f.mirages) continue;
    for (const m of f.mirages) {
      drawMirageFigure(g, {
        frame: m.frame,
        spr: m.spr,
        palette: m.palette,
        x: m.x,
        y: m.y,
        facing: m.facing,
        t,
        alpha: m.alpha,
        scale: m.scale,
      });
    }
    // A small timer ring at her feet while a copy is live.
    if (f.mirages.length) {
      const m = f.mirages[0];
      const k = clamp(1 - m.age / m.maxLife, 0, 1);
      const px = Math.round(f.x);
      const py = GROUND_LINE - 2;
      g.save();
      g.strokeStyle = '#ffd6e7';
      g.globalAlpha = 0.75;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(px, py, 18, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
      g.stroke();
      g.globalAlpha = 0.35;
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1;
      g.beginPath();
      g.arc(px, py, 22, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }
  }
}
