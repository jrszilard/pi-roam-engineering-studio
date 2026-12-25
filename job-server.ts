// One bounded queue per isolated host. Durable per-Review claims are never resumed automatically.
import {
  type Ctx, type Host, type PiRoamPrincipal, type ThingValueAt, type Watchable, type WorkspaceId,
  forbidden, invalid, until, withAbortSignal,
} from '@earendil-works/pi-roam/v1';
import { Things } from '@earendil-works/pi-roam/v1/server';
import { SessionWorkspace } from '@earendil-works/pi-roam/v1/sessions';
import { Review } from './contract.ts';
import { inspectPin } from './review.js';
import { packet } from './packet.js';
import { checkPlan, checks, planDigest } from './jobs.js';
import { preference, revise } from './preferences.js';
import { enabled, dispatch } from './dispatch.js';
import { journalIntact } from './journal.js';

type Context = Ctx<PiRoamPrincipal>;
type Address = { index: number; kind: string; digest: string };
type Request = Address & { binding: string; confirmWrite: boolean; effort: string };
type Settings = { kind:string; revision:number; enabled:boolean; effort:string; seconds:number; turns:number };
type Target = {
  host: Pick<Host<PiRoamPrincipal>, 'root'>;
  workspace: WorkspaceId;
  thing: string;
  jobs: ThingValueAt<{rows:string[];preferences:string}>;
  pins: ThingValueAt<string[]>;
  given: Watchable<Readonly<Record<string,{kind:string;depth:number;ticks:readonly string[]}>>>;
  place: Watchable<string | null>;
};

function allowed({thing}: Target, rows: Target['given']['value']) {
  const row = rows[thing];
  return row?.kind === Review.name && row.depth === 0 && row.ticks.includes('operate');
}

async function authorize(target: Target, ctx: Context) {
  const person = ctx.principal;
  const denied = () => forbidden('Only the owner in the original worker test session can manage checks.');
  if (!enabled || person?.kind !== 'person') throw denied();
  const owner = await target.host.root(async root => (await root.get(Things,{})).owner({},root),ctx);
  if (owner !== person.person || await until(target.place,()=>true,ctx) !== SessionWorkspace.name ||
      !allowed(target,await until(target.given,()=>true,ctx))) throw denied();
}

function requireIntact(doc:{rows:string[];preferences:string}, pins:readonly string[]) {
  if (!journalIntact(doc,pins)) throw invalid('args','Job history cannot be verified. Preserve the original review.');
}

function slot(raw:string, req: Address) {
  const row = JSON.parse(raw);
  return row.index === req.index && row.kind === req.kind;
}

export function workerQueue() {
  const boot = enabled ? crypto.randomUUID() : '';
  const active = new Map<string, { digest:string; controller:AbortController }>();
  let tail = Promise.resolve();

  async function configure(target: Target, patch: Settings, ctx: Context) {
    await authorize(target,ctx);
    const pins = await until(target.pins.value,()=>true,ctx);
    return target.jobs.update(doc=>{
      requireIntact(doc,pins);
      try { doc.preferences = revise(doc.preferences,{...patch}); }
      catch (error) { throw invalid('args',(error as Error).message); }
      return doc;
    },ctx);
  }

  async function acknowledge(target: Target, req: Address & {boot:string}, ctx: Context) {
    await authorize(target,ctx);
    const pins = await until(target.pins.value,()=>true,ctx);
    const at = Date.now();
    return target.jobs.update(doc=>{
      requireIntact(doc,pins);
      const pos = doc.rows.findIndex(raw=>slot(raw,req));
      const row = pos < 0 ? null : JSON.parse(doc.rows[pos]!);
      if (!row || row.boot === boot || row.boot !== req.boot || row.digest !== req.digest ||
          !['QUEUED','RUNNING'].includes(row.status) || row.receipt) {
        throw invalid('args','Only a pending check from an earlier host can be acknowledged.');
      }
      // Preserve the original claim and last known state, never infer cancellation or success.
      doc.rows[pos] = JSON.stringify({...row,status:'INTERRUPTED',lastKnown:row.status,acknowledgedAt:at});
      return doc;
    },ctx);
  }

  async function operate(target: Target, req: Request, stop: boolean, ctx: Context) {
    await authorize(target,ctx);
    const {workspace,thing,jobs,pins,given,place} = target;
    const {index,kind,binding,confirmWrite,effort,digest} = req;
    const key = JSON.stringify([workspace,thing,index,kind]);
    const saved = await until(pins.value,()=>true,ctx);
    const facts = inspectPin(packet,saved[index]);
    if (!Object.hasOwn(checks,kind) || binding !== facts.pin.case_sha256 ||
        confirmWrite !== Boolean(checks[kind as keyof typeof checks].file)) throw invalid('args','Review the original check.');
    // Cancellation addresses the original job, even if its defaults have since changed.
    if (stop) {
      const current = active.get(key);
      if (current && current.digest !== digest) throw invalid('args','This job has a different plan.');
      current?.controller.abort();
      return null;
    }
    const profile = preference((await until(jobs.value,()=>true,ctx)).preferences,kind);
    if (!profile.enabled || !['low','medium','high'].includes(effort) ||
        digest !== await planDigest(checkPlan(kind,facts,effort,profile))) {
      throw invalid('args','Settings changed or paused. Review the current plan.');
    }
    const previous = active.get(key);
    if (previous) {
      if (previous.digest !== digest) throw invalid('args','This job has a different plan.');
      return null;
    }
    if (active.size >= 4) throw invalid('args','Queue full. No check was started.');
    const controller = new AbortController();
    active.set(key,{digest,controller});
    const done = new AbortController();
    const watching = withAbortSignal(done.signal,ctx);
    const lost = () => { if (!done.signal.aborted) controller.abort(); };
    void until(given,rows=>!allowed(target,rows),watching).then(lost,lost);
    void until(place,name=>name!==SessionWorkspace.name,watching).then(lost,lost);
    const queued = {index,kind,binding,digest,effort,boot,profile,status:'QUEUED',queuedAt:Date.now()};
    const same = (raw:string) => slot(raw,req);
    const unchanged = (raw:string) => preference(raw,kind).revision === profile.revision;
    const record = (status:string,receipt?:unknown,blockedBy?:string) => {
      const at = Date.now();
      return jobs.update(doc=>{
        const pos = doc.rows.findIndex(same);
        if (pos < 0) throw invalid('args','Missing job claim.');
        const row = JSON.parse(doc.rows[pos]!);
        if (row.boot !== boot || row.digest !== digest || !['RUNNING','QUEUED'].includes(row.status)) {
          throw invalid('args','This check has already ended.');
        }
        // Cancellation or a lost watch can arrive while this update waits for the journal.
        if (status !== 'CANCELLED' && status !== 'FAILED') controller.signal.throwIfAborted();
        // This transition shares a transaction with configuration edits. Changes after RUNNING
        // do not rewrite the accepted plan. Explicit cancellation still kills the child.
        const next = status === 'RUNNING' && !unchanged(doc.preferences) ? 'STALE' : status;
        const event = next === 'RUNNING' ? {startedAt:at,access:confirmWrite?'exclusive':'shared'} : {finishedAt:at,blockedBy};
        doc.rows[pos] = JSON.stringify({...row,...event,status:next,receipt});
        return doc;
      },ctx);
    };
    const ahead = tail;
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    tail = ahead.then(()=>gate);
    try {
      await jobs.update(doc=>{
        requireIntact(doc,saved);
        if (!unchanged(doc.preferences)) throw invalid('args','Settings changed. Preview again.');
        if (doc.rows.some(same)) throw invalid('args','Already recorded. Inspect the saved result instead.');
        if (doc.rows.map(raw=>JSON.parse(raw)).some(row=>row.boot!==boot && ['QUEUED','RUNNING'].includes(row.status)))
          throw invalid('args','Acknowledge all interrupted checks in Activity before starting another check.');
        doc.rows.push(JSON.stringify(queued));
        return doc;
      },ctx);
      try {
        await Promise.race([ahead,new Promise<void>(resolve=>{
          if (controller.signal.aborted) resolve();
          else controller.signal.addEventListener('abort',()=>resolve(),{once:true});
        })]);
        controller.signal.throwIfAborted();
        await authorize(target,ctx);
        const result = await dispatch(kind,facts,effort,profile,controller.signal,async ()=>{
          // No grant before both resources are held AND the exact claim is durably running.
          controller.signal.throwIfAborted();
          await record('RUNNING');
          const live = await until(jobs.value,doc=>doc.rows.some(raw=>same(raw) && JSON.parse(raw).status!=='QUEUED'),ctx);
          const claimed = JSON.parse(live.rows.find(same)!);
          if (claimed.status!=='RUNNING' || claimed.boot!==boot || claimed.digest!==digest) return false;
          await authorize(target,ctx);
          return true;
        });
        if (result.state==='stale') return null;
        controller.signal.throwIfAborted();
        if (result.state==='busy') await record('BUSY',undefined,result.resource);
        else if (result.state==='done') {
          await authorize(target,ctx);
          controller.signal.throwIfAborted();
          await record('DONE',result.receipt);
        } else throw Error('No worker outcome');
      } catch {
        await record(controller.signal.aborted ? 'CANCELLED' : 'FAILED');
      }
    } finally {
      active.delete(key);
      done.abort();
      release();
    }
    return null;
  }
  return { boot, operate, configure, acknowledge };
}
