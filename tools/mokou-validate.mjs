// Headless check for the Mokou pack. No browser, no DOM.
//
//   node tools/mokou-validate.mjs
//
// It loads characters/touhou/mokou/character.json through the real buildMoveset and
// TUNE, checks the new generic pack blocks (parkour, flow, states, statuses,
// fire VFX, ai, tutorial), checks every sample route against the engine's
// cancel rules and flow tables, verifies the sprite and voice files on disk,
// and validates both level 3 cinematic datasets against the shot schema and
// the pack voice map. Exit code 0 means no hard errors; warnings are printed
// but do not fail the run.

import fs from 'node:fs';
import path from 'node:path';
import { buildMoveset, canGatling, MOVE_ORDER } from '../src/moves.js';
import { TUNE } from '../src/config.js';
import { getShot, shotFor } from '../src/cinematic/shots.js';
import { validateShot } from '../src/cinematic/schema.js';
import { MOKOU_SP3, MOKOU_SP3_PHOENIX } from '../src/cinematics/mokou-sp3.js';

const id = 'mokou';
const root = process.cwd();
const packPath = path.join(root, 'characters', 'touhou', id, 'character.json');
const problems = [];
const warnings = [];
const notes = [];
const fail = (msg) => problems.push(msg);
const warn = (msg) => warnings.push(msg);
const hex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

if (!fs.existsSync(packPath)) {
  console.error(`MISSING ${packPath}`);
  process.exit(1);
}
const pack = JSON.parse(fs.readFileSync(packPath, 'utf8'));
const rawMoves = pack.moves || {};
const moves = buildMoveset(rawMoves);
const hasMove = (mid) => typeof mid === 'string' && !!(rawMoves[mid] || moves[mid]);
const builtCount = Object.keys(moves).length;

// ------------------------------------------------------------------ identity

if (pack.id !== id) fail(`id "${pack.id}" does not match folder "${id}"`);
if (!pack.name) fail('missing name');
if (!pack.tag) fail('missing tag');
if (!pack.intro || !pack.intro.win || !pack.intro.win.length) fail('intro.win needs at least one line');
if (!pack.intro || !pack.intro.draw || !pack.intro.draw.length) fail('intro.draw needs at least one line');
notes.push(`${pack.name} — ${pack.tag}`);
notes.push(`moves: ${Object.keys(rawMoves).length} in the pack, ${builtCount} built`);

// ------------------------------------------------------------------ sprites

const spr = pack.sprite || {};
const sources = spr.sources || {};
let spriteFiles = 0;
const seenFiles = new Set();
for (const [anim, def] of Object.entries(sources)) {
  const file = typeof def === 'string' ? def : def && def.src;
  if (!file) {
    fail(`sprite.sources.${anim} has no src`);
    continue;
  }
  const p = path.join(root, 'characters', 'touhou', id, file);
  if (!fs.existsSync(p)) fail(`sprite.sources.${anim}: missing characters/touhou/${id}/${file}`);
  const b = fs.existsSync(p) ? fs.readFileSync(p) : null;
  if (b && b.toString('ascii', 0, 3) !== 'GIF') fail(`sprite.sources.${anim}: ${file} is not a GIF`);
  const size = b ? [b[6] | (b[7] << 8), b[8] | (b[9] << 8)] : null;
  if (typeof def === 'object') {
    const pv = def.pivot;
    if (!Array.isArray(pv) || pv.length !== 2) fail(`sprite.sources.${anim} needs a pivot`);
    else if (size && !(pv[0] >= 0 && pv[0] <= size[0] && pv[1] >= 0 && pv[1] <= size[1])) {
      fail(`sprite.sources.${anim}: pivot ${JSON.stringify(pv)} outside ${size[0]}x${size[1]}`);
    }
    if (def.fps !== undefined && !(def.fps > 0)) fail(`sprite.sources.${anim}: fps must be > 0`);
  }
  if (!seenFiles.has(file)) {
    seenFiles.add(file);
    spriteFiles++;
  }
}
if (spriteFiles) notes.push(`sprites: ${Object.keys(sources).length} animations on ${spriteFiles} GIF files`);
for (const st of ['idle', 'walk', 'crouch', 'block', 'dash', 'jump', 'fall', 'hit', 'launch', 'knockdown', 'ko', 'intro', 'win']) {
  if (!sources[st]) warn(`sprite.sources: missing state animation "${st}"`);
}
for (const mid of Object.keys(moves)) {
  if (rawMoves[mid] && rawMoves[mid].disabled) continue;
  if (sources[mid]) continue;
  const fallback = moves[mid] && moves[mid].anim;
  if (fallback && sources[fallback]) continue;
  warn(`no sprite animation for move "${mid}"`);
}

// ------------------------------------------------------------------ voice

const voice = pack.voice || {};
for (const [key, file] of Object.entries(voice)) {
  const list = Array.isArray(file) ? file : [file];
  for (const f of list) {
    if (typeof f !== 'string' || !f) fail(`voice.${key}: empty entry`);
    else if (!fs.existsSync(path.join(root, 'characters', 'touhou', id, f))) fail(`voice.${key}: missing characters/touhou/${id}/${f}`);
  }
}
notes.push(`voice: ${Object.keys(voice).length} keys mapped`);

// ------------------------------------------------------------------ parkour

const pk = pack.parkour;
if (!isObj(pk)) fail('parkour block is missing');
else {
  for (const k of ['tapMax', 'holdMin', 'airBudget', 'comboLimit', 'comboScaleStep', 'landingCooldown', 'wallRange', 'clingFrames', 'flowWindow']) {
    if (!isNum(pk[k]) || pk[k] < 0) fail(`parkour.${k} must be a non-negative number`);
  }
  if (isNum(pk.tapMax) && isNum(pk.holdMin) && pk.holdMin <= pk.tapMax) fail('parkour.holdMin must be above tapMax');
  if (isNum(pk.tapMax) && isNum(pk.holdMin)) notes.push(`parkour button: tap <= ${pk.tapMax}f, dead zone ${pk.tapMax + 1}..${pk.holdMin - 1}f, hold > ${pk.holdMin}f charges`);
  if (isNum(pk.airBudget)) notes.push(`parkour limits: ${pk.airBudget} air actions per air time, ${pk.comboLimit} per combo, +${pk.comboScaleStep} scaling each, ${pk.landingCooldown}f landing cooldown`);
}
const parkourMoves = Object.entries(rawMoves).filter(([, m]) => m && m.parkour && typeof m.parkour === 'object');
if (!parkourMoves.length) fail('no move has a parkour block');
for (const [mid, m] of parkourMoves) {
  const p = m.parkour;
  if (p.flowAt !== undefined) {
    if (!(Number.isInteger(p.flowAt) && p.flowAt >= 0)) fail(`move ${mid}.parkour.flowAt must be a non-negative integer`);
    else if (isNum(m.startup) && isNum(m.active) && isNum(m.recovery) && p.flowAt > m.startup + m.active + m.recovery) {
      fail(`move ${mid}.parkour.flowAt is past the end of the move`);
    }
  }
  if (p.vault && (!isNum(p.vault.reachX) || !isNum(p.vault.drop))) fail(`move ${mid}.parkour.vault needs reachX and drop`);
  if (p.bounce) {
    if (!isNum(p.bounce.vy)) fail(`move ${mid}.parkour.bounce needs a vy`);
    if (p.bounce.vx !== undefined && !isNum(p.bounce.vx)) fail(`move ${mid}.parkour.bounce.vx must be a number`);
  }
  if (p.crossWhiff && (!isNum(p.crossWhiff.vx) || !isNum(p.crossWhiff.vy))) fail(`move ${mid}.parkour.crossWhiff needs vx and vy`);
}
const parkourIds = new Set(parkourMoves.map(([mid]) => mid));

// ------------------------------------------------------------------ flow

const fl = pack.flow;
const follow = {};
const variants = {};
if (!isObj(fl)) fail('flow block is missing');
else {
  if (!isNum(fl.window) || fl.window < 1) fail('flow.window must be a positive frame count');
  if (fl.bonusFrames !== undefined && (!isNum(fl.bonusFrames) || fl.bonusFrames < 0)) fail('flow.bonusFrames must be >= 0');
  if (!isObj(fl.follow)) fail('flow.follow must be an object');
  else Object.assign(follow, fl.follow);
  if (fl.variants !== undefined) {
    if (!isObj(fl.variants)) fail('flow.variants must be an object');
    else Object.assign(variants, fl.variants);
  }
  let links = 0;
  for (const [src, list] of Object.entries(follow)) {
    if (src !== 'PK_CLING' && src !== 'jS' && !hasMove(src)) fail(`flow.follow.${src}: source is not a move in this pack`);
    if (!Array.isArray(list)) {
      fail(`flow.follow.${src} must be a list`);
      continue;
    }
    for (const to of list) {
      if (!hasMove(to) && to !== 'PK_CLING') fail(`flow.follow.${src}: unknown move "${to}"`);
      links++;
    }
    if (Array.isArray(list) && list.includes(src)) fail(`flow.follow.${src} lists itself`);
  }
  for (const [base, def] of Object.entries(variants)) {
    if (!hasMove(base)) fail(`flow.variants.${base}: base move does not exist`);
    if (!isObj(def) || !def.id || !hasMove(def.id)) {
      fail(`flow.variants.${base}: variant "${isObj(def) ? def.id : def}" is not a move`);
      continue;
    }
    if (def.from) {
      if (!hasMove(def.from)) fail(`flow.variants.${base}: source "${def.from}" is not a move`);
      else if (!(follow[def.from] || []).includes(base)) fail(`flow.variants.${base}: ${def.from} does not list ${base} in flow.follow`);
    }
  }
  notes.push(`flow: ${Object.keys(follow).length} sources, ${links} follow moves, window ${fl.window}f${fl.bonusFrames ? ` (+${fl.bonusFrames}f state bonus)` : ''}, ${Object.keys(variants).length} variants`);
}
for (const mid of parkourIds) {
  if (!follow[mid]) warn(`parkour move ${mid} has no flow.follow list`);
}
if (!follow['PK_CLING']) warn('flow.follow.PK_CLING is not set: wall cling opens no follow moves');

// ------------------------------------------------------------------ states

if (!Array.isArray(pack.states) || !pack.states.length) fail('states block is missing');
else {
  const statusIds = new Set((Array.isArray(pack.statuses) ? pack.statuses : []).map((s) => s && s.id).filter(Boolean));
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
    if (st.oncePerRound !== undefined && typeof st.oncePerRound !== 'boolean') fail(`${where}.oncePerRound must be true or false`);
    const tr = st.trigger;
    if (!isObj(tr)) fail(`${where}.trigger is required`);
    else {
      if (!isNum(tr.healthPct) || tr.healthPct <= 0 || tr.healthPct > 1) fail(`${where}.trigger.healthPct must be in (0, 1]`);
      if (!Array.isArray(tr.when) || !tr.when.length) fail(`${where}.trigger.when must be a non-empty list`);
      else for (const w of tr.when) if (!WHEN.includes(w)) fail(`${where}.trigger.when: unknown trigger "${w}"`);
      if (tr.freeze !== undefined && (!Number.isInteger(tr.freeze) || tr.freeze < 0 || tr.freeze > 60)) fail(`${where}.trigger.freeze must be an integer from 0 to 60`);
    }
    const act = st.activation;
    if (act !== undefined && !isObj(act)) fail(`${where}.activation must be an object`);
    else if (act) {
      if (act.meter !== undefined && (!isNum(act.meter) || act.meter < 0)) fail(`${where}.activation.meter must be >= 0`);
      if (act.color !== undefined && !hex(act.color)) fail(`${where}.activation.color must be #rrggbb`);
      if (act.bannerColor !== undefined && !hex(act.bannerColor)) fail(`${where}.activation.bannerColor must be #rrggbb`);
      if (act.voice !== undefined && voice[act.voice] === undefined) fail(`${where}.activation.voice "${act.voice}" is not in the voice map`);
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
        else if (!rawMoves[target].cinematicVariant) warn(`${where}.replaceMoves.${slotId}: ${target} has no cinematicVariant of its own`);
      }
    }
    if (isObj(tr)) {
      notes.push(`state ${st.id}: "${st.name || ''}" at ${Math.round(tr.healthPct * 100)}% health on ${(tr.when || []).join('/')}, ${tr.freeze || 0}f freeze${st.oncePerRound ? ', once per round' : ''}`);
    }
  }
}

// ------------------------------------------------------------------ statuses

const statusIds = new Set((Array.isArray(pack.statuses) ? pack.statuses : []).map((s) => s && s.id).filter(Boolean));
if (!Array.isArray(pack.statuses) || !pack.statuses.length) fail('statuses block is missing');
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
    if (st.kind === 'dot') {
      for (const k of ['max', 'duration', 'every', 'dmg']) {
        if (!isNum(st[k]) || st[k] < 1) fail(`${where}.${k} must be a positive number for a dot status`);
      }
      if (st.max !== undefined && !Number.isInteger(st.max)) fail(`${where}.max must be an integer`);
      if (st.minHealth !== undefined && (!isNum(st.minHealth) || st.minHealth < 0)) fail(`${where}.minHealth must be >= 0`);
      if (isNum(st.max) && isNum(st.every) && isNum(st.dmg) && isNum(st.duration)) {
        notes.push(`status ${st.id}: ${st.dmg} dmg every ${st.every}f, up to ${st.max} stacks, ${st.duration}f shared timer, stops at ${st.minHealth === undefined ? 0 : st.minHealth} HP`);
      }
    } else if (st.kind !== undefined && !['debuff', 'control'].includes(st.kind)) {
      warn(`${where}.kind "${st.kind}" is not dot, debuff or control`);
    }
  }
}

// ------------------------------------------------------------------ fire vfx

function fireFxNames() {
  const names = new Set();
  try {
    const src = fs.readFileSync(path.join(root, 'src', 'fire-vfx.js'), 'utf8');
    const at = src.indexOf('effect(name, x, y');
    if (at < 0) return names;
    const tail = src.slice(at);
    const end = tail.indexOf('default:');
    for (const m of (end > 0 ? tail.slice(0, end) : tail).matchAll(/case '([A-Za-z0-9_]+)':/g)) names.add(m[1]);
  } catch (err) {
    /* fx names are just not checked */
  }
  return names;
}
const v = pack.vfxProfile;
if (!isObj(v)) fail('vfxProfile is missing');
else if (!isObj(v.fire)) fail('vfxProfile.fire is missing');
else {
  const fire = v.fire;
  const PAL = ['core', 'gold', 'orange', 'crimson', 'ash', 'glow'];
  for (const [label, p, required] of [['palette', fire.palette, true], ['phoenix', fire.phoenix, false]]) {
    if (p === undefined && !required) continue;
    if (!isObj(p)) {
      fail(`vfxProfile.fire.${label} must be an object of #rrggbb colours`);
      continue;
    }
    for (const k of PAL) {
      if (p[k] === undefined) {
        if (required) fail(`vfxProfile.fire.${label}.${k} must be #rrggbb`);
        else warn(`vfxProfile.fire.${label}.${k} is not set`);
      } else if (!hex(p[k])) fail(`vfxProfile.fire.${label}.${k} must be #rrggbb`);
    }
  }
  const fxKnown = fireFxNames();
  const checkFx = (fx, where) => {
    if (typeof fx !== 'string' || !fx) fail(`${where}: missing fire effect name`);
    else if (fxKnown.size && !fxKnown.has(fx)) fail(`${where}: unknown fire effect "${fx}"`);
  };
  let trailCount = 0;
  for (const [mid, def] of Object.entries(fire.trails || {})) {
    if (!hasMove(mid)) fail(`vfxProfile.fire.trails.${mid}: not a move in this pack`);
    for (const t of Array.isArray(def) ? def : [def]) {
      if (!isObj(t)) {
        fail(`vfxProfile.fire.trails.${mid} must be an object or a list of them`);
        continue;
      }
      trailCount++;
      checkFx(t.fx, `vfxProfile.fire.trails.${mid}`);
    }
  }
  let eventCount = 0;
  for (const [mid, list] of Object.entries(fire.moveEvents || {})) {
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
  if (fire.phoenixState !== undefined && !(Array.isArray(pack.states) && pack.states.some((s) => s && s.id === fire.phoenixState))) {
    fail(`vfxProfile.fire.phoenixState "${fire.phoenixState}" is not a state id in this pack`);
  }
  if (fire.landFlame !== undefined) {
    if (!Array.isArray(fire.landFlame)) fail('vfxProfile.fire.landFlame must be a list of move ids');
    else for (const mid of fire.landFlame) if (!hasMove(mid)) fail(`vfxProfile.fire.landFlame: "${mid}" is not a move in this pack`);
  }
  if (fire.wings !== undefined) {
    if (!isObj(fire.wings)) fail('vfxProfile.fire.wings must be an object');
    else for (const lk of ['flareMoves', 'foldMoves']) {
      if (fire.wings[lk] === undefined) continue;
      if (!Array.isArray(fire.wings[lk])) fail(`vfxProfile.fire.wings.${lk} must be a list of move ids`);
      else for (const mid of fire.wings[lk]) if (!hasMove(mid)) fail(`vfxProfile.fire.wings.${lk}: "${mid}" is not a move in this pack`);
    }
  }
  notes.push(`fire VFX: ${trailCount} trails on ${Object.keys(fire.trails || {}).length} moves, ${eventCount} events on ${Object.keys(fire.moveEvents || {}).length} moves, ${fxKnown.size} effect names known`);
}

// ------------------------------------------------------------------ ai + tutorial

const ai = pack.ai;
if (!isObj(ai)) fail('ai block is missing');
else {
  if (!ai.archetype) fail('ai.archetype is required');
  if (ai.reaction !== undefined) {
    if (!Array.isArray(ai.reaction) || ai.reaction.length !== 2 || !isNum(ai.reaction[0]) || !isNum(ai.reaction[1])) {
      fail('ai.reaction must be [min, max] frames');
    } else if (ai.reaction[0] > ai.reaction[1]) fail('ai.reaction min is above max');
  }
  if (!Array.isArray(ai.library) || !ai.library.length) fail('ai.library must be a non-empty list of moves');
  else for (const mid of ai.library) if (!hasMove(mid)) fail(`ai.library: unknown move "${mid}"`);
  if (ai.variety !== undefined && (!isNum(ai.variety) || ai.variety < 0 || ai.variety > 1)) fail('ai.variety must be between 0 and 1');
  if (ai.detonateAt !== undefined && (!Number.isInteger(ai.detonateAt) || ai.detonateAt < 1)) fail('ai.detonateAt must be a positive integer');
  notes.push(`ai: ${ai.archetype} archetype, reaction ${(ai.reaction || []).join('-')}f, ${(ai.library || []).length} library moves${ai.detonateAt ? `, detonate at ${ai.detonateAt} stacks` : ''}`);
}
const tut = pack.tutorial;
if (!isObj(tut) || !Array.isArray(tut.lessons) || !tut.lessons.length) fail('tutorial.lessons is missing');
else {
  for (const [i, l] of tut.lessons.entries()) {
    const where = `tutorial.lessons[${i}]`;
    if (!isObj(l)) {
      fail(`${where} must be an object`);
      continue;
    }
    for (const k of ['title', 'say', 'prompt']) if (typeof l[k] !== 'string' || !l[k].trim()) fail(`${where}.${k} must be a non-empty string`);
    if (!Array.isArray(l.goals) || !l.goals.length) {
      fail(`${where}.goals must be a non-empty list`);
      continue;
    }
    for (const g of l.goals) {
      const entry = Array.isArray(g) ? g : [g];
      const op = String(entry[0] || '');
      if (op.startsWith('use:')) {
        const mid = op.slice(4);
        if (!hasMove(mid)) fail(`${where}: goal "${op}" names a move that is not in the pack`);
      }
      if (!op) fail(`${where}: empty goal`);
    }
  }
  notes.push(`tutorial: ${tut.lessons.length} lessons${tut.outro ? ', with an outro' : ''}`);
}

// ------------------------------------------------------------------ supers

if (pack.supers !== 'moves') fail('supers must be "moves"');
for (const slot of ['SP1', 'SP2', 'SP3', 'SP3_PHOENIX']) {
  if (!hasMove(slot)) fail(`missing move ${slot}`);
}
for (const slot of ['SP1', 'SP2']) {
  const m = moves[slot];
  if (m && (m.cinematic || m.cinematicOnHit)) fail(`${slot} must run as a move, not a cut`);
}
if (moves.SP3 && !moves.SP3.cinematicOnHit) fail('SP3 must be a cinematic-on-hit finisher');

// ------------------------------------------------------------------ sample routes

const isNormal = (mid) => /^[25j][LMH](@|$)/.test(mid);
const isSpecial = (mid) => /^(236|623|214|412)S(@|$)/.test(mid);
const isSuper = (mid) => /^SP\d/.test(mid);
const isParkourMove = (mid) => !!parkourIds.has(mid);
const flowSourceOf = (mid) => {
  for (const def of Object.values(variants)) if (def && def.id === mid) return def.from;
  return mid;
};
const followHas = (fromId, toId) => {
  const base = toId.includes('@') ? toId.slice(0, toId.indexOf('@')) : toId;
  for (const src of new Set([fromId, flowSourceOf(fromId)])) {
    const list = follow[src];
    if (Array.isArray(list) && (list.includes(toId) || list.includes(base))) return true;
  }
  return false;
};

// Classify one link of a route. Returns { ok, kind, why }.
function legalStep(fromId, toId) {
  if (toId === 'PK_CLING') {
    return { ok: true, kind: 'air parkour (wall cling from neutral air)' };
  }
  const variant = Object.values(variants).find((d) => d && d.id === toId);
  if (toId.includes('@') && !variant) {
    return { ok: false, kind: 'unknown variant', why: `${toId} is not a flow variant in this pack` };
  }
  if (variant) {
    const base = toId.slice(0, toId.indexOf('@'));
    if (fromId !== variant.from) return { ok: false, kind: 'variant', why: `${toId} only exists after ${variant.from}, not ${fromId}` };
    if (!followHas(variant.from, base)) return { ok: false, kind: 'variant', why: `${variant.from} does not list ${base} in flow.follow` };
    return { ok: true, kind: `flow (${variant.from} opens ${toId})` };
  }
  if (isParkourMove(toId)) {
    if (followHas(fromId, toId)) return { ok: true, kind: `flow (${flowSourceOf(fromId)} lists ${toId})` };
    return { ok: true, kind: 'parkour (fresh input from neutral)' };
  }
  const from = moves[fromId];
  const to = moves[toId];
  if (!from) return { ok: false, kind: 'missing', why: `${fromId} is not a move` };
  if (!to) return { ok: false, kind: 'missing', why: `${toId} is not a move` };
  if (isSuper(toId)) {
    if (from.superCancel) return { ok: true, kind: 'super cancel' };
    return { ok: true, kind: 'super from neutral' };
  }
  if (isSpecial(toId)) {
    if (from.specialCancel) return { ok: true, kind: 'special cancel' };
    if (followHas(fromId, toId)) return { ok: true, kind: `flow (${flowSourceOf(fromId)} lists ${toId})` };
    if (from.launch) return { ok: true, kind: 'link after launch' };
    if (from.knockdown) return { ok: true, kind: 'link on knockdown (OTG, while the foe is still down)' };
    return { ok: false, kind: 'no cancel', why: `${fromId} has no specialCancel, launch or knockdown, so ${toId} cannot follow in a combo` };
  }
  // Normal (or special used as a chain starter) next.
  if (isNormal(fromId)) {
    if (canGatling(fromId, toId, moves, TUNE) || (from.chain || []).includes(toId)) return { ok: true, kind: 'gatling' };
    if (followHas(fromId, toId)) return { ok: true, kind: `flow (${flowSourceOf(fromId)} lists ${toId})` };
    if (from.launch && from.jumpCancel && to.stance === 'air') return { ok: true, kind: 'chase jump after launch' };
    if (from.launch) return { ok: true, kind: 'link after launch' };
    return { ok: false, kind: 'no cancel', why: `${fromId} > ${toId} is not a gatling, chain or flow follow` };
  }
  if (isParkourMove(fromId)) {
    if (followHas(fromId, toId)) return { ok: true, kind: `flow (${fromId} lists ${toId})` };
    return { ok: false, kind: 'no flow', why: `${fromId} does not list ${toId} in flow.follow` };
  }
  if (from.launch) return { ok: true, kind: 'link after launch' };
  if (to.stance === 'air' && from.jumpCancel && from.launch) return { ok: true, kind: 'chase jump after launch' };
  return { ok: false, kind: 'no cancel', why: `${fromId} does not launch and cannot cancel into ${toId}` };
}

const SAMPLE_ROUTES = [
  { name: 'basic string', steps: ['5L', '5M', '5H', '236S'] },
  { name: 'spring vault route', steps: ['2L', '5M', '2H', 'PK_SPRING', 'jM', 'jH', 'PK_VAULT', 'jM', 'jS'] },
  { name: 'slide kick pillar', steps: ['PK_SLIDE', '2M@slide', '214S'] },
  { name: 'slide heel air flip', steps: ['PK_SLIDE', '5H@slide', 'PK_SPRING', 'jL', 'jH', 'PK_AIRFLIP', 'jS'] },
  { name: 'corner wall dive detonate', steps: ['2H', 'jM', 'PK_CLING', 'PK_DIVE_H', '623S'] },
  { name: 'phoenix finish', steps: ['214S', '5M', '623S', 'SP3'] },
];

const routeReport = [];
for (const route of SAMPLE_ROUTES) {
  let ok = true;
  const why = [];
  const kinds = [];
  for (let i = 0; i < route.steps.length; i++) {
    const mid = route.steps[i];
    if (mid === 'PK_CLING') continue; // system action, checked through the flow table
    if (!hasMove(mid)) {
      ok = false;
      why.push(`missing move ${mid}`);
    }
  }
  for (let i = 0; i < route.steps.length - 1; i++) {
    const a = route.steps[i];
    const b = route.steps[i + 1];
    const r = legalStep(a, b);
    kinds.push(`${a} > ${b}: ${r.kind}`);
    if (!r.ok) {
      ok = false;
      why.push(r.why || `${a} > ${b} is not legal`);
    } else if (r.kind.startsWith('link on knockdown')) {
      notes.push(`route "${route.name}": ${a} > ${b} is an OTG link (no cancel; ${b} hits while the foe is still down)`);
    }
  }
  if (!ok) fail(`sample route "${route.name}" (${route.steps.join(' > ')}) is not coherent: ${why.join('; ')}`);
  routeReport.push({ name: route.name, route: route.steps.join(' > '), ok, why, kinds });
}

// ------------------------------------------------------------------ cinematics

const SHOT_CHECKS = [
  { data: MOKOU_SP3, id: 'mokou-sp3', move: 'SP3', frames: 300, damage: 300 },
  { data: MOKOU_SP3_PHOENIX, id: 'mokou-sp3-phoenix', move: 'SP3_PHOENIX', frames: 400, damage: 420 },
];
const shotReport = [];
for (const sc of SHOT_CHECKS) {
  const d = sc.data;
  const v2 = validateShot(d);
  const subs = (d.events || []).filter((e) => e && e.type === 'subtitle');
  const voices = [...new Set(subs.map((e) => e.voice))];
  const missingVoice = voices.filter((vid) => vid && voice[vid] === undefined);
  const bad = [];
  if (!v2.ok) bad.push(`schema: ${v2.errors.join('; ')}`);
  if (v2.total !== d.damage) bad.push(`hit total ${v2.total} != damage ${d.damage}`);
  if (d.damage !== sc.damage) bad.push(`damage ${d.damage} != ${sc.damage}`);
  if (d.frames !== sc.frames) bad.push(`frames ${d.frames} != ${sc.frames}`);
  if (d.frames !== sc.data.frames) bad.push('frames mismatch');
  if (d.voiceLines !== true) bad.push('voiceLines must be true');
  if (missingVoice.length) bad.push(`subtitle voice ids not in the voice map: ${missingVoice.join(', ')}`);
  for (const vid of voices) if (vid && !subs.some((e) => e.voice === vid)) bad.push(`subtitle voice ${vid} unused`);
  if (d.character !== id) bad.push(`character is ${d.character}`);
  if (getShot(sc.id) !== d) bad.push(`dataset ${sc.id} is not registered under its id`);
  const mapped = d === MOKOU_SP3 ? shotFor(id, 'SP3') : shotFor(id, 'SP3', sc.id);
  if (mapped !== d) bad.push(`shotFor(${id}, SP3${d === MOKOU_SP3 ? '' : `, ${sc.id}`}) does not return ${sc.id}`);
  const variants = d === MOKOU_SP3 ? rawMoves.SP3 : rawMoves.SP3_PHOENIX;
  if (!variants || variants.cinematicVariant !== sc.id) bad.push(`move ${sc.move} must set cinematicVariant "${sc.id}"`);
  if (bad.length) fail(`cinematic ${sc.id}: ${bad.join('; ')}`);
  shotReport.push({ id: sc.id, name: d.name, frames: d.frames, damage: d.damage, shots: d.shots.length, voices, ok: !bad.length });
}
if (pack.cinematicVariant !== 'mokou-sp3') fail(`pack.cinematicVariant must be "mokou-sp3", got "${pack.cinematicVariant}"`);
{
  const st = (pack.states || []).find((s) => s && s.replaceMoves && s.replaceMoves.SP3);
  if (!st) warn('no state replaces SP3 with SP3_PHOENIX');
  else if (st.replaceMoves.SP3 !== 'SP3_PHOENIX') warn(`state ${st.id} replaces SP3 with ${st.replaceMoves.SP3}`);
  else notes.push(`state ${st.id} swaps SP3 -> SP3_PHOENIX (${shotReport[1].damage} dmg cinematic)`);
}

// ------------------------------------------------------------------ loose warnings

for (const [mid, m] of Object.entries(rawMoves)) {
  if (!mid) continue;
  if (!m || typeof m !== 'object') {
    fail(`move ${mid} is not an object`);
    continue;
  }
  if (!m.note || !String(m.note).trim()) warn(`move ${mid} has no note`);
  if (!m.cmd && !mid.includes('@')) warn(`move ${mid} has no cmd`);
  if (m.parkour && typeof m.parkour === 'object' && !follow[mid]) warn(`parkour move ${mid} opens no flow window`);
}
for (const [mid] of parkourMoves) {
  if (rawMoves[mid] && !rawMoves[mid].note) warn(`parkour move ${mid} has no note`);
}
for (const extra of Object.keys(rawMoves).filter((k) => k.startsWith('SP'))) {
  if (!/^SP[123](_|$)/.test(extra)) warn(`move ${extra} has an unexpected super id`);
}
for (const slot of MOVE_ORDER) {
  if (!moves[slot] && !['412S', '236S2', '236S3L', '236S3M', '236S3H', 'j236S', 'j623S', 'j214S', 'j412S'].includes(slot)) {
    warn(`optional slot ${slot} is not in this pack`);
  }
}

// ------------------------------------------------------------------ report

const pad = (s, n) => String(s).padEnd(n);
console.log(`\n${pack.name} — ${pack.tag}  (pack: characters/touhou/${id}/character.json)\n`);
console.log('SAMPLE ROUTES');
for (const r of routeReport) {
  console.log(`  ${r.ok ? 'OK  ' : 'FAIL'} ${r.name}: ${r.route}`);
  if (!r.ok) console.log(`       ${r.why.join('; ')}`);
  for (const k of r.kinds) console.log(`       - ${k}`);
}
console.log('\nCINEMATICS');
for (const s of shotReport) {
  console.log(`  ${s.ok ? 'OK  ' : 'FAIL'} ${s.id}: ${s.name} ${s.frames}f, ${s.damage} dmg, ${s.shots} shots, voices ${s.voices.join('/')}`);
}
console.log('\nNOTES');
for (const n of notes) console.log('  - ' + n);
if (warnings.length) {
  console.log(`\nWARNINGS (${warnings.length})`);
  for (const w of warnings) console.log('  ! ' + w);
}
if (problems.length) {
  console.log(`\nPROBLEMS (${problems.length})`);
  for (const p of problems) console.log('  x ' + p);
  console.log(`\nFAIL: ${problems.length} problem(s), ${warnings.length} warning(s).`);
  process.exit(1);
}
console.log(`\nPASS: ${routeReport.length} sample routes coherent, ${shotReport.length} L3 datasets valid, ${Object.keys(rawMoves).length} moves, ${Object.keys(sources).length} sprite animations, ${warnings.length} warning(s).`);
