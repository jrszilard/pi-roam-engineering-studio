// View-local dry runs. No host methods, persisted preferences or background jobs.
import { defaults, fixtureModel, simulate, special, tasks } from './routing.js';
import { assess } from './receipt.js';

const routingLabels = {
  confirm:'Confirmation required', suggested:'Auto-select', blocked:'Stopped', waiting:'Would wait',
  manual:'Conversation · Manual', human:'Human only', deterministic:'Engineering engine',
};
const examples = {
  running: ['Running', {status:'RUNNING',verifyExit:null}],
  verified: ['Verified change', {}],
  missing: ['No verification', {verifyExit:null}],
  drift: ['Outside allowed files', {unexpectedFiles:['fixture/notes.md']}],
  interrupted: ['Interrupted', {status:'INTERRUPTED',verifyExit:null}],
  cancelled: ['Cancelled', {status:'CANCELLED',verifyExit:null}],
};

function receiptExample(key) {
  // Deliberately invented inputs, never attributed to an actual session, provider or design.
  const job = { status:'DONE', plannedModel:fixtureModel, actualModel:fixtureModel,
    inputDigest:'a'.repeat(64), actualDigest:'a'.repeat(64), write:true,
    allowedFiles:['fixture/check.js'], changedFiles:['fixture/check.js'], unexpectedFiles:[],
    lockedDrift:[], verifyExit:0, ...examples[key][1] };
  const result = assess(job);
  return `<div class="es-sample" data-state="${result.state}"><b>${result.state}</b> · ${result.reason}</div>
    <dl class="es-facts"><dt>Planned / actual</dt><dd>${job.plannedModel} / ${job.actualModel}</dd>
    <dt>Changed</dt><dd>${job.changedFiles.join(', ')}</dd><dt>Unexpected</dt><dd>${job.unexpectedFiles.join(', ') || 'None'}</dd>
    <dt>Locked file drift</dt><dd>None</dd><dt>Verification exit</dt><dd>${job.verifyExit ?? 'Not reported'}</dd>
    <dt>Usage / cost</dt><dd>Unknown</dd></dl>`;
}

const routeMenu = ['CAD Router','Code Team','Other actions'].map(name => {
  const items = name === 'Other actions' ? Object.keys(special) : Object.keys(tasks).filter(key=>tasks[key].team===name);
  return `<optgroup label="${name}">${items.map(key=>`<option value="${key}">${tasks[key]?.label ?? special[key][1]}</option>`).join('')}</optgroup>`;
}).join('');

export function controlCentre() {
  const overrides = new Map();
  const drafts = new Map(); // Per-task un-applied preference edits, keyed by task kind. View-local only; never persisted.
  let current = 'cad_edit';
  return function open(dialog, detail, context, proposed) {
    if (proposed) current = 'cad_edit';
    dialog('Routing & workers',`<div class="es-routing">
      <div class="es-routing-head"><strong>Simulation only</strong><span>No model calls or edits in this preview</span></div>
      <p class="es-help"></p>
      <label>Task<select name="task">${routeMenu}</select></label>
      <div class="es-route-grid">
        <div data-settings>
          <div class="es-draft"><strong>Task settings</strong><small></small></div>
          <div class="es-route-grid">
            <label>Selection<select name="mode"><option value="ask">Ask first</option><option value="auto">Automatic</option><option value="off">Off</option></select></label>
            <label>Reasoning<select name="effort"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
            <label>Max turns<input type="number" name="turns" required min="1" max="24"></label>
            <label>Timeout · sec<input type="number" name="seconds" required min="30" max="420"></label>
            <label>Unavailable<select name="unavailable"><option value="stop">Stop</option><option value="wait">Wait</option></select></label>
            <label>Test worker<select name="ready"><option value="yes">Available</option><option value="no">Offline</option></select></label>
          </div>
          <div class="es-actions"><button data-control="revert">Reset</button><button data-control="discard">Discard</button><button data-control="apply">Apply to preview</button></div>
        </div>
        <section class="es-route-output"><h3></h3><p></p><dl></dl><small></small></section>
      </div>
      <p class="es-help">One permitted test model. No fallback. Drafts are per task and stay only in this view; reloading loses them. The main conversation stays on its own model.</p>
      <details><summary>Worker monitor · Sample receipts</summary>
        <p class="es-help">Try a fictional code change to see how verification affects its status.</p>
        <label>Example<select name="example">${Object.keys(examples).map(k=>`<option value="${k}">${examples[k][0]}</option>`).join('')}</select></label>
        <div data-receipt></div>
      </details>
    </div>`);
    const root = detail.firstElementChild;
    const find = selector => root.querySelector(selector);
    const field = name => find(`[name="${name}"]`);
    const applied = () => overrides.get(current) ?? defaults;
    const values = () => Object.fromEntries(Object.keys(defaults).map(key=>{
      const input = field(key);
      return [key,input.type==='number' ? input.valueAsNumber : input.value];
    }));
    const raw = () => Object.fromEntries(Object.keys(defaults).map(key=>[key,field(key).value]));
    const trackDraft = () => {
      const base = applied();
      if (Object.keys(defaults).some(key=>values()[key]!==base[key])) drafts.set(current,raw());
      else drafts.delete(current);
      previewRoute();
    };
    find('.es-help').textContent = context;
    field('task').value = current;
    function previewRoute() {
      const task = tasks[current];
      const prefs = values();
      const dirty = Object.keys(prefs).some(key=>prefs[key]!==applied()[key]);
      const invalid = !!find('input:invalid');
      find('[data-settings]').hidden = !task;
      find('.es-draft small').textContent = dirty ? 'Draft' : overrides.has(current) ? 'View override' : 'Default';
      find('[data-control=apply]').disabled = !dirty || invalid;
      find('[data-control=revert]').disabled = !dirty && !overrides.has(current);
      find('[data-control=discard]').disabled = !drafts.has(current);
      const {state,reason,model} = simulate(current,prefs,field('ready').value==='yes');
      const output = find('.es-route-output');
      output.dataset.state = state;
      output.querySelector('h3').textContent = routingLabels[state];
      output.querySelector('p').textContent = reason;
      output.querySelector('dl').innerHTML = task ? `<dt>Team / role</dt><dd>${task.team} · ${task.bucket}</dd>
        <dt>Worker</dt><dd>${model ?? 'None selected'}</dd><dt>Scope</dt><dd>${task.write ? 'Bounded changes' : 'Read only'}</dd>
        <dt>Cost limit</dt><dd>$0 · no paid routes</dd>` : '';
      output.querySelector('small').textContent = task ? `${current} · ${task.write || task.team==='CAD Router' ? 'Build only' : 'Plan or Build'}` : 'No worker';
    }
    function populate() {
      const shown = drafts.get(current) ?? applied();
      for (const [key,value] of Object.entries(shown)) field(key).value=value;
      previewRoute();
    }
    const example = () => { find('[data-receipt]').innerHTML=receiptExample(field('example').value); };
    field('example').onchange=example;
    field('task').onchange=()=>{ current=field('task').value; populate(); };
    find('[data-settings]').oninput=trackDraft;
    find('[data-control=revert]').onclick=()=>{ overrides.delete(current); drafts.delete(current); populate(); };
    find('[data-control=discard]').onclick=()=>{ drafts.delete(current); populate(); };
    find('[data-control=apply]').onclick=()=>{ if (!find('input:invalid')) { overrides.set(current,values()); drafts.delete(current); } previewRoute(); };
    populate(); example();
  };
}
