import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStlBytes, stlItemsToScene } from '../stl.js';

function makeBinaryBoxStl(x0, y0, z0, x1, y1, z1) {
  const tris = [
    // bottom, top, front, back, left, right (12 tris)
    [[x0,y0,z0],[x1,y0,z0],[x1,y1,z0]], [[x0,y0,z0],[x1,y1,z0],[x0,y1,z0]],
    [[x0,y0,z1],[x1,y1,z1],[x1,y0,z1]], [[x0,y0,z1],[x0,y1,z1],[x1,y1,z1]],
    [[x0,y0,z0],[x1,y0,z1],[x1,y0,z0]], [[x0,y0,z0],[x0,y0,z1],[x1,y0,z1]],
    [[x0,y1,z0],[x1,y1,z0],[x1,y1,z1]], [[x0,y1,z0],[x1,y1,z1],[x0,y1,z1]],
    [[x0,y0,z0],[x0,y1,z1],[x0,y0,z1]], [[x0,y0,z0],[x0,y1,z0],[x0,y1,z1]],
    [[x1,y0,z0],[x1,y0,z1],[x1,y1,z1]], [[x1,y0,z0],[x1,y1,z1],[x1,y1,z0]],
  ];
  const buf = new ArrayBuffer(84 + tris.length * 50);
  const dv = new DataView(buf);
  dv.setUint32(80, tris.length, true);
  let off = 84;
  for (const [a, b, c] of tris) {
    dv.setFloat32(off + 12, a[0], true); dv.setFloat32(off + 16, a[1], true); dv.setFloat32(off + 20, a[2], true);
    dv.setFloat32(off + 24, b[0], true); dv.setFloat32(off + 28, b[1], true); dv.setFloat32(off + 32, b[2], true);
    dv.setFloat32(off + 36, c[0], true); dv.setFloat32(off + 40, c[1], true); dv.setFloat32(off + 44, c[2], true);
    off += 50;
  }
  return new Uint8Array(buf);
}

test('parseStlBytes parses binary STL and computes exact envelope and triangles', () => {
  const bytes = makeBinaryBoxStl(0, -10, 0, 42.5, 10, 15);
  const parsed = parseStlBytes(bytes);
  assert.equal(parsed.triCount, 12);
  assert.equal(parsed.renderedTris, 12);
  assert.deepEqual(parsed.size, [42.5, 20, 15]);
  assert.equal(parsed.tris.length, 12);
});

test('parseStlBytes parses ASCII STL cleanly', () => {
  const ascii = `solid tri
facet normal 0 0 1
  outer loop
    vertex 0 0 0
    vertex 25 0 0
    vertex 0 12 4
  endloop
endfacet
endsolid tri`;
  const parsed = parseStlBytes(new TextEncoder().encode(ascii));
  assert.equal(parsed.triCount, 1);
  assert.deepEqual(parsed.size, [25, 12, 4]);
});

test('stlItemsToScene builds multi-part workshop-scene/1 with mesh shapes and explode vectors', () => {
  const a = parseStlBytes(makeBinaryBoxStl(0, 0, 0, 30, 20, 10));
  const b = parseStlBytes(makeBinaryBoxStl(0, 0, 10, 30, 20, 22));
  const sc = stlItemsToScene([{ name: 'base.stl', parsed: a }, { name: 'lid.stl', parsed: b }]);
  assert.equal(sc.schema, 'workshop-scene/1');
  assert.equal(sc.parts.length, 2);
  assert.equal(sc.parts[0].shapes[0].kind, 'mesh');
  assert.notEqual(sc.parts[0].explode[2], sc.parts[1].explode[2]);
  assert.match(sc.checks[0].value, /30\.0 × 20\.0 × 22\.0 mm/);
});

test('parseStlBytes rejects empty and corrupt files', () => {
  assert.throws(() => parseStlBytes(new Uint8Array(0)));
  assert.throws(() => parseStlBytes(new TextEncoder().encode('solid empty\nendsolid empty')));
});
