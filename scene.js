// Universal Engineering Workshop 3D Scene & Kinematics contract (workshop-scene/1).
// Plain validated data only — works for built-in studies, Python CAD exports, and new models created from chat.
// Never computes authoritative statics in the browser; checks/verdicts come from deterministic engines or explicit drafts.

export const MAX_SCENES = 96;
export const MAX_SCENE_BYTES = 49152;
const SCENE_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,39}$/;
const SCENE_COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;
const SCENE_STATUSES = new Set(['pass', 'warn', 'fail', 'unknown']);
const sceneEncoder = new TextEncoder();

function scenePlain(v) {
  return v !== null && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;
}

function sceneRound2(n) {
  return Math.round(n * 100) / 100;
}

function sceneText(val, maxBytes, label, allowEmpty = false) {
  if (typeof val !== 'string') throw Error(`${label} must be text.`);
  const t = val.trim();
  if (!allowEmpty && !t) throw Error(`${label} is required.`);
  if (sceneEncoder.encode(t).length > maxBytes) throw Error(`${label} exceeds ${maxBytes} bytes.`);
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(t)) throw Error(`${label} contains control characters.`);
  return t;
}

function sceneVec3(arr, label, limit = 10000) {
  if (!Array.isArray(arr) || arr.length !== 3) throw Error(`${label} must be [x, y, z].`);
  return arr.map(n => {
    if (typeof n !== 'number' || !Number.isFinite(n) || Math.abs(n) > limit) {
      throw Error(`${label} contains an out-of-range number.`);
    }
    return sceneRound2(n);
  });
}

function sceneColor(val, fallback = '#51697c') {
  if (val == null || val === '') return fallback;
  if (typeof val !== 'string' || !SCENE_COLOR_RE.test(val.trim())) throw Error('Invalid color hex.');
  return val.trim();
}

function sceneShape(raw) {
  if (!scenePlain(raw)) throw Error('Invalid 3D shape.');
  if (raw.kind === 'box') {
    const min = sceneVec3(raw.min, 'box.min');
    const max = sceneVec3(raw.max, 'box.max');
    if (max[0] <= min[0] || max[1] <= min[1] || max[2] <= min[2]) {
      throw Error('box.max must be strictly greater than box.min on all axes.');
    }
    return { kind: 'box', min, max };
  }
  if (raw.kind === 'cylinder') {
    const center = sceneVec3(raw.center, 'cylinder.center');
    const radius = raw.radius, height = raw.height;
    if (typeof radius !== 'number' || !Number.isFinite(radius) || radius <= 0 || radius > 2000) {
      throw Error('Invalid cylinder radius.');
    }
    if (typeof height !== 'number' || !Number.isFinite(height) || height <= 0 || height > 5000) {
      throw Error('Invalid cylinder height.');
    }
    const axis = raw.axis || 'z';
    if (axis !== 'x' && axis !== 'y' && axis !== 'z') throw Error('cylinder.axis must be x, y, or z.');
    const segs = raw.segments == null ? 16 : raw.segments;
    if (!Number.isInteger(segs) || segs < 6 || segs > 32) throw Error('cylinder.segments must be 6..32.');
    return { kind: 'cylinder', center, radius: sceneRound2(radius), height: sceneRound2(height), axis, segments: segs };
  }
  if (raw.kind === 'prism') {
    if (!Array.isArray(raw.points) || raw.points.length < 3 || raw.points.length > 24) {
      throw Error('prism.points must have 3..24 2D vertices.');
    }
    const points = raw.points.map(p => {
      if (!Array.isArray(p) || p.length !== 2 || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) {
        throw Error('Invalid prism point.');
      }
      return [sceneRound2(p[0]), sceneRound2(p[1])];
    });
    const z0 = raw.z0, z1 = raw.z1;
    if (typeof z0 !== 'number' || typeof z1 !== 'number' || !Number.isFinite(z0) || !Number.isFinite(z1) || z1 <= z0) {
      throw Error('prism requires finite z1 > z0.');
    }
    const axis = raw.axis || 'z';
    if (axis !== 'x' && axis !== 'y' && axis !== 'z') throw Error('prism.axis must be x, y, or z.');
    return { kind: 'prism', points, z0: sceneRound2(z0), z1: sceneRound2(z1), axis };
  }
  throw Error(`Unsupported shape kind: ${String(raw.kind)}`);
}

// Times use percent, to the same 0.1% precision as a saved 3D callout.
function sceneTimes(list, limit, readTime, label) {
  if (!Array.isArray(list) || list.length < 2 || list.length > limit) {
    throw Error(`${label} must contain 2..${limit} entries.`);
  }
  let previous = -1;
  for (const row of list) {
    const at = readTime(row);
    if (!Number.isFinite(at) || at < 0 || at > 100 || !Number.isInteger(at * 10) ||
        at <= previous || (previous < 0 && at !== 0)) {
      throw Error(`${label}: start at 0 and increase in tenths of a percent through at most 100.`);
    }
    previous = at;
  }
}

function sceneTrack(rows) {
  sceneTimes(rows, 128, pair => pair?.[0], 'keyframes');
  if (rows.at(-1)[0] !== 100) throw Error('Last keyframe must be at 100%.');
  return rows.map(pair => {
    if (!Array.isArray(pair) || pair.length !== 2 || !Number.isFinite(pair[1]) || Math.abs(pair[1]) > 10000) {
      throw Error('Each keyframe must be [percent, mm or degrees] with magnitude at most 10000.');
    }
    return [pair[0], sceneRound2(pair[1])];
  });
}

function sceneStages(m, ids) {
  sceneTimes(m.stages, 24, s => s?.at, 'motion.stages');
  const stages = m.stages.map(s => ({
    at: s.at, label: sceneText(s.label, 64, 'stage.label'), note: sceneText(s.note ?? '', 180, 'stage.note', true),
  }));
  const raw = m.details ?? [];
  if (!Array.isArray(raw) || raw.length > 3) throw Error('At most three motion details.');
  const details = raw.map(d => {
    if (!scenePlain(d) || !['top','side','end'].includes(d.view) ||
        !Number.isFinite(d.span) || d.span < 0.1 || d.span > 20000) {
      throw Error('Detail needs a top, side or end view and a positive span.');
    }
    const parts = d.parts ?? [...ids];
    if (!Array.isArray(parts) || !parts.length || parts.length > ids.size ||
        new Set(parts).size !== parts.length || parts.some(id => !ids.has(id))) {
      throw Error('Detail parts must be distinct IDs from this scene.');
    }
    return { label:sceneText(d.label, 48, 'detail.label'), view:d.view,
      center:sceneVec3(d.center, 'detail.center'), span:sceneRound2(d.span), parts:[...parts] };
  });
  return { stages, details };
}

// Use the same piecewise-linear joint for rendering, projection, picking and badges.
function sceneJoint(m, t) {
  const rows = m.keyframes;
  if (!rows) return m.kind === 'rotate' ? m.minDeg + (m.maxDeg - m.minDeg) * t : m.min + (m.max - m.min) * t;
  const time = 100 * t;
  let lo = 0, hi = rows.length - 1;
  while (hi > lo + 1) {
    const mid = (lo + hi) >> 1;
    if (rows[mid][0] <= time) lo = mid;
    else hi = mid;
  }
  const [a,x] = rows[lo], [b,y] = rows[hi];
  return x + (y - x) * ((time - a) / (b - a));
}

function scenePartMotion(raw) {
  if (raw == null) return null;
  if (!scenePlain(raw)) throw Error('Invalid part motion.');
  if (raw.keyframes !== undefined) {
    const keyframes = sceneTrack(raw.keyframes);
    const values = keyframes.map(k => k[1]);
    const min = Math.min(...values), max = Math.max(...values);
    // Derive the travel envelope rather than trusting a second, possibly stale range.
    const joint = scenePartMotion({kind:raw.kind, axis:raw.axis, pivot:raw.pivot, min, max, minDeg:min, maxDeg:max});
    return {...joint, keyframes};
  }
  if (raw.kind === 'translate') {
    const axis = sceneVec3(raw.axis, 'motion.axis', 10);
    const len = Math.hypot(axis[0], axis[1], axis[2]);
    if (len < 1e-6) throw Error('motion.axis cannot be zero.');
    const norm = axis.map(v => sceneRound2(v / len));
    if (typeof raw.min !== 'number' || typeof raw.max !== 'number' || !Number.isFinite(raw.min) || !Number.isFinite(raw.max)) {
      throw Error('translate motion requires finite min and max.');
    }
    return { kind: 'translate', axis: norm, min: sceneRound2(raw.min), max: sceneRound2(raw.max) };
  }
  if (raw.kind === 'rotate') {
    const pivot = sceneVec3(raw.pivot, 'motion.pivot');
    const axis = sceneVec3(raw.axis, 'motion.axis', 10);
    const len = Math.hypot(axis[0], axis[1], axis[2]);
    if (len < 1e-6) throw Error('motion.axis cannot be zero.');
    const norm = axis.map(v => sceneRound2(v / len));
    if (typeof raw.minDeg !== 'number' || typeof raw.maxDeg !== 'number' || !Number.isFinite(raw.minDeg) || !Number.isFinite(raw.maxDeg)) {
      throw Error('rotate motion requires finite minDeg and maxDeg.');
    }
    return { kind: 'rotate', pivot, axis: norm, minDeg: sceneRound2(raw.minDeg), maxDeg: sceneRound2(raw.maxDeg) };
  }
  throw Error(`Unsupported motion kind: ${String(raw.kind)}`);
}

export function makeScene(input) {
  if (!scenePlain(input)) throw Error('Scene must be an object.');
  if (input.schema !== 'workshop-scene/1') throw Error('Scene schema must be "workshop-scene/1".');
  const id = typeof input.id === 'string' ? input.id.trim() : '';
  if (!SCENE_ID_RE.test(id)) throw Error('Scene id must be 1..40 alphanumeric/dash/underscore characters.');
  const title = sceneText(input.title, 120, 'Scene title');
  const revision = sceneText(input.revision ?? 'r1', 32, 'Scene revision');
  const question = sceneText(input.question ?? '', 320, 'Scene question', true);
  const units = input.units === 'mm' || input.units == null ? 'mm' : (() => { throw Error('Only mm units are supported.'); })();
  if (!Array.isArray(input.parts) || input.parts.length < 1 || input.parts.length > 40) {
    throw Error('Scene must contain 1..40 parts.');
  }
  const partIds = new Set();
  const parts = input.parts.map(raw => {
    if (!scenePlain(raw)) throw Error('Invalid part definition.');
    const pid = typeof raw.id === 'string' ? raw.id.trim() : '';
    if (!SCENE_ID_RE.test(pid)) throw Error(`Invalid part id "${pid}".`);
    if (partIds.has(pid)) throw Error(`Duplicate part id "${pid}".`);
    partIds.add(pid);
    const label = sceneText(raw.label ?? pid, 80, `part[${pid}].label`);
    const role = sceneText(raw.role ?? '', 240, `part[${pid}].role`, true);
    const color = sceneColor(raw.color, '#51697c');
    const opacity = raw.opacity == null ? 1 : (typeof raw.opacity === 'number' && raw.opacity > 0.05 && raw.opacity <= 1 ? sceneRound2(raw.opacity) : (() => { throw Error('Invalid part opacity.'); })());
    const parent = raw.parent == null || raw.parent === '' ? null : String(raw.parent).trim();
    const explode = raw.explode == null ? [0, 0, 0] : sceneVec3(raw.explode, `part[${pid}].explode`, 1000);
    const motion = scenePartMotion(raw.motion ?? null);
    // Support ergonomic shorthand `boxes: [[x0,y0,z0,x1,y1,z1], ...]` as well as full `shapes: [...]`.
    const rawShapes = [];
    if (Array.isArray(raw.shapes)) rawShapes.push(...raw.shapes);
    if (Array.isArray(raw.boxes)) {
      for (const b of raw.boxes) {
        if (!Array.isArray(b) || b.length !== 6) throw Error(`part[${pid}].boxes entries must be [x0,y0,z0,x1,y1,z1].`);
        rawShapes.push({ kind: 'box', min: [b[0], b[1], b[2]], max: [b[3], b[4], b[5]] });
      }
    }
    if (rawShapes.length < 1 || rawShapes.length > 48) throw Error(`part[${pid}] must have 1..48 shapes.`);
    const shapes = rawShapes.map(sceneShape);
    return { id: pid, label, role, color, opacity, parent, explode, motion, shapes };
  });
  for (const p of parts) {
    if (p.parent !== null) {
      if (!partIds.has(p.parent)) throw Error(`part[${p.id}].parent "${p.parent}" does not exist.`);
      // Cycle check
      let cur = p.parent;
      const seen = new Set([p.id]);
      while (cur) {
        if (seen.has(cur)) throw Error(`Circular part parent chain at "${p.id}".`);
        seen.add(cur);
        cur = parts.find(x => x.id === cur)?.parent ?? null;
      }
    }
  }
  let motion = null;
  if (input.motion != null) {
    if (!scenePlain(input.motion)) throw Error('Invalid scene motion descriptor.');
    const min = Number(input.motion.min ?? 0), max = Number(input.motion.max ?? 100);
    const staged = input.motion.stages !== undefined;
    const def = Number(input.motion.default ?? (staged ? min : max));
    const cycle_s = Number(input.motion.cycle_s ?? 3.2);
    if (!Number.isFinite(min) || !Number.isFinite(max) || !Number.isFinite(def) || !Number.isFinite(cycle_s) || cycle_s < 0.5 || cycle_s > 30) {
      throw Error('Invalid scene motion range or cycle_s.');
    }
    motion = {
      label: sceneText(input.motion.label ?? 'Motion', 40, 'motion.label'),
      unit: sceneText(input.motion.unit ?? '%', 16, 'motion.unit', true),
      min: sceneRound2(min),
      max: sceneRound2(max),
      default: sceneRound2(Math.max(Math.min(min, max), Math.min(Math.max(min, max), def))),
      cycle_s: sceneRound2(cycle_s),
    };
    if (staged) {
      if (motion.min !== 0 || motion.max !== 100 || motion.unit !== '%') throw Error('Stages require a 0..100% timeline.');
      if (!parts.some(p => p.motion)) throw Error("Stages require at least one moving joint.");
      Object.assign(motion, sceneStages(input.motion, partIds));
    } else if (input.motion.details !== undefined) throw Error('Close-ups require motion.stages.');
  }
  if (parts.some(p => p.motion?.keyframes) && !motion?.stages) throw Error('Keyframes require motion.stages.');
  const checks = [];
  if (Array.isArray(input.checks)) {
    if (input.checks.length > 24) throw Error('At most 24 checks per scene.');
    for (const c of input.checks) {
      if (!scenePlain(c)) throw Error('Invalid check entry.');
      const status = String(c.status ?? 'unknown').toLowerCase();
      if (!SCENE_STATUSES.has(status)) throw Error(`Invalid check status "${status}".`);
      checks.push({
        label: sceneText(c.label, 80, 'check.label'),
        value: sceneText(String(c.value ?? ''), 80, 'check.value'),
        status,
        note: sceneText(c.note ?? '', 240, 'check.note', true),
      });
    }
  }
  const forces = [];
  if (Array.isArray(input.forces)) {
    if (input.forces.length > 16) throw Error('At most 16 forces per scene.');
    for (const f of input.forces) {
      if (!scenePlain(f)) throw Error('Invalid force entry.');
      const attachTo = f.attachTo == null || f.attachTo === '' ? null : String(f.attachTo).trim();
      if (attachTo && !partIds.has(attachTo)) throw Error(`force.attachTo "${attachTo}" not found.`);
      forces.push({
        label: sceneText(f.label ?? '', 80, 'force.label', true),
        origin: sceneVec3(f.origin, 'force.origin'),
        vector: sceneVec3(f.vector, 'force.vector'),
        color: sceneColor(f.color, '#d95d16'),
        attachTo,
      });
    }
  }
  const markers = [];
  if (Array.isArray(input.markers)) {
    if (input.markers.length > 16) throw Error('At most 16 markers per scene.');
    for (const m of input.markers) {
      if (!scenePlain(m)) throw Error('Invalid marker entry.');
      const attachTo = m.attachTo == null || m.attachTo === '' ? null : String(m.attachTo).trim();
      if (attachTo && !partIds.has(attachTo)) throw Error(`marker.attachTo "${attachTo}" not found.`);
      const plumbToZ = m.plumbToZ == null ? null : (typeof m.plumbToZ === 'number' && Number.isFinite(m.plumbToZ) ? sceneRound2(m.plumbToZ) : (() => { throw Error('Invalid marker.plumbToZ.'); })());
      markers.push({
        label: sceneText(m.label ?? '', 80, 'marker.label', true),
        pos: sceneVec3(m.pos, 'marker.pos'),
        plumbToZ,
        color: sceneColor(m.color, '#006e66'),
        attachTo,
      });
    }
  }
  const source = scenePlain(input.source)
    ? { kind: ['builtin', 'chat', 'import', 'python'].includes(input.source.kind) ? input.source.kind : 'chat', ref: sceneText(input.source.ref ?? '', 120, 'source.ref', true) }
    : { kind: 'chat', ref: '' };
  const built = { schema: 'workshop-scene/1', id, title, revision, question, units, parts, motion, checks, forces, markers, source };
  if (sceneEncoder.encode(JSON.stringify(built)).length > MAX_SCENE_BYTES) {
    throw Error(`Scene exceeds ${MAX_SCENE_BYTES} bytes.`);
  }
  return Object.freeze(built);
}

export function sceneRow(input) {
  return JSON.stringify(makeScene(input));
}

export function inspectScene(raw) {
  if (typeof raw !== 'string' || !raw.length || sceneEncoder.encode(raw).length > MAX_SCENE_BYTES) {
    throw Error('Invalid scene record.');
  }
  const parsed = JSON.parse(raw);
  const scene = makeScene(parsed);
  return { scene, bytes: sceneEncoder.encode(raw).length };
}

export function scenesIntact(rows) {
  if (!Array.isArray(rows) || rows.length > MAX_SCENES) return false;
  const ids = new Set();
  for (const raw of rows) {
    try {
      const { scene } = inspectScene(raw);
      if (ids.has(scene.id)) return false;
      ids.add(scene.id);
    } catch { return false; }
  }
  return true;
}

// --- Pure 3D kinematic transform helpers (Rodrigues rotation + translation + parent chain) ---

function sceneRotateAxis(pt, pivot, axis, rad) {
  const vx = pt[0] - pivot[0], vy = pt[1] - pivot[1], vz = pt[2] - pivot[2];
  const [kx, ky, kz] = axis;
  const c = Math.cos(rad), s = Math.sin(rad);
  const dot = kx * vx + ky * vy + kz * vz;
  const cx = ky * vz - kz * vy;
  const cy = kz * vx - kx * vz;
  const cz = kx * vy - ky * vx;
  return [
    pivot[0] + vx * c + cx * s + kx * dot * (1 - c),
    pivot[1] + vy * c + cy * s + ky * dot * (1 - c),
    pivot[2] + vz * c + cz * s + kz * dot * (1 - c),
  ];
}

function sceneChain(scene, partId) {
  const out = [];
  let cur = scene.parts.find(p => p.id === partId);
  while (cur) {
    out.push(cur);
    cur = cur.parent ? scene.parts.find(p => p.id === cur.parent) : null;
  }
  return out; // child -> ... -> root
}

/** Transform a point from part-local coordinates into world mm coordinates at (phase, explode). */
export function sceneLocalToWorld(scene, partId, pt, phase = 1, explode = 0) {
  const t = Math.max(0, Math.min(1, Number(phase) || 0));
  const ex = Math.max(0, Math.min(1, Number(explode) || 0));
  let cur = [pt[0], pt[1], pt[2]];
  for (const part of sceneChain(scene, partId)) {
    if (part.motion) {
      if (part.motion.kind === 'translate') {
        const d = sceneJoint(part.motion, t);
        cur = [cur[0] + part.motion.axis[0] * d, cur[1] + part.motion.axis[1] * d, cur[2] + part.motion.axis[2] * d];
      } else if (part.motion.kind === 'rotate') {
        const deg = sceneJoint(part.motion, t);
        cur = sceneRotateAxis(cur, part.motion.pivot, part.motion.axis, (deg * Math.PI) / 180);
      }
    }
    if (ex > 0 && part.explode) {
      cur = [cur[0] + part.explode[0] * ex, cur[1] + part.explode[1] * ex, cur[2] + part.explode[2] * ex];
    }
  }
  return cur;
}

/** Inverse transform: convert a picked 3D world point into part-local mm coordinates at (phase, explode). */
export function sceneWorldToLocal(scene, partId, pt, phase = 1, explode = 0) {
  const t = Math.max(0, Math.min(1, Number(phase) || 0));
  const ex = Math.max(0, Math.min(1, Number(explode) || 0));
  let cur = [pt[0], pt[1], pt[2]];
  const chain = sceneChain(scene, partId).reverse(); // root -> ... -> child
  for (const part of chain) {
    if (ex > 0 && part.explode) {
      cur = [cur[0] - part.explode[0] * ex, cur[1] - part.explode[1] * ex, cur[2] - part.explode[2] * ex];
    }
    if (part.motion) {
      if (part.motion.kind === 'translate') {
        const d = sceneJoint(part.motion, t);
        cur = [cur[0] - part.motion.axis[0] * d, cur[1] - part.motion.axis[1] * d, cur[2] - part.motion.axis[2] * d];
      } else if (part.motion.kind === 'rotate') {
        const deg = sceneJoint(part.motion, t);
        cur = sceneRotateAxis(cur, part.motion.pivot, part.motion.axis, (-deg * Math.PI) / 180);
      }
    }
  }
  return cur.map(sceneRound2);
}

// --- Built-in deterministic engineering scenes (zero special-casing in view3d.js!) ---

export function caddyToScene(packet, selection, facts, phase = 1) {
  const span = facts.span_mm;
  const travel = facts.travel_mm;
  const shelfDepth = selection.shelf_mm ?? Math.max(span, 175);
  const overhang = selection.shelf_mm !== null && span > selection.shelf_mm;
  const t = Math.max(0, Math.min(1, Number(phase) || 0));
  const curTravel = travel * t;
  const trayCenter = 80 + curTravel;
  const comX = (400 * 80 + 600 * trayCenter) / 1000;
  const liftRisk = facts.reserve_nmm <= 0 && t >= 0.85;
  const pullLen = 18 + facts.force_n * 11;
  const railSpan = 152 + travel * 0.55;

  const parts = [
    {
      id: 'shelf',
      label: 'Shelf',
      role: overhang ? `Shelf depth ${shelfDepth} mm — front foot overhangs by ${span - shelfDepth} mm!` : `Supporting shelf (${shelfDepth} mm depth)`,
      color: '#d8bc93',
      opacity: 1,
      parent: null,
      explode: [0, 0, -28],
      motion: null,
      shapes: [{ kind: 'box', min: [-24, -76, -10], max: [shelfDepth + 4, 76, 0] }],
    },
    ...(overhang ? [{
      id: 'overhang',
      label: 'Unsupported overhang',
      role: `Front foot extends ${span - shelfDepth} mm past the ${shelfDepth} mm shelf edge`,
      color: '#ef4444',
      opacity: 0.9,
      parent: null,
      explode: [0, 0, -28],
      motion: null,
      shapes: [{ kind: 'box', min: [shelfDepth + 4, -58, -3], max: [span + 14, 58, 0] }],
    }] : []),
    {
      id: 'support',
      label: 'Feet',
      role: packet.engineering.caddy.members.support || `Four mounting feet spanning ${span} mm`,
      color: '#334155',
      opacity: 1,
      parent: null,
      explode: [0, 0, -10],
      motion: null,
      shapes: [
        { kind: 'box', min: [-7, -51, 0], max: [7, -37, 10] },
        { kind: 'box', min: [-7, 37, 0], max: [7, 51, 10] },
        { kind: 'box', min: [span - 7, -51, 0], max: [span + 7, -37, 10] },
        { kind: 'box', min: [span - 7, 37, 0], max: [span + 7, 51, 10] },
      ],
    },
    {
      id: 'frame',
      label: 'Frame',
      role: packet.engineering.caddy.members.frame || 'Fixed outer caddy housing bolted to feet',
      color: '#3c5366',
      opacity: 1,
      parent: null,
      explode: [0, 0, 8],
      motion: null,
      shapes: [{ kind: 'box', min: [-6, -52, 10], max: [span + 6, 52, 58] }],
    },
    {
      id: 'rails',
      label: 'Slide rails',
      role: `Telescoping side guides carrying the tray to ${travel} mm stop`,
      color: '#94a3b8',
      opacity: 1,
      parent: null,
      explode: [0, 0, 26],
      motion: { kind: 'translate', axis: [1, 0, 0], min: 0, max: Math.round(travel * 0.45) },
      shapes: [
        { kind: 'box', min: [4, -48, 58], max: [Math.min(railSpan, 152 + travel * 0.1), -40, 65] },
        { kind: 'box', min: [4, 40, 58], max: [Math.min(railSpan, 152 + travel * 0.1), 48, 65] },
      ],
    },
    {
      id: 'tray',
      label: 'Tray',
      role: packet.engineering.caddy.members.tray || `Sliding payload tray (600 g, 0 → ${travel} mm stroke)`,
      color: '#0d7368',
      opacity: 1,
      parent: null,
      explode: [0, 0, 46],
      motion: { kind: 'translate', axis: [1, 0, 0], min: 0, max: travel },
      shapes: [
        { kind: 'box', min: [8, -48, 65], max: [152, 48, 112] },
        { kind: 'box', min: [152, -18, 92], max: [161, 18, 106] },
      ],
    },
  ];

  return {
    schema: 'workshop-scene/1',
    id: `caddy:${selection.option}`,
    title: `Sliding caddy · ${selection.option}`,
    revision: packet.engineering.caddy.revision,
    question: 'Can you reach the contents without lifting the rear foot?',
    units: 'mm',
    parts,
    motion: { label: 'Stroke', unit: 'mm', min: 0, max: travel, default: travel, cycle_s: 3.4 },
    checks: [
      { label: 'Travel', value: `${travel} mm`, status: selection.reach_mm && travel < selection.reach_mm ? 'fail' : 'pass', note: selection.reach_mm ? `Required ${selection.reach_mm} mm` : 'No reach limit set' },
      { label: 'Span', value: `${span} mm`, status: overhang ? 'fail' : 'pass', note: overhang ? `Overhangs ${shelfDepth} mm shelf` : 'Supported on shelf' },
      { label: 'Lift reserve (at stop)', value: `${facts.reserve_nmm > 0 ? '+' : ''}${facts.reserve_nmm.toFixed(1)} N·mm`, status: facts.reserve_nmm > 0 ? 'pass' : 'fail', note: `At ${facts.force_n.toFixed(2)} N pull` },
    ],
    forces: [
      { label: `${facts.force_n.toFixed(2)} N pull`, origin: [162, 0, 100], vector: [pullLen, 0, 0], color: '#d95d16', attachTo: 'tray' },
    ],
    markers: [
      { label: `COM (${comX.toFixed(0)} mm)`, pos: [comX, 0, 128], plumbToZ: 0, color: liftRisk ? '#dc2626' : '#006e66', attachTo: null },
      { label: overhang ? `Front foot (+${span - shelfDepth} mm overhang)` : `Front pivot (${span} mm)`, pos: [span, -52, 10], plumbToZ: 0, color: overhang ? '#b91c1c' : '#334155', attachTo: null },
    ],
    source: { kind: 'builtin', ref: 'platform/engineering/caddy.py' },
  };
}

export function guideToScene(explorer, keeperRev = 'k1') {
  const revData = explorer.guide[keeperRev] || explorer.guide.k1;
  const isK2 = keeperRev === 'k2';
  const shoulder = revData.options.shoulder;
  const seatedCheck = shoulder?.checks?.running;
  const looseCheck = shoulder?.checks?.free;

  return {
    schema: 'workshop-scene/1',
    id: `guide:${keeperRev}`,
    title: `Cord guide · ${revData.revision}`,
    revision: revData.revision,
    question: 'Does the revised keeper keep seated running clearance valid without losing cord retention?',
    units: 'mm',
    parts: [
      {
        id: 'housing',
        label: 'Guide body',
        role: revData.members?.housing || 'Fixed housing mounted to frame',
        color: '#475569',
        opacity: 1,
        parent: null,
        explode: [0, 0, -20],
        motion: null,
        shapes: [
          { kind: 'box', min: [-36, -24, 0], max: [36, 24, 14] },
          { kind: 'box', min: [-36, -24, 14], max: [-20, 24, 52] },
          { kind: 'box', min: [20, -24, 14], max: [36, 24, 52] },
        ],
      },
      {
        id: 'axle',
        label: 'Wheel pin',
        role: 'Concentric axle supporting pulley rotation',
        color: '#94a3b8',
        opacity: 1,
        parent: null,
        explode: [0, 28, 0],
        motion: null,
        shapes: [{ kind: 'cylinder', center: [0, 0, 34], radius: 5, height: 52, axis: 'y', segments: 14 }],
      },
      {
        id: 'wheel',
        label: 'Pulley wheel',
        role: revData.members?.wheel || 'Rotates under cord pull; loose clearance stays valid on k2',
        color: '#0d7368',
        opacity: 1,
        parent: null,
        explode: [0, 0, 14],
        motion: { kind: 'rotate', pivot: [0, 0, 34], axis: [0, 1, 0], minDeg: 0, maxDeg: 180 },
        shapes: [
          { kind: 'cylinder', center: [0, 0, 34], radius: 17, height: 18, axis: 'y', segments: 18 },
          { kind: 'box', min: [-3, -10, 44], max: [3, 10, 52] },
        ],
      },
      {
        id: 'keeper',
        label: isK2 ? 'Keeper k2 (revised)' : 'Keeper k1 (baseline)',
        role: isK2 ? 'Revised retention cap — seated clearance is WITHHELD until re-measured' : 'Original seated keeper with verified running stack',
        color: isK2 ? '#d97706' : '#2563eb',
        opacity: 0.92,
        parent: null,
        explode: [0, 0, 36],
        motion: { kind: 'translate', axis: [0, 0, 1], min: 10, max: 0 },
        shapes: [
          { kind: 'box', min: [-34, -22, 52], max: [34, 22, isK2 ? 64 : 61] },
          { kind: 'box', min: [-12, -16, 48], max: [12, 16, 52] },
        ],
      },
      {
        id: 'cord',
        label: 'Guided cord',
        role: 'Translates over pulley groove under pull',
        color: '#d95d16',
        opacity: 1,
        parent: null,
        explode: [0, -24, 22],
        motion: { kind: 'translate', axis: [1, 0, 0], min: -16, max: 16 },
        shapes: [{ kind: 'cylinder', center: [0, 0, 50], radius: 2.5, height: 96, axis: 'x', segments: 10 }],
      },
    ],
    motion: { label: 'Keeper seat & pull', unit: '%', min: 0, max: 100, default: 100, cycle_s: 3.0 },
    checks: [
      { label: 'Loose wheel check', value: looseCheck?.result || 'clear', status: looseCheck?.result === 'clear' ? 'pass' : 'warn', note: 'Independent of keeper revision' },
      { label: 'Seated running check', value: seatedCheck?.result || 'unknown', status: seatedCheck?.result === 'clear' ? 'pass' : 'unknown', note: isK2 ? 'Invalidated by k2 — re-measure on bench' : 'Measured on k1' },
    ],
    forces: [{ label: 'Cord tension', origin: [48, 0, 50], vector: [22, 0, 0], color: '#d95d16', attachTo: 'cord' }],
    markers: [{ label: isK2 ? 'Re-measure k2 seated gap' : 'Verified k1 seated gap', pos: [0, -22, 52], plumbToZ: null, color: isK2 ? '#d97706' : '#006e66', attachTo: 'keeper' }],
    source: { kind: 'builtin', ref: 'platform/engineering/guide.py' },
  };
}

export function compartmentsToScene(caseItem, mode = 'split') {
  const isSplit = mode === 'split';
  const span = 160;
  const travel = 110;
  return {
    schema: 'workshop-scene/1',
    id: `compartments:${mode}`,
    title: isSplit ? 'Option B · Two split drawers' : 'Option A · One full drawer',
    revision: caseItem?.id || 'B1',
    question: isSplit
      ? 'Can contents be divided so only one half-drawer opens at a time while the twin stays parked?'
      : 'Single drawer carries the entire load out to full 110 mm reach at once.',
    units: 'mm',
    parts: [
      {
        id: 'shelf', label: 'Shelf (160 mm)', role: 'Supporting counter surface', color: '#d8bc93',
        opacity: 1, parent: null, explode: [0, 0, -26], motion: null,
        shapes: [{ kind: 'box', min: [-20, -82, -10], max: [span + 6, 82, 0] }],
      },
      {
        id: 'frame', label: 'Housing frame', role: 'Fixed enclosure with 160 mm support span', color: '#3c5366',
        opacity: 1, parent: null, explode: [0, 0, 0], motion: null,
        shapes: [
          { kind: 'box', min: [0, -64, 0], max: [span, 64, 48] },
          ...(isSplit ? [{ kind: 'box', min: [4, -4, 48], max: [span - 4, 4, 96] }] : []),
        ],
      },
      ...(isSplit ? [
        {
          id: 'drawer_active', label: 'Active half-drawer', role: 'Slides out 110 mm with half payload', color: '#0d7368',
          opacity: 1, parent: null, explode: [0, -26, 28],
          motion: { kind: 'translate', axis: [1, 0, 0], min: 0, max: travel },
          shapes: [
            { kind: 'box', min: [8, -58, 50], max: [152, -7, 98] },
            { kind: 'box', min: [152, -40, 74], max: [160, -24, 88] },
          ],
        },
        {
          id: 'drawer_parked', label: 'Parked twin drawer', role: 'Stays home as counterweight behind the front pivot', color: '#2563eb',
          opacity: 1, parent: null, explode: [0, 26, 28],
          motion: null,
          shapes: [
            { kind: 'box', min: [8, 7, 50], max: [152, 58, 98] },
            { kind: 'box', min: [152, 24, 74], max: [160, 40, 88] },
          ],
        },
      ] : [
        {
          id: 'drawer_single', label: 'Single full drawer', role: 'Moves 100% of payload to 110 mm at once', color: '#d97706',
          opacity: 1, parent: null, explode: [0, 0, 32],
          motion: { kind: 'translate', axis: [1, 0, 0], min: 0, max: travel },
          shapes: [
            { kind: 'box', min: [8, -58, 50], max: [152, 58, 98] },
            { kind: 'box', min: [152, -22, 74], max: [161, 22, 88] },
          ],
        },
      ]),
    ],
    motion: { label: 'Drawer stroke', unit: 'mm', min: 0, max: travel, default: travel, cycle_s: 3.4 },
    checks: caseItem ? [
      { label: 'Case', value: `${caseItem.id} · ${caseItem.title}`, status: caseItem.margin_nmm > 0 ? 'pass' : 'fail', note: caseItem.summary || '' },
      { label: 'Lift margin', value: `${caseItem.margin_nmm > 0 ? '+' : ''}${caseItem.margin_nmm.toFixed(2)} N·mm`, status: caseItem.margin_nmm > 0 ? 'pass' : 'fail', note: 'From deterministic assembly.py' },
    ] : [],
    forces: [{ label: 'Pull', origin: [162, isSplit ? -32 : 0, 82], vector: [36, 0, 0], color: '#d95d16', attachTo: isSplit ? 'drawer_active' : 'drawer_single' }],
    markers: [],
    source: { kind: 'builtin', ref: 'docs/caddy-compartments.yaml' },
  };
}

export const SCENE_CHAT_PROMPT_EXAMPLE = `Publish a new workshop-scene/1 model into Engineering Studio using publish-scene. Include:
- fixed housing + moving parts with exact mm boxes/cylinders and translate or rotate motion joints
- for multi-step motion, show the full forward cycle including pickup, hold, release and reset with named motion.stages, independent joint keyframes and contact close-ups. Show what actually moves the payload.
- part roles and explode offsets so I can inspect clearances
- deterministic check cards (pass/warn/fail/unknown)
Then let me orbit it, play the motion, and click 3D areas to mark up changes.`;

/** Synthetic close-up: the gate lifts independently, then the shuttle goes past it. */
export function sceneCycleExample() {
  return {
    schema:'workshop-scene/1', id:'swing-gate-cycle', title:'Sliding latch · complete cycle',
    question:'Watch the orange gate and both ends of the green shuttle. When can the gate lower again?',
    parts:[
      {id:'track', label:'Track and stop', color:'#51697c', explode:[0,0,-12],
        boxes:[[0,-14,0,90,14,4],[79,-12,4,85,12,16],[52,10,4,62,14,36]]},
      {id:'shuttle', label:'Shuttle', color:'#008573', explode:[0,-20,0], boxes:[[24,-8,4,55,8,20]],
        motion:{kind:'translate',axis:[1,0,0],keyframes:[[0,-20],[18,0],[42,0],[60,24],[68,24],[88,-20],[100,-20]]}},
      {id:'gate', label:'Pivoting gate', color:'#dc791d', explode:[0,0,18], boxes:[[55,-8,12,59,8,32]],
        motion:{kind:'rotate',axis:[0,1,0],pivot:[57,0,32],keyframes:[[0,0],[28,0],[42,-75],[88,-75],[100,0]]}},
      {id:'pin', label:'Axle', color:'#324c68', explode:[0,20,0],
        shapes:[{kind:'cylinder',axis:'y',center:[57,0,32],radius:1.8,height:28}]},
    ],
    motion:{label:'Cycle',cycle_s:12,stages:[
      {at:0, label:'Approach', note:'The shuttle approaches the closed gate.'},
      {at:18, label:'Hold', note:'The gate stops the shuttle. Both parts pause.'},
      {at:28, label:'Lift', note:'The orange gate swings out of the way before the shuttle moves.'},
      {at:42, label:'Pass', note:'The shuttle moves under the raised gate.'},
      {at:60, label:'At the stop', note:'Check the far end. The shuttle meets the fixed stop.'},
      {at:68, label:'Withdraw', note:'The gate stays raised for the entire return.'},
      {at:88, label:'Reset', note:'Only now can the gate close.'},
    ],details:[
      {label:'Gate clearance',view:'side',center:[58,0,22],span:54,parts:['shuttle','gate','pin']},
      {label:'End stop',view:'side',center:[76,0,12],span:40,parts:['shuttle','track']},
    ]},
    checks:[{label:'Motion',value:'Illustrated',status:'unknown',note:'Prescribed positions only. No forces or tolerances evaluated.'}],
  };
}
