# Fill the transparent holes inside Reimu's line art with solid white.
#
# The sprite sheets lost their white fill: the sleeves, the skirt trim and the
# gohei ribbon are fully transparent, so the stage shows through them. Any
# transparent pixel that the outside cannot reach is an inside hole, so fill it.
#
# Usage: python3 tools/fix_alpha.py characters/touhou/reimu/sheet*.png

import sys
import struct
import zlib
from collections import deque


def load_png(path):
    data = open(path, 'rb').read()
    assert data[:8] == b'\x89PNG\r\n\x1a\n', 'not a png'
    i = 8
    idat = b''
    w = h = 0
    while i < len(data):
        ln = struct.unpack('>I', data[i:i + 4])[0]
        typ = data[i + 4:i + 8]
        chunk = data[i + 8:i + 8 + ln]
        i += 12 + ln
        if typ == b'IHDR':
            w, h, depth, ctype = struct.unpack('>IIBB', chunk[:10])
            assert depth == 8 and ctype == 6, 'need 8-bit RGBA'
        elif typ == b'IDAT':
            idat += chunk
    raw = zlib.decompress(idat)
    stride = w * 4
    out = bytearray(h * stride)
    prev = bytearray(stride)
    pos = 0
    for y in range(h):
        f = raw[pos]
        pos += 1
        line = bytearray(raw[pos:pos + stride])
        pos += stride
        if f == 1:
            for x in range(4, stride):
                line[x] = (line[x] + line[x - 4]) & 255
        elif f == 2:
            for x in range(stride):
                line[x] = (line[x] + prev[x]) & 255
        elif f == 3:
            for x in range(stride):
                a = line[x - 4] if x >= 4 else 0
                line[x] = (line[x] + ((a + prev[x]) >> 1)) & 255
        elif f == 4:
            for x in range(stride):
                a = line[x - 4] if x >= 4 else 0
                b = prev[x]
                c = prev[x - 4] if x >= 4 else 0
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                line[x] = (line[x] + pr) & 255
        out[y * stride:(y + 1) * stride] = line
        prev = line
    return w, h, out


def save_png(path, w, h, px):
    rows = b''.join(b'\x00' + bytes(px[y * w * 4:(y + 1) * w * 4]) for y in range(h))

    def chunk(tag, body):
        return (struct.pack('>I', len(body)) + tag + body
                + struct.pack('>I', zlib.crc32(tag + body) & 0xffffffff))

    png = (b'\x89PNG\r\n\x1a\n'
           + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0))
           + chunk(b'IDAT', zlib.compress(rows, 9))
           + chunk(b'IEND', b''))
    open(path, 'wb').write(png)


def paint(px, k):
    j = k * 4
    px[j] = 255
    px[j + 1] = 255
    px[j + 2] = 255
    px[j + 3] = 255


def fill_holes(path):
    w, h, px = load_png(path)
    n = w * h
    empty = bytearray(n)
    solid = bytearray(n)
    for i in range(n):
        if px[i * 4 + 3] < 24:
            empty[i] = 1
        else:
            solid[i] = 1

    # Flood the outside from the border. Everything the outside reaches is real
    # background; the rest is a hole inside the artwork.
    outside = bytearray(n)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            k = y * w + x
            if empty[k] and not outside[k]:
                outside[k] = 1
                q.append(k)
    for y in range(h):
        for x in (0, w - 1):
            k = y * w + x
            if empty[k] and not outside[k]:
                outside[k] = 1
                q.append(k)
    while q:
        k = q.popleft()
        x = k % w
        if x > 0 and empty[k - 1] and not outside[k - 1]:
            outside[k - 1] = 1
            q.append(k - 1)
        if x < w - 1 and empty[k + 1] and not outside[k + 1]:
            outside[k + 1] = 1
            q.append(k + 1)
        if k >= w and empty[k - w] and not outside[k - w]:
            outside[k - w] = 1
            q.append(k - w)
        if k < n - w and empty[k + w] and not outside[k + w]:
            outside[k + w] = 1
            q.append(k + w)

    filled = 0
    for k in range(n):
        if not empty[k] or outside[k]:
            continue
        paint(px, k)
        filled += 1

    # Some white shapes are open at one end (the gohei ribbon), so the outside
    # reaches them. Fill a transparent pixel when lines block it in 7 of the 8
    # directions: that is a slot inside the drawing, not open background.
    dirs = ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1))
    filled2 = 0
    for y in range(1, h - 1):
        base = y * w
        for x in range(1, w - 1):
            k = base + x
            if not empty[k] or not outside[k]:
                continue
            if not (solid[k - 1] or solid[k + 1] or solid[k - w] or solid[k + w]
                    or solid[k - w - 1] or solid[k - w + 1] or solid[k + w - 1] or solid[k + w + 1]):
                continue
            hits = 0
            for dx, dy in dirs:
                cx, cy = x, y
                for _ in range(16):
                    cx += dx
                    cy += dy
                    if cx < 0 or cy < 0 or cx >= w or cy >= h:
                        break
                    if solid[cy * w + cx]:
                        hits += 1
                        break
            if hits >= 7:
                paint(px, k)
                filled2 += 1

    save_png(path, w, h, px)
    print(f'{path}: {w}x{h}, filled {filled} inside + {filled2} slots')


for arg in sys.argv[1:]:
    fill_holes(arg)
