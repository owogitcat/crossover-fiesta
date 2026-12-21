// F1 cinematic gallery: every procedural backdrop and every shot effect, live,
// with sliders for the parameters. Opened with G while the F1 overlay is on.
// Arrow keys move the list and the value; [ and ] pick the slider; Enter jumps
// between the backdrop list and the effect list.

import { VIEW, GROUND_LINE } from './config.js';
import { drawText } from './font.js';
import { ids, paramsOf, get as getBackdrop } from './cinematic/backdrops.js';
import { RAINBOW, drawInkStampShape, drawRainbowDragon, drawSpiritOrb, drawTargetRing } from './vfx.js';
import { drawResourceGauge, drawStanceBadge, drawGourdGauge } from './ui.js';
import { Decals } from './decals.js';
import { drawMirageChar } from './mirage.js';
import { drawEntityPreview } from './entities.js';
import { FireSystem } from './fire-vfx.js';

const LABELS = {
  starfield: 'STARFIELD',
  toriiVoid: 'TORII VOID',
  starTunnel: 'STAR TUNNEL',
  puppetTheater: 'PUPPET THEATER',
  frozenLake: 'FROZEN LAKE',
  libraryNight: 'LIBRARY NIGHT',
  redMoonNight: 'RED MOON NIGHT',
  sunburst: 'SUNBURST',
  cherryNight: 'CHERRY NIGHT',
  scarletGate: 'SCARLET GATE',
  sunflowerMeadow: 'SUNFLOWER MEADOW',
  moonBamboo: 'MOON BAMBOO',
  bambooPyre: 'BAMBOO PYRE',
};

// Preview palette for the garden effects (matches Yuuka's pack, but the lab is
// generic: any pack with a garden palette draws the same shapes in its colours).
const GARDEN_PREVIEW = {
  soil: '#6a4a32',
  seed: ['#e6f7d8', '#ffd6e7'],
  spark: '#fff6c8',
  spark2: '#ffd6e7',
  petals: ['#ffd6e7', '#fff5fa', '#ff9ec4'],
  sunflower: { stem: '#4f9a3c', leaf: '#6fc24a', petal: '#ffd23a', center: '#7a4a1e', centerLight: '#a86a2c' },
  rose: { stem: '#4b8a3a', leaf: '#6fc24a', outer: '#f06a8a', inner: '#c22a48', thorn: '#8a2436' },
  morningGlory: { stem: '#5aa05e', leaf: '#7ec46a', bell: '#8a7cf0', bellLight: '#d6ccff' },
  spiderLily: { stem: '#3e7a3a', petal: '#c4122a', glow: '#ff2a3a', ember: '#ff9660' },
};

// The camera the backdrops are drawn around. One object, so a preview never
// allocates.
const STUB = { camera: { x: VIEW.w / 2 } };

// A small decal pool for the floor-decal preview entry.
const decalLab = new Decals();

// ---- Fire lab. These demo entries appear only when the current pack has a
// `vfxProfile.fire` block (data, no character id). A private FireSystem keeps
// the demo particles off the live stage. The palette comes from the pack.
const fireLab = new FireSystem();

function fireProfileOf(game) {
  const chars = [];
  if (game && game.p1 && game.p1.char) chars.push(game.p1.char);
  if (game && game.p2 && game.p2.char) chars.push(game.p2.char);
  for (const c of (game && game.roster) || []) chars.push(c);
  for (const c of chars) if (c && c.vfxProfile && c.vfxProfile.fire) return c.vfxProfile.fire;
  return null;
}

// Tone 0 is the base flame; any other tone is the gold PHOENIX flame.
function fireTones(prof) {
  const p = (prof && prof.palette) || {};
  const g = (prof && prof.phoenix) || {};
  return [p.orange || '#ff9a3c', p.gold || '#ffe08a', g.glow || '#ffd25e'];
}

function fireGold(prof, tone) {
  return tone !== fireTones(prof)[0];
}

function fireStage(g, t, label, color) {
  g.save();
  g.fillStyle = 'rgba(8,5,9,0.72)';
  g.fillRect(0, GROUND_LINE, VIEW.w, VIEW.h - GROUND_LINE);
  g.strokeStyle = color || '#ff9a3c';
  g.globalAlpha = 0.45 + 0.15 * Math.sin(t * 0.1);
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(0, GROUND_LINE + 0.5);
  g.lineTo(VIEW.w, GROUND_LINE + 0.5);
  g.stroke();
  g.restore();
  drawText(g, label, 10, 8, { scale: 1, color: color || '#ffb46a', shadow: '#000000' });
}

const FIRE_DEMOS = [
  {
    id: 'firePillar',
    name: 'FIRE: FLAME PILLAR + GROUND FIELD',
    params: [
      { key: 'tone', label: 'TONE (GOLD = PHOENIX)', kind: 'color', colors: '@fire' },
      { key: 'field', label: 'GROUND FIELD', min: 0, max: 1, step: 1, def: 1, count: true },
    ],
    tick(t, p, game, sys) {
      const gold = fireGold(fireProfileOf(game), p.tone);
      const cyc = t % 56;
      if (cyc === 1) {
        sys.effect('pillar', 250, 0, { gold });
        if (p.field > 0) sys.effect('groundFire', 250, 0, { gold });
      }
      if (p.field > 0 && cyc > 1 && cyc < 30 && cyc % 4 === 0) sys.effect('fieldTick', 250, 0, { gold });
    },
    draw(g, vfx, t, p) {
      fireStage(g, t, '214S: 30F ERUPTION + 90F FIELD', p.tone);
      fireLab.draw(g, null);
    },
  },
  {
    id: 'firePhoenix',
    name: 'FIRE: NOT OVER YET STATE (RING, HALO, ASH)',
    params: [
      { key: 'tone', label: 'TONE (GOLD = PHOENIX)', kind: 'color', colors: '@fire' },
      { key: 'ash', label: 'ASH RAIN', min: 0, max: 1, step: 1, def: 1, count: true },
    ],
    tick(t, p, game, sys) {
      const cyc = t % 90;
      if (cyc === 1) sys.effect('stateActivate', 240, 0, { gold: true, dir: 1 });
      if (cyc % 9 === 0) sys.effect('halo', 240, 70, { gold: true, r: 46 });
      if (p.ash > 0 && cyc > 1 && cyc % 6 === 0) sys.effect('ashRain', 240, 90, { gold: true, count: 2 });
      if (cyc === 46) sys.effect('burst', 240, 50, { gold: true, dir: 1 });
    },
    draw(g, vfx, t, p) {
      fireStage(g, t, 'GOLD FLARE / HALO / ASH FEATHERS', p.tone);
      fireLab.draw(g, null);
    },
  },
  {
    id: 'fireBurn',
    name: 'FIRE: BURN (IGNITE, TICKS, DETONATE)',
    params: [
      { key: 'stacks', label: 'STACKS', min: 1, max: 4, step: 1, def: 3, count: true },
      { key: 'tone', label: 'TONE (GOLD = PHOENIX)', kind: 'color', colors: '@fire' },
    ],
    tick(t, p, game, sys) {
      const gold = fireGold(fireProfileOf(game), p.tone);
      const cyc = t % 80;
      if (cyc === 1) sys.effect('ignite', 240, 64, { gold, stacks: p.stacks });
      if (cyc > 1 && cyc < 46 && cyc % 8 === 0) sys.effect('burnTick', 240, 64, { gold, stacks: p.stacks });
      if (cyc === 46) sys.effect('detonate', 240, 64, { gold, stacks: p.stacks });
    },
    draw(g, vfx, t, p, game) {
      fireStage(g, t, '5 DMG / 20F PER STACK, NO SCALING', p.tone);
      const prof = fireProfileOf(game);
      const pal = (prof && prof.palette) || {};
      const cyc = t % 80;
      g.save();
      g.globalAlpha = cyc >= 46 && cyc < 66 ? 1 - (cyc - 46) / 20 : 0.85;
      g.fillStyle = cyc >= 46 && cyc < 66 ? '#ffffff' : pal.ash || '#3a2a28';
      g.beginPath();
      g.ellipse(240, GROUND_LINE - 34, 14, 26, 0, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.arc(240, GROUND_LINE - 72, 11, 0, Math.PI * 2);
      g.fill();
      g.restore();
      fireLab.draw(g, null);
      for (let i = 0; i < 4; i++) {
        const on = i < p.stacks && cyc < 46;
        g.fillStyle = on ? (i < 3 ? pal.orange || '#ff9a3c' : pal.gold || '#ffe08a') : 'rgba(255,255,255,0.15)';
        g.beginPath();
        g.arc(206 + i * 22, GROUND_LINE + 26, 6, 0, Math.PI * 2);
        g.fill();
      }
    },
  },
  {
    id: 'fireParkour',
    name: 'FIRE: PARKOUR TRAILS (SLIDE, FLIP, DIVE, VAULT)',
    params: [{ key: 'tone', label: 'TONE (GOLD = PHOENIX)', kind: 'color', colors: '@fire' }],
    tick(t, p, game, sys) {
      const gold = fireGold(fireProfileOf(game), p.tone);
      const cyc = t % 110;
      if (cyc <= 24 && cyc % 2 === 0) sys.effect('moltenStreak', 50 + cyc * 15, 4, { gold, dir: 1 });
      if (cyc === 26) {
        sys.effect('emberRing', 420, 120, { gold, dir: 1 });
        sys.effect('sparkle', 420, 140, { gold: true });
      }
      if (cyc >= 30 && cyc <= 42) sys.effect('diveTrail', 420, 150 - (cyc - 30) * 10, { gold, dir: 1 });
      if (cyc === 43) sys.effect('diveLand', 420, 0, { gold, dir: 1 });
      if (cyc === 50) sys.effect('featherBurst', 420, 30, { gold, dir: 1, count: 10 });
      if (cyc === 58) sys.effect('vaultWhiff', 420, 80, { gold, dir: 1 });
      if (cyc === 68) sys.effect('vanish', 150, 0, { gold, dir: 1 });
      if (cyc === 84) sys.effect('footScorch', 300, 0, { gold, dir: 1 });
    },
    draw(g, vfx, t, p) {
      fireStage(g, t, 'SLIDE > AIR FLIP > DIVE > VAULT > ASHEN STEP', p.tone);
      fireLab.draw(g, null);
    },
  },
  {
    id: 'fireMoves',
    name: 'FIRE: MOVE TRAILS (RISE, WAKE, TELL, FLARE)',
    params: [{ key: 'tone', label: 'TONE (GOLD = PHOENIX)', kind: 'color', colors: '@fire' }],
    tick(t, p, game, sys) {
      const gold = fireGold(fireProfileOf(game), p.tone);
      const cyc = t % 100;
      if (cyc <= 30 && cyc % 2 === 0) sys.effect('rise', 150, 20 + cyc * 3, { gold, dir: 1 });
      if (cyc >= 4 && cyc <= 40 && cyc % 2 === 0) sys.effect('wake', 60 + cyc * 5, 10, { gold, dir: 1, frame: cyc });
      if (cyc === 50) sys.effect('tell', 330, 6, { gold, dir: 1 });
      if (cyc === 72) sys.effect('burst', 330, 50, { gold: true, dir: 1 });
      if (cyc === 88) sys.effect('sparkle', 200, 100, { gold: true });
    },
    draw(g, vfx, t, p) {
      fireStage(g, t, 'RISING KICK / INFERNO RUN WAKE / SPRINT TELL / PHOENIX FLARE', p.tone);
      fireLab.draw(g, null);
    },
  },
  {
    id: 'fireWalls',
    name: 'FIRE: WALL SCORCH (KICK, RUN, ASHEN STEP)',
    params: [{ key: 'tone', label: 'TONE (GOLD = PHOENIX)', kind: 'color', colors: '@fire' }],
    tick(t, p, game, sys) {
      const gold = fireGold(fireProfileOf(game), p.tone);
      const cyc = t % 70;
      if (cyc === 2) sys.effect('wallKick', 36, 70, { gold, dir: 1 });
      if (cyc === 8) sys.effect('wallKick', 444, 70, { gold, dir: -1 });
      if (cyc >= 14 && cyc <= 30 && cyc % 2 === 0) sys.effect('wallRun', 464, 20 + cyc * 2, { gold, dir: -1 });
      if (cyc === 52) sys.effect('vanish', 240, 0, { gold, dir: 1 });
    },
    draw(g, vfx, t, p) {
      fireStage(g, t, 'WALL KICK / WALL RUN / ASHEN STEP', p.tone);
      g.save();
      g.fillStyle = '#1a1216';
      g.fillRect(0, 0, 24, GROUND_LINE);
      g.fillRect(VIEW.w - 24, 0, 24, GROUND_LINE);
      g.restore();
      fireLab.draw(g, null);
    },
  },
];

// The effect list. Each entry reuses a helper in vfx.js.
const EFFECTS = [
  {
    id: 'letterbox',
    name: 'LETTERBOX BARS',
    params: [{ key: 'bar', label: 'BAR HEIGHT', min: 0, max: 1, step: 0.05, def: 0.5 }],
    draw(g, vfx, t, p) {
      vfx.letterbox(g, VIEW.w, VIEW.h, 6 + 40 * p.bar);
    },
  },
  {
    id: 'cutIn',
    name: 'CHARACTER CUT-IN',
    params: [
      { key: 'slide', label: 'SLIDE', min: 0, max: 1, step: 0.05, def: 1 },
      { key: 'glow', label: 'TONE', kind: 'color', colors: ['#ffd25e', '#7fe8ff', '#e5384f', '#b98bff'] },
    ],
    draw(g, vfx, t, p) {
      vfx.cutIn(g, 16, 54, 448, 132, {
        name: 'FANTASY SEAL',
        sub: 'LEVEL 3 SUPER',
        color: p.glow,
        slide: p.slide,
      });
    },
  },
  {
    id: 'magicCircle',
    name: 'MAGIC CIRCLES',
    params: [{ key: 'size', label: 'RADIUS', min: 0, max: 1, step: 0.05, def: 0.5 }],
    draw(g, vfx, t, p) {
      vfx.magicCircle(g, 240, 118, 54 + 78 * p.size, {
        colors: RAINBOW,
        rot: t * 0.02,
        n: 6,
        alpha: 0.9,
      });
    },
  },
  {
    id: 'orbRing',
    name: 'RING OF ORBS',
    params: [{ key: 'size', label: 'RADIUS', min: 0, max: 1, step: 0.05, def: 0.5 }],
    draw(g, vfx, t, p) {
      vfx.orbRing(g, 240, 118, 8, 40 + 62 * p.size, t * 0.02, 1);
    },
  },
  {
    id: 'beam',
    name: 'RAINBOW BEAM',
    params: [{ key: 'grow', label: 'GROW', min: 0.1, max: 1, step: 0.05, def: 0.9 }],
    draw(g, vfx, t, p) {
      vfx.beam(g, 46, GROUND_LINE - 118, 1, 400, p.grow, t);
    },
  },
  {
    id: 'speedLines',
    name: 'SPEED LINES',
    params: [{ key: 'count', label: 'COUNT', min: 0, max: 1, step: 0.05, def: 0.4 }],
    draw(g, vfx, t, p) {
      if (t % 6 === 0) vfx.speedLines(1, 6 + Math.round(p.count * 26), 60);
      vfx.draw(g);
    },
  },
  {
    id: 'holdFrame',
    name: 'HOLD FRAME',
    params: [{ key: 'tint', label: 'TINT', kind: 'color', colors: ['#ffffff', '#ffd25e', '#bfefff', '#e5384f'] }],
    draw(g, vfx, t, p) {
      vfx.holdFrame(g, VIEW.w, VIEW.h, t, p.tint);
    },
  },
  {
    id: 'flash',
    name: 'FLASH',
    params: [{ key: 'alpha', label: 'ALPHA', min: 0.05, max: 1, step: 0.05, def: 0.6 }],
    draw(g, vfx, t, p) {
      if (t % 30 === 0) vfx.impactFrame('#ffffff', p.alpha);
      vfx.drawFlash(g);
    },
  },
  {
    id: 'shockwave',
    name: 'SHOCKWAVE RING',
    params: [{ key: 'speed', label: 'SPEED', min: 0.2, max: 2, step: 0.1, def: 1 }],
    draw(g, vfx, t, p) {
      const r = 10 + ((t * p.speed) % 70) * 4.2;
      vfx.shockwave(g, 240, 96, r, '#ffd25e', 1 - ((t * p.speed) % 70) / 70);
    },
  },
  {
    id: 'shatter',
    name: 'SHATTER',
    params: [{ key: 'spread', label: 'SPREAD', min: 0.2, max: 1, step: 0.05, def: 0.6 }],
    draw(g, vfx, t, p) {
      vfx.shatter(g, 240, 100, 8 + Math.round(p.spread * 22), 60 * p.spread, t % 90, '#bfefff');
    },
  },
  {
    id: 'youmuPetals',
    name: 'YOUMU PETALS',
    params: [
      { key: 'count', label: 'COUNT', min: 4, max: 40, step: 2, def: 18, count: true },
      { key: 'glow', label: 'GLOW', kind: 'color', colors: ['#ffd6e7', '#fff5fa', '#ff9ec4', '#d8fbff'] },
    ],
    draw(g, vfx, t, p) {
      const colors = ['#ffd6e7', '#fff5fa', '#ff9ec4'];
      if (t % 10 === 0) {
        vfx.petalBurst(240, 120, p.count, colors, { up: 1.4, spread: 2.6 });
        vfx.petalFan(240, 120, 1, Math.round(p.count * 0.7), colors, { spread: 1.1 });
        vfx.petalRing(240, 120, Math.round(p.count * 0.5), colors, 26);
        vfx.ghostWisp(240, 120, 1, ['#d8fbff', '#ffd6e7']);
        vfx.addLight(240, 120, 54, p.glow, 0.8, 10);
      }
      vfx.draw(g);
    },
  },
  {
    id: 'youmuSlash',
    name: 'YOUMU SLASH + BLOOM',
    params: [
      { key: 'heavy', label: 'HEAVY', min: 0, max: 1, step: 1, def: 1, count: true },
      { key: 'glow', label: 'BLOOM', kind: 'color', colors: ['#ffd6e7', '#ffffff', '#d8fbff'] },
    ],
    draw(g, vfx, t, p) {
      if (t % 12 === 0) {
        const heavy = p.heavy > 0;
        vfx.slash(240, 118, 1, heavy ? 2.2 : 1.3, '#ffd6e7');
        vfx.petalFan(240, 118, 1, heavy ? 12 : 5, ['#ffd6e7', '#fff5fa', '#ff9ec4'], { spread: heavy ? 1.1 : 0.7 });
        vfx.addLight(240, 118, heavy ? 52 : 34, p.glow, 0.8, 8);
      }
      vfx.draw(g);
    },
  },
  {
    id: 'youmuMirage',
    name: 'YOUMU MIRAGE + SHATTER',
    params: [
      { key: 'alpha', label: 'ALPHA', min: 0.15, max: 1, step: 0.05, def: 0.7 },
      { key: 'shatter', label: 'SHATTER', min: 0, max: 1, step: 1, def: 1, count: true },
    ],
    draw(g, vfx, t, p, game) {
      const char = game && game.p1 && game.p1.char;
      if (char) drawMirageChar(g, char, 240, 150, 1, t, { anim: 'idle', frame: 0, alpha: p.alpha, scale: 0.9 });
      vfx.ring(240, 150, '#ffd6e7', 28);
      if (p.shatter > 0 && t % 20 === 0) {
        vfx.petalBurst(240, 110, 16, ['#ffd6e7', '#fff5fa', '#ff9ec4'], { up: 1.2, spread: 2.4 });
        vfx.shatter(g, 240, 100, 16, 54, t % 90, '#ffd6e7');
      }
      vfx.draw(g);
    },
  },
  {
    id: 'youmuHud',
    name: 'YOUMU HUD PIPS',
    params: [{ key: 'pips', label: 'PIPS', min: 0, max: 3, step: 1, def: 3, count: true }],
    draw(g, vfx, t, p) {
      const x = 210;
      const y = 92;
      for (let i = 0; i < 3; i++) {
        const on = i < p.pips;
        g.save();
        g.globalAlpha = on ? 0.95 : 0.3;
        g.fillStyle = on ? '#d8fbff' : '#5f6a72';
        g.strokeStyle = on ? '#ffd6e7' : '#2a3640';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(x + i * 26, y, 7, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        g.restore();
      }
      drawText(g, p.pips > 0 ? 'SENT' : 'DISPERSED', x - 4, y + 18, { scale: 1, color: '#d8fbff' });
      // The recovery ring while dispersed.
      if (p.pips === 0) {
        g.save();
        g.strokeStyle = '#d8fbff';
        g.globalAlpha = 0.7;
        g.lineWidth = 2;
        g.beginPath();
        g.arc(x + 26, y, 18, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (0.5 + 0.5 * Math.sin(t * 0.05)));
        g.stroke();
        g.restore();
      }
      // The mirage timer ring at her feet.
      g.save();
      g.strokeStyle = '#ffd6e7';
      g.globalAlpha = 0.8;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(240, 190, 18, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (0.5 + 0.5 * Math.sin(t * 0.04)));
      g.stroke();
      g.restore();
    },
  },
  {
    id: 'meilingLab',
    name: 'MEILING LAB: QI, STANCES, ALL VFX',
    params: [
      { key: 'tiger', label: 'TIGER (1) / CRANE (0)', min: 0, max: 1, step: 1, def: 1, count: true },
      { key: 'stage', label: 'BACKDROP 0 / 1', min: 0, max: 1, step: 1, def: 0, count: true },
    ],
    draw(g, vfx, t, p, game) {
      // A compact lab sheet of every Meiling effect: ink stamps, qi rings,
      // rainbow dragon (spiral and sweep), floor cracks, block ripple, armor
      // ring, catch flash/outline, qi aura and the four-segment qi HUD.
      const tiger = p.tiger > 0;
      const tint = tiger ? '#ff9c66' : '#d9f2ff';
      const bg = getBackdrop('scarletGate');
      if (bg) bg(g, STUB, t, { mist: 0.55, lanterns: 0.85, tunnel: p.stage > 0 ? 0.85 : 0 });
      // Ink stamps behind the fighter marks.
      drawInkStampShape(g, tiger ? 150 : 330, 216, tiger ? 'tiger' : 'crane', 0.95, tiger ? 1 : -1, 0.85, '#1a1420');
      drawInkStampShape(g, tiger ? 346 : 130, 216, tiger ? 'crane' : 'tiger', 0.72, tiger ? -1 : 1, 0.45, '#1a1420');
      // Rising rings of qi at the feet.
      for (let i = 0; i < 6; i++) {
        const k = ((t / 34 + i / 6) % 1);
        g.save();
        g.globalAlpha = Math.sin(k * Math.PI) * 0.8;
        g.strokeStyle = RAINBOW[i % RAINBOW.length];
        g.lineWidth = 1.6;
        g.beginPath();
        g.ellipse(240, 214 - k * 96, 34 + k * 16, 7 + k * 3, 0, 0, Math.PI * 2);
        g.stroke();
        g.restore();
      }
      // Rainbow dragon trail: one spiral and one sweep.
      drawRainbowDragon(g, { x: 96 + Math.sin(t * 0.24) * 22, y: 44, len: 100, amp: 30, scale: 0.75, width: 6, t, alpha: 0.85 });
      drawRainbowDragon(g, { mode: 'sweep', x: 420, y: 98, dir: 1, len: 150, amp: 15, scale: 1.0, width: 8, t });
      // Floor cracks under the foe and a green-white block ripple.
      g.save();
      g.strokeStyle = 'rgba(20,12,16,0.85)';
      g.lineWidth = 1.5;
      for (let i = 0; i < 7; i++) {
        const a = 0.2 + i * 0.42;
        const len = 18 + (i % 3) * 12;
        g.beginPath();
        g.moveTo(300, 216);
        g.lineTo(300 + Math.cos(a) * len, 216 + Math.sin(a) * len * 0.4);
        g.stroke();
      }
      const rip = (t % 36) / 36;
      g.globalAlpha = 1 - rip;
      g.strokeStyle = '#6ee7a0';
      g.lineWidth = 2;
      g.beginPath();
      g.ellipse(300, 192, 14 + rip * 28, 5 + rip * 8, 0, 0, Math.PI * 2);
      g.stroke();
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1;
      g.beginPath();
      g.ellipse(300, 192, 8 + rip * 20, 3 + rip * 6, 0, 0, Math.PI * 2);
      g.stroke();
      g.restore();
      // Metallic ring for armor absorption.
      g.save();
      g.globalAlpha = 0.85;
      g.strokeStyle = '#ffd25e';
      g.lineWidth = 2.5;
      g.beginPath();
      g.arc(182, 142, 20 + Math.sin(t * 0.18) * 2, 0, Math.PI * 2);
      g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.7)';
      g.lineWidth = 1;
      g.beginPath();
      g.arc(182, 142, 14, 0, Math.PI * 2);
      g.stroke();
      g.restore();
      // Catch flash and lantern-red outline.
      g.save();
      const fl = 0.35 + 0.35 * Math.abs(Math.sin(t * 0.2));
      g.globalAlpha = fl;
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(240, 150, 12, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 0.9;
      g.strokeStyle = '#ff3b30';
      g.lineWidth = 2;
      g.strokeRect(226, 132, 28, 44);
      g.restore();
      // Qi aura at full gauge, and flowing rainbow ribbon on the fist.
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.25 + 0.1 * Math.sin(t * 0.2);
      g.fillStyle = RAINBOW[Math.floor(t / 6) % RAINBOW.length];
      g.beginPath();
      g.ellipse(240, 164, 34, 50, 0, 0, Math.PI * 2);
      g.fill();
      for (let i = 0; i < 3; i++) {
        g.globalAlpha = 0.8;
        g.strokeStyle = RAINBOW[(i + Math.floor(t / 5)) % RAINBOW.length];
        g.lineWidth = 2;
        g.beginPath();
        g.ellipse(262 + i * 5, 158 + i * 6, 16, 26, Math.sin(t * 0.1 + i) * 0.5, 0, Math.PI * 2);
        g.stroke();
      }
      g.restore();
      // HUD widgets in real 960x540 coordinates, scaled into the preview.
      g.save();
      g.translate(30, 30);
      g.scale(0.62, 0.62);
      const def = {
        id: tiger ? 'tiger' : 'crane',
        name: tiger ? 'TIGER' : 'CRANE',
        icon: tiger ? 'tiger' : 'crane',
        tint,
        timer: tiger ? 480 : 0,
      };
      const fake = {
        stance: def.id,
        stanceDef: () => def,
        stanceTimer: tiger ? 180 : 0,
        stanceTransition: 0,
        cooldowns: { '412S': t % 90 < 24 ? 12 : 0 },
      };
      drawStanceBadge(g, fake, false, t);
      const val = (t * 1.4) % 101;
      const segs = 4;
      const seg = Math.floor(val / 25);
      const pulse = val % 25 < 3 ? 1 - (val % 25) / 3 : 0;
      drawResourceGauge(g, 120, 128, 268, 10, val, 100, segs, false, pulse, seg, 'QI');
      g.restore();
      drawText(g, tiger ? 'TIGER: WARM RIM / RING / FLICKER' : 'CRANE: COOL RIM / SAFE HOME', 14, 252, {
        scale: 1,
        color: tint,
        shadow: '#000000',
      });
    },
  },
  {
    id: 'chalkboard',
    name: 'CHALKBOARD POPUP',
    params: [{ key: 'size', label: 'SIZE', min: 0.5, max: 1, step: 0.05, def: 0.8 }],
    draw(g, vfx, t, p, game) {
      const w = 400 * p.size;
      const h = 168 * p.size;
      vfx.chalkboard(g, (VIEW.w - w) / 2, 52, w, h, {
        text: 'SHOW YOUR WORK',
        sub: '5L 5M 5H > SEAL',
        color: '#eaf6e8',
      });
    },
  },
  {
    id: 'garden',
    name: 'GARDEN: SEED > SPROUT > BLOOM',
    params: [{ key: 'type', label: 'FLOWER', min: 0, max: 3, step: 1, def: 0, count: true }],
    draw(g, vfx, t, p) {
      const types = ['sunflower', 'rose', 'morningGlory', 'spiderLily'];
      const names = ['SUNFLOWER', 'ROSE', 'MORNING GLORY', 'SPIDER LILY'];
      const ty = types[Math.round(p.type) % 4];
      const stages = ['seed', 'sprout', 'bloom'];
      for (let i = 0; i < 3; i++) {
        drawEntityPreview(g, ty, stages[i], t, GARDEN_PREVIEW, 82 + i * 118, 206);
        drawText(g, stages[i].toUpperCase(), 82 + i * 118, 238, { scale: 1, color: '#ffd6e7', align: 'center', shadow: '#000000' });
      }
      drawText(g, names[Math.round(p.type) % 4], 200, 14, { scale: 2, color: '#ffffff', align: 'center', shadow: '#000000' });
    },
  },
  {
    id: 'bouquet',
    name: 'BOUQUET: 3 BLOSSOMS',
    params: [{ key: 'spent', label: 'SPENT', min: 0, max: 3, step: 1, def: 0, count: true }],
    draw(g, vfx, t, p) {
      const cols = ['#ffd6e7', '#fff5fa', '#9dffbf'];
      const spent = Math.round(p.spent);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + t * 0.05;
        const cx = 200 + Math.cos(a) * 54;
        const cy = 136 + Math.sin(a) * 18;
        if (i < spent) {
          g.strokeStyle = 'rgba(255,255,255,0.4)';
          g.lineWidth = 2;
          g.beginPath();
          g.arc(cx, cy, 9, 0, Math.PI * 2);
          g.stroke();
          g.strokeStyle = cols[i];
          g.beginPath();
          g.arc(cx, cy, 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ((t % 40) / 40));
          g.stroke();
        } else {
          g.fillStyle = cols[i];
          for (let n = 0; n < 5; n++) {
            const b = (n / 5) * Math.PI * 2 + i;
            g.beginPath();
            g.ellipse(cx + Math.cos(b) * 6, cy + Math.sin(b) * 6, 5, 3, b, 0, Math.PI * 2);
            g.fill();
          }
          g.fillStyle = '#c4122a';
          g.beginPath();
          g.arc(cx, cy, 2.6, 0, Math.PI * 2);
          g.fill();
        }
      }
      drawText(g, 'AIR NORMALS SPEND ONE', 200, 228, { scale: 1, color: '#ffd6e7', align: 'center', shadow: '#000000' });
    },
  },
  {
    id: 'parasol',
    name: 'PARASOL + GLIDE RING',
    params: [{ key: 'left', label: 'GLIDE LEFT', min: 0, max: 1, step: 0.05, def: 0.7 }],
    draw(g, vfx, t, p) {
      const cx = 200;
      const cy = 96;
      // Canopy: pastel pink with a crimson lining and rib seams.
      g.strokeStyle = '#8a5a68';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(cx, cy + 60);
      g.lineTo(cx, cy - 4);
      g.stroke();
      const r = 86;
      g.fillStyle = '#ffd6e7';
      g.beginPath();
      g.moveTo(cx - r, cy);
      g.quadraticCurveTo(cx, cy - 74, cx + r, cy);
      g.quadraticCurveTo(cx, cy + 12, cx - r, cy);
      g.fill();
      g.fillStyle = '#c4122a';
      g.beginPath();
      g.moveTo(cx - r * 0.92, cy - 1);
      g.quadraticCurveTo(cx, cy + 9, cx + r * 0.92, cy - 1);
      g.quadraticCurveTo(cx, cy + 14, cx - r * 0.92, cy - 1);
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.6)';
      g.lineWidth = 1.5;
      for (let i = -3; i <= 3; i++) {
        g.beginPath();
        g.moveTo(cx, cy - 34);
        g.quadraticCurveTo(cx + i * 22, cy - 18, cx + i * 28, cy + 1);
        g.stroke();
      }
      // Glide ring around the rim: remaining frames.
      g.strokeStyle = 'rgba(0,0,0,0.45)';
      g.lineWidth = 4;
      g.beginPath();
      g.arc(cx, cy - 1, r + 8, Math.PI * 1.08, Math.PI * 1.92);
      g.stroke();
      g.strokeStyle = '#9dffbf';
      g.beginPath();
      g.arc(cx, cy - 1, r + 8, Math.PI * 1.08, Math.PI * (1.08 + 0.84 * p.left));
      g.stroke();
      // Falling petals.
      for (let i = 0; i < 12; i++) {
        const px = cx + Math.sin(i * 2.1) * 70;
        const py = cy + 26 + ((i * 23 + t * 1.6) % 110);
        g.fillStyle = i % 3 ? '#ffd6e7' : '#fff5fa';
        g.beginPath();
        g.ellipse(px, py, 4, 2, i + t * 0.05, 0, Math.PI * 2);
        g.fill();
      }
      drawText(g, 'NO HITBOX / NO BLOCK', 200, 246, { scale: 1, color: '#ffd6e7', align: 'center', shadow: '#000000' });
    },
  },
  {
    id: 'picnic',
    name: 'PICNIC: BLANKET, TEA, FIREFLIES',
    params: [{ key: 'rays', label: 'GOD RAYS', min: 0, max: 1, step: 0.05, def: 0.6 }],
    draw(g, vfx, t, p) {
      // Soft god rays.
      for (let i = 0; i < 5; i++) {
        g.fillStyle = `rgba(255,246,190,${0.1 * p.rays})`;
        g.beginPath();
        g.moveTo(120 + i * 44, -10);
        g.lineTo(152 + i * 44, -10);
        g.lineTo(110 + i * 52, 230);
        g.lineTo(50 + i * 52, 230);
        g.closePath();
        g.fill();
      }
      // Checkered blanket.
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 8; c++) {
          g.fillStyle = (r + c) % 2 ? '#fff5f0' : '#f39ab6';
          g.beginPath();
          const xa = 70 + c * 30 - r * 8;
          const ya = 150 + r * 18;
          g.moveTo(xa, ya);
          g.lineTo(xa + 30, ya + 2);
          g.lineTo(xa + 22, ya + 18);
          g.lineTo(xa - 8, ya + 16);
          g.closePath();
          g.fill();
        }
      }
      // Teacup with steam.
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.ellipse(210, 140, 18, 14, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ffd6e7';
      g.beginPath();
      g.ellipse(210, 140, 10, 8, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.8)';
      g.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        const sx = 200 + i * 8;
        g.moveTo(sx, 122);
        g.quadraticCurveTo(sx + Math.sin(t * 0.06 + i) * 7, 108, sx + Math.sin(t * 0.04 + i * 2) * 5, 94 - i * 2);
        g.stroke();
      }
      // Fireflies.
      for (let i = 0; i < 9; i++) {
        const fx = 90 + ((i * 47 + t * (0.4 + (i % 3) * 0.2)) % 260);
        const fy = 60 + (i * 29) % 100 + Math.sin(t * 0.08 + i) * 12;
        g.fillStyle = `rgba(255,246,170,${0.5 + 0.4 * Math.sin(t * 0.15 + i)})`;
        g.beginPath();
        g.arc(fx, fy, 2.6, 0, Math.PI * 2);
        g.fill();
      }
      // A gentle musical note.
      const nx = 300;
      const ny = 86 + Math.sin(t * 0.08) * 10;
      g.fillStyle = '#c4122a';
      g.beginPath();
      g.ellipse(nx, ny, 7, 5, -0.3, 0, Math.PI * 2);
      g.fill();
      g.fillRect(nx + 5, ny - 28, 3, 28);
      g.beginPath();
      g.ellipse(nx + 20, ny - 4, 7, 5, -0.3, 0, Math.PI * 2);
      g.fill();
      g.fillRect(nx + 25, ny - 32, 3, 28);
      g.fillRect(nx + 5, ny - 32, 23, 4);
      drawText(g, '2X GROWTH / +METER', 200, 248, { scale: 1, color: '#ffd6e7', align: 'center', shadow: '#000000' });
    },
  },
  {
    id: 'comicText',
    name: 'COMIC TEXT (BURST WORDS)',
    params: [
      { key: 'scale', label: 'SCALE', min: 1, max: 4, step: 1, def: 3, count: true },
      { key: 'tone', label: 'TONE', kind: 'color', colors: ['#ffd25e', '#ff7a3c', '#9fe8ff', '#c9a6ff'] },
    ],
    draw(g, vfx, t, p) {
      if (t % 46 === 0) vfx.comicText(240, 124, 'KABOOM!', p.tone, { scale: p.scale, dur: 46, hold: 6 });
      vfx.draw(g);
      drawText(g, 'WORLD LAYER / HOLDS THEN FADES', 240, 250, { scale: 1, color: '#c2cbd2', align: 'center' });
    },
  },
  {
    id: 'cloudPuff',
    name: 'DUST CLOUD + DEBRIS',
    params: [
      { key: 'size', label: 'SIZE', min: 0.6, max: 2.2, step: 0.1, def: 1.2 },
      { key: 'bits', label: 'DEBRIS', min: 0, max: 6, step: 1, def: 4, count: true },
    ],
    draw(g, vfx, t, p) {
      if (t % 34 === 0) {
        vfx.cloudPuff(240, 150, t % 68 === 0 ? 1 : -1, {
          size: p.size,
          puffs: 6,
          bits: p.bits,
          bitColors: ['#ffd25e', '#fff6dc', '#ff7a3c', '#c9a6ff'],
        });
      }
      vfx.draw(g);
      drawText(g, 'GOURDS / STARS / FISTS SPIN OUT', 240, 250, { scale: 1, color: '#c2cbd2', align: 'center' });
    },
  },
  {
    id: 'sakeSplash',
    name: 'SAKE SPLASH',
    params: [
      { key: 'count', label: 'DROPS', min: 4, max: 24, step: 2, def: 14, count: true },
      { key: 'power', label: 'POWER', min: 0.4, max: 1.8, step: 0.1, def: 1.2 },
    ],
    draw(g, vfx, t, p) {
      if (t % 26 === 0) vfx.sakeSplash(240, 140, 0, p.count, { color: '#ffd25e', hot: '#fff3c4', power: p.power });
      vfx.draw(g);
      drawText(g, 'GOLD DROPS FALL WITH GRAVITY', 240, 250, { scale: 1, color: '#c2cbd2', align: 'center' });
    },
  },
  {
    id: 'stompShock',
    name: 'STOMP SHOCKWAVE + ROCK CHIPS',
    params: [
      { key: 'power', label: 'POWER', min: 0.4, max: 2, step: 0.1, def: 1.2 },
    ],
    draw(g, vfx, t, p) {
      if (t % 40 === 0) vfx.stompShock(240, 1, p.power, { color: '#ffd25e' });
      vfx.draw(g);
      drawText(g, 'GROUND RING / DUST CRESCENT / CHIPS', 240, 250, { scale: 1, color: '#c2cbd2', align: 'center' });
    },
  },
  {
    id: 'decals',
    name: 'FLOOR DECALS: CRACK + SPILL',
    params: [
      { key: 'kind', label: 'CRACK (0) / SPILL (1)', min: 0, max: 1, step: 1, def: 0, count: true },
      { key: 'life', label: 'LIFE', min: 30, max: 180, step: 10, def: 120, count: true },
    ],
    draw(g, vfx, t, p) {
      if (t === 1 || t === 2) {
        if (t === 1) decalLab.clear();
        decalLab.add(240, { kind: p.kind > 0 ? 'spill' : 'crack', life: p.life, scale: 1.2, seed: 3 });
      } else if (t % 70 === 0) {
        decalLab.clear();
        decalLab.add(240, { kind: p.kind > 0 ? 'spill' : 'crack', life: p.life, scale: 1.2, seed: 3 });
      }
      decalLab.update();
      decalLab.draw(g);
      drawText(g, (p.kind > 0 ? 'SPILL' : 'CRACK') + ' / NO HITBOX / FADES OUT', 240, 250, {
        scale: 1,
        color: '#c2cbd2',
        align: 'center',
      });
    },
  },
  {
    id: 'spiritOrb',
    name: 'SPIRIT ORB + TARGET RING',
    params: [
      { key: 'size', label: 'ORB SIZE', min: 0.5, max: 1.5, step: 0.1, def: 1 },
      { key: 'lock', label: 'RING LOCKED', min: 0, max: 1, step: 1, def: 0, count: true },
      { key: 'tone', label: 'TONE', kind: 'color', colors: ['#ffd25e', '#8a4fd0', '#9fe8ff'] },
    ],
    draw(g, vfx, t, p) {
      const colors = { gold: p.tone, violet: '#8a4fd0', cream: '#fff6dc', hot: '#fff3c4' };
      drawTargetRing(g, 240, 100 * p.size, t, p.lock > 0);
      drawSpiritOrb(g, 240, 122, 30 * p.size, t, colors);
      if (t % 26 === 0) vfx.spiritWisp(80, 30, 240, 122, p.tone, 20);
      if (t % 30 === 0) vfx.ring(240, 122, p.tone, 46 + p.size * 22);
      vfx.draw(g);
      drawText(g, p.lock > 0 ? 'RING LOCKED / RED' : 'RING TRACKS / AMBER', 240, 250, {
        scale: 1,
        color: '#c2cbd2',
        align: 'center',
      });
    },
  },
  {
    id: 'gourdGauge',
    name: 'GOURD GAUGE + TIERS',
    params: [
      { key: 'value', label: 'BOOZE', min: 0, max: 300, step: 20, def: 140, count: true },
      { key: 'blackout', label: 'BLACKOUT', min: 0, max: 1, step: 1, def: 0, count: true },
    ],
    draw(g, vfx, t, p) {
      const tiers = [
        { id: 'sober', name: 'SOBER', min: 0, color: '#f4ead2' },
        { id: 'tipsy', name: 'TIPSY', min: 100, color: '#ffb347' },
        { id: 'drunk', name: 'DRUNK', min: 200, color: '#ff7a3c' },
        { id: 'blackout', name: 'BLACKOUT', min: 300, color: '#c9a6ff' },
      ];
      const res = {
        max: 300,
        style: 'gourd',
        label: 'BOOZE',
        blackout: { frames: 70, warningAt: 270, line: '', lineFrames: 0, text: 'BLACKOUT!', overText: 'SOBERED UP' },
        tiers,
      };
      const tier = tiers.slice().reverse().find((x) => p.value >= x.min) || tiers[0];
      const fake = {
        resourceMax: 300,
        resource: p.value,
        resourceDef: res,
        tierDef: () => tier,
        tiers: () => tiers,
        blackoutTimer: p.blackout ? 40 : 0,
      };
      drawGourdGauge(g, 130, 118, 240, 12, fake, false, t, t % 80 < 14 ? 0.8 : 0);
      drawText(g, 'TIER LINES AT 100 AND 200', 260, 168, { scale: 1, color: '#c2cbd2', align: 'center' });
      drawText(g, 'HICCUPS AT DRUNK / BLACKOUT AT 300', 260, 184, { scale: 1, color: '#c2cbd2', align: 'center' });
    },
  },

];

function defaults(params) {
  const v = {};
  for (const p of params) v[p.key] = p.kind === 'color' ? p.colors[0] : p.def;
  return v;
}

export class Gallery {
  constructor() {
    this.open = false;
    this.index = 0;
    this.param = 0;
    this.t = 0;
    this.slots = [];
    this.fireShown = false;
    this.fireLab = fireLab;
    this.buildSlots(false, null);
  }

  // Backdrops and the shared effects are always listed. The FIRE LAB section
  // appears only when the pack has `vfxProfile.fire`, and takes its tone
  // choices from that profile.
  buildSlots(hasFire, prof) {
    const keep = this.slots && this.slots[this.index] ? this.slots[this.index].id : null;
    const want = this.slots && this.slots[this.index] ? this.slots[this.index].kind : null;
    this.slots = [];
    for (const id of ids()) {
      const params = paramsOf(id);
      this.slots.push({ kind: 'backdrop', section: 'BACKDROPS', id, name: LABELS[id] || id, params, values: defaults(params) });
    }
    for (const e of EFFECTS) {
      this.slots.push({
        kind: 'effect',
        section: 'EFFECTS',
        id: e.id,
        name: e.name,
        params: e.params,
        values: defaults(e.params),
        draw: e.draw,
      });
    }
    if (hasFire) {
      for (const e of FIRE_DEMOS) {
        const params = e.params.map((p) =>
          p.kind === 'color' && p.colors === '@fire' ? { ...p, colors: fireTones(prof) } : p
        );
        this.slots.push({
          kind: 'effect',
          section: 'FIRE LAB',
          id: e.id,
          name: e.name,
          params,
          values: defaults(params),
          draw: e.draw,
          tick: e.tick,
        });
      }
    }
    this.backdrops = this.slots.filter((s) => s.kind === 'backdrop').length;
    this.fireShown = hasFire;
    const at = keep ? this.slots.findIndex((s) => s.id === keep && s.kind === want) : -1;
    if (at >= 0) this.index = at;
    else this.index = Math.max(0, Math.min(this.index, this.slots.length - 1));
    this.param = 0;
  }

  toggle() {
    this.open = !this.open;
    this.t = 0;
    this.fireLab.clearAll();
  }

  select(i) {
    const n = this.slots.length;
    this.index = ((i % n) + n) % n;
    this.param = 0;
    this.t = 0;
    this.fireLab.clearAll();
  }

  // Enter jumps to the other section, so both lists are one key away.
  other() {
    if (this.index < this.backdrops) this.select(this.backdrops);
    else this.select(0);
  }

  adjust(dir) {
    const slot = this.slots[this.index];
    const p = slot.params[this.param];
    if (!p) return;
    const v = slot.values;
    if (p.kind === 'color') {
      const at = p.colors.indexOf(v[p.key]);
      const next = ((at + dir) % p.colors.length + p.colors.length) % p.colors.length;
      v[p.key] = p.colors[next];
      return;
    }
    const step = p.step || 0.05;
    v[p.key] = Math.min(p.max, Math.max(p.min, v[p.key] + dir * step));
    if (p.count) v[p.key] = Math.round(v[p.key]);
  }

  update(game) {
    const inp = game.input;
    this.t++;
    const prof = fireProfileOf(game);
    if ((prof !== null) !== this.fireShown) this.buildSlots(prof !== null, prof);
    if (inp.pressed('down')) this.select(this.index + 1);
    if (inp.pressed('up')) this.select(this.index - 1);
    if (inp.pressed('paramNext')) this.param = (this.param + 1) % Math.max(1, this.slots[this.index].params.length);
    if (inp.pressed('paramPrev')) {
      const n = Math.max(1, this.slots[this.index].params.length);
      this.param = (this.param + n - 1) % n;
    }
    if (inp.pressed('right')) this.adjust(1);
    if (inp.pressed('left')) this.adjust(-1);
    if (inp.pressed('start')) {
      this.other();
    }
    const slot = this.slots[this.index];
    if (slot && slot.tick) slot.tick(this.t, slot.values, game, this.fireLab);
    if (this.fireLab) this.fireLab.update(game);
  }

  // ---------------------------------------------------------------- drawing

  panel(g, x, y, w, h) {
    g.fillStyle = 'rgba(6,9,13,0.9)';
    g.fillRect(x, y, w, h);
    g.strokeStyle = '#2a3640';
    g.lineWidth = 1;
    g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }

  draw(g, game) {
    const W = 960;
    const H = 540;
    g.save();
    g.fillStyle = 'rgba(3,5,8,0.95)';
    g.fillRect(0, 0, W, H);

    drawText(g, 'CINEMATIC GALLERY', 22, 14, { scale: 2, color: '#f7f9fa', shadow: '#000000' });
    drawText(g, 'G CLOSE   UP/DOWN PICK   [ ] SLIDER   LEFT/RIGHT VALUE   ENTER SWAP LIST', 22, 38, {
      scale: 1,
      color: '#8c959d',
    });

    // The list, in sections. It scrolls when it is longer than the panel.
    this.panel(g, 18, 58, 306, 420);
    const lines = [];
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      const prev = i > 0 ? this.slots[i - 1].section : null;
      if (s.section !== prev) {
        if (lines.length) lines.push({ head: s.section, gap: true });
        else lines.push({ head: s.section, gap: false });
      }
      lines.push({ i });
    }
    const visible = 20;
    const selLine = lines.findIndex((l) => l.i === this.index);
    let start = 0;
    if (lines.length > visible) {
      start = Math.max(0, Math.min(selLine - Math.floor(visible / 2), lines.length - visible));
    }
    if (start > 0) drawText(g, '^ MORE', 30, 63, { scale: 1, color: '#5f6a72' });
    let y = 68;
    for (let k = start; k < Math.min(lines.length, start + visible); k++) {
      const l = lines[k];
      if (l.head) {
        if (l.gap) y += 8;
        const col = l.head === 'FIRE LAB' ? '#ffb46a' : '#7fe8ff';
        drawText(g, l.head, 30, y, { scale: 1, color: col });
        y += 18;
        continue;
      }
      const s = this.slots[l.i];
      const on = l.i === this.index;
      if (on) {
        g.fillStyle = 'rgba(127,232,255,0.16)';
        g.fillRect(24, y - 3, 294, 18);
        g.fillStyle = s.section === 'FIRE LAB' ? '#ffb46a' : '#7fe8ff';
        g.fillRect(24, y - 3, 3, 18);
      }
      drawText(g, s.name, 34, y, {
        scale: 1,
        color: on ? '#ffffff' : '#c2cbd2',
      });
      drawText(g, s.kind === 'backdrop' ? 'BG' : 'FX', 320, y, {
        scale: 1,
        align: 'right',
        color: on ? (s.section === 'FIRE LAB' ? '#ffb46a' : '#7fe8ff') : '#5f6a72',
      });
      y += 19;
    }
    if (lines.length > start + visible) drawText(g, 'v MORE', 30, 470, { scale: 1, color: '#5f6a72' });

    // Preview.
    const slot = this.slots[this.index];
    const px = 344;
    const py = 58;
    const pw = 588;
    const ph = 331;
    const s = pw / VIEW.w;
    g.save();
    g.beginPath();
    g.rect(px, py, pw, ph);
    g.clip();
    g.translate(px, py);
    g.scale(s, s);
    if (slot.kind === 'backdrop') {
      const fn = getBackdrop(slot.id);
      if (fn) fn(g, STUB, this.t, slot.values);
    } else if (slot.draw) {
      slot.draw(g, game.vfx, this.t, slot.values, game);
    }
    g.restore();
    g.strokeStyle = '#2a3640';
    g.lineWidth = 1;
    g.strokeRect(px + 0.5, py + 0.5, pw - 1, ph - 1);
    drawText(g, slot.name, px + 8, py + ph + 8, { scale: 2, color: '#f7f9fa', shadow: '#000000' });
    drawText(
      g,
      slot.kind === 'backdrop' ? 'BG  480X270  T=' + this.t : 'FX  T=' + this.t,
      px + pw - 8,
      py + ph + 12,
      { scale: 1, align: 'right', color: '#8c959d' }
    );

    // Sliders.
    let sy = py + ph + 34;
    if (!slot.params.length) {
      drawText(g, 'NO PARAMETERS', px + 8, sy + 4, { scale: 1, color: '#5f6a72' });
    }
    for (let i = 0; i < slot.params.length; i++) {
      const p = slot.params[i];
      const on = i === this.param;
      drawText(g, p.label, px + 8, sy, { scale: 1, color: on ? '#ffffff' : '#8c959d' });
      const bx = px + 190;
      const bw = 260;
      const v = slot.values[p.key];
      const k = p.kind === 'color' ? p.colors.indexOf(v) / Math.max(1, p.colors.length - 1) : (v - p.min) / (p.max - p.min);
      g.fillStyle = 'rgba(255,255,255,0.1)';
      g.fillRect(bx, sy + 2, bw, 8);
      g.fillStyle = on ? '#7fe8ff' : '#4a5560';
      g.fillRect(bx, sy + 2, Math.max(2, bw * Math.max(0, Math.min(1, k))), 8);
      if (p.kind === 'color') {
        g.fillStyle = v;
        g.fillRect(bx + bw + 12, sy, 16, 12);
        drawText(g, v.toUpperCase(), bx + bw + 36, sy + 2, { scale: 1, color: '#c2cbd2' });
      } else {
        drawText(g, p.count ? String(v) : v.toFixed(2), bx + bw + 12, sy, {
          scale: 1,
          color: '#c2cbd2',
        });
      }
      sy += 26;
    }

    drawText(g, 'BACKDROPS DRAW IN THE 480X270 WORLD. PRESS F1 TO LEAVE THE DEBUG TOOLS.', 22, 516, {
      scale: 1,
      color: '#5f6a72',
    });
    g.restore();
  }
}
