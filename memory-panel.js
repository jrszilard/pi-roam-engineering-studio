import { searchLessons } from './search.js';
import { toKbMarkdown } from './bench.js';

export function renderMemoryPanel(container, {
  getExportData, onOpenChecks, onDownload, onNotify, onFail,
}) {
  let query = '';

  function draw() {
    const hits = searchLessons(query);
    container.replaceChildren();
    const wrap = document.createElement('div');
    wrap.className = 'es-r2-wrap';

    const head = document.createElement('div');
    head.className = 'es-r2-head';
    const box = document.createElement('div');
    const h2 = document.createElement('h2');
    h2.textContent = 'Engineering Memory';
    const sub = document.createElement('p');
    sub.className = 'es-help';
    sub.textContent = 'Search the sample lessons included with Studio. Export the current review separately below.';
    box.append(h2, sub);

    const exportBar = document.createElement('div');
    exportBar.className = 'es-r2-pills';
    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.textContent = 'Copy KB Markdown';
    copyBtn.onclick = async () => {
      try {
        const md = toKbMarkdown(getExportData());
        await navigator.clipboard?.writeText(md);
        onNotify?.('Copied review summary as KB Markdown.');
      } catch (err) {
        onFail?.(err);
      }
    };
    const dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.textContent = 'Download KB .md';
    dlBtn.onclick = () => {
      const md = toKbMarkdown(getExportData());
      onDownload?.(md, `engineering-review-${new Date().toISOString().slice(0, 10)}.md`, 'text/markdown');
    };
    exportBar.append(copyBtn, dlBtn);
    if (onOpenChecks) {
      const checksBtn = document.createElement('button');
      checksBtn.type = 'button';
      checksBtn.textContent = 'Review checks →';
      checksBtn.onclick = () => onOpenChecks();
      exportBar.append(checksBtn);
    }
    head.append(box, exportBar);
    wrap.append(head);

    const searchCard = document.createElement('section');
    searchCard.className = 'es-panel es-r2-card';

    const quickRow = document.createElement('div');
    quickRow.className = 'es-mem-quick';
    const qLbl = document.createElement('span');
    qLbl.className = 'es-help';
    qLbl.textContent = 'Try searching:';
    quickRow.append(qLbl);
    for (const term of ['clearance', 'keeper revision', 'pivot', 'compartments']) {
      const qb = document.createElement('button');
      qb.type = 'button';
      qb.className = 'es-mem-chip';
      qb.textContent = term;
      qb.onclick = () => { query = term; draw(); };
      quickRow.append(qb);
    }

    const bar = document.createElement('form');
    bar.className = 'es-mem-bar';
    const input = document.createElement('input');
    input.type = 'search';
    input.value = query;
    input.placeholder = 'Search built-in lessons…';
    input.setAttribute('aria-label', 'Search engineering memory');
    input.oninput = () => { query = input.value; };
    const go = document.createElement('button');
    go.type = 'submit';
    go.className = 'es-bench-submit';
    go.textContent = 'Search';
    bar.onsubmit = e => { e.preventDefault(); draw(); };
    bar.append(input, go);

    searchCard.append(bar, quickRow);
    wrap.append(searchCard);

    const results = document.createElement('div');
    results.className = 'es-mem-grid';
    if (!hits.length) {
      const empty = document.createElement('section');
      empty.className = 'es-panel es-r2-card';
      empty.innerHTML = '<p class="es-help">No matching engineering records found. Try a broader query.</p>';
      results.append(empty);
    } else {
      for (const hit of hits) {
        const card = document.createElement('article');
        card.className = 'es-panel es-r2-card es-mem-hit';
        const top = document.createElement('div');
        top.className = 'es-check-top';
        const title = document.createElement('strong');
        title.textContent = hit.title;
        const badge = document.createElement('span');
        badge.className = 'es-check-badge';
        badge.dataset.layer = hit.layer;
        badge.textContent = 'Lesson';
        top.append(title, badge);

        const meta = document.createElement('div');
        meta.className = 'es-check-meta';
        meta.textContent = [hit.date, hit.scope, ...hit.tags].filter(Boolean).join(' · ');

        card.append(top, meta);
        if (hit.metrics) {
          const met = document.createElement('div');
          met.className = 'es-mem-metrics';
          met.textContent = hit.metrics;
          card.append(met);
        }
        const snip = document.createElement('p');
        snip.className = 'es-help';
        snip.textContent = hit.snippet;
        const src = document.createElement('div');
        src.className = 'es-mono-note';
        src.textContent = `Source: ${hit.source}${hit.historical ? ' · historical' : ''}`;
        card.append(snip, src);
        results.append(card);
      }
    }
    wrap.append(results);
    container.append(wrap);
  }

  draw();
}
