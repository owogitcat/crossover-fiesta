// F1 debug overlay: boxes in the world, live frame state, and the last events.
// Nothing here changes how the fight runs. It only reads state and draws.

import { GROUND_LINE, TUNE } from './config.js';
import { drawText } from './font.js';
import { px } from './util.js';
import { Gallery } from './gallery.js';
import { REPLAYS } from './cinematic/shots.js';

const KIND_COLOR = {
  ATK: '#ffd25e',
  HIT: '#ff6b5a',
  BLOCK: '#9fb3c0',
  CANCEL: '#7fe8a0',
  BUF: '#7fe8ff',
  USE: '#8c959d',
  SYS: '#ffffff',
};

// Modules call trace.log(). The sink is set by the overlay, so the cost while
// the overlay exists is one boolean check and one array push.
export const trace = {
  sink: null,
  log(kind, text) {
    if (this.sink) this.sink(kind, text);
  },
};

const COL = {
  hurt: '#3fa9ff',
  push: '#8ee36b',
  hit: '#ff4b3a',
  idleHit: '#ffd25e',
  proj: '#ffd25e',
  p1: '#f7f9fa',
  p2: '#ffd25e',
  line: '#3a4650',
  panel: 'rgba(6,9,12,0.86)',
  dim: '#8c959d',
  text: '#f7f9fa',
  key: '#8c959d',
};

export class DebugView {
  constructor(game) {
    this.game = game;
    this.visible = false;
    // The small timing readout, toggled with P.
    this.perfVisible = false;
    this.events = [];
    // The backdrop and effect gallery (G). It draws over the debug panels.
    this.gallery = new Gallery();
    // Shot-timeline cinematics that can be replayed from here (V).
    this.replays = REPLAYS;
    this.replayIndex = 0;
    trace.sink = (kind, text) => this.note(kind, text);
  }

  toggle() {
    this.visible = !this.visible;
    // A fresh log on open keeps the frames readable.
    this.events.length = 0;
    trace.log('SYS', this.visible ? 'DEBUG ON (F1)' : 'DEBUG OFF');
  }

  toggleGallery() {
    this.gallery.toggle();
    if (this.gallery.open) this.visible = true;
  }

  // Gallery keys are read before the fighters see them.
  update(game) {
    if (this.gallery.open) this.gallery.update(game);
  }

  // Play the listed shot-timeline cinematic. It costs no meter. Each press
  // plays the one on screen, then moves to the next for the following press.
  replay(game) {
    if (!this.replays.length) return;
    const r = this.replays[this.replayIndex];
    if (!r) return;
    if (game.replayCinematic(r.id)) {
      trace.log('SYS', 'REPLAY ' + r.label);
      this.replayIndex = (this.replayIndex + 1) % this.replays.length;
    }
  }

  note(kind, text) {
    const frame = this.game ? this.game.frame : 0;
    this.events.unshift({ frame, kind, text: String(text) });
    if (this.events.length > 10) this.events.length = 10;
  }

  // ---------------------------------------------------------------- world boxes

  box(g, b, color, fill) {
    const y = GROUND_LINE - b.y - b.h;
    if (fill) {
      g.globalAlpha = fill;
      px(g, b.x, y, b.w, b.h, color);
      g.globalAlpha = 1;
    }
    px(g, b.x, y, b.w, 1, color);
    px(g, b.x, y + b.h - 1, b.w, 1, color);
    px(g, b.x, y, 1, b.h, color);
    px(g, b.x + b.w - 1, y, 1, b.h, color);
  }

  // Called inside the world transform, so 480x270 coordinates apply.
  drawBoxes(g, game) {
    g.save();
    g.globalAlpha = 1;
    for (const f of [game.p1, game.p2]) {
      if (!f) continue;
      const hurt = f.hurtbox();
      this.box(g, hurt, COL.hurt, 0.16);
      this.box(g, f.pushbox(), COL.push, 0);
      if (f.state === 'attack' && f.move && f.move.hits) {
        for (const h of f.move.hits) {
          // Red is live this frame, amber is the same box outside its window.
          const live = f.moveFrame >= h.start && f.moveFrame < h.end && !f.hitIds.has(h.id);
          this.box(g, f.boxToWorld(h.box), live ? COL.hit : COL.idleHit, live ? 0.4 : 0);
        }
      }
      drawText(g, f.side.toUpperCase(), f.x - 6, GROUND_LINE - f.y - hurt.h - 10, {
        scale: 1,
        color: f === game.p1 ? COL.p1 : COL.p2,
      });
    }
    for (const p of game.projectiles) {
      const b = p.box();
      this.box(g, { x: b.x, y: GROUND_LINE - b.y + b.h / 2, w: b.w, h: b.h }, COL.proj, 0.2);
    }
    g.restore();
  }

  // ---------------------------------------------------------------- screen panel

  panel(g, x, y, w, h) {
    g.save();
    g.fillStyle = COL.panel;
    g.fillRect(x, y, w, h);
    g.strokeStyle = COL.line;
    g.lineWidth = 1;
    g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    g.restore();
  }

  // Name of the animation and the sheet cell in use.
  animLabel(f) {
    const spr = f.char && f.char.sprites;
    if (!spr || !f.assetFrame) return '-';
    const res = f.assetFrame();
    if (!res) return '-';
    const name = f.animOverride ? f.animOverride.name : f.animName();
    const list = (spr.anims && (spr.anims[name] || spr.anims.idle)) || [];
    const pos = list.findIndex((fr) => fr.sx === res.frame.sx && fr.sy === res.frame.sy);
    const fw = spr.frameW || 1;
    const fh = spr.frameH || 1;
    const img = spr.sheets && spr.sheets[0];
    // A GIF strip has one row and no sheet cells, so the frame number is enough.
    if (!img) return `${name.toUpperCase()} ${pos + 1}/${list.length}`;
    const cols = Math.max(1, Math.floor(img.width / fw));
    const cell = Math.floor(res.frame.sy / fh) * cols + Math.floor(res.frame.sx / fw);
    return `${name.toUpperCase()} ${pos + 1}/${list.length} C${cell}`;
  }

  status(f) {
    const m = f.move;
    const stunStates = ['hitstun', 'blockstun', 'launched', 'knockdown'];
    const stun = stunStates.includes(f.state) ? f.stun : 0;
    let cancel = '-';
    if (f.state === 'attack' && m && f.connected && f.contactFrame >= 0) {
      const win = m.cancelWin !== undefined ? m.cancelWin : 0;
      const since = f.moveFrame - f.contactFrame;
      const delay = TUNE.cancelDelay || 0;
      const left = win - since;
      cancel = since < delay ? `WAIT ${delay - since}` : left >= 0 ? `+${left}/${win}` : 'CLOSED';
    }
    return {
      state: f.state.toUpperCase() + (f.state === 'attack' && m ? ` ${m.id}` : ''),
      anim: this.animLabel(f),
      frame: m && f.state === 'attack' ? `${Math.min(f.moveFrame + 1, m.total)}/${m.total}` : '-',
      stateFrame: String(f.stateFrame),
      stun: String(stun),
      hitstop: String(f.hitstop),
      cancel,
      adv: f.lastAdv === null || f.lastAdv === undefined ? '-' : `${f.lastAdv >= 0 ? '+' : ''}${f.lastAdv}`,
      juggle: String(f.juggle),
    };
  }

  fighterPanel(g, x, y, w, f) {
    const h = 84;
    this.panel(g, x, y, w, h);
    const s = this.status(f);
    drawText(g, `${f.side.toUpperCase()}  ${s.state}`, x + 10, y + 8, {
      scale: 1,
      color: f === this.game.p1 ? COL.p1 : COL.p2,
    });
    drawText(g, `METER ${Math.round(f.meter)}  HP ${Math.round(f.health)}`, x + w - 10, y + 8, {
      scale: 1,
      align: 'right',
      color: COL.key,
    });
    const rows = [
      ['ANIM', s.anim, 'STATE F', s.stateFrame],
      ['MOVE F', s.frame, 'HITSTOP', s.hitstop],
      ['HITSTUN', s.stun, 'CANCEL', s.cancel],
      ['ON HIT', s.adv, 'JUGGLE', s.juggle],
    ];
    rows.forEach(([k1, v1, k2, v2], i) => {
      const ry = y + 24 + i * 14;
      drawText(g, k1, x + 10, ry, { scale: 1, color: COL.key });
      drawText(g, v1, x + 62, ry, { scale: 1, color: COL.text });
      drawText(g, k2, x + 214, ry, { scale: 1, color: COL.key });
      drawText(g, v2, x + 272, ry, { scale: 1, color: COL.text });
    });
  }

  eventLog(g, x, y, w) {
    const rows = 10;
    const h = 22 + rows * 13;
    this.panel(g, x, y, w, h);
    drawText(g, 'EVENT LOG  (NEWEST FIRST)', x + 10, y + 7, { scale: 1, color: COL.key });
    for (let i = 0; i < rows; i++) {
      const e = this.events[i];
      const ry = y + 22 + i * 13;
      if (!e) continue;
      drawText(g, `F${e.frame}`, x + 10, ry, { scale: 1, color: COL.dim });
      drawText(g, e.kind, x + 58, ry, { scale: 1, color: KIND_COLOR[e.kind] || COL.text });
      drawText(g, e.text, x + 112, ry, { scale: 1, color: COL.text });
    }
  }

  // Called on the HD layer (960x540), after the HUD.
  drawPanel(g, game) {
    if (!this.visible || !game.p1 || !game.p2) return;
    if (this.gallery.open) {
      this.gallery.draw(g, game);
      return;
    }
    this.fighterPanel(g, 16, 104, 400, game.p1);
    this.fighterPanel(g, 544, 104, 400, game.p2);
    this.eventLog(g, 16, 196, 400);
    const r = this.replays[this.replayIndex];
    drawText(g, 'F1 CLOSES   H BOXES   G CINEMATIC GALLERY', 560, 506, {
      scale: 1,
      align: 'right',
      color: COL.dim,
    });
    if (r) {
      drawText(g, 'V REPLAY  ' + r.label, 560, 520, {
        scale: 1,
        align: 'right',
        color: COL.key,
      });
    }
  }

  // Small timing readout (P). Shows how long a frame took, how many sim steps
  // ran in it, and how many steps were dropped because the game fell behind.
  drawPerf(g, game) {
    const p = game.perf || {};
    const x = 16;
    const y = 356;
    const w = 320;
    const h = 126;
    this.panel(g, x, y, w, h);
    drawText(g, 'TIMING  (P)', x + 12, y + 10, { scale: 2, color: COL.key });
    const frameMs = p.frameMs === undefined ? 0 : p.frameMs;
    const avgMs = p.avgMs === undefined ? 0 : p.avgMs;
    drawText(g, `FRAME ${frameMs.toFixed(2)} MS`, x + 12, y + 34, { scale: 2, color: COL.text });
    drawText(g, `AVG ${avgMs.toFixed(2)} MS`, x + 12, y + 54, { scale: 2, color: COL.text });
    drawText(
      g,
      `STEPS ${p.steps === undefined ? 0 : p.steps}   DROPPED ${p.dropped === undefined ? 0 : p.dropped}`,
      x + 12,
      y + 74,
      { scale: 2, color: COL.text }
    );
    drawText(
      g,
      `BLEND ${(p.alpha === undefined ? 1 : p.alpha).toFixed(2)}`,
      x + 12,
      y + 94,
      { scale: 2, color: COL.dim }
    );
  }
}
