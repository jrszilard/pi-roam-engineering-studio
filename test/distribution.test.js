import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { dispatch, enabled } from '../dispatch.js';
import { forward } from '../owner-link.js';
import { pilot } from '../pilot.js';
import { scriptedTest } from '../mode.js';
import { benchRow } from '../bench.js';
import { inspectScene, sceneRow } from '../scene.js';
import { openComparison } from '../notebook.js';
import { packet } from '../packet.js';

const root = new URL('../', import.meta.url);
const read = name => readFileSync(new URL(name, root), 'utf8');

test('release has no pilot identity, live dispatch, or direct workstation connectors', async () => {
  assert.equal(scriptedTest, false);
  assert.equal(enabled, false);
  assert.deepEqual(pilot, { enabled: false, workspace: '', thing: '', provider: '', model: '', models: [] });
  await assert.rejects(dispatch(), /disconnected/);
  await assert.rejects(forward(), /disconnected/);
  for (const name of readdirSync(root).filter(name => /\.(?:tsx?|js)$/.test(name))) {
    assert.doesNotMatch(read(name), /node:(?:fs|sqlite|child_process|net|https?)|process\.env|\bfetch\s*\(|\bWebSocket\b/, name);
  }
});

test('lockfile uses integrity-checked public registry artifacts only', () => {
  for (const [name, pkg] of Object.entries(JSON.parse(read('package-lock.json')).packages)) {
    if (!name) continue;
    const url = new URL(pkg.resolved);
    assert.equal(url.origin, 'https://registry.npmjs.org', name);
    assert.equal(url.username + url.password + url.search + url.hash, '', name);
    assert.match(pkg.integrity, /^sha512-/, name);
  }
});

test('bench drafts discard media bytes and extra file metadata', () => {
  const draft = benchRow({
    id: 'b1', product: 'custom', revision: 'r1', card_sha256: null, feature: 'Gap',
    unit: 'mm', predicted: 1, measured: 1, condition: 'pass', words: 'Sample only',
    media: [{ name: 'sample.jpg', sha256: null, bytes: 'not stored', location: 'not stored' }],
  });
  assert.deepEqual(JSON.parse(draft).media, [{ name: 'sample.jpg', sha256: null }]);
});

test('all examples and the guide snippet load with the shipping validators', () => {
  for (const file of ['01-fit', '02-support', '03-load', '04-trade']) {
    assert.equal(openComparison(packet, read(`examples/${file}.json`)).pins.length, 2);
  }
  const example = read('examples/slider.scene.json');
  const snippet = read('docs/scenes.md').split('```json')[1].split('```')[0];
  for (const json of [example, snippet]) {
    const { scene } = inspectScene(sceneRow(JSON.parse(json)));
    assert.ok(scene.parts.length >= 2);
    assert.ok(scene.motion);
  }
});
