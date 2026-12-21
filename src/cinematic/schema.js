// Validator for a shot-timeline data file.
//
// It checks structure, timing, camera ranges, damage and backdrop ids. The
// headless test runs it before it plays the data, so a broken edit fails with a
// line number instead of a blank screen.

import { STAGE_W, WALL } from '../config.js';
import { has as hasBackdrop } from './backdrops.js';

const MOVES = ['SP1', 'SP2', 'SP3'];

function isNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function rangeOk(r, limit, label, errors) {
  if (!Array.isArray(r) || r.length !== 2 || !isNum(r[0]) || !isNum(r[1]) || r[0] > r[1]) {
    errors.push(`${label} must be [min, max]`);
    return;
  }
  if (r[0] < limit[0] || r[1] > limit[1]) {
    errors.push(`${label} [${r[0]}, ${r[1]}] leaves the allowed [${limit[0]}, ${limit[1]}]`);
  }
}

export function validateShot(data) {
  const errors = [];
  const warnings = [];
  if (!data || typeof data !== 'object') return { ok: false, errors: ['data must be an object'], warnings };

  for (const key of ['id', 'character', 'move', 'name', 'level', 'frames', 'staging', 'shots', 'hits']) {
    if (data[key] === undefined) errors.push(`missing field "${key}"`);
  }
  if (!MOVES.includes(data.move)) errors.push(`move must be one of ${MOVES.join(', ')}`);
  if (!isNum(data.frames) || data.frames < 2) errors.push('frames must be a number of 2 or more');

  const limits = data.cameraLimits || { x: [0, STAGE_W], y: [0, 160], zoom: [0.9, 8] };
  rangeOk(limits.x, [0, STAGE_W], 'cameraLimits.x', errors);
  rangeOk(limits.y, [-80, 400], 'cameraLimits.y', errors);
  rangeOk(limits.zoom, [0.5, 8], 'cameraLimits.zoom', errors);

  const stage = data.staging || {};
  for (const side of ['attacker', 'defender']) {
    const s = stage[side];
    if (!s || !isNum(s.x)) errors.push(`staging.${side}.x is missing`);
    else if (s.x < WALL + 30 || s.x > STAGE_W - WALL - 30) errors.push(`staging.${side}.x is outside the stage`);
  }

  const shots = Array.isArray(data.shots) ? data.shots : [];
  if (!shots.length) errors.push('shots is empty');
  let at = 0;
  shots.forEach((s, i) => {
    const tag = `shots[${i}] ${s && s.id ? s.id : ''}`.trim();
    if (!s || typeof s !== 'object') {
      errors.push(`${tag} is not an object`);
      return;
    }
    if (!s.id) errors.push(`${tag} has no id`);
    if (!s.name) warnings.push(`${tag} has no name`);
    if (!isNum(s.from) || !isNum(s.to) || s.to <= s.from) errors.push(`${tag} needs from < to`);
    if (s.from !== at) errors.push(`${tag} starts at ${s.from}, expected ${at} (no gaps, no overlap)`);
    at = s.to;
    if (s.to > data.frames) errors.push(`${tag} ends at ${s.to}, past frames ${data.frames}`);

    const cam = s.camera || {};
    const range = cam.range || {};
    rangeOk(range.x || limits.x, limits.x, `${tag} camera.range.x`, errors);
    rangeOk(range.y || limits.y, limits.y, `${tag} camera.range.y`, errors);
    rangeOk(range.zoom || limits.zoom, limits.zoom, `${tag} camera.range.zoom`, errors);
    const keys = cam.keys || [];
    for (let k = 1; k < keys.length; k++) {
      if (!isNum(keys[k].at) || keys[k].at <= keys[k - 1].at) errors.push(`${tag} camera keys must be in frame order`);
    }

    const b = s.backdrop || {};
    if (b.id && !hasBackdrop(b.id)) errors.push(`${tag} backdrop "${b.id}" is not registered`);
    if (b.clearAt !== undefined && (!isNum(b.clearAt) || b.clearAt < s.from || b.clearAt > s.to)) {
      errors.push(`${tag} backdrop.clearAt must sit inside the shot`);
    }
    const bks = Array.isArray(b.keys) ? b.keys : [];
    for (let k = 0; k < bks.length; k++) {
      if (!bks[k] || !isNum(bks[k].at) || bks[k].at < s.from || bks[k].at > s.to) {
        errors.push(`${tag} backdrop.keys[${k}] must sit inside the shot`);
      } else if (k && bks[k].at <= bks[k - 1].at) {
        errors.push(`${tag} backdrop.keys must be in frame order`);
      }
    }
    const dolls = (s.draw && Array.isArray(s.draw.dolls)) ? s.draw.dolls : [];
    dolls.forEach((dl, n) => {
      const dks = (dl && Array.isArray(dl.keys)) ? dl.keys : [];
      for (let k = 0; k < dks.length; k++) {
        const dk = dks[k];
        if (!dk || !isNum(dk.at) || !isNum(dk.x) || !isNum(dk.y)) {
          errors.push(`${tag} doll[${n}] keys[${k}] needs at, x and y`);
        } else if (k && dk.at < dks[k - 1].at) {
          errors.push(`${tag} doll[${n}] keys must be in frame order`);
        }
      }
    });

    for (const side of ['attacker', 'defender']) {
      const pose = (s.actor && s.actor[side]) || {};
      const ks = pose.keys || [];
      for (let k = 1; k < ks.length; k++) {
        if (!isNum(ks[k].at) || ks[k].at < ks[k - 1].at) errors.push(`${tag} ${side} keys must be in frame order`);
      }
      for (const key of ks) {
        if (key.x !== undefined && !isNum(key.x) && typeof key.x !== 'string') {
          errors.push(`${tag} ${side} key x must be a number or an anchor`);
        }
      }
    }
  });
  if (shots.length && at !== data.frames) errors.push(`shots end at ${at}, frames is ${data.frames}`);

  const hits = Array.isArray(data.hits) ? data.hits : [];
  if (!hits.length) errors.push('hits is empty');
  let total = 0;
  let lastAt = -1;
  hits.forEach((h, i) => {
    if (!h || !isNum(h.at) || !isNum(h.dmg) || h.dmg <= 0) errors.push(`hits[${i}] needs at and dmg > 0`);
    else {
      total += h.dmg;
      if (h.at < 0 || h.at >= data.frames) errors.push(`hits[${i}] at ${h.at} is outside the timeline`);
      if (h.at < lastAt) errors.push(`hits[${i}] is out of order`);
      lastAt = h.at;
      const inShot = shots.some((s) => h.at >= s.from && h.at < s.to);
      if (shots.length && !inShot) errors.push(`hits[${i}] at ${h.at} is outside every shot`);
    }
    if (h && h.orb !== undefined && (!isNum(h.orb) || h.orb < 0 || h.orb > 7)) errors.push(`hits[${i}].orb must be 0 to 7`);
  });
  if (data.damage !== undefined && total !== data.damage) {
    errors.push(`hits add up to ${total}, but damage says ${data.damage}`);
  }

  const lines = Array.isArray(data.lines) ? data.lines : [];
  lines.forEach((l, i) => {
    if (!l || !isNum(l.at) || !l.text) errors.push(`lines[${i}] needs at and text`);
    else if (l.at < 0 || l.at >= data.frames) errors.push(`lines[${i}] at ${l.at} is outside the timeline`);
  });

  // Events: a subtitle event is a voice line (text, optional hold, voice id).
  const events = Array.isArray(data.events) ? data.events : [];
  events.forEach((e, i) => {
    if (!e || typeof e !== 'object') {
      errors.push(`events[${i}] must be an object`);
      return;
    }
    if (e.type === 'subtitle') {
      if (!isNum(e.at) || e.at < 0 || e.at >= data.frames) {
        errors.push(`events[${i}] subtitle at is outside the timeline`);
      }
      if (!e.text) errors.push(`events[${i}] subtitle needs text`);
      if (e.hold !== undefined && !isNum(e.hold)) errors.push(`events[${i}] hold must be a number`);
      if (e.voice !== undefined && typeof e.voice !== 'string') {
        errors.push(`events[${i}] voice must be a string id`);
      }
    }
  });
  if (data.freezeImmune !== undefined && (!isNum(data.freezeImmune) || data.freezeImmune < 0)) {
    errors.push('freezeImmune must be a number of 0 or more');
  }

  return { ok: errors.length === 0, errors, warnings, total };
}
