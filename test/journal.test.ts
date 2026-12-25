import test from 'node:test';
import assert from 'node:assert/strict';
import { packet } from '../packet.js';
import { inspectPin, makePin } from '../review.js';
import { journalIntact } from '../journal.js';
import { jobStatus } from '../job-history.js';
import { checkPlan, planDigest, matchesReceipt } from '../jobs.js';
import { preference, revise } from '../preferences.js';

const raw = JSON.stringify(makePin(packet,{sample:41,labels:true,reach_mm:110,shelf_mm:null,option:'short',part:'tray'},'Check'));
const facts = inspectPin(packet,raw);
const kind = 'scout';
const profile = preference('',kind);
const plan = checkPlan(kind,facts,'high',profile);
const digest = await planDigest(plan);
const receipt = {status:'DONE',plannedModel:plan.model,actualModel:plan.model,inputDigest:digest,
  actualDigest:digest,write:false,changedFiles:[],unexpectedFiles:[],lockedDrift:[],allowedFiles:[],
  verifyExit:0,kind,effort:'high',turns:3,elapsedSec:.2,settingsRevision:0,turnCap:16,timeoutSec:30,
  verifyCommand:plan.verifyCommand,output:null};
const done = {index:0,kind,digest,effort:'high',binding:facts.pin.case_sha256,profile,boot:'previous',
  queuedAt:1,startedAt:2,finishedAt:3,status:'DONE',receipt};
const valid = (row:unknown,preferences='')=>journalIntact({rows:[JSON.stringify(row)],preferences},[raw]);

test('history binds the saved plan to its slot, including after edits; no trust in two identical hashes',()=>{
  assert(valid(done));
  assert(valid(done,revise('',{...profile,kind,enabled:false})));
  assert.equal(jobStatus(done,facts,'new'),'Verified');
  const edited='a'.repeat(64);
  for (const row of [null,{}, {...done,index:1},{...done,kind:'implement'},{...done,binding:edited},
    {...done,effort:'low',receipt:{...receipt,effort:'low'}},
    {...done,digest:edited,receipt:{...receipt,inputDigest:edited,actualDigest:edited}},
    {...done,profile:{...profile,turns:8},receipt:{...receipt,turnCap:8}},
    {...done,profile:undefined},{...done,profile:{...profile,revision:2}},
    {...done,status:'RUNNING'},{...done,startedAt:undefined},{...done,receipt:undefined}
  ]) assert(!valid(row));
  const line=JSON.stringify(done);
  for (const rows of [[line,line],['bad'],['{"index":1,'+line.slice(1)],['null'],[line+' ']]) {
    assert.equal(journalIntact({rows,preferences:''},[raw]),false);
  }
  assert(!valid(done,'null'));
  assert(!journalIntact({preferences:'{"scout":{}}',rows:[]},[]));
  assert(!journalIntact({preferences:'',rows:[line]},[JSON.stringify({...facts.pin,part:'feet'})]));
});

test('stored and dispatched receipts use the same fail-closed comparisons',()=>{
  for (const patch of [{turnCap:8},{timeoutSec:20},{settingsRevision:2},{turns:17},{turns:0},{elapsedSec:-1},
    {elapsedSec:30.1},{fallbackNotice:'fallback'},{stopReason:'timeout'},{output:'unexpected'},{kind:'implement'},
    {verifyExit:1},{verifyCommand:'different'},{allowedFiles:['extra']},{actualModel:'stale'},{effort:'low'}]) {
    const changed={...done,receipt:{...receipt,...patch}};
    assert(!matchesReceipt(plan,digest,changed.receipt));
    assert(!valid(changed));
    assert.notEqual(jobStatus(changed,facts,'new'),'Verified');
  }
});

test('v1 receipt checked against the historical plan; interrupted work stays unverified',()=>{
  const legacy='eb82b8fede7ff4d2bc58391257c660196eb4a0b904b85ab6926d4cffa096a46d';
  const old={kind,index:0,digest:legacy,binding:facts.pin.case_sha256,effort:'low',boot:'old'};
  const {turnCap,timeoutSec,settingsRevision,...original}=receipt;
  const row={...old,status:'DONE',receipt:{...original,effort:'low',inputDigest:legacy,actualDigest:legacy}};
  assert(valid(row));
  assert.equal(jobStatus(row,facts,'new'),'Verified');
  assert(!valid({...row,receipt:{...row.receipt,settingsRevision}}));
  assert.equal(jobStatus({...old,status:'RUNNING'},facts,'new'),'Needs review');
  const interrupted={...old,status:'INTERRUPTED',lastKnown:'RUNNING',acknowledgedAt:3};
  assert(valid(interrupted));
  assert.equal(jobStatus(interrupted,facts,'new'),'Interrupted');
  assert(!valid({...interrupted,lastKnown:'DONE'}));
});
