import test from 'node:test';
import assert from 'node:assert/strict';
import { packet } from '../packet.js';
import { makePin, inspectPin } from '../review.js';
import { journalIntact } from '../journal.js';
import { preference } from '../preferences.js';
import { checkPlan, planDigest } from '../jobs.js';

const raw = JSON.stringify(makePin(packet,{sample:41,labels:true,reach_mm:110,shelf_mm:null,option:'short',part:'tray'},'Scope'));
const facts = inspectPin(packet,raw);
const valid = (row:unknown) => journalIntact({rows:[JSON.stringify(row)],preferences:''},[raw]);

test('contention is a terminal pre-start refusal, not a started or verified job', async ()=>{
  for (const kind of ['scout','drawings_docs','research_audit','implement']) {
    const profile = preference('',kind);
    const plan = checkPlan(kind,facts);
    const base = {index:0,kind,digest:await planDigest(plan),effort:'low',binding:facts.pin.case_sha256,
      profile,boot:'active',queuedAt:1};
    const busy = {...base,status:'BUSY',finishedAt:2,blockedBy:'checkout'};
    assert(valid(busy));
    assert(valid({...busy,blockedBy:'slot'}));
    for (const patch of [{startedAt:1},{receipt:{}},{access:'exclusive'},{blockedBy:'other'},
      {blockedBy:undefined},{finishedAt:undefined},{status:'CANCELLED'},{status:'FAILED'}]) {
      assert(!valid({...busy,...patch}));
    }
    const running = {...base,status:'RUNNING',startedAt:2};
    assert(valid(running)); // prior v2 journal, no lease metadata
    assert(valid({...running,access:plan.file?'exclusive':'shared'}));
    assert(!valid({...running,access:plan.file?'shared':'exclusive'}));
    assert(!valid({...running,blockedBy:'slot'}));
    assert(!valid({...base,status:'QUEUED',access:'shared'}));
  }
});
