// Exercise a real server and worker facet, with a scripted model and no machine location.
import { deflateSync } from 'node:zlib';
import assert from 'node:assert/strict';
import test from 'node:test';
import { root } from './source.ts';
import { BACKGROUND_CONTEXT as context, Workspace, until, sessionOf } from '@earendil-works/pi-roam/v1';
import { owner, testServer, testHarness, TEST_MODEL_PROVIDER, within, ids, testModelProvider } from '@earendil-works/pi-roam/v1/testing';
import { fauxAssistantMessage, fauxText, fauxToolCall } from '@earendil-works/pi-roam/v1/worker';
import { makeWorkspace, Things } from '@earendil-works/pi-roam/v1/server';
import { ROOT_MAIN, SessionControl, SessionWorkspace } from '@earendil-works/pi-roam/v1/sessions';
import { setTimeout as sleep } from 'node:timers/promises';
import { scriptedTest } from '../mode.js';
import { Review } from '../contract.ts';
import { packet } from '../packet.js';
import { makePin } from '../review.js';


const sketch = JSON.stringify({width:64,height:64,source:{kind:'idea'},title:'Study',note:'Round this corner?',
  pixels:deflateSync(Buffer.alloc(64*64*3,128)).toString('base64')});

test('the agent inspects the original pin, not the most recent reach', async t => {
  const server = await testServer({ plugins: [root, TEST_MODEL_PROVIDER] }, context);
  t.after(() => server.close(context));
  const agent = await testHarness(server, { plugins: [root] }, context);
  try {
    const principal = await owner(server, context);
    const workspace = agent.workspace;
    const review = await server.host.root(async ctx => {
      const place = await ctx.get(Workspace, { workspace });
      await until(place.state, () => place.makeThing !== undefined, within('make', ctx));
      const { thing } = await place.makeThing!({ kind: Review.name, name: 'Caddy', input: {} }, ctx);
      const ref = await ctx.get(Review.contract, { workspace, thing });
      await ref.saveDrawing!(sketch,ctx);
      for (const reach_mm of [110, 80]) {
        const view = { sample: 41, reach_mm, shelf_mm: null, labels: true, part: 'tray', option: 'short' };
        await ref.pin!(JSON.stringify(makePin(packet, view, `Reach ${reach_mm}?`)), ctx);
      }
      await ref.addMarkup!({
        id: 'm1', kind: 'box', x: 240, y: 140, w: 80, h: 55,
        option: 'short', part: 'tray', sample: 41, pinIndex: 0, note: 'Check stop shoulder',
      }, ctx);
      await ref.addBench!({
        id: 'b1', product: 'caddy', revision: 'c1', card_sha256: null,
        feature: 'Tip pull force', unit: 'N', predicted: 2.84, measured: 2.65,
        condition: 'pass', media: [], words: 'Rear foot began lifting at 2.65 N.',
        recorded_at: '2026-12-24T12:00:00Z',
      }, ctx);
      await ref.addMarkup!({
        id: 'm3d', kind: 'pin', space: '3d', scene: 'chat-latch', part: 'arm',
        p3d: [42.5, -8, 22], local3d: [22.5, -8, 22], b3d: [0, 0, 0],
        phase: 0.5, cam: [-0.6, 0.4, 1], option: 'custom', sample: 0, pinIndex: null,
        note: 'Chamfer latch tip 1.5 mm',
      }, ctx);
      return thing;
    }, context, { principal });
    const newScene = JSON.stringify({
      schema: 'workshop-scene/1',
      id: 'chat-latch',
      title: 'Chat Pivot Latch',
      revision: 'r1',
      question: 'Does the arm clear the stop pin at 20 deg?',
      units: 'mm',
      parts: [
        { id: 'body', label: 'Body', role: 'Fixed base', color: '#475569', boxes: [[0, -15, 0, 60, 15, 10]], motion: null },
        { id: 'arm', label: 'Pivot arm', role: 'Rotates 20 deg', color: '#0d7368', boxes: [[20, -6, 10, 58, 6, 18]], motion: { kind: 'rotate', pivot: [24, 0, 14], axis: [0, 0, 1], minDeg: 0, maxDeg: 20 } },
      ],
      motion: { label: 'Swing', unit: '%', min: 0, max: 100, default: 100, cycle_s: 2.5 },
      checks: [{ label: 'Tip clearance', value: '0.8 mm', status: 'pass', note: 'Estimated; verify in Python' }],
    });
    const code = `
      const entries = await tools.lakeshore__engineering__review__list_drawings({review:${JSON.stringify(review)}});
      const [saved] = JSON.parse(entries.result);
      const sheet = await tools.lakeshore__engineering__review__view_drawing({review:${JSON.stringify(review)},id:saved.id});
      const drawing = [saved.id,sheet.image.data.slice(0,8),JSON.parse(sheet.result).hash===saved.hash];
      const pub = await tools.lakeshore__engineering__review__publish_scene({sceneJson:${JSON.stringify(newScene)}});
      const grouped = await tools.lakeshore__engineering__review__organize_views({review:pub.review,expected:1,keys:['chat-latch'],project:'Bench demo',version:'v1'});
      const feedback = await tools.lakeshore__engineering__review__record_feedback({review:pub.review,snapshot:'chat-latch',kind:'test',words:'The arm rubs.',issue:'Arm rubs'});
      const history = await tools.lakeshore__engineering__review__list_evolution({review:pub.review});
      const updated = JSON.parse(${JSON.stringify(newScene)});
      updated.revision = 'r2'; updated.parts[1].boxes[0][3] = 56;
      updated.evolution = {project:'Bench demo',version:'v2',previous:'chat-latch',change:'Shortened arm 2 mm'};
      await tools.lakeshore__engineering__review__publish_scene({review:pub.review,sceneJson:JSON.stringify(updated)});
      const sketch = await tools.lakeshore__engineering__review__render_visual({review:pub.review,snapshot:'chat-latch:2',reference:'chat-latch',phase:50});
      const visual = {mime:sketch.image.mimeType,prefix:sketch.image.data.slice(0,8),views:JSON.parse(sketch.result).leftToRight.map(v=>v.snapshot)};
      const after = JSON.parse((await tools.lakeshore__engineering__review__list_evolution({review:pub.review,snapshot:'chat-latch:2'})).result)[0];
      await tools.lakeshore__engineering__review__record_feedback({review:pub.review,kind:'test',snapshot:'chat-latch:2',words:'The shorter arm moves freely.',observed:'Free movement',retestOf:'F1',outcome:'reported-fixed',evidence:'Sample B'});
      const retested = JSON.parse((await tools.lakeshore__engineering__review__list_evolution({review:pub.review})).result)[0];
      const loop = {open:after.openIssues,tip:after.scene.parts[1].shapes[0].max[0],closed:retested.openIssues,evidence:retested.feedback[1].evidence};
      const scenes = await tools.lakeshore__engineering__review__list_scenes({});
      const single = await tools.lakeshore__engineering__review__inspect({review:${JSON.stringify(review)},index:0});
      const all = await tools.lakeshore__engineering__review__list_pins({});
      const marks = await tools.lakeshore__engineering__review__list_markups({});
      const bench = await tools.lakeshore__engineering__review__list_bench({});
      const mem = await tools.lakeshore__engineering__review__search_memory({query:'keeper'});
      const prods = await tools.lakeshore__engineering__review__list_products({});
      const guide = await tools.lakeshore__engineering__review__list_products({product:'guide'});
      const comps = await tools.lakeshore__engineering__review__list_products({product:'compartments'});
      return { drawing, pub, grouped, feedback, history, loop, visual, scenes, single, all, marks, bench, mem, prods, guide, comps };
    `;
    agent.respond([
      fauxAssistantMessage([fauxToolCall('codemode', { code })], { stopReason: 'toolUse' }),
      fauxAssistantMessage([fauxText('Inspected')]),
    ]);
    assert.equal((await agent.ask('Walk through my pinned questions and callouts. The arm rubs. The shorter arm moves freely.', context)).status, 'done');
    const rawText = agent.results()[0]!.text;
    const jsonStart = rawText.indexOf('{');
    assert(jsonStart >= 0, rawText);
    const out = JSON.parse(rawText.slice(jsonStart));
    assert.deepEqual(out.drawing,['D1','iVBORw0K',true]);
    assert.equal(out.pub.sceneId, 'chat-latch');
    assert.equal(out.grouped.result,'saved');
    assert.equal(out.feedback.result,'F1');
    assert.deepEqual(out.visual,{mime:'image/png',prefix:'iVBORw0K',views:['chat-latch','chat-latch:2']});
    assert.deepEqual(out.loop,{open:['F1'],tip:56,closed:[],evidence:'Sample B'});
    const history = JSON.parse(out.history.result)[0];
    assert.equal(history.snapshots[0].project,'Bench demo');
    assert.deepEqual(history.openIssues,['F1']);
    assert.equal(history.feedback[0].by,'chat');
    const sceneList = JSON.parse(out.scenes.result);
    assert.equal(sceneList[0].scenes.length, 1);
    assert.equal(sceneList[0].scenes[0].id, 'chat-latch');
    assert.equal(sceneList[0].scenes[0].parts.length, 2);
    assert.match(out.single.result, /Reach 110\?/);
    assert.match(out.single.result, /reject/);
    assert.doesNotMatch(out.single.result, /Reach 80\?/);
    const listed = JSON.parse(out.all.result);
    assert.equal(listed.length, 1);
    assert.equal(listed[0].pins.length, 2);
    assert.equal(listed[0].pins[0].pin.question, 'Reach 110?');
    assert.equal(listed[0].pins[1].pin.question, 'Reach 80?');
    assert.equal(listed[0].markups.length, 2);
    assert.equal(listed[0].markups[0].note, 'Check stop shoulder');
    const markList = JSON.parse(out.marks.result);
    assert.equal(markList[0].markups[0].kind, 'box');
    assert.equal(markList[0].markups[0].w, 80);
    assert.equal(markList[0].markups[1].space, '3d');
    assert.equal(markList[0].markups[1].scene, 'chat-latch');
    assert.deepEqual(markList[0].markups[1].p3d, [42.5, -8, 22]);
    assert.equal(markList[0].markups[1].phase, 0.5);
    const benchList = JSON.parse(out.bench.result);
    assert.equal(benchList[0].bench.length, 1);
    assert.equal(benchList[0].bench[0].delta, -0.19);
    const memRes = JSON.parse(out.mem.result);
    assert.ok(memRes.hits.length >= 1);
    assert.match(memRes.hits[0].title, /Cord guide/i);
    const prodSummary = JSON.parse(out.prods.result);
    assert.equal(prodSummary.products.length, 3);
    const guideData = JSON.parse(out.guide.result);
    assert.equal(guideData.k1.options.shoulder.checks.running.result, 'clear');
    assert.equal(guideData.k2.options.shoulder.checks.running.result, 'unknown');
    assert.equal(guideData.k2.options.shoulder.checks.free.result, 'clear');
    const compData = JSON.parse(out.comps.result);
    assert.equal(compData.cases.length, 18);
  } finally {
    await agent.close(context);
  }
});

// SessionControl reaches the host's routed worker, not testHarness's in-process fixture.
test(scriptedTest ? 'the same slot is placed once across a server restart' : 'ordinary builds refuse even a test provider', async t => {
  let server = await testServer({ plugins: [root, TEST_MODEL_PROVIDER] }, context);
  t.after(() => server.close(context));
  const principal = await owner(server, context);
  const pi = await server.host.root(async ctx => (await ctx.get(Things, {})).pi({}, ctx), context);
  const provider = await testModelProvider(server, { workspace: pi, by: principal, script: ['Scripted reply', 'Duplicate'] }, context);
  const { workspace } = await server.host.root(async ctx =>
    makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, {
      workspace: pi, name: 'Studio', by: { kind: 'person', person: principal.person },
      input: { model: { provider, model: ids.model('faux-1'), thinking: 'off' } },
    }, ctx), context);
  const session = sessionOf(workspace);
  const review = await server.host.root(async ctx => {
    const place = await ctx.get(Workspace, { workspace });
    await until(place.state, () => place.makeThing !== undefined, within('make', ctx));
    const { thing } = await place.makeThing!({ kind: Review.name, name: 'Test', input: {} }, ctx);
    const ref = await ctx.get(Review.contract, { workspace, thing });
    await assert.rejects(ref.exchange!({op:'share',left:0,right:1,digest:'0'.repeat(64)},ctx), /original pair/);
    const view = { sample: 41, reach_mm: 110, shelf_mm: null, labels: true, part: 'tray', option: 'short' };
    await ref.pin!(JSON.stringify(makePin(packet, view, 'Why?')), ctx);
    await ref.addMarkup!({
      id: 'm_send1', kind: 'pin', space: '3d', scene: 'caddy:short', part: 'tray',
      p3d: [152, -48, 92], local3d: [72, -48, 92], b3d: [0, 0, 0],
      phase: 1, cam: [-0.62, 0.42, 1], option: 'short', sample: 41, pinIndex: 0,
      note: 'Check stop rib thickness',
    }, ctx);
    return thing;
  }, context, { principal });
  const ask = (index: number) => server.host.root(async ctx => {
    const ref = await ctx.get(Review.contract, { workspace, thing: review });
    await until(ref.state, () => ref.ask !== undefined, within('ask', ctx));
    return ref.ask!(index, ctx);
  }, context, { principal });
  const sendMarkups = () => server.host.root(async ctx => {
    const ref = await ctx.get(Review.contract, { workspace, thing: review });
    await until(ref.state, () => ref.sendMarkups !== undefined, within('sendMarkups', ctx));
    return ref.sendMarkups!({ scene: 'all' }, ctx);
  }, context, { principal });
  await assert.rejects(ask(1));
  if (!scriptedTest) {
    await assert.rejects(ask(0));
    await assert.rejects(sendMarkups());
    return;
  }
  const answers = () => server.host.root(async ctx =>
    (await ctx.get(SessionControl, { session })).answer({ conversation: ROOT_MAIN, entries: 20 }, ctx), context);
  for (const restart of [false, true]) {
    if (restart) server = await server.restart(context);
    await ask(0);
    for (let i = 0; i < 150 && (await answers()).state === 'working'; i++) await sleep(40);
    const rows = (await answers()).answers;
    assert.deepEqual(rows.map(a => a.text), ['Scripted reply']);
    assert.equal(rows[0]?.author?.kind, 'person');
  }
  await sendMarkups();
  for (let i = 0; i < 150 && (await answers()).state === 'working'; i++) await sleep(40);
  assert.equal((await answers()).answers.length, 2);
});

test('a review inherited from above sends only from its participating session', async t => {
  const server = await testServer({ plugins: [root, TEST_MODEL_PROVIDER] }, context);
  t.after(() => server.close(context));
  const principal = await owner(server, context);
  const pi = await server.host.root(async ctx => (await ctx.get(Things, {})).pi({}, ctx), context);
  const provider = await testModelProvider(server, { workspace: pi, by: principal, script: ['Markup received', 'Pin received', 'Drawing received'] }, context);
  const { workspace } = await server.host.root(async ctx => makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, {
    workspace: pi, name: 'Child', by: { kind: 'person', person: principal.person },
    input: { model: { provider, model: ids.model('faux-1'), thinking: 'off' } },
  }, ctx), context);
  const thing = await server.host.root(async ctx => {
    const parent = await ctx.get(Workspace, { workspace: pi });
    await until(parent.state, () => parent.makeThing !== undefined, within('make parent review', ctx));
    const { thing } = await parent.makeThing!({ kind: Review.name, name: 'Shared', input: {} }, ctx);
    const ref = await ctx.get(Review.contract, { workspace: pi, thing });
    const view = { sample: 41, reach_mm: 110, shelf_mm: null, labels: true, part: 'tray', option: 'short' };
    await ref.pin!(JSON.stringify(makePin(packet, view, 'Why?')), ctx);
    await ref.addMarkup!({ id: 'm_box', kind: 'box', space: '3d', scene: 'arm', part: 'roller',
      p3d: [3, 4, 5], local3d: [3, 4, 5], b3d: [4, 5, 6], phase: 0, cam: [-1, .4, 2],
      option: 'custom', sample: 0, pinIndex: null, note: 'How does this move?' }, ctx);
    const {id,hash} = JSON.parse(await ref.saveDrawing!(sketch,ctx));
    await assert.rejects(ref.discussDrawing!({id,hash},ctx));
    // The review’s own non-session home must never select a conversation.
    await assert.rejects(ref.sendMarkups!({ scene: 'arm' }, ctx));
    await assert.rejects(ref.ask!(0, ctx));
    return thing;
  }, context, { principal });
  const submit = (pin: boolean|'drawing') => server.host.root(async ctx => {
    const ref = await ctx.get(Review.contract, { workspace, thing });
    await until(ref.state, () => ref.sendMarkups !== undefined, within('contribute in session', ctx));
    if(pin==='drawing') {
      const {id,hash} = JSON.parse(await ref.saveDrawing!(sketch,ctx));
      return ref.discussDrawing!({id,hash},ctx);
    }
    return pin ? ref.ask!(0, ctx) : ref.sendMarkups!({ scene: 'arm' }, ctx);
  }, context, { principal });
  const answers = () => server.host.root(async ctx => (await ctx.get(SessionControl, { session: sessionOf(workspace) }))
    .answer({ conversation: ROOT_MAIN, entries: 20 }, ctx), context);
  if (!scriptedTest) {
    await assert.rejects(submit(false)); // A test provider is still refused by ordinary builds.
    await assert.rejects(submit(true));
    await assert.rejects(submit('drawing'));
    return;
  }
  for (const pin of [false, false, true, 'drawing', 'drawing'] as const) {
    await submit(pin);
    for (let i = 0; i < 150 && (await answers()).state === 'working'; i++) await sleep(40);
  }
  const rows = (await answers()).answers;
  assert.deepEqual(rows.map(a => a.text), ['Markup received', 'Pin received', 'Drawing received']);
  assert.ok(rows.every(a => a.author?.kind === 'person'));
});
