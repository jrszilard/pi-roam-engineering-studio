import test from 'node:test';
import assert from 'node:assert/strict';
import { makeScene, sceneRow, MAX_SCENES } from '../scene.js';
import { activeSnapshots, appendIteration, evolution, openIssues, sceneDelta, comparisonBlock, storage } from '../evolution.js';

const model = (id='arm', revision='r1', width=12) => ({schema:'workshop-scene/1',id,title:'Guide',revision,
  parts:[{id:'rail',label:'Rail',boxes:[[0,0,0,width,10,6]]}], units:'mm'});
function journal(rows=[]) {
  const add = (req, by='chat') => {
    const {raw,result} = appendIteration(rows,req,by,rows.length + 1);
    if (raw) rows.push(raw);
    return result;
  };
  return { rows, add, publish:(scene,meta)=>add({action:'publish',scene:{...scene,evolution:meta}}), book:()=>evolution(rows) };
}

test('v1 seeds are immutable; restore, group and select without collapsing adjacent states',()=>{
  const seeds = Array.from({length:15},(_,i)=>sceneRow(model(`assembly-${i}`)));
  const j = journal([...seeds]);
  const labels = {project:'Guide',version:'v1'};
  j.add({action:'group',keys:['assembly-12','assembly-13','assembly-14'],...labels});
  j.publish(model('more')); j.publish(model('another'));
  const v2 = model('assembly-13','r2',11.6);
  const meta = {...labels,version:'v2',previous:'assembly-13',change:'Narrower rail',why:'Test clearance'};
  assert.equal(j.publish(v2,meta),'assembly-13:2');
  assert.equal(j.publish(v2,meta),'assembly-13:2');
  assert.throws(()=>j.publish(model('assembly-13','r3',11),meta),/Stale/);
  assert.throws(()=>j.publish(model('assembly-13','r3',11)),/previous/);
  assert.throws(()=>j.publish(model('other'),{...meta}),/predecessor|previous/);
  j.publish(model('assembly-13','r3',11),{...meta,previous:'assembly-13:2'});
  const b = j.book();
  assert.equal(activeSnapshots(b).length,17);
  assert.equal(b.items.length,19);
  assert.equal(b.byKey.get('assembly-13').scene.parts[0].shapes[0].max[0],12);
  assert.equal(b.byKey.get('assembly-12').previous,'');
  assert.equal(b.byKey.get('assembly-14').version,'v1');
  assert.equal(b.byKey.get('assembly-1').project,'');
  assert.deepEqual(j.rows.slice(0,15),seeds);
  const snapshot = 'assembly-13:3';
  assert.throws(()=>j.add({action:'archive',snapshot}),/person/);
  j.add({action:'archive',snapshot},'person');
  assert.equal(activeSnapshots(j.book()).length,16);
  j.add({action:'restore',snapshot},'person');
  assert.equal(activeSnapshots(j.book()).length,17);
});

test('chat feedback stays tied to the tested snapshot; a model edit is not a retest',()=>{
  const j=journal();
  const labels={project:'Guide',version:'v1'};
  j.publish(model(),labels); j.publish(model('other'));
  const report={action:'feedback',kind:'test',snapshot:'arm',words:'It sticks going back.',observed:'Sticks on return',hypothesis:'Lip may be high',issue:'Sticking',proposed:'Lower lip'};
  assert.equal(j.add(report),'F1'); assert.equal(j.add(report),'F1');
  j.publish(model('arm','r2',11),{...labels,previous:'arm',version:'v2',change:'Lower lip'});
  let b=j.book();
  assert.equal(b.notes[0].version,'v1'); assert.equal(b.notes[0].snapshot,'arm');
  assert.equal(openIssues(b,b.latest.get('arm')).length,1);
  assert.equal(openIssues(b,b.latest.get('other')).length,0);
  const retest={action:'feedback',kind:'test',snapshot:'arm:2',words:'No sticking now.',observed:'Moved freely.',retestOf:'F1',outcome:'reported-fixed'};
  for (const overrides of [{snapshot:'other'},{snapshot:'absent'},{kind:'idea'},{observed:''},{outcome:'qualified'},{retestOf:'F9'}]) assert.throws(()=>j.add({...retest,...overrides}));
  assert.equal(j.add(retest),'F2'); assert.equal(j.add(retest),'F2');
  assert.equal(openIssues(j.book()).length,0);
  j.add({...retest,words:'It sticks again.',observed:'Sticking',outcome:'persists'});
  assert.equal(openIssues(j.book()).length,1);
  assert.equal(j.add(retest),'F4'); assert.equal(openIssues(j.book()).length,0);
  assert.throws(()=>j.add({...report,words:'ü'.repeat(601)}));
  assert.throws(()=>j.add({...report,kind:'idea'}));
  assert.throws(()=>j.add({...report,words:''}));
});

test('reject corrupt rows, stale grouping and over-capacity writes without deleting existing data',()=>{
  const j=journal(); j.publish(model());
  const group={action:'group',keys:['arm'],project:'Guide',version:'v1',expected:1};
  j.add(group); j.add(group);
  assert.throws(()=>j.add({...group,version:'v2'}),/Stale/);
  assert.throws(()=>evolution([j.rows[0]+' ']));
  assert.throws(()=>evolution([sceneRow(model()),sceneRow(model())]));
  assert.throws(()=>evolution(['{"status":"INVALID"}']));
  const full=journal(Array.from({length:MAX_SCENES},(_,i)=>sceneRow(model(`view-${i}`))));
  assert.equal(storage(full.book()).near,true);
  assert.throws(()=>full.publish(model('extra')),/limit/);
  assert.equal(full.book().items.length,MAX_SCENES);
  assert.throws(()=>evolution([' '.repeat(3*1024*1024+1)]),/3 MiB/);
});

test('comparison uses stable component IDs, simple dimensions and conservative overlay eligibility',()=>{
  const a=model(), b=model('arm','r2',11.6);
  a.parts.push({...a.parts[0],id:'old'}); b.parts.unshift({...b.parts[0],id:'stop'});
  const before=makeScene(a), after=makeScene(b);
  const delta=sceneDelta(before,after);
  assert.deepEqual(delta.added,['stop']); assert.deepEqual(delta.removed,['old']); assert.deepEqual(delta.changed,['rail']);
  assert.deepEqual(delta.details,['Rail X: 12 → 11.6 mm (-0.4)']);
  assert.equal(comparisonBlock(before,after),'');
  assert.match(comparisonBlock(before,makeScene(model('side'))),/view/);
  assert.match(comparisonBlock(before,{...after,units:'in'}),/units/);
  assert.match(comparisonBlock(before,{...after,parts:[after.parts[0]]}),/part/);
  assert.match(comparisonBlock(before,{...after,parts:[{...after.parts[1],motion:{kind:'rotate'}}]}),/motion/);
});
