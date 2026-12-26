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
  let selectedPart = activeScene.parts[0]?.id || null;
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
  sub.className = 'es-help';
  sub.textContent = activeScene.question || `Custom 3D assembly (${activeScene.parts.length} parts · ${activeScene.units}). Orbit, play motion, and click Markup to annotate areas in 3D.`;
  titleBox.append(h2, sub);

  const actions = document.createElement('div');
  actions.className = 'es-actions';
  const benchBtn = document.createElement('button');
  benchBtn.type = 'button';
  benchBtn.textContent = 'Testing';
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
  head.append(titleBox, actions);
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
  modeInfo.innerHTML = '<b>3D Motion &amp; Markup</b> <span class="es-fade">/</span> <span>Click part to inspect · Play motion below</span>';
  const barBtns = document.createElement('div');
  const markBtn = document.createElement('button');
  markBtn.type = 'button';
  markBtn.dataset.sceneMarkup = '1';
  markBtn.textContent = 'Markup 3D';
  barBtns.append(markBtn);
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

  // Right: Deterministic checks & Chat workflow card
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
  const tipTitle = document.createElement('strong');
  tipTitle.textContent = 'Iterate with Chat';
  const tipBody = document.createElement('p');
  tipBody.className = 'es-help';
  tipBody.textContent = 'Click Markup 3D to pin or box issues directly on this 3D model, then click Send to chat to have your active model propose changes or publish revision r2.';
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
  tip.append(tipTitle, tipBody, tipBtns);
  right.append(tip);

  const srcMeta = document.createElement('p');
  srcMeta.className = 'es-mono-note';
  srcMeta.textContent = `Snapshot: ${key} · Source: ${activeScene.source?.kind || 'chat'}${activeScene.source?.ref ? ' · ' + activeScene.source.ref : ''} · Visual CAD screen only; physical print approval stays separate.`;
  right.append(srcMeta);

  grid.append(left, right);
  wrap.append(grid);
  container.append(wrap);

  function sceneMarkups() {
    const all = opts.getMarkups ? opts.getMarkups() : [];
    return all.filter(item => item.markup.space === '3d' && item.markup.scene === key);
  }

  function updateRole() {
    const part = activeScene.parts.find(p => p.id === selectedPart) || activeScene.parts[0];
    if (!part) { roleLine.textContent = ''; return; }
    const motionTxt = part.motion
      ? (part.motion.kind === 'rotate'
        ? ` · Rotates ${part.motion.minDeg}°→${part.motion.maxDeg}°`
        : ` · Slides ${part.motion.min}→${part.motion.max} mm`)
      : ' · Fixed';
    roleLine.textContent = `${part.label}${motionTxt}${part.role ? ' — ' + part.role : ''}`;
  }

  function renderCalloutsList() {
    const items = sceneMarkups();
    markBtn.setAttribute('aria-pressed', String(markupMode));
    markBtn.textContent = items.length ? `Markup 3D · ${items.length}` : 'Markup 3D';
    hint.hidden = !markupMode;
    calloutsBox.replaceChildren();
    const cHead = document.createElement('div');
    cHead.className = 'es-callouts-head';
    const st = document.createElement('strong');
    st.textContent = items.length ? `3D markups on ${activeScene.title} (${items.length})` : '3D Markups';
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
      p.textContent = 'Turn on Markup 3D above, then click any part to pin an exact 3D point or drag to box an area.';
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
    calloutsBox.hidden = tip.hidden = roleLine.hidden = locked;
    rh.textContent = locked ? `Checks for ${key} · not the reference` : 'Checks · selected snapshot';
    modeInfo.textContent = locked ? (mode === 'overlay' ? 'Overlay · read only' : 'Earlier snapshot · read only') : '3D motion & markup';
    viewer.compare(mode,prior,delta);
  }
  function syncHistory(book,item) {
    if (!item) return;
    comparison.replaceChildren();
    show('current');
    renderCompare(comparison,{book,active:item,open:opts.onOpen,compare:show,marks:opts.getMarkups?.() || []});
  }
  refresh();
  viewer.restorePose(opts.pose);
  syncHistory(opts.book,opts.item);
  return {
    refresh, syncHistory,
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
