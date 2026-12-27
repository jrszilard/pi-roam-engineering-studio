// Reopen the same disposable Pi Roam store across V1 → current → V1 (read only) → current.
import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BACKGROUND_CONTEXT as context, Workspace, until } from '@earendil-works/pi-roam/v1';
import { Things } from '@earendil-works/pi-roam/v1/server';
import { owner, testServer, within } from '@earendil-works/pi-roam/v1/testing';
import { Review, ReviewV1 } from '../contract.ts';
import { sceneRow } from '../scene.js';
import { evolution } from '../evolution.js';

// Same v1 contract and original two storage keys; the other methods aren't exercised here.
const original = `
import { defineFacet, arr, str, constant } from '@earendil-works/pi-roam/v1';
import { thingServer } from '@earendil-works/pi-roam/v1/server';
import { ReviewV1 as Review, studio } from './contract.ts';
import { sceneRow } from './scene.js';
const Scenes = studio.thingValue(Review,'scenes',{version:1,schema:arr(str()),empty:[]});
const Markups = studio.thingValue(Review,'markups',{version:1,schema:arr(str()),empty:[]});
export default defineFacet(host=>thingServer(host,Review,{values:[Scenes,Markups],implement:({self,thing})=>{
  const s=Scenes.at(self,thing), m=Markups.at(self,thing);
  const empty=()=>constant([]), unused=async()=>{throw Error('Not part of this fixture')};
  return {questions:empty,jobs:empty,preferences:()=>constant(''),boot:()=>constant('original'),
    notes:empty,bench:empty,addNote:unused,addBench:unused,removeBench:unused,pin:unused,
    ask:unused,exchange:unused,startCheck:unused,cancelCheck:unused,configure:unused,acknowledge:unused,
    markups:()=>m.value,addMarkup:(data,ctx)=>m.update(rows=>[...rows,JSON.stringify({schema:2,...data})],ctx),
    removeMarkup:unused,sendMarkups:unused,removeScene:unused,scenes:()=>s.value,
    publishScene:async (raw,ctx)=>{ const scene=JSON.parse(raw); await s.update(rows=>[...rows,sceneRow(scene)],ctx);return scene.id; },
    /* optional members */
  };
}}));`;

test('v1 store upgrade: 15 original views, markup, two added views and two prior revisions survive restart and rollback',async t=>{
  const source=fileURLToPath(new URL('../',import.meta.url));
  const dir=mkdtempSync(join(tmpdir(),'history-upgrade-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  for(const f of readdirSync(source,{withFileTypes:true})) {
    if(f.isFile() && /\.(js|ts|tsx|json|css)$/.test(f.name)) copyFileSync(join(source,f.name),join(dir,f.name));
  }
  const installOriginal = () => writeFileSync(join(dir,'server.ts'),original);
  const upgrade = () => copyFileSync(join(source,'server.ts'),join(dir,'server.ts'));
  installOriginal();
  let server=await testServer({plugins:[dir]},context);
  t.after(()=>server.close(context));
  const principal=await owner(server,context);
  const workspace=await server.host.root(async ctx=>(await ctx.get(Things,{})).pi({},ctx),context);
  const model=(i:number,revision='r1',previous?:string)=>({schema:'workshop-scene/1',id:`view-${i}`,title:`Motion ${i}`,revision,
    parts:[{id:'base',label:'Base',boxes:[[0,0,0,20,15,10]]}],evolution:{previous}});
  const base=Array.from({length:15},(_,i)=>sceneRow(model(i)));
  const thing=await server.host.root(async ctx=>{
    const place=await ctx.get(Workspace,{workspace});
    await until(place.state,()=>!!place.makeThing,within('create',ctx));
    const {thing}=await place.makeThing!({kind:ReviewV1.name,name:'Existing workshop',input:{}},ctx);
    const ref=await ctx.get(ReviewV1.contract,{workspace,thing});
    for(const raw of base) await ref.publishScene!(raw,ctx);
    await ref.addMarkup!({id:'m11',kind:'pin',space:'3d',scene:'view-9',part:'base',p3d:[5,4,0],local3d:[5,4,0],b3d:[0,0,0],
      phase:0,cam:[-1,.5,1],option:'custom',sample:0,pinIndex:null,note:'Check leading edge'},ctx);
    return thing;
  },context,{principal});
  for(const step of ['upgrade','restart','rollback','reopen']) {
    if(step==='rollback') installOriginal(); else upgrade();
    server=await server.restart(context);
    await server.host.root(async ctx=>{
      if(step==='rollback') {
        const ref=await ctx.get(ReviewV1.contract,{workspace,thing});
        assert.deepEqual(await until(ref.scenes!,()=>true,ctx),base);
        return;
      }
      const ref=await ctx.get(Review.contract,{workspace,thing});
      const timeline=await until(ref.timeline!,()=>true,ctx);
      assert.deepEqual(timeline.slice(0,15),base);
      assert.equal(JSON.parse((await until(ref.markups!,()=>true,ctx))[0]!).scene,'view-9');
      // The owner can inspect the bundled example, without appending a Review event.
      const library=JSON.parse(await ref.handoffReview!({op:'list',key:''},ctx));
      assert.equal(library.rows.length,1);
      const plate=JSON.parse(await ref.handoffReview!({op:'open',key:library.rows[0].key},ctx));
      assert.equal(plate.example,true);
      assert.equal(plate.parts.length,2);
      assert.deepEqual(await until(ref.timeline!,()=>true,ctx),timeline);
      if(step==='upgrade') {
        for(const m of [model(15),model(16),model(9,'r2','view-9'),model(9,'r3','view-9:2')]) await ref.publishScene!(JSON.stringify(m),ctx);
        await ref.logIteration!(JSON.stringify({action:'feedback',kind:'test',snapshot:'view-9:2',words:'This rubs.'}),ctx);
      } else {
        const book=evolution(timeline);
        assert.equal(book.items.length,19);
        assert.equal(book.latest.size,17);
        assert.equal(book.notes[0].snapshot,'view-9:2');
        assert.equal(book.byKey.get('view-9:3').previous,'view-9:2');
        assert.equal((await until(ref.scenes!,()=>true,ctx)).length,17);
      }
    },context,{principal});
  }
});
