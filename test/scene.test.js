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

const staged = {
  schema: 'workshop-scene/1', id: 'indexer', title: 'Lift and return',
  motion: {cycle_s: 8, stages: [{at: 0, label: 'Advance'}, {at: 24.5, label: 'Lift'}, {at: 65, label: 'Reset'}],
    details: [{label: 'Axle', view: 'side', center: [14, 2, 5], span: 20, parts: ['arm']}]},
  parts: [
    {id:'rail', boxes:[[0,0,0,90,12,2]]},
    {id:'truck', boxes:[[0,0,2,10,5,4]], motion:{kind:'translate',axis:[1,0,0],keyframes:[[0,0],[24.5,12],[65,12],[100,0]]}},
    {id:'arm', boxes:[[2,1,4,7,3,6]], parent:'truck', explode:[0,8,0],
      motion:{kind:'rotate',axis:[0,1,0],pivot:[2,2,5],keyframes:[[0,0],[24.5,0],[50,-90],[65,0],[100,0]]}},
  ],
};

test('a staged mechanism holds while its child turns, then resets; picks invert the same track', () => {
  const row = sceneRow(staged);
  const scene = inspectScene(row).scene;
  assert.equal(sceneRow(scene), row);
  assert.equal(scene.motion.default, 0);
  assert.equal(scene.motion.stages[1].at, 24.5);
  assert.equal(scene.motion.details[0].parts[0], 'arm');
  assert.equal(scene.parts[2].motion.minDeg, -90);
  const world = (t, ex=0) => sceneLocalToWorld(scene, 'arm', [7,2,5], t, ex);
  assert.deepEqual(world(0), world(1));
  assert.deepEqual(world(.245), [19,2,5]);
  assert.deepEqual(world(.5,1), [14,10,10]);
  assert.deepEqual(world(.825), [13,2,5]);
  for (let i = 0; i <= 1000; i++) {
    assert.deepEqual(sceneWorldToLocal(scene,'arm',world(i/1000,.6),i/1000,.6),[7,2,5]);
  }
});

test('reject partial or ambiguous tracks, malformed stages and unknown close-up parts', () => {
  for (const keys of [[], [[0,1]], [[0,1],[90,0]], [[1,1],[100,0]], [[0,1],[0,2],[100,0]],
    [[0,1],[55,0],[54,0],[100,0]], [[0,1],[100,Infinity]], [[0,0],[100,10001]], [[0,0],[100,'4']],
    [[0,0],[100,6,5]], Array.from({length:129},(_,i)=>[i,0])]) {
    const s = structuredClone(staged); s.parts[1].motion.keyframes = keys;
    assert.throws(() => makeScene(s), /keyframe/i);
  }
  for (const edit of [m=>delete m.stages, m=>m.stages=[], m=>m.stages[1].at=0, m=>m.stages[0].at=1,
    m=>m.stages[2].label='', m=>m.details[0].parts=['no'], m=>m.details[0].span=0, m=>m.details[0].view='foo']) {
    const s=structuredClone(staged); edit(s.motion); assert.throws(()=>makeScene(s));
  }
});
