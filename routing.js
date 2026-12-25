// Simulated task routing for pi-roam. Pure ES module: no imports, no I/O, never dispatches live work.
export const tasks = Object.freeze({
  cad_edit: { team: 'CAD Router', bucket: 'cad', write: true, label: 'Edit CAD geometry' },
  slice_plate: { team: 'CAD Router', bucket: 'ops', write: true, label: 'Slice a plate' },
  drawings_docs: { team: 'CAD Router', bucket: 'ops', write: true, label: 'Create drawings or docs' },
  research_audit: { team: 'CAD Router', bucket: 'ops', write: false, label: 'Audit a design' },
  scout: { team: 'Code Team', bucket: 'scout', write: false, label: 'Scout the codebase' },
  implement: { team: 'Code Team', bucket: 'code', write: true, label: 'Implement the change' },
  test_author: { team: 'Code Team', bucket: 'code', write: true, label: 'Author the tests' },
  review_diff: { team: 'Code Team', bucket: 'scout', write: false, label: 'Review the diff' },
});

export const special = {
  check: ['deterministic', 'Reopen a calculation', 'Use the original calculation. No model needed.'],
  approval: ['human', 'Physical approval', 'Only the operator can make this decision. No worker can act.'],
  discussion: ['manual', 'Discuss a diagnosis', 'Keep the current conversation. Do not switch models or move history.'],
};
export const fixtureModel = 'ollama/studio-test';
export const defaults = Object.freeze({ mode:'ask', effort:'medium', turns:16, seconds:300, unavailable:'stop' });

function prefsOk(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p) || Object.keys(p).length !== 5) return false;
  return Object.keys(defaults).every(key => Object.hasOwn(p,key))
    && (p.mode === 'auto' || p.mode === 'ask' || p.mode === 'off')
    && (p.effort === 'low' || p.effort === 'medium' || p.effort === 'high')
    && Number.isInteger(p.turns) && p.turns >= 1 && p.turns <= 24
    && Number.isInteger(p.seconds) && p.seconds >= 30 && p.seconds <= 420
    && (p.unavailable === 'wait' || p.unavailable === 'stop');
}

export function simulate(kind, prefs, available) {
  if (typeof kind === 'string' && Object.hasOwn(special, kind)) {
    const [state,,reason] = special[kind];
    return { state, reason, model: null };
  }
  if (typeof kind !== 'string' || !Object.hasOwn(tasks, kind)) {
    return { state: 'blocked', reason: 'unknown task kind; nothing is routed', model: null };
  }
  if (!prefsOk(prefs)) {
    return { state: 'blocked', reason: 'Check the effort, turn limit, timeout and availability settings.', model: null };
  }
  if (prefs.mode === 'off') {
    return { state: 'blocked', reason: 'This task is switched off.', model: null };
  }
  if (available !== true) {
    return prefs.unavailable === 'wait'
      ? { state: 'waiting', reason: 'Wait for the selected worker. No fallback.', model: null }
      : { state: 'blocked', reason: 'The selected worker is unavailable. Stop here.', model: null };
  }
  const task = tasks[kind];
  const state = task.write || prefs.mode === 'ask' ? 'confirm' : 'suggested';
  const reason = task.write ? 'Changes require confirmation, even in automatic mode.'
    : state === 'confirm' ? 'Ask before starting this read-only task.' : 'This read-only task can use the selected worker.';
  return { state, reason, model: fixtureModel };
}
