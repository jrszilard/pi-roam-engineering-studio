import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { inspectAssembly } from '../assembly-data.js';
import { assemblyScene, exampleDigest, exampleMatches, exampleText } from '../assembly-example.js';
import { appendIteration, evolution } from '../evolution.js';
import { mount } from '../studio.js';

const sample = () => JSON.parse(exampleText);
const scene = assemblyScene();
const row = appendIteration([], { action: 'publish', scene }, 'preview', 1000).raw;

test('the inspector binds only to the bundled example, never a label match or an archived view', () => {
  assert.equal(createHash('sha256').update(exampleText).digest('hex'), exampleDigest);
  const [item] = evolution([row]).items;
  assert.ok(exampleMatches(item));
  for (const change of [
    { archived: true },
    { project: 'Other' },
    { version: 'v1' },
    { scene: { ...item.scene, source: { ref: 'assembly/1:' + '0'.repeat(64) } } },
    { scene: { ...item.scene, parts: item.scene.parts.slice(1) } },
  ])
    assert.ok(!exampleMatches({ ...item, ...change }));
  const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  assert.match(read('web.tsx'), /import '\.\/assembly\.css'/);
  for (const name of ['assembly-panel.js', 'assembly-projection.js', 'assembly-example.js'])
    assert.doesNotMatch(read(name), /<style\b|\sstyle\s*=|attachShadow\(|data-do=/i);
});

test('assembly lineage retains repeated instances and rejects ambiguous identity, geometry and cycles', () => {
  const model = inspectAssembly(sample(), scene.evolution.project);
  assert.deepEqual(model.rows.get('2').get('1').get('G1'), ['front', 'back']);
  assert.deepEqual(model.builds, ['1', '2']);
  for (const change of [
    (d) => (d.history[1].parent = '2'),
    (d) => (d.history[1].counts.G1 = 1),
    (d) => (d.parts.G1.hash = d.parts.S1.hash),
    (d) => (d.meshes.G1.f = '////////'),
    (d) => (d.meshes.extra = d.meshes.G1),
    (d) => (d.relations.front = ['missing']),
    (d) => (d.poses[2].centre.at.slide = [NaN, 0, 0]),
    (d) => d.slots.push('front'),
  ]) {
    const data = sample();
    change(data);
    assert.throws(() => inspectAssembly(data, scene.evolution.project));
  }
});

// Exercise the real raster and event handlers. Only browser layout and Canvas presentation are stubbed.
function setup(t, native) {
  const { window: w } = new JSDOM('<!doctype html><main class="es-studio"></main>', { pretendToBeVisual: true });
  Object.assign(globalThis, {
    window: w,
    document: w.document,
    FormData: w.FormData,
    AbortController: w.AbortController,
    devicePixelRatio: 1,
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    requestAnimationFrame: w.requestAnimationFrame,
    cancelAnimationFrame: w.cancelAnimationFrame,
  });
  const errors = [],
    paints = [],
    design = [];
  w.addEventListener('error', (e) => errors.push(e.message));
  const ctx = new Proxy(
    {
      createImageData: (x, y) => ({ data: new Uint8ClampedArray(4 * x * y) }),
      measureText: () => ({ width: 90 }),
      putImageData: (image) => paints.push(image.data.some((n) => n !== 0)),
    },
    { get: (o, k) => o[k] ?? (() => {}) },
  );
  Object.defineProperties(w.HTMLCanvasElement.prototype, {
    clientWidth: { value: 460 },
    clientHeight: { value: 350 },
  });
  w.HTMLCanvasElement.prototype.getContext = () => ctx;
  w.HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  w.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  const root = w.document.querySelector('main');
  let focus = null;
  const ui = mount(root, {
    reviewId: native ? 'example' : null,
    lastDesign: { read: () => null, set: (x) => design.push(x) },
    lastAssembly: {
      read: () => focus,
      set: (x) => {
        focus = x;
      },
    },
  });
  const q = (s) => root.querySelector(s);
  const click = (s) => {
    assert.ok(q(s), s);
    q(s).click();
  };
  const pick = (key) => click(`button[data-a="${key}"]`);
  t.after(() => {
    ui.destroy();
    w.close();
    assert.deepEqual(errors, []);
  });
  return { ui, q, click, pick, paints, design, focus: () => JSON.parse(focus) };
}

test('adding the offline sample is explicit; a hidden tab still paints both views on open', async (t) => {
  const { q, click, pick, paints } = setup(t, false);
  assert.equal(q('[data-el=designAssembly] button'), null);
  click('[data-do=newModel]');
  click('[data-do=loadAssemblyDemo]');
  await delay(0);
  click('[data-el=designAssembly] button');
  await delay(0);
  assert.deepEqual(paints, [true, true]);
  pick('position:0');
  pick('spread:100');
  assert.equal(q('.ax-slider output').textContent, '100%');
  pick('tab:detail');
  assert.match(q('.ax-info').textContent, /1.50 mm gap/);
  pick('build:1');
  assert.match(q('.ax-info').textContent, /0.50 mm gap/);
  pick('spread:100');
  assert.doesNotMatch(q('.ax-info').textContent, /mm gap/);
  pick('tab:history');
  assert.match(q('.ax-dag title').textContent, /4 pieces/);
});

test('the focus survives reopening without changing Design; losing the snapshot removes the inspector', async (t) => {
  const { ui, q, click, pick, design, focus } = setup(t, true);
  ui.syncScenes([row], null, null);
  click('[data-do=evolution]');
  click('[data-el=assemblyLinks] button');
  await delay(0);
  const before = [...design];
  pick('tab:detail');
  pick('pick:front');
  pick('pick:back');
  pick('pin');
  pick('pick:slide');
  pick('mode:source');
  assert.equal(focus().focus.slot, 'back');
  click('[data-do=evolution]');
  click('[data-el=assemblyLinks] button');
  await delay(0);
  assert.match(q('.ax-current').textContent, /Rear guide/);
  assert.deepEqual(design, before);
  ui.syncScenes([], null, null);
  assert.ok(!q('.es-assembly'));
  assert.ok(!q('[data-el=assemblyLinks] button'));
});

test('direct Assembly opens only a bound example, keeps pinned focus and can lose access', async t => {
  const {ui,q,click,pick,design} = setup(t,true);
  ui.syncScenes([],null,null);
  click('[data-do=assembly]');
  assert.match(q('[data-el=assemblyView]').textContent,/No linked assembly/);
  assert.equal(q('.es-assembly'),null);
  click('[data-do=review]');
  ui.syncScenes([row],null,null);
  const before=[...design];
  click('[data-do=assembly]');
  await delay(0);
  assert.equal(q('nav [aria-current]').textContent,'Assembly');
  pick('tab:detail');pick('pick:back');pick('pin');
  click('[data-do=handoffs]');click('[data-do=assembly]');
  await delay(0);
  assert.match(q('.ax-current').textContent,/Rear guide/);
  assert.deepEqual(design,before);
  ui.syncScenes([],null,null);
  assert.equal(q('.es-assembly'),null);
});
