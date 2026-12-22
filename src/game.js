// Match flow: title -> intro dialogue -> fight -> KO -> result.

import { VIEW, GROUND_LINE, STAGE_W, HEALTH_MAX, MAX_METER, MAX_DRIVE, WALL, TUNE, PIXEL_SCALE } from './config.js';
import { makeCanvas, clamp, lerp, px } from './util.js';
import { createInputs, installKeyboard, bindPointer, mergedInput, clearEdges } from './input.js';
import { installTouch, touch } from './touch.js';
import { Camera } from './camera.js';
import { VFX } from './vfx.js';
import { installFire } from './fire-vfx.js';
import { Lighting, makeLightsOff } from './lighting.js';
import { HUD } from './ui.js';
import { C, SCREEN, panel, label, rgba, charBust, slantBar, slantText, cornerMarks, hFadeLine, diamond, vignette, sparkle } from './theme.js';
import { drawSeriesLogo, seriesLogoWidth, seriesLogoKind } from './logos.js';
import {
  MainMenu,
  SelectScreen,
  StageSelect,
  VsScreen,
  OptionsScreen,
  ColorScreen,
  PauseMenu,
  MoveListScene,
  TrainingMenu,
  AboutScreen,
  ChangelogScreen,
} from './menus.js';
import { installAudio, preloadPack, setMuted, setMusic, setHitSoundMode, sfx, playMusic, duckMusic } from './audio.js';
import { AIInput, DummyInput, DUMMY_MODES } from './ai.js';
import { Tutorial } from './tutorial.js';
import { createStage } from './stage.js';
import { bootRoster, paletteCountOf } from './character.js';
import { Fighter } from './fighter.js';
import { resolveCombat, Projectile } from './combat.js';
import { seedFamiliars, updateFamiliars, drawFamiliars } from './familiar.js';
import { updateEntities, drawEntities, clearEntities } from './entities.js';
import { updateFields, clearFields, drawFields } from './field.js';
import { updateMirageSystem, drawMiragesWorld, clearMirages } from './mirage.js';
import { updateDecoys, drawDecoysWorld, clearDecoys } from './decoy.js';
import { snapshotRoundAmmo, roundStartAmmo } from './ammo.js';
import { clearMirror, clearStatuses } from './status.js';
import { clearStatesRound, resetStatesPractice } from './charstate.js';
import { updateProfileVfx } from './vfx-profile.js';
import { Intro } from './intro.js';
import { Cinematic } from './cinematic.js';
import { drawText, wrapText, setTextStyle } from './font.js';
import { lineParts, registerColor, winLineFor } from './dialogue.js';
import { DebugView } from './debug.js';
import { LiveSupers } from './live-super.js';
import { Decals } from './decals.js';

const NULL_INPUT = {
  frame: 0,
  heldDir: () => false,
  axis: () => ({ x: 0, y: 0 }),
  dir: () => ({}),
  pressed: () => false,
  peek: () => false,
  clear: () => {},
};

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    // A bigger backing store keeps thin lines and sprites sharp when the page
    // scales the screen up. All game code still uses the 960x540 layout.
    canvas.width = SCREEN.w * PIXEL_SCALE;
    canvas.height = SCREEN.h * PIXEL_SCALE;
    this.ctx = canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    this.world = makeCanvas(VIEW.w * PIXEL_SCALE, VIEW.h * PIXEL_SCALE);

    const pads = createInputs();
    this.p1pad = pads.p1;
    this.p2pad = pads.p2;
    this.input = this.p1pad; // player one, and the shared keys for the menus
    this.input2 = this.p2pad; // player two
    this.ui = mergedInput(this.p1pad, this.p2pad);
    installKeyboard();
    bindPointer(canvas, SCREEN.w, SCREEN.h);
    // A phone gets its own pad; a desktop gets nothing extra.
    installTouch();

    this.camera = new Camera();
    this.vfx = new VFX();
    // Procedural fire layer: pooled feather licks, wings, scorch and burn. It
    // draws nothing for a pack without `vfxProfile.fire`.
    this.vfx.game = this;
    installFire(this.vfx);
    this.hud = new HUD();
    this.dbg = new DebugView(this);

    this.stageIndex = 0;
    this.stage = createStage('forest');
    this.stages = ['forest', 'sky', 'bamboo', 'shrine', 'lake', 'library', 'hub', 'ponyville', 'training'];
    // If the light buffers cannot be created, the game keeps the old renderer.
    try {
      this.lighting = new Lighting(this);
    } catch (err) {
      this.lighting = makeLightsOff();
    }
    this.char = null;
    this.roster = [];
    this.p1 = null;
    this.p2 = null;
    this.projectiles = [];
    this.traps = [];
    this.fields = [];
    clearDecoys(this);
    this.liveSupers = new LiveSupers();
    this.decals = new Decals();
    this.timeUpPending = false;
    this.timeUpWait = 0;
    this.doubleKO = false;
    this.entities = [];
    this.finalBlow = null;
    this.combo = { hits: 0, damage: 0, side: 'p1', timer: 0, chain: 0, flowerHits: 0 };
    this.banner = null;
    this.mode = 'boot';
    this.frame = 0;
    // A short black fade on every screen change, so cuts read as transitions.
    this.screenFade = 1;
    this.seenMode = 'boot';
    this.matchStart = 0;
    // Draw blend between the last two sim steps (0..1), and the timing readout.
    this.alpha = 1;
    this.perf = { frameMs: 0, avgMs: 0, steps: 0, dropped: 0, alpha: 1 };
    // True while a hit-stop holds the fight; the input clock and the world
    // clock both stop for those frames.
    this.frozen = false;
    this.timer = 99;
    this.koFrame = 0;
    this.winner = null;
    this.resultReason = 'KO';
    this.dummyMode = 0;
    this.dummyLabel = 'STAND';
    this.flags = { hitbox: false, frames: false, moveList: false };
    this.cinematic = null;
    this.focus = null;
    this.intro = null;
    this.stats = { maxCombo: 0, damage: 0, hits: 0 };
    this.paused = false;
    this.settings = {
      stage: 'forest',
      dummy: 0,
      p1Color: 0,
      // Both players start on the base palette. Each side can pick any palette
      // with Q / E on the select screen or in Options.
      p2Color: 0,
      p1Char: 'reimu',
      p2Char: 'marisa',
      hitbox: false,
      frames: false,
      moveList: false,
      // Practice modes hold both of these on by default. They do nothing in
      // the other modes.
      infiniteMeter: true,
      infiniteHealth: true,
      inputHistory: false,
      shake: true,
      sound: true,
      music: true,
      // Hit sounds: '' follows the character pack, 'both' layers the regular
      // hit sample with the pack cue, 'pack' keeps only the pack cue and
      // 'regular' keeps only the shared hit sample.
      hitSounds: '',
      // Versus CPU skill (1 normal, 2 hard, 3 expert) and round clock seconds.
      cpuLevel: 1,
      roundTime: 99,
      // Number of fights in one random arcade run (1..20).
      arcadeMatches: 5,
      // Combo counter card on the HUD.
      combo: true,
      // Lighting quality: off, low, high or ultra. Reduce flashing dims and
      // rate limits every full-screen flash.
      lighting: 'high',
      // VFX quality for companion trails and live beams: high, medium or low.
      vfxQuality: 'high',
      reduceFlash: false,
      // A pack with a magazine keeps its rounds between rounds only when on.
      ammoPersist: false,
    };
    this.history = [];
    this.showTrials = true;
    this.tut = {};
    this.tutor = null;
    // Arcade run: a random list of rivals, a score, and a continue on a loss.
    this.arcadeLevel = 1;
    this.arcadeLadder = [];
    this.arcadePreview = null;
    this.arcade = { score: 0, continues: 0, over: false, clear: false, timer: 0, gain: 0 };
    this.dummyInput = null;
    this.screen = null;
    this.pause = null;
    this.ai = null;
    this.matchMode = 'versus';
    this.pending = null;
    this.optionsFrom = 'menu';
    this._resize();
    window.addEventListener('resize', () => this._resize());
  }

  _resize() {
    // Fill the window and keep 16:9. Fractional scale keeps it modern.
    const sw = Math.max(320, window.innerWidth - 8);
    const sh = Math.max(180, window.innerHeight - 8);
    const scale = Math.min(sw / SCREEN.w, sh / SCREEN.h);
    this.canvas.style.width = `${Math.floor(SCREEN.w * scale)}px`;
    this.canvas.style.height = `${Math.floor(SCREEN.h * scale)}px`;
  }

  async boot() {
    this.roster = await bootRoster();
    this.char = this.roster[0] || null;
    this.resetMatch();
    this.mode = 'title';
    const bootEl = document.getElementById('boot');
    if (bootEl) bootEl.classList.add('hide');
  }

  // Training and How To Play are practice modes: no clock, no KO, and the
  // meter and health stay up.
  get practice() {
    return this.matchMode === 'training' || this.matchMode === 'tutorial';
  }

  // The pack for one side. A missing pick falls back to the first pack.
  charById(id) {
    return this.roster.find((c) => c && c.id === id) || this.roster[0] || this.char;
  }

  resetMatch() {
    // Round-to-round magazine carry, when the match setting asks for it.
    const ammoCarry = snapshotRoundAmmo(this);
    const c1 = this.charById(this.settings.p1Char);
    const c2 = this.charById(this.settings.p2Char) || c1;
    this.p1 = new Fighter({
      char: c1,
      game: this,
      side: 'p1',
      x: STAGE_W / 2 - 86,
      facing: 1,
      isPlayer: true,
    });
    seedFamiliars(this.p1);
    this.p2 = new Fighter({
      char: c2,
      game: this,
      side: 'p2',
      x: STAGE_W / 2 + 86,
      facing: -1,
    });
    seedFamiliars(this.p2);
    roundStartAmmo(this.p1, ammoCarry);
    roundStartAmmo(this.p2, ammoCarry);
    // Each side plays its own fight sounds when its pack names them.
    preloadPack(c1);
    preloadPack(c2);
    this.applyColors();
    this.projectiles = [];
    this.traps = [];
    clearDecoys(this);
    this.liveSupers = new LiveSupers();
    this.decals = new Decals();
    this.timeUpPending = false;
    this.timeUpWait = 0;
    this.doubleKO = false;
    // Plants are cleared at the end of every round.
    clearEntities(this);
    clearFields(this);
    this.finalBlow = null;
    this.combo = { hits: 0, damage: 0, side: 'p1', timer: 0, chain: 0, flowerHits: 0 };
    this.frozen = false;
    this.timer = Math.max(1, Number(this.settings.roundTime) || 99);
    this.koFrame = 0;
    this.winner = null;
    this.banner = null;
    this.cinematic = null;
    this.focus = null;
    this.intro = null;
    this.stats = { maxCombo: 0, damage: 0, hits: 0 };
    if (this.arcade) this.arcade.scored = false;
    this.vfx.clear();
    // Round start: wall-run burn lines and scorch from the last round go out.
    if (this.vfx.fireSys) this.vfx.fireSys.resetRound();
    this.hud.t1 = this.p1.maxHealth;
    this.hud.t2 = this.p2.maxHealth;
    this.hud.clearSubtitle();
    this.camera.reset(STAGE_W / 2);
    this.p1.meter = 0;
    this.p2.meter = 0;
    for (const f of [this.p1, this.p2]) {
      f.drive = MAX_DRIVE;
      f.burnout = 0;
      f.driveRegenWait = 0;
      f.driveFlash = 0;
      f.driveGainFlash = 0;
      f.driveMsgCd = 0;
    }
    // Practice health bookkeeping. wait counts down to the refill.
    this.practiceHp = { p1: this.p1.maxHealth, p2: this.p2.maxHealth };
    this.practiceWait = { p1: 0, p2: 0 };
    // Rival one is a normal CPU. Each arcade rival plays a little harder.
    this.ai = new AIInput(
      this,
      this.p2,
      this.p1,
      this.matchMode === 'arcade' ? this.arcadeLevel : this.settings.cpuLevel || 1
    );
  }

  beginMatch() {
    this.resetMatch();
    this.p1.meter = 100;
    this.p2.meter = 100;
    this.mode = 'intro';
    this.intro = new Intro(this);
  }

  // ------------------------------------------------------------------ screens

  showMenu() {
    this.screen = new MainMenu(this);
    this.mode = 'menu';
    this.pause = null;
    this.cinematic = null;
    this.focus = null;
    this.banner = null;
    this.hud.clearSubtitle();
    this.ui.clear();
  }

  // Character select -> stage select -> VS screen -> round.
  showSelect(mode = 'versus') {
    this.pending = { mode };
    this.screen = new SelectScreen(this, mode);
    this.mode = 'select';
    this.pause = null;
    this.ui.clear();
  }

  showStage() {
    this.screen = new StageSelect(this);
    this.mode = 'stage';
    this.ui.clear();
  }

  showVs() {
    this.screen = new VsScreen(this);
    this.mode = 'vs';
    this.ui.clear();
  }

  startVsMatch() {
    this.screen = null;
    const mode = (this.pending && this.pending.mode) || 'versus';
    this.startMatch({
      mode,
      level: mode === 'arcade' ? this.arcadeLevel : undefined,
    });
  }

  // ------------------------------------------------------------------ arcade

  // Arcade is fully random: every run rolls its own rivals, stage order and
  // rival colours. The player sets the number of matches in Options (1..20).
  arcadePickCount() {
    const raw = Number(this.settings && this.settings.arcadeMatches);
    const n = Number.isFinite(raw) ? Math.round(raw) : 5;
    return Math.max(1, Math.min(20, n));
  }

  // Roll a rival that is not the player and not the rival just fought.
  arcadeRollRival(p1Id, avoidId = null) {
    const others = (this.roster || []).filter((c) => c && c.id && c.id !== p1Id);
    const fresh = others.filter((c) => c.id !== avoidId);
    const src = fresh.length ? fresh : others;
    if (!src.length) return p1Id || null;
    const hit = src[Math.floor(Math.random() * src.length)];
    return (hit && hit.id) || p1Id || null;
  }

  // Roll any real stage except the one just played. Training is left out.
  arcadeRollStage(avoidStage = null) {
    const all = (this.stages || []).filter((s) => s && s !== 'training');
    const fresh = all.filter((s) => s !== avoidStage);
    const src = fresh.length ? fresh : all;
    if (!src.length) return 'forest';
    return src[Math.floor(Math.random() * src.length)];
  }

  arcadeRollColor(id) {
    const n = Math.max(1, paletteCountOf(this.charById(id)) || 1);
    return Math.floor(Math.random() * n);
  }

  // Rival one is rolled on the select screen, so its preview is the real
  // first fight of the run.
  arcadeFirstRival(p1Id) {
    const id = this.arcadeRollRival(p1Id);
    this.arcadePreview = { p1: p1Id || null, id };
    return id;
  }

  arcadeTotal() {
    return Math.max(1, this.arcadeLadder.length);
  }

  // Build the random list for one run: { id, stage, color } per match.
  arcadeLadderFor(p1Id) {
    const count = this.arcadePickCount();
    const preview = this.arcadePreview && this.arcadePreview.p1 === p1Id ? this.arcadePreview.id : null;
    const out = [];
    let lastId = null;
    let lastStage = null;
    for (let i = 0; i < count; i++) {
      const id = i === 0 && preview && preview !== p1Id ? preview : this.arcadeRollRival(p1Id, lastId);
      const stage = this.arcadeRollStage(lastStage);
      out.push({ id, stage, color: this.arcadeRollColor(id) });
      lastId = id;
      lastStage = stage;
    }
    return out;
  }

  // A new run: build the random list, clear the score, put rival one up.
  startArcade() {
    this.arcadeLadder = this.arcadeLadderFor(this.settings.p1Char);
    this.arcadePreview = null;
    this.arcade = { score: 0, continues: 0, over: false, clear: false, timer: 0, gain: 0 };
    this.arcadeLevel = 1;
    this.arcadeSetup();
    this.showVs();
  }

  // Put the current rival on the card with the rolled stage and colour.
  arcadeSetup() {
    const step = this.arcadeLadder[this.arcadeLevel - 1];
    const p1Id = this.settings.p1Char;
    const id = (step && step.id) || (step ? this.arcadeRollRival(p1Id) : this.settings.p2Char) || p1Id;
    if (id) this.settings.p2Char = id;
    const stage = (step && step.stage) || this.arcadeRollStage();
    if (this.stages.includes(stage)) this.settings.stage = stage;
    const n = Math.max(1, paletteCountOf(this.charById(this.settings.p2Char)) || 1);
    const color = step && Number.isFinite(step.color) ? step.color : this.arcadeRollColor(this.settings.p2Char);
    this.settings.p2Color = ((color % n) + n) % n;
    this.applySettings();
  }

  nextArcadeRival() {
    this.arcadeLevel = Math.min(this.arcadeTotal(), this.arcadeLevel + 1);
    this.arcadeSetup();
    this.showVs();
  }

  // A continue replays the same rival. The score so far stays.
  continueArcade() {
    this.arcade.continues += 1;
    this.arcade.over = false;
    this.arcade.timer = 0;
    this.arcadeSetup();
    this.showVs();
  }

  // Points for one won fight: damage, hits, the best combo, time left, and a
  // bonus for a clean KO.
  addArcadeScore() {
    // One fight pays once, even if a KO and a time up both land.
    if (this.arcade.scored) return;
    this.arcade.scored = true;
    const s = this.stats;
    let gain =
      s.damage + s.hits * 5 + s.maxCombo * 50 + 2000 + Math.round(Math.max(0, this.timer) * 100);
    if (this.p1.health >= this.p1.maxHealth) gain += 5000;
    gain = Math.round(gain);
    this.arcade.gain = gain;
    this.arcade.score += gain;
  }

  showOptions(from = 'menu') {
    this.optionsFrom = from;
    this.screen = new OptionsScreen(this, from);
    this.mode = 'options';
    this.ui.clear();
  }

  // The custom palette editor opens from the P1 / P2 COLOR rows in Options.
  showColorEditor(side = 'p1', from = 'menu') {
    this.optionsFrom = from;
    this.screen = new ColorScreen(this, side, from);
    this.mode = 'options';
    this.ui.clear();
  }

  showAbout() {
    this.screen = new AboutScreen(this);
    this.mode = 'about';
    this.pause = null;
    this.ui.clear();
  }

  showChangelog() {
    this.screen = new ChangelogScreen(this);
    this.mode = 'changelog';
    this.pause = null;
    this.ui.clear();
  }

  showMoveList() {
    this.pause = null;
    this.screen = new MoveListScene(this);
    this.mode = 'moveList';
    this.ui.clear();
  }

  closeMoveList() {
    this.screen = null;
    this.pause = new PauseMenu(this);
    this.mode = 'pause';
    this.ui.clear();
  }

  showTrainingMenu() {
    this.pause = new TrainingMenu(this);
    this.mode = 'pause';
    this.ui.clear();
  }

  // How To Play runs on a live training match, so the goals can be performed.
  showTutorial() {
    this.tutChar = null;
    this.pending = { mode: 'tutorial' };
    this.startMatch({ mode: 'tutorial' });
  }

  // A pack can teach its own moves. The lessons live in character.json.
  startCharTutorial(id) {
    if (id) this.settings.p1Char = id;
    const other = this.roster.find((c) => c && c.id !== this.settings.p1Char);
    this.settings.p2Char = (other && other.id) || this.settings.p1Char;
    this.tutChar = this.settings.p1Char;
    this.startMatch({ mode: 'tutorial' });
  }

  // The tutorial swaps the dummy for a CPU during the block lesson.
  setTutorialDummy(which) {
    if (this.dummyMode === which) return;
    this.dummyMode = which;
    this.dummyLabel = DUMMY_MODES[which] || 'CPU';
    this.dummyInput = new DummyInput(this, ['stand', 'crouch', 'jump', 'block', 'cpu'][which] || 'stand');
  }

  openPause() {
    this.pause = new PauseMenu(this);
    this.mode = 'pause';
    this.ui.clear();
  }

  closePause() {
    this.pause = null;
    this.screen = null;
    this.mode = 'fight';
    // Options changed from the pause menu must apply before the fight resumes.
    this.applySettings();
    this.ui.clear();
  }

  toTitle() {
    this.screen = null;
    this.pause = null;
    this.mode = 'title';
  }

  // Each fighter wears a palette from its own pack.
  applyColors() {
    const set = (f, want) => {
      if (!f) return;
      const n = paletteCountOf(f.char);
      f.palette = (((want | 0) % n) + n) % n;
    };
    set(this.p1, this.settings.p1Color);
    set(this.p2, this.settings.p2Color);
  }

  applySettings() {
    const s = this.settings;
    this.applyColors();
    this.stageIndex = Math.max(0, this.stages.indexOf(s.stage));
    this.stage = createStage(this.stages[this.stageIndex]);
    this.syncMusic();
    const d = ((s.dummy | 0) % DUMMY_MODES.length + DUMMY_MODES.length) % DUMMY_MODES.length;
    this.dummyMode = d;
    this.dummyLabel = DUMMY_MODES[d];
    this.dummyInput = new DummyInput(this, ['stand', 'crouch', 'jump', 'block', 'cpu'][d]);
    this.flags.hitbox = !!s.hitbox;
    this.flags.frames = !!s.frames;
    this.flags.moveList = !!s.moveList;
    setMuted(s.sound === false);
    setMusic(s.music !== false);
    setHitSoundMode(s.hitSounds || '');
    if (this.lighting) {
      this.lighting.setQuality(s.lighting || 'high');
      this.lighting.reduceFlash = !!s.reduceFlash;
    }
    this.vfx.reduceFlash = !!s.reduceFlash;
    this.vfx.setQuality(s.lighting || 'high');
    this.camera.shakeDisabled = s.shake === false;
    if (s.shake === false) {
      this.camera.shakeAmp = 0;
      this.camera.shakeTimer = 0;
    }
  }

  startMatch(opts = {}) {
    const mode = opts.mode || 'versus';
    this.matchMode = mode;
    this.matchStart = this.frame;
    // Only a character tutorial keeps a teacher. Any other match drops it.
    if (mode !== 'tutorial') this.tutChar = null;
    // A pack that is no longer in the roster must not leave a stale pick.
    if (!this.charById(this.settings.p1Char)) this.settings.p1Char = this.roster[0] && this.roster[0].id;
    if (!this.charById(this.settings.p2Char)) {
      const other = this.roster.find((c) => c && c.id !== this.settings.p1Char) || this.roster[0];
      this.settings.p2Char = other && other.id;
    }
    this.applySettings();
    this.screen = null;
    this.pause = null;
    this.tutor = null;
    this.tut = {};
    this.history = [];
    // Versus and Arcade always have a live CPU. Two player mode uses input2.
    if (mode === 'versus' || mode === 'arcade') {
      this.dummyMode = 4;
      this.dummyLabel = DUMMY_MODES[4];
    }
    if (mode === 'twop') {
      this.dummyMode = -1;
      this.dummyLabel = 'P2';
    }
    // A run keeps its rival number. A fresh run sets rival one before this.
    if (mode === 'arcade') this.arcadeLevel = opts.level || this.arcadeLevel || 1;
    this.beginMatch();
    if (mode === 'training' || mode === 'tutorial') {
      if (this.intro) this.intro.skip(this);
      this.intro = null;
      this.camera.reset((this.p1.x + this.p2.x) / 2);
      this.p1.meter = TUNE.trainingMeter;
      this.p2.meter = TUNE.trainingMeter;
      this.p1.drive = MAX_DRIVE;
      this.p2.drive = MAX_DRIVE;
      this.p1.burnout = 0;
      this.p2.burnout = 0;
      this.hud.t1 = this.p1.health;
      this.hud.t2 = this.p2.health;
      const teacher = mode === 'tutorial' && this.tutChar ? this.charById(this.tutChar) : null;
      const title = mode !== 'tutorial' ? 'TRAINING' : teacher ? `${teacher.name} LESSON` : 'HOW TO PLAY';
      this.setBanner(title, 'ESC FOR MENU', 48, '#f7f9fa', 2);
    }
    if (mode === 'tutorial') this.tutor = new Tutorial(this);
  }

  // Remember the state before one sim step. The renderer blends the last two
  // steps, so a 120 Hz or 144 Hz display still shows even motion.
  beginStep() {
    if (this.p1) this.p1.snapshotPos();
    if (this.p2) this.p2.snapshotPos();
    for (const p of this.projectiles) p.snapshotPos();
    for (const f of [this.p1, this.p2]) {
      if (!f || !f.familiars) continue;
      for (const d of f.familiars) d.snapshot();
    }
    this.camera.snapshot();
  }

  // Music follows the screen: a theme for the title, the menus and the fighter
  // select, and one track for each stage. The stage select, the versus screen,
  // the fight and the result card all play the stage theme. A pause and a
  // round intro lower it.
  syncMusic() {
    const m = this.mode;
    if (m === 'boot') return;
    if (m === 'title') playMusic('title');
    else if (m === 'menu' || m === 'options' || m === 'about' || m === 'changelog')
      playMusic('menu');
    else if (m === 'select') playMusic('select');
    else if (this.stage && this.stage.name) playMusic(this.stage.name);
    duckMusic(m === 'pause' || m === 'intro' || m === 'moveList');
  }

  // ------------------------------------------------------------------ loop

  update() {
    this.p1pad.update(this.frozen);
    this.p2pad.update(this.frozen);
    clearEdges();
    this.frame++;
    touch.sync(this.mode);

    // One fade per mode change. The KO keeps its own flash, so it is skipped.
    if (this.mode !== this.seenMode) {
      this.seenMode = this.mode;
      if (this.mode !== 'ko') this.screenFade = 1;
      this.syncMusic();
    }
    if (this.screenFade > 0) this.screenFade = Math.max(0, this.screenFade - 0.08);

    if (this.mode === 'title') {
      // A tap starts too, so a phone needs no key to leave the title.
      const tapped = !!(this.ui.pointer && this.ui.pointer.clicked);
      if (this.ui.pointer) {
        this.ui.pointer.clicked = false;
        this.ui.pointer.moved = false;
        this.ui.pointer.wheel = 0;
      }
      if (this.ui.pressed('start') || this.ui.pressed('L') || tapped) this.showMenu();
      return;
    }

    if (
      this.mode === 'menu' ||
      this.mode === 'select' ||
      this.mode === 'stage' ||
      this.mode === 'vs' ||
      this.mode === 'options' ||
      this.mode === 'moveList' ||
      this.mode === 'about' ||
      this.mode === 'changelog'
    ) {
      if (this.screen) this.screen.update(this, this.ui);
      // One pointer event is consumed once. A resting cursor must not pull
      // the menu back to its old row on the next keyboard press.
      if (this.ui.pointer) {
        this.ui.pointer.moved = false;
        this.ui.pointer.clicked = false;
        this.ui.pointer.wheel = 0;
      }
      return;
    }

    if (this.mode === 'pause') {
      if (this.pause) this.pause.update(this, this.ui);
      if (this.ui.pointer) {
        this.ui.pointer.moved = false;
        this.ui.pointer.clicked = false;
        this.ui.pointer.wheel = 0;
      }
      return;
    }

    if (this.mode !== 'boot') this.hotkeys();

    // Any attack button, start or escape skips the round intro.
    if (
      this.mode === 'intro' &&
      this.intro &&
      (this.ui.pressed('start') || this.ui.pressed('escape') || this.ui.pressed('L') || this.ui.pressed('M') || this.ui.pressed('H') || this.ui.pressed('S'))
    ) {
      this.intro.skip(this);
    }

    if (this.mode === 'fight' && !this.cinematic && this.ui.pressed('escape')) {
      this.openPause();
      return;
    }

    if (this.cinematic) {
      this.cinematic.update();
      this.vfx.update();
      this.hud.update(this);
      this.updateBanner();
      return;
    }

    switch (this.mode) {
      case 'intro':
        this.updateIntro();
        break;
      case 'fight':
        this.updateFight();
        break;
      case 'ko':
        this.updateKO();
        break;
      case 'result':
        this.updateResult();
        break;
      default:
        break;
    }
  }

  hotkeys() {
    if (this.input.pressed('debug')) this.dbg.toggle();
    if (this.input.pressed('gallery')) this.dbg.toggleGallery();
    if (this.input.pressed('spiritLab')) this.dbg.toggleLab(this);
    if (this.dbg.lab && this.dbg.lab.open && this.input.pressed('step')) this.dbg.lab.stepOnce();
    if (this.dbg.visible && this.input.pressed('replay')) this.dbg.replay(this);
    if (this.dbg.visible) this.dbg.update(this);
    if (this.input.pressed('perf')) this.dbg.perfVisible = !this.dbg.perfVisible;
    if (this.input.pressed('lightView')) this.dbg.lightView = !this.dbg.lightView;
    if (this.input.pressed('hitbox')) this.flags.hitbox = !this.flags.hitbox;
    if (this.input.pressed('frames')) this.flags.frames = !this.flags.frames;
    if (this.input.pressed('moves')) this.flags.moveList = !this.flags.moveList;
    // The dummy key only belongs to the practice modes. In a real match it
    // would switch the CPU off by accident.
    if (this.input.pressed('block') && (this.matchMode === 'training' || this.matchMode === 'tutorial')) {
      this.dummyMode = (this.dummyMode + 1) % DUMMY_MODES.length;
      this.dummyLabel = DUMMY_MODES[this.dummyMode];
      this.dummyInput = new DummyInput(this, ['stand', 'crouch', 'jump', 'block', 'cpu'][this.dummyMode]);
      this.vfx.text(this.p2.x, 130, `DUMMY ${this.dummyLabel}`, 40, '#5f6a72');
    }
    if (this.input.pressed('stage')) {
      this.stageIndex = (this.stageIndex + 1) % this.stages.length;
      this.stage = createStage(this.stages[this.stageIndex]);
      this.vfx.text((this.p1.x + this.p2.x) / 2, 120, this.stage.label, 40, '#5f6a72');
      this.syncMusic();
    }
    // Arcade has no free retry: a loss goes through the continue countdown.
    if (this.input.pressed('reset') && this.mode !== 'title' && this.matchMode !== 'arcade') {
      // R restarts the current rival in Arcade, not the whole run.
      this.startMatch({
        mode: this.matchMode,
        level: this.matchMode === 'arcade' ? this.arcadeLevel : undefined,
      });
    }

    this.settings.hitbox = this.flags.hitbox;
    this.settings.frames = this.flags.frames;
    this.settings.moveList = this.flags.moveList;
    if (this.matchMode === 'training') this.settings.dummy = this.dummyMode;
    this.settings.stage = this.stages[this.stageIndex];
  }

  updateIntro() {
    this.p1.update(this.p2, NULL_INPUT, this);
    this.p2.update(this.p1, NULL_INPUT, this);
    this.vfx.update();
    this.hud.update(this);
    this.camera.update(this);
    this.updateBanner();
    if (this.intro) this.intro.update(this);
    if (this.intro && this.intro.done) {
      this.intro = null;
    }
  }

  updateFight() {
    // The finished How To Play panel promises K, so read it before the fighter
    // takes the press as a medium attack.
    if (this.tutor && this.tutor.finished && this.ui.pressed('M')) {
      this.showMenu();
      return;
    }
    // The live-super lab in STEP mode holds the fight until Z asks for a frame.
    if (this.dbg && this.dbg.lab && this.dbg.lab.holds()) return;
    if (this.focus) this.updateFocus();
    // A live super's opening flash freezes both fighters, the clock and the
    // timer for its beat. Only the live-super system ticks.
    if (this.liveSupers.anyFlash()) {
      this.frozen = true;
      this.p1.hitstop = 0;
      this.p2.hitstop = 0;
      this.liveSupers.update(this, false);
      this.decals.update();
      this.vfx.update();
      this.hud.update(this);
      this.updateBanner();
      return;
    }
    // The round clock waits up to 120 frames for an orb in the air to resolve.
    if (this.timeUpPending) {
      this.timeUpWait++;
      if (!this.liveSupers.pendingRound() || this.timeUpWait >= 240) {
        this.finishTimeUp();
        return;
      }
    }
    // Hit-stop is read before the fighters tick, so the round clock holds still
    // for exactly the frozen frames.
    const frozen = this.p1.hitstop > 0 || this.p2.hitstop > 0;
    this.frozen = frozen;
    // Practice modes have no clock: TRAINING and HOW TO PLAY never time out.
    const timed =
      this.matchMode === 'versus' || this.matchMode === 'twop' || this.matchMode === 'arcade';
    if (timed && !frozen && !this.timeUpPending) {
      this.timer -= 1 / 60;
      if (this.timer <= 0) {
        this.timeUp();
        if (this.mode !== 'fight' || this.timeUpPending) return;
      }
    }

    // Training and How To Play can hold the meter full.
    if (this.settings.infiniteMeter && this.practice) {
      this.p1.meter = MAX_METER;
      this.p2.meter = MAX_METER;
      this.p1.drive = MAX_DRIVE;
      this.p2.drive = MAX_DRIVE;
      this.p1.burnout = 0;
      this.p2.burnout = 0;
    }

    this.p1.autoBlock = false;
    this.p1.blockHeld = this.input.heldDir(this.p1.facing > 0 ? 'left' : 'right');
    this.p1.crouchHeld = this.input.heldDir('down');
    this.p1.update(this.p2, this.input, this);

    this.p2.autoBlock = this.dummyMode === 3;
    this.p2.blockHeld = false;
    if (this.matchMode === 'twop') {
      // Player two on the arrows and number pad.
      this.p2.blockHeld = this.p2pad.heldDir(this.p2.facing > 0 ? 'left' : 'right');
      this.p2.crouchHeld = this.p2pad.heldDir('down');
      this.p2.update(this.p1, this.p2pad, this);
    } else if (this.dummyMode === 4 && this.ai) {
      this.ai.update();
      this.p2.update(this.p1, this.ai, this);
    } else {
      if (!this.dummyInput) this.dummyInput = new DummyInput(this, 'stand');
      this.dummyInput.update();
      this.p2.update(this.p1, this.dummyInput, this);
    }

    this.separate();
    // Dolls move and strike before the hit check, so their hit-stop lands on
    // the same frame as a normal attack.
    updateFamiliars(this, frozen);
    updateMirageSystem(this, frozen);
    updateDecoys(this, frozen);
    updateProfileVfx(this, frozen);
    updateEntities(this, frozen);
    updateFields(this, frozen);
    resolveCombat(this, frozen);
    this.liveSupers.update(this, frozen);
    if (!frozen) this.decals.update();
    this.practiceUpkeep();
    // Hit-stop freezes the world with the fighters: sparks, shake and camera
    // all hold still for the same frames.
    if (!frozen) {
      this.vfx.update();
      if (this.vfx.fireUpdate) this.vfx.fireUpdate(this);
      this.camera.update(this);
    }
    this.hud.update(this);
    this.updateCombo();
    this.updateBanner();

    if (this.settings.inputHistory && (this.matchMode === 'training' || this.matchMode === 'tutorial')) {
      this.recordInput();
    }
    if (this.tutor) {
      this.trackTutorial();
      this.tutor.update(this);
    }
  }

  // Practice health: a hurt fighter keeps the damage on screen for a moment,
  // then the health comes back. No side can ever be knocked out.
  practiceUpkeep() {
    if (!this.practice || !this.settings.infiniteHealth) return;
    for (const side of ['p1', 'p2']) {
      const f = this[side];
      if (!f) continue;
      // A fresh drop of health restarts the wait.
      if (f.health < this.practiceHp[side]) this.practiceWait[side] = TUNE.trainingRefill;
      this.practiceHp[side] = f.health;
      if (f.health >= f.maxHealth) {
        this.practiceWait[side] = 0;
        continue;
      }
      if (this.practiceWait[side] > 0) this.practiceWait[side]--;
      if (this.practiceWait[side] <= 0) {
        f.health = f.maxHealth;
        this.practiceHp[side] = f.maxHealth;
        // A refilled fighter gets the round-start state back: statuses end
        // and a once-per-round character state can be tried again.
        if (f.statusBook && clearStatuses) clearStatuses(f);
        if (f.stateDefs && f.stateDefs.length) resetStatesPractice(f);
      }
    }
  }

  // Input history for the training HUD: direction + the buttons of this frame.
  recordInput() {
    const pad = this.p1pad;
    if (!pad || !pad.fresh || !pad.fresh.size) return;
    const dir = pad.axis();
    const vert = dir.y > 0 ? '8' : dir.y < 0 ? '2' : '5';
    for (const name of pad.fresh) {
      if (['L', 'M', 'H', 'S', 'P', 'D'].includes(name)) {
        this.history.unshift(vert + name);
      } else if (['up', 'down', 'left', 'right'].includes(name)) {
        this.history.unshift({ left: '4', right: '6', up: '8', down: '2' }[name]);
      }
    }
    if (this.history.length > 8) this.history.length = 8;
  }

  // Goals for How To Play, read straight from the live match.
  trackTutorial() {
    const t = this.tut || (this.tut = {});
    const p1 = this.p1;
    if (p1.state === 'walk') t.walk = true;
    if (!p1.grounded && p1.vy > 0) t.jump = true;
    if (p1.gliding) t.glide = true;
    if (p1.state === 'dash') t.dash = true;
    if (this.combo.hits >= 3) t.combo3 = true;
    if (p1.chainUsed) t.chain = true;
    if (p1.chaseUsed) t.chase = true;
    if (p1.move) {
      const id = p1.move.id;
      if (id === '2H' && p1.connected) t.launch = true;
      if (id.endsWith('S') && p1.moveFrame > 1) t.special = true;
      if (id.startsWith('SP')) t.super = true;
      // One goal per move: started, and connected. A character lesson names
      // the move it wants, so the checklist reads like the fighter's own list.
      if (p1.moveFrame > 1) t[`use:${id}`] = true;
      if (p1.connected) t[`hit:${id}`] = true;
    }
  }

  updateKO() {
    this.koFrame++;
    // ENTER or ESC skips the flash, so the result card is not a long wait.
    if (this.ui.pressed('start') || this.ui.pressed('escape')) this.koFrame = 151;
    this.p1.update(this.p2, NULL_INPUT, this);
    this.p2.update(this.p1, NULL_INPUT, this);
    // A live-super orb already in the air still lands during the KO beat; it
    // can take the winner down with it for a double KO.
    this.liveSupers.update(this, false);
    this.decals.update();
    this.vfx.update();
    if (this.vfx.fireUpdate) this.vfx.fireUpdate(this);
    this.hud.update(this);
    this.camera.update(this);
    this.updateBanner();
    if (this.koFrame === 50 && this.winner) {
      this.winner.state = 'win';
      this.winner.stateFrame = 0;
    }
    if (this.koFrame === 44 && this.winner) {
      this.vfx.burst(this.winner.x, 70, 16, '#ffffff');
    }
    if (this.koFrame > 150) {
      this.mode = 'result';
      this.banner = null;
    }
  }

  updateResult() {
    this.p1.update(this.p2, NULL_INPUT, this);
    this.p2.update(this.p1, NULL_INPUT, this);
    this.vfx.update();
    this.hud.update(this);
    this.camera.update(this);
    const arcade = this.matchMode === 'arcade';

    // Arcade bookkeeping. A win on the last rival clears the run. A loss
    // starts a continue countdown, and the run ends when it reaches zero.
    if (arcade && !this.arcade.over) {
      if (this.winner === this.p1) {
        if (this.arcadeLevel >= this.arcadeTotal()) {
          this.arcade.clear = true;
          this.arcade.over = true;
        }
      } else if (this.arcade.timer <= 0) {
        this.arcade.timer = (TUNE.arcadeContinue || 9) * 60;
      } else {
        this.arcade.timer--;
        if (this.arcade.timer <= 0) this.arcade.over = true;
      }
    }

    if (this.ui.pressed('start') || this.ui.pressed('L')) {
      if (arcade) {
        if (this.arcade.over) this.showMenu();
        else if (this.winner === this.p1) this.nextArcadeRival();
        else this.continueArcade();
      } else if (this.matchMode === 'tutorial') {
        this.showMenu();
      } else {
        this.startMatch({ mode: this.matchMode });
      }
    }
    if (this.ui.pressed('escape') || this.ui.pressed('M')) this.showMenu();
  }

  separate() {
    if (!this.p1.grounded || !this.p2.grounded) return;
    // A pass-through step ignores the body push, so she can cross the foe.
    // `passThrough` is true, or a frame window { from, to }.
    const thru = (f) => {
      const pt = f.state === 'attack' && f.move && f.move.passThrough;
      if (!pt) return false;
      if (pt === true) return true;
      return f.moveFrame >= (pt.from || 0) && f.moveFrame <= (pt.to === undefined ? 99999 : pt.to);
    };
    if (thru(this.p1) || thru(this.p2)) return;
    const d = this.p2.x - this.p1.x;
    const min = 42;
    if (Math.abs(d) < min) {
      const dir = d >= 0 ? 1 : -1;
      const need = min - Math.abs(d);
      // A fighter clinging to the wall is pinned: the other one moves instead,
      // so the foe can never be trapped inside her pushbox at the corner.
      const c1 = this.p1.state === 'cling';
      const c2 = this.p2.state === 'cling';
      if (c1 && c2) return;
      if (c1) {
        this.p2.x += dir * need;
        this.p2.clampX();
        return;
      }
      if (c2) {
        this.p1.x -= dir * need;
        this.p1.clampX();
        return;
      }
      const push = (need / 2) * dir;
      this.p1.x -= push;
      this.p2.x += push;
      this.p1.clampX();
      this.p2.clampX();
    }
  }

  updateCombo() {
    if (this.combo.timer > 0) {
      this.combo.timer--;
      if (this.combo.timer === 0) {
        this.combo.hits = 0;
        this.combo.damage = 0;
        this.combo.chain = 0;
        this.combo.flowerHits = 0;
      }
    }
  }

  registerHit(attacker, defender, dmg, flower = false) {
    // A combo continues only while the victim was still in stun. The timer is
    // for the card on screen; it no longer decides scaling.
    const chained = !!(defender && defender.comboChained);
    if (this.combo.side !== attacker.side || this.combo.timer <= 0 || !chained) {
      this.combo.side = attacker.side;
      this.combo.hits = 0;
      this.combo.damage = 0;
      this.combo.chain = 0;
      this.combo.flowerHits = 0;
    }
    this.combo.chain = (this.combo.chain || 0) + 1;
    this.combo.hits++;
    // Flower hits are counted for the pack's flower combo cap. After three
    // flower hits in one combo, each extra one scales the flower damage more.
    if (flower) this.combo.flowerHits = (this.combo.flowerHits || 0) + 1;
    this.combo.damage += Math.round(dmg);
    this.combo.lastMove = attacker.move ? attacker.move.name : this.combo.lastMove;
    this.combo.timer = (attacker.char && attacker.char.comboWindow) || TUNE.comboDisplay || 52;
    attacker.comboHits = this.combo.hits;
    this.stats.maxCombo = Math.max(this.stats.maxCombo, this.combo.hits);
    this.stats.damage += Math.round(dmg);
    this.stats.hits++;
  }

  scaledDamage(attacker, hit) {
    const hits = this.combo.side === attacker.side ? this.combo.chain || 0 : 0;
    // Every parkour action used in this combo adds to the scaling step, so a
    // parkour route is not strictly better than staying on the ground.
    let pkStep = 0;
    if (attacker.parkourUsed && attacker.parkourUsed.length && hits > 0) {
      const step = attacker.char.parkour && attacker.char.parkour.comboScaleStep !== undefined ? attacker.char.parkour.comboScaleStep : 0.04;
      pkStep = attacker.parkourUsed.length * step;
    }
    let scale = clamp(1 - hits * TUNE.damageScaleStep - pkStep, TUNE.damageScaleMin, 1);
    // A move may floor its scaling (the live super never drops below 70%).
    if (hit.scaleFloor !== undefined) scale = Math.max(scale, hit.scaleFloor);
    let dmg = hit.dmg * scale;
    // Active character state damage bonus (data: mods.damageMul). Identity for
    // every fighter without states.
    if (attacker.stateDamageMul) dmg *= attacker.stateDamageMul();
    // Tiered resource damage bonus. Data: tier.dmgMul. Moves that opt out
    // (the charge-scaled spirit bomb) keep their exact numbers.
    if (!hit.noTierMul && attacker.tierDmgMul) dmg *= attacker.tierDmgMul();
    // A special cast without enough THIRST still comes out, but it hits soft.
    if (attacker.move && attacker.move.bloodCost && attacker.bloodSpent === false) dmg *= 0.7;
    // Flower combo cap: the first three flower hits in a combo are unscaled by
    // the cap; every extra one costs a further 12 percent (pack-tunable).
    if (hit.flower && this.combo.side === attacker.side) {
      const fd = (attacker.char && attacker.char.entities) || {};
      const cap = fd.flowerComboCap === undefined ? 3 : fd.flowerComboCap;
      const pen = fd.flowerComboPenalty === undefined ? 0.12 : fd.flowerComboPenalty;
      const prior = this.combo.flowerHits || 0;
      if (prior >= cap) dmg *= Math.pow(1 - pen, prior - cap + 1);
    }
    return Math.max(1, Math.round(dmg));
  }

  opponentOf(f) {
    return f === this.p1 ? this.p2 : this.p1;
  }

  // A shot that starts at a fixed point (a doll, a dropped object) instead of
  // in front of the owner. Doll volleys use it so the needle leaves the doll.
  spawnShot(owner, def) {
    this.projectiles.push(new Projectile(owner, { ...def }));
    if (def.absX !== undefined) {
      const c = def.color || (owner.char.theme && owner.char.theme.glow) || '#ffffff';
      this.vfx.burst(def.absX, def.absY || 60, 6, c);
      this.vfx.ring(def.absX, def.absY || 60, c, 14);
    }
  }

  spawnProjectile(owner, def) {
    // A shot may come in a fan: count stars at once, spread over height.
    const count = Math.max(1, def.count || 1);
    const glow = (owner.char.theme && owner.char.theme.glow) || '#ffffff';
    for (let i = 0; i < count; i++) {
      const d = { ...def };
      if (count > 1) {
        const k = (i / (count - 1)) * 2 - 1;
        d.spawnY = (def.spawnY || 60) + k * (def.spreadY || 0);
        d.vy = (def.vy || 0) + k * (def.spreadV || 0);
      }
      if (Array.isArray(def.colors) && def.colors.length) d.color = def.colors[i % def.colors.length];
      this.projectiles.push(new Projectile(owner, d));
    }
    this.vfx.ring(owner.x + owner.facing * 30, owner.y + 66, glow, count > 1 ? 30 : 20);
    this.vfx.burst(owner.x + owner.facing * 30, owner.y + 66, 8 + count * 2, glow);
  }

  // The moment a pack's level 1 or 2 super starts as a move. A cut-in of light:
  // flash, shake, banner, and a ring at her feet. Generic for any pack.
  superCutIn(f, id, level = 1) {
    const m = f.char.moves && f.char.moves[id];
    const color = (f.char.theme && f.char.theme.glow) || '#ffffff';
    // No card: the camera pushes in on her and she holds the pose, then the
    // move runs. The hold is a hitstop, so the fight can restart cleanly.
    const dur = level >= 2 ? 24 : 18;
    this.focus = {
      t: 0,
      dur,
      x: f.x + f.facing * 26,
      zoom: level >= 2 ? 2.15 : 1.85,
    };
    f.hitstop = Math.max(f.hitstop || 0, dur);
    const opp = this.opponentOf ? this.opponentOf(f) : null;
    if (opp) opp.hitstop = Math.max(opp.hitstop || 0, dur);
    this.vfx.impactFrame(level >= 2 ? '#ffffff' : color, level >= 2 ? 0.3 : 0.16);
    this.camera.shake(level >= 2 ? 9 : 6, level >= 2 ? 18 : 12);
    this.vfx.ring(f.x, 50, color, 70);
    this.vfx.ring(f.x, 50, '#ffffff', 44);
    this.vfx.burst(f.x, 52, 28, color);
    this.vfx.speedLines(f.facing, 14, 70);
    this.setBanner((m && m.name) || 'SUPER', 'LEVEL ' + level + ' SUPER', 34, '#23282c', 2);
  }

  // The push-in itself: the camera leans toward her, the flash and the ring
  // keep moving, and the camera eases back when the hold ends.
  updateFocus() {
    const fo = this.focus;
    fo.t++;
    const rise = Math.min(1, fo.t / 7);
    const fall = Math.min(1, Math.max(0, (fo.dur - fo.t) / 9));
    const k = Math.min(rise, fall);
    const c = this.camera;
    c.free = true;
    c.zoom = lerp(c.targetZoom, fo.zoom, k);
    c.viewZoom = c.zoom;
    c.prevZoom = c.zoom;
    c.viewX = lerp(c.viewX, fo.x, 0.28);
    c.prevX = c.viewX;
    c.yOffset = 24 * k;
    c.viewYOffset = c.yOffset;
    c.prevYOffset = c.yOffset;
    this.vfx.update();
    if (fo.t > fo.dur) {
      this.focus = null;
      c.free = false;
      c.yOffset = 0;
      c.viewYOffset = 0;
    }
  }

  startCinematic(attacker, defender, level = 3, shotId = null) {
    // The level 3 finisher is always the last blow for the win-line choice.
    this.finalBlow = { kind: 'super', moveId: attacker && attacker.char && attacker.char.moves && attacker.char.moves.SP3 ? 'SP3' : null };
    // Decoys and the spirit half never act inside a cinematic.
    clearMirages(this);
    clearDecoys(this);
    this.cinematic = new Cinematic(this, attacker, defender, level, shotId);
    this.hud.clearSubtitle();
  }

  // The debug replay: play a shot-timeline cinematic with the live fighters.
  // It costs no meter and does not touch the match result.
  replayCinematic(shotId) {
    if (this.mode !== 'fight' || this.cinematic || !this.p1 || !this.p2) return false;
    if (this.p1.state === 'ko' || this.p2.state === 'ko') return false;
    this.startCinematic(this.p1, this.p2, 3, shotId);
    return true;
  }

  setBanner(text, sub, dur, color, scale) {
    this.banner = { text, sub, dur, timer: dur, color: color || '#23282c', scale: scale || 3 };
  }

  updateBanner() {
    if (!this.banner) return;
    this.banner.timer--;
    if (this.banner.timer <= 0) this.banner = null;
  }

  onKO(loser, winner) {
    if (this.mode === 'result') return;
    // A second KO in the same beat (a live-super orb landing after its owner
    // fell) makes it a double KO instead of being ignored.
    if (this.mode === 'ko') {
      if (this.winner === loser) {
        this.doubleKO = true;
        this.winner = null;
        this.koFrame = 0;
        this.resultReason = 'DOUBLE KO';
        this.setBanner('DOUBLE K.O.', '', 100, '#e5452e', 5);
        this.camera.shake(10, 24);
        this.vfx.impactFrame('#ffffff', 0.9);
        this.hud.clearSubtitle();
        for (const f of [this.p1, this.p2]) {
          if (!f) continue;
          clearMirror(f);
          clearStatuses(f);
          clearStatesRound(f);
        }
        sfx.voice('draw', this.p1);
        sfx.voice('draw', this.p2);
      }
      return;
    }
    this.mode = 'ko';
    this.koFrame = 0;
    this.doubleKO = false;
    this.timeUpPending = false;
    this.winner = winner;
    this.resultReason = 'KO';
    if (this.matchMode === 'arcade' && winner === this.p1) this.addArcadeScore();
    this.camera.shake(8, 22);
    this.vfx.impactFrame('#ffffff', 0.9);
    this.vfx.speedLines(winner ? winner.facing : 1, 16, 72);
    this.setBanner('K.O.', '', 100, '#e5452e', 5);
    this.hud.clearSubtitle();
    // Statuses end at KO and character states end with the round.
    for (const f of [this.p1, this.p2]) {
      if (!f) continue;
      clearStatuses(f);
      clearStatesRound(f);
    }
    // The winner and the loser each get their last recorded word.
    if (winner) sfx.voice('win', winner);
    if (loser) sfx.voice('lose', loser);
    if (this.p1) this.p1.inputEnabled = false;
    this.p2.inputEnabled = false;
  }

  timeUp() {
    this.timer = 0;
    // A live super already in the air gets up to 120 frames to resolve before
    // the time-up result is final. Practice modes never time out.
    if (this.liveSupers.pendingRound() && !this.practice && !this.timeUpPending) {
      this.timeUpPending = true;
      this.timeUpWait = 0;
      this.setBanner('TIME UP', '', 100, '#e5452e', 4);
      if (this.hud) this.hud.clearSubtitle();
      return;
    }
    this.finishTimeUp();
  }

  finishTimeUp() {
    if (this.mode === 'result' || this.mode === 'ko') return;
    this.timeUpPending = false;
    this.timer = 0;
    // A round end clears the input-mirror status, statuses and states at once.
    for (const f of [this.p1, this.p2]) {
      if (!f) continue;
      clearMirror(f);
      clearStatuses(f);
      clearStatesRound(f);
    }
    // Any orb still pending when the wait runs out is dropped.
    this.liveSupers.clear();
    const p1 = this.p1.health;
    const p2 = this.p2.health;
    this.winner = p1 === p2 ? null : p1 > p2 ? this.p1 : this.p2;
    this.mode = 'result';
    this.resultReason = 'TIME';
    if (this.matchMode === 'arcade' && this.winner === this.p1) this.addArcadeScore();
    this.setBanner('TIME UP', '', 100, '#e5452e', 4);
    if (this.winner) sfx.voice('win', this.winner);
    this.p1.inputEnabled = false;
    this.p2.inputEnabled = false;
  }

  // ------------------------------------------------------------------ render

  render() {
    const g = this.ctx;
    const wg = this.world.g;
    const S = PIXEL_SCALE;
    // Blend the last two sim steps for this draw.
    const a = this.alpha === undefined ? 1 : this.alpha;
    this.camera.blend(a);
    if (this.p1) this.p1.setRenderPos(a);
    if (this.p2) this.p2.setRenderPos(a);
    for (const p of this.projectiles) p.setRenderPos(a);
    for (const f of [this.p1, this.p2]) {
      if (!f || !f.familiars) continue;
      for (const d of f.familiars) d.setRenderPos(a);
    }
    // The fight is pixel art. The front end switches to smooth text below.
    setTextStyle('pixel');
    g.setTransform(S, 0, 0, S, 0, 0);
    g.imageSmoothingEnabled = false;

    wg.setTransform(S, 0, 0, S, 0, 0);
    // The stage keeps its crisp pixel edges. Character art turns smoothing on
    // for itself, so the two look right at the higher resolution.
    wg.imageSmoothingEnabled = false;
    wg.globalAlpha = 1;
    // Never inherit an additive blend from a half finished draw.
    wg.globalCompositeOperation = 'source-over';
    wg.fillStyle = this.stage.name === 'training' ? '#fbfcfd' : '#0a171d';
    wg.fillRect(0, 0, VIEW.w, VIEW.h);
    this.stage.draw(wg, this.camera, this.frame, this);

    if (this.p1 && this.p2) {
      let lit = !!(this.lighting && this.lighting.on);
      if (lit) {
        try {
          this.lighting.beginFrame(this);
        } catch (err) {
          this.lighting.failed = true;
          this.lighting.on = false;
          lit = false;
        }
      } else if (this.lighting) this.lighting.ms = 0;
      // Whole device pixels: the camera never lands between two pixels.
      const camTX = Math.round((VIEW.w / 2 - this.camera.viewX + this.camera.shakeX) * S) / S;
      const camTY = Math.round(this.camera.shakeY * S) / S;

      if (!lit) {
        // Lighting off (or failed): the original draw order, unchanged.
        wg.save();
        wg.translate(camTX, camTY);

        // A level 3 super replaces the stage with its own backdrop.
        if (this.cinematic) {
          this.cinematic.drawBackdrop(wg);
          this.cinematic.drawBehind(wg);
        }

        // Soft contact shadows: they shrink and fade as a fighter rises.
        for (const f of [this.p1, this.p2]) {
          const fx = f.drawX === undefined ? f.x : f.drawX;
          const k = clamp(1 - f.y / 260, 0.22, 1);
          const rx = Math.round(22 * (0.5 + 0.5 * k));
          const ry = Math.max(2, Math.round(5 * k));
          wg.globalAlpha = 0.34 * k;
          for (let dy = -ry; dy <= ry; dy++) {
            const t = dy / (ry + 0.5);
            const hw = Math.round(Math.sqrt(Math.max(0, 1 - t * t)) * rx);
            px(wg, fx - hw, GROUND_LINE + dy - 1, hw * 2, 1, '#04080b');
          }
        }
        wg.globalAlpha = 1;

        if (this.flags.hitbox) this.hud.hitboxes(wg, this);

        this.vfx.drawBack(wg);
        this.decals.draw(wg);
        this.liveSupers.drawFloor(wg);

        for (const trap of this.traps) trap.draw(wg);

        // Dolls and decoys float behind the fighters. Planted entities sit on
        // the stage in front of the backdrop and behind the fighters.
        drawFamiliars(this, wg);
        drawMiragesWorld(wg, this);
        drawDecoysWorld(wg, this);
        drawEntities(this, wg);
        drawFields(wg, this);

        const order = [this.p1, this.p2].sort((a, b) => a.y - b.y);
        for (const f of order) f.render(wg);

        for (const p of this.projectiles) p.draw(wg);
        if (this.cinematic) this.cinematic.drawWorld(wg);
        this.liveSupers.draw(wg);
        this.vfx.draw(wg);
        if (this.vfx.fireDraw) this.vfx.fireDraw(wg, this);
        if (this.dbg.visible) this.dbg.drawBoxes(wg, this);

        wg.restore();
      } else {
        // Lit path. Stage, shadows and background effects sit under the light
        // buffer; fighters, shots and the effects layer sit on top of it, so
        // nothing that matters for readability is ever darkened.
        wg.save();
        wg.translate(camTX, camTY);
        if (this.cinematic) {
          this.cinematic.drawBackdrop(wg);
          this.cinematic.drawBehind(wg);
        }
        this.vfx.drawBack(wg);
        this.decals.draw(wg);
        this.liveSupers.drawFloor(wg);
        for (const trap of this.traps) trap.draw(wg);
        drawFamiliars(this, wg);
        drawMiragesWorld(wg, this);
        drawDecoysWorld(wg, this);
        drawEntities(this, wg);
        drawFields(wg, this);
        wg.restore();

        try {
          this.lighting.drawShadows(wg, this);
          this.lighting.apply(wg);
          this.lighting.drawVolumetrics(wg, this);
        } catch (err) {
          // A broken light pass turns itself off; the next frame uses the old path.
          this.lighting.failed = true;
          this.lighting.on = false;
        }

        wg.save();
        wg.translate(camTX, camTY);
        if (this.flags.hitbox) this.hud.hitboxes(wg, this);
        const order = [this.p1, this.p2].sort((a, b) => a.y - b.y);
        for (const f of order) f.render(wg);
        for (const p of this.projectiles) p.draw(wg);
        if (this.cinematic) this.cinematic.drawWorld(wg);
        this.liveSupers.draw(wg);
        this.vfx.draw(wg);
        if (this.vfx.fireDraw) this.vfx.fireDraw(wg, this);
        if (this.dbg.visible) this.dbg.drawBoxes(wg, this);
        wg.restore();
        this.lighting.ms =
          this.lighting.tBuf +
          this.lighting.tApply +
          this.lighting.tChar +
          this.lighting.tVol +
          this.lighting.tShadow;
      }

      if (this.mode === 'intro' && this.intro) this.intro.draw(wg, this);
    }

    // HD blit: the 480x270 world fills a 960x540 screen, zoomed on the action.
    g.fillStyle = '#05070a';
    g.fillRect(0, 0, SCREEN.w, SCREEN.h);
    // In a fight the camera stays wide; a cinematic may push right in.
    // An intro may push the camera in for a close-up, like a cinematic does.
    const wide = this.cinematic || this.focus || (this.mode === 'intro' && this.intro);
    const zRaw = wide
      ? clamp(this.camera.viewZoom, 0.9, 8)
      : clamp(this.camera.viewZoom, 1.0, 1.22);
    // A fight snaps to whole zoom steps, so the scale never sits between two
    // sizes and shimmers. A cinematic keeps its smooth push-in.
    const stepZ = TUNE.cameraZoomStep;
    const z = wide ? zRaw : clamp(Math.round(zRaw / stepZ) * stepZ, 1.0, 1.22);
    const sw = VIEW.w / z;
    const sh = VIEW.h / z;
    const pivotX = VIEW.w / 2;
    const pivotY = GROUND_LINE - 36 - this.camera.viewYOffset;
    const sx = clamp(pivotX - sw / 2, 0, VIEW.w - sw);
    const sy = clamp(pivotY - sh / 2, 0, VIEW.h - sh);
    // The HUD owns the top band. The world is drawn below it at 2x, so the
    // play area is never hidden behind the bars. Cinematics use the full frame.
    const top = this.cinematic ? 0 : 100;
    // Snap the crop to whole device pixels, so the picture never resamples
    // onto half pixels while the camera moves.
    if (this.dbg.lightView && this.lighting && this.lighting.on) {
      // Debug view: the light buffer alone, cropped like the world.
      const bw = this.lighting.bw;
      const bh = this.lighting.bh;
      g.save();
      g.imageSmoothingEnabled = true;
      g.drawImage(
        this.lighting.lb,
        Math.round((sx / VIEW.w) * bw),
        Math.round((sy / VIEW.h) * bh),
        Math.max(1, Math.round((sw / VIEW.w) * bw)),
        Math.max(1, Math.round((sh / VIEW.h) * bh)),
        0,
        top,
        SCREEN.w,
        SCREEN.h
      );
      g.restore();
      if (this.flags.hitbox || this.dbg.visible) {
        drawText(g, `LIGHT BUFFER  ${this.lighting.label}  ${this.lighting.drawn} LIGHTS`, 20, top + 10, {
          scale: 2,
          color: '#eef2f5',
          shadow: '#000000',
        });
      }
    } else {
      g.drawImage(
        this.world.canvas,
        Math.round(sx * S),
        Math.round(sy * S),
        Math.round(sw * S),
        Math.round(sh * S),
        0,
        top,
        SCREEN.w,
        SCREEN.h
      );
    }

    this.liveSupers.drawScreen(g);
    this.vfx.drawFlash(g);

    // Cinematic overlays draw on the full screen, not the zoomed world crop,
    // so the letterbox and captions never fall outside the frame.
    if (this.cinematic) {
      g.save();
      g.scale(2, 2);
      this.cinematic.drawOverlay(g);
      g.restore();
    }


    if (this.dbg.perfVisible) this.dbg.drawPerf(g, this);

    if (this.mode === 'title') {
      setTextStyle('smooth');
      this.drawAttract(g);
      this.drawFade(g);
      return;
    }
    if (
      this.mode === 'menu' ||
      this.mode === 'select' ||
      this.mode === 'stage' ||
      this.mode === 'vs' ||
      this.mode === 'options' ||
      this.mode === 'moveList' ||
      this.mode === 'about' ||
      this.mode === 'changelog'
    ) {
      setTextStyle('smooth');
      if (this.screen) this.screen.draw(g, this);
      this.drawFade(g);
      return;
    }

    // A cinematic keeps the combo card and clears the rest of the interface.
    // The result card stands on its own, so the fight HUD steps out of it.
    if (this.cinematic) {
      // A shot-timeline level 3 hides the HUD, so only the scene shows.
      if (!this.cinematic.hideHud) this.hud.combo(g, this);
    } else if (this.mode !== 'result') this.hud.draw(g, this);
    if (this.mode === 'pause' && this.pause) {
      setTextStyle('smooth');
      this.pause.draw(g, this);
    }
    if (this.tutor && this.mode === 'fight') this.tutor.draw(g, this);
    if (this.mode === 'result') {
      setTextStyle('smooth');
      this.drawResult(g);
    }
    if (this.dbg.visible) this.dbg.drawPanel(g, this);
    this.drawFade(g);
  }

  // Black cover that lifts after a screen change.
  drawFade(g) {
    if (!this.screenFade) return;
    g.fillStyle = rgba('#000000', this.screenFade);
    g.fillRect(0, 0, SCREEN.w, SCREEN.h);
  }

  // Attract screen. The live stage stays behind and is cooled into a night
  // backdrop, then the logo, fighter cards and prompt draw on top in HD.
  drawAttract(g) {
    const W = SCREEN.w;
    const H = SCREEN.h;
    const t = this.frame;

    const scrim = g.createLinearGradient(0, 0, 0, H);
    scrim.addColorStop(0, 'rgba(3,6,9,0.9)');
    scrim.addColorStop(0.5, 'rgba(3,6,9,0.56)');
    scrim.addColorStop(1, 'rgba(3,6,9,0.95)');
    g.fillStyle = scrim;
    g.fillRect(0, 0, W, H);
    vignette(g, 0.4);

    // A slow pulse of light behind the logo.
    const beat = 0.17 + 0.05 * Math.sin(t * 0.03);
    const glow = g.createRadialGradient(W / 2, 150, 10, W / 2, 150, 500);
    glow.addColorStop(0, rgba(C.accent2, beat));
    glow.addColorStop(0.55, rgba(C.accent2, beat * 0.25));
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, W, H);

    // Light beams that drift behind the logo.
    g.save();
    for (let i = 0; i < 4; i++) {
      const drift = Math.sin(t * 0.006 + i * 1.7) * 120;
      g.globalAlpha = 0.035 + 0.02 * Math.abs(Math.sin(t * 0.015 + i));
      g.fillStyle = i % 2 ? C.accent : C.accent2;
      const bx = 60 + i * 240 + drift;
      g.beginPath();
      g.moveTo(bx, -40);
      g.lineTo(bx + 130, -40);
      g.lineTo(bx + 560, H + 40);
      g.lineTo(bx + 340, H + 40);
      g.closePath();
      g.fill();
    }
    g.restore();

    // Embers rising through the frame.
    for (let i = 0; i < 40; i++) {
      const ex = Math.round(((i * 137 + t * (0.3 + (i % 3) * 0.25)) % (W + 40)) - 20);
      const ey = Math.round(H - ((i * 97 + t * (0.5 + (i % 4) * 0.2)) % (H + 60)));
      g.globalAlpha = 0.08 + 0.3 * Math.abs(Math.sin(t * 0.02 + i));
      g.fillStyle = i % 6 === 0 ? C.accent : i % 3 === 0 ? C.accent2 : C.text;
      const s = i % 6 === 0 ? 3 : 2;
      g.fillRect(ex, ey, s, s);
    }
    g.globalAlpha = 1;

    // Fighter cards, angled in from both sides.
    const chars = (this.roster || []).slice(0, 2);
    chars.forEach((ch, i) => {
      const side = chars.length === 1 ? 1 : i === 0 ? 1 : -1;
      const w = 194;
      const h = 238;
      const y = 92;
      const x = chars.length === 1 ? W / 2 - w / 2 : i === 0 ? 52 : W - 52 - w;
      const cardCol = side > 0 ? C.accent2 : C.hot;
      // Card with a soft shadow, gradient fill and light sheen.
      g.save();
      g.shadowColor = 'rgba(0,0,0,0.65)';
      g.shadowBlur = 16;
      g.shadowOffsetY = 6;
      slantBar(g, x, y, w, h, side * 20);
      const cg = g.createLinearGradient(0, y, 0, y + h);
      cg.addColorStop(0, 'rgba(16,24,32,0.92)');
      cg.addColorStop(0.5, 'rgba(6,10,14,0.88)');
      cg.addColorStop(1, 'rgba(4,7,10,0.94)');
      g.fillStyle = cg;
      g.fill();
      g.restore();
      // Clip the portrait, so art that spills out of the crop stays in the card.
      g.save();
      slantBar(g, x, y, w, h, side * 20);
      g.clip();
      const sg = g.createLinearGradient(x, 0, x + w, 0);
      sg.addColorStop(0, rgba(cardCol, 0.24));
      sg.addColorStop(0.7, 'rgba(0,0,0,0)');
      g.fillStyle = sg;
      g.fillRect(x, y, w, h);
      g.globalAlpha = 0.05;
      g.fillStyle = C.text;
      for (let k = -h; k < w; k += 18) {
        g.beginPath();
        g.moveTo(x + k, y + h);
        g.lineTo(x + k + 7, y + h);
        g.lineTo(x + k + 7 + h, y);
        g.lineTo(x + k + h, y);
        g.closePath();
        g.fill();
      }
      g.globalAlpha = 1;
      // Floor shadow behind the bust.
      const fg = g.createRadialGradient(x + w / 2, y + 150, 4, x + w / 2, y + 150, 70);
      fg.addColorStop(0, 'rgba(0,0,0,0.5)');
      fg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = fg;
      g.fillRect(x, y + 80, w, 140);
      charBust(g, ch, x + w / 2, y + 80, 130, 0);
      // Bottom fade for the name plate.
      const bf = g.createLinearGradient(0, y + 140, 0, y + h);
      bf.addColorStop(0, 'rgba(0,0,0,0)');
      bf.addColorStop(1, 'rgba(0,0,0,0.6)');
      g.fillStyle = bf;
      g.fillRect(x, y + 140, w, h - 140);
      g.restore();
      g.save();
      slantBar(g, x, y, w, h, side * 20);
      g.strokeStyle = rgba(cardCol, 0.6);
      g.lineWidth = 1.5;
      g.stroke();
      g.restore();
      g.fillStyle = rgba(cardCol, 0.9);
      slantBar(g, x + 2, y, 4, h, side * 20);
      g.fill();
      slantText(g, ch.name || 'FIGHTER', x + w / 2, y + 152, {
        scale: 3,
        align: 'center',
        color: C.text,
        shadow: '#000000',
      });
      label(g, ch.tag || 'ROSTER', x + w / 2, y + 192, {
        scale: 1,
        align: 'center',
        color: C.dim,
      });
    });

    // Logo: heavy type with a warm metal gradient and a gold glow.
    const logoY = 108;
    const metal = g.createLinearGradient(0, logoY, 0, logoY + 84);
    metal.addColorStop(0, '#ffffff');
    metal.addColorStop(0.5, '#fff1c4');
    metal.addColorStop(1, C.accent);
    drawText(g, 'MANNEQUIN', W / 2, logoY, {
      scale: 10,
      align: 'center',
      fill: metal,
      shadow: rgba(C.accent, 0.9),
    });
    drawText(g, 'ANIME COMBO LAB', W / 2, 196, {
      scale: 3,
      align: 'center',
      color: C.accent2,
      shadow: 'rgba(10,30,36,0.9)',
    });
    hFadeLine(g, W / 2 - 190, 226, 150, C.accent2, 0.8);
    hFadeLine(g, W / 2 + 40, 226, 150, C.accent2, 0.8);
    g.save();
    g.shadowColor = C.accent;
    g.shadowBlur = 12;
    diamond(g, W / 2, 227, 7, C.accent, 1);
    g.restore();
    // Featured series wordmarks, one per series in the roster.
    const featured = [];
    for (const ch of this.roster || []) {
      const s = ch && typeof ch.series === 'string' ? ch.series.trim().toUpperCase() : '';
      if (s && !featured.includes(s)) featured.push(s);
    }
    if (featured.length) {
      const gap = 30;
      // The two-line Touhou mark needs a little more height to read as big
      // as the wide one-line Pony mark.
      const baseH = featured.map((s) => (seriesLogoKind(s) === 'touhou' ? 28 : 23));
      let widths = featured.map((s, i) => seriesLogoWidth(s, baseH[i]));
      let total = widths.reduce((a, b) => a + b, 0) + gap * (featured.length - 1);
      const maxW = W - 160;
      const fit = total > maxW ? maxW / total : 1;
      if (fit < 1) {
        widths = featured.map((s, i) => seriesLogoWidth(s, baseH[i] * fit));
        total = widths.reduce((a, b) => a + b, 0) + gap * (featured.length - 1);
      }
      drawText(g, 'FEATURED SERIES', W / 2, 236, {
        scale: 1.2,
        align: 'center',
        color: rgba(C.accent2, 0.8),
      });
      let lx = W / 2 - total / 2;
      const logY = 264;
      featured.forEach((s, i) => {
        drawSeriesLogo(g, s, lx, logY, { h: baseH[i] * fit });
        lx += widths[i];
        if (i < featured.length - 1) {
          diamond(g, lx + gap / 2, logY, 4, C.accent, 0.9);
          lx += gap;
        }
      });
    }
    // Small glints around the logo.
    for (let i = 0; i < 6; i++) {
      const sx = W / 2 + (i - 2.5) * 116 + Math.sin(t * 0.02 + i * 2) * 14;
      const sy = 100 + Math.cos(t * 0.025 + i * 1.5) * 16;
      const sa = 0.22 + 0.5 * Math.abs(Math.sin(t * 0.035 + i * 1.3));
      sparkle(g, sx, sy, 3 + (i % 2), i % 2 ? C.accent : C.accent2, sa);
    }

    // Prompt bar: solid gold, dark type, soft breathing.
    const beat2 = 0.6 + 0.4 * Math.sin(t * 0.08);
    g.save();
    g.globalAlpha = 0.55 + 0.45 * beat2;
    g.shadowColor = rgba(C.accent, 0.9);
    g.shadowBlur = 26;
    slantBar(g, W / 2 - 158, 292, 316, 50, 16);
    const bar = g.createLinearGradient(W / 2 - 158, 0, W / 2 + 158, 0);
    bar.addColorStop(0, '#ffcf4d');
    bar.addColorStop(0.5, '#fff3c2');
    bar.addColorStop(1, '#ffcf4d');
    g.fillStyle = bar;
    g.fill();
    g.restore();
    // Glass gloss and a moving shine on the prompt bar.
    g.save();
    slantBar(g, W / 2 - 158, 292, 316, 50, 16);
    g.clip();
    const gloss2 = g.createLinearGradient(0, 292, 0, 342);
    gloss2.addColorStop(0, 'rgba(255,255,255,0.55)');
    gloss2.addColorStop(0.45, 'rgba(255,255,255,0)');
    gloss2.addColorStop(1, 'rgba(120,60,0,0.25)');
    g.fillStyle = gloss2;
    g.fillRect(W / 2 - 158, 292, 316, 50);
    const swx = W / 2 - 220 + ((t * 3) % 440);
    const sh3 = g.createLinearGradient(swx, 0, swx + 60, 0);
    sh3.addColorStop(0, 'rgba(255,255,255,0)');
    sh3.addColorStop(0.5, 'rgba(255,255,255,0.55)');
    sh3.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = sh3;
    g.fillRect(W / 2 - 158, 292, 316, 50);
    g.restore();
    if (Math.sin(t * 0.08) > -0.55) {
      drawText(g, 'PRESS ENTER', W / 2, 302, {
        scale: 3,
        align: 'center',
        color: C.ink,
      });
    }

    // Footer strip grounds the control hints.
    const foot = g.createLinearGradient(0, 382, 0, H);
    foot.addColorStop(0, 'rgba(3,6,9,0)');
    foot.addColorStop(1, 'rgba(3,6,9,0.85)');
    g.fillStyle = foot;
    g.fillRect(0, 382, W, H - 382);
    hFadeLine(g, 0, 382, W, C.accent2, 0.25);
    cornerMarks(g, 12, 12, W - 24, H - 24, rgba(C.accent2, 0.5), 22, 2, 0.7);
    drawText(g, 'WASD MOVE / J K L ATTACK / U SPECIAL / I SUPER / O DRIVE', W / 2, 398, {
      scale: 1.5,
      align: 'center',
      color: C.dim,
    });
    drawText(g, 'DOWN + DRIVE IMPACT  ·  DRIVE ON HIT RUSHES  ·  BLOCK WITH BACK', W / 2, 424, {
      scale: 1.5,
      align: 'center',
      color: C.dim2,
    });
    drawText(g, 'ESC OPENS THE PAUSE MENU', W / 2, 450, {
      scale: 1.5,
      align: 'center',
      color: C.dim2,
    });
  }

  drawResult(g) {
    const W = SCREEN.w;
    const rbg = g.createLinearGradient(0, 0, 0, SCREEN.h);
    rbg.addColorStop(0, 'rgba(3,5,8,0.86)');
    rbg.addColorStop(0.5, 'rgba(3,5,8,0.62)');
    rbg.addColorStop(1, 'rgba(3,5,8,0.9)');
    g.fillStyle = rbg;
    g.fillRect(0, 0, W, SCREEN.h);
    vignette(g, 0.5);
    const arcade = this.matchMode === 'arcade';
    const run = this.arcade || { score: 0, over: false, clear: false, timer: 0, gain: 0 };
    const cleared = arcade && run.clear;
    const gameOver = arcade && run.over && !run.clear;
    const over = cleared || gameOver;
    const title = cleared
      ? 'ALL CLEAR'
      : gameOver
        ? 'GAME OVER'
        : this.resultReason === 'DOUBLE KO'
          ? 'DOUBLE K.O.'
          : this.resultReason === 'TIME'
            ? 'TIME UP'
            : 'K.O.';
    // A soft glow and ornament lines frame the result title.
    const tg = g.createRadialGradient(W / 2, 92, 10, W / 2, 92, 340);
    tg.addColorStop(0, rgba(cleared ? C.accent : C.accent2, 0.22));
    tg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = tg;
    g.fillRect(0, 0, W, 220);
    const tcol = cleared ? C.accent : C.accent2;
    hFadeLine(g, W / 2 - 300, 54, 160, tcol, 0.6);
    hFadeLine(g, W / 2 + 140, 54, 160, tcol, 0.6);
    diamond(g, W / 2 - 310, 54, 4, tcol, 0.85);
    diamond(g, W / 2 + 310, 54, 4, tcol, 0.85);
    drawText(g, title, W / 2, 62, {
      color: cleared ? C.accent : C.text,
      align: 'center',
      scale: over ? 6 : 7,
      shadow: '#000000',
    });
    cornerMarks(g, 12, 12, W - 24, SCREEN.h - 24, rgba(tcol, 0.45), 20, 2, 0.7);
    let winnerText = 'DRAW';
    if (this.winner === this.p1) winnerText = 'P1 WINS';
    else if (this.winner === this.p2) winnerText = 'P2 WINS';
    if (arcade) {
      const total = this.arcadeTotal();
      winnerText = `RIVAL ${Math.min(this.arcadeLevel, total)} / ${total}`;
      if (this.winner === this.p1) winnerText += '   WON';
      else if (this.winner === this.p2) winnerText += '   LOST';
    }
    drawText(g, winnerText, W / 2, 156, {
      color: C.accent,
      align: 'center',
      scale: 4,
    });
    // A clean KO earns a PERFECT. Arcade gives the points line below it.
    if (this.resultReason === 'KO' && this.winner && this.winner.health >= this.winner.maxHealth) {
      drawText(g, 'PERFECT', W / 2, arcade ? 190 : 136, {
        color: C.accent2,
        align: 'center',
        scale: 2,
        shadow: '#000000',
      });
    }
    if (arcade) {
      if (this.winner === this.p1 && run.gain) {
        drawText(g, `+${run.gain} PTS`, W / 2, 206, {
          color: C.accent,
          align: 'center',
          scale: 2,
        });
      }
    } else {
      // A winner speaks her win line. A draw or a time-up has no winner, so
      // the pack's `intro.draw` line is used instead (P1 first, then P2).
      const it1 = this.p1.char.intro || {};
      const it2 = this.p2.char.intro || {};
      // A winner's line is picked by how the last hit happened (super, flower
      // or body). A pack without `intro.winBy` keeps its plain win lines.
      let picked = null;
      if (this.winner) {
        const kind = this.finalBlow && this.finalBlow.kind;
        const w = winLineFor(this.winner.char, kind);
        if (w) picked = w;
      } else {
        const d = it1.draw || it2.draw;
        if (d) {
          const line = Array.isArray(d) ? d[0] : d;
          const p = lineParts(line);
          picked = { text: p.text, register: p.register };
        }
      }
      if (picked && picked.text) {
        const quote = wrapText(picked.text, 54)[0];
        const tagged = picked.register && this.winner && this.winner.char.intro && this.winner.char.intro.winBy;
        drawText(g, quote, W / 2, 198, {
          color: tagged ? registerColor(picked.register) : C.dim,
          align: 'center',
          scale: 2,
        });
      }
    }

    panel(g, 270, 226, 420, 128, { fill: 'rgba(10,14,18,0.92)', border: rgba(C.accent, 0.5), r: 8, glow: 12, glowColor: C.accent });
    hFadeLine(g, 292, 228, 376, C.accent, 0.7);
    cornerMarks(g, 276, 232, 408, 116, rgba(C.accent, 0.4), 10, 1.5, 0.8);
    const rows = [
      ['MAX COMBO', String(this.stats.maxCombo)],
      ['TOTAL HITS', String(this.stats.hits)],
      arcade ? ['SCORE', String(run.score || 0)] : ['TOTAL DAMAGE', String(this.stats.damage)],
    ];
    rows.forEach(([k, v], i) => {
      const y = 240 + i * 30;
      label(g, k, 300, y, { scale: 2, color: C.dim });
      label(g, v, 660, y, { scale: 2, align: 'right', color: C.text });
      if (i < rows.length - 1) {
        g.fillStyle = 'rgba(255,255,255,0.06)';
        g.fillRect(292, y + 22, 376, 1);
      }
    });

    // A loss still has a countdown, so the card offers a continue.
    if (arcade && !run.over && this.winner !== this.p1) {
      const secs = Math.max(0, Math.ceil((run.timer || 0) / 60));
      drawText(g, `CONTINUE?  ${secs}`, W / 2, 364, {
        color: C.hot,
        align: 'center',
        scale: 3,
        shadow: '#000000',
      });
    }

    if (Math.sin(this.frame * 0.08) > -0.2) {
      let hint = 'PRESS ENTER FOR A REMATCH';
      if (arcade) {
        if (over) hint = 'PRESS ENTER FOR THE MENU';
        else if (this.winner === this.p1) hint = 'PRESS ENTER FOR THE NEXT RIVAL';
        else hint = 'PRESS ENTER TO CONTINUE';
      } else if (this.matchMode === 'tutorial') {
        hint = 'PRESS ENTER FOR THE MENU';
      }
      drawText(g, hint, W / 2, 402, {
        color: C.text,
        align: 'center',
        scale: 2,
      });
    }
    drawText(g, 'ESC: MENU', W / 2, 428, {
      color: C.dim2,
      align: 'center',
      scale: 1,
    });
  }
}

export function startGame() {
  installAudio();
  const canvas = document.getElementById('game');
  const game = new Game(canvas);
  window.game = game;
  game.boot().then(() => {
    let last = performance.now();
    let acc = 0;
    let dropped = 0;
    const step = 1000 / 60;
    // Small timing jitter on a 60 Hz screen must not add or lose a step.
    const jitter = 1;
    // A tab switch makes the clock jump, so start a fresh frame on return.
    const resetClock = () => {
      last = performance.now();
      acc = 0;
    };
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) resetClock();
    });
    window.addEventListener('focus', resetClock);

    const loop = (now) => {
      const t0 = performance.now();
      try {
        acc += Math.min(250, now - last);
        last = now;
        let steps = 0;
        while (!game.paused && acc + jitter >= step && steps < 5) {
          game.beginStep();
          game.update();
          acc -= step;
          steps++;
        }
        // Still behind after the step limit? Throw the extra steps away
        // instead of running them back to back on the next frame.
        if (acc >= step) {
          const skip = Math.floor(acc / step);
          dropped += skip;
          acc -= skip * step;
        }
        if (game.paused) acc = 0;
        // Blend factor: 0 draws the older step, 1 the newer one.
        game.alpha = game.paused ? 1 : clamp(acc / step, 0, 1);
        game.render();
        const ms = performance.now() - t0;
        const perf = game.perf;
        perf.frameMs = ms;
        perf.avgMs = perf.avgMs ? perf.avgMs * 0.9 + ms * 0.1 : ms;
        perf.steps = steps;
        perf.dropped = dropped;
        perf.alpha = game.alpha;
      } catch (err) {
        // Keep the canvas alive and surface the failure instead of freezing.
        game.error = String((err && err.stack) || err);
        if (!game.errorLogged) {
          game.errorLogged = true;
          console.error('[mannequin]', err);
        }
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
}
