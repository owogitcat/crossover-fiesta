// Builds Marisa's sound set: star pings, broom thwacks and magic whooshes.
// Run: node tools/make-marisa-sounds.js
// Output: sounds/marisa/*.wav (16 bit, mono, 48 kHz, peak normalised).

const fs = require('fs');
const path = require('path');

const SR = 48000;
const OUT = path.join(__dirname, '..', 'sounds', 'marisa');

// A fixed seed keeps every run byte for byte the same.
let seed = 20260101;
function rnd() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2147483648 - 1;
}

function buf(sec) {
  return new Float32Array(Math.round(sec * SR));
}

// Add one layer. fn gets the time in seconds inside the layer.
function add(dst, t0, dur, fn) {
  const i0 = Math.round(t0 * SR);
  const n = Math.round(dur * SR);
  for (let i = 0; i < n; i++) {
    const k = i0 + i;
    if (k >= 0 && k < dst.length) dst[k] += fn(i / SR);
  }
}

// Fast attack, then an exponential fall.
function env(t, atk, dec) {
  if (t < atk) return t / atk;
  return Math.exp(-(t - atk) / dec);
}

// A tone that sweeps from f0 to f1.
function tone(dst, t0, dur, o) {
  const f0 = o.f0;
  const f1 = o.f1 === undefined ? f0 : o.f1;
  const atk = o.atk === undefined ? 0.004 : o.atk;
  const dec = o.dec === undefined ? dur * 0.35 : o.dec;
  const amp = o.amp === undefined ? 0.5 : o.amp;
  const type = o.type || 'sine';
  let phase = 0;
  add(dst, t0, dur, (t) => {
    const f = f0 + (f1 - f0) * (t / dur);
    phase += (f * 2 * Math.PI) / SR;
    let v;
    if (type === 'saw') v = ((phase / Math.PI) % 2) - 1;
    else if (type === 'soft') v = Math.sin(phase) * 0.7 + Math.sin(phase * 2) * 0.2;
    else v = Math.sin(phase);
    return v * env(t, atk, dec) * amp;
  });
}

// A filtered noise layer. cut sweeps up by `sweep` over the layer.
function noise(dst, t0, dur, o) {
  const cut = o.cut === undefined ? 4000 : o.cut;
  const hp = o.hp === undefined ? 0 : o.hp;
  const atk = o.atk === undefined ? 0.002 : o.atk;
  const dec = o.dec === undefined ? dur * 0.3 : o.dec;
  const amp = o.amp === undefined ? 0.4 : o.amp;
  const sweep = o.sweep || 0;
  let yl = 0;
  let yh = 0;
  add(dst, t0, dur, (t) => {
    const c = cut * (1 + sweep * (t / dur));
    const a = Math.min(1, (2 * Math.PI * c) / SR);
    yl += a * (rnd() - yl);
    let v = yl;
    if (hp > 0) {
      const ah = Math.min(1, (2 * Math.PI * hp) / SR);
      yh += ah * (v - yh);
      v -= yh;
    }
    return v * env(t, atk, dec) * amp * 3;
  });
}

// A short glassy ping: the star sparkle of the whole set.
function bell(dst, t0, f, amp, dec) {
  const a = amp === undefined ? 0.3 : amp;
  const d = dec === undefined ? 0.08 : dec;
  tone(dst, t0, d * 5, { f0: f, atk: 0.002, dec: d, amp: a });
  tone(dst, t0, d * 3, { f0: f * 2.01, atk: 0.002, dec: d * 0.5, amp: a * 0.35 });
  tone(dst, t0, d * 2, { f0: f * 3.97, atk: 0.002, dec: d * 0.28, amp: a * 0.18 });
}

// A broom swipe: a band of noise that rises or falls.
function whoosh(dst, t0, dur, f0, f1, amp) {
  noise(dst, t0, dur, {
    cut: f0,
    sweep: f1 / f0 - 1,
    hp: f0 * 0.3,
    atk: dur * 0.35,
    dec: dur * 0.55,
    amp: amp === undefined ? 0.5 : amp,
  });
}

function hitL() {
  const b = buf(0.18);
  bell(b, 0.0, 2400, 0.32, 0.045);
  tone(b, 0, 0.1, { f0: 1500, f1: 900, atk: 0.002, dec: 0.035, amp: 0.6 });
  noise(b, 0, 0.05, { cut: 9000, hp: 2500, atk: 0.001, dec: 0.018, amp: 0.5 });
  return b;
}

function hitM() {
  const b = buf(0.26);
  whoosh(b, 0, 0.12, 1200, 3600, 0.45);
  tone(b, 0.004, 0.16, { f0: 280, f1: 150, atk: 0.003, dec: 0.055, amp: 0.7 });
  bell(b, 0.01, 1700, 0.3, 0.07);
  noise(b, 0, 0.08, { cut: 5000, hp: 900, atk: 0.001, dec: 0.03, amp: 0.55 });
  return b;
}

function hitH() {
  const b = buf(0.4);
  tone(b, 0, 0.05, { f0: 400, f1: 3000, atk: 0.002, dec: 0.03, amp: 0.25 });
  tone(b, 0.01, 0.3, { f0: 150, f1: 68, atk: 0.003, dec: 0.1, amp: 0.9 });
  noise(b, 0.01, 0.16, { cut: 3600, hp: 500, atk: 0.001, dec: 0.05, amp: 0.8 });
  bell(b, 0.02, 1250, 0.3, 0.14);
  bell(b, 0.06, 2050, 0.16, 0.1);
  return b;
}

function hitKick() {
  const b = buf(0.28);
  whoosh(b, 0, 0.18, 900, 4200, 0.55);
  noise(b, 0.05, 0.08, { cut: 6500, hp: 1800, atk: 0.001, dec: 0.03, amp: 0.6 });
  tone(b, 0.05, 0.14, { f0: 220, f1: 120, atk: 0.002, dec: 0.05, amp: 0.6 });
  return b;
}

function launch() {
  const b = buf(0.55);
  whoosh(b, 0, 0.4, 700, 5200, 0.5);
  tone(b, 0.02, 0.45, { f0: 300, f1: 1900, atk: 0.02, dec: 0.18, amp: 0.4 });
  bell(b, 0.03, 1600, 0.2, 0.1);
  bell(b, 0.13, 2400, 0.16, 0.12);
  return b;
}

function guard() {
  const b = buf(0.24);
  noise(b, 0, 0.07, { cut: 11000, hp: 3500, atk: 0.001, dec: 0.025, amp: 0.55 });
  bell(b, 0.0, 2600, 0.34, 0.06);
  bell(b, 0.008, 3450, 0.24, 0.05);
  bell(b, 0.02, 4700, 0.14, 0.04);
  tone(b, 0.01, 0.16, { f0: 520, f1: 380, atk: 0.003, dec: 0.05, amp: 0.35 });
  return b;
}

function cast() {
  const b = buf(0.5);
  tone(b, 0, 0.34, { f0: 520, f1: 1560, atk: 0.02, dec: 0.14, amp: 0.42, type: 'soft' });
  tone(b, 0.02, 0.3, { f0: 780, f1: 2340, atk: 0.02, dec: 0.1, amp: 0.24 });
  bell(b, 0.02, 1800, 0.14, 0.06);
  bell(b, 0.11, 2400, 0.13, 0.06);
  bell(b, 0.2, 3000, 0.12, 0.07);
  noise(b, 0.05, 0.3, { cut: 3000, sweep: 2.5, hp: 1200, atk: 0.06, dec: 0.14, amp: 0.25 });
  return b;
}

function expL() {
  const b = buf(0.4);
  noise(b, 0, 0.18, { cut: 2400, hp: 400, atk: 0.001, dec: 0.05, amp: 0.8 });
  tone(b, 0, 0.22, { f0: 900, f1: 380, atk: 0.002, dec: 0.07, amp: 0.6 });
  bell(b, 0.01, 1900, 0.26, 0.08);
  bell(b, 0.06, 2800, 0.14, 0.09);
  return b;
}

function expH() {
  const b = buf(1.15);
  tone(b, 0, 0.8, { f0: 110, f1: 42, atk: 0.004, dec: 0.3, amp: 0.95 });
  noise(b, 0, 0.55, { cut: 2600, hp: 200, atk: 0.002, dec: 0.16, amp: 0.9 });
  noise(b, 0.02, 0.9, { cut: 5200, hp: 1400, atk: 0.05, dec: 0.3, amp: 0.3, sweep: 0.5 });
  const chord = [1046, 1318, 1568, 2093];
  chord.forEach((f, i) => bell(b, 0.05 + i * 0.055, f, 0.2 - i * 0.02, 0.22));
  tone(b, 0.1, 0.9, { f0: 440, f1: 1760, atk: 0.06, dec: 0.4, amp: 0.2, type: 'soft' });
  return b;
}

function jump() {
  const b = buf(0.22);
  whoosh(b, 0, 0.16, 800, 3200, 0.55);
  tone(b, 0, 0.1, { f0: 320, f1: 520, atk: 0.004, dec: 0.04, amp: 0.25 });
  return b;
}

function jumpAir() {
  const b = buf(0.26);
  whoosh(b, 0, 0.2, 1400, 4800, 0.45);
  bell(b, 0.03, 2200, 0.12, 0.05);
  return b;
}

function jumpSp() {
  const b = buf(0.42);
  whoosh(b, 0, 0.34, 600, 5600, 0.55);
  tone(b, 0.01, 0.3, { f0: 420, f1: 1300, atk: 0.02, dec: 0.12, amp: 0.35, type: 'soft' });
  bell(b, 0.05, 2000, 0.18, 0.08);
  return b;
}

function elec() {
  const b = buf(0.38);
  let gate = 1;
  add(b, 0, 0.32, (t) => {
    if (Math.random() < 0.08) gate = Math.random() < 0.6 ? 1 : 0.25;
    return rnd() * gate * Math.exp(-t / 0.13) * 0.35;
  });
  tone(b, 0, 0.3, { f0: 120, f1: 90, atk: 0.01, dec: 0.12, amp: 0.3, type: 'saw' });
  noise(b, 0.02, 0.25, { cut: 9000, hp: 3000, atk: 0.02, dec: 0.1, amp: 0.35 });
  bell(b, 0.02, 2600, 0.14, 0.08);
  return b;
}

// Peak normalise, then fade the last few milliseconds so nothing clicks.
function finish(b, peak) {
  let m = 0;
  for (let i = 0; i < b.length; i++) m = Math.max(m, Math.abs(b[i]));
  const g = m > 0 ? (peak || 0.9) / m : 1;
  const fade = Math.min(b.length, Math.round(SR * 0.006));
  for (let i = 0; i < b.length; i++) {
    let v = b[i] * g;
    const left = b.length - i;
    if (left < fade) v *= left / fade;
    b[i] = v;
  }
  return b;
}

function save(name, b) {
  finish(b);
  const n = b.length;
  const data = Buffer.alloc(44 + n * 2);
  data.write('RIFF', 0);
  data.writeUInt32LE(36 + n * 2, 4);
  data.write('WAVE', 8);
  data.write('fmt ', 12);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(SR, 24);
  data.writeUInt32LE(SR * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const v = Math.max(-1, Math.min(1, b[i]));
    data.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  fs.writeFileSync(path.join(OUT, name), data);
  console.log(name, (data.length / 1024).toFixed(1) + ' KiB');
}

const SET = {
  'm_hit_l.wav': hitL,
  'm_hit_m.wav': hitM,
  'm_hit_h.wav': hitH,
  'm_hit_kick.wav': hitKick,
  'm_launch.wav': launch,
  'm_guard.wav': guard,
  'm_cast.wav': cast,
  'm_exp_l.wav': expL,
  'm_exp_h.wav': expH,
  'm_jump.wav': jump,
  'm_jump_air.wav': jumpAir,
  'm_jump_sp.wav': jumpSp,
  'm_elec.wav': elec,
};

fs.mkdirSync(OUT, { recursive: true });
for (const name of Object.keys(SET)) save(name, SET[name]());
