// Design and private handoff selections have independent per-reader slots. No plate bytes are stored in the Review.
import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { defineFacet, lit, nul, obj, sessionOf, str, Translations, union, type SessionId, type Static } from '@earendil-works/pi-roam/v1';
import type { ModelChoice } from '@earendil-works/pi-roam/v1/harness';
import type { ProviderRows } from '@earendil-works/pi-roam/v1/providers';
import { ConversationChoice, ROOT_MAIN } from '@earendil-works/pi-roam/v1/sessions';
import {
  command, EditIcon, plugin, slotOf, thingPage, type ThingViewProps, type RouteShape, useAction, useHeld, useHost, useThing, useLinks, useMe,
} from '@earendil-works/pi-roam/v1/web';
import { ModelPicker, useSessionModels } from '@earendil-works/pi-roam/v1/web/providers';
import { type SessionAgent, useSessionAgent } from '@earendil-works/pi-roam/v1/web/sessions';
import { entryRenderer, SessionParts, sidePart, type EntryRendererProps } from '@earendil-works/pi-roam/v1/web/transcript';
import { type Asked, Question, Review, ReviewView, messages, studio } from './contract.ts';
import { workerPanel } from './job-panel.js';
import { LocalReviewNotice, OpenStudio, StudioCommands, StudioPane, StudioTab, StudioTabName } from './studio-pane.tsx';
import { mount } from './studio.js';
import { inspectPin } from './review.js';
import { packet } from './packet.js';
import { scriptedTest } from './mode.js';
import { pilot } from './pilot.js';
import './studio.css';
// Serve plate styles with the other web facet assets. The page rejects inline style elements.
import './handoff.css';
import './visual.css';
import './assembly.css';

const NO_READ = [] as const;
const CHOICE_READ = ['model'] as const;

// A scene ID can itself be called 'caddy', so keep it distinct from the reference studies.
const DesignChoice = union([nul(), lit('caddy'), lit('guide'), lit('compartments'), obj({ scene: str({ min: 1, max: 40 }) })]);
const LastDesign = plugin(studio.name).pageSlot<Static<typeof DesignChoice>>('last-design', {
  initial: null, stored: { version: 1, schema: DesignChoice },
});

const AssemblyFocus = union([nul(), str({max:512})]);
const LastAssembly = plugin(studio.name).pageSlot<Static<typeof AssemblyFocus>>('last-assembly-focus', {
  initial:null, stored:{version:1, schema:AssemblyFocus},
});
const HandoffChoice = union([nul(), str({min:64,max:64})]);
const LastHandoff = plugin(studio.name).pageSlot<Static<typeof HandoffChoice>>('last-handoff', {
  initial:null, stored:{version:1, schema:HandoffChoice},
});

// Only the immutable slot is addressable. A URL cannot set controls or submit a question.
const route: RouteShape<number | null> = {
  parse: segments => {
    if (!segments.length) return { value: null, inner: [] };
    const [id] = segments;
    if (segments.length !== 1 || !id || !/^q([1-9]|[12]\d|3[0-2])$/.test(id)) return undefined;
    return { value: Number(id.slice(1)) - 1, inner: [] };
  },
  format: index => index == null ? [] : [`q${index + 1}`],
};
const read = ['drawings', 'questions', 'jobs', 'boot', 'preferences', 'notes', 'markups', 'bench', 'timeline'] as const;

export default defineFacet((_host, self) => {
  thingPage(self, Review, {
    title: messages.message('title'), icon: EditIcon,
    views: [{ id: ReviewView, title: messages.message('title'), area: 'main', component: Studio,
      read, route, keepMounted: true }],
  });
  entryRenderer(self, Question, QuestionCard);
  command(self, OpenStudio);
  self.contribute(SessionParts, [sidePart({
    token: StudioTab, title: OpenStudio.title, icon: EditIcon, tabName: StudioTabName,
    // No workspace or Review ID in the route; resolve from the session even on a restored tab.
    route: { parse: () => ({ value: undefined, inner: [] }), format: () => [] },
    component: SessionStudio, commands: StudioCommands, keepMounted: true,
  })]);
  self.contribute(Translations, messages.translations);
});

function QuestionCard({ entry, session }: EntryRendererProps<Asked>) {
  const links = useLinks();
  const { review, index, version, binding } = entry.data;
  const hold = useThing(Review, session, review, ['questions'] as const);
  if (hold.kind === 'loading') return <span>Checking access…</span>;
  if (hold.kind !== 'ready' || version !== 1) return <span>Review unavailable.</span>;
  try {
    const { pin, verdict, force_n, travel_mm } = inspectPin(packet, hold.held.data.questions[index]);
    if (pin.case_sha256 !== binding) return <span>Review changed. Open the original case.</span>;
    return <div className="es-transcript">
      <small>Sliding caddy · {pin.revision} · Question {index + 1}</small>
      <strong>{pin.question}</strong>
      <span>{pin.part} · {force_n} N · {travel_mm} mm travel · {verdict}</span>
      <button type="button" onClick={() => links.open({ kind: 'thing', workspace: session, thing: review },
        { kind: 'view', view: ReviewView, piece: route.format(index) })}>Restore view →</button>
    </div>;
  } catch { return <span>Original case unavailable.</span>; }
}

function SessionModelBar({
  session, agent, models, value,
}: {
  session: SessionId;
  agent: SessionAgent;
  models: readonly ProviderRows[] | undefined;
  value: ModelChoice | null;
}) {
  const configure = agent.can.configure;
  const pick = useAction(agent);
  const onChange = useCallback((choice: ModelChoice) => {
    if (!configure) return;
    void pick.overlap(ctx => configure.setModel({ conversation: ROOT_MAIN, model: choice }, ctx));
  }, [configure, pick]);
  return (
    <div className="es-model-bar" data-studio-models="">
      <span className="es-model-bar-label">Chat model</span>
      <div className="es-model-bar-picker">
        <ModelPicker
          addProvidersAt={session}
          models={models}
          onChange={configure ? onChange : undefined}
          value={value}
          variant="ghost"
        />
      </div>
      {pick.error ? <span className="es-model-bar-err" role="status">{pick.error}</span> : null}
    </div>
  );
}

function describeModel(models: readonly ProviderRows[] | undefined, value: ModelChoice | null | undefined) {
  if (!value) return null;
  const group = models?.find(row => row.provider === value.provider);
  const info = group?.models.find(item => item.model === value.model);
  return {
    providerName: group?.name || group?.providerName || 'Model provider',
    modelName: info?.name || value.model,
    modelId: value.model,
    thinking: value.thinking ?? null,
  };
}

type StudioProps = ThingViewProps<typeof Review, typeof read, number | null>;
function SessionStudio({ session }: { session: SessionId }) {
  return <StudioPane session={session}>{thing =>
    <SessionReview key={thing} session={session} thing={thing} />
  }</StudioPane>;
}

function SessionReview({ session, thing }: { session: SessionId; thing: StudioProps['thing'] }) {
  // Use the current session's grant (not the project's), including for markups and questions sent to chat.
  const hold = useThing(Review, session, thing, read);
  if (hold.kind !== 'ready') return <div className="es-scope-notice" role="status">
    {hold.kind === 'loading' ? 'Opening Engineering Studio…' : 'Review unavailable. Check access and reopen Studio.'}
  </div>;
  return <Studio workspace={session} thing={thing} held={hold.held} />;
}

function Studio({ held, thing, workspace, route: position }: Omit<StudioProps, 'route'> & { route?: StudioProps['route'] }) {
  const root = useRef<HTMLDivElement>(null);
  const instance = useRef<ReturnType<typeof mount> | null>(null);
  const me = useMe();
  const lastAssembly = slotOf(useHost(), LastAssembly, thing);
  const lastHandoff = slotOf(useHost(), LastHandoff, thing);
  const lastDesign = slotOf(useHost(), LastDesign, thing);
  const local = !scriptedTest && pilot.enabled && Boolean(pilot.model) && me?.kind === 'person' && me.owner && workspace === pilot.workspace && thing === pilot.thing;
  const multiModel = !scriptedTest && !local;
  const session = sessionOf(workspace);
  const offered = useSessionModels(session, 'own');
  const models = offered.kind === 'ready' ? offered.rows : undefined;
  const choiceHold = useHeld(ConversationChoice, { session, conversation: ROOT_MAIN }, CHOICE_READ);
  const agentHold = useSessionAgent(session, NO_READ);
  const activeChoice = choiceHold.kind === 'ready' ? choiceHold.held.data.model : null;
  const modelStatus = useMemo(() => ({
    real: multiModel,
    ready: offered.kind !== 'loading' && choiceHold.kind !== 'loading',
    selected: describeModel(models, activeChoice),
  }), [multiModel, offered.kind, choiceHold.kind, models, activeChoice]);
  const plates = useAction(held);
  const worker = useAction(held);
  const action = useAction(held);
  useLayoutEffect(() => {
    instance.current = mount(root.current!, { reviewId: thing, station: local ? pilot : undefined, lastDesign, lastAssembly });
    return () => {
      instance.current?.destroy();
      instance.current = null;
    };
  }, [thing, workspace, local, lastDesign, lastAssembly]);
  useLayoutEffect(() => {
    instance.current?.syncModel(modelStatus);
    const write = held.can.contribute;
    const access = held.can.read;
    instance.current?.syncDrawings(held.data.drawings, access ? async (id: string) => {
      const result = await action.overlap(ctx => access.openDrawing({id}, ctx));
      if (result.kind !== 'done') throw Error('Unable to open this drawing.');
      return JSON.parse(result.value);
    } : null, write ? async (raw: string) => {
      const result = await action.run(ctx => write.saveDrawing(raw,ctx));
      if (result.kind !== 'done') throw Error(result.kind === 'failed' ? result.error : 'A save is in progress.');
      return JSON.parse(result.value);
    } : null, write && agentHold.kind === 'ready' ? async (id: string, hash: string) => {
      const result = await action.run(ctx => write.discussDrawing({id,hash},ctx));
      if (result.kind !== 'done') throw Error(result.kind === 'failed' ? result.error : 'A send is in progress.');
    } : null);
    instance.current?.sync(held.data.questions, write ? async (raw: string) => {
      const result = await action.run(ctx => write.pin(raw, ctx));
      if (result.kind !== 'done') throw Error(result.kind === 'failed' ? result.error : 'A question is already being saved.');
    } : null, write ? async (index: number) => {
      const result = await action.run(ctx => write.ask(index, ctx));
      if (result.kind !== 'done') throw Error(result.kind === 'failed' ? result.error : 'A request is already in progress.');
    } : null);
    type Note = { left:number; right:number; leftCase:string; rightCase:string; choice:string; note:string };
    instance.current?.syncNotes(held.data.notes, write ? async (input:Note) => {
      const result = await action.run(ctx=>write.addNote(input,ctx));
      if (result.kind !== 'done') throw Error(result.kind === 'failed' ? result.error : 'A save is already in progress.');
    } : null);
    type MarkupInput = {
      id:string; kind:string; x?:number; y?:number; w?:number; h?:number;
      space?:string; scene?:string; p3d?:number[]; local3d?:number[]; b3d?:number[]; phase?:number; cam?:number[];
      option:string; part:string; sample:number; pinIndex:number|null; note:string;
    };
    instance.current?.syncMarkups(held.data.markups, write ? async (input: MarkupInput) => {
      const result = await action.run(ctx => write.addMarkup(input, ctx));
      if (result.kind !== 'done') throw Error(result.kind === 'failed' ? result.error : 'A save is already in progress.');
    } : null, write ? async (id: string) => {
      const result = await action.run(ctx => write.removeMarkup(id, ctx));
      if (result.kind !== 'done') throw Error(result.kind === 'failed' ? result.error : 'A save is already in progress.');
    } : null, write ? async (req: { scene: string; note?: string }) => {
      const result = await action.run(ctx => write.sendMarkups(req, ctx));
      if (result.kind !== 'done') throw Error(result.kind === 'failed' ? result.error : 'A send is already in progress.');
    } : null);
    // Stored slots have their initial value until Roam knows the reader. Don't open a default over it.
    if (me) instance.current?.syncScenes(held.data.timeline, write ? async (raw: string) => {
      const result = await action.run(ctx => write.publishScene(raw, ctx));
      if (result.kind !== 'done') throw Error(result.kind === 'failed' ? result.error : 'A save is already in progress.');
      return result.value;
    } : null, write ? async (request: object) => {
      const result = await action.run(ctx => write.logIteration(JSON.stringify(request), ctx));
      if (result.kind !== 'done') throw Error(result.kind === 'failed' ? result.error : 'A save is already in progress.');
      return result.value;
    } : null);
    instance.current?.syncVisual(write ? async (id:string)=>{
      const result=await action.run(ctx=>write.discussVisual({id},ctx));
      if(result.kind!=='done')throw Error(result.kind==='failed'?result.error:'Chat share interrupted.');
    }:null);
    const reader = held.can.read;
    const plateOwner = me?.kind === 'person' && me.owner;
    instance.current?.syncHandoffs(plateOwner && reader ? async (op:'list'|'open'|'check',key:string) => {
      const result = await plates.overlap(ctx=>reader.handoffReview({op,key},ctx));
      if (result.kind !== 'done') throw Error(result.kind === 'failed' ? result.error : 'Plate request interrupted.');
      return JSON.parse(result.value);
    } : null, plateOwner && write ? async (key:string,point:object) => {
      const result = await action.run(ctx=>write.askHandoff({key,point:JSON.stringify(point)},ctx));
      if (result.kind !== 'done') throw Error('Could not submit the question.');
    } : null, lastHandoff);
    type BenchInput = {
      id:string; product:string; revision:string; card_sha256:string|null; feature:string;
      unit:string; predicted:number|null; measured:number|null; condition:string;
      media:{name:string;sha256:string|null}[]; words:string; recorded_at:string;
    };
    instance.current?.syncBench(held.data.bench, write ? async (input: BenchInput) => {
      const result = await action.run(ctx => write.addBench(input, ctx));
      if (result.kind !== 'done') throw Error(result.kind === 'failed' ? result.error : 'A save is already in progress.');
    } : null, write ? async (id: string) => {
      const result = await action.run(ctx => write.removeBench(id, ctx));
      if (result.kind !== 'done') throw Error(result.kind === 'failed' ? result.error : 'A save is already in progress.');
    } : null);
    const operate = me?.kind === 'person' && me.owner ? held.can.operate : undefined;
    instance.current?.syncExchange(local && operate ? async (request: {op:string;left:number;right:number;digest:string}) => {
      const result = await action.run(ctx => operate.exchange(request, ctx));
      if (result.kind !== 'done') throw Error(result.kind === 'failed' ? result.error : 'Another action is in progress.');
      return result.value;
    } : null);
    type Change = {kind:string;revision:number;enabled:boolean;effort:string;turns:number;seconds:number};
    type Previous = {index:number;kind:string;digest:string;boot:string};
    type Check = {index:number; kind:string; binding:string; confirmWrite:boolean; digest:string; effort:string};
    instance.current?.syncJobs(workerPanel, held.data.jobs, held.data.boot, operate ? async (request: Check, stop: boolean) => {
      const result = await worker.overlap(ctx => stop ? operate.cancelCheck(request, ctx) : operate.startCheck(request, ctx));
      if (result.kind === 'failed') throw Error(result.error);
    } : null, {
      raw: held.data.preferences,
      save: operate ? async (patch: Change) => {
        const result = await worker.overlap(ctx=>operate.configure(patch,ctx));
        if (result.kind === 'failed') throw Error(result.error);
      } : null,
      acknowledge: operate ? async (request: Previous) => {
        const result = await worker.overlap(ctx=>operate.acknowledge(request,ctx));
        if (result.kind === 'failed') throw Error(result.error);
      } : null,
    });
  });
  useLayoutEffect(() => {
    if (!position || position.value === null) return;
    instance.current?.reopen(position.value);
    position.replace(null);
  }, [thing, workspace, position?.value]);
  return (
    <div className="es-host">
      {position && <LocalReviewNotice workspace={workspace} thing={thing} />}
      {multiModel && agentHold.kind === 'ready' ? (
        <SessionModelBar session={session} agent={agentHold.held} models={models} value={activeChoice} />
      ) : null}
      <div ref={root} className="es-studio" />
    </div>
  );
}
