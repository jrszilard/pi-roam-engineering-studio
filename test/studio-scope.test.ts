import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BACKGROUND_CONTEXT as context, Locate, ManagedThingsList, NOT_ASKED, Workspace, until, type WorkspaceId,
} from '@earendil-works/pi-roam/v1';
import { Project } from '@earendil-works/pi-roam/v1/coding';
import { makeWorkspace, Things } from '@earendil-works/pi-roam/v1/server';
import { SessionWorkspace } from '@earendil-works/pi-roam/v1/sessions';
import { owner, testServer, within } from '@earendil-works/pi-roam/v1/testing';
import { root } from './source.ts';
import { Review } from '../contract.ts';
import { studioHome, scopedReviews } from '../studio-scope.ts';

test('the pane follows the project, not same-named Reviews at other levels', async t => {
  const server = await testServer({ plugins: [root] }, context);
  t.after(() => server.close(context));
  const principal = await owner(server, context);
  const by = { kind: 'person' as const, person: principal.person };
  const pi = await server.host.root(async ctx => (await ctx.get(Things, {})).pi({}, ctx), context);
  const project = (workspace: WorkspaceId) => server.host.root(async ctx =>
    (await makeWorkspace(await ctx.get(Things, {}), Project, {
      workspace, name: 'Workshop', by, input: { folder: '/tmp' },
    }, ctx)).workspace, context);
  const session = (workspace: WorkspaceId) => server.host.root(async ctx =>
    (await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, {
      workspace, name: 'Chat', by, input: {},
    }, ctx)).workspace, context);
  const make = (workspace: WorkspaceId) => server.host.root(async ctx => {
    const place = await ctx.get(Workspace, { workspace });
    await until(place.state, () => !!place.makeThing, within('make Review', ctx));
    return (await place.makeThing!({ kind: Review.name, name: 'Engineering Studio', input: {} }, ctx)).thing;
  }, context, { principal });
  const inspect = (workspace: WorkspaceId) => server.host.root(async ctx => {
    const { located } = await ctx.get(Locate, { ...NOT_ASKED, workspace });
    const target = located.value;
    assert.equal(target.kind, 'ready');
    const home = studioHome(target.path, workspace);
    assert.ok(home);
    const list = await ctx.get(ManagedThingsList, { workspace, kind: Review.name, from: '' });
    const watch = await list.list.watch(ctx);
    const rows = watch.value.rows;
    await watch.stop();
    return { home, rows, path: target.path, ...scopedReviews(home, rows, null) };
  }, context, { principal });

  await make(pi); // Never Studio's default.
  const a = await project(pi), b = await project(pi);
  const first = await session(a), second = await session(a), other = await session(b);
  const solo = await session(pi), another = await session(pi);
  const legacy = await make(first);
  const empty = await inspect(first);
  assert.equal(empty.home.workspace, a);
  assert.equal(empty.empty, true);
  const shared = await make(empty.home.workspace);
  assert.equal((await inspect(first)).selected?.id, shared);
  assert.equal((await inspect(second)).selected?.id, shared);
  // Open through the session grant like the pane, not directly at the parent project.
  await server.host.root(async ctx => {
    const editor = await ctx.get(Review.contract, { workspace: first, thing: shared });
    await editor.addMarkup!({
      id: 'm1', kind: 'box', x: 240, y: 140, w: 80, h: 55,
      option: 'short', part: 'tray', sample: 41, pinIndex: null, note: 'Shared tab detail',
    }, ctx);
    const reader = await ctx.get(Review.contract, { workspace: second, thing: shared });
    assert.ok(reader.markups);
    assert.equal((await until(reader.markups, rows => rows.length > 0, within('shared markup', ctx))).length, 1);
    const local = await ctx.get(Review.contract, { workspace: first, thing: legacy });
    assert.ok(local.markups);
    assert.deepEqual(local.markups.value, []);
  }, context, { principal });
  assert.equal((await inspect(other)).empty, true);
  const independent = await make((await inspect(other)).home.workspace);
  assert.equal((await inspect(other)).selected?.id, independent);
  assert.equal((await inspect(solo)).home.workspace, solo);
  const personal = await make(solo);
  assert.equal((await inspect(solo)).selected?.id, personal);
  assert.equal((await inspect(another)).empty, true);
  const nested = await session(await project(a));
  assert.equal((await inspect(nested)).empty, true);
  const back = await inspect(first);
  assert.equal(back.selected?.id, shared);
  assert.ok(back.rows.some(row => row.thing === legacy));
  assert.equal(studioHome(back.path, other), undefined);
  for (const change of [{ hidden: true }, { letIn: false }, { ticks: [] }, { available: false }]) {
    const disabled = scopedReviews(back.home, back.rows.map(row => ({ ...row, ...change })), shared);
    assert.equal(disabled.selected, undefined);
    assert.equal(disabled.empty, false);
  }
  const extra = await make(a);
  const multiple = await inspect(second);
  assert.equal(multiple.options.length, 2);
  assert.equal(multiple.selected, undefined);
  assert.equal(scopedReviews(multiple.home, multiple.rows, independent).selected, undefined);
  assert.equal(scopedReviews(multiple.home, multiple.rows, extra).selected?.id, extra);
});
