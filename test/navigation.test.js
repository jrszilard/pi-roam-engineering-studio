import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { mount } from '../studio.js';
import { sceneRow } from '../scene.js';
import { packet } from '../packet.js';
import { makePin } from '../review.js';

const scene = (id,revision='r1') => sceneRow({schema:'workshop-scene/1',id,title:`${id} · Model`,revision,parts:[{id:'tray',label:'Tray',boxes:[[0,0,0,10,10,10]]}]});
const rows = ['03','02','01','04','05','06','07','08','09'].map(id=>scene(id));
function setup(t) {
  const { window: w } = new JSDOM('<!doctype html><body></body>', { pretendToBeVisual: true });
  // These tests exercise DOM navigation and selection state, not canvas pixels.
  const ctx = new Proxy({}, {get: (target, key) => target[key] ?? (() => {})});
  w.HTMLCanvasElement.prototype.getContext = () => ctx;
  w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  w.HTMLDialogElement.prototype.close = function () { this.open = false; };
  Object.assign(globalThis, {window:w,document:w.document,AbortController:w.AbortController,requestAnimationFrame:w.requestAnimationFrame, cancelAnimationFrame:w.cancelAnimationFrame});
  const root = w.document.createElement('div'); w.document.body.append(root);
  const query = sel=>root.querySelector(sel);
  const click = sel=>{assert.ok(query(sel),sel);query(sel).click()};
  const current = ()=>query('[data-custom-scene][aria-pressed=true]')?.dataset.customScene || query('[aria-label="Design view"]')?.value || query('[data-product][aria-pressed=true]')?.dataset.product;
  const select = key=>{
    const el=query('[aria-label="Design view"]');
    el.value=key; el.dispatchEvent(new w.Event('change',{bubbles:true}));
  };
  let ui; const values = new Map();
  const open=(reviewId='a',saved=rows)=>{
    ui?.destroy();
    const lastDesign = {read:()=>values.get(reviewId) ?? null,set: v=>values.set(reviewId,structuredClone(v))};
    ui=mount(root,{reviewId,lastDesign});
    ui.sync([],null,null);ui.syncMarkups([],null,null,null);ui.syncScenes(saved,null,null);
    return ui;
  };
  t.after(()=>{ui?.destroy();w.close()});
  return {open,click,select,current,query,values};
}
test('select 09, destroy and remount; a different Review can select its own model',t=>{
  const {open,click,select,current,query}=setup(t);open();assert.equal(current(),'03');select('09');assert.equal(current(),'09');
  open(); assert.equal(current(),'09');assert.match(query('.es-scene-wrap h2').textContent,/09 · Model/);
  open('b');assert.equal(current(),'03');select('08');open();assert.equal(current(),'09');open('b');assert.equal(current(),'08');
});
test('Design after Memory, Bench, Checks keeps 09 and same viewport',t=>{
  const {open,click,select,current,query}=setup(t);open();select('09'); const canvas=query('[data-el=sceneView] canvas');
  for(const page of ['memory','bench','agents']) {click(`[data-do=${page}]`);assert.equal(query('[data-el=sceneView]').hidden,true);click('[data-do=review]');assert.equal(current(),'09');assert.equal(query('[data-el=sceneView]').hidden,false);assert.ok(query('[data-el=sceneView] canvas')===canvas)}
});
test('ID not index: reorder, revised scene, removal, empty list and live arrival',t=>{
  const {open,click,select,current,query}=setup(t);open();select('09');
  const ui=open('a',[]);ui.syncScenes([rows[1],scene('09','r3'),rows[0]]); assert.equal(current(),'09'); assert.match(query('.es-scene-wrap h2').textContent,/r3/);
  ui.syncScenes([rows[1],scene('09','r3'),rows[0],scene('10')]);assert.equal(current(),'09');
  open('a',[rows[0]]);assert.equal(current(),'03'); const fresh=open('b',[]); assert.equal(current(),'caddy');fresh.syncScenes([scene('new')]);assert.equal(current(),'new');fresh.syncScenes([]);assert.equal(current(),'caddy');
});
test('reference study can be resumed, explicit pin opens caddy over a remembered model',t=>{
  const {open,click,select,current,query}=setup(t);open();click('[data-product=guide]');open();assert.equal(current(),'guide');
  select('09');const ui=open();const pin=makePin(packet,{ sample:41,reach_mm:80,shelf_mm:null,labels:true,part:'tray',option:'short'},'A question?');ui.sync([JSON.stringify(pin)],null,null);ui.reopen(0);
  assert.equal(current(),'caddy');assert.equal(query('[data-el=caddySheet]').hidden,false);assert.equal(query('[data-el=quote]').textContent,'A question?');open();assert.equal(current(),'caddy');
});
