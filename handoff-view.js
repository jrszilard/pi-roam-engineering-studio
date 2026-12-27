import { handoffTemplate } from './handoff-template.js';

export async function mountHandoffView(host, info, ask) {
  // The reader projects only bounded display fields. Guard interpolation separately here,
  // including accidental new fields in a future schema. Images use fixed data: WebP sources.
  function validate(value) {
    if (typeof value === 'string' && /[<>"'`&\u0000-\u001f]/.test(value))
      throw Error('Unsupported display data.');
    if (typeof value === 'number' && !Number.isFinite(value)) throw Error('Unsupported number.');
    if (value && typeof value === 'object') for (const v of Object.values(value)) validate(v);
  }
  validate(info);
  if (
    !/^[0-9a-f]{64}$/.test(info.key) ||
    !info.parts.every((p) => /^[a-zA-Z0-9][a-zA-Z0-9_.\/-]{0,95}$/.test(p.id))
  )
    throw Error('Invalid part or plate identifier.');
  // Use the web facet's native CSS and DOM, like Design. All controls, fields and
  // listeners are scoped to this one Review; no global IDs or Design actions.
  const root = host;
  root.className = 'es-handoff';
  root.innerHTML = handoffTemplate;
  const $ = (selector) => root.querySelector(selector);
  const field = (name) => $(`[data-h="${name}"]`);
  const hasMap = info.references[0]?.label === 'Parts map';
  const guideLabel = hasMap ? 'Parts map' : 'CAD views';
  const autoSupport = info.settings.support_material_auto === '1';
  const receiptText = info.example
    ? 'Illustration only · No printer connected'
    : !info.receipt
      ? 'No transfer receipt in this folder'
      : info.transport?.file === 'plate_1.bgcode'
        ? 'BGCODE transfer · viewing source G-code · do not resend'
        : 'Transfer recorded · do not resend';
  const distanceSetting = (value) => (value.endsWith('%') ? value : value + ' mm');
  const stage = field('stage'),
    ctx = stage.getContext('2d', { alpha: true }),
    modal = field('modal');
  const PI = Math.PI,
    rad = PI / 180,
    clamp = (n, a, b) => Math.max(a, Math.min(n, b)),
    fm = (n, k = 2) => String(+n.toFixed(k)),
    mm = (n) => `${fm(n)} mm`,
    mono = (n) => `<span class="mono">${n}</span>`;
  const esc = (s) =>
    String(s).replace(
      /[&<>"']/g,
      (v) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[v],
    );
  const icons = {
    box: 'M12 2 2.5 7.2v9.6L12 22l9.5-5.2V7.2z M2.5 7.2l9.5 5.2 9.5-5.2 M12 12.4V22 M7.25 4.6l9.5 5.2',
    doc: 'M5 3h9l5 5v13H5z M14 3v6h5 M8.5 13h7 M8.5 17h5',
    plate: 'M2 10l10-6 10 6-10 6z M2 14l10 6 10-6',
    layout: 'M3 3h7v18H3zM14 3h7v7h-7zM14 14h7v7h-7z',
    layers: 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
    support: 'M3 20h18 M5 4h14M7 20V4m10 16V4M7 13l10-8M7 13l10 7',
    fill: 'M3 3h18v18H3zM3 11l8-8m-8 16L19 3m-6 18 8-8M4 4l16 16',
    plus: 'M12 5v14M5 12h14',
    minus: 'M5 12h14',
    fit: 'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',
    x: 'M5 5l14 14M5 19 19 5',
    pin: 'M12 21S4.8 14 4.8 9a7.2 7.2 0 1 1 14.4 0c0 5-7.2 12-7.2 12ZM15 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
    ok: 'm4 12 5 5L20 6',
    next: 'M9 5l7 7-7 7',
    prev: 'M15 5l-7 7 7 7',
    arrow: 'M6 18 18 6M7 6h11v11',
    tag: 'M3 3h9l9 9-9 9-9-9zM8 8h.1',
    eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
    reset: 'M3 10a9 9 0 1 1 1 7M3 4v6h6',
  };
  const ico = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[k]}"/></svg>`;
  for (const el of root.querySelectorAll('[data-icon]')) el.innerHTML = ico(el.dataset.icon);
  const btn = (cmd, txt, on = null, title = '', dis = false, cls = '') =>
    `<button type="button" data-h-action="${cmd}" class="${cls}" ${on === null ? '' : `aria-pressed="${on}"`} ${title ? `title="${esc(title)}" aria-label="${esc(title)}"` : ''} ${dis ? 'disabled' : ''}>${txt}</button>`;
  const dot = (color) =>
    `<svg class="dot" viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="4.5" fill="${color}"/></svg>`;
  const pal = [
    '#86b9d9',
    '#6488b4',
    '#bc98ed',
    '#f5904e',
    '#589df0',
    '#ffbf3d',
    '#40c7ae',
    '#ff7479',
    '#ee79b4',
    '#94e1fb',
    '#aecc85',
    '#f29bcb',
    '#54cefe',
    '#ffb7a8',
  ];
  const roleColor = [
    '#e9cbee',
    '#7fe3ec',
    '#57aeee',
    '#ffca52',
    '#8b94c7',
    '#b4a5f2',
    '#fb7aa8',
    '#ff9179',
    '#ff8055',
    '#ffe6a3',
    '#91e49e',
    '#f494dd',
  ];
  const roleNames = [
    'Travel',
    'Outer wall',
    'Perimeter',
    'Internal infill',
    'Solid fill',
    'Top skin',
    'Bridge',
    'Overhang',
    'Support',
    'Interface',
    'Skirt / brim',
    'Wipe',
  ];
  const groups = [
    ['Walls', 1, 2],
    ['Infill', 3],
    ['Solid', 4, 5],
    ['Bridge', 6],
    ['Overhang', 7],
    ['Support', 8],
    ['Interface', 9],
    ['Brim', 10],
    ['Travel', 0, 11],
  ];
  const check = (ok, why) => {
    if (!ok) throw Error(why);
  };
  const bounds = (boxes) =>
    [0, 1, 2, 3, 4, 5].map((i) => (i < 3 ? Math.min : Math.max)(...boxes.map((b) => b[i])));
  const mid = (b) => [0, 1, 2].map((i) => (b[i] + b[i + 3]) / 2);
  const size = (b) => [0, 1, 2].map((i) => b[i + 3] - b[i]);
  const bed = [0, 0, 0, 250, 220, 0];
  const nameOf = (p) => p.id;
  const codeOf = (p) => nameOf(p) + (p.qty > 1 ? '·' + p.copy : '');
  const fullName = (p) => (p.name === 'Piece' ? codeOf(p) : `${codeOf(p)} ${p.name}`);

  function crc32(bytes) {
    let crc = -1;
    const lut = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let n = i;
      for (let b = 0; b < 8; b++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
      lut[i] = n;
    }
    for (const x of bytes) crc = lut[(crc ^ x) & 255] ^ (crc >>> 8);
    return ~crc >>> 0;
  }
  async function decode(info) {
    check(typeof DecompressionStream === 'function', 'Use a browser with gzip decompression support.');
    const zip = Uint8Array.from(atob(info.binary), (c) => c.charCodeAt(0));
    const raw = await new Response(
      new Blob([zip]).stream().pipeThrough(new DecompressionStream('gzip')),
    ).arrayBuffer();
    const bytes = new Uint8Array(raw);
    check(
      bytes.length === info.byteCount && crc32(bytes) === info.crc,
      'Invalid snapshot. Refusing a partial view.',
    );
    let cur = 0;
    const parts = info.parts.map((p, i) => {
      const verts = new Float32Array(raw, cur, p.nv * 3);
      cur += verts.byteLength;
      const faces = new Uint16Array(raw, cur, p.nf * 3);
      cur += faces.byteLength;
      return {
        ...p,
        i,
        verts,
        faces,
        drawn: 0,
        color: pal[info.counts.findIndex(([k]) => k === p.id) % pal.length],
      };
    });
    check(cur === info.offset, 'Geometry length mismatch');
    function u() {
      let k = 0,
        s = 0;
      for (;;) {
        check(cur < bytes.length && s <= 28, 'Truncated motion');
        let b = bytes[cur++];
        k |= (b & 127) << s;
        if (b < 128) return k >>> 0;
        s += 7;
      }
    }
    function signed() {
      const k = u();
      return (k >>> 1) ^ -(k & 1);
    }
    let [X, Y] = info.origin,
      width = 0,
      nArc = 0,
      total = 0;
    const seen = new Uint32Array(12),
      roleZ = Array.from({ length: 12 }, () => []);
    const layers = info.sizes.map((n, i) => {
      // Flat vectors [x0,y0,x1,y1,width,role,owner,cx,cy,sweep]; all arcs keep their original I/J centers.
      const a = new Float64Array(n * 10),
        count = new Uint32Array(12);
      for (let j = 0; j < n; j++) {
        let r = bytes[cur++],
          arc = 0,
          I = 0,
          J = 0;
        if (r === 254) {
          width = u() / 1000;
          r = bytes[cur++];
        }
        if (r === 252 || r === 253) {
          arc = r - 250;
          I = signed();
          J = signed();
          r = bytes[cur++];
          nArc++;
        }
        const role = r & 15,
          who = (r >> 4) - 1,
          oldX = X,
          oldY = Y;
        X += signed();
        Y += signed();
        const pos = j * 10;
        check(role < 12 && who < parts.length && (role >= 1 && role <= 7) === who >= 0, 'Unknown path type');
        a[pos] = oldX / 1000;
        a[pos + 1] = oldY / 1000;
        a[pos + 2] = X / 1000;
        a[pos + 3] = Y / 1000;
        a[pos + 4] = width;
        a[pos + 5] = role;
        a[pos + 6] = who;
        if (arc) {
          const cx = oldX + I,
            cy = oldY + J;
          let d = Math.atan2(Y - cy, X - cx) - Math.atan2(-J, -I);
          if (arc === 2) {
            while (d >= 0) d -= PI * 2;
          } else {
            while (d <= 0) d += PI * 2;
          }
          a[pos + 7] = cx / 1000;
          a[pos + 8] = cy / 1000;
          a[pos + 9] = d;
        }
        seen[role]++;
        count[role]++;
        if (who >= 0) parts[who].drawn++;
        total++;
      }
      count.forEach((k, r) => {
        if (k) roleZ[r].push(i);
      });
      return { n, a, z: info.zs[i], count, i };
    });
    check(
      cur === bytes.length &&
        info.arcs === nArc &&
        seen.every((v, i) => v === (info.roles[i] || 0)) &&
        parts.every((p) => p.drawn === p.n),
      'Incomplete layer or part data',
    );
    check(
      info.counts.every(([k, n, m, q]) => n === m && n === q && n === parts.filter((p) => p.id === k).length),
      'Part inventory mismatched',
    );
    const p = {
      ...info,
      parts,
      layers,
      roleZ,
      counts: info.counts,
      s: info.settings,
      total,
      box: bounds(parts.map((p) => p.box)),
    };
    p.supportLayers = layers.filter((l) => l.count[8] + l.count[9]).map((l) => l.i);
    p.layout = layoutData(p);
    return p;
  }
  // Print envelopes: conservative model rectangles, expanded if support or adhesion paths extend beyond them.
  function layoutData(p) {
    const boxes = p.parts.map((m) => m.box.slice());
    // A shared support/brim cannot be attributed to an instance. Block its entire
    // projected box in the spare test, and disable per-copy inferences in that case.
    const shared = [Infinity, Infinity, 0, -Infinity, -Infinity, 0];
    for (const l of p.layers) {
      const a = l.a;
      for (let j = 0; j < a.length; j += 10) {
        const k = a[j + 5];
        if (![8, 9, 10].includes(k)) continue;
        traceArc(a, j, (x, y) => {
          const b = p.parts.length === 1 ? boxes[0] : shared,
            r = a[j + 4] * 0.5 + 0.02;
          b[0] = Math.min(b[0], x - r);
          b[1] = Math.min(b[1], y - r);
          b[3] = Math.max(b[3], x + r);
          b[4] = Math.max(b[4], y + r);
        });
      }
    }
    let min = Infinity,
      pair = null;
    for (let i = 0; i < boxes.length; i++)
      for (let j = 0; j < i; j++) {
        const a = boxes[i],
          b = boxes[j];
        const v = [0, 1].map((k) =>
          a[k] > b[k + 3]
            ? [a[k], b[k + 3]]
            : b[k] > a[k + 3]
              ? [a[k + 3], b[k]]
              : Array(2).fill((Math.max(a[k], b[k]) + Math.min(a[k + 3], b[k + 3])) / 2),
        );
        const gap = Math.hypot(v[0][1] - v[0][0], v[1][1] - v[1][0]);
        if (gap < min) {
          min = gap;
          pair = { i, j, x: v[0], y: v[1] };
        }
      }
    const exclusions = Number.isFinite(shared[0]) ? [...boxes, shared] : boxes;
    const b = bounds(exclusions);
    return {
      boxes,
      exclusions,
      min,
      pair,
      edge: Math.min(b[0], b[1], 250 - b[3], 220 - b[4]),
      coverage: (100 * boxes.reduce((a, b) => a + (b[3] - b[0]) * (b[4] - b[1]), 0)) / (250 * 220),
    };
  }
  function freeSpace(p, gap, copy = null) {
    const pads = p.layout.exclusions.map((b) => [b[0] - gap, b[1] - gap, b[3] + gap, b[4] + gap]);
    const xs = [
      gap,
      250 - gap,
      ...pads.flatMap((b) => [clamp(b[0], gap, 250 - gap), clamp(b[2], gap, 250 - gap)]),
    ].sort((a, b) => a - b);
    let best = { area: 0 },
      candidate = null,
      score = -Infinity;
    for (let i = 0; i < xs.length - 1; i++)
      for (let j = i + 1; j < xs.length; j++) {
        const x = xs[i],
          X = xs[j];
        let y = gap;
        const spans = pads.filter((r) => r[0] < X && r[2] > x).sort((a, b) => a[1] - b[1]);
        for (const [, Y, , end] of [...spans, [0, 220 - gap, 0, 220 - gap]]) {
          const w = X - x,
            h = Math.min(Y, 220 - gap) - y;
          if (h > 0 && w * h > best.area) best = { area: w * h, x, y, X, Y: y + h, w, h };
          if (copy && h > 0 && w > 0) {
            const [cw, ch] = copy;
            if (w >= cw && h >= ch) {
              const allowance = Math.min((w - cw) / 2, (h - ch) / 2),
                x0 = (x + X - cw) / 2,
                y0 = y + (h - ch) / 2;
              if (allowance > score) {
                score = allowance;
                candidate = { area: cw * ch, x: x0, y: y0, X: x0 + cw, Y: y0 + ch, w: cw, h: ch };
              }
            }
          }
          y = Math.max(y, end);
        }
      }
    return copy ? candidate : best;
  }
  function whatIf() {
    const m = D.parts.find((p) => p.id === S.spare);
    if (!m) return null;
    // A rotated envelope is a separate question, never an automatic rearrangement.
    const b = D.layout.boxes[m.i],
      w = b[3] - b[0],
      h = b[4] - b[1];
    const dims = S.turn ? [h, w] : [w, h];
    return { name: nameOf(m), dims, fit: freeSpace(D, S.gap, dims) };
  }
  // Display tessellation of XY arcs. Include both actual endpoints and limit chord sag to 0.012 mm.
  function traceArc(a, j, f) {
    const x = a[j],
      y = a[j + 1],
      cx = a[j + 7],
      cy = a[j + 8],
      d = a[j + 9];
    f(x, y);
    if (d) {
      const angle = Math.atan2(y - cy, x - cx),
        r = Math.hypot(y - cy, x - cx),
        steps = Math.max(2, Math.ceil(Math.abs(d) / Math.min(0.22, Math.sqrt(0.096 / Math.max(r, 0.001)))));
      for (let i = 1; i < steps; i++) {
        const ang = angle + (d * i) / steps;
        f(cx + r * Math.cos(ang), cy + r * Math.sin(ang));
      }
    }
    f(a[j + 2], a[j + 3]);
  }
  const modes = {
    plate: ['Plate', 'plate'],
    layout: ['Layout', 'layout'],
    layers: ['Layers', 'layers'],
    support: ['Supports', 'support'],
    fill: ['Infill', 'fill'],
  };
  const poses = {
    iso: [-26, 54],
    top: [0, 90],
    bottom: [0, -90],
    front: [0, 0],
    side: [90, 0],
    shoulder: [-16, 14],
  };
  let D = null,
    S = null,
    drawRequest = null,
    drag = null,
    cam = null,
    hit = null,
    labels = [],
    pin = null,
    askPoint = null;
  function pathMode() {
    return S.mode === 'layers' || S.mode === 'fill' || S.mode === 'support';
  }
  function ids() {
    return S.sel.length ? S.sel : D.parts.map((p) => p.i);
  }
  function chosen() {
    return ids().map((i) => D.parts[i]);
  }
  function focused() {
    return S.sel.length === 1 ? D.parts[S.sel[0]] : null;
  }
  function groupName() {
    return S.sel.length === 0
      ? 'All pieces'
      : focused()
        ? fullName(focused())
        : `${nameOf(chosen()[0])} × ${S.sel.length}`;
  }
  function showPart(i) {
    return !S.solo || !S.sel.length || S.sel.includes(i);
  }
  function highlight(i) {
    return !S.sel.length || S.sel.includes(i);
  }
  function newState() {
    return {
      mode: 'plate',
      sel: [],
      solo: false,
      pose: 'iso',
      yaw: poses.iso[0],
      pitch: poses.iso[1],
      zoom: 1,
      dx: 0,
      dy: 0,
      frame: 'auto',
      tags: true,
      gap: 6,
      spare: null,
      turn: false,
      idx: 0,
      stack: false,
      prior: false,
      ghost: true,
      only: false,
      roles: new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]),
      progress: 100,
      pinning: false,
      feature: null,
      featureList: [],
      marks: false,
    };
  }
  function setPose(key, frame = 'auto') {
    [S.yaw, S.pitch] = poses[key];
    S.pose = key;
    S.zoom = 1;
    S.dx = S.dy = 0;
    S.frame = frame;
  }
  function clearMarker() {
    pin = null;
    S.pinning = false;
    field('callout').hidden = true;
    stage.classList.remove('pinmode');
  }
  function moveLayer(to) {
    S.idx = clamp(to, 0, D.layers.length - 1);
    S.progress = 100;
    S.stack = false;
    clearMarker();
  }
  function matchRoles(feature) {
    return feature === 'support'
      ? [8, 9]
      : feature === 'fill'
        ? [3]
        : feature === 'bridge'
          ? [6]
          : [1, 2, 3, 4, 5, 6, 7];
  }
  function findFeature(what, jump) {
    const roles = matchRoles(what);
    S.feature = what;
    const active = [];
    let best = -1,
      score = -1;
    for (const l of D.layers) {
      if (!roles.some((r) => l.count[r])) continue;
      const a = l.a;
      let length = 0;
      for (let j = 0; j < a.length; j += 10) {
        if (!roles.includes(a[j + 5]) || (a[j + 6] >= 0 && !highlight(a[j + 6]))) continue;
        length += a[j + 9]
          ? Math.hypot(a[j] - a[j + 7], a[j + 1] - a[j + 8]) * Math.abs(a[j + 9])
          : Math.hypot(a[j + 2] - a[j], a[j + 3] - a[j + 1]);
      }
      if (length > 0) {
        active.push(l.i);
        if (length > score) {
          best = l.i;
          score = length;
        }
      }
    }
    S.featureList = active;
    if (jump) {
      S.progress = 100;
      S.idx = active.length ? (what === 'support' ? active.at(-1) : best) : 0;
    }
  }
  function changeMode(mode) {
    clearMarker();
    S.mode = mode;
    S.solo = false;
    S.progress = 100;
    S.only = false;
    S.stack = false;
    S.prior = false;
    S.ghost = true;
    S.feature = null;
    S.featureList = [];
    S.roles = newState().roles;
    if (mode === 'plate') setPose('iso');
    if (mode === 'layout') {
      S.sel = [];
      setPose('top', 'bed');
    }
    if (mode === 'layers') {
      S.idx = 0;
      setPose('top');
      if (S.sel.length) {
        S.solo = true;
        S.frame = 'part';
      }
    }
    if (mode === 'fill') {
      findFeature('fill', true);
      setPose('top');
      if (S.sel.length) {
        S.solo = true;
        S.frame = 'part';
      }
    }
    if (mode === 'support') {
      S.sel = [];
      findFeature('support', true);
      S.stack = !!D.supportLayers.length;
      setPose(S.stack ? 'shoulder' : 'iso');
    }
    refresh();
  }
  function choose(list, solo = false) {
    clearMarker();
    S.sel = list;
    S.solo = solo && !!list.length;
    if (S.feature) findFeature(S.feature, S.feature !== 'support');
    if (S.mode === 'support' && D.supportLayers.length) {
      S.solo = false;
    }
    if (
      S.mode === 'layers' &&
      !S.feature &&
      S.solo &&
      !D.layers[S.idx].a.some((v, j) => j % 10 === 6 && v >= 0 && highlight(v))
    ) {
      S.idx = 0;
      S.progress = 100;
    }
    if (!S.featureList.length) S.only = false;
    if (S.solo) {
      setPose(S.pose === 'orbit' ? 'iso' : S.pose, 'part');
    } else if (S.frame === 'part' || !list.length) {
      setPose(S.pose === 'orbit' ? 'iso' : S.pose);
    }
    refresh();
  }
  function togglePart(i, force = false) {
    if (S.mode === 'layout') {
      const id = D.parts[i].id;
      S.spare = S.spare === id ? null : id;
      S.turn = false;
      return refresh();
    }
    choose(S.sel.length === 1 && S.sel[0] === i && !force ? [] : [i], force || S.solo);
  }
  function showLayer(n) {
    const stack = S.stack;
    moveLayer(n);
    S.stack = stack;
    refresh();
  }
  function focusFeature(k) {
    if (S.mode !== 'layers') changeMode('layers');
    findFeature(k, true);
    S.roles = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    S.stack = false;
    S.only = false;
    S.prior = k === 'bridge';
    setPose('top', S.solo ? 'part' : 'auto');
    refresh();
  }
  // Orthographic bed coordinates, +Y points away from the operator. Z-buffer also supplies picks.
  function camera(w, h, yaw, pitch, box, zoom = 1, dx = 0, dy = 0, margin = 28) {
    const a = yaw * rad,
      b = pitch * rad,
      c = Math.cos(a),
      s = Math.sin(a),
      u = Math.cos(b),
      v = Math.sin(b);
    const [x, y, z] = mid(box),
      [W, H, L] = size(box),
      sx = Math.abs(c) * W + Math.abs(s) * H,
      sy = (Math.abs(s) * W + Math.abs(c) * H) * Math.abs(v) + L * u;
    const k =
      zoom *
      Math.min(
        Math.max(40, w - margin * 2) / Math.max(1, sx),
        Math.max(40, h - margin * 2.35) / Math.max(1, sy),
      );
    const tx = w / 2 + dx - (x * c + y * s) * k,
      ty = h / 2 + dy + (-x * s * v + y * c * v + z * u) * k;
    const px = (X, Y) => tx + (X * c + Y * s) * k,
      py = (X, Y, Z = 0) => ty - (-X * s * v + Y * c * v + Z * u) * k;
    return {
      w,
      h,
      k,
      c,
      s,
      u,
      v,
      tx,
      ty,
      px,
      py,
      at: (X, Y, Z = 0) => [px(X, Y), py(X, Y, Z)],
      depth: (X, Y, Z) => X * s * u - Y * c * u + Z * v,
      world: (X, Y, d) => {
        const r = (X - tx) / k,
          t = (ty - Y) / k;
        return [c * r - s * v * t + s * u * d, s * r + c * v * t - c * u * d, u * t + v * d];
      },
      plane: (X, Y, Z) => {
        const r = (X - tx) / k,
          t = ((ty - Y) / k - Z * u) / v;
        return [c * r - s * t, s * r + c * t, Z];
      },
    };
  }
  function frameBox() {
    if (S.mode === 'layout') return bed;
    if (S.frame === 'bed') return bounds([D.box, bed]);
    let box = S.solo && S.sel.length ? bounds(chosen().map((p) => p.box)) : D.box;
    if (D.parts.length > 1 && !S.solo && !pathMode() && Math.abs(S.pitch) > 15 && S.pitch > 0)
      box = bounds([box, bed]);
    if (pathMode() && !S.stack && !(S.mode === 'support' && !D.supportLayers.length) && S.pitch > 1)
      box = [box[0], box[1], D.layers[S.idx].z, box[3], box[4], D.layers[S.idx].z];
    return box;
  }
  function line(g, a, b, color, width = 1) {
    g.beginPath();
    g.moveTo(...a);
    g.lineTo(...b);
    g.lineWidth = width;
    g.strokeStyle = color;
    g.stroke();
  }
  function rectpath(g, C, x, y, X, Y, z = 0) {
    const pt = [
      [x, y],
      [X, y],
      [X, Y],
      [x, Y],
    ].map((q) => C.at(...q, z));
    g.beginPath();
    pt.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q)));
    g.closePath();
  }
  function grid(g, C, mini = false) {
    if (C.v < 0.02 || (!mini && S.solo && !pathMode() && S.pose === 'bottom')) return;
    g.save();
    const col = g.createLinearGradient(0, 0, 0, C.h);
    // The light stage follows Design. Keep high contrast just under paths
    // and clearance lines, whose colours have meaning against a dark grid.
    const solid = mini || S.mode === 'plate' || (S.mode === 'support' && !D.supportLayers.length);
    col.addColorStop(0, solid ? '#e7eef2' : '#263e52');
    col.addColorStop(1, solid ? '#d9e6ed' : '#2d495d');
    rectpath(g, C, 0, 0, 250, 220);
    g.fillStyle = col;
    g.shadowColor = '#172f4724';
    g.shadowBlur = mini ? 0 : 18;
    g.shadowOffsetY = 7;
    g.fill();
    g.shadowColor = 'transparent';
    if (!mini) {
      g.save();
      g.clip();
      for (let n = 0; n <= 250; n += 5) {
        const ink = solid
          ? n % 50 === 0
            ? '#869fae80'
            : n % 10 === 0
              ? '#90a8b53b'
              : '#92a4af1f'
          : n % 50 === 0
            ? '#85a8c14a'
            : n % 10 === 0
              ? '#8ca9c22c'
              : '#92b4cc18';
        if (C.k < 2 && n % 10 !== 0) continue;
        line(g, C.at(n, 0), C.at(n, 220), ink, 0.8);
        if (n <= 220) line(g, C.at(0, n), C.at(250, n), ink, 0.8);
      }
      g.restore();
    }
    rectpath(g, C, 0, 0, 250, 220);
    g.strokeStyle = solid ? '#99b1bf' : '#77a4b8a6';
    g.lineWidth = mini ? 0.5 : 1.3;
    g.stroke();
    if (!mini && C.v > 0.42) {
      line(g, C.at(0, 0), C.at(250, 0), solid ? '#46978f' : '#81cccbcd', 1.65);
      g.fillStyle = '#536c7b';
      g.font = '10px ui-monospace, monospace';
      g.textAlign = 'center';
      const [fx, fy] = C.at(125, 0);
      if (fx > 28 && fx < C.w - 28 && fy < C.h - 20) {
        g.save();
        g.translate(fx, fy);
        g.rotate(Math.atan2(C.s * C.v, C.c));
        g.fillText('FRONT', 0, 14);
        g.restore();
      }
      if (S.pose === 'top' && S.frame === 'bed' && C.k > 1) {
        for (let n = 50; n < 250; n += 50) {
          const [x, y] = C.at(n, 0);
          if (C.k > 1.7 || (n !== 100 && n !== 150)) g.fillText(String(n), x, y + 13);
          const [X, Y] = C.at(0, n);
          if (n <= 220) g.fillText(String(n), X - 14, Y + 3);
        }
      }
    }
    g.restore();
  }
  let buffer,
    offscreen = document.createElement('canvas');
  function raster(g, C, parts, scale, mini = false, ghost = false) {
    const W = Math.round(C.w * scale),
      H = Math.round(C.h * scale),
      N = W * H;
    if (!buffer || W !== buffer.w || H !== buffer.h) {
      offscreen.width = W;
      offscreen.height = H;
      const tmp = offscreen.getContext('2d');
      const img = tmp.createImageData(W, H);
      buffer = {
        tmp,
        img,
        w: W,
        h: H,
        z: new Float32Array(N),
        id: new Uint8Array(N),
        shade: new Float32Array(N),
        pixels: new Uint32Array(img.data.buffer),
      };
    }
    const { tmp, img, z, id, pixels, shade } = buffer;
    pixels.fill(0);
    z.fill(-Infinity);
    id.fill(0);
    const k = C.k * scale,
      colors = [];
    for (const m of parts) {
      const { verts, faces } = m;
      const v = new Float32Array(verts.length);
      const selected = !mini && highlight(m.i);
      const t = parseInt((ghost ? '#6996ac' : mini || selected ? m.color : '#587689').slice(1), 16);
      colors[m.i + 1] = [(t >> 16) & 255, (t >> 8) & 255, t & 255];
      for (let i = 0; i < verts.length; i += 3) {
        let X = verts[i],
          Y = verts[i + 1],
          Z = verts[i + 2];
        v[i] = C.px(X, Y) * scale;
        v[i + 1] = C.py(X, Y, Z) * scale;
        v[i + 2] = C.depth(X, Y, Z);
      }
      for (let j = 0; j < faces.length; j += 3) {
        const a = faces[j] * 3,
          b = faces[j + 1] * 3,
          d = faces[j + 2] * 3;
        const x = v[a],
          y = v[a + 1],
          z0 = v[a + 2],
          X = v[b],
          Y = v[b + 1],
          xx = v[d],
          yy = v[d + 1];
        const ux = X - x,
          uy = Y - y,
          vx = xx - x,
          vy = yy - y,
          det = ux * vy - uy * vx;
        if (Math.abs(det) < 0.000001) continue;
        const x0 = Math.max(0, Math.ceil(Math.min(x, X, xx) - 0.5)),
          x1 = Math.min(W - 1, Math.floor(Math.max(x, X, xx) - 0.5)),
          y0 = Math.max(0, Math.ceil(Math.min(y, Y, yy) - 0.5)),
          y1 = Math.min(H - 1, Math.floor(Math.max(y, Y, yy) - 0.5));
        if (x0 > x1 || y0 > y1) continue;
        const uz = v[b + 2] - z0,
          vz = v[d + 2] - z0,
          ax = vy / det,
          ay = -vx / det,
          bx = -uy / det,
          by = ux / det;
        const nx = -(uz * ax + vz * bx) * k,
          ny = -(uz * ay + vz * by) * k,
          norm = Math.sqrt(1 + nx * nx + ny * ny);
        const bright = 0.57 + 0.48 * Math.max(-0.4, (-0.4 * nx - 0.65 * ny + 0.64) / norm) + 0.14 / norm;
        for (let py = y0; py <= y1; py++) {
          let f = (x0 + 0.5 - x) * ax + (py + 0.5 - y) * ay,
            h = (x0 + 0.5 - x) * bx + (py + 0.5 - y) * by,
            addr = py * W + x0;
          for (let px = x0; px <= x1; px++, addr++, f += ax, h += bx) {
            if (f < -0.000015 || h < -0.000015 || f + h > 1.000015) continue;
            const Z = z0 + uz * f + vz * h;
            if (Z > z[addr]) {
              z[addr] = Z;
              id[addr] = m.i + 1;
              shade[addr] = bright;
            }
          }
        }
      }
    }
    const cut = 2.35 / k;
    for (let n = 0; n < N; n++) {
      const m = id[n];
      if (!m) continue;
      const rgb = colors[m];
      let q = shade[n];
      if (!mini) {
        if (id[n - 1] !== m || id[n + 1] !== m || id[n - W] !== m || id[n + W] !== m) q *= 0.64;
        else if (
          z[n - 1] - z[n] > cut ||
          z[n - W] - z[n] > cut ||
          z[n + 1] - z[n] > cut ||
          z[n + W] - z[n] > cut
        )
          q *= 0.68;
        else if (Math.abs(shade[n - 1] - q) > 0.21 || Math.abs(shade[n - W] - q) > 0.21) q *= 0.84;
      }
      pixels[n] =
        0xff000000 |
        (Math.min(255, rgb[2] * q) << 16) |
        (Math.min(255, rgb[1] * q) << 8) |
        Math.min(255, rgb[0] * q);
    }
    tmp.putImageData(img, 0, 0);
    g.save();
    if (!mini && !ghost) {
      g.shadowColor = '#102d4845';
      g.shadowBlur = 6;
      g.shadowOffsetY = 4;
      g.shadowOffsetX = 2;
    }
    if (ghost) g.globalAlpha = 0.48;
    g.drawImage(offscreen, 0, 0, C.w, C.h);
    g.restore();
    return { id, z, W, H, scale };
  }
  function tag(g, x, y, text, accent = '#cee0ea', small = false, force = false) {
    const size = small ? 10 : 11;
    g.font = `600 ${size}px ui-monospace, monospace`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const w = Math.ceil(g.measureText(text).width) + (small ? 10 : 14),
      h = small ? 18 : 21;
    x = clamp(x, w * 0.5 + 4, cam.w - w * 0.5 - 4);
    y = clamp(y, h / 2 + 3, cam.h - h / 2 - 3);
    const rect = { x, y, w, h };
    if (
      !force &&
      labels.some((r) => Math.abs(x - r.x) < (w + r.w) / 2 + 2 && Math.abs(y - r.y) < (h + r.h) / 2 + 2)
    )
      return null;
    g.beginPath();
    g.roundRect(Math.round(x - w / 2) + 0.5, Math.round(y - h / 2) + 0.5, w, h, 5);
    g.fillStyle = '#0b1d2cef';
    g.fill();
    g.strokeStyle = accent;
    g.lineWidth = 0.9;
    g.stroke();
    g.fillStyle = accent;
    g.fillText(text, x, y + 1);
    return rect;
  }
  function partLabels(g, C, parts) {
    for (const p of [...parts].sort((a, b) => Number(highlight(b.i)) - Number(highlight(a.i)))) {
      if (S.sel.length && !highlight(p.i)) continue;
      let [x, y, z] = mid(p.box);
      if (p.qty > 2) y += (p.copy - (p.qty + 1) / 2) * size(p.box)[1] * 0.28;
      const [a, b] = C.at(x, y, S.pose === 'bottom' ? p.box[2] : z);
      if (a < 0 || b < 0 || a > C.w || b > C.h) continue;
      const compact = C.w < 560;
      let at = null;
      const ink = S.sel.length ? '#fff5c3' : p.color;
      for (const [dx, dy] of [
        [0, 0],
        [0, -25],
        [0, 25],
        [0, -50],
        [0, 50],
        [-45, -28],
        [45, 28],
        [45, -28],
        [-45, 28],
        [0, -76],
        [0, 76],
        [-52, 0],
        [52, 0],
      ]) {
        let X = a + dx,
          Y = b + dy;
        if (Y < 32 || Y > C.h - 34) continue;
        const w = (compact ? 12 : 16) + codeOf(p).length * (compact ? 6.1 : 6.8);
        if (labels.some((r) => Math.abs(X - r.x) < (w + r.w) * 0.5 + 2 && Math.abs(Y - r.y) < 23)) continue;
        if (dx || dy) line(g, [a, b], [X, Y], ink, 1.1);
        at = tag(g, X, Y, codeOf(p), ink, compact);
        if (at) {
          labels.push({ ...at, idx: p.i });
          break;
        }
      }
    }
  }
  function pathView(g, C) {
    const layer = D.layers[S.idx],
      fade = S.mode === 'support' && S.stack && S.ghost;
    if (fade)
      raster(
        g,
        C,
        D.parts.filter((p) => showPart(p.i)),
        Math.min(1.5, devicePixelRatio || 1),
        false,
        true,
      );
    const render = (l, mode) => {
      const a = l.a,
        Z = l.z;
      const count = mode === 'primary' ? Math.ceil((l.n * S.progress) / 100) : l.n;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      let stroke = '',
        lw = -1,
        opacity = -1,
        path = false,
        drawn = 0;
      const flush = () => {
        if (path) {
          g.stroke();
          path = false;
        }
      };
      for (let j = 0; j < count * 10; j += 10) {
        const role = a[j + 5],
          owner = a[j + 6],
          travel = role === 0 || role === 11,
          sup = role === 8 || role === 9;
        if (mode === 'supports' && !sup) continue;
        if (!S.roles.has(role) || (owner >= 0 && !showPart(owner))) continue;
        const feature = S.feature && matchRoles(S.feature).includes(role);
        if ((S.only && !feature) || (travel && mode !== 'primary')) continue;
        const faded = (owner >= 0 && !highlight(owner)) || (!!S.feature && !feature && !travel);
        const color = mode === 'prior' ? '#7cacc1' : roleColor[role];
        const width = travel ? 0.95 : Math.max(0.85, a[j + 4] * C.k * (S.stack ? 0.88 : 1));
        const alpha = mode === 'prior' ? 0.32 : mode === 'under' ? 0.34 : travel ? 0.75 : faded ? 0.24 : 1;
        if (color !== stroke || Math.abs(lw - width) > 0.016 || alpha !== opacity || drawn > 420) {
          flush();
          stroke = color;
          lw = width;
          opacity = alpha;
          g.lineWidth = width;
          g.strokeStyle = color;
          g.globalAlpha = alpha;
          g.setLineDash(travel ? [3, 4] : []);
          drawn = 0;
        }
        if (!path) {
          g.beginPath();
          path = true;
        }
        g.moveTo(C.px(a[j], a[j + 1]), C.py(a[j], a[j + 1], Z));
        if (a[j + 9]) {
          traceArc(a, j, (x, y) => g.lineTo(C.px(x, y), C.py(x, y, Z)));
        } else g.lineTo(C.px(a[j + 2], a[j + 3]), C.py(a[j + 2], a[j + 3], Z));
        drawn++;
      }
      flush();
      g.setLineDash([]);
      g.globalAlpha = 1;
    };
    if (S.stack) {
      if (S.mode === 'support') {
        for (const i of D.supportLayers) if (i <= S.idx) render(D.layers[i], 'supports');
      } else {
        for (let i = 0; i < S.idx; i++) render(D.layers[i], 'under');
        render(layer, 'primary');
      }
    } else {
      if (S.prior && S.idx > 0) render(D.layers[S.idx - 1], 'prior');
      render(layer, 'primary');
    }
  }
  function layoutOverlay(g, C) {
    const { boxes, pair, min, exclusions } = D.layout;
    const trial = whatIf(),
      spare = trial ? trial.fit : freeSpace(D, S.gap);
    g.save();
    g.setLineDash([4, 4]);
    g.lineWidth = 1;
    g.strokeStyle = '#9fbcd6b0';
    if (exclusions.length > boxes.length) {
      const b = exclusions.at(-1);
      rectpath(g, C, b[0], b[1], b[3], b[4]);
      g.fillStyle = '#ffa26933';
      g.fill();
    }
    for (const b of boxes) {
      rectpath(g, C, b[0], b[1], b[3], b[4]);
      g.stroke();
    }
    if (spare?.area) {
      const { x, y, X, Y, w, h } = spare;
      rectpath(g, C, x, y, X, Y);
      g.fillStyle = '#55e3b417';
      g.fill();
      g.strokeStyle = '#6debc5';
      g.lineWidth = 1.5;
      g.stroke();
      g.save();
      g.clip();
      g.setLineDash([]);
      const [a, b] = C.at(x, y),
        [A, B] = C.at(X, Y);
      for (let n = a - h * C.k; n < A; n += 10) line(g, [n, b], [n + h * C.k, B], '#7ae7c235', 1);
      g.restore();
      g.setLineDash([]);
      let [cx, cy] = C.at((x + X) / 2, (y + Y) / 2);
      tag(g, cx, cy, trial ? 'TEST · ' + trial.name : `${fm(w, 1)} × ${fm(h, 1)}`, '#80f0ca', true, true);
    }
    g.setLineDash([]);
    if (pair) {
      let a = C.at(pair.x[0], pair.y[0]),
        b = C.at(pair.x[1], pair.y[1]);
      line(g, a, b, '#ffd369', 2);
      for (const [x, y] of [a, b]) {
        g.fillStyle = '#ffd369';
        g.beginPath();
        g.arc(x, y, 2.5, 0, 2 * PI);
        g.fill();
      }
      const xx = (a[0] + b[0]) / 2,
        yy = (a[1] + b[1]) / 2;
      line(g, [xx, yy], [xx, yy - 21], '#ffd369');
      tag(g, xx, yy - 23, mm(min), '#ffdc8f', true, true);
    }
    g.restore();
  }
  function schedule() {
    if (drawRequest == null)
      drawRequest = requestAnimationFrame(() => {
        drawRequest = null;
        paint();
      });
  }
  function paint() {
    if (!D || !S) return;
    const w = stage.clientWidth,
      h = stage.clientHeight;
    if (w < 10 || h < 10) return;
    const ratio = Math.min(2, Math.max(1.35, window.devicePixelRatio || 1), Math.sqrt(2350000 / (w * h)));
    const W = Math.round(w * ratio),
      H = Math.round(h * ratio);
    if (stage.width !== W || stage.height !== H) {
      stage.width = W;
      stage.height = H;
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.textBaseline = 'alphabetic';
    cam = camera(w, h, S.yaw, S.pitch, frameBox(), S.zoom, S.dx, S.dy, Math.min(39, Math.max(25, h * 0.091)));
    const C = cam;
    labels = [];
    hit = null;
    grid(ctx, C);
    if (S.pitch < 0) {
      ctx.fillStyle = '#516c7b';
      ctx.font = '11px ui-monospace,monospace';
      ctx.textAlign = 'center';
      ctx.fillText('LOOKING UP FROM BELOW', w / 2, h - 22);
    }
    if (pathMode() && (S.mode !== 'support' || D.supportLayers.length)) {
      pathView(ctx, C);
    } else {
      const parts = D.parts.filter((p) => showPart(p.i));
      hit = raster(ctx, C, parts, drag?.active ? 1 : ratio);
      if (S.mode === 'layout') layoutOverlay(ctx, C);
      if (S.tags && !S.solo && D.parts.length > 1) partLabels(ctx, C, parts);
    }
    if (pin) {
      const [x, y] = C.at(...pin.pos);
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, 2 * PI);
      ctx.fillStyle = '#ffb82e';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#142f46';
      ctx.stroke();
      ctx.fillStyle = '#152837';
      ctx.beginPath();
      ctx.arc(x, y, 2, 0, PI * 2);
      ctx.fill();
    }
    if (field('cursor').hidden) {
      const l = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100].filter((x) => x * C.k < 72).at(-1) || 0.1,
        x = 19,
        y = h - 20;
      ctx.save();
      ctx.fillStyle = '#ffffffdf';
      ctx.beginPath();
      ctx.roundRect(x - 7, y - 21, Math.max(48, l * C.k + 14), 31, 6);
      ctx.fill();
      ctx.fillStyle = '#3c5263';
      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
      ctx.font = '10px ui-monospace,monospace';
      ctx.fillText(`${l} mm`, x, y - 7);
      line(ctx, [x, y], [x + l * C.k, y], '#526b79', 1.6);
      for (const X of [x, x + l * C.k]) line(ctx, [X, y - 3], [X, y + 3], '#526b79', 1.1);
      ctx.restore();
    }
  }
  const bandText = (d) => (d.band ? `${mm(d.band.step)} at Z ${d.band.lo}–${d.band.hi} mm` : '');
  const nfmt = (n) => n.toLocaleString('en-US'),
    caps = (s) => s[0].toUpperCase() + s.slice(1);
  const totalOf = (d, i) => d.counts.reduce((t, r) => t + r[i], 0);
  const stat = (k, v) => `<div><small>${k}</small><strong>${v}</strong></div>`;
  const pair = (k, v) => `<div class="pair"><span class="muted">${k}</span><b>${v}</b></div>`;
  const summaryPlate = (d) => d.parts.length + ' ' + (d.parts.length === 1 ? 'piece' : 'pieces');
  function drawThumb(p) {
    const t = document.createElement('canvas');
    t.width = 128;
    t.height = 90;
    const g = t.getContext('2d');
    const C = camera(128, 90, -22, 49, p.box, 1, 0, 0, 5);
    raster(g, C, p.parts, 1, true);
    return t.toDataURL();
  }
  function menus() {
    field('modebar').innerHTML = Object.entries(modes)
      .map(([k, [label, ic]]) => btn('mode:' + k, ico(ic) + label, S.mode === k))
      .join('');
    const canMark = !S.stack && S.mode !== 'layout';
    field('pin').innerHTML = btn(
      'pin',
      ico('pin') + `<span>${S.pinning ? 'Cancel' : 'Ask here'}</span>`,
      S.pinning,
      canMark ? 'Mark a spot to ask about in chat' : 'Use Plate or a single layer to ask about a point',
      !canMark,
      'pin',
    );
    const solid = !pathMode() || (S.mode === 'support' && !D.supportLayers.length);
    const views = solid
      ? ['iso', 'top', 'front', 'side', 'bottom']
      : S.stack
        ? ['shoulder', 'top', 'front', 'side', 'iso']
        : ['top', 'iso'];
    const layout = S.mode === 'layout';
    field('camera').hidden = layout;
    field('camera').innerHTML = views
      .map((v) =>
        btn(
          'view:' + v,
          v === 'iso' ? '3D' : v === 'bottom' ? 'Under' : v === 'shoulder' ? 'Angle' : caps(v),
          v === S.pose,
        ),
      )
      .join('');
    const multi = D.parts.length > 1;
    const list =
      multi && (solid || S.mode !== 'support')
        ? `<select data-h="partPick" aria-label="Isolate one physical part"><option value="">${S.sel.length > 1 ? 'Group · ' + groupName() : S.sel.length ? 'Show full plate' : 'All ' + summaryPlate(D)}</option>${D.parts.map((p) => `<option value="${p.i}" ${focused() === p ? 'selected' : ''}>${fullName(p)}</option>`).join('')}</select>`
        : '';
    const tags = multi ? btn('tags', ico('tag') + ' IDs', S.tags, 'Show or hide part IDs') : '';
    const bedView = btn('view:bed', 'Full bed', S.frame === 'bed', 'View the whole bed from above');
    const primary = solid ? btn('first', 'First layer', null, 'Inspect bed contact paths') : '';
    const sub = field('subtools');
    sub.innerHTML = layout
      ? `<b>Top view · 250 × 220 mm</b>${tags}${btn('view:top', 'Reset')}`
      : `${list}${solid ? tags : ''}${bedView}${primary}${D.references.length ? guideButton() : ''}`;
    field('zoom').innerHTML =
      btn('zoomout', ico('minus'), null, 'Zoom out') +
      btn('resetview', ico('fit'), null, 'Fit to viewport') +
      btn('zoomin', ico('plus'), null, 'Zoom in');
  }
  function infoPanel() {
    const d = D,
      c = d.s;
    const inf = `${c.fill_density} ${c.fill_pattern}`;
    const sup = d.supportLayers.length
      ? `${caps(c.support_material_style)} · ${d.supportLayers.length} levels`
      : 'None generated';
    const time = d.est.print_time.replace(/h (\d+)m .+$/, 'h $1m');
    const layer = `${Number(c.layer_height).toFixed(2)} mm`;
    const jump = (mode, label, value) =>
      btn(
        'mode:' + mode,
        `<span>${label}</span><b>${value}</b>${ico('next')}`,
        S.mode === mode,
        `Inspect ${label.toLowerCase()}`,
        false,
        'jump',
      );
    field('metrics').innerHTML =
      `<div class="section"><h3>Slice settings</h3><span class="badge good">${d.example ? 'Sample' : ico('ok') + 'Files matched'}</span></div>
      <div class="eh-machine">${d.profiles.machine} · ${c.filament_type}${/nozzle/i.test(d.profiles.machine) ? '' : ` · ${c.nozzle_diameter} mm nozzle`}</div>
      <div class="stats">${stat('Est. time', time)}${stat('Filament', d.est.filament_g + ' g')}${stat('Layers', d.layers.length)}</div>
      <dl class="es-r2-facts"><dt>Layer height${d.band ? ' (nominal)' : ''}</dt><dd>${layer}</dd><dt>Walls</dt><dd>${c.perimeters}</dd><dt>Brim</dt><dd>${+c.brim_width ? mm(+c.brim_width) : 'None'}</dd></dl>
      ${d.band ? btn('band', ico('layers') + bandText(d) + ico('next'), null, 'Inspect the height override', false, 'band') : ''}
      <div class="eh-jumps">${jump('fill', 'Infill', inf)}${jump('support', 'Supports', sup)}</div>
      <div class="note">${d.supportLayers.length ? `${autoSupport ? 'Automatic' : 'Manual'} supports · ${c.support_material_buildplate_only === '1' ? 'Bed only' : 'Everywhere'}` : `Automatic support was ${autoSupport ? 'on' : 'off'} in the profile.`}</div>`;
    const rows = d.counts
      .map(([k, r, m, n]) => {
        const part = d.parts.find((p) => p.id === k);
        const selected =
          S.mode === 'layout' ? S.spare === k : !!S.sel.length && S.sel.every((i) => d.parts[i].id === k);
        return btn(
          'group:' + k,
          `<span class="pname">${dot(part.color)}<span><b>${nameOf(part)}</b>${part.name === 'Piece' ? '' : `<small>${part.name}</small>`}</span></span><span>${r}</span><span>${m}</span><span>${n}</span>`,
          selected,
          `Find ${r} × ${part.id} ${part.name}`,
          false,
          'counts',
        );
      })
      .join('');
    field('inventory').innerHTML =
      `<div class="section"><h3>Parts on bed</h3><span class="badge good">${totalOf(d, 3)} / ${totalOf(d, 1)} matched</span></div>
      <div><div class="counts hdr"><span>${S.mode === 'layout' ? 'Try a spare' : 'Part'}</span><span title="Requested">Req.</span><span>3MF</span><span title="G-code">Code</span></div>
      <div data-h="rows">${rows}</div><div class="counts total"><span>Total pieces</span><b>${totalOf(d, 1)}</b><b>${totalOf(d, 2)}</b><b>${totalOf(d, 3)}</b></div></div>
      ${d.debt === 'DEBT' ? '<div class="note"><span class="badge warm">Fit unproven</span> Measurements needed.</div>' : ''}`;
  }
  function updateHUD() {
    const layer = D.layers[S.idx];
    const path = pathMode() && !(S.mode === 'support' && !D.supportLayers.length);
    field('hud').textContent = path
      ? `${S.stack ? 'Through ' : ''}L${S.idx + 1} / ${D.layers.length} · Z ${fm(layer.z, 5)} mm`
      : `${S.mode === 'layout' ? 'BED' : S.pose === 'orbit' ? '3D' : S.pose === 'bottom' ? 'UNDER' : S.pose.toUpperCase()} · ${S.solo ? groupName() : summaryPlate(D)}`;
    field('callout').hidden = !S.pinning;
    if (S.pinning) field('callout').textContent = 'Choose a face or point on a layer · Esc to cancel';
  }
  function panelPlate() {
    return `<div class="es-scene-role">${D.parts.length > 1 ? 'Select a piece or double-click to isolate. ' : ''}Drag to orbit · Shift-drag to pan · Scroll to zoom</div>`;
  }
  function panelLayout() {
    const { min, pair: nearest, edge, coverage } = D.layout,
      area = freeSpace(D, S.gap),
      trial = whatIf();
    const shared = D.layout.exclusions.length > D.layout.boxes.length;
    const options = D.counts
      .map(([key]) => {
        const p = D.parts.find((m) => m.id === key);
        return `<option value="${key}" ${S.spare === key ? 'selected' : ''}>+1 ${nameOf(p)} · ${p.name}</option>`;
      })
      .join('');
    return `<div class="controls"><div class="stats">${stat('Box coverage', fm(coverage, 1) + '%')}${stat('Closest boxes', nearest ? mm(min) : 'Single')}${stat('Bed edge', mm(edge))}</div>
 <div class="flex"><div class="row">${dot('#60dfba')}<select data-h="spare" aria-label="Check an extra footprint"><option value="">Largest free area</option>${options}</select>${trial ? btn('turn', 'Turn 90°', S.turn, 'Rotate only the test rectangle in the bed plane', false, 'line minibtn') : ''}</div><label class="row"><span class="muted">Reserve</span><select data-h="gap" aria-label="Reserve in millimetres">${[0, 2, 4, 6, 8, 10, 12].map((n) => `<option value="${n}" ${S.gap === n ? 'selected' : ''}>${n} mm</option>`).join('')}</select></label></div>
 <div class="note">${trial ? `<span class="badge ${trial.fit ? 'good' : 'warm'}">${trial.fit ? 'Room for the box' : 'No clear rectangle'}</span> ${trial.name} · ${trial.dims.map((n) => fm(n)).join(' × ')} mm · ${S.turn ? '90° in XY' : 'original orientation'}. ${trial.fit ? `Center X ${fm((trial.fit.x + trial.fit.X) / 2, 1)} · Y ${fm((trial.fit.y + trial.fit.Y) / 2, 1)} mm.` : ''}` : `<b class="yes">${area.area ? `${fm(area.w, 1)} × ${fm(area.h, 1)} mm` : 'No spare area'}</b> · Largest axis-aligned rectangle after reserving ${S.gap} mm at edges and around existing boxes. Select a piece to test another copy.`} ${nearest ? `Gold: ${codeOf(D.parts[nearest.i])} ↔ ${codeOf(D.parts[nearest.j])}, ${mm(min)} apart.` : ''}</div><div class="note">What-if only. ${shared ? 'Orange reserves all shared support/brim paths. Copy tests cover the model box only; no additional support inferred.' : 'XY boxes include existing supports and brim.'} No pieces moved or added. Not a collision check; a real layout change requires a new slice.</div></div>`;
  }
  function panelPaths() {
    const m = S.mode,
      l = D.layers[S.idx],
      k = S.feature,
      active = S.featureList,
      which = active.indexOf(S.idx),
      focus = k === 'support' ? 'support' : k === 'fill' ? 'infill' : k === 'bridge' ? 'bridge' : 'model';
    if (m === 'support' && !active.length)
      return `<div class="controls"><div class="flex"><b>No support paths in this G-code</b>${btn('mode:layers', 'All layers', null, 'Browse all layers', false, 'line')}</div><div class="note">Automatic generation was ${autoSupport ? 'on' : 'off'}. The slicer’s support enable flag alone does not mean support printed. Bridges are model material.</div><div class="row">${btn('bridge', 'Show bridges', null, 'Jump to bridge infill', !D.roleZ[6].length, 'line')}</div></div>`;
    const shortcuts = k
      ? `<div class="row">${btn('prevhit', ico('prev'), null, 'Previous ' + focus + ' layer', !active.length, 'line minibtn')}<strong>${which >= 0 ? `${which + 1} / ${active.length}` : active.length} ${focus} ${active.length === 1 ? 'layer' : 'layers'}</strong>${btn('nexthit', ico('next'), null, 'Next ' + focus + ' layer', !active.length, 'line minibtn')}${S.stack && m === 'support' ? '' : btn('only', caps(focus) + ' only', S.only, 'Show only the highlighted paths', !active.length, 'line minibtn')}</div>`
      : '';
    let description = '';
    if (m === 'support')
      description = `${caps(D.s.support_material_style)} · ${D.s.support_material_pattern} · ${D.s.support_material_buildplate_only === '1' ? 'Bed only' : 'Everywhere'} · ${mm(+D.s.support_material_contact_distance)} top gap setting. ${D.roleZ[9].length ? D.roleZ[9].length + ' tagged interface layers.' : 'No separate interface tag in this file.'} ${D.parts.length > 1 ? 'All supports are plate-wide. ' : ''}${S.stack ? 'Orange = support up to the selected level. Switch to Slice for one layer.' : ''}`;
    if (m === 'fill')
      description = `${D.s.fill_density} ${D.s.fill_pattern} is the nominal internal fill. ${!active.length ? 'No sparse fill in the selection.' : active.length <= 3 ? 'Only ' + active.length + ' levels have internal infill in this selection.' : 'Gold shows the deposited pattern. Use ‹ › to compare passes.'}`;
    if (k === 'bridge')
      description = 'Pink = bridge infill. Toggle the layer below to inspect the ends of the span.';
    const shown =
      !k || which >= 0 || S.stack || !active.length
        ? ''
        : `<span class="badge warm">No ${focus} here · jump with ‹ ›</span>`;
    const main = `<div class="controls"><div class="flex">${shortcuts || `<div class="row">${btn('first', 'First', S.idx === 0, 'First layer', false, 'line minibtn')}${btn('bridge', 'Bridges', false, 'Find bridges', !D.roleZ[6].length, 'line minibtn')}${btn('last', 'Last', S.idx === D.layers.length - 1, 'Last layer', false, 'line minibtn')}${D.band ? btn('band', mm(D.band.step) + ' band', S.idx + 1 === D.band.first, 'Jump to the height override', false, 'line minibtn') : ''}</div>`}<div class="row">${btn('slice', 'Slice', !S.stack, 'Single layer', false, 'line minibtn')}${btn('stack', 'Stack', S.stack, 'Show up to the current layer', false, 'line minibtn')}${S.stack && m === 'support' ? btn('ghost', 'Model', S.ghost, 'Translucent 3MF context', false, 'line minibtn') : !S.stack ? btn('prior', 'Layer below', S.prior, 'Ghost the previous layer', S.idx === 0, 'line minibtn') : ''}</div></div>
 <div class="flex"><label><b>Layer ${l.i + 1} <span class="muted">/ ${D.layers.length}</span></b></label>${shown}<span class="row">${!S.stack && l.count[8] + l.count[9] && !l.count.slice(1, 8).some(Boolean) ? '<span class="badge warm">Support only</span>' : D.band && l.i + 1 >= D.band.first && l.i + 1 <= D.band.last ? `<span class="badge good">${mm(D.band.step)} band</span>` : ''}<span class="mono">Z ${fm(l.z, 5)} mm</span></span></div>
 <div class="ruler">${btn('back', ico('minus'), null, 'Previous layer', S.idx === 0, 'line')}<input aria-label="Print layer" data-h="level" type="range" min="1" max="${D.layers.length}" value="${S.idx + 1}">${btn('next', ico('plus'), null, 'Next layer', S.idx === D.layers.length - 1, 'line')}</div>
 ${S.stack ? '' : `<div class="row"><span class="muted">XY moves</span><input type="range" data-h="moves" min="0" max="100" step="0.1" value="${S.progress}" aria-label="XY moves"><span class="titlemeta" data-h="progress">${Math.ceil((l.n * S.progress) / 100)} / ${l.n}</span></div>`}
 ${
   S.stack && m === 'support'
     ? ''
     : `<div class="feature">${groups
         .filter(([, ...roles]) => roles.some((r) => D.roles[r]))
         .map(([name, ...roles]) =>
           btn(
             'role:' + roles[0],
             dot(roleColor[roles[0]]) + name,
             S.roles.has(roles[0]),
             'Toggle ' + name + (name === 'Travel' ? ' and wipe moves' : ''),
             S.only && !!k && !roles.some((r) => matchRoles(k).includes(r)),
           ),
         )
         .join('')}${btn('roleReset', 'Reset', null, 'Restore default colors and filters')}</div>`
 }
 ${description ? `<div class="note">${description}</div>` : ''}${m === 'support' ? `<div class="row">${btn('supportTop', 'Last support layer', null, 'Jump to paths at the top of the support', false, 'line minibtn')}${btn('above', 'First model layer above', null, 'View model paths above the last support level', false, 'line minibtn')}</div>` : ''}</div>`;
    return main;
  }
  function selection() {
    const chosenPart = chosen()[0];
    let msg = '',
      commands = '';
    if (S.mode === 'layout' || (S.mode === 'support' && D.parts.length > 1 && D.supportLayers.length))
      return '';
    if (S.sel.length || D.parts.length === 1) {
      const p = chosenPart,
        dim = size(p.box)
          .map((q) => fm(q))
          .join(' × ');
      msg = `<div><b>${dot(p.color)} ${S.sel.length ? groupName() : fullName(p)}</b><div class="muted">${dim} mm · X / Y / Z ${S.sel.length > 1 ? 'each' : ''}</div></div>`;
      if (D.parts.length > 1) {
        commands = `<div class="row">${S.sel.length > 1 ? S.sel.map((i) => btn('part:' + i, '#' + D.parts[i].copy, false, 'Isolate copy ' + D.parts[i].copy, false, 'line minibtn')).join('') : ''}${btn('isolate', S.solo ? 'In place' : 'Isolate', S.solo, 'Toggle isolated view', false, 'line')}${btn('all', 'Clear', null, 'Clear selection', false, 'line')}</div>`;
      }
    } else if (pathMode() && S.stack) {
      msg = '<div class="note">Stack shows projected paths, not a solid simulation.</div>';
    }
    return msg ? `<div class="controls"><div class="flex">${msg}${commands}</div></div>` : '';
  }
  function refresh(keepInputs = false) {
    if (!D) return;
    field('work').classList.toggle('paths', pathMode() && !(S.mode === 'support' && !D.supportLayers.length));
    if (!keepInputs) {
      menus();
      infoPanel();
    }
    updateHUD();
    const panel = field('details');
    const render = S.mode === 'plate' ? panelPlate() : S.mode === 'layout' ? panelLayout() : panelPaths();
    // Preserve the range the person is dragging; changing the node loses native capture.
    if (keepInputs && field('level')) {
      const old = field('level'),
        fresh = document.createElement('div');
      fresh.innerHTML = render;
      const current = panel.firstElementChild,
        next = fresh.firstElementChild;
      if (current.childElementCount === next.childElementCount) {
        const rows = Array.from(next.children);
        rows.forEach((el, i) => {
          if (!el.querySelector('[data-h=level]')) current.children[i].replaceWith(el);
        });
        old.value = S.idx + 1;
        const r = old.parentNode,
          after = next.querySelector('.ruler');
        if (after) {
          r.firstElementChild.disabled = S.idx === 0;
          r.lastElementChild.disabled = S.idx === D.layers.length - 1;
        }
      } else panel.innerHTML = render;
    } else panel.innerHTML = render;
    field('focusbox').innerHTML = selection();
    field('focusbox').hidden = !field('focusbox').innerHTML;
    schedule();
  }
  function guideButton() {
    return D.references.length
      ? btn('guide:0', ico('doc') + guideLabel, null, 'Open linked CAD views', false, 'smallbtn line')
      : '<small>No stamped views</small>';
  }
  function drawing(idx) {
    const refs = D.references,
      ref = refs[idx];
    if (!ref) return;
    const heading = ref.label;
    const note =
      heading === 'Parts map'
        ? 'Only the listed pieces are on this plate. Other versions in this map are comparisons.'
        : 'CAD reference, not print orientation. Use Plate for orientation and Layers for actual deposition.';
    openModal(
      `${D.title} · ${D.geom}`,
      `<div class="row" data-h="refnav">${refs.map((r, i) => btn('guide:' + i, r.label, i === idx, 'View ' + r.label, false, 'line minibtn')).join('')}</div><div class="flex eh-drawing"><strong>${heading}</strong><div class="row">${btn('files', 'Checks & files', null, 'See file identities', false, 'line minibtn')}${btn('natural', 'Enlarge', false, 'Toggle full resolution', !ref.webp, 'line minibtn')}</div></div>
 ${ref.webp ? `<div class="art"><img alt="${esc(heading + ' · ' + D.title)}" src="data:image/webp;base64,${ref.webp}"></div>` : `<p>Large drawing. Open the original:</p><code>${esc(ref.path)}</code>`}<p>${note}</p><details><summary>Original drawing path & digest</summary><code>${esc(ref.path)}</code><code>${ref.sha}</code></details>`,
      true,
    );
  }
  function openModal(title, content, wide = false) {
    modal.classList.toggle('wide', wide);
    field('dialogTitle').textContent = title;
    field('content').innerHTML = content;
    if (!modal.open) modal.showModal();
    modal.scrollTop = 0;
  }
  function files() {
    const d = D,
      c = d.s,
      dir = esc(d.folder);
    if (d.example) {
      return openModal(
        'About this sample',
        `<h3>${d.title} · ${d.tag}</h3>
        <p>Two synthetic parts and their illustrative paths. This sample has no original print files, transfer, or approval.</p>
        ${pair('Pieces', d.parts.length)}${pair('Layers', d.layers.length)}${pair('Internal infill', c.fill_density + ' ' + c.fill_pattern)}
        ${pair('Sparse infill layers', d.roleZ[3].length)}${pair('Support layers', d.supportLayers.length)}${pair('XY moves', nfmt(d.total))}
        <p>Layout tests bounding boxes only. Neither the drawing nor the example paths prove fit or printability.</p>`,
      );
    }
    const files = [
      ['3MF · geometry & placement', 'plate.3mf', d.project],
      ['Final ASCII G-code · paths & settings', 'plate_1.gcode', d.sha],
      ...(d.transport?.file === 'plate_1.bgcode'
        ? [['Transfer file · digest only, not decoded', d.transport.file, d.transport.sha]]
        : []),
      ['Part inventory', 'plate-inventory.json', d.inventory],
      ['Qualification manifest', 'qualification_manifest.json', d.manifest],
    ];
    openModal(
      'Checks & files',
      `<div class="section"><h3>${d.title} · ${d.tag}</h3><span class="badge good">Snapshot only</span></div><p class="validate">${ico('ok')}Matched at opening · SHA-256</p><div class="row">${guideButton()}<small>${d.references.length} linked drawings</small></div><p>${receiptText}. This is a read-only projection, not printer status or authorization. Use the workflow for independent checks.</p>
 ${pair('Requested / 3MF / G-code', d.counts.length ? `${totalOf(d, 1)} / ${totalOf(d, 2)} / ${totalOf(d, 3)}` : 'Unknown')}${pair('Recorded slice check', 'PASS')}${pair('Geometry ID', d.geom)}${pair('Print outcome', 'Not evaluated here')}${pair('Recorded B-rep', d.debt === 'DEBT' ? 'DEBT · measurements outstanding' : d.debt)}${pair('Slicer', d.slicer)}${pair('Machine', d.profiles.machine)}${pair('Nozzle diameter', distanceSetting(c.nozzle_diameter))}${pair('Process', d.profiles.process)}${pair('Filament', d.profiles.filament)}${pair('Time and weight', d.est.print_time + ' · ' + d.est.filament_g + ' g')}${pair('Walls / top / bottom', `${c.perimeters} / ${c.top_solid_layers} / ${c.bottom_solid_layers}`)}${pair('First / nominal layer', `${distanceSetting(c.first_layer_height)} / ${mm(+c.layer_height)}`)}${d.band ? pair('3MF height override', bandText(d)) + pair('Matching G-code', `L${d.band.first}–${d.band.last} · ${d.band.count} layers`) : ''}${pair('Internal infill', c.fill_density + ' ' + c.fill_pattern)}${pair('Sparse infill', d.roleZ[3].length + ' layers')}${pair('Bottom / top patterns', c.bottom_fill_pattern + ' / ' + c.top_fill_pattern)}${pair('Brim', +c.brim_width ? mm(+c.brim_width) + ' · ' + c.brim_type.replace('_', ' ') : 'None')}${pair('Supports requested', d.requested ? 'Yes' : 'No')}${pair('Profile enable / auto', [c.support_material, c.support_material_auto].map((x) => (x === '1' ? 'On' : 'Off')).join(' / '))}${d.supportLayers.length ? pair('Support style / pattern', c.support_material_style + ' / ' + c.support_material_pattern) + pair('Bed only / threshold', `${c.support_material_buildplate_only === '1' ? 'Yes' : 'No'} / ${c.support_material_threshold}°`) + pair('Spacing / interface spacing', `${mm(+c.support_material_spacing)} / ${mm(+c.support_material_interface_spacing)}`) + pair('Top gap / XY clearance settings', `${mm(+c.support_material_contact_distance)} / ${distanceSetting(c.support_material_xy_spacing)}`) : ''}${pair('Support paths', `${d.supportLayers.length} levels · ${nfmt((d.roles[8] || 0) + (d.roles[9] || 0))} moves · ${d.supportE} mm filament`)}${pair('Interface setting / tagged levels', `${c.support_material_interface_layers} / ${d.roleZ[9].length}`)}${pair('3MF → bed shift', `X ${fm(d.shift[0])} · Y ${fm(d.shift[1])} mm`)}${pair('Parsed plate moves', `${nfmt(d.total)} XY · ${nfmt(d.arcs)} arcs`)}
 <p><b>How to read this.</b> Plate shows actual 3MF triangles; the Layers, Supports and Infill views draw the final slice, not a re-slice of the 3MF. Nominal settings do not prove that material was deposited. Support interfaces may share the support tag. Labels with ·1, ·2, etc. distinguish identical copies by their instance order.</p><p class="muted">G-code display: in-layer XY paths only. No startup purge, end parking, Z-only or extruder-only commands. Travel includes wipes and is hidden by default. Arcs are flattened for display; path widths are approximate, not a clearance or seam measurement. Use the exact file in a G-code viewer for detailed review.</p>
 <h3>Original files in the handoff</h3>${files.map(([label, file, hash]) => `<p>${label}</p><code>${dir}/${file}</code><div class="titlemeta">SHA-256 ${hash}</div>`).join('')}<p>Embedded effective settings</p><code>${d.config}</code><p>Source models recorded in manifest</p>${d.sources.map((m) => `<code>${esc(m.path)}</code><div class="titlemeta">SHA-256 ${m.sha}</div>`).join('')}<p>Related records</p>${d.related.map((f) => `<code>${dir}/${f}</code>`).join('')}<p class="muted">Digests identify the reviewed snapshot. No send, start or physical confirmation can be issued here.</p>`,
    );
  }
  function pick(x, y) {
    const label = labels.find((b) => Math.abs(b.x - x) <= b.w / 2 && Math.abs(b.y - y) <= b.h / 2);
    if (hit) {
      if (label && !S.pinning) return { id: label.idx, pos: mid(D.parts[label.idx].box), kind: 'ID' };
      const X = Math.floor(x * hit.scale),
        Y = Math.floor(y * hit.scale);
      if (X < 0 || Y < 0 || X >= hit.W || Y >= hit.H) return null;
      const index = Y * hit.W + X,
        id = hit.id[index] - 1;
      if (id < 0) return null;
      return {
        id,
        pos: cam.world((X + 0.5) / hit.scale, (Y + 0.5) / hit.scale, hit.z[index]),
        kind: '3MF surface',
      };
    }
    if (!pathMode() || S.stack || !cam) return null;
    const l = D.layers[S.idx],
      a = l.a;
    let best = 10,
      found = null;
    for (let j = 0; j < Math.ceil((l.n * S.progress) / 100) * 10; j += 10) {
      const r = a[j + 5],
        id = a[j + 6],
        active = S.feature && matchRoles(S.feature).includes(r);
      if (!S.roles.has(r) || (id >= 0 && !showPart(id)) || (S.only && !active)) continue;
      let last = null;
      traceArc(a, j, (X, Y) => {
        const cur = cam.at(X, Y, l.z);
        if (last) {
          const dx = cur[0] - last[0],
            dy = cur[1] - last[1];
          const u = clamp(((x - last[0]) * dx + (y - last[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1);
          const d = Math.hypot(x - last[0] - u * dx, y - last[1] - u * dy);
          if (d < best) {
            best = d;
            found = {
              id,
              pos: [last[2] + (X - last[2]) * u, last[3] + (Y - last[3]) * u, l.z],
              kind: roleNames[r],
              move: j / 10 + 1,
            };
          }
        }
        last = [...cur, X, Y];
      });
    }
    if (!found && Math.abs(cam.v) > 0.2) {
      const pos = cam.plane(x, y, l.z);
      if (pos[0] >= 0 && pos[0] <= 250 && pos[1] >= 0 && pos[1] <= 220)
        found = { id: -1, pos, kind: 'Layer position' };
    }
    return found;
  }
  function pointDialog(item) {
    S.pinning = false;
    stage.classList.remove('pinmode');
    pin = item;
    refresh();
    const context = {
      type: 'Plate question · visual review only',
      stamp: D.stamp,
      handoff: D.key,
      plate: D.title + ' · ' + D.tag,
      geometry: D.geom,
      gcode_sha256: D.sha,
      project_sha256: D.project,
      part: item.id >= 0 ? codeOf(D.parts[item.id]) : 'No part assignment',
      view: modes[S.mode][0],
      feature: item.kind,
      bed_mm: item.pos.map((v) => +v.toFixed(3)),
      layer: hit ? null : S.idx + 1,
      xy_move_in_layer: item.move || null,
      visible_roles: hit
        ? null
        : [...S.roles].filter((r) => !S.only || matchRoles(S.feature).includes(r)).map((r) => roleNames[r]),
      previous_layer: !hit && S.prior && S.idx > 0,
      moves_percent: hit ? null : S.progress,
      camera: {
        frame: S.frame,
        viewport: [cam.w, cam.h],
        yaw: +S.yaw.toFixed(2),
        pitch: +S.pitch.toFixed(2),
        zoom: +S.zoom.toFixed(2),
        panPx: [Math.round(S.dx), Math.round(S.dy)],
        isolated: S.solo ? chosen().map(codeOf) : [],
      },
    };
    askPoint = context;
    const piOk = !!ask;
    const head = [
      context.plate,
      context.part,
      item.kind,
      context.layer ? `Layer ${context.layer}` : '',
      `XYZ ${context.bed_mm.join(', ')} mm`,
      D.sha.slice(0, 12),
    ]
      .filter(Boolean)
      .join(' · ');
    openModal(
      'Ask about this spot',
      `<p>${esc(head)}</p><label>What should we check?<textarea data-h="question" maxlength="1200" placeholder="Is this support reachable after printing?"></textarea></label><div class="row">${piOk ? btn('ask', 'Ask in chat', null, 'Send only this question and its plate reference', false, 'primary') : ''}${btn('copy', 'Copy question & reference', null, 'Copy the position and question', false, 'line')}</div><p data-h="copyStatus" class="muted">${piOk ? 'Ask in chat shares your question and point with this session and its chosen model. No print files or approval.' : 'Copying does not send anything to chat.'}</p><details><summary>Plate reference</summary><code>${esc(JSON.stringify(context, null, 2))}</code></details><textarea data-h="fallback" readonly hidden aria-label="Question text for manual copy"></textarea>`,
    );
    field('question').focus();
  }
  async function question(send) {
    const e = field('question'),
      status = field('copyStatus');
    let q = e.value.trim();
    if (!q) {
      e.focus();
      status.textContent = 'Write your question first.';
      return;
    }
    const msg = { ...askPoint, question: q };
    if (send) {
      const b = $('[data-h-action="ask"]');
      b.disabled = true;
      try {
        await ask(msg);
        status.textContent = 'Question sent to this conversation.';
        b.textContent = 'Sent';
      } catch {
        b.disabled = false;
        status.textContent =
          'Could not confirm chat delivery. Check chat and re-open the plate before trying again.';
      }
      return;
    }
    const text = q + '\n' + JSON.stringify(askPoint, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = 'Copied.';
    } catch {
      const el = field('fallback');
      if (!el) return;
      el.hidden = false;
      el.value = text;
      el.select();
      let copied = false;
      try {
        copied = document.execCommand('copy');
      } catch {}
      status.textContent = copied ? 'Copied.' : 'Press Ctrl+C or use Copy on the selected text.';
    }
  }
  function zoom(factor, x = stage.clientWidth / 2, y = stage.clientHeight / 2) {
    const prev = S.zoom;
    S.zoom = clamp(S.zoom * factor, 0.45, 100);
    const rel = S.zoom / prev;
    S.dx = (S.dx - x + stage.clientWidth / 2) * rel + x - stage.clientWidth / 2;
    S.dy = (S.dy - y + stage.clientHeight / 2) * rel + y - stage.clientHeight / 2;
    schedule();
  }
  function act(cmd) {
    const [key, arg] = cmd.split(':');
    if (key === 'close') {
      modal.close();
      return;
    }
    if (!D) return;
    switch (key) {
      case 'mode':
        return changeMode(arg);
      case 'files':
        return files();
      case 'guide':
        return drawing(+arg);
      case 'natural': {
        const b = $('[data-h-action="natural"]');
        const large = $('.art').classList.toggle('natural');
        b.setAttribute('aria-pressed', String(large));
        b.textContent = large ? 'Fit' : 'Enlarge';
        return;
      }
      case 'band':
        if (D.band) {
          changeMode('layers');
          return showLayer(D.band.first - 1);
        }
        return;
      case 'supportTop':
        changeMode('support');
        S.stack = false;
        setPose('top');
        break;
      case 'above': {
        const model = D.layers.find((l) => l.i > D.supportLayers.at(-1) && l.count.slice(1, 8).some(Boolean));
        if (model) {
          changeMode('layers');
          S.prior = true;
          return showLayer(model.i);
        }
        return;
      }
      case 'view':
        if (arg === 'bed') setPose('top', 'bed');
        else setPose(arg, S.solo ? 'part' : S.mode === 'layout' ? 'bed' : 'auto');
        break;
      case 'tags':
        S.tags = !S.tags;
        break;
      case 'turn':
        S.turn = !S.turn;
        break;
      case 'resetview':
        if (S.pose === 'orbit') {
          setPose('iso', S.solo ? 'part' : 'auto');
        } else setPose(S.pose, S.solo ? 'part' : S.mode === 'layout' ? 'bed' : 'auto');
        break;
      case 'zoomout':
        return zoom(1 / 1.35);
      case 'zoomin':
        return zoom(1.35);
      case 'group': {
        const list = D.parts.filter((m) => m.id === arg).map((m) => m.i);
        if (S.mode === 'layout') return togglePart(list[0]);
        const prev = S.sel.length === list.length && list.every((i) => S.sel.includes(i));
        return choose(prev ? [] : list, !prev && pathMode() && S.mode !== 'support');
      }
      case 'part':
        return choose([+arg], true);
      case 'isolate':
        return choose(S.sel, !S.solo);
      case 'all':
        return choose([]);
      case 'first':
        changeMode('layers');
        return showLayer(0);
      case 'last':
        return showLayer(D.layers.length - 1);
      case 'back':
        return showLayer(S.idx - 1);
      case 'next':
        return showLayer(S.idx + 1);
      case 'bridge':
        return focusFeature('bridge');

      case 'prevhit':
      case 'nexthit': {
        const list = S.featureList;
        if (!list.length) return;
        const next =
          key === 'prevhit'
            ? (list.findLast((i) => i < S.idx) ?? list.at(-1))
            : (list.find((i) => i > S.idx) ?? list[0]);
        return showLayer(next);
      }
      case 'only':
        S.only = !S.only;
        for (const r of matchRoles(S.feature)) S.roles.add(r);
        break;
      case 'prior':
        S.prior = !S.prior;
        break;
      case 'ghost':
        S.ghost = !S.ghost;
        break;
      case 'slice':
        S.stack = false;
        setPose('top', S.solo ? 'part' : 'auto');
        break;
      case 'stack':
        clearMarker();
        S.progress = 100;
        S.stack = true;
        if (S.mode === 'support') {
          S.roles.add(8);
          S.roles.add(9);
          S.only = false;
        }
        setPose(S.mode === 'support' ? 'shoulder' : 'iso', S.solo ? 'part' : 'auto');
        break;
      case 'role': {
        const [, ...rs] = groups.find((g) => g[1] === +arg);
        const show = !S.roles.has(+arg);
        for (const r of rs) {
          if (show) S.roles.add(r);
          else S.roles.delete(r);
        }
        break;
      }
      case 'roleReset':
        S.only = false;
        S.roles = newState().roles;
        break;
      case 'pin':
        if (S.pinning) {
          clearMarker();
        } else {
          pin = null;
          S.pinning = true;
          stage.classList.add('pinmode');
        }
        break;
      case 'copy':
        return question(false);
      case 'ask':
        return question(true);
    }
    refresh();
  }
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-h-action]');
    if (b && !b.disabled) {
      const cmd = b.dataset.hAction;
      act(cmd);
      // Keep keyboard navigation in the toolbar when a mode rebuilds it.
      if (!b.isConnected && e.detail === 0 && !modal.open) {
        const next = [...root.querySelectorAll('button[data-h-action]')].find(
          (el) => el.dataset.hAction === cmd,
        );
        next?.focus({ preventScroll: true });
      }
    }
  });
  root.addEventListener('change', (e) => {
    if (e.target.dataset.h === 'partPick')
      choose(e.target.value === '' ? [] : [+e.target.value], !!e.target.value);
    if (e.target.dataset.h === 'spare') {
      S.spare = e.target.value || null;
      S.turn = false;
      refresh();
    }
    if (e.target.dataset.h === 'gap') {
      S.gap = +e.target.value;
      refresh();
    }
  });
  root.addEventListener('input', (e) => {
    if (e.target.dataset.h === 'level') {
      const stack = S.stack;
      moveLayer(+e.target.value - 1);
      S.stack = stack;
      refresh(true);
    }
    if (e.target.dataset.h === 'moves') {
      S.progress = +e.target.value;
      const n = D.layers[S.idx].n;
      field('progress').textContent = `${Math.ceil((n * S.progress) / 100)} / ${n}`;
      schedule();
    }
  });
  function xy(e) {
    const r = stage.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }
  stage.addEventListener(
    'wheel',
    (e) => {
      if (!D) return;
      e.preventDefault();
      zoom(Math.exp(-clamp(e.deltaY * (e.deltaMode === 1 ? 16 : 1), -220, 220) * 0.0025), ...xy(e));
    },
    { passive: false },
  );
  stage.addEventListener('contextmenu', (e) => e.preventDefault());
  stage.addEventListener('pointerdown', (e) => {
    if (!D || drag) return;
    const [x, y] = xy(e);
    stage.focus({ preventScroll: true });
    stage.setPointerCapture(e.pointerId);
    drag = {
      id: e.pointerId,
      x,
      y,
      yaw: S.yaw,
      pitch: S.pitch,
      dx: S.dx,
      dy: S.dy,
      active: false,
      pan:
        S.mode === 'layout' ||
        (pathMode() && !(S.mode === 'support' && !D.supportLayers.length) && !S.stack) ||
        e.shiftKey ||
        e.button !== 0,
    };
  });
  let hoveredAt = 0;
  stage.addEventListener('pointermove', (e) => {
    if (!D || !cam) return;
    const [x, y] = xy(e);
    if (drag && drag.id === e.pointerId) {
      const X = x - drag.x,
        Y = y - drag.y;
      if (!drag.active && Math.hypot(X, Y) < 4) return;
      drag.active = true;
      field('cursor').hidden = true;
      if (drag.pan) {
        S.dx = drag.dx + X;
        S.dy = drag.dy + Y;
      } else {
        S.pose = 'orbit';
        S.yaw = drag.yaw - X * 0.36;
        S.pitch = clamp(drag.pitch + Y * 0.38, S.stack ? 0 : -90, 90);
        updateHUD();
      }
      schedule();
      return;
    }
    if (drag || performance.now() - hoveredAt < 45) return;
    hoveredAt = performance.now();
    const p = pick(x, y),
      el = field('cursor');
    if (p) {
      el.hidden = false;
      el.textContent =
        (p.id >= 0 ? codeOf(D.parts[p.id]) + ' · ' : '') +
        (hit ? D.parts[p.id].name : p.kind) +
        ' · ' +
        p.pos.map((n) => fm(n, 1)).join(', ');
    } else el.hidden = true;
  });
  stage.addEventListener('pointerleave', () => {
    field('cursor').hidden = true;
  });
  stage.addEventListener('pointercancel', () => {
    drag = null;
    schedule();
  });
  stage.addEventListener('lostpointercapture', () => {
    if (drag) {
      drag = null;
      schedule();
    }
  });
  stage.addEventListener('pointerup', (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const was = drag;
    drag = null;
    if (was.active) {
      refresh();
      return;
    }
    const p = pick(...xy(e));
    if (S.pinning) {
      if (p) pointDialog(p);
      else field('callout').textContent = 'Choose a visible surface or path';
      return;
    }
    if (p && p.id >= 0 && (D.parts.length > 1 || S.mode === 'layout')) togglePart(p.id);
  });
  stage.addEventListener('dblclick', (e) => {
    if (!D || S.pinning || S.mode === 'layout') return;
    const p = pick(...xy(e));
    if (p && p.id >= 0 && D.parts.length > 1) togglePart(p.id, true);
    else act('resetview');
  });
  root.addEventListener('keydown', (e) => {
    if (!D || modal.open || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.key === 'Escape') {
      if (S.pinning || pin) {
        clearMarker();
        refresh();
      } else choose([]);
    } else if (e.key === '+' || e.key === '=') zoom(1.3);
    else if (e.key === '-') zoom(1 / 1.3);
    else if (e.key === '0') act('resetview');
    else if (pathMode() && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      act(e.key === 'ArrowLeft' ? 'back' : 'next');
    }
  });
  D = await decode(info);
  S = newState();
  field('title').textContent = D.title.replace(/^./, (c) => c.toUpperCase());
  const folderName = D.folder.split('/').at(-1);
  // Unannotated records have the folder slug as their tag. Keep exact paths in Checks & files.
  field('tag').textContent =
    D.tag === folderName
      ? D.tag.replace(/[-_]+/g, ' ').replace(/\b[vp]\d+[a-z]?\b/gi, (t) => t.toUpperCase())
      : D.tag;
  field('digest').textContent = 'G-code · ' + D.sha.slice(0, 10);
  field('receipt').textContent = receiptText;
  if (D.example) field('files').lastChild.textContent = 'About sample';
  field('files').disabled = false;
  const thumb = drawThumb(D);
  const observer = new ResizeObserver(schedule);
  observer.observe(stage);
  changeMode('plate');
  return {
    thumb,
    resize: schedule,
    pause() {
      if (modal.open) modal.close();
    },
    destroy() {
      observer.disconnect();
      if (drawRequest != null) cancelAnimationFrame(drawRequest);
      if (modal.open) modal.close();
      root.replaceChildren();
      D = S = hit = buffer = null;
    },
  };
}
