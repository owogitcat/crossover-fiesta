// Data-driven procedural effects for a character pack.
//
// A pack lists `vfxProfile` in character.json. This module reads only that
// block and calls the shared VFX pool. No character is named here, so another
// petal, ghost or spark fighter can use the same hooks.

import { RAINBOW } from './vfx.js';

const PETALS = ['#ffd6e7', '#fff5fa', '#ff9ec4'];
const GHOST = ['#d8fbff', '#ffffff'];
const SWORD = new Set(['5L', '5M', '5H', '2L', '2M', '2H', 'jL', 'jM', 'jH', 'SNAP', '623S']);

function colorsOf(prof, key, fallback) {
  const p = prof && prof[key];
  if (p && Array.isArray(p.colors) && p.colors.length) return p.colors;
  if (prof && prof.petals && Array.isArray(prof.petals.colors) && prof.petals.colors.length) {
    return prof.petals.colors;
  }
  return fallback;
}

// `vfxProfile.petals: false` turns every petal particle off for a pack. Its
// non-petal effects keep running and use `accent.colors` (or qiGlow) instead.
function petalsOn(prof) {
  return !(prof && prof.petals === false);
}

function petalColorsOf(prof) {
  if (!petalsOn(prof)) {
    const p = (prof && prof.accent) || (prof && prof.qiGlow);
    if (p && Array.isArray(p.colors) && p.colors.length) return p.colors;
    return ['#ffffff'];
  }
  return colorsOf(prof, 'petals', PETALS);
}

function countOf(prof, key, fallback) {
  const p = prof && prof[key];
  if (p && Number.isFinite(p.count)) return p.count;
  return fallback;
}

// One event from the fight. `data` carries the position and the move.
export function profileEvent(game, owner, event, data) {
  const prof = owner && owner.char && owner.char.vfxProfile;
  if (!prof || !game || !game.vfx) return;
  const vfx = game.vfx;
  const d = data || {};
  const petalColors = petalColorsOf(prof);
  const petals = petalsOn(prof);
  const ghostColors = colorsOf(prof, 'spirit', GHOST);
  const x = d.x === undefined ? owner.x : d.x;
  const y = d.y === undefined ? owner.y + 48 : d.y;
  const dir = d.dir === undefined ? owner.facing : d.dir;
  // A pack with a fire profile routes every event to the fire VFX system
  // (pooled feather licks, wings, scorch, burn). Other packs skip this.
  if (prof.fire && vfx.fire) vfx.fire(owner, event, d);

  switch (event) {
    case 'attackTick': {
      const m = d.move;
      if (!m) break;
      const frame = d.frame || 0;
      const reach = m.box ? m.box.x + m.box.w * 0.6 : 30;
      const height = m.box ? m.box.y + m.box.h * 0.5 : 52;
      const tipX = x + dir * reach;
      const tipY = owner.y + height;
      if (frame === m.startup) {
        profileEvent(game, owner, 'slash', { move: m, x, y: owner.y, dir, reach, height });
        if (m.id === 'BURST') profileEvent(game, owner, 'burst', { x, y, dir });
        if (m.id === 'SP1') profileEvent(game, owner, 'super1', { x, y, dir });
        if (m.id === 'SP2') profileEvent(game, owner, 'super2', { x, y, dir });
      }
      if (m.id === 'SP1' && frame >= m.startup && frame % 2 === 0) {
        profileEvent(game, owner, 'super1', { x, y, dir });
      }
      // A moon motif pack gets a faint crescent glow behind her supers.
      if (prof.moon && (m.id === 'SP1' || m.id === 'SP2' || m.id === 'SP3' || m.cinematicOnHit) && frame === Math.max(0, m.startup - 2)) {
        profileEvent(game, owner, 'superMoon', { x, y: owner.y + 70, dir });
      }
      if (m.id === 'SP2' && frame === m.startup + 18) {
        profileEvent(game, owner, 'super2', { x, y, dir });
      }
      // Generic fx hooks for qi ribbons, dragon rises, the Twin Guardian tell
      // and a rainbow palm. Any pack can set `fx` / `qiVersion` on a move.
      if (m.fx === 'dragonRise' && frame === Math.max(0, m.startup - 1)) {
        if (vfx.summonDragon) {
          vfx.summonDragon(owner, {
            dur: Math.min(76, m.total + 16),
            vivid: !!m.qiVersion,
            len: m.qiVersion ? 132 : 104,
            amp: m.qiVersion ? 22 : 16,
            width: m.qiVersion ? 9 : 7,
            scale: m.qiVersion ? 1.15 : 1,
          });
        }
        vfx.rainbowRing && vfx.rainbowRing(owner.x, 14, 46, frame * 0.2);
        if (prof.bloom) vfx.addLight(owner.x, 64, 92, colorsOf(prof, 'qiGlow', RAINBOW)[0], 0.9, 16);
      }
      if (m.fx === 'twinGuardian' && frame >= Math.max(0, m.startup - 12) && frame < m.startup) {
        // A long, readable wind-up: rings pull in, the name flashes and a
        // bright bead gathers at the hands before the first strike.
        const k = (frame - (m.startup - 12)) / 12;
        if (frame === Math.max(0, m.startup - 12)) {
          vfx.text(owner.x, 142, m.name || 'TWIN GUARDIAN', 20, colorsOf(prof, 'qiGlow', RAINBOW)[0]);
          vfx.ring(owner.x, 54, '#ffffff', 66);
          vfx.impactFrame(colorsOf(prof, 'qiGlow', RAINBOW)[0], 0.14);
        }
        vfx.ring(owner.x - dir * 6, 54, RAINBOW[3], 62 - k * 38);
        vfx.qiRibbonSwirl && vfx.qiRibbonSwirl(owner.x, 54, frame * 0.3, 26 - k * 12, 2, 12);
        if (k > 0.7) vfx.addLight(owner.x + dir * 26, 54, 46, '#ffffff', 0.9, 6);
      }
      if ((m.fx === 'qi' || m.fx === 'qiPalm' || m.qiVersion) && frame >= 0 && frame <= m.startup + m.active + 2) {
        const ph = frame * 0.33;
        const amp = m.qiVersion ? 1.4 : 1;
        if (frame % 2 === 0 || m.qiVersion) {
          vfx.qiRibbonSwirl && vfx.qiRibbonSwirl(tipX, tipY, ph, 15 * amp, m.qiVersion ? 3 : 2, 14);
          vfx.rainbowTrail && vfx.rainbowTrail(tipX, tipY, ph, m.qiVersion ? 4 : 2, 11);
        }
        if (m.qiVersion && frame === Math.max(0, m.startup - 1)) {
          vfx.rainbowRing && vfx.rainbowRing(tipX, tipY, m.qiVersion ? 44 : 30, ph);
          if (prof.bloom) vfx.addLight(tipX, tipY, 74, '#ffffff', 0.8, 12);
        }
        if (m.fx === 'qiPalm' && frame >= m.startup - 1 && frame <= m.startup + m.active) {
          if (frame % 2 === 0) vfx.rainbowArc(tipX, tipY, 26 + (frame - m.startup) * 5, dir, ph);
          vfx.burst && frame === m.startup && vfx.burst(tipX, tipY, 12, RAINBOW[frame % RAINBOW.length]);
        }
      }
      // Farm kit: heavy swings kick up hay and dust at the strike tip. Fire
      // moves (farm.fireMoves) also run through prof.fire above.
      if (prof.farm && frame === m.startup) {
        const farm = prof.farm;
        const hay = farm.hayMoves || [];
        if (hay.indexOf(m.id) !== -1) {
          if (vfx.hayKick) vfx.hayKick(tipX, Math.max(8, tipY), dir, farm.hay, /H$/.test(m.id) || m.id === 'SP1' || m.id === 'SP2' ? 11 : 7);
          if (vfx.dust) vfx.dust(owner.x, 0, dir, 5, farm.dust || '#e8c06a');
        }
      }
      break;
    }
    case 'stanceChange': {
      const def = d.def || {};
      const tint = def.tint || '#ffffff';
      if (vfx.inkStamp) vfx.inkStamp(owner.x, 0, def.icon || 'crane', prof.inkColor || '#1a1420', dir, 44);
      vfx.ring(owner.x, 6, tint, 52);
      vfx.rainbowRing && vfx.rainbowRing(owner.x, 8, 36, owner.animClock * 0.1);
      vfx.text(owner.x, 138, def.name || String(d.stance || '').toUpperCase(), 16, tint);
      break;
    }
    case 'catch': {
      vfx.qiRibbonSwirl && vfx.qiRibbonSwirl(x, y, 0.2, 28, 4, 20);
      break;
    }
    case 'catchWhiff': {
      if (vfx.faintRing) vfx.faintRing(owner.x, 46, prof.catchWhiff?.color || '#ffd6a0', 46);
      break;
    }
    case 'armor': {
      const c = d.flash || (prof.armor && prof.armor.color) || '#ffd25e';
      if (vfx.metallicRing) vfx.metallicRing(owner.x, 54, c);
      vfx.ring(owner.x, 54, '#fff3c4', 60);
      vfx.impactFrame(c, 0.22);
      vfx.text(owner.x, 126, 'ARMOR', 22, c);
      break;
    }
    case 'qiSpend': {
      vfx.rainbowRing && vfx.rainbowRing(owner.x, 50, 44, 0.5);
      vfx.qiRibbonSwirl && vfx.qiRibbonSwirl(owner.x, 52, 0.3, 24, 4, 20);
      break;
    }
    case 'resourceFull': {
      vfx.rainbowRing && vfx.rainbowRing(owner.x, 50, 50, 0.8);
      vfx.qiRibbonSwirl && vfx.qiRibbonSwirl(owner.x, 54, 0.6, 26, 4, 24);
      break;
    }
    case 'dashStart': {
      const n = countOf(prof, 'dash', 8);
      if (petals) vfx.petalBurst(x, y, n, petalColors, { up: 0.8, spread: 1.8 });
      vfx.ring(x, 8, petalColors[0], 22);
      break;
    }
    case 'dashTick': {
      const n = countOf(prof, 'dash', 8) > 0 ? 2 : 0;
      if (petals && n) vfx.petalFan(x - dir * 12, y - 8, -dir, n, petalColors, { spread: 0.5 });
      break;
    }
    case 'slash': {
      const id = d.move && d.move.id;
      if (!id || !SWORD.has(id)) break;
      const heavy = /H$/.test(id) || id === 'SNAP';
      const n = heavy ? countOf(prof, 'slashHeavy', 9) : countOf(prof, 'slash', 4);
      const tipX = x + dir * (d.reach === undefined ? 34 : d.reach);
      const tipY = owner.y + (d.height === undefined ? 52 : d.height);
      vfx.slash(tipX, tipY, dir, heavy ? 2.2 : 1.3, petalColors[0]);
      if (petals) vfx.petalFan(tipX, tipY, dir, n, petalColors, { spread: heavy ? 1.1 : 0.7 });
      if (prof.bloom) vfx.addLight(tipX, tipY, heavy ? 52 : 34, petalColors[0], 0.8, 8);
      break;
    }
    case 'hit': {
      const n = countOf(prof, 'hit', 7);
      if (petals) vfx.petalFan(x, y, dir, n, petalColors, { spread: 0.9 });
      // Heavy hits kick up dust and crack the floor under the victim for the
      // rest of the round. Both are profile-driven, so old packs keep as-is.
      if (prof.heavyHit && (d.heavy || d.knockdown || d.launch)) {
        const fx = prof.heavyHit;
        const foeX = d.foeX === undefined ? owner.x + dir * 30 : d.foeX;
        if (vfx.dust) vfx.dust(foeX, 0, dir, fx.dust || 12, fx.dustColor || '#e8dcc8');
        if (fx.crack !== false && vfx.crack) vfx.crack(foeX);
        if (vfx.burst) vfx.burst(foeX, 4, fx.burst || 10, fx.color || '#ffd25e');
        vfx.addLight(foeX, 8, 46, fx.color || '#ffd25e', 0.7, 8);
      }
      // Farm kit: every clean hit throws hay and a splash of apple juice.
      if (prof.farm) {
        const farm = prof.farm;
        const foeX = d.foeX === undefined ? owner.x + dir * 30 : d.foeX;
        const hay = farm.hayMoves || [];
        const big = !!(d.heavy || d.knockdown || d.launch || (d.moveId && hay.indexOf(d.moveId) !== -1));
        const hy = Math.max(8, y);
        if (vfx.hayKick) vfx.hayKick(foeX, hy, dir, farm.hay, big ? 12 : 6);
        if (vfx.juiceSplash) vfx.juiceSplash(foeX, hy, dir, farm.juice);
      }
      break;
    }
    case 'chargeTick': {
      // Stomp charge: rings pull inward at the hooves and a warm glow builds.
      if (!prof.farm) break;
      const farm = prof.farm;
      const k = Math.min(1, (d.frame || 0) / Math.max(1, d.duration || 44));
      const gy = Math.max(0, owner.y || 0);
      if ((d.frame || 0) % 3 === 0 || d.frame === 0) {
        vfx.ring(owner.x, gy + 8, k > 0.7 ? farm.glint || '#fff3c4' : farm.dust || '#e8c06a', 16 + k * 30);
      }
      if (vfx.dust && (d.frame || 0) % 4 === 0) vfx.dust(owner.x, gy, dir, 2, farm.dust || '#e8c06a');
      if (vfx.addLight) vfx.addLight(owner.x + dir * 10, gy + 34, 34 + k * 44, farm.rim || '#ffb347', 0.35 + k * 0.45, 8);
      break;
    }
    case 'chargeRelease': {
      if (!prof.farm) break;
      const farm = prof.farm;
      const lv = d.level || 0;
      const s = 1 + lv * 0.4;
      const gy = Math.max(0, owner.y || 0);
      vfx.ring(owner.x, gy + 8, farm.glint || '#fff3c4', 30 * s);
      vfx.ring(owner.x + dir * 20, gy + 10, farm.rim || '#ffb347', 22 * s);
      vfx.burst(owner.x + dir * 22, gy + 12, Math.round(10 * s), farm.dust || '#e8c06a');
      if (vfx.hayKick) vfx.hayKick(owner.x + dir * 20, gy + 10, dir, farm.hay, Math.round(7 * s));
      if (vfx.addLight) vfx.addLight(owner.x, gy + 16, 40 + 16 * s, farm.rim || '#ffb347', 0.8, 12);
      break;
    }
    case 'stomp': {
      // Stomp shockwave: dust and hay trail along the floor out to its range.
      if (!prof.farm) break;
      const farm = prof.farm;
      const lv = d.level || 0;
      const range = d.range === undefined ? 46 + lv * 100 : d.range;
      const gy = Math.max(0, owner.y || 0);
      const baseX = owner.x + dir * 20;
      if (gy < 20) {
        if (vfx.stompShock) vfx.stompShock(baseX, dir, 0.8 + lv * 0.35, { color: farm.rim || '#ffb347', dust: farm.dust || '#e8c06a' });
        const steps = Math.min(6, 2 + lv);
        const reach = Math.min(range, 520);
        for (let i = 0; i < steps; i++) {
          const px = owner.x + dir * (26 + ((i + 1) / steps) * reach);
          vfx.dust(px, 2, dir, 2 + lv, farm.dust || '#e8c06a');
          if (vfx.hayKick && i % 2 === 0) vfx.hayKick(px, 10, dir, farm.hay, 2 + lv);
        }
      }
      vfx.ring(owner.x + dir * (20 + Math.min(range, 520) * 0.45), gy + 12, farm.rim || '#ffb347', 24 + lv * 10);
      if (vfx.addLight) vfx.addLight(owner.x + dir * 30, gy + 14, 46 + lv * 10, farm.rim || '#ffb347', 0.7, 10);
      break;
    }
    case 'whiff': {
      // A whiffed lasso leaves one thin broken ring at the rope tip.
      if (!prof.farm) break;
      const farm = prof.farm;
      if (vfx.faintRing) vfx.faintRing(x, y, farm.rope || '#e8c06a', 44);
      break;
    }
    case 'warpArrive': {
      // Hat-tip dodge: a warm glint as she lands from the sidestep warp.
      if (prof.farm && vfx.hatGlint) vfx.hatGlint(owner.x, (owner.y || 0) + 54, prof.farm.glint || '#fff3c4', owner.facing);
      break;
    }
    case 'counter': {
      const n = countOf(prof, 'counter', 12);
      if (petals) vfx.petalRing(x, y, n, petalColors, 20);
      vfx.ring(x, y, petalColors[2] || petalColors[0], 38);
      break;
    }
    case 'block': {
      const n = countOf(prof, 'block', 4);
      if (petals) vfx.petalFan(x, y, -dir, n, petalColors, { spread: 1.2 });
      if (prof.blockRipple && vfx.ripple) {
        vfx.ripple(x, y, colorsOf(prof, 'blockRipple', ['#6ee7a0', '#ffffff']));
      }
      break;
    }
    case 'burst': {
      const n = countOf(prof, 'burst', 28);
      if (petals) {
        vfx.petalBurst(x, y, n, petalColors, { up: 1.8, spread: 3.2 });
        vfx.petalRing(x, y, Math.round(n * 0.6), petalColors, 28);
      }
      break;
    }
    case 'super1': {
      const n = countOf(prof, 'super1', 4);
      if (petals) vfx.petalFan(x - dir * 10, y, -dir, n, petalColors, { spread: 0.8 });
      break;
    }
    case 'super2': {
      const n = countOf(prof, 'super2', 10);
      const foe = game.opponentOf ? game.opponentOf(owner) : null;
      const tx = foe ? foe.x : x + dir * 70;
      const ty = (foe ? foe.y : 0) + 48;
      if (petals) {
        for (let i = 0; i < n; i++) {
          const k = i / Math.max(1, n - 1);
          const a = k * Math.PI * 2;
          const r = 34 * (1 - k);
          vfx.spawnPetal(
            x + Math.cos(a) * r,
            y + Math.sin(a) * r * 0.6,
            (tx - x) * 0.035,
            (ty - y) * 0.035,
            28 + i * 2,
            2 + (i % 2),
            petalColors[i % petalColors.length],
            0,
            i % 3 === 0
          );
        }
      }
      break;
    }
    case 'phantomTick': {
      const fam = d.fam;
      if (!fam) break;
      const state = fam.state || 'heel';
      if (state === 'dispersed') break;
      vfx.ghostWisp(fam.x, fam.y, fam.facing || owner.facing, ghostColors);
      if (petals && fam.age % 10 === 0) {
        vfx.petalRing(fam.x, fam.y, 2, petalColors, 12);
      }
      break;
    }
    case 'phantomDisperse': {
      const fam = d.fam;
      if (!fam) break;
      if (petals) {
        vfx.petalBurst(fam.x, fam.y, countOf(prof, 'phantomDisperse', 18), petalColors, { up: 1.4, spread: 2.6 });
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          vfx.spawnPetal(fam.x, fam.y, Math.cos(a) * 1.4, Math.sin(a) * 1.1 + 0.8, 34 + i * 3, 3, ghostColors[i % ghostColors.length], 1, true);
        }
      }
      break;
    }
    case 'mirageSpawn': {
      vfx.ring(x, 8, petalColors[0], 26);
      if (petals) vfx.petalRing(x, 10, countOf(prof, 'mirageSpawn', 6), petalColors, 16);
      break;
    }
    case 'mirageEnd': {
      if (petals && (d.reason === 'bait' || d.reason === 'expire' || d.reason === 'snap')) {
        vfx.petalBurst(x, y, countOf(prof, 'mirageShatter', 16), petalColors, { up: 1.1, spread: 2.4 });
      }
      break;
    }
    case 'echo': {
      if (petals) vfx.petalFan(x, y, dir, countOf(prof, 'echo', 5), petalColors, { spread: 0.8 });
      break;
    }
    // ---- gunner effects. Every colour is read from vfxProfile; packs without
    // those blocks never reach these cases.
    case 'shot': {
      const mz = prof.muzzle || {};
      const bl = prof.bullet || {};
      const sh = prof.shells || {};
      const lun = !!d.lunatic;
      const core = lun ? bl.lunaticCore || '#ff2b45' : mz.core || '#fff0f2';
      if (vfx.muzzleFlash) vfx.muzzleFlash(x, y, dir, { core, glow: mz.glow || '#ff2b45', star: mz.star || '#ffd6e7', smoke: mz.smoke || '#d9c7e8' });
      if (!d.clone && prof.shells !== false && vfx.shellEject) vfx.shellEject(x - dir * 14, y - 4, dir, { color: sh.color || '#f2c14e' });
      if (lun && vfx.crescentGlow) {
        vfx.crescentGlow(x + dir * 8, y, { color: (prof.moon && prof.moon.crescent) || '#fff3c4', glow: bl.lunaticGlow || '#ffd6e7', r: 24 });
      }
      break;
    }
    case 'dryClick': {
      const rl = prof.reload || {};
      if (vfx.clickFx) vfx.clickFx(x, y, dir, { color: rl.clack || '#ffd6e7', spark: rl.spark || '#ffb347' });
      if (!d.quiet) vfx.text(owner.x, owner.y + 112, 'CLICK', 14, rl.clack || '#ffd6e7');
      break;
    }
    case 'reloadInsert': {
      const rl = prof.reload || {};
      if (vfx.reloadRing) vfx.reloadRing(owner.x, owner.y + 58, d.flash ? rl.window || '#ff5a7a' : rl.clack || '#ffd6e7', 34);
      vfx.text(owner.x, owner.y + 116, d.flash ? 'FLASH RELOAD' : 'CLACK', 14, rl.clack || '#ffd6e7');
      break;
    }
    case 'reloadPerfect': {
      const rl = prof.reload || {};
      const gold = rl.perfect || '#ffd76a';
      // A sharp gold flash: impactFrame already respects Reduce flashing.
      vfx.impactFrame(gold, 0.3);
      if (vfx.reloadRing) vfx.reloadRing(owner.x, owner.y + 58, gold, 54);
      if (vfx.reloadRing) vfx.reloadRing(owner.x, owner.y + 58, '#ffffff', 30);
      if (vfx.crescentGlow) vfx.crescentGlow(owner.x, owner.y + 70, { color: (prof.moon && prof.moon.crescent) || '#fff3c4', glow: gold, r: 34 });
      vfx.text(owner.x, owner.y + 128, 'PERFECT RELOAD', 20, gold);
      break;
    }
    case 'reloadJam': {
      const rl = prof.reload || {};
      const gray = rl.jam || '#9aa3b2';
      if (vfx.cloudPuff) vfx.cloudPuff(owner.x, owner.y + 54, dir, { size: 0.5, bits: 2, colors: ['#c8ccd4', gray], bitColors: [rl.spark || '#ffb347'] });
      if (vfx.reloadRing) vfx.reloadRing(owner.x, owner.y + 58, gray, 26);
      vfx.burst(owner.x + dir * 16, owner.y + 54, 5, rl.spark || '#ffb347');
      vfx.text(owner.x, owner.y + 124, 'JAM', 20, gray);
      break;
    }
    case 'decoySpawn': {
      const dc = prof.decoy || {};
      if (vfx.decoySpawnFx) vfx.decoySpawnFx(x, 42, { edge: dc.edge || '#ff5a7a', core: dc.core || '#c9a6f2' });
      break;
    }
    case 'decoyPop': {
      const dc = prof.decoy || {};
      if (vfx.decoyPopFx) vfx.decoyPopFx(x, y, { edge: dc.edge || '#ff5a7a', shard: dc.shard || '#fff0f5' });
      break;
    }
    case 'decoyFuse': {
      const dc = prof.decoy || {};
      if (vfx.disorientRings) vfx.disorientRings(x, 46, { color: dc.edge || '#ff2b45' });
      break;
    }
    case 'gazeTell': {
      const gz = prof.disorient || {};
      if (vfx.gazeFlash) vfx.gazeFlash(x, y, dir, { color: gz.color || '#ff2b45' });
      break;
    }
    case 'gazeFire': {
      const gz = prof.disorient || {};
      if (vfx.gazeFlash) vfx.gazeFlash(x, y, dir, { color: gz.color || '#ff2b45' });
      vfx.ring(x, y, gz.color || '#ff2b45', 22);
      break;
    }
    case 'superMoon': {
      if (vfx.crescentGlow) vfx.crescentGlow(owner.x, owner.y + 70, { color: (prof.moon && prof.moon.crescent) || '#fff3c4', glow: (prof.moon && prof.moon.glow) || '#c9a6f2', r: 62 });
      break;
    }
    default:
      break;
  }
}

// Idle petals and the phantom's slow orbit. Called once per live fight frame.
export function updateProfileVfx(game, frozen) {
  if (frozen || !game || game.cinematic) return;
  const vfx = game.vfx;
  if (!vfx || !vfx.spawnPetal) return;
  for (const f of [game.p1, game.p2]) {
    if (!f || !f.char || !f.char.vfxProfile) continue;
    const prof = f.char.vfxProfile;
    const petalColors = petalColorsOf(prof);
    const petals = petalsOn(prof);
    const idle = prof.idle;
    if (petals && idle && f.animClock % (idle.every || 9) === 0) {
      const n = idle.count || 2;
      const a = f.animClock * 0.045;
      for (let i = 0; i < n; i++) {
        const ang = a + (i / n) * Math.PI * 2;
        const r = idle.radius || 26;
        vfx.spawnPetal(
          f.x + Math.cos(ang) * r,
          f.y + (idle.height || 54) + Math.sin(ang) * r * 0.45,
          -Math.sin(ang) * 0.22,
          Math.cos(ang) * 0.16 + 0.12,
          60 + i * 8,
          2 + (i % 2),
          petalColors[i % petalColors.length],
          0,
          i === 0
        );
      }
    }
    // Resource aura: only at full does it grow a visible ribbon halo around
    // the fists (QI 100). It never changes any number.
    if (prof.qiAura && f.resourceMax) {
      const full = f.resource >= f.resourceMax;
      const frac = f.resource / f.resourceMax;
      if (full && f.animClock % 5 === 0) {
        const hx = f.x + f.facing * 10;
        const hy = f.y + 54;
        if (vfx.qiRibbonSwirl) {
          vfx.qiRibbonSwirl(hx, hy, f.animClock * 0.12, 15, 2, 16);
          vfx.qiRibbonSwirl(f.x - f.facing * 8, hy - 6, f.animClock * 0.12 + 1.4, 13, 2, 16);
        }
        if (f.animClock % 10 === 0 && vfx.rainbowTrail) vfx.rainbowTrail(f.x, hy, f.animClock * 0.1, 3, 22);
        if (prof.bloom && f.animClock % 15 === 0) vfx.addLight(f.x + f.facing * 8, hy, 44, RAINBOW[0], 0.6, 10);
      } else if (!full && frac > 0 && f.animClock % 18 === 0 && vfx.qiRibbonSwirl) {
        vfx.qiRibbonSwirl(f.x + f.facing * 10, f.y + 54, f.animClock * 0.1, 11, 1, 12);
      }
    }
    // Tiered resource aura: a faint warm glow at tier 1, a stronger pulsing
    // orange-violet flush at tier 2, and a violet ring while blacked out.
    // Data: vfxProfile.tierAura. Packs without it draw nothing extra.
    const aura = prof.tierAura;
    if (aura && f.tiers && f.tiers() && f.state !== 'ko') {
      const ti = f.tierIndex();
      if (ti >= 1) {
        const strong = ti >= 2;
        const blackout = f.blackoutTimer > 0;
        const col1 = blackout ? (aura.blackoutColor || '#8a4fd0') : strong ? (aura.drunkColor || '#ff7a3c') : (aura.tipsyColor || '#ffb347');
        const col2 = strong ? (aura.violet || '#8a4fd0') : (aura.tipsyColor || '#ffb347');
        if (f.animClock % (strong ? 3 : 6) === 0) {
          vfx.ring(f.x, f.y + 48, col1, strong ? 30 : 18);
          if (strong) vfx.ring(f.x, f.y + 66, col2, 16);
        }
        if (f.animClock % 2 === 0) {
          const lc = strong ? col1 : (aura.tipsyColor || '#ffcf8a');
          const li = strong ? (blackout ? 0.85 : 0.72) : 0.42;
          vfx.addLight(f.x, f.y + 54, strong ? 58 : 36, lc, li, 8);
        }
        if (strong && f.animClock % 4 === 0) {
          const side = (f.animClock % 8 < 4) ? 1 : -1;
          vfx.burst(f.x + side * 12, f.y + 58 + (f.animClock % 12), 1, col2);
        }
        if (blackout && f.animClock % 8 === 0) vfx.ring(f.x, f.y + 60, aura.blackoutColor || '#8a4fd0', 46);
      }
    }
    // Farm kit: a warm rim light that follows the fighter. Visual only.
    if (prof.farm && vfx.addLight && f.state !== 'ko' && f.animClock % 4 === 0) {
      vfx.addLight(f.x - f.facing * 6, (f.y || 0) + 46, 40, prof.farm.rim || '#ffb347', 0.3, 8);
    }
    // The spirit half gets its own quiet orbit, so the pair reads as two bodies.
    if (petals) for (const fam of f.familiars || []) {
      if (fam.dead || fam.kind !== 'spirit' || fam.state === 'dispersed') continue;
      if (fam.age % 12 !== 0) continue;
      const a = fam.age * 0.06;
      vfx.spawnPetal(
        fam.x + Math.cos(a) * 18,
        fam.y + Math.sin(a) * 10,
        -Math.sin(a) * 0.2,
        0.18,
        52,
        2,
        petalColors[(fam.age / 12) % petalColors.length | 0],
        0,
        false
      );
    }
  }
}
