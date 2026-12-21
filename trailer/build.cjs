// Build the final trailer: render chunks in parallel, concat, mux "Wiping All Out".
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const E = require('./engine.cjs');
const { findFfmpeg } = require('./main.cjs');

const WORKERS = parseInt(process.env.WORKERS || '2', 10);
const FFMPEG = findFfmpeg();
const OUT_DIR = path.join(__dirname, 'out');
const FINAL = path.join(__dirname, 'mannequin-trailer.mp4');
const TOTAL = Math.round(E.DURATION * E.FPS);

function run(cmd, args, label) {
  return new Promise((res, rej) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    p.stdout.on('data', (d) => process.stdout.write(d));
    p.stderr.on('data', (d) => process.stderr.write(d));
    p.on('close', (c) => (c === 0 ? res() : rej(new Error(`${label} exit ${c}`))));
  });
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const per = Math.ceil(TOTAL / WORKERS);
  const jobs = [];
  const chunks = [];
  for (let i = 0; i < WORKERS; i++) {
    const from = i * per;
    const to = Math.min(TOTAL, (i + 1) * per);
    if (from >= to) break;
    const out = path.join(OUT_DIR, `chunk_${i}.mp4`);
    chunks.push(out);
    jobs.push(
      new Promise((res, rej) => {
        const p = spawn(process.execPath, ['--expose-gc', '--max-old-space-size=800', path.join(__dirname, 'main.cjs'), '--from', String(from), '--to', String(to), '--out', out, '--preset', 'medium', '--crf', '16'], {
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        p.stdout.on('data', (d) => process.stdout.write(d));
        p.stderr.on('data', (d) => process.stderr.write(d));
        p.on('close', (c) => (c === 0 ? res() : rej(new Error(`chunk ${i} exit ${c}`))));
      })
    );
  }
  console.log(`rendering ${TOTAL} frames at ${E.W}x${E.H}, ${E.FPS}fps with ${jobs.length} workers`);
  await Promise.all(jobs);

  const list = path.join(OUT_DIR, 'chunks.txt');
  fs.writeFileSync(list, chunks.map((c) => `file '${c.replace(/'/g, "'\\''")}'`).join('\n'));
  const audio = path.join(E.ROOT, 'music', 'wiping-all-out.mp3');
  const dur = (TOTAL / E.FPS).toFixed(3);
  await run(FFMPEG, [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'concat', '-safe', '0', '-i', list,
    '-i', audio,
    '-map', '0:v:0', '-map', '1:a:0',
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '44100',
    '-t', dur, '-movflags', '+faststart',
    FINAL,
  ], 'mux');
  console.log('WROTE', FINAL);
}

main().catch((e) => {
  console.error('BUILD FAILED:', e.message);
  process.exit(1);
});
