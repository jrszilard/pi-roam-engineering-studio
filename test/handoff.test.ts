import test from 'node:test';
import assert from 'node:assert/strict';
import { root } from './source.ts';
import { BACKGROUND_CONTEXT as context } from '@earendil-works/pi-roam/v1';
import { kindServer } from '@earendil-works/pi-roam/v1/testing';
import { Review, studio } from '../contract.ts';
import { handoffQuestion, inspectHandoff } from '../handoff-server.ts';
import server from '../server.ts';

test('a contributor cannot list, read or ask about the owner’s print library', async () => {
  const k = await kindServer(
    { name: studio.name, root, server },
    Review,
    context,
  );
  try {
    const guest = await k.person('Visitor'),
      thing = await k.thingIn(k.pi);
    await k.role(k.pi, thing, { kind: 'person', person: guest.person }, 'participant');
    await k.holding(guest, k.pi, thing, async (ref, ctx) => {
      assert.ok(ref.handoffReview && ref.askHandoff);
      await assert.rejects(() => ref.handoffReview!({ op: 'list', key: '' }, ctx));
      await assert.rejects(() => ref.handoffReview!({ op: 'open', key: 'a'.repeat(64) }, ctx));
      await assert.rejects(() => ref.askHandoff!({ key: 'a'.repeat(64), point: '{}' }, ctx));
    });
  } finally {
    await k.close();
  }
});

test('the handoff reader does not accept paths', async () => {
  assert.match(JSON.parse(await inspectHandoff('open', '../other/plate')).error, /exact handoff/);
  assert.match(JSON.parse(await inspectHandoff('list', 'elsewhere')).error, /exact handoff/);
});

test('a question carries the authoritative digest, not an arbitrary packet or destination', () => {
  const sha = 'a'.repeat(64),
    project = 'b'.repeat(64),
    stamp = 'c'.repeat(64);
  const packet = JSON.stringify({
    key: 'd'.repeat(64),
    sha,
    project,
    stamp,
    receipt: false,
    manifest: 'e'.repeat(64),
  });
  const p = {
    question: 'Where is the support?',
    part: 'Panel',
    feature: 'Support',
    view: 'Layers',
    gcode_sha256: sha,
    project_sha256: project,
    stamp,
    camera: { yaw: 0, pitch: 90, zoom: 1, viewport: [300, 400], panPx: [0, 0] },
    bed_mm: [10, 20, 1],
    layer: 5,
    xy_move_in_layer: 230,
  };
  const result = handoffQuestion(packet, JSON.stringify({ ...p, override: 'ignored', source: 'arbitrary' }));
  assert.equal(result.gcode_sha256, sha);
  assert.equal(result.picked.layer, 5);
  assert.ok(!('override' in result));
  for (const change of [
    { stamp: 'stale' },
    { project_sha256: sha },
    { layer: 0 },
    { bed_mm: [] },
    { question: '' },
  ]) {
    assert.throws(() => handoffQuestion(packet, JSON.stringify({ ...p, ...change })));
  }
});
