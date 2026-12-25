// Side-by-side A/B comparison of two inspected pins (comparePins output) for the notes dialog.
// Native DOM only: textContent everywhere, no imports, no innerHTML, no styling.
export function compareTable(root, pair, labels) {
  const { a, b } = pair;
  const mm = v => v === null ? 'Unknown' : String(v);
  const rows = [
    ['Design', f => f.pin.option, v => labels.names[v]],
    ['Component', f => f.pin.part, v => labels.members[v]],
    ['Labels', f => f.pin.labels, v => v ? 'On' : 'Off'],
    ['Applied pull (N)', f => f.force_n, labels.forceText],
    ['Required reach (mm)', f => f.pin.reach_mm, mm],
    ['Shelf support (mm)', f => f.pin.shelf_mm, mm],
    ['Travel (mm)', f => f.travel_mm, mm],
    ['Foot span (mm)', f => f.span_mm, mm],
    ['Lift reserve (N·mm)', f => f.reserve_nmm, v => labels.reserve(v, 4)],
    ['Decision', f => f.verdict, v => labels.verdicts[v][1]]
  ];
  const table = document.createElement('table');
  const head = table.createTHead().insertRow();
  for (const h of ['Field', 'A', 'B']) {
    const th = document.createElement('th');
    th.textContent = h;
    head.append(th);
  }
  const body = table.createTBody();
  for (const [field, raw, fmt] of rows) {
    const va = raw(a);
    const vb = raw(b);
    const tr = body.insertRow();
    tr.dataset.changed = String(va !== vb);
    const th = document.createElement('th');
    th.scope = 'row';
    th.textContent = field;
    tr.append(th);
    for (const v of [va, vb]) {
      const td = tr.insertCell();
      td.textContent = fmt(v);
    }
  }
  root.replaceChildren(table);
}
