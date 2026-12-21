// Quick contact sheet of environments for visual checks.
const fs = require('fs');
const path = require('path');
const E = require('./engine.cjs');
const A = require('./env_a.cjs');
let B = {};
let Cc = {};
try {
  B = require('./env_b.cjs');
} catch (e) {}
try {
  Cc = require('./env_c.cjs');
} catch (e) {}
const ENVS = { ...A, ...B, ...Cc };
const { createCanvas } = require(path.join(__dirname, '..', '.tools', 'node_modules', '@napi-rs/canvas'));

const names = process.argv[2] ? process.argv[2].split(',') : Object.keys(ENVS);
const out = process.argv[3] || path.join(__dirname, '..', '.tools', 'envsheet.png');
const cols = 2;
const rows = Math.ceil(names.length / cols);
const sheet = createCanvas(cols * 960, rows * 540);
const sg = sheet.getContext('2d');
sg.fillStyle = '#000';
sg.fillRect(0, 0, sheet.width, sheet.height);

const cams = {
  fiesta: [0, 11, -34, 0.02, -0.1, 56],
  shrine: [0, 2.3, -7.5, 0.03, 0.02, 50],
  starfield: [0, 6, -6, -0.05, -0.04, 52],
  library: [0, 2.6, -7.5, 0.0, 0.02, 52],
  frost: [0, 2.2, -8, -0.03, 0.0, 52],
  puppet: [0, 2.2, -8, 0.02, 0.02, 52],
  scarlet: [0, 2.4, -9, 0.02, 0.04, 52],
  cherry: [0, 2.3, -8, 0.0, 0.02, 52],
  gate: [0, 2.2, -8, 0.0, 0.03, 52],
  garden: [0, 2.2, -8, 0.0, 0.02, 52],
  festival: [0, 2.3, -8, 0.0, 0.02, 52],
  lunar: [0, 2.2, -8, 0.0, 0.02, 52],
  bambooFire: [0, 2.2, -8, 0.0, 0.02, 52],
  fiestaStage: [0, 4.0, -15, 0.0, 0.05, 56],
};
names.forEach((name, i) => {
  const fn = ENVS[name];
  const [c, g] = E.newCanvas();
  try {
    const cam = E.makeCam(...(cams[name] || [0, 2.4, -8, 0, 0, 52]));
    E.prepCam(cam);
    fn(g, cam, 3.2, {});
  } catch (e) {
    console.error('ERR', name, e.stack);
    g.fillStyle = '#300';
    g.fillRect(0, 0, E.W, E.H);
  }
  const cx = (i % cols) * 960;
  const cy = Math.floor(i / cols) * 540;
  sg.drawImage(c, cx, cy, 960, 540);
  sg.fillStyle = 'rgba(0,0,0,0.55)';
  sg.fillRect(cx + 8, cy + 8, 160, 34);
  sg.fillStyle = '#ffd25e';
  sg.font = 'bold 24px sans-serif';
  sg.fillText(name, cx + 16, cy + 34);
});
fs.writeFileSync(out, sheet.toBuffer('image/png'));
console.log('wrote', out);
