# Shot-timeline cinematics

A level 3 cinematic can be data instead of a hand-written update function.
`src/cinematic/player.js` reads the data and drives the fighters, the camera,
the backdrop and the damage. `src/cinematic/schema.js` checks the data.

The old hand-written level 3s stay in `src/cinematic.js`. A pack picks one with
`cinematicVariant`:

- `"fantasy-seal"` (or no setting for Reimu SP3): the data file below.
- `"classic"`: the old path in `cinematic.js`.

## Files

- `src/cinematics/reimu-sp3.js` — the FANTASY SEAL shot list.
- `src/cinematic/player.js` — `ShotPlayer`, the runtime.
- `src/cinematic/schema.js` — `validateShot(data)` returns `{ ok, errors, warnings, total }`.
- `src/cinematic/backdrops.js` — the backdrop registry the shots name.
- `tools/cinematic-test.mjs` — headless test: plays the whole timeline.

Run the test:

```
node tools/cinematic-test.mjs
```

It plays every data file in `src/cinematic/shots.js` and checks damage, final
state and the camera range on every frame.

## Timing

Frames are 0 based. The first frame of the scene is 0; the player receives 1
for that frame and works with `t = frame - 1`. Shots must be contiguous and
start at 0. `to` is exclusive.

## Top level

| Field | Meaning |
| --- | --- |
| `id` | shot id, also the `cinematicVariant` value |
| `character`, `move` | which pack and move it belongs to (`SP3`) |
| `name` | move name, shown on the cut-in |
| `level` | 3 |
| `frames` | total length |
| `cost` | bars, for reference; the fighter checks `TUNE.superCost` |
| `damage` | total; must equal the sum of `hits[].dmg` |
| `theme` | `{ glow, accent }` colours |
| `staging` | fixed marks: `{ attacker: { x, facing }, defender: { x, facing } }` |
| `cameraLimits` | allowed `x`, `y`, `zoom` for the whole scene |
| `shots` | the shot list |
| `hits` | every hit, in frame order |
| `lines` | subtitles, with `at`, `text`, `hold` |
| `events` | timeline events; `{ type: 'subtitle', at, text, hold, voice }` is a voice line with a stored `voice` id |
| `mannequin` | `true` draws both actors as the procedural mannequin in each pack palette |
| `freezeImmune` | frames of freeze immunity given to the foe when the scene ends |

## A shot

```js
{
  id: 'orbs',
  name: 'THE ORBS',
  from: 90, to: 150,
  backdrop: { id: 'toriiVoid', params: { glow: '#ff3b30', density: 0.45 }, dim: 0.3 },
  camera: {
    preset: 'orbit',
    cut: true,
    keys: [{ at: 90, zoom: 2.2, y: 46 }],
    range: { x: [560, 840], y: [10, 90], zoom: [1.9, 2.7] },
  },
  actor: {
    attacker: { x: 560, facing: 1, anim: 'idle', rate: 0 },
    defender: { x: 700, facing: -1, anim: 'hit', hold: 1 },
  },
  draw: { orbs: 'ring' },
  fx: [{ at: 92, kind: 'ring', x: 'defender', y: 56, color: '#ffffff', r: 70 }],
  counter: true,
  hold: false,
}
```

### Backdrop

- `id` names a registered backdrop; `params` are its sliders. Registered:
  `starfield`, `toriiVoid`, `starTunnel`, `puppetTheater`, `frozenLake`,
  `libraryNight`, `redMoonNight`, `sunburst`, `scarletGate`, `cherryNight`,
  `sunflowerMeadow`, `moonBamboo`, `bambooPyre`, `appleOrchard`.
  `appleOrchard` params: `dawn` (sky warmth, 0 to 1), `dust` (ochre stampede
  haze over the far field) and `warm` (low sun wash). It draws a low sun, two
  hill layers, a rail fence, grass and rows of apple trees in world x, so a
  pan passes the trunks.
- No `id` leaves the normal stage and only applies `dim` or `light`.
- `light` (0 to 1) is a pale wash over the stage, for a daylight look.
- `dim` (0 to 1) darkens the backdrop.
- `vignette` is a colour for the soft edge bands (shrine red, for example).
- `clearAt` drops the backdrop at that frame, so the normal stage can return
  inside the same shot (after a white flash, for example).
- `keys: [{ at, params }]` animates numeric params between keys (curtain
  `open`, `freeze`); keys must sit inside the shot.
- `puppetTheater` params: `open` (curtain opening, 0 shut to 1 wide) and `lamps`
  (footlight brightness, 0 to 1). Its hanging dolls draw with the loaded doll
  sprites (`vfx.drawDollArt`), with a blocky fallback for previews that have no
  roster loaded.

### Camera

`preset` is one of `face`, `path`, `orbit`, `cuts`, `seal`, `release`.

`keys` are explicit keyframes and override the preset: `at` (frame), `x`, `y`
(camera height), `zoom`. `x` may be a number, `attacker`, `defender`, `mid`, or
`{ of: 'defender', dx: 20 }`. A key that leaves a field out keeps the value from
the preset or the key before it. Keys interpolate with a smooth ease.

`range` is the allowed `x`, `y`, `zoom` for this shot. The player clamps to it
every frame, and the test checks that no frame leaves it. `range` must sit
inside `cameraLimits`.

`cut` snaps the camera on the shot's first frame. `ease` is the smoothing for
the other shots (0 to 1, default 0.24).

### Actors

Each side has an optional base `x`, `y`, `facing`, `anim`, `rate`, `hold` and
`state` (for example `'frozen'` for the ice block).
`hold` pins one animation frame; otherwise the frame is `(t - shot.from) * rate`.
`free: true` lets a knocked-down defender play its shot pose (for example a
laid-out `knockdown` pose) after the big hit.
`keys` move the fighter inside the shot: `{ at, x, y, facing }`, smoothly
interpolated. All of this happens while both fighters are in the `cinematic`
state, so the normal movement code never runs.

### Draw flags

- `orbs`: `ring`, `strike`, `merge`, `drop`.
- `chains`: thin chains of light hold the foe.
- `floorSeal`: a spinning talisman circle on the floor.
- `sealBack`: a talisman on the foe's back after frame 264.
- `talismanHold`: a talisman between Reimu's fingers.
- `talismanRain`: talismans flutter down over the stage.
- `beam`: `{ at, grow, until, fade, height, offset }` — a huge rainbow beam
  from the attacker along its facing. It uses `vfx.beam`, the same art and the
  same BEAM palette as the classic level 3.
- `device`: `{ at, dx, y, color }` — a small lit gadget in the attacker's hand.
- `charge`: `{ at, dx, y, starAt }` — stars stream into a point, then a
  five-point star forms in front of it.
- `glow`: `{ x, dx, y, r, color }` — a soft light on one spot.
- `smoke`: `{ x, dx, y }` — drifting smoke, rising.
- `scorch`: `{ x }` — burn marks on the floor.
- `groove`: `{ len }` — a groove torn in the floor at the attacker's feet.
- `dust`: falling star dust.
- `snow`: drifting snow across the frame.
- `wash`: `{ colors, span, alpha }` — a sky wash that steps through colours.
- `ink`: `{ shape, x, y, at, until, size, dir, color, glow, alpha }` — ink-brush
  stance stamps (`tiger`, `crane`) drawn behind the fighters. `glow` adds a soft
  halo in that colour.
- `qiRings`: `{ x, at, until, count, every, life, rise, rx, colors }` — rings of
  qi rising from the floor behind the fighters.
- `dragon`: `{ mode, x, y, at, to, until, len, amp, scale, width, offset }` — a
  rainbow dragon: `spiral` rises around the attacker, `launch` sweeps at the foe.
  It uses `vfx.drawRainbowDragon`, the same art as the live SP3 summon.
- `petals`: `{ count, speed, colors, freeze, freezeAt }` — drifting cherry petals.
- `zzz`: `{ x, dx, y, at, until, count, every, life, color, alpha }` — floating
  Z glyphs for a nap or the sleepy aftermath.
- `mirages`: shimmering copies of the attacker.
- `cut`: `{ at, hold, y, slope, color, width }` — a single bright cut across the frame.

Anchors (`x`) accept `attacker`, `defender`, `mid` or a number.

### Generic shot props (`draw.props`, `draw.propsFront`)

Each prop is `{ kind, x, y, from, to, ... }` and draws between `from` and
`to` (inclusive) behind the actors (`props`) or over them (`propsFront`).
Existing kinds: `birds`, `turnWave`, `vines`, `lilyRing`, `beamFan`,
`firePillar`, `featherFall`, `burnLine`, `sealCircle`, `fireWings`, `phoenix`,
`bloomPile`. These four are shared by any shot that wants them:

- `appleRain`: `{ n, spread, colors, slowFrom, slowTo }` — apples fall from the
  top at full speed until `slowFrom`, then drift in slow motion until `slowTo`
  and settle on the floor with a small squash.
- `stampede`: `{ n, speed, scale, colors, dust }` — wooden apple carts and
  barrels rolling left from `x` with dust clouds behind the wheels.
- `strawBurst`: `{ n, colors, straw }` — a burst of juice drops and straw
  strands thrown out from `x`, `y` and falling under their own weight.
- `glint`: `{ size, life, color }` — a four-ray star glint with a hot core, for
  a hat-tip or a gleaming badge.

### Effects and display

`fx` runs on one frame. Kinds: `impact`, `shake`, `ring`, `burst`, `text`,
`speed`, `shockwave`. `x` accepts the same anchors as the camera keys, and
`y` is height above the floor.

`counter: true` shows the climbing hit counter.
`hold: true` draws a held frame over the blast; `holdAt` and `holdLen` pin the
hold to a chosen frame and length (Meiling's impact freeze uses `263` and `10`).
The move-name cut-in widens to fit long names. A backdrop `tunnel` slider (for
example on `scarletGate`) can dissolve the backdrop into a rainbow tunnel.

## Hits and damage

```js
hits: [
  { at: 156, dmg: 25, orb: 0 },
  ...
  { at: 302, dmg: 100, big: true },
]
```

Each hit subtracts `round(dmg * cinematicScale)` and calls `registerHit`. A
`big` hit sets the knockdown (`d.state = 'knockdown'`, `TUNE.knockdownStun`),
plays the blast and clears the pose override.

The total must equal `damage` (300 for SP3). Damage scaling is the pack's
`cinematicScale`, the same rule as the hand-written supers.

## End of the scene

`ShotPlayer.endState()` returns both fighters to legal positions. `Cinematic`
finishes the common cleanup with those values: the attacker stands idle on the
floor, and the defender stays in a knockdown. His x is inside the walls.

## Draw flags for a cast

- `dolls`: a list of `{ x, y, anim, rate, animAt, weapon, dir, string, glint, glowAt, until, at, keys, hang }`.
  `x` is world x and `y` is height above the floor; `keys` are `{ at, x, y }`.
  When the attacker's pack ships doll art (`familiars.sprite`), every doll draws
  with those sprites and `anim` picks the sprite animation (for example `idle`,
  `fly`, `attack`, `attack2`); `rate` and `animAt` set the sprite frame timing.
  A pack with no doll art falls back to the procedural doll (`vfx.drawPuppet`),
  where `weapon` (`lance`, `sword`, `shield`, `cannon`) and `glint` apply.
  `glowAt` ramps the doll to a white silhouette for a finale; `until` hides it
  at the explosion frame.
- `strings`: `{ x, n, y, spread, top }` draws silver threads from a fighter's
  hands up out of the frame.
- `scraps: true` drifts paper scraps and thread ends down the screen.
- `chains: true` draws threads around the defender.

Mannequin acting names: `idle`, `walk`, `hit`, `launch`, `block`, `win`, `bow`,
`knockdown`, a pack move id, or a generic swing style (`punch`, `kick`, `low`,
`cast`, `dp`, `rush`, `super1`, `super2`, `super3`, `burst`).

## The FANTASY SEAL, FINAL SPARK, PERFECT FREEZE and MARIONETTE JUDGMENT files

- `src/cinematics/reimu-sp3.js` — 330 frames, 8 orb hits and one blast.
- `src/cinematics/marisa-sp3.js` — 300 frames, 15 beam ticks, the blast keeps
  the classic beam art (`vfx.beam`, BEAM palette).
- `src/cinematics/cirno-sp3.js` — 270 frames, 6 shots, pack sprites for both
  fighters, a `frozenLake` backdrop, 6 subtitle events with voice ids,
  60 + 240 damage and a 180-frame freeze immunity window after the knockdown.
- `src/cinematics/alice-sp3.js` — 330 frames, 6 shots, pack sprites for both
  fighters, a `puppetTheater` backdrop with animated curtains, a doll cast drawn by
  `vfx.drawPuppet` (22 hanging dolls, a flying binding, 7 dance strikes and a
  ring of 8 in the finale), 6 subtitle events with voice ids, 7 x 28 + 30 + 36
  + 38 = 300 damage and knockdown on the last firework.

- `src/cinematics/reisen-sp3.js` — 330 frames, 6 shots, pack sprites for both
  fighters, a `moonBamboo` backdrop (tall bamboo, a huge bright full moon,
  drifting motes, optional warp ripple), an on-screen AMMO counter that ticks
  from 6 to 0 in shot 5, 5 subtitle events with voice ids, 5 x 40 + 100 = 300
  damage, knockdown on the last hit and a full magazine refill at the end.
- `src/cinematics/applejack-sp3.js` — 280 frames, 5 shots (0-40, 40-90,
  90-170, 170-230, 230-280), an `appleOrchard` dawn backdrop, the `glint`,
  `appleRain`, `stampede` and `strawBurst` props, a 10-frame freeze frame at
  frame 252 (`holdAt`/`holdLen`), 3 subtitle events with voice ids
  (`aj-sp3-1`..`aj-sp3-3`, played because `voiceLines: true`), 4 x 45 + 120 =
  300 damage (four apple-rain hits in shot 3, the knockdown stampede in shot
  5).

## Adding a shot

1. Copy `src/cinematics/reimu-sp3.js` (or `marisa-sp3.js`) to a new file and
   change the id.
2. Add it to `SHOTS` in `src/cinematic/shots.js` (and to `DEFAULT` if it is the
   pack's default level 3).
3. Set `"cinematicVariant": "<id>"` in the pack.
4. Run `node tools/cinematic-test.mjs`.

## What the camera cannot do

The camera is flat. It moves on x, on zoom and on height (`y`), and it shakes.
It cannot pitch, roll or turn around a target.

- A face shot with an upward tilt is faked by lowering the camera height.
- An orbit is a lateral slide that keeps the foe centred.
- A top-down shot is faked with a high camera and a wide zoom.

Adding `camera.pitch` (a vertical shear of the world plane) would cover all
three. Until then, use the presets above.
