// Registry of shot-timeline cinematics.
//
// A character's pack picks one with `cinematicVariant`. The value is either the
// shot id ("fantasy-seal"), or "classic" to keep the hand-written path in
// cinematic.js. A character with no setting plays the default shot for its
// level 3 when one exists.

import { REIMU_SP3 } from '../cinematics/reimu-sp3.js';
import { MARISA_SP3 } from '../cinematics/marisa-sp3.js';
import { CIRNO_SP3 } from '../cinematics/cirno-sp3.js';
import { ALICE_SP3 } from '../cinematics/alice-sp3.js';
import { YOUMU_SP3 } from '../cinematics/youmu-sp3.js';
import { MEILING_SP3 } from '../cinematics/meiling-sp3.js';
import { YUUKA_SP3 } from '../cinematics/yuuka-sp3.js';
import { REISEN_SP3 } from '../cinematics/reisen-sp3.js';
import { MOKOU_SP3, MOKOU_SP3_PHOENIX } from '../cinematics/mokou-sp3.js';
import { APPLEJACK_SP3 } from '../cinematics/applejack-sp3.js';

const SHOTS = {
  'reimu-sp3': REIMU_SP3,
  'fantasy-seal': REIMU_SP3,
  'marisa-sp3': MARISA_SP3,
  'final-spark': MARISA_SP3,
  'cirno-sp3': CIRNO_SP3,
  'perfect-freeze': CIRNO_SP3,
  'alice-sp3': ALICE_SP3,
  'marionette-judgment': ALICE_SP3,
  'youmu-sp3': YOUMU_SP3,
  'hundred-petals': YOUMU_SP3,
  'meiling-sp3': MEILING_SP3,
  'rainbow-dragon-fist': MEILING_SP3,
  'yuuka-sp3': YUUKA_SP3,
  'garden-party': YUUKA_SP3,
  'reisen-sp3': REISEN_SP3,
  'lunatic-red-eyes': REISEN_SP3,
  'mokou-sp3': MOKOU_SP3,
  'undying-flame': MOKOU_SP3,
  'mokou-sp3-phoenix': MOKOU_SP3_PHOENIX,
  'undying-phoenix': MOKOU_SP3_PHOENIX,
  'applejack-sp3': APPLEJACK_SP3,
  'sweet-apple-acres': APPLEJACK_SP3,
};

// The default level 3 per character and move, when the pack says nothing.
const DEFAULT = {
  'reimu:SP3': 'reimu-sp3',
  'marisa:SP3': 'marisa-sp3',
  'cirno:SP3': 'cirno-sp3',
  'alice:SP3': 'alice-sp3',
  'youmu:SP3': 'youmu-sp3',
  'meiling:SP3': 'meiling-sp3',
  'yuuka:SP3': 'yuuka-sp3',
  'reisen:SP3': 'reisen-sp3',
  'mokou:SP3': 'mokou-sp3',
  'applejack:SP3': 'applejack-sp3',
};

// The debug replay list. A replay starts the shot with the current fighters.
export const REPLAYS = [
  { id: 'reimu-sp3', label: 'REIMU SP3  FANTASY SEAL' },
  { id: 'marisa-sp3', label: 'MARISA SP3  FINAL SPARK' },
  { id: 'cirno-sp3', label: 'CIRNO SP3  PERFECT FREEZE' },
  { id: 'alice-sp3', label: 'ALICE SP3  MARIONETTE JUDGMENT' },
  { id: 'youmu-sp3', label: 'YOUMU SP3  HUNDRED PETALS, ONE CUT' },
  { id: 'meiling-sp3', label: 'MEILING SP3  RAINBOW DRAGON FIST' },
  { id: 'yuuka-sp3', label: 'YUUKA SP3  GARDEN PARTY' },
  { id: 'reisen-sp3', label: 'REISEN SP3  LUNATIC RED EYES' },
  { id: 'mokou-sp3', label: 'MOKOU SP3  UNDYING FLAME' },
  { id: 'mokou-sp3-phoenix', label: 'MOKOU SP3  UNDYING PHOENIX' },
  { id: 'applejack-sp3', label: 'APPLEJACK SP3  SWEET APPLE ACRES STAMPEDE' },
];

export function getShot(id) {
  return (id && SHOTS[id]) || null;
}

export function shotFor(characterId, moveId, variant) {
  if (variant === 'classic') return null;
  if (variant && SHOTS[variant]) return SHOTS[variant];
  return SHOTS[DEFAULT[characterId + ':' + moveId]] || null;
}

export function shotIds() {
  return Array.from(new Set(Object.keys(SHOTS)));
}
