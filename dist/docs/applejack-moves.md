# Applejack - move table

All numbers are the live values in `characters/applejack/character.json` (frames at 60 fps: startup / active / recovery).
This table shows the pack **after the approved tuning pass** (see "Applied tuning" below); the first-delivered values from the
brief are noted where they changed. Advantage is measured headlessly against a standing Twilight (gap in px in the last column):
the hit pass and the block pass (defender at the wall) count frames until each fighter is free again.
Positive = Applejack acts first. Air normals have no fixed advantage (it depends on when she lands), so their data
columns are given instead.

## Normals

| Move | Input | S/A/R | Dmg | Guard | Hit adv | Block adv | Cancels (window) | Purpose |
|---|---|---|---|---|---|---|---|---|
| 5L HOOF JAB | L | 5/2/8 | 22 | mid | +8 | +4 | gatling 5M, 2M, 5H, 2H; special; super (24f) | Fast starter and the auto-combo opener (hitstun 11) |
| 5M HOOF HOOK | M | 7/3/12 | 40 | mid | +5 | +2 | gatling 5H, 2H; special; super (24f) | Small forward step, the bridge of every chain (hitstun 13) |
| 5H HAYMAKER | H | 11/4/24 | 72 | mid | +1 | -9 | gatling 2H; special; super; jump (22f) | Big damage and her only armor: absorbs ONE non-multi, non-throw hit on frames 7-10 at half damage, no stun |
| 2L LOW JAB | 2+L | 5/2/8 | 19 | low | +7 | +2 | gatling 2M, 5M, 2H; special; super (24f) | Low poke that starts the same chains (hitstun 10) |
| 2M LOW BUCK | 2+M | 7/3/12 | 35 | low | +4 | 0 | gatling 2H, 5H; special; super (24f) | Low hit into the launcher (hitstun 12) |
| 2H UPPER BUCK | 2+H | 10/4/22 | 58 | mid | +32 (knockdown) | -8 | special; super; jump (26f) | Launcher; the rear box (`backBox`, 46 px behind her) hits a foe who jumped over her (Back Buck, anti-crossup) |
| jL | air L | 5/3/9 | 21 | high | landing | landing | gatling jM, jH; special; super (24f) | Fast air poke |
| jM | air M | 7/3/13 | 34 | high | landing | landing | gatling jH; special; super (24f) | Chase-jump meat |
| jH | air H | 10/4/18 | 56 | high | landing | landing | special; super (22f) | Downward hoof: from frame 11 she plunges down fast (stomp on landing) |
| jS APPLE DROP | air S | 8/1/14 | 38 | high | projectile | projectile | super only | Diagonal-down apple, costs 1 apple; denied with NO APPLES when empty |

## Specials

| Move | Input | S/A/R | Dmg | Guard | Hit adv | Block adv | Cancels | Purpose |
|---|---|---|---|---|---|---|---|---|
| 236S APPLE TOSS | S / 236+S | 15/1/24 | 40 + 20 | mid | +14 | -1 | super (16f) | Flat-arc apple, speed 4.6, life 120, gravity 0.16, bounces once for 20 (a target takes 40 on the fly OR 20 after the bounce, never both). Costs 1 apple |
| 236S_EMPTY | S with 0 apples | 4/1/12 | 0 | - | punishable | punishable | none | Harmless empty-basket gesture, 12-frame recovery, no projectile |
| 214S LASSO | 2+S | 14/3/26 | 30 | mid | +14 | -7 | super (12f) | 110 px reach after tuning (was 150); on hit drags the foe 70 px in over 10 visible frames and leaves her +6, so 5M, 2H and 5H all connect (5M link window: 5 frames). The pull stops at the attacker gap clamp (44 px). A whiff starts the 45-frame rope cooldown icon |
| 623S HEADBUTT | 6+S | 12/6/22 | 80 | mid | +10 | -5 | super (12f) | Leaping headbutt that drives her far forward (over 100 px) |
| j623S AIR HEADBUTT | air 6+S | 10/6/20 | 80 | high | landing | landing | super (12f) | The same headbutt in the air; ends routes after jS |
| 412S STOMP | 4+S, hold S to charge | 10/3/22 | 46/58/72/88 | low | +34 (tap) | -10 (tap) | super (10f) | Charge levels at 0/12/24/38 held frames: range 46 / 130 / 260 / 700 px, damage 46 / 58 / 72 / 88, all knockdown. No armor: she has no help against frontal pressure while charging |
| VANISH: HAT-TIP DODGE | back + D after a connected hit | warp | - | - | - | - | - | Sidestep warp 110 px away, invulnerable 0-8, costs one 100-drive bar, hat-tip glint |
| BURST: STAMPEDE SHOVE | drive in hitstun | system | - | - | - | - | - | Escape a combo with a shove of dust and straw |
| DRIVE_IMPACT | down + drive | 14/5/26 | 100 | mid | - | - | - | Shared system move |

## Supers

| Move | Input | S/A/R | Dmg | Guard | Advantage | Purpose |
|---|---|---|---|---|---|---|
| SP1 APPLE HEADBUTT (L1) | P+L, 1 bar | 8/6/32 | 130 | mid | +20 (knockdown); on block -16, chip 10 | Tuned from 200 dmg / 26 recovery / 300 px travel. Massive headbutt that drives her 150 px forward, invulnerable on frames 0-8 |
| SP2 ROUND-UP (L2) | P+M, 2 bars | 16/4/40 | 40 + 5x44 = 260 raw | mid | +67 (launch, 6 hits, 206 scaled as a combo); on block the first hit is blocked (chip 3) and the 5 follow-ups connect as hits (84 total at the wall) | Lasso dash, reach 220 px, pull 200 + 10 frames, then 5 heavy hits and a launch; 4-frame wind-up tell; 60+ frames of whiff recovery |
| SP3 SWEET APPLE ACRES STAMPEDE (L3) | P+H, 3 bars | 12/4/24 | 300 in the shot (4 x 45 + 120) | mid | cinematic, foe ends in knockdown | Only starts when the opening lasso/buck connects: blocked or whiffed opener = plain chip/whiff, no cinematic |

Version note: the engine measures the `SP2` whiff lock at 68 attack frames (16 + 4 + 40 plus the dash's 8 extra frames).

## Sample combos (headless test `tools/applejack-test.mjs`)

| Combo | Result | Notes |
|---|---|---|
| 5L > 5M > 5H > 236S | 4 hits, 149 dmg (22, 37, 60, 30) | The ground BnB; cancel each hit at contact + 3 frames |
| 214S > 5M > 2H > jM > jH | 5 hits, true combo | Lasso at gap 100; press the next button as soon as she is free |
| 5M > 2H > jS > j623S | 4 hits, 186 dmg (40, 53, 32, 61) | Jump at contact + 3 of 2H, hold forward, jS at air frame 3, then 6+S on the frame jS ends or 1 frame later (the tightest input she has: 2 frames) |
| Corner: 2H > jH > 214S > 5H > SP1 | 5 hits, 278 dmg (58, 52, 25, 55, 88) | jH pressed 5-10 frames after leaving the ground for the full route (4-10 lands the jH itself) |

## Weaknesses (measured)

- **No fast way in:** walk is exactly average (2.5 px/frame like Reimu and Reisen); 623S is the only forward lunge and it is -5 on block. Her ranged tools lose to fast projectiles: the apple is slow (speed 4.6, 15-frame startup, -1 on block) and only one is out at a time. After tuning the CPU spends 0.4 apples per game, so the basket stays full and the toss is barely used.
- **Lasso is dangerous to whiff:** 26 recovery frames, 45-frame rope cooldown icon, and only 110 px of reach; the level-2 AI punished a point-blank whiff 13 of 13 times for 48-282 damage (average 182). The CPU's lasso hit rate in the round robin is 26%.
- **Armor beats single hits only:** 5H armor takes exactly one non-multi, non-throw hit on frames 7-10 only, at half damage.
- **412S has no help against frontal pressure:** no armor, 10-frame startup and the charge freezes the move at frame 9; the tap is -10 on block.
- **Apples run out:** 236S and jS are the only spenders, regen is 1 per 150 frames and pauses in hitstun; with 0 apples 236S becomes the empty gesture and jS is denied.
