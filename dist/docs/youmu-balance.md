# Youmu Konpaku — mobility, move data, and balance report

Run the checks with:

```sh
node tools/validate-pack.mjs youmu
node tools/validate-youmu.mjs
node tools/youmu-baseline.mjs
```

`tools/validate-youmu.mjs` runs the pack load, sample combos, phantom and mirage
rules, the 300-frame scripted-input check, the existing-character baseline, the
SP3 cinematic check, and the seeded AI balance round robin.

## Mobility vs the roster

Numbers use the engine's TUNE values: `walkFwd` 2.5, `walkBack` 1.95, `GRAVITY`
0.84, `jumpVel` 13.2, `dashSpeed` 6.8, `dashDecay` 0.93, default dash 18 frames.
Dash distance is the sum of the decaying dash steps. Jump apex is
`(jumpVel * jump)^2 / (2 * GRAVITY)`; air time is `2 * jumpVel * jump / GRAVITY`.

| Character | Health × | Walk fwd | Walk back | Dash start speed | Dash distance | Dash total frames | Jump apex | Air time | Air jumps | Air dash |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| Reimu | 1.00 | 2.50 | 1.95 | 6.80 | 71 | 20 | 104 | 31.4f | 1 | yes |
| Marisa | 1.00 | 2.85 | 2.22 | 8.16 | 85 | 20 | 112 | 32.7f | 1 | yes |
| Patchouli | 0.85 | 1.70 | 1.33 | 5.58 | 58 (teleport 92 px) | 20 | 130 | 35.2f | 1 | yes |
| Cirno | 0.78 | 2.80 | 2.18 | 7.82 | 81 | 20 | 114 | 33.0f | 1 | yes |
| Alice | 0.94 | 2.60 | 2.03 | 6.80 | 71 | 20 | 104 | 31.4f | 1 | yes |
| Remilia | 0.96 | 2.70 | 2.11 | 7.07 | 74 | 20 | 117 | 33.3f | 1 | yes |
| **Youmu** | **0.90** | **2.95** | **2.18** | **9.18** | **84** | **18** (14 dash + 2 + 2 recovery) | **70** | **25.8f** | **0** | **no** |

Youmu has the fastest forward walk, the fastest dash start speed and the
shortest dash recovery. Her back walk ties Cirno and sits above the roster
average (1.97); Marisa's is slightly higher (2.22). Her jump apex and air time
are the lowest in the roster, and she has no double jump and no air dash. Fast
fall is enabled (`fastFall` 1.8). Meter gain is 1.08× (`meterGain` 1.08).

## Move table

Advantage is measured by `tools/frame-audit.mjs --char youmu`: victim stun
minus the attacker's remaining move frames from the contact frame. Air moves
are included for reference; advantage there only holds while both fighters
stay airborne. Phantom moves run on the phantom's own clock, so Youmu is free
while the phantom is away; the hitstun/blockstun values are the phantom hit's
own values.

| Move | Name | Startup / active / recovery | Damage | +Hit | +Block | Cancels | Purpose |
|---|---|---|---:|---:|---:|---|---|
| 5L | Jab-Slash | 4 / 2 / 7 | 24 | +13 | +2 | 5M, 2M, 5H, 2H; chain 2L; special/super | Fast poke, opens light chain |
| 5M | Slash | 6 / 3 / 10 | 42 | +12 | 0 | 5H, 2H; chain 2M; special/super | Small step, long light-string bridge |
| 5H | Wide Cut | 7 / 3 / 16 | 70 | +10 | -3 | 2H; special/super | Long horizontal cut, pushes far |
| 2L | Low Slash | 4 / 2 / 7 | 20 | +12 | +1 | 5L, 5M, 2M, 2H; chain 5L; special/super | Low poke, crouch block |
| 2M | Shin Cut | 6 / 3 / 11 | 38 | +10 | -2 | 5H, 2H; chain 5M; special/super | Low step into launcher |
| 2H | Rising Cut | 8 / 3 / 20 | 62 | +16 | -7 | Special/super | Launcher; follow with 236S Spirit Catch |
| jL | Air Jab | 5 / 3 / 9 | 20 | +11 | -1 | jM, jH; special/super | Tiny air poke; weak air game |
| jM | Air Slash | 7 / 3 / 14 | 34 | +9 | -4 | jH; special/super | Medium air box; no double jump |
| jH | Air Heavy | 10 / 4 / 18 | 55 | +7 | -7 | Special/super | Slow, small downward box; easy to anti-air |
| jS | — | — | — | — | — | Disabled | No dive (`disabled: true`) |
| 236S | Phantom Sweep | 8 / 2 / 20 (Youmu) | 40 | phantom hitstun 22 | phantom blockstun 14 | S return; special/super on Youmu start | Phantom darts 200 px; Youmu can act while away |
| 236S again | Return Slash | 4 / 8 / 0 (phantom) | 40 | launch (`pull: 40`) | 14 | — | Returning hit; juggles launched foes |
| 236S on airborne foe | Spirit Catch | phantom travels at 15 px/f | 30 | launch | 12 | — | Launcher follow-up; keeps air combos going |
| 214S | Spirit Post | 8 / 2 / 18 (Youmu) | — | — | — | S strike/recall; special/super | Places phantom 70 px ahead; Youmu free |
| 214S again | Post Strike | 12 / 4 / 18 (phantom) | 45 | 24 | 14 | — | Vertical slash; auto-strikes within 60 px, 90f cooldown |
| 623S | Rising Cherry | 5 / 4 / 28 | 80 | +9 | -16 | Special/super | Anti-air; invulnerable 0-8; long recovery |
| 412S | Mirage Step | 4 / 2 / 14 | — | — | — | Super cancel | 120 px pass-through, invulnerable 0-6; leaves mirage; 30f snap window; 45f cooldown after mirage expires |
| SNAP | Mirage Snap | 4 / 3 / 12 | 30 | +10 | -3 | Special/super | Warp to mirage, 4f invulnerable, slash facing foe |
| VANISH | Mirage Flicker | 1 / 1 / 6 | — | — | — | — | 1 bar; warp behind foe, leaves mirage at origin |
| BURST | Petal Burst | 8 / 4 / 26 | 52 | +15 | -12 | — | 1 bar; escape hitstun, launch |
| SP1 | Fleeting Petals | 5 / 3 / 24 | 5 hits, 92 scaled | +0 (last hit) | -15 | — | 1 bar; dash-through flurry, ends behind |
| SP2 | Twin Cut | 9 / 3 / 26 | 2 hits, 106 scaled | +0 (last hit) | -13 | — | 2 bars; high then low after a pause; reactable petal flare |
| SP3 | Hundred Petals, One Cut | 7 / 3 / 20 | 300 (cinematic) | +14 | -5 | — | 3 bars; cinematic finisher, knockdown |

SP2's gap was widened from the requested 10 frames to 18 move frames because
the engine's high/low guard rules otherwise made the pair effectively
unreactable. A super hit freezes the fight for 14 frames, so in play the low
hit lands 32 frames after a high hit that connects, and 18 frames after a
whiff. The first hit has 16 frames of blockstun, and the second hit is preceded
by a clear petal flare.

## Sample combos (real scaling, from `tools/validate-youmu.mjs`)

| # | Route | Hits | Damage |
|---|---|---:|---:|
| 1 | 2L > 5L > 5M > 5H > 236S > Return Slash | 6 | 197 |
| 2 | 5M > 2H > 236S Spirit Catch > S > dash > 5L > 5M > 623S | 8 | 230 |
| 3 | 412S > 5L > 5M > 2H, with mirage echo landing | 4 (+echo) | 111 (echo 5) |
| 4 | Corner: 2H > Spirit Catch > Return Slash > 5H > SP1 | 9 | 234 |

## Supers: damage per bar

| Super | Bars | Total damage | Damage per bar |
|---|---:|---:|---:|
| SP1 Fleeting Petals | 1 | 92 | 92 |
| SP2 Twin Cut | 2 | 106 | 53 |
| SP3 Hundred Petals, One Cut | 3 | 300 | 100 |

## Seeded AI round robin

`node tools/validate-youmu.mjs` runs each opponent with 2 matches per side
(4 games per opponent), 1800-frame limit, AI level 2, seeded RNG.

| Opponent | Youmu wins | Games | Win rate |
|---|---:|---:|---:|
| Reimu | 3 | 4 | 75% |
| Marisa | 3 | 4 | 75% |
| Patchouli | 4 | 4 | 100% |
| Cirno | 4 | 4 | 100% |
| Alice | 4 | 4 | 100% |
| Remilia | 3 | 4 | 75% |
| **Overall** | **21** | **24** | **88%** |

**Caveat:** the sample is small (4 games per opponent) and the AI is not a fair
tier test. A longer run (3 games per side at each CPU level) put Youmu at
roughly 64-78%, and other characters also swing widely: the other rivals' AIs
rarely use their own specials or supers, while the spirit-pack branch gives a
CPU Youmu deliberate tools (Spirit Catch, Return Slash, Spirit Post and Mirage
Step). Do not treat this table as a tier list.

The CPU no longer gets the generic familiar SPECIAL press on top of the spirit
commands. Its neutral sweep now has its own 60-frame AI cooldown and lower use
rates for Spirit Post and Mirage Step, so `236S` fell from about 40% of her
landed hits to about 17-19%. A player who only presses SPECIAL also deals about
634 damage in 1800 frames (no KO) against a standing mannequin, instead of the
1030+ damage the old extra orb produced. Sweep and Return Slash damage were not
changed: lowering them by up to 30% changed the AI round robin by only one game,
so it did not address the real cause.

## Tuning changes

### Already applied (needed for the sample combos to connect)

Ordered by measured impact on the routes:

1. **5H startup 9 → 7 and box to `x:10, y:10, w:64, h:92`** — lets C1 and C4
   link 5M/Return Slash into 5H. Largest effect on her pressure and combo
   consistency.
2. **SP1 box `x:-60, y:20, w:200, h:80`, `moveSelf {vx:7, frames:18}`, and
   five multi-hit timings `[1,4,7,10,12]` with launch only on the last** — makes
   SP1 a real 5-hit dash-through (92 damage) instead of one early hit.
3. **Spirit Catch launch `{x:0.2, y:3.0}`, Return Slash launch `{x:0.4, y:3.2}`
   and `pull: 40`** — makes the launcher-to-236S routes in C2 and C4 connect and
   gives the phantom its main juggle role.
4. **623S box width 56 (`x:8, y:38, w:56, h:72`)** — makes the C2 anti-air ender
   and the rising-slash hitbox consistent.

### Kits and AI fixes after the balance report

1. **Removed the inherited `236S` projectile.** Youmu's neutral special was
   merging the base ORB SHOT projectile into Phantom Sweep, so every sweep also
   fired an extra 50-damage orb. The pack now sets `"projectile": null`.
2. **Cut CPU neutral-special spam.** The generic familiar branch no longer
   presses SPECIAL for spirit packs. The spirit AI has a deliberate sweep
   branch with a 60-frame cooldown, and lower rates for Spirit Post and Mirage
   Step. `236S` went from about 40% of landed hits to about 17-19%.
3. **Added regression checks.** `validate-youmu.mjs` now asserts that `236S`
   has no projectile, and the C1 damage check uses the corrected 197 value.

### Proposed, not applied (await approval)

Ordered by expected impact if the 100% win rate holds under a fair test:

1. **SP1 damage or per-hit scaling** — 92 damage for one bar with 5 hits,
   pass-through and invulnerability is the most likely outlier.
2. **Launcher-to-Spirit-Catch loop damage** — C4 reaches 234 and C2 230 from a
   low-risk route; trimming Catch or Return Slash damage would reduce it most.
3. **5H startup back toward 9** — would restore the requested frame data but
   would break or tighten C1/C4; only do this with a replacement bridge.
4. **623S reward or box size** — 80 damage plus launch on a 5-frame
   invulnerable anti-air is strong if she is meant to be a poor defender.
5. **Phantom pip durability** — 3 pips at 180-frame dispersal may be generous
   if the phantom is supposed to be a real vulnerability while away.

## Existing-character regression check

`node tools/youmu-baseline.mjs` runs six scripted 600-frame matches with the
six existing characters and compares state hashes to `tools/youmu-baseline.json`,
saved before the engine changes. Current result: **PASS**, all six hashes
unchanged.
