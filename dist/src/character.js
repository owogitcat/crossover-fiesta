// Character definitions + asset pack loading.
//
// Drop a Touhou pack into characters/touhou/<id>/ (or another pack into
// characters/<id>/) with a character.json and either a sprite sheet or an
// animated GIF. The game slices it and swaps the procedural mannequin for it.
// If nothing is found, the mannequin is drawn with code.

import { buildMoveset, MOVE_ORDER, prepareMove } from './moves.js';
import { makeCanvas } from './util.js';

export const MANNEQUIN = {
  id: 'mannequin',
  name: 'MANNEQUIN',
  tag: 'TEMPLATE UNIT 01',
  palette: {
    body: '#f8fafb',
    shade: '#d7dfe5',
    edge: '#3a4046',
    joint: '#aab3ba',
    dark: '#7c868e',
    accent: '#ffd25e',
    ghost: '#c9a6f2',
  },
  // Colour variants for the procedural body. A sprite pack lists its own
  // palettes in character.json instead, as recolour recipes.
  palettes: [
    { name: 'CLASSIC' },
    {
      name: 'ECHO',
      colours: {
        body: '#f7dcd2',
        shade: '#cfa697',
        edge: '#3d201c',
        joint: '#e8b9a6',
        dark: '#8f5646',
        accent: '#ff8a5c',
        ghost: '#ffd0bb',
      },
    },
    {
      name: 'PRISM',
      colours: {
        body: '#d7ecfa',
        shade: '#a8c8de',
        edge: '#1e3044',
        joint: '#b8d6ea',
        dark: '#5f7f9c',
        accent: '#4fc3ff',
        ghost: '#c4e8ff',
      },
    },
    {
      name: 'DUSK',
      colours: {
        body: '#e6d9f7',
        shade: '#b9a6d6',
        edge: '#2b1d3f',
        joint: '#cdbce6',
        dark: '#6d5a8f',
        accent: '#b47cff',
        ghost: '#e0ccff',
      },
    },
  ],
  intro: {
    p1: ['JOINT LIMITS SET. FRAME DATA LOADED.', 'COME. SHOW ME YOUR ROUTE.'],
    p2: ['MIRROR UNIT ONLINE.', 'I WILL MEASURE YOUR TIMING.'],
    win: ['MEASUREMENT COMPLETE.'],
  },
  moves: buildMoveset(),
};

export const CHARACTERS = { mannequin: MANNEQUIN };

// ------------------------------------------------------ recolour palettes
// A pack lists its colour variants in character.json. The first entry is the
// base art. Each other entry is a recolour recipe, so an alt palette needs no
// extra image file:
//   { "name": "ECHO", "rot": 180, "sat": 1, "val": 1 }
//   { "name": "PANSY", "note": "LAVENDER PALETTE", "rot": 330, "sat": 0.9, "val": 1.04 }
//   { "name": "DWARF MAIDEN", "ref": "SNOW WHITE", "sat": 0.12, "val": 1.2 }
// `rot` turns the hue in degrees; `sat` and `val` scale saturation and
// brightness. White cloth, black line work and skin keep their colours.
// `ref` names a character the palette looks like. `note` describes the
// colours of an original palette. The menus show both below the palette name.
// A recipe can also use `keep`, one hue range [from, to] that keeps its base
// colour, and `bands`, a list of hue ranges { from, to, rot, sat, val } that
// each take their own recipe. Hue ranges are in degrees and may wrap past 360,
// for example [330, 20]. Pixels outside every band keep their base colour.
//
// Every sprite pack also gets a CUSTOM palette, edited like a MUGEN palette.
// The base art becomes a table of colour slots: one slot for each distinct
// colour in the sprites. A slot can be set to any RGB colour on its own. The
// recipe keeps a `map` from slot index to the new colour, and a slot without
// an entry keeps its base colour.

const PALETTE_CACHE = new WeakMap();
const TABLE_MAX = 256;

function hsvOf(r, g, b) {
  const rr = r / 255;
  const gg = g / 255;
  const bb = b / 255;
  const max = Math.max(rr, gg, bb);
  const min = Math.min(rr, gg, bb);
  const dv = max - min;
  const v = max;
  const s = max > 0 ? dv / max : 0;
  let h = 0;
  if (dv > 0) {
    if (max === rr) h = ((gg - bb) / dv) % 6;
    else if (max === gg) h = (bb - rr) / dv + 2;
    else h = (rr - gg) / dv + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, s, v];
}

function rgbOf(h, s, v) {
  const hh = (((h % 360) + 360) % 360);
  const c = v * s;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = v - c;
  let rr;
  let gg;
  let bb;
  if (hh < 60) [rr, gg, bb] = [c, x, 0];
  else if (hh < 120) [rr, gg, bb] = [x, c, 0];
  else if (hh < 180) [rr, gg, bb] = [0, c, x];
  else if (hh < 240) [rr, gg, bb] = [0, x, c];
  else if (hh < 300) [rr, gg, bb] = [x, 0, c];
  else [rr, gg, bb] = [c, 0, x];
  return [Math.round((rr + m) * 255), Math.round((gg + m) * 255), Math.round((bb + m) * 255)];
}

// Warm, light, lightly-to-moderately saturated pixels are skin: faces, hands
// and their shadows. Catch the full skin ramp (highlight, midtone, shadow and
// deep outline) so alt palettes never turn faces blue or green.
export function isSkinPixel(h, s, v) {
  if (h < 6 || h > 28) return false;
  if (v < 0.42 || s < 0.04) return false;
  // Bright reds are cloth or ribbon, not skin.
  if (h <= 9 && (s > 0.8 || v < 0.7)) return false;
  if (s <= 0.3) return v >= 0.88 && h >= 10;
  if (s <= 0.55) return v >= 0.8 && h >= 10 && h <= 24;
  if (s <= 0.78) return v >= 0.68 && v <= 0.92 && h >= 8 && h <= 18;
  return v >= 0.42 && v <= 0.62 && h >= 18 && h <= 27;
}

function parseHex(hex) {
  if (typeof hex !== 'string') return null;
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function hexOfRgb(r, g, b) {
  return `#${[r, g, b]
    .map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0'))
    .join('')}`;
}

// Base colour -> new colour for the slots the player has changed.
function customLookup(spec, table) {
  const map = spec && spec.custom && spec.map;
  const lookup = new Map();
  if (!map || typeof map !== 'object') return lookup;
  for (const e of table || []) {
    const rgb = parseHex(map[e.i]);
    if (!rgb) continue;
    if (rgb[0] === e.r && rgb[1] === e.g && rgb[2] === e.b) continue;
    lookup.set((e.r << 16) | (e.g << 8) | e.b, (rgb[0] << 16) | (rgb[1] << 8) | rgb[2]);
  }
  return lookup;
}

// Does hue h (degrees) fall in a range that may wrap past 360?
function hueInRange(h, from, to) {
  const a = (((Number(from) || 0) % 360) + 360) % 360;
  const b = (((Number(to) || 0) % 360) + 360) % 360;
  return a <= b ? h >= a && h <= b : h >= a || h <= b;
}

// Hue ranges from a recipe that keep their base colours. Accepts one range
// [from, to] or a list of them.
function keepRanges(spec) {
  const k = spec && spec.keep;
  if (!k) return null;
  if (Array.isArray(k) && typeof k[0] === 'number') return [k];
  return Array.isArray(k) ? k.filter((r) => Array.isArray(r) && r.length >= 2) : null;
}

function recolourPixels(d, spec, table) {
  if (spec.custom) {
    // MUGEN-style palette swap: each sprite colour takes the colour of its
    // slot, or stays as it is when the slot has no entry.
    const lookup = customLookup(spec, table);
    if (!lookup.size) return;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 16) continue;
      const hit = lookup.get((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
      if (hit === undefined) continue;
      d[i] = (hit >> 16) & 255;
      d[i + 1] = (hit >> 8) & 255;
      d[i + 2] = hit & 255;
    }
    return;
  }
  const baseMin = spec.minSat === undefined ? 0.14 : Number(spec.minSat);
  const rot = Number(spec.rot) || 0;
  const satM = spec.sat === undefined ? 1 : Number(spec.sat);
  const valM = spec.val === undefined ? 1 : Number(spec.val);
  const bands = Array.isArray(spec.bands) ? spec.bands : null;
  const keep = keepRanges(spec);
  if (!rot && satM === 1 && valM === 1 && !spec.skin && !bands && !keep) return;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 16) continue;
    const [h, s, v] = hsvOf(d[i], d[i + 1], d[i + 2]);
    // A kept hue range keeps its base colour (for example green hair).
    if (keep && keep.some(([from, to]) => hueInRange(h, from, to))) continue;
    // A band gives one hue range its own recipe; other hues keep their colour.
    const band = bands ? bands.find((b) => hueInRange(h, b.from, b.to)) : null;
    const rule = band || spec;
    const minSat =
      rule === spec ? baseMin : rule.minSat === undefined ? baseMin : Number(rule.minSat);
    // White cloth, grey metal and black line work stay neutral.
    if (s < minSat || v < 0.1) continue;
    let turn = rule === spec ? rot : Number(rule.rot) || 0;
    let sm = rule === spec ? satM : rule.sat === undefined ? 1 : Number(rule.sat);
    let vm = rule === spec ? valM : rule.val === undefined ? 1 : Number(rule.val);
    if (isSkinPixel(h, s, v)) {
      const sk = spec.skin;
      if (sk === false) {
        // The recipe asked for skin to turn with everything else.
      } else if (sk && typeof sk === 'object') {
        turn = Number(sk.rot) || 0;
        sm = sk.sat === undefined ? 1 : Number(sk.sat);
        vm = sk.val === undefined ? 1 : Number(sk.val);
        if (!turn && sm === 1 && vm === 1) continue;
      } else continue;
    }
    if (!turn && sm === 1 && vm === 1) continue;
    const [r2, g2, b2] = rgbOf(h + turn, Math.max(0, Math.min(1, s * sm)), Math.max(0, Math.min(1, v * vm)));
    d[i] = r2;
    d[i + 1] = g2;
    d[i + 2] = b2;
  }
}

function recolourCanvas(img, spec, table) {
  const w = img.naturalWidth || img.width || 0;
  const h = img.naturalHeight || img.height || 0;
  if (!w || !h) return img;
  const { canvas, g } = makeCanvas(w, h);
  g.imageSmoothingEnabled = false;
  g.drawImage(img, 0, 0, w, h);
  try {
    const data = g.getImageData(0, 0, w, h);
    recolourPixels(data.data, spec, table);
    g.putImageData(data, 0, 0);
  } catch (err) {
    // A canvas the page cannot read keeps the base art.
    return img;
  }
  return canvas;
}

// Names for a pack's colour list, index 0 first.
export function paletteNamesOf(char) {
  const spr = char && char.sprites;
  if (spr && spr.paletteNames && spr.paletteNames.length) return spr.paletteNames;
  const list = (char && char.palettes) || [];
  if (list.length) return list.map((p, i) => (p && p.name) || `COLOR ${i + 1}`);
  return ['CLASSIC'];
}

export function paletteCountOf(char) {
  return Math.max(1, paletteNamesOf(char).length);
}

// Name, reference and note for one palette of a pack.
export function paletteInfoOf(char, index = 0) {
  const names = paletteNamesOf(char);
  const spr = char && char.sprites;
  const list = (spr && spr.palettes) || (char && char.palettes) || [];
  const n = names.length || 1;
  const i = (((index | 0) % n) + n) % n;
  const p = list[i];
  return {
    name: names[i] || `COLOR ${i + 1}`,
    ref: (p && p.ref) || '',
    note: (p && p.note) || '',
  };
}

// Colours for the procedural body (a pack without sprite art).
export function paletteColours(char, index = 0) {
  const base = (char && char.palette) || {};
  const list = (char && char.palettes) || [];
  const n = list.length || 1;
  const i = (((index | 0) % n) + n) % n;
  const p = list[i];
  return p && p.colours ? { ...base, ...p.colours } : base;
}

// Read the base art as a table of colour slots: one slot for each distinct
// opaque colour in the sprites. Slots are sorted into a readable palette
// order: greys from dark to light first, then colours by hue.
function computePaletteTable(spr) {
  const anims = spr && spr.anims;
  if (!anims) return [];
  const counts = new Map();
  const ids = new WeakMap();
  let nextId = 1;
  const seen = new Set();
  for (const name of Object.keys(anims)) {
    const list = anims[name];
    if (!Array.isArray(list)) continue;
    for (const fr of list) {
      if (!fr || !fr.img) continue;
      const w = fr.sw;
      const h = fr.sh;
      if (!w || !h) continue;
      let id = ids.get(fr.img);
      if (!id) {
        id = nextId++;
        ids.set(fr.img, id);
      }
      const key = `${id}:${fr.sx || 0}:${fr.sy || 0}:${w}:${h}`;
      if (seen.has(key)) continue;
      seen.add(key);
      try {
        const { g } = makeCanvas(w, h);
        g.imageSmoothingEnabled = false;
        g.drawImage(fr.img, fr.sx || 0, fr.sy || 0, w, h, 0, 0, w, h);
        const d = g.getImageData(0, 0, w, h).data;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] < 128) continue;
          const x = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
          counts.set(x, (counts.get(x) || 0) + 1);
        }
      } catch (err) {
        // Art the page cannot read gives no slots.
      }
    }
  }
  const list = [];
  for (const [x, count] of counts) {
    const r = (x >> 16) & 255;
    const g = (x >> 8) & 255;
    const b = x & 255;
    const [h, s, v] = hsvOf(r, g, b);
    list.push({ r, g, b, count, h, s, v });
  }
  list.sort((a, b) => {
    const na = a.s < 0.1;
    const nb = b.s < 0.1;
    if (na !== nb) return na ? -1 : 1;
    if (na) return a.v - b.v || b.count - a.count || a.r - b.r;
    if (a.h !== b.h) return a.h - b.h;
    if (a.s !== b.s) return b.s - a.s;
    return b.v - a.v || b.count - a.count;
  });
  if (list.length > TABLE_MAX) {
    console.warn(`[assets] palette has ${list.length} colours; only the first ${TABLE_MAX} slots can be edited`);
  }
  return list.slice(0, TABLE_MAX).map((x, i) => ({
    i,
    r: x.r,
    g: x.g,
    b: x.b,
    hex: hexOfRgb(x.r, x.g, x.b),
    count: x.count,
  }));
}

function spriteTable(spr) {
  if (!spr || !spr.anims) return [];
  if (!spr.paletteTable) spr.paletteTable = computePaletteTable(spr);
  return spr.paletteTable;
}

// The base-art colour slots of a fighter, in palette-row order.
export function paletteTableOf(char) {
  return spriteTable(char && char.sprites);
}

// The colour a slot shows in a custom palette: the override, or the base art.
export function slotColourHex(spec, entry) {
  if (!entry) return '#000000';
  if (!spec || !spec.custom) return entry.hex;
  const rgb = parseHex(spec.map && spec.map[entry.i]);
  return rgb ? hexOfRgb(rgb[0], rgb[1], rgb[2]) : entry.hex;
}

export function slotIsEdited(spec, entry) {
  return !!entry && slotColourHex(spec, entry) !== entry.hex;
}

// Set one slot of a custom palette to a new RGB colour. When the colour equals
// the base art slot, the override is dropped so the palette stays clean.
export function setCustomSlot(spec, entry, r, g, b) {
  if (!spec || !spec.custom || !entry) return;
  if (!spec.map || typeof spec.map !== 'object') spec.map = {};
  const h = hexOfRgb(r, g, b);
  if (h === entry.hex) delete spec.map[entry.i];
  else spec.map[entry.i] = h;
}

// The mutable recipe behind a pack's CUSTOM palette, or null.
export function customSpecOf(char) {
  const spr = char && char.sprites;
  const list = (spr && spr.palettes) || (char && char.palettes) || [];
  return list.find((p) => p && p.custom) || null;
}

export function customIndexFor(char) {
  const spr = char && char.sprites;
  const list = (spr && spr.palettes) || [];
  return list.findIndex((p) => p && p.custom);
}

// Drop the cached recolours of one palette after its recipe changes.
export function invalidatePalette(spr, palette = 0) {
  const byPal = spr && PALETTE_CACHE.get(spr);
  if (byPal) byPal.delete(palette | 0);
}

// ------------------------------------------------ custom palette storage
// The CUSTOM palette is saved in the browser so it stays after a reload.
// Each fighter keeps its own slot map: { "12": "#ff0000" }. A palette can
// also be written as text and shared:
//   MANNEQUIN PALETTE V1
//   FIGHTER YUUKA
//   SLOTS 1
//   SLOT 13 #ff0000
// Slot numbers are 1-based, the same numbers the palette editor shows.
const PALETTE_STORE_KEY = 'mannequin.customPalettes.v1';

// Keep only valid slot numbers and hex colours. The result is a clean map.
function cleanPaletteMap(src) {
  const out = {};
  if (!src || typeof src !== 'object') return out;
  for (const [k, v] of Object.entries(src)) {
    if (!/^\d+$/.test(k)) continue;
    const i = Number(k);
    if (i < 0 || i >= TABLE_MAX) continue;
    const rgb = parseHex(v);
    if (!rgb) continue;
    out[String(i)] = hexOfRgb(rgb[0], rgb[1], rgb[2]);
  }
  return out;
}

function paletteStoreRead() {
  try {
    const raw = globalThis.localStorage.getItem(PALETTE_STORE_KEY);
    if (!raw) return {};
    const data = JSON.parse(raw);
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  } catch (err) {
    // Storage can be off or blocked. Custom palettes still work for this visit.
    return {};
  }
}

function paletteStoreWrite(store) {
  try {
    if (Object.keys(store).length) globalThis.localStorage.setItem(PALETTE_STORE_KEY, JSON.stringify(store));
    else globalThis.localStorage.removeItem(PALETTE_STORE_KEY);
  } catch (err) {
    /* the editor still works until the page closes */
  }
}

// Load the saved CUSTOM palette of a fighter after its sprites are built.
export function restoreCustomPalette(char) {
  const spec = customSpecOf(char);
  if (!spec || !char || !char.id) return false;
  const saved = paletteStoreRead()[char.id];
  spec.map = cleanPaletteMap(saved);
  return Object.keys(spec.map).length > 0;
}

// Write the current CUSTOM palette of a fighter to the browser storage.
export function saveCustomPalette(char) {
  const spec = customSpecOf(char);
  if (!spec || !char || !char.id) return;
  const store = paletteStoreRead();
  const map = cleanPaletteMap(spec.map);
  if (Object.keys(map).length) store[char.id] = map;
  else delete store[char.id];
  paletteStoreWrite(store);
}

// The CUSTOM palette as share text. Slot numbers are 1-based.
export function paletteTextOf(char) {
  const spec = customSpecOf(char);
  const map = cleanPaletteMap(spec && spec.map);
  const keys = Object.keys(map)
    .map(Number)
    .sort((a, b) => a - b);
  const lines = [
    'MANNEQUIN PALETTE V1',
    `FIGHTER ${String((char && char.id) || '').toUpperCase()}`,
    `SLOTS ${keys.length}`,
  ];
  for (const k of keys) lines.push(`SLOT ${k + 1} ${map[String(k)].toUpperCase()}`);
  return lines.join('\n');
}

// Read share text into a fighter name and a list of [slot, hex] pairs.
export function parsePaletteText(text) {
  if (typeof text !== 'string' || !text.trim()) return { ok: false, error: 'NO TEXT TO IMPORT' };
  const lines = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  let fighter = '';
  const slots = [];
  const seen = new Set();
  for (const line of lines) {
    const up = line.toUpperCase();
    if (up.startsWith('MANNEQUIN PALETTE') || up.startsWith('//') || up.startsWith(';')) continue;
    if (/^SLOTS?\s+\d+$/i.test(line)) continue;
    const fm = /^FIGHTER\s+(.+)$/i.exec(line);
    if (fm) {
      fighter = fm[1].trim().toLowerCase();
      continue;
    }
    const sm = /^SLOT\s+(\d+)\s*[:= ]?\s*#?([0-9a-f]{6})$/i.exec(line) || /^(\d+)\s*[:= ]\s*#?([0-9a-f]{6})$/i.exec(line);
    if (!sm) return { ok: false, error: `CANNOT READ LINE: ${line.slice(0, 28).toUpperCase()}` };
    const slot = parseInt(sm[1], 10);
    const hex = `#${sm[2].toLowerCase()}`;
    if (seen.has(slot)) return { ok: false, error: `SLOT ${slot} IS LISTED TWICE` };
    seen.add(slot);
    slots.push([slot, hex]);
  }
  if (!slots.length) return { ok: false, error: 'THIS TEXT HAS NO SLOT COLOURS' };
  return { ok: true, fighter, slots };
}

// Replace a fighter's CUSTOM palette with share text. The map is saved and
// the recolour cache is dropped, so the new colours show at once.
export function applyPaletteText(char, text) {
  const spec = customSpecOf(char);
  if (!spec) return { ok: false, error: 'THIS FIGHTER HAS NO CUSTOM PALETTE' };
  const parsed = parsePaletteText(text);
  if (!parsed.ok) return parsed;
  const id = String((char && char.id) || '').toLowerCase();
  const name = String((char && char.name) || '').toLowerCase();
  if (parsed.fighter && parsed.fighter !== id && parsed.fighter !== name) {
    return {
      ok: false,
      error: `THIS PALETTE IS FOR ${parsed.fighter.toUpperCase()}, NOT ${(char.name || id).toUpperCase()}`,
    };
  }
  const table = paletteTableOf(char);
  if (!table.length) return { ok: false, error: 'THIS FIGHTER HAS NO COLOR SLOTS' };
  const map = {};
  for (const [slot, hex] of parsed.slots) {
    if (slot < 1 || slot > table.length) {
      return { ok: false, error: `SLOT ${slot} IS NOT IN THIS FIGHTER (1-${table.length})` };
    }
    const e = table[slot - 1];
    // A slot set to its base colour needs no override.
    if (hex !== e.hex) map[e.i] = hex;
  }
  spec.map = map;
  saveCustomPalette(char);
  const spr = char && char.sprites;
  if (spr) invalidatePalette(spr, customIndexFor(char));
  return { ok: true, count: Object.keys(map).length };
}

// The image to draw for one frame in a palette. Sheet art returns the baked
// sheet when the pack ships one; every other palette is recoloured once and
// cached per frame strip, so drawing stays a single picture blit.
export function artFor(spr, img, palette = 0) {
  if (!spr || !img) return img;
  const p = palette | 0;
  if (spr.sheets && spr.sheets.length) {
    if (p <= 0) return spr.sheets[0] || img;
    if (spr.sheets[p]) return spr.sheets[p];
  }
  const specs = spr.palettes;
  if (p <= 0 || !specs || !specs[p]) return img;
  const spec = specs[p];
  if (!spec) return img;
  let table = null;
  if (spec.custom) {
    table = spriteTable(spr);
    if (!customLookup(spec, table).size) return img;
  } else if (
    !spec.rot &&
    spec.sat === undefined &&
    spec.val === undefined &&
    !spec.bands &&
    !spec.keep
  )
    return img;
  let byPal = PALETTE_CACHE.get(spr);
  if (!byPal) {
    byPal = new Map();
    PALETTE_CACHE.set(spr, byPal);
  }
  let byImg = byPal.get(p);
  if (!byImg) {
    byImg = new WeakMap();
    byPal.set(p, byImg);
  }
  let out = byImg.get(img);
  if (!out) {
    out = recolourCanvas(img, spec, table);
    byImg.set(img, out);
  }
  return out;
}

// Touhou packs live in characters/touhou/<id>/. The template mannequin and any
// future non-Touhou pack live in characters/<id>/.
const PACK_ROOTS = ['characters/touhou/', 'characters/'];

export async function loadCharacterPack(id = 'mannequin') {
  for (const root of PACK_ROOTS) {
    try {
      const res = await fetch(`${root}${id}/character.json`, { cache: 'no-store' });
      if (!res.ok) continue;
      const data = await res.json();
      // The folder is the pack's home for sprites, voices and sounds.
      data.packDir = `${root}${id}/`;
      return data;
    } catch (err) {
      /* try the next folder */
    }
  }
  return null;
}

async function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// Decode an animated GIF into frames using ImageDecoder (Chrome).
async function decodeGif(url) {
  if (typeof ImageDecoder === 'undefined') throw new Error('ImageDecoder unavailable');
  const res = await fetch(url);
  const data = await res.arrayBuffer();
  const decoder = new ImageDecoder({ data, type: 'image/gif' });
  await decoder.tracks.ready;
  const track = decoder.tracks.selectedTrack;
  const count = track.frameCount || 0;
  const frames = [];
  for (let i = 0; i < count; i++) {
    const { image } = await decoder.decode({ frameIndex: i });
    frames.push(image);
  }
  return frames;
}

function buildSpriteSet(pack, dir) {
  const sprite = pack.sprite;
  if (!sprite) return null;
  const palettes = pack.palettes || [];
  // Every sprite pack ends with a CUSTOM entry. The player sets each colour
  // slot in the palette editor; it starts with no slot changed.
  const allPalettes = palettes.some((p) => p && p.custom)
    ? palettes
    : palettes.concat([{ name: 'CUSTOM', custom: true, map: {}, note: 'YOUR OWN COLOURS' }]);
  return {
    pack: sprite,
    dir,
    // A GIF pack lists one file per animation, so it has no single source.
    src: sprite.src ? dir + sprite.src : '',
    // The packer bakes one sheet per colour, so the game loads art instead of
    // recolouring every pixel when the page opens. A colour without a file is
    // recoloured from the base sheet on first draw.
    colours: palettes.map((p) => (p && p.src ? dir + p.src : null)),
    palettes: allPalettes,
    paletteNames: allPalettes.map((p, i) => (p && p.name) || `COLOR ${i + 1}`),
  };
}

// Pack paths are relative to the pack folder; "../" climbs out of it cleanly.
function packSrcLocal(dir, file) {
  return dir + String(file).replace(/^\.\//, '');
}

async function assetExists(url) {
  try {
    const res = await fetch(url, { method: 'HEAD', cache: 'no-store' });
    return res.ok;
  } catch (err) {
    return false;
  }
}

export async function loadSprites(spriteSet) {
  if (!spriteSet) return null;
  const { pack, src, dir = '' } = spriteSet;
  try {
    if (src && !(await assetExists(src))) return null;
    // A GIF pack gives one file per animation. Each file is cut into frames and
    // drawn once, small, into one strip canvas. That keeps one draw call per
    // fighter frame and frees the decoded video frames right away.
    if (pack.type === 'gif' && pack.sources) {
      const S = pack.scale || 1;
      const anims = {};
      const names = Object.keys(pack.sources);
      // Many animations share one file (a crouch pose for blocking, a punch for
      // a light normal). Group them first, so each file decodes once and every
      // name shares one strip.
      const jobs = new Map();
      for (const name of names) {
        const def = pack.sources[name];
        const file = typeof def === 'string' ? def : def.src;
        const key = JSON.stringify([
          file,
          def.count || 0,
          def.fps || 12,
          !!def.once,
          def.pivot || null,
        ]);
        if (!jobs.has(key)) jobs.set(key, { def, file, names: [] });
        jobs.get(key).names.push(name);
      }
      const queue = [...jobs.values()];

      const build = async (job) => {
        const def = job.def;
        const file = job.file;
        const frames = await decodeGif(packSrcLocal(dir, file));
        if (!frames.length) return;
        const w = frames[0].displayWidth || frames[0].codedWidth;
        const h = frames[0].displayHeight || frames[0].codedHeight;
        const cw = Math.max(1, Math.round(w * S));
        const ch = Math.max(1, Math.round(h * S));
        // A pack may want only the first frames of a file (a crouch pose out of
        // a crouch-guard cycle, for example).
        const use = def.count ? Math.min(def.count, frames.length) : frames.length;
        const strip = makeCanvas(cw * use, ch);
        strip.g.imageSmoothingEnabled = false;
        const list = [];
        for (let i = 0; i < use; i++) {
          strip.g.drawImage(frames[i], i * cw, 0, cw, ch);
          if (frames[i].close) frames[i].close();
          list.push({
            img: strip.canvas,
            sx: i * cw,
            sy: 0,
            sw: cw,
            sh: ch,
            fps: def.fps || 12,
            // Pivot in strip pixels, converted from source pixels.
            pivot: def.pivot
              ? [def.pivot[0] * (cw / w), def.pivot[1] * (ch / h)]
              : [cw / 2, ch - 1],
          });
        }
        for (let i = use; i < frames.length; i++) if (frames[i].close) frames[i].close();
        if (def.once) list.once = true;
        for (const n of job.names) anims[n] = list;
      };

      // Decode in small batches: all at once would hold every video frame in
      // memory, and one at a time makes the boot screen sit there too long.
      const BATCH = 6;
      for (let i = 0; i < queue.length; i += BATCH) {
        // One bad GIF must not cost the whole pack: warn and keep the rest.
        await Promise.all(
          queue
            .slice(i, i + BATCH)
            .map((job) =>
              build(job).catch((err) => console.warn('[assets] animation failed:', job.names[0], err))
            )
        );
      }
      if (!anims.idle) {
        console.warn('[assets] gif pack has no idle animation');
        return null;
      }
      // Portrait crop for the HUD, taken from the first idle frame. The rect
      // in the pack is in source pixels, so scale it to the strip.
      let portrait = null;
      const p = pack.portrait;
      const idle0 = anims.idle[0];
      if (p && idle0) {
        portrait = {
          img: idle0.img,
          sx: idle0.sx + Math.round(p[0] * S),
          sy: Math.round(p[1] * S),
          sw: Math.max(1, Math.round(p[2] * S)),
          sh: Math.max(1, Math.round(p[3] * S)),
        };
      }
      // Portrait states: a pack may give one crop per dialogue register (for
      // example a sweet face and a wicked one). Missing states fall back to the
      // plain portrait.
      let portraits = null;
      const pst = pack.portraitStates;
      if (pst && idle0) {
        portraits = {};
        for (const key of Object.keys(pst)) {
          const r = pst[key];
          const rect = Array.isArray(r) ? r : r.rect || r.crop || p;
          const an = (r && r.anim && anims[r.anim] && anims[r.anim][r.frame || 0]) || idle0;
          if (!rect) continue;
          portraits[key] = {
            img: an.img,
            sx: an.sx + Math.round(rect[0] * S),
            sy: Math.round(rect[1] * S),
            sw: Math.max(1, Math.round(rect[2] * S)),
            sh: Math.max(1, Math.round(rect[3] * S)),
          };
        }
      }
      return {
        anims,
        portrait,
        portraits,
        palettes: spriteSet.palettes || [],
        paletteNames:
          spriteSet.paletteNames && spriteSet.paletteNames.length ? spriteSet.paletteNames : ['CLASSIC'],
        // Fall back to the idle foot point, never to the frame's top corner,
        // or every menu draw lands off the panel.
        pivot: pack.pivot || (idle0 ? idle0.pivot : [0, 0]),
        scale: 1,
        flip: pack.flip !== false,
        frameW: idle0.sw,
        frameH: idle0.sh,
      };
    }
    if (pack.type === 'gif') {
      const frames = await decodeGif(src);
      if (!frames.length) return null;
      const w = frames[0].displayWidth || frames[0].codedWidth;
      const h = frames[0].displayHeight || frames[0].codedHeight;
      const cut = {};
      const map = pack.animations || {};
      for (const name of Object.keys(map)) {
        const def = typeof map[name] === 'number' ? { start: map[name], count: 1 } : map[name];
        const start = def.start || 0;
        const count = def.count || 1;
        cut[name] = [];
        for (let i = 0; i < count; i++) {
          const bmp = frames[(start + i) % frames.length];
          cut[name].push({ img: bmp, sx: 0, sy: 0, sw: w, sh: h, fps: def.fps || 12 });
        }
      }
      return {
        anims: cut,
        palettes: spriteSet.palettes || [],
        paletteNames:
          spriteSet.paletteNames && spriteSet.paletteNames.length ? spriteSet.paletteNames : ['CLASSIC'],
        pivot: pack.pivot || [w / 2, h - 1],
        scale: pack.scale || 1,
        flip: pack.flip !== false,
        frameW: w,
        frameH: h,
      };
    }

    const img = await loadImage(packSrcLocal(dir, src));
    const fw = pack.frameW || (pack.frameSize && pack.frameSize[0]);
    const fh = pack.frameH || (pack.frameSize && pack.frameSize[1]);
    if (!fw || !fh) return null;
    // Sheet 0 is the base art. A colour file named by the pack loads in the
    // background; a colour without a file falls back to recolouring sheet 0.
    const specs = spriteSet.palettes || [];
    const colours = spriteSet.colours && spriteSet.colours.length ? spriteSet.colours : [];
    const sheets = [img];
    sheets.length = Math.max(1, specs.length);
    for (let i = 1; i < colours.length; i++) {
      if (!colours[i]) continue;
      loadImage(colours[i])
        .then((im) => {
          sheets[i] = im;
        })
        .catch(() => {});
    }
    const anims = {};
    const map = pack.animations || {};
    for (const name of Object.keys(map)) {
      const def = typeof map[name] === 'object' ? map[name] : { index: map[name] };
      const start = def.start !== undefined ? def.start : def.index || 0;
      // A pack may list its cells, so one animation can pick frames out of order
      // (for example a punch that leaves out a turnaround frame).
      const picks = Array.isArray(def.frames) && def.frames.length ? def.frames : null;
      const count = picks ? picks.length : def.count || 1;
      const row = def.row !== undefined ? def.row : 0;
      const list = [];
      for (let i = 0; i < count; i++) {
        const idx = picks ? picks[i] : start + i;
        const cols = Math.max(1, Math.floor(img.width / fw));
        const sx = (idx % cols) * fw;
        const sy = (row + Math.floor(idx / cols)) * fh;
        list.push({ img: sheets[0], sx, sy, sw: fw, sh: fh, fps: def.fps || 10 });
      }
      // "once" animations play to the last frame and hold it (intro, supers).
      if (def.once) list.once = true;
      anims[name] = list;
    }
    return {
      anims,
      sheets,
      palettes: specs,
      paletteNames: spriteSet.paletteNames || sheets.map((_, i) => `COLOR ${i + 1}`),
      pivot: pack.pivot || [fw / 2, fh - 1],
      scale: pack.scale || 1,
      flip: pack.flip !== false,
      frameW: fw,
      frameH: fh,
    };
  } catch (err) {
    console.warn('[assets] sprite pack failed, using procedural mannequin:', err);
    return null;
  }
}

// Merge an asset pack into a playable character.
export async function buildCharacter(pack, fallback = MANNEQUIN, folderId = '') {
  if (!pack) return fallback;
  const id = pack.id || folderId || fallback.id;
  const base = {
    ...fallback,
    ...pack,
    id,
    packDir: pack.packDir || `characters/${id}/`,
    name: pack.name || fallback.name,
    palette: { ...fallback.palette, ...(pack.palette || {}) },
    intro: { ...fallback.intro, ...(pack.intro || {}) },
    palettes: pack.palettes || fallback.palettes || null,
    moves: buildMoveset(pack.moves || {}),
    // The move ids the pack itself lists, in its own order. The move lists
    // use this so pack-specific moves show up and base placeholders do not.
    moveIds: Object.keys(pack.moves || {}),
  };
  if (pack.moves) {
    for (const id of MOVE_ORDER) {
      if (base.moves[id]) prepareMove(base.moves[id]);
    }
  }
  const spriteSet = buildSpriteSet(pack, base.packDir);
  base.sprites = spriteSet ? await loadSprites(spriteSet) : null;
  // A custom palette saved in the browser comes back with the pack.
  restoreCustomPalette(base);
  // A pack may give its familiars their own art. It loads with the fighter, so
  // the dolls draw on the first frame of the round. No art means the familiar
  // system keeps its procedural doll.
  const famSprite = pack.familiars && pack.familiars.sprite;
  base.familiarSprites = famSprite
    ? await loadSprites({ pack: famSprite, dir: base.packDir, src: '' })
    : null;
  return base;
}

// Load every pack in characters/index.json. The first one is the default.
export async function bootRoster() {
  let ids = ['mannequin'];
  try {
    const res = await fetch('characters/index.json', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.characters) && data.characters.length) ids = data.characters;
    }
  } catch (err) {
    /* fall back to the mannequin */
  }
  const built = await Promise.all(
    ids.map(async (id) => {
      const pack = await loadCharacterPack(id);
      const ch = await buildCharacter(pack, MANNEQUIN, id);
      CHARACTERS[ch.id] = ch;
      return ch;
    })
  );
  return built.length ? built : [MANNEQUIN];
}

export async function bootCharacters() {
  const list = await bootRoster();
  return list[0];
}

