import assert from 'node:assert/strict';
import test from 'node:test';
import { appendIteration, evolution, openIssues } from '../evolution.js';
import { visualQueue, visualThreads } from '../visual-log.js';
function journal() {
  const rows: string[] = [];
  function add(req: object, by = 'person') {
    const r = appendIteration(rows, req, by, rows.length + 1);
    if (r.raw) rows.push(r.raw);
    return r.result;
  }
  const publish = (id: string, revision: string, previous?: string) =>
    add(
      {
        action: 'publish',
        scene: {
          schema: 'workshop-scene/1',
          title: 'Guide',
          id,
          revision,
          parts: [{ id: 'pin', label: 'Pin', boxes: [[0, 0, 0, 5, 6, 7]] }],
          units: 'mm',
          evolution: { project: 'Bench', version: revision, previous },
        },
      },
      'chat',
    );
  publish('rail', 'r1');
  return { rows, add, publish, book: () => evolution(rows) };
}
const initial = {
  action: 'visual',
  snapshot: 'rail',
  first: 'I would reach for that.',
  part: 'pin',
  finish: 'Ivory',
  assembly: 'Which end?',
  choice: 'revisit',
  change: 'Mark entry.',
};
const next = {
  action: 'visual',
  snapshot: 'rail:2',
  prior: 'VR1',
  choice: 'better',
  assembly: 'Entry looks clearer.',
};
test('Open visual prompts follow one view, not a sibling or a physical issue', () => {
  const j = journal();
  j.add({ action: 'feedback', kind: 'test', snapshot: 'rail', words: 'Sticks', issue: 'Drag' });
  const saved = [...j.rows];
  assert.equal(j.add(initial), 'VR1');
  assert.equal(j.add(initial), 'VR1');
  j.publish('other', 'r2');
  assert.equal(visualQueue(j.book())[0]?.candidate, null);
  j.publish('rail', 'r2', 'rail');
  assert.deepEqual(visualQueue(j.book()), [{ id: 'VR1', snapshot: 'rail', candidate: 'rail:2' }]);
  assert.equal(j.add(next), 'VR2');
  assert.equal(j.add(next), 'VR2');
  assert.equal(j.book().visuals.length, 2);
  assert.deepEqual(visualQueue(j.book()), []);
  assert.deepEqual(j.rows.slice(0, 2), saved);
  assert.equal(openIssues(j.book(), null).length, 1);
  assert.throws(() => j.add({ ...next, choice: 'same', change: 'Do more' }));
  assert.throws(() => j.add({ ...initial, first: 'late' }));
  assert.throws(() => evolution([...j.rows, j.rows.at(-1)]));
});
test('Only people review a current exact view; a visual event never becomes a physical retest', () => {
  const j = journal();
  assert.throws(() => j.add(initial, 'chat'));
  for (const patch of [
    { snapshot: 'other' },
    { part: 'nonsense' },
    { choice: 'qualified' },
    { change: '' },
    { first: 'é'.repeat(310) },
    { observed: 'fit' },
    { outcome: 'reported-fixed' },
    { point: [12, 30] },
    { study: 'not-a-study-id' },
    { prior: 'VR4' },
  ])
    assert.throws(() => j.add({ ...initial, ...patch }));
  j.add(initial);
  j.publish('other', 'r2');
  assert.throws(() => j.add({ ...next, snapshot: 'other' }));
  assert.throws(() => j.add({ ...next, snapshot: 'rail' }));
  j.add({ action: 'archive', snapshot: 'rail' });
  assert.throws(() => j.add({ ...initial, part: '' }));
  j.add({ action: 'restore', snapshot: 'rail' });
  j.publish('rail', 'r2', 'rail');
  j.add({ ...next, choice: 'unclear', change: 'Try a notch.' });
  j.publish('rail', 'r3', 'rail:2');
  assert.equal(visualQueue(j.book())[0]?.candidate, 'rail:3');
  assert.equal(visualThreads(j.book())[0]?.id, 'VR2');
  j.add({ ...next, prior: 'VR2', snapshot: 'rail:3' });
  assert.equal(visualQueue(j.book()).length, 0);
  assert.throws(() => j.add({ ...next, snapshot: 'rail:3', prior: 'VR1' }));
});
import { renderVisual } from '../visual-render.js';
test('Pixel tool draws only accessible stored primitives in a matched frame', () => {
  const j = journal();
  j.publish('other', 'r2');
  j.publish('rail', 'r2', 'rail');
  const args = { snapshot: 'rail:2', reference: 'rail', phase: 0, camera: 'iso' };
  const b = j.book();
  const a = renderVisual(b, args);
  const png = Buffer.from(a.image.data, 'base64');
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  assert.equal(png.readUInt32BE(16), 1080);
  assert.equal(a.meta.leftToRight.length, 2);
  assert.equal(a.image.data, renderVisual(b, args).image.data);
  assert.notEqual(a.image.data, renderVisual(b, { ...args, camera: 'top' }).image.data);
  for (const patch of [
    { snapshot: 'bad' },
    { snapshot: 'rail' },
    { reference: 'other' },
    { reference: 'rail:2' },
    { camera: 'toString' },
    { phase: -1 },
  ])
    assert.throws(() => renderVisual(b, { ...args, ...patch }));
  j.add({ action: 'archive', snapshot: 'rail:2' });
  assert.throws(() => renderVisual(j.book(), { snapshot: 'rail' }));
});

import { root } from './source.ts';
import { BACKGROUND_CONTEXT as context } from '@earendil-works/pi-roam/v1';
import { kindServer } from '@earendil-works/pi-roam/v1/testing';
import { Review, studio } from '../contract.ts';
import server from '../server.ts';
test('a participant may save their own visual impressions, never read or claim private study frames', async () => {
  const k = await kindServer({ name: studio.name, root, server }, Review, context);
  try {
    const guest = await k.person('Visitor'),
      thing = await k.thingIn(k.pi);
    await k.role(k.pi, thing, { kind: 'person', person: guest.person }, 'participant');
    await k.holding(guest, k.pi, thing, async (ref, ctx) => {
      const sample = journal().book().byKey.get('rail');
      await ref.publishScene!(JSON.stringify(sample.scene), ctx);
      assert.equal('visualStudy' in ref, false);
      await assert.rejects(() =>
        ref.logIteration!(JSON.stringify({ ...initial, part: '', study: 'a'.repeat(64) }), ctx),
      );
      assert.equal(await ref.logIteration!(JSON.stringify(initial), ctx), 'VR1');
      await assert.rejects(() => ref.discussVisual!({ id: 'VR1' }, ctx));
    });
  } finally {
    await k.close();
  }
});
