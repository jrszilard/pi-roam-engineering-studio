import { checks, recordedPlan, matchesReceipt } from './jobs.js';
import { tasks } from './routing.js';

// A recovered claim is evidence that the job was reserved, not evidence of either completion or cancellation.
export function jobStatus(row,facts,boot) {
  if (!facts || !Object.hasOwn(checks,row.kind) || row.binding!==facts.pin.case_sha256) return 'Needs review';
  if (row.status==='BUSY') return row.blockedBy==='checkout' ? 'Checkout busy' : 'Worker busy';
  if (row.status==='INTERRUPTED') return 'Interrupted';
  if (row.status==='STALE') return 'Settings changed';
  if (row.status==='CANCELLED') return 'Cancelled';
  if (row.status==='QUEUED' || row.status==='RUNNING') {
    if (row.boot!==boot) return 'Needs review';
    return row.status==='QUEUED' ? 'Queued' : 'Running';
  }
  if (row.status!=='DONE') return 'Not verified';
  try {
    return matchesReceipt(recordedPlan(row,facts),row.digest,row.receipt) ? 'Verified' : 'Not verified';
  } catch { return 'Needs review'; }
}

export function historyView(root,pins,rows,boot,open,acknowledge,onError) {
  root.replaceChildren();
  const summary = document.createElement('p');
  summary.className='es-help';
  const baseSummary=rows.length ? 'Newest first · Open a check to see its original limits and evidence.' :
    'No checks yet. Start from a pinned view. Saving a question does not run a check.';
  summary.textContent=baseSummary;
  const filters=document.createElement('div');
  filters.className='es-filters';
  filters.setAttribute('role','group');
  filters.setAttribute('aria-label','Filter activity');
  root.append(filters,summary);
  const articles=[];
  for (const row of rows.slice().reverse()) {
    const pin=pins[row.index];
    const status=jobStatus(row,pin?.facts,boot);
    const item=document.createElement('article');
    item.dataset.state=status;
    item.innerHTML='<div><small></small><strong></strong><span></span></div><div><b></b><button type="button">Open check</button></div>';
    const find = selector=>item.querySelector(selector);
    const time = row.queuedAt ? new Date(row.queuedAt).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}) : 'Earlier';
    const known = !!pin && Object.hasOwn(checks,row.kind);
    find('small').textContent=time+' · '+(known?tasks[row.kind].team:'Unavailable')+' · Pin #'+(row.index+1);
    find('strong').textContent=known?checks[row.kind].title:'Original check unavailable';
    find('span').textContent=pin?.label ?? 'Original case unavailable';
    if (status==='Verified') {
      const evidence = document.createElement('small');
      evidence.textContent = row.receipt.actualModel+' · '+row.receipt.elapsedSec+' s · '+row.receipt.turns+' turns · Exit 0';
      find('div').append(evidence);
    }
    find('b').textContent=status;
    find('button').hidden=!known;
    find('button').onclick=()=>open(row);
    if (status==='Needs review' && row.boot!==boot && ['QUEUED','RUNNING'].includes(row.status)) {
      const note=document.createElement('p');
      note.textContent='Last seen '+row.status.toLowerCase()+'. Outcome unknown. Acknowledging will not retry or mark this check as successful.';
      if (acknowledge) {
        const button=document.createElement('button');
        button.textContent='Acknowledge interruption';
        button.onclick=async ()=>{
          if (!item.isConnected) return;
          button.disabled=true;
          const {index,kind,digest,boot:prior}=row;
          try { await acknowledge({index,kind,digest,boot:prior}); }
          catch (error) { button.disabled=false; onError(error); }
        };
        note.append(button);
      }
      item.append(note);
    }
    root.append(item);
    articles.push(item);
  }
  const matchers={
    all:()=>true,
    active:state=>state==='Queued'||state==='Running',
    verified:state=>state==='Verified',
    other:state=>state!=='Verified'&&state!=='Queued'&&state!=='Running'
  };
  const counts={all:0,active:0,verified:0,other:0};
  for (const item of articles) {
    const state=item.dataset.state;
    counts.all++;
    if (matchers.active(state)) counts.active++;
    else if (matchers.verified(state)) counts.verified++;
    else counts.other++;
  }
  const buttons=[];
  const applyFilter=key=>{
    root.dataset.filter=key;
    let visible=0;
    for (const item of articles) {
      const show=matchers[key](item.dataset.state);
      item.hidden=!show;
      if (show) visible++;
    }
    for (const button of buttons) button.setAttribute('aria-pressed',String(button.dataset.filter===key));
    summary.textContent=(!rows.length||visible) ? baseSummary : 'No checks match this filter.';
  };
  for (const [key,label] of [['all','All'],['active','Active'],['verified','Verified'],['other','Unverified']]) {
    const button=document.createElement('button');
    button.type='button';
    button.dataset.filter=key;
    button.textContent=label+' ('+counts[key]+')';
    button.setAttribute('aria-pressed','false');
    button.onclick=()=>applyFilter(key);
    filters.append(button);
    buttons.push(button);
  }
  applyFilter(Object.hasOwn(counts,root.dataset.filter) ? root.dataset.filter : 'all');
}
