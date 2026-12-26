// End-to-end synthetic tests for the Engineering Studio Review thing.
// No live model or shell command is needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { packet } from '../packet.js';
import { makePin, inspectPin } from '../review.js';
import { BACKGROUND_CONTEXT as context, until } from '@earendil-works/pi-roam/v1';
import { kindServer, within } from '@earendil-works/pi-roam/v1/testing';
import { Review, studio } from '../contract.ts';
import server from '../server.ts';

// The reviewed opening view: short tray, sample 41, 110 mm reach, no shelf change.
const view = { option: 'short', part: 'tray', labels: true, sample: 41, reach_mm: 110, shelf_mm: null };
const question = 'Can the short tray be reached at full pull?';
const raw = JSON.stringify(makePin(packet, view, question));

test('makePin and inspectPin round-trip a short/tray question', () => {
  const wide = makePin(packet, view, question);
  const narrow = makePin(packet, { ...view, reach_mm: 80 }, question);
  assert.equal(wide.part, 'tray');
  assert.equal(wide.option, 'short');
  assert.equal(wide.labels, true);
  assert.equal(wide.sample, 41);
  assert.equal(wide.shelf_mm, null);
  assert.equal(wide.state, 'at-stop');
  const reject = inspectPin(packet, JSON.stringify(wide));
  const compare = inspectPin(packet, JSON.stringify(narrow));
  // 110 mm reach exceeds travel; 80 mm reach is a stable compare case.
  assert.equal(reject.verdict, 'reject');
  assert.equal(compare.verdict, 'compare');
  // Same load sample pins the same run, but the decision differs.
  assert.equal(reject.run_sha256, compare.run_sha256);
  assert.notEqual(reject.decision_sha256, compare.decision_sha256);
});

test('inspectPin refuses tampered, ambiguous and oversized questions', () => {
  const bad: Array<[string, string]> = [
    ['duplicate key', '{"schema":1,' + raw.slice(1)],
    ['rounded sample', raw.replace('"sample":41', '"sample":41.0')],
    ['extra verdict', raw.replace('{"schema"', '{"verdict":"reject","schema"')],
    ['changed reach, stale digest', raw.replace('"reach_mm":110', '"reach_mm":80')],
    ['escaped unpaired surrogate', JSON.stringify({ ...JSON.parse(raw), question: '\ud800' })],
    ['over 4 KB', raw + ' '.repeat(4097)],
  ];
  for (const [name, text] of bad) assert.throws(() => inspectPin(packet, text), name);
  assert.throws(() => makePin(packet, { ...view, part: 'absent' }, question), /component absent/);
  assert.throws(() => makePin(packet, { ...view, sample: 41.5 }, question), /unknown load sample/);
  assert.throws(() => makePin(packet, view, ''), /plain-text question/);
});

test('kit: a participant pins once and a viewer only reads', async () => {
  const k = await kindServer(
    { name: studio.name, root: fileURLToPath(new URL('../', import.meta.url)), server },
    Review,
    context
  );
  try {
    const ann = await k.person('Ann');
    const thing = await k.thingIn(k.pi);
    const who = { kind: 'person' as const, person: ann.person };
    await k.role(k.pi, thing, who, 'participant');
    await k.holding(ann, k.pi, thing, async (ref, ctx) => {
      // An invalid pin is refused...
      await assert.rejects(async () => { await ref.pin!('{"schema":1}', ctx); });
      // ...the same pin twice is stored once...
      assert.equal(ref.startCheck, undefined);
      assert.equal(ref.exchange, undefined);
      assert.equal(ref.cancelCheck, undefined);
      assert.equal(ref.configure, undefined);
      assert.equal(ref.acknowledge, undefined);
      await ref.pin!(raw, ctx);
      await ref.pin!(raw, ctx);
      await until(ref.questions!, rows => rows.length === 1, within('saved', ctx));
      // No sends out of a non-session, even with contribution access.
      await assert.rejects(async () => { await ref.ask!(0, ctx); });
      await k.role(k.pi, thing, who, 'viewer');
      await until(ref.state, () => ref.pin === undefined && ref.ask === undefined && ref.addNote === undefined, within('revoked', ctx));
    });
    // The snapshot is intact and readable by a viewer-only role, which cannot pin.
    const bo = await k.person('Bo');
    await k.role(k.pi, thing, { kind: 'person' as const, person: bo.person }, 'viewer');
    await k.holding(bo, k.pi, thing, async (ref, ctx) => {
      assert.equal(ref.pin, undefined);
      assert.equal(ref.ask, undefined);
      assert.equal(ref.addNote, undefined);
      assert.equal(ref.startCheck, undefined);
      assert.equal(ref.cancelCheck, undefined);
      assert.equal(ref.configure, undefined);
      assert.equal(ref.acknowledge, undefined);
      await until(ref.questions!, rows => rows.length === 1, within('saved', ctx));
      assert.deepEqual(
        JSON.parse(ref.questions!.value[0]!),
        JSON.parse(raw)
      );
    });
    await k.role(k.pi, thing, who, 'participant');
    await k.holding(ann, k.pi, thing, async (ref, ctx) => {
      for (let i=1; i<32; ++i) await ref.pin!(JSON.stringify(makePin(packet, view, 'Note '+i)), ctx);
      await ref.pin!(raw, ctx);
      await assert.rejects(async () => { await ref.pin!(JSON.stringify(makePin(packet, view, 'Too many')), ctx); });
      const list = await until(ref.questions!, rows => rows.length === 32, within('full', ctx));
      assert.equal(list[0], raw);
    });
  } finally {
    await k.close();
  }
});

test('a comparison is shared, bounded, append-only and tied to both original slots', async () => {
  const k = await kindServer({name:studio.name,root:fileURLToPath(new URL('../',import.meta.url)),server},Review,context);
  try {
    const caseA = JSON.parse(raw).case_sha256;
    const pinB = makePin(packet,{...view,reach_mm:80},'Is 80 enough?');
    const input = {left:0,right:1,leftCase:caseA,rightCase:pinB.case_sha256,choice:'open',note:'Measure the shelf'};
    const ann = await k.person('Ann'), bo = await k.person('Bo');
    const thing = await k.thingIn(k.pi);
    await k.role(k.pi,thing,{kind:'person',person:ann.person},'participant');
    await k.role(k.pi,thing,{kind:'person',person:bo.person},'viewer');
    await k.holding(ann,k.pi,thing,async (ref,ctx)=>{
      await ref.pin!(raw,ctx);
      await assert.rejects(ref.addNote!(input,ctx)); // absent B
      await ref.pin!(JSON.stringify(pinB),ctx);
      await assert.rejects(ref.addNote!({...input,rightCase:caseA},ctx));
      await assert.rejects(ref.addNote!({...input,choice:'made'},ctx));
      await ref.addNote!(input,ctx);
      await ref.addNote!({...input,note:' '+input.note},ctx);
      assert.deepEqual(await until(ref.notes!,rows=>rows.length>0,within('added',ctx)),[JSON.stringify(input)]);
      for(let i=1;i<32;i++) await ref.addNote!({...input,note:'Option '+i},ctx);
      await ref.addNote!(input,ctx);
      await assert.rejects(ref.addNote!({...input,note:'Extra'},ctx));
    });
    await k.holding(bo,k.pi,thing,async (ref,ctx)=>{
      assert.equal(ref.addNote,undefined);
      assert.equal((await until(ref.notes!,rows=>rows.length===32,within('shared',ctx)))[0],JSON.stringify(input));
      assert.deepEqual(await until(ref.questions!,()=>true,ctx),[raw,JSON.stringify(pinB)]);
      assert.deepEqual(await until(ref.jobs!,()=>true,ctx),[]);
    });
  } finally { await k.close(); }
});

test('snapshots: concurrent edits, contributor restrictions, archive and viewer access', async () => {
  const k = await kindServer({ name:studio.name, root:fileURLToPath(new URL('../',import.meta.url)),server },Review,context);
  try {
    const ann = await k.person('Ann'), bo = await k.person('Bo');
    const thing = await k.thingIn(k.pi);
    await k.role(k.pi,thing,{kind:'person',person:ann.person},'participant');
    await k.role(k.pi,thing,{kind:'person',person:bo.person},'viewer');
    await k.holding(ann,k.pi,thing,async (ref,ctx)=>{
      const scene = (revision:string,previous?:string) => JSON.stringify({schema:'workshop-scene/1',id:'arm',title:'Arm',revision,
        parts:[{id:'base',label:'Base',boxes:[[0,0,0,8,8,8]]}],evolution:{previous}});
      await ref.publishScene!(scene('r1'),ctx);
      const results = await Promise.allSettled(['r2','r3'].map(r=>ref.publishScene!(scene(r,'arm'),ctx)));
      assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
      const write = (data:unknown) => ref.logIteration!(JSON.stringify(data),ctx);
      await assert.rejects(write({action:'publish'}));
      await assert.rejects(write({action:'feedback',kind:'test',snapshot:'absent',words:'It binds.'}));
      const note = {action:'feedback',snapshot:'arm:2',kind:'idea',words:'Try a longer handle.',by:'chat'};
      assert.deepEqual(await Promise.all([write(note),write(note)]),['F1','F1']);
      const rows = await until(ref.timeline!,t=>t.length===3,within('three events',ctx));
      assert.equal(JSON.parse(rows[2]!).by,'person');
      await write({action:'archive',snapshot:'arm:2'});
      await until(ref.scenes!,t=>!t.length,within('archived',ctx));
      await write({action:'restore',snapshot:'arm:2'});
    });
    await k.holding(bo,k.pi,thing,async (ref,ctx)=>{
      assert.equal(ref.logIteration,undefined); assert.equal(ref.publishScene,undefined);
      assert.equal((await until(ref.timeline!,t=>t.length===5,within('restored',ctx))).length,5);
      assert.equal((await until(ref.scenes!,t=>t.length===1,within('head',ctx))).length,1);
    });
  } finally { await k.close(); }
});
