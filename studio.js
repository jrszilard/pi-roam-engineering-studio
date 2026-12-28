// One mounted view per review. Never share transient selections, notes or DOM IDs between panes.
import { drawingPad } from './drawing-pad.js';
import { packet } from './packet.js';
import { caddyView } from './drawing.js';
import { controlCentre } from './controls.js';
import { comparison } from './comparison.js';
import { noteRow, openComparison } from './notebook.js';
import { makePin, inspectPin, questionText } from './review.js';
import { MAX_MARKUPS, inspectMarkup, makeMarkup, markupRow } from './markup.js';
import { explorer } from './catalog.js';
import { caddyToScene, SCENE_CHAT_PROMPT_EXAMPLE } from './scene.js';
import { parseStlBytes, stlItemsToScene } from './stl.js';
import { createScene3D } from './view3d.js';
import { renderGuideExplorer, renderCompartmentsExplorer } from './explorer.js';
import { renderScenePanel } from './scene-panel.js';
import { MAX_BENCH, benchRow, inspectBench } from './bench.js';
import { renderBenchPanel } from './bench-panel.js';
import { renderMemoryPanel } from './memory-panel.js';
import { renderChecksPanel } from './checks-panel.js';
import { visualBrowser } from './visual-panel.js';
import { assemblyBrowser } from './assembly-panel.js';
import { assemblyScene, exampleDigest, exampleMatches, exampleText } from './assembly-example.js';
import { handoffPanel } from './handoff-panel.js';

import { activeSnapshots, appendIteration, evolution } from './evolution.js';
import { renderEvolution, renderTesting, renderProjectKnowledge, renderViewPicker } from './evolution-panel.js';

const symbols = {
  compare: 'M4 4h6v16H4z M14 4h6v16h-6z',
  layers: 'M12 2 1 8l11 6 11-6z M2 12l10 5.5L22 12 M2 16.5 12 22l10-5.5',
  cube: 'm12 2 9 5v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10',
  pin: 'm15 3 6 6-3 1-4 5-1 4-8-8 4-1 5-4z M9 15l-6 6',
  upload: 'M12 16V3 M6 9l6-6 6 6 M3 15v5h18v-5',
  download: 'M12 3v13 M6 10l6 6 6-6 M3 15v5h18v-5',
  reset: 'M4 10a8 8 0 1 1 2 8 M4 4v6h6',
  expand: 'M3 9V3h6 M15 3h6v6 M3 15v6h6 M15 21h6v-6',
  close: 'M6 6l12 12M6 18 18 6',
  eye: 'M2 12q10-15 20 0-10 15-20 0 M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  controls: 'M3 6h3m4 0h11M3 12h11m4 0h3M3 18h5m4 0h9 M10 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M18 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M12 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  code: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  plus: 'M12 5v14M5 12h14', minus: 'M5 12h14',
  check: 'm4 12 5 5L20 6', question: 'M8 8a4 4 0 1 1 6 3.5q-2 1-2 3 M12 18v.5',
  plate: 'M2 13l10 5 10-5-10-5-10 5zm0 4 10 5 10-5M7 10V5l5-2 5 2v5M7 5l5 2 5-2m-5 2v5',
  list: 'M3 5h2m4 0h12M3 12h2m4 0h12M3 19h2m4 0h12',
  markup: 'M12 20h9 M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  bench: 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z',
  memory: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20 M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z',
};
const glyph = name => `<svg aria-hidden="true" viewBox="0 0 24 24" class="es-icon"><path d="${symbols[name]}"/></svg>`;
const names = { full: 'Full travel', short: 'Short stop', forward: 'Forward support' };
const members = { tray: 'Tray', frame: 'Frame', support: 'Feet' };
const verdicts = { reject: ['close', 'Reject'], compare: ['check', 'Compare'], conditional: ['question', 'Check shelf'], ask: ['question', 'Check reach'] };
const forceText = n => n.toFixed(Number.isInteger(n * 20) ? 2 : 3);
const reserve = (n, digits=1) => `${n > 0 ? '+' : ''}${(n && Math.abs(n)<.05 ? n.toPrecision(3) : n.toFixed(digits)).replace('-', '−')}`;
const initial = () => ({ option: 'short', part: 'tray', labels: true, sample: packet.forces.indexOf(2), reach_mm: 110, shelf_mm: null });
const badge = key => `<span class="es-badge" data-verdict="${key}">${glyph(verdicts[key][0])}${verdicts[key][1]}</span>`;
const textButton = (key, icon, title) => `<button type="button" data-do="${key}">${glyph(icon)}${title}</button>`;
const iconButton = (key, icon, title) => `<button type="button" class="es-square" data-do="${key}" aria-label="${title}" title="${title}">${glyph(icon)}</button>`;
function choices(key, label, values) {
  return `<div class="es-field"><span>${label}</span><div role="group" aria-label="${label}" class="es-options">${values.map(value =>
    `<button type="button" data-field="${key}" data-value="${value}">${value == null ? 'Unknown' : `${value} mm`}</button>`).join('')}</div></div>`;
}

function layout(native) {
  return `<div class="es-shell${native ? ' es-connected' : ''}">
    <header class="es-top"><div class="es-width">
      <div class="es-brand"><span>${glyph('layers')}</span>Engineering Studio</div>
      <nav aria-label="Studio workflow">
        <button data-do="review" aria-current="page">Design</button>
        <button data-do="assembly" title="Version tree and whole assembly">Assembly</button>
        <button data-do="bench">Bench</button>
        ${native?`<button data-do="handoffs">Handoffs</button>`:''}
        <button data-do="evolution">History</button>
      </nav>
      <button class="es-find" data-do="memory" title="Find views, issues and knowledge (/)">${glyph('memory')}Find</button>
      <div class="es-status"><i></i>${native ? 'Pi Roam' : 'Offline · example'}</div>
    </div></header>
    <div class="es-width es-sheet">
      <div class="es-product-bar" data-el="productBar" role="group" aria-label="Active models and reference studies">
        <div class="es-product-custom" data-el="customScenes"></div>
        <details class="es-ink-menu" data-el="inkMenu">
          <summary>${glyph('markup')} Draw</summary>
          <div class="es-tool-list">
            <button type="button" data-pad="idea">Sketch an idea</button>
            <button type="button" data-pad="part">Draw on part</button>
            <button type="button" data-pad="list">Saved drawings</button>
          </div>
        </details>
        <details class="es-toolbox" data-el="toolbox">
          <summary>Tools</summary><div class="es-tool-list">
            <button type="button" class="es-product-new" data-do="newModel">+ New from chat</button>
            <button type="button" class="es-product-stl" data-do="openStl">${glyph('upload')}Import STL</button>
            <button type="button" data-do="agents">${glyph('controls')}Checks</button>
            <button type="button" data-do="questions">${glyph('pin')}Pinned questions <span data-el="count" hidden></span></button>
            <details class="es-ref-menu" data-el="refMenu">
              <summary>Reference studies</summary>
              <div class="es-ref-list">
                <button type="button" data-product="caddy" aria-pressed="true">Sliding caddy <span>c1</span></button>
                <button type="button" data-product="guide" aria-pressed="false">Cord guide <span>g1</span></button>
                <button type="button" data-product="compartments" aria-pressed="false">One drawer vs two <span>18 cases</span></button>
              </div>
            </details>
          </div>
        </details>
      </div>
      <div data-el="visualDesign" hidden></div>
      <div data-el="visualHistory" hidden></div>
      <div data-el="visualView" hidden></div>
      <div data-el="designAssembly" hidden></div>
      <div data-el="assemblyLinks" hidden></div>
      <div data-el="assemblyView" hidden></div>
      <aside class="es-welcome" data-el="welcome">
        <div><strong>Engineering Workbench</strong><span>Ask chat to publish a moving 3D model, import real <code>.stl</code> parts, or click <b>3D Motion</b> + <b>Markup</b> below to annotate geometry.</span></div>
        <div class="es-welcome-acts">
          <button type="button" data-do="open3d">Open 3D Motion</button>
          <button type="button" data-do="openStl">Load STL</button>
          <button type="button" class="es-square" data-do="hideWelcome" aria-label="Dismiss tip" title="Dismiss tip">${glyph('close')}</button>
        </div>
      </aside>
      <div data-el="explorerView" hidden></div>
      <div data-el="sceneView" hidden></div>
      <div data-el="inkHistory" class="es-ink-history" hidden><button type="button" data-el="inkList"></button></div>
      <div data-el="evolutionView" hidden></div>
      <div data-el="testingView" hidden></div>
      <div data-el="handoffView" hidden></div>
      <div data-el="projectKnowledge" hidden></div>
      <div data-el="benchView" hidden></div>
      <details class="es-resources es-panel" data-el="resources" hidden>
        <summary>Engineering knowledge &amp; exports</summary>
        <div data-el="memoryView"></div>
      </details>
      <div data-el="agentsView" hidden></div>
      <div data-el="caddySheet">
      <div class="es-heading"><div><h1>Sliding caddy <small>Rev ${packet.engineering.caddy.revision}</small></h1>
        <p>Can you reach the contents without lifting the rear foot?</p></div>
        <div class="es-actions">${textButton('compare', 'compare', 'Compare')}${textButton('import', 'upload', 'Open file')}${textButton('pin', 'pin', 'Pin question')}</div>
      </div>
      <aside class="es-anchor" data-el="anchor" hidden>
        <div><strong data-el="match"></strong><span data-el="quote"></span></div>
        ${textButton('return','reset','Return to view')}${iconButton('dismiss','close','Dismiss question')}
      </aside>
      <div class="es-body">
        <section class="es-figure es-panel" aria-label="Installed view">
          <div class="es-canvas" data-el="canvas"><div class="es-tools"><span><b data-el="option"></b> <span class="es-fade">/</span> <span data-el="viewModeLabel">Side view</span></span>
            <div>${textButton('view3d', 'cube', '3D Motion')}${textButton('markup', 'markup', 'Markup')}${textButton('labels', 'eye', 'Labels')}${iconButton('expand','expand','Enlarge drawing')}</div></div>
            <svg data-el="drawing" class="es-machine" viewBox="111 56 548 310" role="img" aria-label="Caddy on its shelf. Choose a part on the illustration or below."></svg>
            <div data-el="stage3d" class="es-3d-stage" hidden></div>
            <div class="es-caption" data-el="stageCaption">Schematic · At stop</div>
            <div class="es-markup-hint" data-el="markupHint" hidden>Click drawing to pin a callout, or drag to box an area</div>
          </div>
          <div class="es-member"><div class="es-components" role="group" aria-label="Selected component">${Object.entries(members).map(([key,label])=>`<button data-part="${key}"><i></i>${label}</button>`).join('')}</div>
            <span data-el="role"></span>${textButton('propose','arrow','Test routing')}</div>
          <div class="es-callouts" data-el="callouts" hidden></div>
        </section>
        <section class="es-controls es-panel" aria-label="Operating conditions">
          <div class="es-section"><h2>${glyph('controls')}Conditions</h2>${textButton('reset', 'reset', 'Reset')}</div>
          <div class="es-pull"><label>Applied pull<output data-el="force"></output></label>
            <div>${iconButton('less','minus','Decrease pull')}<input type="range" min="0" max="${packet.forces.length-1}" aria-label="Applied pull" data-el="load">${iconButton('more','plus','Increase pull')}</div></div>
          ${choices('reach_mm','Required reach',[null,80,110])}
          ${choices('shelf_mm','Shelf support',[null,160,175])}
          <div class="es-feedback" data-el="outcome" aria-live="polite"><div data-el="verdict"></div><p data-el="why"></p></div>
        </section>
      </div>
      <section class="es-compare es-panel" aria-label="Compare designs">
        <div class="es-section"><h2>Compare designs</h2>${textButton('data','code','Inspect result')}</div>
        <div class="es-table"><div class="es-legend"><span>Design</span><span>Travel</span><span>Span</span><span>Lift reserve <span class="es-unit">N·mm</span></span><span>Decision</span></div>
          ${packet.engineering.caddy_options.map(option=>`<button class="es-row" data-option="${option}"><b><i></i>${names[option]}</b><span></span><span></span><span></span><span></span></button>`).join('')}
        </div>
      </section>
      </div>
      <footer data-el="studyFooter"><span>Motion Lab <span class="es-fade">/</span> Synthetic study</span><span>Planar statics only · Not a physical test</span></footer>
    </div>
    <input type="file" hidden accept="application/json,.json" data-el="import">
    <input type="file" hidden multiple accept=".stl,model/stl,application/sla" data-el="importStl">
    <dialog class="es-dialog" aria-label="Review details"><div class="es-section"><h2 data-el="title"></h2>${iconButton('close','close','Close')}</div><div data-el="detail"></div><div data-el="error" role="alert"></div></dialog>
    <div role="status" class="es-toast" hidden data-el="toast"></div>
  </div>`;
}

/** @typedef {'caddy' | 'guide' | 'compartments' | {scene: string}} DesignChoice */

/** Mount the same interface in a native thing or a standalone document.
 * @param {HTMLElement} root
 * @param {{reviewId?: string | null, station?: { model:string, models:string[] },
 *   lastAssembly?: {read: () => string | null, set: (choice: string) => void},
 *   previewRows?: string[], lastDesign?: {read: () => DesignChoice | null, set: (choice: DesignChoice) => void}}} options
 */
export function mount(root, {reviewId = null, station = undefined, lastDesign, lastAssembly, previewRows} = {}) {
  const native = !!reviewId;
  const prefix = 'es-' + crypto.randomUUID() + '-';
  root.innerHTML = layout(native);
  if (station) {
    const button = document.createElement('button');
    button.dataset.do = 'station';
    button.textContent = 'Local workspace';
    root.querySelector('.es-heading .es-actions').prepend(button);
    root.querySelector('.es-status').lastChild.textContent = 'Local pilot';
  }
  const el = Object.fromEntries([...root.querySelectorAll('[data-el]')].map(node=>[node.dataset.el,node]));
  // A replacement view can reuse root before this view’s pending actions settle.
  const shell = root.firstElementChild;
  const action = key => shell.querySelector(`[data-do="${key}"]`);
  const modal = root.querySelector('dialog');
  const referenceBook = packet.engineering;
  const controls = controlCentre();
  let view = initial(), rows = [], pending = false, active = true, timer, draft, savedSnapshot, selectedIndex, ask;
  let save = native ? null : async raw => {
    if (rows.includes(raw)) return;
    if (rows.length >= 32) throw Error('This preview holds 32 questions. Download instead.');
    rows.push(raw);
  };
  let anchor, kit, refreshJobs, refreshCompare, exchange, sessionModel = null;
  const kitState = { drafts: new Map(), efforts: new Map(), boot: null, revisions: null };
  function clearKitState() {
    kitState.drafts.clear();
    kitState.efforts.clear();
    kitState.boot = null;
    kitState.revisions = null;
  }
  const unconfirmed = new Map(); // This mounted owner view only; not a delivery record.
  let notes = [];
  let addNote = native ? null : async input => {
    const raw = noteRow(packet,rows,input);
    if (notes.includes(raw)) return;
    if (notes.length >= 32) throw Error('This preview holds 32 notes.');
    notes.push(raw);
  };
  let markups = [], markupMode = false, selectedMarkupId = null, pendingMarkup = null;
  let sendMarkups = null;
  let benchRows = [], benchPanelApi = null;
  let explorerApi = null, scenePanelApi = null;
  let sceneRows = [], runtimeScenes = new Map();
  let welcomeDismissed = false;
  let book = evolution([]), historyError = false;
  const currentView = () => book.byKey.get(activeSceneId);
  function previewAppend(input) {
    const next = appendIteration(sceneRows,input,'preview',Date.now());
    if (next.raw) {
      sceneRows.push(next.raw);
      book = evolution(sceneRows);
      renderProductBar();
      if (input.action !== 'publish') { scenePanelApi?.syncHistory(book,currentView()); refreshPanels(); }
    }
    return next.result;
  }
  let logIteration = native ? null : async input => previewAppend(input);
  let publishScene = native ? null : async raw => previewAppend({action:'publish',scene:JSON.parse(raw)});
  let addBench = native ? null : async input => {
    const raw = benchRow(input);
    if (benchRows.length >= MAX_BENCH) throw Error(`This preview holds ${MAX_BENCH} bench drafts.`);
    if (!benchRows.some(r => inspectBench(r).entry.id === input.id)) benchRows.push(raw);
  };
  let removeBench = native ? null : async id => {
    benchRows = benchRows.filter(r => { try { return inspectBench(r).entry.id !== id; } catch { return false; } });
  };
  let activeScreen = 'review';
  let awaitingDesign = true;
  let activeProduct = 'caddy', activeSceneId = null, viewMode = '2d', caddy3d = null;
  // Per-mounted-Review poses are UI state, never new revisions or shared records.
  const poses = new Map();
  const openSnapshot = key => switchProduct('scene',key);
  const visuals = visualBrowser({root:el.visualView,design:el.visualDesign,history:el.visualHistory,go:setNav,open:openSnapshot,fail:e=>fail(e),pose:()=>scenePanelApi?.pose?.()});
  const assemblies = assemblyBrowser({root:el.assemblyView,design:el.designAssembly,history:el.assemblyLinks,go:setNav,open:openSnapshot});
  // No file lookup or remote provider. Only the exact bundled sample is available.
  let previewFocus = null;
  assemblies.access(async (key, digest) => {
    if (digest !== exampleDigest || !exampleMatches(book.byKey.get(key))) throw Error('Example unavailable.');
    return exampleText;
  }, lastAssembly ?? {read:()=>previewFocus, set:v=>{previewFocus=v;}});
  function syncDesignLinks() {
    visuals.sync(iterationState(),activeScreen);
    const items = book.items.filter(exampleMatches);
    assemblies.sync({...book, items}, items.find(item => item.key === activeSceneId), activeScreen);
  }
  function iterationState() {
    return { book, native, active: currentView(), focus:activeSceneId, local:runtimeScenes, open:openSnapshot,
      questions:list, design:()=>setNav('review'), measurements:()=>setNav('measurements'), fail, download,
      save: logIteration && !historyError ? async input => {
        if (!active || !logIteration || historyError) throw Error('Reopen the review to check access.');
        const result = await logIteration(input);
        if(input.action!=='visual')notify(input.action === 'feedback' ? `${result} · Note saved to History` : 'View history updated.');
        return result;
      } : null };
  }
  function refreshPanels() {
    syncDesignLinks();
    if (activeScreen === 'evolution') renderEvolution(el.evolutionView,iterationState());
    if (activeScreen === 'bench') renderTesting(el.testingView,iterationState());
    if (activeScreen === 'memory') renderProjectKnowledge(el.projectKnowledge,iterationState());
    if (historyError) notify('History cannot be verified. Changes are disabled. Reopen this review.');
  }
  function renderProductBar() {
    syncDesignLinks();
    renderViewPicker(el.customScenes,iterationState());
    el.studyFooter.hidden = activeScreen !== 'review' || activeProduct !== 'caddy';
    for (const btn of root.querySelectorAll('[data-product]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.product === activeProduct));
    }
    const refSummary = el.refMenu?.querySelector('summary');
    if (refSummary) {
      const activeRef = activeProduct === 'caddy' ? 'Sliding caddy' : activeProduct === 'guide' ? 'Cord guide' : activeProduct === 'compartments' ? 'One drawer vs two' : '';
      refSummary.textContent = activeRef ? `Reference · ${activeRef}` : 'Reference studies';
      el.refMenu.dataset.active = String(Boolean(activeRef));
    }
    if (el.welcome) el.welcome.hidden = welcomeDismissed || activeScreen !== 'review' || activeProduct === 'scene';
  }
  const plates = {read:null, ask:null, slot:null};
  let library = null;
  function showHandoffs() {
    if (!plates.read) {
      el.handoffView.textContent = 'Print handoffs are available only to the connected Pi owner.';
      return;
    }
    library ??= handoffPanel(el.handoffView, plates);
    library.show();
  }
  // Find searches this Review only. Do not read wider sources until explicitly opened.
  function openResources() {
    if (!active || activeScreen !== 'memory' || !el.resources.open) return;
    renderMemoryPanel(el.memoryView, {
      getExportData: () => ({
        title: 'Engineering Studio · Sliding caddy',
        pins: rows.map((r, i) => { try { return { number: i + 1, ...inspectPin(packet, r) }; } catch { return null; } }).filter(Boolean),
        markups: parsedMarkups(),
        bench: benchRows.map(r => { try { return inspectBench(r); } catch { return null; } }).filter(Boolean),
        notes: notes.map(r => { try { return JSON.parse(r); } catch { return null; } }).filter(Boolean),
      }),
      onOpenChecks: () => run('agents').catch(fail),
      onDownload: download,
      onNotify: notify,
      onFail: fail,
    });
  }
  el.resources.ontoggle = openResources;
  function setNav(screen) {
    if (screen !== activeScreen || screen === 'memory') root.scrollTop = 0;
    activeScreen = screen;
    el.toolbox.open = false;
    const tab = screen === 'visual' ? 'review' : screen === 'measurements' ? 'bench' : screen === 'agents' ? 'review' : screen;
    for (const k of ['review', 'assembly', 'bench', 'handoffs', 'evolution', 'memory']) {
      const btn = action(k);
      if (btn) btn.toggleAttribute('aria-current', k === tab);
      if (btn && k === tab) btn.setAttribute('aria-current', 'page');
    }
    const onReview = screen === 'review';
    el.productBar.hidden = !onReview;
    if (el.welcome) el.welcome.hidden = welcomeDismissed || !onReview || activeProduct === 'scene';
    el.caddySheet.hidden = !onReview || activeProduct !== 'caddy';
    el.explorerView.hidden = !onReview || (activeProduct !== 'guide' && activeProduct !== 'compartments');
    el.sceneView.hidden = !onReview || activeProduct !== 'scene';
    el.visualView.hidden=screen!=='visual';
    el.assemblyView.hidden = screen !== 'assembly';
    el.inkMenu.open = false;
    el.inkHistory.hidden = screen !== 'evolution';
    el.evolutionView.hidden = screen !== 'evolution';
    el.testingView.hidden = screen !== 'bench';
    el.handoffView.hidden = screen !== 'handoffs';
    if (screen === 'handoffs') showHandoffs(); else library?.hide();
    el.projectKnowledge.hidden = screen !== 'memory';
    el.studyFooter.hidden = !onReview || activeProduct !== 'caddy';
    el.benchView.hidden = screen !== 'measurements';
    el.resources.hidden = screen !== 'memory';
    if (el.resources.hidden) el.resources.open = false;
    el.agentsView.hidden = screen !== 'agents';
    if (!onReview) { caddy3d?.pause(); scenePanelApi?.pause?.(); }
    else { scenePanelApi?.resize?.(); caddy3d?.resize?.(); }
    refreshPanels();
    if (screen === 'measurements') {
      benchPanelApi = renderBenchPanel(el.benchView, {
        rows: () => benchRows,
        activeFacts: facts(), snapshot:currentView()?.key,
        onAdd: addBench,
        onRemove: removeBench,
        onDownload: download,
        onNotify: notify,
        onFail: fail,
      });
    } else if (screen === 'memory') {
      el.projectKnowledge.querySelector('input')?.focus({preventScroll:true});
    } else if (screen === 'agents') {
      const scene = activeProduct === 'caddy' ? caddyToScene(packet, view, facts())
        : activeProduct === 'scene' ? currentView()?.scene || runtimeScenes.get(activeSceneId) : null;
      renderChecksPanel(el.agentsView, {
        scene,
        onOpenMemory: () => setNav('memory'),
        onOpenSimulator: () => {
          const pin = facts().pin;
          controls(dialog, el.detail, `Caddy ${pin.revision} · ${summary(pin)}`, false);
        },
        onNotify: notify,
        onFail: fail,
      });
    }
  }
  function switchProduct(next, customId = null, keepScreen = false) {
    if (!active) return;
    const leaving = scenePanelApi?.pose?.();
    if (leaving && activeSceneId && (currentView() || runtimeScenes.has(activeSceneId))) poses.set(activeSceneId, leaving);
    const related = currentView() && currentView().scene.id === book.byKey.get(customId)?.scene.id;
    const pose = related ? leaving : poses.get(customId);
    root.scrollTop = 0;
    el.toolbox.open = el.inkMenu.open = false;
    awaitingDesign = false;
    explorerApi?.destroy?.();
    explorerApi = null;
    scenePanelApi?.destroy?.();
    scenePanelApi = null;
    activeProduct = next;
    activeSceneId = next === 'scene' ? customId : null;
    if (el.refMenu) el.refMenu.open = false;
    renderProductBar();
    if (activeScreen !== 'review' && !keepScreen) setNav('review');
    el.caddySheet.hidden = activeProduct !== 'caddy';
    el.explorerView.hidden = activeProduct !== 'guide' && activeProduct !== 'compartments';
    el.sceneView.hidden = activeScreen !== 'review' || activeProduct !== 'scene';
    const explorerHooks = {
      getMarkups: parsedMarkups,
      onCreateMarkup(spec) {
        if (!addMarkup) { fail(Error('Only contributors can add 3D callouts.')); return; }
        showMarkupDialog(spec);
      },
    };
    if (activeProduct === 'guide') {
      explorerApi = renderGuideExplorer(el.explorerView, explorer, explorerHooks);
    } else if (activeProduct === 'compartments') {
      explorerApi = renderCompartmentsExplorer(el.explorerView, explorer, explorerHooks);
    } else if (activeProduct === 'scene') {
      const item = currentView();
      const sc = item?.scene || runtimeScenes.get(activeSceneId);
      const snapshot = activeSceneId;
      if (!sc) { switchProduct('caddy'); return; }
      scenePanelApi = renderScenePanel(el.sceneView, {
        scene: sc, item, book, pose, onOpen: openSnapshot,
        reviewTools: [el.visualDesign, el.designAssembly],
        getMarkups: parsedMarkups,
        onCreateMarkup(spec) {
          if (!addMarkup) { fail(Error('Only contributors can add 3D callouts.')); return; }
          showMarkupDialog(spec);
        },
        onRemoveMarkup: removeMarkup,
        onSendMarkups: sendMarkups ? async () => {
          if (pending) return;
          pending = true;
          try {
            await sendMarkups({ scene: snapshot });
            notify(`Sent 3D markups on "${sc.title}" to chat — check the conversation!`);
          } finally { pending = false; }
        } : null,
        onDropStl: files => loadStlFiles(files),
        onRemoveScene: !item ? async id => {
          runtimeScenes.delete(id);
          poses.delete(id);
          if (activeProduct === 'scene' && activeSceneId === id) switchProduct('caddy');
          else renderProductBar();
        } : null,
        onOpenBench: () => setNav('bench'),
        onDownload: download,
        onNotify: notify,
        onFail: fail,
      });
    } else {
      el.explorerView.replaceChildren();
      el.sceneView.replaceChildren();
      render();
    }
    // Local STL views disappear on unmount; keep the last design we can actually reopen.
    if (!runtimeScenes.has(activeSceneId)) lastDesign?.set(activeSceneId ? { scene: currentView()?.scene.id || activeSceneId } : activeProduct);
  }
  async function loadStlFiles(fileList) {
    const files = [...(fileList || [])].filter(f => f && f.name.toLowerCase().endsWith('.stl'));
    if (!files.length) throw Error('Choose one or more .stl files.');
    const items = [];
    for (const f of files.slice(0, 8)) {
      const buf = await f.arrayBuffer();
      items.push({ name: f.name, parsed: parseStlBytes(buf), hash: await fileIdentity(buf) });
    }
    const sc = stlItemsToScene(items, { sourceKind: 'import' });
    meshFiles.set(sc,items.map(item=>item.hash));
    runtimeScenes.set(sc.id, sc);
    if (modal.open) modal.close();
    renderProductBar();
    switchProduct('scene', sc.id);
    notify(`Loaded ${items.length} STL mesh${items.length > 1 ? 'es' : ''} in 3D — click Markup 3D to annotate.`);
  }
  function openStlBrowser() {
    dialog('Load 3D STL part(s)', `
      <p class="es-help">Inspect real CadQuery or slicer <code>.stl</code> geometry in the interactive 3D viewport, explode multi-part assemblies, and place 3D markups directly on mesh faces.</p>
      <div class="es-actions">
        ${textButton('pickStl', 'upload', 'Choose .stl file(s) from computer')}
      </div>
      <p class="es-help">Select up to eight STL files or drop them on a 3D view. Meshes stay in this tab. Saved callouts can include file identifiers and coordinates.</p>`);
  }
  let addMarkup = native ? null : async input => {
    const raw = markupRow(packet, input);
    if (markups.length >= MAX_MARKUPS) throw Error(`This preview holds ${MAX_MARKUPS} callouts.`);
    if (!markups.some(row => inspectMarkup(packet, row).markup.id === input.id)) markups.push(raw);
  };
  let removeMarkup = native ? null : async id => {
    markups = markups.filter(row => {
      try { return inspectMarkup(packet, row).markup.id !== id; } catch { return false; }
    });
  };
  function parsedMarkups() {
    const list = [];
    for (let i = 0; i < markups.length; i++) {
      try {
        const info = inspectMarkup(packet, markups[i]);
        list.push({ number: i + 1, ...info });
      } catch { /* ignore invalid entries */ }
    }
    return list;
  }
  function drawMarkups(target, selection) {
    const items = parsedMarkups().filter(item => item.markup.space !== '3d' && item.markup.option === selection.option);
    if (!items.length) return;
    const ns = 'http://www.w3.org/2000/svg';
    const layer = document.createElementNS(ns, 'g');
    layer.setAttribute('class', 'es-markups');
    for (const item of items) {
      const m = item.markup;
      const g = document.createElementNS(ns, 'g');
      g.setAttribute('class', 'es-callout' + (m.id === selectedMarkupId ? ' is-selected' : ''));
      g.dataset.markupId = m.id;
      const tip = document.createElementNS(ns, 'title');
      tip.textContent = `#${item.number} (${members[m.part]}) · ${m.note}`;
      g.append(tip);
      if (m.kind === 'box') {
        const rect = document.createElementNS(ns, 'rect');
        rect.setAttribute('class', 'es-callout-box');
        rect.setAttribute('x', String(m.x));
        rect.setAttribute('y', String(m.y));
        rect.setAttribute('width', String(m.w));
        rect.setAttribute('height', String(m.h));
        rect.setAttribute('rx', '4');
        const pill = document.createElementNS(ns, 'rect');
        const pillX = Math.max(114, Math.min(630, m.x));
        const pillY = Math.max(60, m.y - 16);
        pill.setAttribute('class', 'es-callout-pill');
        pill.setAttribute('x', String(pillX));
        pill.setAttribute('y', String(pillY));
        pill.setAttribute('width', '24');
        pill.setAttribute('height', '16');
        pill.setAttribute('rx', '8');
        const label = document.createElementNS(ns, 'text');
        label.setAttribute('class', 'es-callout-num');
        label.setAttribute('x', String(pillX + 12));
        label.setAttribute('y', String(pillY + 11.5));
        label.textContent = String(item.number);
        g.append(rect, pill, label);
      } else {
        const ring = document.createElementNS(ns, 'circle');
        ring.setAttribute('class', 'es-callout-ring');
        ring.setAttribute('cx', String(m.x));
        ring.setAttribute('cy', String(m.y));
        ring.setAttribute('r', '14');
        const dot = document.createElementNS(ns, 'circle');
        dot.setAttribute('class', 'es-callout-dot');
        dot.setAttribute('cx', String(m.x));
        dot.setAttribute('cy', String(m.y));
        dot.setAttribute('r', '10');
        const label = document.createElementNS(ns, 'text');
        label.setAttribute('class', 'es-callout-num');
        label.setAttribute('x', String(m.x));
        label.setAttribute('y', String(m.y + 3.8));
        label.textContent = String(item.number);
        g.append(ring, dot, label);
      }
      layer.append(g);
    }
    target.append(layer);
  }
  function renderCallouts() {
    const items = parsedMarkups();
    const btn = action('markup');
    if (btn) {
      btn.setAttribute('aria-pressed', String(markupMode));
      btn.disabled = !addMarkup && !items.length;
      const label = items.length ? `Markup · ${items.length}` : 'Markup';
      if (btn.lastChild && btn.lastChild.nodeType === 3) btn.lastChild.textContent = label;
    }
    el.canvas.dataset.markupMode = String(markupMode);
    el.canvas.dataset.viewMode = viewMode;
    el.markupHint.textContent = viewMode === '3d'
      ? '3D Markup ON: Click part to pin · Drag to box area · Shift/Right-drag to orbit'
      : 'Click drawing to pin a callout, or drag to box an area';
    el.markupHint.hidden = !markupMode;
    el.callouts.hidden = !items.length && !markupMode;
    el.callouts.replaceChildren();
    if (el.callouts.hidden) return;
    const head = document.createElement('div');
    head.className = 'es-callouts-head';
    const strong = document.createElement('strong');
    strong.textContent = items.length ? `Callouts & 3D Markups (${items.length})` : (viewMode === '3d' ? '3D Markup mode' : 'Markup mode');
    head.append(strong);
    const headBtns = document.createElement('div');
    headBtns.className = 'es-callouts-head-acts';
    if (items.length && sendMarkups) {
      const sendBtn = document.createElement('button');
      sendBtn.type = 'button';
      sendBtn.className = 'es-callout-send';
      sendBtn.dataset.do = 'sendMarkups';
      sendBtn.textContent = 'Send to chat';
      sendBtn.title = 'Send these callouts straight to the active chat model';
      headBtns.append(sendBtn);
    }
    if (items.length) {
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.dataset.do = 'copyMarkups';
      copyBtn.textContent = 'Copy for chat';
      headBtns.append(copyBtn);
    }
    if (markupMode) {
      const done = document.createElement('button');
      done.type = 'button';
      done.dataset.do = 'markup';
      done.textContent = 'Done';
      headBtns.append(done);
    }
    head.append(headBtns);
    el.callouts.append(head);
    if (!items.length) {
      const p = document.createElement('p');
      p.className = 'es-help';
      p.textContent = viewMode === '3d'
        ? 'Click any part face on the 3D view to pin an exact 3D point, or drag to box a 3D area. Shift-drag or right-drag to orbit.'
        : 'Click anywhere on the drawing to pin a numbered callout, or drag to box an area.';
      el.callouts.append(p);
      return;
    }
    const list = document.createElement('div');
    list.className = 'es-callouts-list';
    for (const item of items) {
      const m = item.markup;
      const is3d = m.space === '3d';
      const row = document.createElement('div');
      row.className = 'es-callout-row' + (m.id === selectedMarkupId ? ' is-selected' : '');
      const focusBtn = document.createElement('button');
      focusBtn.type = 'button';
      focusBtn.className = 'es-callout-jump';
      focusBtn.dataset.markupFocus = m.id;
      const num = document.createElement('b');
      num.textContent = '#' + item.number;
      const meta = document.createElement('span');
      if (is3d) {
        meta.textContent = `3D · ${m.scene} · ${members[m.part] || m.part} · (${m.p3d[0]}, ${m.p3d[1]}, ${m.p3d[2]}) mm · ${Math.round(m.phase * 100)}%${m.kind === 'box' ? ' · Box' : ''}`;
      } else {
        meta.textContent = `2D · ${names[m.option]} · ${members[m.part]} · ${forceText(item.force_n)} N${m.kind === 'box' ? ' · Area' : ''}`;
      }
      const note = document.createElement('em');
      note.textContent = m.note;
      focusBtn.append(num, note, meta);
      row.append(focusBtn);
      if (!is3d || m.scene.startsWith('caddy:')) {
        const pinBtn = document.createElement('button');
        pinBtn.type = 'button';
        pinBtn.className = 'es-callout-act';
        pinBtn.dataset.markupPin = m.id;
        pinBtn.textContent = 'Pin';
        pinBtn.title = 'Create a pinned question from this callout';
        row.append(pinBtn);
      }
      if (removeMarkup) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'es-callout-del';
        delBtn.dataset.markupRemove = m.id;
        delBtn.setAttribute('aria-label', `Remove callout #${item.number}`);
        delBtn.textContent = '×';
        row.append(delBtn);
      }
      list.append(row);
    }
    el.callouts.append(list);
  }
  function showMarkupDialog(spec) {
    pendingMarkup = spec;
    const is3d = spec.space === '3d';
    const title = is3d ? (spec.kind === 'box' ? 'Add 3D area markup' : 'Add 3D surface callout') : 'Add drawing callout';
    dialog(title, `<p class="es-help"></p><label>Callout note<textarea rows="3" maxlength="320" placeholder="What should we check or change in this area?"></textarea></label><div class="es-actions">${textButton('close','close','Cancel')}${textButton('saveMarkup','markup','Save callout')}</div>`);
    if (is3d) {
      const partName = spec.partLabel || members[spec.part] || spec.part;
      const boxStr = spec.kind === 'box' ? ` · Box ${Math.round(spec.b3d[0])}×${Math.round(spec.b3d[1])}×${Math.round(spec.b3d[2])} mm` : '';
      el.detail.firstChild.textContent = `${spec.sceneTitle || spec.scene} · ${partName} at (${spec.p3d[0]}, ${spec.p3d[1]}, ${spec.p3d[2]}) mm · Motion ${Math.round(spec.phase * 100)}%${boxStr}`;
    } else {
      const kindText = spec.kind === 'box' ? `Area (${Math.round(spec.w)}×${Math.round(spec.h)})` : `Point (${Math.round(spec.x)}, ${Math.round(spec.y)})`;
      el.detail.firstChild.textContent = `${kindText} · ${names[spec.option]} · ${members[spec.part]} · ${forceText(packet.forces[spec.sample])} N`;
    }
    const input = el.detail.querySelector('textarea');
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        run('saveMarkup').catch(fail);
      }
    });
    input.focus();
  }
  let newPins=[];
  const facts = (selection = view) => inspectPin(packet, JSON.stringify(makePin(packet, selection, 'Review')));
  let deferredAsk = '';
  function notify(message) {
    clearTimeout(timer);
    el.toast.textContent = (deferredAsk + message).trim();
    deferredAsk = '';
    el.toast.hidden = false;
    timer = setTimeout(()=>{el.toast.hidden=true;},4500);
  }
  function illustrate(target, selection, suffix='large-') {
    const state = { variant: referenceBook.caddy_options.indexOf(selection.option), force: selection.sample, labels: selection.labels };
    // Only trusted Motion Lab geometry. Never interpolate question text into markup.
    const id = prefix + (target === el.drawing ? 'main-' : suffix);
    target.innerHTML = caddyView(state,770,400).replaceAll('id="',`id="${id}`).replaceAll('url(#',`url(#${id}`);
    target.querySelector(`[data-member="${selection.part}"]`)?.classList.add('es-chosen');
    drawMarkups(target, selection);
  }
  function render() {
    const result = facts();
    illustrate(el.drawing,view);
    el.option.textContent = names[view.option];
    el.viewModeLabel.textContent = viewMode === '3d' ? '3D Motion & Markup' : 'Side view';
    action('view3d').setAttribute('aria-pressed', String(viewMode === '3d'));
    el.drawing.toggleAttribute('hidden', viewMode === '3d');
    el.stage3d.hidden = viewMode !== '3d';
    if (el.stageCaption) el.stageCaption.hidden = viewMode === '3d';
    if (viewMode === '3d') {
      if (!caddy3d) {
        caddy3d = createScene3D(el.stage3d, {
          onSelectPart(partId) {
            if (Object.hasOwn(members, partId)) { view.part = partId; render(); }
          },
          onSelectMarkup(id) {
            selectedMarkupId = id;
            const found = parsedMarkups().find(it => it.markup.id === id);
            if (found?.markup.space === '3d') caddy3d.focusMarkup(found.markup);
            renderCallouts();
          },
          onCreateMarkup(spec) {
            if (!addMarkup) { fail(Error('Only contributors can add 3D callouts.')); return; }
            const linked = anchor ? rows.indexOf(anchor.raw) : -1;
            showMarkupDialog({
              ...spec,
              option: view.option,
              sample: view.sample,
              pinIndex: linked >= 0 ? linked : null,
              partLabel: members[spec.part] || spec.part,
              sceneTitle: `Sliding caddy · ${names[view.option]}`,
            });
          },
        });
      }
      caddy3d.update({ packet, selection: view, facts: result, markups: parsedMarkups(), markupMode, selectedMarkupId });
    } else {
      caddy3d?.pause();
    }
    el.force.textContent = forceText(result.force_n) + ' N';
    el.load.value = view.sample;
    el.load.setAttribute('aria-valuetext',el.force.textContent);
    action('less').disabled = view.sample === 0;
    action('more').disabled = view.sample === packet.forces.length-1;
    action('labels').setAttribute('aria-pressed',view.labels);
    for (const button of root.querySelectorAll('[data-field]')) {
      button.setAttribute('aria-pressed', String(view[button.dataset.field]) === button.dataset.value);
    }
    for (const button of root.querySelectorAll('[data-part]')) button.setAttribute('aria-pressed',view.part===button.dataset.part);
    const member = referenceBook.caddy.members[view.part];
    el.role.textContent = member.revision + ' · ' + member.role;
    el.anchor.hidden = !anchor;
    if (anchor) {
      const matches = Object.keys(initial()).every(k => view[k] === anchor.pin[k]);
      el.match.textContent = matches ? 'Exact question view' : 'View changed since this question';
      el.quote.textContent = anchor.pin.question;
      action('return').hidden = matches;
    }
    el.outcome.dataset.verdict = result.verdict;
    el.verdict.innerHTML = badge(result.verdict);
    el.why.textContent = result.reason;
    for (const button of root.querySelectorAll('[data-option]')) {
      const option = button.dataset.option;
      const current = facts({...view,option});
      button.setAttribute('aria-pressed',option===view.option);
      const [,travel,span,margin,status] = button.children;
      travel.textContent = current.travel_mm+' mm';
      span.textContent = current.span_mm+' mm';
      margin.textContent = reserve(current.reserve_nmm);
      status.innerHTML = badge(current.verdict);
      button.setAttribute('aria-label',`${names[option]}, ${travel.textContent} travel, ${span.textContent} span, ${margin.textContent} N mm reserve, ${status.textContent}`);
    }
    renderCallouts();
  }
  function dialog(title, markup) {
    refreshJobs = refreshCompare = null;
    el.title.textContent = title;
    el.detail.innerHTML = markup;
    el.error.textContent = '';
    modal.setAttribute('aria-label',title);
    if (!modal.open) modal.showModal();
    modal.scrollTop = 0;
  }
  function summary(pin) {
    const mm = n => n == null ? 'unknown' : n+' mm';
    return `${names[pin.option]} · ${members[pin.part]} · ${forceText(packet.forces[pin.sample])} N · Reach ${mm(pin.reach_mm)} · Shelf ${mm(pin.shelf_mm)}`;
  }
  function workerPin(raw) {
    try {
      const facts = inspectPin(packet,raw);
      return { facts, label:summary(facts.pin) };
    } catch { return null; }
  }
  function historyBlocked() {
    dialog('Job history unavailable','<p>The saved worker records do not match this review. Checks and changes are blocked. Keep the original review and inspect its store. No jobs were replayed.</p>');
  }
  function list() {
    dialog('Pinned questions & comparisons', `<div class="es-r2-pills es-dec-tabs">
      <button type="button" aria-pressed="true">Snapshots (${rows.length})</button>
      <button type="button" data-do="compare" aria-pressed="false">Compare A / B →</button>
    </div><p class="es-help"></p><div class="es-pins"></div>`);
    el.detail.children[1].textContent = native
      ? 'Freeze an operating condition to compare side-by-side or send directly to chat. Select any snapshot to inspect or restore.'
      : 'Snapshots stay in this browser tab until reload. Download a JSON snapshot to reopen later in Motion Lab or the CLI.';
    const pins = el.detail.lastChild;
    if (!rows.length) {
      pins.innerHTML = '<p class="es-help">No saved snapshots yet. Set your conditions on the Design tab and click <strong>Pin question</strong> to freeze a view.</p>' +
        `<div class="es-actions">${textButton('firstPin', 'pin', 'Pin current view')}${textButton('import', 'upload', 'Open saved file')}</div>`;
    }
    rows.forEach((raw,i)=>{
      const item = document.createElement('button');
      item.dataset.index = i;
      try {
        const {pin} = inspectPin(packet,raw);
        const title = document.createElement('strong');
        title.textContent = pin.question;
        const line = document.createElement('span');
        line.textContent = `#${i+1} · ${summary(pin)}`;
        item.append(title,line);
      } catch { item.textContent=`#${i+1} · Unavailable: this question requires a matching case.`; item.disabled=true; }
      pins.prepend(item);
    });
  }
  function details(raw, index) {
    const result = inspectPin(packet,raw);
    savedSnapshot = JSON.stringify(result.pin);
    selectedIndex = index;
    dialog('Question '+(index+1),`<h3></h3><p class="es-help"></p><p></p>
      <div class="es-actions">${textButton('download','download','Download JSON')}${textButton('restore','arrow','Restore view')}</div>
      ${kit ? '<div class="es-ask">'+textButton('checks','controls','Worker checks')+'</div>' : ''}
      ${!native || (ask && (station || sessionModel?.real)) ? '<details data-question-data><summary>Review question data</summary><p class="es-help">' + (native ? (station ? 'This is the new message only. The local adviser can also receive earlier chat text and a fixed instruction. Opening this does not send anything.' : 'This is the new message only. The active conversation history and session prompt also apply. Opening this does not send anything.') : 'Offline example. Opening this does not send anything.') + '</p><pre></pre></details>' : ''}
      ${ask ? '<div class="es-ask"><p class="es-help">'+(station ? '<strong data-adviser></strong><br>Requests low effort and a 1,024-token limit, not the menu settings. Sends up to six recent texts including this question and its facts. No tools. <span data-missing>Missing reply? Check chat, don’t resend.</span>' : sessionModel?.real ? '<strong data-adviser></strong><br><span data-adviser-note></span>' : 'Share this pin with the scripted test conversation.')+'</p>'+textButton('ask','question','Ask about this view')+'</div>' : ''}`);
    const [title,line,why] = el.detail.children;
    title.textContent = result.pin.question;
    line.textContent = summary(result.pin);
    if (ask) action('ask').disabled = pending || (sessionModel?.real && sessionModel.ready && !sessionModel.selected);
    if (station && ask) el.detail.querySelector('[data-adviser]').textContent = `Local adviser · ${station.model}`;
    else if (sessionModel?.real && ask) updateModelDisplay();
    why.textContent = result.reason;
    const questionData = el.detail.querySelector('[data-question-data] pre');
    if (questionData) questionData.textContent = questionText(result);
    if (ask && unconfirmed.has(index)) showUnconfirmed(index);
  }
  function updateModelDisplay() {
    const label = el.detail.querySelector('[data-adviser]');
    const note = el.detail.querySelector('[data-adviser-note]');
    if (!label || !note || !sessionModel?.real) return;
    if (sessionModel.selected) {
      const { providerName, modelName, thinking } = sessionModel.selected;
      label.textContent = `${providerName} · ${modelName}${thinking ? ' · ' + thinking : ''}`;
      note.textContent = 'Sends this saved question and frozen facts to the active conversation.';
    } else if (sessionModel.ready) {
      label.textContent = 'No model selected';
      note.textContent = 'Choose a model in the toolbar above (or in the chat composer) before asking.';
    } else {
      label.textContent = 'Loading model…';
      note.textContent = 'Checking available session models.';
    }
    if (action('ask')) action('ask').disabled = !ask || pending || (sessionModel.ready && !sessionModel.selected);
  }
  function showUnconfirmed(index) {
    action('ask').remove();
    el.detail.querySelector('[data-missing]').remove();
    el.error.textContent = unconfirmed.get(index);
    modal.scrollTop = modal.scrollHeight;
  }
  function restore(raw) {
    const {pin} = inspectPin(packet,raw);
    anchor = { pin, raw };
    view = Object.fromEntries(Object.keys(initial()).map(key=>[key,pin[key]]));
    modal.close(); switchProduct('caddy'); el.anchor.scrollIntoView({block:'nearest'});
    el.toast.hidden = true;
  }
  function download(raw, name='caddy-question.json', mime='application/json') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([raw],{type:mime}));
    a.download = name;
    a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  }
  function explore(file = null) {
    dialog(file ? 'Imported comparison' : 'Design Explorer','<div></div>');
    const refresh = comparison(el.detail.firstChild, packet, ()=>file ?? {pins:rows,notes,save:addNote,exchange}, {
      restore, labels:{names,members,verdicts,forceText,reserve}, badge, draw:illustrate, download, fail, native, imported:!!file
    });
    if (!file) refreshCompare = refresh;
  }
  function showPin() {
    draft = {...view};
    savedSnapshot = null;
    dialog('Pin a question',`<p class="es-help"></p><label>Question<textarea rows="3" maxlength="960" placeholder="What should we check about this view?"></textarea></label><p class="es-help"></p><div class="es-actions">${textButton('download','download','Download JSON')}${textButton('save','pin','Save question')}</div>`);
    const input = el.detail.querySelector('textarea');
    el.detail.firstChild.textContent = summary(draft);
    el.detail.children[2].textContent = native ? (save ? 'Visible to readers of this review. Saving does not send a message.' : 'Read only. Download a question to keep your view.') : 'Saved until reload. Download to reopen in Motion Lab or the CLI.';
    action('save').disabled = !save || pending;
    if (anchor && action('return').hidden) input.value=anchor.pin.question;
    input.focus();
  }
  async function run(key) {
    if (key==='reset') view=initial();
    else if (key==='review') return setNav('review');
    else if (key==='assembly') return assemblies?.browse();
    else if (key==='evolution') { setNav('evolution'); return; }
    else if (key==='handoffs') { setNav('handoffs'); return; }
    else if (key==='bench') { setNav('bench'); return; }
    else if (key==='memory') { setNav('memory'); return; }
    else if (key==='view3d') {
      viewMode = viewMode === '3d' ? '2d' : '3d';
    }
    else if (key==='open3d') {
      viewMode = '3d';
      welcomeDismissed = true;
      if (el.welcome) el.welcome.hidden = true;
    }
    else if (key==='less' || key==='more') view.sample += key==='less' ? -1 : 1;
    else if (key==='labels') view.labels=!view.labels;
    else if (key==='markup') {
      if (!addMarkup && !markupMode) throw Error('Only contributors can add callouts.');
      markupMode = !markupMode;
    }
    else if (key==='hideWelcome') { welcomeDismissed = true; if (el.welcome) el.welcome.hidden = true; return; }
    else if (key==='openStl') { openStlBrowser(); return; }
    else if (key==='pickStl') { el.importStl.click(); return; }
    else if (key==='sendMarkups') {
      if (!sendMarkups || pending) return;
      const items = parsedMarkups();
      if (!items.length) throw Error('Add at least one callout first.');
      pending = true;
      const btn = action('sendMarkups');
      if (btn) btn.disabled = true;
      try {
        await sendMarkups({ scene: 'all' });
        notify(`Sent ${items.length} markup${items.length > 1 ? 's' : ''} to chat — check the conversation for the reply!`);
      } finally {
        pending = false;
        if (action('sendMarkups')) action('sendMarkups').disabled = false;
      }
      return;
    }
    else if (key==='copyMarkups') {
      const items = parsedMarkups();
      const lines = [
        'Please review my Engineering Studio markups:',
        ...items.map(it => {
          const m = it.markup;
          return m.space === '3d'
            ? `- #${it.number} [3D ${m.kind.toUpperCase()}] scene="${m.scene}" part="${m.part}" at (${m.p3d.join(', ')}) mm · ${Math.round(m.phase * 100)}% motion: ${m.note}`
            : `- #${it.number} [2D ${m.kind.toUpperCase()}] ${names[m.option]} · ${members[m.part]} · ${forceText(it.force_n)} N: ${m.note}`;
        }),
      ];
      try {
        await navigator.clipboard?.writeText(lines.join('\n'));
        notify('Copied markups — paste into chat or tell chat "read my markups".');
      } catch {
        notify('Ask chat: "Call list-markups and review my callouts."');
      }
      return;
    }
    else if (key==='newModel') {
      dialog('Create or import a 3D model', `
        <p class="es-help">Engineering Studio works with <strong>any</strong> multi-part moving assembly using the open <code>workshop-scene/1</code> JSON format — not just the sliding caddy example.</p>
        <ol class="es-guide-steps">
          <li><strong>Create from chat:</strong> Ask your chat model to design a part or mechanism and publish it directly into this Review with <code>publish-scene</code>.</li>
          <li><strong>Inspect in 3D + Motion:</strong> Drag to orbit, click <em>Play motion</em> to watch parts move together, or click <em>Explode</em> to inspect internal clearances.</li>
          <li><strong>Mark up areas in 3D:</strong> Click <em>Mark</em>, click any face or drag a box over a problem area, and type what to change.</li>
          <li><strong>Iterate &amp; bench test:</strong> Tell chat <em>"Read my 3D markups and publish r2"</em>, then log real print measurements in <em>Bench</em>.</li>
        </ol>
        <label>Starter prompt to paste into chat<textarea rows="5" readonly></textarea></label>
        <div class="es-actions">
          ${textButton('copyPrompt','code','Copy chat prompt')}
          ${textButton('loadDemoScene','cube','Try sample moving latch')}
          ${textButton('loadAssemblyDemo','layers','Add exploded assembly example')}
          ${textButton('import','upload','Import scene JSON')}
        </div>`);
      el.detail.querySelector('textarea').value = SCENE_CHAT_PROMPT_EXAMPLE;
      return;
    }
    else if (key==='copyPrompt') {
      try {
        await navigator.clipboard?.writeText(SCENE_CHAT_PROMPT_EXAMPLE);
        notify('Copied starter prompt — paste into chat.');
      } catch { notify('Select and copy the prompt text above.'); }
      return;
    }
    else if (key==='loadAssemblyDemo') {
      if (!publishScene) throw Error('Read only: cannot add scenes.');
      const id = await publishScene(JSON.stringify(assemblyScene()));
      if (!active) return;
      modal.close();
      if (book.byKey.has(id)) openSnapshot(id);
      notify('Open Version tree & assembly in Design or History.');
      return;
    }
    else if (key==='loadDemoScene') {
      if (!publishScene) throw Error('Read only: cannot add scenes.');
      const demo = {
        schema: 'workshop-scene/1',
        id: 'slider-latch-demo',
        title: 'Coupled Slider Latch',
        revision: 'r1',
        question: 'Does the pivoting catch clear the guide rib during the 24 mm slide stroke?',
        units: 'mm',
        parts: [
          {
            id: 'track', label: 'Guide track', role: 'Fixed shelf base with front stop rib', color: '#475569',
            explode: [0, 0, -18], motion: null,
            boxes: [[0, -24, 0, 96, 24, 10], [0, -24, 10, 96, -18, 22], [0, 18, 10, 96, 24, 22], [86, -18, 10, 96, 18, 18]],
          },
          {
            id: 'carriage', label: 'Sliding carriage', role: 'Translates 0..24 mm along +X track', color: '#0d7368',
            explode: [0, 0, 14], motion: { kind: 'translate', axis: [1, 0, 0], min: 0, max: 24 },
            boxes: [[10, -16, 11, 58, 16, 26], [58, -8, 16, 66, 8, 24]],
          },
          {
            id: 'pin', label: 'Hinge pin', role: 'Pivot axle mounted inside carriage', color: '#94a3b8',
            parent: 'carriage', explode: [0, 22, 22], motion: null,
            shapes: [{ kind: 'cylinder', center: [44, 0, 29], radius: 3.5, height: 30, axis: 'y', segments: 14 }],
          },
          {
            id: 'catch', label: 'Pivoting catch', role: 'Rides on carriage and lifts 28° to clear front rib', color: '#d97706',
            parent: 'carriage', explode: [0, 0, 34],
            motion: { kind: 'rotate', pivot: [44, 0, 29], axis: [0, 1, 0], minDeg: 0, maxDeg: -28 },
            boxes: [[22, -10, 27, 64, 10, 35], [56, -10, 20, 64, 10, 27]],
          },
        ],
        motion: { label: 'Release stroke', unit: 'mm', min: 0, max: 24, default: 24, cycle_s: 3.0 },
        checks: [
          { label: 'Stop clearance at 24 mm', value: '1.2 mm', status: 'pass', note: 'Illustrative demo — verify in Python CAD' },
          { label: 'Side wall running gap', value: '0.35 mm', status: 'warn', note: 'Confirm PETG shrinkage on test coupon' },
          { label: 'Bench retention test', value: 'Not run', status: 'unknown', note: 'Report test results in chat' },
        ],
        forces: [{ label: 'Finger push 3 N', origin: [66, 0, 20], vector: [18, 0, 0], color: '#d95d16', attachTo: 'carriage' }],
        markers: [{ label: 'Catch nose', pos: [60, 0, 20], plumbToZ: 10, color: '#d97706', attachTo: 'catch' }],
        source: { kind: 'chat', ref: 'workshop-scene/1 interactive demo' },
      };
      const id = await publishScene(JSON.stringify(demo));
      modal.close();
      renderProductBar();
      switchProduct('scene', book.latest.get(id)?.key || id);
      notify('Loaded sample moving latch — click Play motion or Markup 3D!');
      return;
    }
    else if (key==='saveMarkup') {
      if (!pendingMarkup || !addMarkup || pending) return;
      const input = el.detail.querySelector('textarea');
      const note = input ? input.value.trim() : '';
      const spec = makeMarkup(packet, {
        ...pendingMarkup,
        id: 'm' + crypto.randomUUID().replaceAll('-', '').slice(0, 12),
        note,
      });
      const button = action('saveMarkup');
      pending = true; if (button) button.disabled = true;
      try {
        const payload = spec.space === '3d'
          ? {
              id: spec.id, kind: spec.kind, space: '3d', scene: spec.scene,
              part: spec.part, p3d: spec.p3d, local3d: spec.local3d, b3d: spec.b3d,
              phase: spec.phase, cam: spec.cam, option: spec.option, sample: spec.sample,
              pinIndex: spec.pinIndex, note: spec.note,
            }
          : {
              id: spec.id, kind: spec.kind, x: spec.x, y: spec.y, w: spec.w, h: spec.h,
              option: spec.option, part: spec.part, sample: spec.sample, pinIndex: spec.pinIndex, note: spec.note,
            };
        await addMarkup(payload);
        selectedMarkupId = spec.id;
        pendingMarkup = null;
        if (button?.isConnected) modal.close();
        notify(spec.space === '3d' ? '3D markup saved — ask chat to inspect it.' : 'Callout saved on the drawing.');
        render();
        explorerApi?.refresh?.();
        scenePanelApi?.refresh?.();
      } finally {
        pending = false;
        if (action('saveMarkup')) action('saveMarkup').disabled = false;
      }
      return;
    }
    else if (key==='close') return modal.close();
    else if (key==='station' && station) {
      dialog('Local workspace','<div class="es-routing-head"><strong>Persistent Review</strong><span>Local chat · Text only</span></div>'+
        '<p>Your Review is saved here. Ask Terminal Pi to resume it by pin number. Use Compare → Continue in Pi to save a pair to project memory or request a read-only check.</p>'+
        '<h3>Why only one chat model?</h3><p class="es-help">This workspace has one permitted destination. Terminal Pi’s other models and sign-ins aren’t shared here. Locked models are not fallbacks.</p>'+
        '<div class="es-pins"></div><p class="es-help">Chat sends up to six recent text messages to the approved local model. No tools or workshop access. Agents is a simulator. Terminal Pi runs requested checks separately.</p>');
      const target = el.detail.querySelector('.es-pins');
      for (const id of [...station.models].sort((a,b) => Number(b===station.model) - Number(a===station.model))) {
        const line = document.createElement('p');
        line.textContent = id + (id===station.model ? ' · Permitted' : ' · Locked by policy');
        target.append(line);
      }
      return;
    }
    else if (key==='questions') return list();
    else if (key==='compare') return explore();
    else if (kit && (key==='agents' || key==='checks')) {
      if (kit.invalid) return historyBlocked();
      const pins = rows.map(workerPin);
      dialog('Agents','<div></div>');
      refreshJobs = kit.panel(el.detail.firstChild,pins,key==='checks' ? selectedIndex : null,fail,{
        drafts: kitState.drafts,
        efforts: kitState.efforts,
        onUpdate: () => { if (refreshJobs && modal.open && kit && !kit.invalid) refreshJobs(kit.journal,kit.boot,kit.invoke,kit.controls); },
      });
      refreshJobs(kit.journal,kit.boot,kit.invoke,kit.controls);
      return;
    }
    else if (key==='agents' && !kit) { setNav('agents'); return; }
    else if (key==='agents' || key==='propose' || key==='simulate') {
      const pin = facts().pin;
      return controls(dialog,el.detail,`Caddy ${pin.revision} · ${summary(pin)}`,key==='propose');
    }
    else if (key==='ask') {
      const index = selectedIndex;
      if (!ask || pending || unconfirmed.has(index) || rows[index]!==savedSnapshot) throw Error('Check access and reopen this question.');
      const button = action('ask'), number = index + 1;
      const report = message => {
        if (modal.open) deferredAsk += message + ' ';
        else notify(message);
      };
      button.disabled = pending = true;
      try {
        await ask(index);
        if (button.isConnected) modal.close();
        if (active) report(station ? `Question ${number} submitted to chat. Check there for the reply.` : sessionModel?.real ? `Sent to chat — Question ${number}. Check the conversation for the reply.` : 'Sent to the scripted session. Open the conversation to review it.');
      } catch (error) {
        if (!station) throw error;
        if (!active) return;
        const message = `Question ${number}: submission unconfirmed. Check chat; don’t resend.`;
        unconfirmed.set(index, message);
        if (modal.open && selectedIndex === index && action('ask')) showUnconfirmed(index);
        else report(message);
      } finally {
        pending=false;
        if (action('ask')) action('ask').disabled=!ask;
        if (action('save')) action('save').disabled=!save;
      }
      return;
    }
    else if (key==='pin' || key==='firstPin') return showPin();
    else if (key==='import') return el.import.click();
    else if (key==='restore' && refreshJobs) {
      const slot = el.detail.querySelector('[data-job=pin]').value;
      if (slot !== '') return restore(rows[Number(slot)]);
      return;
    }
    else if (key==='restore') return restore(savedSnapshot);
    else if (key==='return' && anchor) return restore(anchor.raw);
    else if (key==='dismiss') anchor=null;
    else if (key==='expand') {
      dialog('Side view · '+names[view.option],'<svg class="es-machine" viewBox="111 56 548 310" role="img" aria-label="Enlarged side view"></svg>');
      return illustrate(el.detail.firstChild,view);
    } else if (key==='data') {
      const {pin,...result} = facts();
      const {question,...selection} = pin;
      dialog('Inspect result',`<p class="es-help"></p>
        <div class="es-feedback" data-verdict="${result.verdict}">${badge(result.verdict)}<p></p></div>
        <dl class="es-facts"><dt>Travel at stop</dt><dd>${result.travel_mm} mm</dd>
          <dt>Lift reserve</dt><dd>${reserve(result.reserve_nmm,4)} N·mm</dd>
          <dt>Foot span</dt><dd>${result.span_mm} mm</dd></dl>
        <p>${result.reserve_nmm>0 ? 'The rear foot stays loaded if both feet are supported. That alone doesn’t guarantee enough travel.' : 'The calculation reaches the lift limit before or at this pull. It cannot predict what happens next.'}</p>
        <p class="es-help">Frozen planar statics · Horizontal pull at 100 mm. Each design is at its own stop. Zero or negative reserve indicates lift risk, not a simulated fall.</p>
        <details><summary>Source and exact result</summary><pre></pre></details>`);
      el.detail.firstChild.textContent = summary(pin);
      el.detail.querySelector('.es-feedback p').textContent = result.reason;
      el.detail.querySelector('pre').textContent = JSON.stringify({selection,...result,source:referenceBook.caddy.sources.assembly},null,2);
      return;
    } else if (key==='download' || key==='save') {
      const raw = savedSnapshot ?? JSON.stringify(makePin(packet,draft,el.detail.querySelector('textarea').value.trim()));
      inspectPin(packet,raw);
      if (key==='download') return download(raw);
      if (!save || pending) return;
      const button = action('save');
      pending = true; button.disabled = true;
      try {
        await save(raw);
        if (!active) return;
        el.count.hidden = !rows.length; el.count.textContent = rows.length;
        if (button.isConnected) modal.close();
        notify('Question pinned · Open Questions to restore it.');
      } finally {
        pending=false;
        if (action('save')) action('save').disabled=!save;
        if (action('ask')) action('ask').disabled=!ask;
      }
      return;
    }
    render();
  }
  const fail = error => { if (modal.open) el.error.textContent = error.message; else notify(error.message); };
  // Mesh imports are transient. Bind their actual loaded bytes, never a filename or project path.
  const meshFiles = new WeakMap();
  async function fileIdentity(bytes) {
    try {
      const hash = await crypto.subtle.digest('SHA-256',bytes);
      return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
    } catch { return null; } // Keep inspection available even if a browser lacks Web Crypto.
  }
  const ink = drawingPad({root, shell, native, menu:el.inkMenu, history:el.inkList, fail,
    pause() {scenePanelApi?.pause(); caddy3d?.pause(); explorerApi?.pause();},
    restore() {scenePanelApi?.resize(); caddy3d?.resize(); explorerApi?.resize();},
    openModel(key,leave) {
      const item = book.byKey.get(key);
      if (!item || item.archived || book.latest.get(item.scene.id)?.archived) return false;
      leave(); openSnapshot(key);
    },
    freeze() {
      const viewer = activeProduct==='scene' ? scenePanelApi : activeProduct==='caddy' ? (viewMode==='3d' && caddy3d) : explorerApi;
      const frame = viewer && viewer.freeze();
      if(!frame) throw Error('Open a 3D model or switch this reference to 3D first.');
      const {canvas,pose,camera,part,snapshot,model} = frame;
      const common = {pose,camera,part};
      if(activeProduct!=='scene') return {canvas,source:{...common,kind:'reference',reference:activeProduct,variant:frame.id,label:frame.id}};
      if(snapshot) {
        const item = currentView();
        if(!item || item.key!==snapshot || frame.id!==snapshot || item.archived || book.latest.get(item.scene.id)?.archived)
          throw Error('Open an available snapshot to draw on.');
        return {canvas,source:{...common,kind:'scene',snapshot,revision:model.revision,label:model.title}};
      }
      const files = meshFiles.get(model);
      if(!files || !files.every(Boolean)) throw Error('Reimport this STL in a secure window for an exact file identity.');
      return {canvas,source:{...common,kind:'stl',files}};
    },
  });
  const events = new AbortController();
  const options = {signal:events.signal};
  root.addEventListener('keydown', event => {
    if (ink.open()) return;
    if (event.key==='Escape' && el.inkMenu.open) {
      el.inkMenu.open=false; el.inkMenu.querySelector('summary').focus(); return;
    }
    if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || shell.querySelector('dialog[open]')) return;
    if (event.key === 'Escape' && el.toolbox.open) {
      el.toolbox.open = false;
      el.toolbox.querySelector('summary').focus();
    } else if (event.key === '/' && !event.target.closest('input,textarea,select,[contenteditable]')) {
      event.preventDefault();
      setNav('memory');
    }
  },options);
  modal.addEventListener('close', () => { if (!modal.open && deferredAsk) notify(''); }, options);
  root.addEventListener('click',event=>{
    if (!el.inkMenu.contains(event.target)) el.inkMenu.open=false;
    if (ink.open()) { el.toolbox.open=false; return; }
    const calloutSvg = event.target.closest('[data-markup-id]');
    if (calloutSvg) {
      selectedMarkupId = calloutSvg.dataset.markupId;
      render();
      return;
    }
    const button = event.target.closest('button');
    if (button?.disabled) return;
    const data = button?.dataset ?? {};
    if (el.toolbox.open && (!el.toolbox.contains(event.target) || data.do)) el.toolbox.open = false;
    if (data.do) {
      run(data.do).catch(fail); return;
    }
    if (data.product) { switchProduct(data.product); return; }
    if (data.customScene) { switchProduct('scene', data.customScene); return; }
    if (data.markupFocus) {
      const found = parsedMarkups().find(item => item.markup.id === data.markupFocus);
      if (found) {
        const m = found.markup;
        selectedMarkupId = m.id;
        if (m.space === '3d') {
          if (m.scene.startsWith('caddy:')) {
            viewMode = '3d';
            if (packet.engineering.caddy_options.includes(m.option)) view.option = m.option;
            if (Object.hasOwn(members, m.part)) view.part = m.part;
            view.sample = m.sample;
            if (activeProduct !== 'caddy') switchProduct('caddy');
            else render();
            caddy3d?.focusMarkup(m);
          } else if (book.byKey.has(m.scene) || runtimeScenes.has(m.scene)) {
            switchProduct('scene', m.scene);
            scenePanelApi?.focusMarkup(m);
          } else if (m.scene.startsWith('guide:')) {
            switchProduct('guide');
          } else if (m.scene.startsWith('compartments:')) {
            switchProduct('compartments');
          }
        } else {
          view.option = m.option;
          view.part = m.part;
          view.sample = m.sample;
          render();
        }
      }
      return;
    }
    if (data.markupPin) {
      const found = parsedMarkups().find(item => item.markup.id === data.markupPin);
      if (found) {
        selectedMarkupId = found.markup.id;
        view.option = found.markup.option;
        view.part = found.markup.part;
        view.sample = found.markup.sample;
        render();
        showPin();
        const ta = el.detail.querySelector('textarea');
        if (ta) ta.value = `[Callout #${found.number} · ${members[found.markup.part]}] ${found.markup.note}`;
      }
      return;
    }
    if (data.markupRemove) {
      if (!removeMarkup || pending) return;
      const id = data.markupRemove;
      pending = true;
      removeMarkup(id).then(() => {
        if (selectedMarkupId === id) selectedMarkupId = null;
        render();
      }).catch(fail).finally(() => { pending = false; });
      return;
    }
    if (data.index!==undefined) { details(rows[Number(data.index)],Number(data.index)); return; }
    if (markupMode && event.target.closest('[data-el=drawing]')) return;
    const part = data.part || event.target.closest('[data-member]')?.dataset.member;
    if (part) { view.part=part; if (modal.open) modal.close(); }
    else if (data.option) view.option = data.option;
    else if (data.field) view[data.field] = data.value==='null' ? null : Number(data.value);
    else return;
    render();
  }, options);
  el.load.addEventListener('input',()=>{view.sample=el.load.valueAsNumber;render();},options);
  // Match Motion Lab: drag the force handle between existing samples, never interpolate a verdict.
  let drag, drawDrag;
  function svgCoords(event) {
    const pt = el.drawing.createSVGPoint();
    pt.x = event.clientX; pt.y = event.clientY;
    const ctm = el.drawing.getScreenCTM();
    if (!ctm) return { x: 385, y: 210 };
    const mapped = pt.matrixTransform(ctm.inverse());
    return { x: Math.max(115, Math.min(655, mapped.x)), y: Math.max(60, Math.min(362, mapped.y)) };
  }
  el.drawing.addEventListener('pointerdown',event=>{
    if (event.button!==0 || !event.isPrimary) return;
    if (markupMode && addMarkup) {
      if (event.target.closest('[data-markup-id]')) return;
      const start = svgCoords(event);
      const part = event.target.closest('[data-member]')?.dataset.member || view.part;
      const preview = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      preview.setAttribute('class', 'es-callout-preview');
      preview.setAttribute('x', String(start.x));
      preview.setAttribute('y', String(start.y));
      preview.setAttribute('width', '0');
      preview.setAttribute('height', '0');
      preview.setAttribute('rx', '4');
      el.drawing.append(preview);
      drawDrag = { start, current: start, part, preview, pointerId: event.pointerId };
      el.drawing.setPointerCapture(event.pointerId);
      event.preventDefault();
      return;
    }
    const handle = event.target.closest('[data-drag=load]');
    if (!handle) return;
    drag = {x:event.clientX, start:packet.forces[view.sample], scale:Number(handle.dataset.gain)*el.drawing.getScreenCTM().a};
    el.drawing.setPointerCapture(event.pointerId);
  },options);
  el.drawing.addEventListener('pointermove',event=>{
    if (drawDrag && el.drawing.hasPointerCapture(event.pointerId)) {
      const cur = svgCoords(event);
      drawDrag.current = cur;
      const x = Math.min(drawDrag.start.x, cur.x), y = Math.min(drawDrag.start.y, cur.y);
      const w = Math.abs(cur.x - drawDrag.start.x), h = Math.abs(cur.y - drawDrag.start.y);
      drawDrag.preview.setAttribute('x', String(x));
      drawDrag.preview.setAttribute('y', String(y));
      drawDrag.preview.setAttribute('width', String(w));
      drawDrag.preview.setAttribute('height', String(h));
      return;
    }
    if (!drag || !el.drawing.hasPointerCapture(event.pointerId)) return;
    const force = drag.start + (event.clientX - drag.x)/drag.scale;
    const nearest = packet.forces.reduce((i,f,j)=>Math.abs(f-force)<Math.abs(packet.forces[i]-force)?j:i,0);
    if (nearest!==view.sample) { view.sample=nearest; render(); }
  },options);
  el.drawing.addEventListener('pointerup',event=>{
    if (!drawDrag || drawDrag.pointerId !== event.pointerId) return;
    const cur = svgCoords(event);
    const { start, part, preview } = drawDrag;
    preview.remove();
    drawDrag = null;
    const dx = cur.x - start.x, dy = cur.y - start.y;
    const isBox = Math.hypot(dx, dy) >= 8 && Math.abs(dx) >= 6 && Math.abs(dy) >= 6;
    const linked = anchor ? rows.indexOf(anchor.raw) : -1;
    showMarkupDialog({
      kind: isBox ? 'box' : 'pin',
      x: isBox ? Math.min(start.x, cur.x) : start.x,
      y: isBox ? Math.min(start.y, cur.y) : start.y,
      w: isBox ? Math.abs(dx) : 0,
      h: isBox ? Math.abs(dy) : 0,
      option: view.option,
      part,
      sample: view.sample,
      pinIndex: linked >= 0 ? linked : null,
    });
  },options);
  el.drawing.addEventListener('lostpointercapture',()=>{
    drag=null;
    if (drawDrag) { drawDrag.preview.remove(); drawDrag = null; }
  },options);
  el.importStl.addEventListener('change', async () => {
    const files = el.importStl.files;
    try { await loadStlFiles(files); } catch (error) { fail(error); }
    el.importStl.value = '';
  }, options);
  el.stage3d.addEventListener('dragover', e => { e.preventDefault(); }, options);
  el.stage3d.addEventListener('drop', async e => {
    e.preventDefault();
    if (e.dataTransfer?.files?.length) {
      try { await loadStlFiles(e.dataTransfer.files); } catch (error) { fail(error); }
    }
  }, options);
  el.import.addEventListener('change',async()=>{
    const file=el.import.files[0]; el.import.value=''; if (!file) return;
    try {
      if (file.size>131072) throw Error('File exceeds 128 KB.');
      const raw = new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await file.arrayBuffer());
      if (!active) return;
      if (raw.startsWith('{\n  "schema": 1,\n  "type": "caddy-comparison"')) explore(openComparison(packet,raw));
      else {
        let maybeScene = null;
        try {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.schema === 'workshop-scene/1') maybeScene = parsed;
        } catch { /* fall through to pin restore */ }
        if (maybeScene) {
          if (!publishScene) throw Error('Read only: cannot import scenes.');
          const old = book.latest.get(maybeScene.id?.trim?.());
          if (old && !maybeScene.evolution?.previous) {
            if (!window.confirm(`Append a revision to ${old.scene.title} (${old.key})? The previous snapshot will be kept.`)) return;
            maybeScene.evolution = {...maybeScene.evolution,previous:old.key};
          }
          const id = await publishScene(JSON.stringify(maybeScene));
          if (modal.open) modal.close();
          renderProductBar();
          switchProduct('scene', book.latest.get(id)?.key || id);
          notify(`Imported 3D scene "${maybeScene.title}".`);
        } else {
          restore(raw);
        }
      }
    } catch(error) { fail(error); }
  },options);
  render();
  if (!native && previewRows?.length) {
    sceneRows = [...previewRows]; book = evolution(sceneRows);
    const first = activeSnapshots(book)[0];
    if (first) openSnapshot(first.key);
  }
  return {
    reopen(index) {
      try {
        if (!rows[index]) throw Error('This question is unavailable. No view was restored.');
        restore(rows[index]);
      } catch (error) { fail(error); }
    },
    syncModel(info) {
      sessionModel = info;
      if (modal.open && el.detail.querySelector('[data-adviser-note]')) updateModelDisplay();
    },
    syncExchange(handler) {
      exchange = handler;
    },
    syncNotes(saved, handler) {
      notes = [...saved]; addNote = handler;
      if (refreshCompare && modal.open) refreshCompare();
    },
    syncDrawings(rows, read, save, send) { ink.sync(rows, read, save, send); },
    syncMarkups(saved, onAdd, onRemove, onSend) {
      markups = [...saved];
      addMarkup = onAdd;
      removeMarkup = onRemove;
      sendMarkups = onSend || null;
      if (!addMarkup) markupMode = false;
      render();
      explorerApi?.refresh?.();
      scenePanelApi?.refresh?.();
    },
    syncVisual(discuss) {
      // Only saved scene geometry; no private media provider or local file lookup.
      visuals.access(discuss);
    },
    syncScenes(saved, onPublish, onLog) {
      const changed = sceneRows.length !== saved.length || saved.some((raw,i) => raw !== sceneRows[i]) || Boolean(onLog) !== Boolean(logIteration);
      publishScene = onPublish;
      logIteration = onLog;
      if (!changed && !awaitingDesign && !historyError) return;
      const old = book;
      const selected = currentView();
      try { book = evolution(saved); historyError = false; }
      catch { book = evolution([]); historyError = true; logIteration = publishScene = null; }
      sceneRows = [...saved];
      renderProductBar();
      const now = activeSnapshots(book);
      if (awaitingDesign) {
        const choice = lastDesign?.read();
        if (typeof choice === 'string') return switchProduct(choice);
        if (now.length) return openSnapshot(now.find(item => item.scene.id === choice?.scene)?.key ?? now[0].key);
        awaitingDesign = Boolean(choice);
        if (historyError) refreshPanels();
        return;
      }
      if (selected) {
        const head = book.latest.get(selected.scene.id);
        const next = old.latest.get(selected.scene.id) === selected && activeScreen === 'review' && !ink.open() ? head : currentView();
        if (!next) {
          switchProduct('caddy');
        } else if (next.key !== selected.key || JSON.stringify(next.scene) !== JSON.stringify(selected.scene)) {
          switchProduct('scene',next.key,true);
        } else {
          scenePanelApi?.syncHistory(book,next);
        }
      } else if (activeProduct !== 'scene' && activeScreen === 'review' && !ink.open()) {
        const newest = now.find(i => !old.latest.has(i.scene.id));
        if (newest) openSnapshot(newest.key);
      }
      refreshPanels();
    },
    syncBench(saved, onAdd, onRemove) {
      benchRows = [...saved];
      addBench = onAdd;
      removeBench = onRemove;
      if (activeScreen === 'measurements' && benchPanelApi) benchPanelApi.refresh();
    },
    syncHandoffs(read, askPoint, slot) {
      const changed = Boolean(plates.read)!==Boolean(read) || Boolean(plates.ask)!==Boolean(askPoint) || plates.slot!==slot;
      Object.assign(plates,{read, ask:askPoint, slot});
      if (changed) {
        library?.destroy(); library = null;
        if (activeScreen === 'handoffs') showHandoffs();
      }
    },
    syncJobs(panel, journal, boot, invoke, controls) {
      kit = boot ? {panel,journal:journal.map(raw=>JSON.parse(raw)),boot,invoke,controls} : null;
      if (kit) kit.invalid = kit.journal.some(row=>row.status==='INVALID');
      if (!kit || kit.invalid || !kit.invoke || !kit.controls?.save || (kitState.boot !== null && kitState.boot !== kit.boot)) {
        clearKitState();
      } else {
        kitState.boot = kit.boot;
        try {
          const parsed = kit.controls?.raw ? JSON.parse(kit.controls.raw) : {};
          const next = {};
          for (const key of ['research_audit','drawings_docs','scout','implement']) {
            const rev = parsed[key]?.revision ?? 0;
            next[key] = rev;
            if (kitState.revisions && kitState.revisions[key] !== rev) {
              for (const entry of [...kitState.efforts.keys()]) if (entry.endsWith(':' + key)) kitState.efforts.delete(entry);
            }
          }
          kitState.revisions = next;
        } catch { clearKitState(); }
      }
      if (refreshJobs && modal.open) {
        if (!kit || kit.invalid) return historyBlocked();
        refreshJobs(kit.journal,boot,kit.invoke,kit.controls,newPins);
      }
      newPins=[];
    },
    sync(questions, handler, send) {
      const replaced = rows.some((v,i)=>v!==questions[i]), changed = replaced || rows.length!==questions.length;
      if (replaced) clearKitState();
      if (replaced && refreshJobs && modal.open) dialog('Questions changed','<p>Reopen Agents and review the exact question. If you already requested a check, inspect Activity first.</p>');
      if (changed && refreshJobs && modal.open) newPins = questions.slice(rows.length).map(workerPin);
      rows = [...questions]; save = handler; ask = send;
      if (action('ask')) action('ask').disabled = !ask || pending || (sessionModel?.real && sessionModel.ready && !sessionModel.selected);
      el.count.hidden = !rows.length; el.count.textContent = rows.length;
      if (action('save')) action('save').disabled = !save || pending;
      if (changed && modal.open && el.detail.querySelector('.es-pins button')) list();
    },
    destroy(){active=false;ink.destroy();visuals.destroy();assemblies.destroy();library?.destroy();caddy3d?.destroy();explorerApi?.destroy?.();scenePanelApi?.destroy?.();clearKitState();events.abort();clearTimeout(timer);modal.close();root.replaceChildren();},
  };
}
