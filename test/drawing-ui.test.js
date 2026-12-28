// Synthetic sheet gestures, persistence and recovery, with no native canvas or model.
import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { drawingPad } from '../drawing-pad.js';
import { appendDrawing, prepareDrawing, drawingIndex, readDrawing } from '../drawing-store.ts';
import { setTimeout as wait } from 'node:timers/promises';

test('ink stays private until save, retries share the original sheet, and cancelled gestures do not stick', async (t) => {
  const { window: w } = new JSDOM(
    '<main><div><details><summary>Draw</summary><button data-pad="idea"></button><button data-pad="list"></button></details><button id="recent"></button></div></main>',
  );
  globalThis.document = w.document;
  t.after(() => {
    w.close();
    delete globalThis.document;
  });
  const $ = (sel) => w.document.querySelector(sel),
    click = (sel) => $(sel).click(),
    btn = (k) => `[data-ink=${k}]`;
  const proto = w.HTMLCanvasElement.prototype,
    points = [];
  proto.getBoundingClientRect = () => ({ left: 10, top: 20, width: 640, height: 430 });
  proto.getContext = function () {
    return new Proxy(
      {
        canvas: this,
        lineTo: (x, y) => points.push([x, y]),
        getImageData: () => ({ data: new Uint8Array(this.height * this.width * 4) }),
      },
      { get: (obj, k) => obj[k] || (() => {}) },
    );
  };
  proto.setPointerCapture = () => {};
  const api = drawingPad({
    root: $('main'),
    shell: $('main > div'),
    history: $('#recent'),
    native: true,
    menu: $('details'),
    pause() {},
    restore() {},
    fail: assert.fail,
  });
  t.after(() => api.destroy());
  let rows = [],
    calls = 0;
  const store = async (raw) => {
    const result = appendDrawing(rows, prepareDrawing(raw, []), 1);
    rows = result.rows;
    sync();
    return result.meta;
  };
  const share = async (id, hash) => {
    assert.equal(id, 'D1');
    assert.equal(hash, readDrawing(rows, id).meta.hash);
    if (++calls === 1) throw Error('Offline');
  };
  function sync() {
    api.sync(drawingIndex(rows), async (id) => readDrawing(rows, id), store, share);
  }
  sync();
  click('[data-pad=idea]');
  assert(api.open());
  const pointer = (type, x, y) =>
    $('.ink-paper canvas').dispatchEvent(
      Object.assign(new w.Event('pointer' + type), { pointerId: 3, clientX: x, clientY: y, button: 0 }),
    );
  pointer('down', 50, 90);
  pointer('move', 150, 150);
  pointer('cancel', 150, 150);
  assert($(btn('save')).disabled);
  pointer('down', 50, 90);
  pointer('up', 330, 235);
  assert.deepEqual(points.at(-1), [640, 430]);
  click(btn('clear'));
  assert($(btn('save')).disabled);
  click(btn('undo'));
  assert(!$(btn('save')).disabled);
  click(btn('back'));
  click(btn('stay'));
  assert.equal(rows.length, 0);
  assert.equal(calls, 0);
  $(btn('note')).value = 'Example';
  click(btn('send'));
  for (let n = 0; !calls && n < 100; n++) await wait(10);
  assert.match($('.ink-message').textContent, /D1 saved.*not confirmed/);
  assert.equal(rows.length, 1);
  click(btn('send'));
  await wait(0);
  assert.equal(calls, 2);
  assert.equal(rows.length, 1);
  assert.match($('.ink-message').textContent, /sent to chat/);
  click(btn('back'));
  click('#recent');
  assert($('[data-drawing=D1]').textContent.includes('Example'));
  click('[data-back]');
  assert(!api.open());
});
