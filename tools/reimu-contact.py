# Dev tool: contact sheet of every Reimu GIF (start / middle / last frame).
# Usage: /tmp/venv/bin/python tools/reimu-contact.py
from PIL import Image, ImageDraw
import glob, os

files = sorted(glob.glob('characters/touhou/reimu/*.gif'))
rows = []
for path in files:
    im = Image.open(path)
    n = getattr(im, 'n_frames', 1)
    picks = [0, n // 2, n - 1]
    frames = []
    for i in picks:
        im.seek(i)
        fr = im.convert('RGBA')
        bbox = fr.getchannel('A').getbbox() or (0, 0, fr.width, fr.height)
        frames.append((fr.crop(bbox), i, bbox))
    h = max(f[0].height for f in frames)
    scale = 96 / h
    cells = []
    for c, i, bbox in frames:
        im2 = c.resize((max(1, round(c.width * scale)), max(1, round(c.height * scale))), Image.LANCZOS)
        cells.append((im2, i, bbox))
    rows.append((os.path.basename(path), n, im.size, cells))

COLW = 240
ROWH = 130
sheet = Image.new('RGBA', (COLW * 4 + 20, ROWH * len(rows) + 10), (24, 28, 34, 255))
d = ImageDraw.Draw(sheet)
for r, (name, n, size, cells) in enumerate(rows):
    y = r * ROWH + 6
    d.text((6, y + 4), f'{name} {size[0]}x{size[1]} n={n}', fill=(255, 210, 94, 255))
    for c, (img, idx, bbox) in enumerate(cells):
        x = COLW + c * (COLW - 10)
        sheet.alpha_composite(img, (x, y + 24))
        d.rectangle([x - 1, y + 23, x + img.width, y + 24 + img.height], outline=(60, 70, 80, 255))
        d.text((x, y + 2), f'f{idx} {bbox[2]-bbox[0]}x{bbox[3]-bbox[1]}', fill=(200, 210, 220, 255))
sheet.convert('RGB').save('/tmp/reimu_contact.png')
print('wrote /tmp/reimu_contact.png', sheet.size)
