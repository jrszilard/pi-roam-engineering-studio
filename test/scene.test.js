import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_SCENES,
  makeScene,
  sceneRow,
  inspectScene,
  scenesIntact,
  sceneLocalToWorld,
  sceneWorldToLocal,
  caddyToScene,
} from '../scene.js';

const sampleScene = {
  schema: 'workshop-scene/1',
  id: 'sample-latch-r1',
  title: 'Sliding Latch',
  revision: 'r1',
  question: 'Does the catch clear the guide rib at 18 mm stroke?',
  units: 'mm',
  parts: [
    {
      id: 'base',
      label: 'Guide housing',
      role: 'Fixed guide body',
      color: '#51697c',
      boxes: [[0, -20, 0, 80, 20, 12]],
      motion: null,
    },
    {
      id: 'slider',
      label: 'Sliding carriage',
      role: 'Moves 0..18 mm along +X',
      color: '#1f8f82',
      boxes: [[10, -14, 12, 46, 14, 26]],
      motion: { kind: 'translate', axis: [1, 0, 0], min: 0, max: 18 },
      explode: [0, 0, 16],
    },
    {
      id: 'lever',
      label: 'Pivot latch',
      role: 'Rides on slider and swings 25 deg',
      color: '#d97706',
      parent: 'slider',
      shapes: [{ kind: 'cylinder', center: [40, 0, 26], radius: 4, height: 12, axis: 'z', segments: 12 }],
      motion: { kind: 'rotate', pivot: [40, 0, 26], axis: [0, 0, 1], minDeg: 0, maxDeg: 25 },
    },
  ],
  motion: { label: 'Stroke', unit: 'mm', min: 0, max: 18, default: 18, cycle_s: 2.5 },
  checks: [{ label: 'Clearance', value: '0.6 mm', status: 'pass', note: 'Illustration at 18 mm' }],
  forces: [{ label: 'Push 2 N', origin: [46, 0, 19], vector: [15, 0, 0], attachTo: 'slider' }],
  markers: [{ label: 'Contact', pos: [40, 0, 26], plumbToZ: 0, attachTo: 'lever' }],
};

test('makeScene validates and round-trips canonical workshop-scene/1 JSON', () => {
  const raw = sceneRow(sampleScene);
  const { scene, bytes } = inspectScene(raw);
  assert.equal(scene.id, 'sample-latch-r1');
  assert.equal(scene.parts.length, 3);
  assert.equal(scene.parts[0].shapes[0].kind, 'box');
  assert.ok(bytes > 200);
  assert.equal(scenesIntact([raw]), true);
  assert.equal(scenesIntact([raw, raw]), false); // duplicate id rejected
});

test('makeScene rejects invalid geometry, bad parents, and cycles', () => {
  assert.throws(() => makeScene({ ...sampleScene, schema: 'other/1' }));
  assert.throws(() => makeScene({ ...sampleScene, id: '../bad' }));
  assert.throws(() => makeScene({
    ...sampleScene,
    parts: [{ id: 'a', label: 'A', boxes: [[10, 0, 0, 5, 10, 10]] }], // max <= min
  }));
  assert.throws(() => makeScene({
    ...sampleScene,
    parts: [
      { id: 'a', label: 'A', parent: 'b', boxes: [[0, 0, 0, 10, 10, 10]] },
      { id: 'b', label: 'B', parent: 'a', boxes: [[0, 0, 0, 10, 10, 10]] },
    ],
  }), /Circular/);
});

test('kinematics local<->world round-trips across translate, rotate, parent chain, and explode', () => {
  const scene = makeScene(sampleScene);
  const pt = [48, 4, 30];
  const world = sceneLocalToWorld(scene, 'lever', pt, 0.5, 1.0);
  const back = sceneWorldToLocal(scene, 'lever', world, 0.5, 1.0);
  assert.ok(Math.abs(back[0] - pt[0]) < 0.05, `${back} vs ${pt}`);
  assert.ok(Math.abs(back[1] - pt[1]) < 0.05, `${back} vs ${pt}`);
  assert.ok(Math.abs(back[2] - pt[2]) < 0.05, `${back} vs ${pt}`);
  // Slider at phase=1 moves +18 mm in X and +16 mm in Z when explode=1
  const sWorld = sceneLocalToWorld(scene, 'slider', [10, 0, 12], 1, 1);
  assert.deepEqual(sWorld.map(n => Math.round(n)), [28, 0, 28]);
});

test('caddyToScene produces valid workshop-scene/1 with overhang warning', () => {
  const fakePacket = {
    engineering: { caddy: { revision: 'c1', members: { tray: 'Tray', frame: 'Frame', support: 'Feet' } } },
  };
  const sc = caddyToScene(
    fakePacket,
    { option: 'forward', shelf_mm: 160, reach_mm: 110, part: 'tray', labels: true },
    { span_mm: 175, travel_mm: 110, force_n: 2, reserve_nmm: 118.2 },
    1,
  );
  assert.equal(sc.schema, 'workshop-scene/1');
  assert.ok(sc.parts.some(p => p.id === 'overhang'));
  assert.equal(sc.motion.max, 110);
  assert.equal(MAX_SCENES, 96);
});
