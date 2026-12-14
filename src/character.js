// Character definitions + asset pack loading.
//
// Drop a pack into characters/<id>/ with a character.json and either a sprite sheet
// or an animated GIF. The game slices it and swaps the procedural mannequin for it.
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
  },
  intro: {
    p1: ['JOINT LIMITS SET. FRAME DATA LOADED.', 'COME. SHOW ME YOUR ROUTE.'],
    p2: ['MIRROR UNIT ONLINE.', 'I WILL MEASURE YOUR TIMING.'],
    win: ['MEASUREMENT COMPLETE.'],
  },
  moves: buildMoveset(),
};

export const CHARACTERS = { mannequin: MANNEQUIN };

export async function loadCharacterPack(id = 'mannequin') {
  try {
    const res = await fetch(`characters/${id}/character.json`, { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    return data;
  } catch (err) {
    return null;
  }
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

function buildSpriteSet(pack, id) {
  const sprite = pack.sprite;
  if (!sprite) return null;
  const dir = `characters/${id}/`;
  const palettes = pack.palettes || [];
  return {
    pack: sprite,
    dir,
    // A GIF pack lists one file per animation, so it has no single source.
    src: sprite.src ? dir + sprite.src : '',
    // The packer bakes one sheet per colour, so the game loads art instead of
    // recolouring every pixel when the page opens.
    colours: palettes.map((p) => dir + (p.src || sprite.src)),
    paletteNames: palettes.map((p, i) => p.name || `COLOR ${i + 1}`),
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
      return {
        anims,
        portrait,
        paletteNames: ['CLASSIC'],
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
    // Sheet 0 is the base art. The other colours load in the background and the
    // draw code falls back to sheet 0 until they arrive.
    const colours = spriteSet.colours && spriteSet.colours.length ? spriteSet.colours : [src];
    const sheets = [img];
    sheets.length = colours.length;
    for (let i = 1; i < colours.length; i++) {
      loadImage(colours[i]).then((im) => { sheets[i] = im; }).catch(() => {});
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
    name: pack.name || fallback.name,
    palette: { ...fallback.palette, ...(pack.palette || {}) },
    intro: { ...fallback.intro, ...(pack.intro || {}) },
    palettes: pack.palettes || null,
    moves: buildMoveset(pack.moves || {}),
  };
  if (pack.moves) {
    for (const id of MOVE_ORDER) {
      if (base.moves[id]) prepareMove(base.moves[id]);
    }
  }
  const spriteSet = buildSpriteSet(pack, base.id);
  base.sprites = spriteSet ? await loadSprites(spriteSet) : null;
  // A pack may give its familiars their own art. It loads with the fighter, so
  // the dolls draw on the first frame of the round. No art means the familiar
  // system keeps its procedural doll.
  const famSprite = pack.familiars && pack.familiars.sprite;
  base.familiarSprites = famSprite
    ? await loadSprites({ pack: famSprite, dir: `characters/${base.id}/`, src: '' })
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

