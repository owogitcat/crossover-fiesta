// How To Play: short lessons on top of a live training match. Each goal ticks
// off when the player performs it, and the lesson moves on by itself.
// A pack can carry its own lessons in character.json under "tutorial". Those
// run in the fighter's voice and cover her specials and supers.

import { C, SCREEN, panel, label, slantText, rgba, rr, cornerMarks, hFadeLine } from './theme.js';
import { sfx } from './audio.js';

const W = SCREEN.w;
const H = SCREEN.h;

// Goals are read from the live match by Game.trackTutorial. Keys:
//   walk / jump / combo3 / chain / launch / chase / special / block / super
//   use:<move id>   the move started   hit:<move id>   the move connected

const LESSONS = [
  {
    title: 'MOVE',
    prompt: 'HOLD A OR D TO WALK. PRESS W TO JUMP.',
    goals: [
      ['walk', 'WALK FORWARD'],
      ['jump', 'JUMP ONCE'],
    ],
  },
  {
    title: 'LIGHT STRING',
    prompt: 'MASH J. THE STRING ENDS WITH A KNOCK-AWAY.',
    goals: [['combo3', 'LAND A 3 HIT COMBO']],
  },
  {
    title: 'CHAIN UP',
    prompt: 'PRESS J, THEN K, THEN L IN ONE STRING.',
    goals: [['chain', 'LIGHT INTO MEDIUM']],
  },
  {
    title: 'LAUNCHER',
    prompt: 'HOLD S, TAP J, K, L. THEN HOLD W TO FOLLOW.',
    goals: [
      ['launch', 'LAUNCH THE DUMMY'],
      ['chase', 'CHASE WITH A JUMP'],
    ],
  },
  {
    title: 'SPECIALS',
    prompt: 'PRESS U. TRY U WITH FORWARD OR DOWN TOO.',
    goals: [['special', 'USE ONE SPECIAL']],
  },
  {
    title: 'BLOCK',
    prompt: 'HOLD BACK WHILE THE DUMMY SWINGS.',
    goals: [['block', 'BLOCK ONE HIT']],
    dummy: 4,
  },
  {
    title: 'SUPER',
    prompt: 'PRESS I, THEN J. ONE BAR IS ENOUGH.',
    goals: [['super', 'USE A LEVEL 1 SUPER']],
  },
];

// Draw a line of text in rows that fit the card, and return the next free row.
function wrapRows(g, text, x, y, max, opt, lineH = 13) {
  let line = '';
  let py = y;
  for (const word of String(text || '').split(' ')) {
    const next = (line + ' ' + word).trim();
    if (next.length > max && line) {
      label(g, line, x, py, opt);
      py += lineH;
      line = word;
    } else {
      line = next;
    }
  }
  if (line) {
    label(g, line, x, py, opt);
    py += lineH;
  }
  return py;
}

export class Tutorial {
  constructor(game) {
    const pack = game && game.p1 && game.p1.char;
    const own = game && game.tutChar && pack && pack.tutorial;
    const hasOwn = !!(own && own.lessons && own.lessons.length);
    // A pack without its own script keeps the shared beginner lessons.
    this.lessons = hasOwn ? own.lessons : LESSONS;
    this.outro = (own && own.outro) || 'NICE WORK. PRESS K FOR THE MENU.';
    this.own = hasOwn;
    this.who = hasOwn && pack ? pack.name : 'HOW TO PLAY';
    this.index = 0;
    this.frame = 0;
    this.hold = 0;
    this.cleared = false;
    this.finished = false;
    this.goals = [];
    this.resetGoals();
    game.setTutorialDummy(0);
  }

  get lesson() {
    return this.lessons[this.index] || null;
  }

  resetGoals() {
    const src = (this.lesson && this.lesson.goals) || [];
    this.goals = src.map(([key, text]) => ({ key, text, done: false }));
  }

  update(game) {
    this.frame++;
    const tut = game.tut || {};
    const lesson = this.lesson;
    if (!lesson) return;
    game.setTutorialDummy(lesson.dummy || 0);

    for (const g of this.goals) {
      if (!g.done && tut[g.key]) {
        g.done = true;
        sfx.lock();
        if (game.vfx) game.vfx.text(game.p1.x, 128, `${g.text} OK`, 20, '#38d39a');
      }
    }

    if (this.hold > 0) {
      this.hold--;
      if (this.hold === 0) {
        this.index++;
        if (this.index >= this.lessons.length) {
          this.finished = true;
          game.setBanner(this.own ? `${this.who} LESSON CLEAR` : 'HOW TO PLAY CLEAR', '', 300, '#ffd25e', 3);
          return;
        }
        this.resetGoals();
        game.tut = {};
        this.cleared = false;
      }
      return;
    }

    if (this.goals.length && this.goals.every((g) => g.done)) {
      this.cleared = true;
      this.hold = 62;
    }
  }

  draw(g, game) {
    const lesson = this.lesson;
    const x = W - 336;
    const y = 108;
    const w = 306;
    // Tall enough for a two-goal lesson, short enough to keep the fight in view.
    const h = 260;
    panel(g, x, y, w, h, {
      fill: 'rgba(6,9,12,0.92)',
      border: rgba(C.accent, 0.6),
      r: 8,
      glow: 12,
      glowColor: C.accent,
    });
    g.save();
    rr(g, x, y, w, h, 8);
    g.clip();
    const hd = g.createLinearGradient(0, y, 0, y + 90);
    hd.addColorStop(0, rgba(C.accent, 0.2));
    hd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = hd;
    g.fillRect(x, y, w, 90);
    g.restore();
    g.fillStyle = C.accent;
    g.fillRect(x, y, 4, h);
    cornerMarks(g, x + 5, y + 5, w - 10, h - 10, rgba(C.accent, 0.5), 12, 2, 0.75);

    label(g, this.who, x + 20, y + 14, { scale: 1, color: C.accent });
    const step = String(Math.min(this.index + 1, this.lessons.length)).padStart(2, '0');
    const total = String(this.lessons.length).padStart(2, '0');
    label(g, `${step} / ${total}`, x + w - 20, y + 14, { scale: 1, align: 'right', color: C.dim2 });
    // Step pips show progress through the lesson list.
    const count = this.lessons.length;
    if (count > 1) {
      const pw = Math.min(20, Math.floor((w - 120) / count) - 4);
      if (pw > 2) {
        for (let i = 0; i < count; i++) {
          const px = x + 20 + i * (pw + 4);
          g.fillStyle = i < this.index ? C.green : i === this.index ? C.accent : 'rgba(255,255,255,0.14)';
          rr(g, px, y + 24, pw, 3, 1.5);
          g.fill();
        }
      }
    }
    hFadeLine(g, x + 14, y + 30, w - 28, C.accent, 0.35);

    if (this.finished) {
      slantText(g, 'CLEAR', x + 18, y + 32, { scale: 3, color: C.text });
      wrapRows(g, this.outro, x + 20, y + 78, 32, { scale: 1, color: C.dim });
      label(g, 'PRESS K FOR THE MENU.', x + 20, y + h - 20, { scale: 1, color: C.dim2 });
      return;
    }
    if (!lesson) return;

    slantText(g, lesson.title, x + 18, y + 32, { scale: 3, color: C.text });

    // The fighter says it herself.
    let py = wrapRows(g, lesson.say || '', x + 20, y + 72, 32, { scale: 1, color: C.accent2 });

    // The input, big enough to read while playing, wrapped to the panel.
    py += 8;
    label(g, 'INPUT', x + 20, py, { scale: 1, color: C.dim2 });
    py += 14;
    py = wrapRows(g, lesson.prompt || '', x + 20, py, 22, { scale: 2, color: C.text }, 16) + 10;

    // Checklist.
    for (const goal of this.goals) {
      const on = goal.done;
      if (on) {
        g.save();
        g.shadowColor = C.green;
        g.shadowBlur = 6;
        g.fillStyle = C.green;
        rr(g, x + 20, py, 10, 10, 2);
        g.fill();
        g.restore();
        g.strokeStyle = '#06231a';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(x + 22.5, py + 5);
        g.lineTo(x + 24.7, py + 7.4);
        g.lineTo(x + 28, py + 2.8);
        g.stroke();
      } else {
        g.fillStyle = 'rgba(0,0,0,0.25)';
        rr(g, x + 20, py, 10, 10, 2);
        g.fill();
        g.strokeStyle = C.edge2;
        g.lineWidth = 1;
        rr(g, x + 20.5, py + 0.5, 9, 9, 2);
        g.stroke();
      }
      label(g, goal.text, x + 38, py + 1, { scale: 1, color: on ? C.text : C.dim });
      py += 20;
    }

    // Progress bar with a glowing gradient fill.
    const done = this.goals.filter((g) => g.done).length;
    const k = this.goals.length ? done / this.goals.length : 0;
    const bx = x + 20;
    const bw = w - 40;
    const by = y + h - 32;
    g.fillStyle = '#131a21';
    rr(g, bx, by, bw, 6, 3);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.08)';
    g.lineWidth = 1;
    rr(g, bx + 0.5, by + 0.5, bw - 1, 5, 3);
    g.stroke();
    if (k > 0) {
      const col = this.cleared ? C.green : C.accent;
      const fw = Math.max(3, Math.round(bw * k));
      g.save();
      const pg = g.createLinearGradient(bx, by, bx + bw, by);
      pg.addColorStop(0, rgba(col, 0.55));
      pg.addColorStop(1, col);
      g.shadowColor = col;
      g.shadowBlur = 8;
      g.fillStyle = pg;
      rr(g, bx, by, fw, 6, 3);
      g.fill();
      g.restore();
      g.fillStyle = 'rgba(255,255,255,0.4)';
      g.fillRect(bx + 2, by + 1, Math.max(0, fw - 4), 1);
    }
    label(g, `${done} / ${this.goals.length}`, x + w - 20, y + h - 20, { scale: 1, align: 'right', color: C.dim });

    void H;
    void game;
  }
}
