// Dev tool: write a 4-frame 24-bit BMP sprite sheet so the asset-pack loader can be tested.
// Usage: node tools/make-test-sheet.js
import fs from 'node:fs';

const FW = 96;
const FH = 120;
const FRAMES = 4;
const W = FW * FRAMES;
const H = FH;

const data = Buffer.alloc(W * H * 3, 0);

function px(x, y, w, h, r, g, b) {
  for (let yy = y; yy < y + h; yy++) {
    for (let xx = x; xx < x + w; xx++) {
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      const i = (yy * W + xx) * 3;
      data[i] = b;
      data[i + 1] = g;
      data[i + 2] = r;
    }
  }
}

for (let f = 0; f < FRAMES; f++) {
  const ox = f * FW;
  const bob = f % 2;
  // shadow
  px(ox + 28, H - 6, 40, 3, 40, 45, 50);
  // legs
  px(ox + 38, 74, 8, 40, 150, 200, 220);
  px(ox + 50, 74, 8, 40, 150, 200, 220);
  // torso
  px(ox + 33, 34 + bob, 30, 44, 70, 130, 190);
  // head
  px(ox + 38, 14 + bob, 20, 20, 245, 245, 245);
  // eyes
  px(ox + 48, 20 + bob, 3, 3, 20, 25, 30);
  px(ox + 56, 20 + bob, 3, 3, 20, 25, 30);
  // arm animates per frame
  const armY = 40 + bob + f * 7;
  px(ox + 62, armY, 8, 26, 70, 130, 190);
}

const rowSize = Math.ceil((W * 3) / 4) * 4;
const pixelBytes = rowSize * H;
const header = Buffer.alloc(54);
header.write('BM', 0);
header.writeUInt32LE(54 + pixelBytes, 2);
header.writeUInt32LE(54, 10);
header.writeUInt32LE(40, 14);
header.writeInt32LE(W, 18);
header.writeInt32LE(H, 22);
header.writeUInt16LE(1, 26);
header.writeUInt16LE(24, 28);
header.writeUInt32LE(0, 30);
header.writeUInt32LE(pixelBytes, 34);
header.writeInt32LE(2835, 38);
header.writeInt32LE(2835, 42);

const pixels = Buffer.alloc(pixelBytes, 0);
for (let y = 0; y < H; y++) {
  const srcRow = (H - 1 - y) * W * 3; // BMP is bottom-up
  data.copy(pixels, y * rowSize, srcRow, srcRow + W * 3);
}

fs.mkdirSync('characters/mannequin', { recursive: true });
fs.writeFileSync('characters/mannequin/test-sheet.bmp', Buffer.concat([header, pixels]));
console.log('wrote characters/mannequin/test-sheet.bmp', W, 'x', H);
