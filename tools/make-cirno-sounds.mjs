// Cirno's sound bank. Every file is synthesised here, with no samples and no
// dependencies, so the pack stays small and the sounds stay icy: bright noise
// bursts, glassy sine partials, short thumps and brittle decay.
//
//   node tools/make-cirno-sounds.mjs
//
// It writes 44.1 kHz, 16-bit, mono WAV files into sounds/cirno/ and overwrites
// what is already there. Peak level is 0.8 so nothing clips in the mixer.

import fs from 'node:fs';
import path from 'node:path';

const SR = 44100;
const OUT = new URL('../sounds/cirno/', import.meta.url);

// ------------------------------------------------------------------ helpers

// Small deterministic noise, so two runs make the same files.
let seed = 0x1ce5;
const rnd = () => {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return ((seed >>> 0) / 4294967296) * 2 - 1;
};

function noise(n) {
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) b[i] = rnd();
  return b;
}

// Second order band pass, one centre frequency for the whole buffer.
function bandpass(src, center, q = 1.2) {
  const out = new Float32Array(src.length);
  const w0 = (2 * Math.PI * center) / SR;
  const alpha = Math.sin(w0) / (2 * q);
  const b0 = alpha;
  const b2 = -alpha;
  const a0 = 1 + alpha;
  const a1 = -2 * Math.cos(w0);
  const a2 = 1 - alpha;
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < src.length; i++) {
    const x0 = src[i];
    const y0 = (b0 * x0 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
    out[i] = y0;
  }
  return out;
}

// A sweeping band pass, rebuilt every block. Rising sweeps are the core of the
// airy "ice" sound.
function sweepNoise(n, f0, f1, q = 1.6, curve = 1) {
  const src = noise(n);
  const out = new Float32Array(n);
  const B = 512;
  for (let start = 0; start < n; start += B) {
    const k = Math.pow(start / Math.max(1, n - 1), curve);
    const center = f0 + (f1 - f0) * k;
    const chunk = bandpass(src.subarray(start, Math.min(n, start + B)), center, q);
    out.set(chunk, start);
  }
  return out;
}

// A sine that decays. `bend` slides the pitch by that many Hz over the tail.
function ping(n, freq, decay, bend = 0, start = 0) {
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    if (i < start) continue;
    const f = freq + bend * (i / n);
    const e = Math.exp(-t / decay);
    b[i] = Math.sin(2 * Math.PI * f * t) * e;
  }
  return b;
}

// A low thump with a quick pitch drop.
function thump(n, f0, f1, decay) {
  const b = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const f = f0 + (f1 - f0) * (i / n);
    ph += (2 * Math.PI * f) / SR;
    const e = Math.exp(-i / SR / decay);
    b[i] = Math.sin(ph) * e;
  }
  return b;
}

// Soft saturation, so the crunch has weight without aliasing.
function drive(x, amount = 1.6) {
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * amount);
  return x;
}

// Add src into dst at a sample offset, with a gain.
function mix(dst, src, at = 0, gain = 1) {
  for (let i = 0; i < src.length; i++) {
    const j = at + i;
    if (j >= 0 && j < dst.length) dst[j] += src[i] * gain;
  }
  return dst;
}

function normalize(x, peak = 0.8) {
  let max = 0;
  for (let i = 0; i < x.length; i++) max = Math.max(max, Math.abs(x[i]));
  if (max < 1e-6) return x;
  const k = peak / max;
  for (let i = 0; i < x.length; i++) x[i] *= k;
  return x;
}

// A gentle stereo-free "room": three taps of feedback delay.
function room(x, taps = [0.031, 0.047, 0.071], gain = 0.22) {
  const out = Float32Array.from(x);
  for (const t of taps) {
    const d = Math.round(t * SR);
    for (let i = 0; i + d < out.length; i++) out[i + d] += x[i] * gain;
  }
  return out;
}

function wav(x) {
  const n = x.length;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const v = Math.max(-1, Math.min(1, x[i]));
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  return buf;
}

function save(name, samples) {
  const clean = normalize(room(samples), 0.8);
  fs.writeFileSync(new URL(name, OUT), wav(clean));
  const dur = samples.length / SR;
  console.log(`${name.padEnd(18)} ${dur.toFixed(2)}s  ${(36 + samples.length * 2) / 1024 | 0} KiB`);
}

const S = (sec) => Math.round(sec * SR);

// ------------------------------------------------------------------ sounds

// Airing out a spell: a rising hush with a crystal chime on top.
function iceCast() {
  const n = S(0.35);
  const out = new Float32Array(n);
  const air = sweepNoise(n, 700, 4200, 2.2, 0.8);
  for (let i = 0; i < n; i++) {
    const e = Math.min(1, i / (0.06 * SR)) * Math.exp(-i / SR / 0.24);
    out[i] += air[i] * e * 0.85;
  }
  mix(out, ping(S(0.3), 2640, 0.09, 40), 0, 0.5);
  mix(out, ping(S(0.3), 3960, 0.06, 60), S(0.02), 0.32);
  mix(out, ping(S(0.3), 5280, 0.04, 80), S(0.05), 0.18);
  return out;
}

// One shard: a bright, brittle tinkle.
function iceShard() {
  const n = S(0.25);
  const out = new Float32Array(n);
  mix(out, ping(n, 4700, 0.035, 300), 0, 0.7);
  mix(out, ping(n, 6100, 0.025, 200), S(0.008), 0.45);
  mix(out, ping(n, 3300, 0.05, -150), S(0.012), 0.35);
  const click = bandpass(noise(S(0.03)), 5200, 1.4);
  mix(out, click, 0, 0.5);
  return out;
}

// A cold slam: weight below, crust above.
function iceSlam() {
  const n = S(0.4);
  const out = new Float32Array(n);
  mix(out, thump(n, 90, 42, 0.14), 0, 0.9);
  const crack = bandpass(noise(S(0.09)), 1800, 0.9);
  for (let i = 0; i < crack.length; i++) crack[i] *= Math.exp(-i / S(0.022));
  mix(out, crack, 0, 0.6);
  const snow = bandpass(noise(S(0.2)), 3400, 1.1);
  for (let i = 0; i < snow.length; i++) snow[i] *= Math.exp(-i / S(0.05));
  mix(out, snow, S(0.01), 0.3);
  return drive(out, 1.4);
}

// The spin: a swirl that opens up, with a thin whistle riding it.
function iceSpin() {
  const n = S(0.5);
  const out = new Float32Array(n);
  const swirl = sweepNoise(n, 600, 2800, 1.5, 0.6);
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const e = Math.min(1, t / 0.18) * Math.min(1, (1 - t) / 0.25);
    out[i] += swirl[i] * e * 0.9;
    out[i] += Math.sin(2 * Math.PI * (900 + 1500 * t) * (i / SR)) * e * 0.12;
  }
  return out;
}

// The grip: a hard snap, then a short crackle of ice closing.
function iceGrab() {
  const n = S(0.3);
  const out = new Float32Array(n);
  mix(out, thump(n, 160, 60, 0.05), 0, 0.75);
  const crackle = noise(n);
  for (let i = 0; i < n; i++) {
    const gate = Math.random() < 0.02 ? 1 : 0.05;
    out[i] += crackle[i] * gate * Math.exp(-i / SR / 0.14) * 0.5;
  }
  mix(out, ping(n, 3800, 0.03, 120), S(0.01), 0.4);
  return out;
}

// Rain of ice: many small drops, uneven, fading.
function iceRain() {
  const n = S(1.2);
  const out = new Float32Array(n);
  for (let i = 0; i < 70; i++) {
    const at = Math.random() * (n - S(0.06));
    const f = 2400 + Math.random() * 3600;
    const amp = 0.12 + Math.random() * 0.3;
    mix(out, ping(S(0.06), f, 0.012 + Math.random() * 0.02, 0), at, amp);
    if (Math.random() < 0.35) mix(out, ping(S(0.08), f * 0.62, 0.02, 0), at + S(0.01), amp * 0.5);
  }
  const air = bandpass(noise(n), 5200, 0.8);
  for (let i = 0; i < n; i++) out[i] += air[i] * 0.07;
  return out;
}

// The hammer: a deep boom and a heavy crunch.
function iceHammer() {
  const n = S(0.5);
  const out = new Float32Array(n);
  mix(out, thump(n, 70, 32, 0.22), 0, 1);
  const crunch = bandpass(noise(S(0.16)), 1100, 0.7);
  for (let i = 0; i < crunch.length; i++) crunch[i] *= Math.exp(-i / S(0.045));
  mix(out, crunch, 0, 0.8);
  const shatter = bandpass(noise(S(0.3)), 3000, 1.3);
  for (let i = 0; i < shatter.length; i++) shatter[i] *= Math.exp(-i / S(0.07));
  mix(out, shatter, S(0.02), 0.35);
  mix(out, ping(n, 2200, 0.05, -400), S(0.03), 0.25);
  return drive(out, 1.8);
}

// The level 3: a long shimmer that swells, a boom, then a sparkle tail.
function iceUltimate() {
  const n = S(2.0);
  const out = new Float32Array(n);
  // Swelling shimmer, three voices slightly apart.
  for (let v = 0; v < 3; v++) {
    const f0 = 1700 + v * 900;
    for (let i = 0; i < S(1.15); i++) {
      const t = i / SR;
      const rise = Math.min(1, t / 0.9);
      const trem = 0.75 + 0.25 * Math.sin(2 * Math.PI * (5 + v) * t);
      out[i] += Math.sin(2 * Math.PI * (f0 + 260 * rise) * t) * rise * trem * 0.1;
    }
  }
  // A breath of air under the shimmer.
  const air = sweepNoise(S(1.1), 900, 5200, 1.8, 0.7);
  for (let i = 0; i < air.length; i++) out[i] += air[i] * Math.min(1, i / S(0.7)) * 0.35;
  // The boom at one second.
  mix(out, thump(n, 60, 30, 0.3), S(0.95), 1.1);
  const crash = bandpass(noise(S(0.5)), 2200, 0.9);
  for (let i = 0; i < crash.length; i++) crash[i] *= Math.exp(-i / S(0.1));
  mix(out, crash, S(0.95), 0.45);
  // Sparkles that fall after it.
  const tail = [2600, 3400, 4200, 5200, 3100, 4600, 5800];
  for (let i = 0; i < tail.length; i++) {
    mix(out, ping(n, tail[i], 0.12, 90), S(1.05 + i * 0.11), 0.22);
  }
  return drive(out, 1.2);
}

// The freeze shattering: one brittle crack, then glassy debris.
function freezeCrack() {
  const n = S(0.45);
  const out = new Float32Array(n);
  const crack = bandpass(noise(S(0.12)), 4200, 0.6);
  for (let i = 0; i < crack.length; i++) crack[i] *= Math.exp(-i / S(0.02));
  mix(out, crack, 0, 1);
  mix(out, thump(n, 140, 50, 0.06), 0, 0.5);
  for (let i = 0; i < 14; i++) {
    const at = S(0.03 + Math.random() * 0.36);
    const f = 2500 + Math.random() * 3500;
    mix(out, ping(n, f, 0.03, 0), at, 0.1 + Math.random() * 0.28);
  }
  return out;
}

// ------------------------------------------------------------------ run

fs.mkdirSync(OUT, { recursive: true });
save('ice_cast.wav', iceCast());
save('ice_shard.wav', iceShard());
save('ice_slam.wav', iceSlam());
save('ice_spin.wav', iceSpin());
save('ice_grab.wav', iceGrab());
save('ice_rain.wav', iceRain());
save('ice_hammer.wav', iceHammer());
save('ice_ultimate.wav', iceUltimate());
save('freeze_crack.wav', freezeCrack());
console.log('done');
void path;
