// Worker-only still of already readable, validated snapshots. No DOM, paths or image uploads.
import { crc32, deflateSync } from 'node:zlib';
import { v3dNormal, v3dParseHex, v3dShapePolygons } from './view3d.js';
import { sceneLocalToWorld } from './scene.js';

export function png(pixels, w, h) {
  const chunk = (name, bytes) => {
    const b = Buffer.alloc(12 + bytes.length);
    b.writeUInt32BE(bytes.length);
    b.write(name, 4);
    b.set(bytes, 8);
    b.writeUInt32BE(crc32(b.subarray(4, -4)), 8 + bytes.length);
    return b;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w);
  header.writeUInt32BE(h, 4);
  header.set([8, 2], 8);
  const scan = Buffer.alloc(h * (3 * w + 1));
  for (let y = 0; y < h; y++) scan.set(pixels.subarray(3 * w * y, 3 * w * (y + 1)), 1 + y * (3 * w + 1));
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(scan)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const cameras = { iso: [-0.62, 0.42], front: [0, 0], end: [-Math.PI / 2, 0], top: [0, Math.PI / 2] };
// Scanline polygon fill with interpolated depth handles concave prism caps and long rails.
function draw(faces, place, w, h, budget) {
  const depth = new Float64Array(w * h).fill(Infinity),
    rgb = Buffer.alloc(w * h * 3);
  for (let j = 0; j < rgb.length; j += 3) {
    rgb[j] = 244;
    rgb[j + 1] = 247;
    rgb[j + 2] = 248;
  }
  for (const { poly, color } of faces) {
    const v = poly.map(place),
      ys = v.map((q) => q.y),
      lo = Math.max(0, Math.ceil(Math.min(...ys))),
      hi = Math.min(h, Math.ceil(Math.max(...ys)));
    budget((hi - lo) * v.length);
    for (let y = lo; y < hi; y++) {
      const cuts = [];
      for (let i = 0; i < v.length; i++) {
        const a = v[i],
          b = v[(i + 1) % v.length];
        if (a.y > y === b.y > y) continue;
        const t = (y - a.y) / (b.y - a.y);
        cuts.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
      }
      cuts.sort((a, b) => a.x - b.x);
      for (let i = 0; i + 1 < cuts.length; i += 2) {
        const a = cuts[i],
          b = cuts[i + 1],
          left = Math.max(0, Math.ceil(a.x)),
          right = Math.min(w, Math.ceil(b.x));
        budget(right - left);
        for (let x = left; x < right; x++) {
          const f = (x - a.x) / (b.x - a.x),
            z = a.z + f * (b.z - a.z),
            at = y * w + x;
          if (z >= depth[at]) continue;
          depth[at] = z;
          const edge = x - a.x < 0.9 || b.x - x < 0.9 || y === lo || y === hi - 1 ? 0.82 : 1;
          for (let j = 0; j < 3; j++) rgb[3 * at + j] = Math.round(color[j] * edge);
        }
      }
    }
  }
  return rgb;
}
/** @param {object} book - Validated by evolution().
 * @param {{snapshot: string, reference?:string, camera?:string, phase?:number, explode?:boolean}} options */
export function renderVisual(book, options) {
  const { snapshot, reference, camera = 'iso', explode = false } = options;
  let phase = options.phase;
  const view = book.byKey.get(snapshot),
    earlier = reference ? book.byKey.get(reference) : null;
  if (!view || view.archived || book.latest.get(view.scene.id)?.archived || !Object.hasOwn(cameras, camera))
    throw Error('Choose an accessible stored view and a supported camera.');
  if (reference && (!earlier || earlier.archived || earlier.scene.id !== view.scene.id || earlier.seq >= view.seq))
    throw Error('Choose a preceding snapshot of this view.');
  const motion = view.scene.motion;
  if (phase === undefined)
    phase =
      motion && motion.max > motion.min ? (100 * (motion.default - motion.min)) / (motion.max - motion.min) : 100;
  if (!Number.isFinite(phase) || phase < 0 || phase > 100)
    throw Error('Use normalized travel from 0 through 100.');
  const [yaw, pitch] = cameras[camera],
    cy = Math.cos(yaw),
    sy = Math.sin(yaw),
    cp = Math.cos(pitch),
    sp = Math.sin(pitch);
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    work = 36000000,
    vertices = 0,
    opaque = false;
  const budget = (n) => {
    work -= Math.max(0, n);
    if (work < 0) throw Error('Visual drawing exceeds the bounded work limit.');
  };
  const views = earlier ? [earlier, view] : [view];
  const pages = views.map(({ scene }) => {
    const faces = [];
    for (const part of scene.parts) {
      if (part.opacity < 1) opaque = true;
      for (const shape of part.shapes)
        for (const pts of v3dShapePolygons(shape)) {
          vertices += pts.length;
          if (vertices > 60000) throw Error('Too many vertices for a visual drawing.');
          const world = pts.map((p) => sceneLocalToWorld(scene, part.id, p, phase / 100, explode ? 1 : 0));
          const n = v3dNormal(world),
            shade = 0.67 + 0.42 * Math.abs(-0.36 * n[0] - 0.48 * n[1] + 0.8 * n[2]);
          const color = v3dParseHex(part.color).map((c) => Math.min(255, Math.round(c * shade)));
          const poly = world.map(([a, b, c]) => {
            const x = a * cy - b * sy,
              q = a * sy + b * cy,
              y = -q * sp - c * cp,
              z = q * cp - c * sp;
            x0 = Math.min(x0, x);
            x1 = Math.max(x1, x);
            y0 = Math.min(y0, y);
            y1 = Math.max(y1, y);
            return { x, y, z };
          });
          faces.push({ poly, color });
        }
    }
    return faces;
  });
  const w = earlier ? 540 : 800,
    h = 508,
    scale = 0.9 * Math.min(w / Math.max(0.001, x1 - x0), h / Math.max(0.001, y1 - y0));
  if (!Number.isFinite(scale) || vertices === 0) throw Error('Nothing to draw.');
  const place = ({ x, y, z }) => ({
    x: w * 0.5 + (x - (x0 + x1) / 2) * scale,
    y: h * 0.5 + (y - (y0 + y1) / 2) * scale,
    z,
  });
  const width = w * views.length,
    pixels = Buffer.alloc(width * h * 3);
  for (const [i, faces] of pages.entries()) {
    const page = draw(faces, place, w, h, budget);
    for (let y = 0; y < h; y++) pixels.set(page.subarray(y * w * 3, (y + 1) * w * 3), (y * width + i * w) * 3);
  }
  if (earlier) for (let j = 0; j < h; j++) pixels.set([176, 192, 199], 3 * (j * width + w));
  const meta = {
    leftToRight: views.map((v) => ({ snapshot: v.key, revision: v.scene.revision, version: v.version })),
    camera,
    normalizedPercent: phase,
    exploded: explode,
    transparentPartsDrawnOpaque: opaque,
    limits:
      'Unlabelled orthographic sketch of shared scene primitives only, matched size and pose fraction. Not the private picture study, actual finish, insertion path, physical test or approval.',
  };
  return { image: { type: 'image', mimeType: 'image/png', data: png(pixels, width, h).toString('base64') }, meta };
}
