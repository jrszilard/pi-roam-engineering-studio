import assert from 'node:assert/strict';
import test from 'node:test';
import { root } from './source.ts';
import { BACKGROUND_CONTEXT as context, Workspace, until } from '@earendil-works/pi-roam/v1';
import { owner, testServer, within } from '@earendil-works/pi-roam/v1/testing';
import { makeWorkspace, Things } from '@earendil-works/pi-roam/v1/server';
import { SessionWorkspace } from '@earendil-works/pi-roam/v1/sessions';
import { Review } from '../contract.ts';
import { createHash } from 'node:crypto';
import { checks, checkPlan } from '../jobs.js';
import { preference } from '../preferences.js';
import { inspectPin, makePin } from '../review.js';
import { packet } from '../packet.js';
import { enabled } from '../dispatch.js';


test('disconnected build refuses fixture dispatch', async t => {
  assert.equal(enabled, false);
  let server = await testServer({plugins:[root]},context);
  t.after(()=>server.close(context));
  const principal = await owner(server,context);
  const {workspace} = await server.host.root(async ctx=>{
    const things = await ctx.get(Things,{});
    return makeWorkspace(things,SessionWorkspace,{workspace:await things.pi({},ctx),
      name:'Check',by:{kind:'person',person:principal.person},input:{}},ctx);
  },context);
  const pin = makePin(packet,{sample:41,labels:true,reach_mm:110,shelf_mm:null,part:'tray',option:'short'},'NEVER_FORWARD_QUESTION');
  const thing = await server.host.root(async ctx=>{
    const w = await ctx.get(Workspace,{workspace});
    await until(w.state,()=>!!w.makeThing,within('make',ctx));
    const {thing} = await w.makeThing!({kind:Review.name,name:'Review',input:{}},ctx);
    const ref = await ctx.get(Review.contract,{workspace,thing});
    await ref.pin!(JSON.stringify(pin),ctx);
    await ref.pin!(JSON.stringify({...pin,question:'Second'}),ctx);
    return thing;
  },context,{principal});
  const facts = inspectPin(packet,JSON.stringify(pin));
  const settings = () => server.host.root(async ctx=>{
    const ref = await ctx.get(Review.contract,{workspace,thing});
    return until(ref.preferences!,()=>true,ctx);
  },context,{principal});
  const defaults = preference('','scout');
  const configure = (patch:typeof defaults & {kind:string}) => server.host.root(async ctx=>{
    const ref = await ctx.get(Review.contract,{workspace,thing});
    return ref.configure!(patch,ctx);
  },context,{principal});
  const request = (kind:string,index=0,profile=defaults) => {
    const effort = kind === 'implement' ? 'high' : kind === 'research_audit' ? 'medium' : 'low';
    const plan = Object.hasOwn(checks,kind) ? checkPlan(kind,facts,effort,profile) : {};
    const digest = createHash('sha256').update(JSON.stringify(plan)).digest('hex');
    return {kind,index,binding:pin.case_sha256,effort,digest,confirmWrite:kind === 'drawings_docs' || kind === 'implement'};
  };
  const call = (args:ReturnType<typeof request>, cancel=false)=>server.host.root(async ctx=>{
    const ref = await ctx.get(Review.contract,{workspace,thing});
    await until(ref.state,()=>!!ref.startCheck,within('operate',ctx));
    return cancel ? ref.cancelCheck!(args,ctx) : ref.startCheck!(args,ctx);
  },context,{principal});
  const rows = (predicate:(rows:any[])=>boolean)=>server.host.root(async ctx=>{
    const ref = await ctx.get(Review.contract,{workspace,thing});
    const parse = (items:readonly string[]) => items.map(row=>JSON.parse(row));
    return parse(await until(ref.jobs!,items=>predicate(parse(items)),within('jobs',ctx)));
  },context,{principal});
  await assert.rejects(call(request('slice_plate')));
  await assert.rejects(call(request('scout',7)));
  await assert.rejects(call({...request('implement'),confirmWrite:false}));
  await assert.rejects(call({...request('scout'),binding:'0'.repeat(64)}));
  await assert.rejects(call({...request('implement'),effort:'low'}));
  await assert.rejects(call({...request('implement'),digest:'a'.repeat(64)}));
  await assert.rejects(call({...request('implement'),effort:'other'}));
  assert.equal(await settings(),'');
  const disabled = {...defaults,kind:'drawings_docs',enabled:false};
  await assert.rejects(configure({...disabled,turns:8}));
  await assert.rejects(configure({...disabled,kind:'constructor'}));
  await assert.rejects(configure(disabled));
  await assert.rejects(call(request('scout')));
  assert.deepEqual(await rows(()=>true),[]);
});
