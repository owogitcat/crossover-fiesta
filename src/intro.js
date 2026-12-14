// Round intro: each fighter makes her own entrance, then the pair talks.
// A pack names its entrance in character.json (`intro.entrance`), and the
// engine plays the show, so every character can arrive in her own way.

import { VIEW, GROUND_LINE } from './config.js';
import { lerp, clamp } from './util.js';
import { drawTalisman, drawStar, RAINBOW } from './vfx.js';
import { idlePose, drawDoll } from './doll.js';
import { sfx } from './audio.js';

// Frames each entrance takes.
const ENTRANCE_FRAMES = {
  warp: 48, // Reimu: vanish in, ring of talismans
  stars: 44, // broom on a ring of stars
  crash: 58, // Marisa: crash landing on the broom
  peek: 76, // Cirno: a look at the viewer, a run off, a run back
  statue: 68, // Patchouli: walk in and break her own ice statue
  dolls: 62, // Alice: a crowd of dolls that bolts away
  mist: 66, // Remilia: red mist gathers, bats take shape, she steps out
};

// The small dolls Alice scatters: the blue of her familiars.
const DOLL_PALETTE = { body: '#4f8fe8', shade: '#2f5fa8', edge: '#0c1a2e', joint: '#2a4f8a' };

// The entrance a pack asks for. `warp: true` is the older spelling.
function entranceOf(f) {
  const it = (f.char && f.char.intro) || {};
  if (it.entrance && ENTRANCE_FRAMES[it.entrance]) return it.entrance;
  if (it.warp) return 'warp';
  return null;
}

export class Intro {
  constructor(game) {
    this.frame = 0;
    this.index = 0;
    this.timer = 0;
    this.done = false;
    this.spoke = {};
    this.script = [];
    this.st = null;
    // The spot each fighter belongs on at the start of the round.
    this.home = { p1: game.p1.x, p2: game.p2.x };
    const it1 = game.p1.char.intro || {};
    const it2 = game.p2.char.intro || {};
    const p1 = it1.p1 || [];
    const p2 = it2.p2 || [];
    const e1 = entranceOf(game.p1);
    const e2 = entranceOf(game.p2);

    if (e1) this.script.push({ dur: ENTRANCE_FRAMES[e1], kind: 'entrance', side: 'p1', entrance: e1 });
    for (const line of p1) this.script.push({ dur: 52, kind: 'line', side: 'p1', line });
    this.script.push({ dur: 8, kind: 'idle' });
    if (e2) this.script.push({ dur: ENTRANCE_FRAMES[e2], kind: 'entrance', side: 'p2', entrance: e2 });
    for (const line of p2) this.script.push({ dur: 52, kind: 'line', side: 'p2', line });
    this.script.push({ dur: 40, kind: 'round' });
    this.script.push({ dur: 30, kind: 'fight' });

    game.camera.free = true;
    game.camera.x = (game.p1.x + game.p2.x) / 2;
    game.camera.zoom = 1.14;
    game.p1.facing = 1;
    game.p2.facing = -1;
    game.p1.toNeutral();
    game.p2.toNeutral();
    this.enter(game, 0);
  }

  sideF(game, side) {
    return side === 'p2' ? game.p2 : game.p1;
  }

  // World x to the view space the intro draws in.
  ax(game, x) {
    return x + VIEW.w / 2 - game.camera.x;
  }

  enter(game, index) {
    this.index = index;
    this.timer = 0;
    if (index >= this.script.length) {
      this.finish(game);
      return;
    }
    const step = this.script[index];
    if (step.kind === 'entrance') {
      this.beginEntrance(game, step);
    } else if (step.kind === 'line') {
      const f = this.sideF(game, step.side);
      const other = this.sideF(game, step.side === 'p1' ? 'p2' : 'p1');
      // She is where she belongs by now, even if her entrance was skipped.
      f.x = this.home[step.side];
      f.y = 0;
      if (f.char.intro && f.char.intro.warp) {
        // She has already warped in. Talk, do not loop the intro art.
        f.state = 'idle';
        f.stateFrame = 0;
      } else {
        f.state = 'intro';
        f.stateFrame = 0;
        f.introStyle = step.side === 'p1' ? 'introA' : 'introB';
        f.introFrames = step.dur - 6;
      }
      other.toNeutral();
      other.x = this.home[step.side === 'p1' ? 'p2' : 'p1'];
      other.y = 0;
      // Her recorded intro line plays once, on her first box.
      if (!this.spoke[step.side]) {
        this.spoke[step.side] = true;
        sfx.voice('intro', f);
      }
      game.hud.setSubtitle(f.char.name, step.line, step.side === 'p1' ? '#ffd25e' : '#9fe6ef');
    } else if (step.kind === 'round') {
      game.hud.clearSubtitle();
      game.p1.toNeutral();
      game.p2.toNeutral();
      game.p1.x = this.home.p1;
      game.p2.x = this.home.p2;
      game.p1.y = 0;
      game.p2.y = 0;
      game.camera.zoom = 1.14;
      game.setBanner('ROUND 1', '', 60);
    } else if (step.kind === 'fight') {
      game.setBanner('FIGHT!', '', 44, '#e5452e', 4);
    }
  }

  // ------------------------------------------------------------- entrances

  beginEntrance(game, step) {
    const f = this.sideF(game, step.side);
    const other = this.sideF(game, step.side === 'p1' ? 'p2' : 'p1');
    // dir points from her spot toward the middle of the stage.
    const dir = step.side === 'p1' ? 1 : -1;
    const home = this.home[step.side];
    f.state = 'intro';
    f.stateFrame = 0;
    f.introStyle = step.side === 'p1' ? 'introA' : 'introB';
    f.introFrames = step.dur;
    f.facing = dir;
    f.y = 0;
    f.flash = 0;
    other.toNeutral();
    other.x = this.home[step.side === 'p1' ? 'p2' : 'p1'];
    other.facing = -dir;
    game.hud.clearSubtitle();
    this.st = { kind: step.entrance, side: step.side, dir, home, glow: (f.char.theme && f.char.theme.glow) || '#ffd25e' };

    if (step.entrance === 'crash') {
      // Marisa flies in low on the broom and skids to a stop.
      f.x = home - dir * 300;
      f.y = 40;
      game.camera.zoom = 1.5;
      game.camera.x = f.x + dir * 110;
      game.vfx.rainbowTrail(f.x, f.y + 30, 0, 8, 12);
    } else if (step.entrance === 'peek') {
      // Cirno fills the screen first, as if she is looking at the viewer.
      f.x = home;
      game.camera.zoom = 3.4;
      game.camera.x = home;
    } else if (step.entrance === 'statue') {
      // An ice statue of her waits on the spot; she walks on and breaks it.
      f.x = home;
      const before = game.vfx.after.length;
      game.vfx.afterimage(f, { tint: '#bfefff', alpha: 0.92, fade: 0.0004 });
      this.st.statue = game.vfx.after.length > before ? game.vfx.after[game.vfx.after.length - 1] : null;
      f.x = home - dir * 290;
      game.camera.zoom = 1.36;
      game.camera.x = home;
    } else if (step.entrance === 'dolls') {
      // Alice stands in a ring of dolls that notices the foe.
      f.x = home;
      game.camera.zoom = 1.5;
      game.camera.x = home;
      this.st.dolls = [];
      for (let i = 0; i < 6; i++) {
        this.st.dolls.push({
          ang: (i / 6) * Math.PI * 2,
          seed: i * 1.7,
          x: home + Math.cos((i / 6) * Math.PI * 2) * 68,
          y: 22 + Math.sin((i / 6) * Math.PI * 2) * 14,
          vx: 0,
          vy: 0,
          alpha: 1,
          face: 1,
        });
      }
      sfx.dollCall();
    } else if (step.entrance === 'mist') {
      // Remilia gathers out of a red mist on her mark.
      f.x = home;
      f.y = 0;
      game.camera.zoom = 1.5;
      game.camera.x = home;
      this.st.mist = 0;
    } else if (step.entrance === 'stars') {
      game.camera.zoom = 1.5;
      game.camera.shake(2, 8);
      game.vfx.impactFrame(this.st.glow, 0.7);
      game.vfx.ring(f.x, 52, this.st.glow, 64);
      game.vfx.ring(f.x, 52, '#ffffff', 40);
      game.vfx.starBurst(f.x, 56, 26, this.st.glow);
      game.vfx.rainbowTrail(f.x, 44, 2, 10, 22);
    } else if (step.entrance === 'warp') {
      game.camera.zoom = 1.52;
      game.vfx.impactFrame('#c9a6f2', 0.85);
      game.vfx.ring(f.x, 54, '#ffffff', 70);
      game.vfx.burst(f.x, 54, 30, '#c9a6f2');
    }
  }

  tickEntrance(game, step) {
    const st = this.st;
    if (!st) return;
    const f = this.sideF(game, step.side);
    const dir = st.dir;
    const home = st.home;
    const t = this.timer;

    if (st.kind === 'crash') {
      if (t <= 30) {
        // Fast in, slowing down: a skid, not a teleport.
        const k = t / 30;
        const ease = 1 - Math.pow(1 - k, 2);
        f.x = home - dir * 300 * (1 - ease);
        f.y = Math.max(0, 40 * (1 - k) * (1 - k));
        if (t % 2 === 0) game.vfx.rainbowTrail(f.x - dir * 8, f.y + 30, t * 0.4, 2, 8);
        if (t % 3 === 0) game.vfx.dust(f.x, 0, -dir, 2, '#e8eef2');
        game.camera.x = lerp(game.camera.x, f.x + dir * 40, 0.14);
        game.camera.zoom = lerp(game.camera.zoom, 1.34, 0.06);
      } else if (t === 31) {
        // Broom hits the floor and stops dead.
        f.x = home;
        f.y = 0;
        game.vfx.ring(home, 10, st.glow, 58);
        game.vfx.ring(home, 8, '#ffffff', 30);
        game.vfx.burst(home, 8, 18, st.glow);
        game.vfx.dust(home, 0, dir, 10, '#e8eef2');
        game.camera.shake(4.5, 10);
        sfx.launch(f);
      } else if (t <= 46) {
        // She hops off and the broom spins upright beside her.
        const k = (t - 31) / 15;
        f.x = home;
        f.y = Math.sin(k * Math.PI) * 16;
        st.broomAngle = (1 - k) * Math.PI * 2 * dir;
        st.broomX = home - dir * 34;
      } else {
        f.x = home;
        f.y = 0;
        st.broomAngle = 0;
        st.broomX = home - dir * 34;
        game.camera.zoom = lerp(game.camera.zoom, 1.16, 0.06);
      }
      return;
    }

    if (st.kind === 'peek') {
      if (t < 18) {
        // A close look at the viewer.
        game.camera.zoom = lerp(game.camera.zoom, 3.4, 0.2);
        game.camera.x = lerp(game.camera.x, home - dir * 6, 0.2);
        if (t === 6) game.vfx.ring(home, 96, '#bfefff', 30);
      } else if (t < 36) {
        // Off she goes.
        const k = (t - 18) / 18;
        f.x = home - dir * 260 * k;
        if (t % 3 === 0) game.vfx.dust(f.x, 0, -dir, 2, '#e8eef2');
        game.camera.zoom = lerp(game.camera.zoom, 1.2, 0.14);
        game.camera.x = lerp(game.camera.x, (game.p1.x + game.p2.x) / 2, 0.12);
      } else if (t < 50) {
        // Gone. The camera waits on the empty spot.
        f.x = home - dir * 430;
        game.camera.zoom = lerp(game.camera.zoom, 1.18, 0.1);
      } else {
        // Back on screen at a run, to her own spot.
        const k = clamp((t - 50) / 20, 0, 1);
        f.x = home - dir * 430 * (1 - k);
        if (t % 3 === 0) game.vfx.dust(f.x, 0, dir, 2, '#e8eef2');
        if (k >= 1 && !st.landed) {
          st.landed = true;
          f.x = home;
          game.vfx.ring(home, 8, '#bfefff', 40);
          game.camera.shake(2, 6);
        }
      }
      return;
    }

    if (st.kind === 'statue') {
      if (t < 34) {
        // She walks in on her own statue.
        const k = t / 34;
        f.x = home - dir * 290 * (1 - k);
        if (t % 4 === 0) game.vfx.dust(f.x, 0, -dir, 2, '#e8eef2');
        game.camera.x = lerp(game.camera.x, home, 0.12);
      } else if (t === 34) {
        f.x = home;
        // The statue breaks into ice.
        game.vfx.impactFrame('#bfefff', 0.34);
        game.vfx.iceSplash(home, 52, dir, 1.6, '#bfefff');
        game.vfx.burst(home, 52, 24, '#ffffff');
        game.vfx.ring(home, 52, '#bfefff', 78);
        game.camera.shake(5, 12);
        sfx.special('expH', f);
        this.removeStatue(game);
      } else {
        f.x = home;
        f.y = 0;
        game.camera.zoom = lerp(game.camera.zoom, 1.16, 0.06);
      }
      return;
    }

    if (st.kind === 'dolls') {
      const foe = this.sideF(game, step.side === 'p1' ? 'p2' : 'p1');
      const near = clamp((t - 16) / 4, 0, 1);
      for (const d of st.dolls) {
        if (t < 18) {
          // They drift around her, calm.
          d.ang += 0.012;
          d.x = home + Math.cos(d.ang) * 68;
          d.y = 22 + Math.sin(d.ang * 1.3) * 14;
          d.face = Math.cos(d.ang) > 0 ? 1 : -1;
        } else if (d.alpha > 0) {
          // The foe is seen: they bolt away, up and out.
          if (!d.off) {
            d.off = true;
            d.vx = (d.x < home ? -1 : 1) * (1.6 + (d.seed % 1));
            d.vy = 1.4 + (d.seed % 0.8);
            d.face = d.vx > 0 ? 1 : -1;
          }
          d.x += d.vx;
          d.y = Math.max(0, d.y + d.vy);
          d.vy -= 0.04;
          d.alpha -= 0.035;
          if (Math.random() < 0.12) game.vfx.rainbowTrail(d.x, d.y, d.seed, 1, 6);
        }
      }
      if (t === 18) {
        sfx.dollSend();
        game.vfx.burst(home, 40, 14, '#9fd0ff');
        game.camera.shake(2, 8);
      }
      if (t === 40) game.vfx.ring(home, 52, '#9fd0ff', 46);
      game.camera.x = lerp(game.camera.x, home, 0.08);
      game.camera.zoom = lerp(game.camera.zoom, 1.2, 0.05 * near + 0.02);
      return;
    }

    if (st.kind === 'mist') {
      // Red mist rolls in, bats take shape, and she steps out of it.
      const c = st.glow || '#e5384f';
      if (t < 26) {
        if (t % 2 === 0) {
          game.vfx.bats(home + ((t * 37) % 90) - 45, 16 + ((t * 23) % 60), 2, { dir, color: c, spread: 12, life: 30 });
        }
        game.camera.zoom = lerp(game.camera.zoom, 1.62, 0.08);
        if (t === 20) game.vfx.ring(home, 40, '#8d1526', 56);
      } else if (t === 26) {
        game.vfx.impactFrame('#e5384f', 0.5);
        game.vfx.ring(home, 48, c, 76);
        game.vfx.ring(home, 48, '#ffffff', 34);
        game.vfx.bats(home, 48, 16, { dir, color: c, spread: 46, speed: 2.4, life: 38 });
        game.camera.shake(4, 10);
        sfx.special('expH', f);
      } else if (t < 46) {
        if (t % 4 === 0) game.vfx.bats(home + dir * 18, 44, 3, { dir: -dir, color: '#8d1526', spread: 20, life: 26 });
        game.camera.zoom = lerp(game.camera.zoom, 1.3, 0.08);
      } else {
        game.camera.zoom = lerp(game.camera.zoom, 1.16, 0.06);
      }
      game.camera.x = lerp(game.camera.x, home, 0.1);
      return;
    }

    if (st.kind === 'stars') {
      if (t % 2 === 0) game.vfx.rainbowTrail(f.x, 20 + t * 0.9, t * 0.4, 1, 34);
      if (t === 16) game.vfx.ring(f.x, 56, st.glow, 44);
      if (t === 30) game.vfx.starBurst(f.x, 64, 14, st.glow);
      game.camera.x = lerp(game.camera.x, f.x, 0.06);
      return;
    }

    if (st.kind === 'warp') {
      if (t === 12) game.vfx.ring(f.x, 54, '#c9a6f2', 54);
      if (t === 30) {
        game.vfx.impactFrame('#ffffff', 0.4);
        game.vfx.ring(f.x, 54, '#ffffff', 62);
        game.camera.shake(2, 6);
      }
    }
  }

  removeStatue(game) {
    const g = this.st && this.st.statue;
    if (!g) return;
    const i = game.vfx.after.indexOf(g);
    if (i >= 0) game.vfx.after.splice(i, 1);
    this.st.statue = null;
  }

  // Put both fighters back on their spots and drop the entrance props.
  settle(game) {
    if (this.st) this.removeStatue(game);
    game.p1.x = this.home.p1;
    game.p2.x = this.home.p2;
    game.p1.y = 0;
    game.p2.y = 0;
    game.p1.toNeutral();
    game.p2.toNeutral();
  }

  finish(game) {
    this.done = true;
    game.hud.clearSubtitle();
    game.camera.free = false;
    this.settle(game);
    game.mode = 'fight';
  }

  skip(game) {
    game.hud.clearSubtitle();
    game.camera.free = false;
    this.settle(game);
    this.done = true;
    game.mode = 'fight';
    game.setBanner('FIGHT!', '', 40, '#e5452e', 4);
  }

  update(game) {
    this.frame++;
    this.timer++;
    const step = this.script[this.index];
    if (!step) {
      this.finish(game);
      return;
    }

    // Camera slowly pushes in on the pair. An entrance may override this.
    const mid = (game.p1.x + game.p2.x) / 2;
    game.camera.x = lerp(game.camera.x, mid, 0.05);
    game.camera.zoom = lerp(game.camera.zoom, 1.14 + Math.min(0.2, this.frame / 900), 0.02);

    if (step.kind === 'entrance') {
      this.tickEntrance(game, step);
    } else if (step.kind === 'line') {
      const f = this.sideF(game, step.side);
      const shake = this.timer > step.dur - 12 ? 0.6 : 0;
      if (shake) game.camera.shake(shake, 2);
      // Small hold pose near the end of the line.
      if (this.timer === step.dur - 20) game.vfx.burst(f.x, 70, 6, '#ffffff');
      if (this.timer === 1) game.camera.zoom = 1.3;
    }

    if (this.timer >= step.dur) {
      if (step.kind === 'entrance') this.settle(game);
      this.enter(game, this.index + 1);
    }
  }

  // -------------------------------------------------------------- drawing

  draw(g, game) {
    const step = this.script[this.index];
    if (!step || step.kind !== 'entrance' || !this.st) return;
    const st = this.st;
    const f = this.sideF(game, step.side);

    if (st.kind === 'crash' && this.timer >= 31) {
      // The broom stands on the floor beside her.
      const bx = this.ax(game, st.broomX === undefined ? st.home : st.broomX);
      g.save();
      g.translate(bx, GROUND_LINE);
      g.rotate(st.broomAngle || 0);
      g.strokeStyle = '#8a5a2b';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(0, -62);
      g.lineTo(0, -6);
      g.stroke();
      g.fillStyle = '#d9b45a';
      g.beginPath();
      g.moveTo(-9, -8);
      g.lineTo(9, -8);
      g.lineTo(5, 6);
      g.lineTo(-5, 6);
      g.closePath();
      g.fill();
      g.fillStyle = '#b98f3a';
      g.fillRect(-2, -60, 4, 5);
      g.restore();
    }

    if (st.kind === 'dolls' && st.dolls) {
      // Six small dolls around Alice. They leave when they see the foe.
      for (const d of st.dolls) {
        if (d.alpha <= 0.02) continue;
        g.save();
        g.globalAlpha = Math.min(1, d.alpha);
        g.translate(this.ax(game, d.x), GROUND_LINE - d.y);
        g.scale(0.42, 0.42);
        drawDoll(g, idlePose(this.frame * 0.7 + d.seed), {
          originX: 0,
          originY: 0,
          facing: d.face,
          palette: DOLL_PALETTE,
        });
        g.restore();
      }
      g.globalAlpha = 1;
    }

    if (st.kind === 'stars') {
      const ax = this.ax(game, f.x);
      const open = Math.min(1, this.timer / 12);
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2 + this.frame * 0.03;
        const r = 16 + open * 36;
        drawStar(
          g,
          ax + Math.cos(ang) * r,
          f.y + 52 + Math.sin(ang) * r * 0.45,
          6 + (i % 2) * 2,
          this.frame * 0.02 + i,
          RAINBOW[i % RAINBOW.length],
          0.85,
        );
      }
      return;
    }

    if (st.kind === 'warp') {
      // A ring of paper talismans spins up around her while she poses.
      const t = this.timer - 18;
      if (t < 0) return;
      const ax = this.ax(game, f.x);
      const open = Math.min(1, t / 14);
      const fade = t > 52 ? Math.max(0, 1 - (t - 52) / 8) : 1;
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 + this.frame * 0.035;
        const r = 12 + open * (34 + Math.sin(this.frame * 0.12 + i) * 2);
        drawTalisman(g, ax + Math.cos(ang) * r, f.y + 52 + Math.sin(ang) * r * 0.5, 13, Math.sin(ang) * 0.55, fade);
      }
      g.globalAlpha = 0.5 * fade * open;
      g.strokeStyle = '#c9a6f2';
      g.lineWidth = 1;
      g.beginPath();
      g.arc(ax, GROUND_LINE - (f.y + 52), 34 * open, 0, Math.PI * 2);
      g.stroke();
      g.globalAlpha = 1;
    }
  }
}
