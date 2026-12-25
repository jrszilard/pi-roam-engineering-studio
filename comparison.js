// Each mounted Review owns its selection. Never infer a pair from a title or the most recent reply.
import { comparePins, noteRow, notesIntact, comparisonBrief } from './notebook.js';
import { inspectPin } from './review.js';
import { compareTable } from './compare-table.js';
import { exchangePanel } from './exchange.js';

export function comparison(root, packet, state, { restore, labels, badge, draw, download, fail, native, imported }) {
  const find = selector => root.querySelector(selector);
  const action = key => find(`[data-pair="${key}"]`);
  const mm = v => v === null ? 'unknown' : v+' mm';
  const option = pin => labels.names[pin.option];
  const choiceLabel = {left:'Explore A',right:'Explore B',open:'Keep open'};
  const slots = () => state().pins.flatMap((raw,index)=>{
    try { return [{index,pin:inspectPin(packet,raw).pin}]; } catch { return []; }
  });
  root.innerHTML = `<div class="es-explore">
    <nav aria-label="Design explorer"><button data-pair="pair">Compare pins</button><button data-pair="book">Notebook <span></span></button></nav>
    ${imported ? '<p class="es-help">Local file · Read only. No questions or notes have been added to this review.</p>' : ''}
    <div data-pair="empty"><h3>Save two views to compare</h3><p>Pin a question about this view. Change a requirement, a design or the applied pull and pin a second question.</p>
      <button type="button" data-do="firstPin">Pin this view →</button></div>
    <div data-pair="compare">
      <div class="es-pickers"><label><b>A</b><select aria-label="Pin A"></select></label>
        <button data-pair="swap" aria-label="Swap A and B" title="Swap A and B">⇄</button>
        <label><b>B</b><select aria-label="Pin B"></select></label></div>
      <div class="es-change" role="status"><strong></strong><span></span></div>
      <div class="es-sides">${['A','B'].map(side=>`<article>
        <header><strong></strong><div></div></header><svg viewBox="111 56 548 310" aria-hidden="true" class="es-machine"></svg>
        <p></p><details><summary>Question</summary><p></p></details>
        <button data-pair="${side}">Restore ${side} →</button></article>`).join('')}</div>
      <div class="es-pair-tools"><button data-pair="fields" aria-pressed="false">Changes only</button>
        <button data-pair="download">Download brief</button><button data-pair="write">Add note</button></div>
      <div data-handoff></div>
      <div class="es-diff"></div>
      <p class="es-help">At each design’s own stop · Planar statics only. Highlighted rows differ. A comparison is not a physical test or approval.</p>
      <p class="es-help">The brief includes both questions and notes for this A/B order. Open it with <b>Open file</b>.</p>
    </div>
    <form hidden><h3></h3><p class="es-help"></p>
      <label>Next direction<select name="choice">${Object.entries(choiceLabel).map(([v,s])=>`<option value="${v}">${s}</option>`).join('')}</select></label>
      <label>Reason or open question<textarea rows="3" maxlength="960" required placeholder="Which requirement matters? What still needs checking?"></textarea></label>
      <div class="es-pair-tools"><button type="button" data-pair="discard">Discard</button><button type="submit" data-pair="save">Save note</button></div>
    </form>
    <div class="es-notes" hidden></div><small class="es-note-state" role="status"></small>
  </div>`;
  const [left,right] = root.querySelectorAll('.es-pickers select');
  const form = find('form'), field = find('textarea'), book = find('.es-notes');
  let tab = 'pair', current, draft, saving = false;
  const on = (key,fn) => { action(key).onclick = () => { try { fn(); } catch (error) { fail(error); } }; };
  const notice = message => { find('.es-note-state').textContent = message; };
  function show(which) {
    tab = which;
    for (const name of ['pair','book']) action(name).setAttribute('aria-pressed',which===name);
    book.hidden = which!=='book';
    action('empty').hidden = which!=='pair' || !!current;
    action('compare').hidden = which!=='pair' || !current;
    form.hidden = which!=='write';
    action('pair').disabled = action('book').disabled = which==='write';
    root.closest('dialog').scrollTop = 0;
    notice('');
  }
  function describe({a,b,sameRun}) {
    const first = a.pin, second = b.pin;
    const changes = [];
    if (first.option!==second.option) changes.push(`${option(first)} → ${option(second)}`);
    if (!sameRun) changes.push(`Pull: ${labels.forceText(a.force_n)} → ${labels.forceText(b.force_n)} N`);
    if (first.reach_mm!==second.reach_mm) changes.push(`Reach: ${mm(first.reach_mm)} → ${mm(second.reach_mm)}`);
    if (first.shelf_mm!==second.shelf_mm) changes.push(`Shelf: ${mm(first.shelf_mm)} → ${mm(second.shelf_mm)}`);
    find('.es-change strong').textContent = changes.join(' · ') || 'Same design, pull and requirements';
    const result = a.verdict===b.verdict ? 'Same verdict.' : 'Verdict changed.';
    find('.es-change span').textContent = !sameRun ? `Different load samples. ${result}` :
      first.option!==second.option ? `Same pull, different designs at their own stops. ${result}` :
      `Same calculation: ${a.travel_mm} mm travel, ${labels.reserve(a.reserve_nmm)} N·mm lift reserve. ${result}`;
  }
  const clearHandoff = !imported && state().exchange && exchangePanel(find('[data-handoff]'),async op=>{
    const {i:left,j:right} = current;
    exact();
    const {pins,notes,exchange} = state();
    const raw = comparisonBrief(packet,pins,notes,left,right);
    const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw));
    const digest = Array.from(new Uint8Array(bytes), n=>n.toString(16).padStart(2,'0')).join('');
    if (!exchange || current.i!==left || current.j!==right || !root.isConnected || !state().exchange)
      throw Error('Reopen the original comparison.');
    return state().exchange({op,left,right,digest});
  });
  function select(i,j) {
    if (clearHandoff) clearHandoff();
    const {pins} = state();
    const pair = comparePins(packet,pins,i,j);
    current = {i,j,raw:[pins[i],pins[j]],pair};
    left.value = String(i); right.value = String(j);
    for (const [picker,other] of [[left,j],[right,i]]) for (const item of picker.options) item.disabled = Number(item.value)===other;
    describe(pair);
    root.querySelectorAll('.es-sides article').forEach((card,n)=>{
      const f = n ? pair.b : pair.a;
      card.querySelector('strong').textContent = option(f.pin);
      card.querySelector('header div').innerHTML = badge(f.verdict);
      card.querySelector('p').textContent = f.reason;
      card.querySelector('details').open = false;
      card.querySelector('details p').textContent = f.pin.question;
      draw(card.querySelector('svg.es-machine'),f.pin,'pair-'+n+'-');
    });
    compareTable(find('.es-diff'),pair,labels);
    const identical = !find('tr[data-changed=true]');
    action('fields').disabled = identical;
    filter(!identical && action('fields').getAttribute('aria-pressed')==='true');
  }
  function filter(changes) {
    action('fields').setAttribute('aria-pressed',changes);
    find('.es-diff').classList.toggle('es-diff-only',changes);
  }
  function exact() {
    const {pins} = state();
    if (!current || current.raw[0]!==pins[current.i] || current.raw[1]!==pins[current.j]) throw Error('Reopen the original pins.');
    return comparePins(packet,pins,current.i,current.j);
  }
  function history(rows) {
    book.replaceChildren();
    const hint = document.createElement('p');
    hint.className = 'es-help';
    hint.textContent = !rows ? 'Saved notes cannot be verified. Preserve the original review.' :
      rows.length ? 'Newest first · These notes record directions to explore, not approvals.' : 'No notes yet. Compare two pins and add a reason or open question.';
    book.append(hint);
    if (!rows) return;
    for (const raw of rows.slice().reverse()) {
      const note = JSON.parse(raw);
      const item = document.createElement('article');
      item.innerHTML = '<strong></strong><p></p><button>Open pair →</button>';
      const {left:i,right:j} = note;
      item.querySelector('strong').textContent = `A #${i+1} · B #${j+1}  /  ${choiceLabel[note.choice]}`;
      item.querySelector('p').textContent = note.note;
      item.querySelector('button').onclick = ()=>{
        try { noteRow(packet,state().pins,note); select(i,j); show('pair'); } catch (error) { fail(error); }
      };
      book.append(item);
    }
  }
  let previousNotes;
  function update() {
    const {pins,notes,save} = state();
    if (clearHandoff && previousNotes !== notes.length) clearHandoff();
    previousNotes = notes.length;
    const available = slots();
    for (const picker of [left,right]) {
      if (picker.options.length!==available.length) {
        const previous = picker.value;
        picker.replaceChildren(...available.map(({index,pin})=>new Option(`#${index+1} · ${option(pin)} · ${pin.question}`,String(index))));
        picker.value = previous;
        if (current) for (const item of picker.options) item.disabled = Number(item.value)===(picker===left ? current.j : current.i);
      }
    }
    if (!current && available.length>1) select(available[0].index,available[1].index);
    const valid = notesIntact(packet,pins,notes);
    action('book').querySelector('span').textContent = valid ? notes.length : '!';
    action('write').hidden = !save;
    action('write').disabled = !valid || notes.length>=32;
    action('save').disabled = !valid || !save || saving;
    action('discard').disabled = saving;
    field.disabled = form.querySelector('select').disabled = saving;
    if (tab==='write' && !save) notice('Read only. Your draft has not been shared.');
    action('empty').querySelector('button').hidden = !save;
    if (tab==='pair') { action('empty').hidden = !!current; action('compare').hidden = !current; }
    history(valid ? notes : null);
  }
  left.onchange = right.onchange = ()=>{
    try { select(Number(left.value),Number(right.value)); } catch (error) { fail(error); }
  };
  on('swap',()=>select(current.j,current.i));
  on('fields',()=>filter(action('fields').getAttribute('aria-pressed')!=='true'));
  on('pair',()=>show('pair')); on('book',()=>show('book'));
  for (const [n,key] of ['A','B'].entries()) on(key,()=>{ exact(); restore(current.raw[n]); });
  on('download',()=>{
    exact();
    const {pins,notes} = state();
    download(comparisonBrief(packet,pins,notes,current.i,current.j),'caddy-comparison.json');
  });
  on('write',()=>{
    const {a,b} = exact();
    draft = {left:current.i,right:current.j,leftCase:a.pin.case_sha256,rightCase:b.pin.case_sha256};
    form.querySelector('h3').textContent = `A #${current.i+1}: ${option(a.pin)} · B #${current.j+1}: ${option(b.pin)}`;
    form.querySelector('p').textContent = find('.es-change strong').textContent + (native ? ' · Shared with readers. Saved notes cannot be edited.' : ' · Temporary until reload.');
    form.querySelector('select').value='open'; field.value=''; show('write'); field.focus();
  });
  on('discard',()=>{ draft=null; show('pair'); });
  form.onsubmit = async event=>{
    event.preventDefault();
    const {save,pins} = state();
    if (!save || !draft || saving) return;
    try {
      exact();
      const input = {...draft,choice:form.querySelector('select').value,note:field.value};
      noteRow(packet,pins,input);
      saving=true; update();
      await save(input);
      if (form.isConnected) { draft=null; show('book'); notice('Note saved. Neither view was changed.'); }
    } catch (error) { if (form.isConnected) fail(error); }
    finally { saving=false; if (form.isConnected) update(); }
  };
  update(); show('pair');
  return update;
}
