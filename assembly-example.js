// A self-contained illustration, with no workstation reader or network requests.
// Only the packet digest is real. History, file labels, other hashes and trials are fictional.
import { makeScene } from './scene.js';
import { assemblyKey } from './assembly-data.js';

const tag = (c) => c.repeat(64);
const zero = [0, 0, 0];
const project = 'Example inspection station';

// A reusable base, two identical guides, a sliding block and its handle.
function cuboid(x, y, z) {
  const pack = (a) => btoa(String.fromCharCode(...a.flatMap((n) => [n & 255, n >>> 8])));
  return {
    v: pack([0, 0, 0, x, 0, 0, x, y, 0, 0, y, 0, 0, 0, z, x, 0, z, x, y, z, 0, y, z].map((n) => 100 * n)),
    f: pack([
      0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7,
    ]),
  };
}
function pose(width) {
  const gap = (34 - width) / 2;
  return {
    centre: {
      at: { base: zero, front: [3, 4, 5], back: [3, 43, 5], slide: [35, 9 + gap, 5], handle: [45, 15, 16] },
      pairs: {
        'slide:front': [gap, 0, [50, 9 + gap / 2, 9]],
        'slide:back': [gap, 0, [50, 43 - gap / 2, 9]],
        'slide:base': [0, 0, [50, 26, 5]],
        'slide:handle': [0, 0, [50, 26, 16]],
        'front:base': [0, 0, [50, 6, 5]],
        'back:base': [0, 0, [50, 45, 5]],
      },
    },
  };
}
function item(id, label, role, color, boxes, explode, mobile = false, contents = false) {
  return {
    id,
    label,
    role,
    color,
    boxes,
    explode,
    contents,
    group: id,
    models: [],
    wheels: [],
    parks: mobile ? [-50, 0, 50] : zero,
  };
}
const system = [
  item(
    'table',
    'Base',
    'The fixed base supports both guides and the inspection head.',
    '#526b82',
    [[0, 0, 0, 180, 90, 7]],
    [0, 0, -18],
  ),
  item(
    'front',
    'Front guide',
    'First guide along the inspection path.',
    '#7899ac',
    [[12, 11, 7, 168, 17, 16]],
    [0, -18, 1],
  ),
  item(
    'back',
    'Rear guide',
    'Second guide, parallel to the first.',
    '#7899ac',
    [[12, 57, 7, 168, 63, 16]],
    [0, 10, 1],
  ),
  item(
    'slide',
    'Moving table',
    'The test block models the clearance of this sliding table.',
    '#008877',
    [[70, 18, 7, 110, 56, 19]],
    [0, 0, 16],
    true,
  ),
  item(
    'handle',
    'Handle',
    'The front lip travels with the table.',
    '#22b59f',
    [[84, 6, 19, 96, 25, 24]],
    [0, -20, 24],
    true,
  ),
  item(
    'head',
    'Inspection head',
    'The upright holds a fixed inspection head over the track.',
    '#456179',
    [
      [75, 72, 7, 105, 87, 80],
      [75, 30, 68, 105, 72, 80],
      [80, 32, 54, 100, 52, 68],
    ],
    [0, 20, 28],
  ),
  item('sample', 'Sample', 'Illustrative workpiece.', '#d3b675', [[78, 27, 19, 102, 49, 25]], [0, 0, 32], true, true),
];
// The part selector represents structural groups only. The sample rides on its table.
system.at(-1).group = 'slide';
const part = (role, v, c) => ({ v, role, hash: tag(c), stl: `example-${role}-${v}.stl` });
const parts = {
  B1: part('base', '1', 'a'),
  G1: part('guide', '1', 'b'),
  T1: part('handle', '1', 'c'),
  S1: part('slide', '1', 'd'),
  S2: part('slide', '2', 'e'),
};
const original = { base: 'B1', front: 'G1', back: 'G1', slide: 'S1', handle: 'T1' };
export const exampleText = JSON.stringify({
  schema: 'engineering-assembly/1',
  project,
  title: 'Inspection station',
  subtitle: 'Synthetic example',
  component: 'Guide fit study',
  default: { version: '2', slot: 'slide' },
  slots: Object.keys(original),
  parts,
  history: {
    1: {
      date: '2026-01-08',
      label: 'First slide',
      note: 'The 33 mm slide leaves 0.5 mm on each side. All identifiers are fictional.',
      attempt: 'Sample A',
      outcome: 'Illustration',
      geom: tag('1'),
      step: tag('2'),
      commit: '3'.repeat(40),
      items: { B1: parts.B1.hash, G1: parts.G1.hash, T1: parts.T1.hash, S1: parts.S1.hash },
      counts: { B1: 1, G1: 2, T1: 1, S1: 1 },
    },
    2: {
      date: '2026-01-09',
      label: 'Narrower slide',
      note: 'A 31 mm slide keeps the base, two guides and handle. Synthetic history, not a physical trial.',
      attempt: 'Sample B',
      parent: '1',
      outcome: 'Illustration',
      geom: tag('4'),
      step: tag('5'),
      commit: '6'.repeat(40),
      items: { S2: parts.S2.hash },
      counts: { S2: 1 },
    },
  },
  names: { base: 'Base', front: 'Front guide', back: 'Rear guide', slide: 'Slide', handle: 'Handle' },
  sources: { 1: original, 2: { ...original, slide: 'S2' } },
  groups: { Guides: ['front', 'back'], Carriage: ['slide', 'handle'] },
  offsets: { base: [0, 0, -12], front: [0, -14, 1], back: [0, 14, 1], slide: [0, 0, 12], handle: [0, 0, 26] },
  relations: { base: ['table'], front: ['front'], back: ['back'], slide: ['slide'], handle: ['handle'] },
  samples: {
    centre: {
      label: 'Centred',
      text: 'Illustrative box dimensions only. No physical or CAD test was performed.',
      pair: ['slide', 'front'],
    },
  },
  poses: { 1: pose(33), 2: pose(31) },
  meshes: {
    B1: cuboid(100, 52, 5),
    G1: cuboid(94, 5, 9),
    S1: cuboid(30, 33, 11),
    S2: cuboid(30, 31, 11),
    T1: cuboid(10, 22, 4),
  },
  system: {
    items: system,
    positions: ['Left', 'Centre', 'Right'],
    home: 1,
    step: tag('7'),
    meshes: {},
    origin: zero,
    groups: Object.fromEntries(system.filter((x) => !x.contents).map((x) => [x.id, x.label])),
    link: 'The guide test models a function. The dashed line does not indicate a mounting position.',
    limit: 'Synthetic illustration. Dimensions, identifiers and history are examples, not verified parts or tests.',
  },
});
export const exampleDigest = '6c38b7f64c64ef4aa62abadda537983327841f86405aa5aeca8301b71da5164c';
export function assemblyScene() {
  return {
    schema: 'workshop-scene/1',
    id: 'inspection-station-example',
    revision: 'r1',
    units: 'mm',
    title: 'Example · inspection station',
    question:
      'Move the table below the inspection head. Open Version tree & assembly to explore the separate guide fit study.',
    evolution: {
      project,
      version: 'v2',
      change: 'Synthetic guide study with a narrower slide.',
      why: 'Illustrate reuse and location without implying fit.',
    },
    motion: { label: 'Travel', unit: 'mm', min: -50, max: 50, default: 0, cycle_s: 6 },
    parts: system.map(({ id, label, role, color, boxes, explode, parks }) => ({
      id,
      label,
      role,
      color,
      boxes,
      explode,
      motion: parks[0] ? { kind: 'translate', axis: [1, 0, 0], min: -50, max: 50 } : null,
    })),
    source: { kind: 'builtin', ref: 'assembly/1:' + exampleDigest },
  };
}
const canonical = JSON.stringify(makeScene(assemblyScene()));
export function exampleMatches(item) {
  return (
    assemblyKey(item) === exampleDigest &&
    item.project === project &&
    item.version === 'v2' &&
    JSON.stringify(item.scene) === canonical
  );
}
