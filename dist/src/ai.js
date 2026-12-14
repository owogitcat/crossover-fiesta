// A small CPU opponent and the training dummies. Both speak the same input
// interface as the keyboard, so the fighter code does not know who is pressing.

export const DUMMY_MODES = ['STAND', 'CROUCH', 'JUMP', 'BLOCK', 'CPU'];

export class AIInput {
  // level 1 is the normal CPU. Arcade raises it with each rival.
  constructor(game, me, foe, level = 1) {
    this.game = game;
    this.me = me;
    this.foe = foe;
    this.level = Math.max(1, Math.min(3, level | 0));
    this.frame = 0;
    this.held = {};
    this.buf = {};
    this.cooldown = 24;
    this.blockTimer = 0;
    this.walkDir = 0;
  }

  // ---------------------------------------------------------------- input api

  heldDir(name) {
    return !!this.held[name];
  }

  dir() {
    return this.held;
  }

  axis() {
    return {
      x: (this.held.right ? 1 : 0) - (this.held.left ? 1 : 0),
      y: (this.held.up ? 1 : 0) - (this.held.down ? 1 : 0),
    };
  }

  pressed(name) {
    const at = this.buf[name];
    if (at !== undefined && at >= this.frame) {
      delete this.buf[name];
      return true;
    }
    return false;
  }

  peek(name) {
    const at = this.buf[name];
    return at !== undefined && at >= this.frame;
  }

  clear() {
    this.buf = {};
  }

  press(name) {
    this.buf[name] = this.frame + 3;
  }

  // ---------------------------------------------------------------- thinking

  update() {
    this.frame++;
    this.held = {};
    const me = this.me;
    const foe = this.foe;
    if (!me || !foe) return;
    if (me.state === 'ko' || this.game.mode !== 'fight' || this.game.cinematic) return;

    const foeDist = Math.abs(foe.x - me.x);
    const foeDir = foe.x >= me.x ? 1 : -1;

    // Dolls are targets too. The CPU looks for the nearest live doll of its
    // foe, and a close one becomes the thing to hit: a doll has no guard, so
    // one clean hit spends its life. A far doll is left alone.
    let doll = null;
    let dollDist = 100 + (this.level - 1) * 24;
    for (const d of this.foe.familiars || []) {
      if (d.dead) continue;
      // A fighter always faces its foe, so only a doll on that side is in reach
      // of a swing. A doll behind the CPU is left for the foe's own pushback.
      if ((d.x - me.x) * (foe.x - me.x) <= 0) continue;
      const dd = Math.abs(d.x - me.x);
      // The human stays the first concern when it stands closer than the doll.
      if (dd < dollDist && dd < foeDist + 24) {
        dollDist = dd;
        doll = d;
      }
    }
    const target = doll || foe;
    const dist = Math.abs(target.x - me.x);
    const dir = target.x >= me.x ? 1 : -1;
    const fwd = dir > 0 ? 'right' : 'left';
    const back = foeDir > 0 ? 'left' : 'right';

    if (this.cooldown > 0) this.cooldown--;

    // Block a close attack that is already starting.
    if (this.blockTimer > 0) {
      this.blockTimer--;
      this.held[back] = true;
      return;
    }
    if (foe.state === 'attack' && foe.move && foeDist < 84 && Math.random() < 0.05 + (this.level - 1) * 0.04) {
      this.blockTimer = 16 + Math.floor(Math.random() * 14);
      this.held[back] = true;
      return;
    }

    // Panic burst once in a while when the meter is there.
    if (me.state === 'hitstun' && me.meter >= 100 && Math.random() < 0.02 + (this.level - 1) * 0.01) {
      this.press('D');
      return;
    }

    // Airborne: swing if the target is near.
    if (!me.grounded) {
      if (me.state === 'air' && dist < 62 && Math.random() < 0.25) {
        this.press(Math.random() < 0.5 ? 'L' : 'M');
      }
      return;
    }

    // Walk to the doll and strike it down. A doll that floats high needs a jump
    // first, because a standing poke passes under it.
    if (doll) {
      if (dist > 34) {
        this.held[fwd] = true;
        return;
      }
      if (this.cooldown > 0) return;
      this.cooldown = Math.max(6, 12 - (this.level - 1) * 3) + Math.floor(Math.random() * 8);
      if (doll.y > 62) {
        this.press('up');
        return;
      }
      this.press(Math.random() < 0.5 ? 'M' : 'H');
      return;
    }

    // Close the gap.
    if (dist > 96) {
      this.held[fwd] = true;
      return;
    }

    if (this.cooldown > 0) {
      if (dist > 62) this.held[fwd] = true;
      return;
    }

    // A higher rival waits less between attacks.
    const rest = (this.level - 1) * 6;
    this.cooldown = Math.max(8, 18 - rest) + Math.floor(Math.random() * Math.max(12, 26 - rest));
    const r = Math.random();

    // A familiar pack calls and commands its dolls with SPECIAL: the CPU uses
    // the same button a player does, so no doll logic lives in the AI.
    if (me.char.familiars && r < 0.3) {
      this.press('S');
      return;
    }

    // Sometimes just hold space instead of attacking.
    if (r < 0.18) {
      if (dist > 58) this.held[fwd] = true;
      return;
    }

    // A later rival spends her meter.
    if (this.level >= 2 && me.meter >= 100 && dist < 90 && Math.random() < 0.02 * this.level) {
      this.press('D');
      return;
    }

    if (dist < 54) {
      if (r < 0.28) {
        this.held.down = true;
        this.press('L');
      } else if (r < 0.52) {
        this.press('L');
      } else if (r < 0.72) {
        this.held.down = true;
        this.press('M');
      } else if (r < 0.88) {
        this.held.down = true;
        this.press('H');
      } else {
        this.press('M');
      }
      return;
    }

    if (dist < 82) {
      if (r < 0.4) {
        this.press('M');
      } else if (r < 0.72) {
        this.held[fwd] = true;
        this.press('H');
      } else {
        // Jump in.
        this.held[fwd] = true;
        this.press('up');
      }
      return;
    }

    this.held[fwd] = true;
    if (r < 0.22) this.press('D');
  }
}

// A training dummy: one behaviour, no thinking. It still counts as an input
// source, so the fighter update does not need a special case.
export class DummyInput {
  constructor(game, behaviour = 'stand') {
    this.game = game;
    this.behaviour = behaviour;
    this.frame = 0;
    this.held = {};
    this.buf = {};
  }

  get blocks() {
    return this.behaviour === 'block';
  }

  heldDir(name) {
    return !!this.held[name];
  }

  dir() {
    return this.held;
  }

  axis() {
    return {
      x: (this.held.right ? 1 : 0) - (this.held.left ? 1 : 0),
      y: (this.held.up ? 1 : 0) - (this.held.down ? 1 : 0),
    };
  }

  pressed(name) {
    const at = this.buf[name];
    if (at !== undefined && at >= this.frame) {
      delete this.buf[name];
      return true;
    }
    return false;
  }

  peek(name) {
    const at = this.buf[name];
    return at !== undefined && at >= this.frame;
  }

  clear() {
    this.buf = {};
  }

  update() {
    this.frame++;
    this.held = {};
    const me = this.game ? this.game.p2 : null;
    if (!me || me.state === 'ko' || this.game.mode !== 'fight') return;
    if (this.behaviour === 'crouch') this.held.down = true;
    if (this.behaviour === 'jump' && me.grounded && this.frame % 46 === 0) {
      this.buf.up = this.frame + 3;
    }
  }
}
