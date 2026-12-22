# Dev tool: pack the Reimu GIFs into a sprite sheet + one sheet per colour.
# Usage: /tmp/venv/bin/python tools/reimu-pack.py
#
# Each GIF is a full animation on its own canvas. The packer finds each frame's
# foot line and body centre, scales every canvas by the same factor and pastes it
# into a fixed cell. Ground poses get their foot pinned to the floor line, so no
# pose floats or sinks. Air poses keep the GIF's own vertical motion.
#
# Blank source frames are dropped (a transparent frame would flash as a missing
# sprite). An animation can pick frames out of order, so a bad source frame
# (a turnaround, a stray frame) can be left out.
#
# This tool writes the sprite block and the palette sheets only. Moves, intro
# lines and character colours stay in characters/touhou/<id>/character.json, so a
# repack never overwrites hand-worked game data.

import colorsys
import json
import math
import os
from PIL import Image

CHAR = 'characters/touhou/reimu'
CHAR_JSON = os.path.join(CHAR, 'character.json')
SRC = CHAR
CELL_W, CELL_H = 168, 176
TARGET_H = 96.0          # idle head-to-toe height in world pixels

# (name, gif, frames) - frames None means every frame of the gif.
ANIMS = [
    ('idle', 'reimuidle.gif', None),
    ('walk', 'reimuforwardwalk.gif', None),
    ('walkback', 'reimubackwalk.gif', None),
    ('crouch', 'reimucrouchguard.gif', None),
    ('block', 'reimuguard.gif', None),
    ('crouchblock', 'reimucrouchguard.gif', None),
    ('dash', 'reimudash.gif', None),
    ('dashback', 'reimubackdash.gif', None),
    ('jump', 'reimujumpandfall.gif', None),
    # A plain fall shows the jump GIF's descent frames. The tumble art is only
    # for a launched victim, so a normal jump no longer turns into a ball.
    ('fall', 'reimujumpandfall.gif', [4, 5, 6]),
    ('hit', 'reimuhurt.gif', None),
    ('launch', 'reimufall.gif', None),
    ('knockdown', 'reimuknockdown.gif', None),
    ('ko', 'reimuknockdown.gif', None),
    ('getup', 'reimugetup.gif', None),
    ('intro', 'reimuintro.gif', None),
    ('win', 'reimuintro.gif', list(range(14, 25))),
    # The light GIF turns her back on frames 3 and 4. Leave them out: a punch
    # must keep her facing the foe.
    ('5L', 'reimulight.gif', [0, 1, 2, 5]),
    ('5M', 'reimumedium.gif', None),
    ('5H', 'reimuhard.gif', None),
    ('2L', 'reimulight.gif', [0, 1, 2, 5]),
    ('2M', 'reimumedium.gif', None),
    ('2H', 'reimulauncher.gif', None),
    ('jL', 'reimulight.gif', [0, 1, 2, 5]),
    ('jM', 'reimumedium.gif', None),
    ('jH', 'reimuhard.gif', None),
    ('jS', 'reimuflashkick.gif', None),
    ('236S', 'reimutalismanthrow.gif', None),
    ('623S', 'reimuwarpendkick.gif', None),
    ('214S', 'reimuwarpstart.gif', None),
    ('SP1', 'reimusuper1.gif', None),
    ('SP2', 'reimuhard.gif', None),
    ('SP3', 'reimuhard.gif', None),
    ('BURST', 'reimutatsumaki.gif', None),
]

# Animations that play one time and hold the last frame.
ONCE = {'intro', 'SP1', 'getup'}

# Poses that live in the air keep their own vertical motion. Every other pose is
# planted on the floor line, frame by frame.
AIR = {'jump', 'launch'}


def load(path):
    """Frames of a GIF, without the blank ones. Durations follow the kept frames."""
    im = Image.open(path)
    frames = []
    total = 0.0
    for i in range(getattr(im, 'n_frames', 1)):
        im.seek(i)
        fr = im.convert('RGBA')
        if fr.getchannel('A').getbbox() is None:
            continue  # no art on this frame: it would show as a hole
        frames.append(fr)
        total += (im.info.get('duration') or 60) / 1000.0
    return frames, len(frames) / max(0.001, total)


def bbox(img):
    return img.getchannel('A').getbbox() or (0, 0, img.width, img.height)


def measure(img, b):
    """Body centre and foot line for one frame.

    Arms, the gohei and the talisman trail are thin, so a column-mass projection
    with a high threshold finds the dress and the torso and ignores them. The
    foot line is the lowest pixel inside that band, so a trailing paper cannot
    lift the whole pose.
    """
    h = b[3] - b[1]
    y0 = b[1] + int(h * 0.12)
    y1 = b[1] + int(h * 0.88)
    pix = img.load()
    counts = [0] * img.width
    for y in range(y0, y1):
        for x in range(img.width):
            if pix[x, y][3] > 60:
                counts[x] += 1
    peak = max(counts) if counts else 0
    if peak <= 0:
        cx = (b[0] + b[2]) / 2
        band = (b[0], b[2])
    else:
        thr = peak * 0.45
        total = acc = 0
        band_x = []
        for x, c in enumerate(counts):
            if c >= thr:
                total += c
                acc += x * c
                band_x.append(x)
        cx = acc / total
        band = (band_x[0], band_x[-1])
    foot = b[3]
    for x in range(max(0, band[0] - 6), min(img.width, band[1] + 7)):
        for y in range(img.height - 1, b[1], -1):
            if pix[x, y][3] > 60:
                foot = max(foot, y)
                break
    return cx, foot


def recolour(r, g, b, spec):
    """Shift the dress and the hair to another hue. Skin and trim stay."""
    h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
    h *= 360
    if not (h < 40 or h > 330):
        return None
    if s >= 0.8 and v >= 0.2 and spec.get('hue') is not None:
        h2, s2 = spec['hue'] + (h - 4) * 0.15, s
    elif spec.get('hair') is not None and 0.3 <= s < 0.8 and v < 0.6:
        h2, s2 = spec['hair'] + (h - 18) * 0.2, s * 0.92
    else:
        return None
    r2, g2, b2 = colorsys.hsv_to_rgb((h2 % 360) / 360, min(1, s2), v)
    return round(r2 * 255), round(g2 * 255), round(b2 * 255)


def main():
    pack = json.load(open(CHAR_JSON))
    cache = {}
    for src in {a[1] for a in ANIMS}:
        frames, fps = load(os.path.join(SRC, src))
        boxes = [bbox(f) for f in frames]
        cache[src] = {
            'frames': frames,
            'fps': round(min(30, max(5, fps)), 2),
            'boxes': boxes,
            'floor': boxes[0][3],
            'measures': [measure(f, b) for f, b in zip(frames, boxes)],
        }

    ib = bbox(cache['reimuidle.gif']['frames'][0])
    scale = TARGET_H / (ib[3] - ib[1])
    print('scale', round(scale, 4))

    # Cell size: every pose must fit around the pivot.
    left = right = up = down = 0
    for d in cache.values():
        for b, (cx, _foot) in zip(d['boxes'], d['measures']):
            left = max(left, (cx - b[0]) * scale)
            right = max(right, (b[2] - cx) * scale)
            up = max(up, (d['floor'] - b[1]) * scale)
            down = max(down, (b[3] - d['floor']) * scale)
    print('content pad', round(left), round(right), round(up), round(down))

    cw = max(CELL_W, math.ceil(left + right) + 8)
    chh = max(CELL_H, math.ceil(up + down) + 8)
    pivot = [math.ceil(left) + 4, chh - math.ceil(down) - 4]

    # Air poses keep the gif's anchor only when every animation of that gif is an
    # air animation; a shared gif is anchored per frame.
    air_src = {src for src in cache if all(n in AIR for n, s, _ in ANIMS if s == src)}

    # One cell per (gif, frame). Animations point at cells, so they can pick
    # frames in any order and share cells with other animations.
    cells = []
    index = {}

    def cell_for(src, fi):
        key = (src, fi)
        if key not in index:
            index[key] = len(cells)
            cells.append(key)
        return index[key]

    anims = {}
    for name, src, pick in ANIMS:
        d = cache[src]
        picks = list(range(len(d['frames']))) if pick is None else [f for f in pick if f < len(d['frames'])]
        entry = {'frames': [cell_for(src, f) for f in picks], 'fps': d['fps']}
        if name in ONCE:
            entry['once'] = True
        anims[name] = entry

    cols = 10
    sheet = Image.new('RGBA', (cols * cw, math.ceil(len(cells) / cols) * chh), (0, 0, 0, 0))
    for i, (src, fi) in enumerate(cells):
        d = cache[src]
        cx, foot = d['measures'][fi]
        ay = d['floor'] if src in air_src else foot
        art = d['frames'][fi].resize(
            (max(1, round(d['frames'][fi].width * scale)), max(1, round(d['frames'][fi].height * scale))),
            Image.LANCZOS,
        )
        sheet.alpha_composite(art, ((i % cols) * cw + round(pivot[0] - cx * scale),
                                    (i // cols) * chh + round(pivot[1] - ay * scale)))

    # The 4x downscale mixes colours and softens the art. Fold the result back
    # onto a short palette so the edges stay crisp like real pixel art.
    small = sheet.quantize(colors=48, method=Image.FASTOCTREE)
    small.convert('RGBA').save(os.path.join(CHAR, 'sheet.png'), optimize=True)

    # One sheet per colour. The art is quantised first, so a colour swap rewrites
    # at most 48 palette entries and never touches a pixel. The game then loads a
    # sheet instead of recolouring seven million pixels on every page load.
    pal = small.getpalette('RGBA')
    for spec in pack.get('palettes', []):
        if spec.get('hue') is None and spec.get('hair') is None:
            spec['src'] = 'sheet.png'
            continue
        swapped = list(pal)
        for i in range(0, len(pal), 4):
            out = recolour(pal[i], pal[i + 1], pal[i + 2], spec)
            if out:
                swapped[i:i + 3] = out
        variant = small.copy()
        variant.putpalette(swapped, 'RGBA')
        spec['src'] = f"sheet_{spec['name'].lower()}.png"
        variant.convert('RGBA').save(os.path.join(CHAR, spec['src']), optimize=True)

    pack['sprite'] = {
        'type': 'sheet',
        'src': 'sheet.png',
        'frameW': cw,
        'frameH': chh,
        'pivot': pivot,
        'scale': 1,
        'flip': True,
        'animations': anims,
    }
    with open(CHAR_JSON, 'w') as f:
        json.dump(pack, f, indent=2)
    print('frames', len(cells), 'sheet', small.size, 'palettes',
          [p.get('src') for p in pack.get('palettes', [])])


main()
