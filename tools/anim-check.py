# Dev tool: measure every packed frame and draw a review sheet with boxes.
# Usage: /tmp/venv/bin/python tools/anim-check.py
#
# For each animation frame it reports:
#   off  - body-centre X minus pivot X (must stay small: the body sits on the hurtbox centre)
#   bot  - lowest drawn pixel minus pivot Y (0 means the feet touch the floor)
#   clip - how many pixels of art touch the cell border (a clipped pose)
# and writes contact sheets to shots/check_*.png with the pivot, the hurtbox and
# the move's hitbox drawn on top.

import json
import os
import sys
from PIL import Image, ImageDraw

OUT = 'shots'
FW, FH = 173, 176
SCALE = 2
BOX_W, BOX_H = 260, 300

STATE_BOX = {
    'idle': (30, 96), 'walk': (30, 96), 'walkback': (30, 96), 'crouch': (34, 66),
    'block': (30, 96), 'crouchblock': (34, 66), 'dash': (30, 96), 'dashback': (30, 96),
    'jump': (30, 88), 'fall': (30, 88), 'hit': (30, 96), 'launch': (30, 88),
    'knockdown': (46, 30), 'ko': (46, 30), 'getup': (46, 30),
    'intro': (30, 96), 'win': (30, 96),
}
ATTACK_STANCE = {
    '5L': 'idle', '5M': 'idle', '5H': 'idle', '2L': 'crouch', '2M': 'crouch', '2H': 'crouch',
    'jL': 'air', 'jM': 'air', 'jH': 'air', 'jS': 'air', '236S': 'idle', '623S': 'idle',
    '214S': 'idle', 'SP1': 'idle', 'SP2': 'idle', 'SP3': 'idle', 'BURST': 'hit',
}
ORDER = ['idle', 'walk', 'walkback', 'crouch', 'block', 'crouchblock', 'dash', 'dashback',
         'jump', 'fall', 'hit', 'launch', 'knockdown', 'ko', 'getup', 'intro', 'win',
         '5L', '5M', '5H', '2L', '2M', '2H', 'jL', 'jM', 'jH', 'jS',
         '236S', '623S', '214S', 'SP1', 'SP2', 'SP3', 'BURST']
ONLY = [a for a in sys.argv[1:] if not a.startswith('-')] or None
if ONLY:
    ORDER = [n for n in ORDER if n in ONLY]


def body_center(img):
    px = img.load()
    w, h = img.size
    top, bot, left, right = h, -1, w, -1
    for y in range(h):
        for x in range(w):
            if px[x, y][3] > 8:
                top = min(top, y)
                bot = max(bot, y)
                left = min(left, x)
                right = max(right, x)
    if bot < 0:
        return None
    y0 = top + int((bot - top) * 0.12)
    y1 = top + int((bot - top) * 0.88)
    counts = [0] * w
    for y in range(y0, y1):
        for x in range(w):
            if px[x, y][3] > 60:
                counts[x] += 1
    peak = max(counts)
    if peak <= 0:
        return {'cx': (left + right) / 2, 'top': top, 'bot': bot, 'left': left, 'right': right}
    thr = peak * 0.45
    tot = acc = 0
    for x, c in enumerate(counts):
        if c >= thr:
            tot += c
            acc += x * c
    return {'cx': acc / tot, 'top': top, 'bot': bot, 'left': left, 'right': right}


def main():
    pack = json.load(open('characters/touhou/reimu/character.json'))
    pivot = pack['sprite']['pivot']
    sheet = Image.open('characters/touhou/reimu/sheet.png').convert('RGBA')
    cols = sheet.width // FW
    anims = pack['sprite']['animations']
    moves = pack['moves']

    rows = []
    clipped = []
    off_bad = []
    feet_bad = []

    for name in ORDER:
        a = anims.get(name)
        if not a:
            print('MISSING', name)
            continue
        picks = a.get('frames') or [a['start'] + i for i in range(a['count'])]
        frames_n = len(picks)
        for i, fi in enumerate(picks):
            cell = sheet.crop(((fi % cols) * FW, (fi // cols) * FH,
                               (fi % cols) * FW + FW, (fi // cols) * FH + FH))
            m = body_center(cell)
            if not m:
                print(f'{name}[{i}] EMPTY cell #{fi}')
                continue
            off = m['cx'] - pivot[0]
            bot = m['bot'] - pivot[1]
            cl = int(m['left'] <= 0) + int(m['right'] >= FW - 1) + int(m['top'] <= 0) + int(m['bot'] >= FH - 1)
            rows.append((name, i, fi, m, off, bot, cl, frames_n))
            if cl:
                clipped.append(f'{name}[{i}] #{fi} edges L{m["left"]} R{m["right"]} T{m["top"]} B{m["bot"]}')
            if abs(off) > 5:
                off_bad.append(f'{name}[{i}] #{fi} off {off:+.1f}  h {m["bot"] - m["top"]}  bot {bot:+d}')
            if abs(bot) > 4:
                feet_bad.append(f'{name}[{i}] #{fi} feet {bot:+d}')

    print(f'\n== body centre off pivot > 5px: {len(off_bad)}')
    for r in off_bad:
        print('  ', r)
    print(f'\n== feet not on the floor line (> 4px): {len(feet_bad)}')
    for r in feet_bad:
        print('  ', r)
    print(f'\n== clipped by the cell edge: {len(clipped)}')
    for r in clipped:
        print('  ', r)

    # contact sheets, 5 frames per sheet row, several rows per image
    per_image = 24
    idx = 0
    for start in range(0, len(rows), per_image):
        chunk = rows[start:start + per_image]
        rowsc = (len(chunk) + 5) // 6
        im = Image.new('RGB', (6 * BOX_W, rowsc * BOX_H), (22, 26, 32))
        d = ImageDraw.Draw(im)
        for k, (name, i, fi, m, off, bot, cl, frames_n) in enumerate(chunk):
            cx = (k % 6) * BOX_W
            cy = (k // 6) * BOX_H
            cell = sheet.crop(((fi % cols) * FW, (fi // cols) * FH,
                               (fi % cols) * FW + FW, (fi // cols) * FH + FH))
            cell = cell.resize((FW * SCALE, FH * SCALE), Image.NEAREST)
            im.paste(cell, (cx, cy), cell)
            px = pivot[0] * SCALE
            py = pivot[1] * SCALE
            # pivot: short tick under the feet and a small cross at the floor line
            d.line([(cx + px, cy + py + 2), (cx + px, cy + py + 22)], fill=(90, 190, 255), width=2)
            d.line([(cx + px - 6, cy + py), (cx + px + 6, cy + py)], fill=(90, 190, 255), width=2)
            d.line([(cx, cy + py), (cx + FW * SCALE, cy + py)], fill=(60, 120, 170))
            # body centre: small ticks at the top and bottom edge only
            d.line([(cx + m['cx'] * SCALE, cy + py - 6), (cx + m['cx'] * SCALE, cy + py + 6)], fill=(110, 255, 140), width=2)
            d.line([(cx + m['cx'] * SCALE, cy + 2), (cx + m['cx'] * SCALE, cy + 12)], fill=(110, 255, 140), width=2)
            # hurtbox
            st = ATTACK_STANCE.get(name, name)
            bw, bh = STATE_BOX.get(st, (30, 96))
            d.rectangle([cx + (pivot[0] - bw / 2) * SCALE, cy + (pivot[1] - bh) * SCALE,
                         cx + (pivot[0] + bw / 2) * SCALE, cy + pivot[1] * SCALE], outline=(255, 210, 94))
            # hitbox on active frames
            mv = moves.get(name)
            if mv and mv.get('startup') is not None and mv.get('box', {}).get('w', 0) > 1:
                total = mv.get('total') or (mv['startup'] + mv.get('active', 0) + mv.get('recovery', 0))
                t = (i / max(1, frames_n)) * total
                if mv['startup'] <= t <= mv['startup'] + mv['active']:
                    b = mv['box']
                    d.rectangle([cx + (pivot[0] + b['x']) * SCALE, cy + (pivot[1] - b['y'] - b['h']) * SCALE,
                                 cx + (pivot[0] + b['x'] + b['w']) * SCALE, cy + (pivot[1] - b['y']) * SCALE],
                                fill=(255, 70, 60, 60), outline=(255, 90, 80))
            col = (255, 110, 90) if (abs(off) > 5 or cl) else (200, 210, 220)
            d.text((cx + 4, cy + 4), f'{name} [{i}] #{fi}', fill=col)
            d.text((cx + 4, cy + 16), f'off {off:+.1f} feet {bot:+d}', fill=col)
        im.save(f'{OUT}/check_{idx}.png')
        print('wrote', f'{OUT}/check_{idx}.png', im.size)
        idx += 1


main()
