import { checks } from './jobs.js';
import { fixtureModel, tasks } from './routing.js';
import { preference, turnChoices } from './preferences.js';

// Each pane owns drafts, never the authority. Keep stale drafts until explicitly discarded.
export function modelSettings(root, onError, drafts = new Map(), onUpdate = null) {
  root.innerHTML = `<div class="es-destination"><div><strong>Worker model</strong><code></code></div>
    <span>Locked · Scripted · $0</span></div>
    <div class="es-job-grid"><div class="es-job-list" aria-label="Task defaults"></div>
    <section class="es-prefs">
      <div class="es-draft"><strong>Review defaults</strong><small role="status"></small></div>
      <label>Availability<select name="enabled"><option value="on">Enabled</option><option value="off">Paused</option></select></label>
      <label>Reasoning effort<select name="effort"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
      <div class="es-route-grid">
        <label>Turn limit<select name="turns"></select></label>
        <label>Timeout<select name="seconds"><option value="10">10 seconds</option><option value="20">20 seconds</option><option value="30">30 seconds</option></select></label>
      </div>
      <p class="es-help" role="status"></p>
      <div class="es-actions"><button data-pref="reset">Defaults</button><button data-pref="discard">Discard</button>
        <button data-pref="save">Save settings</button></div>
    </section></div>
    <p class="es-help">Only this review changes. Queued checks with older settings stop before starting. Running checks keep their original limits. No fallback or changes to chat or CLI settings.</p>`;
  const find = selector => root.querySelector(selector);
  const input = name=>find('[name="'+name+'"]');
  const button = key=>find('[data-pref="'+key+'"]');
  const editors = ['enabled','effort','turns','seconds'];
  const choices = new Map();
  const saving = new Set();
  let raw='', kind='research_audit', save;
  find('code').textContent = fixtureModel;
  for (const [name,task] of Object.entries(checks)) {
    const card = document.createElement('button');
    card.innerHTML = '<span></span><strong></strong><small></small>';
    card.dataset.prefKind = name;
    card.firstChild.textContent = tasks[name].team;
    card.children[1].textContent = task.title;
    card.onclick = ()=>{kind=name;render();};
    find('.es-job-list').append(card);
    choices.set(name,card);
  }
  const different = (a,b) => editors.some(key=>a[key]!==b[key]);
  function render() {
    for (const [name,card] of choices) {
      const p = preference(raw,name);
      card.setAttribute('aria-pressed',name===kind);
      card.lastChild.textContent = drafts.has(name) ? 'Unsaved changes' :
        p.enabled ? p.effort+' · '+p.turns+' turns · '+p.seconds+' s' : 'Paused';
    }
    const saved = preference(raw,kind);
    const draft = drafts.get(kind) ?? saved;
    const dirty = drafts.has(kind), stale = saved.revision !== draft.revision;
    const busy = saving.has(kind);
    const turns = turnChoices(kind);
    if (input('turns').dataset.kind !== kind) {
      input('turns').replaceChildren(...turns.map(n=>new Option(n+' turns',String(n))));
      input('turns').dataset.kind = kind;
    }
    for (const key of editors) {
      input(key).value = key==='enabled' ? draft.enabled ? 'on' : 'off' : String(draft[key]);
      input(key).disabled = !save || stale || busy || (key==='turns' && turns.length===1);
    }
    find('.es-draft small').textContent = !save ? 'View only' : busy ? 'Saving…' : stale ? 'Conflict' :
      dirty ? 'Draft' : saved.revision ? 'Saved · v'+saved.revision : 'Default';
    find('section p').textContent = stale ? 'Another pane saved newer settings. Discard this draft to load them.' :
      !save ? 'Only the owner can change worker settings.' :
      !draft.enabled ? 'New checks of this type will be blocked.' :
      checks[kind].file ? 'A separate confirmation is always required for each write.' : 'Read only. The worker cannot change any files.';
    button('save').disabled = !save || !dirty || stale || busy;
    button('discard').disabled = !dirty || busy;
    button('reset').disabled = !save || busy || stale || !different(draft,preference('',kind));
  }
  function change(next) {
    if (different(next,preference(raw,kind))) drafts.set(kind,next);
    else drafts.delete(kind);
    render();
  }
  for (const key of editors) input(key).onchange = ()=>change({
    revision:preference(raw,kind).revision, enabled:input('enabled').value==='on', effort:input('effort').value,
    turns:Number(input('turns').value), seconds:Number(input('seconds').value),
  });
  button('reset').onclick = ()=>change({...preference('',kind),revision:preference(raw,kind).revision});
  button('discard').onclick = ()=>{drafts.delete(kind);render();};
  button('save').onclick = async ()=>{
    const name=kind, draft=drafts.get(name);
    if (!save || !draft || saving.has(name) || draft.revision!==preference(raw,name).revision) return;
    saving.add(name);
    render();
    try {
      await save({kind:name,...draft});
      if (drafts.get(name) === draft) drafts.delete(name);
      onUpdate?.();
    } catch (error) { if (root.isConnected) onError(error); }
    finally { saving.delete(name); if (root.isConnected) render(); }
  };
  return (latest,apply)=>{
    raw=latest;
    save=apply;
    if (!save) drafts.clear();
    render();
  };
}
