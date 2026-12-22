# Twilight Sparkle move table

Generated from `characters/twilight/character.json` by `tools/twilight-balance.mjs`. Frame data is startup/active/recovery at 60 fps. Melee advantage uses the engine validator rule (`stun - (total - startup)`, TUNE hitstunBonus 7 and decay 0.04) on the first hit box: "on hit" and "on block". A projectile has no on-contact advantage; the value shown is the recovery after the startup frame (negative means the foe recovers first, and a shot that travels is safer on block).

| Input | Name | Mana | Book action | Frames / damage | On hit | On block | Cancels | Purpose |
|---|---|---|---|---|---|---|---|---|
| 5L | PAGE FLICK | 0 | spring (no path) | 5/2/8, 24 dmg | +4 | -1 | gatling 5M/2M/5H/2H, special, super | Fast poke and combo starter. The book snaps forward at chest height. |
| 5M | BOOK CROSS | 0 | spring (no path) | 7/3/12, 42 dmg | +2 | -3 | gatling 5H/2H, special, super | Wide horizontal arc and the main combo bridge. |
| 5H | BOOK SLAM | 0 | spring (no path) | 11/4/20, 78 dmg | +3 | -8 | special, super (no gatling, no jump cancel) | Tall overhead slam; the big starter. |
| 2L | LOW POKE | 0 | spring (no path) | 5/2/8, 20 dmg, low | +3 | -1 | gatling 5M/2M/5H/2H, special, super | Low starter. |
| 2M | LOW SWEEP | 0 | spring (no path) | 7/3/12, 38 dmg, low | +1 | -4 | gatling 5H/2H, special, super | Low poke along the ground. |
| 2H | LEVITATION LAUNCHER | 0 | spring (no path) | 10/4/22, 62 dmg, launch | -2 | -10 | jump cancel, special, super | Launcher; jump-cancel into the air chain. |
| jL | AIR FLICK | 0 | spring (no path) | 5/3/9, 22 dmg | +3 | -2 | gatling jM/jH, special, super | Fast air normal. |
| jM | AIR CROSS | 0 | spring (no path) | 7/3/13, 38 dmg | +2 | -4 | gatling jH, special, super | Air combo bridge. |
| jH | AIR SLAM | 0 | spring (no path) | 10/4/17, 64 dmg | +1 | -6 | special, super | Air ender. |
| jS | AERIAL MISSILE | 8 | from the book | 10/1/18, 34 dmg | n/a (projectile/special) | n/a | super | Diagonal-down missile from the book pages. |
| 236S | MAGIC MISSILE | 8 (16 charged) | from the book | 14/1/22, 38 dmg (62 charged) | n/a (projectile/special) | n/a | super | Homing shot, speed 5.8 (6.4 charged), life 140, turn 0.04. Hold S up to 30f (swap at frame 2) for the charged form: 62 dmg, breaks one projectile, pierces a guarding foe for chip only. |
| 214S | TELEPORT | 20 | sigil under her | 3/1/16 (20 total), invuln 0-8 | n/a (projectile/special) | n/a | none (not cancelable on whiff) | 150 px in the held direction (default back), clamped by the walls. 2 charges, 90f cooldown. |
| 623S | LEVITATE | 15 | book thrusts up | 6/3/26, 70 dmg, launch | -3 | -15 | special, super | Air-only grab within 90 px above her; cannot hit a grounded foe. |
| 412S | ARCANE BARRIER | 25 | book spins upright | 8/1/20 | n/a (projectile/special) | n/a | super | A 40-frame shell that absorbs one projectile or melee hit, then breaks with recoil. Not throws or supers. |
| SP1 | STAR BARRAGE | 1 bar | 9/6/28, 220 total (8 shots, first 2 at once) | Slow homing star missiles rise from the open book in a ring. |
| SP2 | GRAVITY WELL | 2 bars | 10/4/30, 150f field | Field centred on the foe at cast: walk -40%, jump -25%, 6 dmg every 20f with no stun, own projectiles +15%. Walk out in about 70 frames. |
| SP3 | STARLIGHT CONVERGENCE | 3 bars | flash 20 / charge 50 / telegraph 12 / beam 140 / recovery 36 | Live non-cinematic beam: 300 dmg over 28 ticks every 5f (10 + 30 last, floored at 70% of prior scaling), band 90 px (ramp 40->90 over 24f, bottom floor 12 px), aim 45-85 at 0.6 px/f from 65, early release with S after 60f ends in 8f, chip 15%, +2.5 guard per blocked tick (70 total), barrier shell 1 hit (next tick +12f), break -> 70f dizzy. |

Air advantage is not listed: the air strings are jump-cancel routes (2H -> jM -> jS / jH). `VANISH` is restyled as ARCANE STEP (into the book, behind the foe) and `BURST` as MANA PULSE (a ring of stars).

Data notes: the charged missile (`236S_CH`) keeps 12/1/22 in the engine data (the charge swaps 1-2 frames into the 14-frame startup); its listed damage is the projectile damage (62).