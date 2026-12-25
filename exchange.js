// Owner-only comparison handoff for the Design Explorer. Pure DOM: no storage, no network, no model calls.
// Buttons only queue read-only requests that Terminal Pi runs separately; nothing here executes or edits files.

export function exchangePanel(root, run) {
  const el = (tag, cls) => { const n = document.createElement(tag); if (cls) n.className = cls; return n; };
  const box = el('details', 'es-exchange');
  const summary = el('summary');
  summary.textContent = 'Continue in Pi';
  const help = el('p', 'es-help');
  help.textContent = 'Refresh checks this exact pair in project memory, local model status and worker results. ' +
    'Save includes both questions and this pair’s notes. Worker requests send only case references. Ask Terminal Pi to run them separately. No automatic inference or edits.';
  const tools = el('div', 'es-pair-tools');
  const status = el('pre', 'es-help');
  status.setAttribute('role', 'status');
  const buttons = [
    ['status', 'Refresh'],
    ['share', 'Save to project memory'],
    ['scout', 'Request Code Team'],
    ['research_audit', 'Request CAD review'],
  ].map(([op, label]) => {
    const b = el('button');
    b.type = 'button';
    b.dataset.exchange = op;
    b.textContent = label;
    tools.append(b);
    return b;
  });
  box.append(summary, help, tools, status);
  root.append(box);
  let busy = false, generation = 0;
  const controls = on => buttons.forEach(b => { b.disabled = on; });
  for (const b of buttons) b.onclick = async () => {
    if (busy) return;
    const gen = generation;
    busy = true;
    controls(true);
    status.textContent = 'Checking the selected pair…';
    try {
      const answer = await run(b.dataset.exchange);
      if (gen === generation) status.textContent = String(answer);
    } catch (error) {
      if (gen === generation) status.textContent = `Request failed: ${error && error.message ? error.message : error}`;
    } finally {
      if (gen === generation) {
        busy = false;
        controls(false);
        if (status.isConnected && box.open) status.scrollIntoView({block:'nearest'});
      }
    }
  };
  return function reset() {
    generation += 1;
    busy = false;
    controls(false);
    status.textContent = '';
  };
}