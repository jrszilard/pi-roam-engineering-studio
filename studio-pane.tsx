import { useEffect, useState, type ReactNode } from 'react';
import { nul, str, union, type IdOf, type PathRow, type SessionId, type WorkspaceId } from '@earendil-works/pi-roam/v1';
import { Project } from '@earendil-works/pi-roam/v1/coding';
import {
  EditIcon, plugin, useAction, useCommand, useLocate, useManagedThings, usePageSlot, useWorkspace,
} from '@earendil-works/pi-roam/v1/web';
import { type SideCommandsProps, type SideTabNameProps, useSessionSide } from '@earendil-works/pi-roam/v1/web/transcript';
import { messages, Review, studio } from './contract.ts';
import { scopedReviews, studioHome } from './studio-scope.ts';

const web = plugin(studio.name);
export const StudioTab = web.sidePart<undefined>('studio');
export const OpenStudio = { id: studio.id('open'), title: messages.message('openStudio'), icon: EditIcon };
const Choice = web.pageSlot<string | null>('review-choice', {
  initial: null, stored: { version: 1, schema: union([nul(), str({ min: 1, max: 200 })]) },
});

export function StudioCommands({ open }: SideCommandsProps<undefined>) {
  useCommand(OpenStudio, () => open());
  return null;
}

// The tab's title distinguishes it from a manually created item with the same default name.
export function StudioTabName({ session, onName }: SideTabNameProps<undefined>) {
  const location = useLocate({ kind: 'workspace', workspace: session });
  const home = location.kind === 'ready' && studioHome(location.path, session);
  const label = home ? (home.kind === Project.name ? `Studio · ${home.name}` : 'Studio · Session') : undefined;
  useEffect(() => onName(label), [label, onName]);
  return null;
}

// Keep old, explicitly opened session Reviews addressable. Never move their content to a wider audience.
export function LocalReviewNotice({ workspace, thing }: { workspace: WorkspaceId; thing: IdOf<typeof Review> }) {
  const side = useSessionSide();
  const target = useLocate(side && { kind: 'thing', workspace, thing });
  if (target.kind !== 'ready' || target.placement !== 'here') return null;
  const home = studioHome(target.path, workspace);
  if (home?.kind !== Project.name) return null;
  return <div className="es-scope-bar">
    <span>Session only · This Review is separate from the project.</span>
    <button type="button" onClick={() => side?.open(StudioTab)}>Open project Studio</button>
  </div>;
}

function Notice({ children }: { children: ReactNode }) {
  return <div className="es-scope-notice" role="status">{children}</div>;
}

// Reading an address, switching tabs or restoring a layout must never create a thing.
function CreateStudio({ home }: { home: PathRow }) {
  const place = useWorkspace(home.workspace, ['makes'] as const);
  const own = useManagedThings(home.workspace, { kind: Review, from: 'here' });
  const held = place.kind === 'ready' ? place.held : undefined;
  const make = held?.can.make;
  const action = useAction(held);
  const [created, setCreated] = useState(false);
  if (place.kind === 'loading' || own.kind === 'loading') return <Notice>Checking Studio access…</Notice>;
  if (own.kind !== 'ready' || own.rows.length || !make || !held?.data.makes.includes(Review.name))
    return <Notice>No Studio is available here. Ask an editor to check access.</Notice>;
  const project = home.kind === Project.name;
  const create = async () => {
    if (created || action.pending) return;
    const result = await action.run(ctx => make.makeThing({
      kind: Review.name, name: project ? 'Engineering Studio' : 'Session Studio', input: {},
    }, ctx));
    // Wait for a fresh session listing. Never open the returned ID outside the session's access checks.
    if (result.kind === 'done') setCreated(true);
  };
  return <Notice>
    <strong>Engineering Studio</strong>
    <span>{project ? `Create a Review in “${home.name}” for sessions in this project. People with project access may see it.`
      : 'This chat is outside a project. Its Review will belong to this session only.'}</span>
    <button type="button" disabled={action.pending || created} onClick={create}>
      {action.pending || created ? 'Opening…' : project ? 'Create project Studio' : 'Create session Studio'}
    </button>
    {action.error && <span role="alert">{action.error}</span>}
  </Notice>;
}

type PaneProps = { session: SessionId; children: (id: IdOf<typeof Review>) => ReactNode };

export function StudioPane({ session, children }: PaneProps) {
  const location = useLocate({ kind: 'workspace', workspace: session });
  if (location.kind === 'loading') return <Notice>Finding Engineering Studio…</Notice>;
  const home = location.kind === 'ready' && studioHome(location.path, session);
  if (!home) return <Notice>Could not locate this session. Check access and reopen Studio.</Notice>;
  return <ScopedPane key={`${session}:${home.workspace}`} session={session} home={home}>{children}</ScopedPane>;
}

function ScopedPane({ session, home, children }: PaneProps & { home: PathRow }) {
  const reviews = useManagedThings(session, { kind: Review });
  const [choice, choose] = usePageSlot(Choice, home.workspace);
  if (reviews.kind === 'loading') return <Notice>Checking Reviews…</Notice>;
  if (reviews.kind !== 'ready') return <Notice>Cannot list Reviews. Check access and reopen Studio.</Notice>;
  const { selected, options, empty } = scopedReviews(home, reviews.rows, choice);
  if (empty && home.present) return <CreateStudio home={home} />;
  if (!options.length) return <Notice>Studio is unavailable in this session. Check permissions or disabled items.</Notice>;
  const label = home.kind === Project.name ? `Project · ${home.name}` : 'Session only';
  return <div className="es-scoped-pane">
    <div className="es-scope-bar">
      <span title={label}>{label}</span>
      {options.length > 1 && <select aria-label="Choose a Review" value={selected?.id ?? ''}
        onChange={event => choose(event.currentTarget.value)}>
        <option value="" disabled>Choose a Review…</option>
        {options.map(item => <option key={item.id} value={item.id}>
          {item.name}{options.some(other => other.id !== item.id && other.name === item.name) ? ` · ${item.id.slice(-6)}` : ''}
        </option>)}
      </select>}
    </div>
    {selected ? children(selected.id) : <Notice>Several Reviews belong here. Choose one above to continue.</Notice>}
  </div>;
}
