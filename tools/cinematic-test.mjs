// Headless test for the shot-timeline player.
// Run: node tools/cinematic-test.mjs
//
// It plays every registered shot file with stub fighters and a stub renderer,
// then checks the total damage, the final state, and the camera on every frame.

import { REIMU_SP3 } from '../src/cinematics/reimu-sp3.js';
import { MARISA_SP3 } from '../src/cinematics/marisa-sp3.js';
import { CIRNO_SP3 } from '../src/cinematics/cirno-sp3.js';
import { ALICE_SP3 } from '../src/cinematics/alice-sp3.js';
import { APPLEJACK_SP3 } from '../src/cinematics/applejack-sp3.js';
import { ShotPlayer } from '../src/cinematic/player.js';
import { shotFor, getShot, shotIds, REPLAYS } from '../src/cinematic/shots.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { validateShot } from '../src/cinematic/schema.js';
import { STAGE_W, WALL, TUNE } from '../src/config.js';

const DATA = [REIMU_SP3, MARISA_SP3, CIRNO_SP3, ALICE_SP3, APPLEJACK_SP3];

let failed = 0;
function check(name, ok, detail) {
  if (ok) console.log('PASS  ' + name);
  else {
    failed++;
    console.log('FAIL  ' + name + (detail ? '  ->  ' + detail : ''));
  }
}

const noop = () => {};
const vfx = new Proxy({}, { get: () => noop });
const voiced = [];
const sfx = { hitSound: noop, special: noop, voice: (cue) => voiced.push(cue) };

function makeGame() {
  const game = {
    camera: {
      x: 640,
      y: 0,
      yOffset: 0,
      zoom: 1.1,
      free: false,
      shakeAmp: 0,
      shakeTimer: 0,
      shake() {
        this.lastShake = 0;
      },
    },
    vfx,
    hitTotal: 0,
    registerHit(attacker, defender, dmg) {
      this.hitTotal += dmg;
    },
    hud: { clearSubtitle: noop },
    setBanner: noop,
  };
  return game;
}

function fighter(side, x, facing, charId) {
  return {
    side,
    x,
    y: 0,
    facing,
    health: 1000,
    state: 'idle',
    stateFrame: 0,
    stun: 0,
    flash: 0,
    vx: 0,
    vy: 0,
    inputEnabled: true,
    animOverride: null,
    freezeImmune: 0,
    move: null,
    grounded: true,
    char: { id: charId, cinematicScale: 1 },
    setAnim(name, frame) {
      this.anim = name;
      this.animFrame = frame;
    },
    knockOut() {
      this.state = 'ko';
    },
  };
}

function run(data) {
  const tag = data.id;
  voiced.length = 0;

  // 1. The data must pass its own schema.
  const v = validateShot(data);
  check(`${tag}: schema validates`, v.ok, v.errors.join('; '));
  check(`${tag}: the hit list adds up to ${data.damage}`, v.total === data.damage, 'total ' + v.total);
  check(
    `${tag}: level 3 costs 3 bars`,
    data.cost === 3 && TUNE.superCost[data.level] === 300,
    'cost ' + data.cost
  );

  // 2. Play every frame.
  const game = makeGame();
  const a = fighter('p1', data.staging.attacker.x, 1, data.character);
  const d = fighter('p2', data.staging.defender.x, -1, data.character === 'reimu' ? 'marisa' : 'reimu');
  const p = new ShotPlayer(game, a, d, data, { sfx });

  let breaches = 0;
  let firstBreach = '';
  const shotsSeen = new Set();
  for (let f = 1; f <= p.frames; f++) {
    p.update(f);
    const shot = p.shotAt(f - 1);
    shotsSeen.add(shot.id);
    const r = shot.camera.range || data.cameraLimits;
    const cam = game.camera;
    const badX = cam.x < r.x[0] - 1e-6 || cam.x > r.x[1] + 1e-6;
    const badY = cam.yOffset < r.y[0] - 1e-6 || cam.yOffset > r.y[1] + 1e-6;
    const badZ = cam.zoom < r.zoom[0] - 1e-6 || cam.zoom > r.zoom[1] + 1e-6;
    const badGlobal =
      cam.x < 0 || cam.x > STAGE_W || cam.yOffset < -80 || cam.yOffset > 400 || cam.zoom < 0.9 || cam.zoom > 8;
    if (badX || badY || badZ || badGlobal) {
      breaches++;
      if (!firstBreach) {
        firstBreach = `frame ${f} shot ${shot.id} x ${cam.x.toFixed(1)} y ${cam.yOffset.toFixed(1)} z ${cam.zoom.toFixed(2)}`;
      }
    }
  }
  check(`${tag}: no frame leaves the camera range`, breaches === 0, `${breaches} frames, first ${firstBreach}`);
  check(`${tag}: every shot plays`, shotsSeen.size === data.shots.length, [...shotsSeen].join(', '));

  // 3. Damage.
  const expected = data.hits.reduce((n, h) => n + h.dmg, 0);
  check(`${tag}: damage is ${data.damage}`, p.damage === data.damage, 'player ' + p.damage);
  check(`${tag}: the foe lost exactly ${expected}`, d.health === 1000 - expected, 'health ' + d.health);
  check(`${tag}: the hits reached the hit counter`, game.hitTotal === expected, 'registerHit ' + game.hitTotal);
  check(`${tag}: every hit landed once`, p.hits === data.hits.length, 'hits ' + p.hits);
  check(`${tag}: the attacker took no damage`, a.health === 1000, 'health ' + a.health);

  // 4. Final state.
  const end = p.endState();
  // Voice lines are `subtitle` events with a stable voice id for later audio.
  const subs = (data.events || []).filter((e) => e && e.type === 'subtitle');
  if (data.character === 'cirno') {
    const wanted = [
      "I'M THE STRONGEST! I'LL PROVE IT!",
      'PERFECT... PERFECT...',
      'PERFECT FREEZE!',
      'SEE? THIS IS WHAT I CALL GENIUS.',
      'TAKE THAT!',
      "I'M A GENIUS!",
    ];
    check(
      `${tag}: six subtitle events, each with a voice id`,
      subs.length === 6 && subs.every((e) => typeof e.voice === 'string' && e.voice.length > 0),
      'events ' + subs.length
    );
    check(
      `${tag}: every voice line is word for word`,
      subs.length === wanted.length && wanted.every((t, i) => subs[i].text === t),
      subs.map((e) => e.text).join(' | ')
    );
    check(
      `${tag}: the foe gets a freeze immunity window`,
      data.freezeImmune >= 180 && end.defender.freezeImmune === data.freezeImmune,
      'immune ' + end.defender.freezeImmune
    );
  }
  if (data.character === 'applejack') {
    const wanted = [
      'WE CAN DO THIS THE EASY WAY, OR THE FARM WAY.',
      'HERE COMES THE HARVEST!',
      "ALL IN A DAY'S WORK.",
    ];
    const wantedIds = ['aj-sp3-1', 'aj-sp3-2', 'aj-sp3-3'];
    check(`${tag}: about 280 frames`, data.frames === 280, 'frames ' + data.frames);
    check(
      `${tag}: three subtitle events, each with a stored voice id`,
      subs.length === 3 && subs.every((e, i) => e.voice === wantedIds[i]),
      subs.map((e) => e.voice).join(', ')
    );
    check(
      `${tag}: every voice line is word for word`,
      subs.length === wanted.length && wanted.every((t, i) => subs[i].text === t),
      subs.map((e) => e.text).join(' | ')
    );
    check(
      `${tag}: the three recorded lines play through sfx.voice`,
      data.voiceLines === true && voiced.join(',') === wantedIds.join(','),
      'voiced ' + voiced.join(',')
    );
    const shot3 = data.shots.find((s) => s.from === 90 && s.to === 170);
    const shot5 = data.shots.find((s) => s.from === 230 && s.to === 280);
    const rainHits = data.hits.filter((h) => h.at >= 90 && h.at < 170);
    const stampHits = data.hits.filter((h) => h.at >= 230 && h.at < 280);
    check(
      `${tag}: the shot list runs 0-40, 40-90, 90-170, 170-230, 230-280`,
      data.shots.length === 5 &&
        data.shots.map((s) => `${s.from}-${s.to}`).join(' ') === '0-40 40-90 90-170 170-230 230-280',
      data.shots.map((s) => `${s.from}-${s.to}`).join(' ')
    );
    check(
      `${tag}: four apple-rain hits in shot 3 and one stampede hit in shot 5`,
      !!shot3 && !!shot5 && rainHits.length === 4 && stampHits.length === 1,
      `shot3 ${rainHits.length}, shot5 ${stampHits.length}`
    );
    check(
      `${tag}: 4 x 45 + 120 = 300 with the knockdown on the stampede`,
      rainHits.every((h) => h.dmg === 45) && stampHits[0].dmg === 120 && stampHits[0].big === true,
      rainHits.map((h) => h.dmg).join('+') + '+' + stampHits.map((h) => h.dmg).join('+')
    );
    check(
      `${tag}: the move-name cut-in (first 40 frames) covers shot 1`,
      data.name === 'SWEET APPLE ACRES STAMPEDE' && data.shots[0].from === 0 && data.shots[0].to === 40,
      `${data.name} / ${data.shots[0].from}-${data.shots[0].to}`
    );
    check(
      `${tag}: letterbox bars and a 10-frame freeze frame are set`,
      (data.bars === undefined || data.bars > 0) && shot5.holdAt === 252 && shot5.holdLen === 10,
      `bars ${data.bars}, hold ${shot5.holdAt}+${shot5.holdLen}`
    );
  }
  if (data.character === 'alice') {
    const wanted = [
      'THE CURTAIN RISES.',
      'MY LITTLE ACTORS, TAKE YOUR PLACES.',
      'NOW. DANCE FOR ME.',
      'ONE STEP LEFT. ONE STEP RIGHT. AND THE FINAL BOW.',
      '...AND SO, THE END.',
      'THANK YOU FOR YOUR ATTENTION.',
    ];
    check(
      `${tag}: six subtitle events, each with a voice id`,
      subs.length === 6 && subs.every((e) => typeof e.voice === 'string' && e.voice.length > 0),
      'events ' + subs.length
    );
    check(
      `${tag}: every voice line is word for word`,
      subs.length === wanted.length && wanted.every((t, i) => subs[i].text === t),
      subs.map((e) => e.text).join(' | ')
    );
    const dance = data.hits.filter((h) => h.at >= 170 && h.at < 250);
    const finale = data.hits.filter((h) => h.at >= 250 && h.at < 300);
    check(
      `${tag}: seven doll strikes in the dance and three firework hits`,
      dance.length === 7 && finale.length === 3,
      `dance ${dance.length}, finale ${finale.length}`
    );
    check(
      `${tag}: the knockdown falls on the last firework`,
      data.hits[data.hits.length - 1].big === true && data.hits[data.hits.length - 1].at >= 250 && data.hits[data.hits.length - 1].at < 300,
      'at ' + data.hits[data.hits.length - 1].at
    );
  }
  check(
    `${tag}: the foe ends in a knockdown`,
    d.state === 'knockdown' && end.defender.state === 'knockdown',
    d.state
  );
  check(`${tag}: the knockdown has stun`, d.stun === TUNE.knockdownStun, 'stun ' + d.stun);
  check(`${tag}: the attacker ends idle`, end.attacker.state === 'idle', end.attacker.state);
  check(
    `${tag}: both end grounded inside the walls`,
    end.attacker.y === 0 &&
      end.defender.y === 0 &&
      end.attacker.x >= WALL + 30 &&
      end.attacker.x <= STAGE_W - WALL - 30 &&
      end.defender.x >= WALL + 30 &&
      end.defender.x <= STAGE_W - WALL - 30,
    `${end.attacker.x} / ${end.defender.x}`
  );

  // 5. The knockdown must fall on the last hit.
  const last = data.hits[data.hits.length - 1];
  check(`${tag}: the last hit is the big one`, last.big === true, 'at ' + last.at);
}

for (const data of DATA) run(data);

// The Applejack SP3 wiring: the shot is registered, picked by variant, listed in
// the debug replays, and every subtitle voice id exists in her pack.
const ajShot = getShot('applejack-sp3');
check('applejack-sp3: registered in SHOTS under its id', ajShot === APPLEJACK_SP3, String(!!ajShot));
check(
  'applejack-sp3: shotFor(applejack, SP3, applejack-sp3) picks it',
  shotFor('applejack', 'SP3', 'applejack-sp3') === APPLEJACK_SP3 &&
    shotFor('applejack', 'SP3', undefined) === APPLEJACK_SP3,
  'variant lookup failed'
);
check('applejack-sp3: shotIds lists sweet-apple-acres alias', shotIds().includes('sweet-apple-acres'), shotIds().join(', '));
check(
  'applejack-sp3: a debug replay entry exists',
  REPLAYS.some((r) => r && r.id === 'applejack-sp3' && /APPLEJACK SP3/.test(r.label || '')),
  JSON.stringify(REPLAYS.filter((r) => /applejack/.test(r && r.id)))
);
try {
  const packPath = fileURLToPath(new URL('../characters/applejack/character.json', import.meta.url));
  const pack = JSON.parse(readFileSync(packPath, 'utf8'));
  const ids = (APPLEJACK_SP3.events || []).filter((e) => e.type === 'subtitle').map((e) => e.voice);
  check(
    'applejack-sp3: every stored voice id exists in the pack voice map',
    ids.every((id) => Array.isArray(pack.voice && pack.voice[id]) && pack.voice[id].length > 0),
    ids.join(', ')
  );
} catch (err) {
  check('applejack-sp3: her character pack can be read for voice ids', false, String(err && err.message));
}

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
