// Pixel VFX: sparks, dust, rings, speed lines, afterimages and floating text.
// Also the shared paper talisman and yin-yang orb art used by Reimu's supers.

import { GROUND_LINE } from './config.js';
import { drawText } from './font.js';

export function drawTalisman(g, x, y, h = 16, rot = 0, alpha = 1) {
  const w = Math.max(5, Math.round(h * 0.62));
  g.save();
  g.globalAlpha = alpha;
  g.translate(Math.round(x), Math.round(GROUND_LINE - y));
  g.rotate(rot);
  g.fillStyle = '#251713';
  g.fillRect(-w / 2 - 1, -h / 2 - 1, w + 2, h + 2);
  g.fillStyle = '#fbf6e6';
  g.fillRect(-w / 2, -h / 2, w, h);
  // Red brush glyph: a stem, two cross bars and a seal dot.
  g.fillStyle = '#d8261c';
  g.fillRect(-1, -h / 2 + 3, 2, Math.round(h) - 6);
  const bar = Math.max(2, Math.round(w * 0.55));
  g.fillRect(-Math.round(bar / 2) - 1, -h / 2 + Math.round(h * 0.3), bar + 2, 1);
  g.fillRect(-Math.round(bar / 2) - 1, -h / 2 + Math.round(h * 0.62), bar + 2, 1);
  g.fillStyle = '#7c2bd6';
  g.fillRect(-2, h / 2 - 5, 4, 3);
  g.restore();
}

export function drawOrb(g, x, y, r, alpha = 1, spin = 0) {
  g.save();
  g.globalAlpha = alpha;
  g.translate(Math.round(x), Math.round(GROUND_LINE - y));
  g.fillStyle = '#f7f9fa';
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.fill();
  g.save();
  g.rotate(spin);
  g.fillStyle = '#1b2026';
  g.beginPath();
  g.arc(0, 0, r, -Math.PI / 2, Math.PI / 2);
  g.closePath();
  g.fill();
  g.fillStyle = '#f7f9fa';
  g.beginPath();
  g.arc(0, -r / 2, r / 2, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#1b2026';
  g.beginPath();
  g.arc(0, r / 2, r / 2, 0, Math.PI * 2);
  g.fill();
  g.restore();
  g.strokeStyle = 'rgba(201,166,242,0.85)';
  g.lineWidth = 1;
  g.beginPath();
  g.arc(0, 0, r + 1.5, 0, Math.PI * 2);
  g.stroke();
  g.restore();
}

const rand = (a, b) => a + Math.random() * (b - a);

// Six-stop rainbow. Marisa's trail and star shots cycle through it.
export const RAINBOW = ['#ff6188', '#ffb340', '#ffe95c', '#6ee7a0', '#5cc8ff', '#b98bff'];

// Saturated rainbow for a beam. The particle trail keeps the softer palette.
const BEAM_COLORS = ['#ff2d55', '#ff9500', '#ffe600', '#1fe06a', '#00a8ff', '#9b5cff'];

// The colour partway between two rainbow stops. A streak that uses this flows
// through the spectrum instead of jumping from one band to the next.
export function rainbowAt(t) {
  const n = RAINBOW.length;
  const base = Math.floor(t);
  const k = t - base;
  const a = RAINBOW[((base % n) + n) % n];
  const b = RAINBOW[(((base + 1) % n) + n) % n];
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (sh) =>
    Math.round(((pa >> sh) & 255) * (1 - k) + ((pb >> sh) & 255) * k)
      .toString(16)
      .padStart(2, '0');
  return `#${ch(16)}${ch(8)}${ch(0)}`;
}

// One tinted copy per (picture, colour). Sprite frames are static, so a ghost
// is made once and reused for the rest of the match.
const TINTS = new WeakMap();
function tintCanvas(src, color) {
  let map = TINTS.get(src);
  if (!map) {
    map = new Map();
    TINTS.set(src, map);
  }
  const hit = map.get(color);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = Math.max(1, src.width);
  c.height = Math.max(1, src.height);
  const x = c.getContext('2d');
  if (!x) return src;
  x.drawImage(src, 0, 0);
  // Keep some of the art's own shading, then wash the rest with the colour.
  x.globalCompositeOperation = 'source-atop';
  x.globalAlpha = 0.8;
  x.fillStyle = color;
  x.fillRect(0, 0, c.width, c.height);
  x.globalAlpha = 1;
  map.set(color, c);
  return c;
}

// A five-point star in world space (y is height above the ground line).
export function drawStar(g, x, y, r, rot = 0, color = '#ffd25e', alpha = 1) {
  g.save();
  g.globalAlpha *= alpha;
  g.translate(Math.round(x), Math.round(GROUND_LINE - y));
  g.rotate(rot);
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 ? r * 0.44 : r;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const px = Math.cos(a) * rr;
    const py = Math.sin(a) * rr;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath();
  g.fillStyle = color;
  g.fill();
  g.strokeStyle = '#fff6d8';
  g.lineWidth = 1;
  g.stroke();
  g.restore();
}

export class VFX {
  constructor() {
    this.particles = [];
    this.sparks = [];
    this.texts = [];
    this.rings = [];
    this.after = [];
    this.arcs = [];
    this.slashes = [];
    // Vampire kit: a scatter of bats that flap and drift away, and the gates
    // of hell that open behind a connected spear.
    this.batSwarm = [];
    this.gateFx = [];
    // Live chain segments: a whip that links two points for a few frames.
    this.chains = [];
    // Whip sweeps: the chain swings around her body, three times.
    this.whips = [];
    // Ice kit: shards, ribbons, a hammer, falling rain and weather snow.
    this.ice = [];
    this.ribbons = [];
    this.hammers = [];
    this.rain = [];
    this.snow = [];
    this.weather = 0;
    this.weatherColor = '#ffffff';
    this.flash = 0;
    this.flashColor = '#ffffff';
    this.time = 0;
  }

  update() {
    this.time++;
    if (this.flash > 0) this.flash -= 0.16;
    for (const p of this.particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy -= p.g;
      p.vx *= 0.97;
      p.life--;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const s of this.sparks) s.age++;
    this.sparks = this.sparks.filter((s) => s.age < s.dur);
    for (const r of this.rings) {
      r.age++;
      r.r += r.speed;
    }
    this.rings = this.rings.filter((r) => r.age < r.dur);
    for (const t of this.texts) {
      t.age++;
      t.y += t.vy;
      t.vy *= 0.92;
    }
    this.texts = this.texts.filter((t) => t.age < t.dur);
    for (const a of this.after) a.a -= a.fade;
    this.after = this.after.filter((a) => a.a > 0.05);
    for (const a of this.arcs) a.age++;
    this.arcs = this.arcs.filter((a) => a.age < a.dur);
    for (const s of this.slashes) s.age++;
    this.slashes = this.slashes.filter((s) => s.age < s.dur);

    for (const b of this.batSwarm) {
      b.age++;
      // A bat drifts on a slow wave, so a swarm never looks like a spray of dots.
      b.x += b.vx + Math.sin(b.age * 0.6 + b.phase) * 0.35 * b.dir;
      b.y += b.vy;
      b.vy -= b.g;
      b.vx *= 0.985;
    }
    this.batSwarm = this.batSwarm.filter((b) => b.age < b.life);
    for (const ch of this.chains) ch.age++;
    this.chains = this.chains.filter((ch) => ch.age < ch.life);
    for (const w of this.whips) w.age++;
    this.whips = this.whips.filter((w) => w.age < w.life);

    // A gate opens on frame 6, so the swarm arrives just after the iron moves.
    for (const gate of this.gateFx) {
      gate.age++;
      if (gate.age === 6) {
        this.bats(gate.x, gate.y + 30, 10, { color: gate.color, dir: gate.dir, spread: 30, speed: 2.2, life: 40 });
      }
    }
    this.gateFx = this.gateFx.filter((gate) => gate.age < gate.life);

    for (const sh of this.ice) {
      sh.x += sh.vx;
      sh.y += sh.vy;
      sh.vy -= sh.g;
      sh.rot += sh.spin;
      sh.life--;
    }
    this.ice = this.ice.filter((s) => s.life > 0);
    for (const r of this.ribbons) r.age++;
    this.ribbons = this.ribbons.filter((r) => r.age < r.dur);
    for (const h of this.hammers) h.age++;
    this.hammers = this.hammers.filter((h) => h.age < h.dur);
    for (const d of this.rain) {
      d.x += d.vx;
      d.y -= d.vy;
      d.life--;
      // A drop that reaches the floor splashes into three small chips.
      if (d.y <= 4 && d.delay <= 0) {
        d.life = 0;
        for (let i = 0; i < 3; i++) {
          this.ice.push({
            x: d.x + rand(-3, 3),
            y: 2,
            vx: rand(-1.4, 1.4),
            vy: rand(0.8, 2.2),
            g: 0.24,
            rot: rand(0, 3),
            spin: rand(-0.3, 0.3),
            life: Math.round(rand(8, 16)),
            size: rand(1.5, 2.6),
            color: d.color,
          });
        }
      }
    }
    this.rain = this.rain.filter((d) => d.life > 0 && d.y > -10);
    // Weather snow drifts across the whole screen, not one fighter.
    if (this.weather > 0) {
      this.weather--;
      const n = this.weather > 60 ? 3 : 1;
      for (let i = 0; i < n; i++) {
        this.snow.push({
          x: rand(0, 960),
          y: rand(240, 330),
          vx: rand(-0.35, 0.35),
          vy: rand(0.25, 0.75),
          ph: rand(0, Math.PI * 2),
          size: Math.random() < 0.3 ? 2 : 1,
          color: this.weatherColor,
        });
      }
    }
    for (const f of this.snow) {
      f.ph += 0.05;
      f.x += f.vx + Math.sin(f.ph) * 0.3;
      f.y -= f.vy;
    }
    this.snow = this.snow.filter((f) => f.y > -20 && f.x > -20 && f.x < 980);
  }

  // ---------------------------------------------------------------- spawners

  hitSpark(x, y, dir, power = 1) {
    // Strength sets the colour: light is cool white, heavy is gold.
    const color = power >= 1.4 ? '#ffd25e' : power >= 0.95 ? '#ffffff' : '#dff3ff';
    this.sparks.push({ x, y, dir, power, age: 0, dur: power > 1.2 ? 14 : 9, color });
    const n = Math.round(8 + power * 9);
    for (let i = 0; i < n; i++) {
      const a = rand(-1.1, 1.1) + (dir > 0 ? 0 : Math.PI);
      const sp = rand(1.6, 6) * power;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp + rand(0, 1.6),
        g: 0.18,
        life: Math.round(rand(9, 20)),
        size: Math.random() < 0.35 ? 2 : 1,
        color: Math.random() < 0.4 ? color : '#ffffff',
      });
    }
    this.rings.push({ x, y, r: 2, speed: 2.6 * power, age: 0, dur: 11, color });
    this.rings.push({ x, y, r: 1, speed: 1.5 * power, age: 0, dur: 8, color: '#ffffff' });
  }

  damageText(x, y, dmg, color = '#ffffff') {
    this.texts.push({ x, y, str: String(dmg), dur: 26, color, age: 0, vy: 0.9 });
  }

  blockSpark(x, y, dir, power = 1) {
    this.sparks.push({ x, y, dir, power: power * 0.8, age: 0, dur: 7, guard: true });
    for (let i = 0; i < 8; i++) {
      const a = rand(0, Math.PI * 2);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * rand(1, 3.4),
        vy: Math.sin(a) * rand(1, 3),
        g: 0.1,
        life: Math.round(rand(6, 12)),
        size: 1,
        color: '#d9f6ff',
      });
    }
  }

  dust(x, y, dir, count = 8, color = '#e8eef2') {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: x + rand(-8, 8),
        y: y + rand(0, 5),
        vx: rand(-1.4, 1.4) + dir * rand(0.2, 1.6),
        vy: rand(0.2, 1.8),
        g: 0.02,
        life: Math.round(rand(10, 24)),
        size: Math.random() < 0.4 ? 2 : 1,
        color,
      });
    }
  }

  burst(x, y, count = 12, color = '#ffffff') {
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2);
      const sp = rand(0.8, 4);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        g: 0.12,
        life: Math.round(rand(6, 16)),
        size: Math.random() < 0.25 ? 2 : 1,
        color,
      });
    }
  }

  // A short rainbow streak. phase picks where in the spectrum it starts. Each
  // mote gets a halo, and some of them sparkle, so the streak has depth.
  rainbowTrail(x, y, phase = 0, count = 2, spread = 8) {
    for (let i = 0; i < count; i++) {
      const k = count > 1 ? i / (count - 1) : 0;
      const r = Math.random();
      this.particles.push({
        x: x + rand(-3, 3),
        y: y + rand(-spread, spread),
        vx: rand(-0.7, 0.7),
        vy: rand(-0.4, 0.9),
        g: 0,
        life: Math.round(rand(22, 44)),
        size: r < 0.2 ? 3 : r < 0.6 ? 2 : 1,
        color: rainbowAt(phase * 0.6 + k * 1.4),
        glow: true,
        star: r < 0.35,
      });
    }
  }

  // A swept rainbow band: six short arcs that trail a swing, then fade. A few
  // of these in a row read as one long rainbow slash.
  rainbowArc(x, y, radius = 24, dir = 1, phase = 0, alpha = 1) {
    this.arcs.push({ x, y, r: radius, dir, phase, alpha, age: 0, dur: 12 });
  }

  // Six rings, one per colour, that spread out together.
  rainbowRing(x, y, maxR = 40, phase = 0) {
    for (let i = 0; i < RAINBOW.length; i++) {
      this.rings.push({
        x,
        y,
        r: 2 + i * 1.5,
        speed: maxR / (16 + i * 2),
        age: 0,
        dur: 16 + i * 2,
        color: rainbowAt(phase + i * 0.9),
      });
    }
  }

  // A puff of star dust in the theme colour.
  starBurst(x, y, count = 6, color = '#ffd25e') {
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2);
      const sp = rand(0.6, 3.2);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        g: 0.04,
        life: Math.round(rand(8, 18)),
        size: i % 3 === 0 ? 2 : 1,
        color: i % 2 ? color : '#ffffff',
      });
    }
  }

  // ---------------------------------------------------------------- ice kit

  // Angular shards that fly out and spin. The pack glow picks the colour.
  iceShard(x, y, dir, count = 6, color = '#bfefff', speed = 1) {
    for (let i = 0; i < count; i++) {
      const a = rand(-1.3, 1.3) + (dir > 0 ? 0 : Math.PI);
      const sp = rand(1.2, 4.2) * speed;
      this.ice.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp + rand(0.4, 2),
        g: 0.16,
        rot: rand(0, Math.PI * 2),
        spin: rand(-0.35, 0.35),
        life: Math.round(rand(14, 30)),
        size: rand(2, 4.5) * (Math.random() < 0.25 ? 1.5 : 1),
        color: Math.random() < 0.3 ? '#ffffff' : color,
      });
    }
  }

  // A hit made of ice: shards, a frost ring, a white flash and a cold spark.
  iceSplash(x, y, dir, power = 1, color = '#bfefff') {
    this.iceShard(x, y, dir, Math.round(6 + power * 7), color, power);
    this.rings.push({ x, y, r: 3, speed: 2.4 * power, age: 0, dur: 12, color });
    this.rings.push({ x, y, r: 1, speed: 1.4 * power, age: 0, dur: 9, color: '#ffffff' });
    this.sparks.push({ x, y, dir, power: power * 0.9, age: 0, dur: 8, color: '#eaffff' });
    // A crystalline cross that flashes once.
    this.arcs.push({ x, y, r: 12 * power, dir, phase: 0, alpha: 0.8, age: 0, dur: 8, frost: true });
  }

  // A ribbon of ice that turns around the fighter. Used by the spin moves.
  spinRibbon(x, y, r = 30, dir = 1, color = '#9fe8ff', dur = 16, tilt = 1) {
    this.ribbons.push({ x, y, r, dir, color, age: 0, dur, tilt });
  }

  // A big ice hammer: the head lands at (x, y), the haft runs back to the hands.
  iceHammer(x, y, dir, color = '#bfefff', dur = 22) {
    this.hammers.push({ x, y, dir, color, age: 0, dur });
  }

  // Rain of ice: long thin streaks that fall over a zone and splash.
  iceRainZone(x, halfWidth = 90, dur = 60, color = '#bfefff') {
    const n = Math.round(dur / 1.2);
    for (let i = 0; i < n; i++) {
      this.rain.push({
        x: x + rand(-halfWidth, halfWidth),
        y: rand(150, 300),
        vx: rand(-0.8, 0.8),
        vy: rand(7, 11),
        len: rand(12, 26),
        delay: Math.round(rand(0, dur)),
        life: 260,
        color: Math.random() < 0.25 ? '#ffffff' : color,
      });
    }
  }

  // Weather snow, for the calm after a freeze finish.
  snowfall(dur = 600, color = '#ffffff') {
    this.weather = Math.max(this.weather, dur);
    this.weatherColor = color;
  }

  // A claw of ice closing on the foe: three crystals and a cold ring.
  iceGrip(x, y, dir, color = '#bfefff') {
    this.arcs.push({ x, y, r: 16, dir, phase: 0, alpha: 1, age: 0, dur: 10, frost: true });
    for (let i = 0; i < 3; i++) {
      this.ice.push({
        x: x + dir * (6 + i * 4),
        y: y + i * 8 - 8,
        vx: dir * rand(0.4, 1.2),
        vy: rand(0.2, 0.9),
        g: 0.01,
        rot: rand(0, 3),
        spin: 0.1,
        life: 22,
        size: 5,
        color,
      });
    }
    this.rings.push({ x, y, r: 4, speed: 2, age: 0, dur: 12, color });
  }

  // A small twinkle on a frozen foe.
  frostSpark(x, y, color = '#dff6ff') {
    this.ice.push({
      x: x + rand(-18, 18),
      y: y + rand(10, 90),
      vx: rand(-0.15, 0.15),
      vy: rand(0.05, 0.3),
      g: 0,
      rot: rand(0, 1.5),
      spin: 0.05,
      life: Math.round(rand(20, 34)),
      size: rand(2, 3.4),
      color,
      twinkle: true,
    });
  }

  ring(x, y, color = '#ffffff', maxR = 30) {
    this.rings.push({ x, y, r: 2, speed: maxR / 16, age: 0, dur: 16, color });
  }

  text(x, y, str, dur = 24, color = '#ffffff') {
    this.texts.push({ x, y, str, dur, color, age: 0, vy: 0.5 });
  }

  slash(x, y, dir, size = 1, color = '#ffffff') {
    this.slashes.push({ x, y, dir, size, color, age: 0, dur: 9 });
  }

  speedLines(dir, count = 10, yBase = 60) {
    for (let i = 0; i < count; i++) {
      this.slashes.push({
        x: rand(0, 480),
        y: rand(yBase - 40, yBase + 90),
        dir,
        size: rand(1, 2.2),
        color: '#ffffff',
        age: 0,
        dur: 8,
        streak: true,
      });
    }
  }

  // Leave a picture of the fighter behind. rainbow picks a point in the
  // spectrum, so a run of ghosts reads as one rainbow tail.
  afterimage(fighter, opts = {}) {
    const snap = fighter.snapshot();
    if (!snap) return;
    // Round the phase to 12 steps, so a long match reuses the same few tints.
    const color = opts.rainbow == null ? opts.tint : rainbowAt(Math.round(opts.rainbow * 12) / 12);
    this.after.push({
      canvas: color ? tintCanvas(snap.canvas, color) : snap.canvas,
      pivotX: snap.pivotX,
      pivotY: snap.pivotY,
      back: !!snap.back,
      x: fighter.x + (opts.dx || 0),
      y: fighter.y + (opts.dy || 0),
      a: opts.alpha || 0.5,
      fade: opts.fade || 0.09,
    });
  }

  // The gates of hell open: two iron pillars, red light between them, bats out.
  gates(x, y, dir = 1, color = '#e5384f') {
    this.gateFx.push({ x, y, dir, color, age: 0, life: 70 });
  }

  drawGate(g, gate) {
    const c = gate.color || '#e5384f';
    const px = Math.round(gate.x);
    const py = Math.round(GROUND_LINE - gate.y);
    const top = py - 120;
    // Fade in over 12 frames and out over the last 20, so the gate never pops.
    const a = Math.min(1, gate.age / 12) * Math.min(1, (gate.life - gate.age) / 20);
    g.save();
    g.globalAlpha = a;
    // Red light pours out of the gap.
    const grd = g.createLinearGradient(0, top, 0, py + 20);
    grd.addColorStop(0, 'rgba(20,4,8,0)');
    grd.addColorStop(0.42, c);
    grd.addColorStop(0.72, 'rgba(90,10,24,0.75)');
    grd.addColorStop(1, 'rgba(10,2,4,0)');
    g.fillStyle = grd;
    g.fillRect(px - 43, top, 86, 140);
    // Two iron pillars, with a crimson edge facing the gap.
    for (const side of [-1, 1]) {
      const bx = px + side * 56 - 13;
      g.globalAlpha = a;
      g.fillStyle = '#140a10';
      g.fillRect(bx, top, 26, 140);
      g.fillStyle = '#241018';
      g.fillRect(bx + 3, top, 20, 140);
      g.globalAlpha = a * 0.9;
      g.fillStyle = c;
      g.fillRect(side < 0 ? bx + 23 : bx, top, 3, 140);
    }
    // Runes climb inside the gate.
    for (let i = 0; i < 5; i++) {
      const ry = top + 120 - ((gate.age * 1.6 + i * 26) % 120);
      const rx = px - 34 + i * 15;
      g.globalAlpha = a * (0.4 + 0.6 * Math.abs(Math.sin((gate.age + i * 9) * 0.12)));
      g.fillStyle = '#ffb36b';
      g.fillRect(Math.round(rx), Math.round(ry), 4, 4);
    }
    g.restore();
  }

  // A whip sweep: the chain swings around her from behind to the front.
  // sweep 0, 1, 2 gives the three turns of a three-hit whip super.
  chainWhip(x, y, dir, color = '#e5384f', sweep = 0, life = 16) {
    this.whips.push({ x, y, dir, color, sweep, age: 0, life });
  }

  drawWhip(g, w) {
    const k = w.age / w.life;
    const dir = w.dir;
    const cx = w.x;
    const cy = GROUND_LINE - w.y;
    const a0 = -2.5 + w.sweep * 0.25;
    const a = a0 + 3.3 * k;
    const R = 96;
    const hx = cx + dir * 12;
    const hy = cy - 46;
    const tx = cx + dir * Math.cos(a) * R;
    const ty = cy - Math.sin(a) * R - 6;
    const mx = (hx + tx) / 2 + dir * 14;
    const my = Math.min(hy, ty) - 30;
    const N = 16;
    g.save();
    g.globalAlpha = Math.min(1, (1 - k) * 2.4);
    // The tip weight leads the swing.
    g.fillStyle = '#2a1018';
    g.fillRect(Math.round(tx) - 5, Math.round(ty) - 5, 10, 10);
    g.fillStyle = w.color;
    g.fillRect(Math.round(tx) - 4, Math.round(ty) - 4, 8, 8);
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const it = 1 - t;
      const x = Math.round(it * it * hx + 2 * it * t * mx + t * t * tx);
      const y = Math.round(it * it * hy + 2 * it * t * my + t * t * ty);
      g.fillStyle = i % 2 ? w.color : '#f4e8dc';
      const s = i > N - 3 ? 5 : 4;
      g.fillRect(x - s / 2, y - s / 2, s, s);
    }
    g.restore();
  }

  // A chain between two points, redrawn every frame so it reads as one whip.
  chain(ax, ay, bx, by, color = '#e5384f', life = 6) {
    this.chains.push({ ax, ay, bx, by, color, age: 0, life });
  }

  drawChain(g, ch) {
    const t = 1 - ch.age / ch.life;
    const ax = ch.ax;
    const ay = GROUND_LINE - ch.ay;
    const bx = ch.bx;
    const by = GROUND_LINE - ch.by;
    const N = 16;
    g.save();
    g.globalAlpha = Math.max(0, Math.min(1, t * 1.6));
    // The dark body of the chain, then bright links on top.
    g.strokeStyle = '#2a1018';
    g.lineWidth = 4;
    g.beginPath();
    for (let i = 0; i <= N; i++) {
      const k = i / N;
      const x = ax + (bx - ax) * k;
      const y = ay + (by - ay) * k + Math.sin(k * Math.PI) * 16;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
    for (let i = 0; i <= N; i++) {
      const k = i / N;
      const x = Math.round(ax + (bx - ax) * k);
      const y = Math.round(ay + (by - ay) * k + Math.sin(k * Math.PI) * 16);
      g.fillStyle = i % 2 ? ch.color : '#f4e8dc';
      g.fillRect(x - 2, y - 2, 4, 4);
    }
    g.restore();
  }

  // A swirl of bats. They flap, drift out, and fade.
  bats(x, y, count = 10, opts = {}) {
    const color = opts.color || '#e5384f';
    const dir = opts.dir || 1;
    const spread = opts.spread === undefined ? 10 : opts.spread;
    const speed = opts.speed === undefined ? 1.4 : opts.speed;
    const life = opts.life || 30;
    const up = opts.up === undefined ? 0.6 : opts.up;
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2);
      this.batSwarm.push({
        x: x + rand(-spread, spread),
        y: y + rand(-spread, spread),
        vx: Math.cos(a) * speed * rand(0.5, 1.5) + dir * speed * 0.5,
        vy: Math.sin(a) * speed * 0.7 + up,
        g: rand(0.02, 0.06),
        life: Math.round(life * rand(0.7, 1.25)),
        age: 0,
        size: 2 + Math.floor(Math.random() * 3),
        color,
        dir,
        phase: rand(0, Math.PI * 2),
      });
    }
  }

  // Blood out of a fresh wound: droplets with gravity, then short stains.
  bloodSplat(x, y, count = 8, opts = {}) {
    const base = opts.color || '#c42a3e';
    // Three shades, so a splash reads as blood and not as a red circle.
    const mix = [base, '#8d1526', '#ff6b7d', '#8d1526'];
    const dir = opts.dir || 1;
    const spread = opts.spread === undefined ? 8 : opts.spread;
    const power = opts.power || 1;
    const groundBias = opts.ground !== false;
    for (let i = 0; i < count; i++) {
      const a = rand(-1.1, 0.5);
      const sp = rand(0.8, 3.2) * power;
      this.particles.push({
        x: x + rand(-spread, spread),
        y: y + rand(-4, 4),
        vx: Math.cos(a) * sp * dir + rand(-0.4, 0.4),
        vy: (groundBias ? -Math.abs(Math.sin(a)) * sp * 0.7 : rand(-1, 1)) + rand(0.2, 1),
        g: 0.12,
        life: Math.round(rand(14, 30)),
        size: Math.random() < 0.3 ? 3 : 2,
        color: mix[i % mix.length],
        glow: false,
      });
    }
    // Dark splats on the floor under the wound.
    const n = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < n; i++) {
      this.rings.push({
        x: x + dir * rand(-6, 18),
        y: rand(0, 4),
        r: rand(2, 6),
        speed: 0.5,
        age: 0,
        dur: Math.round(rand(16, 26)),
        color: i % 2 ? '#8d1526' : '#5d0f1b',
      });
    }
  }

  impactFrame(color = '#ffffff', alpha = 0.55) {
    this.flash = Math.max(this.flash, alpha);
    // A flash needs a real colour. Anything else would leave the last fill on
    // the context and wash the whole screen in it.
    this.flashColor = typeof color === 'string' ? color : '#ffffff';
  }

  // ---------------------------------------------------------------- drawing

  drawBack(g) {
    // The gates sit behind the fighters and everything else in the field.
    for (const gate of this.gateFx) this.drawGate(g, gate);
    // A hammer swings behind its owner, so her hands read as holding it.
    for (const h of this.hammers) this.drawHammer(g, h);
    for (const a of this.after) {
      const px = Math.round(a.x);
      const py = Math.round(GROUND_LINE - a.y);
      g.save();
      g.globalAlpha = a.a;
      // Mirror about the fighter, the same point the live art flips around.
      if (a.back) {
        g.translate(px, py);
        g.scale(-1, 1);
        g.translate(-px, -py);
      }
      g.drawImage(a.canvas, px - a.pivotX, py - a.pivotY);
      g.restore();
    }
    g.globalAlpha = 1;
  }

  draw(g) {
    for (const r of this.rings) {
      const t = r.age / r.dur;
      const rr = Math.round(r.r);
      g.fillStyle = r.color;
      g.globalAlpha = 1 - t;
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        const x = Math.round(r.x + Math.cos(a) * rr);
        const y = Math.round(GROUND_LINE - r.y + Math.sin(a) * rr);
        g.fillRect(x, y, 2, 2);
      }
      g.globalAlpha = 1;
    }

    for (const a of this.arcs) {
      if (a.frost) this.drawFrostArc(g, a);
      else this.drawArc(g, a);
    }

    for (const r of this.ribbons) this.drawRibbon(g, r);

    for (const d of this.rain) {
      if (d.delay > 0) {
        d.delay--;
        continue;
      }
      const x = Math.round(d.x);
      const y = Math.round(GROUND_LINE - d.y);
      g.globalAlpha = 1;
      g.fillStyle = d.color;
      // Two pixels wide and fading down the streak: reads as rain, not a dot.
      for (let i = 0; i < d.len; i++) {
        g.globalAlpha = 0.95 * (1 - i / d.len);
        g.fillRect(x - Math.round(d.vx * i * 0.4), y - i, 2, 1);
      }
      g.globalAlpha = 0.5;
      g.fillStyle = '#ffffff';
      g.fillRect(x, y, 2, 1);
      g.globalAlpha = 0.2;
      g.fillRect(x - 2, y - 3, 5, 3);
      g.globalAlpha = 1;
    }

    for (const f of this.snow) {
      const x = Math.round(f.x);
      const y = Math.round(f.y);
      g.globalAlpha = 0.9;
      g.fillStyle = f.color;
      g.fillRect(x, y, f.size, f.size);
      if (f.size > 1) {
        g.globalAlpha = 0.45;
        g.fillRect(x - 1, y + 1, 2, 1);
        g.globalAlpha = 0.9;
      }
    }
    g.globalAlpha = 1;

    for (const s of this.ice) {
      const x = Math.round(s.x);
      const y = Math.round(GROUND_LINE - s.y);
      const fade = Math.min(1, s.life / 10);
      g.save();
      g.globalAlpha = fade;
      g.translate(x, y);
      g.rotate(s.rot);
      const r = s.size;
      // A four-sided crystal with a white edge.
      g.fillStyle = s.color;
      g.beginPath();
      g.moveTo(0, -r);
      g.lineTo(r * 0.6, 0);
      g.lineTo(0, r);
      g.lineTo(-r * 0.6, 0);
      g.closePath();
      g.fill();
      g.globalAlpha = fade * 0.8;
      g.fillStyle = '#ffffff';
      g.fillRect(-1, -Math.round(r * 0.6), 1, Math.round(r * 1.2));
      if (s.twinkle) {
        g.globalAlpha = fade * 0.7;
        g.fillRect(-r, 0, r * 2, 1);
        g.fillRect(0, -r, 1, r * 2);
      }
      g.restore();
    }
    g.globalAlpha = 1;

    // A live chain reads in front of the fighters, not behind them.
    for (const ch of this.chains) this.drawChain(g, ch);
    for (const w of this.whips) this.drawWhip(g, w);

    for (const s of this.slashes) {
      this.drawSlash(g, s);
    }

    for (const p of this.particles) {
      const x = Math.round(p.x);
      const y = Math.round(GROUND_LINE - p.y);
      const fade = Math.min(1, p.life / 8);
      if (p.glow) {
        g.globalAlpha = fade * 0.22;
        g.fillStyle = p.color;
        g.fillRect(x - 2, y - 2, p.size + 4, p.size + 4);
      }
      g.globalAlpha = fade;
      g.fillStyle = p.color;
      g.fillRect(x, y, p.size, p.size);
      // A small four-point sparkle on the freshest motes.
      if (p.star) {
        g.globalAlpha = fade * 0.9;
        g.fillStyle = '#ffffff';
        g.fillRect(x - 2, y + Math.floor(p.size / 2), p.size + 4, 1);
        g.fillRect(x + Math.floor(p.size / 2), y - 2, 1, p.size + 4);
      }
    }
    g.globalAlpha = 1;

    for (const s of this.sparks) {
      this.drawSpark(g, s);
    }

    // Bats draw over the sparks, so a swarm stays readable.
    for (const b of this.batSwarm) {
      const x = Math.round(b.x);
      const y = Math.round(GROUND_LINE - b.y);
      const fade = Math.min(1, (b.life - b.age) / 8);
      // The wings beat a few pixels up and down.
      const flap = Math.round(Math.sin(b.age * 0.6 + b.phase) * b.size);
      const s = b.size;
      g.globalAlpha = fade;
      g.fillStyle = b.color;
      // Body and head.
      g.fillRect(x, y, 2, 2);
      g.fillRect(x, y - 1, 1, 1);
      // Two wings with a cut tip, so one frame still reads as a bat.
      g.fillRect(x - s, y - 1 - flap, s, 1);
      g.fillRect(x + 2, y - 1 - flap, s, 1);
      g.fillRect(x - s, y - 2 - flap, 1, 1);
      g.fillRect(x + 1 + s, y - 2 - flap, 1, 1);
    }
    g.globalAlpha = 1;

    for (const t of this.texts) {
      const a = t.age > t.dur - 8 ? (t.dur - t.age) / 8 : 1;
      drawText(g, t.str, Math.round(t.x), Math.round(GROUND_LINE - t.y), {
        color: t.color,
        align: 'center',
        shadow: '#14181b',
        alpha: a,
        scale: 1,
      });
    }
  }

  drawSpark(g, s) {
    const t = s.age / s.dur;
    const grow = 1 + t * 2.6;
    const p = s.power * grow;
    const x = Math.round(s.x);
    const y = Math.round(GROUND_LINE - s.y);
    const fade = 1 - t;
    g.globalAlpha = fade;
    const color = s.guard ? '#d9f6ff' : s.color || '#ffffff';
    // pixel star: 4 spikes
    const h = Math.round(5 * p);
    g.fillStyle = s.guard ? '#5fb9cc' : '#8e9aa2';
    g.fillRect(x - h - 2, y - 1, h * 2 + 4, 2);
    g.fillRect(x - 1, y - h - 2, 2, h * 2 + 4);
    g.fillStyle = color;
    g.fillRect(x - h, y - 1, h * 2, 2);
    g.fillRect(x - 1, y - h, 2, h * 2);
    const d = Math.round(3 * p);
    for (let i = 0; i < 4; i++) {
      const sx = i < 2 ? -1 : 1;
      const sy = i % 2 === 0 ? -1 : 1;
      for (let k = 0; k <= d; k++) {
        g.fillRect(x + sx * (k + 2), y + sy * (k + 2), 1, 1);
      }
    }
    g.fillStyle = '#ffffff';
    g.fillRect(x - 3, y - 3, 6, 6);
    g.globalAlpha = 1;
  }

  drawArc(g, a) {
    const t = a.age / a.dur;
    const fade = 1 - t;
    const r = a.r * (0.8 + t * 0.5);
    g.save();
    g.translate(Math.round(a.x), Math.round(GROUND_LINE - a.y));
    g.scale(a.dir, 1);
    g.lineWidth = 3;
    for (let i = 0; i < RAINBOW.length; i++) {
      g.globalAlpha = 0.95 * fade * a.alpha;
      g.strokeStyle = rainbowAt(a.phase + i * 0.8);
      const start = -1.15 + t * 1.5 + i * 0.06;
      g.beginPath();
      g.arc(0, 0, Math.max(2, r - i * 2.2), start, start + 1.6);
      g.stroke();
    }
    // A white leading edge on the outside of the sweep.
    g.globalAlpha = 0.55 * fade * a.alpha;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 1;
    g.beginPath();
    g.arc(0, 0, Math.max(2, r + 3), -1.15 + t * 1.5, -0.1 + t * 1.5);
    g.stroke();
    g.restore();
  }

  drawSlash(g, s) {
    const t = s.age / s.dur;
    g.globalAlpha = 1 - t;
    g.fillStyle = s.color;
    if (s.streak) {
      const w = 24 * s.size;
      g.fillRect(Math.round(s.x), Math.round(GROUND_LINE - s.y), Math.round(w), 1 + Math.round(s.size));
    } else {
      const len = 26 * s.size * (0.5 + t);
      const x = Math.round(s.x);
      const y = Math.round(GROUND_LINE - s.y);
      for (let i = 0; i < len; i++) {
        const yy = y - Math.round(Math.sin((i / len) * Math.PI) * 12 * s.size);
        g.fillRect(x + s.dir * i, yy, 1, 2);
      }
    }
    g.globalAlpha = 1;
  }

  // A frost arc: a short icy crescent with three crystal spikes.
  drawFrostArc(g, a) {
    const t = a.age / a.dur;
    const fade = 1 - t;
    const r = a.r * (0.9 + t * 0.8);
    g.save();
    g.translate(Math.round(a.x), Math.round(GROUND_LINE - a.y));
    g.scale(a.dir, 1);
    g.globalAlpha = fade * 0.9 * a.alpha;
    g.strokeStyle = '#eaffff';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(0, 0, r, -0.9, 0.9);
    g.stroke();
    g.fillStyle = '#cfefff';
    for (let i = -1; i <= 1; i++) {
      const ang = i * 0.55;
      const cx = Math.cos(ang) * r;
      const cy = Math.sin(ang) * r;
      g.beginPath();
      g.moveTo(cx, cy - 5);
      g.lineTo(cx + 3, cy);
      g.lineTo(cx, cy + 5);
      g.lineTo(cx - 3, cy);
      g.closePath();
      g.fill();
    }
    g.restore();
  }

  // A turning ice ribbon: a ring that orbits and stretches.
  drawRibbon(g, r) {
    const t = r.age / r.dur;
    const fade = 1 - t;
    const rad = r.r * (0.7 + t * 0.6);
    g.save();
    g.translate(Math.round(r.x), Math.round(GROUND_LINE - r.y));
    for (let i = 0; i < 3; i++) {
      const start = r.age * 0.4 * r.dir + i * 2.1;
      g.globalAlpha = fade * (0.8 - i * 0.2);
      g.strokeStyle = i === 0 ? '#ffffff' : r.color;
      g.lineWidth = 3 - i * 0.6;
      g.beginPath();
      g.ellipse(0, 0, rad - i * 5, (rad - i * 5) * 0.55 * r.tilt, 0, start, start + 1.3);
      g.stroke();
    }
    g.globalAlpha = fade * 0.5;
    g.strokeStyle = r.color;
    g.lineWidth = 1;
    g.beginPath();
    g.ellipse(0, 0, rad + 4, (rad + 4) * 0.5 * r.tilt, 0, 0, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }

  // The hammer: a haft from the hands to the head, and a faceted block of ice.
  drawHammer(g, h) {
    const t = h.age / h.dur;
    // Wind up behind the shoulder, then slam through the ground.
    const swing = t < 0.35 ? -1.2 * (t / 0.35) : -1.2 + ((t - 0.35) / 0.65) * 2.6;
    const cx = Math.round(h.x - h.dir * 34);
    const cy = GROUND_LINE - h.y - 40;
    const len = 54;
    g.save();
    g.translate(cx, cy);
    g.rotate(swing * h.dir);
    // Haft.
    g.fillStyle = '#7b5738';
    g.fillRect(0, -3, len, 6);
    g.fillStyle = '#a9c8e0';
    g.fillRect(0, -3, len, 2);
    // Head.
    g.translate(len, 0);
    g.fillStyle = h.color;
    g.fillRect(-12, -20, 26, 40);
    g.fillStyle = '#ffffff';
    g.fillRect(-12, -20, 26, 5);
    g.fillRect(-12, -20, 5, 40);
    g.fillStyle = '#9fd8f0';
    g.fillRect(6, -20, 8, 40);
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.fillRect(-6, -14, 4, 28);
    // Facets and a crack, so the head reads as a block of ice, not a slab.
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.beginPath();
    g.moveTo(-12, -2);
    g.lineTo(2, -20);
    g.lineTo(2, -6);
    g.lineTo(-12, 10);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(2, -18);
    g.lineTo(-3, -2);
    g.lineTo(4, 8);
    g.stroke();
    g.restore();
    // A cold light on the head as it lands.
    if (t > 0.55) {
      g.globalAlpha = (1 - t) * 0.6;
      g.fillStyle = '#ffffff';
      g.fillRect(Math.round(h.x) - 26, GROUND_LINE - h.y - 8, 52, 4);
      g.globalAlpha = 1;
    }
  }

  // ------------------------------------------------------------ shot helpers
  // Effects a cinematic shot can call by name. The particle helpers above
  // (ring, hitSpark, speedLines, starBurst, iceShard, iceSplash, afterimage,
  // impactFrame, text) are reused by the gallery and by the shot player.

  // Screen-space letterbox. w and h are the target space, so the same call
  // works on the 480x270 buffer and on the 960x540 overlay.
  letterbox(g, w, h, bar, alpha = 1) {
    const b = Math.round(bar);
    if (b <= 0) return;
    g.save();
    g.globalAlpha = alpha;
    g.fillStyle = '#060708';
    g.fillRect(0, 0, w, b);
    g.fillRect(0, h - b, w, b);
    g.restore();
  }

  // A character cut-in: a slanted band, a silhouette bust in the fighter's
  // colour, the move name and a short line under it.
  cutIn(g, x, y, w, h, o) {
    const color = (o && o.color) || '#ffd25e';
    const name = (o && o.name) || 'LEVEL 3';
    const sub = (o && o.sub) || '';
    const slide = (o && o.slide) || 0;
    // The name text scales, so a smaller band can still use this helper.
    const scale = (o && o.scale) || 3;
    const off = 1 - slide;
    g.save();
    g.beginPath();
    g.moveTo(x, y + h * off);
    g.lineTo(x + w - 34, y + h * off);
    g.lineTo(x + w, y + h);
    g.lineTo(x, y + h);
    g.closePath();
    g.fillStyle = 'rgba(6,8,12,0.9)';
    g.fill();
    g.strokeStyle = color;
    g.lineWidth = 2;
    g.stroke();
    // Two speed stripes inside the band.
    g.globalAlpha = 0.22;
    g.fillStyle = color;
    for (let i = 0; i < 3; i++) {
      g.fillRect(x + 96 + i * 18, y + h * off + 8, 4, h - 16);
    }
    g.globalAlpha = 1;
    // A bust: head, shoulders and a hard highlight.
    const bx = x + 54;
    const by = y + h - 8;
    g.fillStyle = color;
    g.beginPath();
    g.arc(bx, by - h * 0.62, h * 0.2, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(bx - h * 0.3, by);
    g.lineTo(bx - h * 0.16, by - h * 0.36);
    g.lineTo(bx + h * 0.16, by - h * 0.36);
    g.lineTo(bx + h * 0.3, by);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.5)';
    g.fillRect(bx - 3, by - h * 0.8, 6, h * 0.16);
    drawText(g, name, x + 128, y + h * off + 14, {
      scale,
      color: '#f7f9fa',
      shadow: '#000000',
    });
    if (sub) {
      drawText(g, sub, x + 130, y + h * off + h - 22, {
        scale: 1,
        color,
        shadow: '#000000',
      });
    }
    g.restore();
  }

  // Magic circles: two rings and a polygon, turned by rot. y is height above
  // the floor, so a circle can sit on the ground or on a fighter.
  magicCircle(g, x, y, r, o) {
    const colors = (o && o.colors) || RAINBOW;
    const rot = (o && o.rot) || 0;
    const n = (o && o.n) || colors.length;
    const alpha = (o && o.alpha) === undefined ? 0.85 : o.alpha;
    g.save();
    g.translate(Math.round(x), Math.round(GROUND_LINE - y));
    g.rotate(rot);
    g.globalAlpha = alpha;
    g.lineWidth = 2;
    for (let i = 0; i < colors.length; i++) {
      g.strokeStyle = colors[i];
      const rr = r * (0.62 + (i / colors.length) * 0.38);
      g.beginPath();
      g.arc(0, 0, rr, 0, Math.PI * 2);
      g.stroke();
    }
    // Spokes of the polygon, then a dot at each point.
    g.lineWidth = 1;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const b = ((i + 1) / n) * Math.PI * 2;
      g.strokeStyle = colors[i % colors.length];
      g.beginPath();
      g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      g.lineTo(Math.cos(b) * r, Math.sin(b) * r);
      g.stroke();
      g.fillStyle = colors[i % colors.length];
      g.fillRect(Math.cos(a) * r - 2, Math.sin(a) * r - 2, 4, 4);
    }
    g.globalAlpha = alpha * 0.5;
    g.fillStyle = colors[0];
    g.beginPath();
    g.arc(0, 0, r * 0.24, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  // A ring of yin-yang orbs, spun by spin. y is height above the floor.
  orbRing(g, x, y, n, r, spin, alpha = 1) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + spin;
      drawOrb(g, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.72, 6, alpha, spin * 2 + i);
    }
  }

  // One rainbow beam: six bands round a white core, with a hot flare at the
  // muzzle. x is world x, y is screen y, dir is 1 or -1, grow is 0..1.
  beam(g, x, y, dir, len, grow, t) {
    if (grow <= 0) return;
    const H = 118 * grow;
    const bands = BEAM_COLORS;
    const bh = H / bands.length;
    g.save();
    g.translate(Math.round(x), Math.round(y));
    g.scale(dir, 1);
    for (let i = 0; i < bands.length; i++) {
      const c = bands[(i + Math.floor(t * 0.14)) % bands.length];
      g.globalAlpha = 0.92 * grow;
      g.fillStyle = c;
      g.fillRect(0, -H / 2 + bh * i, len, bh + 1);
    }
    g.globalAlpha = 0.9 * grow;
    g.fillStyle = '#ffffff';
    g.fillRect(0, -H / 2, len, 2);
    g.fillRect(0, H / 2 - 2, len, 2);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.25 * grow;
    g.fillStyle = bands[(Math.floor(t * 0.1) + 2) % bands.length];
    g.fillRect(0, -H / 2, len, H);
    g.globalAlpha = 0.95 * grow;
    g.fillStyle = '#ffffff';
    g.fillRect(0, -5 * grow, len, 10 * grow);
    g.globalAlpha = 0.3 * grow;
    g.fillRect(0, -13 * grow, len, 26 * grow);
    g.globalAlpha = 0.95 * grow;
    for (let i = 0; i < 18; i++) {
      const px = (i * 71 + t * 9) % len;
      const py = -H / 2 + ((i * 37) % Math.max(1, Math.round(H)));
      g.fillStyle = i % 2 ? '#ffffff' : RAINBOW[(i + Math.floor(t * 0.2)) % RAINBOW.length];
      const s = i % 3 === 0 ? 3 : 2;
      g.fillRect(px, py, s, s);
    }
    g.globalAlpha = 0.5 * grow;
    for (let i = 0; i < 5; i++) {
      const rx = (t * 14 + i * (len / 5)) % len;
      g.strokeStyle = RAINBOW[(i + Math.floor(t * 0.2)) % RAINBOW.length];
      g.lineWidth = 2;
      g.beginPath();
      g.ellipse(rx, 0, 6 + (i % 2) * 4, H * 0.5, 0, 0, Math.PI * 2);
      g.stroke();
    }
    for (let i = bands.length - 1; i >= 0; i--) {
      g.globalAlpha = (0.32 - i * 0.04) * grow;
      g.fillStyle = bands[i];
      g.beginPath();
      const fr = Math.max(1, (28 - i * 3.4) * grow + Math.sin(t * 0.5 + i) * 2);
      g.arc(0, 0, fr, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 0.95 * grow;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(0, 0, 11 * grow, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  // A held freeze frame: a cold wash, hard white edges and corner brackets.
  // t is the frame count; color is the tint of the frame.
  holdFrame(g, w, h, t, color = '#ffffff') {
    const pulse = 0.75 + 0.25 * Math.sin(t * 0.4);
    g.save();
    g.globalAlpha = 0.16 * pulse;
    g.fillStyle = color;
    g.fillRect(0, 0, w, h);
    g.globalAlpha = 0.5 * pulse;
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, 2);
    g.fillRect(0, h - 2, w, 2);
    g.fillRect(0, 0, 2, h);
    g.fillRect(w - 2, 0, 2, h);
    // Corner brackets.
    g.globalAlpha = 0.9;
    const m = 14;
    const s = 26;
    g.fillRect(m, m, s, 2);
    g.fillRect(m, m, 2, s);
    g.fillRect(w - m - s, m, s, 2);
    g.fillRect(w - m, m, 2, s);
    g.fillRect(m, h - m, s, 2);
    g.fillRect(m, h - m - s, 2, s);
    g.fillRect(w - m - s, h - m, s, 2);
    g.fillRect(w - m, h - m - s, 2, s);
    g.restore();
  }

  // A heavy shockwave ring: a bright core with two slower bands behind it.
  // y is height above the floor.
  shockwave(g, x, y, r, color = '#ffd25e', alpha = 1) {
    if (r <= 1) return;
    g.save();
    g.translate(Math.round(x), Math.round(GROUND_LINE - y));
    for (let i = 0; i < 3; i++) {
      g.globalAlpha = alpha * (0.55 - i * 0.15);
      g.strokeStyle = i === 0 ? '#ffffff' : color;
      g.lineWidth = 3 - i;
      g.beginPath();
      // A small ring must not pass a negative radius to arc().
      g.arc(0, 0, Math.max(1, r - i * 7), 0, Math.PI * 2);
      g.stroke();
    }
    g.globalAlpha = alpha * 0.2;
    g.strokeStyle = color;
    g.lineWidth = 8;
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }

  // A deterministic shatter: shards fly out from the point as t grows, so the
  // same frame always looks the same. y is height above the floor.
  shatter(g, x, y, n, spread, t, color = '#bfefff') {
    g.save();
    g.translate(Math.round(x), Math.round(GROUND_LINE - y));
    // A white core for the first frames, so the break reads at once.
    if (t < 10) {
      g.globalAlpha = 0.85 * (1 - t / 10);
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(0, 0, 12 + t * 3, 0, Math.PI * 2);
      g.fill();
    }
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996;
      const sp = 0.6 + (i % 5) * 0.18;
      const d = 6 + t * sp * 3.2;
      const size = Math.max(2, 9 - t * 0.08) * (1 + (i % 3) * 0.45);
      g.globalAlpha = Math.max(0, 1 - t * 0.014) * (i % 2 ? 0.85 : 1);
      g.fillStyle = i % 4 === 0 ? '#ffffff' : color;
      g.save();
      g.translate(Math.cos(a) * d, Math.sin(a) * d * 0.75 + t * t * 0.012);
      g.rotate(a + t * 0.04);
      g.beginPath();
      g.moveTo(0, -size);
      g.lineTo(size * 0.6, size);
      g.lineTo(-size * 0.5, size * 0.8);
      g.closePath();
      g.fill();
      g.restore();
    }
    g.restore();
  }

  // A chalkboard popup: dark green board, wood frame, chalk lines and text.
  // o = { text, sub, color, alpha }.
  chalkboard(g, x, y, w, h, o) {
    const color = (o && o.color) || '#eaf6e8';
    const alpha = (o && o.alpha) === undefined ? 1 : o.alpha;
    g.save();
    g.globalAlpha = alpha;
    g.fillStyle = '#5a3a20';
    g.fillRect(x - 6, y - 6, w + 12, h + 12);
    g.fillStyle = '#6f4a28';
    g.fillRect(x - 6, y - 6, w + 12, 3);
    g.fillStyle = '#1d3a2c';
    g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(255,255,255,0.04)';
    for (let i = 0; i < 6; i++) g.fillRect(x + 6, y + 10 + i * (h / 6), w - 12, 1);
    if (o && o.text) {
      drawText(g, o.text, x + w / 2, y + h * 0.28, {
        scale: 3,
        color,
        align: 'center',
        shadow: 'rgba(0,0,0,0.35)',
      });
    }
    if (o && o.sub) {
      drawText(g, o.sub, x + w / 2, y + h * 0.62, {
        scale: 2,
        color,
        align: 'center',
      });
    }
    // A chalk circle and arrow, as if someone worked it out on the board.
    g.strokeStyle = color;
    g.globalAlpha = alpha * 0.65;
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(x + w * 0.78, y + h * 0.7, 22, 14, -0.3, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.moveTo(x + w * 0.3, y + h * 0.78);
    g.lineTo(x + w * 0.5, y + h * 0.74);
    g.lineTo(x + w * 0.46, y + h * 0.68);
    g.stroke();
    g.restore();
  }

  drawFlash(g) {
    if (this.flash > 0.01) {
      g.globalAlpha = Math.min(0.85, this.flash);
      g.fillStyle = this.flashColor;
      g.fillRect(0, 0, g.canvas.width, g.canvas.height);
      g.globalAlpha = 1;
    }
  }

  clear() {
    this.particles.length = 0;
    this.sparks.length = 0;
    this.texts.length = 0;
    this.rings.length = 0;
    this.after.length = 0;
    this.arcs.length = 0;
    this.slashes.length = 0;
    this.batSwarm.length = 0;
    this.gateFx.length = 0;
    this.chains.length = 0;
    this.whips.length = 0;
    this.ice.length = 0;
    this.ribbons.length = 0;
    this.hammers.length = 0;
    this.rain.length = 0;
    this.snow.length = 0;
    this.weather = 0;
    this.flash = 0;
  }
}
