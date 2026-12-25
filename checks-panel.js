// Report only data supplied with the design. No repository, process or model access.
export function renderChecksPanel(container, { scene, onOpenMemory, onOpenSimulator }) {
  const element = (tag, cls, text) => {
    const el = document.createElement(tag);
    el.className = cls;
    if (text) el.textContent = text;
    return el;
  };
  const wrap = element('div', 'es-r2-wrap');
  const header = element('div', 'es-r2-head');
  header.append(element('h2', '', scene ? `Checks · ${scene.title}` : 'Design checks'));
  const actions = element('div', 'es-r2-pills');
  for (const [label, action] of [['Built-in lessons', onOpenMemory], ['Simulate task routing', onOpenSimulator]]) {
    const btn = element('button', '', label);
    btn.type = 'button';
    btn.onclick = action;
    actions.append(btn);
  }
  header.append(actions);
  wrap.append(header, element('p', 'es-help', scene
    ? 'Values come from the selected study or scene author. Studio does not verify these claims or approve a print.'
    : 'Open Design to compare option-specific results for this study.'));
  if (scene && !scene.checks?.length) wrap.append(element('p', 'es-help', 'This scene contains no checks.'));
  for (const check of scene?.checks ?? []) {
    const card = element('article', 'es-panel es-r2-card');
    const top = element('div', 'es-check-top');
    top.append(element('strong', '', check.label), element('span', 'es-check-badge', check.status));
    card.append(top, element('p', '', check.value));
    if (check.note) card.append(element('p', 'es-help', check.note));
    wrap.append(card);
  }
  container.replaceChildren(wrap);
}
