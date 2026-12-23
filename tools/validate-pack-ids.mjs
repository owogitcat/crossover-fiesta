// Strict pack validation: missing fields, unknown move ids and missing assets.
// Usage: node tools/validate-pack-ids.mjs [packId]
// Warnings do not fail the run; errors do. Pack-specific rule: every voice
// file for the Meiling pack must exist and start with "hong".

import fs from 'node:fs';
import path from 'node:path';
import { buildMoveset } from '../src/moves.js';
import { lineParts } from '../src/dialogue.js';
import { has as hasBackdrop } from './_backdrops-stub.mjs';

const packId = process.argv[2] || 'meiling';

function isObj(v) {
  return v && typeof v === 'object' && !Array.isArray(v);
}

export function validatePack(id = packId, override = null) {
  const warnings = [];
  const errors = [];
  const touhouDir = path.join(process.cwd(), 'characters', 'touhou', id);
  const dir = fs.existsSync(path.join(touhouDir, 'character.json')) ? touhouDir : path.join(process.cwd(), 'characters', id);
  const file = path.join(dir, 'character.json');
  if (!override && !fs.existsSync(file)) {
    return { warnings, errors: [`missing pack file ${file}`], pack: null };
  }
  let raw;
  try {
    raw = override ? JSON.parse(JSON.stringify(override)) : JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    return { warnings, errors: [`bad JSON: ${e.message}`], pack: null };
  }
  const warn = (m) => warnings.push(m);
  const err = (m) => errors.push(m);
  const moves = raw.moves || {};
  const built = buildMoveset(moves);
  const moveIds = new Set(Object.keys(moves));
  const builtIds = new Set(Object.keys(built));
  const req = (obj, key, where) => {
    if (obj === undefined || obj[key] === undefined || obj[key] === null) warn(`${where}: missing field "${key}"`);
  };

  // Top-level fields.
  for (const k of ['id', 'name', 'tag', 'palette', 'theme', 'intro', 'sprite', 'moves', 'vfxProfile', 'voice']) req(raw, k, 'pack');
  if (raw.id && raw.id !== id) err(`pack id "${raw.id}" does not match folder "${id}"`);
  if (raw.tag !== 'GATEKEEPER OF THE SCARLET GATE' && id === 'meiling') err('tag must be "GATEKEEPER OF THE SCARLET GATE"');
  const pal = raw.palette || {};
  for (const k of ['body', 'shade', 'edge', 'joint', 'dark', 'accent', 'ghost']) req(pal, k, 'palette');
  // Generic pony body block: when a pack carries one, its core measurements
  // must be present.
  if (raw.body !== undefined) {
    if (!isObj(raw.body)) warn('body: must be an object');
    else for (const k of ['hurtW', 'hurtH', 'crouchH', 'pushW', 'renderScale']) req(raw.body, k, 'body');
  }
  req(raw.theme || {}, 'backdrop', 'theme');
  req(raw.theme || {}, 'glow', 'theme');
  // Older packs name a theme backdrop drawn by the legacy intro/cinematic
  // renderer instead of the shot-timeline registry.
  const LEGACY_BACKDROPS = new Set(['shrine', 'stars', 'violet', 'frost', 'dolls', 'bamboo']);
  if (raw.theme && raw.theme.backdrop && !hasBackdrop(raw.theme.backdrop) && !LEGACY_BACKDROPS.has(raw.theme.backdrop)) {
    err(`theme.backdrop "${raw.theme.backdrop}" is not registered`);
  }
  const intro = raw.intro || {};
  // A dialogue line is a string or { register, text, voice }. A mid-line
  // register switch is marked with ">". Register tags are presentation only.
  const lineOk = (l) => {
    if (typeof l === 'string') return !!l.trim();
    if (!isObj(l)) return false;
    if (typeof l.text !== 'string' || !l.text.trim()) return false;
    if (l.register !== undefined && !/^(sweet|wicked)$/i.test(String(l.register))) return false;
    if (l.voice !== undefined && (typeof l.voice !== 'string' || !l.voice)) return false;
    return true;
  };
  const linesOk = (v) => (Array.isArray(v) ? v.length > 0 && v.every(lineOk) : lineOk(v));
  const checkLines = (label, v, needTwo) => {
    if (v === undefined) {
      warn(`intro: missing field "${label}"`);
      return;
    }
    if (!linesOk(v)) warn(`intro.${label}: must be a non-empty string, line object, or array of them`);
    else if (needTwo && Array.isArray(v) && v.length < 2) warn(`intro.${label}: expected two lines`);
    const list = Array.isArray(v) ? v : [v];
    for (const l of list) {
      if (isObj(l) && l.voice && voiceMap[l.voice] === undefined) warn(`intro.${label}: voice id "${l.voice}" is not in the voice map`);
      const parts = lineParts(l);
      if (parts.text.includes('>')) warn(`intro.${label}: stray ">" in line "${parts.text}"`);
    }
  };
  const voiceMap = raw.voice || {};
  for (const k of ['p1', 'p2', 'win', 'draw']) checkLines(k, intro[k], k === 'p1' || k === 'win');
  if (intro.winBy !== undefined) {
    if (!isObj(intro.winBy)) warn('intro.winBy: must be an object');
    else {
      for (const [kind, v] of Object.entries(intro.winBy)) {
        if (!['flower', 'super', 'body', 'level3', 'normal'].includes(kind)) warn(`intro.winBy: unknown last-hit kind "${kind}"`);
        if (!linesOk(v)) warn(`intro.winBy.${kind}: must be a non-empty string, line object, or array of them`);
      }
      if (intro.winBy.flower && intro.winBy.level3 && !intro.winBy.super) warn('intro.winBy: use "super" for a Level 3 finish');
    }
  }
  if (intro.taunt !== undefined && !linesOk(intro.taunt)) warn('intro.taunt: must be a non-empty string, line object, or array of them');
  // Portrait states: named crops used by the subtitle register.
  if (raw.sprite && raw.sprite.portraitStates !== undefined) {
    if (!isObj(raw.sprite.portraitStates)) warn('sprite.portraitStates: must be an object');
    else {
      for (const [name, def] of Object.entries(raw.sprite.portraitStates)) {
        if (!/^(sweet|wicked)$/i.test(name)) warn(`sprite.portraitStates.${name}: expected "sweet" or "wicked"`);
        const rect = Array.isArray(def) ? def : def && (def.rect || def.crop);
        if (!Array.isArray(rect) || rect.length !== 4 || rect.some((n) => typeof n !== 'number')) warn(`sprite.portraitStates.${name}: missing [x,y,w,h] rect`);
      }
    }
  }

  // Sprite sources.
  const spr = raw.sprite || {};
  req(spr, 'sources', 'sprite');
  const sources = spr.sources || {};
  for (const [name, def] of Object.entries(sources)) {
    if (!def || !def.src) {
      warn(`sprite.sources.${name}: missing src`);
      continue;
    }
    if (!fs.existsSync(path.join(dir, def.src))) warn(`sprite.sources.${name}: file not found (${def.src})`);
    if (!Array.isArray(def.pivot) || def.pivot.length !== 2) warn(`sprite.sources.${name}: missing [x,y] pivot`);
  }
  for (const id2 of builtIds) {
    if (moves[id2] && moves[id2].disabled) continue;
    if (sources[id2]) continue;
    // A move may name a shared animation (for example a base move that reuses
    // the heavy attack art). That counts as covered when the pack has it.
    const fallback = built[id2] && built[id2].anim;
    if (fallback && sources[fallback]) continue;
    warn(`no sprite animation for move "${id2}"`);
  }
  for (const st of ['idle', 'walk', 'crouch', 'block', 'dash', 'jump', 'fall', 'hit', 'launch', 'knockdown', 'ko', 'intro', 'win']) {
    if (!sources[st]) warn(`sprite.sources: missing state animation "${st}"`);
  }

  // Stances.
  const stances = Array.isArray(raw.stances) ? raw.stances : [];
  const stanceIds = new Set(stances.map((s) => s.id));
  if (raw.stances && !stances.length) warn('stances: empty list');
  for (const s of stances) {
    req(s, 'id', 'stance');
    req(s, 'name', `stance ${s.id}`);
    req(s, 'icon', `stance ${s.id}`);
    req(s, 'tint', `stance ${s.id}`);
    req(s, 'variants', `stance ${s.id}`);
    if (s.onEnd && !stanceIds.has(s.onEnd)) err(`stance ${s.id}: onEnd unknown stance "${s.onEnd}"`);
    if (s.toggleTo && !stanceIds.has(s.toggleTo)) err(`stance ${s.id}: toggleTo unknown stance "${s.toggleTo}"`);
    for (const [baseId, variantId] of Object.entries(s.variants || {})) {
      if (!moveIds.has(baseId) && !builtIds.has(baseId)) err(`stance ${s.id}: variant key "${baseId}" is not a move`);
      if (!moveIds.has(variantId)) err(`stance ${s.id}: variant "${variantId}" for "${baseId}" is not a move`);
    }
  }
  if (stances.length) {
    const defaults = stances.filter((s) => s.default);
    if (defaults.length !== 1) warn(`stances: expected exactly one default stance, found ${defaults.length}`);
  }

  // Moves and references. VANISH and BURST are restyled engine moves: a pack
  // may override only their presentation fields, so they skip required fields.
  const OVERRIDE_ONLY = new Set(['VANISH', 'BURST']);
  for (const [mid, m] of Object.entries(moves)) {
    if (OVERRIDE_ONLY.has(mid)) continue;
    req(m, 'name', `move ${mid}`);
    req(m, 'cmd', `move ${mid}`);
    req(m, 'note', `move ${mid}`);
    req(m, 'style', `move ${mid}`);
    req(m, 'guard', `move ${mid}`);
    for (const k of ['startup', 'active', 'recovery', 'dmg']) req(m, k, `move ${mid}`);
    if (!m.box) warn(`move ${mid}: missing box`);
    if (m.disabled) continue;
    for (const listKey of ['gatling', 'chain']) {
      for (const t of m[listKey] || []) {
        if (!builtIds.has(t)) err(`move ${mid}: ${listKey} target "${t}" is unknown`);
      }
    }
    if (m.hold) {
      req(m.hold, 'button', `move ${mid}.hold`);
      req(m.hold, 'frames', `move ${mid}.hold`);
      req(m.hold, 'variant', `move ${mid}.hold`);
      if (m.hold.variant && !moveIds.has(m.hold.variant) && !builtIds.has(m.hold.variant)) err(`move ${mid}: hold variant "${m.hold.variant}" is unknown`);
    }
    if (m.catch) {
      req(m.catch, 'frames', `move ${mid}.catch`);
      req(m.catch, 'guards', `move ${mid}.catch`);
      req(m.catch, 'onCatch', `move ${mid}.catch`);
      req(m.catch, 'excludes', `move ${mid}.catch`);
      if (m.catch.onCatch && !moveIds.has(m.catch.onCatch)) err(`move ${mid}: catch onCatch "${m.catch.onCatch}" is unknown`);
    }
    if (m.armor && typeof m.armor === 'object') {
      for (const k of ['from', 'to', 'hits']) req(m.armor, k, `move ${mid}.armor`);
    }
    if (m.forcesStance && !stanceIds.has(m.forcesStance)) err(`move ${mid}: forcesStance "${m.forcesStance}" is unknown`);
    if (m.stanceToggle && !stances.length) err(`move ${mid}: stanceToggle with no stances`);
    if (m.projectile) {
      req(m.projectile, 'kind', `move ${mid}.projectile`);
      req(m.projectile, 'dmg', `move ${mid}.projectile`);
    }
    for (const mu of m.multi || []) {
      for (const k of ['at', 'len', 'dmg']) req(mu, k, `move ${mid}.multi[]`);
    }
    // Proxy hits: a hit def with an origin away from the fighter.
    if (m.origin !== undefined) {
      if (!isObj(m.origin)) warn(`move ${mid}.origin: must be an object`);
      else {
        const t = m.origin.type;
        if (!['ground', 'bouquet', 'entity'].includes(t)) err(`move ${mid}.origin: unknown type "${t}"`);
        if (t === 'ground' && (m.origin.dx === undefined || typeof m.origin.dx !== 'number')) warn(`move ${mid}.origin: ground origin needs a numeric dx`);
        if (t === 'bouquet' && m.origin.slot !== undefined && m.origin.slot !== 'used' && typeof m.origin.slot !== 'number') warn(`move ${mid}.origin: bouquet slot must be a number or "used"`);
        if (t === 'entity' && !m.origin.id) warn(`move ${mid}.origin: entity origin needs an id`);
      }
    }
    if (m.spendsBlossom && !raw.bouquet) warn(`move ${mid}: spendsBlossom but the pack has no bouquet`);
    if (m.sow) {
      req(m.sow, 'type', `move ${mid}.sow`);
      if (m.sow.type && m.sow.type !== 'selected' && !(raw.entities && raw.entities.types && raw.entities.types[m.sow.type])) warn(`move ${mid}.sow.type: unknown flower "${m.sow.type}"`);
    }
    if (m.spawnEntity && m.spawnEntity.type && m.spawnEntity.type !== 'selected' && !(raw.entities && raw.entities.types && raw.entities.types[m.spawnEntity.type])) warn(`move ${mid}.spawnEntity.type: unknown flower "${m.spawnEntity.type}"`);
    if (m.superCommand && !['flowerSeason', 'overgrowth'].includes(m.superCommand)) warn(`move ${mid}.superCommand: unknown command "${m.superCommand}"`);
    if (m.chooseSeed !== undefined && !raw.entities) warn(`move ${mid}: chooseSeed but the pack has no entities (seed list)`);
    if (m.seat && typeof m.seat !== 'object') warn(`move ${mid}.seat: must be an object`);
    if (m.leaveSprouts && !raw.entities) warn(`move ${mid}: leaveSprouts but the pack has no entities`);
  }

  // Special input map.
  for (const [dirKey, mid] of Object.entries(raw.specialInput || {})) {
    if (!moveIds.has(mid) && !builtIds.has(mid)) err(`specialInput.${dirKey}: unknown move id "${mid}"`);
  }

  // Ammo, reload, decoy and input-modifier rules used by the gunner archetype.
  if (raw.ammo !== undefined) {
    const a = raw.ammo;
    if (!isObj(a)) warn('ammo: must be an object');
    else {
      for (const k of ['max', 'reloadMove', 'dryClick', 'reload']) req(a, k, 'ammo');
      if (a.max !== undefined && (!Number.isInteger(a.max) || a.max < 1)) warn('ammo.max: must be a positive integer');
      if (a.reloadMove) {
        if (!moveIds.has(a.reloadMove) && !builtIds.has(a.reloadMove)) err(`ammo.reloadMove: unknown move id "${a.reloadMove}"`);
        if (moves[a.reloadMove] && !moves[a.reloadMove].reload) warn(`ammo.reloadMove: move ${a.reloadMove} has no reload block`);
      }
      if (isObj(a.reload)) {
        const w = a.reload.window;
        if (!Array.isArray(w) || w.length !== 2 || !(w[0] > 0) || !(w[1] >= w[0])) warn('ammo.reload.window: must be [first, last] with first <= last');
        const rm = a.reloadMove ? moves[a.reloadMove] : null;
        if (rm && w && w[1] > rm.startup + rm.active + rm.recovery) warn(`ammo.reload.window: window ends after the reload move (total ${rm.startup + rm.active + rm.recovery})`);
        if (a.reload.buffer !== undefined && (typeof a.reload.buffer !== 'number' || a.reload.buffer < 0)) warn('ammo.reload.buffer: must be a non-negative number');
        if (a.reload.cancelBlockFrame !== undefined && w && a.reload.cancelBlockFrame <= w[1]) warn('ammo.reload.cancelBlockFrame: should be after the active window closes');
      }
      if (isObj(a.dryClick)) {
        for (const k of ['startup', 'recovery']) req(a.dryClick, k, 'ammo.dryClick');
        if (a.dryClick.cancelAt !== undefined && a.dryClick.startup !== undefined && a.dryClick.cancelAt > a.dryClick.startup + 3) warn('ammo.dryClick.cancelAt: should be within the dry-click move');
      }
      if (a.projectileCap !== undefined && (!Number.isInteger(a.projectileCap) || a.projectileCap < 1)) warn('ammo.projectileCap: must be a positive integer');
      if (a.lunatic && isObj(a.lunatic) && a.lunatic.dmgMul !== undefined && !(a.lunatic.dmgMul > 1)) warn('ammo.lunatic.dmgMul: should be above 1');
    }
  } else {
    for (const [mid, m] of Object.entries(moves)) {
      if (m.ammoCost !== undefined) warn(`move ${mid}: has ammoCost but the pack has no "ammo" block`);
    }
  }
  if (raw.decoy !== undefined) {
    const dc = raw.decoy;
    if (!isObj(dc)) warn('decoy: must be an object');
    else {
      for (const k of ['walkSpeed', 'life', 'cooldown', 'blast']) req(dc, k, 'decoy');
      if (isObj(dc.blast)) for (const k of ['dmg', 'hitstun', 'radius']) req(dc.blast, k, 'decoy.blast');
    }
  }
  for (const [mid, m] of Object.entries(moves)) {
    if (m.spawnDecoy && raw.decoy === undefined) warn(`move ${mid}: spawnDecoy but the pack has no "decoy" block`);
    if (m.reload) {
      if (raw.ammo === undefined) warn(`move ${mid}: reload but the pack has no "ammo" block`);
      if (isObj(m.reload) && m.reload.window !== undefined && (!Array.isArray(m.reload.window) || m.reload.window.length !== 2 || m.reload.window[1] < m.reload.window[0])) warn(`move ${mid}.reload.window: must be [first, last]`);
    }
    if (m.emptyVariant !== undefined && !moveIds.has(m.emptyVariant) && !builtIds.has(m.emptyVariant)) err(`move ${mid}.emptyVariant: unknown move id "${m.emptyVariant}"`);
    if (m.gazeTell !== undefined && (typeof m.gazeTell !== 'number' || m.gazeTell < 1)) warn(`move ${mid}.gazeTell: must be a positive frame count`);
    if (m.ammoCost !== undefined && (typeof m.ammoCost !== 'number' || m.ammoCost < 0)) warn(`move ${mid}.ammoCost: must be a non-negative number`);
    if (m.volley !== undefined) {
      if (!isObj(m.volley)) warn(`move ${mid}.volley: must be an object`);
      else {
        if (m.volley.count !== undefined && (!Number.isInteger(m.volley.count) || m.volley.count < 1)) warn(`move ${mid}.volley.count: must be a positive integer`);
        if (m.volley.every !== undefined && (typeof m.volley.every !== 'number' || m.volley.every < 0)) warn(`move ${mid}.volley.every: must be a non-negative number`);
        if (m.ammoCost === undefined && m.volley.useAllAmmo === undefined) warn(`move ${mid}.volley: needs ammoCost on the move`);
      }
    }
    if (m.projectile && m.projectile.onHitFx && !['gazeHit', 'burst', 'ring', 'hitSpark', 'explosion', 'juiceSplash'].includes(m.projectile.onHitFx)) warn(`move ${mid}.projectile.onHitFx: unknown effect "${m.projectile.onHitFx}"`);
  }
  if (raw.statuses !== undefined) {
    if (!Array.isArray(raw.statuses)) warn('statuses: must be a list');
    else raw.statuses.forEach((st, i) => {
      req(st, 'id', `statuses[${i}]`);
      req(st, 'duration', `statuses[${i}]`);
      if (st.onFull && st.onFull.effect === 'mirrorInput' && st.immune === undefined) warn(`statuses[${i}]: mirrorInput needs an immune duration`);
    });
  }

  // Resource.
  if (raw.resource) {
    req(raw.resource, 'id', 'resource');
    req(raw.resource, 'max', 'resource');
    req(raw.resource, 'gain', 'resource');
    req(raw.resource, 'loss', 'resource');
    if (raw.resource.segments && raw.resource.max && raw.resource.max % raw.resource.segments !== 0) warn('resource: max is not divisible by segments');
    if (raw.resource.tiers !== undefined) {
      if (!Array.isArray(raw.resource.tiers) || !raw.resource.tiers.length) warn('resource.tiers: must be a non-empty list');
      else {
        let last = -Infinity;
        raw.resource.tiers.forEach((t, i) => {
          for (const k of ['id', 'name', 'min', 'dmgMul']) req(t, k, `resource.tiers[${i}]`);
          if (typeof t.min === 'number') {
            if (t.min <= last) warn(`resource.tiers[${i}]: min ${t.min} is not above the previous tier`);
            last = t.min;
          }
        });
        if (raw.resource.max && raw.resource.tiers[raw.resource.tiers.length - 1].min !== raw.resource.max) {
          warn('resource.tiers: the last tier min should equal resource.max');
        }
      }
    }
    if (raw.resource.blackout !== undefined) {
      if (!isObj(raw.resource.blackout)) warn('resource.blackout: must be an object');
      else {
        for (const k of ['frames', 'resetTo', 'damageTakenMul']) req(raw.resource.blackout, k, 'resource.blackout');
      }
    }
  }

  // New generic engine features: references and fields.
  const checkRef = (mid, where) => {
    if (mid === undefined || mid === null) return;
    if (typeof mid !== 'string' || (!moveIds.has(mid) && !builtIds.has(mid))) {
      err(`${where}: unknown move id "${mid}"`);
    }
  };
  if (raw.airSpecial !== undefined) checkRef(raw.airSpecial, 'airSpecial');
  if (raw.rekka !== undefined) {
    if (!isObj(raw.rekka)) warn('rekka: must be an object');
    else {
      if (!Array.isArray(raw.rekka.stages) || !raw.rekka.stages.length) warn('rekka.stages: must be a non-empty list');
      else raw.rekka.stages.forEach((mid, i) => checkRef(mid, `rekka.stages[${i}]`));
      if (raw.rekka.finisher) for (const [k, mid] of Object.entries(raw.rekka.finisher)) checkRef(mid, `rekka.finisher.${k}`);
    }
  }
  for (const [mid, m] of Object.entries(moves)) {
    if (m.gatling) for (const g of m.gatling) checkRef(g, `move ${mid}.gatling`);
    if (m.armor !== undefined) {
      if (!isObj(m.armor)) warn(`move ${mid}.armor: must be an object or a plain hit count`);
      else {
        req(m.armor, 'hits', `move ${mid}.armor`);
        const isTiered = m.armor.tierWindows !== undefined || m.armor.tierFrom !== undefined;
        if (isTiered) req(m.armor, 'tierFrom', `move ${mid}.armor`);
        if (m.armor.tierWindows !== undefined) {
          if (!Array.isArray(m.armor.tierWindows)) warn(`move ${mid}.armor.tierWindows: must be a list`);
          else m.armor.tierWindows.forEach((w, i) => {
            for (const k of ['tier', 'from', 'to']) req(w, k, `move ${mid}.armor.tierWindows[${i}]`);
          });
        }
        if (Array.isArray(m.armor.excludes)) {
          const ok = new Set(['multi', 'super', 'throw', 'grab']);
          for (const ex of m.armor.excludes) if (!ok.has(ex)) warn(`move ${mid}.armor.excludes: unknown exclusion "${ex}"`);
        }
      }
    }
    if (m.throw !== undefined) {
      if (!isObj(m.throw)) warn(`move ${mid}.throw: must be an object`);
      else {
        for (const k of ['range', 'startup', 'techFrames', 'whiffRecovery', 'dmg', 'slamFrame', 'bounceFrame']) req(m.throw, k, `move ${mid}.throw`);
      }
    }
    if (m.events !== undefined) {
      if (!Array.isArray(m.events)) warn(`move ${mid}.events: must be a list`);
      else m.events.forEach((ev, i) => {
        const where = `move ${mid}.events[${i}]`;
        req(ev, 'frame', where);
        if (ev.wave) {
          for (const k of ['range', 'speed', 'dmg']) req(ev.wave, k, `${where}.wave`);
        }
        if (ev.pillar) req(ev.pillar, 'dmg', `${where}.pillar`);
        if (ev.tell) req(ev.tell, 'text', `${where}.tell`);
        if (ev.comic) req(ev.comic, 'text', `${where}.comic`);
        if (ev.text) req(ev.text, 'text', `${where}.text`);
      });
    }
    if (m.liveSuper !== undefined) {
      if (!isObj(m.liveSuper)) warn(`move ${mid}.liveSuper: must be an object`);
      else if (m.liveSuper.kind === 'beam') {
        // Live beam (non-cinematic) level 3: flash, charge, telegraph, beam, recovery.
        for (const k of ['flashFrames', 'chargeFrames', 'telegraphFrames', 'beamFrames', 'recoveryFrames', 'roundWait', 'band', 'aim', 'damage', 'tick', 'earlyRelease', 'barrierShell', 'barrierShell', 'camera', 'colors', 'subtitles']) {
          req(m.liveSuper, k, `move ${mid}.liveSuper`);
        }
        for (const k of ['thickness', 'rampFrames', 'rampFrom', 'minBottom']) req(m.liveSuper.band || {}, k, `move ${mid}.liveSuper.band`);
        for (const k of ['start', 'min', 'max', 'speed']) req(m.liveSuper.aim || {}, k, `move ${mid}.liveSuper.aim`);
        for (const k of ['total', 'ticks', 'every', 'scaleFloor']) req(m.liveSuper.damage || {}, k, `move ${mid}.liveSuper.damage`);
        for (const k of ['hitstun', 'blockstun', 'guardPerTick', 'chipMul']) req(m.liveSuper.tick || {}, k, `move ${mid}.liveSuper.tick`);
        for (const k of ['after', 'fadeFrames']) req(m.liveSuper.earlyRelease || {}, k, `move ${mid}.liveSuper.earlyRelease`);
        for (const k of ['hits', 'delayNextTick', 'dizzy']) req(m.liveSuper.barrierShell || {}, k, `move ${mid}.liveSuper.barrierShell`);
        const subs = m.liveSuper.subtitles || {};
        for (const k of ['flash', 'beam']) {
          if (!subs[k]) warn(`move ${mid}.liveSuper.subtitles: missing "${k}"`);
          else {
            if (!subs[k].text) warn(`move ${mid}.liveSuper.subtitles.${k}: missing text`);
            if (!subs[k].voice) warn(`move ${mid}.liveSuper.subtitles.${k}: missing stored voice id`);
            else if (voiceMap[subs[k].voice] === undefined) err(`move ${mid}.liveSuper.subtitles.${k}: voice id "${subs[k].voice}" is not in the voice map`);
          }
        }
        if (m.liveSuper.cinematic !== false) warn(`move ${mid}.liveSuper: a beam must set cinematic: false`);
        if (m.liveSuper.roundWait > 200) warn(`move ${mid}.liveSuper.roundWait: above the 200-frame round wait`);
      } else {
        for (const k of ['flashFrames', 'minCharge', 'maxCharge', 'targetDelay', 'trackFrames', 'lockFrames', 'radius', 'minDamage', 'maxDamage', 'armorHits', 'armorBonus', 'selfBlast', 'selfStun', 'chipMul', 'guardDamage', 'blockPush']) {
          req(m.liveSuper, k, `move ${mid}.liveSuper`);
        }
        if (m.liveSuper.minCharge > m.liveSuper.maxCharge) warn(`move ${mid}.liveSuper: minCharge is above maxCharge`);
        if (m.liveSuper.trackFrames !== undefined && m.liveSuper.trackFrames < 60) warn(`move ${mid}.liveSuper.trackFrames: the tracking window is below 60 frames`);
        if (m.liveSuper.armorHits !== undefined && m.liveSuper.armorHits !== 2) warn(`move ${mid}.liveSuper.armorHits: the design calls for two absorbed hits`);
      }
    }
    if (m.chainWindow !== undefined && (!Array.isArray(m.chainWindow) || m.chainWindow.length !== 2)) {
      warn(`move ${mid}.chainWindow: must be [first, last]`);
    }
  }
  if (raw.stats !== undefined && !isObj(raw.stats)) warn('stats: must be an object');

  // Voices: files exist, and the "hong" prefix for Meiling.
  const voice = raw.voice || {};
  const checkVoice = (label, v) => {
    const list = Array.isArray(v) ? v : [v];
    for (const file of list) {
      if (typeof file !== 'string' || !file) {
        warn(`voice.${label}: empty voice id/file`);
        continue;
      }
      if (id === 'meiling' && !/^hong/i.test(file)) err(`voice.${label}: "${file}" does not use the hong prefix`);
      if (!fs.existsSync(path.join(dir, file))) err(`voice.${label}: missing file "${file}"`);
    }
  };
  for (const [label, v] of Object.entries(voice)) checkVoice(label, v);
  // Idle voice settings: how long a calm stretch must last and how often it
  // plays. A pack that sets them needs a voice.idle line to play.
  if (raw.idleVoice !== undefined) {
    const iv = raw.idleVoice;
    if (!iv || typeof iv !== 'object' || Array.isArray(iv)) warn('idleVoice: expected an object');
    else {
      if (iv.after !== undefined && (typeof iv.after !== 'number' || iv.after < 1)) warn('idleVoice.after: must be a positive frame count');
      if (iv.chance !== undefined && (typeof iv.chance !== 'number' || iv.chance <= 0 || iv.chance > 1)) warn('idleVoice.chance: must be between 0 and 1');
      if (iv.volume !== undefined && (typeof iv.volume !== 'number' || iv.volume < 0 || iv.volume > 1)) warn('idleVoice.volume: must be between 0 and 1');
      if (iv.states !== undefined && (!Array.isArray(iv.states) || iv.states.some((s) => typeof s !== 'string'))) warn('idleVoice.states: expected a list of state names');
      if (!voice.idle) warn('idleVoice: needs voice.idle to have a line to play');
    }
  }
  // Normals use the shared hurt/block grunts; only specials need their own cue.
  const isNormal = (mid) => /^[25j][LMH](@|$)/.test(mid);
  for (const mid of moveIds) {
    if (isNormal(mid) || (moves[mid] && moves[mid].disabled)) continue;
    if (!voice[mid]) warn(`voice: no line mapped for move "${mid}"`);
  }

  for (const s of stances) {
    if (s.variants) {
      for (const v of Object.values(s.variants)) if (!isNormal(v) && !voice[v]) warn(`voice: no line mapped for variant "${v}"`);
    }
  }
  for (const m of Object.values(moves)) {
    if (m.hold && m.hold.variant && !voice[m.hold.variant]) warn(`voice: no line mapped for hold variant "${m.hold.variant}"`);
  }

  // VFX profile.
  req(raw.vfxProfile || {}, 'qiGlow', 'vfxProfile');
  req(raw.vfxProfile || {}, 'heavyHit', 'vfxProfile');
  if (raw.vfxProfile && Array.isArray(raw.vfxProfile.petals?.colors)) {
    const bad = raw.vfxProfile.petals.colors.filter((c) => !/^#[0-9a-f]{6}$/i.test(c));
    if (bad.length) warn(`vfxProfile.petals.colors: bad hex values ${bad.join(', ')}`);
  }

  // Drive Rush paint palette: six hex colours on theme.driveRush.
  const dr = raw.theme && raw.theme.driveRush;
  if (dr !== undefined) {
    if (!isObj(dr)) warn('theme.driveRush: expected an object of colour hex values');
    else {
      const stops = ['main', 'hot', 'deep', 'light', 'accent', 'dark'];
      const missing = stops.filter((k) => typeof dr[k] !== 'string');
      if (missing.length) warn(`theme.driveRush: missing colours ${missing.join(', ')}`);
      const bad = Object.entries(dr).filter(([, v]) => typeof v !== 'string' || !/^#[0-9a-f]{6}$/i.test(v));
      if (bad.length) warn(`theme.driveRush: bad hex values ${bad.map(([k]) => k).join(', ')}`);
    }
  }

  // Stage entities: flower types, growth and attack data.
  if (raw.entities !== undefined) {
    const ent = raw.entities;
    if (!isObj(ent) || !isObj(ent.types) || !Object.keys(ent.types).length) warn('entities: missing "types" map');
    else {
      const order = ent.order || Object.keys(ent.types);
      for (const ty of order) if (!ent.types[ty]) err(`entities.order: unknown flower "${ty}"`);
      for (const [ty, def] of Object.entries(ent.types)) {
        req(def, 'grow', `entities.types.${ty}`);
        req(def, 'attack', `entities.types.${ty}`);
        if (def.grow) for (const k of ['seed', 'sprout']) req(def.grow, k, `entities.types.${ty}.grow`);
        if (def.attack) {
          const atk = def.attack;
          if (!['range', 'proximity', 'command'].includes(atk.trigger || 'range')) warn(`entities.types.${ty}.attack.trigger: unknown trigger "${atk.trigger}"`);
          if (atk.trigger === 'proximity' && atk.range === undefined) warn(`entities.types.${ty}.attack: proximity trigger needs a range`);
          if (atk.hits) {
            for (const h of atk.hits) {
              if (h.guard !== undefined && !['mid', 'low', 'high'].includes(h.guard)) warn(`entities.types.${ty}.attack.hits: bad guard "${h.guard}"`);
              if (typeof h.dmg !== 'number') warn(`entities.types.${ty}.attack.hits: missing dmg`);
            }
          } else if (typeof atk.dmg !== 'number') warn(`entities.types.${ty}.attack: missing dmg`);
          if (atk.unblockable) err(`entities.types.${ty}.attack: a flower attack cannot be unblockable`);
        }
        for (const s of ['sprout', 'bloom']) {
          if (def.hurt && (!Array.isArray(def.hurt[s]) || def.hurt[s].length !== 2)) warn(`entities.types.${ty}.hurt.${s}: expected [w,h]`);
        }
      }
      for (const k of ['slotLimit', 'sameTypeLimit', 'hitProtect', 'wiltFrames', 'pulseEvery', 'tellFrames', 'flowerHitGap', 'flowerComboCap', 'tempLife']) {
        if (ent[k] !== undefined && (typeof ent[k] !== 'number' || ent[k] < 0)) warn(`entities.${k}: must be a non-negative number`);
      }
      if (ent.tellFrames !== undefined && ent.tellFrames < 12) warn('entities.tellFrames: flower attacks need at least a 12-frame tell');
    }
  }
  if (raw.bouquet !== undefined) {
    req(raw.bouquet, 'slots', 'bouquet');
    req(raw.bouquet, 'regrow', 'bouquet');
    if (raw.bouquet.emptyMove && !builtIds.has(raw.bouquet.emptyMove)) err(`bouquet.emptyMove: unknown move "${raw.bouquet.emptyMove}"`);
  }
  if (raw.glide !== undefined) {
    req(raw.glide, 'frames', 'glide');
    req(raw.glide, 'fallSpeed', 'glide');
    req(raw.glide, 'drift', 'glide');
  }
  // AI move hints and debug-lab move drawings must name real moves.
  for (const key of ['lasso', 'antiCrossup', 'antiAir', 'stomp', 'toss']) {
    const ref = raw.ai && raw.ai[key];
    if (typeof ref === 'string' && !moveIds.has(ref) && !builtIds.has(ref)) warn(`ai.${key}: unknown move id \"${ref}\"`);
  }
  const lab = (raw.vfxProfile && raw.vfxProfile.fxLab) || [];
  if (Array.isArray(lab)) {
    for (let i = 0; i < lab.length; i++) {
      const e = lab[i] || {};
      if (typeof e.move === 'string' && !moveIds.has(e.move) && !builtIds.has(e.move)) {
        warn(`vfxProfile.fxLab[${i}] (${e.id || '?'}): unknown move id \"${e.move}\"`);
      }
    }
  }
  // Drive cost overrides.
  for (const [kind, v] of Object.entries(raw.driveCosts || {})) {
    if (!['impact', 'vanish', 'burst', 'rush', 'reversal'].includes(kind)) warn(`driveCosts.${kind}: unknown drive action`);
    if (typeof v !== 'number' || v < 0) warn(`driveCosts.${kind}: must be a non-negative number`);
  }
  // Cinematic subtitle events: voice ids must exist when the shot is known.
  if (raw.id === 'yuuka') {
    const shot = fs.existsSync(path.join(process.cwd(), 'src/cinematics/yuuka-sp3.js'));
    if (!shot) warn('cinematics/yuuka-sp3.js is missing');
    if (raw.moves && raw.moves.SP3 && raw.moves.SP3.cinematicVariant === undefined && raw.cinematicVariant === undefined) warn('pack: missing cinematicVariant');
  }
  // Cinematic variant, if any, is checked by the game registry; report absence.
  if (id === 'meiling') {
    if (!raw.cinematicVariant) warn('pack: missing cinematicVariant');
    if (raw.stats && raw.stats.hurtboxScale === undefined) warn('stats: missing hurtboxScale');
    if (!raw.stances || raw.stances.length !== 2) warn('stances: expected CRANE and TIGER');
  }
  return { warnings, errors, pack: raw };
}

if (process.argv[1] && process.argv[1].endsWith('validate-pack-ids.mjs')) {
  const { warnings, errors } = validatePack(packId);
  console.log(`STRICT VALIDATION — ${packId.toUpperCase()}`);
  for (const w of warnings) console.log(`  WARN  ${w}`);
  for (const e of errors) console.log(`  ERROR ${e}`);
  console.log(`\n${warnings.length} warning(s), ${errors.length} error(s)`);
  if (errors.length) process.exit(1);
}
