// Render driver: renders a frame range and pipes raw frames into ffmpeg.
// Usage: node main.cjs --from 0 --to 3840 --out chunk.mp4 [--scale 1]
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const E = require('./engine.cjs');

function findFfmpeg() {
  const p1 = path.join(__dirname, '..', '.tools', 'node_modules', '@ffmpeg-installer', 'linux-x64', 'ffmpeg');
  if (fs.existsSync(p1)) return p1;
  return 'ffmpeg';
}

async function renderRange({ from, to, out, scale = 1, crf = 16, preset = 'medium', progress = true }) {
  const { renderFrame } = require('./scenes.cjs');
  const W = E.W, H = E.H, FPS = E.FPS;
  const [canvas, g] = E.newCanvas();
  const ff = spawn(findFfmpeg(), [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(FPS), '-i', '-',
    '-vf', scale !== 1 ? `scale=${Math.round(W * scale)}:${Math.round(H * scale)}:flags=lanczos` : 'null',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', String(crf), '-preset', preset, '-g', '48', '-movflags', '+faststart',
    out,
  ], { stdio: ['pipe', 'inherit', 'inherit'] });
  let ffErr = null;
  ff.on('error', (e) => { ffErr = e; });
  const t0 = Date.now();
  for (let f = from; f < to; f++) {
    if (ffErr) throw ffErr;
    const t = f / FPS;
    renderFrame(g, t);
    const img = g.getImageData(0, 0, W, H);
    const buf = Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength);
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
    if (globalThis.gc && (f - from) % 8 === 7) globalThis.gc();
    if (progress && (f - from) % 48 === 0) {
      const el = (Date.now() - t0) / 1000;
      const done = f - from;
      console.log(`[${path.basename(out)}] frame ${f}/${to} (${done}/${to - from}) ${(done / Math.max(0.1, el)).toFixed(2)} fps, eta ${((to - f) / Math.max(0.1, done / Math.max(0.1, el))).toFixed(0)}s`);
    }
    // release frame caches that are no longer pinned
  }
  ff.stdin.end();
  await new Promise((res, rej) => {
    ff.on('close', (code) => (code === 0 ? res() : rej(new Error('ffmpeg exit ' + code))));
  });
  console.log(`[${path.basename(out)}] done ${to - from} frames in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

function parseArgs(argv) {
  const a = {};
  for (let i = 2; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const k = argv[i].slice(2);
      const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
      a[k] = v;
    }
  }
  return a;
}

function runCli() {
  const a = parseArgs(process.argv);
  const from = parseInt(a.from || '0', 10);
  const to = parseInt(a.to || String(Math.round(E.DURATION * E.FPS)), 10);
  const out = a.out || path.join(__dirname, 'out', 'chunk.mp4');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  renderRange({ from, to, out, scale: parseFloat(a.scale || '1'), crf: parseInt(a.crf || '16', 10), preset: a.preset || 'medium' }).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}

module.exports = { renderRange, findFfmpeg, runCli };

if (require.main === module) runCli();
