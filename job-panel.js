// Native worker kit only. The journal belongs to the Review; pending UI and confirmation never leave this pane.
import { checks, checkPlan, planDigest, verifyCommand } from './jobs.js';
import { tasks, fixtureModel } from './routing.js';
import { preference } from './preferences.js';
import { modelSettings } from './model-settings.js';
import { historyView, jobStatus } from './job-history.js';

export function workerPanel(root, pins, slot, reportError, state = {}) {
  root.innerHTML = `<div class="es-routing es-checks">
    <nav class="es-job-nav" aria-label="Agent tools">
      <button data-view="checks">Worker checks</button><button data-view="models">Model settings</button>
      <button data-view="activity">Activity <span></span></button>
    </nav>
    <div data-pane="models" hidden></div>
    <div data-pane="activity" class="es-history" hidden></div>
    <div data-pane="checks">
    <div class="es-routing-head"><strong>Isolated test</strong><span>Scripted model · No project access</span></div>
    <div data-job="empty" hidden><p>Pin a question to check an exact view. Your words stay in Roam.</p>
    <div class="es-actions"><button data-do="firstPin">Pin a question</button></div></div>
    <div class="es-review-hold" role="status" hidden><p>Open Activity and acknowledge every interrupted check before starting another.</p><button type="button" data-job="review">Open Activity</button></div>
    <label>Pinned view<select data-job="pin"><option value="">Choose a question…</option></select></label>
    <p class="es-help" data-job="selection"></p>
    <div class="es-job-grid" hidden>
      <div class="es-job-list" aria-label="Checks"></div>
      <section class="es-route-output">
        <div class="es-draft"><strong data-job="team"></strong><small data-job="state" role="status"></small></div>
        <p data-job="updated" role="status" hidden>Settings changed. Review the new plan before confirming.</p>
        <p data-job="scope"></p>
        <label class="es-effort">Test effort<select data-job="effort">
          <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option>
        </select></label>
        <dl data-job="facts"></dl>
        <details data-job="evidence" hidden><summary></summary><pre></pre></details>
        <div class="es-actions">
          <button data-job="back">Back</button><button data-job="run">Run check</button>
          <button data-job="confirm">Confirm write</button><button data-job="cancel">Cancel job</button>
        </div>
      </section>
    </div>
    <p class="es-help" data-job="hint"></p>
    </div><div class="es-draft"><button type="button" data-do="restore">Restore pinned view</button>
    <button type="button" data-do="simulate">Routing simulator →</button></div></div>`;
  const field = key => root.querySelector('[data-job="'+key+'"]');
  const picker = field('pin');
  const hold = root.querySelector('.es-review-hold');
  const restore = root.querySelector('[data-do=restore]');
  const grid = root.querySelector('[data-pane=checks] .es-job-grid');
  const list = grid.querySelector('.es-job-list');
  const buttons = new Map();
  const pending = new Set();
  const efforts = state.efforts ?? new Map();
  const pages = [...root.querySelectorAll('[data-view]')];
  const pane = name => root.querySelector('[data-pane="'+name+'"]');
  const settings = modelSettings(pane('models'),reportError,state.drafts,state.onUpdate);
  let rows = [], boot, invoke, review = 0, confirming = false, held = false, kind = 'research_audit', tab = 'checks', controls = {};
  const profileFor = name => preference(controls.raw ?? '',name);
  function switchTo(name) {
    tab=name;
    reset();
    root.closest('dialog').scrollTop=0;
  }
  for (const button of pages) button.onclick = ()=>switchTo(button.dataset.view);
  for (const [name,check] of Object.entries(checks)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.jobKind = name;
    button.innerHTML = '<span></span><strong></strong><small></small>';
    button.firstChild.textContent = tasks[name].team;
    button.children[1].textContent = check.title;
    button.onclick = () => { kind = name; reset(); };
    buttons.set(name,button);
    list.append(button);
  }
  function reset() {
    ++review;
    confirming = false;
    field('updated').hidden = true;
    field('evidence').open = false;
    render();
  }
  function render() {
    for (const button of pages) {
      const selected = tab===button.dataset.view;
      button.setAttribute('aria-pressed',selected);
      pane(button.dataset.view).hidden=!selected;
    }
    pages[2].querySelector('span').textContent=rows.length||'';
    restore.hidden = true;
    held = rows.some(row=>row.boot!==boot && (row.status==='QUEUED'||row.status==='RUNNING'));
    hold.hidden = !held;
    hold.querySelector('p').textContent = controls.acknowledge
      ? 'Review paused. Acknowledge all interrupted checks in Activity before starting another.'
      : 'Review paused. The owner needs to check the interrupted work in Activity.';
    if (tab==='models') return;
    if (tab==='activity') return historyView(pane(tab),pins,rows,boot,row=>{
      picker.value=String(row.index);
      kind=row.kind;
      switchTo('checks');
    },controls.acknowledge,reportError);
    field('empty').hidden=!!pins.length;
    picker.parentElement.hidden=!pins.length;
    field('hint').hidden=!pins.length;
    const index = picker.value === '' ? -1 : Number(picker.value);
    const facts = pins[index]?.facts;
    restore.hidden = grid.hidden = !facts;
    field('selection').hidden = !facts;
    if (facts) field('selection').textContent = pins[index].label;
    field('hint').textContent = !facts ? 'Choose the exact saved view to check. No job starts when you select it.' :
      'Each check runs once per pin in a disposable folder. A verified check is not a design approval.';
    if (!facts) return;
    const rowFor = name => rows.find(r=>r.index===index && r.kind===name);
    function state(name) {
      const row = rowFor(name);
      if (row) return jobStatus(row,facts,boot);
      if (!profileFor(name).enabled) return 'Paused';
      return pending.has(index+':'+name) ? 'Starting' : checks[name].file ? 'Write' : 'Read only';
    }
    for (const [name,button] of buttons) {
      button.setAttribute('aria-pressed', name === kind);
      button.lastChild.textContent = state(name);
    }
    const status = state(kind);
    const row = rowFor(kind);
    const profile = row ? row.profile ?? preference('',kind) : profileFor(kind);
    const chosenEffort = efforts.get(index+':'+kind);
    const effort = row?.effort ?? (chosenEffort && chosenEffort.revision === profile.revision ? chosenEffort.value : profile.effort);
    const plan = profile.enabled ? checkPlan(kind,facts,effort,profile) : profile;
    for (const choice of field('effort').options) {
      choice.textContent = choice.value[0].toUpperCase()+choice.value.slice(1)+(choice.value===profile.effort?' · default':'');
    }
    field('effort').value = effort;
    field('effort').parentElement.hidden = !!row || !invoke || !profile.enabled;
    field('effort').disabled = confirming || status==='Starting';
    const receipt = status==='Verified' ? row.receipt : null;
    const busy = status==='Queued' || status==='Running';
    if (held || row || !invoke || !profile.enabled) { ++review; confirming=false; }
    field('team').textContent = tasks[kind].team;
    field('state').textContent = confirming ? 'Confirm' : status;
    grid.querySelector('section').dataset.state = receipt ? 'verified' : (row && !busy) || !profile.enabled ? 'blocked' : 'preview';
    field('scope').textContent = status==='Paused' ? 'This task is paused for this review. Enable it in Model settings.' :
      status==='Checkout busy' ? 'Another task held the test checkout. No worker ran. To check this view later, save a new question on it.' :
      status==='Worker busy' ? 'Another task held the scripted worker slot. No worker ran. To check this view later, save a new question on it.' :
      status==='Queued' ? 'Waiting for the test checkout and worker slot. No worker has started.' :
      status==='Settings changed' ? 'Settings changed in the queue. No worker started. Use a new pin to run a fresh check.' :
      status==='Interrupted' ? 'Last seen '+row.lastKnown.toLowerCase()+'. Interruption acknowledged. The outcome is unknown. No retry or verified output.' :
      status==='Needs review' ? 'Outcome unknown. Open Activity to review the interruption. No automatic retry.' :
      status==='Not verified' ? 'No verified result. Check the worker kit before starting a new job.' :
      status==='Cancelled' && row.profile && !row.startedAt ? 'Cancelled with no start recorded. No result was saved.' :
      status==='Cancelled' ? (plan.file ? 'No verified result. The worker may have written the temporary file before cancellation.' : 'No verified result. The worker may have read the case before cancellation.') :
      receipt ? (receipt.write ? 'Checked the saved output against the pinned view.' : 'Read and verified the pinned case. No files changed.') :
      plan.file ? 'Create only '+plan.file+' in a temporary folder. No changes to your project.' :
      'Read the pinned caddy facts and verify the case without changing any files.';
    const details = field('facts');
    details.replaceChildren();
    const add = (term,value) => {
      const dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.textContent = term; dd.textContent = value; details.append(dt,dd);
    };
    add('Planned',fixtureModel);
    if (row || !invoke) add('Test effort',effort);
    if (row?.access) add('Checkout',row.access==='exclusive'?'Exclusive write':'Shared read');
    else if (row?.status==='BUSY') add('Execution','Not started');
    else if ((!row || status==='Queued') && profile.enabled) add('Access needed',plan.file?'Exclusive write':'Shared read');
    if (receipt) {
      add('Actual',receipt.actualModel);
      add('Changed',receipt.changedFiles.join(', ') || 'None');
      add('Unexpected / drift','None');
      add('Verification','Exit '+receipt.verifyExit);
      add('Worker',receipt.turns+' turns · '+receipt.elapsedSec+' s');
    }
    add('Limit',plan.turns+' turns · '+plan.seconds+' s');
    if (row?.profile?.revision) add('Settings','v'+row.profile.revision);
    add('Cost','$0 · scripted');
    const evidence = field('evidence');
    evidence.hidden = !receipt && !confirming;
    evidence.querySelector('summary').textContent = confirming ? 'Proposed file' : 'Verification & output';
    evidence.querySelector('pre').textContent = (receipt ? verifyCommand+'\nTokens: not measured (scripted)\nInput: '+receipt.inputDigest+'\n\n' : '')+(plan.output ?? '');
    if (confirming) evidence.open = true;
    field('back').hidden = field('confirm').hidden = !confirming;
    field('cancel').hidden = !busy || !invoke;
    field('run').hidden = !!row || confirming || held || !invoke || !profile.enabled;
    field('run').disabled = status==='Starting';
    field('run').textContent = status==='Starting' ? status : plan.file ? 'Preview change' : 'Run check';
    if (!invoke) field('hint').textContent = 'Read only. Only the owner can start or cancel jobs.';
  }
  async function send(stop) {
    const index = Number(picker.value);
    const key = index+':'+kind;
    if (!invoke || picker.value==='' || (!stop && pending.has(key))) return;
    if (!stop && held) return;
    const effort = field('effort').value;
    const facts = pins[index].facts;
    const prior = rows.find(row=>row.index===index && row.kind===kind);
    if (stop ? !prior : prior || !profileFor(kind).enabled) return;
    const plan = stop ? null : checkPlan(kind,facts,effort,profileFor(kind));
    const request = { index, kind, binding:facts.pin.case_sha256, confirmWrite:!!checks[kind].file, effort };
    if (!stop) pending.add(key);
    reset();
    const original = review;
    try {
      const digest = stop ? prior.digest : await planDigest(plan);
      // A dismissed dialog can still be connected while the digest resolves.
      if (original===review && invoke && root.isConnected && root.closest('dialog[open]') && tab==='checks') await invoke({...request,digest},stop);
    }
    catch (error) { if (root.isConnected) reportError(error); }
    finally { if (!stop) pending.delete(key); render(); }
  }
  picker.onchange = reset;
  field('effort').onchange = () => {
    const profile = profileFor(kind);
    if (field('effort').value === profile.effort) efforts.delete(picker.value+':'+kind);
    else efforts.set(picker.value+':'+kind,{value:field('effort').value,revision:profile.revision});
    reset();
  };
  field('run').onclick = () => { if (checks[kind].file) { confirming=true; render(); field('confirm').scrollIntoView({block:'nearest'}); } else void send(false); };
  field('back').onclick = reset;
  field('confirm').onclick = () => { if (confirming) void send(false); };
  field('cancel').onclick = () => void send(true);
  field('review').onclick = () => { pane('activity').dataset.filter='other'; switchTo('activity'); };
  function addPin(pin,i) {
    if (pin) picker.add(new Option('#'+(i+1)+' · '+pin.facts.pin.question, String(i)));
  }
  pins.forEach(addPin);
  picker.value = slot == null ? '' : String(slot);
  return (journal, instance, call, options={}, morePins=[]) => {
    // The server only appends. A new pin from another pane must not change the current selection.
    for (const pin of morePins) { addPin(pin,pins.length); pins.push(pin); }
    if (boot!==instance || !options.save) { ++review; confirming=false; }
    if (boot !== undefined) {
      for (const name of Object.keys(checks)) {
        if (profileFor(name).revision !== preference(options.raw ?? '',name).revision) {
          if (kind===name) ++review;
          for (const key of [...efforts.keys()]) if (key.endsWith(':'+name)) efforts.delete(key);
          if (kind===name && confirming) {
            confirming=false;
            field('evidence').open=false;
            field('updated').hidden=false;
            field('updated').scrollIntoView({block:'nearest'});
          }
        }
      }
    }
    controls=options;
    rows=journal; boot=instance; invoke=call;
    settings(options.raw ?? '',options.save);
    render();
  };
}
