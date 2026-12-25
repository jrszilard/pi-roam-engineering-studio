// Pure comparison and rationale note for two existing Engineering Studio pins. No UI, no I/O.
import { inspectPin } from './review.js';

function slotCheck(slot) {
  if (!Number.isInteger(slot) || slot < 0 || slot > 31) throw Error('slot must be an integer in 0..31');
  return slot;
}

export function comparePins(packet, pins, left, right) {
  slotCheck(left);
  slotCheck(right);
  if (left === right) throw Error('slots must differ');
  if (!Array.isArray(pins)) throw Error('pins must be an array');
  if (pins[left] === undefined || pins[right] === undefined) throw Error('pin not available');
  const a = inspectPin(packet, pins[left]);
  const b = inspectPin(packet, pins[right]);
  return { a, b, sameRun: a.run_sha256 === b.run_sha256, sameDecision: a.decision_sha256 === b.decision_sha256 };
}

export function notesIntact(packet, pins, rows) {
  try {
    return Array.isArray(rows) && rows.length <= 32 && new Set(rows).size === rows.length &&
      rows.every(raw => typeof raw === 'string' && raw.length <= 4096 && noteRow(packet,pins,JSON.parse(raw)) === raw);
  } catch { return false; }
}

export function noteRow(packet, pins, input) {
  if (!input || typeof input !== 'object') throw Error('wrong note input');
  const { a, b } = comparePins(packet, pins, input.left, input.right);
  if (input.leftCase !== a.pin.case_sha256 || input.rightCase !== b.pin.case_sha256)
    throw Error('A saved view has changed. Reopen the original pair.');
  const { choice, note } = input;
  if (choice !== 'left' && choice !== 'right' && choice !== 'open') throw Error('choice must be left, right or open');
  if (typeof note !== 'string') throw Error('note must be plain text');
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff]/u.test(note)) throw Error('Invalid plain-text note.');
  const trimmed = note.trim();
  if (!trimmed) throw Error('note must not be empty');
  if (new TextEncoder().encode(trimmed).length > 960) throw Error('note exceeds 960 UTF-8 bytes');
  return JSON.stringify({ left: input.left, right: input.right, leftCase: a.pin.case_sha256, rightCase: b.pin.case_sha256, choice, note: trimmed });
}

// A portable comparison is a read-only projection, never an import into the Review store.
// Only comments for this ordered pair travel with it. Slots in the file are always 0 and 1.
export function comparisonBrief(packet, pins, rows, left, right) {
  if (!notesIntact(packet,pins,rows)) throw Error('Cannot verify notes. Preserve the original review.');
  const {a,b,sameRun,sameDecision} = comparePins(packet,pins,left,right);
  const notes = rows.map(raw=>JSON.parse(raw)).filter(row=>row.left===left && row.right===right)
    .map(({choice,note})=>({choice,note}));
  return JSON.stringify({schema:1,type:'caddy-comparison',a,b,sameRun,
    sameDecisionSet:sameDecision,sameVerdict:a.verdict===b.verdict,notes},null,2);
}

export function openComparison(packet, raw) {
  try {
    if (typeof raw!=='string' || new TextEncoder().encode(raw).length>131072) throw Error();
    const {a,b,notes} = JSON.parse(raw);
    if (!Array.isArray(notes) || notes.length>32) throw Error();
    const pins = [JSON.stringify(a.pin),JSON.stringify(b.pin)];
    const binding = {left:0,right:1,leftCase:a.pin.case_sha256,rightCase:b.pin.case_sha256};
    const rows = notes.map(({choice,note})=>noteRow(packet,pins,{...binding,choice,note}));
    // Rebuild every value (including the results, not just the selected hashes).
    // Requiring the original serialization rejects duplicate fields and rounded numbers.
    if (comparisonBrief(packet,pins,rows,0,1)!==raw) throw Error();
    return {pins,notes:rows,save:null};
  } catch { throw Error('Cannot reopen this comparison. Use the original file and matching revision.'); }
}
