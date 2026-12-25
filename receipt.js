// Pure offline receipt evaluator for the pi-roam worker monitor; no deps, no I/O, no coercion.
const DIGEST = /^[0-9a-f]{64}$/;

function validPath(p) {
  if (typeof p !== 'string' || !p.trim() || /[\\\x00-\x1f\x7f]/.test(p) || p.startsWith('/')) return false;
  if (/^[A-Za-z]:/.test(p)) return false;
  return p.split('/').every(c => c !== '' && c !== '.' && c !== '..');
}

function listOk(a) {
  return Array.isArray(a) && new Set(a).size === a.length && Array.from(a).every(validPath);
}

function named(s) {
  return typeof s === 'string' && s.trim() !== '';
}

function hex(s) {
  return typeof s === 'string' && DIGEST.test(s);
}

const blocked = reason => ({ state: 'blocked', reason });

export function assess(job) {
  const status = job && typeof job === 'object' ? job.status : undefined;
  if (status === 'QUEUED' || status === 'RUNNING') return { state: 'pending', reason: 'job still queued or running' };
  if (status === 'CANCELLED') return { state: 'cancelled', reason: 'job was cancelled' };
  if (status === 'INTERRUPTED' || status === 'UNKNOWN') return { state: 'reconcile', reason: 'outcome unknown; reconcile manually, no automatic retry' };
  if (status !== 'DONE') return blocked('status missing or unsupported; awaiting review');
  const { plannedModel, actualModel, inputDigest, actualDigest, write, verifyExit } = job;
  if (!named(plannedModel) || plannedModel !== actualModel) return blocked('planned and actual model missing or mismatched');
  if (!hex(inputDigest) || !hex(actualDigest) || inputDigest !== actualDigest) return blocked('input and actual digests missing, malformed or mismatched');
  if (typeof write !== 'boolean') return blocked('write flag missing or not a boolean');
  const { changedFiles, unexpectedFiles, lockedDrift, allowedFiles } = job;
  if (!listOk(changedFiles) || !listOk(unexpectedFiles) || !listOk(lockedDrift) || !listOk(allowedFiles)) return blocked('file lists missing, duplicated or contain invalid paths');
  if (unexpectedFiles.length > 0) return blocked('unexpected files were changed');
  if (lockedDrift.length > 0) return blocked('locked paths drifted from baseline');
  if (write && changedFiles.length === 0) return blocked('writer job recorded zero changes');
  if (!write && changedFiles.length > 0) return blocked('read-only job must not change files');
  const allowed = new Set(allowedFiles);
  if (!changedFiles.every(f => allowed.has(f))) return blocked('changed files escape the allowed list');
  if (!Number.isInteger(verifyExit)) return blocked('verification did not report a valid exit code');
  if (verifyExit !== 0) return blocked('verification failed');
  return { state: 'verified', reason: 'all checks passed: models, digests, writes and exit code agree' };
}
