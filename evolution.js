// First publication keeps its original scene ID, including for old markup and saved selections.
// Later snapshots have a reserved :N suffix (not valid inside a workshop-scene ID).
import { visualStep, visualDuplicate } from './visual-log.js';
import { MAX_SCENES, makeScene, inspectScene } from './scene.js';

const evBytes = new TextEncoder();
const evLimit = { events:768, bytes:3 * 1024 * 1024, snapshots:192 };
export function storage(book) {
  const near = book.items.length >= .85*evLimit.snapshots || book.latest.size >= .85*MAX_SCENES ||
    book.events >= .85*evLimit.events || book.bytes >= .85*evLimit.bytes;
  return { near, views:book.latest.size, snapshots:book.items.length, events:book.events, bytes:book.bytes,
    maxViews:MAX_SCENES, maxSnapshots:evLimit.snapshots, maxEvents:evLimit.events, maxBytes:evLimit.bytes };
}
const evKinds = ['test', 'idea', 'decision', 'constraint'];
function evText(value, max, label, required = false) {
  if (value == null) value = '';
  if (typeof value !== 'string' || /[\x00-\x08\x0b-\x1f\x7f\ud800-\udfff]/u.test(value)) throw Error(`Invalid ${label}.`);
  const s = value.trim();
  if ((required && !s) || evBytes.encode(s).length > max) throw Error(`Check ${label} (up to ${max} bytes).`);
  return s;
}
function evLabels(input) {
  const project = evText(input.project, 80, 'project');
  const version = evText(input.version, 40, 'design version');
  if (Boolean(project) !== Boolean(version) || /\n/.test(project + version)) throw Error('Give both project and design version.');
  return { project, version, change: evText(input.change, 480, 'change'), why: evText(input.why, 480, 'reason') };
}
export function sameProject(a, b) {
  return !!a && !!b && (a.project ? a.project === b.project : !b.project && a.scene.id === b.scene.id);
}
function evGet(book, key) {
  const item = book.byKey.get(key);
  if (!item) throw Error('Unknown snapshot. Refresh the review and choose the exact view.');
  return item;
}
function evStep(book, input, validated = null) {
  const { action, at, by } = input;
  if (!['legacy', 'chat', 'person', 'preview'].includes(by) || !Number.isSafeInteger(at) || at < 0) throw Error('Invalid event origin.');
  const head = {action, at, by};
  if (action === 'publish') {
    const scene = validated ?? makeScene(input.scene);
    const old = book.latest.get(scene.id);
    const meta = evLabels(input);
    const previous = evText(input.previous, 48, 'previous snapshot');
    const seq = old ? old.seq + 1 : 1;
    const key = old ? `${scene.id}:${seq}` : scene.id;
    if (book.items.length >= evLimit.snapshots || (!old && book.latest.size >= MAX_SCENES)) throw Error('Review view limit reached. Start a new review; no history was dropped.');
    const item = { ...head, key, seq, scene, ...meta, previous, archived: false };
    if (previous !== (old?.key ?? '')) throw Error('Invalid previous snapshot: choose the last publication of this view.');
    if (old && !sameProject(item, old)) throw Error('A view ID belongs to one project. Organize it first or choose another ID.');
    book.items.push(item);
    book.byKey.set(key, item);
    book.latest.set(scene.id, item);
    return { ...head, scene, ...meta, previous };
  }
  if (action === 'group') {
    if (!Array.isArray(input.keys) || !input.keys.length || input.keys.length > evLimit.snapshots || new Set(input.keys).size !== input.keys.length) throw Error('Select the views to organize.');
    const meta = evLabels(input);
    const items = input.keys.map(key => evGet(book, key));
    for (const item of items) Object.assign(item, meta);
    for (const item of book.items) {
      if (!sameProject(item, book.latest.get(item.scene.id)) || (item.previous && !sameProject(item, evGet(book,item.previous)))) {
        throw Error('Keep all revisions of a linked view in the same project.');
      }
    }
    for (const note of book.notes) {
      if (note.retestOf && !sameProject(evGet(book, note.snapshot), evGet(book, book.notes.find(n => n.id === note.retestOf).snapshot))) throw Error('Keep a retest with its original issue.');
    }
    return { ...head, keys: [...input.keys], ...meta };
  }
  const item = evGet(book, input.snapshot);
  const snapshot = item.key;
  if (action === 'archive' || action === 'restore') {
    if (by === 'chat') throw Error('Only a person can archive or restore views.');
    if (book.latest.get(item.scene.id) !== item) throw Error('This view has a newer snapshot.');
    item.archived = action === 'archive';
    return { ...head, snapshot };
  }
  if (action === 'visual') return visualStep(book,head,item,input);
  if (action !== 'feedback') throw Error('Unknown review action.');
  const kind = input.kind;
  if (!evKinds.includes(kind)) throw Error('Choose test, idea, decision or constraint.');
  const words = evText(input.words, 1200, 'original words', true);
  const evidence = evText(input.evidence, 160, 'evidence reference');
  const observed = evText(input.observed, 480, 'observation');
  const issue = evText(input.issue, 480, 'open issue');
  const hypothesis = evText(input.hypothesis, 480, 'hypothesis');
  const proposed = evText(input.proposed, 480, 'proposal');
  const retestOf = evText(input.retestOf, 12, 'issue ID');
  const outcome = evText(input.outcome, 24, 'outcome');
  if (kind !== 'test' && (observed || outcome || retestOf)) throw Error('Only a reported physical test can have an observation or retest.');
  if (retestOf || outcome) {
    const earlier = book.notes.find(n => n.id === retestOf);
    if (!earlier?.issue || !sameProject(item, evGet(book, earlier.snapshot)) || !['persists','reported-fixed'].includes(outcome) || !observed) {
      throw Error('Retest an existing issue in this project with an observation and an explicit result.');
    }
  }
  const fields = {snapshot, kind, words, ...(evidence ? {evidence} : {}), observed, issue, hypothesis, proposed, retestOf, outcome};
  const id = `F${book.notes.length + 1}`;
  book.notes.push({ ...head, ...fields, id, project: item.project, version: item.version });
  return { ...head, ...fields };
}

// Build a fresh projection. Original v1 scene rows are read-only and never rewritten.
export function evolution(rows) {
  if (!Array.isArray(rows) || rows.length > evLimit.events) throw Error('Review history limit reached. Start another review.');
  const book = { visuals: /** @type {{id:string,snapshot:string}[]} */ ([]), items: /** @type {object[]} */ ([]), notes: /** @type {{id:string,snapshot:string}[]} */ ([]), latest: new Map(), byKey: new Map(), bytes: 0, events:rows.length };
  for (const raw of rows) {
    if (typeof raw !== 'string' || (book.bytes += evBytes.encode(raw).length) > evLimit.bytes) throw Error('Review history exceeds 3 MiB. No history was dropped.');
    const parsed = JSON.parse(raw);
    if (parsed?.schema === 'workshop-scene/1') {
      const {scene} = inspectScene(raw);
      if (book.latest.has(scene.id)) throw Error('Duplicate original scene.');
      evStep(book, {action:'publish', scene, by:'legacy', at:0},scene);
    } else {
      const clean = evStep(book, parsed);
      if (JSON.stringify(clean) !== raw) throw Error('Non-canonical review history.');
    }
  }
  // A label correction applies to all projections of a snapshot, including existing reports.
  for (const note of book.notes) {
    const target = evGet(book,note.snapshot);
    note.project = target.project;
    note.version = target.version;
  }
  return book;
}
export function activeSnapshots(book) { return [...book.latest.values()].filter(s => !s.archived); }
export function openIssues(book, active) {
  const results = new Map(book.notes.filter(n => n.retestOf).map(n => [n.retestOf, n.outcome]));
  return book.notes.filter(n => n.issue && (!active || sameProject(active, book.byKey.get(n.snapshot))) && results.get(n.id) !== 'reported-fixed');
}
export function describeSnapshot(item) {
  const { scene, key, seq, project, version, previous, change, why, archived, at } = item;
  return { key, id:scene.id, title:scene.title, revision:scene.revision, seq, project, version, previous, change, why, archived, at };
}

// Execute inside ONE Review-owned transaction. Only trusted callers choose origin and time.
export function appendIteration(rows, request, by, at) {
  const book = evolution(rows);
  if (!request || typeof request !== 'object' || Array.isArray(request)) throw Error('Expected a review event.');
  let input = { ...request, by, at };
  let result = 'saved', validated = null;
  if (request.action === 'publish') {
    const scene = makeScene(request.scene);
    validated = scene;
    const meta = request.scene.evolution ?? {};
    if (!meta || typeof meta !== 'object' || Array.isArray(meta)) throw Error('Invalid evolution metadata.');
    const old = book.latest.get(scene.id);
    const same = book.items.find(i => i.scene.id === scene.id && JSON.stringify(i.scene) === JSON.stringify(scene) && (!meta.version || (meta.project === i.project && meta.version === i.version)));
    if (same) {
      if (old !== same) throw Error('Already in history. Open the existing snapshot or publish a new revision.');
      if (same.archived) throw Error('This view is archived. Restore it in Evolution.');
      return { raw:null, result:same.key };
    }
    if (old?.archived) throw Error('Restore the archived view before publishing.');
    if (old && !meta.previous) throw Error('Include evolution.previous with the latest snapshot key from list-evolution.');
    if (meta.previous && old && old.key !== meta.previous) throw Error('Stale base. Read the latest snapshot before publishing.');
    input = { action:'publish', by, at, scene, project: meta.project ?? old?.project,
      version: meta.version ?? old?.version,
      change: meta.change, why: meta.why, previous: meta.previous ?? old?.key ?? '' };
  } else if (request.action === 'group' && Array.isArray(request.keys)) {
    const meta = evLabels(request);
    if (request.keys.length && request.keys.every(key => Object.entries(meta).every(([k,v]) => evGet(book,key)[k] === v))) return {raw:null,result};
    if (request.expected !== undefined && request.expected !== rows.length) throw Error('Stale grouping. Check Evolution and select the views again.');
  } else if (request.action === 'archive' || request.action === 'restore') {
    if (by === 'chat') throw Error('Only a person can archive or restore views.');
    if (evGet(book,request.snapshot).archived === (request.action === 'archive')) return {raw:null,result};
  }
  if (request.action==='visual' && by==='person') {
    const duplicate=visualDuplicate(book,input);
    if(duplicate)return {raw:null,result:duplicate};
  }
  const op = evStep(book, input, validated);
  if(op.action==='visual')result=book.visuals.at(-1).id;
  if (op.action === 'publish') result = book.items.at(-1).key;
  if (op.action === 'feedback') {
    const note = book.notes.at(-1);
    const previous = book.notes.slice(0,-1);
    const identical = n => n.evidence === note.evidence && Object.keys(op).every(k => k === 'at' || n[k] === note[k]);
    // A later retest can reopen an issue; do not swallow a new report after that transition.
    const match = note.retestOf ? previous.findLast(n => n.retestOf === note.retestOf) : previous.find(identical);
    if (match && identical(match)) return {raw:null, result:match.id};
    result = note.id;
  }
  const raw = JSON.stringify(op);
  if (rows.length >= evLimit.events || book.bytes + evBytes.encode(raw).length > evLimit.bytes) throw Error('Review is full. Nothing was removed. Start another review.');
  // Never persist an event that fails validation after serialization (e.g. rounded-away geometry).
  if (op.action === 'publish' && JSON.stringify(makeScene(JSON.parse(raw).scene)) !== JSON.stringify(op.scene)) {
    throw Error('This model changes on rounding. Use stable values at 0.01 mm precision.');
  }
  return {raw, result};
}

// Geometry is compared by stable part IDs, never by array position or a fuzzy name match.
export function sceneDelta(before, after) {
  const old = new Map(before.parts.map(p => [p.id,p]));
  const added = [], removed = [], changed = [], details = [];
  const dims = ['X','Y','Z'];
  const round = n => Number(n.toFixed(3));
  const describe = (name, a, b) => {
    const delta = round(b - a);
    if (delta) details.push(`${name}: ${round(a)} → ${round(b)} mm (${delta > 0 ? '+' : ''}${delta})`);
  };
  for (const part of after.parts) {
    const p = old.get(part.id);
    if (!p) { added.push(part.id); continue; }
    old.delete(part.id);
    if (['motion','parent','shapes'].some(k => JSON.stringify(p[k]) !== JSON.stringify(part[k]))) changed.push(part.id);
    if (p.motion?.kind === 'translate' && part.motion?.kind === 'translate') describe(`${part.label} travel`, p.motion.max - p.motion.min, part.motion.max - part.motion.min);
    if (p.shapes.length !== 1 || part.shapes.length !== 1) continue;
    const a = p.shapes[0], b = part.shapes[0];
    if (a.kind === 'box' && b.kind === 'box') dims.forEach((d,i) => describe(`${part.label} ${d}`,a.max[i]-a.min[i],b.max[i]-b.min[i]));
    if (a.kind === 'cylinder' && b.kind === 'cylinder' && a.axis === b.axis) {
      describe(`${part.label} diameter`,2*a.radius,2*b.radius);
      describe(`${part.label} height`,a.height,b.height);
    }
  }
  removed.push(...old.keys());
  return {added, removed, changed, details};
}

// Same-ID publications promise a shared frame. Refuse overlays when that cannot be reconciled
// with the stored geometry. A toggle is still useful when moving parts are incompatible.
export function comparisonBlock(before, after) {
  if (before.id !== after.id) return 'Choose an earlier snapshot of this view.';
  if (before.units !== after.units) return 'Different units.';
  const pairs = after.parts.map(b => [before.parts.find(a=>a.id === b.id), b]).filter(([a])=>a);
  if (!pairs.length) return 'No shared part IDs.';
  const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  if (before.motion?.unit !== after.motion?.unit || pairs.some(([a,b]) =>
    a.parent !== b.parent || a.motion?.kind !== b.motion?.kind || !equal(a.motion?.axis,b.motion?.axis))) {
    return 'Different motion or parent frames.';
  }
  const anchored = pairs.some(([a,b]) => {
    if (a.motion || a.parent) return false;
    return a.shapes.some((x,i) => {
      const y = b.shapes[i];
      if (x.kind !== y?.kind) return false;
      if (x.kind === 'box') return equal(x.min,y.min) || equal(x.max,y.max);
      if (x.kind === 'cylinder') return x.axis === y.axis && equal(x.center,y.center);
      return equal(x,y);
    });
  });
  return anchored ? '' : 'No shared fixed datum to check the origin.';
}
