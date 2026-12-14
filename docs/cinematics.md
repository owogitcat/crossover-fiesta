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
  `libraryNight`, `redMoonNight`.
- No `id` leaves the normal stage and only applies `dim` or `light`.
- `light` (0 to 1) is a pale wash over the stage, for a daylight look.
- `dim` (0 to 1) darkens the backdrop.
- `vignette` is a colour for the soft edge bands (shrine red, for example).
- `clearAt` drops the backdrop at that frame, so the normal stage can return
  inside the same shot (after a white flash, for example).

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

Each side has an optional base `x`, `y`, `facing`, `anim`, `rate` and `hold`.
`hold` pins one animation frame; otherwise the frame is `(t - shot.from) * rate`.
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
- `wash`: `{ colors, span, alpha }` — a sky wash that steps through colours.

Anchors (`x`) accept `attacker`, `defender`, `mid` or a number.

### Effects and display

`fx` runs on one frame. Kinds: `impact`, `shake`, `ring`, `burst`, `text`,
`speed`, `shockwave`. `x` accepts the same anchors as the camera keys, and
`y` is height above the floor.

`counter: true` shows the climbing hit counter.
`hold: true` draws a held frame over the blast.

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

## The FANTASY SEAL and FINAL SPARK files

- `src/cinematics/reimu-sp3.js` — 330 frames, 8 orb hits and one blast.
- `src/cinematics/marisa-sp3.js` — 300 frames, 15 beam ticks, the blast keeps
  the classic beam art (`vfx.beam`, BEAM palette).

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
