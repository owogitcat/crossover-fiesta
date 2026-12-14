// Registry of shot-timeline cinematics.
//
// A character's pack picks one with `cinematicVariant`. The value is either the
// shot id ("fantasy-seal"), or "classic" to keep the hand-written path in
// cinematic.js. A character with no setting plays the default shot for its
// level 3 when one exists.

import { REIMU_SP3 } from '../cinematics/reimu-sp3.js';
import { MARISA_SP3 } from '../cinematics/marisa-sp3.js';

const SHOTS = {
  'reimu-sp3': REIMU_SP3,
  'fantasy-seal': REIMU_SP3,
  'marisa-sp3': MARISA_SP3,
  'final-spark': MARISA_SP3,
};

// The default level 3 per character and move, when the pack says nothing.
const DEFAULT = {
  'reimu:SP3': 'reimu-sp3',
  'marisa:SP3': 'marisa-sp3',
};

// The debug replay list. A replay starts the shot with the current fighters.
export const REPLAYS = [
  { id: 'reimu-sp3', label: 'REIMU SP3  FANTASY SEAL' },
  { id: 'marisa-sp3', label: 'MARISA SP3  FINAL SPARK' },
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
