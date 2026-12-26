// R3 Workshop Companion: mobile-first Bench Review panel (predicted vs measured,
// explicit file selection, bench-draft/1 export).
import { MAX_BENCH, inspectBench, makeBenchDraft, toBenchDraftJson } from './bench.js';

const BP_CONDITIONS = [
  ['pass', 'Pass'],
  ['tight', 'Tight'],
  ['loose', 'Loose'],
  ['fail', 'Fail'],
  ['unknown', 'Unknown'],
];

async function bpSha256Hex(buffer) {
  if (!globalThis.crypto?.subtle) return null;
  const hash = await crypto.subtle.digest('SHA-256', buffer);
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export function renderBenchPanel(container, {
  rows, activeFacts, snapshot, onAdd, onRemove, onDownload, onNotify, onFail,
}) {
  let condition = 'pass';
  let product = 'caddy';
  let revision = activeFacts.pin.revision;
  let cardSha = activeFacts.pin.case_sha256;
  let feature = `Rear foot pull check (${activeFacts.pin.option})`;
  let unit = 'N';
  let predicted = String(activeFacts.force_n);
  let measured = '';
  let words = '';
  let selectedMedia = [];
  let busy = false;
  if (snapshot) {
    product = 'custom'; revision = snapshot.length <= 40 ? snapshot : '';
    cardSha = null; feature = ''; predicted = ''; unit = 'mm'; condition = 'unknown';
  }

  const parsedRows = () => {
    const out = [];
    for (const raw of rows()) {
      try { out.push(inspectBench(raw)); } catch { /* ignore invalid */ }
    }
    return out;
  };

  function applyPreset(kind) {
    if (kind === 'caddy') {
      product = 'caddy';
      revision = activeFacts.pin.revision;
      cardSha = activeFacts.pin.case_sha256;
      feature = `At-stop pull (${activeFacts.pin.option} · ${activeFacts.travel_mm} mm)`;
      unit = 'N';
      predicted = String(activeFacts.force_n);
    } else if (kind === 'guide') {
      product = 'guide';
      revision = 'g1/k1';
      cardSha = null;
      feature = 'Left thrust face seated axial clearance';
      unit = 'mm';
      predicted = '0.50';
    } else {
      product = 'custom';
      revision = snapshot && snapshot.length <= 40 ? snapshot : 'v1';
      cardSha = null;
      feature = '';
      unit = 'mm';
      predicted = '';
    }
    draw();
  }

  function toggleMedia(file) {
    const exists = selectedMedia.some(m => m.name === file.name && m.sha256 === file.sha256);
    if (exists) {
      selectedMedia = selectedMedia.filter(m => !(m.name === file.name && m.sha256 === file.sha256));
    } else if (selectedMedia.length < 8) {
      selectedMedia = [...selectedMedia, { name: file.name, sha256: file.sha256 ?? null }];
    }
    draw();
  }

  function draw() {
    container.replaceChildren();
    const wrap = document.createElement('div');
    wrap.className = 'es-r2-wrap';

    const head = document.createElement('div');
    head.className = 'es-r2-head';
    const box = document.createElement('div');
    const h2 = document.createElement('h2');
    h2.textContent = 'Detailed measurements';
    const sub = document.createElement('p');
    sub.className = 'es-help';
    sub.textContent = 'Compare a measured value with your prediction. Saved drafts are visible to others with review access.';
    box.append(h2, sub);
    head.append(box);
    wrap.append(head);

    const guard = document.createElement('div');
    guard.className = 'es-r2-banner';
    guard.textContent = 'File names and available SHA-256 hashes are saved with the draft, not photo or video contents. This is not physical qualification.';
    wrap.append(guard);

    const grid = document.createElement('div');
    grid.className = 'es-r2-grid';

    // Left column: Capture form
    const formCard = document.createElement('section');
    formCard.className = 'es-panel es-r2-card';

    const fh = document.createElement('div');
    fh.className = 'es-bench-head';
    const ft = document.createElement('h3');
    ft.textContent = 'Record bench measurement';
    const presets = document.createElement('div');
    presets.className = 'es-r2-pills';
    for (const [k, label] of [['caddy', 'Active Caddy'], ['guide', 'Cord guide k1'], ['custom', 'Custom part']]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-pressed', String(product === k));
      b.textContent = label;
      b.onclick = () => applyPreset(k);
      presets.append(b);
    }
    fh.append(ft, presets);
    formCard.append(fh);

    const identity = document.createElement('p');
    identity.className = 'es-mono-note';
    identity.textContent = cardSha
      ? `Bound card SHA-256: ${cardSha.slice(0, 16)}… · ${product} (${revision})`
      : `Unassigned draft (${product} · ${revision}) — verify exact workshop build before qualifying.`;
    formCard.append(identity);

    const fields = document.createElement('div');
    fields.className = 'es-bench-form';

    const makeField = (labelText, el) => {
      const wrapL = document.createElement('label');
      wrapL.className = 'es-bench-label';
      const span = document.createElement('span');
      span.textContent = labelText;
      wrapL.append(span, el);
      return wrapL;
    };

    const revIn = document.createElement('input');
    revIn.name = 'revision'; revIn.value = revision; revIn.maxLength = 40;
    revIn.oninput = () => { revision = revIn.value; };

    const featIn = document.createElement('input');
    featIn.value = feature; featIn.maxLength = 80; featIn.placeholder = 'e.g. Seated axial clearance, rear foot pull';
    featIn.oninput = () => { feature = featIn.value; };

    const unitSel = document.createElement('select');
    for (const u of ['mm', 'N', 'N·mm']) {
      const o = document.createElement('option'); o.value = u; o.textContent = u;
      if (u === unit) o.selected = true;
      unitSel.append(o);
    }
    unitSel.onchange = () => { unit = unitSel.value; draw(); };

    const predIn = document.createElement('input');
    predIn.type = 'number'; predIn.step = '0.01'; predIn.value = predicted; predIn.placeholder = 'Optional';
    predIn.oninput = () => { predicted = predIn.value; updateDelta(); };

    const measIn = document.createElement('input');
    measIn.type = 'number'; measIn.step = '0.01'; measIn.value = measured; measIn.placeholder = 'Caliper / gauge reading';
    measIn.oninput = () => { measured = measIn.value; updateDelta(); };

    const deltaOut = document.createElement('div');
    deltaOut.className = 'es-bench-delta';
    const updateDelta = () => {
      const p = predicted === '' ? null : Number(predicted);
      const m = measured === '' ? null : Number(measured);
      if (p !== null && m !== null && Number.isFinite(p) && Number.isFinite(m)) {
        const d = Math.round((m - p) * 1000) / 1000;
        deltaOut.textContent = `Measured − Predicted: ${d >= 0 ? '+' : ''}${d} ${unit}`;
      } else {
        deltaOut.textContent = 'Enter both predicted and measured to see delta.';
      }
    };
    updateDelta();

    const row1 = document.createElement('div');
    row1.className = 'es-bench-row';
    row1.append(makeField('Revision / build', revIn), makeField('Unit', unitSel));

    const row2 = document.createElement('div');
    row2.className = 'es-bench-row';
    row2.append(makeField(`Predicted (${unit})`, predIn), makeField(`Measured (${unit})`, measIn));

    const condWrap = document.createElement('div');
    condWrap.className = 'es-bench-label';
    const condSpan = document.createElement('span');
    condSpan.textContent = 'Observed fit / condition';
    const condPills = document.createElement('div');
    condPills.className = 'es-r2-pills';
    for (const [k, lbl] of BP_CONDITIONS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.benchCond = k;
      b.setAttribute('aria-pressed', String(condition === k));
      b.textContent = lbl;
      b.onclick = () => { condition = k; draw(); };
      condPills.append(b);
    }
    condWrap.append(condSpan, condPills);

    const wordsIn = document.createElement('textarea');
    wordsIn.rows = 3; wordsIn.maxLength = 600; wordsIn.value = words;
    wordsIn.placeholder = 'Your verbatim bench words: gauge resolution, load state, what rubbed or lifted...';
    wordsIn.oninput = () => { words = wordsIn.value; };

    fields.append(row1, makeField('Feature checked', featIn), row2, deltaOut, condWrap, makeField('Verbatim bench words', wordsIn));
    formCard.append(fields);

    // Media attachments summary
    const mediaRow = document.createElement('div');
    mediaRow.className = 'es-bench-media';
    const fileInput = document.createElement('input');
    fileInput.type = 'file'; fileInput.hidden = true; fileInput.multiple = true;
    fileInput.accept = 'image/*,video/*';
    fileInput.onchange = async () => {
      for (const file of [...(fileInput.files || [])].slice(0, 8 - selectedMedia.length)) {
        const sha = file.size <= 25 * 1024 * 1024 ? await bpSha256Hex(await file.arrayBuffer()) : null;
        if (!selectedMedia.some(m => m.name === file.name && m.sha256 === sha)) {
          selectedMedia.push({ name: file.name, sha256: sha });
        }
      }
      fileInput.value = '';
      draw();
    };
    const attachBtn = document.createElement('button');
    attachBtn.type = 'button';
    attachBtn.className = 'es-callout-act';
    attachBtn.textContent = `Attach photo/file (${selectedMedia.length}/8)`;
    attachBtn.onclick = () => fileInput.click();

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.dataset.benchSave = '1';
    saveBtn.className = 'es-bench-submit';
    saveBtn.disabled = !onAdd || busy;
    saveBtn.textContent = onAdd ? 'Save bench draft' : 'Read-only review';
    saveBtn.onclick = async () => {
      if (!onAdd || busy) return;
      try {
        const draft = makeBenchDraft({
          id: 'b' + crypto.randomUUID().replaceAll('-', '').slice(0, 12),
          product,
          revision,
          card_sha256: cardSha,
          feature,
          unit,
          predicted: predicted === '' ? null : Number(predicted),
          measured: measured === '' ? null : Number(measured),
          condition,
          media: selectedMedia,
          words,
          recorded_at: new Date().toISOString().slice(0, 19) + 'Z',
        });
        busy = true; draw();
        await onAdd(draft);
        measured = ''; words = ''; selectedMedia = [];
        onNotify?.('Bench draft saved to review.');
      } catch (err) {
        onFail?.(err);
      } finally {
        busy = false; draw();
      }
    };
    mediaRow.append(fileInput, attachBtn, saveBtn);
    formCard.append(mediaRow);

    if (selectedMedia.length) {
      const chips = document.createElement('div');
      chips.className = 'es-bench-chips';
      for (const m of selectedMedia) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'es-chip';
        chip.textContent = `${m.name}${m.sha256 ? ` (${m.sha256.slice(0, 8)})` : ''} ×`;
        chip.onclick = () => toggleMedia(m);
        chips.append(chip);
      }
      formCard.append(chips);
    }

    // Right column: saved bench drafts
    const rightCol = document.createElement('div');
    rightCol.className = 'es-bench-right';

    const savedCard = document.createElement('section');
    savedCard.className = 'es-panel es-r2-card';
    const saved = parsedRows();
    const sh = document.createElement('h3');
    sh.textContent = `Saved Bench Drafts (${saved.length}/${MAX_BENCH})`;
    savedCard.append(sh);

    if (!saved.length) {
      const empty = document.createElement('p');
      empty.className = 'es-help';
      empty.textContent = 'No bench captures on this review yet. Record a measurement on the left to compare against predictions and share with the chat agent.';
      savedCard.append(empty);
    } else {
      for (const item of [...saved].reverse()) {
        const e = item.entry;
        const card = document.createElement('div');
        card.className = 'es-check-card';
        card.dataset.result = e.condition === 'fail' ? 'risk' : e.condition === 'tight' || e.condition === 'loose' || e.condition === 'unknown' ? 'unknown' : 'clear';
        const top = document.createElement('div');
        top.className = 'es-check-top';
        const title = document.createElement('strong');
        title.textContent = `${e.product} ${e.revision} · ${e.feature}`;
        const badge = document.createElement('span');
        badge.className = 'es-check-badge';
        badge.textContent = e.condition;
        top.append(title, badge);

        const nums = document.createElement('div');
        nums.className = 'es-check-meta';
        nums.textContent = e.measured !== null
          ? `Measured: ${e.measured} ${e.unit}` + (e.predicted !== null ? ` · Predicted: ${e.predicted} ${e.unit} · Δ ${item.delta >= 0 ? '+' : ''}${item.delta} ${e.unit}` : '')
          : 'No numeric reading recorded';

        const quote = document.createElement('p');
        quote.className = 'es-help';
        quote.textContent = `"${e.words}"`;

        const acts = document.createElement('div');
        acts.className = 'es-bench-acts';
        const dlBtn = document.createElement('button');
        dlBtn.type = 'button';
        dlBtn.className = 'es-callout-act';
        dlBtn.textContent = 'Download bench-draft/1';
        dlBtn.onclick = () => onDownload?.(toBenchDraftJson(e), `bench-draft-${e.id}.json`);
        acts.append(dlBtn);
        if (onRemove) {
          const del = document.createElement('button');
          del.type = 'button';
          del.className = 'es-callout-del';
          del.setAttribute('aria-label', `Remove bench draft ${e.id}`);
          del.textContent = '×';
          del.onclick = () => onRemove(e.id).catch(onFail);
          acts.append(del);
        }

        card.append(top, nums, quote);
        if (e.media.length) {
          const mm = document.createElement('div');
          mm.className = 'es-mono-note';
          mm.textContent = 'Photos: ' + e.media.map(m => m.sha256 ? `${m.name} [${m.sha256.slice(0, 8)}]` : m.name).join(', ');
          card.append(mm);
        }
        card.append(acts);
        savedCard.append(card);
      }
    }

    rightCol.append(savedCard);
    grid.append(formCard, rightCol);
    wrap.append(grid);
    container.append(wrap);
  }

  draw();
  return { refresh: draw };
}
