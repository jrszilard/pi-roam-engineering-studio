import test from 'node:test';
import assert from 'node:assert/strict';
import { makeMarkup, markupRow, inspectMarkup, markupsIntact } from '../markup.js';

const packet = {
  forces: Array.from({ length: 81 }, (_, i) => i * 0.05),
  engineering: {
    caddy_options: ['full', 'short', 'forward'],
    caddy: {
      members: {
        tray: { revision: 't1', role: 'Carries load' },
        frame: { revision: 'f1', role: 'Supports tray' },
        support: { revision: 's1', role: 'Contacts shelf' },
      },
    },
  },
};

test('point and area markups round-trip canonically', () => {
  const pin = makeMarkup(packet, {
    id: 'm1', kind: 'pin', x: 420.46, y: 180.12, w: 0, h: 0,
    option: 'short', part: 'tray', sample: 40, pinIndex: 0, note: '  Rear stop interference?  ',
  });
  assert.equal(pin.x, 420.5);
  assert.equal(pin.y, 180.1);
  assert.equal(pin.note, 'Rear stop interference?');
  const rawPin = markupRow(packet, pin);
  const readPin = inspectMarkup(packet, rawPin);
  assert.deepEqual(readPin.markup, pin);
  assert.equal(readPin.force_n, 2);

  const box = makeMarkup(packet, {
    id: 'm_area2', kind: 'box', x: 200, y: 120, w: 95.5, h: 64,
    option: 'forward', part: 'support', sample: 40, pinIndex: null, note: 'Check shelf overhang <svg>',
  });
  const rawBox = markupRow(packet, box);
  assert.equal(inspectMarkup(packet, rawBox).markup.kind, 'box');
  assert.equal(markupsIntact(packet, [rawPin, rawBox]), true);
});

test('markup validation refuses bad bounds, duplicate ids, noncanonical JSON and invalid text', () => {
  const valid = {
    id: 'm1', kind: 'pin', x: 300, y: 200, w: 0, h: 0,
    option: 'short', part: 'tray', sample: 40, pinIndex: null, note: 'Lift risk',
  };
  const raw = markupRow(packet, valid);
  assert.throws(() => makeMarkup(packet, { ...valid, id: 'bad id!' }));
  assert.throws(() => makeMarkup(packet, { ...valid, kind: 'box', w: 3, h: 3 }));
  assert.throws(() => makeMarkup(packet, { ...valid, kind: 'pin', w: 10, h: 0 }));
  assert.throws(() => makeMarkup(packet, { ...valid, x: 900 }));
  assert.throws(() => makeMarkup(packet, { ...valid, kind: 'box', x: 750, w: 30, h: 20 }));
  assert.throws(() => makeMarkup(packet, { ...valid, option: 'bogus' }));
  assert.throws(() => makeMarkup(packet, { ...valid, part: 'wheel' }));
  assert.throws(() => makeMarkup(packet, { ...valid, note: '   ' }));
  assert.throws(() => makeMarkup(packet, { ...valid, note: 'x'.repeat(321) }));
  assert.throws(() => makeMarkup(packet, { ...valid, note: 'hi\x00there' }));
  assert.throws(() => inspectMarkup(packet, raw + ' '));
  assert.throws(() => inspectMarkup(packet, '{"schema":1,' + raw.slice(1)));
  assert.equal(markupsIntact(packet, [raw, raw]), false);
});

test('3D markups (schema 2) validate coordinates, motion phase, camera pose, and custom scenes', () => {
  const m3d = makeMarkup(packet, {
    id: 'm3d_1', kind: 'pin', space: '3d', scene: 'custom:sample-latch-r1', part: 'lever',
    p3d: [42.14, -12.06, 28.49], local3d: [24.14, -12.06, 28.49], b3d: [0, 0, 0],
    phase: 0.7534, cam: [-0.6212, 0.4198, 1.15], option: 'custom', sample: 0, pinIndex: null,
    note: 'Add 1.5 mm relief fillet on latch nose',
  });
  assert.equal(m3d.schema, 2);
  assert.equal(m3d.space, '3d');
  assert.deepEqual(m3d.p3d, [42.1, -12.1, 28.5]);
  assert.equal(m3d.phase, 0.753);
  const raw3d = markupRow(packet, m3d);
  assert.deepEqual(inspectMarkup(packet, raw3d).markup, m3d);

  const box3d = makeMarkup(packet, {
    id: 'm3d_box', kind: 'box', space: '3d', scene: 'caddy:short', part: 'tray',
    p3d: [152, -48, 88], local3d: [72, -48, 88], b3d: [24, 14, 18],
    phase: 1, cam: [-0.62, 0.42, 1], option: 'short', sample: 40, pinIndex: 0,
    note: 'Check front rail rib thickness',
  });
  const rawBox3d = markupRow(packet, box3d);
  assert.equal(markupsIntact(packet, [raw3d, rawBox3d]), true);
  assert.throws(() => makeMarkup(packet, { ...m3d, kind: 'box', b3d: [0.2, 0.2, 0.2] }));
  assert.throws(() => makeMarkup(packet, { ...m3d, phase: 1.5 }));
  assert.throws(() => makeMarkup(packet, { ...m3d, scene: '../bad' }));
});
