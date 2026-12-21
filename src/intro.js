// Round intro: each fighter makes her own entrance, then the pair talks.
// A pack names its entrance in character.json (`intro.entrance`), and the
// engine plays the show, so every character can arrive in her own way.

import { VIEW, GROUND_LINE } from './config.js';
import { lerp, clamp } from './util.js';
import { drawTalisman, drawStar, RAINBOW, drawDollArt } from './vfx.js';
import { idlePose, drawDoll } from './doll.js';
import { sfx } from './audio.js';
import { lineParts, registerColor } from './dialogue.js';

// Frames each entrance takes.
const ENTRANCE_FRAMES = {
  warp: 48, // Reimu: vanish in, ring of talismans
  stars: 44, // broom on a ring of stars
  crash: 58, // Marisa: crash landing on the broom
  peek: 76, // Cirno: a look at the viewer, a run off, a run back
  statue: 68, // Patchouli: walk in and break her own ice statue
  dolls: 62, // Alice: a crowd of dolls that bolts away
  mist: 66, // Remilia: red mist gathers, bats take shape, she steps out
  bloom: 72, // Yuuka: a calm stroll in, flowers blooming at her feet
  cut: 64, // Youmu: one swift draw cut, petals and her ghost half
  wake: 76, // Meiling: asleep on duty, wakes with a start, tai chi pose
  bounce: 70, // Suika: bounces in, lands hard, takes a swig
};

// The small dolls Alice scatters: the blue of her familiars.
const DOLL_PALETTE = { body: '#4f8fe8', shade: '#2f5fa8', edge: '#0c1a2e', joint: '#2a4f8a' };
const INTRO_DOLL_OPT = { dir: 1, anim: 'fly', frame: 0, alpha: 1, scale: 0.85, bob: 0, spin: 0, glow: 0, flash: 0 };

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
      // A line may carry a register tag (SWEET / WICKED). The tag colours the
      // subtitle, picks the portrait state and is presentation only.
      const lp = lineParts(step.line);
      game.hud.setSubtitle(
        f.char.name,
        lp.text,
        lp.register && (typeof step.line === 'object' || lp.switch) ? registerColor(lp.register) : step.side === 'p1' ? '#ffd25e' : '#9fe6ef',
        lp.register,
        step.side
      );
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
    } else if (step.entrance === 'bloom') {
      // Yuuka strolls in from the side, calm, and flowers grow where she steps.
      f.x = home - dir * 230;
      game.camera.zoom = 1.36;
      game.camera.x = home - dir * 40;
      this.st.flowers = [];
    } else if (step.entrance === 'cut') {
      // Youmu waits off screen for a breath, then cuts her way in.
      f.x = home - dir * 320;
      game.camera.zoom = 1.46;
      game.camera.x = home;
    } else if (step.entrance === 'wake') {
      // Meiling dozes at her post.
      f.x = home;
      game.camera.zoom = 1.62;
      game.camera.x = home;
    } else if (step.entrance === 'bounce') {
      // Suika bounds in on her own two feet, oni-style.
      f.x = home - dir * 280;
      game.camera.zoom = 1.44;
      game.camera.x = f.x + dir * 30;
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

    if (st.kind === 'bloom') {
      if (t < 34) {
        // A quiet walk in. A flower opens behind each step.
        const k = clamp(t / 34, 0, 1);
        f.x = home - dir * 230 * (1 - k);
        if (t > 0 && t % 7 === 0) {
          const colors = ['#ffd24a', '#ff8fb8', '#ff6a6a', '#fff0a0'];
          st.flowers.push({ x: f.x - dir * 10, seed: st.flowers.length * 1.7, age: 0, color: colors[st.flowers.length % colors.length] });
          game.vfx.burst(f.x - dir * 6, 4, 5, '#ffe9a8');
        }
        for (const fl of st.flowers) if (fl.age < 99) fl.age++;
        game.camera.x = lerp(game.camera.x, f.x + dir * 40, 0.12);
        game.camera.zoom = lerp(game.camera.zoom, 1.32, 0.06);
      } else if (t === 34) {
        // She reaches her mark and the garden answers.
        f.x = home;
        game.vfx.petalRing(home, 34, 14, ['#ffd24a', '#ff8fb8', '#ffe066'], 26);
        game.vfx.petalBurst(home, 58, 8, ['#ffd24a', '#ff8fb8', '#ffe066'], { up: 1.0, spread: 1.4 });
        game.vfx.ring(home, 40, '#ffe066', 44);
        for (const fl of st.flowers) if (fl.age < 99) fl.age++;
      } else {
        f.x = home;
        f.y = 0;
        for (const fl of st.flowers) if (fl.age < 99) fl.age++;
        if (t === 44 || t === 54) {
          game.vfx.petalBurst(home + dir * 14, 64, 3, ['#ffd24a', '#ff8fb8', '#ffe066'], { up: 0.6, spread: 1.0 });
        }
        game.camera.zoom = lerp(game.camera.zoom, 1.16, 0.06);
      }
      game.camera.x = lerp(game.camera.x, home, 0.08);
      return;
    }

    if (st.kind === 'cut') {
      if (t < 14) {
        // Off screen. The camera waits for her.
        f.x = home - dir * 320;
        game.camera.x = lerp(game.camera.x, home, 0.14);
        game.camera.zoom = lerp(game.camera.zoom, 1.46, 0.08);
      } else if (t === 14) {
        // One cut, from nowhere. She is already past it.
        f.x = home;
        game.vfx.impactFrame('#ffd6e7', 0.4);
        game.vfx.slash(home + dir * 10, 52, dir, 1.6, '#ffffff');
        game.vfx.slash(home - dir * 4, 44, -dir, 1.2, '#ffd6e7');
        game.vfx.ring(home, 52, '#ffffff', 40);
        game.vfx.petalRing(home, 48, 16, ['#ffd6e7', '#ffffff', '#ffc2dc'], 34);
        game.camera.shake(3.5, 8);
        sfx.special('expH', f);
      } else {
        // She holds the pose while petals fall and her other half drifts by.
        f.x = home;
        f.y = 0;
        if (t % 6 === 0) {
          game.vfx.ghostWisp(f.x - dir * 16, 36 + Math.sin(t * 0.2) * 10, dir, ['#d8ffe6', '#ffffff']);
          game.vfx.petalBurst(home, 20, 2, ['#ffd6e7', '#ffc2dc'], { up: 0.7, spread: 0.9 });
        }
        if (t === 26) game.vfx.ring(home, 46, '#ffd6e7', 48);
        game.camera.zoom = lerp(game.camera.zoom, 1.22, 0.07);
        game.camera.x = lerp(game.camera.x, home, 0.1);
      }
      return;
    }

    if (st.kind === 'wake') {
      f.x = home;
      if (t < 26) {
        // Dozing at the gate, on duty in name only.
        if (t === 6 || t === 16) game.vfx.text(home + dir * 14, 86, 'Z', 34, '#ffd25e');
        game.camera.zoom = lerp(game.camera.zoom, 1.62, 0.07);
        game.camera.x = lerp(game.camera.x, home, 0.1);
      } else if (t === 26) {
        // Her eyes snap open. The qi rises with her.
        game.vfx.impactFrame('#ffd25e', 0.3);
        game.vfx.ring(home, 40, '#ffd25e', 58);
        game.vfx.burst(home, 62, 14, '#ffe27a');
        game.vfx.text(home + dir * 14, 88, '!', 26, '#ffffff');
        game.vfx.qiRibbonSwirl(home, 44, 0.4, 26, 3, 22);
        game.vfx.inkStamp(home, 0, 'crane', '#1a1420', dir, 44);
        game.camera.shake(3, 8);
        sfx.special('expH', f);
      } else if (t < 44) {
        // A stretch, then a tai chi stance. Soft qi curls around her.
        f.y = Math.sin(((t - 26) / 18) * Math.PI) * 8;
        if (t % 5 === 0) game.vfx.qiRibbonSwirl(home, 42, t * 0.2, 30, 2, 18);
        game.camera.zoom = lerp(game.camera.zoom, 1.34, 0.07);
      } else {
        f.y = 0;
        if (t === 48) {
          game.vfx.ring(home, 44, '#2fd67f', 46);
          game.vfx.burst(home, 52, 10, '#7dffb0');
        }
        game.camera.zoom = lerp(game.camera.zoom, 1.16, 0.06);
      }
      return;
    }

    if (st.kind === 'bounce') {
      if (t < 18) {
        // A big first hop in from the side.
        const k = clamp(t / 18, 0, 1);
        f.x = home - dir * 280 * (1 - k);
        f.y = Math.sin(k * Math.PI) * 46;
        if (t % 3 === 0) game.vfx.dust(f.x, 40 * (1 - k), -dir, 2, '#efe0c6');
        game.camera.x = lerp(game.camera.x, f.x + dir * 30, 0.14);
        game.camera.zoom = lerp(game.camera.zoom, 1.4, 0.07);
      } else if (t === 18) {
        // First landing: heavy, with dust and a shock ring.
        f.x = home - dir * 70;
        f.y = 0;
        game.vfx.stompShock(f.x, dir, 1.1, { dust: '#efe0c6', color: '#ffcf6b' });
        game.camera.shake(3.5, 8);
        sfx.launch(f);
      } else if (t < 34) {
        const k = clamp((t - 18) / 16, 0, 1);
        f.x = home - dir * 70 * (1 - k);
        f.y = Math.sin(k * Math.PI) * 26;
        game.camera.x = lerp(game.camera.x, home, 0.12);
      } else if (t === 34) {
        // Second landing on her mark, harder.
        f.x = home;
        f.y = 0;
        game.vfx.stompShock(home, dir, 1.5, { dust: '#efe0c6', color: '#ffcf6b' });
        game.vfx.ring(home, 44, st.glow, 56);
        game.vfx.burst(home, 52, 12, '#ffd25e');
        game.camera.shake(5, 12);
        game.camera.zoom = 1.32;
        game.camera.x = home;
      } else if (t < 54) {
        // She pulls out the gourd and takes a big swig.
        f.x = home;
        if (t === 40) {
          game.vfx.sakeSplash(home + dir * 16, 74, 0, 14, { power: 1.1 });
          game.vfx.ring(home + dir * 16, 74, '#ffd25e', 34);
        }
        if (t === 47) game.vfx.sakeSplash(home + dir * 12, 70, dir, 6, { power: 0.8 });
        f.y = t > 44 ? Math.abs(Math.sin((t - 44) * 0.35)) * 4 : 0;
        game.camera.zoom = lerp(game.camera.zoom, 1.4, 0.06);
        game.camera.x = lerp(game.camera.x, home, 0.1);
      } else {
        f.x = home;
        f.y = 0;
        if (t === 58) {
          game.vfx.dust(home, 0, dir, 6, '#efe0c6');
          game.vfx.ring(home, 30, st.glow, 40);
        }
        game.camera.zoom = lerp(game.camera.zoom, 1.16, 0.06);
        game.camera.x = lerp(game.camera.x, home, 0.1);
      }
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
      // Six small dolls around Alice. They leave when they see the foe. The
      // pack's doll art draws them; a pack without art falls back to a small
      // blue mannequin.
      const dspr = f.char && f.char.familiarSprites;
      const useArt = !!(dspr && dspr.anims);
      for (const d of st.dolls) {
        if (d.alpha <= 0.02) continue;
        const px = this.ax(game, d.x);
        const py = GROUND_LINE - d.y;
        if (useArt) {
          const o = INTRO_DOLL_OPT;
          o.dir = d.face;
          o.frame = this.frame * 0.2 + d.seed * 3;
          o.alpha = Math.min(1, d.alpha);
          drawDollArt(g, dspr, px, py - 16, o);
          continue;
        }
        g.save();
        g.globalAlpha = Math.min(1, d.alpha);
        g.translate(px, py);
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
          GROUND_LINE - (f.y + 52) + Math.sin(ang) * r * 0.45,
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
        drawTalisman(g, ax + Math.cos(ang) * r, GROUND_LINE - (f.y + 52) + Math.sin(ang) * r * 0.5, 13, Math.sin(ang) * 0.55, fade);
      }
      g.globalAlpha = 0.5 * fade * open;
      g.strokeStyle = '#c9a6f2';
      g.lineWidth = 1;
      g.beginPath();
      g.arc(ax, GROUND_LINE - (f.y + 52), 34 * open, 0, Math.PI * 2);
      g.stroke();
      g.globalAlpha = 1;
    }

    if (st.kind === 'bloom' && st.flowers) {
      // The flowers she leaves behind her steps, swaying in a soft wind.
      for (const fl of st.flowers) {
        const grow = Math.min(1, fl.age / 10);
        const sway = Math.sin(this.frame * 0.12 + fl.seed) * 0.12;
        g.save();
        g.translate(this.ax(game, fl.x), GROUND_LINE - 2);
        g.globalAlpha = Math.max(0, Math.min(1, fl.age / 4));
        g.strokeStyle = '#3f8f4a';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(0, 0);
        g.quadraticCurveTo(sway * 10, -10 * grow, sway * 16, -20 * grow);
        g.stroke();
        const cx = sway * 16;
        const cy = -20 * grow - 2;
        g.fillStyle = fl.color;
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2 + 0.3;
          g.beginPath();
          g.ellipse(cx + Math.cos(a) * 4.5 * grow, cy + Math.sin(a) * 4.5 * grow, 4 * grow, 2.6 * grow, a, 0, Math.PI * 2);
          g.fill();
        }
        g.fillStyle = '#8a5a1c';
        g.beginPath();
        g.arc(cx, cy, 2.4 * grow, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
      g.globalAlpha = 1;
    }

    if (st.kind === 'cut' && this.timer > 20) {
      // A last glint off the drawn blade as she holds the pose.
      const a = Math.max(0, 1 - (this.timer - 20) / 24);
      const ax = this.ax(game, f.x + st.dir * 22);
      g.save();
      g.globalAlpha = 0.75 * a;
      g.strokeStyle = '#ffffff';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(ax - st.dir * 20, GROUND_LINE - 46);
      g.lineTo(ax + st.dir * 30, GROUND_LINE - 74);
      g.stroke();
      g.restore();
    }

    if (st.kind === 'bounce' && this.timer >= 36 && this.timer <= 58) {
      // Her sake gourd comes up for a swig.
      const ax = this.ax(game, f.x);
      const raise = Math.max(0, 1 - Math.abs(this.timer - 44) / 8);
      const gx = ax + st.dir * 20;
      const gy = GROUND_LINE - (f.y + 56) - raise * 8;
      g.save();
      g.translate(gx, gy);
      g.rotate(st.dir * -(0.25 + raise * 0.45));
      g.fillStyle = '#d99a4e';
      g.strokeStyle = '#5a2d12';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(0, 0, 11, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.beginPath();
      g.arc(0, -13, 7, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.fillStyle = '#8a4a1c';
      g.fillRect(-3, -22, 6, 4);
      g.strokeStyle = '#e5384f';
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(-7, -11);
      g.lineTo(7, -11);
      g.stroke();
      g.restore();
    }
  }
}
