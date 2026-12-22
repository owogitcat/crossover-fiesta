# Reisen move table

Generated from `characters/touhou/reisen/character.json` by `tools/reisen-balance.mjs`. Frame data is startup/active/recovery at 60 fps. Melee advantage uses the engine validator rule (`stun - (total - startup)`, TUNE hitstunBonus 7 and decay 0.04); projectile values marked "point blank" use `stun - recovery` for a bullet that hits on the first active frame. "pb" = point blank, so a shot that travels is safer on block and slower to hit.

| Slot | Move | Ammo | Dmg | Hit adv | Block adv | Cancels | Purpose |
|---|---|---:|---:|---:|---:|---|---|
| 5L | PISTOL JAB | 0 | 22 | +3 | -2 | gatling 5M/2M/5H/2H, special, super | Fast poke and combo starter; short reach. |
| 5M | PISTOL WHIP | 0 | 40 | -1 | -6 | gatling 5H/2H, special, super | Small forward step, pushes the foe a little. |
| 5H | SHOULDER BASH | 0 | 62 | +1 | +0 | gatling 2H, special, super, jump | Wide hit, big pushback, +0 on block. |
| 2L | LOW JAB | 0 | 18 | +2 | -3 | gatling 5L/5M/2M/5H/2H, special, super | Low starter. |
| 2M | LOW SWEEP KICK | 0 | 36 | -2 | -7 | gatling 5H/2H, special, super | Low poke. |
| 2H | SKY SHOT | 1 | 50 | -6 | -14 | special, super, jump | Launcher (11/4/24, 50 dmg). Empty magazine: 34 dmg uppercut with a short launch. |
| jL | AIR JAB | 0 | 20 | +1 | -4 | gatling jM/jH, special, super | Fast air normal. |
| jM | AIR KICK | 0 | 34 | +0 | -5 | gatling jH, special, super | Air combo bridge. |
| jH | AIR HEAVY | 0 | 52 | -2 | -8 | special, super | Air ender. |
| jS | AIR SHOT | 1 | 26 (pierce 32.5) | -11 (frame data) | -19 (frame data) | super | 9/1/18. 45-degree shot down, speed 7.2, life 60. Empty: dry click with 14 landing lag. |
| S | SNAP SHOT | 1 | 36 | -1 pb | -6 pb | cancel from 5L/5M, super | 9/1/16. Fast thin bullet: speed 7.5, life 90, hitstun 15, push 2.2. Bread-and-butter poke. |
| 236S | TRI-BURST | 3 | 30 x3 | -12 pb (last) | -17 pb (last) | super | 13/9/26. Three bullets low/mid/high 5f apart, speed 5.8, hitstun 14. Fires what remains when low. |
| 214S | ILLUSION DECOY | 0 | 24 blast | n/a | n/a | super | 20/1/22, 120f cooldown after pop/expiry. Decoy walks 180f at 1.6 px/f, pops on contact or when hit (24 dmg, hitstun 12, +4 meter, blast radius 56). Neutral S detonates it (10f fuse). |
| 623S | BACKHOP SHOT | 1 | 28 | -6 (validator) | -17 (validator) | super | 7/4/22. Hop back 90 px, invulnerable frames 0-6, shot up-diagonal (speed 6.2). Empty: hop only, no shot. |
| 412S | RELOAD | 0 | none | utility | utility | block cancel from frame 34 only | 44f, active window 22-31. Perfect: 32f + 2 lunatic rounds. Jam: +10f. Flash (cancel from connected normal): 30f, fills to 4. Vulnerable throughout. |
| 421S | LUNATIC GAZE | 0 | 10 + status | n/a | n/a | super | 1 bar. 18/1/28. Instant beam 220 px long, held 12f. 10-frame red eye tell. On hit: DISORIENT 150f. Blockable and jumpable. |
| VANISH | WAVELENGTH SLIP | 0 | none | n/a | n/a | none | 1 bar, back + drive. Fades out and reforms behind the foe. |
| BURST | LUNATIC SHOCKWAVE | 0 | 52 | +0 | -12 | none | 1 bar, drive in hitstun. |
| SP1 | MAGAZINE DUMP | all left (2+) | 40 x rounds | depends | depends | none | 1 bar, 7/18/30. Needs 2+ rounds. Fires every round left in a fan (speed 7, 3f apart), then refills to 6. |
| SP2 | PHANTOM SQUAD | 0 | 3 clones x 3 shots x 30 | n/a | n/a | none | 2 bars, 14/40/28. Decoy splits into 3 clones with staggered 3-shot volleys at different angles; clones do not block; a hit pops a clone. Refills to 6 at the end. |
| SP3 | LUNATIC RED EYES | 0 | 300 total | cinematic | cinematic | none | 3 bars. Shot-timeline cinematic, 330f. Six hits: 40 x 5 + 100, knockdown on the last, refills to 6. |

## Ammo rules

- Magazine 6 rounds, refills to 6 at the start of each round unless Options > KEEP MAGAZINE is set to BETWEEN ROUNDS.
- Projectile cap: 3 gun bullets on screen (capTag `shot`). **A blocked shot is not fired and spends NO ammo** (trace: `CAP 3 - SHOT BLOCKED, NO AMMO SPENT`). Gaze is one at a time; SP2 clone bullets are exempt; decoy blast is not a bullet.
- Partial burst: 236S or SP1 with fewer rounds fires what remains, then shows a dry click (presentation only, no extra frames).
- Dry click: 6 startup, 14 recovery, can cancel into a reload from frame 8. Walking, jumping, blocking and melee stay available.
- Reload 412S: 44 frames, window 22-31 (buffer from frame 19). Perfect: 32 frames + 2 lunatic rounds. Jam: +10 frames, no bonus. Flash reload (cancel from a connected normal, hit or block): 30 frames, fills to 4.
- Lunatic rounds: +25% damage, +2 hitstun, pierces one object (decoy or one projectile). Does not stack; a new reload replaces them.
- Neutral S with a live decoy detonates it (10-frame fuse). Snap Shot through her own decoy is fired with a cancel (5M > S) or Tri-Burst (236S); directional specials always fire.
