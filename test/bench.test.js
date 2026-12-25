import assert from 'node:assert/strict';
import test from 'node:test';
import { benchIntact, benchRow, inspectBench, makeBenchDraft, toBenchDraftJson, toKbMarkdown } from '../bench.js';

const sha = 'a'.repeat(64);

test('bench drafts round-trip canonically with delta and export formats', () => {
  const raw = benchRow({
    id: 'b_01',
    product: 'guide',
    revision: 'g1/k1',
    card_sha256: sha,
    feature: 'Left thrust face seated gap',
    unit: 'mm',
    predicted: 0.5,
    measured: 0.35,
    condition: 'tight',
    media: [{ name: 'IMG_001.jpg', sha256: 'b'.repeat(64) }],
    words: '0.35 mm feeler gauge, keeper seated, unloaded.',
    recorded_at: '2026-12-24T12:00:00Z',
  });
  const parsed = inspectBench(raw);
  assert.equal(parsed.delta, -0.15);
  assert.equal(parsed.entry.condition, 'tight');
  assert.equal(benchIntact([raw]), true);

  const exported = JSON.parse(toBenchDraftJson(parsed.entry));
  assert.equal(exported.kind, 'bench-draft/1');
  assert.equal(exported.advisory_only, true);
  assert.deepEqual(exported.media_sha256, ['b'.repeat(64)]);

  const md = toKbMarkdown({ title: 'Test Review', bench: [parsed] });
  assert.match(md, /Left thrust face seated gap \[tight\]/);
  assert.match(md, /Δ -0.15 mm/);
});

test('bench validation refuses duplicate ids, bad hashes, bad units and control chars', () => {
  const valid = benchRow({
    id: 'b_dup',
    product: 'caddy',
    revision: 'c1',
    card_sha256: null,
    feature: 'Tip pull force',
    unit: 'N',
    predicted: 2.84,
    measured: 2.65,
    condition: 'pass',
    media: [],
    words: 'Rear foot began lifting at 2.65 N.',
    recorded_at: '2026-12-24T12:05:00Z',
  });
  assert.equal(benchIntact([valid, valid]), false);
  assert.throws(() => makeBenchDraft({ id: 'bad id!', product: 'caddy', revision: 'c1', card_sha256: null, feature: 'x', unit: 'mm', predicted: null, measured: null, condition: 'unknown', media: [], words: 'hi' }));
  assert.throws(() => makeBenchDraft({ id: 'b2', product: 'caddy', revision: 'c1', card_sha256: 'not-hex', feature: 'x', unit: 'mm', predicted: null, measured: null, condition: 'unknown', media: [], words: 'hi' }));
  assert.throws(() => makeBenchDraft({ id: 'b3', product: 'caddy', revision: 'c1', card_sha256: null, feature: 'x', unit: 'inches', predicted: null, measured: null, condition: 'unknown', media: [], words: 'hi' }));
  assert.throws(() => makeBenchDraft({ id: 'b4', product: 'caddy', revision: 'c1', card_sha256: null, feature: 'x', unit: 'mm', predicted: null, measured: null, condition: 'pass', media: [], words: 'bad\x00byte' }));
});
