// Workspace view for any custom workshop-scene/1 3D model created from Chat or imported via JSON.
// Supports interactive 3D orbit, animated kinematics, explode view, 3D click/drag-box markups,
// deterministic check cards, bench handoff, and chat markup summary copy.
import { renderCompare } from './evolution-panel.js';
import { createScene3D } from './view3d.js';

export function renderScenePanel(container, opts) {
  const activeScene = opts.scene;
  let markupMode = false;
  const key = opts.item?.key ?? activeScene.id;
  const snapshotScene = opts.item ? {...activeScene,id:key} : activeScene;
  let showing = 'current';
  let selectedPart = null;
  let selectedMarkupId = null;
  let viewer = null;

  container.replaceChildren();
  const wrap = document.createElement('div');
  wrap.className = 'es-r2-wrap es-scene-wrap';

  const head = document.createElement('div');
  head.className = 'es-r2-head';
  const titleBox = document.createElement('div');
  const h2 = document.createElement('h2');
  h2.textContent = `${activeScene.title} `;
  const revTag = document.createElement('small');
  revTag.textContent = activeScene.revision;
  h2.append(revTag);
  const sub = document.createElement('p');
  sub.textContent = activeScene.question || '';
  sub.hidden = !activeScene.question;
  sub.className = 'es-model-question';
  titleBox.append(h2);

  const actions = document.createElement('div');
  actions.className = 'es-actions';
  const benchBtn = document.createElement('button');
  benchBtn.type = 'button';
  benchBtn.textContent = 'Open Bench';
  benchBtn.onclick = () => opts.onOpenBench?.(activeScene);
  const dlBtn = document.createElement('button');
  dlBtn.type = 'button';
  dlBtn.textContent = 'Download JSON';
  dlBtn.onclick = () => opts.onDownload?.(JSON.stringify(activeScene, null, 2), `${activeScene.id}-${activeScene.revision}.scene.json`);
  actions.append(benchBtn, dlBtn);
  if (opts.onRemoveScene) {
    const rmBtn = document.createElement('button');
    rmBtn.type = 'button';
    rmBtn.textContent = 'Remove';
    rmBtn.onclick = async () => {
      try {
        await opts.onRemoveScene(activeScene.id);
        opts.onNotify?.(`Removed ${activeScene.title}.`);
      } catch (e) { opts.onFail?.(e); }
    };
    actions.append(rmBtn);
  }
  // Keep warnings above the image. Counts describe checks, not a physical verdict.
  const inspect = document.createElement('details');
  inspect.className = 'es-model-details es-panel';
  const summary = document.createElement('summary');
  summary.textContent = 'Details · checks, drawing objects & source';
  const story = document.createElement('div');
  story.className = 'es-model-story';
  const objects = document.createElement('details');
  objects.className = 'es-model-objects';
  const objectLabel = document.createElement('summary');
  objectLabel.textContent = `Drawing objects (${activeScene.parts.length}) · select or hide`;
  objects.append(objectLabel);
  const exceptions = document.createElement('div');
  exceptions.className = 'es-model-flags';
  for (const [status, label] of [['fail', 'failed'], ['warn', 'warning']]) {
    const checks = (activeScene.checks || []).filter(c => c.status === status);
    if (!checks.length) continue;
    const jump = document.createElement('button');
    jump.type = 'button';
    jump.className = 'es-ev-flag';
    jump.textContent = `${checks.length} ${label}${status === 'warn' && checks.length !== 1 ? 's' : ''} · ${checks[0].label}`;
    jump.title = checks.map(c => c.label + ': ' + c.value).join(' · ');
    jump.onclick = () => {
      inspect.open = true;
      summary.focus();
      inspect.scrollIntoView?.({block:'nearest'});
    };
    exceptions.append(jump);
  }
  head.append(titleBox, exceptions);
  const comparison = document.createElement('div');
  comparison.className = 'es-ev-compare';
  wrap.append(head,comparison);

  const grid = document.createElement('div');
  grid.className = 'es-scene-grid';

  // Left: Interactive 3D Viewport + Markups
  const left = document.createElement('section');
  left.className = 'es-panel es-scene-stage-card';
  const bar = document.createElement('div');
  bar.className = 'es-tools';
  const modeInfo = document.createElement('span');
  const modeLabel = activeScene.motion ? 'Illustrated motion' : '3D model';
  modeInfo.textContent = modeLabel;
  const barBtns = document.createElement('div');
  const markBtn = document.createElement('button');
  markBtn.type = 'button';
  markBtn.dataset.sceneMarkup = '1';
  const detailBtn = document.createElement('button');
  detailBtn.type = 'button';
  detailBtn.textContent = 'Details ↓';
  detailBtn.setAttribute('aria-expanded', 'false');
  inspect.ontoggle = () => {
    detailBtn.textContent = inspect.open ? 'Details ↑' : 'Details ↓';
    detailBtn.setAttribute('aria-expanded', String(inspect.open));
  };
  detailBtn.onclick = () => {
    inspect.open = !inspect.open;
    if (!inspect.open) return;
    summary.focus();
    inspect.scrollIntoView?.({block:'start'});
  };
  barBtns.append(...(opts.reviewTools || []), markBtn, detailBtn);
  bar.append(modeInfo, barBtns);

  const hint = document.createElement('div');
  hint.className = 'es-markup-hint';
  hint.hidden = true;
  hint.textContent = '3D Markup ON: Click any part face to pin exact 3D mm point, or drag to box an area · Right/Middle/Ctrl-drag to pan · Shift-drag to orbit';

  const stage = document.createElement('div');
  stage.className = 'es-3d-stage es-3d-stage-tall';
  if (opts.onDropStl) {
    stage.addEventListener('dragover', e => { e.preventDefault(); });
    stage.addEventListener('drop', e => {
      e.preventDefault();
      if (e.dataTransfer?.files?.length) opts.onDropStl(e.dataTransfer.files).catch(err => opts.onFail?.(err));
    });
  }

  const roleLine = document.createElement('div');
  roleLine.className = 'es-scene-role';

  const calloutsBox = document.createElement('div');
  calloutsBox.className = 'es-callouts';

  left.append(bar, hint, stage, roleLine, calloutsBox);

  // Snapshot checks & provenance
  const right = document.createElement('section');
  right.className = 'es-panel es-r2-card';
  const rh = document.createElement('h3');
  rh.textContent = 'Checks · selected snapshot';
  right.append(rh);

  if (activeScene.checks?.length) {
    for (const c of activeScene.checks) {
      const card = document.createElement('div');
      card.className = 'es-check-card';
      card.dataset.result = c.status === 'pass' ? 'clear' : c.status === 'fail' ? 'risk' : 'unknown';
      const top = document.createElement('div');
      top.className = 'es-check-top';
      const l = document.createElement('strong');
      l.textContent = c.label;
      const b = document.createElement('span');
      b.className = 'es-check-badge';
      b.textContent = `${c.value} · ${c.status}`;
      top.append(l, b);
      card.append(top);
      if (c.note) {
        const p = document.createElement('p');
        p.className = 'es-help';
        p.textContent = c.note;
        card.append(p);
      }
      right.append(card);
    }
  } else {
    const p = document.createElement('p');
    p.className = 'es-help';
    p.textContent = 'No deterministic checks attached yet. Ask chat or run a Python check to add verified margins before printing.';
    right.append(p);
  }

  const tip = document.createElement('div');
  tip.className = 'es-scene-tip';
  const tipBtns = document.createElement('div');
  tipBtns.className = 'es-r2-pills';
  const sendMarksBtn = document.createElement('button');
  sendMarksBtn.type = 'button';
  sendMarksBtn.className = 'es-callout-send';
  sendMarksBtn.textContent = 'Send markups to chat';
  sendMarksBtn.hidden = !opts.onSendMarkups;
  sendMarksBtn.onclick = async () => {
    if (!sceneMarkups().length) { opts.onNotify?.('Add at least one 3D markup first.'); return; }
    sendMarksBtn.disabled = true;
    try { await opts.onSendMarkups(); } catch (e) { opts.onFail?.(e); } finally { sendMarksBtn.disabled = false; }
  };
  const copyMarksBtn = document.createElement('button');
  copyMarksBtn.type = 'button';
  copyMarksBtn.textContent = 'Copy markups';
  tipBtns.append(sendMarksBtn, copyMarksBtn);
  tip.append(tipBtns);
  left.append(tip);

  const srcMeta = document.createElement('p');
  srcMeta.className = 'es-mono-note';
  srcMeta.textContent = `Snapshot: ${key} · Source: ${activeScene.source?.kind || 'chat'}${activeScene.source?.ref ? ' · ' + activeScene.source.ref : ''} · Visual CAD screen only; physical print approval stays separate.`;
  right.append(srcMeta);

  grid.append(left);
  inspect.append(summary, story, right, objects, actions);
  wrap.append(grid, sub, inspect);
  container.append(wrap);

  function sceneMarkups() {
    const all = opts.getMarkups ? opts.getMarkups() : [];
    return all.filter(item => item.markup.space === '3d' && item.markup.scene === key);
  }

  function updateRole() {
    const part = activeScene.parts.find(p => p.id === selectedPart);
    roleLine.hidden = showing !== 'current' || !part;
    if (!part) { roleLine.replaceChildren(); return; }
    const motionTxt = part.motion
      ? (part.motion.kind === 'rotate'
        ? ` · Rotates ${part.motion.minDeg}°→${part.motion.maxDeg}°`
        : ` · Slides ${part.motion.min}→${part.motion.max} mm`)
      : ' · Fixed';
    roleLine.textContent = `${part.label}${motionTxt}${part.role ? ' — ' + part.role : ''}`;
    const clear = document.createElement('button');
    clear.type = 'button'; clear.textContent = '×'; clear.setAttribute('aria-label','Clear part selection');
    clear.onclick = () => { selectedPart = selectedMarkupId = null; refresh(); };
    roleLine.append(clear);
  }

  function renderCalloutsList() {
    const items = sceneMarkups();
    markBtn.setAttribute('aria-pressed', String(markupMode));
    markBtn.textContent = items.length ? `Mark · ${items.length}` : 'Mark';
    markBtn.title = 'Mark a point or area on this model';
    calloutsBox.hidden = showing !== 'current' || (!items.length && !markupMode);
    tip.hidden = showing !== 'current' || !items.length;
    hint.hidden = !markupMode;
    calloutsBox.replaceChildren();
    const cHead = document.createElement('div');
    cHead.className = 'es-callouts-head';
    const st = document.createElement('strong');
    st.textContent = items.length ? `Marks (${items.length})` : '3D Markups';
    cHead.append(st);
    if (markupMode) {
      const done = document.createElement('button');
      done.type = 'button';
      done.textContent = 'Done';
      done.onclick = () => toggleMarkup(false);
      cHead.append(done);
    }
    calloutsBox.append(cHead);
    if (!items.length) {
      const p = document.createElement('p');
      p.className = 'es-help';
      p.textContent = 'Click a face or drag to mark an area.';
      calloutsBox.append(p);
      return;
    }
    const list = document.createElement('div');
    list.className = 'es-callouts-list';
    for (const item of items) {
      const m = item.markup;
      const row = document.createElement('div');
      row.className = 'es-callout-row' + (m.id === selectedMarkupId ? ' is-selected' : '');
      const jump = document.createElement('button');
      jump.type = 'button';
      jump.className = 'es-callout-jump';
      const num = document.createElement('b');
      num.textContent = '#' + item.number;
      const note = document.createElement('em');
      note.textContent = m.note;
      const partName = activeScene.parts.find(p => p.id === m.part)?.label || m.part;
      const meta = document.createElement('span');
      meta.textContent = `${partName} · (${m.p3d[0]}, ${m.p3d[1]}, ${m.p3d[2]}) mm · ${Math.round(m.phase * 100)}%${m.kind === 'box' ? ' · 3D Box' : ''}`;
      jump.append(num, note, meta);
      jump.onclick = () => {
        selectedMarkupId = m.id;
        selectedPart = m.part;
        updateRole();
        viewer?.focusMarkup(m);
        renderCalloutsList();
      };
      row.append(jump);
      if (opts.onRemoveMarkup) {
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'es-callout-del';
        del.textContent = '×';
        del.setAttribute('aria-label', `Remove markup #${item.number}`);
        del.onclick = async () => {
          try { await opts.onRemoveMarkup(m.id); refresh(); }
          catch (e) { opts.onFail?.(e); }
        };
        row.append(del);
      }
      list.append(row);
    }
    calloutsBox.append(list);
  }

  function toggleMarkup(next) {
    if (showing !== 'current') return;
    markupMode = next !== undefined ? next : !markupMode;
    if (markupMode) viewer?.pause();
    viewer?.setMarkupMode(markupMode);
    renderCalloutsList();
  }

  markBtn.onclick = () => toggleMarkup();

  copyMarksBtn.onclick = async () => {
    const items = sceneMarkups();
    const lines = [
      `Please review my 3D markups on "${activeScene.title}" (snapshot ${key}, ${activeScene.revision}) and publish an updated workshop-scene/1 revision:`,
      ...(items.length ? items.map(it => {
        const m = it.markup;
        return `- #${it.number} [${m.kind.toUpperCase()}] part="${m.part}" at (${m.p3d.join(', ')}) mm (local ${m.local3d.join(', ')}) at ${Math.round(m.phase * 100)}% motion: ${m.note}`;
      }) : ['- (No markups pinned yet — call list-evolution to inspect this snapshot.)']),
    ];
    try {
      await navigator.clipboard?.writeText(lines.join('\n'));
      opts.onNotify?.('Copied 3D markup summary — paste into chat.');
    } catch {
      opts.onNotify?.('Tell chat: "Call list-markups and revise ' + activeScene.id + '".');
    }
  };

  viewer = createScene3D(stage, {
    compactCamera: true,
    onSelectPart(partId) {
      selectedPart = partId;
      updateRole();
    },
    onSelectMarkup(id) {
      selectedMarkupId = id;
      const found = sceneMarkups().find(it => it.markup.id === id);
      if (found) viewer?.focusMarkup(found.markup);
      renderCalloutsList();
    },
    onCreateMarkup(spec) {
      if (showing !== 'current') return;
      opts.onCreateMarkup?.({
        ...spec,
        option: 'custom',
        sample: 0,
        pinIndex: null,
        partLabel: activeScene.parts.find(p => p.id === spec.part)?.label || spec.part,
        sceneTitle: activeScene.title,
      });
    },
  });

  function refresh() {
    viewer.setScene(snapshotScene, {
      selectedPart,
      selectedMarkupId,
      markups: opts.getMarkups ? opts.getMarkups() : [],
      markupMode,
      labels: true,
    });
    updateRole();
    renderCalloutsList();
  }

  function show(mode, prior, delta) {
    showing = mode;
    const locked = mode !== 'current';
    if (locked && markupMode) { markupMode = false; renderCalloutsList(); }
    markBtn.disabled = benchBtn.disabled = dlBtn.disabled = locked;
    calloutsBox.hidden = locked || (!sceneMarkups().length && !markupMode);
    tip.hidden = locked || !sceneMarkups().length;
    roleLine.hidden = locked || !selectedPart;
    rh.textContent = locked ? `Checks for ${key} · not the reference` : 'Checks · selected snapshot';
    modeInfo.textContent = locked ? (mode === 'overlay' ? 'Overlay · read only' : 'Earlier snapshot · read only') : modeLabel;
    for (const el of opts.reviewTools || []) el.inert = locked;
    viewer.compare(mode,prior,delta);
  }
  function syncHistory(book,item) {
    if (!item) return;
    comparison.replaceChildren();
    story.replaceChildren();
    const notes = book.notes.filter(n => n.snapshot === item.key);
    if (notes.length) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = `${notes.length} note${notes.length===1?'':'s'} on this snapshot → Bench`;
      button.onclick = () => opts.onOpenBench?.();
      story.append(button);
    }
    for (const text of [item.change, item.why && `Why: ${item.why}`]) {
      if (!text) continue;
      const p = document.createElement('p');
      p.textContent = text;
      story.append(p);
    }
    show('current');
    renderCompare(comparison,{book,active:item,open:opts.onOpen,compare:show,bench:opts.onOpenBench,marks:opts.getMarkups?.() || []});
  }
  // The viewer owns these controls. Relocate rather than copying them, so hide/select
  // still update the original model and a render segment never counts as a plate part.
  objects.append(stage.querySelector('[data-3d=parts]'));
  refresh();
  viewer.restorePose(opts.pose);
  syncHistory(opts.book,opts.item);
  return {
    refresh, syncHistory,
    freeze: () => ({...viewer.freeze(), model:activeScene, snapshot:opts.item?.key}),
    pose: () => viewer?.pose(), pause: () => viewer?.pause(), resize: () => viewer?.resize(),
    focusMarkup(m) {
      selectedMarkupId = m.id;
      selectedPart = m.part;
      viewer?.focusMarkup(m);
      updateRole();
      renderCalloutsList();
    },
    destroy() {
      viewer?.destroy();
      viewer = null;
    },
  };
}
