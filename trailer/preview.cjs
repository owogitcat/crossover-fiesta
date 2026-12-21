// Contact sheet of timeline stills: node preview.cjs 1.2,4.5,8.5 out.png [cols]
const fs = require('fs');
const path = require('path');
const E = require('./engine.cjs');
const { renderFrame } = require('./scenes.cjs');
const { createCanvas } = require(path.join(__dirname, '..', '.tools', 'node_modules', '@napi-rs/canvas'));

const times = process.argv[2].split(',').map(Number);
const out = process.argv[3] || path.join(__dirname, '..', '.tools', 'preview.png');
const cols = parseInt(process.argv[4] || '3', 10);
const cw = Math.floor(1920 / cols);
const ch = Math.round(cw * 9 / 16);
const rows = Math.ceil(times.length / cols);
const sheet = createCanvas(cols * cw, rows * ch);
const sg = sheet.getContext('2d');
const [c, g] = E.newCanvas();
times.forEach((t, i) => {
  renderFrame(g, t);
  const cx = (i % cols) * cw;
  const cy = Math.floor(i / cols) * ch;
  sg.drawImage(c, cx, cy, cw, ch);
  sg.fillStyle = 'rgba(0,0,0,0.65)';
  sg.fillRect(cx + 6, cy + 6, 96, 28);
  sg.fillStyle = '#ffd25e';
  sg.font = 'bold 20px sans-serif';
  sg.fillText(t.toFixed(2), cx + 12, cy + 26);
});
fs.writeFileSync(out, sheet.toBuffer('image/png'));
console.log('wrote', out, times.length, 'frames');
