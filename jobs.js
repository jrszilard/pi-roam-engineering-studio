// Only these four dry-workshop operations exist in the isolated worker kit.
// File names, data, commands and destinations are never supplied by the client.
import { preference, validatePreference } from './preferences.js';
import { fixtureModel } from './routing.js';
import { assess } from './receipt.js';
export const checks = Object.freeze({
  research_audit: { title: 'Read the design facts', file: null },
  drawings_docs: { title: 'Write a review note', file: 'caddy/review.md' },
  scout: { title: 'Read the case record', file: null },
  implement: { title: 'Write a case module', file: 'snapshot.mjs' },
});
export const verifyCommand = 'python3 -I -B verify.py';

export function checkPlan(kind, facts, effort = 'low', profile = preference('',kind)) {
  const {revision:settingsRevision,enabled,seconds,turns} = validatePreference(kind,profile);
  if (!enabled) throw Error('This check is paused.');
  if (!['low','medium','high'].includes(effort)) throw Error('Unsupported effort');
  if (typeof kind !== 'string' || !Object.hasOwn(checks, kind)) throw Error('Unknown worker check');
  const { title, file } = checks[kind];
  const { pin, verdict, travel_mm, force_n } = facts;
  const { revision, option, part, labels, sample, reach_mm, shelf_mm, case_sha256 } = pin;
  const record = { revision, option, part, labels, sample, reach_mm, shelf_mm, case_sha256, force_n, travel_mm, verdict };
  const source = JSON.stringify(record, null, 2);
  const mm = value => value === null ? 'unknown' : value + ' mm';
  const note = '# Sliding caddy · ' + revision + '\n\n' +
    option + ' / ' + part + ' · ' + force_n + ' N · ' + travel_mm + ' mm travel\n\n' +
    'Required reach: ' + mm(reach_mm) + '. Shelf: ' + mm(shelf_mm) + '.\n\n' +
    'Engineering result: ' + verdict + ' (advisory only).\n\nCase: ' + case_sha256 + '\n';
  const output = !file ? null : kind === 'drawings_docs' ? note : 'export const snapshot = Object.freeze(' + source + ');\n';
  return { version:2, kind, title, model:fixtureModel, settingsRevision, effort, turns, seconds, verifyCommand, file, source, output };
}

// v1 predates settings. Rebuild those exact bytes only when reading a historical claim.
export function recordedPlan(row, facts) {
  const plan = checkPlan(row.kind, facts, row.effort, row.profile);
  if (Object.hasOwn(row,'profile')) return plan;
  const {settingsRevision, ...legacy} = plan;
  return {...legacy,version:1};
}

// Exact own field names for plain JSON normalized DONE receipts: order-independent,
// no unknown fields allowed, even when an extra field is false or null.
const receiptFieldsV1 = Object.freeze(['status','plannedModel','actualModel','inputDigest','actualDigest','write','allowedFiles','changedFiles','unexpectedFiles','lockedDrift','verifyExit','kind','effort','turns','elapsedSec','verifyCommand','output']);
const receiptFieldsV2 = Object.freeze([...receiptFieldsV1, 'settingsRevision', 'turnCap', 'timeoutSec']);

function hasExactFields(r, names) {
  if (r === null || typeof r !== 'object' || Array.isArray(r)) return false;
  const allowed = new Set(names);
  if (Object.keys(r).some(key => !allowed.has(key))) return false;
  return names.every(key => Object.hasOwn(r, key));
}

// The server supplies a digest recomputed from the original pin, not one read from the receipt.
export function matchesReceipt(plan, digest, r) {
  const fields = plan.version === 1 ? receiptFieldsV1 : plan.version === 2 ? receiptFieldsV2 : null;
  if (!fields || !hasExactFields(r, fields)) return false;
  if (assess(r).state !== 'verified' || r.stopReason || r.fallbackNotice) return false;
  const limits = plan.version === 1
    ? !['settingsRevision','turnCap','timeoutSec'].some(key=>Object.hasOwn(r,key))
    : plan.version === 2 && r.settingsRevision === plan.settingsRevision &&
      r.turnCap === plan.turns && r.timeoutSec === plan.seconds;
  return limits && r.kind === plan.kind && r.effort === plan.effort && r.plannedModel === plan.model &&
    r.inputDigest === digest && r.verifyCommand === plan.verifyCommand && r.output === plan.output &&
    r.write === !!plan.file && JSON.stringify(r.allowedFiles) === JSON.stringify(plan.file ? [plan.file] : []) &&
    Number.isInteger(r.turns) && r.turns > 0 && r.turns <= plan.turns &&
    Number.isFinite(r.elapsedSec) && r.elapsedSec >= 0 && r.elapsedSec <= plan.seconds;
}

// Identical on the page and server. The independent worker also hashes the observed files.
export async function planDigest(plan) {
  const bytes = new TextEncoder().encode(JSON.stringify(plan));
  const hash = await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash), n=>n.toString(16).padStart(2,'0')).join('');
}
