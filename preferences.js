// Private to the Review, never a source of endpoints, shell commands or personal CLI defaults.
const initial = Object.freeze({revision:0, enabled:true, effort:'low', turns:16, seconds:30});
const names = Object.keys(initial);
const kinds = ['research_audit','drawings_docs','scout','implement'];
const requireValid = ok => { if (!ok) throw Error('Invalid worker settings.'); };

export function turnChoices(kind) {
  requireValid(kinds.includes(kind));
  // The script can require four turns. The Code Team runner stops AT its turn cap.
  return kind === 'implement' || kind === 'scout' ? [8,12,16] : [16];
}

function record(value) {
  return value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;
}

export function validatePreference(kind, value) {
  requireValid(record(value) && Object.keys(value).length === names.length &&
    names.every(key => Object.hasOwn(value,key)));
  const {revision,enabled,effort,turns,seconds} = value;
  requireValid(Number.isInteger(revision) && revision >= 0 && revision <= 1000000 &&
    typeof enabled === 'boolean' && ['low','medium','high'].includes(effort) &&
    turnChoices(kind).includes(turns) && [10,20,30].includes(seconds));
  return {revision,enabled,effort,turns,seconds};
}

function decode(raw) {
  if (raw === '') return {};
  requireValid(typeof raw === 'string' && raw.length <= 2048);
  const all = JSON.parse(raw);
  // Only revise() writes this string. Refuse ambiguous or noncanonical persisted bytes, not just bad fields.
  requireValid(record(all) && JSON.stringify(all) === raw);
  for (const [kind,value] of Object.entries(all)) validatePreference(kind,value);
  return all;
}

export function preference(raw,kind) {
  requireValid(kinds.includes(kind));
  const all = decode(raw);
  return Object.hasOwn(all,kind) ? validatePreference(kind,all[kind]) : {...initial};
}

export function revise(raw,patch) {
  requireValid(record(patch) && Object.hasOwn(patch,'kind'));
  const {kind,...fields} = patch;
  const value = validatePreference(kind,fields);
  const current = preference(raw,kind);
  if (current.revision !== value.revision) throw Error('Settings changed elsewhere. Reload the saved values.');
  if (names.every(name=>value[name]===current[name])) return raw;
  requireValid(value.revision < 1000000);
  value.revision++;
  return JSON.stringify({...decode(raw),[kind]:value});
}
