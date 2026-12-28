// R2 Design Explorer views: Cord guide (second product family with selective revision invalidation)
// and One drawer vs two (competing mechanism comparison from docs/caddy-compartments.yaml).
// All numbers come directly from the deterministic Python engine (catalog.js), never computed here.
import { createScene3D } from './view3d.js';
import { guideToScene, compartmentsToScene } from './scene.js';

const GUIDE_NAMES = {
  relief: 'Relief pocket',
  shoulder: 'Captive shoulder',
  snap: 'Snap-in keeper',
};

const COMPARTMENT_PRESETS = [
  ['Single vs Split (A1 / B1)', 'A1', 'B1'],
  ['Full pull vs Empty push (A2 / A3)', 'A2', 'A3'],
  ['Split full vs Empty return (B1 / B2)', 'B1', 'B2'],
  ['Rear frame vs Friction (B3 / B4)', 'B3', 'B4'],
  ['Parked load (C2 / C4)', 'C2', 'C4'],
  ['Both open control (C7 / C8)', 'C7', 'C8'],
];

function explorerFmt(n, digits = 2, suffix = '') {
  if (n === null || n === undefined) return 'Unknown';
  const sign = n > 0 ? '+' : '';
  return `${sign}${Number(n).toFixed(digits).replace('-', '−')}${suffix}`;
}

function guideDiagramSvg(keeper, option, checks) {
  const seated = checks.running;
  const stale = seated?.result === 'unknown';
  const risk = seated?.result === 'risk';
  const accent = stale ? '#d97706' : risk ? '#b91c1c' : '#006e66';
  const gapPx = option === 'relief' ? 8 : option === 'shoulder' ? 16 : 6;
  const keeperFill = keeper === 'k2' ? '#d97706' : '#334155';
  return `<svg viewBox="0 0 420 180" class="es-guide-svg" role="img" aria-label="Cord guide cross section">
    <rect x="0" y="0" width="420" height="180" rx="10" fill="#fcfdfd"/>
    <rect x="30" y="72" width="360" height="36" rx="6" fill="#cbd5e1" stroke="#475569" stroke-width="1.5"/>
    <text x="210" y="94" text-anchor="middle" fill="#1e293b" font-size="12" font-weight="600">Axle · a1 (locates wheel)</text>
    <rect x="128" y="28" width="144" height="124" rx="14" fill="#0d948833" stroke="#006e66" stroke-width="2.2"/>
    <text x="200" y="50" text-anchor="middle" fill="#065f46" font-size="12" font-weight="700">Wheel · v2</text>
    <rect x="${272 + gapPx}" y="38" width="52" height="104" rx="8" fill="${keeperFill}" opacity="0.92"/>
    <text x="${298 + gapPx}" y="94" text-anchor="middle" fill="#ffffff" font-size="11" font-weight="700">${keeper}</text>
    <line x1="272" y1="22" x2="${272 + gapPx}" y2="22" stroke="${accent}" stroke-width="2.5"/>
    <text x="${272 + gapPx / 2}" y="16" text-anchor="middle" fill="${accent}" font-size="11" font-weight="700">${
      stale ? 'Withheld (k2)' : seated?.prediction ? `${seated.prediction.value.toFixed(2)} ± ${seated.prediction.uncertainty.toFixed(2)} mm` : 'Unknown'
    }</text>
    <text x="210" y="168" text-anchor="middle" fill="#64748b" font-size="10.5" font-family="ui-monospace, monospace">Loose: wheel + axle · Seated: wheel + axle + ${keeper}</text>
  </svg>`;
}

export function renderGuideExplorer(container, explorer, hooks = {}) {
  let keeper = 'k1';
  let option = 'shoulder';
  let mode3d = false;
  let markup3d = false;
  let viewer = null;

  function destroyViewer() {
    viewer?.destroy();
    viewer = null;
  }

  function draw() {
    destroyViewer();
    const rev = explorer.guide[keeper];
    const opt = rev.options[option];
    const checks = opt.checks;
    const k2Changed = keeper !== 'k1';

    container.replaceChildren();
    const wrap = document.createElement('div');
    wrap.className = 'es-r2-wrap';

    const head = document.createElement('div');
    head.className = 'es-r2-head';
    const titleBox = document.createElement('div');
    const h2 = document.createElement('h2');
    h2.textContent = 'Cord guide · g1';
    const sub = document.createElement('p');
    sub.className = 'es-help';
    sub.textContent = 'Second product family (platform/engineering/guide.py). Changing the keeper revision selectively invalidates seated checks while loose-wheel checks remain valid.';
    titleBox.append(h2, sub);

    const kGroup = document.createElement('div');
    kGroup.className = 'es-r2-pills';
    kGroup.setAttribute('role', 'group');
    kGroup.setAttribute('aria-label', 'Keeper revision');
    for (const k of ['k1', 'k2']) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.guideKeeper = k;
      btn.setAttribute('aria-pressed', String(keeper === k));
      btn.textContent = k === 'k1' ? 'Keeper k1 (baseline)' : 'Keeper k2 (changed)';
      btn.onclick = () => { keeper = k; draw(); };
      kGroup.append(btn);
    }
    const toggle3dBtn = document.createElement('button');
    toggle3dBtn.type = 'button';
    toggle3dBtn.setAttribute('aria-pressed', String(mode3d));
    toggle3dBtn.textContent = mode3d ? '2D Schematic' : '3D Motion & Markup';
    toggle3dBtn.onclick = () => { mode3d = !mode3d; if (!mode3d) markup3d = false; draw(); };
    kGroup.append(toggle3dBtn);
    if (mode3d) {
      const markBtn = document.createElement('button');
      markBtn.type = 'button';
      markBtn.setAttribute('aria-pressed', String(markup3d));
      markBtn.textContent = markup3d ? 'Done Markup' : 'Markup 3D';
      markBtn.onclick = () => { markup3d = !markup3d; viewer?.setMarkupMode(markup3d); markBtn.setAttribute('aria-pressed', String(markup3d)); markBtn.textContent = markup3d ? 'Done Markup' : 'Markup 3D'; };
      kGroup.append(markBtn);
    }
    head.append(titleBox, kGroup);
    wrap.append(head);

    if (k2Changed) {
      const banner = document.createElement('div');
      banner.className = 'es-r2-banner';
      banner.setAttribute('role', 'status');
      banner.textContent = 'Selective invalidation active: keeper changed k1 → k2. Loose-wheel checks (wheel + axle only) remain valid; seated checks are withheld until re-measured on k2.';
      wrap.append(banner);
    }

    const grid = document.createElement('div');
    grid.className = 'es-r2-grid';

    // Left: 2D SVG or 3D Motion viewer + option selector
    const left = document.createElement('section');
    left.className = 'es-panel es-r2-card';
    const optBar = document.createElement('div');
    optBar.className = 'es-r2-pills';
    for (const name of explorer.guideOptions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.guideOption = name;
      btn.setAttribute('aria-pressed', String(option === name));
      btn.textContent = `${GUIDE_NAMES[name] || name} · ${rev.options[name].verdict}`;
      btn.onclick = () => { option = name; draw(); };
      optBar.append(btn);
    }
    const stageHost = document.createElement('div');
    if (mode3d) {
      stageHost.className = 'es-3d-stage';
    } else {
      stageHost.innerHTML = guideDiagramSvg(keeper, option, checks);
    }
    const verdict = document.createElement('div');
    verdict.className = 'es-feedback';
    verdict.dataset.verdict = opt.verdict;
    const vb = document.createElement('strong');
    vb.textContent = `${GUIDE_NAMES[option] || option} — ${opt.verdict.toUpperCase()}`;
    const vr = document.createElement('p');
    vr.textContent = opt.reason;
    verdict.append(vb, vr);
    left.append(optBar, stageHost, verdict);

    // Right: check breakdown
    const right = document.createElement('section');
    right.className = 'es-panel es-r2-card';
    const rh = document.createElement('h3');
    rh.textContent = `Dependency-tracked checks (${keeper})`;
    right.append(rh);

    for (const [checkName, row] of Object.entries(checks)) {
      const card = document.createElement('div');
      card.className = 'es-check-card';
      card.dataset.result = row.result;
      const top = document.createElement('div');
      top.className = 'es-check-top';
      const title = document.createElement('strong');
      title.textContent = `${checkName} (${row.state})`;
      const badge = document.createElement('span');
      badge.className = 'es-check-badge';
      badge.textContent = row.result;
      top.append(title, badge);
      const deps = document.createElement('div');
      deps.className = 'es-check-meta';
      deps.textContent = 'Depends on: ' + Object.entries(row.depends_on).map(([k, v]) => `${k}:${v}`).join(' · ');
      const vals = document.createElement('div');
      vals.className = 'es-check-meta';
      vals.textContent = row.prediction
        ? `Predicted: ${row.prediction.value.toFixed(2)} ± ${row.prediction.uncertainty.toFixed(2)} mm · Margin: ${explorerFmt(row.margin, 2, ' mm')}`
        : 'Prediction withheld (re-verify against new keeper)';
      const why = document.createElement('p');
      why.className = 'es-help';
      why.textContent = row.reason;
      card.append(top, deps, vals, why);
      right.append(card);
    }

    const digestLine = document.createElement('p');
    digestLine.className = 'es-mono-note';
    digestLine.textContent = `CLI run: ${rev.run_sha256.slice(0, 16)}… · decision: ${rev.decision_sha256.slice(0, 16)}… · Advisory uncertainty screen, not physical qualification.`;
    right.append(digestLine);

    grid.append(left, right);
    wrap.append(grid);
    container.append(wrap);

    if (mode3d) {
      const gScene = guideToScene(explorer, keeper);
      viewer = createScene3D(stageHost, {
        onCreateMarkup(spec) {
          hooks.onCreateMarkup?.({
            ...spec,
            option: keeper,
            sample: 0,
            pinIndex: null,
            partLabel: gScene.parts.find(p => p.id === spec.part)?.label || spec.part,
            sceneTitle: gScene.title,
          });
        },
      });
      viewer.setScene(gScene, { markups: hooks.getMarkups ? hooks.getMarkups() : [], markupMode: markup3d, labels: true });
    }
  }

  draw();
  return { freeze: () => viewer?.freeze(), pause: () => viewer?.pause(), resize: () => viewer?.resize(),
    refresh: () => { if (viewer) viewer.setScene(guideToScene(explorer, keeper), { markups: hooks.getMarkups ? hooks.getMarkups() : [], markupMode: markup3d }); }, destroy: destroyViewer };
}

export function renderCompartmentsExplorer(container, explorer, hooks = {}) {
  const data = explorer.compartments;
  const byPrefix = prefix => data.cases.findIndex(c => c.name.startsWith(prefix + ' '));
  let leftIdx = Math.max(0, byPrefix('A1'));
  let rightIdx = Math.max(1, byPrefix('B1'));
  let show3d = false;
  let mode3d = 'split';
  let markup3d = false;
  let viewer = null;

  function destroyViewer() {
    viewer?.destroy();
    viewer = null;
  }

  function buildCompScene() {
    const c = data.cases[mode3d === 'split' ? rightIdx : leftIdx];
    return compartmentsToScene(
      c ? { id: c.name.split(' ')[0], title: c.name, margin_nmm: c.moment_margin_nmm, summary: c.risks.map(r => r.detail).join(' ') } : null,
      mode3d,
    );
  }

  function caseCard(label, index, onPick) {
    const c = data.cases[index];
    const card = document.createElement('section');
    card.className = 'es-panel es-r2-card';
    const top = document.createElement('div');
    top.className = 'es-r2-pick';
    const lbl = document.createElement('strong');
    lbl.textContent = label;
    const sel = document.createElement('select');
    sel.setAttribute('aria-label', `${label} case`);
    data.cases.forEach((row, i) => {
      const opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = row.name;
      if (i === index) opt.selected = true;
      sel.append(opt);
    });
    sel.onchange = () => onPick(Number(sel.value));
    top.append(lbl, sel);

    const dl = document.createElement('dl');
    dl.className = 'es-r2-facts';
    const metrics = [
      ['Applied force', `${explorerFmt(c.applied_force_n, 2, ' N')} at ${c.height_mm} mm`],
      ['Tip moment margin', explorerFmt(c.moment_margin_nmm, 2, ' N·mm')],
      ['Tip limit force', c.tip_limit_force_n === null ? 'No tip' : `${c.tip_limit_force_n.toFixed(2)} N`],
      ['Rear / front foot', `${c.reaction_lo_n.toFixed(2)} N / ${c.reaction_hi_n.toFixed(2)} N`],
      ['Friction margin', c.slide_margin_n === null ? 'Not declared' : explorerFmt(c.slide_margin_n, 2, ' N')],
      ['Clearance margin', explorerFmt(c.gap_margin_mm, 2, ' mm')],
    ];
    for (const [k, v] of metrics) {
      const dt = document.createElement('dt'); dt.textContent = k;
      const dd = document.createElement('dd'); dd.textContent = v;
      dl.append(dt, dd);
    }

    const status = document.createElement('div');
    status.className = 'es-feedback';
    status.dataset.verdict = c.risks.length ? 'reject' : 'compare';
    const sb = document.createElement('strong');
    sb.textContent = c.risks.length ? `Risk flags (${c.risks.length})` : 'Within declared static margins';
    const sp = document.createElement('p');
    sp.textContent = c.risks.length ? c.risks.map(r => `${r.kind}: ${r.detail}`).join(' ') : 'Rigid planar statics only; verify interlock, grip, and load restraint physically.';
    status.append(sb, sp);

    card.append(top, dl, status);
    return card;
  }

  function draw() {
    destroyViewer();
    container.replaceChildren();
    const wrap = document.createElement('div');
    wrap.className = 'es-r2-wrap';

    const head = document.createElement('div');
    head.className = 'es-r2-head';
    const box = document.createElement('div');
    const h2 = document.createElement('h2');
    h2.textContent = data.design;
    const sub = document.createElement('p');
    sub.className = 'es-help';
    sub.textContent = 'Check installed function first: if contents must travel together, split compartments are disqualified regardless of margin. All 18 cases computed by platform/pipeline/assembly.py.';
    box.append(h2, sub);
    const controls3d = document.createElement('div');
    controls3d.className = 'es-r2-pills';
    const btn3d = document.createElement('button');
    btn3d.type = 'button';
    btn3d.setAttribute('aria-pressed', String(show3d));
    btn3d.textContent = show3d ? 'Hide 3D Motion' : '3D Motion & Markup';
    btn3d.onclick = () => { show3d = !show3d; if (!show3d) markup3d = false; draw(); };
    controls3d.append(btn3d);
    if (show3d) {
      for (const [m, lbl] of [['single', 'Option A · 1 drawer'], ['split', 'Option B · 2 drawers']]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('aria-pressed', String(mode3d === m));
        b.textContent = lbl;
        b.onclick = () => { mode3d = m; draw(); };
        controls3d.append(b);
      }
      const mk = document.createElement('button');
      mk.type = 'button';
      mk.setAttribute('aria-pressed', String(markup3d));
      mk.textContent = markup3d ? 'Done Markup' : 'Markup 3D';
      mk.onclick = () => { markup3d = !markup3d; viewer?.setMarkupMode(markup3d); mk.setAttribute('aria-pressed', String(markup3d)); mk.textContent = markup3d ? 'Done Markup' : 'Markup 3D'; };
      controls3d.append(mk);
    }
    head.append(box, controls3d);
    wrap.append(head);

    let stageHost = null;
    if (show3d) {
      const card3d = document.createElement('section');
      card3d.className = 'es-panel es-r2-card';
      stageHost = document.createElement('div');
      stageHost.className = 'es-3d-stage';
      card3d.append(stageHost);
      wrap.append(card3d);
    }

    const presets = document.createElement('div');
    presets.className = 'es-r2-pills';
    for (const [label, a, b] of COMPARTMENT_PRESETS) {
      const ia = byPrefix(a), ib = byPrefix(b);
      if (ia < 0 || ib < 0) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('aria-pressed', String(leftIdx === ia && rightIdx === ib));
      btn.textContent = label;
      btn.onclick = () => { leftIdx = ia; rightIdx = ib; draw(); };
      presets.append(btn);
    }
    wrap.append(presets);

    const grid = document.createElement('div');
    grid.className = 'es-r2-grid';
    grid.append(
      caseCard('Option A', leftIdx, i => { leftIdx = i; draw(); }),
      caseCard('Option B', rightIdx, i => { rightIdx = i; draw(); }),
    );
    wrap.append(grid);

    const notes = document.createElement('section');
    notes.className = 'es-panel es-r2-card';
    notes.innerHTML = '<h3>Installed function & limits</h3>';
    for (const [title, body] of [['Repair single drawer', data.repair], ['Split alternative', data.alternative], ['Required checks', data.experiment]]) {
      const p = document.createElement('p');
      p.className = 'es-help';
      const strong = document.createElement('strong');
      strong.textContent = title + ': ';
      p.append(strong, document.createTextNode(body));
      notes.append(p);
    }
    wrap.append(notes);
    container.append(wrap);

    if (show3d && stageHost) {
      const cScene = buildCompScene();
      viewer = createScene3D(stageHost, {
        onCreateMarkup(spec) {
          hooks.onCreateMarkup?.({
            ...spec,
            option: mode3d,
            sample: 0,
            pinIndex: null,
            partLabel: cScene.parts.find(p => p.id === spec.part)?.label || spec.part,
            sceneTitle: cScene.title,
          });
        },
      });
      viewer.setScene(cScene, { markups: hooks.getMarkups ? hooks.getMarkups() : [], markupMode: markup3d, labels: true });
    }
  }

  draw();
  return { freeze: () => viewer?.freeze(), pause: () => viewer?.pause(), resize: () => viewer?.resize(),
    refresh: () => { if (viewer) viewer.setScene(buildCompScene(), { markups: hooks.getMarkups ? hooks.getMarkups() : [], markupMode: markup3d }); }, destroy: destroyViewer };
}
