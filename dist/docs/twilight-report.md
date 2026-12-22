# Twilight Sparkle: implementation report

Twilight Sparkle ("STUDENT OF MAGIC") is a playable pony pack in `characters/twilight/` with a floating spellbook companion, a mana gauge, 17 inputs and a live (non-cinematic) Level 3 beam, **STARLIGHT CONVERGENCE**.

## 1. Plan: what existed, what was added

| System | Before | Decision |
|---|---|---|
| Per-character stat overrides | Exists (`stats` block, `healthScale`, gravity, walk, air jumps) | Reused for `healthScale 0.95`, slow walk, `fallGravityMul 0.9`, one air jump, no air dash |
| Pony body block | Did not exist | Added generic `body` block (hurtW/hurtH, crouchH, crouchAtkH, airH, downH, pushW, renderScale) read by `Fighter.hurtbox`/pushbox; only the Twilight pack defines it |
| Generic resource gauge | Only a per-pack ammo module (`ammo.js`) and the shared super/Drive gauges | Added a generic `resource` block + `src/spells.js` (regen, block regen, cast lock, drained state, hit drain, HUD bar/number/markers/flash). Data-driven, no character branches |
| Hold / charge detection for specials | Exists (`hold` mechanic in moves + fighter, used by Reisen) | Reused for 236S: holding S swaps to the charged variant 2 frames in; the tap form keeps its 14-frame startup. Extra cost, projectile stats and the wider book path are data (`variant: 236S_CH`) |
| Familiar / floor-entity systems | Exist (`familiar.js`, `entities.js`, `field.js` created for SP2) | Reused for beam interaction (`hurtboxOf`, `destroyEntity`) and the SP2 timed field; the book is **not** a familiar: it is a new generic `companion` (no hurtbox, no lifetime, not targetable) |
| Throws | Exist (generic command-throw state, `throw-util.js`) | Reused: barrier and beam shell ignore throws; throws break the beam shell |
| One-hit armor | Exists (move `armor` window in `takeHit`) | Not reused for the barrier: the barrier is a timed buff (40 f, one projectile or melee hit, not throws/supers), added as a small generic `barrier` in `spells.js` |
| Catch / counter moves | Exist (`pendingCatch` in fighter) | Not needed; 623S uses a normal `airOnly` hit box, not a catch |
| Stances / status effects | Exist (`charstate.js`, `status.js`) | Not used by Twilight (no stances, no statuses) |
| Arcing (gravity) projectiles | Exist (`gravity` on projectile defs) | Reused for jS's diagonal-down missile; homing uses the existing `homing` turn path |
| Shot-timeline cinematics | Exist (`cinematic.js`, `cinematics/`) | **Not used for her L3** (override: live beam). `cinematic: false`, no `cinematicOnHit`; HUD and timer stay on |
| Lighting / post / VFX quality | Exist (`lighting.js`, `vfx.js`, `settings.vfxQuality`) | Reused: book point light (`addLight`), floor glow (`drawFloor`), nebula strip + bloom-style core, Reduce Motion/flashing respected. Quality tiers read `settings.vfxQuality` (Options > VFX QUALITY) |

## 2. Generic features added (each with a test in `tools/twilight-test.mjs`)

| Feature | Where | Test coverage |
|---|---|---|
| Companion entity: damped spring (k 0.07, c 0.4), target `(facing*38, 62)`, 90 px clamp, idle bob 3 px, 10-frame facing arc (over her head, never through her), 14-frame catch-up streak after a teleport, hitstun flutter, KO drop/close/dim, win pose open, crouch open ("reading"), procedural book (22 px closed / 34 px open, cover/spine/pages/star, back view), per-move `book` path with 2-frame visual snap and release back to spring | `src/companion.js`, `characters/twilight/character.json` (`companion`, per-move `book`) | book exists in every state; spring values; lag/catch-up; facing arc; snap is visual-only (frame data unchanged); deterministic position + state-hash inclusion; companion determinism test |
| Book-vs-hitbox validation (fails if the book centre is >10 px from the hitbox centre on any active frame, prints every failing move) | `bookAlignmentErrors` in `src/companion.js`, run by `tools/twilight-validate.mjs` and the test | 16 moves with a real hitbox: worst 0.0 px; self-check shifting 5L by +40 px is detected and named |
| Cosmic ribbon trail: 24-sample ring buffer (preallocated), tapered indigo → violet → magenta → white-pink, scrolling prebaked nebula strip, pooled twinkling sparkles, constellation lines on heavy moves; quality tiers High/Medium/Low; hit effects (star burst, ripple ring, sparkles) | `src/companion.js` (`drawCompanionTrail`, `drawCompanion`), `vfx` | trail length grows idle → lag → attack; quality tiers exercised by the frame-cost tool; determinism |
| Mana resource gauge: regen 0.3/f (0.12 blocking, 0 in hitstun/block, 0 for 40 f after a cast), costs (missile 8 / charged 16, teleport 20, levitate 15, barrier 25, aerial missile 8), supers free, drained 60 f at 0 (spells locked, bar flashes, book dims/droops), hit on her drains 5, HUD bar + number + markers 20/25/40 | `src/spells.js`, `src/ui.js` | regen rules; cast lock; every cost; supers free; drained state; failure message on deny; HUD values |
| Held-special cost upgrade + breakShots (charged missile destroys one projectile) + guard pierce (chips a blocker once and keeps flying) | `moves.js`/`fighter.js` + `combat.js` (`breakShots`, `guardPierce`) | charged form; projectile pierce; guard pierce chip |
| Blink charges + cooldown (2 uses, 90 f cooldown, HUD pips + ring), invuln window, held-direction teleport with wall clamp, no whiff cancel | `spells.js`/`fighter.js` + pack data | teleport frame data, invuln 0–8, directions, clamp, pips, not cancelable |
| One-hit barrier shell (40 f, one projectile or melee hit, recoil, not throws/supers) + HUD icon | `spells.js` + `ui.js` | absorb, break, expiry, super passes through |
| Book-launched shots (`fromCompanion`) and book-timed shots (`bookShots`: SP1 8 shots, first two at once) | `combat.js`, `moves.js` | spawn at the book on move frame 13; SP1 shot count |
| Timed field (SP2 Gravity Well: 150 f, slow 0.6, jump 0.75, tick 6/20 f no stun, own shots +15%, vortex) | `src/field.js` | field spawn/centre/end, walk slow, ticks, +15% |
| Live non-cinematic Level 3 beam engine (`liveSuper.kind: 'beam'`): flash/charge/telegraph/beam/recovery, band ramp 40→90 over 24 f (bottom floor 12 px), aim 45–85 at 0.6 px/f, early release (S after 60 f, 8-frame fade), 28 ticks every 5 f (10 + 30, scale floor 0.7), chip 15%, guard +2.5/tick (70 total), barrier shell (1 hit absorbed + 12 f tick delay; second hit / throw / multi-hit breaks → beam ends + 70 f dizzy), KO ends beam (one last pulse enables a double KO), round waits up to 200 f, destroys projectiles/floor entities/familiars, beam clash (both half thickness, fewer frames ends first), pauses in cinematics and hit-stop, camera pull-out + scaling shake (off under Reduce Motion), subtitles with stored voice ids | `src/live-beam.js`, `characters/twilight/character.json` (`liveSuper`), `game.js`, `camera.js`, `ui.js`, `ai.js`, `debug.js` | the full SP3 section of `tools/twilight-test.mjs` (phases, ticks, totals, chip, guard numbers, shell, interactions, KO, timer, double KO, foe early KO, air/corner/crouch/flash, pause, clash, hit-stop, burst, crossup) |
| Debug labs: BEAM LAB (start at any phase, foe behavior picker, STEP/AUTO), TRAIL LAB (all move trails / one move, STEP/AUTO), **SPELL LAB** (HUD + VFX effect picker: mana states, drained, every spell, barrier, cosmic hit FX) | `src/debug.js` (`LiveSuperLab`) | SPELL LAB effects verified headless (`spellRun` starts each move / sets each state); not viewed in a browser |

## 3. Validation

`node tools/twilight-validate.mjs`: **0 warnings, 0 errors, 0 alignment failures, 0 data problems**; self-check shifting 5L by +40 px is detected and named. The data checks also confirm the sprite wiring: `sprite.type` is `gif`, an `idle` source exists, and every `sprite.sources` file exists in `characters/twilight/` (41 animations from 27 GIFs, all files used).
`tools/validate-pack-ids.mjs` reports unknown move ids and missing fields for every pack; all packs pass.

## 4. Move table

See [twilight-moves.md](twilight-moves.md) (inputs, mana, book action, frame data, advantage on hit/block, cancels, purpose).

## 5. HUD and VFX

HUD: mana bar + number + markers at 20/25/40, drained flash, teleport pips (2) + cooldown ring, charge ring around the book while holding S, L3 phase indicator around the book (charge fills, beam drains), barrier shell icon. VFX: cosmic trail, hit bursts, ripple rings, lingering sparkles, beam layers, floor glow, dynamic light, subtitles during the live phase without pausing.
Debug: debug view (N), KIND > **BEAM LAB** (phase stepper + foe behaviors IDLE/BLOCK/RUN OUT/JUMP OUT/ATTACK CHARGE/CROUCH/JUMP IN/BURST), **TRAIL LAB** (every move's trail), **SPELL LAB** (every HUD/VFX effect).

## 6. Level 3 (replaces the cinematic deliverable)

Non-cinematic live beam, data in `characters/twilight/character.json` (`moves.SP3.liveSuper`): 20 / 50 / 12 / 140 / 36 frames, 3 bars spent on activation, 300 damage, subtitles "I'VE STUDIED EVERY WAY THIS COULD GO." (flash) and "...AND THAT'S THE CONCLUSION." (beam) with stored voice ids (`sp3flash`, `sp3beam`). "Debug replay" = BEAM LAB: pick START AT (FLASH…RECOVERY), FOE BEHAVIOR, then STEP with Z or AUTO.

## 7. Tests

`node tools/twilight-test.mjs`: **83 passed, 0 failed**. It covers every rule in the brief, including:
- no infinite combo / inescapable setup within 300 frames of scripted input;
- same-move limit;
- every roster character has at least one answer to the beam (block from an empty gauge, burst, or an invulnerable move);
- the four sample combos connect (see below) and the SP3 setup is not guaranteed (block branch takes chip only, burst branch makes ticks miss);
- engine baseline and Reisen baseline: **PASS — existing character state hashes unchanged** (`node tools/engine-baseline.mjs`, `node tools/reisen-baseline.mjs`).

Sample combos (engine-verified; damage / hits / mana / worst book offset):

| Combo | Damage | Hits | Mana | Book offset |
|---|---|---|---|---|
| 5L > 5M > 5H > 236S (charged) | 176 | 4 | 16 | 0.0 px |
| 2L > 5M > 2H > jM > jS | 163 | 5 | 8 | 0.0 px |
| 214S (behind) > 5M > 2H > jM > jH | 180 | 4 | 20 | 0.0 px |
| 623S > 214S (under) > 5M > 2H | 161 | 3 | 35 | 0.0 px |

SP3 set-up `623S catch > knockdown > SP3`: a foe who blocks takes chip only (59 chip over the full beam with engine rounding), a foe who bursts breaks out and still gets re-hit only if they stay in the band, and a foe who is out of the band at beam start (behind the book, or moved out by the crouch/jump/aim drift) is not hit. The beam is therefore not a guaranteed follow-up.

## 8. Balance report summary

Full report: [twilight-balance.md](twilight-balance.md).
- Seeded AI round robin (level 2, 4 seeds × 12 opponents × 40 s): **40-8-0 (83%)**. Hardest opponents: yuuka 25%, reisen 25%; easiest: 8 opponents at 100%.
- Average damage per bar: **327.5** (115.1 bars earned).
- Difficulty scorecard: 17 distinct inputs; 1 resource (mana); tightest sample-combo timing window 3 frames (slack 12/12/12/2 → tightest link slack 2 frames, window = slack + 1); decision points in busiest 5-second sequence 39 (avg 17.8); average optimal combo length 4.8 inputs; worst-mistake forgiveness: 238 rooted frames on a read SP3 after the 20-frame flash (258 total), 22 recovery on a whiffed 236S, 20 total on a whiffed teleport.
- Ordered tuning changes (proposed only, not applied): in the balance report.
- CPU finisher checks (meter preset to 3 bars): SP3 chosen at long range against 12/12 and on a knocked-down foe against 12/12, beam reached 12/12. In the plain round robin the CPU started 0 beams (it rarely banks 3 bars for 40 s and spends SP1/SP2 first).

## 9. Frame-cost report

See [twilight-frame-cost.md](twilight-frame-cost.md). **Method:** canvas operations per frame counted with a 2D-context stub in Node driving the real draw functions — a draw-cost proxy, **not** browser GPU timings.

| Preset | Idle book + trail | Heavy 5H trail peak | Beam avg | Beam peak |
|---|---|---|---|---|
| HIGH | 164.4 | 1006 | 325.0 | 325 |
| MEDIUM | 164.4 | 752 | 307.0 | 307 |
| LOW | 93.0 | 401 | 108.0 | 108 |

## 10. Changelog and menu banner

- Changelog: `src/menus.js` `CHANGELOG_PAGES` has the tab entry **NEW FIGHTER: TWILIGHT SPARKLE** and the roster line now names Twilight Sparkle from My Little Pony; `CHANGELOG_NEXT` names Ponyville as her home stage.
- Menu banner: `src/menus.js` draws `OH MY FRICKEN GOD IT'S TWILIGHT SPARKLE??? WHAT???` on the main menu.

## 11. Files changed / added

- Pack: `characters/twilight/character.json` (+ sprites and voice lines already in `characters/twilight/`), `characters/index.json`, `characters/twilight/` registered.
- Engine: `src/companion.js` (new), `src/field.js` (new), `src/spells.js` (new), `src/live-beam.js` (new), `src/live-super.js`, `src/fighter.js`, `src/combat.js`, `src/moves.js`, `src/game.js`, `src/camera.js`, `src/ui.js`, `src/ai.js`, `src/menus.js`, `src/debug.js`, `src/character.js`/`src/charstate.js`/`src/status.js` as needed for the data blocks.
- Tools: `tools/twilight-test.mjs`, `tools/twilight-validate.mjs`, `tools/twilight-balance.mjs`, `tools/twilight-frame-cost.mjs`, `tools/headless.mjs` (KO beat parity), `tools/validate-pack-ids.mjs`.
- Docs: `docs/twilight-moves.md`, `docs/twilight-balance.md`, `docs/twilight-frame-cost.md`, `docs/twilight-report.md`.
- `dist/` is synced from `src/`, `characters/`, `docs/`.

## 12. What was NOT verified

- **Sprites:** checked in the browser (Chrome): `buildCharacter(loadCharacterPack('twilight'))` returns sprites with 41 animations, idle 24 frames, portraits `sweet` and `wicked`, 5 palettes, no missing animation. The sprite uses scale 0.27, so the visible idle art is about 84×72 px (about the same on-screen area as Suika's 61×101 px idle art). This failed before `sprite.type: "gif"` and `sprite.flip: true` were added to `characters/twilight/character.json` (without the type, the loader skipped the GIF sources and drew no art).
- **Other visuals not viewed in a browser:** the trail look, the beam look, HUD widgets, the SPELL/TRAIL/BEAM labs, the changelog tab and the menu banner render were not viewed; code paths and headless logic were checked.
- Frame costs are canvas-op proxy counts, not measured frame times.
- The balance numbers use the level-2 CPU AI and fixed seeds; human play may differ.
- In the plain round robin the CPU never started SP3 (see finisher checks above).
- All changes are uncommitted.
