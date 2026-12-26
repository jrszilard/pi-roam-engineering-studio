import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { iterationExample } from '../examples/iteration.js';
import { mount } from '../studio.js';
import { sceneRow } from '../scene.js';
import { markupRow } from '../markup.js';
import { packet } from '../packet.js';
import { evolution, appendIteration } from '../evolution.js';

// Exercise the real projection and DOM handlers. Record drawing commands, not browser pixels.
function setup(t,native=false) {
  const {window:w}=new JSDOM('<!doctype html><body><main></main></body>',{pretendToBeVisual:true});
  Object.assign(globalThis,{window:w,document:w.document,FormData:w.FormData,AbortController:w.AbortController,
    requestAnimationFrame:w.requestAnimationFrame,cancelAnimationFrame:w.cancelAnimationFrame});
  const errors=[];
  w.addEventListener('error',e=>errors.push(e.message));
  const draw=[];
  const ctx=new Proxy({clearRect:()=>draw.splice(0),moveTo:(x,y)=>draw.push([x,y]),fill:()=>draw.push(ctx.fillStyle),stroke:()=>draw.push(ctx.strokeStyle)},
    {get:(o,k)=>o[k] ?? (()=>{})});
  Object.defineProperties(w.HTMLCanvasElement.prototype,{clientWidth:{value:780},clientHeight:{value:520}});
  w.HTMLCanvasElement.prototype.getContext=()=>ctx;
  w.HTMLDialogElement.prototype.close=function(){this.open=false;};
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  const root=w.document.querySelector('main');
  const rows=iterationExample();
  const ui=mount(root,native?{reviewId:'sample'}:{previewRows:rows});
  const $=selector=>{const el=root.querySelector(selector);assert.ok(el,selector);return el;};
  const click=selector=>$(selector).click();
  const change=(selector,v,ev='change')=>{const el=$(selector);el.value=v;el.dispatchEvent(new w.Event(ev,{bubbles:true}));};
  t.after(()=>{ui.destroy();w.close();assert.deepEqual(errors,[]);});
  return {ui,root,rows,draw,$,click,change};
}

test('compare at half stroke: preserve camera, show correct changed silhouette, no annotation of reference',t=>{
  const {click,$,change,draw}=setup(t);
  assert.equal($('[aria-label="Project"]').value,'Slide fixture');
  assert.equal($('[aria-label="Design version"]').value,'v2');
  const canvas=$('.es-scene-wrap canvas');
  click('.es-scene-wrap [data-cam=top]'); click('.es-scene-wrap [data-cam=in]');
  change('.es-scene-wrap [data-3d=phase]','50','input');
  const primary=structuredClone(draw);
  assert.ok(primary.length>200);
  click('[data-compare-mode=previous]'); assert.equal(canvas.dataset.comparison,'previous');
  assert.ok($('[data-scene-markup]').disabled);
  assert.equal($('.es-scene-wrap [data-3d=motionVal]').textContent,'18 / 36 mm');
  assert.notDeepEqual(primary,draw);
  click('[data-compare-mode=overlay]');
  assert.ok(draw.includes('rgba(210,63,32,0.68)'));
  assert.match($('.es-ev-compare .es-ev-diff').textContent,/Carriage Y: 28 → 26 mm \(-2\)/);
  click('[data-compare-mode=current]'); assert.deepEqual(draw,primary);
  assert.equal($('.es-scene-wrap [data-3d=motionVal]').textContent,'22 / 44 mm');
  assert.ok(!$('[data-scene-markup]').disabled);
  for(const key of ['evolution','memory','bench']) {click(`[data-do=${key}]`);click('[data-do=review]');assert.equal($('.es-scene-wrap canvas'),canvas);assert.deepEqual(draw,primary);}
  change('[aria-label="Design version"]','v1');
  assert.equal($('[data-custom-scene][aria-pressed=true]').dataset.customScene,'travel');
  change('[aria-label="Design version"]','v2');
  click('[data-custom-scene="release:2"]');
  assert.equal($('[aria-label="Compare with"]').value,'release');
  assert.equal($('[aria-label="Compare with"]').options.length,1);
});

test('retest closes a single open issue; knowledge and evolution link back to the right snapshot',async t=>{
  const {click,$,change,root}=setup(t);
  click('[data-do=bench]');
  assert.match($('[data-el=testingView] .es-ev-issues').textContent,/1 open issue/);
  change('[aria-label="Retest issue"]','F1'); change('[aria-label="Retest outcome"]','reported-fixed');
  change('.es-ev-quick textarea','Smooth at last. <img src=x onerror=bad>');
  click('.es-ev-quick button[type=submit]'); await new Promise(r=>setImmediate(r));
  assert.match($('[data-el=testingView] .es-ev-issues').textContent,/0 open issues/);
  assert.match($('.es-ev-note').textContent,/F1 · reported-fixed/);
  click('[data-do=memory]'); change('.es-ev-search','Smooth','input');
  assert.match($('.es-ev-results').textContent,/Smooth at last/); assert.equal(root.querySelector('.es-ev-results img'),null);
  click('[data-do=evolution]'); click('[data-snapshot=travel]');
  assert.equal($('[aria-label="Design version"]').value,'v1');
  click('[data-do=bench]'); click('[data-el=testingView] header button');
  assert.equal($('[data-el=benchView] [name=revision]').value,'travel');
});

test('v1 markup remains on its original geometry, links from its successor, never silently moves',t=>{
  const {ui,rows,root,$,click}=setup(t,true);
  const mark=markupRow(packet,{id:'m1',kind:'pin',space:'3d',scene:'travel',part:'carriage',p3d:[23,2,20],local3d:[23,2,20],b3d:[0,0,0],phase:0,cam:[-.6,.4,1],option:'custom',sample:0,pinIndex:null,note:'Here'});
  ui.syncMarkups([mark],null,null,null);ui.syncScenes(rows,null,null);
  assert.equal(root.querySelector('.es-scene-wrap .es-callout-jump'),null);
  click('.es-ev-compare .es-ev-diff button');
  assert.match($('.es-scene-wrap .es-callout-jump').textContent,/Here/);
  click('[data-do=evolution]');assert.equal(root.querySelector('.es-evolution .es-ev-primary'),null);
});

test('organize v1 snapshots via a native Review callback; detect unsupported comparisons and keep old view accessible',async t=>{
  const {ui,$,click,change,root}=setup(t,true);
  const model={schema:'workshop-scene/1',id:'frame',title:'Frame',parts:[{id:'fixed',boxes:[[0,0,0,12,10,6]]}]};
  const rows=[sceneRow(model),sceneRow({...model,id:'extra'})];
  const log=async input=>{const {raw,result}=appendIteration(rows,input,'person',9);rows.push(raw);ui.syncScenes(rows,null,log);return result;};
  ui.syncScenes(rows,null,log);click('[data-do=evolution]');click('[data-el=evolutionView] .es-ev-primary');
  change('[name=project]','Test rig');change('.es-ev-fields [name=version]','v1');
  click('input[value=extra]');click('.es-ev-organizer [type=submit]');await new Promise(r=>setImmediate(r));
  assert.equal(evolution(rows).latest.get('extra').project,'Test rig');
  click('[data-do=review]');
  rows.push(appendIteration(rows,{action:'publish',scene:{...model,parts:[{id:'another',boxes:[[1,0,0,12,10,6]]}],evolution:{previous:'frame',version:'v2'}}},'chat',10).raw);
  ui.syncScenes(rows,null,log);assert.ok($('[data-compare-mode=overlay]').disabled);
  assert.match($('.es-ev-legend').textContent,/No shared part/);
  click('[data-do=evolution]');click('[data-snapshot=frame]');
  assert.equal(root.querySelector('[data-compare-mode=previous]'),null);
});
