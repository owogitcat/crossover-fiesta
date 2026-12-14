// HUD in HD (960x540): portraits, slanted health bars, drive chunks, timer,
// combo counter, banners, subtitles and the debug panels.
// World-space overlays (hitboxes) still use 480x270 coordinates.

import { CHUNK, MAX_METER, HEALTH_MAX, GROUND_LINE, TUNE, hitStopFrames } from './config.js';
import { drawText, wrapText, textWidth } from './font.js';
import { clamp, lerp, px } from './util.js';
import { MOVE_ORDER } from './moves.js';
import { C, SCREEN, panel, vgrad, label, chip, stripe, rgba, rr, charBust } from './theme.js';

const W = SCREEN.w;
const H = SCREEN.h;

function bust(g, cx, cy, s, pal) {
  const p = pal || { body: '#f8fafb', shade: '#d7dfe5', edge: '#3a4046', joint: '#aab3ba', dark: '#7c868e' };
  g.save();
  g.fillStyle = p.body;
  g.beginPath();
  g.moveTo(cx - 40 * s, cy + 52 * s);
  g.quadraticCurveTo(cx - 34 * s, cy + 16 * s, cx - 14 * s, cy + 10 * s);
  g.lineTo(cx + 14 * s, cy + 10 * s);
  g.quadraticCurveTo(cx + 34 * s, cy + 16 * s, cx + 40 * s, cy + 52 * s);
  g.closePath();
  g.fill();
  g.strokeStyle = p.edge;
  g.lineWidth = 2;
  g.stroke();

  g.fillStyle = p.shade;
  g.fillRect(cx - 7 * s, cy - 2 * s, 14 * s, 14 * s);

  g.fillStyle = p.body;
  rr(g, cx - 18 * s, cy - 34 * s, 36 * s, 42 * s, 13 * s);
  g.fill();
  g.strokeStyle = p.edge;
  g.lineWidth = 2;
  g.stroke();

  g.fillStyle = p.dark;
  g.fillRect(cx - 11 * s, cy - 16 * s, 22 * s, 5 * s);
  g.fillStyle = p.joint;
  g.fillRect(cx - 2 * s, cy + 14 * s, 4 * s, 4 * s);
  g.restore();
}

export class HUD {
  constructor() {
    this.t1 = HEALTH_MAX;
    this.t2 = HEALTH_MAX;
    this.sub = null;
    this.comboPop = 0;
  }

  update(game) {
    this.t1 = lerp(this.t1, game.p1 ? game.p1.health : HEALTH_MAX, 0.055);
    this.t2 = lerp(this.t2, game.p2 ? game.p2.health : HEALTH_MAX, 0.055);
    if (game.combo.hits > 1 && game.combo.timer > 0) this.comboPop = Math.min(1, this.comboPop + 0.16);
    else this.comboPop = Math.max(0, this.comboPop - 0.12);
  }

  setSubtitle(speaker, text, color) {
    this.sub = { speaker, text, color: color || '#ffffff' };
  }

  clearSubtitle() {
    this.sub = null;
  }

  // ------------------------------------------------------------------ frame

  draw(g, game) {
    const p1 = game.p1;
    const p2 = game.p2;
    if (!p1 || !p2) return;

    this.scrim(g);
    this.portrait(g, 20, 16, 84, 84, game, false);
    this.portrait(g, W - 104, 16, 84, 84, game, true);

    this.healthBar(g, 120, 26, 328, 22, p1.health, this.t1, false, p1.maxHealth);
    this.healthBar(g, 512, 26, 328, 22, p2.health, this.t2, true, p2.maxHealth);

    // The guard gauge sits right under the health, so a break is easy to read.
    this.guardBar(g, 120, 51, 328, 3, p1.guard, false);
    this.guardBar(g, 512, 51, 328, 3, p2.guard, true);

    label(g, p1.char.name, 120, 56, { scale: 2, color: C.text });
    label(g, p2.char.name, 840, 56, { scale: 2, align: 'right', color: C.text });

    // A pack with a blood gauge puts it right above the health, so the
    // THIRST reads as part of the fighter, not another meter.
    this.bloodBar(g, 120, 14, 328, 4, p1, false);
    this.bloodBar(g, 512, 14, 328, 4, p2, true);

    this.driveBar(g, 120, 74, 268, 10, p1.meter, false);
    this.driveBar(g, 572, 74, 268, 10, p2.meter, true);

    // A spell queue pack gets its next element in the header, right of the name.
    this.elementChip(g, p1, false);
    this.elementChip(g, p2, true);
    // Status pips (chill and friends), one row per side.
    this.statusPips(g, p1, 120, 88, false);
    this.statusPips(g, p2, 840, 88, true);
    // A minion pack shows how many allies are up and how long until the next.
    this.dollPips(g, p1, 338, 88, false);
    this.dollPips(g, p2, 622, 88, true);

    this.timer(g, game);
    this.combo(g, game);
    // The arcade score sits in the bottom corner, out of the fight.
    if (game.matchMode === 'arcade' && game.arcade) {
      label(g, `SCORE ${String(game.arcade.score || 0).padStart(6, '0')}`, W - 22, H - 30, {
        scale: 2,
        align: 'right',
        color: C.accent,
        shadow: '#000000',
      });
    }
    if (game.banner) this.banner(g, game);
    if (this.sub) this.subtitle(g, this.sub);

    if (game.flags.frames && game.mode === 'fight') this.framePanel(g, game);
    if (game.flags.moveList) this.moveList(g, game);
    if (game.settings && game.settings.inputHistory && (game.matchMode === 'training' || game.matchMode === 'tutorial')) {
      this.history(g, game);
    }
    if (game.showTrials && game.matchMode === 'training') this.trials(g);

    if (game.mode === 'fight' && !this.sub && !game.flags.moveList && !game.cinematic) this.hints(g, game);
  }

  scrim(g) {
    // A defined header band, not a smear: solid behind the bars, then a short fade.
    const grd = g.createLinearGradient(0, 0, 0, 100);
    grd.addColorStop(0, 'rgba(4,6,9,0.97)');
    grd.addColorStop(0.78, 'rgba(4,6,9,0.92)');
    grd.addColorStop(1, 'rgba(4,6,9,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, W, 100);
    g.fillStyle = 'rgba(255,255,255,0.07)';
    g.fillRect(0, 88, W, 1);
    g.fillStyle = rgba(C.accent, 0.35);
    g.fillRect(0, 89, W, 1);
    const bot = g.createLinearGradient(0, H - 72, 0, H);
    bot.addColorStop(0, 'rgba(4,6,9,0)');
    bot.addColorStop(1, 'rgba(4,6,9,0.68)');
    g.fillStyle = bot;
    g.fillRect(0, H - 72, W, 72);
  }

  portrait(g, x, y, w, h, game, mirror) {
    const ch = mirror ? game.p2.char : game.p1.char;
    const pal = ch.palette;
    panel(g, x, y, w, h, { fill: '#0d1319', border: C.edge, r: 6 });
    g.save();
    rr(g, x + 2, y + 2, w - 4, h - 4, 5);
    g.clip();
    vgrad(g, x, y, w, h, rgba(C.accent2, 0.2), 'rgba(0,0,0,0)');
    g.globalAlpha = 0.1;
    g.fillStyle = mirror ? C.hot : C.accent2;
    for (let i = -h; i < w; i += 18) {
      g.beginPath();
      g.moveTo(x + i, y + h);
      g.lineTo(x + i + 8, y + h);
      g.lineTo(x + i + 8 + h, y);
      g.lineTo(x + i + h, y);
      g.closePath();
      g.fill();
    }
    g.globalAlpha = 1;
    const side = mirror ? game.p2 : game.p1;
    if (!charBust(g, ch, x + w / 2, y + h * 0.5, w * 1.15, side.palette || 0))
      bust(g, x + w / 2, y + h * 0.56, w / 96, pal);
    g.restore();
    label(g, mirror ? 'P2' : 'P1', x + 7, y + 7, { scale: 1, color: mirror ? C.hot : C.accent2 });
  }

  // The next element in a pack's queue, plus the order that follows it.
  elementChip(g, f, mirror) {
    const list = f.elements;
    if (!list || !list.length) return;
    const idx = f.elementIndex % list.length;
    const el = list[idx];
    const c = el.color || C.accent2;
    const w = 134;
    const x = mirror ? 512 : 448 - w;
    panel(g, x, 56, w, 15, { fill: 'rgba(8,11,16,0.82)', border: C.edge, r: 3 });
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(x + 9, 59.5);
    g.lineTo(x + 13, 63.5);
    g.lineTo(x + 9, 67.5);
    g.lineTo(x + 5, 63.5);
    g.closePath();
    g.fill();
    label(g, 'NEXT', x + 18, 59, { scale: 1, color: 'rgba(255,255,255,0.5)' });
    label(g, el.name, x + 47, 59, { scale: 1, color: c });
    for (let i = 0; i < list.length; i++) {
      g.fillStyle = i === idx ? c : 'rgba(255,255,255,0.18)';
      g.fillRect(x + 84 + i * 8, 62, 5, 3);
    }
  }

  healthBar(g, x, y, w, h, value, trail, mirror, max) {
    const top = max || HEALTH_MAX;
    const v = clamp(value / top, 0, 1);
    const tr = clamp(trail / top, 0, 1);
    px(g, x - 2, y - 2, w + 4, h + 4, '#05080b');
    px(g, x, y, w, h, '#1b0f11');

    const fw = Math.round(w * v);
    const tw = Math.round(w * tr);

    // Damage trail (yellow) sits behind the live bar.
    if (tw > fw) {
      g.fillStyle = rgba(C.accent, 0.9);
      if (mirror) g.fillRect(x + w - tw, y, tw - fw, h);
      else g.fillRect(x + fw, y, tw - fw, h);
    }

    if (fw > 0) {
      const grd = g.createLinearGradient(0, y, 0, y + h);
      grd.addColorStop(0, '#ff8a6a');
      grd.addColorStop(0.42, '#e5452e');
      grd.addColorStop(1, '#9e1d10');
      g.fillStyle = grd;
      if (mirror) g.fillRect(x + w - fw, y, fw, h);
      else g.fillRect(x, y, fw, h);

      g.fillStyle = 'rgba(255,255,255,0.28)';
      if (mirror) g.fillRect(x + w - fw, y, fw, 2);
      else g.fillRect(x, y, fw, 2);
    }

    // Segment ticks.
    g.fillStyle = 'rgba(0,0,0,0.28)';
    for (let i = 1; i < 10; i++) g.fillRect(Math.round(x + (w * i) / 10), y, 1, h);

    // Frame + cut corner on the inner edge.
    g.strokeStyle = C.edge;
    g.lineWidth = 2;
    g.strokeRect(x - 1, y - 1, w + 2, h + 2);

    if (v <= 0.25) {
      g.save();
      g.shadowColor = C.hot;
      g.shadowBlur = 14;
      g.fillStyle = 'rgba(229,69,46,0.35)';
      g.fillRect(x, y, w, 2);
      g.restore();
    }
  }

  guardBar(g, x, y, w, h, value, mirror) {
    const v = clamp((value || 0) / TUNE.guardMax, 0, 1);
    // A dark gap keeps this gauge apart from the health bar above it.
    px(g, x, y - 1, w, 1, '#05080b');
    px(g, x, y, w, h, '#0b1218');
    if (v > 0.002) {
      const fw = Math.max(1, Math.round(w * v));
      // Cyan while the guard holds, white when it is about to break.
      g.fillStyle = v >= 0.85 ? '#ffffff' : C.accent2;
      const bx = mirror ? x + w - fw : x;
      g.fillRect(bx, y, fw, h);
      g.fillStyle = 'rgba(255,255,255,0.3)';
      g.fillRect(bx, y, fw, 1);
    }
    if (v >= 0.999) {
      g.fillStyle = 'rgba(255,255,255,0.9)';
      g.fillRect(x, y, w, 1);
    }
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.fillRect(x, y + h, w, 1);
  }

  // Pips for a pack's first status: filled ones are stacks, empty ones are
  // the stacks still to come. A frozen foe shows all pips lit.
  statusPips(g, f, x, y, mirror) {
    // The book grows when a foe is first hit by a status, so no pack needs to
    // list its rival's statuses.
    const book = f && f.statusBook;
    const def = book && book.defs && book.defs[0];
    if (!def) return;
    const max = def.max || 3;
    let n = book.stacks[def.id] || 0;
    if (f.state === 'frozen') n = max;
    const c = def.color || '#bfefff';
    const size = 5;
    const gap = 4;
    const total = max * (size + gap) - gap;
    const left = mirror ? x - total : x;
    // The name sits outside the pips, never on top of them.
    const lx = mirror ? x - total - 8 : x + total + 8;
    label(g, def.name, lx, y, {
      scale: 1,
      color: n ? c : C.dim2,
      align: mirror ? 'right' : 'left',
    });
    if (f.freezeImmune > 0) {
      label(g, 'IMMUNE', mirror ? lx - 44 : lx + 44, y, {
        scale: 1,
        color: C.dim2,
        align: mirror ? 'right' : 'left',
      });
    }
    for (let i = 0; i < max; i++) {
      const px = left + i * (size + gap);
      if (i < n) {
        g.fillStyle = c;
        g.fillRect(px, y, size, size);
        g.fillStyle = 'rgba(255,255,255,0.7)';
        g.fillRect(px, y, size, 1);
      } else {
        g.strokeStyle = C.edge;
        g.lineWidth = 1;
        g.strokeRect(px + 0.5, y + 0.5, size - 1, size - 1);
      }
    }
  }

  // Familiar pips, for a pack with `familiars`. Filled = alive, hollow = down.
  dollPips(g, f, x, y, mirror) {
    const def = f && f.char && f.char.familiars;
    if (!def) return;
    const base = (TUNE && TUNE.familiar) || {};
    const max = Math.max(1, Math.round(def.max || base.max || 2));
    const list = (f.familiars || []).slice(0, max);
    const color = def.color || '#4f8fe8';
    const trim = def.trim || C.accent;
    const size = 6;
    const gap = 4;
    const total = max * (size + gap) - gap;
    const left = mirror ? x - total : x;
    label(g, 'DOLLS', mirror ? x - total - 8 : x + total + 8, y, {
      scale: 1,
      color: f.dollCooldown > 0 ? C.dim2 : trim,
      align: mirror ? 'right' : 'left',
    });
    for (let i = 0; i < max; i++) {
      const d = list[i];
      const bx = left + i * (size + gap);
      if (d && !d.dead) {
        g.fillStyle = color;
        g.fillRect(bx, y, size, size);
        g.fillStyle = trim;
        g.fillRect(bx, y + size - 2, size, 2);
      } else {
        g.strokeStyle = C.edge;
        g.lineWidth = 1;
        g.strokeRect(bx + 0.5, y + 0.5, size - 1, size - 1);
      }
    }
    // A thin bar under the pips counts the respawn down.
    if (!list.length && f.dollCooldown > 0) {
      const wait = Math.max(1, def.respawn || base.respawn || 300);
      const k = clamp(1 - f.dollCooldown / wait, 0, 1);
      g.fillStyle = rgba(trim, 0.55);
      g.fillRect(left, y + size - 1, Math.round(total * k), 1);
    }
  }

  driveBar(g, x, y, w, h, value, mirror) {
    const gap = 4;
    const cw = (w - gap * 4) / 5;
    for (let i = 0; i < 5; i++) {
      const cx = mirror ? x + w - (i + 1) * cw - i * gap : x + i * (cw + gap);
      const fill = clamp((value - i * CHUNK) / CHUNK, 0, 1);
      px(g, cx, y, cw, h, '#131a21');
      g.strokeStyle = C.edge;
      g.lineWidth = 1;
      g.strokeRect(cx + 0.5, y + 0.5, cw - 1, h - 1);
      if (fill > 0) {
        const fw = Math.round(cw * fill);
        const grd = g.createLinearGradient(0, y, 0, y + h);
        grd.addColorStop(0, fill >= 1 ? '#fff2c4' : '#ffd25e');
        grd.addColorStop(1, fill >= 1 ? '#ffb62e' : '#c48a1b');
        g.fillStyle = grd;
        g.fillRect(mirror ? cx + cw - fw : cx, y, fw, h);
      }
    }
    const level = Math.floor(value / CHUNK);
    label(g, `LV ${level}`, mirror ? x - 10 : x + w + 10, y, {
      scale: 1,
      color: level > 0 ? C.accent : C.dim2,
      align: mirror ? 'right' : 'left',
    });
    label(g, 'DRIVE', mirror ? x - 10 : x + w + 10, y - 12, {
      scale: 1,
      color: C.dim2,
      align: mirror ? 'right' : 'left',
    });
  }

  // Blood gauge. Only packs that declare `blood` draw one.
  bloodBar(g, x, y, w, h, f, mirror) {
    const def = f.char && f.char.blood;
    if (!def || !f.bloodMax) return;
    const p = clamp(f.blood / f.bloodMax, 0, 1);
    px(g, x, y, w, h, '#1a1013');
    const fw = Math.round(w * p);
    const full = p >= 1;
    g.fillStyle = full ? '#ff8290' : def.color || '#c42a3e';
    g.fillRect(mirror ? x + w - fw : x, y, fw, h);
    g.fillStyle = '#3a2026';
    g.fillRect(x, y, w, 1);
  }

  timer(g, game) {
    // Practice has no clock, so the middle shows the mode instead of a count.
    if (game.practice) {
      label(g, 'TRAINING', W / 2, 12, { scale: 1, align: 'center', color: C.dim2 });
      g.save();
      g.strokeStyle = C.text;
      g.lineWidth = 2;
      const cx = W / 2;
      const cy = 33;
      g.beginPath();
      g.moveTo(cx, cy);
      g.bezierCurveTo(cx - 4, cy - 10, cx - 16, cy - 10, cx - 16, cy);
      g.bezierCurveTo(cx - 16, cy + 10, cx - 4, cy + 10, cx, cy);
      g.bezierCurveTo(cx + 4, cy - 10, cx + 16, cy - 10, cx + 16, cy);
      g.bezierCurveTo(cx + 16, cy + 10, cx + 4, cy + 10, cx, cy);
      g.stroke();
      g.restore();
      return;
    }
    const secs = Math.max(0, Math.ceil(game.timer));
    label(g, 'TIME', W / 2, 12, { scale: 1, align: 'center', color: C.dim2 });
    drawText(g, String(secs).padStart(2, '0'), W / 2, 22, {
      scale: 4,
      align: 'center',
      color: secs <= 10 ? C.hot : C.text,
      shadow: '#000000',
    });
    // Arcade shows the rival and the running score in the same spot.
    if (game.matchMode === 'arcade' && game.arcade) {
      const total = game.arcadeTotal ? game.arcadeTotal() : 1;
      label(g, `RIVAL ${Math.min(game.arcadeLevel, total)} / ${total}`, W / 2, 64, {
        scale: 1,
        align: 'center',
        color: C.accent,
      });
      g.fillStyle = rgba(C.edge, 0.9);
      g.fillRect(W / 2 - 30, 60, 60, 1);
      return;
    }
    label(g, 'ROUND 1', W / 2, 64, { scale: 1, align: 'center', color: C.dim2 });
    g.fillStyle = rgba(C.edge, 0.9);
    g.fillRect(W / 2 - 30, 60, 60, 1);
  }

  combo(g, game) {
    const c = game.combo;
    if (c.hits < 2 || c.timer <= 0) return;
    const left = c.side === 'p1';
    const pop = this.comboPop;
    const w = 214;
    const h = 96;
    const x = left ? 34 - Math.round((1 - pop) * 34) : W - 34 - w + Math.round((1 - pop) * 34);
    const y = 158;

    panel(g, x, y, w, h, { fill: rgba(C.ink, 0.84), border: C.edge, r: 6 });
    g.fillStyle = C.accent;
    g.fillRect(left ? x : x + w - 4, y, 4, h);

    const tx = left ? x + 16 : x + w - 16;
    const align = left ? 'left' : 'right';
    const numW = textWidth(String(c.hits), 5);
    drawText(g, String(c.hits), tx, y + 8, {
      scale: 5,
      align,
      color: C.text,
      shadow: '#000000',
    });
    label(g, 'HITS', left ? tx + numW + 8 : tx - numW - 8, y + 26, {
      scale: 2,
      align,
      color: C.accent,
    });
    label(g, `${Math.round(c.damage)} DAMAGE`, tx, y + 62, {
      scale: 1,
      align,
      color: C.dim,
    });
    if (c.lastMove) {
      label(g, c.lastMove, tx, y + 76, { scale: 1, align, color: C.accent2 });
    }
    if (c.hits >= 5) {
      label(g, c.hits >= 10 ? 'INSANE' : 'NICE', tx, y - 15, {
        scale: 1,
        align,
        color: c.hits >= 10 ? C.hot2 : C.accent2,
      });
    }
  }

  banner(g, game) {
    const b = game.banner;
    const t = b.timer / b.dur;
    const a = t > 0.88 ? (1 - t) / 0.12 : t < 0.12 ? t / 0.12 : 1;
    const scale = clamp(Math.round((b.scale || 3) * 1.7), 4, 9);
    // Sit above the fighters' heads, below the HUD band, at any text size.
    const y = 190 - scale * 7;
    const bw = 760;
    const bx = Math.round((W - bw) / 2);
    g.save();
    g.globalAlpha = clamp(a, 0, 1);
    const line = g.createLinearGradient(bx, 0, bx + bw, 0);
    line.addColorStop(0, 'rgba(255,255,255,0)');
    line.addColorStop(0.5, rgba(C.accent, 0.9));
    line.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = line;
    g.fillRect(bx, y - 8, bw, 2);
    g.fillRect(bx, y + scale * 7 + 6, bw, 1);
    drawText(g, b.text, W / 2, y, {
      color: b.color || C.text,
      align: 'center',
      scale,
      shadow: '#000000',
    });
    if (b.sub) {
      label(g, b.sub, W / 2, y - 16, { scale: 1, align: 'center', color: C.dim });
    }
    g.restore();
  }

  subtitle(g, sub) {
    const lines = wrapText(sub.text, 52);
    const w = 760;
    const lh = 18;
    const h = 18 + lines.length * lh + 8;
    const x = Math.round((W - w) / 2);
    const y = H - 80 - h;
    panel(g, x, y, w, h, { fill: 'rgba(6,9,12,0.9)', border: C.edge, r: 6 });
    g.fillStyle = sub.color || C.accent;
    g.fillRect(x, y, 4, h);
    label(g, sub.speaker, x + 18, y + 8, { scale: 2, color: sub.color || C.accent });
    lines.forEach((line, i) => {
      label(g, line, x + 18, y + 28 + i * lh, { scale: 2, color: C.text });
    });
  }

  hints(g, game) {
    const practice = game.practice;
    // The tool keys belong to practice. A real match keeps a clean screen and
    // only names the pause key, for the first few seconds.
    if (!practice && game.frame > (game.matchStart || 0) + 300) return;
    const y = H - 28;
    let x = 20;
    const add = (key, text) => {
      const kw = chip(g, x, y, key, { scale: 2, fill: '#141b22', border: C.edge2 });
      x += kw + 10;
      label(g, text, x, y + 6, { scale: 2, color: C.dim });
      x += text.length * 12 - 2 + 18;
    };
    if (practice) {
      add('H', 'HITBOX');
      add('F', 'FRAMES');
      add('T', 'STAGE');
      // The dummy key only works in the practice modes, so only list it there.
      add('B', 'BLOCK');
      add('M', 'MOVES');
    }
    add('ESC', 'MENU');
    if (practice) label(g, `DUMMY ${game.dummyLabel}`, W - 20, y + 6, { scale: 2, align: 'right', color: C.dim });
  }

  // Most recent press first, with the direction it was made on.
  history(g, game) {
    const list = game.history || [];
    const w = 168;
    const h = 40 + 18 * 4;
    const x = 20;
    const y = H - 72 - h;
    panel(g, x, y, w, h, { fill: rgba(C.ink, 0.9), border: C.edge, r: 6 });
    label(g, 'INPUT', x + 12, y + 10, { scale: 1, color: C.accent2 });
    for (let i = 0; i < 4; i++) {
      const token = list[i];
      if (!token) continue;
      label(g, token, x + 12, y + 26 + i * 18, { scale: 2, color: i === 0 ? C.text : C.dim });
    }
  }

  // Two example routes for the training room.
  trials(g) {
    const rows = ['5L > 5M > 5H > 2H', '2L > 2M > 2H > UP > jL > jM'];
    const w = 300;
    const h = 26 + rows.length * 20;
    const x = W - w - 20;
    const y = H - 72 - h;
    panel(g, x, y, w, h, { fill: rgba(C.ink, 0.9), border: C.edge, r: 6 });
    label(g, 'TRIALS', x + 12, y + 8, { scale: 1, color: C.accent });
    rows.forEach((r, i) => label(g, r, x + 12, y + 24 + i * 20, { scale: 1, color: C.dim }));
  }

  framePanel(g, game) {
    const p1 = game.p1;
    const p2 = game.p2;
    const rows = [];
    rows.push(['MOVE', p1.move ? p1.move.name : p1.lastHitName || 'IDLE']);
    if (p1.move) {
      const m = p1.move;
      const phase =
        p1.moveFrame < m.startup ? 'STARTUP' : p1.moveFrame < m.startup + m.active ? 'ACTIVE' : 'RECOVERY';
      rows.push(['PHASE', phase]);
      rows.push(['FRAME', `${Math.min(p1.moveFrame + 1, m.total)} / ${m.total}`]);
      rows.push(['F DATA', `${m.startup} / ${m.active} / ${m.recovery}`]);
      rows.push(['HITSTOP', `${hitStopFrames(m.hits && m.hits[0])}F`]);
      rows.push(['DMG', String(m.dmg)]);
    }
    rows.push(['ON HIT', p1.lastAdv === null ? '-' : `${p1.lastAdv >= 0 ? '+' : ''}${p1.lastAdv}`]);
    rows.push(['P2 STATE', p2.state.toUpperCase()]);
    rows.push(['P2 STUN', String(Math.max(0, p2.stun))]);

    const w = 236;
    const h = rows.length * 22 + 44;
    const x = W - w - 20;
    const y = 120;
    panel(g, x, y, w, h, { fill: rgba(C.ink, 0.9), border: C.edge, r: 6 });
    label(g, 'FRAME DATA', x + 12, y + 10, { scale: 2, color: C.accent });
    g.fillStyle = C.edge;
    g.fillRect(x + 12, y + 32, w - 24, 1);
    rows.forEach(([k, v], i) => {
      const ry = y + 40 + i * 22;
      label(g, k, x + 12, ry, { scale: 1, color: C.dim2 });
      label(g, v, x + w - 12, ry, { scale: 1, align: 'right', color: C.text });
    });
  }

  moveList(g, game) {
    const moves = game.p1.char.moves;
    const rows = MOVE_ORDER.filter((id) => moves[id]);
    const w = 880;
    // A pack may list many moves: tighten the rows so the panel still fits
    // the screen. Twenty-two is the normal row height.
    const rowH = Math.min(22, Math.floor((H - 96) / rows.length));
    const h = 60 + rows.length * rowH + 6;
    const x = Math.round((W - w) / 2);
    const y = Math.round((H - h) / 2);
    panel(g, x, y, w, h, { fill: 'rgba(8,11,15,0.96)', border: C.edge, r: 8 });
    g.fillStyle = C.accent;
    g.fillRect(x, y, w, 3);
    label(g, 'FRAME DATA', x + 20, y + 14, { scale: 3, color: C.text });
    label(g, 'SU / AC / RC  =  STARTUP / ACTIVE / RECOVERY   ·   60 FPS', x + 210, y + 20, {
      scale: 1,
      color: C.dim2,
    });
    label(g, 'M  CLOSE', x + w - 20, y + 20, { scale: 1, align: 'right', color: C.dim2 });

    const c = {
      id: x + 20,
      name: x + 76,
      cmd: x + 300,
      su: x + 496,
      ac: x + 540,
      rc: x + 584,
      dmg: x + 646,
      guard: x + 668,
      hit: x + 792,
      block: x + 866,
    };
    const hy = y + 42;
    label(g, 'MOVE', c.id, hy, { scale: 1, color: C.dim2 });
    label(g, 'NAME', c.name, hy, { scale: 1, color: C.dim2 });
    label(g, 'CMD', c.cmd, hy, { scale: 1, color: C.dim2 });
    label(g, 'SU', c.su, hy, { scale: 1, color: C.dim2, align: 'right' });
    label(g, 'AC', c.ac, hy, { scale: 1, color: C.dim2, align: 'right' });
    label(g, 'RC', c.rc, hy, { scale: 1, color: C.dim2, align: 'right' });
    label(g, 'DMG', c.dmg, hy, { scale: 1, color: C.dim2, align: 'right' });
    label(g, 'GUARD', c.guard, hy, { scale: 1, color: C.dim2 });
    label(g, 'ON HIT', c.hit, hy, { scale: 1, color: C.dim2, align: 'right' });
    label(g, 'ON BLOCK', c.block, hy, { scale: 1, color: C.dim2, align: 'right' });
    g.fillStyle = C.edge;
    g.fillRect(x + 18, hy + 12, w - 36, 1);

    const shortCmd = (m) =>
      m.cmd
        .replace('DRIVE (IN HITSTUN)', 'D')
        .replace('SUPER', 'P')
        .replace('SPECIAL', 'S')
        .replace(/ \+ /g, '+');

    rows.forEach((id, i) => {
      const m = moves[id];
      const ry = hy + 18 + i * rowH;
      if (i % 2 === 1) {
        g.fillStyle = 'rgba(255,255,255,0.03)';
        g.fillRect(x + 12, ry - 4, w - 24, rowH - 2);
      }
      const advOnHit = m.hitstun - (m.total - m.startup);
      const advOnBlock = m.blockstun - (m.total - m.startup);
      const fmt = (v) => `${v >= 0 ? '+' : ''}${v}`;
      label(g, id.toUpperCase(), c.id, ry, { scale: 1, color: C.text });
      label(g, m.name.slice(0, 16), c.name, ry, { scale: 1, color: C.dim });
      label(g, shortCmd(m), c.cmd, ry, { scale: 1, color: C.dim });
      label(g, String(m.startup), c.su, ry, { scale: 1, align: 'right', color: C.text });
      label(g, String(m.active), c.ac, ry, { scale: 1, align: 'right', color: C.text });
      label(g, String(m.recovery), c.rc, ry, { scale: 1, align: 'right', color: C.text });
      label(g, String(m.dmg), c.dmg, ry, { scale: 1, align: 'right', color: C.text });
      label(g, (m.guard || 'mid').toUpperCase(), c.guard, ry, { scale: 1, color: C.text });
      label(g, fmt(advOnHit), c.hit, ry, { scale: 1, align: 'right', color: advOnHit >= 0 ? C.green : C.hot2 });
      label(g, fmt(advOnBlock), c.block, ry, { scale: 1, align: 'right', color: advOnBlock >= 0 ? C.green : C.hot2 });
    });
  }

  // ------------------------------------------------------------------ world overlay

  hitboxes(g, game) {
    if (!game.p1 || !game.p2) return;
    const GROUND = GROUND_LINE;
    const drawBox = (b, color, text, outlineOnly) => {
      g.globalAlpha = outlineOnly ? 0 : 0.24;
      if (!outlineOnly) px(g, b.x, GROUND - b.y - b.h, b.w, b.h, color);
      g.globalAlpha = 1;
      px(g, b.x, GROUND - b.y - b.h, b.w, 1, color);
      px(g, b.x, GROUND - b.y - 1, b.w, 1, color);
      px(g, b.x, GROUND - b.y - b.h, 1, b.h, color);
      px(g, b.x + b.w - 1, GROUND - b.y - b.h, 1, b.h, color);
      if (text) drawText(g, text, b.x + 2, GROUND - b.y - b.h - 8, { color });
    };
    for (const f of [game.p1, game.p2]) {
      const hb = f.hurtbox();
      drawBox({ x: hb.x, y: hb.y, w: hb.w, h: hb.h }, '#3fa9ff');
      const pb = f.pushbox();
      drawBox({ x: pb.x, y: pb.y, w: pb.w, h: pb.h }, '#8ee36b', null, true);
      if (f.state === 'attack' && f.move) {
        const hit = f.activeHit();
        if (hit) drawBox(f.boxToWorld(hit.box), '#ff4b3a', 'HIT');
      }
    }
    for (const p of game.projectiles) {
      const b = p.box();
      drawBox({ x: b.x, y: b.y - b.h / 2 + b.h / 2, w: b.w, h: b.h }, '#ffd25e');
    }
  }
}
