// Applejack pack validation.
// Usage: node tools/applejack-validate.mjs
// 1. Runs the strict pack validator (missing fields, unknown move ids, missing
//    assets) on the real pack and expects 0 warnings, 0 errors.
// 2. Checks the deliverable data: brief frame data, body block, resource,
//    text lines, voice files, sprite files, AI hints, FX lab and the L3 shot.
// 3. Feeds broken copies of the pack to the validator and expects the
//    matching warnings/errors (negative tests).

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { validatePack } from './validate-pack-ids.mjs';
import { getShot, REPLAYS } from '../src/cinematic/shots.js';

let pass = 0;
let fail = 0;
const ok = (cond, msg) => {
  if (cond) { pass++; console.log('  ok   ' + msg); }
  else { fail++; console.log('  FAIL ' + msg); }
};
const eq = (a, b, msg) => ok(a === b, msg + (a === b ? '' : ` (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`));
const test = (name, fn) => {
  console.log('\n' + name);
  try { fn(); } catch (e) { fail++; console.log('  FAIL threw: ' + e.message); }
};

const dir = 'characters/applejack';
const raw = JSON.parse(fs.readFileSync(path.join(dir, 'character.json'), 'utf8'));
const index = JSON.parse(fs.readFileSync('characters/index.json', 'utf8'));
const clone = () => JSON.parse(JSON.stringify(raw));

test('strict pack validator (CLI)', () => {
  let out = '';
  let code = 0;
  try {
    out = execFileSync(process.execPath, ['tools/validate-pack-ids.mjs', 'applejack'], { encoding: 'utf8' });
  } catch (e) { code = e.status || 1; out = String(e.stdout || '') + String(e.stderr || ''); }
  ok(code === 0, 'validator exits 0');
  ok(out.includes('0 warning(s), 0 error(s)'), 'validator reports 0 warnings and 0 errors');
  const r = validatePack('applejack');
  eq(r.warnings.length, 0, 'validatePack warnings');
  eq(r.errors.length, 0, 'validatePack errors');
});

test('registration and pack header', () => {
  const list = Array.isArray(index) ? index : (index.characters || index.packs || Object.keys(index));
  ok(list.some((x) => (typeof x === 'string' ? x : x.id) === 'applejack'), 'characters/index.json lists "applejack"');
  eq(raw.id, 'applejack', 'pack id');
  eq(raw.name, 'APPLEJACK', 'name');
  eq(raw.tag, 'HONEST FARM PONY', 'tag');
  eq(raw.healthScale, 1.15, 'healthScale 1.15');
  for (const k of ['body', 'shade', 'edge', 'joint', 'dark', 'accent', 'ghost']) ok(typeof raw.palette[k] === 'string', `palette.${k}`);
  ok(/^#[0-9a-f]{6}$/i.test(raw.theme.glow) && /^#[0-9a-f]{6}$/i.test(raw.theme.accent), 'theme glow + accent colours');
  eq(raw.theme.backdrop, 'appleOrchard', 'theme backdrop is the registered apple orchard');
  ok(typeof raw.theme.rim === 'string', 'theme.rim (warm rim light)');
});

test('stats and body block', () => {
  const s = raw.stats;
  eq(s.walk, 1, 'walk average (1)');
  eq(s.airDash, 0, 'no air dash');
  eq(s.airJumps, 0, 'no double jump');
  eq(s.guardMax, 1.2, 'guardMax 1.2');
  const b = raw.body;
  for (const k of ['hurtW', 'hurtH', 'crouchH', 'crouchAtkH', 'airH', 'downH', 'hurtWCrouch', 'hurtWDown', 'pushW', 'renderScale', 'shotH']) {
    ok(typeof b[k] === 'number', `body.${k} present`);
  }
  ok(b.hurtH >= 0.58 * 96 && b.hurtH <= 0.66 * 96, `body.hurtH ${b.hurtH} is about 62% of the mannequin 96 (${(b.hurtH / 96 * 100).toFixed(1)}%)`);
  ok(b.hurtW >= 1.1 * 30 && b.hurtW <= 1.3 * 30, `body.hurtW ${b.hurtW} is about 120% of the mannequin 30 (${(b.hurtW / 30 * 100).toFixed(0)}%)`);
  ok(b.shotH > b.hurtH, `body.shotH ${b.shotH} keeps mannequin-tuned projectiles connecting`);
});

test('apple basket resource', () => {
  const r = raw.resource;
  eq(r.id, 'apples', 'resource id');
  eq(r.max, 3, 'max 3 apples');
  eq(r.start, 3, 'starts each round with 3');
  ok(Math.abs(r.regen.perFrame - 1 / 150) < 1e-6, `regen ${r.regen.perFrame}/frame = 1 apple per 150 frames`);
  eq(r.style, 'basket', 'HUD style basket');
  eq(r.emptyText, 'NO APPLES', 'empty text');
  ok(r.gain.onHit === 0 && r.gain.onHitTaken === 0 && r.gain.onBlock === 0 && r.gain.onSuper === 0, 'no other gain source');
  ok(r.loss.onHitTaken === 0 && r.loss.onSuper === 0 && r.loss.onBlock === 0, 'no other loss source');
});

test('text lines', () => {
  const txt = (k) => raw.intro[k].map((l) => l.text);
  eq(txt('p1').join(' | '), "NOW LISTEN HERE. NO FUNNY BUSINESS. | I'VE GOT CHORES AFTER THIS.", 'intro p1');
  eq(txt('p2').join(' | '), 'IS THAT A CHALLENGE?', 'intro p2');
  eq(txt('win').join(' | '), "WELL, THAT WAS HONEST WORK. | YA'LL COME BACK NOW, YA HEAR?", 'win');
  eq(txt('draw').join(' | '), "NOBODY WINS? WELL, THAT'S A WASTE OF A DAY.", 'draw');
  for (const k of ['p1', 'win', 'draw']) {
    for (const l of raw.intro[k]) ok(typeof l.voice === 'string' && l.voice.length > 0, `intro.${k} line has a voice id`);
  }
});

test('sprites and voices use files from her own folder', () => {
  let sprites = 0;
  for (const [k, v] of Object.entries(raw.sprite.sources)) {
    sprites++;
    ok(fs.existsSync(path.join(dir, v.src)), `sprite ${k} -> ${v.src}`);
  }
  ok(sprites >= 8, `${sprites} sprite sources`);
  const voices = Object.values(raw.voice).flat();
  const missing = voices.filter((v) => !fs.existsSync(path.join(dir, v)));
  eq(missing.length, 0, `all ${voices.length} voice files exist` + (missing.length ? ': ' + missing.join(', ') : ''));
  ok(voices.every((v) => !v.startsWith('..') && !v.includes(':')), 'every voice path is relative to characters/applejack/');
});

test('move table: frame data matches the tuned table', () => {
  const M = raw.moves;
  const want = {
    '5L': [5, 2, 8, 22], '5M': [7, 3, 12, 40], '5H': [11, 4, 24, 72],
    '2L': [5, 2, 8, 19], '2M': [7, 3, 12, 35], '2H': [10, 4, 22, 58],
    'jL': [5, 3, 9, 21], 'jM': [7, 3, 13, 34], 'jH': [10, 4, 18, 56],
    'jS': [8, 1, 14, 38], '236S': [15, 1, 24, 40], '214S': [14, 3, 26, 30],
    'SP1': [8, 6, 32, 130], 'SP2': [16, 4, 40, 40],
  };
  for (const [id, [s, a, r, d]] of Object.entries(want)) {
    const m = M[id];
    ok(m && m.startup === s && m.active === a && m.recovery === r && m.dmg === d, `${id} ${s}/${a}/${r} dmg ${d}`);
  }
  eq(M['236S_EMPTY'].recovery, 12, '236S_EMPTY 12-frame recovery');
  eq(M['236S_EMPTY'].dmg, 0, '236S_EMPTY harmless');
  eq(M['236S'].emptyVariant, '236S_EMPTY', '236S emptyVariant');
  eq(M['236S'].dmg, 40, '236S first hit 40');
  ok(M['jS'].projectile && M['jS'].projectile.kind === 'apple' && M['jS'].projectile.dmg === 38, 'jS projectile apple, dmg 38');
  const p = M['236S'].projectile;
  ok(p.speed === 4.6 && p.life === 120 && p.bounces === undefined && p.bounceMax === 1 && p.bounceDmg === 20 && p.gravity > 0, '236S apple: speed 4.6, life 120, gravity arc, one bounce for 20');
  const arm = M['5H'].armor;
  ok(arm && arm.hits === 1 && arm.from === 7 && arm.to === 11 && arm.damageScale === 0.5, '5H armor: 1 hit, frames 7-10 (to exclusive), half damage');
  ok(Array.isArray(arm.excludes) && arm.excludes.includes('multi') && arm.excludes.includes('throw'), 'armor excludes multi-hit and throw');
  ok(M['2H'].backBox && M['2H'].backBox.w === 46, '2H backBox for cross-ups');
  ok(M['2H'].launch && M['2H'].launch.y > 0, '2H is a launcher');
  ok(M['412S'].charge && M['412S'].charge.levels.length === 4, '412S has 4 charge levels');
  eq(M['412S'].charge.levels.map((l) => l.wave.range).join('/'), '46/130/260/700', '412S ranges 46 / 130 / 260 / 700');
  eq(M['412S'].charge.levels.map((l) => l.dmg).join('/'), '46/58/72/88', '412S damage 46 / 58 / 72 / 88');
  ok(M['214S'].pull === 70 && M['214S'].pullFrames === 10, '214S pull 70 px over 10 frames');
  ok(M['214S'].whiffHud && M['214S'].whiffHud.icon === 'rope' && M['214S'].whiffHud.frames === 45, '214S whiff rope icon');
  eq(M['SP1'].invuln.join('-'), '0-8', 'SP1 invulnerable frames 0-8');
  ok(Array.isArray(M['SP1'].multi) && M['SP1'].multi.length === 0 && M['SP1'].dmg === 130, 'SP1 is one 130-damage hit');
  ok(M['SP2'].pull === 200 && M['SP2'].multi.length === 5 && M['SP2'].dmg === 40 && M['SP2'].recovery === 40, 'SP2 reach 220, 5 multi hits, 40f whiff recovery');
  ok(M['SP3'].cinematicOnHit === true && M['SP3'].cinematicNoDamage === true, 'SP3 only opens the cinematic on a connecting opener');
  ok(!M['SP3'].cinematicVariant || M['SP3'].cinematicVariant === 'applejack-sp3', 'SP3 uses applejack-sp3');
  ok(M['VANISH'].warp && M['VANISH'].warp.away === 110 && M['VANISH'].warp.text === 'HAT-TIP DODGE', 'VANISH warp 110 px HAT-TIP DODGE');
  eq(raw.driveCosts.vanish, 100, 'vanish costs one 100-drive bar');
  eq(raw.driveVanish.text, 'HAT-TIP DODGE', 'driveVanish label');
  ok(M['BURST'].name || raw.moves.BURST.name === 'STAMPEDE SHOVE', 'BURST name STAMPEDE SHOVE');
  eq(M['BURST'].name, 'STAMPEDE SHOVE', 'BURST = STAMPEDE SHOVE');
  eq(M['SP3'].name, 'SWEET APPLE ACRES STAMPEDE', 'SP3 name');
  eq(raw.moves['5L'].gatling.join(',').replace(/\s/g, ''), '5M,2M,5H,2H', '5L gatlings into 5M, 2M, 5H, 2H');
  eq(raw.airSpecial, 'jS', 'air special is jS');
});

test('tuned values (approved balance pass) and CPU pacing knobs', () => {
  const M = raw.moves;
  // Light and medium starters: 2 frames less hitstun.
  eq(M['5L'].hitstun, 11, '5L hitstun 11');
  eq(M['5M'].hitstun, 13, '5M hitstun 13');
  eq(M['2L'].hitstun, 10, '2L hitstun 10');
  eq(M['2M'].hitstun, 12, '2M hitstun 12');
  // Lasso reach 150 -> 110 px (box 124 -> 84); recovery stays 26 so the links hold.
  eq(M['214S'].box.w, 84, '214S box width 84 (reach 110 px)');
  eq(M['214S'].recovery, 26, '214S recovery 26 (5M / 2H links preserved)');
  // SP1: 200 -> 130 damage, recovery 26 -> 32, travel 300 -> 150 px.
  eq(M['SP1'].dmg, 130, 'SP1 damage 130');
  eq(M['SP1'].recovery, 32, 'SP1 recovery 32');
  eq(M['SP1'].moveSelf.frames, 10, 'SP1 travel 10 frames (150 px)');
  eq(M['5H'].recovery, 24, '5H recovery 24 (block advantage -9)');
  // Grounded and air normals are 20% below the first draft.
  eq(['5L', '5M', '5H', '2L', '2M', '2H', 'jL', 'jM', 'jH'].map((id) => M[id].dmg).join(','), '22,40,72,19,35,58,21,34,56', 'normal damage after the 20% cut');
  // CPU pacing knobs (generic brawler fields).
  eq(raw.ai.attackGap, 20, 'ai.attackGap 20');
  eq(raw.ai.lassoGap, 60, 'ai.lassoGap 60');
  eq(raw.ai.superGap, 40, 'ai.superGap 40');
});

test('AI hints name real moves', () => {
  const a = raw.ai || {};
  for (const k of ['lasso', 'antiCrossup', 'antiAir', 'stomp', 'toss']) {
    ok(typeof a[k] === 'string' && !!raw.moves[a[k]], `ai.${k} = ${a[k]} (exists)`);
  }
  eq(a.archetype, 'brawler', 'ai.archetype brawler');
  ok(Array.isArray(a.reaction) && a.reaction[1] > a.reaction[0], 'ai.reaction delay range');
});

test('FX lab entries and move references', () => {
  const lab = raw.vfxProfile.fxLab;
  ok(Array.isArray(lab) && lab.length >= 15, `fxLab has ${lab.length} entries`);
  const ids = new Set();
  for (const e of lab) {
    ok(typeof e.id === 'string' && e.id.length > 0 && !ids.has(e.id), `fxLab id "${e.id}" unique`);
    ids.add(e.id);
    ok(['profile', 'vfx', 'move', 'hud', 'sp3'].includes(e.kind), `fxLab ${e.id} kind "${e.kind}"`);
    if (e.move) ok(!!raw.moves[e.move], `fxLab ${e.id} move "${e.move}" exists`);
  }
  const kinds = new Set(lab.map((e) => e.kind));
  for (const k of ['profile', 'vfx', 'move', 'hud', 'sp3']) ok(kinds.has(k), `fxLab covers kind ${k}`);
  const farm = raw.vfxProfile.farm || {};
  ok(Array.isArray(farm.hayMoves) && farm.hayMoves.every((m) => !!raw.moves[m]), 'farm.hayMoves reference real moves');
});

test('L3 cinematic shot data', () => {
  const s = getShot('applejack-sp3');
  ok(!!s, 'shot applejack-sp3 is registered');
  eq(s.frames, 280, '280 frames');
  eq(s.name, 'SWEET APPLE ACRES STAMPEDE', 'shot name');
  eq(s.level, 3, 'level 3');
  eq(s.shots.map((x) => `${x.id}:${x.from}-${x.to}`).join(' '), 'hat-tip:0-40 whip-pan:40-90 trunk-buck:90-170 harvest-coming:170-230 stampede:230-280', 'five shots 0-40 / 40-90 / 90-170 / 170-230 / 230-280');
  ok(s.shots[0].cut === true || (s.shots[0].camera && s.shots[0].camera.cut) || s.shots[0].cutIn, 'shot 1 is the cut-in card');
  const rain = s.hits.filter((h) => h.at >= 90 && h.at < 170);
  const stamp = s.hits.filter((h) => h.at >= 230);
  eq(rain.length, 4, 'four apple-rain hits in shot 3');
  eq(stamp.length, 1, 'one stampede hit in shot 5');
  eq(rain.reduce((a, h) => a + h.dmg, 0) + stamp.reduce((a, h) => a + h.dmg, 0), 300, 'total 300 damage');
  const subs = s.events.filter((e) => e.type === 'subtitle');
  eq(subs.map((e) => e.text).join(' | '), "WE CAN DO THIS THE EASY WAY, OR THE FARM WAY. | HERE COMES THE HARVEST! | ALL IN A DAY'S WORK.", 'three subtitle lines');
  for (const e of subs) {
    ok(typeof e.voice === 'string' && !!raw.voice[e.voice], `subtitle voice id "${e.voice}" exists in pack voice`);
    ok(s.voiceLines === true, 'voice lines enabled for subtitles');
  }
  ok(Array.isArray(REPLAYS) && REPLAYS.some((r) => r.id === 'applejack-sp3'), 'debug replay registered');
});

test('negative: missing fields warn', () => {
  const o = clone();
  delete o.tag; delete o.palette.body; delete o.theme.glow; delete o.name;
  const r = validatePack('applejack', o);
  const all = r.warnings.join('\n');
  for (const frag of ['missing field "tag"', 'palette: missing field "body"', 'theme: missing field "glow"', 'missing field "name"']) {
    ok(all.includes(frag), `warns: ${frag}`);
  }
  const o2 = clone();
  o2.body = { hurtW: 36 };
  const r2 = validatePack('applejack', o2);
  ok(r2.warnings.some((w) => /body/.test(w)), 'body block: partial body warns (got: ' + (r2.warnings.filter((w) => /body/.test(w))[0] || 'none') + ')');
});

test('negative: unknown move ids are reported', () => {
  const o = clone();
  o.moves['5L'].gatling = ['5M', '9Z'];
  let r = validatePack('applejack', o);
  ok(r.errors.some((e) => e.includes('9Z')) || r.warnings.some((e) => e.includes('9Z')), 'unknown gatling target "9Z" is reported');
  const o2 = clone();
  delete o2.moves['236S_EMPTY'];
  o2.moves['236S'].emptyVariant = '236S_EMPTY';
  r = validatePack('applejack', o2);
  ok(r.errors.some((e) => e.includes('emptyVariant') && e.includes('236S_EMPTY')), 'emptyVariant pointing at a removed pack move is an error');
  const o3 = clone();
  o3.moves['236S'].emptyVariant = 'NOPE';
  r = validatePack('applejack', o3);
  ok(r.errors.some((e) => e.includes('NOPE')), 'unknown emptyVariant "NOPE" is an error');
  const o4 = clone();
  o4.ai.lasso = '999S';
  r = validatePack('applejack', o4);
  ok(r.warnings.some((w) => w.includes('999S')), 'unknown ai.lasso "999S" warns');
  const o5 = clone();
  o5.vfxProfile.fxLab[4].move = 'ZZZ';
  r = validatePack('applejack', o5);
  ok(r.warnings.some((w) => w.includes('ZZZ')), 'unknown fxLab move "ZZZ" warns');
});

test('negative: missing assets and unknown armor exclusions', () => {
  const o = clone();
  o.voice.intro = 'characters/applejack/voice/does-not-exist.ogg';
  let r = validatePack('applejack', o);
  ok(r.errors.some((e) => e.includes('does-not-exist.ogg')), 'missing voice file is an error');
  const o2 = clone();
  o2.moves['5H'].armor.excludes = ['multi', 'bogus'];
  r = validatePack('applejack', o2);
  ok(r.warnings.some((w) => w.includes('bogus')), 'unknown armor exclusion warns');
});

test('deliverable docs exist', () => {
  for (const f of ['docs/applejack-moves.md', 'docs/applejack-report.md', 'docs/applejack-balance.md', 'docs/cinematics.md']) {
    ok(fs.existsSync(f), f);
  }
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
