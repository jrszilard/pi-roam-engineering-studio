// Resolve a Review by Roam identity, never by a title, repository path or the order of tabs.
import { idOf, type ManagedRow, type PathRow, type WorkspaceId } from '@earendil-works/pi-roam/v1';
import { Project } from '@earendil-works/pi-roam/v1/coding';
import { SessionWorkspace } from '@earendil-works/pi-roam/v1/sessions';
import { Review } from './contract.ts';

export function studioHome(path: readonly PathRow[], session: WorkspaceId) {
  const here = path.at(-1);
  if (!here?.present || here.workspace !== session || here.kind !== SessionWorkspace.name) return;
  // An inert project is still a boundary. Do not fall through to a parent, or create in the session.
  return path.findLast(row => row.kind === Project.name) ?? here;
}

export function scopedReviews(home: PathRow, rows: readonly ManagedRow[], choice: string | null) {
  // These are the session's rows: from=null means this session, not the root or the project.
  const from = home.kind === Project.name ? home.workspace : null;
  const local = rows.filter(row => row.kind === Review.name && row.from === from);
  const options = local.flatMap(row => {
    const id = idOf(Review, row);
    return id && row.available && row.letIn && !row.hidden && !row.blocked && row.ticks.includes('read')
      ? [{ id, name: row.name }] : [];
  });
  // A stale selection cannot name a thing in a different project or open a hidden Review.
  const selected = options.length === 1 ? options[0] : options.find(item => item.id === choice);
  return { options, selected, empty: !local.length };
}
