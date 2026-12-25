// Contract tests for the notebook pin comparison.
// Compare each binding to its own saved case, not to the opposite side.
import test from 'node:test';
import assert from 'node:assert/strict';
import { packet } from '../packet.js';
import { makePin } from '../review.js';
import { comparePins, noteRow, notesIntact, comparisonBrief, openComparison } from '../notebook.js';

// The reviewed opening view: short tray, sample 41, 110 mm reach, no shelf change.
const view = { option: 'short', part: 'tray', labels: true, sample: 41, reach_mm: 110, shelf_mm: null };
const pinA = makePin(packet, view, 'A');
const pinB = makePin(packet, { ...view, reach_mm: 80 }, 'B');
const pins = [JSON.stringify(pinA), JSON.stringify(pinB)];

test('comparePins separates the 110 mm reject pin from the 80 mm compare pin', () => {
  const { a, b, sameRun, sameDecision } = comparePins(packet, pins, 0, 1);
  assert.equal(sameRun, true);
  assert.equal(sameDecision, false);
  assert.equal(a.verdict, 'reject');
  assert.equal(b.verdict, 'compare');
  assert.equal(a.pin.case_sha256, pinA.case_sha256);
  assert.notEqual(a.pin.case_sha256, b.pin.case_sha256);
  assert.throws(() => comparePins(packet, pins, 0, 0), /slots must differ/);
});

test('noteRow accepts a row across distinct cases, trims the note, and refuses bad rows', () => {
  const input = { left: 0, right: 1, leftCase: pinA.case_sha256, rightCase: pinB.case_sha256, choice: 'open', note: ' Check ' };
  const row = JSON.parse(noteRow(packet, pins, input));
  assert.equal(row.left, 0);
  assert.equal(row.right, 1);
  assert.equal(row.leftCase, pinA.case_sha256);
  assert.equal(row.rightCase, pinB.case_sha256);
  assert.equal(row.choice, 'open');
  assert.equal(row.note, 'Check'); // trimmed
  const saved = JSON.stringify(row);
  assert(notesIntact(packet,pins,[saved]));
  assert(!notesIntact(packet,pins,[saved,saved]));
  assert(!notesIntact(packet,pins,[saved+' ']));
  assert(!notesIntact(packet,pins.slice().reverse(),[saved]));
  assert(!notesIntact(packet,pins,['{}']));
  const more = [...pins, JSON.stringify(makePin(packet,{...view,sample:0},'Zero'))];
  assert.equal(comparePins(packet,more,2,0).sameRun,false);
  const bad: Array<[string, object]> = [
    ['same slot', { ...input, right: 0 }],
    ['bad left digest', { ...input, leftCase: pinB.case_sha256 }],
    ['bad right digest', { ...input, rightCase: pinA.case_sha256 }],
    ['unpermitted choice', { ...input, choice: 'maybe' }],
    ['blank note', { ...input, note: '   ' }],
    ['over 960 UTF-8 bytes', { ...input, note: 'é'.repeat(481) }],
  ];
  for (const [name, badInput] of bad) assert.throws(() => noteRow(packet, pins, badInput), name);
});

test('brief reopens the ordered pair only, rechecking every calculated field and refusing ambiguous bytes',()=>{
  const input = {left:0,right:1,leftCase:pinA.case_sha256,rightCase:pinB.case_sha256,choice:'right',note:'Try B'};
  const row = noteRow(packet,pins,input);
  const opposite = noteRow(packet,pins,{...input,left:1,right:0,leftCase:input.rightCase,rightCase:input.leftCase,note:'Other'});
  const raw = comparisonBrief(packet,pins,[row,opposite],0,1);
  assert(!raw.includes('Other'));
  assert.deepEqual(openComparison(packet,raw),{pins,notes:[row],save:null});
  const doc = JSON.parse(raw);
  for (const patch of [{schema:2},{a:{...doc.a,reserve_nmm:0}},{b:{...doc.b,verdict:'reject'}},
    {sameRun:false},{sameDecisionSet:true},{sameVerdict:true},{notes:[{choice:'sent',note:'Not valid'}]},
    {notes:[...doc.notes,...doc.notes]},{extra:1}]) {
    assert.throws(()=>openComparison(packet,JSON.stringify({...doc,...patch},null,2)));
  }
  for (const invalid of [raw.replace('"sample": 41','"sample": 41.0'), '{"schema":1,'+raw.slice(1), ' '.repeat(131073)]) {
    assert.throws(()=>openComparison(packet,invalid));
  }
});
