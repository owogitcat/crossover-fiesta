// Pack dialogue helpers. Presentation only: nothing here is read by the fight
// simulation, so a line or a register tag can never change game state.
//
// A pack writes a line as a plain string, or as an object:
//   { "register": "SWEET", "text": "...", "voice": "intro" }
// A mid-line register switch is written with ">":
//   "SWEET PART. > WICKED PART."
// The ">" marker splits the line in two; the first half uses the line's own
// register (SWEET when none is given) and the second half the other one.

export const REGISTERS = ['SWEET', 'WICKED'];
export const REGISTER_COLORS = { sweet: '#ffd6e7', wicked: '#ff8a97' };

function splitRegister(text) {
  const i = text.indexOf('>');
  if (i < 0) return null;
  const a = text.slice(0, i).trim();
  const b = text.slice(i + 1).trim();
  if (!b) return null;
  return [a, b];
}

export function lineParts(line) {
  if (Array.isArray(line)) line = line[0];
  const text = typeof line === 'string' ? line : (line && line.text) || '';
  const own = typeof line === 'object' && line && line.register ? String(line.register).toUpperCase() : null;
  const voice = typeof line === 'object' && line && line.voice ? line.voice : undefined;
  const pair = splitRegister(text);
  if (pair) {
    const first = own || 'SWEET';
    const second = first === 'SWEET' ? 'WICKED' : 'SWEET';
    const parts = [];
    if (pair[0]) parts.push({ register: first, text: pair[0] });
    parts.push({ register: second, text: pair[1] });
    // The line reads as one sentence; the register lands on the second half,
    // so the subtitle tag and the portrait follow the switch.
    return { parts, text: parts.map((q) => q.text).join(' '), register: second, voice, switch: true };
  }
  const reg = own || 'SWEET';
  return { parts: [{ register: reg, text }], text, register: reg, voice, switch: false };
}

export function lineText(line) {
  return lineParts(line).text;
}

export function lineRegister(line) {
  const p = lineParts(line);
  return p.parts.length > 1 ? p.parts[p.parts.length - 1].register : p.register;
}

export function registerColor(reg) {
  return REGISTER_COLORS[String(reg || '').toLowerCase()] || '#ffd6e7';
}

// Pick a win line by how the last hit happened: 'super', 'flower' or 'body'.
// A pack without `intro.winBy` keeps its plain `intro.win` list.
export function winLineFor(char, kind) {
  const intro = (char && char.char && char.char.intro) || (char && char.intro) || {};
  const by = intro.winBy || null;
  const pick = (by && kind && by[kind]) || intro.win;
  if (!pick) return null;
  const line = Array.isArray(pick) ? pick[0] : pick;
  if (!line) return null;
  const p = lineParts(line);
  return { line, text: p.text, register: p.register, parts: p.parts };
}
