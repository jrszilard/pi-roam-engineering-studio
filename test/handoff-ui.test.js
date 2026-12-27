import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { inspectHandoff } from '../handoff-server.ts';
import { mount } from '../studio.js';

test('Handoffs uses the Studio stylesheet pipeline, not inline styles or Design actions', () => {
  const read = (name) => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
  assert.match(read('web.tsx'), /import '\.\/handoff\.css';/);
  assert.match(read('handoff.css'), /\.es-handoff/);
  assert.match(read('handoff-template.js'), /es-scene-stage-card/);
  for (const name of ['handoff-template.js', 'handoff-panel.js', 'handoff-view.js']) {
    assert.doesNotMatch(read(name), /<style\b|\sstyle\s*=|attachShadow\(|data-do=/i, name);
  }
});

// Exercise the actual binary decoder and UI; the drawing surface is a stub, not a browser screenshot.
test('the isolated sample opens only by selection, preserves Design and clears stale views', async (t) => {
  const { window: w } = new JSDOM('<!doctype html><main class="es-studio"></main>', {
    pretendToBeVisual: true,
  });
  Object.assign(globalThis, {
    window: w,
    document: w.document,
    AbortController: w.AbortController,
    requestAnimationFrame: w.requestAnimationFrame,
    cancelAnimationFrame: w.cancelAnimationFrame,
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
  });
  const errors = [];
  w.addEventListener('error', (e) => errors.push(e.message));
  w.HTMLElement.prototype.getClientRects = () => [{}];
  w.HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  w.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  const canvas = w.HTMLCanvasElement.prototype;
  Object.defineProperties(canvas, { clientWidth: { value: 540 }, clientHeight: { value: 380 } });
  const ctx = new Proxy(
    {
      measureText: (s) => ({ width: s.length * 7 }),
      createLinearGradient: () => ({ addColorStop() {} }),
      createImageData: (x, y) => ({ data: new Uint8ClampedArray(x * y * 4) }),
    },
    { get: (o, k) => o[k] ?? (() => {}) },
  );
  canvas.getContext = () => ctx;
  canvas.toDataURL = () => 'data:,';
  const root = w.document.querySelector('main');
  const q = (selector) => root.querySelector(selector);
  const action = (key) => q(`[data-h-action="${key}"]`).click();
  const nav = (key) => q(`[data-do="${key}"]`).click();
  const wait = async (condition) => {
    for (let i = 0; i < 150; i++) {
      if (condition()) return;
      await delay(10);
    }
    assert.fail(errors.join('; ') || q('[data-status]')?.textContent || 'Expected panel did not appear');
  };
  const ops = [];
  let selected = null,
    stale = false,
    design = 'guide';
  const slot = {
    read: () => selected,
    set: (k) => {
      selected = k;
    },
  };
  const ui = mount(root, {
    reviewId: 'example',
    lastDesign: {
      read: () => design,
      set: (v) => {
        design = v;
      },
    },
  });
  t.after(() => {
    ui.destroy();
    w.close();
    assert.deepEqual(errors, []);
  });
  ui.sync([], null, null);
  ui.syncScenes([], null, null);
  ui.syncHandoffs(
    async (op, key) => {
      ops.push(op);
      const reply = JSON.parse(await inspectHandoff(op, key));
      if (stale && op === 'check') reply.stamp = 'changed';
      return reply;
    },
    null,
    slot,
  );
  assert.deepEqual(ops, []);
  nav('handoffs');
  await wait(() => q('[data-results] button'));
  assert.deepEqual(ops, ['list']);
  assert.equal(selected, null);
  const row = q('[data-results] button');
  assert.match(row.textContent, /Spacer pair/);
  row.click();
  await wait(() => q('[data-h=stage]'));
  assert.equal(selected, row.dataset.key);
  assert.equal(q('[data-h=rows]').childElementCount, 2);
  assert.match(q('[data-h=tag]').textContent, /Synthetic example/);
  assert.doesNotMatch(q('[data-preview]').textContent, /Files matched|NaN|undefined/);
  action('files');
  assert.match(q('[data-h=content]').textContent, /no original print files/);
  action('close');
  action('mode:layout');
  action('group:rail');
  action('turn');
  assert.match(q('[data-h=details]').textContent, /90° in XY/);
  action('mode:layers');
  const level = q('[data-h=level]');
  level.value = '7';
  level.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.match(q('[data-h=hud]').textContent, /L7 \/ 15/);
  action('mode:support');
  assert.match(q('[data-h=details]').textContent, /No support paths/);
  action('mode:fill');
  assert.match(q('[data-h=details]').textContent, /20% rectilinear/);
  q('[data-browse]').click();
  assert.equal(q('[data-preview]').hidden, true);
  q('[data-return]').click();
  await wait(() => !q('[data-preview]').hidden);
  nav('review');
  assert.equal(design, 'guide');
  stale = true;
  nav('handoffs');
  await wait(() => !q('[data-h=stage]'));
  assert.match(q('[data-status]').textContent, /changed/);
  ui.syncHandoffs(null, null, slot);
  assert.equal(q('[data-results]'), null);
});
