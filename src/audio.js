// Sound. Menu blips are small generated tones; fight sounds are the wav files
// in /sounds. Browsers only allow audio after a key press, so the context
// starts on the first key down and stays quiet before that.

let ctx = null;
let master = null;
let sampleBus = null;
let voiceBus = null;
let muted = false;
let musicOn = true;

function ac() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    ctx = new AC();
  } catch (err) {
    // Some browsers refuse the context outright; stay silent, do not throw.
    console.warn('[audio] no audio context:', err);
    return null;
  }
  master = ctx.createGain();
  master.gain.value = 0.22;
  master.connect(ctx.destination);
  sampleBus = ctx.createGain();
  sampleBus.gain.value = 0.55;
  sampleBus.connect(ctx.destination);
  // Recorded lines sit above the fight sounds: a line the player cannot hear
  // is not worth loading.
  voiceBus = ctx.createGain();
  voiceBus.gain.value = 0.95;
  voiceBus.connect(ctx.destination);
  applyMute();
  return ctx;
}

// The options screen reads this. Every bus and the music go quiet, so no sound
// slips by.
function applyMute() {
  if (master) master.gain.value = muted ? 0 : 0.22;
  if (sampleBus) sampleBus.gain.value = muted ? 0 : 0.55;
  if (voiceBus) voiceBus.gain.value = muted ? 0 : 0.95;
  musicVolume();
}

export function setMuted(on) {
  muted = !!on;
  applyMute();
}

// Music has its own switch, so the sound effects can stay on without it.
export function setMusic(on) {
  musicOn = on !== false;
  musicVolume();
}

function tone(freq, dur, type = 'square', gain = 0.5, slide = 0) {
  const c = ac();
  if (!c || c.state === 'suspended') {
    if (c) c.resume();
    if (!c) return;
  }
  const t0 = c.currentTime;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.linearRampToValueAtTime(freq + slide, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g);
  g.connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

// ------------------------------------------------------------------ samples
// The file names come from the sound pack, so they keep their spaces and
// brackets. Each one is encoded when it is fetched.

// A cue may hold one file or a list of takes. A list plays a random take, so
// a string of swings never sounds the same twice.
const SAMPLES = {
  hitL: 'hit_l.wav',
  hitM: 'hit_m.wav',
  hitHPunch: 'hit_h_punch.wav',
  hitHKick: 'hit_h_kick.wav',
  slashL: 'slash_l.wav',
  slashM: 'slash_m.wav',
  slashH: 'slash_h.wav',
  guard: 'guard.wav',
  jump: 'jump_normal.wav',
  jumpAir: 'jump_air.wav',
  jumpSp: 'jump_sp.wav',
  blow: 'blow.wav',
  energy: 'energy.wav',
  elec: 'elec.wav',
  expL: 'exp_l.wav',
  expH: 'exp_h.wav',
  grab: 'grab.wav',

  // Air swings. Light jabs are short and bright, heavy blows are long and low,
  // spins carry a wide woosh and a cast or grab rustles cloth.
  whooshL: [
    'whoosh_hi_short01.wav',
    'whoosh_hi_short02.wav',
    'whoosh_hi_short03.wav',
    'whoosh_hi_short04.wav',
    'whoosh_hi_short05.wav',
  ],
  whooshM: [
    'whoosh_low_short01.wav',
    'whoosh_low_short02.wav',
    'whoosh_low_short03.wav',
    'whoosh_low_short04.wav',
    'whoosh_low_short05.wav',
  ],
  whooshH: [
    'whoosh_lo_long01.wav',
    'whoosh_lo_long02.wav',
    'whoosh_lo_long03.wav',
    'whoosh_lo_long04.wav',
    'whoosh_lo_long05.wav',
  ],
  whooshSpin: ['whoosh_spin01.wav', 'whoosh_spin02.wav', 'whoosh_spin03.wav'],
  whooshLow: [
    'whoosh_duck01.wav',
    'whoosh_duck02.wav',
    'whoosh_duck03.wav',
    'whoosh_duck04.wav',
  ],
  whooshCloth: [
    'whoosh_cloth_sh01.wav',
    'whoosh_cloth_sh02.wav',
    'whoosh_cloth_sh03.wav',
  ],
};

// One file or a list of takes, always returned as a list.
function takesOf(entry) {
  if (!entry) return [];
  return Array.isArray(entry) ? entry : [entry];
}

function oneTake(entry) {
  const list = takesOf(entry);
  return list.length ? list[Math.floor(Math.random() * list.length)] : null;
}

// A pack may put a `sound` map in character.json. Each key is a cue name
// above; a cue the pack leaves out uses the shared file.
function packCue(name, who) {
  const pack = who && who.char && who.char.sound;
  return (pack && pack[name]) || null;
}

const buffers = new Map();
const loading = new Set();
const failed = new Set();

// Every file name is encoded, so a pack may use spaces, brackets or Japanese.
function encodePath(path) {
  return String(path).split('/').map(encodeURIComponent).join('/');
}

function soundUrl(file) {
  return 'sounds/' + encodePath(file);
}

// A voice line lives in the pack folder, not in /sounds.
function voiceUrl(char, file) {
  const dir = (char && char.packDir) || 'characters/' + encodeURIComponent(char.id) + '/';
  return dir + encodePath(file);
}

function loadUrl(url) {
  if (!url || buffers.has(url) || loading.has(url) || failed.has(url)) return;
  const c = ac();
  if (!c) return;
  loading.add(url);
  fetch(url)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('sound ' + url))))
    .then((data) => new Promise((res, rej) => c.decodeAudioData(data, res, rej)))
    .then((buf) => buffers.set(url, buf))
    .catch(() => failed.add(url))
    .finally(() => loading.delete(url));
}

function load(file) {
  for (const take of takesOf(file)) loadUrl(soundUrl(take));
}

function playUrl(url, { vol = 0.5, rate = 1, bus = null } = {}) {
  const c = ac();
  if (!c) return;
  if (c.state === 'suspended') c.resume();
  if (!url) return;
  const buf = buffers.get(url);
  if (!buf) {
    loadUrl(url);
    return;
  }
  const src = c.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rate;
  const g = c.createGain();
  g.gain.value = vol;
  src.connect(g);
  g.connect(bus || sampleBus);
  src.start();
}

function playTake(entry, { vol = 0.5, rate = 1 } = {}) {
  const take = oneTake(entry);
  if (!take) return;
  playUrl(soundUrl(take), { vol, rate });
}

// Hit sound mix: `both` plays the pack cue and the shared hit sample together,
// `pack` plays the pack cue only, `regular` plays the shared sample only. A
// player setting overrides the pack; empty follows the pack.
let hitSoundMode = '';
const HIT_MODES = ['both', 'pack', 'regular'];
export function setHitSoundMode(mode) {
  hitSoundMode = HIT_MODES.includes(mode) ? mode : '';
}
function hitModeFor(who) {
  if (hitSoundMode) return hitSoundMode;
  const mix = who && who.char && who.char.hitSoundMix;
  return HIT_MODES.includes(mix) ? mix : 'pack';
}

// A pack may make all of its own cues louder with a soundGain multiplier.
function packGain(who) {
  const g = Number(who && who.char && who.char.soundGain);
  return Number.isFinite(g) && g > 0 ? Math.min(g, 4) : 1;
}

function play(name, { vol = 0.5, rate = 1 } = {}, who = null) {
  const own = packCue(name, who);
  const shared = SAMPLES[name];
  if (own) {
    const ownVol = vol * packGain(who);
    if (shared && HIT_CUES.has(name)) {
      const mode = hitModeFor(who);
      if (mode === 'both') {
        playTake(own, { vol: ownVol, rate });
        playTake(shared, { vol: vol * 0.85, rate });
        return;
      }
      if (mode === 'regular') {
        playTake(shared, { vol, rate });
        return;
      }
    }
    playTake(own, { vol: ownVol, rate });
    return;
  }
  playTake(shared, { vol, rate });
}

// Load every shared fight sample once the player has pressed a key.
export function preloadSamples() {
  for (const entry of Object.values(SAMPLES)) load(entry);
}

// Load the cues one pack names, plus its recorded lines. A pack without a
// sound map or a voice map loads nothing.
export function preloadPack(char) {
  const pack = char && char.sound;
  if (pack) for (const file of Object.values(pack)) load(file);
  const voice = char && char.voice;
  // A cue may hold one file or a list of takes.
  if (char && voice) {
    for (const entry of Object.values(voice)) {
      for (const file of Array.isArray(entry) ? entry : [entry]) loadUrl(voiceUrl(char, file));
    }
  }
}

// A hit sound for a move style. The damage picks how heavy it sounds.
const HIT_TABLE = {
  punch: ['hitL', 'hitM', 'hitHPunch'],
  airPunch: ['hitL', 'hitM', 'hitHPunch'],
  punchHeavy: ['hitM', 'hitHPunch', 'hitHPunch'],
  kick: ['hitM', 'hitHKick', 'hitHKick'],
  airKick: ['hitM', 'hitHKick', 'hitHKick'],
  low: ['hitL', 'hitM', 'hitHKick'],
  launcher: ['blow', 'blow', 'blow'],
  dive: ['hitHKick', 'hitHKick', 'hitHKick'],
  cast: ['energy', 'energy', 'expL'],
  dp: ['energy', 'elec', 'expL'],
  rush: ['hitM', 'hitHPunch', 'hitHPunch'],
  burst: ['expL', 'expL', 'expH'],
  super1: ['expL', 'expL', 'expH'],
  super2: ['expL', 'expH', 'expH'],
  super3: ['expH', 'expH', 'expH'],
};

// Cues that count as hit sounds, so a pack can layer them with the shared ones.
const HIT_CUES = new Set(Object.values(HIT_TABLE).flat());

// Which whoosh a move style gets, and how loud. The value is [cue, volume].
// A style that is not here makes no swing noise: a super or a burst brings its
// own blast.
const SWING = {
  punch: ['whooshL', 0.30],
  airPunch: ['whooshL', 0.26],
  low: ['whooshLow', 0.30],
  kick: ['whooshM', 0.34],
  airKick: ['whooshM', 0.30],
  punchHeavy: ['whooshH', 0.40],
  launcher: ['whooshH', 0.42],
  dp: ['whooshH', 0.36],
  dive: ['whooshSpin', 0.38],
  rush: ['whooshSpin', 0.34],
  cast: ['whooshCloth', 0.24],
  grab: ['whooshCloth', 0.30],
};

// The last line played, so a repeated cue cannot stack on itself.
const lastVoice = { key: '', at: 0, file: '' };

export const sfx = {
  move() {
    tone(520, 0.05, 'square', 0.28);
  },
  confirm() {
    tone(660, 0.07, 'square', 0.4);
    setTimeout(() => tone(990, 0.1, 'square', 0.34), 55);
  },
  back() {
    tone(300, 0.08, 'square', 0.3, -80);
  },
  deny() {
    tone(150, 0.14, 'sawtooth', 0.22);
  },
  lock() {
    tone(880, 0.06, 'square', 0.36);
    setTimeout(() => tone(1320, 0.12, 'square', 0.3), 50);
    setTimeout(() => tone(1760, 0.16, 'triangle', 0.24), 120);
  },
  hit() {
    tone(180, 0.05, 'square', 0.25, -60);
  },

  // Doll cues. They are generated tones, so a pack needs no extra files. A
  // music box calls a doll, a tick marks its swing and its wound, and a short
  // fall marks the moment the doll breaks.
  dollCall() {
    tone(880, 0.06, 'triangle', 0.26);
    setTimeout(() => tone(1320, 0.1, 'triangle', 0.22), 60);
  },
  dollSend() {
    tone(740, 0.05, 'square', 0.15, 130);
  },
  dollStrike() {
    tone(320, 0.06, 'square', 0.18, -120);
  },
  dollHit() {
    tone(210, 0.05, 'square', 0.22, -70);
    tone(1240, 0.03, 'triangle', 0.12);
  },
  dollBreak() {
    tone(880, 0.08, 'triangle', 0.26, -220);
    setTimeout(() => tone(560, 0.1, 'triangle', 0.22, -140), 70);
    setTimeout(() => tone(300, 0.16, 'sawtooth', 0.17, -80), 150);
  },

  // Fight sounds. `who` is the fighter that owns the sound, so a pack can
  // bring its own cues.
  hitSound(style, dmg, who) {
    const tier = dmg >= 70 ? 2 : dmg >= 40 ? 1 : 0;
    const row = HIT_TABLE[style] || HIT_TABLE.punch;
    play(row[tier], { vol: 0.42 + tier * 0.06, rate: 0.96 + Math.random() * 0.08 }, who);
  },
  guard(who) {
    play('guard', { vol: 0.5, rate: 0.97 + Math.random() * 0.06 }, who);
  },
  jump(kind, who) {
    play(kind === 'sp' ? 'jumpSp' : kind === 'air' ? 'jumpAir' : 'jump', { vol: 0.38 }, who);
  },
  launch(who) {
    play('blow', { vol: 0.55 }, who);
  },

  // The air a swinging limb or body makes. Every attack that moves through the
  // air calls this once, on its first frame. A style with no swing stays quiet.
  swing(style, who) {
    const row = SWING[style];
    if (!row) return;
    play(row[0], { vol: row[1], rate: 0.94 + Math.random() * 0.12 }, who);
  },
  special(kind, who) {
    play(kind || 'energy', { vol: 0.5 }, who);
  },

  // A recorded line from the pack folder. The keys are move ids (236S, SP1...)
  // plus intro, win, lose and hurt. A cue the pack does not carry is silent.
  voice(cue, who, { vol = 0.95, rate = 1 } = {}) {
    const map = who && who.char && who.char.voice;
    const entry = map && map[cue];
    if (!entry) return false;
    // A cue may list several takes. Pick one, but never the take just played.
    let file = entry;
    if (Array.isArray(entry)) {
      const pool = entry.length > 1 ? entry.filter((f) => f !== lastVoice.file) : entry;
      file = pool[Math.floor(Math.random() * pool.length)];
    }
    // The same line twice in a row would double up. Wait a moment first.
    const key = who.char.id + ':' + cue;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (lastVoice.key === key && now - lastVoice.at < 260) return false;
    lastVoice.key = key;
    lastVoice.at = now;
    lastVoice.file = file;
    playUrl(voiceUrl(who.char, file), { vol, rate, bus: voiceBus });
    return true;
  },
  ko(who) {
    play('expH', { vol: 0.7 }, who);
    play('blow', { vol: 0.5, rate: 0.9 }, who);
  },
};

// ------------------------------------------------------------------ music
// One looped track at a time, played by an audio element so a long file
// streams instead of loading whole. A screen may offer a few tracks; one is
// picked each time the screen opens.

const MUSIC = {
  // Title and menu screens. Two tracks each, so a return visit sounds fresh.
  title: ['stars-and-stage.mp3', 'radiant-emerald.mp3'],
  menu: ['wabi-sabi.mp3', 'wiping-all-out.mp3'],
  select: ['not-a-little-girl.mp3', 'break-out.mp3'],

  // One theme per stage. The stage select and result screens use these
  // too, so no track is kept for a screen of its own.
  forest: ['dance.mp3', 'beats-in-my-heart.mp3'],
  sky: ['mass-destruction.mp3'],
  bamboo: ['diosa-del-sol.mp3'],
  shrine: ['precious-heart.mp3'],
  lake: ['sun.mp3', 'ice-cream.mp3'],
  library: ['love-tree.mp3'],
  hub: ['break-out.mp3', 'stars-and-stage.mp3'],
  ponyville: ['radiant-emerald.mp3'],
  training: ['dojo-1st.mp3'],
};

// Music sits under the fight sounds, and drops lower while a menu is open.
const MUSIC_VOL = 0.3;
const MUSIC_DUCK = 0.1;

let musicEl = null;
let musicKey = '';
let musicDuck = false;

function musicVolume() {
  if (!musicEl) return;
  musicEl.volume = muted || !musicOn ? 0 : musicDuck ? MUSIC_DUCK : MUSIC_VOL;
}

// A browser blocks sound until the player touches the page. A rejected play
// is kept until the next gesture, which retries it.
function startMusic() {
  if (!musicEl) return;
  const p = musicEl.play();
  if (p && p.catch) p.catch(() => {});
}

export function playMusic(key) {
  const list = MUSIC[key];
  if (!list || !list.length) return false;
  if (key === musicKey && musicEl) return true;
  musicKey = key;
  const file = list.length === 1 ? list[0] : list[Math.floor(Math.random() * list.length)];
  if (musicEl) {
    musicEl.pause();
    musicEl.removeAttribute('src');
    musicEl.load();
  }
  const el = new Audio('music/' + file);
  el.loop = true;
  el.preload = 'auto';
  musicEl = el;
  musicVolume();
  startMusic();
  return true;
}

// Lower the music without stopping it, for a pause or a round intro.
export function duckMusic(on) {
  musicDuck = !!on;
  musicVolume();
}

export function stopMusic() {
  if (musicEl) {
    musicEl.pause();
    musicEl.removeAttribute('src');
    musicEl.load();
  }
  musicEl = null;
  musicKey = '';
}

// Call once at boot. The first key press wakes the audio context.
export function installAudio() {
  const wake = () => {
    const c = ac();
    if (c && c.state === 'suspended') c.resume();
    preloadSamples();
    // The fighters already exist at boot, so their packs load now too.
    if (window.game) {
      preloadPack(window.game.p1 && window.game.p1.char);
      preloadPack(window.game.p2 && window.game.p2.char);
    }
    startMusic();
    window.removeEventListener('keydown', wake);
    window.removeEventListener('pointerdown', wake);
  };
  window.addEventListener('keydown', wake);
  window.addEventListener('pointerdown', wake);
}
