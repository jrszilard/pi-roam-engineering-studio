import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { makeScene, sceneCycleExample, sceneLocalToWorld } from '../scene.js';
import { createScene3D } from '../view3d.js';

function harness(t) {
  const {window} = new JSDOM('<main></main>');
  let frame, time = 1000;
  const errors = [];
  window.addEventListener('error', e => errors.push(e.message));
  Object.assign(globalThis, {window, document:window.document,
    requestAnimationFrame(fn){frame=fn; return 1;}, cancelAnimationFrame(){frame=null;}});
  const proto = window.HTMLCanvasElement.prototype;
  Object.defineProperties(proto,{clientWidth:{value:440},clientHeight:{value:270}});
  proto.getContext = function() {
    this.lines = [];
    return new Proxy({lineTo:(x,y)=>this.lines.push([x,y])},{get:(o,k)=>o[k]??(()=>{})});
  };
  const root = document.querySelector('main');
  const viewer = createScene3D(root);
  t.after(()=>{viewer.destroy(); window.close(); assert.deepEqual(errors,[]);});
  const field = name => root.querySelector(`[data-3d=${name}]`);
  function input(name,value) {
    field(name).value = String(value);
    field(name).dispatchEvent(new window.Event(name === 'phase' ? 'input':'change'));
  }
  function tick(n=1) {
    for (let i=0; i<n && frame; i++) {const f=frame; frame=null; f(time+=60);}
  }
  return {viewer,field,input,tick};
}

test('forward cycle: scrub, slow resume, inspect synchronized close-ups, stop, replay and loop', t => {
  const {viewer:v,field:f,input,tick} = harness(t);
  v.setScene(makeScene(sceneCycleExample()));
  const detail=f('details').querySelector('canvas');
  const initial=detail.lines;
  assert.ok(initial.length);
  assert.equal(v.getPhase(),0);
  assert.equal(f('stage').options.length,7);
  f('next').click(); assert.equal(v.getPhase(),.18);
  f('prev').click(); assert.equal(v.getPhase(),0);
  input('stage',2); assert.equal(v.getPhase(),.28);
  input('speed',.5); f('play').click(); tick(5);
  assert.ok(v.getPhase()>.28 && v.getPhase()<.30);
  f('play').click(); const pause=v.getPhase(); tick(); assert.equal(v.getPhase(),pause);
  input('phase',59.7); assert.equal(v.getPhase(),.597);
  assert.notDeepEqual(detail.lines,initial);
  detail.parentElement.click(); assert.equal(f('details').lastChild.hidden,true);
  detail.parentElement.click(); assert.equal(f('details').lastChild.hidden,false);
  f('play').click(); tick(3); input('phase',40); tick(2); assert.equal(v.getPhase(),.4);
  input('speed',2); f('play').click(); tick(110); assert.equal(v.getPhase(),1);
  assert.match(f('play').textContent,/Replay/); assert.deepEqual(detail.lines,initial);
  f('play').click(); assert.equal(v.getPhase(),0);
  f('loop').checked=true; tick(105); assert.ok(v.getPhase()>0 && v.getPhase()<.1);
  v.focusMarkup({space:'3d',phase:.61,part:'shuttle'}); tick(); assert.match(f('note').textContent,/fixed stop/);
  assert.equal(v.getPhase(),.61);
});

test('open paths stop; comparing an old stroke at the same phase hides staged controls', t => {
  const {viewer:v,field:f,input,tick} = harness(t);
  const example=sceneCycleExample();
  example.parts[1].motion.keyframes.at(-1)[1]=4;
  example.motion.stages[0].note='<img src=x>';
  v.setScene(makeScene(example));
  assert.equal(f('note').textContent,'<img src=x>'); assert.equal(f('note').children.length,0);
  assert.ok(f('loop').disabled);
  input('phase',99.9); f('play').click(); tick(4); assert.equal(v.getPhase(),1);
  const old=makeScene({...example,motion:{min:0,max:24,unit:'mm'},parts:[
    {id:'old',boxes:[[0,0,0,10,10,10]],motion:{kind:'translate',axis:[1,0,0],min:0,max:24}}]});
  input('phase',50); v.compare('previous',old);
  assert.ok(f('cycle').hidden && f('details').hidden); assert.equal(f('phase').step,'1');
  assert.equal(f('motionVal').textContent,'12 / 24 mm');
  v.compare('current',null); assert.equal(v.getPhase(),.5); assert.equal(f('phase').step,'0.1');
  assert.ok(!f('cycle').hidden && !f('details').hidden);
});

test('closed path frames the middle of a long swing and a nested carriage', t => {
  const {viewer:v} = harness(t);
  const scene=makeScene({schema:'workshop-scene/1',id:'arm',title:'Swing',
    motion:{stages:[{at:0,label:'Raise'},{at:50,label:'Lower'}]},parts:[
      {id:'axis',boxes:[[0,0,0,1,1,1]], motion:{kind:'rotate',axis:[0,0,1],pivot:[0,0,0],keyframes:[[0,0],[50,180],[100,0]]}},
      {id:'tip',parent:'axis',boxes:[[100,0,0,103,2,1]], motion:{kind:'translate',axis:[1,0,0],keyframes:[[0,0],[25,180],[100,0]]}},
    ]});
  v.setScene(scene);
  const {bounds:{center,radius}}=v.pose();
  for (let i=0;i<=100;i++) {
    const point=sceneLocalToWorld(scene,'tip',[103,2,1],i/100);
    assert.ok(Math.hypot(...point.map((x,j)=>x-center[j]))<=radius);
  }
});

test('the journal and shared render retain the mid-cycle pose, not just identical endpoints', async () => {
  const {appendIteration, evolution} = await import('../evolution.js');
  const {renderVisual} = await import('../visual-render.js');
  const {raw} = appendIteration([], {action:'publish', scene:sceneCycleExample()}, 'person', 1000);
  const book = evolution([raw]);
  const still = phase => renderVisual(book, {snapshot:'swing-gate-cycle', camera:'front', phase}).image.data;
  assert.ok(still(0) === still(100));
  assert.ok(still(18) === still(25));
  assert.ok(still(18) !== still(42));
  assert.ok(still(42) !== still(60));
});
