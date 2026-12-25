import test from 'node:test';
import assert from 'node:assert/strict';
import { assess } from '../receipt.js';

const HEX = 'a'.repeat(64);
const base = over => ({ status: 'DONE', plannedModel: 'm1', actualModel: 'm1', inputDigest: HEX,
  actualDigest: HEX, write: false, changedFiles: [], unexpectedFiles: [], lockedDrift: [],
  allowedFiles: [], verifyExit: 0, ...over });
const blocked = over => assert.equal(assess(base(over)).state, 'blocked');

test('verified read and write', () => {
  assert.equal(assess(base()).state, 'verified');
  assert.equal(assess(base({ write: true, changedFiles: ['a.txt'], allowedFiles: ['a.txt'] })).state, 'verified');
});

test('verifyExit must be integer 0', () => {
  blocked({ verifyExit: undefined }); blocked({ verifyExit: 1 }); blocked({ verifyExit: '0' });
});

test('model and digest must agree', () => {
  blocked({ actualModel: 'm2' }); blocked({ plannedModel: '' });
  blocked({ actualDigest: 'b'.repeat(64) }); blocked({ inputDigest: 'zz' });
});

test('file lists must be clean', () => {
  blocked({ unexpectedFiles: ['x.txt'] }); blocked({ lockedDrift: ['a.txt'] });
  blocked({ changedFiles: ['a.txt', 'a.txt'] });
});

test('invalid relative paths fail closed', () => {
  blocked({ changedFiles: ['./a'], allowedFiles: ['./a'] });
  blocked({ changedFiles: ['../a'], allowedFiles: ['../a'] });
  blocked({ changedFiles: ['/a'], allowedFiles: ['/a'] });
});

test('scope escape and zero-change writer blocked', () => {
  blocked({ write: true, changedFiles: ['x.txt'], allowedFiles: ['y.txt'] });
  blocked({ write: true, changedFiles: [] });
  blocked({ changedFiles: ['a.txt'] });
});

test('non-DONE lifecycle states', () => {
  assert.equal(assess({ status: 'CANCELLED' }).state, 'cancelled');
  assert.equal(assess({ status: 'RUNNING' }).state, 'pending');
  assert.equal(assess({ status: 'UNKNOWN' }).state, 'reconcile');
});

test('unknown statuses fail closed', () => {
  for (const s of ['ESCALATE', 'BUDGET_STOP', 'NEEDS_CONTEXT', 'LOCK_DRIFT'])
    assert.equal(assess({ status: s }).state, 'blocked');
});

test('null input fails closed', () => {
  assert.equal(assess(null).state, 'blocked');
});