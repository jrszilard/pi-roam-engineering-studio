import { openIssues } from './evolution.js';
import { assemblyKey, inspectAssembly } from './assembly-data.js';
import { assemblyProjection } from './assembly-projection.js';

// An owner packet is inert data, never executable markup. No DOM IDs or global selection.
const aEsc = (x) =>
  String(x).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[c]);
const aColors = ['#7753b8', '#ac632e', '#2372ad', '#00776a', '#ac5069', '#464d9a'];
const aVer = (v) => 'V' + aEsc(v);
const aBtn = (command, label, active, cls = '', tip = '') =>
  `<button type="button" class="${cls}" data-a="${aEsc(command)}"${active == null ? '' : ` aria-pressed="${!!active}"`}${tip ? ` aria-label="${aEsc(tip)}" title="${aEsc(tip)}"` : ''}>${label}</button>`;
const aFact = (m) =>
  m[1] > 0.00001 ? m[1].toFixed(3) + ' mm³ overlap' : m[0] === 0 ? 'Contact' : m[0].toFixed(2) + ' mm gap';
const aSet = (op, choices, choice) =>
  `<div class="ax-set">${choices.map(([key, label]) => aBtn(op + ':' + key, aEsc(label), key === choice)).join('')}</div>`;

// A source edge means parts actually carried into another configuration. Route long edges above
// the row and nearby ones below it. Labels refer to installed counts, not exported meshes.
function supplyGraph({ rows, builds }, revision) {
  const order = [];
  function add(v) {
    if (order.includes(v)) return;
    for (const source of rows.get(v).keys()) if (source !== v) add(source);
    order.push(v);
  }
  builds.forEach(add);
  const links = order.flatMap((v, i) =>
    [...rows.get(v)]
      .filter(([src]) => src !== v)
      .map(([src, map]) => ({ src, v, i, j: order.indexOf(src), count: [...map.values()].flat().length })),
  );
  if (!links.length) return '';
  const focus = order.length > 7 ? links.filter((e) => e.v === revision || e.src === revision) : links;
  const width = order.length * 88,
    height = 162,
    mid = 91,
    x = (i) => 44 + i * 88;
  const wires = focus
    .map(({ src, v, i, j, count }) => {
      const a = x(j),
        b = x(i),
        sign = i - j === 1 ? 1 : -1,
        top = mid + sign * 17;
      const rise = sign * (i - j === 1 ? 29 : Math.min(63, 14 + 15 * (i - j)));
      const label = top + rise;
      return `<g class="ax-source-${builds.indexOf(src) % aColors.length} ${[src, v].includes(revision) ? 'ax-heavy' : ''}"><title>${aVer(src)} → ${aVer(v)} · ${count} pieces</title>
    <path d="M${a} ${top} C${a} ${top + (rise * 4) / 3} ${b} ${top + (rise * 4) / 3} ${b} ${top + sign * 4}" fill="none" stroke="currentColor"/>
    <path d="M${b - 4} ${top + sign * 8}l4 ${-sign * 8} 4 ${sign * 8}z" fill="currentColor"/>
    <circle cx="${(a + b) / 2}" cy="${label}" r="10" fill="white"/><text x="${(a + b) / 2}" y="${label + 4}" fill="currentColor">${count}</text></g>`;
    })
    .join('');
  const nodes = order
    .map(
      (v, i) =>
        `<g role="button" tabindex="0" aria-label="Inspect ${aVer(v)}" aria-pressed="${v === revision}" data-a="history:${aEsc(v)}" class="ax-source-${builds.indexOf(v) % aColors.length}"><rect x="${x(i) - 28}" y="${mid - 17}" rx="7" width="56" height="34" stroke="currentColor"/><text x="${x(i)}" y="${mid + 5}">${aVer(v)}</text></g>`,
    )
    .join('');
  return `<div class="ax-panel ax-dag"><h3>Parts carried forward</h3><small>Each arrow counts pieces reused from their source revision${order.length > 7 ? ' · selected edges only' : ''}.</small><div><svg role="group" aria-label="Reused parts" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${wires}${nodes}</svg></div></div>`;
}

// Only explicit QA parents link trials. A second graph shows direct suppliers of the assembly.
function assemblyHistory(model, revision) {
  const { data, rows, versions, builds } = model,
    h = data.history[revision];
  const attempts = versions.filter((v) => data.history[v].attempt),
    studies = versions.filter((v) => !data.history[v].attempt);
  const branch = attempts.map((v) => {
    const parent = data.history[v].parent;
    return `${parent ? `<span>${aVer(parent)} → </span>` : ''}${aBtn('history:' + v, aVer(v), v === revision, 'ax-small')}`;
  });
  const trail = attempts.every((v, i) => (data.history[v].parent || null) === (attempts[i - 1] || null))
    ? attempts.map((v) => aBtn('history:' + v, aVer(v), v === revision, 'ax-small')).join(' → ')
    : branch.join(' · ');
  const cards = versions
    .map((v) => {
      const node = data.history[v];
      const ancestry = node.parent
        ? `Trial after ${aVer(node.parent)}`
        : node.attempt
          ? 'First linked trial'
          : 'No linked trial';
      const supply = rows.get(v);
      return aBtn(
        'history:' + v,
        `<b>${aVer(v)}</b><span><strong>${aEsc(node.label)}</strong><small>${ancestry} · ${aEsc(node.geom.slice(0, 8))}</small></span>${supply ? '<span>›</span>' : ''}`,
        revision === v,
        'ax-version',
      );
    })
    .join('');
  const items = Object.keys(h.items)
    .map((c) => aEsc(c) + (h.counts?.[c] > 1 ? ' ×' + h.counts[c] : ''))
    .join(' · ');
  const uses = builds.filter((v) => rows.get(v).has(revision) && v !== revision);
  return `${supplyGraph(model, revision)}<div class="ax-panel ax-qa"><div><h3>Trial sequence</h3><div class="ax-flex">${trail}</div></div>${studies.length ? `<div><h3>Unlinked studies</h3><div class="ax-flex">${studies.map((v) => aBtn('history:' + v, aVer(v), v === revision, 'ax-small')).join('')}</div></div>` : ''}</div><div class="ax-history"><section><h3>Revision ledger</h3>${cards}</section><section class="ax-summary"><span class="ax-over">${aEsc(h.date || 'Undated')} · ${aEsc(h.attempt || 'Study')} ${aEsc(h.outcome || '')}</span><h2>${aVer(revision)} · ${aEsc(h.label)}</h2><p>${aEsc(h.note)}</p><p><b>Exported parts</b><br>${items}</p>${rows.has(revision) ? aBtn('visit:' + revision, 'Inspect this assembly →', null, 'ax-primary') : '<p>No installed map. Placement is unknown.</p>'}${uses.length ? `<p><b>Parts retained in</b></p><div class="ax-flex">${uses.map((v) => aBtn('visit:' + v, `${aVer(v)} · ${[...rows.get(v).get(revision).values()].flat().length} kept`)).join('')}</div>` : ''}<p>Trial parents describe testing order, not geometry inheritance. Each assembly can use several source revisions.</p><details><summary>Export identity</summary><p>STL · ${aEsc(h.geom)}</p><p>STEP · ${aEsc(h.step)}</p>${h.commit ? `<p>Handoff commit · ${aEsc(h.commit)}</p>` : ''}</details></section></div>`;
}
export function mountAssembly(root, model, options = {}) {
  const { data: d, builds, rows } = model,
    sys = d.system,
    H = d.history,
    labels = Object.keys(d.groups);
  const abort = new AbortController(),
    listen = (event, cb) => root.addEventListener(event, cb, { signal: abort.signal });
  const sourceName = (src) => 'From V' + src;
  const groupsFor = (n) =>
    new Map([
      ...Object.entries(d.groups),
      ...[...rows.get(n)].map(([src, list]) => [sourceName(src), [...list.values()].flat()]),
    ]);
  const valid = (p) =>
    p &&
    builds.includes(p.version) &&
    d.slots.includes(p.slot) &&
    (!p.group || groupsFor(p.version).get(p.group)?.includes(p.slot));
  let work = valid(options.focus) ? { ...options.focus } : { ...d.default },
    v = work.version,
    k = work.slot,
    group = work.group || '',
    other = '',
    page = 'system',
    revision = v;
  let pose = Object.keys(d.poses[v])[0],
    position = sys.home,
    spread = 0.73,
    separation = 0,
    contents = true,
    mode = 'focus',
    inspecting = '',
    level = 0;
  const codes = () => d.sources[v],
    sample = () => d.samples[pose],
    frame = () => d.poses[v][pose];
  const color = {};
  builds.forEach((key, i) => {
    color[key] = aColors[i % aColors.length];
  });
  const targets = () => (group ? groupsFor(v).get(group) : [k]);
  const pinned = () => (work.version === v ? (work.group ? groupsFor(v).get(work.group) : [work.slot]) : []);
  const title = (v, k, g) => g || `${d.sources[v][k]} · ${d.names[k]}`;
  const value = () => frame().pairs[k + ':' + other] || frame().pairs[other + ':' + k];
  const locations = () => d.relations[k];
  const selectedTarget = () => inspecting || locations()[level] || locations()[0];
  function browse(id) {
    const found = locations().indexOf(id);
    inspecting = found < 0 ? id : '';
    if (found >= 0) level = found;
  }
  const el = (name) => root.querySelector('[data-ax="' + name + '"]');
  root.innerHTML = `<section class="es-assembly"><div data-ax="head"></div><div data-ax="tree"></div><div data-ax="body" class="ax-layout"><div class="ax-view"><div data-ax="tools"></div><div class="ax-screen"><canvas tabindex="0" aria-label="Assembly locator. Drag or use arrow keys to rotate. Shift and arrows rotate the separate detail. The controls below also select each part."></canvas><div data-ax="inset" class="ax-inset"></div></div><div data-ax="foot"></div></div><div data-ax="info" class="ax-info"></div></div><div data-ax="history"></div></section>`;
  const container = root.firstElementChild;
  function tree() {
    const providers = [...rows.get(v)].sort(([a], [b]) => builds.indexOf(a) - builds.indexOf(b)),
      active = targets().map((s) => codes()[s]),
      parts = pinned().map((s) => codes()[s]);
    const branches = providers
      .map(([src, list], i) => {
        const chips = [...list]
          .map(([code, keys]) => {
            const target = keys.includes(k) ? k : keys[Math.floor((keys.length - 1) / 2)];
            const name = keys.length > 1 ? d.parts[code].role : d.names[target];
            return aBtn(
              'pick:' + target,
              `<b>${aEsc(code)}</b>${keys.length > 1 ? ' ×' + keys.length : ''}<span>${aEsc(name)}</span>`,
              active.includes(code),
              parts.includes(code) ? 'ax-pinmark' : '',
              `Inspect ${code} · ${name}`,
            );
          })
          .join('');
        const y = (100 * (i + 0.5)) / providers.length;
        return `<div class="ax-branch ax-source-${builds.indexOf(src) % aColors.length}"><div class="ax-parts">${aBtn('from:' + src, aVer(src), group === sourceName(src), 'ax-stamp', 'Highlight pieces from V' + src)}${chips}<small>${[...list.values()].flat().length} ${src === v ? 'new' : 'kept'}</small></div><svg viewBox="0 0 100 100" aria-hidden="true" preserveAspectRatio="none"><path d="M0 50 C42 50 50 ${50 + (50 - y) * providers.length} 100 ${50 + (50 - y) * providers.length}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/></svg></div>`;
      })
      .join('');
    const count = [...rows.get(v).get(v).values()].flat().length;
    el('tree').innerHTML = `<div class="ax-panel"><div class="ax-flex ax-split"><h3>Version tree</h3>${aSet(
      'build',
      builds.map((id) => [id, 'V' + id]),
      v,
    )}</div><div class="ax-flow"><div class="ax-inputs">${branches}</div><div class="ax-output"><b>${aVer(v)} · ${aEsc(H[v].label)}</b><small>${d.slots.length} pieces<br>${count} new · ${d.slots.length - count} reused</small>${aBtn('history:' + v, 'History →', null, 'ax-link')}</div></div></div>`;
  }
  function head() {
    const same = work.version === v && work.slot === k && (work.group || '') === group;
    el('head').innerHTML =
      `<div class="ax-flex ax-split ax-heading"><div><small class="ax-over">${aEsc(d.subtitle)} / ${aEsc(d.component)}</small><h2>${aEsc(d.title)}</h2></div>${aSet(
        'tab',
        [
          ['system', 'Whole assembly'],
          ['detail', 'Component'],
          ['history', 'History'],
        ],
        page,
      )}</div><div class="ax-flex ax-split ax-focus">${aBtn('locate', `<i></i>Working on · ${aVer(work.version)} / ${aEsc(title(work.version, work.slot, work.group))}`, null, 'ax-current')}${page === 'history' ? '' : same ? '<small>Focus pinned</small>' : aBtn('pin', 'Set focus', null, 'ax-link')}</div>`;
  }
  function tools() {
    const whole = page === 'system',
      unavailable = !whole && sample().onlyPair;
    const rel = locations();
    const context =
      whole && rel.length > 1
        ? aSet(
            'level',
            rel.map((id, i) => [String(i), sys.items.find((it) => it.id === id).label]),
            inspecting ? '' : String(level),
          )
        : '';
    el('tools').innerHTML = `<div class="ax-flex ax-split ax-pad">${
      whole
        ? aSet(
            'position',
            sys.positions.map((x, i) => ['' + i, x]),
            '' + position,
          )
        : unavailable
          ? aBtn('restore', 'Restore assembly')
          : aSet(
              'mode',
              [
                ['focus', 'Highlight'],
                ['source', 'By version'],
                ['isolate', 'Isolate'],
              ],
              mode,
            )
    }${whole ? aBtn('contents', contents ? 'Hide cases' : 'Show cases', null, 'ax-small') : ''}</div>${context ? `<div class="ax-flex ax-row"><small>Locate at</small>${context}</div>` : ''}<div class="ax-flex ax-camera">${[
      ['iso', '3D'],
      ['front', 'Front'],
      ['side', 'Side'],
      ['top', 'Top'],
      ['near', 'Frame'],
      ['out', '−'],
      ['in', '+'],
    ]
      .map(([n, l]) =>
        aBtn(
          'camera:' + n,
          l,
          null,
          'ax-small',
          n === 'in' ? 'Zoom in' : n === 'out' ? 'Zoom out' : n === 'near' ? 'Frame selection' : l + ' view',
        ),
      )
      .join('')}</div>`;
    const val = whole ? spread : separation;
    el('foot').innerHTML =
      `${unavailable ? '' : `<div class="ax-flex ax-slider">${aBtn('spread:0', 'Assemble', val === 0, 'ax-small')}<input type="range" min="0" max="100" step="1" value="${Math.round(val * 100)}" aria-label="Exploded presentation"><output>${Math.round(val * 100)}%</output>${aBtn('spread:100', 'Explode', val === 1, 'ax-small')}</div>`}<div class="ax-pad ax-hint" data-ax="hint"></div>`;
    el('inset').hidden = !whole;
    if (whole)
      el('inset').innerHTML =
        `<span class="ax-over">Separate detail</span><b>${aEsc(title(v, k, group))}</b><small>${inspecting ? 'Viewing another part' : group ? 'Link from ' + aEsc(d.names[k]) : 'Function only · not a mount'}</small>${aBtn(inspecting ? 'relink' : 'tab:detail', inspecting ? 'Show link' : 'Inspect part →', null, 'ax-link')}`;
  }
  function summary() {
    const whole = page === 'system';
    el('hint').innerHTML = whole
      ? '<b>Drag either view to rotate.</b> Separation is for inspection, not a motion or removal path.'
      : separation > 0
        ? '<b>Exploded view.</b> Distances are hidden until reassembled.'
        : `<b>${aEsc(sample().label)}</b> · ${aEsc(sample().text)}`;
    if (whole) {
      const target = sys.items.find((it) => it.id === selectedTarget());
      el('info').innerHTML =
        `<h3>${aEsc(target.label)}</h3><p>${aEsc(target.role)}</p><div class="ax-selectors">${Object.entries(
          sys.groups,
        )
          .map(([g, label]) => aBtn('system:' + g, aEsc(label), g === target.group))
          .join(
            '',
          )}</div><div class="ax-caution">${inspecting ? 'Exploring the organizer. The separate detail keeps its selection.' : aEsc(sys.link)}</div><p>${aEsc(sys.limit)}</p><small>Display only · STEP ${sys.step.slice(0, 8)}</small>`;
      return;
    }
    const src = d.parts[codes()[k]],
      c = codes()[k],
      siblings = d.slots.filter((s) => codes()[s] === c),
      previous = builds[builds.indexOf(v) - 1];
    const pairs = Object.entries(frame().pairs)
      .map(([id, m]) => [id.split(':'), m])
      .filter(([ab]) => ab.includes(k))
      .map(([ab, m]) => [ab.find((x) => x !== k), m])
      .sort((a, b) => b[1][1] - a[1][1] || a[1][0] - b[1][0]);
    const instances =
      siblings.length > 1
        ? `<div class="ax-flex">${siblings.map((s) => aBtn('pick:' + s, aEsc(d.names[s]), s === k, 'ax-small')).join('')}</div>`
        : '';
    const trail = builds
      .map((n) => aBtn('build:' + n, `${aVer(n)}<br><b>${aEsc(d.sources[n][k])}</b>`, v === n, 'ax-small'))
      .join('<span>›</span>');
    const provenance =
      src.v === v ? (previous ? `Replaces ${d.sources[previous][k]}.` : 'Original set.') : `Kept from V${src.v}.`;
    const links = group
      ? targets()
          .map((s) => aBtn('pick:' + s, `${aEsc(codes()[s])} · ${aEsc(d.names[s])} →`))
          .join('')
      : pairs
          .map(
            ([s, m]) =>
              `<div class="ax-pair">${aBtn('pair:' + s, `<span>${aEsc(codes()[s])} · ${aEsc(d.names[s])}</span><b>${separation ? '' : aFact(m)}</b>`, s === other)}${aBtn('pick:' + s, '›', null, 'ax-small', 'Trace ' + d.names[s])}</div>`,
          )
          .join('');
    el('info').innerHTML =
      `<h3>${aEsc(title(v, k, group))}</h3>${group ? '' : `<p>${aEsc(provenance)} <code>${src.hash.slice(0, 8)}</code></p>${instances}<div class="ax-flex ax-trail">${trail}</div>`}<div class="ax-flex ax-samples">${Object.keys(
        d.poses[v],
      )
        .map((n) =>
          aBtn(
            'pose:' + n,
            aEsc(d.samples[n].label),
            n === pose,
            'ax-small' + (d.samples[n].warning ? ' ax-risk' : ''),
          ),
        )
        .join(
          '',
        )}</div><div class="ax-flex ax-split"><h3>${group ? 'Members' : 'Interfaces'}</h3>${other && !sample().onlyPair ? aBtn('clear', 'Clear pair', null, 'ax-small') : ''}</div><div class="ax-list">${links || '<p>No recorded pairs.</p>'}</div>${group ? '' : `<details><summary>Source identity</summary><p>${aEsc(src.stl)} · SHA-256 ${src.hash}</p><p>Source STEP ${H[src.v].step}</p><p>${aEsc(H[src.v].attempt)} · handoff commit ${H[src.v].commit}</p><p>CAD instance ${aEsc(k)}, not a physical serial number. Gaps are selected STEP pair samples only. Contact means no positive common above the source threshold.</p></details>`}`;
  }
  function updateProjection() {
    const chosen = page === 'detail' && other ? value() : null;
    const label = chosen
      ? codes()[k] + ' ↔ ' + codes()[other] + (separation ? '' : ' · ' + aFact(chosen))
      : title(v, k, group);
    viewer.set({
      page,
      v,
      pose,
      position,
      spread,
      separation,
      contents,
      active: targets(),
      pinned: pinned(),
      target: selectedTarget(),
      other: page === 'detail' ? other : '',
      isolate: mode === 'isolate' || sample().onlyPair,
      source: mode === 'source' && !sample().onlyPair,
      colors: color,
      related: !inspecting,
      label,
      witness: chosen?.[2],
    });
  }
  function render() {
    container.dataset.page = page;
    head();
    const history = page === 'history';
    el('history').hidden = !history;
    el('body').hidden = history;
    el('tree').hidden = history;
    if (history) {
      el('history').innerHTML = assemblyHistory(model, revision);
      return;
    }
    tree();
    tools();
    summary();
    updateProjection();
    const groupLine = document.createElement('div');
    groupLine.className = 'ax-flex ax-groups';
    groupLine.innerHTML =
      `<small>Subassembly</small>` +
      labels.map((name, i) => aBtn('group:' + i, aEsc(name), group === name, 'ax-small')).join('');
    el('tree').append(groupLine);
  }
  function reset() {
    pose = Object.keys(d.poses[v])[0];
    mode = 'focus';
    separation = 0;
    inspecting = other = '';
    viewer.camera('iso', 1);
  }
  function setSpread(n) {
    const fraction = Math.min(1, Math.max(0, n / 100));
    if (page === 'system') spread = fraction;
    else if (!sample().onlyPair) separation = fraction;
    el('foot').querySelector('output').textContent = Math.round(fraction * 100) + '%';
    for (const btn of el('foot').querySelectorAll('[data-a]'))
      btn.setAttribute('aria-pressed', String(btn.dataset.a === 'spread:' + n));
    summary();
    updateProjection();
  }
  function act(op, a) {
    if (op === 'tab') {
      if (page === 'history') revision = v;
      page = a;
      revision = v;
      inspecting = '';
      if (page === 'system') reset();
    }
    if (op === 'locate') {
      v = work.version;
      k = work.slot;
      group = work.group || '';
      page = 'system';
      reset();
      viewer.camera('iso', 0);
    }
    if (op === 'pin') {
      work = { version: v, slot: k, group };
      options.save?.(work);
      inspecting = '';
    }
    if (op === 'history') {
      revision = a;
      page = 'history';
    }
    if (op === 'build' || op === 'visit') {
      if (!builds.includes(a)) return;
      if (!labels.includes(group)) group = '';
      v = a;
      reset();
      if (op === 'visit') page = 'detail';
    }
    if (op === 'from') {
      group = sourceName(a);
      k = targets()[0];
      reset();
    }
    if (op === 'restore') reset();
    if (op === 'level') {
      level = Number(a);
      inspecting = '';
    }
    if (op === 'system') {
      browse(sys.items.find((it) => it.group === a && !it.contents).id);
    }
    if (op === 'relink') inspecting = '';
    if (op === 'contents') {
      contents = !contents;
      if (!contents && sys.items.find((it) => it.id === inspecting)?.contents) inspecting = '';
    }
    if (op === 'position') position = Number(a);
    if (op === 'group') {
      group = labels[+a];
      k = d.groups[group][0];
      reset();
    }
    if (op === 'pick') {
      k = a;
      group = other = inspecting = '';
      if (sample().onlyPair) reset();
      mode = 'focus';
    }
    if (op === 'pair') {
      other = a;
      mode = 'focus';
    }
    if (op === 'clear') {
      other = '';
      mode = 'focus';
    }
    if (op === 'pose') {
      pose = a;
      group = '';
      [k, other] = sample().pair;
      mode = 'focus';
      separation = 0;
      viewer.camera('iso', 1);
    }
    if (op === 'mode') {
      if (sample().onlyPair) reset();
      mode = a;
      if (mode === 'source') other = '';
    }
    if (op === 'camera') {
      viewer.camera(a);
      return;
    }
    if (op === 'spread') {
      el('foot').querySelector('input').value = a;
      setSpread(+a);
      return;
    }
    render();
  }
  const viewer = assemblyProjection(el('body').querySelector('canvas'), d, (j, s) => {
    if (j) act('pick', s);
    else {
      browse(s);
      render();
    }
  });
  listen('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('g[data-a]')) {
      e.preventDefault();
      e.target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    }
  });
  listen('click', (e) => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    const [op, a] = b.dataset.a.split(':');
    act(op, a);
    if (!e.detail && !b.isConnected)
      [...root.querySelectorAll('[data-a]')]
        .find((n) => n.dataset.a === b.dataset.a && !n.closest('[hidden]'))
        ?.focus({ preventScroll: true });
  });
  listen('input', (e) => {
    if (e.target.type === 'range') setSpread(Number(e.target.value));
  });
  render();
  return {
    destroy() {
      abort.abort();
      viewer.destroy();
      root.replaceChildren();
    },
  };
}

// Bind a local immutable projection to its exact Review snapshot. No fallback by family or recency.
export function assemblyBrowser({ root, design, history, go, open }) {
  let reader = null,
    slot = null,
    items = [],
    mounted = null,
    current = null,
    last = null,
    generation = 0;
  function close() {
    generation++;
    mounted?.destroy();
    mounted = null;
    current = null;
    root.replaceChildren();
  }
  function match(item) {
    return (
      reader &&
      items.some(
        (i) =>
          i.key === item.key &&
          i.project === item.project &&
          i.version === item.version &&
          assemblyKey(i) === assemblyKey(item),
      )
    );
  }
  async function show(item) {
    if (!match(item)) return;
    close();
    current = item;
    const token = generation,
      key = assemblyKey(item);
    const actions = document.createElement('div');
    actions.className = 'es-assembly-link';
    const back = document.createElement('button'),
      view = document.createElement('button');
    back.textContent = '← History';
    back.onclick = () => go('evolution');
    view.textContent = 'Open Design view';
    view.onclick = () => open(item.key);
    const warnings = document.createElement('div');
    warnings.className = 'es-source-issues';
    const body = document.createElement('div');
    body.textContent = 'Loading the linked assembly…';
    actions.append(back, view);
    if (items.length > 1) {
      const choose = document.createElement('button');
      choose.textContent = 'All assemblies';
      choose.onclick = () => { close(); index(); };
      actions.append(choose);
    }
    root.append(actions, warnings, body);
    go('assembly');
    try {
      const raw = await reader(item.key, key);
      if (token !== generation || !match(item)) return;
      const data = JSON.parse(raw);
      if (item.version !== 'v' + data.default?.version) throw Error('Unbound version');
      const model = inspectAssembly(data, item.project);
      last = item;
      let focus = null;
      try {
        const choice = JSON.parse(slot?.read() || 'null');
        if (choice?.key === key && choice.snapshot === item.key) focus = choice.focus;
      } catch {
        /* malformed old preference */
      }
      mounted = mountAssembly(body, model, {
        focus,
        save(next) {
          if (token === generation && match(item))
            slot?.set(JSON.stringify({ key, snapshot: item.key, focus: next }));
        },
      });
    } catch {
      if (token === generation)
        body.textContent =
          'The exact assembly is missing, changed or unavailable. Reopen its source packet. Other versions were not substituted.';
    }
  }
  function links(container, views) {
    container.replaceChildren();
    container.hidden = !reader || !views.length;
    if (container.hidden) return;
    for (const item of views) {
      const row = document.createElement('div');
      row.className = 'es-assembly-link';
      const heading = document.createElement('div'),
        title = document.createElement('strong'),
        meta = document.createElement('small');
      title.textContent = item.scene.title;
      meta.textContent = `${item.project} · ${item.version} · ${item.revision || item.scene.revision}`;
      try {
        const stored = JSON.parse(slot?.read() || 'null');
        if (
          stored?.key === assemblyKey(item) &&
          stored.snapshot === item.key &&
          stored.focus?.version &&
          stored.focus?.slot
        ) {
          meta.textContent +=
            ' · Working on V' + stored.focus.version + ' / ' + (stored.focus.group || 'slot ' + stored.focus.slot);
        }
      } catch {
        /* A preference cannot authorize a packet. */
      }
      heading.append(title, meta);
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Version tree & assembly';
      if (container === design && views.length === 1) {
        heading.hidden = true;
        button.title = title.textContent + ' · ' + meta.textContent;
      }
      button.onclick = () => show(item);
      row.append(heading, button);
      container.append(row);
    }
  }
  function index() {
    root.replaceChildren();
    const title = document.createElement('h2');
    title.textContent = 'Assembly';
    const list = document.createElement('div');
    root.append(title, list);
    links(list, items);
    if (list.hidden) {
      const hint = document.createElement('p');
      hint.className = 'es-help';
      hint.textContent = !reader ? 'Assembly inspection is unavailable here.' :
        'No linked assembly. A model or a print plate alone does not identify an installed build.';
      root.append(hint);
    }
  }
  return {
    browse() {
      // Never infer an assembly from a similar title, plate, or publication order.
      if (current) return;
      if (last && match(last)) return show(last);
      if (!last && reader && items.length > 1) {
        try {
          const pinned = JSON.parse(slot?.read() || 'null');
          const exact = items.find(i => i.key === pinned?.snapshot && assemblyKey(i) === pinned.key);
          if (exact) return show(exact);
        } catch { /* No usable focus. Offer the eligible attachments. */ }
      }
      if (!last && reader && items.length === 1) return show(items[0]);
      go('assembly');
    },
    sync(book, selected, screen) {
      items = book.items.filter((i) => assemblyKey(i));
      if (current && !match(current)) {
        close();
        if (screen === 'assembly') {
          go('evolution');
          return;
        }
      }
      if (screen !== 'assembly' && current) close();
      if (screen === 'assembly' && !current) index();
      if (current) {
        // These reports concern the linked design version, not every build in the tree.
        const warnings = root.querySelector('.es-source-issues');
        const issues = openIssues(book,current).filter(n => n.version === current.version);
        warnings.replaceChildren();
        for (const n of issues) {
          const link = document.createElement('button');
          link.className = 'es-ev-flag';
          link.textContent = `${current.version} · ${n.id} · ${n.issue} ↗`;
          link.onclick = () => open(n.snapshot);
          warnings.append(link);
        }
      }
      links(history, screen === 'evolution' ? items : []);
      links(
        design,
        screen === 'review' && selected && !selected.archived
          ? items.filter(
              (i) => i.key === selected.key || (i.project === selected.project && i.version === selected.version),
            )
          : [],
      );
    },
    access(load, choice) {
      const changed = !!reader !== !!load || slot !== choice;
      reader = load;
      slot = choice;
      if (changed) { last = null; close(); }
      return changed;
    },
    destroy() {
      close();
      reader = last = null;
      items = [];
      design.replaceChildren();
      history.replaceChildren();
    },
  };
}
