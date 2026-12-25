import test from 'node:test';
import assert from 'node:assert/strict';
import { preference, revise, turnChoices } from '../preferences.js';

const initial = {revision:0,enabled:true,effort:'low',turns:16,seconds:30};
const edit = {kind:'implement',...initial,effort:'high',turns:8,seconds:10};
test('independent revisions, reset cannot revive a stale draft',()=>{
  assert.deepEqual(preference('',edit.kind),initial);
  assert.equal(revise('',{...initial,kind:'implement'}),'');
  const first = revise('',edit);
  assert.deepEqual(preference(first,'scout'),initial);
  const other = revise(first,{...initial,kind:'research_audit',enabled:false});
  assert.equal(preference(other,'implement').revision,1);
  assert.equal(revise(other,{...edit,revision:1}),other);
  assert.throws(()=>revise(other,edit));
  const cleared = revise(other,{...initial,kind:'implement',revision:1});
  assert.deepEqual(preference(cleared,'implement'),{...initial,revision:2});
  assert.equal(preference(cleared,'research_audit').enabled,false);
  assert.throws(()=>revise(cleared,edit));
});
test('strict schema, no new routes, prototype entries or unsupported caps',()=>{
  for (const change of [
    {enabled:1},{seconds:'10'},{seconds:29},{turns:4},{turns:17},{effort:'auto'},
    {kind:'__proto__'},{kind:'constructor'},{kind:'cad_edit'},{revision:0.1},{revision:-1},
    {kind:'drawings_docs',turns:12},{model:'another'}, {command:'not a setting'},
  ]) assert.throws(()=>revise('',{...edit,...change}));
  for (const kind of ['scout','implement']) assert.deepEqual(turnChoices(kind),[8,12,16]);
  for (const kind of ['drawings_docs','research_audit']) assert.deepEqual(turnChoices(kind),[16]);
  for (const raw of ['null','[]','x','{"__proto__":{}}','{"scout":{}}','{"scout":0,"scout":'+JSON.stringify(initial)+'}']) {
    assert.throws(()=>preference(raw,'implement'));
    assert.throws(()=>revise(raw,edit));
  }
  assert.throws(()=>revise(JSON.stringify({implement:{...initial,revision:1000000}}),{...edit,revision:1000000}));
});
