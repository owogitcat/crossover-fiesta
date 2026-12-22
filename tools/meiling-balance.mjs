// Seeded AI round robin for Meiling against every existing character.
// Writes docs/meiling-balance.md with win rates, damage per bar, usage
// stats, and the ordered tuning list. Does not change any game values.
//
//   node tools/meiling-balance.mjs

import fs from 'node:fs';
import { makeSim, loadPack } from './headless.mjs';
import { AIInput } from '../src/ai.js';
import { buildMoveset } from '../src/moves.js';
import { mulberry32 } from '../src/util.js';

const MEILING = loadPack('meiling');
const raw = JSON.parse(fs.readFileSync('characters/touhou/meiling/character.json', 'utf8'));
const moves = buildMoveset(raw.moves);
const ROSTER = JSON.parse(fs.readFileSync('characters/index.json', 'utf8')).characters.filter((id) => id !== 'meiling');
const SEEDS = [101, 211, 307];
const FRAMES = 1800;
const LEVEL = 2;

const pad = (s, n) => String(s).padEnd(n);
const padl = (s, n) => String(s).padStart(n);
const pct = (x) => `${Math.round(x * 100)}%`;

const superRaw = {
  SP1: (moves.SP1.hits || []).reduce((n, h) => n + h.dmg, 0) + (moves.SP1.projectile ? moves.SP1.projectile.dmg : 0),
  SP2: (moves.SP2.hits || []).reduce((n, h) => n + h.dmg, 0),
  SP3: 300, // cinematic total from the shot data
};
const superBars = { SP1: 1, SP2: 2, SP3: 3 };

const rows = [];
const totals = {
  games: 0, wins: 0, losses: 0, draws: 0, frames: 0,
  dealt: 0, taken: 0, barsSpent: 0, superDealt: 0,
  crane: 0, tigerFrames: 0, qiFull: 0, qiSum: 0, samples: 0,
  moveUse: {}, superUse: { SP1: 0, SP2: 0, SP3: 0 }, superHits: { SP1: 0, SP2: 0, SP3: 0 },
};

for (const id of ROSTER) {
  const foe = loadPack(id);
  const row = { id, wins: 0, losses: 0, draws: 0, games: 0, frames: 0, dealt: 0, taken: 0, barsSpent: 0, superDealt: 0, superHits: { SP1: 0, SP2: 0, SP3: 0 } };
  for (const side of ['p1', 'p2']) {
    for (let n = 0; n < SEEDS.length; n++) {
      const p1 = side === 'p1' ? MEILING : foe;
      const p2 = side === 'p1' ? foe : MEILING;
      const seed = SEEDS[n] + id.length * 31 + (side === 'p1' ? 0 : 7) * 13;
      Math.random = mulberry32(seed ^ 0x5eed);
      const g = makeSim(p1, p2, { seed });
      const a1 = new AIInput(g, g.p1, g.p2, LEVEL);
      const a2 = new AIInput(g, g.p2, g.p1, LEVEL);
      const me = side === 'p1' ? g.p1 : g.p2;
      const other = side === 'p1' ? g.p2 : g.p1;
      let prevMeter = me.meter;
      let prevMove = null;
      let frames = 0;
      const local = { superHits: { SP1: 0, SP2: 0, SP3: 0 }, superDealt: 0, barsSpent: 0, moves: {} };
      for (let i = 0; i < FRAMES && !g.ended; i++) {
        a1.update();
        a2.update();
        g.step(a1, a2);
        frames++;
        if (me.meter < prevMeter - 50) local.barsSpent += (prevMeter - me.meter) / 100;
        prevMeter = me.meter;
        const mid = me.move && me.move.id;
        if (mid && mid !== prevMove) local.moves[mid.split('@')[0]] = (local.moves[mid.split('@')[0]] || 0) + 1;
        prevMove = mid;
        if (me.stance === 'tiger') totals.tigerFrames++;
        else totals.crane++;
        if (me.resource >= 100) totals.qiFull++;
        totals.qiSum += me.resource;
        totals.samples++;
      }
      const won = g.ko ? g.ko.winner === me : me.health > other.health;
      const drew = !g.ko && me.health === other.health;
      if (drew) { row.draws++; totals.draws++; }
      else if (won) { row.wins++; totals.wins++; }
      else { row.losses++; totals.losses++; }
      row.games++;
      row.frames += frames;
      const dealt = other.maxHealth - other.health;
      const taken = me.maxHealth - me.health;
      row.dealt += dealt;
      row.taken += taken;
      for (const h of g.hits) {
        if (h.side !== me.side) continue;
        const key = h.move.startsWith('SP') ? h.move.slice(0, 3) : null;
        if (key && local.superHits[key] !== undefined) {
          local.superHits[key] += h.dmg;
          local.superDealt += h.dmg;
        }
      }
      row.barsSpent += local.barsSpent;
      row.superDealt += local.superDealt;
      for (const k of ['SP1', 'SP2', 'SP3']) row.superHits[k] += local.superHits[k];
      totals.games++;
      totals.frames += frames;
      totals.dealt += dealt;
      totals.taken += taken;
      totals.barsSpent += local.barsSpent;
      totals.superDealt += local.superDealt;
      for (const [k, v] of Object.entries(local.moves)) totals.moveUse[k] = (totals.moveUse[k] || 0) + v;
      for (const k of ['SP1', 'SP2', 'SP3']) {
        totals.superUse[k] += local.moves[k] || 0;
        totals.superHits[k] += local.superHits[k];
      }
    }
  }
  rows.push(row);
  console.log(`${pad(id, 10)} ${row.wins}W-${row.losses}L-${row.draws}D  (${pct(row.wins / row.games)})  dealt ${Math.round(row.dealt / row.games)}  taken ${Math.round(row.taken / row.games)}  super ${row.superDealt} dmg / ${row.barsSpent} bars`);
}

const winRate = (r) => r.wins / r.games;
const overall = totals.wins / totals.games;
const tigerShare = totals.tigerFrames / (totals.tigerFrames + totals.crane);
const qiFullShare = totals.qiFull / totals.samples;
const avgQi = totals.qiSum / totals.samples;

const barRows = [
  { name: 'SP1 RAINBOW PALM', raw: superRaw.SP1, bars: 1, hits: totals.superHits.SP1, uses: totals.superUse.SP1 },
  { name: 'SP2 TWIN GUARDIAN', raw: superRaw.SP2, bars: 2, hits: totals.superHits.SP2, uses: totals.superUse.SP2 },
  { name: 'SP3 RAINBOW DRAGON FIST', raw: superRaw.SP3, bars: 3, hits: totals.superHits.SP3, uses: totals.superUse.SP3 },
];

// Tuning applied from the previous report, kept here so the report records it.
const applied = [
  { area: 'Approach speed (walk / dash)', change: 'stats.walk 0.82 -> 0.9, stats.dash 0.78 -> 0.86.' },
  { area: 'TIGER uptime', change: 'stance.timer 480 -> 540 frames; CPU returns to CRANE only below 10 qi (was 25).' },
  { area: 'Qi loss under pressure', change: 'resource.loss.onHitTaken 20 -> 15.' },
  { area: 'Qi loss on damage', change: 'resource.loss.onHitTaken 15 -> removed (taking a hit costs no qi).' },
  { area: '236S orb speed', change: '236S and 236S@crane-qi projectile speed 3.2 -> 4.0 px/f.' },
];

// Remaining tuning list: ordered by estimated impact from the measured data.
const tuning = [];
const worst = [...rows].sort((a, b) => winRate(a) - winRate(b));
const best = [...rows].sort((a, b) => winRate(b) - winRate(a));
if (tigerShare < 0.2) {
  tuning.push({
    impact: 'MEDIUM',
    area: 'TIGER uptime',
    evidence: `TIGER is active only ${pct(tigerShare)} of frames: the CPU returns to CRANE below 10 qi (avg qi ${avgQi.toFixed(0)}/100), and one hit taken ends TIGER.`,
    change: 'If more TIGER time is wanted, add +30f to the extend cap before touching damage. This is an AI/design tweak, not a damage buff.',
  });
}
if (avgQi < 20) {
  tuning.push({
    impact: 'MEDIUM',
    area: 'Qi under pressure',
    evidence: `Avg qi ${avgQi.toFixed(0)}/100, full ${pct(qiFullShare)} of frames; hold-S upgrades are still rare while she is pressured.`,
    change: 'Give +2 qi when her block is hit in addition to the existing +4.',
  });
}
tuning.push({
  impact: 'LOW',
  area: 'SP2 and SP1 conversion',
  evidence: `SP1 landed ${totals.superHits.SP1} dmg over ${totals.superUse.SP1} casts, SP2 ${totals.superHits.SP2} over ${totals.superUse.SP2}, SP3 ${totals.superHits.SP3} over ${totals.superUse.SP3}. SP2 has a 22f wind-up tell, so it seldom opens a blocking foe.`,
  change: 'Keep SP2 reactable; if supers underperform, widen SP1 hitboxes or lower SP1 recovery before shortening SP2 wind-up.',
});

// Full round robin among every character (Meiling included): 3 seeds per side,
// separate seed set from the focused Meiling table.
const RR_IDS = [...ROSTER, 'meiling'];
const rr = {};
for (const id of RR_IDS) rr[id] = { wins: 0, losses: 0, draws: 0, games: 0 };
for (let i = 0; i < RR_IDS.length; i++) {
  for (let j = i + 1; j < RR_IDS.length; j++) {
    for (const side of ['p1', 'p2']) {
      for (let n = 0; n < SEEDS.length; n++) {
        const idA = RR_IDS[i];
        const idB = RR_IDS[j];
        const seed = 5000 + i * 97 + j * 53 + (side === 'p1' ? 0 : 11) + n * 23;
        Math.random = mulberry32(seed ^ 0x5eed);
        const g = makeSim(loadPack(idA), loadPack(idB), { seed });
        const a1 = new AIInput(g, g.p1, g.p2, LEVEL);
        const a2 = new AIInput(g, g.p2, g.p1, LEVEL);
        for (let f = 0; f < FRAMES && !g.ended; f++) {
          a1.update();
          a2.update();
          g.step(a1, a2);
        }
        const p1Id = side === 'p1' ? idA : idB;
        const p2Id = side === 'p1' ? idB : idA;
        const won1 = g.ko ? g.ko.winner === g.p1 : g.p1.health > g.p2.health;
        const drew = !g.ko && g.p1.health === g.p2.health;
        rr[p1Id].games++; rr[p2Id].games++;
        if (drew) { rr[p1Id].draws++; rr[p2Id].draws++; }
        else if (won1) { rr[p1Id].wins++; rr[p2Id].losses++; }
        else { rr[p2Id].wins++; rr[p1Id].losses++; }
      }
    }
  }
}
const rrRows = RR_IDS.map((id) => ({ id, ...rr[id], winRate: rr[id].wins / rr[id].games })).sort((a, b) => b.winRate - a.winRate);

const now = new Date().toISOString().slice(0, 10);
const md = [];
md.push('# Hong Meiling — balance report');
md.push('');
md.push(`Generated by \`tools/meiling-balance.mjs\` on ${now}. Seeded AI (level ${LEVEL}), ${FRAMES} frames per game (30 s at 60 fps), seeds ${SEEDS.join(', ')}, both sides, ${totals.games} games total. The tuning applied from the previous report is listed below.`);
md.push('');
md.push('## Win rate vs existing roster');
md.push('');
md.push('| Opponent | Wins | Losses | Draws | Games | Win rate | Avg dmg dealt | Avg dmg taken | Avg game length |');
md.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|');
for (const r of rows) {
  md.push(`| ${r.id} | ${r.wins} | ${r.losses} | ${r.draws} | ${r.games} | ${pct(winRate(r))} | ${Math.round(r.dealt / r.games)} | ${Math.round(r.taken / r.games)} | ${(r.frames / r.games / 60).toFixed(1)}s |`);
}
md.push(`| **overall** | **${totals.wins}** | **${totals.losses}** | **${totals.draws}** | **${totals.games}** | **${pct(overall)}** | **${Math.round(totals.dealt / totals.games)}** | **${Math.round(totals.taken / totals.games)}** | **${(totals.frames / totals.games / 60).toFixed(1)}s** |`);
md.push('');
md.push(`- Best matchup: ${best[0].id} (${pct(winRate(best[0]))})`);
md.push(`- Worst matchup: ${worst[0].id} (${pct(winRate(worst[0]))})`);
md.push(`- TIGER uptime: ${pct(tigerShare)} of frames; average qi: ${avgQi.toFixed(0)}/100; qi at 100: ${pct(qiFullShare)} of frames.`);
md.push('');
md.push('## Full round robin (every pairing, seeded AI)');
md.push('');
md.push('| Character | Wins | Losses | Draws | Games | Win rate |');
md.push('|---|---:|---:|---:|---:|---:|');
for (const r of rrRows) {
  md.push(`| ${r.id} | ${r.wins} | ${r.losses} | ${r.draws} | ${r.games} | ${pct(r.winRate)} |`);
}
md.push('');
md.push('## Damage per bar');
md.push('');
md.push('| Super | Raw damage | Bars | Damage per bar | Casts in AI games | Landed damage in AI games |');
md.push('|---|---:|---:|---:|---:|---:|');
for (const b of barRows) {
  md.push(`| ${b.name} | ${b.raw} | ${b.bars} | ${(b.raw / b.bars).toFixed(1)} | ${b.uses} | ${b.hits} |`);
}
md.push(`| All supers in AI games | — | — | — | ${totals.superUse.SP1 + totals.superUse.SP2 + totals.superUse.SP3} | ${totals.superDealt} |`);
md.push('');
md.push(`AI Meiling cast SP1 ${totals.superUse.SP1} time(s), SP2 ${totals.superUse.SP2}, SP3 ${totals.superUse.SP3}. Total meter spent on every option (supers, VANISH, BURST, dash-cancel) was ${totals.barsSpent} bars over ${totals.games} games; the CPU only presses supers occasionally, so landed super damage in AI games is low.`);
md.push('');
md.push('Sample combo damage with real engine scaling: C1 5L>5M>5H>236S = 167, C2 5M>412S>5M>2H>jM>jH = 224, C3 Gate Guard>412S>2H>dash>5H = 234, C4 5L>5M>623S(qi)>jM = 180, C5 corner 2H>jM>jH>623S>SP1 = 238. In C5, SP1 adds 43 damage for its 1 bar because only 2 of its 3 palm hits connect after combo scaling.');
md.push('');
md.push('## Move usage in AI games (starts)');
md.push('');
const used = Object.entries(totals.moveUse).sort((a, b) => b[1] - a[1]);
md.push('| Move | Starts |');
md.push('|---|---:|');
for (const [k, v] of used) md.push(`| ${k} | ${v} |`);
md.push('');
md.push('## Tuning applied from the previous report');
md.push('');
applied.forEach((t, i) => {
  md.push(`${i + 1}. **${t.area}.** ${t.change}`);
});
md.push('');
md.push('## Remaining tuning changes, ordered by impact (proposed, not applied)');
md.push('');
tuning.forEach((t, i) => {
  md.push(`${i + 1}. **${t.impact} — ${t.area}.** ${t.evidence} Proposed: ${t.change}`);
});
md.push('');
md.push('## Notes');
md.push('');
md.push('- AI Meiling stays in CRANE by default, uses Gate Guard against close pressure, switches to TIGER after a knockdown or when the foe is blocking, and returns to CRANE when TIGER is about to expire or qi is low.');
md.push('- AI opponents use projectiles and lows against Gate Guard and wait out the known counter window with a reaction delay (debug log tag `AI`).');
md.push('- Sample size is 6 games per opponent in the focused table and 6 games per pairing in the round robin; treat differences under ~17% as noise. The round robin uses a separate seed set, so Meiling\'s overall win rate differs between the two tables (noise band).');
md.push('');

fs.mkdirSync('docs', { recursive: true });
fs.writeFileSync('docs/meiling-balance.md', md.join('\n'));
console.log(`\noverall ${pct(overall)}  TIGER ${pct(tigerShare)}  avg qi ${avgQi.toFixed(0)}  qi100 ${pct(qiFullShare)}`);
console.log(`wrote docs/meiling-balance.md`);
