// Strict validation for 2D (schema 1) and 3D (schema 2) callouts/area markups on a Review.
// Plain data only — never executable instructions or unescaped markup.
export const MAX_MARKUPS = 32;
const MARKUP_WIDTH = 770;
const MARKUP_HEIGHT = 400;
const MARKUP_KEYS_V1 = ['schema', 'id', 'kind', 'x', 'y', 'w', 'h', 'option', 'part', 'sample', 'pinIndex', 'note'];
const MARKUP_KEYS_V2 = ['schema', 'id', 'kind', 'space', 'scene', 'part', 'p3d', 'local3d', 'b3d', 'phase', 'cam', 'option', 'sample', 'pinIndex', 'note'];
const MARKUP_ID_RE = /^m[0-9a-zA-Z_-]{1,32}$/;
const MARKUP_SLUG_RE = /^[a-zA-Z0-9][a-zA-Z0-9:_-]{0,47}$/;
const markupEncoder = new TextEncoder();

function markupPlain(value) {
  return value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;
}

function markupRound1(n) {
  return Math.round(n * 10) / 10;
}

function markupRound3(n) {
  return Math.round(n * 1000) / 1000;
}

function markupCheckCoord(n, max, label) {
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > max) {
    throw Error(`Invalid markup ${label}.`);
  }
  return markupRound1(n);
}

function markupCheckVec3(arr, label, limit = 10000, roundFn = markupRound1) {
  if (!Array.isArray(arr) || arr.length !== 3) throw Error(`Invalid markup ${label}.`);
  return arr.map(n => {
    if (typeof n !== 'number' || !Number.isFinite(n) || Math.abs(n) > limit) {
      throw Error(`Invalid markup ${label}.`);
    }
    return roundFn(n);
  });
}

export function checkMarkupNote(note) {
  if (typeof note !== 'string') throw Error('Callout note must be text.');
  const trimmed = note.trim();
  if (!trimmed) throw Error('Enter a callout note first.');
  if (markupEncoder.encode(trimmed).length > 320) throw Error('Callout note exceeds 320 bytes.');
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(trimmed)) throw Error('Callout note contains control characters.');
  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = trimmed.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) throw Error('Callout note contains invalid text.');
      i++;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      throw Error('Callout note contains invalid text.');
    }
  }
  return trimmed;
}

export function makeMarkup(packet, input) {
  if (!markupPlain(input)) throw Error('Invalid markup.');
  const is3d = input.space === '3d' || input.schema === 2;
  const { id, kind, pinIndex = null, note } = input;
  if (typeof id !== 'string' || !MARKUP_ID_RE.test(id)) throw Error('Invalid markup id.');
  if (kind !== 'pin' && kind !== 'box') throw Error('Invalid markup kind.');
  if (pinIndex !== null && (!Number.isInteger(pinIndex) || pinIndex < 0 || pinIndex > 31)) {
    throw Error('Invalid linked question index.');
  }
  const cleanNote = checkMarkupNote(note);

  if (is3d) {
    const scene = typeof input.scene === 'string' ? input.scene.trim() : '';
    if (!MARKUP_SLUG_RE.test(scene)) throw Error('Invalid 3D scene id.');
    const part = typeof input.part === 'string' ? input.part.trim() : '';
    if (!MARKUP_SLUG_RE.test(part)) throw Error('Invalid 3D part id.');
    const p3d = markupCheckVec3(input.p3d, 'p3d');
    const local3d = markupCheckVec3(input.local3d ?? input.p3d, 'local3d');
    const b3d = markupCheckVec3(input.b3d ?? [0, 0, 0], 'b3d');
    if (kind === 'pin' && (b3d[0] !== 0 || b3d[1] !== 0 || b3d[2] !== 0)) {
      throw Error('3D point callout must have zero box size.');
    }
    if (kind === 'box' && Math.max(b3d[0], b3d[1], b3d[2]) < 1) {
      throw Error('3D area callout is too small.');
    }
    const phase = typeof input.phase === 'number' && Number.isFinite(input.phase) && input.phase >= 0 && input.phase <= 1
      ? markupRound3(input.phase) : (() => { throw Error('Invalid 3D motion phase.'); })();
    const cam = markupCheckVec3(input.cam ?? [-0.62, 0.42, 1.0], 'cam', 20, markupRound3);
    const option = typeof input.option === 'string' && MARKUP_SLUG_RE.test(input.option) ? input.option : 'custom';
    const sample = Number.isInteger(input.sample) && input.sample >= 0 && input.sample < packet.forces.length ? input.sample : 0;
    return Object.freeze({
      schema: 2, id, kind, space: '3d', scene, part, p3d, local3d, b3d, phase, cam, option, sample, pinIndex, note: cleanNote,
    });
  }

  // Legacy schema 1 (2D SVG drawing markup) — 100% byte-compatible
  const { x, y, w = 0, h = 0, option, part, sample } = input;
  const cx = markupCheckCoord(x, MARKUP_WIDTH, 'x');
  const cy = markupCheckCoord(y, MARKUP_HEIGHT, 'y');
  const cw = markupCheckCoord(w, MARKUP_WIDTH, 'width');
  const ch = markupCheckCoord(h, MARKUP_HEIGHT, 'height');
  if (kind === 'pin' && (cw !== 0 || ch !== 0)) throw Error('Point callout must have zero size.');
  if (kind === 'box' && (cw < 6 || ch < 6)) throw Error('Area callout is too small.');
  if (cx + cw > MARKUP_WIDTH || cy + ch > MARKUP_HEIGHT) throw Error('Markup exceeds drawing bounds.');
  if (!packet.engineering.caddy_options.includes(option)) throw Error('Unknown design option.');
  if (!Object.hasOwn(packet.engineering.caddy.members, part)) throw Error('Unknown component.');
  if (!Number.isInteger(sample) || sample < 0 || sample >= packet.forces.length) throw Error('Invalid force sample.');
  return Object.freeze({
    schema: 1, id, kind, x: cx, y: cy, w: cw, h: ch, option, part, sample, pinIndex, note: cleanNote,
  });
}

export function markupRow(packet, input) {
  return JSON.stringify(makeMarkup(packet, input));
}

export function inspectMarkup(packet, raw) {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2048) throw Error('Invalid markup record.');
  const parsed = JSON.parse(raw);
  if (!markupPlain(parsed) || JSON.stringify(parsed) !== raw) throw Error('Non-canonical markup record.');
  const own = Object.keys(parsed);
  if (parsed.schema === 2) {
    if (own.length !== MARKUP_KEYS_V2.length || MARKUP_KEYS_V2.some((k, i) => own[i] !== k)) {
      throw Error('Unexpected 3D markup fields.');
    }
    const markup = makeMarkup(packet, parsed);
    if (JSON.stringify(markup) !== raw) throw Error('3D markup fields changed during validation.');
    return {
      markup,
      force_n: packet.forces[markup.sample] ?? 0,
      member: packet.engineering.caddy.members[markup.part] || markup.part,
    };
  }
  if (own.length !== MARKUP_KEYS_V1.length || MARKUP_KEYS_V1.some((k, i) => own[i] !== k) || parsed.schema !== 1) {
    throw Error('Unexpected markup fields.');
  }
  const markup = makeMarkup(packet, parsed);
  if (JSON.stringify(markup) !== raw) throw Error('Markup fields changed during validation.');
  return {
    markup,
    force_n: packet.forces[markup.sample],
    member: packet.engineering.caddy.members[markup.part],
  };
}

export function markupsIntact(packet, rows) {
  if (!Array.isArray(rows) || rows.length > MAX_MARKUPS) return false;
  const ids = new Set();
  for (const raw of rows) {
    try {
      const { markup } = inspectMarkup(packet, raw);
      if (ids.has(markup.id)) return false;
      ids.add(markup.id);
    } catch { return false; }
  }
  return true;
}
