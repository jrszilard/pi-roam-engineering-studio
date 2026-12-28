// Plain DOM for the Roam and offline builds. No transcript scraping or model requests.
import { comparisonBlock, describeSnapshot, openIssues, sameProject, sceneDelta, storage } from './evolution.js';

function evEl(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}
function evButton(text, click, cls = '') {
  const el = evEl('button', cls, text);
  el.type = 'button'; el.onclick = click; return el;
}
function evSelect(label, pairs, value, change) {
  const el = evEl('select','es-ev-select');
  el.setAttribute('aria-label',label); el.title = label;
  for (const [id, text] of pairs) {
    const o = evEl('option','',text); o.value = id; el.append(o);
  }
  el.value = value;
  el.onchange = () => change(el.value);
  return el;
}
function evField(label, name, value, max, textarea = false) {
  const wrap = evEl('label','es-ev-field',label);
  const input = evEl(textarea ? 'textarea' : 'input');
  input.name = name; input.value = value; input.maxLength = max;
  wrap.append(input); return wrap;
}
const evStamp = i => [i.version, i.scene.revision, i.seq > 1 ? `#${i.seq}` : ''].filter(Boolean).join(' · ');
const evName = i => `${i.scene.title} · ${evStamp(i)}`;
const evGroup = i => i?.project ? `${i.project} / ${i.version}` : 'Ungrouped views';
const evHelp = text => evEl('p','es-help',text);
const evActions = () => evEl('div','es-r2-pills es-ev-actions');
const evSince = at => at ? new Date(at).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}) : 'Original';
function evHeader(title, summary) {
  const header = evEl('header','es-r2-head');
  const blurb = evEl('div'); blurb.append(evEl('h2','',title),evHelp(summary)); header.append(blurb); return header;
}
function evGroupBy(items, fn) {
  const groups = new Map();
  for (const i of items) {
    const name = fn(i);
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(i);
  }
  return groups;
}
function evDelta(container, previous, next) {
  const delta = sceneDelta(previous, next);
  const labels = new Map([...previous.parts,...next.parts].map(p=>[p.id,p.label]));
  for (const [tag, names] of [['Added',delta.added],['Removed',delta.removed],['Changed',delta.changed]]) {
    if (!names.length) continue;
    const line = evEl('p','es-ev-line');
    line.append(evEl('strong','',`${tag}  `), document.createTextNode(names.map(id=>labels.get(id)).join(', ')));
    container.append(line);
  }
  if (!delta.added.length && !delta.removed.length && !delta.changed.length) container.append(evHelp('Same part geometry and motion.'));
  for (const line of delta.details) container.append(evEl('p','es-ev-dimension',line));
}

// One project and design version can have several independent motion views.
export function renderViewPicker(container, {book, active, open, local, focus}) {
  container.replaceChildren();
  // A prior design version remains selectable even after its view has a newer publication.
  const choices = new Map();
  for (const item of book.items) {
    if (!book.latest.get(item.scene.id).archived) choices.set(JSON.stringify([item.scene.id,item.version]),item);
  }
  if (active) choices.set(JSON.stringify([active.scene.id,active.version]),active);
  const visible = [...choices.values()];
  const projects = evGroupBy(visible, item => item.project);
  const current = active ?? visible.at(-1);
  if (current) {
    const versions = evGroupBy(projects.get(current.project), item => item.version);
    const toOptions = groups => [...groups].map(([name]) => [name,name || 'Ungrouped views']);
    if (projects.size > 1 || current.project) container.append(evSelect('Project',toOptions(projects),current.project, name => open(projects.get(name).at(-1).key)));
    if (current.project) container.append(evSelect('Design version',toOptions(versions),current.version, version => { const options=versions.get(version); open((options.find(i=>i.scene.id===current.scene.id) ?? options[0]).key); }));
    const items = versions.get(current.version);
    const picker = evEl('div','es-ev-views');
    if (items.length > 3 || !active) {
      const choice = evSelect('Design view',[['','Select view…'],...items.map(i => [i.key,evName(i)])],active?.key ?? '',key => { if (key) open(key); });
      picker.append(choice);
    } else for (const i of items) {
      const prefix = i.scene.title.split(' | ')[0];
      const unique = items.filter(item=>item.scene.title.split(' | ')[0]===prefix).length === 1;
      const btn = evButton(unique && prefix ? prefix : i.scene.title,null,'es-product-scene');
      btn.setAttribute('aria-label',evName(i));
      btn.dataset.customScene = i.key;
      btn.setAttribute('aria-pressed',String(active === i));
      btn.title = evName(i);
      picker.append(btn);
    }
    container.append(picker);
  }
  if (storage(book).near) container.append(evEl('span','es-ev-flag','Near capacity · see History'));
  for (const sc of local.values()) {
    const btn = evButton(sc.title,null,'es-product-scene'); btn.dataset.customScene = sc.id;
    btn.setAttribute('aria-pressed',String(focus === sc.id)); container.append(btn);
  }
}

function evOrganizer(parent, state) {
  const {book, active, save, fail} = state;
  const form = evEl('form','es-panel es-r2-card es-ev-organizer');
  form.append(evEl('h3','','Organize snapshots'),evHelp('Check the views of one design version. This changes labels only, never the stored geometry.'));
  const grid = evEl('div','es-ev-fields');
  grid.append(evField('Project','project',active?.project || '',80),evField('Design version','version',active?.version || '',40),
    evField('What changed?','change',active?.change || '',480,true),evField('Why?','why',active?.why || '',480,true));
  const choices = evEl('div','es-ev-choices');
  const boxes = [];
  for (const item of book.items) {
    const label = evEl('label'); const box = evEl('input'); box.type = 'checkbox'; box.value = item.key; box.checked = item === active;
    label.append(box,document.createTextNode(`${evName(item)} · ${evGroup(item)}`)); choices.append(label); boxes.push(box);
  }
  const send = evButton('Save grouping',null,'es-ev-primary'); send.type = 'submit';
  const actions = evActions(); actions.append(send,evButton('Cancel',()=>form.remove()));
  form.append(grid,choices,actions);
  form.onsubmit = async event => {
    event.preventDefault(); send.disabled = true;
    try {
      const values = Object.fromEntries(new FormData(form));
      await save({action:'group', expected:book.events, keys:boxes.filter(b=>b.checked).map(b=>b.value), ...values});
      form.remove();
    } catch (err) { fail(err); } finally { send.disabled = false; }
  };
  parent.querySelector('.es-ev-organizer')?.remove();
  parent.firstElementChild.after(form);
  form.querySelector('input')?.focus();
}
export function renderEvolution(container, state) {
  const {book, active, open, save, questions, fail, download} = state;
  const wrap = evEl('div','es-r2-wrap es-evolution');
  const head = evHeader('History',`${book.latest.size} views · ${book.items.length} snapshots`);
  const actions = evActions();
  if (save && book.items.length) actions.append(evButton('Organize views',()=>evOrganizer(wrap,state),'es-ev-primary'));
  actions.append(evButton('Compare pinned questions',questions));
  head.append(actions); wrap.append(head);
  const usage = storage(book);
  if (usage.near) wrap.append(evEl('p','es-ev-issues',
    `${usage.views}/${usage.maxViews} views · ${usage.snapshots}/${usage.maxSnapshots} snapshots · ${usage.events}/${usage.maxEvents} events · ${(usage.bytes/1048576).toFixed(2)} of 3 MiB` +
    ' — Nearly full. Continue in a new Review. Archiving hides views but preserves their data.'));
  if (!book.items.length) wrap.append(evHelp('Publish or import a scene in Design. Each revision will be saved here. For the caddy example, compare pinned questions instead.'));
  const filters = evActions();
  const versions = evEl('div','es-ev-results');
  const feed = evEl('div','es-ev-results');
  const issues = openIssues(book);
  const groups = [['Versions',null],['Open issues',issues],['Notes',book.notes]];
  for (const [label,notes] of groups) {
    const button = evButton(notes?.length ? `${label} · ${notes.length}` : label, () => {
      for (const b of filters.children) b.setAttribute('aria-pressed',String(b === button));
      versions.hidden = !!notes;
      feed.replaceChildren();
      feed.hidden = !notes;
      if (!notes) return;
      if (!notes.length) feed.append(evHelp('Nothing recorded here.'));
      for (const n of [...notes].reverse()) feed.append(evNoteCard(book,n,open));
    });
    button.setAttribute('aria-pressed',String(!notes));
    filters.append(button);
  }
  feed.hidden = true;
  if (book.items.length) wrap.append(filters,versions,feed);
  const projects = evGroupBy([...book.items].reverse(),i => i.project);
  const order = [...projects.keys()].sort((a,b) => Number(b === active?.project) - Number(a === active?.project));
  for (const project of order) {
    const items = projects.get(project);
    const block = evEl('section','es-ev-track');
    const header = evEl('div','es-r2-head');
    header.append(evEl('h3','',project || 'Ungrouped views'));
    if (project) header.append(evButton('Export project notes', () => {
      const keys = new Set(items.map(i => i.key));
      download(JSON.stringify({project, snapshots:items.map(describeSnapshot), feedback:book.notes.filter(n=>keys.has(n.snapshot))},null,2),'project-notes.json');
    }));
    block.append(header);
    for (const [version, group] of evGroupBy(items, i => i.version)) {
      const node = evEl('details','es-ev-step es-panel es-r2-card');
      node.open = group.includes(active);
      if (node.open) node.classList.add('is-current');
      const pending = issues.filter(n => group.includes(book.byKey.get(n.snapshot)));
      const heading = evEl('summary','',version || 'Views without a version');
      heading.append(evEl('span','es-ev-meta',` · ${group.length} snapshot${group.length===1?'':'s'}`));
      if (pending.length) heading.append(evEl('span','es-ev-flag',`${pending.length} open`));
      node.append(heading);
      if (pending.length) node.append(evOpenList(pending,open,'in group'));
      const same = group.every(i=>i.change===group[0].change && i.why===group[0].why);
      const story = (where, i) => { if (i.change) where.append(evEl('p','es-ev-line',i.change)); if (i.why) where.append(evHelp(`Why: ${i.why}`)); };
      if (same) story(node,group[0]);
      for (const item of group) {
        const row = evEl('div','es-ev-entry');
        const links = evActions();
        const jump = evButton(evName(item),()=>open(item.key),'es-ev-jump'); jump.dataset.snapshot = item.key;
        jump.setAttribute('aria-pressed',String(active === item)); links.append(jump);
        const count = book.notes.filter(n => n.snapshot === item.key).length;
        const latest = book.latest.get(item.scene.id) === item;
        links.append(evEl('span','es-ev-meta',[evSince(item.at), count ? `${count} notes` : '', item.archived ? 'Archived' : latest ? 'Latest view' : 'Earlier view'].filter(Boolean).join(' · ')));
        if (latest && save) {
          const manage = evEl('details','es-manage');
          manage.append(evEl('summary','','Manage'),evButton(item.archived ? 'Restore' : 'Archive',async()=>{
            try { await save({action:item.archived ? 'restore' : 'archive',snapshot:item.key}); } catch(err){ fail(err); }
          }));
          links.append(manage);
        }
        row.append(links); if (!same) story(row,item);
        if (item.previous) {
          const prior = book.byKey.get(item.previous);
          const diff = evEl('details','es-ev-diff'); diff.append(evEl('summary','',`Changes from ${evName(prior)}`));
          evDelta(diff,prior.scene,item.scene); row.append(diff);
        }
        if (count) {
          const notes = evEl('details','es-ev-diff');
          notes.append(evEl('summary','',`Reports & notes (${count})`));
          for (const n of book.notes.filter(n=>n.snapshot===item.key)) notes.append(evNoteCard(book,n,open));
          row.append(notes);
        }
        node.append(row);
      }
      block.append(node);
    }
    versions.append(block);
  }
  container.replaceChildren(wrap);
}

function evNoteCard(book,n,open) {
  const card = evEl('article','es-panel es-r2-card es-ev-note');
  const row = evActions();
  row.append(evEl('strong','es-ev-version',`${n.id} · ${n.kind === 'test' ? 'Reported test' : n.kind}`),evEl('span','es-ev-meta',`${evSince(n.at)} · ${n.by}`),
    evButton(evName(book.byKey.get(n.snapshot)),()=>open(n.snapshot),'es-ev-jump'));
  card.append(row,evEl('blockquote','',n.words));
  for (const [label,value] of [['Observed',n.observed],['Issue',n.issue],['Hypothesis',n.hypothesis],['Proposed',n.proposed],['Evidence',n.evidence],['Retest',n.retestOf && `${n.retestOf} · ${n.outcome}`]]) {
    if (!value) continue;
    const line = evEl('p','es-ev-line'); line.append(evEl('strong','',`${label}: `),document.createTextNode(value)); card.append(line);
  }
  return card;
}
// A project can contain multiple versions. Keep unrelated issues out of a model's warnings.
function evVersionIssues(book, item) {
  return openIssues(book,item).filter(n => item.project ? n.version === item.version : n.snapshot === item.key);
}
function evOpenList(issues,open,scope) {
  const box = evEl('div','es-ev-issues');
  box.append(evEl('strong','',`${issues.length} open issue${issues.length===1?'':'s'} ${scope}`));
  for (const note of issues) box.append(evButton(`${note.id} · ${note.issue} ↗`,()=>open(note.snapshot),'es-ev-jump'));
  return box;
}
export function renderTesting(container,state) {
  const {book,active,save,open,fail,measurements} = state;
  const wrap = evEl('div','es-r2-wrap es-evolution');
  const notes = book.notes.filter(n => !active || sameProject(active,book.byKey.get(n.snapshot)));
  const head = evHeader('Bench',active ? `${evGroup(active)} · ${active.scene.title} · ${active.key}` : 'Review reports · select a saved design to target a test.');
  const actions = evActions();
  actions.append(evButton('Detailed measurements',measurements));
  if (active) actions.append(evButton(active.scene.motion ? '← Motion' : '← Model',state.design));
  head.append(actions); wrap.append(head);
  const issues = active ? evVersionIssues(book,active) : openIssues(book);
  const scope = !active ? 'in Review' : active.project ? `on ${active.version}` : 'on this snapshot';
  if (issues.length) wrap.append(evOpenList(issues,open,scope));
  const elsewhere = openIssues(book,active).filter(n => !issues.includes(n));
  if (elsewhere.length) {
    const prior = evEl('details','es-other-issues');
    prior.append(evEl('summary','',`Other revisions · ${elsewhere.length} unresolved`),evOpenList(elsewhere,open,'on other revisions'));
    wrap.append(prior);
  }
  wrap.append(evHelp(state.native ? 'Report a test in chat or here. Retests are not qualification.' : 'Offline example · edits last until reload.'));
  if (active && save) {
    const details = evEl('details','es-panel es-r2-card'); details.append(evEl('summary','','Add a note or report a retest here'));
    const form = evEl('form','es-ev-quick');
    const kind = evSelect('Note type',[['test','Reported test'],['idea','Idea'],['decision','Decision'],['constraint','Constraint']],'test',()=>draw());
    const input = evField('Your words','words','',1200,true);
    const issue = evField('Open issue (optional)','issue','',480);
    const proposal = evField('Proposed change (optional)','proposed','',480);
    const retest = evSelect('Retest issue',[['','Not a retest'], ...notes.filter(n=>n.issue).map(n=>[n.id,`${n.id} · ${n.issue}`])],'',()=>draw());
    const outcome = evSelect('Retest outcome',[['persists','Still present'],['reported-fixed','Reported fixed']],'persists',()=>{});
    function draw() { retest.hidden = kind.value !== 'test'; outcome.hidden = retest.hidden || !retest.value; input.querySelector('textarea').maxLength = outcome.hidden ? 1200 : 480; }
    const line = evActions(); line.append(kind,retest,outcome); draw();
    const send = evButton('Save note',null,'es-ev-primary'); send.type = 'submit';
    form.append(line,input,issue,proposal,send); details.append(form); wrap.append(details);
    form.onsubmit = async event => {
      event.preventDefault(); send.disabled = true;
      try {
        const fields = Object.fromEntries(new FormData(form));
        await save({action:'feedback',snapshot:active.key,kind:kind.value,...fields,
          ...(!outcome.hidden ? {retestOf:retest.value,outcome:outcome.value,observed:fields.words} : {})});
        form.reset(); details.open = false; draw();
      } catch(err) { fail(err); } finally { send.disabled=false; }
    };
  }
  const tests = notes.filter(n => n.kind === 'test' && (!active || n.snapshot === active.key));
  if (!tests.length) wrap.append(evHelp(active ? 'No test reported on this snapshot.' : 'No tests reported.'));
  for (const note of [...tests].reverse()) wrap.append(evNoteCard(book,note,open));
  const more = notes.filter(n => !tests.includes(n));
  if (more.length) {
    const other = evEl('details','es-r2-card es-panel');
    other.append(evEl('summary','',`Other reports & notes · ${active?.project || (active ? 'same view' : 'Review')} (${more.length})`));
    for (const note of more.reverse()) other.append(evNoteCard(book,note,open));
    wrap.append(other);
  }
  container.replaceChildren(wrap);
}
export function renderProjectKnowledge(container,{book,active,open}) {
  const wrap = evEl('div','es-r2-wrap es-evolution');
  const search = evEl('input','es-ev-search');
  search.type='search'; search.placeholder='Find a view, part, issue or note…';
  search.setAttribute('aria-label','Find in Review');
  const header = evActions();
  const scope = evSelect('Search scope',[['all','Whole Review'],...(active ? [['project',active.project || 'This view']] : [])],'all',()=>filter());
  const results = evEl('div','es-ev-results');
  const belongs = i => scope.value === 'all' || sameProject(active,i);
  const filter = () => {
    results.replaceChildren();
    const q = search.value.trim().toLowerCase();
    if (!q) { results.append(evHelp('Search saved snapshots and feedback. For lessons or exports, open Knowledge below.')); return; }
    const words = q.split(/\s+/);
    const matches = text => words.every(w=>text.toLowerCase().includes(w));
    const targets = new Set();
    for (const n of [...book.notes].reverse()) {
      const item = book.byKey.get(n.snapshot);
      if (!belongs(item) || !matches(JSON.stringify(n)+' '+evName(item))) continue;
      targets.add(item);
      results.append(evNoteCard(book,n,open));
    }
    // A later change can cite a report ID. Enter must land on the reported snapshot.
    const report = book.notes.find(n=>n.id.toLowerCase()===q);
    const rank = i => {
      if (i.key === report?.snapshot) return 0;
      if (i.key.toLowerCase() === q) return 1;
      const latest = book.latest.get(i.scene.id)===i;
      if (i.scene.title.split(' ')[0] === q) return latest ? 2 : 3;
      return latest ? 4 : 5;
    };
    for (const item of [...book.items].reverse().sort((a,b)=>rank(a)-rank(b))) {
      if (!belongs(item)) continue;
      const {scene} = item;
      const fields = [evName(item), item.project, item.key, item.change, item.why, scene.question, scene.motion?.label,
        ...scene.parts.flatMap(p=>[p.id,p.label,p.role])];
      if (!targets.has(item) && !matches(fields.join(' '))) continue;
      const label = [evName(item),item.project,item.key,item.archived ? 'Archived' : ''].filter(Boolean).join(' · ');
      const btn = evButton(label,()=>open(item.key),'es-ev-jump');
      btn.dataset.match = item.key;
      results.append(btn);
      if (item.change || item.why) results.append(evHelp([item.change,item.why].filter(Boolean).join(' · ')));
    }
    if (!results.childElementCount) results.append(evHelp('No matching views or notes.'));
  };
  search.oninput=filter;
  search.onkeydown=e=>{ if(e.key==='Enter') results.querySelector('[data-match]')?.click(); };
  header.append(search,scope);
  filter(); wrap.append(header,results); container.replaceChildren(wrap);
}

export function renderCompare(container,{book,active,compare,open,marks,bench}) {
  if (!active) return;
  const choices = book.items.filter(i => i.scene.id === active.scene.id && i.seq < active.seq).reverse();
  const head = book.latest.get(active.scene.id);
  const intro = evEl('div','es-ev-summary');
  if (head !== active) intro.append(evButton('Earlier snapshot · open latest →',()=>open(head.key),'es-ev-jump'));
  if (head.archived) intro.append(evEl('span','es-ev-flag','Archived · restore in History'));
  const issues = evVersionIssues(book,active);
  if (issues.length) {
    const scope = active.project ? active.version : 'this snapshot';
    const text = issues.map(n=>`${n.id} · ${n.issue}`).join(' · ');
    intro.append(evButton(`${scope} · ${text} → Bench`,bench,'es-ev-flag'));
  }
  if (intro.childElementCount) container.append(intro);
  const older = marks.filter(m => m.markup.space === '3d' && m.markup.scene !== active.key && book.byKey.get(m.markup.scene)?.scene.id === active.scene.id);
  if (older.length) {
    const previousMarks = evEl('details','es-ev-diff'); previousMarks.append(evEl('summary','',`Callouts on other revisions (${older.length})`));
    for (const {markup:m,number} of older) previousMarks.append(evButton(`#${number} · ${m.note}`,()=>open(m.scene),'es-ev-jump'));
    container.append(previousMarks);
  }
  if (!choices.length) return;
  let against = book.byKey.get(active.previous);
  const bar = evActions();
  const diff = evEl('details','es-ev-diff');
  const legend = evEl('p','es-ev-legend');
  const modes = [['current','Current'],['previous','Previous'],['overlay','Overlay']];
  const buttons = modes.map(([mode,label])=>{
    const b = evButton(label,()=>show(mode)); b.dataset.compareMode = mode; bar.append(b); return b;
  });
  const select = evSelect('Compare with',choices.map(i=>[i.key,evName(i)]),against.key,key=>{
    against=book.byKey.get(key); show('current');
  });
  bar.append(evEl('span','es-ev-meta','Compare with'),select);
  function show(mode) {
    const blocked = comparisonBlock(against.scene,active.scene);
    buttons.forEach((b,i)=>{
      b.disabled = Boolean(blocked) && i===2;
      b.setAttribute('aria-pressed',String(mode===modes[i][0]));
    });
    legend.hidden = mode==='current' && !blocked;
    legend.textContent = mode==='overlay' ? 'Green: added or changed  ·  Coral: earlier or removed  ·  Gray: unchanged. Same motion percentage, not a collision test.' :
      [mode==='previous' ? `Reference only: ${evName(against)}` : '',blocked ? `Overlay unavailable: ${blocked}` : ''].filter(Boolean).join(' · ');
    diff.replaceChildren(evEl('summary','',`Changes vs ${evName(against)}`));
    evDelta(diff,against.scene,active.scene);
    compare(mode,against.scene,sceneDelta(against.scene,active.scene));
  }
  container.append(bar,legend,diff); show('current');
}
