// Frame-data audit for the combo lab.
// Run: node tools/frame-audit.mjs
//      node tools/frame-audit.mjs '{"hitstunBonus":3,"hitstunDecay":0.07}'
//
// Advantage is measured the way the game runs it: the victim's stun after all
// bonuses, minus the attacker's frames left in the move from the contact frame.
// A follow-up can be pressed once the cancel window opens, so its first active
// frame is cancelDelay + startup later.

import fs from 'node:fs';
import { BASE_MOVES, buildMoveset, canGatling, AUTO_CHAIN } from '../src/moves.js';
import { TUNE, hitStopFrames, hitStopStrength } from '../src/config.js';

// node tools/frame-audit.mjs [--char reimu] ['{"hitstunBonus":3}']
const argv = process.argv.slice(2);
const charAt = argv.indexOf('--char');
const charId = charAt >= 0 ? argv[charAt + 1] : null;
const rest = argv.filter((a, i) => a !== '--char' && i !== charAt + 1);
const over = JSON.parse(rest[0] || '{}');
const tune = { ...TUNE, ...over };
const BUFFER = tune.bufferFrames;

// Without --char the audit reads the base moveset. With it, the pack's moves.
let moves = BASE_MOVES;
if (charId) {
  const pack = JSON.parse(fs.readFileSync(`characters/touhou/${charId}/character.json`, 'utf8'));
  moves = buildMoveset(pack.moves || {});
  console.log(`PACK: ${pack.name || charId} (characters/touhou/${charId}/character.json)`);
}

const ids = Object.keys(moves);
// Air moves are listed too. Their advantage is only valid while both fighters
// stay in the air; a landing ends their recovery by another route.
const ground = ids.filter((id) => !moves[id].cinematic && moves[id].dmg > 0);
const total = (m) => m.startup + m.active + m.recovery;

// Stun the victim keeps from one hit, with every bonus and the combo decay.
function stunOf(move, chain = 0, air = false) {
  const base =
    move.hitstun +
    tune.hitstunBonus +
    (air ? tune.airHitstunBonus : 0) +
    (move.launch ? tune.launchStunBonus : 0);
  const decay = Math.max(0.5, 1 - chain * (air ? tune.airHitstunDecay : tune.hitstunDecay));
  return Math.max(tune.minStun, Math.round(base * decay));
}

const pad = (v, n) => String(v).padStart(n);
const padEnd = (v, n) => String(v).padEnd(n);

console.log('TUNE:', JSON.stringify(over), '| buffer', BUFFER, '| hitstunBonus', tune.hitstunBonus, '| cancelDelay', tune.cancelDelay || 0);
console.log('');
console.log(
  padEnd('MOVE', 6) +
    pad('STRT', 5) +
    pad('ACT', 4) +
    pad('REC', 4) +
    pad('TOT', 5) +
    pad('STUN', 6) +
    pad('+HIT', 6) +
    pad('BLK', 5) +
    pad('+BLK', 6) +
    '  STOP'
);

const plusBlock = [];
for (const id of ground) {
  const m = moves[id];
  const stun = stunOf(m);
  const advHit = stun - (total(m) - m.startup);
  const advBlock = m.blockstun - (total(m) - m.startup);
  if (advBlock > 0) plusBlock.push(`${id} ${advBlock > 0 ? '+' : ''}${advBlock}`);
  console.log(
    padEnd(id, 6) +
      pad(m.startup, 5) +
      pad(m.active, 4) +
      pad(m.recovery, 4) +
      pad(total(m), 5) +
      pad(stun, 6) +
      pad(`${advHit >= 0 ? '+' : ''}${advHit}`, 6) +
      pad(m.blockstun, 5) +
      pad(`${advBlock >= 0 ? '+' : ''}${advBlock}`, 6) +
      '  ' +
      hitStopStrength(m.style) +
      ' ' +
      hitStopFrames(hitStopStrength(m.style))
  );
}

console.log('');
console.log('FOLLOW-UPS (cancel pressed when the window opens)');
console.log(padEnd('FROM>TO', 12) + pad('NEXT', 5) + pad('NEED', 5) + pad('STUN', 6) + pad('BSTUN', 7) + '  VERDICT');

const combos = [];
const blockstrings = [];
const buffered = [];
for (const id of ground) {
  const m = moves[id];
  if (m.stance === 'air') continue;
  const stun = stunOf(m);
  for (const to of ids) {
    if (to === id) continue;
    if (!moves[to] || moves[to].stance === 'air') continue;
    if (!canGatling(id, to, moves, tune)) continue;
    const next = moves[to];
    if (!next.dmg) continue;
    const need = (tune.cancelDelay || 0) + next.startup;
    const isCombo = need <= stun;
    const gap = Math.max(0, need - m.blockstun);
    const verdict = [];
    if (isCombo) verdict.push('COMBO');
    if (gap === 0) verdict.push('BLOCKSTRING');
    else verdict.push(`GAP ${gap}`);
    if (gap > 0 && gap <= BUFFER) verdict.push('BUFFERED');
    if (isCombo) combos.push(`${id}>${to}`);
    if (gap === 0) blockstrings.push(`${id}>${to}`);
    else if (gap <= BUFFER) buffered.push(`${id}>${to} (${gap}F)`);
    console.log(
      padEnd(`${id}>${to}`, 12) +
        pad(next.startup, 5) +
        pad(need, 5) +
        pad(stun, 6) +
        pad(m.blockstun, 7) +
        '  ' +
        verdict.join(' ')
    );
  }
}

// Decay check: the same route at hit 1, 2 and 3 of a combo.
console.log('');
console.log('DECAY (GROUND HITSTUN BY CHAIN POSITION)');
for (const id of ground) {
  const m = moves[id];
  const row = [0, 1, 2, 3, 4].map((c) => stunOf(m, c));
  console.log(padEnd(id, 6) + row.map((v) => pad(v, 5)).join(''));
}

console.log('');
console.log(`PLUS ON BLOCK (${plusBlock.length}): ${plusBlock.join(', ') || 'none'}`);
console.log(`TRUE BLOCKSTRINGS (${blockstrings.length}): ${blockstrings.slice(0, 30).join(', ')}${blockstrings.length > 30 ? ' ...' : ''}`);
console.log(`GAP 1-${BUFFER} (buffer window) (${buffered.length}): ${buffered.join(', ') || 'none'}`);
console.log(`GUARANTEED COMBOS (${combos.length}): ${combos.join(', ')}`);
console.log('');
console.log('AUTO CHAIN:', Object.entries(AUTO_CHAIN).map(([a, b]) => `${a}>${b}`).join(' '));
const stopRows = ['light', 'medium', 'heavy', 'launcher', 'super'].map(
  (k) => `${k}:${hitStopFrames(k)}`
);
console.log('HITSTOP:', stopRows.join(' '));
