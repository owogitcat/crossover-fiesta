// Twilight Sparkle pack validation: missing fields, unknown move ids, voice
// ids, book path vs hitbox alignment for every move, and companion/mana data.
//   node tools/twilight-validate.mjs
// Exits 1 on any error or alignment failure. Prints every move that fails.

import fs from 'node:fs';
import { validatePack } from './validate-pack-ids.mjs';
import { bookAlignmentErrors, sampleBookPath, moveBoxCenter } from '../src/companion.js';

const id = process.argv[2] || 'twilight';
const file = `characters/${id}/character.json`;
const pack = JSON.parse(fs.readFileSync(file, 'utf8'));
const res = validatePack(id);

console.log(`TWILIGHT VALIDATION — ${pack.name || id}`);
for (const w of res.warnings) console.log('  WARN  ' + w);
for (const e of res.errors) console.log('  ERROR ' + e);

// Alignment: print the distance from the book centre to the hitbox centre on
// every active frame for every damaging move, then list each failing move.
const moves = pack.moves || {};
let alignFails = 0;
let checked = 0;
console.log('\nBOOK PATH vs HITBOX ALIGNMENT (tolerance 10 px)');
for (const [mid, m] of Object.entries(moves)) {
  if (!m || !m.book || !Array.isArray(m.book.path)) continue;
  const bx = m.box || {};
  const hasBox = (bx.w || 0) > 2 && (bx.h || 0) > 2;
  const isAttack = (m.dmg && m.dmg > 0) || m.projectile || m.bookShots || m.field;
  if (!hasBox || !isAttack) continue;
  const c = moveBoxCenter(m);
  if (!c) continue;
  checked++;
  const s = m.startup || 0;
  const a = m.active || 1;
  let worst = 0;
  for (let f = s; f < s + a; f++) {
    const k = sampleBookPath(m.book, f);
    if (k) worst = Math.max(worst, Math.hypot(k.x - c.x, k.y - c.y));
  }
  const ok = worst <= 10;
  if (!ok) alignFails++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${mid.padEnd(8)} active ${s}-${s + a - 1}  worst ${worst.toFixed(1)} px  box (${c.x}, ${c.y})  path ${m.book.path.length} keys  ease ${m.book.ease || 'easeInOut'}`);
}
const errors = bookAlignmentErrors(pack, 10);
for (const e of errors) console.log('  FAIL ' + e);
console.log(`  checked ${checked} moves, ${errors.length} alignment failures`);

// Self-check of the alignment rule: a moved keyframe must be reported and the
// move named. This proves the check fails when it should.
const bad = JSON.parse(JSON.stringify(pack));
bad.moves['5L'].book.path = bad.moves['5L'].book.path.map((k) => ({ ...k, x: k.x + 40 }));
const badErrors = bookAlignmentErrors(bad, 10);
console.log('  self-check (5L shifted +40 px): ' + (badErrors.length ? 'DETECTED — ' + badErrors[0] : 'NOT DETECTED (BUG)'));

// Data checks for the generic systems this pack drives.
const problems = [];
const res2 = pack.resource || {};
for (const k of ['id', 'max', 'style', 'regen', 'drained', 'gain', 'loss', 'markers']) {
  if (res2[k] === undefined) problems.push(`resource: missing ${k}`);
}
const comp = pack.companion || {};
for (const k of ['target', 'spring', 'flipFrames', 'bob', 'trail', 'colors', 'light']) {
  if (comp[k] === undefined) problems.push(`companion: missing ${k}`);
}
if (pack.body === undefined) problems.push('body: missing (generic pony body block)');
// Sprite wiring: loadSprites only reads the GIF sources when sprite.type is
// 'gif'. Without it the pack falls through to the sheet loader and draws no art.
const spr = pack.sprite || {};
if (spr.type !== 'gif') problems.push(`sprite.type must be "gif" (got ${JSON.stringify(spr.type)}): GIF sources are skipped`);
const srcs = spr.sources || {};
if (!srcs.idle) problems.push('sprite.sources: missing idle');
const packFiles = fs.existsSync(`characters/${id}`) ? fs.readdirSync(`characters/${id}`) : [];
const fileSet = new Set(packFiles);
for (const [name, def] of Object.entries(srcs)) {
  const f = typeof def === 'string' ? def : def && def.src;
  if (!f) problems.push(`sprite.sources.${name}: missing src`);
  else if (!fileSet.has(f)) problems.push(`sprite.sources.${name}: file missing (${f})`);
}
for (const mid of Object.keys(moves)) {
  const m = moves[mid];
  if (m.time && !Array.isArray(m.time)) problems.push(`move ${mid}: time must be a list`);
}
for (const p of problems) console.log('  PROBLEM ' + p);
const fail = res.errors.length + errors.length + alignFails + problems.length;
console.log(`\n${res.warnings.length} warning(s), ${res.errors.length} error(s), ${alignFails} alignment failure(s), ${problems.length} data problem(s)`);
if (fail > 0 || badErrors.length === 0) process.exit(1);
