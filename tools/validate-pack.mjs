// Headless pack check. Loads characters/touhou/<id>/character.json, runs it through the
// real buildMoveset + TUNE, and prints the frame table. No browser, no DOM.
//
//   node tools/validate-pack.mjs patchouli
//
// Exit code 0 means the pack loads, every slot is complete, every cancel route
// in the sample combos is legal, and every sound file the pack names exists.

import fs from 'node:fs';
import path from 'node:path';
import { buildMoveset, canGatling, MOVE_ORDER } from '../src/moves.js';
import { TUNE } from '../src/config.js';
import { getShot } from '../src/cinematic/shots.js';

const id = process.argv[2] || 'patchouli';
const root = process.cwd();
const packPath = path.join(root, 'characters', 'touhou', id, 'character.json');
const problems = [];
const notes = [];
const fail = (msg) => problems.push(msg);
const hex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

if (!fs.existsSync(packPath)) {
  console.error(`MISSING ${packPath}`);
  process.exit(1);
}
const pack = JSON.parse(fs.readFileSync(packPath, 'utf8'));

// ------------------------------------------------------------------ schema

if (pack.id !== id) fail(`id "${pack.id}" does not match folder "${id}"`);
for (const key of ['name', 'tag', 'palette', 'intro', 'moves']) {
  if (!pack[key]) fail(`missing ${key}`);
}
for (const key of ['body', 'shade', 'edge', 'joint', 'dark', 'accent', 'ghost']) {
  if (!pack.palette || !hex(pack.palette[key])) fail(`palette.${key} must be #rrggbb`);
}
for (const key of ['p1', 'p2', 'win']) {
  if (!pack.intro || !Array.isArray(pack.intro[key]) || !pack.intro[key].length) {
    fail(`intro.${key} needs at least one line`);
  }
}
if (pack.sprite) {
  const s = pack.sprite;
  if (!s.sources || !Object.keys(s.sources).length) fail('sprite.sources is empty');
  if (!(s.scale > 0)) fail('sprite.scale must be > 0');
  if (s.portrait && (!Array.isArray(s.portrait) || s.portrait.length !== 4)) {
    fail('sprite.portrait needs 4 numbers');
  }
  for (const [anim, def] of Object.entries(s.sources || {})) {
    const file = typeof def === 'string' ? def : def.src;
    if (!file) {
      fail(`sprite.sources.${anim} has no src`);
      continue;
    }
    if (!fs.existsSync(path.join(root, 'characters', 'touhou', id, file))) {
      fail(`sprite.sources.${anim}: missing characters/touhou/${id}/${file}`);
    }
    if (typeof def === 'object' && (!def.pivot || def.pivot.length !== 2)) {
      fail(`sprite.sources.${anim} needs a pivot`);
    }
  }
  notes.push(`${Object.keys(s.sources).length} sprite animations, scale ${s.scale}`);
} else notes.push('no sprite block: procedural mannequin in the pack palette');
if (pack.healthScale !== undefined) {
  if (!(pack.healthScale > 0.5 && pack.healthScale <= 1.5)) fail('healthScale must be 0.5..1.5');
  else notes.push(`health ${Math.round(1000 * pack.healthScale)} of 1000`);
}
if (pack.shield && !hex(pack.shield.color)) fail('shield.color must be #rrggbb');
if (pack.easeOfUse !== undefined) {
  const e = pack.easeOfUse;
  if (!e || typeof e !== 'object' || Array.isArray(e)) fail('easeOfUse must be an object with level and label');
  else {
    if (!(Number.isInteger(e.level) && e.level >= 1 && e.level <= 5)) fail('easeOfUse.level must be an integer from 1 to 5');
    if (typeof e.label !== 'string' || !e.label.trim()) fail('easeOfUse.label must be a non-empty string');
    else if (e.level >= 1 && e.level <= 5) notes.push(`ease of use ${e.level}/5 (${e.label})`);
  }
}
if (pack.disclaimer !== undefined && (typeof pack.disclaimer !== 'string' || !pack.disclaimer.trim())) {
  fail('disclaimer must be a non-empty string');
}

// ------------------------------------------------------------------ elements

const elements = pack.elements;
if (elements !== undefined && !Array.isArray(elements)) fail('elements must be an array');
else if (Array.isArray(elements) && elements.length < 2) fail('elements must have at least two entries');
else if (!Array.isArray(elements)) notes.push('no element queue: this pack uses moves only');
else {
  const ids = new Set();
  for (const el of elements) {
    if (!el.id || ids.has(el.id)) fail(`element id missing or duplicated: ${el.id}`);
    ids.add(el.id);
    if (!el.name) fail(`element ${el.id} needs a HUD name`);
    if (!hex(el.color)) fail(`element ${el.id} color must be #rrggbb`);
    if (!el.cue) fail(`element ${el.id} needs a sound cue`);
    for (const part of ['spell', 'body', 'solid', 'field']) {
      if (!el[part] || typeof el[part] !== 'object') fail(`element ${el.id} needs .${part}`);
    }
  }
  notes.push(`element queue: ${elements.map((e) => e.name).join(' > ')}`);
}

// ------------------------------------------------------------------ moves

const moves = buildMoveset(pack.moves || {});
const slots = [...MOVE_ORDER, ...Object.keys(pack.moves || {}).filter((m) => !MOVE_ORDER.includes(m))];
// Core slots every playable pack needs. The rest are optional: a pack may
// leave out a rekka branch or an air special it does not use.
const REQUIRED = ['5L', '5M', '5H', '2L', '2M', '2H', 'jL', 'jM', 'jH', '236S', '623S', '214S', '412S', 'VANISH', 'BURST', 'SP1', 'SP2', 'SP3'];
// A pack with the parkour block uses the D button as its own route, so 412S is
// optional there. Every other pack still needs the full special row.
const optionalSlots = pack.parkour && typeof pack.parkour === 'object' ? new Set(['412S']) : new Set();
for (const slot of slots) {
  const m = moves[slot];
  if (!m) {
    if (REQUIRED.includes(slot) && !optionalSlots.has(slot)) fail(`slot ${slot} was not built`);
    else notes.push(`optional slot ${slot} is not in this pack`);
    continue;
  }
  if (!(m.startup >= 1 && m.active >= 1 && m.recovery >= 0)) fail(`${slot}: bad startup/active/recovery`);
  if (m.total !== m.startup + m.active + m.recovery) fail(`${slot}: total mismatch`);
  if (!m.box || !(m.box.w > 0) || !(m.box.h > 0)) fail(`${slot}: box needs a size`);
  if (!(m.dmg >= 0)) fail(`${slot}: bad dmg`);
  if (!m.hits || !m.hits.length) fail(`${slot}: no hit data`);
  if (m.hits && m.hits[0] && !m.hits[0].stop) fail(`${slot}: hit has no stop strength`);
  if (m.elementCast && !pack.elements) fail(`${slot}: elementCast without elements`);
  if (m.superFreeze !== undefined) {
    if (!(m.superFreeze >= 1 && m.superFreeze <= 60)) fail(`${slot}: superFreeze must be 1..60`);
    if (!m.level) fail(`${slot}: superFreeze needs a super level`);
  }
  if (m.projectile) {
    if (!(m.projectile.speed >= 0)) fail(`${slot}: projectile speed must be >= 0`);
    if (!(m.projectile.dmg >= 0)) fail(`${slot}: projectile dmg must be >= 0`);
    if (!(m.projectile.life >= 1)) fail(`${slot}: projectile needs life`);
  }
  for (const target of [...(m.gatling || []), ...(m.chain || [])]) {
    if (!moves[target]) fail(`${slot}: cancel target ${target} does not exist`);
  }
}

// A pack that plays its supers as moves must supply both of them, plain.
if (pack.supers === 'moves') {
  for (const level of [1, 2]) {
    const m = moves[`SP${level}`];
    if (!m) fail(`supers: "moves" needs SP${level}`);
    else if (m.cinematic || m.cinematicOnHit) fail(`SP${level} must run as a move, not a cut`);
  }
  if (moves.SP3) {
    // SP3 may be a cinematic-on-hit finisher, or a level 3 move that resolves
    // on its own (Remilia's GUNGNIR is a projectile spear).
    const sp3 = moves.SP3;
    const finisher = sp3.cinematicOnHit || (sp3.level >= 3 && (sp3.dmg > 0 || !!sp3.projectile || !!sp3.liveSuper));
    if (!finisher) fail('SP3 must be a cinematic-on-hit finisher, a level 3 move or a live super');
  }
  if (!moves.SP3) fail('supers: "moves" needs SP3');
  for (const key of Object.keys(pack.moves || {})) {
    if (/^SP[123]_/.test(key)) {
      if (!moves[key]) fail(`super variant ${key} was not built`);
      else notes.push(`super variant ${key} (${moves[key].dmg} dmg) replaces a base super in a state`);
    }
  }
  notes.push(moves.SP3 && moves.SP3.liveSuper ? 'supers 1 and 2 are moves; 3 is a live real-time super' : 'supers 1 and 2 are moves; 3 is a cinematic');
}

// ------------------------------------------------------------------ optional data

if (pack.stats !== undefined) {
  if (typeof pack.stats !== 'object') fail('stats must be an object');
  else {
    for (const key of ['walk', 'dash', 'jump', 'airDash']) {
      if (pack.stats[key] === undefined) notes.push(`stats.${key} is not set (engine default)`);
    }
  }
}
if (pack.familiars !== undefined) {
  const f = pack.familiars;
  if (!f.kind) notes.push('familiars.kind is not set (defaults to doll)');
  if (f.kind === 'spirit') {
    for (const key of ['pips', 'dispersedFrames', 'tether']) {
      if (f[key] === undefined) notes.push(`familiars.${key} is not set (engine default)`);
    }
  }
}
if (pack.mirages !== undefined) {
  const m = pack.mirages;
  for (const key of ['lifetime', 'max', 'snap', 'dash']) {
    if (m[key] === undefined) notes.push(`mirages.${key} is not set (engine default)`);
  }
  if (m.echoDelay === undefined) notes.push('mirages.echoDelay is not set (engine default)');
  if (m.echoScale === undefined) notes.push('mirages.echoScale is not set (engine default)');
}
if (pack.vfxProfile !== undefined) {
  const v = pack.vfxProfile;
  if (v.petals === undefined) notes.push('vfxProfile.petals is not set');
  if (!v.idle && !v.slash && !v.hit) notes.push('vfxProfile has no idle/slash/hit event block');
}
if (pack.intro && !pack.intro.draw) notes.push('intro.draw is not set (no draw/time-up line)');

// ---------------------------------------------------------- generic new blocks
//
// parkour, flow, states, statuses, fire VFX, ai and tutorial are optional pack
// blocks read by the shared engine. A pack without them skips the section, so
// older packs report exactly what they reported before.

const rawMoves = pack.moves || {};
const hasMove = (mid) => typeof mid === 'string' && !!(rawMoves[mid] || moves[mid]);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const statusIds = new Set((Array.isArray(pack.statuses) ? pack.statuses : []).map((s) => s && s.id).filter(Boolean));

// Fire effect names come from the effect() switch in src/fire-vfx.js so the
// validator never keeps a second copy of the list.
function fireFxNames() {
  const names = new Set();
  try {
    const src = fs.readFileSync(path.join(root, 'src', 'fire-vfx.js'), 'utf8');
    const at = src.indexOf('effect(name, x, y');
    if (at < 0) return names;
    const tail = src.slice(at);
    const end = tail.indexOf('default:');
    const body = end > 0 ? tail.slice(0, end) : tail;
    for (const m of body.matchAll(/case '([A-Za-z0-9_]+)':/g)) names.add(m[1]);
  } catch (err) {
    /* the pack still validates; fx names are just not checked */
  }
  return names;
}

if (pack.parkour !== undefined) {
  const pk = pack.parkour;
  if (!isObj(pk)) fail('parkour must be an object');
  else {
    const fields = ['tapMax', 'holdMin', 'airBudget', 'comboLimit', 'comboScaleStep', 'landingCooldown', 'wallRange', 'clingFrames', 'flowWindow'];
    for (const k of fields) {
      if (pk[k] === undefined) notes.push(`parkour.${k} is not set (engine default)`);
      else if (!isNum(pk[k]) || pk[k] < 0) fail(`parkour.${k} must be a non-negative number`);
    }
    if (isNum(pk.tapMax) && isNum(pk.holdMin) && pk.holdMin <= pk.tapMax) fail('parkour.holdMin must be above tapMax');
    if (isNum(pk.airBudget) && !Number.isInteger(pk.airBudget)) fail('parkour.airBudget must be an integer');
    if (isNum(pk.comboLimit) && !Number.isInteger(pk.comboLimit)) fail('parkour.comboLimit must be an integer');
    const parkourMoves = Object.entries(rawMoves).filter(([, m]) => m && m.parkour && typeof m.parkour === 'object');
    if (!parkourMoves.length) fail('parkour is set but no move has a parkour block');
    for (const [mid, m] of parkourMoves) {
      const p = m.parkour;
      if (p.flowAt !== undefined && !(Number.isInteger(p.flowAt) && p.flowAt >= 0)) fail(`move ${mid}.parkour.flowAt must be a non-negative integer`);
      if (p.flowAt !== undefined && isNum(m.startup) && isNum(m.active) && isNum(m.recovery) && p.flowAt > m.startup + m.active + m.recovery) {
        fail(`move ${mid}.parkour.flowAt is past the end of the move`);
      }
      if (p.vault && (!isNum(p.vault.reachX) || !isNum(p.vault.drop))) fail(`move ${mid}.parkour.vault needs reachX and drop`);
      if (p.bounce) {
        if (!isNum(p.bounce.vy)) fail(`move ${mid}.parkour.bounce needs a vy`);
        if (p.bounce.vx !== undefined && !isNum(p.bounce.vx)) fail(`move ${mid}.parkour.bounce.vx must be a number`);
      }
      if (p.crossWhiff && (!isNum(p.crossWhiff.vx) || !isNum(p.crossWhiff.vy))) fail(`move ${mid}.parkour.crossWhiff needs vx and vy`);
    }
    if (isNum(pk.tapMax)) notes.push(`parkour: tap <= ${pk.tapMax}f, hold > ${pk.holdMin}f, ${pk.airBudget} air actions per air time, ${pk.comboLimit} per combo, +${pk.comboScaleStep} scaling each, ${pk.landingCooldown}f landing cooldown, wall range ${pk.wallRange}px`);
    notes.push(`parkour moves: ${parkourMoves.map(([mid]) => mid).join(', ')}`);
  }
}

if (pack.flow !== undefined) {
  const fl = pack.flow;
  if (!isObj(fl)) fail('flow must be an object');
  else {
    if (fl.window !== undefined && (!isNum(fl.window) || fl.window < 1)) fail('flow.window must be a positive frame count');
    if (fl.bonusFrames !== undefined && (!isNum(fl.bonusFrames) || fl.bonusFrames < 0)) fail('flow.bonusFrames must be >= 0');
    const follow = fl.follow;
    let links = 0;
    if (follow !== undefined && !isObj(follow)) fail('flow.follow must be an object');
    else {
      for (const [src, list] of Object.entries(follow || {})) {
        if (src !== 'PK_CLING' && src !== 'jS' && !hasMove(src)) fail(`flow.follow.${src}: source is not a move in this pack`);
        if (!Array.isArray(list)) {
          fail(`flow.follow.${src} must be a list`);
          continue;
        }
        for (const to of list) {
          if (!hasMove(to) && to !== 'PK_CLING') fail(`flow.follow.${src}: unknown move "${to}"`);
          links++;
        }
      }
      const variants = fl.variants || {};
      if (!isObj(variants)) fail('flow.variants must be an object');
      else {
        for (const [base, def] of Object.entries(variants)) {
          if (!hasMove(base)) fail(`flow.variants.${base}: base move does not exist`);
          if (!isObj(def) || !def.id || !hasMove(def.id)) fail(`flow.variants.${base}: variant "${isObj(def) ? def.id : def}" is not a move`);
          if (isObj(def) && def.from) {
            if (!hasMove(def.from)) fail(`flow.variants.${base}: source "${def.from}" is not a move`);
            const sourceList = (follow && follow[def.from]) || [];
            if (!sourceList.includes(base)) fail(`flow.variants.${base}: ${def.from} does not list ${base} in flow.follow`);
          }
        }
      }
      for (const [mid, m] of Object.entries(rawMoves)) {
        if (m && m.parkour && typeof m.parkour === 'object' && !(follow && follow[mid])) {
          notes.push(`flow.follow.${mid} is not set: ${mid} opens no flow window`);
        }
      }
      if (isNum(fl.window)) {
        notes.push(`flow: ${Object.keys(follow || {}).length} sources, ${links} follow moves, window ${fl.window}f${fl.bonusFrames ? ` (+${fl.bonusFrames}f state bonus)` : ''}, ${Object.keys(fl.variants || {}).length} variants`);
      }
    }
  }
}

if (pack.states !== undefined) {
  if (!Array.isArray(pack.states)) fail('states must be a list');
  else {
    const WHEN = ['hitstunEnd', 'blockstunEnd', 'wakeup'];
    const seen = new Set();
    for (const [i, st] of pack.states.entries()) {
      const where = `states[${i}]`;
      if (!isObj(st)) {
        fail(`${where} must be an object`);
        continue;
      }
      if (!st.id) fail(`${where} needs an id`);
      else if (seen.has(st.id)) fail(`${where}: duplicate state id "${st.id}"`);
      else seen.add(st.id);
      if (!st.name) fail(`${where} needs a name`);
      if (st.duration === undefined) notes.push(`${where}.duration is not set`);
      if (st.oncePerRound !== undefined && typeof st.oncePerRound !== 'boolean') fail(`${where}.oncePerRound must be true or false`);
      const tr = st.trigger;
      if (!isObj(tr)) fail(`${where}.trigger is required`);
      else {
        if (!isNum(tr.healthPct) || tr.healthPct <= 0 || tr.healthPct > 1) fail(`${where}.trigger.healthPct must be in (0, 1]`);
        if (tr.when !== undefined) {
          if (!Array.isArray(tr.when) || !tr.when.length) fail(`${where}.trigger.when must be a non-empty list`);
          else for (const w of tr.when) if (!WHEN.includes(w)) fail(`${where}.trigger.when: unknown trigger "${w}"`);
        }
        if (tr.freeze !== undefined && (!Number.isInteger(tr.freeze) || tr.freeze < 0 || tr.freeze > 60)) {
          fail(`${where}.trigger.freeze must be an integer from 0 to 60`);
        }
      }
      const act = st.activation;
      if (act !== undefined && !isObj(act)) fail(`${where}.activation must be an object`);
      else if (act) {
        if (act.meter !== undefined && (!isNum(act.meter) || act.meter < 0)) fail(`${where}.activation.meter must be >= 0`);
        if (act.color !== undefined && !hex(act.color)) fail(`${where}.activation.color must be #rrggbb`);
        if (act.bannerColor !== undefined && !hex(act.bannerColor)) fail(`${where}.activation.bannerColor must be #rrggbb`);
        if (act.voice !== undefined && pack.voice && pack.voice[act.voice] === undefined) {
          notes.push(`${where}.activation.voice "${act.voice}" is not in the voice map`);
        }
        if (act.bannerFrames !== undefined && (!Number.isInteger(act.bannerFrames) || act.bannerFrames < 1)) {
          fail(`${where}.activation.bannerFrames must be a positive integer`);
        }
      }
      const mods = st.mods;
      if (mods !== undefined && !isObj(mods)) fail(`${where}.mods must be an object`);
      else if (mods) {
        for (const k of ['damageMul', 'meterGainMul', 'parkourCooldownMul', 'flowBonus']) {
          if (mods[k] !== undefined && (!isNum(mods[k]) || mods[k] < 0)) fail(`${where}.mods.${k} must be a non-negative number`);
        }
        for (const listKey of ['statusCap', 'statusTickMul']) {
          const m = mods[listKey];
          if (m === undefined) continue;
          if (!isObj(m)) {
            fail(`${where}.mods.${listKey} must be an object`);
            continue;
          }
          for (const [sid, v] of Object.entries(m)) {
            if (statusIds.size && !statusIds.has(sid)) fail(`${where}.mods.${listKey}.${sid}: not a status id in this pack`);
            if (!isNum(v) || v < 0) fail(`${where}.mods.${listKey}.${sid} must be a non-negative number`);
            if (listKey === 'statusCap' && isNum(v) && !Number.isInteger(v)) fail(`${where}.mods.statusCap.${sid} must be an integer`);
          }
        }
      }
      const rep = st.replaceMoves;
      if (rep !== undefined) {
        if (!isObj(rep)) fail(`${where}.replaceMoves must be an object`);
        else for (const [slotId, target] of Object.entries(rep)) {
          if (!hasMove(slotId)) fail(`${where}.replaceMoves.${slotId}: base move does not exist`);
          if (!hasMove(target)) fail(`${where}.replaceMoves.${slotId}: target "${target}" is not a move`);
          else {
            const base = rawMoves[slotId] || {};
            const next = rawMoves[target] || {};
            if (base.cinematicVariant && next.cinematicVariant && base.cinematicVariant === next.cinematicVariant) {
              notes.push(`${where}.replaceMoves.${slotId}: ${target} shares cinematicVariant "${next.cinematicVariant}" with ${slotId}`);
            }
            if (base.cinematicVariant && next.cinematicOnHit && !next.cinematicVariant) {
              notes.push(`${where}.replaceMoves.${slotId}: ${target} has no cinematicVariant of its own`);
            }
          }
        }
      }
      if (isObj(tr)) {
        notes.push(`state ${st.id}: "${st.name || ''}" at ${Math.round(tr.healthPct * 100)}% health on ${(tr.when || ['any']).join('/')}, ${tr.freeze || 0}f freeze${st.oncePerRound ? ', once per round' : ''}`);
      }
    }
  }
}

if (pack.statuses !== undefined) {
  if (!Array.isArray(pack.statuses)) fail('statuses must be a list');
  else {
    const seen = new Set();
    for (const [i, st] of pack.statuses.entries()) {
      const where = `statuses[${i}]`;
      if (!isObj(st)) {
        fail(`${where} must be an object`);
        continue;
      }
      if (!st.id) fail(`${where} needs an id`);
      else if (seen.has(st.id)) fail(`${where}: duplicate status id "${st.id}"`);
      else seen.add(st.id);
      if (st.color !== undefined && !hex(st.color)) fail(`${where}.color must be #rrggbb`);
      if (st.kind !== undefined && !['dot', 'debuff', 'control'].includes(st.kind)) {
        notes.push(`${where}.kind "${st.kind}" is not dot, debuff or control`);
      }
      if (st.kind === 'dot') {
        for (const k of ['max', 'duration', 'every', 'dmg']) {
          if (!isNum(st[k]) || st[k] < 1) fail(`${where}.${k} must be a positive number for a dot status`);
        }
        if (st.max !== undefined && !Number.isInteger(st.max)) fail(`${where}.max must be an integer`);
        if (st.minHealth !== undefined && (!isNum(st.minHealth) || st.minHealth < 0)) fail(`${where}.minHealth must be >= 0`);
      }
      if (!st.id) continue;
      if (st.kind === 'dot' && isNum(st.max)) notes.push(`status ${st.id}: ${st.dmg} dmg every ${st.every}f, up to ${st.max} stacks, ${st.duration}f shared timer, stops at ${st.minHealth === undefined ? 0 : st.minHealth} HP`);
      else notes.push(`status ${st.id}${st.kind ? ` (${st.kind})` : ''}`);
    }
  }
}

if (pack.vfxProfile !== undefined) {
  const v = pack.vfxProfile;
  if (v && v.fire !== undefined) {
    const fire = v.fire;
    if (!isObj(fire)) fail('vfxProfile.fire must be an object');
    else {
      const PAL = ['core', 'gold', 'orange', 'crimson', 'ash', 'glow'];
      const checkPal = (p, where, required) => {
        if (p === undefined && !required) return;
        if (!isObj(p)) {
          fail(`${where} must be an object of #rrggbb colours`);
          return;
        }
        for (const k of PAL) {
          if (p[k] === undefined) {
            if (required) fail(`${where}.${k} must be #rrggbb`);
            else notes.push(`${where}.${k} is not set (base palette is used)`);
          } else if (!hex(p[k])) fail(`${where}.${k} must be #rrggbb`);
        }
      };
      checkPal(fire.palette, 'vfxProfile.fire.palette', true);
      checkPal(fire.phoenix, 'vfxProfile.fire.phoenix', false);
      for (const k of ['landFlame', 'wings']) {
        if (fire[k] === undefined) continue;
        if (k === 'landFlame') {
          if (!Array.isArray(fire.landFlame)) fail('vfxProfile.fire.landFlame must be a list of move ids');
          else for (const mid of fire.landFlame) if (!hasMove(mid)) fail(`vfxProfile.fire.landFlame: "${mid}" is not a move in this pack`);
        } else {
          if (!isObj(fire.wings)) fail('vfxProfile.fire.wings must be an object');
          else {
            for (const wk of ['segments', 'len', 'idle', 'flare']) {
              if (fire.wings[wk] !== undefined && (!isNum(fire.wings[wk]) || fire.wings[wk] < 0)) fail(`vfxProfile.fire.wings.${wk} must be >= 0`);
            }
            for (const lk of ['flareMoves', 'foldMoves']) {
              if (fire.wings[lk] === undefined) continue;
              if (!Array.isArray(fire.wings[lk])) fail(`vfxProfile.fire.wings.${lk} must be a list of move ids`);
              else for (const mid of fire.wings[lk]) if (!hasMove(mid)) fail(`vfxProfile.fire.wings.${lk}: "${mid}" is not a move in this pack`);
            }
          }
        }
      }
      const fxKnown = fireFxNames();
      const checkFx = (fx, where) => {
        if (typeof fx !== 'string' || !fx) fail(`${where}: missing fire effect name`);
        else if (fxKnown.size && !fxKnown.has(fx)) fail(`${where}: unknown fire effect "${fx}"`);
      };
      let trailCount = 0;
      if (fire.trails !== undefined) {
        if (!isObj(fire.trails)) fail('vfxProfile.fire.trails must be an object');
        else for (const [mid, def] of Object.entries(fire.trails)) {
          if (!hasMove(mid)) fail(`vfxProfile.fire.trails.${mid}: not a move in this pack`);
          const list = Array.isArray(def) ? def : [def];
          for (const t of list) {
            if (!isObj(t)) {
              fail(`vfxProfile.fire.trails.${mid} must be an object or a list of them`);
              continue;
            }
            trailCount++;
            checkFx(t.fx, `vfxProfile.fire.trails.${mid}`);
            if (t.every !== undefined && (!isNum(t.every) || t.every < 1)) fail(`vfxProfile.fire.trails.${mid}.every must be >= 1`);
            if (t.from !== undefined && (!isNum(t.from) || t.from < 0)) fail(`vfxProfile.fire.trails.${mid}.from must be >= 0`);
            if (t.to !== undefined && (!isNum(t.to) || t.to < 0)) fail(`vfxProfile.fire.trails.${mid}.to must be >= 0`);
            if (isNum(t.from) && isNum(t.to) && t.to < t.from) fail(`vfxProfile.fire.trails.${mid}: to is before from`);
          }
        }
      }
      let eventCount = 0;
      if (fire.moveEvents !== undefined) {
        if (!isObj(fire.moveEvents)) fail('vfxProfile.fire.moveEvents must be an object');
        else for (const [mid, list] of Object.entries(fire.moveEvents)) {
          if (!hasMove(mid)) fail(`vfxProfile.fire.moveEvents.${mid}: not a move in this pack`);
          if (!Array.isArray(list)) {
            fail(`vfxProfile.fire.moveEvents.${mid} must be a list`);
            continue;
          }
          for (const ev of list) {
            if (!isObj(ev)) {
              fail(`vfxProfile.fire.moveEvents.${mid} has a bad event`);
              continue;
            }
            eventCount++;
            if (!isNum(ev.frame) || ev.frame < 0) fail(`vfxProfile.fire.moveEvents.${mid}: frame must be >= 0`);
            checkFx(ev.fx, `vfxProfile.fire.moveEvents.${mid}[${ev.frame}]`);
          }
        }
      }
      if (fire.phoenixState !== undefined) {
        const stateList = Array.isArray(pack.states) ? pack.states : [];
        if (!stateList.some((s) => s && s.id === fire.phoenixState)) {
          fail(`vfxProfile.fire.phoenixState "${fire.phoenixState}" is not a state id in this pack`);
        }
      }
      notes.push(`fire VFX: palette ${isObj(fire.palette) ? 'set' : 'missing'}, ${trailCount} trails on ${Object.keys(fire.trails || {}).length} moves, ${eventCount} move events on ${Object.keys(fire.moveEvents || {}).length} moves, ${fxKnown.size} effect names known${fire.phoenixState ? `, gold palette in state ${fire.phoenixState}` : ''}`);
    }
  }
}

if (pack.ai !== undefined) {
  const ai = pack.ai;
  if (!isObj(ai)) fail('ai must be an object');
  else {
    const KNOWN_AI = ['parkour', 'shoto', 'rushdown', 'zoner', 'grappler', 'stance', 'gunner', 'balanced', 'standard', 'setplay'];
    if (!ai.archetype) fail('ai.archetype is required');
    else if (!KNOWN_AI.includes(ai.archetype)) notes.push(`ai.archetype "${ai.archetype}" is not a known archetype (${KNOWN_AI.join(', ')})`);
    if (ai.reaction !== undefined) {
      if (!Array.isArray(ai.reaction) || ai.reaction.length !== 2 || !isNum(ai.reaction[0]) || !isNum(ai.reaction[1])) {
        fail('ai.reaction must be [min, max] frames');
      } else {
        if (ai.reaction[0] < 0 || ai.reaction[0] > 60 || ai.reaction[1] > 120) fail('ai.reaction must be within 0..60 / 0..120 frames');
        else if (ai.reaction[0] > ai.reaction[1]) fail('ai.reaction min is above max');
      }
    }
    if (ai.library !== undefined) {
      if (!Array.isArray(ai.library) || !ai.library.length) fail('ai.library must be a non-empty list of moves');
      else for (const mid of ai.library) if (!hasMove(mid)) fail(`ai.library: unknown move "${mid}"`);
    }
    if (ai.variety !== undefined && (!isNum(ai.variety) || ai.variety < 0 || ai.variety > 1)) fail('ai.variety must be between 0 and 1');
    if (ai.detonateAt !== undefined && (!Number.isInteger(ai.detonateAt) || ai.detonateAt < 1)) fail('ai.detonateAt must be a positive integer');
    if (isNum(ai.reaction) && Array.isArray(ai.reaction)) {
      notes.push(`ai: ${ai.archetype} archetype, reaction ${ai.reaction.join('-')}f, ${(ai.library || []).length} library moves${ai.detonateAt ? `, detonate at ${ai.detonateAt} stacks` : ''}`);
    }
  }
}

if (pack.tutorial !== undefined) {
  const t = pack.tutorial;
  if (!isObj(t)) fail('tutorial must be an object');
  else {
    if (t.lessons !== undefined && !Array.isArray(t.lessons)) fail('tutorial.lessons must be a list');
    else {
      for (const [i, l] of (t.lessons || []).entries()) {
        const where = `tutorial.lessons[${i}]`;
        if (!isObj(l)) {
          fail(`${where} must be an object`);
          continue;
        }
        for (const k of ['title', 'say', 'prompt']) {
          if (typeof l[k] !== 'string' || !l[k].trim()) fail(`${where}.${k} must be a non-empty string`);
        }
        if (!Array.isArray(l.goals)) {
          fail(`${where}.goals must be a list`);
          continue;
        }
        for (const g of l.goals) {
          const entry = Array.isArray(g) ? g : [g];
          const op = String(entry[0] || '');
          if (op.startsWith('use:')) {
            const mid = op.slice(4);
            if (!hasMove(mid)) notes.push(`${where}: goal "${op}" names a move that is not in the pack`);
          } else if (!op) notes.push(`${where}: empty goal`);
        }
      }
      notes.push(`tutorial: ${(t.lessons || []).length} lessons${t.outro ? ', with an outro' : ''}`);
    }
  }
}

// Cinematic datasets: every id a pack names must be registered.
{
  const named = [];
  if (pack.cinematicVariant) named.push(['cinematicVariant', pack.cinematicVariant]);
  for (const [mid, m] of Object.entries(rawMoves)) {
    if (m && m.cinematicVariant) named.push([`moves.${mid}.cinematicVariant`, m.cinematicVariant]);
  }
  for (const [where, dsId] of named) {
    const shot = getShot(dsId);
    if (!shot) fail(`${where}: cinematic dataset "${dsId}" is not registered`);
    else notes.push(`cinematic: ${where} -> ${dsId} (${shot.frames}f, ${shot.damage} dmg)`);
  }
}

// ------------------------------------------------------------------ sounds

const sound = pack.sound || {};
const missingCue = [];
for (const el of elements || []) {
  if (!el.cue) continue;
  if (!sound[el.cue]) missingCue.push(`${el.id} cast cue "${el.cue}" not in sound map`);
}
for (const [cue, file] of Object.entries(sound)) {
  const p = path.join(root, 'sounds', file);
  if (!fs.existsSync(p)) fail(`sound "${cue}" points at missing sounds/${file}`);
}
for (const msg of missingCue) fail(msg);
if (Object.keys(sound).length) notes.push(`${Object.keys(sound).length} sound cues mapped`);
if (pack.hitSoundMix !== undefined && !['both', 'pack', 'regular'].includes(pack.hitSoundMix)) {
  fail(`hitSoundMix "${pack.hitSoundMix}" must be both, pack or regular`);
}
if (pack.soundGain !== undefined && !(typeof pack.soundGain === 'number' && pack.soundGain > 0 && pack.soundGain <= 4)) {
  fail(`soundGain "${pack.soundGain}" must be a number above 0 and at most 4`);
}

// ------------------------------------------------------------------ advantage

function hitStun(m) {
  const h = m.hits && m.hits[0];
  return Math.max(TUNE.minStun, Math.round((h ? h.hitstun : 0) + TUNE.hitstunBonus));
}
function advHit(m) {
  return hitStun(m) - (m.total - m.startup);
}
function advBlock(m) {
  const h = m.hits && m.hits[0];
  return Math.round(h ? h.blockstun : 0) - (m.total - m.startup);
}
const cancelText = (m) => {
  const list = [];
  if (m.gatling && m.gatling.length) list.push('gatling ' + m.gatling.join('/'));
  if (m.specialCancel) list.push('special');
  if (m.superCancel) list.push('super');
  if (m.jumpCancel) list.push('jump');
  return list.join(', ') || 'none';
};

const rows = [];
for (const slot of MOVE_ORDER) {
  const m = moves[slot];
  if (!m) continue;
  rows.push({
    slot,
    name: m.name,
    frames: `${m.startup}/${m.active}/${m.recovery}`,
    total: m.total,
    dmg: m.dmg,
    hit: advHit(m),
    block: advBlock(m),
    cancels: cancelText(m),
  });
}

// ------------------------------------------------------------------ combos

// Routes the engine's own gatling and special-cancel flags allow. Each link
// must also land inside the stun the previous hit leaves.
const combos = [
  ['2L', '5L', '5M', '236S'],
  ['2M', '5H', '412S'],
];
if (optionalSlots.size) {
  // A parkour pack replaces the missing route with its own D-button sample.
  for (let i = combos.length - 1; i >= 0; i--) {
    if (combos[i].some((mid) => optionalSlots.has(mid) && !moves[mid])) {
      notes.push(`sample combo ${combos[i].join(' > ')} skipped: ${combos[i].filter((mid) => optionalSlots.has(mid) && !moves[mid]).join('/')} is optional for this pack`);
      combos.splice(i, 1);
    }
  }
}
const comboReport = [];
for (const route of combos) {
  let ok = true;
  const why = [];
  for (let i = 0; i < route.length - 1; i++) {
    const from = moves[route[i]];
    const to = moves[route[i + 1]];
    if (!from || !to) {
      ok = false;
      why.push(`${route[i]} > ${route[i + 1]} missing`);
      continue;
    }
    const special = /S$/.test(route[i + 1]);
    const legal = special ? from.specialCancel : canGatling(route[i], route[i + 1], moves, TUNE);
    if (!legal) {
      ok = false;
      why.push(`${route[i]} > ${route[i + 1]} is not a legal cancel`);
    }
    const contact = 1 + to.startup;
    if (special && to.dmg === 0 && to.projectile) {
      // The shot spawns on startup and travels; it is not a stun-timed link.
      why.push(`${route[i]} > ${route[i + 1]} is a zoning cancel (shot, not a link)`);
      continue;
    }
    if (contact > hitStun(from)) {
      ok = false;
      why.push(`${route[i]} > ${route[i + 1]} lands on frame ${contact}, stun ends at ${hitStun(from)}`);
    }
  }
  if (!ok) fail(`combo ${route.join(' > ')} is not legal`);
  comboReport.push({ route: route.join(' > '), ok, why });
}

// ------------------------------------------------------------------ report

const pad = (s, n) => String(s).padEnd(n);
console.log(`\n${pack.name} — ${pack.tag}  (pack: characters/touhou/${id}/character.json)\n`);
console.log(pad('SLOT', 7) + pad('MOVE', 18) + pad('S/A/R', 11) + pad('DMG', 5) + pad('HIT', 5) + pad('BLK', 5) + 'CANCELS');
console.log('-'.repeat(92));
for (const r of rows) {
  const hit = (r.hit > 0 ? '+' : '') + r.hit;
  const block = (r.block > 0 ? '+' : '') + r.block;
  console.log(pad(r.slot, 7) + pad(r.name, 18) + pad(r.frames, 11) + pad(r.dmg, 5) + pad(hit, 5) + pad(block, 5) + r.cancels);
}
console.log('\nS/A/R = startup/active/recovery. HIT and BLK are first-hit advantage.');
console.log('Advantage = stun - (total - startup); the contact frame is startup.');
console.log(`TUNE: hitstunBonus ${TUNE.hitstunBonus}, hitstunDecay ${TUNE.hitstunDecay}, minStun ${TUNE.minStun}`);

console.log('\nCOMBOS');
for (const c of comboReport) console.log(`  ${c.ok ? 'OK  ' : 'FAIL'} ${c.route}${c.why.length ? ' — ' + c.why.join('; ') : ''}`);

console.log('\nNOTES');
for (const n of notes) console.log('  - ' + n);

if (problems.length) {
  console.log('\nPROBLEMS');
  for (const p of problems) console.log('  x ' + p);
  console.log(`\nFAIL: ${problems.length} problem(s).`);
  process.exit(1);
}
console.log('\nPASS: pack loads, slots complete, combos legal, sounds present.');
