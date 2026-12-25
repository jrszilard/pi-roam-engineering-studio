import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, simulate, tasks, fixtureModel } from '../routing.js';

test('confirmation cannot be turned off for writes', () => {
  const writes = ['cad_edit', 'slice_plate', 'drawings_docs', 'implement', 'test_author'];
  assert.equal(Object.keys(tasks).length, 8);
  for (const kind of Object.keys(tasks)) {
    const result = simulate(kind, { ...defaults, mode:'auto' }, true);
    assert.equal(result.model, fixtureModel);
    assert.equal(result.state, writes.includes(kind) ? 'confirm' : 'suggested');
    assert.equal(simulate(kind, defaults, true).state, 'confirm');
    assert.equal(simulate(kind, defaults, false).state, 'blocked');
    assert.equal(simulate(kind, { ...defaults, unavailable:'wait' }, false).state, 'waiting');
  }
});

test('no inference or fallback for unsupported or invalid choices', () => {
  for (const [kind, state] of Object.entries({ check:'deterministic', approval:'human', discussion:'manual', made_up:'blocked', constructor:'blocked' })) {
    const result = simulate(kind, defaults, true);
    assert.equal(result.model, null);
    assert.equal(result.state, state);
  }
  for (const change of [{ mode:'off' }, { mode:'force' }, { turns:25 }, { seconds:421 }, { turns:'4' },
    { effort:'max' }, { unavailable:'cloud' }, { model:'other' }, { budget:1 }]) {
    const result = simulate('implement', { ...defaults, ...change }, true);
    assert.equal(result.state,'blocked');
    assert.equal(result.model,null);
  }
  assert.equal(simulate('scout', defaults, 'yes').model, null);
});
