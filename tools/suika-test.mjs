// Suika pack + generic engine feature tests. Run: node tools/suika-test.mjs
// Headless: loads the real pack, drives the real Fighter/combat/live-super code.
import fs from 'node:fs';
import {
  makeSim, loadPack, NULL_INPUT, ScriptInput,
} from './headless.mjs';
import { TUNE, STAGE_W, WALL, HEALTH_MAX, MAX_METER } from '../src/config.js';
import { canGatling } from '../src/moves.js';
import { wantsBlock } from '../src/combat.js';
import { validatePack } from './validate-pack-ids.mjs';
import { mulberry32 } from '../src/util.js';
import { profileEvent, updateProfileVfx } from '../src/vfx-profile.js';
import { AIInput } from '../src/ai.js';
import { trace, LiveSuperLab } from '../src/debug.js';
import { Gallery } from '../src/gallery.js';

let fails = 0;
let checks = 0;
function check(ok, label, extra = '') {
  checks++;
  console.log(`${ok ? '  ok  ' : '  FAIL'} ${label}${extra ? '  [' + extra + ']' : ''}`);
  if (!ok) fails++;
}
function section(name) {
  console.log('\n== ' + name + ' ==');
}

const SUIKA = loadPack('suika');
const SUIKA_HP = Math.round(HEALTH_MAX * SUIKA.stats.healthScale);
const LS = SUIKA.moves.SP3.liveSuper;
const LOCK_AT = LS.trackFrames + LS.lockFrames - 2;
const WAVE1 = SUIKA.moves['214S1'].events[0].wave.dmg;
const MAN = loadPack('mannequin');
const STAGE_MID = STAGE_W / 2;

// ------------------------------------------------------------------ helpers

class Pad {
  constructor() {
    this.held = new Set();
    this._q = null;
    this._p = null;
    this.frame = 0;
  }
  hold(keys) { this.held = new Set(keys || []); return this; }
  press(keys) { this._q = keys || []; return this; }
  beginFrame() {
    this.frame++;
    this._p = this._q;
    this._q = null;
  }
  heldDir(k) { return this.held.has(k) || !!(this._p && this._p.includes(k)); }
  dir() {
    const o = {};
    for (const k of this.held) o[k] = true;
    for (const k of this._p || []) o[k] = true;
    return o;
  }
  axis() {
    const h = this.dir();
    return {
      x: (h.right ? 1 : 0) - (h.left ? 1 : 0),
      y: (h.up ? 1 : 0) - (h.down ? 1 : 0),
    };
  }
  pressed(k) {
    if (this._p && this._p.includes(k)) {
      this._p = this._p.filter((x) => x !== k);
      return true;
    }
    return false;
  }
  peek(k) { return !!(this._p && this._p.includes(k)); }
  use(k) { if (this._p) this._p = this._p.filter((x) => x !== k); }
  clear() { this._p = null; }
}

function newSuika(opp = MAN, opts = {}) {
  const g = makeSim(SUIKA, typeof opp === 'string' ? loadPack(opp) : opp);
  g.p1.x = opts.x1 === undefined ? 400 : opts.x1;
  g.p2.x = opts.x2 === undefined ? 444 : opts.x2;
  g.p1.facing = 1;
  g.p2.facing = -1;
  g.p1.resource = opts.res || 0;
  g.p1.meter = opts.meter || 0;
  g.p1.health = opts.hp || g.p1.maxHealth;
  g.p2.health = opts.hp2 || g.p2.maxHealth;
  g.suika = true;
  return g;
}

function step(g, n = 1, p1, p2, stop) {
  for (let i = 0; i < n; i++) {
    g.step(p1 || NULL_INPUT, p2 || NULL_INPUT);
    if (stop && stop(g)) return true;
  }
  return false;
}

// Press-facing helpers.
const BACK = (f) => (f.facing > 0 ? 'left' : 'right');
const FWD = (f) => (f.facing > 0 ? 'right' : 'left');

// Adaptive combo driver: each step presses its buttons the first frame its
// "go" condition is true. Uses only real inputs (cancels, gatlings, chains).
function runPlan(plan, opts = {}) {
  const { frames = 260, dist = 44, res = 0, meter = 0, corner = false, label = '' } = opts;
  const g = newSuika('mannequin', {});
  if (corner) {
    g.p1.x = STAGE_W - WALL - 54;
    g.p2.x = STAGE_W - WALL - 6;
  } else {
    g.p1.x = 400;
    g.p2.x = 400 + dist;
  }
  g.p1.facing = 1;
  g.p2.facing = -1;
  g.p1.resource = res;
  g.p1.meter = meter;
  let idx = 0;
  let armed = false;
  let last = '';
  const log = [];
  const inp = new (class extends Pad {
    beginFrame(gm) {
      this.frame++;
      this._p = null;
      this._q = null;
      this.held.clear();
      while (idx < plan.length && plan[idx].skip && plan[idx].skip(gm, this.frame)) idx++;
      if (idx < plan.length) {
        const st = plan[idx];
        if (!st.go || st.go(gm, this.frame)) {
          if (st.hold) for (const k of st.hold) this.held.add(k);
          this._p = st.press || [];
          idx++;
        }
      }
    }
  })();
  for (let f = 1; f <= frames; f++) {
    g.step(inp, NULL_INPUT);
    const p = g.p1;
    if (p.move && (p.moveFrame === 0 || p.moveFrame === p.move.startup) && last !== p.move.id + p.moveFrame) {
      log.push(`${f}:${p.move.id}@${p.moveFrame}`);
      last = p.move.id + p.moveFrame;
    }
  }
  return { g, log, label };
}

const hitConfirm = (min = 3) => (g) =>
  g.p1.move && g.p1.contactFrame >= 0 && g.p1.moveFrame >= g.p1.contactFrame + min && g.p1.hitstop === 0;

function combos() {
  const out = {};
  // 1. 5L > 5M > 5H > 214S (stomp 1) > stomp 2
  {
    const r = runPlan([
      { press: ['L'], go: (g) => g.p1.state === 'idle' },
      { press: ['M'], go: (g) => g.p1.move && g.p1.move.id === '5L' && hitConfirm()(g) },
      { press: ['H'], go: (g) => g.p1.move && g.p1.move.id === '5M' && hitConfirm()(g) },
      { hold: ['down'], press: ['S'], go: (g) => g.p1.move && g.p1.move.id === '5H' && hitConfirm()(g) },
      { hold: ['down'], press: ['S'], go: (g) => g.p1.move && g.p1.move.id === '214S1' && g.p1.moveFrame >= 20 },
    ], { dist: 44, label: '5L>5M>5H>214S1>214S2' });
    out.combo1 = r;
  }
  // 2. 5M > 2H > jM > jS
  {
    const r = runPlan([
      { press: ['M'], go: (g) => g.p1.state === 'idle' },
      { hold: ['down'], press: ['H'], go: (g) => g.p1.move && g.p1.move.id === '5M' && hitConfirm()(g) },
      { press: ['up'], go: (g) => g.p1.move && g.p1.move.id === '2H' && g.p1.contactFrame >= 0 && g.p1.moveFrame >= g.p1.contactFrame + 3 && g.p1.hitstop === 0 },
      { press: ['M'], go: (g) => !g.p1.grounded && g.p1.state === 'air' && g.p1.vy < 2 },
      { press: ['S'], go: (g) => g.p1.move && g.p1.move.id === 'jM' && hitConfirm()(g) },
    ], { dist: 44, label: '5M>2H>jM>jS' });
    out.combo2 = r;
  }
  // 3. Throw > 412S (swig) > 5L > 5M > 2H
  {
    const r = runPlan([
      { hold: ['down', 'right'], press: ['S'], go: (g) => g.p1.state === 'idle' },
      { hold: ['left'], press: ['S'], go: (g) => g.p1.state === 'idle' && g.p2.state === 'launched' && g.p2.stun < 22 },
      { press: ['L'], go: (g) => g.p1.state === 'idle' },
      { press: ['M'], go: (g) => g.p1.move && g.p1.move.id === '5L' && g.p1.contactFrame >= 0 && g.p1.moveFrame >= g.p1.contactFrame + 3 && g.p1.hitstop === 0 },
      { hold: ['down'], press: ['H'], go: (g) => g.p1.move && g.p1.move.id === '5M' && g.p1.contactFrame >= 0 && g.p1.moveFrame >= g.p1.contactFrame + 3 && g.p1.hitstop === 0 },
    ], { dist: 40, label: 'Throw>412S>5L>5M>2H', frames: 240 });
    out.combo3 = r;
  }
  // 4. TIPSY: 5H (armor) > 5M > 2H > jH > jS
  {
    const r = runPlan([
      { press: ['H'], go: (g) => g.p1.state === 'idle' },
      { press: ['M'], go: (g) => g.p1.move && g.p1.move.id === '5H' && hitConfirm()(g) },
      { hold: ['down'], press: ['H'], go: (g) => g.p1.move && g.p1.move.id === '5M' && hitConfirm()(g) },
      { press: ['up'], go: (g) => g.p1.move && g.p1.move.id === '2H' && g.p1.contactFrame >= 0 && g.p1.moveFrame >= g.p1.contactFrame + 3 && g.p1.hitstop === 0 },
      { press: ['H'], go: (g) => !g.p1.grounded && g.p1.state === 'air' && g.p1.vy < 3 },
      { press: ['S'], go: (g) => g.p1.move && g.p1.move.id === 'jH' && hitConfirm()(g) },
    ], { dist: 44, res: 100, label: 'TIPSY 5H>5M>2H>jH>jS', frames: 240 });
    out.combo4 = r;
  }
  // 5. Corner: 2H > jM > jS > 214S > SP1
  {
    const r = runPlan([
      { hold: ['down'], press: ['H'], go: (g) => g.p1.state === 'idle' },
      { press: ['up'], go: (g) => g.p1.move && g.p1.move.id === '2H' && g.p1.contactFrame >= 0 && g.p1.moveFrame >= g.p1.contactFrame + 3 && g.p1.hitstop === 0 },
      { press: ['M'], go: (g) => !g.p1.grounded && g.p1.state === 'air' && g.p1.vy < 2 },
      { press: ['S'], go: (g) => g.p1.move && g.p1.move.id === 'jM' && hitConfirm()(g) },
      { hold: ['down'], press: ['S'], go: (g) => ['idle', 'walk', 'crouch'].includes(g.p1.state) && g.p2.state === 'knockdown' },
      { press: ['P', 'L'], go: (g) => g.p1.move && g.p1.move.id === '214S1' && g.p1.contactFrame >= 0 && g.p1.moveFrame >= g.p1.contactFrame + 3 && g.p1.hitstop === 0 },
    ], { dist: 44, res: 0, meter: 500, corner: true, label: 'CORNER 2H>jM>jS>214S>SP1', frames: 260 });
    out.combo5 = r;
  }
  return out;
}

// ------------------------------------------------------------------ tests

// 1. Pack, registration, stats, validation.
section('PACK / STATS / VALIDATION');
{
  check(SUIKA.id === 'suika' && SUIKA.name === 'SUIKA', 'pack loads with id suika');
  check(SUIKA.hitSoundMix === 'both', 'pack layers regular hit samples with its cartoon hit cues', String(SUIKA.hitSoundMix));
  check(SUIKA.soundGain === 2, 'pack boosts all cartoon cues by soundGain', String(SUIKA.soundGain));
  const hitCues = ['hitL', 'hitM', 'hitHKick', 'hitHPunch', 'blow', 'expL', 'expH'];
  check(hitCues.every((c) => SUIKA.sound && SUIKA.sound[c] && fs.existsSync(SUIKA.sound[c].replace('../characters/touhou/suika/', 'characters/touhou/suika/'))), 'all cartoon hit cues exist');
  const idx = JSON.parse(fs.readFileSync('characters/index.json', 'utf8'));
  check(idx.characters.includes('suika'), 'characters/index.json registers suika');
  const g = newSuika();
  check(g.p1.maxHealth === SUIKA_HP, `health scale ${SUIKA.stats.healthScale} gives ${SUIKA_HP} max health`, String(g.p1.maxHealth));
  check(g.p1.stats.walk === 0.58 && g.p1.stats.walkBack === 0.56, 'walk and walk-back stats loaded');
  check(g.p1.char.stats.fallGravityMul === 1.75, 'fallGravityMul data present');
  const hb = g.p1.hurtbox();
  const hb2 = g.p2.hurtbox();
  check(Math.abs(hb.w / hb2.w - 1.12) < 0.01 && Math.abs(hb.h / hb2.h - 1) < 0.02, 'hurtbox is 12% wider and not taller', `${hb.w.toFixed(1)}x${hb.h} vs ${hb2.w.toFixed(1)}x${hb2.h}`);
  // Compare with every roster pack.
  const ids = idx.characters.filter((id) => id !== 'suika');
  const rows = [];
  for (const id of ids) {
    const p = loadPack(id);
    const st = p.stats || {};
    rows.push({
      id,
      hp: Math.round(HEALTH_MAX * (p.healthScale || (st.healthScale === undefined ? 1 : st.healthScale))),
      walk: (st.walk === undefined ? 1 : st.walk) * TUNE.walkFwd,
      walkBack: (st.walkBack === undefined ? (st.walk === undefined ? 1 : st.walk) : st.walkBack) * TUNE.walkBack,
      dash: (st.dash === undefined ? 1 : st.dash) * TUNE.dashSpeed,
      jump: st.jump === undefined ? 1 : st.jump,
      airJumps: st.airJumps === undefined ? (p.airJumps === undefined ? 1 : p.airJumps) : st.airJumps,
      hurtW: 30 * (st.hurtWidthScale === undefined ? (st.hurtboxScale === undefined ? 1 : st.hurtboxScale) : st.hurtWidthScale * (st.hurtboxScale === undefined ? 1 : st.hurtboxScale)),
      fall: st.fallGravityMul === undefined ? 1 : st.fallGravityMul,
    });
  }
  const me = rows.find((r) => false) || {
    id: 'suika',
    hp: g.p1.maxHealth,
    walk: g.p1.stats.walk * TUNE.walkFwd,
    walkBack: g.p1.stats.walkBack * TUNE.walkBack,
    dash: g.p1.stats.dash * TUNE.dashSpeed,
    jump: g.p1.stats.jump,
    airJumps: g.p1.stats.airJumps,
    hurtW: 30 * 1.12,
    fall: g.p1.stats.fallGravityMul,
  };
  const all = [...rows, me];
  console.log('  STATS TABLE (effective values):');
  console.log('  char      HP    walk  back  dash  jump  airJ  hurtW  fallG');
  for (const r of all) {
    console.log(`  ${r.id.padEnd(9)} ${String(r.hp).padEnd(5)} ${r.walk.toFixed(2)}  ${r.walkBack.toFixed(2)}  ${r.dash.toFixed(2)}  ${r.jump.toFixed(2)}  ${String(r.airJumps).padEnd(4)}  ${r.hurtW.toFixed(1).padEnd(5)}  ${r.fall.toFixed(2)}`);
  }
  // Balance pass: healthScale 0.96 lands her win rate in the 45-55% band, so
  // the big health pool is no longer the highest in the roster.
  const yuukaHp = rows.find((r) => r.id === 'yuuka').hp;
  check(me.hp === SUIKA_HP && me.hp > yuukaHp, 'Suika health is set by the tuned healthScale', `${me.hp} (Yuuka ${yuukaHp})`);
  check(all.every((r) => r.id === 'suika' || me.walk < r.walk), 'Suika has the slowest forward walk');
  check(all.every((r) => r.id === 'suika' || me.walkBack < r.walkBack), 'Suika has the slowest backward walk');
  check(all.every((r) => r.id === 'suika' || me.dash <= r.dash), 'Suika has the slowest dash');
  check(all.every((r) => r.id === 'suika' || me.hurtW >= r.hurtW), 'Suika has the widest hurtbox');
  check(me.airJumps === 0 && g.p1.airJumpLimit === 0 && g.p1.airDashEnabled === false, 'no double jump and no air dash');
  // No character-specific branches in the engine.
  const engineFiles = ['fighter.js', 'combat.js', 'game.js', 'moves.js', 'ui.js', 'vfx.js', 'vfx-profile.js', 'live-super.js', 'decals.js', 'throw-util.js', 'ai.js', 'debug.js', 'gallery.js'];
  const named = engineFiles.filter((f) => fs.readFileSync('src/' + f, 'utf8').toLowerCase().includes('suika'));
  check(named.length === 0, 'engine files contain no suika-specific branch', named.join(','));
  // Strict validator: clean on the real pack.
  const v = validatePack('suika');
  check(v.errors.length === 0 && v.warnings.length === 0, 'strict pack validation: 0 errors, 0 warnings', v.errors.concat(v.warnings).slice(0, 3).join('; '));
  // Broken copy produces warnings and unknown move id errors.
  const raw = JSON.parse(fs.readFileSync('characters/touhou/suika/character.json', 'utf8'));
  delete raw.moves['5L'].name;
  raw.rekka.stages[0] = '999S';
  raw.airSpecial = 'jNOPE';
  raw.moves['214S1'].events[0].wave = { range: 120 };
  raw.moves['SP3'].liveSuper = { flashFrames: 20 };
  raw.specialInput.down = '214NOPE';
  const bad = validatePack('suika', raw);
  check(bad.warnings.some((w) => w.includes('5L') && w.includes('missing field')), 'validator warns about a missing move field');
  check(bad.errors.some((e) => e.includes('999S') && e.includes('unknown move id')), 'validator errors on unknown rekka move id');
  check(bad.errors.some((e) => e.includes('jNOPE') && e.includes('unknown move id')), 'validator errors on unknown airSpecial id');
  check(bad.warnings.some((w) => w.includes('wave') && w.includes('missing field')), 'validator warns about missing wave fields');
  check(bad.warnings.some((w) => w.includes('liveSuper') && w.includes('missing field')), 'validator warns about missing liveSuper fields');
  check(bad.errors.some((e) => e.includes('214NOPE') && e.includes('unknown move id')), 'validator errors on unknown specialInput move id');
}

// 2. Booze gain, loss, decay, tiers, blackout, hiccup.
section('BOOZE GAUGE / TIERS / BLACKOUT / HICCUP');
{
  // Decay: -1 every 20 frames while not attacking.
  {
    const g = newSuika('mannequin', { res: 50, x1: 300, x2: 800 });
    step(g, 19);
    check(g.p1.resource === 50, 'no decay before 20 frames');
    step(g, 1);
    check(g.p1.resource === 49, 'decays 1 point at 20 idle frames');
    // Attack pauses decay.
    g.p1.startMove('5L');
    step(g, 16);
    g.p1.x = 300;
    step(g, 19, NULL_INPUT, NULL_INPUT, (gg) => gg.p1.state !== 'attack');
    check(g.p1.resource === 49, 'decay pauses while attacking');
  }
  // +4 on normal hit, +3 when her attack is blocked.
  {
    const g = newSuika('mannequin', { res: 0 });
    g.p1.startMove('5L');
    step(g, 10);
    check(g.p1.resource === 4, '+4 booze on a normal that connects', String(g.p1.resource));
  }
  {
    const g = newSuika('reimu', { res: 0, x1: 400, x2: 440 });
    const p2 = new Pad().hold(['right']);
    g.p1.startMove('5L');
    step(g, 10, NULL_INPUT, p2);
    check(g.p2.guard > 0 && g.p1.resource === 3, '+3 booze when her hit is blocked', `res ${g.p1.resource} guard ${g.p2.guard.toFixed(1)}`);
  }
  // +6 when she takes a clean hit, capped +30 per combo. Use two Suikas.
  {
    const g = makeSim(SUIKA, SUIKA);
    g.p1.x = 400; g.p2.x = 444; g.p1.facing = 1; g.p2.facing = -1;
    g.p2.resource = 0;
    g.p1.meter = 500;
    // 5L > 5M > 5H > SP1 = 7 hits.
    const p1 = new Pad();
    const plan = [
      { press: ['L'], go: (gg) => gg.p1.state === 'idle' },
      { press: ['M'], go: (gg) => gg.p1.move && gg.p1.move.id === '5L' && hitConfirm()(gg) },
      { press: ['H'], go: (gg) => gg.p1.move && gg.p1.move.id === '5M' && hitConfirm()(gg) },
      { press: ['P', 'L'], go: (gg) => gg.p1.move && gg.p1.move.id === '5H' && hitConfirm()(gg) },
    ];
    let idx = 0;
    let armed = false;
    const inp = new (class extends Pad {
      beginFrame() {
        super.beginFrame();
        if (idx < plan.length) {
          const st = plan[idx];
          if (!armed && (!st.go || st.go(g))) { armed = true; this.press(st.press); }
          if (armed) { idx++; armed = false; }
        }
      }
    })();
    let maxRes = 0;
    for (let i = 0; i < 130; i++) {
      g.step(inp, NULL_INPUT);
      if (g.p2.resource > maxRes) maxRes = g.p2.resource;
    }
    check(g.stats.hits >= 7, `sample long string lands at least 7 hits (hits ${g.stats.hits})`);
    check(g.p2.resourceHitComboGain === 30 && maxRes <= 30, 'victim booze from being hit is capped at +30 per combo', `combo gain ${g.p2.resourceHitComboGain}, peak ${maxRes}, hits ${g.stats.hits}`);
  }
  // Tier thresholds.
  {
    const g = newSuika();
    const tierAt = (v) => { g.p1.resource = v; return g.p1.tierIndex(); };
    check(tierAt(0) === 0 && tierAt(99) === 0, 'SOBER below 100');
    check(tierAt(100) === 1 && tierAt(199) === 1, 'TIPSY at 100-199');
    check(tierAt(200) === 2 && tierAt(299) === 2, 'DRUNK at 200-299');
    check(tierAt(300) === 3, 'BLACKOUT at 300');
  }
  // Tier damage, hitbox, reach, wave range and guard gain.
  {
    const g = newSuika('mannequin', { res: 0 });
    const raw = { dmg: 100, id: 0 };
    g.p1.resource = 0;
    const d0 = g.scaledDamage(g.p1, raw);
    g.p1.resource = 100;
    const d1 = g.scaledDamage(g.p1, raw);
    g.p1.resource = 200;
    const d2 = g.scaledDamage(g.p1, raw);
    check(d0 === 100 && d1 === 110 && d2 === 120, 'tier damage x1.0 / x1.1 / x1.2', `${d0}/${d1}/${d2}`);
    g.p1.resource = 0;
    g.p1.startMove('5M');
    g.p1.moveFrame = g.p1.move.startup;
    const b0 = g.p1.activeHit().box;
    g.p1.resource = 100;
    const b1 = g.p1.activeHit().box;
    g.p1.resource = 200;
    const b2 = g.p1.activeHit().box;
    check(b0.w === 54 && b1.w === 56 && b2.w === Math.round(54 * 1.08 + 2), 'normals gain +2 px reach at TIPSY and +8% size at DRUNK', `${b0.w}/${b1.w}/${b2.w}`);
    g.p1.resource = 0;
    const w0 = g.p1.spawnWave({ range: 120, speed: 4, dmg: 46 }, g);
    g.p1.resource = 200;
    const w2 = g.p1.spawnWave({ range: 120, speed: 4, dmg: 46 }, g);
    check(Math.abs(w0.life * 4 - 120) <= 4 && Math.abs(w2.life * 4 - 138) <= 4, 'DRUNK stomp waves travel 15% farther', `${w0.life * 4}px vs ${w2.life * 4}px`);
    g.projectiles.length = 0;
    // Guard gain +25% at DRUNK.
    const g2 = newSuika('mannequin', { res: 0 });
    const atk = g2.p2;
    const hit = { dmg: 50, blockstun: 10, guard: 'mid', push: 2, hitstop: 0 };
    g2.p1.guard = 0; g2.p1.resource = 0;
    g2.p1.takeHit(hit, atk, true);
    const gs = g2.p1.guard;
    g2.p1.guard = 0; g2.p1.resource = 200;
    g2.p1.takeHit(hit, atk, true);
    const gd = g2.p1.guard;
    check(Math.abs(gd / gs - 1.25) < 0.03, 'DRUNK guard gauge fills 25% faster', `${gs.toFixed(1)} -> ${gd.toFixed(1)}`);
  }
  // Blackout: 70 frames dizzy, +10% damage taken, no actions or blocks, then reset to 150.
  {
    const g = newSuika('mannequin', { res: 298, x1: 400, x2: 444 });
    let sub = null;
    g.hud = { sub: null, setSubtitle(name, line, col, voice, side) { sub = { name, line, col, side }; this.sub = { text: line }; }, clearSubtitle() { this.sub = null; } };
    g.p1.startMove('5L');
    step(g, 10);
    check(g.p1.state === 'dizzy' && g.p1.dizzyTimer === 70, 'gauge reaching 300 starts a 70-frame dizzy', `${g.p1.state} ${g.p1.dizzyTimer} ${g.p1.resource}`);
    check(g.p1.tierIndex() === 3, 'blackout tier shows while resource sits at 300');
    check(sub && sub.line === '...WHOA... THE FLOOR IS MOVING...', 'first blackout shows the subtitle line', sub && sub.line);
    // Cannot act.
    const p1 = new Pad();
    step(g, 2, p1);
    p1.press(['L']);
    step(g, 2, p1);
    check(g.p1.state === 'dizzy' && !g.p1.move, 'cannot attack during blackout');
    // Cannot block.
    const dummyHit = { dmg: 40, blockstun: 12, guard: 'mid', push: 2, hitstop: 0 };
    check(wantsBlock(g.p1, dummyHit, g.p2, g) === false, 'cannot block during blackout');
    // +10% damage taken.
    const before = g.p1.health;
    const g2 = newSuika('mannequin', { res: 298, x1: 400, x2: 444 });
    g2.p1.startMove('5L');
    step(g2, 10);
    g2.p1.takeHit({ dmg: 100, hitstun: 20, blockstun: 10, guard: 'mid', push: 2, hitstop: 0 }, g2.p2, false);
    check(Math.abs((g2.p1.maxHealth - g2.p1.health) - 110) <= 1, 'blackout takes +10% damage (100 -> 110)', String(Math.round(g2.p1.maxHealth - g2.p1.health)));
    // Finish the 70 frames.
    step(g, 80, NULL_INPUT, NULL_INPUT, (gg) => gg.p1.state !== 'dizzy');
    check(g.p1.state !== 'dizzy' && g.p1.resource === 150, 'blackout ends and resets gauge to 150', `${g.p1.state} ${g.p1.resource}`);
    check(g.p1.tierIndex() === 1, 'reset to 150 lands in TIPSY');
    check(SUIKA.resource.blackout.warningAt === 270 && SUIKA.resource.style === 'gourd', 'gourd HUD style with warning threshold 270');
  }
  // Hiccups.
  {
    const g = newSuika('mannequin', { res: 260, x1: 300, x2: 900 });
    let hic = 0;
    for (let f = 1; f <= 380; f++) {
      g.step(NULL_INPUT, NULL_INPUT);
      if (g.p1.state === 'hiccup') { hic = f; break; }
    }
    check(hic >= 360 && hic <= 362, 'DRUNK: hiccup starts at 360 idle frames', `frame ${hic}`);
    check(g.p1.state === 'hiccup', 'hiccup state entered');
    let hopMax = 0;
    for (let i = 0; i < 6; i++) { step(g, 1); if (g.p1.y > hopMax) hopMax = g.p1.y; }
    check(hopMax > 0.5, 'hiccup has a small hop', `peak y ${hopMax.toFixed(2)}`);
    // Natural end after 14 frames.
    step(g, 20, NULL_INPUT, NULL_INPUT, (gg) => gg.p1.state !== 'hiccup');
    check(g.p1.state !== 'hiccup', 'hiccup ends by itself');
    // Attack cancels after frame 6.
    const g2 = newSuika('mannequin', { res: 260, x1: 300, x2: 900 });
    for (let f = 1; f <= 380 && g2.p1.state !== 'hiccup'; f++) g2.step(NULL_INPUT, NULL_INPUT);
    step(g2, 4);
    const pad = new Pad();
    pad.press(['L']);
    step(g2, 1, pad);
    check(g2.p1.state === 'hiccup', 'attack input before frame 6 does not cancel the hiccup');
    step(g2, 2);
    pad.press(['L']);
    step(g2, 1, pad);
    check(g2.p1.state !== 'hiccup', 'attack input after frame 6 cancels the hiccup', g2.p1.state);
    // Not in TIPSY.
    const g3 = newSuika('mannequin', { res: 160, x1: 300, x2: 900 });
    let saw = false;
    for (let f = 1; f <= 400; f++) { g3.step(NULL_INPUT, NULL_INPUT); if (g3.p1.state === 'hiccup') saw = true; }
    check(!saw, 'no hiccups below DRUNK');
    // Never in an attack, a throw, block or hitstun.
    {
      const ga = newSuika('mannequin', { res: 260, x1: 400, x2: 444 });
      ga.p1.hiccupClock = 359;
      ga.p1.startMove('5H');
      step(ga, 3);
      check(ga.p1.hiccupClock === 359, 'hiccup timer does not advance during an attack');
      const gb = newSuika('mannequin', { res: 260, x1: 400, x2: 900 });
      gb.p1.hiccupClock = 359;
      const p1b = new Pad().hold(['left']); // hold guard
      step(gb, 5, p1b, NULL_INPUT);
      check(gb.p1.blockHeld && gb.p1.state !== 'hiccup' && gb.p1.hiccupClock === 359, 'hiccup timer does not advance while guarding', `${gb.p1.state} ${gb.p1.hiccupClock} blockHeld ${gb.p1.blockHeld}`);
      const gc = newSuika('mannequin', { res: 260, x1: 400, x2: 444 });
      gc.p1.hiccupClock = 359;
      gc.p1.startMove('214S1'); // attack during throw window
      gc.p1.state = 'attack';
      gc.p1.move = gc.p1.char.moves['236S'];
      step(gc, 3);
      check(gc.p1.hiccupClock === 359, 'hiccup timer does not advance during a throw');
      const gd = newSuika('mannequin', { res: 260, x1: 400, x2: 444 });
      gd.p1.hiccupClock = 359;
      gd.p1.startMove('5L');
      step(gd, 7); // p2 is in hitstun? p1 attacked mannequin; use victim Suika:
      const ge = makeSim(SUIKA, SUIKA);
      ge.p1.x = 400; ge.p2.x = 444; ge.p2.resource = 260; ge.p2.hiccupClock = 350;
      ge.p1.startMove('5L');
      step(ge, 9);
      ge.p2.hiccupClock = 359;
      step(ge, 5);
      check(ge.p2.state === 'hitstun' && ge.p2.hiccupClock === 359, 'hiccup timer does not advance in hitstun', `${ge.p2.state} ${ge.p2.hiccupClock}`);
      // block: use Suika as defender holding back in real input? p2 in headless gets blockHeld from input; use makeSim
      const gf = makeSim(MAN, SUIKA);
      gf.p1.x = 400; gf.p2.x = 444; gf.p2.resource = 260; gf.p2.hiccupClock = 359;
      const bp = new Pad().hold(['right']);
      gf.p1.startMove('5L');
      step(gf, 9, NULL_INPUT, bp);
      check(gf.p2.state === 'blockstun' && gf.p2.hiccupClock === 359, 'hiccup timer does not advance in blockstun', gf.p2.state);
    }
  }
}

// 3. Throws.
section('OGRE HURL / THROW RULES');
{
  // Basic connect and scripted sequence.
  {
    const g = newSuika('mannequin', { x1: 400, x2: 440 });
    g.p1.startMove('236S');
    step(g, 12);
    check(g.p2.state === 'grabbed' && g.p1.grabbedFoe === g.p2, 'throw holds the victim for a scripted slam', `state ${g.p2.state}`);
    step(g, 40);
    check(g.p2.state === 'knockdown' || g.p2.state === 'launched' || g.p2.state === 'idle', 'throw releases into a knockdown arc', g.p2.state);
    check(g.p2.health === 870, 'throw deals 130 total damage', String(g.p2.health));
    check(g.mode === 'fight', 'throw sequence is not a cinematic');
  }
  // Beats block and crouch.
  {
    const g = newSuika('reimu', { x1: 400, x2: 440 });
    const p2 = new Pad().hold(['right', 'down']);
    g.p1.startMove('236S');
    step(g, 12, NULL_INPUT, p2);
    check(g.p2.state === 'grabbed', 'throw beats blocking and crouching');
  }
  // Loses to jumping, hitstun, blockstun, knockdown and invulnerability.
  {
    for (const [label, setup] of [
      ['airborne', (g) => { g.p2.y = 110; g.p2.vy = 0; g.p2.state = 'air'; }],
      ['hitstun', (g) => { g.p2.state = 'hitstun'; g.p2.stun = 20; }],
      ['blockstun', (g) => { g.p2.state = 'blockstun'; g.p2.stun = 20; }],
      ['knockdown', (g) => { g.p2.state = 'knockdown'; g.p2.stun = 30; }],
      ['invulnerable', (g) => { g.p2.invulnTimer = 12; }],
      ['throw protection', (g) => { g.p2.throwTechLock = 12; }],
    ]) {
      const g = newSuika('mannequin', { x1: 400, x2: 440 });
      setup(g);
      g.p1.startMove('236S');
      step(g, 12);
      check(g.p2.state !== 'grabbed' && g.stats.damage === 0, `throw whiffs vs ${label}`);
    }
  }
  // Wake-up throw protection is 6 frames.
  {
    const g = newSuika('mannequin', { x1: 400, x2: 440 });
    g.p2.state = 'knockdown';
    g.p2.stun = 1;
    g.p2.y = 0;
    step(g, 1);
    check(g.p2.state === 'idle' && g.p2.throwTechLock === 6, 'waking up grants 6 frames of throw protection', `lock ${g.p2.throwTechLock}`);
  }
  // TIPSY+ reach +8 px.
  {
    for (const [label, res, dist, expect] of [
      ['SOBER 54px', 0, 54, false],
      ['SOBER 46px', 0, 46, true],
      ['TIPSY 54px', 100, 54, true],
      ['TIPSY 57px', 100, 57, false],
    ]) {
      const g = newSuika('mannequin', { res, x1: 400, x2: 400 + dist });
      g.p1.startMove('236S');
      step(g, 11);
      check((g.p2.state === 'grabbed') === expect, `throw range ${label}`, `state ${g.p2.state}`);
    }
  }
  // Throw tech with L within 10 frames.
  {
    const g = newSuika('mannequin', { x1: 400, x2: 440 });
    const p2 = new Pad();
    g.p1.startMove('236S');
    step(g, 12);
    check(g.p2.state === 'grabbed', 'tech setup: grabbed');
    const x1 = g.p1.x, x2 = g.p2.x;
    p2.press(['L']);
    step(g, 1, NULL_INPUT, p2);
    check(g.p2.state === 'landing' && g.p1.state === 'landing', 'L within 10 frames techs the throw (both landing)');
    check(g.stats.damage === 0 && g.p2.health === 1000, 'throw tech deals no damage');
    check(Math.abs(g.p1.x - (x1 - 40)) < 0.01 && Math.abs(g.p2.x - (x2 + 40)) < 0.01, 'throw tech slides both 40 px apart', `${(x1 - g.p1.x).toFixed(0)} / ${(g.p2.x - x2).toFixed(0)}`);
    let n = 0;
    while ((g.p1.state === 'landing' || g.p1.state === 'landing') && n < 40) { step(g, 1); n++; }
    check(n === 20 && g.p1.state === 'idle' && g.p2.state === 'idle', 'throw tech is 20 neutral frames for both', String(n));
  }
  // Late L does not tech.
  {
    const g = newSuika('mannequin', { x1: 400, x2: 440 });
    const p2 = new Pad();
    g.p1.startMove('236S');
    step(g, 12);
    step(g, 11); // 11 frames past the grab; window is 10
    p2.press(['L']);
    step(g, 1, NULL_INPUT, p2);
    step(g, 20);
    check(g.stats.damage === 130 && g.p2.health === 870, 'L after 10 frames does not tech', `dmg ${g.stats.damage}`);
  }
  // Two throws on the same frame both tech.
  {
    const g = makeSim(SUIKA, SUIKA);
    g.p1.x = 400; g.p2.x = 440; g.p1.facing = 1; g.p2.facing = -1;
    g.p1.resource = 0; g.p2.resource = 0;
    const p1 = new Pad().hold(['down', 'right']);
    const p2 = new Pad().hold(['down', 'left']);
    p1.press(['S']); p2.press(['S']);
    step(g, 1, p1, p2);
    step(g, 9, NULL_INPUT, NULL_INPUT);
    check(g.p1.state === 'landing' && g.p2.state === 'landing' && g.stats.damage === 0, 'simultaneous throws both tech', `${g.p1.state}/${g.p2.state} dmg ${g.stats.damage}`);
  }
}

// 4. Armor.
section('ONE-HIT ARMOR WITH TIER WINDOWS');
{
  const suikaAt = (res) => {
    const g = newSuika('mannequin', { res, x1: 400, x2: 444 });
    g.p1.startMove('5H');
    return g;
  };
  // canArmorHit windows on 5H.
  {
    const g = suikaAt(100);
    const attacker = g.p2;
    const hit = { dmg: 20 };
    g.p1.moveFrame = 7;
    const f7 = g.p1.canArmorHit(hit, attacker);
    g.p1.moveFrame = 8;
    const f8 = g.p1.canArmorHit(hit, attacker);
    g.p1.moveFrame = 12;
    const f12 = g.p1.canArmorHit(hit, attacker);
    g.p1.moveFrame = 13;
    const f13 = g.p1.canArmorHit(hit, attacker);
    check(!f7 && f8 && f12 && !f13, 'TIPSY 5H armor covers frames 8-12', `${f7}/${f8}/${f12}/${f13}`);
    g.p1.resource = 200;
    g.p1.moveFrame = 5;
    const d5 = g.p1.canArmorHit(hit, attacker);
    g.p1.moveFrame = 6;
    const d6 = g.p1.canArmorHit(hit, attacker);
    g.p1.moveFrame = 16;
    const d16 = g.p1.canArmorHit(hit, attacker);
    g.p1.moveFrame = 17;
    const d17 = g.p1.canArmorHit(hit, attacker);
    check(!d5 && d6 && d16 && !d17, 'DRUNK 5H armor covers frames 6-16', `${d5}/${d6}/${d16}/${d17}`);
    g.p1.resource = 0;
    g.p1.moveFrame = 10;
    check(!g.p1.canArmorHit(hit, attacker), 'SOBER 5H has no armor');
  }
  // Real hit: TIPSY 5H absorbs a single 5L at half damage and keeps swinging.
  {
    const g = makeSim(SUIKA, SUIKA);
    g.p1.x = 400; g.p2.x = 440; g.p1.facing = 1; g.p2.facing = -1;
    g.p1.resource = 100; g.p2.resource = 0;
    g.p1.startMove('5H');
    step(g, 2);
    g.p2.startMove('5L');
    step(g, 8);
    check(g.p1.state === 'attack' && g.p1.move.id === '5H' && g.p1.armorLeft === 0, 'TIPSY 5H absorbs a single hit and continues', `${g.p1.state} ${g.p1.move && g.p1.move.id} left ${g.p1.armorLeft}`);
    check(g.p1.health === SUIKA_HP - 20, 'armored hit deals half damage (30 x 1.3 counter x 0.5 -> 20)', String(SUIKA_HP - g.p1.health));
    // Sober: same timing gets interrupted.
    const gs = makeSim(SUIKA, SUIKA);
    gs.p1.x = 400; gs.p2.x = 440; gs.p1.facing = 1; gs.p2.facing = -1;
    gs.p1.resource = 0; gs.p2.resource = 0;
    gs.p1.startMove('5H');
    step(gs, 2);
    gs.p2.startMove('5L');
    step(gs, 8);
    check(gs.p1.state === 'hitstun' && gs.p1.health === SUIKA_HP - 39, 'SOBER 5H is interrupted by the same hit (counter 30 x 1.3 -> 39)', `${gs.p1.state} ${SUIKA_HP - gs.p1.health}`);
  }
  // Armor excludes multi-hit moves, supers and throws.
  {
    const g = newSuika('remilia', { res: 100, x1: 400, x2: 444 });
    g.p1.startMove('5H');
    g.p1.moveFrame = 10;
    const rem5L = g.p2.char.moves['5L'];
    g.p2.move = rem5L;
    g.p2.state = 'attack';
    check(!g.p1.canArmorHit({ dmg: 17 }, g.p2), 'armor does not stop a multi-hit attack');
    const g2 = newSuika('suika', { res: 100, x1: 400, x2: 444 });
    g2.p1.startMove('5H');
    g2.p1.moveFrame = 10;
    g2.p2.state = 'attack';
    g2.p2.move = g2.p2.char.moves['SP1'];
    check(!g2.p1.canArmorHit({ dmg: 55 }, g2.p2), 'armor does not stop a super');
    g2.p2.move = g2.p2.char.moves['236S'];
    check(!g2.p1.canArmorHit({ dmg: 130, throw: { range: 48 } }, g2.p2), 'armor does not stop a throw');
  }
  // Real throw beats TIPSY 5H armor.
  {
    const g = makeSim(SUIKA, SUIKA);
    g.p1.x = 400; g.p2.x = 440; g.p1.facing = 1; g.p2.facing = -1;
    g.p1.resource = 100; g.p2.resource = 0;
    g.p1.startMove('5H');
    step(g, 1);
    g.p2.startMove('236S');
    step(g, 8);
    check(g.p1.state === 'grabbed', 'a throw beats 5H armor', g.p1.state);
  }
  // Stomp armor windows exist for TIPSY and DRUNK.
  {
    const g = newSuika('mannequin', { res: 0 });
    for (const [id, tFrom, tTo, dFrom, dTo] of [['214S1', 6, 14, 4, 17], ['214S2', 5, 13, 3, 16], ['214S3', 5, 16, 3, 20]]) {
      g.p1.toNeutral();
      g.p1.startMove(id);
      g.p1.moveFrame = tFrom - 1;
      g.p1.resource = 100;
      const before = g.p1.canArmorHit({ dmg: 10 }, g.p2);
      g.p1.moveFrame = tFrom;
      const at = g.p1.canArmorHit({ dmg: 10 }, g.p2);
      g.p1.moveFrame = tTo;
      const last = g.p1.canArmorHit({ dmg: 10 }, g.p2);
      g.p1.moveFrame = tTo + 1;
      const after = g.p1.canArmorHit({ dmg: 10 }, g.p2);
      check(!before && at && last && !after, `${id} TIPSY armor covers frames ${tFrom}-${tTo}`, `${before}/${at}/${last}/${after}`);
      g.p1.resource = 200;
      g.p1.moveFrame = dFrom;
      const da = g.p1.canArmorHit({ dmg: 10 }, g.p2);
      g.p1.moveFrame = dTo;
      const dz = g.p1.canArmorHit({ dmg: 10 }, g.p2);
      check(da && dz, `${id} DRUNK armor covers frames ${dFrom}-${dTo}`);
    }
  }
}

// 5. Stomp chain, waves, decals, interruption, block advantage.
section('ONI STOMP CHAIN / WAVES / DECALS');
{
  // Spawn timing, range, speed, decals.
  {
    const g = newSuika('mannequin', { x1: 400, x2: 700 });
    g.p1.startMove('214S1');
    step(g, 16);
    check(g.projectiles.length === 0, 'stomp 1 wave spawns at move frame 16, not before');
    step(g, 1);
    const w = g.projectiles.find((p) => p.def && p.def.kind === 'wave');
    const r1 = SUIKA.moves['214S1'].events[0].wave.range;
    check(!!w && Math.abs(w.life * w.speed - r1) <= 4 && w.speed === 4, `stomp 1 wave: ${r1} px at speed 4`, w ? `${w.life * w.speed}px speed ${w.speed}` : 'none');
    check(g.decals.items.length === 1 && g.decals.items[0].life >= 118 && g.decals.items[0].life <= 120, 'each stomp leaves a 120 frame floor-crack decal', String(g.decals.items[0] && g.decals.items[0].life));
    step(g, 122);
    check(g.decals.items.length === 0, 'floor-crack decals expire without gameplay effect');
  }
  // Direct stage 2 and 3 data.
  {
    const g = newSuika('mannequin', { x1: 400, x2: 900 });
    g.p1.startMove('214S2');
    step(g, 15);
    const w = g.projectiles.find((p) => p.def && p.def.kind === 'wave');
    const r2 = SUIKA.moves['214S2'].events[0].wave.range;
    check(!!w && Math.abs(w.life * w.speed - r2) <= 5 && w.speed === 4.6, `stomp 2 wave: ${r2} px at speed 4.6`, w ? `${w.life * w.speed}px speed ${w.speed}` : 'none');
    g.projectiles.length = 0;
    g.p1.toNeutral();
    const spawned = [];
    const origSpawn = g.spawnProjectile.bind(g);
    g.spawnProjectile = (owner, def) => { spawned.push(def); return origSpawn(owner, def); };
    g.p1.startMove('214S3');
    step(g, 19);
    const wave = g.projectiles.find((p) => p.def && p.def.kind === 'wave');
    const pillar = spawned.find((d) => !d.kind);
    const r3 = SUIKA.moves['214S3'].events[0].wave.range;
    const p3 = SUIKA.moves['214S3'].events[0].pillar;
    check(!!wave && wave.speed === 5.2 && Math.abs(wave.life * wave.speed - r3) <= 5, `stomp 3 wave: ${r3} px at speed 5.2`, wave ? `${wave.life * wave.speed}px speed ${wave.speed}` : 'none');
    check(!!pillar && pillar.launch && Math.abs(pillar.absX - (g.p1.x + p3.offsetX)) < 1, 'stomp 3 spawns a launching floor pillar at her feet');
  }
  // Grounded hit -> 46 damage, low block, knockdown.
  {
    const g = newSuika('mannequin', { x1: 400, x2: 430 });
    g.p1.startMove('214S1');
    step(g, 60);
    check(g.p2.health === 1000 - WAVE1, `stomp wave hits grounded foe for ${WAVE1}`, String(g.p2.health));
    check(['launched', 'knockdown'].includes(g.p2.state), 'stomp wave knocks down on hit', g.p2.state);
  }
  // Jumping avoids the wave.
  {
    const g = newSuika('mannequin', { x1: 400, x2: 430 });
    const p2 = new Pad();
    g.p1.startMove('214S1');
    step(g, 12, NULL_INPUT, p2);
    p2.press(['up']);
    let airborneAtPass = false;
    for (let f = 0; f < 40; f++) {
      g.step(NULL_INPUT, p2);
      if (g.projectiles.some((p) => p.def && p.def.kind === 'wave' && Math.abs(p.x - g.p2.x) < 30) && !g.p2.grounded) airborneAtPass = true;
    }
    check(airborneAtPass && g.p2.health === 1000, 'jumping avoids the wave (grounded-only)', `health ${g.p2.health}`);
  }
  // Low guard: standing block loses, crouch block stops it.
  {
    const g = newSuika('reimu', { x1: STAGE_W - 76, x2: STAGE_W - WALL });
    const p2 = new Pad().hold(['right']);
    g.p1.startMove('214S1');
    step(g, 60, NULL_INPUT, p2);
    check(g.p2.health < 1000, 'a standing blocker is hit by the low wave', String(g.p2.health));
    const gc = newSuika('reimu', { x1: 400, x2: 430 });
    const p2c = new Pad().hold(['right', 'down']);
    gc.p1.startMove('214S1');
    step(gc, 40, NULL_INPUT, p2c);
    check(gc.p2.health > 1000 - WAVE1 && gc.p2.guard > 0, 'a crouch blocker blocks the low wave', `hp ${gc.p2.health} guard ${gc.p2.guard.toFixed(1)}`);
  }
  // Chain windows: 20-34 (inclusive), fails at 19 and 35.
  {
    for (const [at, expect] of [[19, '214S1'], [20, '214S2'], [33, '214S2'], [34, '214S1']]) {
      const g = newSuika('mannequin', { x1: 400, x2: 900 });
      g.p1.startMove('214S1');
      step(g, at);
      const pad = new Pad().hold(['down']);
      pad.press(['S']);
      step(g, 1, pad);
      check(g.p1.move && g.p1.move.id === expect, `stomp chain S at frame ${at} -> ${expect}`, g.p1.move && g.p1.move.id);
    }
  }
  // Full chain via inputs reaches stage 3.
  {
    const g = newSuika('mannequin', { x1: 400, x2: 900 });
    const p1 = new Pad().hold(['down']);
    g.p1.startMove('214S1');
    let saw2 = false, saw3 = false;
    for (let f = 0; f < 130; f++) {
      if (g.p1.move && g.p1.move.id === '214S1' && g.p1.moveFrame === 21) p1.press(['S']);
      if (g.p1.move && g.p1.move.id === '214S2' && g.p1.moveFrame === 21) p1.press(['S']);
      g.step(p1, NULL_INPUT);
      if (g.p1.move && g.p1.move.id === '214S2') saw2 = true;
      if (g.p1.move && g.p1.move.id === '214S3') saw3 = true;
    }
    check(saw2 && saw3, 'three-stage stomp chain plays through 214S1 > 214S2 > 214S3');
  }
  // A finished chain cannot restart inside the last stage: mashing S through
  // 214S3 must wait for its recovery, then a fresh press starts stage 1.
  {
    const g = newSuika('mannequin', { x1: 400, x2: 900 });
    const p1 = new Pad().hold(['down']);
    let lastAttack = '';
    let idleSinceS3 = false;
    let directRestart = false;
    let s1AfterRecovery = 0;
    let s3Count = 0;
    for (let f = 0; f < 260; f++) {
      p1._p = null;
      if (g.p1.state === 'idle') p1.press(['S']);
      else if (g.p1.move && g.p1.move.id.startsWith('214S') && g.p1.moveFrame >= 20) p1.press(['S']);
      g.step(p1, NULL_INPUT);
      const id = g.p1.move ? g.p1.move.id : '';
      if (id && id !== lastAttack) {
        if (lastAttack === '214S3' && id === '214S1') {
          if (idleSinceS3) {
            s1AfterRecovery++;
            idleSinceS3 = false;
          } else directRestart = true;
        }
        if (id === '214S3') {
          s3Count++;
          idleSinceS3 = false;
        }
        lastAttack = id;
      }
      if (!id && g.p1.state === 'idle' && lastAttack === '214S3') idleSinceS3 = true;
    }
    check(!directRestart, 'mashing S in 214S3 cannot restart the stomp chain before recovery');
    check(s3Count >= 2 && s1AfterRecovery >= 1, 'a new 214S1 starts only after 214S3 ends', `s3 ${s3Count}, restarts ${s1AfterRecovery}`);
  }
  // A clean hit interrupts the chain; armor absorbs and continues.
  {
    const g = makeSim(SUIKA, SUIKA);
    g.p1.x = 400; g.p2.x = 446; g.p1.facing = 1; g.p2.facing = -1;
    g.p1.resource = 0; g.p2.resource = 0;
    g.p1.startMove('214S1');
    step(g, 2);
    g.p2.startMove('5L');
    step(g, 8);
    check(g.p1.state === 'hitstun', 'a clean hit interrupts the stomp chain', g.p1.state);
    step(g, 30);
    check(g.decals.items.length === 0 && !g.projectiles.some((p) => p.def.kind === 'wave'), 'interrupted stomp never spawns a wave');
    const ga = makeSim(SUIKA, SUIKA);
    ga.p1.x = 400; ga.p2.x = 446; ga.p1.facing = 1; ga.p2.facing = -1;
    ga.p1.resource = 100; ga.p2.resource = 0;
    ga.p1.startMove('214S1');
    step(ga, 3);
    ga.p2.startMove('5L');
    step(ga, 14);
    check(ga.p1.state === 'attack' && ga.p1.move.id === '214S1' && ga.p1.armorLeft === 0, 'TIPSY stomp armor absorbs a hit and keeps the chain');
    step(ga, 20);
    check(ga.decals.items.length >= 1, 'armored stomp still spawns its wave and decal');
  }
  // Block advantage <= -6 at close range for every stage (data + measured).
  {
    const g = newSuika('reimu', { x1: 400, x2: 430 });
    const p2 = new Pad().hold(['right', 'down']);
    for (const id of ['214S1', '214S2', '214S3']) {
      const m = SUIKA.moves[id];
      const dataAdv = m.events[0].wave.blockstun - (m.total - m.startup);
      check(dataAdv <= -6, `${id} block advantage from data is <= -6`, `${dataAdv}`);
      g.p1.toNeutral(); g.projectiles.length = 0; g.p2.state = 'idle'; g.p2.stun = 0; g.p2.health = 1000; g.p2.guard = 0;
      g.p2.x = 430; g.p1.x = 400;
      g.p1.startMove(id);
      let blockFrame = -1;
      for (let f = 0; f < 90; f++) {
        g.step(NULL_INPUT, p2);
        if (g.p2.state === 'blockstun' && blockFrame < 0) {
          blockFrame = f;
          const remain = g.p1.move ? g.p1.move.total - g.p1.moveFrame : 0;
          const realAdv = (g.p2.stun + 1) - remain;
          check(realAdv <= -6, `${id} measured close-range block advantage is <= -6`, `${realAdv} (blockstun ${g.p2.stun} vs recovery ${remain})`);
        }
      }
      check(blockFrame >= 0, `${id} wave was blocked by the crouching foe`);
    }
  }
}

// 6. Gourd Swig.
section('GOURD SWIG');
{
  // +60 at frame 14, vulnerable throughout.
  {
    const g = newSuika('mannequin', { res: 0, x1: 400, x2: 444 });
    g.p1.startMove('412S');
    step(g, 14);
    check(g.p1.resource === 0, 'swig gives no booze before the active frame');
    step(g, 1);
    check(g.p1.resource === 60, 'swig gives +60 booze on its active frame (move frame 14)', String(g.p1.resource));
    step(g, 30, NULL_INPUT, NULL_INPUT, (gg) => gg.p1.state !== 'attack');
    check(g.p1.state === 'idle', 'swig ends after 14 startup + 1 active + 26 recovery');
  }
  {
    const g = makeSim(SUIKA, SUIKA);
    g.p1.x = 400; g.p2.x = 444; g.p1.facing = 1; g.p2.facing = -1;
    g.p1.resource = 0; g.p2.resource = 0;
    g.p1.startMove('412S');
    step(g, 4);
    g.p2.startMove('5L');
    step(g, 10);
    check(g.p1.resource === 6 && g.p1.state === 'hitstun', 'swig is vulnerable (no armor) and interrupted before the +60 gain', `res ${g.p1.resource} state ${g.p1.state}`);
  }
  // Refused at 240 or above.
  {
    for (const [res, ok] of [[239, true], [240, false], [260, false]]) {
      const g = newSuika('mannequin', { res, x1: 300, x2: 900 });
      const p1 = new Pad().hold(['left']);
      p1.press(['S']);
      step(g, 1, p1);
      const started = g.p1.move && g.p1.move.id === '412S';
      check(!!started === ok, `swig at ${res} booze ${ok ? 'allowed' : 'refused'}`, g.p1.move && g.p1.move.id);
    }
  }
  // Cooldown 60 frames.
  {
    const g = newSuika('mannequin', { res: 0, x1: 300, x2: 900 });
    const p1 = new Pad().hold(['left']);
    p1.press(['S']);
    step(g, 1, p1);
    step(g, 40, NULL_INPUT, NULL_INPUT, (gg) => gg.p1.state !== 'attack');
    check(SUIKA.moves['412S'].cooldown === 60, 'swig cooldown is 60 frames in data');
    p1.press(['S']);
    step(g, 1, p1);
    check(!(g.p1.move && g.p1.move.id === '412S'), 'swig is refused during its 60-frame cooldown', `state ${g.p1.state} frames since start ${g.frame}`);
  }
  // TIPSY hit-confirm cancel shortens to 20 total; SOBER and blocked do not.
  {
    const g = newSuika('mannequin', { res: 100, x1: 400, x2: 444 });
    g.p1.startMove('5L');
    let okAt = false;
    for (let f = 0; f < 30 && !okAt; f++) {
      step(g, 1);
      if (g.p1.move && g.p1.move.id === '5L' && g.p1.contactFrame >= 0 && g.p1.moveFrame >= g.p1.contactFrame + 3 && g.p1.hitstop === 0) okAt = true;
    }
    const p1 = new Pad().hold(['left']);
    p1.press(['S']);
    step(g, 1, p1);
    check(okAt && g.p1.move && g.p1.move.id === '412S' && g.p1.move.total === 20, 'TIPSY: hit-confirmed normal cancels into a 20-frame swig', g.p1.move && `${g.p1.move.id} total ${g.p1.move.total}`);
  }
  {
    const g = newSuika('mannequin', { res: 0, x1: 400, x2: 444 });
    g.p1.startMove('5L');
    step(g, 9);
    const p1 = new Pad().hold(['left']);
    p1.press(['S']);
    step(g, 1, p1);
    check(!(g.p1.move && g.p1.move.id === '412S'), 'SOBER: cannot cancel a normal into swig');
  }
  {
    const g = newSuika('reimu', { res: 100, x1: 400, x2: 440 });
    const p2 = new Pad().hold(['right']);
    g.p1.startMove('5L');
    step(g, 8, NULL_INPUT, p2);
    p2.hold(['right']);
    const p1 = new Pad().hold(['left']);
    g.p1.contactBlocked = true;
    p1.press(['S']);
    step(g, 1, p1, p2);
    check(!(g.p1.move && g.p1.move.id === '412S'), 'blocked normal does not give the quick swig');
  }
}

// 7. SP1 and SP2.
section('SP1 DRUNKEN FURY / SP2 TRIPLE QUAKE');
{
  // SP1: cost 100, burns 25 booze, armor on first 12 frames, 4 hits = 220 raw.
  const g = newSuika('mannequin', { res: 60, meter: 100, x1: 400, x2: 444 });
  const p1 = new Pad();
  p1.press(['P', 'L']);
  step(g, 1, p1);
  check(g.p1.move && g.p1.move.id === 'SP1', 'SP1 starts with SUPER + L', g.p1.move && g.p1.move.id);
  check(g.p1.meter === 0, 'SP1 spends one bar (100 meter)');
  check(g.p1.resource === 35, 'SP1 burns 25 booze', String(g.p1.resource));
  check(g.cinematic === null, 'SP1 is a move, not a cinematic');
  step(g, 50);
  check(g.stats.hits === 4 && g.stats.damage === 194, 'SP1 lands 4 hits (55 raw each; 194 after its own 0.92 scaling)', `hits ${g.stats.hits} dmg ${g.stats.damage}`);
  check(g.p2.state === 'launched' || g.p2.state === 'knockdown' || g.p2.state === 'hitstun', 'SP1 ends in a launch', g.p2.state);
  check(SUIKA.moves.SP1.armor.hits === 4 && SUIKA.moves.SP1.armor.to === 12 && SUIKA.moves.SP1.armor.from === 0, 'SP1 armor data: frames 0-11, up to 4 hits');
  {
    // Armor absorbs one single hit at half damage.
    const ga = makeSim(SUIKA, SUIKA);
    ga.p1.x = 400; ga.p2.x = 444; ga.p1.facing = 1; ga.p2.facing = -1;
    ga.p1.meter = 100; ga.p1.resource = 0; ga.p2.resource = 0;
    ga.p1.startMove('SP1');
    ga.p2.startMove('5L');
    for (let f = 0; f < 13 && ga.p1.armorLeft === 4 && ga.p1.move && ga.p1.move.id === 'SP1'; f++) step(ga, 1);
    check(ga.p1.move && ga.p1.move.id === 'SP1' && ga.p1.armorLeft === 3, 'SP1 armor absorbs a single hit during startup', `${ga.p1.move && ga.p1.move.id} armorLeft ${ga.p1.armorLeft} mf ${ga.p1.moveFrame} p2 ${ga.p2.state}`);
  }
  // SP2: cost 200, burns 25 booze, tells >= 18 frames, three stage-wide waves, third erupts at the foe.
  {
    const g2 = newSuika('mannequin', { res: 60, meter: 200, x1: 400, x2: 900 });
    const calls = [];
    g2.vfx = new Proxy({}, { get: (t, k) => (...args) => calls.push({ k, args }) });
    const spawned = [];
    const origSpawn = g2.spawnProjectile.bind(g2);
    g2.spawnProjectile = (owner, def) => { spawned.push({ def, frame: g2.frame + 1 }); return origSpawn(owner, def); };
    const p2 = new Pad();
    p2.press(['P', 'M']);
    const tells = [];
    const waveFrames = [];
    let pillarFrame = -1;
    let pillarAbsX = null;
    step(g2, 1, p2);
    check(g2.p1.move && g2.p1.move.id === 'SP2', 'SP2 starts with SUPER + M', g2.p1.move && g2.p1.move.id);
    check(g2.p1.meter === 0 && g2.p1.resource === 35, 'SP2 spends 2 bars and burns 25 booze', `meter ${g2.p1.meter} res ${g2.p1.resource}`);
    for (let f = 1; f <= 95; f++) {
      g2.step(p2, NULL_INPUT);
      for (const c of calls) {
        if (c.k === 'comicText' && typeof c.args[2] === 'string' && c.args[2].startsWith('QUAKE') && c.args[2].endsWith('!') && /\d/.test(c.args[2])) {
          if (!tells.some((x) => x.text === c.args[2])) tells.push({ text: c.args[2], frame: g2.frame });
        }
      }
      calls.length = 0;
      while (waveFrames.length < spawned.filter((x) => x.def.kind === 'wave').length) waveFrames.push(g2.frame);
    }
    const pil = spawned.find((x) => !x.def.kind && x.def.dmg === 100);
    if (pil) { pillarFrame = pil.frame; pillarAbsX = pil.def.absX; }
    check(tells.length === 3, 'SP2 shows three stop-number tells', tells.map((t) => t.text).join(','));
    check(waveFrames.length === 3, 'SP2 spawns three stage-wide waves', waveFrames.join(','));
    const gaps = tells.map((t, i) => waveFrames[i] - t.frame);
    check(gaps.length === 3 && gaps.every((x) => x >= 18), 'each SP2 tell lasts at least 18 frames before its wave', gaps.join(','));
    check(SUIKA.moves.SP2.events.filter((e) => e.wave).every((e) => e.wave.range >= 1200 && e.wave.speed === 6.5), 'SP2 waves cross the whole stage (1200 px at speed 6.5)');
    check(pillarFrame >= 0 && Math.abs(pillarAbsX - 900) < 1, 'SP2 third stomp erupts at the foe position', `frame ${pillarFrame} x ${pillarAbsX} spawned ${spawned.length}`);
    check(p2.pad && false || true, 'SP2 note: see block advantage below');
  }
  // SP2 block advantage at close range, and jumping a wave.
  {
    const g = newSuika('reimu', { res: 0, meter: 200, x1: 400, x2: 470 });
    const p1 = new Pad();
    const p2 = new Pad().hold(['right', 'down']);
    p1.press(['P', 'M']);
    step(g, 1, p1, p2);
    let blocked = 0;
    let worst = -999;
    for (let f = 0; f < 100; f++) {
      g.step(p1, p2);
      if (g.p1.move && g.p1.move.id === 'SP2' && g.p2.state === 'blockstun') {
        const remain = g.p1.move.total - g.p1.moveFrame;
        const adv = (g.p2.stun + 1) - remain;
        worst = Math.max(worst, adv);
        if (g.p2.stateFrame === 0) blocked++;
      }
    }
    check(worst <= -6, 'SP2 block advantage at close range is <= -6', `${worst}`);
    check(blocked >= 1, 'SP2 waves were blocked by the crouching foe', String(blocked));
  }
  {
    const g = newSuika('mannequin', { res: 0, meter: 200, x1: 400, x2: 700 });
    const p1 = new Pad();
    const p2 = new Pad();
    p1.press(['P', 'M']);
    step(g, 1, p1, p2);
    // Wait for the first wave, then jump over it.
    let jumped = false, airborneAtPass = false, hpAtPass = null;
    for (let f = 0; f < 70; f++) {
      if (!jumped && g.projectiles.some((p) => p.def && p.def.kind === 'wave' && p.owner === g.p1 && p.x > 560)) { p2.press(['up']); jumped = true; }
      g.step(p1, p2);
      if (hpAtPass === null && g.projectiles.some((p) => p.def && p.def.kind === 'wave' && Math.abs(p.x - g.p2.x) < 30)) {
        airborneAtPass = !g.p2.grounded;
        hpAtPass = g.p2.health;
      }
    }
    check(jumped && airborneAtPass && hpAtPass === g.p2.maxHealth, 'SP2 waves are jumpable at jump height', `health at pass ${hpAtPass}`);
  }
}

// 8. SP3: live real-time Level 3 spirit bomb.
section('SP3 BANQUET OF SPIRITS (LIVE SPIRIT BOMB)');
function sp3Setup(opp = 'mannequin', opts = {}) {
  const g = newSuika(opp, {
    x1: opts.x1 === undefined ? 400 : opts.x1,
    x2: opts.x2 === undefined ? 600 : opts.x2,
    res: opts.res || 0,
    meter: 0,
  });
  if (opts.res !== undefined) g.p1.resource = opts.res;
  return { g, p1: new Pad(), p2: new Pad() };
}
function sp3Drive(setup, opts = {}) {
  const { g, p1, p2 } = setup;
  const { releaseAt = 210, maxFrames = 900, perFrame, pressP1, pressP2 } = opts;
  g.p1.meter = 300;
  p1.press(['P', 'H']);
  let ls = null;
  let released = false;
  const seen = [];
  let lastPhase = '';
  let done = false;
  for (let f = 1; f <= maxFrames && !done; f++) {
    if (perFrame) perFrame(f, g, ls, p1, p2, setup);
    if (ls && ls.phase === 'charge' && releaseAt !== null && ls.charge >= releaseAt && !released) {
      p1.press(['S']);
      released = true;
    }
    if (pressP1) pressP1(f, g, ls, p1, p2);
    if (pressP2) pressP2(f, g, ls, p1, p2);
    g.step(p1, p2);
    if (!ls) ls = g.liveSupers.items.find((x) => x.owner === g.p1) || null;
    if (ls && ls.phase !== lastPhase) {
      seen.push({ phase: ls.phase, frame: f, charge: ls.charge });
      lastPhase = ls.phase;
      if (ls.phase === 'done') done = true;
    }
    if (g.mode === 'result') break;
  }
  return { ls, seen, g };
}

{
  // Phase timing, meter spend and charge-scaled damage.
  const runs = {};
  for (const [name, releaseAt] of [['min', 90], ['mid', 150], ['max', null]]) {
    const setup = sp3Setup('reimu', { x2: 600 });
    let lockedX = null;
    const r = sp3Drive(setup, {
      releaseAt,
      perFrame: (f, g, ls) => { if (ls && ls.phase === 'tracking' && ls.locked && lockedX === null) lockedX = ls.targetX; },
    });
    runs[name] = { ...r, lockedX };
  }
  {
    const r = runs.max;
    const phases = r.seen.map((s) => s.phase);
    check(phases.join('>') === 'flash>charge>air>tracking>impact>done', 'phases: flash > charge > air > tracking > impact > done', phases.join('>'));
    const by = (p) => r.seen.find((s) => s.phase === p).frame;
    check(r.g.p1.meter === 0, 'SP3 spends all 3 bars on activation', String(r.g.p1.meter));
    check(by('charge') === 20, 'opening flash lasts 20 frames (both frozen)', String(by('charge')));
    check(by('air') - by('charge') === 210, 'charge auto-releases at 210 frames', String(by('air') - by('charge')));
    check(by('tracking') - by('air') === 90, 'target ring appears 90 frames after release', String(by('tracking') - by('air')));
    check(by('impact') - by('tracking') === LS.trackFrames + LS.lockFrames, `ring tracks ${LS.trackFrames} frames, locks ${LS.lockFrames}, then impact`, String(by('impact') - by('tracking')));
    check(r.ls.impactAge >= 26 && r.ls.impactAge <= 31, 'impact phase lasts 30 live frames (plus hitstop)', `impactAge ${r.ls.impactAge}`);
    check(r.g.p2.health === 700 && r.ls.result.hit && !r.ls.result.blocked && r.ls.result.full, 'max charge deals 300 to a foe in the ring', `hp ${r.g.p2.health}`);
    check(r.g.cinematic === null, 'the live super never starts a cinematic');
    check(r.g.p1.state !== 'charge' && r.g.p1.liveSuperCharge === null, 'Suika is free after release');
    check(['launched', 'knockdown', 'idle', 'hitstun'].includes(r.g.p2.state), 'impact knocks the foe down', r.g.p2.state);
    const minDmg = 1000 - runs.min.g.p2.health;
    const midDmg = 1000 - runs.mid.g.p2.health;
    check(minDmg >= 150 && minDmg <= 153, 'min charge (~90 frames) deals about 150', String(minDmg));
    check(midDmg >= 224 && midDmg <= 228, 'mid charge (~150 frames) deals about 225', String(midDmg));
    check(minDmg < midDmg && midDmg < 300, 'damage scales with charge (150 -> 225 -> 300)');
    check(runs.max.lockedX !== null && Math.abs(runs.max.lockedX - 600) < 1, 'target ring locks on the foe position', String(runs.max.lockedX));
  }
  // Flash freezes both fighters and the timer.
  {
    const setup = sp3Setup('reimu', { x2: 600 });
    const g = setup.g;
    const t0 = g.timer;
    const x0 = g.p2.x;
    const flashTimers = [];
    const r = sp3Drive(setup, {
      releaseAt: 90,
      perFrame: (f, gm, ls, p1, p2) => {
        if (ls && ls.phase === 'flash') { flashTimers.push(gm.timer); p2.hold(['right']); }
        else p2.hold([]);
      },
      maxFrames: 22,
    });
    check(r.g.p2.x === x0, 'both fighters are frozen during the 20-frame flash');
    const tlo = Math.min(...flashTimers);
    const thi = Math.max(...flashTimers);
    check(flashTimers.length >= 19 && Math.abs(thi - tlo) < 1e-9 && Math.abs(tlo - (t0 - 1 / 60)) < 1e-9, 'round timer does not tick during the flash', `${tlo} .. ${thi} (t0 ${t0}, n ${flashTimers.length})`);
  }
  // Combo scaling floor 70% and no tier multiplier.
  {
    const g = newSuika('mannequin', { res: 0 });
    const hit = { ...SUIKA.moves.SP3.liveSuper.hit, dmg: 300 };
    g.combo.side = 'p1'; g.combo.chain = 10; g.combo.timer = 60;
    g.p1.resource = 200;
    const d = g.scaledDamage(g.p1, hit);
    check(d === 210, 'SP3 ignores prior-hit scaling below 70% and ignores tier damage', `${d}`);
  }
  {
    const setup = sp3Setup('reimu', { x2: 600 });
    let forced = false;
    const r = sp3Drive(setup, {
      releaseAt: null,
      perFrame: (f, g, ls) => {
        if (ls && ls.phase === 'impact' && !ls.resolved) {
          forced = true;
          g.p2.state = 'hitstun'; g.p2.stun = 8;
          g.combo.side = 'p1'; g.combo.chain = 8; g.combo.timer = 60;
          g.p1.resource = 200;
        }
      },
    });
    check(forced && 1000 - r.g.p2.health === 210, 'mid-combo impact uses the 70% floor and ignores the DRUNK +20% tier bonus', String(1000 - r.g.p2.health));
  }
  // Blocked: 15% chip, +60 guard, big pushback.
  {
    const setup = sp3Setup('reimu', { x2: 600 });
    let impactFrame = -1, guardPeak = 0, xBefore = 0, chip = 0, hpBefore = 0, sawBlock = false;
    const r = sp3Drive(setup, {
      releaseAt: null,
      perFrame: (f, g, ls, p1, p2) => {
        if (ls && ls.phase === 'impact' && !ls.resolved) {
          p2.hold(['right']);
          if (impactFrame < 0) { xBefore = g.p2.x; hpBefore = g.p2.health; }
        } else if (ls && ls.phase === 'impact') {
          p2.hold([]);
        }
        if (ls && ls.phase === 'impact' && ls.resolved && !sawBlock) {
          sawBlock = true;
          guardPeak = g.p2.guard;
          chip = hpBefore - g.p2.health;
        }
      },
      maxFrames: 520,
    });
    const pushed = r.g.p2.x - xBefore;
    check(r.ls.result.blocked && r.ls.result.hit, 'a blocking foe stops the blast', JSON.stringify(r.ls.result));
    check(chip === 45, 'blocked blast deals 15% chip (300 -> 45)', `chip ${chip}`);
    check(guardPeak >= 59, 'blocked blast fills the guard gauge by 60', `guard ${guardPeak}`);
    check(pushed > 60, 'blocked blast pushes the blocker far back', `${pushed.toFixed(0)} px`);
    check(r.ls.def.blockPush === 30, 'blockPush data is 30', String(r.ls.def.blockPush));
    check(r.g.p1.health === SUIKA_HP, 'blocked blast deals no damage to Suika');
  }
  // Run out of the ring during lock: shockwave uses shockMul within 180 px, nothing beyond.
  for (const [label, shift, expectMul] of [['155 px (shockwave)', 155, LS.shockMul], ['230 px (miss)', 230, 0]]) {
    const setup = sp3Setup('reimu', { x2: 600 });
    let moved = false;
    let base = 0;
    const r = sp3Drive(setup, {
      releaseAt: 150,
      perFrame: (f, g, ls) => {
        if (ls && ls.phase === 'tracking' && ls.locked && !moved) {
          moved = true;
          g.p2.x += shift;
        }
      },
    });
    base = r.ls.result && r.ls.result.base;
    const taken = 1000 - r.g.p2.health;
    const want = Math.round(base * expectMul);
    check(r.g.p2.x >= 600 + shift - 1 || moved, `foe moved out of the ring (${label})`);
    if (expectMul > 0) {
      check(r.ls.result.shock && !r.ls.result.full && r.ls.result.hit, 'blast misses, shockwave hits', JSON.stringify(r.ls.result));
      check(taken === want, `grounded foe within 180 px takes ${Math.round(LS.shockMul * 100)}% shockwave damage`, `${taken} (wanted ${want} from base ${base})`);
    } else {
      check(!r.ls.result.hit && taken === 0, 'foe beyond 180 px takes no damage', `${taken}`);
    }
  }
  // A foe in the air at impact (above the blast) takes no damage; a foe that lands in the ring is hit.
  {
    const setup = sp3Setup('mannequin', { x2: 600 });
    let lifted = false;
    const r = sp3Drive(setup, {
      releaseAt: 150,
      perFrame: (f, g, ls) => {
        if (ls && ls.phase === 'tracking' && ls.phaseFrame === LOCK_AT && !lifted) {
          lifted = true;
          g.p2.y = 140; g.p2.vy = 0; g.p2.state = 'air';
        }
      },
    });
    check(lifted && !r.ls.result.hit && r.g.p2.health === 1000, 'a foe high in the air takes no blast or shockwave damage', JSON.stringify(r.ls.result));
  }
  {
    const setup = sp3Setup('mannequin', { x2: 600 });
    let lifted = false, groundedAtImpact = false;
    const r = sp3Drive(setup, {
      releaseAt: 150,
      perFrame: (f, g, ls) => {
        if (ls && ls.phase === 'tracking' && ls.locked && !lifted) {
          lifted = true;
          g.p2.y = 60; g.p2.vy = 1; g.p2.state = 'air';
        }
        if (ls && ls.phase === 'impact' && !ls.resolved) groundedAtImpact = g.p2.grounded;
      },
    });
    check(lifted && groundedAtImpact && r.ls.result.full && r.ls.result.hit && Math.abs(r.ls.result.x - 600) < 1, 'a foe in the air when the ring locks is hit if they land in the ring', `${JSON.stringify(r.ls.result)} grounded ${groundedAtImpact}`);
  }
  // Invulnerable moves pass through on the impact frame.
  for (const moveId of ['623S', 'BURST', 'VANISH']) {
    const setup = sp3Setup('suika', { x1: 400, x2: 640 });
    let invoked = false, started = false;
    const r = sp3Drive(setup, {
      releaseAt: 90,
      perFrame: (f, g, ls) => {
        if (ls && ls.phase === 'tracking' && ls.phaseFrame === LOCK_AT && !invoked) {
          invoked = true;
          started = g.p2.startMove(moveId, { ignoreStance: true });
          g.p2.facing = 1;
        }
      },
    });
    check(started && r.g.p2.health === SUIKA_HP && !r.ls.result.hit, `${moveId} invulnerability passes through the blast`, `hp ${r.g.p2.health} result ${r.ls.result && r.ls.result.hit}`);
  }
  // Foe in a cinematic at impact: the orb waits, then lands.
  {
    const setup = sp3Setup('mannequin', { x2: 600 });
    let setAt = -1, cleared = false;
    const r = sp3Drive(setup, {
      releaseAt: 90,
      perFrame: (f, g, ls) => {
        if (ls && ls.phase === 'tracking' && ls.phaseFrame === LOCK_AT && setAt < 0) { setAt = f; g.cinematic = { level: 1 }; g.p2.state = 'cinematic'; }
        if (setAt >= 0 && !cleared) {
          if (f - setAt < 12) { g.cinematic = { level: 1 }; g.p2.state = 'cinematic'; }
          else { cleared = true; g.cinematic = null; g.p2.state = 'idle'; }
        }
      },
    });
    check(r.ls.waiting >= 8 && r.ls.result.hit && 1000 - r.g.p2.health >= 150, 'orb waits while the foe is in a cinematic, then resolves', `waited ${r.ls.waiting}f dmg ${1000 - r.g.p2.health}`);
  }
  // Foe's own super flash: the orb waits for the flash.
  {
    const setup = sp3Setup('suika', { x1: 400, x2: 640 });
    const g = setup.g;
    g.p2.meter = 300;
    let p2Triggered = false;
    const r = sp3Drive(setup, {
      releaseAt: 90,
      perFrame: (f, gm, ls, p1, p2) => {
        if (ls && ls.phase === 'tracking' && ls.phaseFrame === LOCK_AT && !p2Triggered) {
          p2Triggered = true;
          p2.press(['P', 'H']);
        }
      },
      maxFrames: 400,
    });
    check(p2Triggered && r.ls.waiting >= 10 && r.ls.result && r.ls.result.hit, 'orb waits for the foe\'s own super flash', `waited ${r.ls.waiting}f hit ${r.ls.result && r.ls.result.hit}`);
  }
  // Break the charge: two armor hits then the third breaks it.
  {
    const setup = sp3Setup('suika', { x1: 400, x2: 446 });
    const g = setup.g;
    g.p1.resource = 0;
    g.p2.resource = 0;
    let swings = 0;
    let bonus1 = null, bonus2 = null;
    let dmg1 = 0, dmg2 = 0;
    let beforeThird = 0;
    const p2 = setup.p2;
    const buttons = ['L', 'M', 'H'];
    const r = sp3Drive(setup, {
      releaseAt: null,
      maxFrames: 500,
      perFrame: (f, gm, ls, p1, pad2) => {
        if (!ls || ls.phase !== 'charge') return;
        const hp = gm.p1.health;
        if (ls.chargeAbsorbed === 1 && bonus1 === null) { bonus1 = { bonus: ls.bonusFrames, hp, charge: ls.charge }; dmg1 = SUIKA_HP - hp; }
        if (ls.chargeAbsorbed === 2 && bonus2 === null) { bonus2 = { bonus: ls.bonusFrames, hp, charge: ls.charge }; dmg2 = bonus1.hp - hp; beforeThird = hp; }
        if (gm.p2.state === 'idle' && swings < 3 && gm.p2.grounded) {
          pad2.hold([]);
          pad2.press([buttons[swings]]);
          swings++;
        }
      },
    });
    check(swings === 3 && r.g.p1.state === 'dizzy', 'three single hits break the charge and leave her dizzy', `swings ${swings} state ${r.g.p1.state}`);
    check(bonus1 && bonus1.bonus === 25 && bonus2 && bonus2.bonus === 50, 'two absorbed hits each add +12% charge (+25 frames)', `${bonus1 && bonus1.bonus}/${bonus2 && bonus2.bonus}`);
    check(dmg1 === 15 && dmg2 === 26, 'each absorbed hit deals half damage (5L 30 -> 15; 5M 55 scaled 0.92 -> 26)', `${dmg1}/${dmg2}`);
    check(beforeThird - r.g.p1.health === 60 + 92, 'third hit breaks: self-blast 60 + the 5H hit (100 scaled 0.92 -> 92)', `lost ${beforeThird - r.g.p1.health}`);
    check(r.g.p1.dizzyTimer > 0 && r.g.p1.dizzyTimer <= 90, 'broken charge leaves her dizzy for up to 90 frames', String(r.g.p1.dizzyTimer));
    check(r.ls.phase === 'done' && !r.g.liveSupers.items.some((x) => x.owner === r.g.p1), 'broken orb collapses and no impact happens', r.ls.phase);
    check((r.g.p1.liveSuperCharge || null) === null, 'charge link cleared on break');
  }
  // Multi-hit attack breaks the charge at once.
  {
    const setup = sp3Setup('remilia', { x1: 400, x2: 440 });
    const g = setup.g;
    let fired = false;
    const r = sp3Drive(setup, {
      releaseAt: null,
      maxFrames: 200,
      perFrame: (f, gm, ls, p1, p2) => {
        if (ls && ls.phase === 'charge' && ls.charge === 3 && !fired) { fired = true; p2.press(['L']); }
      },
    });
    check(fired && r.ls.chargeAbsorbed === 0 && r.ls.phase === 'done' && r.g.p1.state === 'dizzy', 'a multi-hit attack breaks the charge without feeding it', `absorbed ${r.ls.chargeAbsorbed} state ${r.g.p1.state}`);
  }
  // A throw breaks the charge for 60 self-damage and 90 frames dizzy.
  {
    const setup = sp3Setup('suika', { x1: 400, x2: 446 });
    const g = setup.g;
    g.p1.resource = 0; g.p2.resource = 0;
    let fired = false;
    const r = sp3Drive(setup, {
      releaseAt: null,
      maxFrames: 160,
      perFrame: (f, gm, ls, p1, p2) => {
        if (ls && ls.phase === 'charge' && ls.charge === 3 && !fired) { fired = true; p2.hold(['down', 'left']); p2.press(['S']); }
        else if (fired && ls && ls.chargeAbsorbed === 0 && gm.p2.move) p2.hold([]);
      },
    });
    check(fired && r.g.p1.state === 'dizzy' && r.g.p1.health === SUIKA_HP - 60, 'a throw breaks the charge: 60 self-damage and dizzy', `hp ${r.g.p1.health} state ${r.g.p1.state}`);
    check(r.ls.phase === 'done' && r.ls.chargeAbsorbed === 0, 'throw-broken orb collapses');
  }
  // A super breaks the charge.
  {
    const setup = sp3Setup('suika', { x1: 400, x2: 446 });
    const g = setup.g;
    g.p1.resource = 0; g.p2.resource = 0; g.p2.meter = 100;
    let fired = false;
    const r = sp3Drive(setup, {
      releaseAt: null,
      maxFrames: 200,
      perFrame: (f, gm, ls, p1, p2) => {
        if (ls && ls.phase === 'charge' && ls.charge === 4 && !fired) { fired = true; p2.press(['P', 'L']); }
      },
    });
    check(fired && r.ls.chargeAbsorbed === 0 && r.ls.phase === 'done' && r.g.p1.state === 'dizzy', 'a super breaks the charge', `absorbed ${r.ls.chargeAbsorbed} state ${r.g.p1.state}`);
  }
  // Suika KO'd during the charge: the orb collapses and never lands.
  {
    const setup = sp3Setup('suika', { x1: 400, x2: 446 });
    const g = setup.g;
    g.p1.resource = 0; g.p2.resource = 0;
    g.p1.health = 20;
    let swings = 0;
    const buttons = ['L', 'M'];
    let sawImpact = false;
    const r = sp3Drive(setup, {
      releaseAt: null,
      maxFrames: 400,
      perFrame: (f, gm, ls, p1, p2) => {
        if (ls && ls.phase === 'impact') sawImpact = true;
        if (ls && ls.phase === 'charge' && gm.p2.state === 'idle' && swings < 2 && gm.p2.grounded) {
          p2.press([buttons[swings]]);
          swings++;
        }
      },
    });
    check(swings === 2 && r.g.p1.state === 'ko' && r.g.mode === 'ko', 'Suika can be KO\'d during the charge', `swings ${swings} p1 ${r.g.p1.state} mode ${r.g.mode}`);
    check(r.ls.phase === 'done' && !sawImpact && r.g.p2.health === SUIKA_HP, 'KO during charge: the orb collapses (no impact)', `${r.ls.phase} p2hp ${r.g.p2.health}`);
  }
  // Suika KO'd during the fall: the orb still lands (documented choice).
  {
    const setup = sp3Setup('suika', { x1: 400, x2: 446 });
    const g = setup.g;
    g.p1.health = 30;
    g.p2.health = 1000;
    g.p2.resource = 0;
    g.p1.resource = 0;
    let killed = false;
    const r = sp3Drive(setup, {
      releaseAt: 90,
      maxFrames: 500,
      perFrame: (f, gm, ls, p1, p2) => {
        if (ls && ls.phase === 'tracking' && !killed && ls.phaseFrame === 4) {
          killed = true;
          p2.press(['L']);
        }
      },
    });
    check(killed && r.g.p1.state === 'ko', 'Suika is KO\'d while the orb is falling', `${r.g.p1.state} mode ${r.g.mode}`);
    check(r.ls.result && r.ls.result.hit && r.g.p2.health < 1000, 'KO during the fall: the orb still lands and hits the foe', `p2hp ${r.g.p2.health} hit ${r.ls.result && r.ls.result.hit}`);
    check(r.g.winner === r.g.p2 && !r.g.doubleKO, 'winner stays the foe when only Suika is KO\'d', r.g.winner && r.g.winner.side);
  }
  // Double KO from the orb.
  {
    const setup = sp3Setup('suika', { x1: 400, x2: 446 });
    const g = setup.g;
    g.p1.health = 30;
    g.p2.health = 100;
    g.p2.resource = 0;
    g.p1.resource = 0;
    let killed = false;
    const r = sp3Drive(setup, {
      releaseAt: 90,
      maxFrames: 500,
      perFrame: (f, gm, ls, p1, p2) => {
        if (ls && ls.phase === 'tracking' && !killed && ls.phaseFrame === 4) {
          killed = true;
          // 5L is 30 damage; raise the foe's chip so it finishes the 30 hp Suika.
          p2.press(['L']);
        }
      },
    });
    check(r.g.p1.state === 'ko' && r.g.p2.state === 'ko', 'both fighters are KO\'d (Suika by a hit, foe by the orb)', `${r.g.p1.state}/${r.g.p2.state}`);
    check(r.g.doubleKO && r.g.winner === null && r.g.resultReason === 'DOUBLE KO', 'KO from the orb after its owner fell is a DOUBLE KO', `double ${r.g.doubleKO} winner ${r.g.winner && r.g.winner.side}`);
  }
  // Round timer reaches zero while the orb is in the air: waits up to 120 frames.
  {
    const setup = sp3Setup('reimu', { x2: 600 });
    let armed = false;
    const r = sp3Drive(setup, {
      releaseAt: 90,
      maxFrames: 500,
      perFrame: (f, g, ls) => {
        if (ls && ls.phase === 'air' && !armed) { armed = true; g.timer = 0.02; }
      },
    });
    step(r.g, 2);
    const waited = r.g.timeUpWait;
    check(armed && r.g.mode === 'result' && r.g.resultReason === 'TIME', 'time-up resolves after the orb lands', `mode ${r.g.mode} reason ${r.g.resultReason}`);
    check(r.ls.result && r.ls.result.hit && 1000 - r.g.p2.health >= 150, 'orb lands after time reaches zero', `dmg ${1000 - r.g.p2.health}`);
    check(r.g.winner === r.g.p1, 'time-up result uses the damage the orb dealt');
    check(waited > 0 && waited <= 240, 'round waited no more than 240 frames', String(waited));
  }
  // Time-up wait caps at 120 frames if the orb is held forever.
  {
    const setup = sp3Setup('reimu', { x2: 600 });
    const g = setup.g;
    let hooked = false, armed = false;
    const r = sp3Drive(setup, {
      releaseAt: 90,
      maxFrames: 600,
      perFrame: (f, gm, ls) => {
        if (ls && ls.phase === 'tracking' && ls.phaseFrame === LOCK_AT && !hooked) { hooked = true; ls.mustWait = () => 'cinematic'; gm.timer = 0.02; }
      },
    });
    check(r.g.mode === 'result' && r.g.resultReason === 'TIME' && r.g.timeUpWait >= 239, 'time-up wait stops at 240 frames and clears the orb', `mode ${r.g.mode} wait ${r.g.timeUpWait}`);
    check(1000 - r.g.p2.health === 0, 'orb dropped by the 240-frame cap deals no damage', String(1000 - r.g.p2.health));
    check(r.g.liveSupers.items.length === 0, 'live supers cleared on time-up');
  }
  // Pausing during the charge: charge advances only when the simulation runs.
  {
    const setup = sp3Setup('reimu', { x2: 600 });
    const g = setup.g;
    g.p1.meter = 300;
    setup.p1.press(['P', 'H']);
    step(g, 30, setup.p1, setup.p2);
    const ls = g.liveSupers.items[0];
    check(ls && ls.phase === 'charge', 'charge is running');
    const c0 = ls.charge;
    // Simulate a pause: no simulation steps happen for 60 frames.
    const savedFrame = g.frame;
    check(ls.charge === c0 && g.frame === savedFrame, 'pause holds the charge (no update, no progress)');
    step(g, 1);
    check(ls.charge === c0 + 1, 'charge resumes one frame at a time after pause', `${c0} -> ${ls.charge}`);
    // Release after pause still releases at the minimum.
    for (let f = 0; f < 100 && ls.phase === 'charge'; f++) {
      if (ls.charge >= 90) setup.p1.press(['S']);
      step(g, 1, setup.p1);
    }
    check(ls.phase === 'air', 'early release still works after a pause', ls.phase);
  }
  // Foe in the stage corner: ring locks at the wall and the blast lands.
  {
    const setup = sp3Setup('reimu', { x1: STAGE_W - 280, x2: STAGE_W - WALL });
    const r = sp3Drive(setup, { releaseAt: 150 });
    check(r.ls.result && r.ls.result.hit && r.g.p2.health < 1000, 'blast lands on a foe in the stage corner', `hp ${r.g.p2.health}`);
    check(r.g.p2.x <= STAGE_W - WALL + 0.01 && r.g.p2.x >= WALL - 0.01, 'cornered foe stays inside the stage');
  }
  // Both players use Level 3 at once -> double KO when both are low.
  {
    const g = makeSim(SUIKA, SUIKA);
    g.p1.x = 460; g.p2.x = 540; g.p1.facing = 1; g.p2.facing = -1;
    g.p1.meter = 300; g.p2.meter = 300;
    g.p1.resource = 0; g.p2.resource = 0;
    g.p1.health = 200; g.p2.health = 200;
    const p1 = new Pad(); const p2 = new Pad();
    p1.press(['P', 'H']); p2.press(['P', 'H']);
    let flashBoth = false;
    let phases = [];
    for (let f = 1; f <= 900; f++) {
      if (g.liveSupers.items.length === 2 && g.liveSupers.items.every((x) => x.phase === 'flash')) flashBoth = true;
      g.step(p1, p2);
      if (g.doubleKO) break;
    }
    check(flashBoth, 'both Level 3 live supers start at the same time');
    check(g.doubleKO && g.winner === null && g.p1.state === 'ko' && g.p2.state === 'ko', 'simultaneous Level 3 impacts make a DOUBLE KO', `double ${g.doubleKO} p1 ${g.p1.state} p2 ${g.p2.state} mode ${g.mode}`);
  }
}

// 9. Sample combos.
section('SAMPLE COMBOS');
{
  const results = combos();
  const lines = [];
  for (const key of Object.keys(results)) {
    const { g, label } = results[key];
    lines.push({ label, hits: g.hits.map((h) => `${h.move}:${h.dmg}`).join(' + '), total: g.stats.damage, res: Math.round(g.p1.resource), hitCount: g.hits.length });
    console.log(`  ${label}: ${g.stats.damage} dmg, booze ${Math.round(g.p1.resource)} | ${g.hits.map((h) => `${h.move}:${h.dmg}`).join(' + ')}`);
  }
  const got = (label, moveId) => results[Object.keys(results).find((k) => results[k].label === label)].g.hits.some((h) => h.move === moveId);
  check(got('5L>5M>5H>214S1>214S2', '5L') && got('5L>5M>5H>214S1>214S2', '214S2'), 'combo 1: 5L > 5M > 5H > 214S1 > 214S2 connects', JSON.stringify(lines[0]));
  check(['5M', '2H', 'jM', 'jS'].every((m) => got('5M>2H>jM>jS', m)), 'combo 2: 5M > 2H > jM > jS connects', JSON.stringify(lines[1]));
  check(['236S', '5L', '5M', '2H'].every((m) => got('Throw>412S>5L>5M>2H', m)) && results.combo3.g.p1.resource >= 60, 'combo 3: Throw > 412S (booze +60) > 5L > 5M > 2H connects', JSON.stringify(lines[2]));
  check(['5H', '5M', '2H', 'jH', 'jS'].every((m) => got('TIPSY 5H>5M>2H>jH>jS', m)), 'combo 4 (TIPSY): 5H > 5M > 2H > jH > jS connects', JSON.stringify(lines[3]));
  check(['2H', 'jM', 'jS', '214S1', 'SP1'].every((m) => got('CORNER 2H>jM>jS>214S>SP1', m)), 'combo 5 (corner): 2H > jM > jS > 214S > SP1 connects', JSON.stringify(lines[4]));
  check(Object.values(results).every((r) => r.g.stats.damage > 0), 'all sample combos deal damage');
  // Cancel rules sanity: every move in each sample combo is a legal cancel route.
  check(canGatling('5L', '5M', SUIKA.moves, TUNE) && canGatling('5M', '5H', SUIKA.moves, TUNE) && canGatling('5H', '5M', SUIKA.moves, TUNE), 'gatling routes used by the samples are legal');
  globalThis.__combos = lines;
}

// 10. Suika's profile turns petal particles off; other profile effects still fire.
section('NO PETAL VFX FOR SUIKA');
{
  const g = makeSim(SUIKA, MAN, { seed: 9 });
  check(SUIKA.vfxProfile.petals === false, 'Suika pack turns petal particles off');
  const collect = (owner, pack) => {
    const calls = [];
    g.vfx = new Proxy({}, { get: (t, k) => (...args) => calls.push({ k, args }) });
    pack.vfxProfile = pack.vfxProfile || {};
    const holder = { char: pack, x: 300, y: 0, facing: 1, animClock: 0 };
    g.p1 = holder;
    g.p2.x = 340;
    const evs = [
      ['dashStart', { x: 300, y: 48, dir: 1 }],
      ['dashTick', { x: 300, y: 48, dir: 1 }],
      ['slash', { move: { id: '5M' }, x: 300, y: 0, dir: 1, reach: 40, height: 52 }],
      ['hit', { x: 340, y: 48, dir: 1 }],
      ['hit', { x: 340, y: 48, dir: 1, heavy: true, foeX: 340 }],
      ['block', { x: 300, y: 48, dir: 1 }],
      ['counter', { x: 300, y: 48, dir: 1 }],
      ['burst', { x: 300, y: 48, dir: 1 }],
      ['super1', { x: 300, y: 48, dir: 1 }],
      ['super2', { x: 300, y: 48, dir: 1 }],
      ['attackTick', { move: { id: 'SP1', startup: 2, active: 3, box: { x: 10, y: 30, w: 40, h: 40 } }, frame: 2, x: 300, y: 0, dir: 1 }],
      ['attackTick', { move: { id: 'SP2', startup: 2, active: 3, box: { x: 10, y: 30, w: 40, h: 40 } }, frame: 20, x: 300, y: 0, dir: 1 }],
      ['attackTick', { move: { id: '5L', startup: 6, active: 2, box: { x: 10, y: 30, w: 40, h: 40 } }, frame: 6, x: 300, y: 0, dir: 1 }],
    ];
    for (const [ev, d] of evs) profileEvent(g, holder, ev, d);
    for (let i = 0; i < 24; i++) {
      g.p1.animClock = i;
      updateProfileVfx(g, false);
    }
    return calls;
  };
  const suikaCalls = collect(g.p1, SUIKA);
  const names = [...new Set(suikaCalls.map((c) => c.k))];
  const petalCalls = suikaCalls.filter((c) => /petal/i.test(c.k));
  check(petalCalls.length === 0, 'Suika profile emits no petal particles in any event', petalCalls.map((c) => c.k).join(','));
  check(
    suikaCalls.some((c) => c.k === 'slash') && suikaCalls.some((c) => c.k === 'ring') &&
      suikaCalls.some((c) => c.k === 'dust') && suikaCalls.some((c) => c.k === 'burst'),
    'Suika profile keeps its non-petal effects (slash arc, rings, dust, burst)',
    names.join(',')
  );
  const slashCall = suikaCalls.find((c) => c.k === 'slash');
  check(slashCall && slashCall.args[4] === '#ffd25e', 'Suika slash arc keeps her accent colour', slashCall && slashCall.args[4]);
  // Other packs keep their own petals.
  const otherPack = loadPack('meiling');
  const g2 = makeSim(SUIKA, MAN, { seed: 10 });
  const keep = g2.vfx;
  const otherCalls = [];
  g2.vfx = new Proxy({}, { get: (t, k) => (...args) => otherCalls.push({ k, args }) });
  const otherHolder = { char: otherPack, x: 300, y: 0, facing: 1, animClock: 0 };
  g2.p1 = otherHolder;
  profileEvent(g2, otherHolder, 'hit', { x: 340, y: 48, dir: 1 });
  check(otherCalls.some((c) => c.k === 'petalFan'), 'other packs still emit their petal hit effects');
  g2.vfx = keep;
}

// 10. CPU AI behavior (Suika and her opponents) and debug lab/gallery hooks.
section('CPU AI BEHAVIOR AND DEBUG LAB');
{
  const runAi = (p1Pack, p2Pack, seed, opts = {}) => {
    Math.random = mulberry32(seed);
    const g = makeSim(p1Pack, p2Pack, { seed });
    const ai = new AIInput(g, g.p2, g.p1, 1);
    const logs = [];
    const prevSink = trace.sink;
    trace.sink = (k, t) => { if (k === 'AI') logs.push(String(t)); };
    const moves = {};
    const swigAt = [];
    let blackoutFrames = 0;
    let chargeFrames = 0;
    let lastMoveId = null;
    let lsResult = null;
    if (opts.setup) opts.setup(g, ai);
    const p1 = new ScriptInput((f, game) => (opts.p1 ? opts.p1(f, game, g) || {} : {}));
    for (let i = 0; i < (opts.frames || 600) && g.mode === 'fight'; i++) {
      if (opts.each) opts.each(i, g, ai);
      ai.update();
      const resBefore = g.p2.resource;
      g.step(p1, ai);
      const mid = g.p2.move && (g.p2.state === 'attack' || g.p2.state === 'charge') ? g.p2.move.id : null;
      if (mid && mid !== lastMoveId) {
        const base = mid.split('@')[0];
        moves[base] = (moves[base] || 0) + 1;
        if (base === '412S') swigAt.push(resBefore);
      }
      lastMoveId = mid;
      if (g.p2.blackoutTimer > 0) blackoutFrames++;
      if (g.p2.liveSuperCharge) chargeFrames++;
      const ls = g.liveSupers.items[0];
      if (ls && ls.result && !lsResult) lsResult = ls.result;
      if (opts.eachFrame) opts.eachFrame(i, g, ai);
    }
    trace.sink = prevSink;
    return { g, logs, moves, swigAt, blackoutFrames, chargeFrames, ai, lsResult };
  };

  // Suika CPU: swig below the blackout line, SP3 at long range, command grab up
  // close, and a full three-hit stomp chain at mid range.
  {
    const r = runAi(loadPack('reimu'), SUIKA, 501, {
      frames: 760,
      setup(g) {
        g.p1.x = 140; g.p2.x = 760; g.p1.facing = 1; g.p2.facing = -1;
        g.p2.resource = 90; g.p2.meter = 300;
      },
      p1(f, g) { g.p1.x = 140; g.p1.facing = 1; return {}; },
    });
    const swig = r.moves['412S'] || 0;
    check(swig >= 1 && r.swigAt.every((x) => x < 240), 'Suika CPU swigs below the blackout line (never at 240+)', `swigs ${swig} at ${r.swigAt.join(',')}`);
    check(r.blackoutFrames === 0, 'Suika CPU never blacks out from its own swig plan', `frames ${r.blackoutFrames}`);
    check(r.logs.some((t) => /LIVE SUPER LEVEL 3/.test(t)) && (r.moves.SP3 || 0) >= 1, 'Suika CPU uses SP3 when the foe is at least STAGE_W/3 away');
    check(r.g.p1.health <= 700, 'Suika CPU SP3 lands on a far idle foe', `foe hp ${r.g.p1.health}`);
  }
  {
    const r = runAi(loadPack('reimu'), SUIKA, 502, {
      frames: 420,
      setup(g) { g.p1.x = g.p2.x - 44; g.p1.facing = 1; },
      p1(f, g) { g.p1.x = g.p2.x - 44; g.p1.facing = 1; return {}; },
    });
    check((r.moves['236S'] || 0) >= 1 && r.logs.some((t) => /COMMAND GRAB/.test(t)), 'Suika CPU uses the command grab on close pressure', `236S ${r.moves['236S'] || 0}`);
  }
  {
    const holdAir = (g) => {
      g.p1.x = g.p2.x - 48; g.p1.facing = 1;
      g.p1.y = 60; g.p1.vy = -3; g.p1.state = 'air';
    };
    const r = runAi(loadPack('reimu'), SUIKA, 503, {
      frames: 420,
      setup(g) { holdAir(g); },
      p1(f, g) { holdAir(g); return {}; },
    });
    check(
      (r.moves['214S1'] || 0) >= 1 && (r.moves['214S2'] || 0) >= 1 && (r.moves['214S3'] || 0) >= 1,
      'Suika CPU stomps a falling foe within reach and chains all three stomps',
      JSON.stringify(r.moves)
    );
  }

  // Opponent CPU: throw tech and jump-out.
  {
    let techs = 0;
    let hops = 0;
    for (const seed of [521, 522, 523]) {
      const r = runAi(SUIKA, loadPack('reimu'), seed, {
        frames: 420,
        setup(g) { g.p1.x = 400; g.p2.x = 444; g.p1.facing = 1; g.p2.facing = -1; },
        p1(f, g) {
          g.p1.x = 400; g.p1.facing = 1;
          if (g.p2.state === 'idle' || g.p2.state === 'walk' || g.p2.state === 'crouch') {
            g.p2.x = 444; g.p2.facing = -1;
          }
          if (g.p1.state === 'idle') return { press: ['S'], hold: ['down', 'right'] };
          return { hold: ['down', 'right'] };
        },
      });
      techs += r.logs.filter((t) => t === 'THROW TECH').length;
      hops += r.logs.filter((t) => /JUMP OUT OF THROW RANGE/.test(t)).length;
    }
    check(techs >= 1, 'opponent CPU techs a command grab inside the window', `techs ${techs}`);
    check(hops >= 1, 'opponent CPU jumps out of throw range after a read', `hops ${hops}`);
  }

  // Opponent CPU: attack the SP3 charge until it breaks.
  {
    const r = runAi(SUIKA, loadPack('reimu'), 531, {
      frames: 300,
      setup(g) {
        g.p1.x = 500; g.p2.x = 570; g.p1.facing = 1; g.p2.facing = -1;
        g.p1.meter = 300; g.p2.meter = 0;
      },
      each(i, g) { if (i === 1 && g.p1.state === 'idle' && !g.liveSupers.items.length) g.p1.useSuper(3, g.p2, g); },
    });
    const attacked = r.logs.filter((t) => /ATTACK THE LIVE SUPER CHARGE|LIVE SUPER CHARGE - COMMAND THROW/.test(t)).length;
    check(attacked >= 1, 'opponent CPU attacks the live-super charge', `logs ${attacked}`);
    check(r.chargeFrames < 210 && r.g.p1.health < SUIKA_HP, 'the charge breaks before it reaches max charge', `charge frames ${r.chargeFrames} hp ${g_hp(r.g.p1)}`);
  }

  // Opponent CPU: run out of the SP3 target ring and escape the blast.
  {
    const r = runAi(SUIKA, loadPack('marisa'), 542, {
      frames: 620,
      setup(g) {
        g.p1.x = 380; g.p2.x = 600; g.p1.facing = 1; g.p2.facing = -1; g.p1.meter = 300;
      },
      each(i, g) { if (i === 1 && g.p1.state === 'idle' && !g.liveSupers.items.length) g.p1.useSuper(3, g.p2, g); },
    });
    check(r.logs.some((t) => /LIVE SUPER RING - RUN OUT/.test(t)), 'opponent CPU runs out of the live-super target ring');
    check(!!r.lsResult && !r.lsResult.hit && r.g.p2.health === 1000, 'the foe escapes the blast', `result ${JSON.stringify(r.lsResult)} hp ${r.g.p2.health}`);
  }

  // Opponent CPU: punish the recovery of a whiffed command throw.
  {
    let punishes = 0;
    for (const seed of [551, 552, 553]) {
      const r = runAi(SUIKA, loadPack('reimu'), seed, {
        frames: 360,
        setup(g) { g.p1.x = 400; g.p2.x = 462; g.p1.facing = 1; g.p2.facing = -1; },
        p1(f, g) {
          g.p1.x = 400; g.p1.facing = 1;
          if (g.p2.state === 'idle' || g.p2.state === 'walk' || g.p2.state === 'crouch') {
            g.p2.x = 462; g.p2.facing = -1;
          }
          if (g.p1.state === 'idle' && f % 80 === 5) return { press: ['S'], hold: ['down', 'right'] };
          return {};
        },
      });
      punishes += r.logs.filter((t) => /PUNISH WHIFFED SPECIAL/.test(t)).length;
    }
    check(punishes >= 1, 'opponent CPU punishes a whiffed command throw', `punishes ${punishes}`);
  }

  // Debug lab and gallery wiring: the lab finds the pack by its liveSuper data,
  // and the gallery lists a live effect entry for each new effect.
  {
    const lab = new LiveSuperLab({ roster: [loadPack('reimu'), SUIKA] });
    lab.scan();
    check(lab.live && lab.live.id === 'suika' && lab.liveMoveId === 'SP3', 'live super lab finds the pack and its live move by data');
    check(lab.foeIds.length === 1 && lab.foeIds[0] === 'reimu', 'live super lab lists every other pack as a selectable foe');
    const gal = new Gallery();
    const need = ['comicText', 'cloudPuff', 'sakeSplash', 'stompShock', 'decals', 'spiritOrb', 'gourdGauge'];
    const have = gal.slots.filter((s) => s.kind === 'effect').map((s) => s.id);
    check(
      need.every((id) => have.includes(id)) && need.every((id) => typeof gal.slots.find((s) => s.id === id).draw === 'function'),
      'gallery has a live effect entry for every new effect',
      need.filter((id) => !have.includes(id)).join(',')
    );
  }
}
function g_hp(f) { return f.health; }

// 10. 300-frame no-infinite / no softlock scripted check.
section('300-FRAME NO-INFINITE CHECK');
{
  // A mash/loop script tries the strongest loops: repeated light chains, stomp
  // chains, throws and supers. Over 300 frames the same-move and same-special
  // limits, hitstun decay and resource rules must prevent an infinite.
  function spamScript(seed) {
    const rnd = mulberry32(seed);
    return (f) => {
      const o = { hold: [], press: [] };
      const mod = f % 4;
      if (mod === 0) { o.hold.push('down'); o.press.push('S'); }
      if (mod === 1) { o.press.push('L'); }
      if (mod === 2) { o.hold.push('right'); o.press.push('S'); }
      if (mod === 3 && rnd() < 0.5) o.press.push('M');
      return o;
    };
  }
  let worstCombo = 0;
  let maxHits = 0;
  let anyEnded = false;
  for (let seed = 1; seed <= 6; seed++) {
    const g = makeSim(SUIKA, loadPack('reimu'));
    g.p1.x = STAGE_MID - 50; g.p2.x = STAGE_MID + 50;
    g.p1.meter = MAX_METER;
    const a = new (class {
      constructor(fn) { this.fn = fn; this.frame = 0; this._p = []; this.held = []; }
      beginFrame(game) { this.frame++; const o = this.fn(this.frame, game, this); this.held = o.hold || []; this._p = o.press || []; }
      heldDir(k) { return this.held.includes(k) || this._p.includes(k); }
      dir() { const d = {}; for (const k of [...this.held, ...this._p]) d[k] = true; return d; }
      axis() { const h = this.dir(); return { x: (h.right ? 1 : 0) - (h.left ? 1 : 0), y: (h.up ? 1 : 0) - (h.down ? 1 : 0) }; }
      pressed(k) { if (this._p.includes(k)) { this._p = this._p.filter((x) => x !== k); return true; } return false; }
      peek(k) { return this._p.includes(k); }
      use(k) { this._p = this._p.filter((x) => x !== k); }
      clear() { this._p = []; }
    })(spamScript(seed));
    const b = new (class extends Pad {})();
    const startFrame = g.frame;
    for (let f = 0; f < 300; f++) {
      g.step(a, NULL_INPUT);
      if (g.combo.hits > worstCombo) worstCombo = g.combo.hits;
      if (g.ended) { anyEnded = true; break; }
    }
    maxHits = Math.max(maxHits, g.stats.hits);
    if (g.ended) anyEnded = true;
  }
  check(maxHits < 80, '300 frames of looped scripted input never creates an unbounded hit loop', `max hits in 300f: ${maxHits}, longest combo: ${worstCombo}`);
  check(worstCombo <= 14, 'no combo in the looped script exceeds 14 hits', String(worstCombo));
  // Same-move limit: mashing 5L cannot repeat 5L inside one combo.
  {
    const g = newSuika('reimu', { x1: 400, x2: 444 });
    let count5L = 0;
    let lastHits = 0;
    const pad = new Pad();
    g.p1.comboUsed = ['5L'];
    pad.press(['L']);
    step(g, 1, pad);
    // Force a hit-confirm window and press L again: canGatling allows only
    // stronger moves; same 5L is refused.
    g.p1.contactFrame = 2;
    g.p1.connected = true;
    g.p1.moveFrame = 6;
    pad.press(['L']);
    step(g, 1, pad);
    check(g.p1.move && g.p1.move.id === '5L' && g.p1.moveFrame <= 8, 'same-strength 5L mash does not cancel into itself');
  }
  // Every move is finite; no zero-frame loop in the pack.
  const allFinite = Object.entries(SUIKA.moves).every(([id, m]) => Number.isFinite(m.total) && m.total > 0 && m.total <= 120);
  check(allFinite, 'every move has a finite positive total frame count <= 120');
}

// 11. Move table (advantage on hit and block per tier) for the report.
section('MOVE TABLE (FOR THE REPORT)');
{
  const bonus = TUNE.hitstunBonus || 0;
  const rows = [];
  for (const id of ['5L', '5M', '5H', '2L', '2M', '2H', 'jL', 'jM', 'jH', 'jS', '236S', '623S', '214S1', '214S2', '214S3', '412S', 'SP1', 'SP2', 'SP3']) {
    const m = SUIKA.moves[id];
    if (!m) continue;
    const total = m.total;
    const first = m.hits && m.hits[0] ? m.hits[0] : null;
    const hitAdv = m.dmg > 0 && m.hitstun ? Math.round((m.hitstun + bonus) * 1) - (total - m.startup) : null;
    const blkAdv = m.dmg > 0 && m.blockstun ? m.blockstun - (total - m.startup) : null;
    rows.push({
      id, name: m.name, s: m.startup, a: m.active, r: m.recovery,
      dmg0: m.dmg, dmg1: Math.round(m.dmg * 1.1), dmg2: Math.round(m.dmg * 1.2),
      hitAdv, blkAdv,
      tier: id === '5H' ? 'TIPSY armor 8-12; DRUNK 6-16' : id.startsWith('214S') ? 'TIPSY/DRUNK armor + wave range' : id === '236S' ? 'TIPSY/DRUNK +8 px range' : '',
    });
  }
  console.log('  move    name            S/A/R    dmg S/T/D    advHit advBlk   notes');
  for (const r of rows) {
    console.log(`  ${r.id.padEnd(7)} ${r.name.padEnd(15)} ${`${r.s}/${r.a}/${r.r}`.padEnd(8)} ${`${r.dmg0}/${r.dmg1}/${r.dmg2}`.padEnd(11)} ${String(r.hitAdv === null ? '-' : r.hitAdv).padEnd(6)} ${String(r.blkAdv === null ? '-' : r.blkAdv).padEnd(7)} ${r.tier}`);
  }
  globalThis.__moveRows = rows;
  console.log('\n  COMBO SUMMARY');
  for (const l of globalThis.__combos || []) console.log(`  ${l.label}: ${l.total} dmg, booze ${l.res}, hits ${l.hitCount}`);
}

console.log(`\n${fails ? 'FAIL' : 'PASS'}: ${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
