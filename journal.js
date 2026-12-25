// Server only. Never trust two matching hashes from the same stored receipt. Rebuild the
// original v1/v2 plan from the immutable slot and compare with the actual case packet.
import { createHash } from 'node:crypto';
import { packet } from './packet.js';
import { inspectPin } from './review.js';
import { checks, recordedPlan, matchesReceipt } from './jobs.js';
import { preference } from './preferences.js';

const pending = ['QUEUED','RUNNING'];
const states = [...pending,'CANCELLED','FAILED','DONE','STALE','INTERRUPTED','BUSY'];
const stamp = n => Number.isSafeInteger(n) && n > 0;

function validState(row) {
  if (!states.includes(row.status) || typeof row.boot !== 'string' || !row.boot || row.boot.length > 64 ||
      !['low','medium','high'].includes(row.effort)) return false;
  if (row.status!=='DONE' && Object.hasOwn(row,'receipt')) return false;
  if (row.status==='BUSY') {
    if (!['checkout','slot'].includes(row.blockedBy) || !row.profile) return false;
  } else if (Object.hasOwn(row,'blockedBy')) return false;
  // Older rows have no lease metadata. Never infer a lock from their success.
  if (Object.hasOwn(row,'access') && (!row.profile || !stamp(row.startedAt) ||
      row.access!==(checks[row.kind].file?'exclusive':'shared'))) return false;
  const interrupted = row.status==='INTERRUPTED';
  if (interrupted ? !pending.includes(row.lastKnown) || !stamp(row.acknowledgedAt)
    : Object.hasOwn(row,'lastKnown') || Object.hasOwn(row,'acknowledgedAt')) return false;
  const state = interrupted ? row.lastKnown : row.status;
  if (!Object.hasOwn(row,'profile')) return state!=='STALE' &&
    !['queuedAt','startedAt','finishedAt'].some(key=>Object.hasOwn(row,key));
  if (!stamp(row.queuedAt)) return false;
  if (pending.includes(state) ? Object.hasOwn(row,'finishedAt') : !stamp(row.finishedAt)) return false;
  if (state==='QUEUED' || state==='STALE' || state==='BUSY') return !Object.hasOwn(row,'startedAt');
  return stamp(row.startedAt) || (['CANCELLED','FAILED'].includes(state) && !Object.hasOwn(row,'startedAt'));
}

export function journalIntact(doc, pins) {
  try {
    preference(doc.preferences,'scout'); // validates the whole settings document, even without any jobs
    if (!Array.isArray(doc.rows) || doc.rows.length > 32 * Object.keys(checks).length) return false;
    const seen = new Set();
    for (const raw of doc.rows) {
      if (typeof raw !== 'string' || raw.length > 16384) return false;
      const row = JSON.parse(raw);
      if (JSON.stringify(row)!==raw || !validState(row) || !Number.isInteger(row.index) ||
          row.index < 0 || row.index >= 32 || !Object.hasOwn(checks,row.kind)) return false;
      const key = row.index+':'+row.kind;
      if (seen.has(key)) return false;
      seen.add(key);
      const facts = inspectPin(packet,pins[row.index]);
      if (row.binding!==facts.pin.case_sha256) return false;
      const plan = recordedPlan(row,facts);
      if (plan.version===2) {
        const current = preference(doc.preferences,row.kind);
        if (plan.settingsRevision > current.revision || (plan.settingsRevision===current.revision &&
          Object.keys(current).some(key=>current[key]!==row.profile[key]))) return false;
      }
      const digest = createHash('sha256').update(JSON.stringify(plan)).digest('hex');
      if (row.digest!==digest || (row.status==='DONE' && !matchesReceipt(plan,digest,row.receipt))) return false;
    }
    return true;
  } catch { return false; }
}
