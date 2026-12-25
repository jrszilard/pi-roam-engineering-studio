// Zero-dependency Binary & ASCII STL parser + adaptive triangle sampler for Engineering Studio 3D view.
// Produces compact mesh shapes compatible with workshop-scene/1 parts (including motion, explode, and 3D markup).

export const MAX_STL_BYTES = 12 * 1024 * 1024;
const STL_MAX_RENDER_TRIS = 3600;

function stlNormal(ax, ay, az, bx, by, bz, cx, cy, cz) {
  const ux = bx - ax, uy = by - ay, uz = bz - az;
  const vx = cx - ax, vy = cy - ay, vz = cz - az;
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

function stlIsBinary(bytes) {
  if (bytes.byteLength < 84) return false;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = dv.getUint32(80, true);
  if (84 + count * 50 === bytes.byteLength && count > 0) return true;
  // Some exporters pad trailing bytes; check non-ASCII header fallback only if text doesn't start with "solid"
  const head = new TextDecoder('ascii').decode(bytes.subarray(0, Math.min(80, bytes.byteLength))).trimStart();
  if (!head.startsWith('solid')) return 84 + count * 50 <= bytes.byteLength && count > 0;
  // Distinguish binary STL whose header happens to start with "solid"
  const sample = new TextDecoder('ascii').decode(bytes.subarray(0, Math.min(512, bytes.byteLength)));
  return !sample.includes('facet') && 84 + count * 50 <= bytes.byteLength && count > 0;
}

export function parseStlBytes(input) {
  const bytes = input instanceof Uint8Array
    ? input
    : input instanceof ArrayBuffer
      ? new Uint8Array(input)
      : (() => { throw Error('STL input must be Uint8Array or ArrayBuffer.'); })();
  if (!bytes.byteLength || bytes.byteLength > MAX_STL_BYTES) {
    throw Error(`STL file must be 1 byte..${Math.round(MAX_STL_BYTES / (1024 * 1024))} MB.`);
  }

  let triCount = 0;
  let allCoords = null; // Float32Array(triCount * 9)
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  const grow = (x, y, z) => {
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  };

  if (stlIsBinary(bytes)) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    triCount = dv.getUint32(80, true);
    if (triCount <= 0 || 84 + triCount * 50 > bytes.byteLength) {
      throw Error('Corrupt binary STL triangle count.');
    }
    const stride = Math.max(1, Math.ceil(triCount / STL_MAX_RENDER_TRIS));
    const keptCount = Math.ceil(triCount / stride);
    allCoords = new Float32Array(keptCount * 9);
    let out = 0;
    let off = 84;
    for (let i = 0; i < triCount; i++) {
      const ax = dv.getFloat32(off + 12, true), ay = dv.getFloat32(off + 16, true), az = dv.getFloat32(off + 20, true);
      const bx = dv.getFloat32(off + 24, true), by = dv.getFloat32(off + 28, true), bz = dv.getFloat32(off + 32, true);
      const cx = dv.getFloat32(off + 36, true), cy = dv.getFloat32(off + 40, true), cz = dv.getFloat32(off + 44, true);
      off += 50;
      if (!Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isFinite(az)) continue;
      grow(ax, ay, az); grow(bx, by, bz); grow(cx, cy, cz);
      if (i % stride === 0 && out + 9 <= allCoords.length) {
        allCoords[out++] = ax; allCoords[out++] = ay; allCoords[out++] = az;
        allCoords[out++] = bx; allCoords[out++] = by; allCoords[out++] = bz;
        allCoords[out++] = cx; allCoords[out++] = cy; allCoords[out++] = cz;
      }
    }
    allCoords = allCoords.subarray(0, out);
  } else {
    const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    const re = /vertex\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)/g;
    const verts = [];
    let m;
    while ((m = re.exec(text)) !== null) {
      const x = Number(m[1]), y = Number(m[2]), z = Number(m[3]);
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
        verts.push(x, y, z);
        grow(x, y, z);
      }
    }
    triCount = Math.floor(verts.length / 9);
    if (triCount <= 0) throw Error('No triangles found in ASCII STL.');
    const stride = Math.max(1, Math.ceil(triCount / STL_MAX_RENDER_TRIS));
    const keptCount = Math.ceil(triCount / stride);
    allCoords = new Float32Array(keptCount * 9);
    let out = 0;
    for (let i = 0; i < triCount; i += stride) {
      const base = i * 9;
      for (let k = 0; k < 9; k++) allCoords[out++] = verts[base + k];
    }
    allCoords = allCoords.subarray(0, out);
  }

  if (!Number.isFinite(minX)) throw Error('STL contains no valid geometry.');

  // Convert sampled triangles into lightweight polygon + precomputed normal array for fast Canvas 2D rendering
  const kept = Math.floor(allCoords.length / 9);
  const tris = new Array(kept);
  for (let i = 0; i < kept; i++) {
    const o = i * 9;
    const ax = allCoords[o], ay = allCoords[o + 1], az = allCoords[o + 2];
    const bx = allCoords[o + 3], by = allCoords[o + 4], bz = allCoords[o + 5];
    const cx = allCoords[o + 6], cy = allCoords[o + 7], cz = allCoords[o + 8];
    tris[i] = {
      pts: [[ax, ay, az], [bx, by, bz], [cx, cy, cz]],
      n: stlNormal(ax, ay, az, bx, by, bz, cx, cy, cz),
    };
  }

  const size = [
    Math.round((maxX - minX) * 100) / 100,
    Math.round((maxY - minY) * 100) / 100,
    Math.round((maxZ - minZ) * 100) / 100,
  ];
  return {
    triCount,
    renderedTris: kept,
    bbox: [[minX, minY, minZ], [maxX, maxY, maxZ]],
    size,
    tris,
  };
}

const STL_COLORS = ['#0d7368', '#3c5366', '#d97706', '#2563eb', '#7c3aed', '#0891b2', '#475569'];

function stlSlug(name) {
  const clean = String(name || 'part')
    .replace(/\.stl$/i, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 34);
  return clean && /^[a-zA-Z0-9]/.test(clean) ? clean : 'stl-part';
}

/** Build a live workshop-scene/1 object (with runtime mesh shapes attached) from 1+ parsed STL items. */
export function stlItemsToScene(items, meta = {}) {
  if (!Array.isArray(items) || !items.length) throw Error('At least one STL file is required.');
  const first = items[0];
  const baseSlug = stlSlug(meta.id || first.name);
  const title = meta.title || first.name.replace(/\.stl$/i, '').replace(/[-_]+/g, ' ');
  const parts = items.map((item, idx) => {
    const pid = stlSlug(item.name) + (items.length > 1 ? `-${idx + 1}` : '');
    const [[x0, y0, z0], [x1, y1, z1]] = item.parsed.bbox;
    const dx = Math.max(0.1, x1 - x0), dy = Math.max(0.1, y1 - y0), dz = Math.max(0.1, z1 - z0);
    // Spread multi-part STL assemblies cleanly along Z/X on Explode
    const explode = items.length > 1 ? [0, 0, Math.round((idx - (items.length - 1) * 0.5) * Math.max(18, dz * 0.7))] : [0, 0, 0];
    return {
      id: pid,
      label: item.name.replace(/\.stl$/i, ''),
      role: `STL mesh · ${item.parsed.size[0]} × ${item.parsed.size[1]} × ${item.parsed.size[2]} mm (${item.parsed.triCount.toLocaleString()} tris)`,
      color: STL_COLORS[idx % STL_COLORS.length],
      opacity: 1,
      parent: null,
      explode,
      motion: null,
      shapes: [{
        kind: 'mesh',
        bbox: [[x0, y0, z0], [x1, y1, z1]],
        triCount: item.parsed.triCount,
        tris: item.parsed.tris,
        // Keep a bounding box fallback if serialized to compact workshop-scene/1 JSON
        min: [x0, y0, z0],
        max: [x0 + dx, y0 + dy, z0 + dz],
      }],
    };
  });

  const totalTris = items.reduce((s, it) => s + it.parsed.triCount, 0);
  const allX = items.flatMap(it => [it.parsed.bbox[0][0], it.parsed.bbox[1][0]]);
  const allY = items.flatMap(it => [it.parsed.bbox[0][1], it.parsed.bbox[1][1]]);
  const allZ = items.flatMap(it => [it.parsed.bbox[0][2], it.parsed.bbox[1][2]]);
  const dims = [
    (Math.max(...allX) - Math.min(...allX)).toFixed(1),
    (Math.max(...allY) - Math.min(...allY)).toFixed(1),
    (Math.max(...allZ) - Math.min(...allZ)).toFixed(1),
  ];

  return {
    schema: 'workshop-scene/1',
    id: `stl-${baseSlug}`.slice(0, 40),
    title,
    revision: meta.revision || 'stl',
    question: meta.question || `Inspect real STL geometry (${dims[0]} × ${dims[1]} × ${dims[2]} mm). Click Markup 3D to pin surface or area changes for CAD.`,
    units: 'mm',
    parts,
    motion: null,
    checks: [
      { label: 'Envelope (X × Y × Z)', value: `${dims[0]} × ${dims[1]} × ${dims[2]} mm`, status: 'pass', note: `${items.length} STL file(s) loaded` },
      { label: 'Mesh detail', value: `${totalTris.toLocaleString()} tris`, status: 'pass', note: items.some(it => it.parsed.renderedTris < it.parsed.triCount) ? 'Adaptive preview sampling active for smooth 60fps orbit' : 'Full triangle resolution rendered' },
      { label: 'Print & DFM gate', value: 'Not evaluated', status: 'unknown', note: 'Visual 3D mesh review does not replace a manufacturing check or human approval' },
    ],
    forces: [],
    markers: [],
    source: { kind: meta.sourceKind || 'import', ref: meta.sourceRef || items.map(it => it.name).join(', ') },
    hasRuntimeMesh: true,
  };
}
