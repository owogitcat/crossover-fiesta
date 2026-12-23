# Applejack - build report

Tag: **HONEST FARM PONY**. Pack: `characters/applejack/character.json`, registered as `"applejack"` in `characters/index.json`.
Generated companion documents: [applejack-moves.md](applejack-moves.md) (move table, combos, weaknesses) and
[applejack-balance.md](applejack-balance.md) (round robin, stats table, scorecard, tuning proposals).

## 1. Plan

1. Read the engine and the existing packs; list what already exists (section 2).
2. Reuse every existing system; add only small generic, data-driven features (section 3).
3. Build the pack `characters/applejack/character.json` (sprites and voice come only from `characters/applejack/`; all effects are procedural).
4. Level 3 as data in the shot-timeline system with a debug replay (section 6).
5. HUD, VFX and a debug lab entry for every effect (section 5).
6. Headless test + validation + balance tool (sections 4, 7, 8).
7. Sync `src/`, `characters/`, `docs/` into `dist/`.

## 2. What already existed (and what was reused)

| System | Existed before? | Applejack use |
|---|---|---|
| Per-character stat overrides | Yes - pack `stats`, `healthScale`, `guardMax`, `walk`, `airJumps`, `airDash` | Reused: `healthScale 1.15`, `guardMax 1.2`, `walk 1`, `airJumps 0`, `airDash 0` |
| Generic resource gauge | Yes - `resource` in the pack + `src/spells.js` (regen pauses in hitstun, `blockPerFrame`, `spellDeny` returns `emptyText`, HUD styles) | Reused as APPLE BASKET (`style: "basket"`, max 3, start 3, 1 apple per 150 frames, `emptyText: "NO APPLES"`) |
| Hold / charge detection | Partly - only per-pack patterns (e.g. a charged shot variant) | Added generic `move.charge` (button, freeze frame, max hold, levels with damage, stun and wave) - 412S |
| Familiar / floor entities | Yes - `src/companion.js`, fields, `spawnEntity` | Not needed (no hidden systems) |
| Throws | Yes - grab/throw states | Not needed |
| One-hit armor | Yes - `move.armor {hits, from, to, damageScale, excludes}` | Reused for 5H: 1 hit, frames 7-10 (exclusive `to: 11`), half damage, excludes multi / throw / super |
| Catch / counter moves | Yes - counter-stance catch in `src/combat.js` | Not needed |
| Stances | Yes - Meiling | Not needed |
| Status effects | Yes - frozen, seated, drained, etc. | Not needed |
| Arcing (gravity) projectiles | Yes - gravity / bounce in `src/combat.js` | Extended generically with `bounceMax`, `bounceDmg`, one-bounce-then-spent and an apple visual; 236S and jS are projectile definitions in the pack |
| Shot-timeline cinematic | Yes - `src/cinematic/shots.js`, `REPLAYS`, `src/cinematics/*` | Reused: new data shot `src/cinematics/applejack-sp3.js` + `REPLAYS` entry |
| Lighting / post / VFX | Yes - `src/lighting.js`, `src/vfx.js`, `src/vfx-profile.js` | Reused: `vfxProfile.farm`, pooled `farmBits`, `theme.rim` warm rim light |

## 3. New generic engine features (no `char.id === ...` branches)

| Feature | Pack data | Where | Test |
|---|---|---|---|
| `emptyVariant` | `moves.236S.emptyVariant: "236S_EMPTY"` | `src/fighter.js` | `236S with an empty basket`; `apples are spent only by 236S and jS` |
| `move.charge` | `moves.412S.charge {button, at, max, levels[{at, dmg, hitstun, blockstun, wave}]}` | `src/fighter.js`, `src/combat.js` | `412S stomp charge levels`, `412S is a low wave` |
| `backBox` | `moves.2H.backBox {x, y, w, h}` | `src/fighter.js` (`backBoxWorld`) | `2H back box hits behind her when facing flips` |
| `hit.pullFrames` | `moves.214S.pull: 70, pullFrames: 10` | `src/fighter.js` (`startPull` / `tickPull`) | `214S lasso`, `lasso pull never moves the foe through a wall`, `... through the attacker` |
| Projectile bounce / spent | `projectile.bounceMax: 1, bounceDmg: 20` | `src/combat.js` | `236S apple ... 20 after one bounce, then spent` |
| `move.plunge` | `moves.jH.plunge {at: 11, vy: 12}` | `src/fighter.js` | `frame data matches the brief` + combo 4 |
| `move.whiffHud` | `moves.214S.whiffHud {frames: 45, icon: "rope"}` | `src/fighter.js` sets `moveCd`, `src/ui.js` draws it | `whiff HUD: a whiffed lasso starts the 45-frame rope cooldown` |
| `body` block + `body.shotH` | `body {hurtW 36, hurtH 60, crouchH 40, crouchAtkH 42, airH 54, downH 22, hurtWCrouch 42, hurtWDown 44, pushW 40, renderScale 1, shotH 84}` | `src/fighter.js`, `src/combat.js` (`resolveProjectiles`) | `body block ...`, `projectiles tuned for the mannequin still reach Applejack`, `live roster shots connect on Applejack` |
| `theme.rim` | `"#ffb347"` | `src/lighting.js` | `VFX profile ... warm rim` |
| `driveVanish` (Vanish restyle) | `{color, text}` | pack + `src/fighter.js` | `VANISH is HAT-TIP DODGE` |
| `ai.archetype: "brawler"` | `ai {lasso, antiCrossup, antiAir, stomp, toss, keepResource, attackGap, lassoGap, superGap, blockChance, ...}` + `antiBrawlerThink` reads | `src/ai.js` | `CPU Applejack stays close`, `... lassos a blocker's turtle ...`, `... Back Buck against a cross-up`, `CPU opponent jumps over the apple toss`, `CPU opponent punishes a whiffed lasso` |

Existing characters are unchanged: `node tools/engine-baseline.mjs` and `node tools/reisen-baseline.mjs` both print
**PASS existing character state hashes unchanged** and both run inside `tools/applejack-test.mjs`.

## 4. character.json and validation

`node tools/applejack-validate.mjs` (246 checks, all passing):
- runs `node tools/validate-pack-ids.mjs applejack`: **0 warnings, 0 errors**;
- checks the tuned frame data, stats, body numbers (hurtH 60 = 62.5% of 96, hurtW 36 = 120% of 30), basket, exact text lines, sprites and voice files (all inside `characters/applejack/`), AI hints, CPU pacing knobs, FX lab and the L3 shot;
- negative tests feed broken copies of the pack to the validator: missing fields warn, unknown move ids are errors/warnings (unknown gatling target, unknown `emptyVariant`, unknown `ai.lasso`, unknown FX lab move, missing voice file, unknown armor exclusion, partial `body` block).

Generic validator additions this pass: a `body` block check (core measurements required when present) and move-id checks for `ai.*` hints and `vfxProfile.fxLab[].move`.

## 5. HUD and VFX

- **HUD** (`src/ui.js`): `drawBasketGauge` (three apple icons that fill and pop, `fullText BASKET FULL`) and the `whiffCooldown` rope icon (45 frames, from `move.whiffHud`).
- **VFX** (`src/vfx.js`, `src/vfx-profile.js`): `vfxProfile.farm` - hay and dust on heavy normals (`hayMoves`), red/green/gold juice splashes (`juiceSplash`, colors `#e02b2b, #7bc043, #ffd34d`), hat-tip glint on dodge, rolling/bouncing apples with squash, stomp dust trail, fire on headbutts/stomps/supers (`vfxProfile.fire`), pooled `farmBits` (180) and ropes, warm rim light (`theme.rim`).
- **Debug lab** (`src/debug.js`): `FX LAB` kind with 19 entries (`vfxProfile.fxLab`) covering profile, vfx, move, hud and sp3 effects; `runFxLab(game, char, index)` is DOM-free. Headless test: every one of the 19 entries runs without throwing and fires its effect (the SP3 entry starts the level-3 cinematic, the lasso whiff entry sets `moveCd['214S'] = 45`).

## 6. Level 3: SWEET APPLE ACRES STAMPEDE

Data shot `src/cinematics/applejack-sp3.js` (registered in `src/cinematic/shots.js`, replay `applejack-sp3`):

| Frames | Shot | Content |
|---|---|---|
| 0-40 | `hat-tip` | Cut-in card with the move name (40 frames), dawn orchard, hat tip |
| 40-90 | `whip-pan` | Low whip-pan across the orchard rows, lasso drag to a trunk |
| 90-170 | `trunk-buck` | Trunk buck, slow-motion apple rain, shake grows with each hit: hits at 112, 126, 140, 154 (45 each) |
| 170-230 | `harvest-coming` | Carts and barrels roll in, rumbling zoom |
| 230-280 | `stampede` | Stampede hit at 252 (120, big), freeze frame, hat dust-off, foe ends knocked down |

Total 280 frames, 4 x 45 + 120 = 300 damage, HUD hidden, letterbox, subtitles with stored voice ids `aj-sp3-1..3`
("WE CAN DO THIS THE EASY WAY, OR THE FARM WAY." / "HERE COMES THE HARVEST!" / "ALL IN A DAY'S WORK.").
The opening strike must connect: a blocked opener chips 3 and a whiffed opener does nothing - no cinematic.
`node tools/cinematic-test.mjs` passes for every shot including a full play-through of `applejack-sp3`.

## 7. Headless test

`node tools/applejack-test.mjs`: **49 tests, all passing** (against the tuned pack). Coverage:
pack registration and lines; stats and body; projectile geometry scan (35 defs) and live roster shots; basket regen (1 per 150 frames, pauses in hitstun), spend rules, empty gesture, jS deny; 236S bounce; jS; frame data; measured advantage table; supers; armor (one hit only, frames 7-10, exclusions); lasso pull (travel, wall, attacker, links); whiff HUD; back box on facing flips; 412S levels and low wave; 623S / j623S; VANISH / BURST; SP3 gating and shot data; cinematic-test; combos 1-4; VFX profile; HUD data; FX lab (19/19); CPU behaviours (stays close; lasso on turtle; never spends the last apple at long range; Back Buck vs cross-ups; opponent jumps the toss after a reaction delay; opponent punishes the whiffed lasso after a reaction delay); determinism (same state hash twice); **no infinite combo or inescapable setup within 300 frames of scripted input**; mashed light cannot loop (same-move limit); engine and Reisen baselines.

`node tools/meiling-test.mjs`: the Applejack pack was excluded from Meiling's roster-record comparison (HP tie at 1150). The 2 remaining problems ("Meiling walk should be near the bottom", "projectile should hit GATE_GUARD") are pre-existing at HEAD, verified in a clean HEAD worktree before these changes.

## 8. Balance report and difficulty scorecard

Full data: [applejack-balance.md](applejack-balance.md). Generated by `node tools/applejack-balance.mjs`.

- Seeded AI round robin (level-2 AI, 4 seeds, 2400 frames, 13 foes x 4): **33 W - 19 L - 0 D (63%), 17 timeouts**. Inside the 35-65% band after the approved tuning pass (was 51 W - 1 L - 0 D, 98%).
- Average damage per bar: **240.9** (damage dealt / bars of meter earned).
- Scorecard: distinct inputs **20**; resources **1** (apples; meter and drive are universal); tightest timing window **2 frames** (j623S after jS in the apple-drop tail; the corner jH window is 6 frames, the lasso link is 5 frames, everything else is a 12-26 frame cancel window); decision points in the best 5-second sequence **6** (corner route 2H > jH > 214S > 5H > SP1); average optimal combo length **5.25 inputs** (4, 6, 5, 6); worst mistake: a point-blank whiffed lasso is punished by all 13 foes for 48-282 damage (average 182 = 16% of her 1150 HP): 5 worst-case punishes or 7 average punishes to KO. These numbers support **1 of 6 (easiest)**.

### Tuning applied (approved pass)

Each step was applied alone and followed by a full 52-game re-run; the full table is in [applejack-balance.md](applejack-balance.md).

- Held: 5H recovery 20 -> 24; grounded and air normals damage -20% (5L 22, 5M 40, 5H 72, 2L 19, 2M 35, 2H 58, jL 21, jM 34, jH 56); 5L/5M/2L/2M hitstun -2; 214S reach 150 -> 110 px (box width 84, recovery stays 26 so 5M/2H still link); SP1 130 damage (was 200), recovery 32 (was 26), travel 150 px (was 300); CPU knobs `ai.attackGap 20`, `ai.lassoGap 60`, `ai.superGap 40`.
- Tried and reverted: 214S recovery 26 -> 32. With 32 the lasso no longer leaves her +6, so 214S > 5M / 2H stopped being true combos; the brief requires those links.
- Not changed: healthScale 1.15, guardMax 1.2, walk 1, the apple basket (3 apples, 1 per 150 frames), 236S / jS / 623S / 412S / SP2 / SP3, 5H armor frames 7-10, the Level 3 shot.
- Two of the knobs (`attackGap`, `lassoGap`, `superGap`) change how the CPU paces its attacks and supers (new generic brawler fields read from the pack); the rest are frame-data and damage values.

## 9. Files

- New: `characters/applejack/character.json`, `src/cinematics/applejack-sp3.js`, `tools/applejack-test.mjs`, `tools/applejack-validate.mjs`, `tools/applejack-balance.mjs`, `docs/applejack-report.md`, `docs/applejack-moves.md`, `docs/applejack-balance.md`.
- Changed: `characters/index.json`, `src/fighter.js`, `src/combat.js`, `src/moves.js`, `src/ai.js`, `src/vfx.js`, `src/vfx-profile.js`, `src/ui.js`, `src/debug.js`, `src/lighting.js`, `src/cinematic/shots.js`, `src/cinematic/backdrops.js`, `src/cinematic/player.js`, `tools/cinematic-test.mjs`, `tools/validate-pack-ids.mjs`, `tools/meiling-test.mjs`, `docs/cinematics.md`.
- `dist/` copies synced: `dist/src`, `dist/characters`, `dist/docs`.
- The 13 modified `characters/touhou/*/character.json` files are earlier portrait work and are not part of this task. Nothing was committed or pushed.

## 10. Not verified

- Browser rendering was not viewed: HUD icons, particles, lighting, cut-in, letterbox and the cinematic shots were exercised only headlessly (FX lab, cinematic player test, state checks). Look at the FX LAB entries, the `applejack-sp3` replay and a live match to confirm the visuals.
- The round-robin win rate comes from the CPU AIs (new brawler AI vs existing level-2 AIs), not from human play.
