# ALICE — SEVEN-COLOR PUPPETEER

Blue and gold. Two dolls do the work. Her own normals are the shortest and
weakest in the roster. When the dolls are down she is the worst character in
the game for five seconds.

Run `node tools/validate-alice.mjs` to print this table from the pack and check
both sample combos against the engine's cancel rules.

## The doll cycle

| Step | Trigger | What happens | Numbers |
| --- | --- | --- | --- |
| Spawn | round start | one doll is seeded behind her | 1 of 2, 80 HP |
| Follow | default | floats behind Alice, string visible | 52 px back, speed 3.6 px/f |
| Summon | 236S | calls the next doll; if both are out, sends both in | 12/1/24, no damage |
| Command | 236S with two dolls | both dolls fly at the foe and swing | mode `attack` |
| Attack | automatic in `attack` mode | one hit in front of the doll | 10/3/14, 24 dmg, 48 f between swings |
| Stay | 214S swap, 623S lift | a doll holds the spot it was placed on | anchor set once |
| Return | jS (air special) | dolls stop attacking and follow again | at dive start |
| Hit | any foe move or shot overlaps it | doll takes 85% damage, the foe gains meter | 26x40 hurtbox, +6 meter |
| Death | doll HP reaches 0 | doll leaves the field, foe gains a bonus | +30 meter |
| Cooldown | after a death | 236S cannot summon; the HUD pips empty | 300 f (5 s) |

Two dolls plus a commanded pincer is the whole game plan. A doll in front of
her body-blocks a poke: the attack hits the doll instead of Alice.

## Move table

S/A/R = startup / active / recovery in frames at 60 fps. HIT and BLK are the
first-hit frame advantage, using the engine's `hitstunBonus` (7).

| Input | Move | S/A/R | Damage | On hit | On block | Cancels | Purpose |
| --- | --- | --- | --- | --- | --- | --- | --- |
| L | STRING JAB | 4/2/8 | 22 | +12 | +1 | gatling, special, super | Fast starter, shortest poke |
| M | PUPPET BACKHAND | 7/3/12 | 40 | +9 | -3 | gatling, special, super | Her longest normal, still short |
| H | THREAD SNAP | 11/4/19 | 62 | +6 | -7 | gatling, special, super, jump | Heavy ender into a command |
| 2+L | LOW THREAD | 5/2/8 | 20 | +11 | 0 | gatling, special, super | Low starter |
| 2+M | ANKLE STRING | 8/3/13 | 36 | +8 | -4 | gatling, special, super | Low into launcher |
| 2+H | PUPPET LIFT | 10/4/21 | 56 | launch | -9 | special, super, jump | Launcher, dolls follow the chase |
| AIR L | AIR JAB | 3/4/8 | 20 | +12 | 0 | air gatling, special, super | Fast air starter |
| AIR M | AIR THREAD | 6/4/11 | 36 | +12 | -1 | air gatling, special, super | Mid air link |
| AIR H | AIR SNAP | 8/6/16 | 56 | +8 | -6 | special, super | Air ender |
| AIR S | THREAD DIVE | 10/34/14 | 52 | knockdown | -34 | super, doll return | Dive, calls the dolls home |
| S | DOLL CALL | 12/1/24 | 0 | - | - | special, super | Summon the second doll, or send both |
| FWD+S | STRING LIFT | 5/4/28 | 82 | +1 | -16 | special, super, jump | Invulnerable anti-air; a doll rises too |
| DOWN+S | PUPPET SWAP | 10/1/18 | 0 | - | - | special, super | Trade places with a doll: the cross-up |
| BACK+S | NEEDLE VOLLEY | 14/1/22 | 0 | - | - | special, super | Each doll fires a 26-damage needle |
| SUPER+L | THOUSAND DOLLS (L1) | 8/1/30 | 5x22 + dolls | - | - | none | Five thrown dolls in a quick burst, then a doll volley |
| SUPER+M | TANDEM PLAY (L2) | 6/3/30 | 30x4 + doll | launch | -22 | none | A doll pincers from behind while Alice hits |
| SUPER+H | GIGADOLL (L3) | 14/4/26 | 70 + cinematic | - | - | none | Cinematic summon of the gigadoll |
| DRIVE (in stun) | THREAD BURST | 8/4/26 | 36 | +1 | -16 | none | Combo escape |
| BACK+DRIVE | STRING STEP | 1/1/6 | 0 | - | - | none | One-bar warp cancel |

A `-` means the move has no body hit; its value comes from the doll command or
the projectile.

## Two sample combos (legal under the engine's cancel rules)

1. **`2L > 5L > 5M > 5H > 236S`**
   Low poke into a light chain, then a heavy that special-cancels into a doll
   command. Use it when a doll is already out: 236S becomes "send", so both
   dolls hit while the foe is still in the heavy's stun. 20 + 22 + 40 + 62
   before scaling, plus 24 per doll hit.
2. **`2M > 2H > UP chase > jL > jM > jH`**
   Low kick into the launcher, chase jump, then the air chain. 36 + 56 + 20 +
   36 + 56 before scaling. The dolls do not follow the jump; call them back
   with jS or leave them to cover the ground.

A third string for when the foe respects the dolls: `5L > 5M > 412S`. The
volley is special-cancelled from 5M, and one needle from each doll covers the
gap the short normals cannot.

## Weaknesses

- **The shortest normals in the roster.** 5M reaches 47 px from her centre
  (Reimu's 5M reaches 60). Without a doll she cannot start a fight.
- **A doll dies in four light hits** (80 HP, 85% damage taken). Two heavies are
  enough. Each hit gives the foe 6 meter; a kill gives 30, nearly a third of a
  bar.
- **Five-second lockout.** After a doll dies, 236S cannot summon for 300
  frames. The bind is 37 frames long and does nothing in that window, so it is
  a free punish.
- **Dolls do not guard or block.** A projectile that misses Alice still breaks
  a doll in its path.
- **Doll attacks are slow.** 48 frames between swings and a 10-frame wind-up,
  so a doll is not a meaty. It is coverage.
- **214S leaves her on the wrong side.** 18 frames of recovery after the swap,
  and the doll stays put: a blocked swap can be punished on either side.
- **412S needs dolls.** With none, it throws a single 26-damage needle and
  spends 37 frames.
