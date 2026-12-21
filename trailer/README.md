# MANNEQUIN — COMBO LAB: 2.5D trailer

`mannequin-trailer.mp4` is a 2:39.92, 1920x1080, 24 fps trailer for the game, set to
"Wiping All Out" (`music/wiping-all-out.mp3`).

The copy in this repository is a 91 MB re-encode (x264 CRF 24.5, audio copied) of the
222 MB master that `build.cjs` writes (x264 CRF 16). It was made smaller to stay under
GitHub's 100 MB file limit.

It uses the game's own 2D GIF sprites (read from `characters/`, never modified) in
procedurally drawn vector 3D sets. Every frame is painted at runtime with Node canvas
and piped as raw video into ffmpeg/libx264. No game file is written by this code.

## What is here

| File | Role |
| --- | --- |
| `build.cjs` | Renders all frames in parallel chunks, joins them, and muxes the song. |
| `main.cjs` | Renders one frame range to an MP4 (raw RGBA frames to ffmpeg). |
| `scenes.cjs` | Timeline: maps time to scenes, adds grain and vignette. |
| `scenes_act1.cjs`, `scenes_act2.cjs` | Cold open, title card, and the 12 fighter segments. |
| `scenes_mid.cjs`, `supers.cjs` | Chorus super shots, comedy montage, lore tease. |
| `scenes_final.cjs` | Team clashes, flash cards, build, final clashes, all-character shots, end card, outro. |
| `scenes_more.cjs` | Glue that registers the mid and final scenes. |
| `charseg.cjs` | Fighter staging, effects, name cards and gag comic panels. |
| `fx.cjs` | Slash, hit, shot, beam, burst, flame, lightning and text effects. |
| `env_common.cjs`, `env_a.cjs`, `env_b.cjs`, `env_c.cjs` | Vector 3D environments and props. |
| `mannequin-trailer.mp4` | The finished trailer (see the note above about its size). |
| `engine.cjs` | Canvas, fonts, GIF sprite cache, camera, 3D primitives, text, post effects. |
| `preview.cjs`, `envtest.cjs` | Contact-sheet helpers for quick checks. |
| `fonts/` | Open-license fonts (Bangers, Bebas Neue, Cinzel Decorative, Rajdhani, ...). |

## Render it

Needs Node 18+ and the tools installed next to the trailer folder:

```sh
mkdir -p .tools && cd .tools && npm init -y
npm i @napi-rs/canvas omggif @ffmpeg-installer/ffmpeg
cd ..
cd trailer
node build.cjs          # writes mannequin-trailer.mp4 next to this README
```

`build.cjs` uses 2 workers by default (`WORKERS=3 node build.cjs` to change).
One frame range: `node main.cjs --from 0 --to 240 --out clip.mp4`.
Contact sheet: `node preview.cjs 1,20,50,75,100,140 sheet.png 3`.
