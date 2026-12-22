// Seeded AI round robin for Suika against every existing character.
// Writes docs/suika-balance.md with win rates, booze gauge usage, live Level 3
// results, damage per bar, move usage and the ordered tuning list. It does not
// change any game values.
//
//   node tools/suika-balance.mjs

import fs from 'node:fs';
import { makeSim, loadPack } from './headless.mjs';
import { AIInput } from '../src/ai.js';
import { TUNE, HEALTH_MAX } from '../src/config.js';
import { mulberry32 } from '../src/util.js';
import { trace } from '../src/debug.js';

const SUIKA = loadPack('suika');
const raw = JSON.parse(fs.readFileSync('characters/touhou/suika/character.json', 'utf8'));
const SUIKA_MAX_HP = Math.round(HEALTH_MAX * (raw.healthScale || 1));
const ROSTER = JSON.parse(fs.readFileSync('characters/index.json', 'utf8')).characters.filter((id) => id !== 'suika');
const SEEDS = [101, 211, 307, 401];
const FRAMES = 1800;
const LEVEL = 2;

const pad = (s, n) => String(s).padEnd(n);
const padl = (s, n) => String(s).padStart(n);
const pct = (x) => `${Math.round(x * 100)}%`;

// ------------------------------------------------------------------ one game

const TIER_IDS = ['sober', 'tipsy', 'drunk', 'blackout'];

function playGame(p1Pack, p2Pack, seed, opts = {}) {
  const g = makeSim(p1Pack, p2Pack, { seed });
  const a1 = new AIInput(g, g.p1, g.p2, LEVEL);
  const a2 = new AIInput(g, g.p2, g.p1, LEVEL);
  const me = opts.side === 'p2' ? g.p2 : g.p1;
  const other = me === g.p1 ? g.p2 : g.p1;
  const rec = {
    frames: 0, dealt: 0, taken: 0, hpLeft: 0, maxHp: 0, barsSpent: 0, meterGained: 0,
    timedOut: false, ended: false, won: false, drew: false, lowHpWin: false, untouchable: false,
    tierFrames: { sober: 0, tipsy: 0, drunk: 0, blackout: 0 },
    blackouts: 0, hiccupFrames: 0, dizzyFrames: 0,
    moves: {}, moveDmg: {}, moveHits: {}, hitsTaken: 0,
    superUse: {}, sp3Uses: 0, sp3Landed: 0, sp3Blocked: 0, sp3Shock: 0, sp3Miss: 0,
    sp3Breaks: 0, sp3Early: 0, sp3Absorbed: 0, sp3BaseSum: 0, sp3ReleaseSum: 0,
    react: {},
  };
  let prevMeter = me.meter;
  let prevMove = null;
  let prevTier = 'sober';
  let prevBlackout = false;
  let absMax = 0;
  const liveSeen = new Map();
  const sink = (kind, text) => {
    if (kind !== 'AI') return;
    const key = String(text).replace(/\(.*/, '').trim();
    rec.react[key] = (rec.react[key] || 0) + 1;
  };
  const prevSink = trace.sink;
  trace.sink = sink;

  for (let i = 0; i < FRAMES && g.mode === 'fight'; i++) {
    a1.update();
    a2.update();
    g.step(a1, a2);
    rec.frames++;

    // Meter income and super spending.
    if (me.meter < prevMeter - 50) rec.barsSpent += (prevMeter - me.meter) / 100;
    if (me.meter > prevMeter) rec.meterGained += me.meter - prevMeter;
    prevMeter = me.meter;

    // Move starts and damage sources.
    const mid = me.move && me.move.id;
    if (mid && mid !== prevMove) {
      const base = mid.split('@')[0];
      rec.moves[base] = (rec.moves[base] || 0) + 1;
      if (base.startsWith('SP')) rec.superUse[base.slice(0, 3)] = (rec.superUse[base.slice(0, 3)] || 0) + 1;
    }
    prevMove = mid;

    // Booze tiers, blackout, hiccups and dizzy frames.
    const blackout = me.blackoutTimer > 0;
    const tier = blackout ? 'blackout' : ((me.tierDef && me.tierDef()) || {}).id || 'sober';
    if (TIER_IDS.includes(tier)) rec.tierFrames[tier]++;
    if (blackout && !prevBlackout) rec.blackouts++;
    prevBlackout = blackout;
    prevTier = tier;
    if (me.state === 'hiccup') rec.hiccupFrames++;
    if (me.state === 'dizzy') rec.dizzyFrames++;

    // Live Level 3 tracking: absorb count while charging and the result once.
    if (me.liveSuperCharge) absMax = Math.max(absMax, me.liveSuperCharge.chargeAbsorbed || 0);
    for (const ls of g.liveSupers.items) {
      if (ls.owner !== me) continue;
      if (!liveSeen.has(ls)) liveSeen.set(ls, { result: null, seenFrame: i });
      const slot = liveSeen.get(ls);
      if (ls.phase === 'charge' && ls.chargeAbsorbed > 0) slot.absorbed = Math.max(slot.absorbed || 0, ls.chargeAbsorbed);
      if (ls.result && !slot.result) {
        slot.result = ls.result;
        slot.release = ls.releaseCharge;
        slot.def = ls.def;
      }
    }
    void prevTier;
  }
  // Anything that left the list without a result was broken or never resolved.
  for (const [ls, slot] of liveSeen) {
    if (!slot.result) {
      if (slot.absorbed >= 2) rec.sp3Early++;
      else rec.sp3Breaks++;
      rec.sp3Uses++;
      rec.sp3Absorbed = Math.max(rec.sp3Absorbed, slot.absorbed || 0);
    } else {
      rec.sp3Uses++;
      rec.sp3Absorbed = Math.max(rec.sp3Absorbed, slot.absorbed || 0);
      rec.sp3BaseSum += slot.result.base || 0;
      rec.sp3ReleaseSum += slot.release || 0;
      if (slot.result.blocked) rec.sp3Blocked++;
      else if (slot.result.hit) {
        rec.sp3Landed++;
        if (slot.result.shock) rec.sp3Shock++;
      } else rec.sp3Miss++;
      if (slot.def && slot.release < slot.def.maxCharge && slot.absorbed >= 2) rec.sp3Early++;
    }
    void ls;
  }
  trace.sink = prevSink;
  rec.sp3Absorbed = Math.max(rec.sp3Absorbed, absMax);

  for (const h of g.hits) {
    const base = String(h.move || 'echo').split('@')[0];
    const key = base === 'echo' ? 'SP3-echo' : base;
    if (h.side === me.side) {
      rec.moveHits[key] = (rec.moveHits[key] || 0) + 1;
      rec.moveDmg[key] = (rec.moveDmg[key] || 0) + h.dmg;
    } else {
      rec.hitsTaken++;
    }
  }

  rec.ended = !!g.ko;
  rec.timedOut = !g.ko;
  const won = g.ko ? g.ko.winner === me : g.mode === 'result' ? g.winner === me : me.health > other.health;
  const drew = !won && me.health === other.health;
  rec.won = won;
  rec.drew = drew && !won;
  rec.dealt = other.maxHealth - other.health;
  rec.taken = me.maxHealth - me.health;
  rec.hpLeft = me.health;
  rec.maxHp = me.maxHealth;
  if (won && me.health >= me.maxHealth * 0.8) rec.untouchable = true;
  if (won && me.health <= me.maxHealth * 0.25) rec.lowHpWin = true;
  return rec;
}

// ------------------------------------------------------------------ round robin

const rows = [];
const all = [];
for (const id of ROSTER) {
  const foe = loadPack(id);
  const row = { id, wins: 0, losses: 0, draws: 0, games: 0, recs: [] };
  for (const side of ['p1', 'p2']) {
    for (const seedBase of SEEDS) {
      const seed = seedBase + id.length * 31 + (side === 'p1' ? 0 : 7) * 13;
      Math.random = mulberry32(seed ^ 0x5eed);
      const p1 = side === 'p1' ? SUIKA : foe;
      const p2 = side === 'p1' ? foe : SUIKA;
      const rec = playGame(p1, p2, seed, { side });
      row.recs.push(rec);
      all.push(rec);
      row.games++;
      if (rec.won) row.wins++;
      else if (rec.drew) row.draws++;
      else row.losses++;
    }
  }
  rows.push(row);
  console.log(`${pad(id, 10)} ${row.wins}W-${row.losses}L-${row.draws}D (${pct(row.wins / row.games)})`);
}

const sum = (list, fn) => list.reduce((n, r) => n + fn(r), 0);
const avg = (list, fn) => (list.length ? sum(list, fn) / list.length : 0);
const totals = {
  games: all.length,
  wins: sum(all, (r) => (r.won ? 1 : 0)),
  losses: sum(all, (r) => (!r.won && !r.drew ? 1 : 0)),
  draws: sum(all, (r) => (r.drew ? 1 : 0)),
  frames: sum(all, (r) => r.frames),
  dealt: sum(all, (r) => r.dealt),
  taken: sum(all, (r) => r.taken),
  barsSpent: sum(all, (r) => r.barsSpent),
  meterGained: sum(all, (r) => r.meterGained),
  timeOuts: sum(all, (r) => (r.timedOut ? 1 : 0)),
  hitsTaken: sum(all, (r) => r.hitsTaken),
  untouchable: sum(all, (r) => (r.untouchable ? 1 : 0)),
  lowHpWins: sum(all, (r) => (r.lowHpWin ? 1 : 0)),
  blackouts: sum(all, (r) => r.blackouts),
  hiccupFrames: sum(all, (r) => r.hiccupFrames),
  dizzyFrames: sum(all, (r) => r.dizzyFrames),
  tierFrames: { sober: 0, tipsy: 0, drunk: 0, blackout: 0 },
  sp3Uses: sum(all, (r) => r.sp3Uses),
  sp3Landed: sum(all, (r) => r.sp3Landed),
  sp3Blocked: sum(all, (r) => r.sp3Blocked),
  sp3Shock: sum(all, (r) => r.sp3Shock),
  sp3Miss: sum(all, (r) => r.sp3Miss),
  sp3Breaks: sum(all, (r) => r.sp3Breaks),
  sp3Early: sum(all, (r) => r.sp3Early),
  sp3BaseSum: sum(all, (r) => r.sp3BaseSum),
  sp3ReleaseSum: sum(all, (r) => r.sp3ReleaseSum),
  moves: {},
  moveDmg: {},
  moveHits: {},
  superUse: {},
  react: {},
};
for (const r of all) {
  for (const k of TIER_IDS) totals.tierFrames[k] += r.tierFrames[k] || 0;
  for (const [k, v] of Object.entries(r.moves)) totals.moves[k] = (totals.moves[k] || 0) + v;
  for (const [k, v] of Object.entries(r.moveDmg)) totals.moveDmg[k] = (totals.moveDmg[k] || 0) + v;
  for (const [k, v] of Object.entries(r.moveHits)) totals.moveHits[k] = (totals.moveHits[k] || 0) + v;
  for (const [k, v] of Object.entries(r.superUse)) totals.superUse[k] = (totals.superUse[k] || 0) + v;
  for (const [k, v] of Object.entries(r.react)) totals.react[k] = (totals.react[k] || 0) + v;
}
const overall = totals.wins / totals.games;
const winShare = totals.wins || 1;
const untouchShare = totals.untouchable / winShare;
const avgDealt = totals.dealt / totals.games;
const avgTaken = totals.taken / totals.games;
const avgTakenPct = totals.taken / (totals.games * SUIKA_MAX_HP);
const avgHitsTaken = totals.hitsTaken / totals.games;
const avgLen = totals.frames / totals.games / 60;
const timeOutShare = totals.timeOuts / totals.games;
const tierShare = {};
for (const k of TIER_IDS) tierShare[k] = totals.tierFrames[k] / Math.max(1, totals.frames);
const barsEarned = totals.meterGained / 100;
const barsSpent = totals.barsSpent;
const dmgPerBar = barsEarned > 0 ? totals.dealt / barsEarned : 0;

// ------------------------------------------------------------------ damage per bar

const sp1Raw = SUIKA.moves.SP1.hits.reduce((n, h) => n + (h.dmg || 0), 0);
const sp3Raw = SUIKA.moves.SP3.liveSuper.maxDamage;
const barRows = [
  { name: 'SP1 DRUNKEN FURY', raw: sp1Raw, bars: 1, alt: `${SUIKA.moves.SP1.hits.length} hits x ${SUIKA.moves.SP1.hits[0].dmg}`, uses: totals.superUse.SP1 || 0, landed: totals.moveDmg.SP1 || 0 },
  { name: 'SP2 TRIPLE QUAKE', raw: 3 * 60, bars: 2, alt: '3 waves/pillars, up to 3 x 60', uses: totals.superUse.SP2 || 0, landed: totals.moveDmg.SP2 || 0 },
  { name: 'SP3 BANQUET OF SPIRITS', raw: sp3Raw, bars: 3, alt: `live Level 3, charge-scaled ${SUIKA.moves.SP3.liveSuper.minDamage}-${sp3Raw}`, uses: totals.superUse.SP3 || 0, landed: totals.sp3BaseSum || 0 },
];

// ------------------------------------------------------------------ mobility / durability

const indexIds = JSON.parse(fs.readFileSync('characters/index.json', 'utf8')).characters;
const statRows = indexIds.map((id) => {
  const p = loadPack(id);
  const s = p.stats || {};
  return {
    id,
    hp: Math.round(HEALTH_MAX * (p.healthScale || (s.healthScale === undefined ? 1 : s.healthScale))),
    walk: (s.walk === undefined ? 1 : s.walk) * TUNE.walkFwd,
    walkBack: (s.walkBack === undefined ? (s.walk === undefined ? 1 : s.walk) : s.walkBack) * TUNE.walkBack,
    dash: (s.dash === undefined ? 1 : s.dash) * TUNE.dashSpeed,
    jump: s.jump === undefined ? 1 : s.jump,
    airJumps: s.airJumps === undefined ? (p.airJumps === undefined ? 1 : p.airJumps) : s.airJumps,
    hurtW: 30 * (s.hurtWidthScale === undefined ? (s.hurtboxScale === undefined ? 1 : s.hurtboxScale) : s.hurtWidthScale * (s.hurtboxScale === undefined ? 1 : s.hurtboxScale)),
    fall: s.fallGravityMul === undefined ? 1 : s.fallGravityMul,
  };
});

// ------------------------------------------------------------------ SP3 probe (full meter at start)

// The 30 s rounds rarely fund 3 bars, so this probe gives Suika 300 meter at
// the bell. Everything else (AI, values, clock) is the same as the main run.
const sp3Rows = [];
const sp3 = { uses: 0, landed: 0, blocked: 0, shock: 0, miss: 0, breaks: 0, early: 0, ringRuns: 0, ringJumps: 0, chargeHits: 0, wins: 0, games: 0 };
for (const id of ROSTER) {
  const foe = loadPack(id);
  const row = { id, uses: 0, landed: 0, blocked: 0, shock: 0, miss: 0, breaks: 0, early: 0, ringRuns: 0, ringJumps: 0, chargeHits: 0, wins: 0, games: 0 };
  for (const side of ['p1', 'p2']) {
    for (const seedBase of [SEEDS[0], SEEDS[2]]) {
      const seed = seedBase + 71 + id.length * 17 + (side === 'p1' ? 0 : 3);
      Math.random = mulberry32(seed ^ 0x5eed);
      const g = makeSim(side === 'p1' ? SUIKA : foe, side === 'p1' ? foe : SUIKA, { seed });
      const a1 = new AIInput(g, g.p1, g.p2, LEVEL);
      const a2 = new AIInput(g, g.p2, g.p1, LEVEL);
      const me = side === 'p1' ? g.p1 : g.p2;
      const other = side === 'p1' ? g.p2 : g.p1;
      me.meter = 300;
      let cast = false;
      const logs = {};
      const prevSink = trace.sink;
      trace.sink = (k, t) => {
        if (k !== 'AI') return;
        const key = String(t).replace(/\(.*/, '').trim();
        logs[key] = (logs[key] || 0) + 1;
      };
      const seen = new Map();
      for (let i = 0; i < 1500 && g.mode === 'fight'; i++) {
        a1.update();
        a2.update();
        // Scripted cast: the same call the fighter makes for SUPER + H, so the
        // opponent AI sees a real live Level 3 and answers with its own reads.
        if (!cast && i >= 4 && !g.liveSupers.items.length && me.meter >= 300 && me.state === 'idle') {
          cast = true;
          me.useSuper(3, other, g);
        }
        g.step(a1, a2);
        for (const ls of g.liveSupers.items) {
          if (ls.owner !== me) continue;
          if (!seen.has(ls)) seen.set(ls, { result: null, absorbed: ls.chargeAbsorbed || 0 });
          const slot = seen.get(ls);
          if (ls.phase === 'charge') slot.absorbed = Math.max(slot.absorbed, ls.chargeAbsorbed || 0);
          if (ls.result) slot.result = ls.result;
        }
      }
      trace.sink = prevSink;
      for (const [ls, slot] of seen) {
        if (ls.owner !== me) continue;
        row.uses++;
        if (slot.result) {
          if (slot.result.blocked) row.blocked++;
          else if (slot.result.hit) {
            row.landed++;
            if (slot.result.shock) row.shock++;
          } else row.miss++;
        } else if ((slot.absorbed || 0) >= 2) row.early++;
        else row.breaks++;
      }
      row.ringRuns += logs['LIVE SUPER RING - RUN OUT'] || 0;
      row.ringJumps += logs['LIVE SUPER RING - JUMP OUT'] || 0;
      row.chargeHits += (logs['ATTACK THE LIVE SUPER CHARGE'] || 0) + (logs['LIVE SUPER CHARGE - COMMAND THROW'] || 0);
      if (me.health > other.health) row.wins++;
      row.games++;
    }
  }
  for (const k of Object.keys(sp3)) sp3[k] += row[k] || 0;
  sp3Rows.push(row);
  console.log(`SP3 probe ${pad(id, 10)} starts ${row.uses} landed ${row.landed} blocked ${row.blocked} shock ${row.shock} miss ${row.miss} broke ${row.breaks} early ${row.early} ringRuns ${row.ringRuns} ringJumps ${row.ringJumps} chargeHits ${row.chargeHits}`);
}
const sp3ResolvedAll = sp3.landed + sp3.blocked + sp3.miss;
const sp3BrokenShare = sp3.uses ? (sp3.breaks + sp3.early) / sp3.uses : 0;

// ------------------------------------------------------------------ tuning (proposed only)

const tuning = [];
const add = (impact, area, evidence, change) => tuning.push({ impact, area, evidence, change });
const sp3BlockedShare = sp3ResolvedAll ? sp3.blocked / sp3ResolvedAll : 0;
const sp3EscapeShare = sp3ResolvedAll ? sp3.miss / sp3ResolvedAll : 0;
const throwDmg = totals.moveDmg['236S'] || 0;
const stompDmg = ['214S1', '214S2', '214S3', 'jS'].reduce((n, k) => n + (totals.moveDmg[k] || 0), 0);
const sp1Dmg = totals.moveDmg.SP1 || 0;
const sp2Dmg = totals.moveDmg.SP2 || 0;
const sp3Dmg = totals.sp3BaseSum || 0;
const normalDmg = totals.dealt - throwDmg - stompDmg - sp1Dmg - sp2Dmg - sp3Dmg;
const totalDmg = Math.max(1, totals.dealt);
const swigs = totals.moves['412S'] || 0;
const highTierShare = tierShare.tipsy + tierShare.drunk;
const react = totals.react;
const sumReact = (re) => Object.entries(react).filter(([k]) => re.test(k)).reduce((n, [, v]) => n + v, 0);

const waveDmg = [
  raw.moves.jS && raw.moves.jS.landWave ? raw.moves.jS.landWave.dmg : 0,
  ...['214S1', '214S2', '214S3'].map((id) => {
    const ev = (raw.moves[id].events || []).find((e) => e.wave);
    return ev ? ev.wave.dmg : 0;
  }),
];
const waveRangeTxt = [
  raw.moves.jS && raw.moves.jS.landWave ? raw.moves.jS.landWave.range : 0,
  ...['214S1', '214S2', '214S3'].map((id) => {
    const ev = (raw.moves[id].events || []).find((e) => e.wave);
    return ev ? ev.wave.range : 0;
  }),
].join('/');
const parts = [
  { id: 'stomps', dmg: stompDmg, label: `stomp jS + 214S1-3 (wave dmg ${waveDmg.join('/')})`, trim: `cut the stomp wave damage first (jS ${waveDmg[0]} / 214S1 ${waveDmg[1]} / 214S2 ${waveDmg[2]} / 214S3 ${waveDmg[3]}) or shrink the TIPSY/DRUNK wave range bonus (waveRangeMul ${raw.resource.tiers[2].waveRangeMul})` },
  { id: 'throw', dmg: throwDmg, label: 'command grab 236S', trim: `cut 236S damage ${SUIKA.moves['236S'].dmg} -> 110-115 or its range ${SUIKA.moves['236S'].throw.range}` },
  { id: 'normals', dmg: normalDmg, label: 'normals and drive moves', trim: `trim 5H (${SUIKA.moves['5H'].dmg}) or 2H (${SUIKA.moves['2H'].dmg}) damage by about 10%` },
  { id: 'SP1', dmg: sp1Dmg, label: 'SP1', trim: `cut SP1 total (${sp1Raw})` },
  { id: 'SP2', dmg: sp2Dmg, label: 'SP2', trim: 'cut SP2 waves' },
  { id: 'SP3', dmg: sp3Dmg, label: 'SP3', trim: `cut SP3 max charge ${sp3Raw} -> 270-280` },
].sort((a, b) => b.dmg - a.dmg);
const topPart = parts[0];
if (overall > 0.55) {
  add('HIGH', 'Overall win rate high',
    `Overall win rate ${pct(overall)} (${totals.wins}W-${totals.losses}L-${totals.draws}D in ${totals.games} games); average damage dealt ${Math.round(avgDealt)} vs ${Math.round(avgTaken)} taken; ${totals.timeOuts} of ${totals.games} games (${pct(timeOutShare)}) go to time. The top damage source is ${topPart.label} at ${pct(topPart.dmg / totalDmg)} (${Math.round(topPart.dmg)} of ${Math.round(totalDmg)}).`,
    `Trim the top source, not her health: ${topPart.trim}. Then re-run this report.`);
} else if (overall < 0.45) {
  add('HIGH', 'Overall win rate low',
    `Overall win rate ${pct(overall)}; average damage dealt ${Math.round(avgDealt)} vs ${Math.round(avgTaken)} taken; ${new Set(rows.filter((r) => r.losses > r.wins).map((r) => r.id)).size} losing matchups.`,
    `If she underperforms, the first lever is her slow walk (now ${statRows.find((r) => r.id === 'suika').walk.toFixed(2)} px/frame) or the high-tier damage bonus, not her health. Re-check after the tier bonuses are confirmed in play.`);
} else {
  add('LOW', 'Overall win rate in band',
    `Overall win rate ${pct(overall)} sits in the 45-55% band; average damage dealt ${Math.round(avgDealt)} vs ${Math.round(avgTaken)} taken over ${avgLen.toFixed(1)} s games.`,
    'No change needed for the headline number. Work down the list for the specific levers.');
}

if (highTierShare < 0.25) {
  add('HIGH', 'Booze tiers rarely reached',
    `TIPSY+DRUNK uptime is only ${pct(highTierShare)} of frames (SOBER ${pct(tierShare.sober)}, TIPSY ${pct(tierShare.tipsy)}, DRUNK ${pct(tierShare.drunk)}, BLACKOUT ${pct(tierShare.blackout)}); the CPU pressed SWIG ${swigs} times in ${totals.games} games (${(swigs / totals.games).toFixed(1)} per game) and blacked out ${totals.blackouts} times with ${totals.hiccupFrames} hiccup frames.`,
    `Booze comes too slowly to enjoy the tiers. Consider raising the gain move from +${raw.moves['412S'].resourceGain} to +70, or lower TIPSY/DRUNK to 80/160, or raise the hit gains (normal hit +${raw.resource.gain.onNormalHit}, attack blocked +${raw.resource.gain.onAttackBlocked}). Re-run after one change.`);
} else if (tierShare.blackout > 0.02 || totals.blackouts > totals.games * 0.35) {
  add('MEDIUM', 'Blackout too frequent',
    `BLACKOUT uptime ${pct(tierShare.blackout)} (${totals.blackouts} blackouts, ${(totals.blackouts / totals.games).toFixed(2)} per game) and ${totals.dizzyFrames} dizzy frames; TIPSY+DRUNK ${pct(highTierShare)}.`,
    `Blackout is punishing enough. If it fires too often, cut the top-tier hit gain cap or raise the safe ceiling the CPU keeps (currently it stops SWIG at ${raw.resource.max - raw.moves['412S'].resourceGain} booze), not the tier damage bonus.`);
} else {
  add('LOW', 'Booze tiers reachable',
    `TIPSY+DRUNK uptime ${pct(highTierShare)} (SOBER ${pct(tierShare.sober)}, TIPSY ${pct(tierShare.tipsy)}, DRUNK ${pct(tierShare.drunk)}); ${totals.blackouts} blackouts in ${totals.games} games, ${totals.dizzyFrames} dizzy frames, ${totals.hiccupFrames} hiccup frames, ${swigs} SWIGs.`,
    'The tier curve is doing its job in AI play; no gauge change proposed.');
}

if (sp3.uses > 0 && sp3BrokenShare > 0.35) {
  add('HIGH', 'SP3 charge is easy to break',
    `Full-meter probe: SP3 started ${sp3.uses} times; ${sp3.breaks} broke during the charge and ${sp3.early} released early after armor hits (${pct(sp3BrokenShare)} combined), ${sp3.landed} landed, ${sp3.blocked} blocked, ${sp3.shock} shockwave only, ${sp3.miss} missed. Foe AI attacked the charge ${sp3.chargeHits} times.`,
    `The two-hit armor is thin for a rooted charge. Consider 3 armor hits (liveSuper.armorHits ${raw.moves.SP3.liveSuper.armorHits} -> 3), or 1.25x armor bonus per absorbed hit, or shorten the min charge ${raw.moves.SP3.liveSuper.minCharge} -> 80 so an early release is a real option. Do not touch the damage first.`);
} else if (sp3.uses > 0) {
  add('MEDIUM', 'SP3 landing, block and escape rates',
    `Full-meter probe: SP3 started ${sp3.uses} times; ${sp3.landed} landed (${sp3.shock} shockwave only), ${sp3.blocked} blocked (${pct(sp3BlockedShare)} of resolved), ${sp3.miss} missed (${pct(sp3EscapeShare)} of resolved), ${sp3.breaks} broken, ${sp3.early} early releases. Foe AI ran out of the ring ${sp3.ringRuns} times, hopped out ${sp3.ringJumps} times and hit the charge ${sp3.chargeHits} times.`,
    (() => {
      const lv = raw.moves.SP3.liveSuper;
      const next = lv.lockFrames > 18
        ? `shorten lockFrames ${lv.lockFrames} -> ${lv.lockFrames - 6}`
        : `raise shockMul ${lv.shockMul} -> ${(lv.shockMul + 0.1).toFixed(1)}`;
      return `A ${lv.trackFrames + lv.lockFrames}-frame lock (${lv.trackFrames} track + ${lv.lockFrames} lock) lets the foe leave or hop clear; a blocked blast costs 15% chip and 60 guard. If you want more hits, ${next}, not the base damage.`;
    })());
}

if (sp3Dmg / totalDmg < 0.05 && sp3.uses > 0) {
  add('MEDIUM', 'SP3 share of total damage',
    `In the main 30 s run SP3 is ${pct(sp3Dmg / totalDmg)} of her damage (${Math.round(sp3Dmg)} of ${Math.round(totalDmg)}) from ${totals.superUse.SP3 || 0} starts because 3 bars rarely fill in one round (${barsEarned.toFixed(1)} bars earned over ${totals.games} games); the full-meter probe shows what it does when cast.`,
    `The Level 3 is a once-a-round moment, not the game plan. If it should land more, fix the charge and lock windows above before its 300 damage.`);
}
if (throwDmg / totalDmg > 0.35) {
  add('HIGH', 'Command grab carries the damage',
    `236S is ${pct(throwDmg / totalDmg)} of all damage (${Math.round(throwDmg)} over ${totals.moveHits['236S'] || 0} hits, ${(totals.moves['236S'] || 0)} starts). Stomp waves ${pct(stompDmg / totalDmg)}, normals ${pct(normalDmg / totalDmg)}, SP1 ${pct(sp1Dmg / totalDmg)}, SP2 ${pct(sp2Dmg / totalDmg)}, SP3 ${pct(sp3Dmg / totalDmg)}. Foe AI teched ${sumReact(/^THROW TECH$/) + 0} times and hopped out ${sumReact(/JUMP OUT OF THROW RANGE/)} times.`,
    `Ogre Hurl at ${SUIKA.moves['236S'].dmg} is the whole kit. Consider ${SUIKA.moves['236S'].dmg} -> 120 and putting 10 damage back into 2H (${SUIKA.moves['2H'].dmg}) or SP1 (${sp1Raw} total), then re-run.`);
} else if (stompDmg / totalDmg < 0.08) {
  add('LOW', 'Stomps stay low (intended)',
    `Stomp chain damage (jS + 214S1-3) is ${pct(stompDmg / totalDmg)} (${Math.round(stompDmg)}), ${totals.moves['214S1'] || 0} starts, while 236S is ${pct(throwDmg / totalDmg)}. CPU stomps ${(react['STOMP AT DISTANT FOE'] || 0) + (react['STOMP AT LANDING FOE'] || 0)} times per run.`,
    `Stomp waves are short (${waveRangeTxt} px base) because the down special was toned down on purpose: the chain can no longer restart inside its last stage, and its damage, guard damage and recovery were cut. Low stomp damage is expected, so do not widen the wave range, raise the wave damage or extend the chain window. No change proposed.`);
} else {
  add('LOW', 'Damage spread',
    `236S ${pct(throwDmg / totalDmg)}, stomps ${pct(stompDmg / totalDmg)}, normals ${pct(normalDmg / totalDmg)}, SP1 ${pct(sp1Dmg / totalDmg)}, SP2 ${pct(sp2Dmg / totalDmg)}, SP3 ${pct(sp3Dmg / totalDmg)}.`,
    'No single move dominates; no change proposed.');
}

if (totals.timeOuts / totals.games > 0.25 && overall > 0.55) {
  add('MEDIUM', 'Long games / health-edged rounds',
    `${totals.timeOuts} of ${totals.games} games (${pct(timeOutShare)}) hit the ${Math.round(FRAMES / 60)} s simulation cap (${FRAMES} frames; the round clock is longer); average game ${avgLen.toFixed(1)} s. Her health (${Math.round(HEALTH_MAX * raw.healthScale)}) keeps her in rounds she would otherwise lose.`,
    `If long games feel bad, trim the win-by-health edge first: healthScale ${raw.healthScale} -> ${(raw.healthScale - 0.05).toFixed(2)}, not her damage.`);
}
if (avgTakenPct < 0.45) {
  add('LOW', 'Durability',
    `She takes ${Math.round(avgTaken)} damage per game (${pct(avgTakenPct)} of her ${SUIKA_MAX_HP} HP) over ${avgHitsTaken.toFixed(1)} hits; ${totals.untouchable} of ${totals.wins} wins (${pct(untouchShare)}) end at 80%+ health.`,
    'The big health pool is clearly doing its job; watch it after any damage cut so she does not become a wall.');
} else {
  add('LOW', 'Durability',
    `She takes ${Math.round(avgTaken)} damage per game (${pct(avgTakenPct)} of her ${SUIKA_MAX_HP} HP) over ${avgHitsTaken.toFixed(1)} hits; ${totals.untouchable} of ${totals.wins} wins (${pct(untouchShare)}) end at 80%+ health.`,
    'In line with a grappler who has to walk in; no change proposed.');
}
const opponentTechs = (react['THROW TECH'] || 0);
const opponentHops = react['JUMP OUT OF THROW RANGE'] || 0;
const opponentRing = (react['LIVE SUPER RING - RUN OUT'] || 0) + (react['LIVE SUPER RING - JUMP OUT'] || 0);
const opponentCharge = (react['ATTACK THE LIVE SUPER CHARGE'] || 0) + (react['LIVE SUPER CHARGE - COMMAND THROW'] || 0);
if (opponentTechs + opponentHops + opponentRing + opponentCharge === 0) {
  add('MEDIUM', 'Opponent CPU shows no counterplay',
    `Foe AI never teched, hopped, ran from the ring or attacked the charge across ${totals.games} games.`,
    'Check the AI reads in src/ai.js before trusting any of these numbers.');
} else {
  add('LOW', 'Opponent CPU counterplay',
    `Foe AI teched ${opponentTechs} throws, hopped out of ${opponentHops} throws, left the ring ${opponentRing} times, hit the charge ${opponentCharge} times and punished ${react['PUNISH WHIFFED SPECIAL'] || 0} whiffs.`,
    'The counterplay is live; no change proposed.');
}

const impactRank = { HIGH: 0, MEDIUM: 1, LOW: 2 };
tuning.sort((a, b) => impactRank[a.impact] - impactRank[b.impact]);

// ------------------------------------------------------------------ markdown

const now = new Date().toISOString().slice(0, 10);
const md = [];
md.push('# Suika Ibuki - balance report');
md.push('');
md.push(`Generated by \`tools/suika-balance.mjs\` on ${now}. Seeded AI level ${LEVEL}, ${FRAMES} frames per game (the 99 s round clock is longer; the sim stops at ${FRAMES} frames = ${Math.round(FRAMES / 60)} s), seeds ${SEEDS.join(', ')}, both sides, ${totals.games} games. **No game values were changed by this run.**`);
md.push('');
md.push('## Win rate vs existing roster');
md.push('');
md.push('| Foe | W-L-D | Win % | Avg dealt | Avg taken | Avg HP left | Time-outs | Avg length |');
md.push('|---|---|---:|---:|---:|---:|---:|---:|');
for (const row of rows) {
  md.push(`| ${row.id} | ${row.wins}-${row.losses}-${row.draws} | ${pct(row.wins / row.games)} | ${Math.round(avg(row.recs, (r) => r.dealt))} | ${Math.round(avg(row.recs, (r) => r.taken))} | ${Math.round(avg(row.recs, (r) => r.hpLeft))} | ${sum(row.recs, (r) => (r.timedOut ? 1 : 0))} | ${(avg(row.recs, (r) => r.frames) / 60).toFixed(1)} s |`);
}
md.push('');
md.push(`**Overall: ${totals.wins}W-${totals.losses}L-${totals.draws}D (${pct(overall)} win rate) over ${totals.games} games.** Average game ${avgLen.toFixed(1)} s, ${totals.timeOuts} games (${pct(timeOutShare)}) reach the ${Math.round(FRAMES / 60)} s simulation cap without a KO. Average damage dealt ${Math.round(avgDealt)}, taken ${Math.round(avgTaken)} (${pct(avgTakenPct)} of her ${SUIKA_MAX_HP} HP) over ${avgHitsTaken.toFixed(1)} hits taken. ${totals.untouchable} of ${totals.wins} wins (${pct(untouchShare)}) end at 80%+ health, ${totals.lowHpWins} wins (${pct(totals.lowHpWins / winShare)}) come from 25% health or less.`);
md.push('');
md.push('## Booze gauge and tiers');
md.push('');
md.push('| Tier | Frame share |');
md.push('|---|---:|');
for (const k of TIER_IDS) md.push(`| ${k.toUpperCase()} | ${pct(tierShare[k])} |`);
md.push('');
md.push(`TIPSY+DRUNK uptime ${pct(highTierShare)}. SWIG (412S) started ${swigs} times (${(swigs / totals.games).toFixed(1)} per game); blackouts ${totals.blackouts} (${(totals.blackouts / totals.games).toFixed(2)} per game), dizzy frames ${totals.dizzyFrames}, hiccup frames ${totals.hiccupFrames}.`);
md.push('');
md.push('## Supers and damage per bar');
md.push('');
md.push('| Super | Raw max damage | Bars | Raw per bar | Notes | AI starts | AI landed damage | Landed per start |');
md.push('|---|---:|---:|---:|---|---:|---:|---:|');
for (const b of barRows) {
  md.push(`| ${b.name} | ${b.raw} | ${b.bars} | ${(b.raw / b.bars).toFixed(1)} | ${b.alt} | ${b.uses} | ${b.landed} | ${b.uses ? (b.landed / b.uses).toFixed(1) : '-'} |`);
}
md.push(`| **meter income** | - | - | **${dmgPerBar.toFixed(1)}** | total damage / bar of meter earned (${barsEarned.toFixed(1)} bars earned over ${totals.games} games, ${barsSpent} bars spent) | - | - | - |`);
md.push('');
md.push(`SP1 burns 25 booze (loss.onSuper) and its raw ${sp1Raw} assumes all ${SUIKA.moves.SP1.hits.length} hits connect; SP2's raw counts 3 wave/pillar hits; SP3 is the live Level 3 and does not burn booze.`);
md.push('');
md.push('## Live Level 3 (SP3) results');
md.push('');
md.push(`Main run (30 s rounds): ${totals.superUse.SP3 || 0} SP3 starts (${barsEarned.toFixed(1)} bars earned over ${totals.games} games, so 3 bars are rarely reached before the cap), ${totals.sp3Uses ? '' : 'none cast'}.`);
md.push('');
md.push(`Full-meter probe (Suika starts each game with 300 meter; ${sp3.games} games, ${sp3.wins} wins): ${sp3.uses} starts, ${sp3.landed} landed (${sp3.shock} only in the shockwave), ${sp3.blocked} blocked, ${sp3.miss} missed, ${sp3.breaks} broke during the charge, ${sp3.early} early releases.`);
md.push('');
md.push('| Foe | Starts | Landed | Blocked | Shock only | Missed | Broke | Early | Ring runs | Ring hops | Charge hits |');
md.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
for (const r of sp3Rows) md.push(`| ${r.id} | ${r.uses} | ${r.landed} | ${r.blocked} | ${r.shock} | ${r.miss} | ${r.breaks} | ${r.early} | ${r.ringRuns} | ${r.ringJumps} | ${r.chargeHits} |`);
md.push('');
md.push(`For an SP3 hit, the live-super result records the base damage (150-300 by release charge); a blocked blast deals 15% chip and 60 guard damage, a grounded foe within 180 px takes ${Math.round(raw.moves.SP3.liveSuper.shockMul * 100)}% as a shockwave, and a foe above y 100 at impact takes nothing.`);
md.push('');
md.push('## Move usage and damage (Suika side)');
md.push('');
md.push('| Move | Starts | Hits | Damage | Share of damage |');
md.push('|---|---:|---:|---:|---:|');
const moveKeys = Object.keys(totals.moves).sort((a, b) => (totals.moveDmg[b] || 0) - (totals.moveDmg[a] || 0) || (totals.moves[b] || 0) - (totals.moves[a] || 0));
for (const k of moveKeys) {
  md.push(`| ${k} | ${totals.moves[k] || 0} | ${totals.moveHits[k] || 0} | ${Math.round(totals.moveDmg[k] || 0)} | ${pct((totals.moveDmg[k] || 0) / totalDmg)} |`);
}
md.push(`| **total** | - | ${sum(all, (r) => r.hitsTaken) ? '-' : '-'} | **${Math.round(totals.dealt)}** | 100% |`);
md.push('');
md.push('SP3-echo is the live Level 3 impact recorded through the normal hit log; SP3 rows in the super table come from the live-super result, so the two are not double counted.');
md.push('');
md.push('## Mobility and durability vs the roster');
md.push('');
md.push('| Character | HP | Walk | Back walk | Dash | Jump scale | Air jumps | Hurtbox width | Fall gravity |');
md.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|');
for (const r of statRows) {
  const mark = r.id === 'suika' ? ' **' : '';
  md.push(`| ${r.id}${mark} | ${r.hp} | ${r.walk.toFixed(2)} | ${r.walkBack.toFixed(2)} | ${r.dash.toFixed(2)} | ${r.jump.toFixed(2)} | ${r.airJumps} | ${r.hurtW.toFixed(1)} | ${r.fall.toFixed(2)} |`);
}
md.push('');
md.push('## AI reaction counts (all AI sides, main run)');
md.push('');
md.push('| Reaction | Count |');
md.push('|---|---:|');
const reactKeys = Object.keys(react).filter((k) => /THROW TECH|JUMP OUT|RING - |ATTACK THE LIVE SUPER CHARGE|COMMAND THROW|PUNISH WHIFFED|SWIG|STOMP|COMMAND GRAB|LIVE SUPER LEVEL 3|EARLY RELEASE/.test(k)).sort();
for (const k of reactKeys) md.push(`| ${k} | ${react[k]} |`);
md.push('');
md.push('## Ordered tuning list (proposed only, not applied)');
md.push('');
md.push('| Impact | Area | Evidence | Proposed change |');
md.push('|---|---|---|---|');
for (const t of tuning) md.push(`| ${t.impact} | ${t.area} | ${t.evidence} | ${t.change} |`);
md.push('');
fs.writeFileSync('docs/suika-balance.md', md.join('\n'));

console.log('\n== TUNING LIST (proposed only) ==');
for (const t of tuning) console.log(`[${t.impact}] ${t.area}\n  ${t.evidence}\n  -> ${t.change}`);
console.log(`\nwrote docs/suika-balance.md (${totals.games} games, overall ${pct(overall)})`);
