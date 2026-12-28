import assert from 'node:assert/strict';
import test from 'node:test';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { BACKGROUND_CONTEXT as context, until } from '@earendil-works/pi-roam/v1';
import { kindServer } from '@earendil-works/pi-roam/v1/testing';
import { Review, studio } from '../contract.ts';
import server from '../server.ts';
import { appendDrawing, drawingIndex, prepareDrawing, readDrawing } from '../drawing-store.ts';
import { appendIteration } from '../evolution.js';

const sample = {
  schema: 'workshop-scene/1',
  units: 'mm',
  title: 'Rail',
  id: 'rail',
  revision: 'v1',
  parts: [{ id: 'rim', label: 'Raised lip', boxes: [[0, 0, 0, 17, 19, 8]] }],
};
const pixels = (n: number) => deflateSync(Buffer.alloc(n, 127)).toString('base64');
const idea = {
  title: 'Guide',
  note: 'A different shape?',
  source: { kind: 'idea' },
  width: 80,
  height: 50,
  pixels: pixels(12000),
};
const part = {
  kind: 'scene',
  snapshot: 'rail',
  part: 'rim',
  pose: [0.37, 0, 0.4, 0.8, 1, 3, 4],
  camera: 'iso',
};
const prep = (data: object = {}, timeline: string[] = []) =>
  prepareDrawing(JSON.stringify({ ...idea, ...data }), timeline);

test('bounded RGB, immutable records and independent sketches; no arbitrary encoded file uploads', () => {
  for (const bad of [
    { pixels: 'data:image/png;base64,foo' },
    { width: 1 },
    { height: 9000 },
    { pixels: pixels(999) },
    { pixels: pixels(12001) },
    { title: 'x'.repeat(91) },
    { note: '\0' },
    { source: part },
    { source: { kind: 'path' } },
    { source: { ...part, kind: 'stl', files: ['a.stl'] } },
    { source: { ...part, kind: 'stl', files: ['c'.repeat(64)], pose: [] } },
  ])
    assert.throws(() => prep(bad));
  const { rows, meta } = appendDrawing([], prep(), 1);
  assert.equal(meta.id, 'D1');
  assert.equal(appendDrawing(rows, prep(), 2).rows, rows);
  assert.deepEqual(drawingIndex(rows), [JSON.stringify(meta)]);
  assert.ok(!('image' in meta));
  assert.throws(() => readDrawing(rows, 'D2'));
  assert.throws(() => readDrawing(rows, 'D01'));
  const copy = appendDrawing(rows, prep({ parent: 'D1' }), 3);
  assert.equal(copy.meta.parent, 'D1');
  assert.equal(copy.rows[0], rows[0]);
  assert.throws(() =>
    appendDrawing(rows, prep({ parent: 'D1', source: { ...part, kind: 'stl', files: ['e'.repeat(64)] } }), 3),
  );
  const corrupt = [rows[0]!.replace('Guide', 'Other')];
  assert.match(drawingIndex(corrupt)[0]!, /INVALID/);
  assert.throws(() => readDrawing(corrupt, 'D1'));
  assert.throws(() => appendDrawing(corrupt, prep(), 4));
});

test('freeze historical model and phase, never silently bind to the latest, an unavailable snapshot or another part', () => {
  const journal: string[] = [];
  const push = (scene: object) =>
    journal.push(appendIteration(journal, { action: 'publish', scene }, 'person', 1).raw!);
  push(sample);
  const first = prep({ source: part }, journal);
  push({ ...sample, revision: 'v2', evolution: { previous: 'rail' } });
  assert.deepEqual(prep({ source: part }, journal), first);
  assert.throws(() => prep({ source: { ...part, snapshot: 'gone' } }, journal));
  assert.throws(() => prep({ source: { ...part, part: 'missing' } }, journal));
  const { rows, meta } = appendDrawing([], first, 1);
  assert.equal(meta.source.revision, 'v1');
  assert.equal(meta.source.pose[0], 0.37);
  assert.equal(readDrawing(rows, 'D1').image, first.image);
});

test('Review RPC: separate scope, participant saves, viewer reads only, wrong hash and non-chat sends refuse', async () => {
  const k = await kindServer(
    { name: studio.name, root: fileURLToPath(new URL('../', import.meta.url)), server },
    Review,
    context,
  );
  try {
    const guest = await k.person('Maker'),
      reader = await k.person('Visitor'),
      a = await k.thingIn(k.pi),
      b = await k.thingIn(k.pi);
    for (const thing of [a, b])
      await k.role(k.pi, thing, { kind: 'person', person: guest.person }, 'participant');
    await k.role(k.pi, a, { kind: 'person', person: reader.person }, 'viewer');
    await k.holding(guest, k.pi, a, async (ref, ctx) => {
      await ref.publishScene!(JSON.stringify(sample), ctx);
      const request = JSON.stringify({ ...idea, source: part });
      const saved = JSON.parse(await ref.saveDrawing!(request, ctx));
      assert.deepEqual(JSON.parse(await ref.saveDrawing!(request, ctx)), saved);
      assert.equal(saved.id, 'D1');
      assert.deepEqual(await until(ref.drawings!, (rows) => rows.length > 0, ctx), [JSON.stringify(saved)]);
      await assert.rejects(() => ref.discussDrawing!({ id: 'D1', hash: '0'.repeat(64) }, ctx));
      await assert.rejects(() => ref.discussDrawing!({ id: 'D1', hash: saved.hash }, ctx));
      await assert.rejects(() =>
        ref.saveDrawing!(JSON.stringify({ ...idea, source: { ...part, snapshot: 'missing' } }), ctx),
      );
      assert.equal(ref.timeline!.value.length, 1);
    });
    await k.holding(reader, k.pi, a, async (ref, ctx) => {
      assert.ok(!ref.saveDrawing && !ref.discussDrawing);
      const sheet = JSON.parse(await ref.openDrawing!({ id: 'D1' }, ctx));
      assert.match(sheet.image, /^iVBORw0KGgo/);
      assert.equal(sheet.meta.source.part, 'rim');
    });
    await k.holding(guest, k.pi, b, async (ref, ctx) => {
      await assert.rejects(() => ref.openDrawing!({ id: 'D1' }, ctx));
    });
  } finally {
    await k.close();
  }
});
