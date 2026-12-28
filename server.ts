// Server facet: stores validated review records and handles explicit chat sends.
// Pinned rows are validated against the packet by review.js, stored canonically, and never evicted.
import { defineFacet, constant, arr, str, obj, invalid, forbidden, callerKeyOf, until, type Ctx, type PiRoamPrincipal } from '@earendil-works/pi-roam/v1';
import { Gives, ServerRuntime, WorkspaceKindOf, thingServer } from '@earendil-works/pi-roam/v1/server';
import { Review, studio } from './contract.ts';
import { workerQueue } from './job-server.ts';
import { journalIntact } from './journal.js';
import { appendDrawing, drawingIndex, prepareDrawing, readDrawing } from './drawing-store.ts';
import { ask, sendDrawing, sendVisualReview, sendMarkupReview, sendHandoffQuestion } from './ask.ts';
import { inspectHandoff, handoffQuestion } from './handoff-server.ts';
import { packet } from './packet.js';
import { inspectPin } from './review.js';
import { noteRow, notesIntact, comparisonBrief } from './notebook.js';
import { MAX_MARKUPS, inspectMarkup, markupRow, markupsIntact } from './markup.js';
import { MAX_BENCH, benchIntact, benchRow, inspectBench } from './bench.js';
import { activeSnapshots, appendIteration, evolution } from './evolution.js';
import { createHash } from 'node:crypto';
import { Things } from '@earendil-works/pi-roam/v1/server';
import { SessionWorkspace } from '@earendil-works/pi-roam/v1/sessions';
import { pilot } from './pilot.js';
import { scriptedTest } from './mode.js';
import { forward } from './owner-link.js';

// One thing value per Review: the canonical JSON strings of every pinned question, oldest first.
const Pins = studio.thingValue(Review, 'pins', { version: 1, schema: arr(str()), empty: [] as string[] });

// Append-only commentary, not an authoritative design change or a worker instruction.
const Notes = studio.thingValue(Review, 'notes', { version: 1, schema: arr(str()), empty: [] as string[] });

// Drawing callouts and area markups, validated canonically against the packet bounds.
const Drawings = studio.thingValue(Review, 'drawings', { version: 1, schema: arr(str()), empty: [] as string[] });
const Markups = studio.thingValue(Review, 'markups', { version: 1, schema: arr(str()), empty: [] as string[] });

// Advisory bench drafts (predicted vs measured, verbatim words, selected media hashes).
const Bench = studio.thingValue(Review, 'bench', { version: 1, schema: arr(str()), empty: [] as string[] });

// Custom 3D workshop-scene/1 assemblies published from chat or imported by the user.
const Scenes = studio.thingValue(Review, 'scenes', { version: 1, schema: arr(str()), empty: [] as string[] });

// Immutable v1 seeds plus an append-only journal. No writes to the old scene store.
const Iterations = studio.thingValue(Review, 'iterations', {version:1, schema:arr(str()), empty:[] as string[]});

// One transaction boundary for preference revisions, claims, and the queued → running decision.
const Jobs = studio.thingValue(Review, 'jobs', {
  version: 2, schema: obj({ rows: arr(str()), preferences: str() }),
  empty: { rows: [] as string[], preferences: '' },
  migrate: (old, from) => {
    if (from !== 1 || !Array.isArray(old) || !old.every(row=>typeof row === 'string')) throw Error('Unknown job journal.');
    return { rows: old, preferences: '' };
  }
});
const LIMIT = 32;

export default defineFacet(host => {
  const queue = workerQueue();
  thingServer(host, Review, {
    accepts: {1: {}, 2: {}},
    values: [Pins, Jobs, Notes, Drawings, Markups, Bench, Scenes, Iterations],
    implement: ({ thing, workspace, caller, self }) => {
      const pins = Pins.at(self, thing);
      const notes = Notes.at(self, thing);
      const drawings = Drawings.at(self, thing);
      const markups = Markups.at(self, thing);
      const bench = Bench.at(self, thing);
      const seeds = Scenes.at(self, thing);
      const log = Iterations.at(self, thing);
      const timeline = self.derive([seeds.value, log.value], ([base, events]) => {
        const rows = [...base,...events];
        try { evolution(rows); return rows; } catch { return ['{"status":"INVALID"}']; }
      });
      const append = async (request: object, ctx: Ctx<PiRoamPrincipal>) => {
        const by = ctx.principal?.kind === 'person' ? 'person' : 'chat';
        const base = await until(seeds.value, () => true, ctx);
        let result = '';
        const now = Date.now();
        await log.update(rows => {
          try {
            const next = appendIteration([...base,...rows],request,by,now);
            result = next.result;
            return next.raw ? [...rows,next.raw] : rows;
          } catch (error) { throw invalid('args', (error as Error).message); }
        },ctx);
        return result;
      };
      const given = self.get(Gives, { workspace, callerKey: callerKeyOf(caller) }).answers;
      const place = self.get(WorkspaceKindOf, { workspace }).kind;
      const runtime = self.registry(ServerRuntime);
      const isOwner = async (ctx: Ctx<PiRoamPrincipal>) => {
        const person = ctx.principal;
        if (person?.kind !== 'person') return false;
        const owner = await runtime.value.host.root(async c => (await c.get(Things, {})).owner({}, c), ctx);
        return owner === person.person;
      };
      const jobs = Jobs.at(self, thing);
      // Never erase a corrupt claim, expose its arbitrary contents or present an empty queue.
      const visible = self.derive([jobs.value,pins.value], ([doc,questions])=>journalIntact(doc,questions)
        ? doc : {rows:['{"status":"INVALID"}'],preferences:''});
      const target = () => ({ workspace, thing, pins, jobs, given, place, host: runtime.value.host });
      return {
        questions: () => pins.value,
        notes: () => self.derive([notes.value,pins.value], ([rows,questions])=>
          notesIntact(packet,questions,rows) ? rows : ['{"status":"INVALID"}']),
        drawings: () => self.derive([drawings.value], ([rows]) => drawingIndex(rows)),
        openDrawing: async ({ id }, ctx) => {
          const rows = await until(drawings.value, () => true, ctx);
          try { return JSON.stringify(readDrawing(rows, id)); }
          catch { throw invalid('args', 'Select an available drawing in this Review.'); }
        },
        saveDrawing: async (raw, ctx) => {
          if (ctx.principal?.kind !== 'person') throw forbidden('Only people can save drawings.');
          const history = await until(timeline, () => true, ctx);
          let sheet: ReturnType<typeof prepareDrawing>;
          try { sheet = prepareDrawing(raw, history); }
          catch (error) { throw invalid('args', (error as Error).message); }
          let saved = '';
          const at = Date.now();
          await drawings.update(rows => {
            try {
              const result = appendDrawing(rows, sheet, at);
              saved = JSON.stringify(result.meta);
              return result.rows;
            } catch (error) { throw invalid('args', (error as Error).message); }
          }, ctx);
          return saved;
        },
        discussDrawing: async ({id, hash}, ctx) => {
          if (ctx.principal?.kind !== 'person') throw forbidden('Only people can share drawings.');
          const rows = await until(drawings.value, () => true, ctx);
          const { meta } = readDrawing(rows, id);
          if (meta.hash !== hash) throw invalid('args', 'Reopen the exact drawing before sharing.');
          await sendDrawing({workspace, given, place, host:runtime.value.host}, thing, meta, ctx);
          return id;
        },
        markups: () => self.derive([markups.value], ([rows]) =>
          markupsIntact(packet, rows) ? rows : ['{"status":"INVALID"}']),
        addMarkup: async (input, ctx) => {
          let canonical: string;
          try { canonical = markupRow(packet, input); }
          catch (error) { throw invalid('args', (error as Error).message); }
          return markups.update(rows => {
            if (!markupsIntact(packet, rows)) throw invalid('args', 'Reopen the review and check its markups.');
            if (rows.some(raw => inspectMarkup(packet, raw).markup.id === input.id)) return rows;
            if (rows.length >= MAX_MARKUPS) throw invalid('args', `This review already has ${MAX_MARKUPS} callouts.`);
            return [...rows, canonical];
          }, ctx);
        },
        removeMarkup: async (id, ctx) => {
          return markups.update(rows => {
            if (!markupsIntact(packet, rows)) throw invalid('args', 'Reopen the review and check its markups.');
            return rows.filter(raw => inspectMarkup(packet, raw).markup.id !== id);
          }, ctx);
        },
        sendMarkups: async ({ scene, note }, ctx) => {
          const allRows = await until(markups.value, () => true, ctx);
          if (!markupsIntact(packet, allRows)) throw invalid('args', 'Reopen the review and check its markups.');
          const parsed = allRows.map((raw, i) => ({ number: i + 1, ...inspectMarkup(packet, raw) }));
          const matching = scene === 'all'
            ? parsed
            : parsed.filter(item => item.markup.schema === 2
              ? item.markup.scene === scene
              : `caddy:${item.markup.option}` === scene);
          if (!matching.length) throw invalid('args', 'Add at least one markup before sending to chat.');
          const history = evolution(await until(timeline, () => true, ctx));
          const view = history.byKey.get(scene);
          const title = view ? `${view.scene.title} (${view.version || view.scene.revision} · ${view.key})` : scene;
          return sendMarkupReview(
            { workspace, given, place, host: runtime.value.host },
            thing,
            {
              scene,
              title,
              markups: matching.map(it => ({ number: it.number, ...it.markup })),
              note: note?.trim() || undefined,
            },
            ctx,
          );
        },
        bench: () => self.derive([bench.value], ([rows]) =>
          benchIntact(rows) ? rows : ['{"status":"INVALID"}']),
        addBench: async (input, ctx) => {
          let canonical: string;
          try { canonical = benchRow(input); }
          catch (error) { throw invalid('args', (error as Error).message); }
          return bench.update(rows => {
            if (!benchIntact(rows)) throw invalid('args', 'Reopen the review and check its bench drafts.');
            if (rows.some(raw => inspectBench(raw).entry.id === input.id)) return rows;
            if (rows.length >= MAX_BENCH) throw invalid('args', `This review already has ${MAX_BENCH} bench drafts.`);
            return [...rows, canonical];
          }, ctx);
        },
        removeBench: async (id, ctx) => {
          return bench.update(rows => {
            if (!benchIntact(rows)) throw invalid('args', 'Reopen the review and check its bench drafts.');
            return rows.filter(raw => inspectBench(raw).entry.id !== id);
          }, ctx);
        },
        timeline: () => timeline,
        scenes: () => self.derive([timeline], ([rows]) => {
          try { return activeSnapshots(evolution(rows)).map(s => JSON.stringify(s.scene)); }
          catch { return ['{"status":"INVALID"}']; }
        }),
        publishScene: async (raw,ctx) => {
          let scene;
          try { scene = JSON.parse(raw); } catch { throw invalid('args','Invalid scene JSON.'); }
          await append({action:'publish',scene},ctx);
          return scene.id.trim();
        },
        logIteration: async (raw, ctx) => {
          let req;
          try { req = JSON.parse(raw); } catch { throw invalid('args','Invalid iteration JSON.'); }
          if(req?.action==='visual'){
            if(ctx.principal?.kind!=='person')throw forbidden('Only a person can submit a visual review.');
            if(req.study || req.point!=null)throw invalid('args','Only scene views are available in this edition.');
            return append(req,ctx);
          }
          if (!['feedback','group','archive','restore'].includes(req?.action)) throw invalid('args','Unknown iteration action.');
          return append(req,ctx);
        },
        removeScene: async () => { throw invalid('args','Use Archive on the exact snapshot instead.'); },
        discussVisual:async({id},ctx)=>{
          const b=evolution(await until(timeline,()=>true,ctx));
          const row=b.visuals.find((r:{id:string})=>r.id===id),v=b.byKey.get(row?.snapshot);
          if(!row||!v||b.latest.get(v.scene.id)?.archived)throw invalid('args','Choose a saved visual review.');
          await sendVisualReview({workspace,given,place,host:runtime.value.host},thing,{title:v.scene.title,revision:v.scene.revision,visual:row},ctx);
          return row.id;
        },
        handoffReview: async ({ op, key }, ctx) => {
          if (!(await isOwner(ctx))) throw forbidden('Handoffs are private to the Pi owner.');
          const packet = await inspectHandoff(op,key);
          if (!(await isOwner(ctx))) throw forbidden('Handoff access changed.');
          return packet;
        },
        askHandoff: async ({ key, point }, ctx) => {
          if (!(await isOwner(ctx))) throw forbidden('Handoffs are private to the Pi owner.');
          const snapshot = await inspectHandoff('check', key);
          let payload;
          try { payload = handoffQuestion(snapshot,point); }
          catch { throw invalid('args','Plate or question changed. Reopen the exact handoff and mark the spot again.'); }
          if (!(await isOwner(ctx))) throw forbidden('Handoff access changed.');
          await sendHandoffQuestion({workspace, given, place, host:runtime.value.host}, thing, payload, ctx);
          return 'sent';
        },
        addNote: async (input,ctx) => {
          const questions = await until(pins.value,()=>true,ctx);
          let canonical: string;
          try { canonical = noteRow(packet,questions,input); }
          catch { throw invalid('args','Check both original pins and enter a valid note.'); }
          return notes.update(rows=>{
            if (!notesIntact(packet,questions,rows)) throw invalid('args','Reopen the review and check its notes.');
            if (rows.includes(canonical)) return rows;
            if (rows.length >= LIMIT) throw invalid('args','This review already has 32 notes.');
            return [...rows,canonical];
          },ctx);
        },
        jobs: () => self.derive([visible], ([doc])=>doc.rows),
        preferences: () => self.derive([visible], ([doc])=>doc.preferences),
        configure: (patch, ctx) => queue.configure(target(), patch, ctx),
        acknowledge: (req, ctx) => queue.acknowledge(target(), req, ctx),
        boot: () => constant(queue.boot),
        startCheck: (req, ctx) => queue.operate(target(), req, false, ctx),
        cancelCheck: (req, ctx) => queue.operate(target(), req, true, ctx),
        // Only the designated owner can hand off an existing pair. The browser supplies
        // neither a file, a command, a destination nor the contents to publish.
        exchange: async ({ left, right, digest, op }, ctx) => {
          const denied = () => invalid('args','Check the owner, original pair and workspace connection.');
          const person = ctx.principal;
          if (scriptedTest || !pilot.enabled || person?.kind !== 'person' ||
              thing !== pilot.thing || workspace !== pilot.workspace ||
              !['share', 'status', 'scout', 'research_audit'].includes(op)) throw denied();
          const questions = await until(pins.value,()=>true,ctx);
          const rows = await until(notes.value,()=>true,ctx);
          const brief = comparisonBrief(packet,questions,rows,left,right);
          if (createHash('sha256').update(brief).digest('hex') !== digest) throw denied();
          const owner = await runtime.value.host.root(async c => (await c.get(Things,{})).owner({},c),ctx);
          const access = (await until(given,()=>true,ctx))[thing];
          if (owner !== person.person || access?.kind !== Review.name || access.depth !== 0 ||
              !access.ticks.includes('operate') || await until(place,()=>true,ctx) !== SessionWorkspace.name) throw denied();
          try { return await forward({ workspace, thing, left, right, digest, op }); }
          catch { throw denied(); }
        },
        ask: async (index, ctx) => {
          const raw = (await until(pins.value, () => true, ctx))[index];
          if (!raw) throw invalid('args', 'Question unavailable.');
          const facts = inspectPin(packet, raw);
          return ask({ workspace, given, place, host: runtime.value.host },
            { version: 1, review: thing, index, binding: facts.pin.case_sha256 }, ctx, facts);
        },
        pin: (raw, ctx) => {
          if (typeof raw !== 'string') throw invalid('args', 'lakeshore.engineering: a pinned question must be plain text');
          let canonical: string;
          try {
            canonical = JSON.stringify(inspectPin(packet, raw).pin);
          } catch (error) {
            throw invalid('args', `lakeshore.engineering: ${(error as Error).message}`);
          }
          return pins.update(rows => {
            if (rows.includes(canonical)) return rows;
            if (rows.length >= LIMIT) throw invalid('args', `lakeshore.engineering: a caddy review holds at most ${LIMIT} questions`);
            return [...rows, canonical];
          }, ctx);
        }
      };
    }
  });
});
