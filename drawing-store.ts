// Saved sheets are immutable illustrations, NOT geometry or verified measurements.
// Accept bounded RGB samples only, never HTML, SVG, a path, or an uploaded encoded image.
import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import { png } from './visual-render.js';
import { evolution } from './evolution.js';

type Sheet = { id: string; at: number; hash: string; info: string; image: string };
const limit = 12 * 1024 * 1024;
function text(value: unknown, max: number): string {
  if (typeof value !== 'string' || value.length > max || /[\0-\x08\x0b\x0c\x0e-\x1f]/.test(value))
    throw Error('Check the drawing text.');
  return value.trim();
}
function digest(info: string, image: string) {
  return createHash('sha256').update(info).update('\n').update(image).digest('hex');
}
function inspect(raw: string, index: number): Sheet {
  const s = JSON.parse(raw);
  if (
    s?.id !== `D${index + 1}` ||
    !Number.isSafeInteger(s.at) ||
    s.at < 0 ||
    typeof s.image !== 'string' ||
    !s.image.startsWith('iVBORw0KGgo') ||
    typeof s.info !== 'string' ||
    digest(s.info, s.image) !== s.hash ||
    JSON.parse(s.info)?.v !== 1
  )
    throw Error('Drawing history is damaged.');
  return s;
}
function header(s: Sheet) {
  return { ...JSON.parse(s.info), id: s.id, at: s.at, hash: s.hash };
}
export function drawingIndex(rows: string[]) {
  try {
    return rows.map((raw, i) => JSON.stringify(header(inspect(raw, i))));
  } catch {
    return ['{"status":"INVALID"}'];
  }
}
export function readDrawing(rows: string[], id: string) {
  if (!/^D[1-9]\d{0,2}$/.test(id)) throw Error('Choose a saved drawing.');
  const i = Number(id.slice(1)) - 1;
  if (!rows[i]) throw Error('Drawing not found in this Review.');
  const sheet = inspect(rows[i], i);
  return { meta: header(sheet), image: sheet.image };
}
function source(raw: any, timeline: string[]) {
  if (raw?.kind === 'idea') return { kind: 'idea', label: 'Blank sketch' };
  const pose = raw?.pose;
  if (
    !Array.isArray(pose) ||
    pose.length !== 7 ||
    !pose.every((n) => Number.isFinite(n) && Math.abs(n) < 1e7) ||
    pose[0] < 0 ||
    pose[0] > 1 ||
    pose[1] < 0 ||
    pose[1] > 1 ||
    pose[4] <= 0
  )
    throw Error('Invalid frozen camera.');
  const part = text(raw.part, 80);
  const base = { part, pose, camera: text(raw.camera, 20) };
  if (raw.kind === 'scene') {
    const book = evolution(timeline),
      snapshot = text(raw.snapshot, 48),
      item = book.byKey.get(snapshot);
    if (
      !item ||
      item.archived ||
      book.latest.get(item.scene.id)?.archived ||
      (part && !item.scene.parts.some((p: { id: string }) => p.id === part))
    )
      throw Error('Reopen the exact model before drawing.');
    return {
      kind: 'scene',
      snapshot,
      label: item.scene.title,
      revision: item.scene.revision,
      project: item.project,
      version: item.version,
      ...base,
    };
  }
  if (raw.kind === 'stl') {
    const files = raw.files;
    if (
      !Array.isArray(files) ||
      !files.length ||
      files.length > 8 ||
      !files.every((v) => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v))
    )
      throw Error('Reimport the part for a file identity.');
    return { kind: 'stl', label: 'STL view', files, ...base };
  }
  if (
    raw.kind === 'reference' &&
    ['caddy', 'guide', 'compartments'].includes(raw.reference) &&
    text(raw.variant, 80).startsWith(raw.reference + ':')
  )
    return {
      kind: 'reference',
      reference: raw.reference,
      variant: text(raw.variant, 80),
      label: `Reference: ${text(raw.variant, 80)}`,
      ...base,
    };
  throw Error('Choose an idea or a frozen part.');
}

export function prepareDrawing(request: string, timeline: string[]) {
  if (request.length > 800000) throw Error('Drawing is too large.');
  const q = JSON.parse(request),
    { width, height, pixels } = q;
  if (
    ![width, height].every((v) => Number.isInteger(v) && v >= 16 && v <= 1600) ||
    width * height > 1600000 ||
    typeof pixels !== 'string' ||
    !pixels.length ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(pixels)
  )
    throw Error('Invalid drawing size or pixels.');
  const size = width * height * 3;
  const rgb = inflateSync(Buffer.from(pixels, 'base64'), { maxOutputLength: size });
  if (rgb.length !== size) throw Error('Incomplete drawing.');
  const image = png(rgb, width, height).toString('base64');
  if (image.length > 800000) throw Error('Drawing too detailed. Try a smaller image.');
  const parent = text(q.parent ?? '', 4);
  const info = JSON.stringify({
    v: 1,
    width,
    height,
    title: text(q.title, 90),
    note: text(q.note, 480),
    source: source(q.source, timeline),
    parent,
  });
  return { info, image, hash: digest(info, image) };
}

// Deduplicate retries inside the value update. Never silently replace or evict prior drawings.
export function appendDrawing(rows: string[], input: ReturnType<typeof prepareDrawing>, at: number) {
  const existing = rows.map(inspect);
  const duplicate = existing.find((s) => s.hash === input.hash);
  if (duplicate) return { rows, meta: header(duplicate) };
  const { parent, source } = JSON.parse(input.info);
  if (parent && JSON.stringify(readDrawing(rows, parent).meta.source) !== JSON.stringify(source))
    throw Error('A copy must keep its original drawing source.');
  const sheet = { ...input, at, id: `D${rows.length + 1}` };
  const raw = JSON.stringify(sheet);
  if (rows.length >= 160 || rows.reduce((n, s) => n + Buffer.byteLength(s), Buffer.byteLength(raw)) > limit)
    throw Error('Drawing history is full. Download the PNG to keep your work.');
  return { rows: [...rows, raw], meta: header(sheet) };
}
