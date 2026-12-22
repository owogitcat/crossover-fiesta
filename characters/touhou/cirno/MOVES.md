# CIRNO — STRONGEST ICE FAIRY

Simple, scrappy rushdown. Very low damage and health, short range. She wins by
stacking **chill** and punishing a frozen foe. She has no zoning game and no
long combos, so every hit must be earned up close.

- Health: 780 (Reimu 1000, Marisa 1000, Patchouli 850)
- Walk 1.12, dash 1.15, jump 1.05 (the fastest walker on the roster)
- Glide: hold UP while falling, 42 frames per air time at 1.15 fall speed
- Head jump: land on the foe's head to bounce. 10 damage, 26-frame cooldown.
- Supers: 1 and 2 are moves, 3 is a cinematic.

## Chill and freeze

Every clean hit adds one chill stack. The HUD shows three pips under the health
bar, and the foe gets a pale icy edge while chilled.

- 3 stacks: the foe freezes for 36 frames inside an ice block (state `frozen`).
- The next hit cracks the ice: the freeze ends and that hit still lands.
- After any break, the foe is immune to new stacks for 180 frames (3 seconds).
- Stacks also fall off after 300 frames (5 seconds) without a hit.

So at most one freeze happens in any 3-second window. A steady stream of hits
lands 5 freezes in 1200 frames; the foe is frozen about 15% of that time.
`node tools/validate-cirno.mjs` runs that simulation.

## Move table

S/A/R = startup/active/recovery in frames. HIT and BLK are frame advantage on
the first hit, with TUNE.hitstunBonus 7 and cancelDelay 3.

| Input | Move | S/A/R | Damage | Chill | HIT | BLK | Cancels | Purpose |
|---|---|---|---|---|---|---|---|---|
| L | Fairy Jab | 3/2/6 | 24 | 1 | +13 | +2 | 5M 2M 5H 2H, special, super | Fast poke, best starter |
| M | Cold Elbow | 5/3/9 | 40 | 1 | +12 | 0 | 5H 2H, special, super | Steps in, second stack |
| H | Icicle Swing | 8/3/14 | 58 | 1 | +10 | -2 | 2H, special, super, jump | Her best normal, range 46 |
| 2+L | Frost Toe | 4/2/7 | 22 | 1 | +11 | 0 | 5L 2M 5M 2H, special, super | Low starter |
| 2+M | Snow Kick | 6/3/10 | 34 | 1 | +10 | -2 | 2H 5H, special, super | Long low, gatling into launcher |
| 2+H | Frost Upper | 9/4/19 | 56 | 1 | +6 | -8 | special, super, jump | Launcher, hold UP to chase |
| jL | Air Poke | 3/3/7 | 22 | 1 | +13 | +1 | jM jH, special, super | Air starter |
| jM | Air Spin | 5/4/10 | 36 | 1 | +12 | -1 | jH, special, super | Chase-jump follow-up |
| jH | Air Hammer | 6/5/13 | 56 | 1 | +11 | -3 | special, super | Air ender |
| jS | Ice Dive | 10/34/12 | 46 | 1 | -17 | -32 | super | Dive, knocks down |
| 236S | Ice Shard | 9/1/20 | 26 (shot) | 1 | +2 | -11 | special, super | Straight projectile, the only range she has |
| 623S | Snowman Kick | 12/2/22 | 34 (shards) | 1 | -1 | -14 | special, super | Builds a snowman, kicks it, shards fly |
| 214S | Ice Sword Spin | 11/12/18 | 14+16+28 | 1 (last) | -9 | -20 | special, super | Three spins, last one knocks down |
| 412S | Claymore Slam | 7/3/24 | 66 | 2 | +6 | — | — | Command grab, cannot be blocked |
| 623SA | Snowman Slam | 8/30/14 | 54 (air) | 1 | -13 | -30 | — | Air special: rides a snowman down |
| SP1 | Icicle Rain | 12/1/26 | 4x22 | 0 | — | — | — | Level 1: four icicles fall |
| SP2 | Ice Hammer | 16/4/22 | 26+30+34+46 | 1 (last) | +3 | -12 | — | Level 2: ground pound, knocks down |
| SP3 | Perfect Freeze | 12/4/24 | 60 + cinematic | 0 | — | — | — | Level 3: a KO leaves the foe in ice |
| BURST | Frost Burst | 8/4/26 | 36 | 1 | +1 | -16 | — | Escape a combo, one bar |
| VANISH | Ice Step | 1/1/6 | 0 | 0 | — | — | — | Back + DRIVE, one bar |

Specials also cancel into each other. 412S does not cancel; it is a committed
grab with 24 frames of recovery.

## Sample combos

Both routes use only the engine's real cancel rules: gatling, special cancel,
and the stun timing. The validator checks them.

1. **2L > 5L > 5M > 236S** — low starter, three chill stacks, freeze on 5M,
   then the shard cracks the ice. 22 + 24 + 40 + 26.
2. **5L > 5M > 5H > 214S** — same freeze idea with a better starter. The spin
   hits the frozen foe three times, and its last hit knocks down.

Level 3 runs on the shared cinematic script. Her pack scales that damage by
0.85 (`cinematicScale`), so the cut ends near 355 instead of Reimu's 420. That
keeps the lowest-damage fighter from borrowing the biggest super.

## Weaknesses

- Lowest health on the roster. One good Reimu combo is a third of her life.
- Damage is low: her best single hit is 66, and a full route stays near 150.
- Range is short: 5M reaches 36 px and 5H 46 px, against Reimu's 52 and 58.
- Her specials are slow (9 to 16 frames) and punishable on block.
- One freeze per 3 seconds at most, so she cannot lock a foe down.
- The command grab has short reach and long recovery when it whiffs.
- No full-screen tool. The shard is slow to recover and easy to jump.

## Engine changes this pack needed

All are data-driven and generic; no engine code names Cirno.

- `src/status.js` — statuses from `character.json`: stacks, decay, onFull
  freeze, break-on-hit, and an immunity window. Hits carry
  `"status": ["chill", 1]`; the projectiles export it too.
- Fighter: `frozen` state, ice block and chilled outline draw, `glide` and
  `headJump` packs fields, and `airSpecial` for the air version of 623S.
- Moves/combat: `hit.status` and `hit.unblockable` flow from pack data to the
  hit. An unblockable hit skips the guard, which is the command grab.
- HUD: status pips under the health bar, plus an IMMUNE marker.
- Cinematic: `theme.freezeKO` keeps a KO'd foe in the ice block, and the new
  `frost` backdrop for level 3.

## Art

The pack draws the GIFs in this folder. `sprite` lists 37 animations over 20
files, one file per move or state. Each file has its own pivot, measured from
the centre of its lowest pixels, so her feet sit on the floor in every pose.
Scale is 0.29: her idle art is 311 source pixels tall, which lands at about 90
world pixels, close to Marisa's 99.

Blocking and crouch blocking reuse the crouch GIF, and the get-up uses the
knockdown GIF, because the art has no separate frames for them. The HUD
portrait is the top of the idle frame.

`node tools/validate-cirno.mjs` fails if a slot or a state has no art, if a
file is missing, or if a pivot falls outside its GIF.
