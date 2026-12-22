# Mokou move table and flow tree

Generated from `characters/touhou/mokou/character.json` by `tools/mokou-balance.mjs`. Frame data is startup/active/recovery at 60 fps. Advantage uses the engine rule (`hitstun + TUNE.hitstunBonus - (total - startup)` / `blockstun - (total - startup)`); KD = knockdown on hit; "—" = utility move with no hit.

| Move | Name | Cmd | Startup/Active/Recovery (total) | Dmg | Hit adv | Block adv | Cancels / Flow | Purpose |
|---|---|---|---|---:|---:|---:|---|---|
| 5L | EMBER JAB | L | 4/2/7 (13) | 26 | +13 | +2 | chain 2L, gatling 5M/2M/5H/2H, special, super | Fast poke. Gatlings into 5M, 2M, 5H or 2H. |
| 5M | STEP STRAIGHT | M | 6/3/11 (20) | 44 | +11 | -1 | chain 2M, gatling 5H/2H, special, super | Short step into a straight punch. |
| 5H | LONG KICK | H | 10/4/18 (32) | 78 | +7 | -6 | chain 2H, gatling 2H, jump, special, super | Long kick. Jump cancel on hit. After PK_SLIDE it becomes RISING HEEL (launcher). |
| 2L | LOW SPARK | 2 + L | 4/2/7 (13) | 22 | +12 | +1 | chain 5L/5M, gatling 2M/5M/2H, special, super | Low poke. Chains straight into 5M. |
| 2M | STEP LOW KICK | 2 + M | 7/3/12 (22) | 40 | +10 | -2 | chain 5M, gatling 5H/2H, special, super | Low kick with a short step. |
| 2H | HEAVEN LAUNCHER | 2 + H | 9/4/16 (29) | 62 | +13 | -2 | jump, special, super | Launcher. Follow with PK_SPRING or a chase jump. |
| jL | AIR JAB | AIR L | 4/3/8 (15) | 24 | +13 | +1 | gatling jM/jH, special, super | Fast air poke. |
| jM | AIR KICK | AIR M | 6/3/12 (21) | 40 | +12 | -1 | gatling jH, special, super | Air kick. Good after a vault or a chase jump. |
| jH | AIR HEAVY | AIR H | 9/5/4 (18) | 68 | +21 | +7 | special, super | Heavy air kick. Pops the foe up for a vault or a dive. Ends most air strings. |
| jS | FLAME DIVE | AIR SPECIAL | 7/24/10 (41) | 50 | KD | -18 | parkour, flow jL/jM/jH | Diagonal fire dive until landing. 50 dmg, burn 1, knockdown. On hit she rebounds up 40 px and a flow window opens. A small flame burns on the floor where she lands. |
| 236S | PHOENIX BIRD | SPECIAL | 14/1/28 (43) | — | — | — | special, super | A fire bird: speed 5.4, 140 frames, 35 dmg, burn 1, 5 chip. |
| 214S | FLAME PILLAR | DOWN + SPECIAL | 18/6/24 (48) | 44 | KD | -15 | special, super | A pillar erupts 95 px ahead: 44 dmg, burn x2, a small launch. It leaves 90 frames of ground fire: 1 burn stack every 30 frames, no hitstun. |
| 623S | RISING PHOENIX KICK | FORWARD + SPECIAL | 5/4/30 (39) | 66 | +1 | -16 | special, super | Rising kick: invulnerable frames 0-8, 66 dmg, launch, burn 1. DETONATE: consumes burn stacks for +10 damage per stack and a bigger launch, then 90 frames of burn immunity. Punishable on whiff. |
| SP1 | FEATHER STORM | SUPER + L | 8/6/28 (42) | 53 | -3 | -18 | special | Level 1. A kick (53) releases a fan of five fire feathers (18 each). 143 total, burn 2 on the kick. |
| SP2 | INFERNO RUN | SUPER + M | 22/24/10 (56) | 60 | -1 | -20 | — | Level 2. A 22-frame tell, then a 24-frame sprint in a flame wake (60 dmg, knockback). She rebounds off the wall and returns for a second hit (75 dmg, launch). Invulnerable frames 0-10. She never leaves the stage. |
| SP3 | UNDYING FLAME | SUPER + H | 8/4/30 (42) | 60 | +3 | -12 | — | Level 3 cinematic finisher. Starts only if the opening strike connects. 300 damage, knockdown, detonates burn. In PHOENIX this becomes UNDYING PHOENIX (420). |
| SP3_PHOENIX | UNDYING PHOENIX | SUPER + H (PHOENIX) | 8/4/30 (42) | 60 | +3 | -12 | — | Level 3 cinematic finisher in PHOENIX. 420 damage (the +20 percent is already included). Knockdown, detonates burn. |
| PK_HOP | FLARE HOP | D (NEUTRAL) | 2/1/11 (14) | — | — | — | parkour, flow jL/jM/jH/jS/PK_CLING | Quick 20-frame short hop, 50 px. Faster than a jump, no invulnerability. Opens air moves and the air flow list. |
| PK_SLIDE | CINDER SLIDE | FORWARD + D | 3/2/19 (24) | — | — | — | parkour, flow 2M/5H/623S/214S/PK_SPRING, 2M->2M@slide, 5H->5H@slide | 24-frame slide, 120 px. Hurtbox height x0.5 on frames 4-18: passes under high attacks and head-height shots, not lows. No hitbox. Flow: 2M SLIDE KICK, 5H RISING HEEL, 623S, PK_SPRING, 214S. |
| PK_TUNNEL | TUNNEL ROLL | DOWN + D | 4/2/22 (28) | — | — | — | parkour, flow 5L/2L/5M, 5L->5L@tunnel, 2L->2L@tunnel, 5M->5M@tunnel | 28-frame roll through the foe. Ignores the pushbox on frames 6-20, hurtbox height x0.6 on frames 4-24, ends behind the foe and turns to face her. No invulnerability. Flow: 5L, 2L, 5M (rear variants). |
| PK_SPRING | RISING SPRING | UP + D | 2/2/32 (36) | — | — | — | parkour, flow jL/jM/jH/jS/PK_VAULT/PK_CLING | High flipping leap: 36 frames of rise, 190 px apex, carries the held direction over a standing foe. Fully vulnerable: a good anti-air beats it. |
| PK_AIRFLIP | AIR FLIP | D (AIR) | 12/1/7 (20) | — | — | — | parkour, flow jL/jM/jH/jS/PK_VAULT/PK_CLING | Zeroes horizontal speed for 12 frames, then sets a new vx from the held direction and adds a small hop. Once per air time. Also the flow follow-up from PK_VAULT (refunded once per combo). |
| PK_VAULT | HEAD VAULT | D (OVER FOE) | 3/2/6 (11) | 14 | +21 | +6 | parkour, flow jM/jH/jS/PK_AIRFLIP | Vault off the foe when her head is 40 px under your feet and 26 px across: 3 startup, 2 active, 6 recovery, 14 dmg, hits high. On hit or block she bounces up (vy 9) and gets one AIR FLIP back per combo. A whiff flies over the foe. |
| PK_WALLKICK | WALL KICK | D (CLING) | 4/6/6 (16) | — | — | — | parkour, flow jL/jM/jH/jS/PK_AIRFLIP/PK_VAULT | Diagonal launch toward the foe from the wall: vx 6.5, vy 9, 16 frames. No damage, no invulnerability. |
| PK_WALLRUN | WALL RUN | UP + D (CLING) | 24/1/29 (54) | — | — | — | parkour, flow jL/jM/jH/jS/PK_AIRFLIP/PK_VAULT | Runs 60 px up the wall in 24 frames, then flips off into a high arc (220 px apex) toward the foe. Fully vulnerable. Leaves a burning line on the wall for the round. |
| PK_DIVE_L | WALL POKE | L (CLING) | 4/4/12 (20) | 28 | +13 | -2 | parkour, flow jL/jM/jH/jS/PK_AIRFLIP/PK_VAULT | Diagonal poke off the wall: 28 dmg, 4 startup, 4 active, 12 recovery. Leaves the wall. |
| PK_DIVE_H | PLUNGING FLAME KICK | H (CLING) | 8/8/14 (30) | 70 | KD | -6 | special, super, parkour, flow jL/jM/jH/jS/PK_AIRFLIP/PK_VAULT | Plunging fire kick off the wall: 70 dmg, burn 1, knockdown. Dives until landing. |
| 2M@slide | SLIDE KICK |  | 8/4/18 (30) | 52 | KD | -6 | special, super | PK_SLIDE flow variant of 2M. Low sliding kick, knockdown. |
| 5H@slide | RISING HEEL |  | 9/4/14 (27) | 72 | +15 | -2 | jump, special, super | PK_SLIDE flow variant of 5H. Rising heel kick, launcher. |
| 5L@tunnel | REAR JAB |  | 4/2/7 (13) | 26 | +13 | +2 | chain 2L, gatling 5M/2M/5H/2H, special, super | PK_TUNNEL flow variant of 5L. Turns to face the foe behind her. |
| 2L@tunnel | REAR LOW |  | 4/2/7 (13) | 22 | +12 | +1 | chain 5L/5M, gatling 2M/5M/2H, special, super | PK_TUNNEL flow variant of 2L. Low poke facing the foe behind her. |
| 5M@tunnel | REAR STEP STRAIGHT |  | 6/3/11 (20) | 44 | +11 | -1 | chain 2M, gatling 5H/2H, special, super | PK_TUNNEL flow variant of 5M. Steps into a straight punch facing the foe behind her. |
| VANISH | ASHEN STEP | BACK + D | 1/1/6 (8) | — | — | — | — | Back + D on the ground or off a connected hit. One bar. Warps behind the foe in a column of flame. |
| BURST | PHOENIX FLARE | D (IN HITSTUN) | 8/4/26 (38) | — | +7 | -12 | — | D in hitstun. One bar. A ring of feathers blows the combo away. |

## Parkour button (D)

| Input | Action |
|---|---|
| D tap (released within 6 frames), neutral | PK_HOP — FLARE HOP |
| D tap, forward | PK_SLIDE — CINDER SLIDE |
| D tap, down | PK_TUNNEL — TUNNEL ROLL (passes through the foe) |
| D tap, up | PK_SPRING — RISING SPRING (UP beats BACK) |
| D tap, back (ground) | VANISH — ASHEN STEP (one drive bar, warps behind the foe) |
| D tap, air neutral | PK_AIRFLIP — AIR FLIP |
| D tap, air near a wall holding toward it | PK_CLING — WALL CLING (free, up to 40 frames) |
| D tap, air over the foe head | PK_VAULT — HEAD VAULT |
| D hold past 8 frames | super meter charge (7-8 frames: nothing) |
| D in hitstun / while blocking | PHOENIX FLARE (burst) / pushblock |
| CLING + D / up + D / L or M / H | PK_WALLKICK / PK_WALLRUN / PK_DIVE_L / PK_DIVE_H |

## Flow windows and variants

Every parkour action opens a 12-frame FLOW window (16 in PHOENIX). Only the moves listed below come out in the window.

| Flow from | Follow-ups |
|---|---|
| PK_HOP | jL, jM, jH, jS, PK_CLING |
| PK_SLIDE | 2M, 5H, 623S, 214S, PK_SPRING |
| PK_TUNNEL | 5L, 2L, 5M |
| PK_SPRING | jL, jM, jH, jS, PK_VAULT, PK_CLING |
| PK_AIRFLIP | jL, jM, jH, jS, PK_VAULT, PK_CLING |
| PK_WALLKICK | jL, jM, jH, jS, PK_AIRFLIP, PK_VAULT |
| PK_WALLRUN | jL, jM, jH, jS, PK_AIRFLIP, PK_VAULT |
| PK_VAULT | jM, jH, jS, PK_AIRFLIP |
| PK_DIVE_L | jL, jM, jH, jS, PK_AIRFLIP, PK_VAULT |
| PK_DIVE_H | jL, jM, jH, jS, PK_AIRFLIP, PK_VAULT |
| PK_CLING | PK_WALLKICK, PK_WALLRUN, PK_DIVE_L, PK_DIVE_H |
| jS | jL, jM, jH |

### Flow variants

| Pressed | After | Variant move |
|---|---|---|
| 2M | PK_SLIDE | 2M@slide (SLIDE KICK) |
| 5H | PK_SLIDE | 5H@slide (RISING HEEL) |
| 5L | PK_TUNNEL | 5L@tunnel (REAR JAB) |
| 2L | PK_TUNNEL | 2L@tunnel (REAR LOW) |
| 5M | PK_TUNNEL | 5M@tunnel (REAR STEP STRAIGHT) |

## Flow tree

```
PK_HOP
  > jL  |  jM  |  jH  |  jS  |  PK_CLING
PK_SLIDE
  > 2M  |  5H  |  623S  |  214S  |  PK_SPRING   [2M => 2M@slide, 5H => 5H@slide]
PK_TUNNEL
  > 5L  |  2L  |  5M   [5L => 5L@tunnel, 2L => 2L@tunnel, 5M => 5M@tunnel]
PK_SPRING
  > jL  |  jM  |  jH  |  jS  |  PK_VAULT  |  PK_CLING
PK_AIRFLIP
  > jL  |  jM  |  jH  |  jS  |  PK_VAULT  |  PK_CLING
PK_WALLKICK
  > jL  |  jM  |  jH  |  jS  |  PK_AIRFLIP  |  PK_VAULT
PK_WALLRUN
  > jL  |  jM  |  jH  |  jS  |  PK_AIRFLIP  |  PK_VAULT
PK_VAULT
  > jM  |  jH  |  jS  |  PK_AIRFLIP
PK_DIVE_L
  > jL  |  jM  |  jH  |  jS  |  PK_AIRFLIP  |  PK_VAULT
PK_DIVE_H
  > jL  |  jM  |  jH  |  jS  |  PK_AIRFLIP  |  PK_VAULT
PK_CLING
  > PK_WALLKICK  |  PK_WALLRUN  |  PK_DIVE_L  |  PK_DIVE_H
jS
  > jL  |  jM  |  jH
```

## Limits and statuses

- **PARKOUR (D)**: D is the parkour button. A TAP (released within 6 frames) is parkour; a HOLD past 8 frames charges super meter. On the ground: forward = CINDER SLIDE, down = TUNNEL ROLL, up = RISING SPRING, neutral = FLARE HOP, back = ASHEN STEP (one bar). In the air: near a wall holding toward it = WALL CLING, over the foe head = HEAD VAULT, otherwise = AIR FLIP. D in hitstun is still PHOENIX FLARE (burst); D while blocking is still a pushblock.
- **WALL CLING**: Sticks to a wall for up to 40 frames with a slow slide. D = WALL KICK, up + D = WALL RUN (60 px up, then a 220 px arc toward the foe), L or M = WALL POKE, H = PLUNGING FLAME KICK, release = drop.
- **FLOW WINDOWS**: Every parkour action opens a 12-frame FLOW window (16 in PHOENIX). Listed moves come out at once, and some normals become variants: after PK_SLIDE, 2M is SLIDE KICK and 5H is RISING HEEL; after PK_TUNNEL, 5L, 2L and 5M come out facing the foe again.
- **AIR BUDGET AND LIMITS**: Two air parkour actions per air time (AIR FLIP, VAULT, WALL KICK, WALL RUN each cost one; CLING is free). Each parkour id once per combo, at most six per combo, +0.06 combo scaling step each, and a 28-frame parkour cooldown after landing from an air parkour action. Parkour gives no meter.
- **BURN**: Burn stacks up to 3 (4 in PHOENIX). Each stack deals 4 damage every 20 frames, ignores combo scaling, adds no hit-stop, stun or combo hit, and NEVER kills (stops at 1 HP). All stacks expire 240 frames after the last one applied. Blocked fire applies no burn.
- **DETONATE**: RISING PHOENIX KICK (623S) consumes all burn stacks on hit for +10 damage per stack and a bigger launch, then the foe is immune to burn for 90 frames. The Level 3 finisher also consumes the stacks inside its total.
- **PHOENIX - NOT OVER YET**: Once per round, the first time her health is at or below 20 percent: when she next leaves stun or wakes up, both fighters freeze for 20 frames and PHOENIX turns on until the round ends. +20 percent damage, burn cap 4 and burn ticks x1.5, parkour cooldown halved, flow windows +4 frames, +50 meter and +25 percent meter gain, and SP3 becomes UNDYING PHOENIX.

## State: PHOENIX — NOT OVER YET

- Trigger: health at or below 20% of max, at the end of hitstun, blockstun or on wake-up; once per round.
- Activation: both fighters freeze for 20 frames; banner "NOT OVER YET" / "PHOENIX"; +50 meter.
- Duration: rest of the round. Mods: damage x1.2, meter gain x1.25, parkour landing cooldown x0.5, flow window +4 frames, burn cap 4, burn tick x1.5; SP3 becomes SP3_PHOENIX.

## Cinematics

- SP3 UNDYING FLAME: `mokou-sp3`, 300 frames, 300 damage. Starts only when the opening strike connects (+0..16 invulnerability on the swing); a blocked swing is a normal blocked hit (5 chip, 22 blockstun).
- SP3_PHOENIX UNDYING PHOENIX (in PHOENIX): `mokou-sp3-phoenix`, 400 frames, 420 damage.
- Both use the `bambooPyre` backdrop.
