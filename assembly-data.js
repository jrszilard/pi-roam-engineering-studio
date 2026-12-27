// Data-only representation of an explicitly published assembly. No path, code or CAD reader here.
export function assemblyKey(item) {
  const ref = item?.scene?.source?.ref;
  return !item?.archived && item?.project && typeof ref === 'string' && /^assembly\/1:[0-9a-f]{64}$/.test(ref)
    ? ref.slice(11)
    : null;
}

export function inspectAssembly(data, project) {
  const ok = (test) => {
    if (!test) throw Error('Incomplete or inconsistent assembly packet.');
  };
  const obj = (x) => x && typeof x === 'object' && !Array.isArray(x);
  const id = (x) =>
    typeof x === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/.test(x) && !Object.hasOwn(Object.prototype, x);
  const digest = (x) => typeof x === 'string' && /^[0-9a-f]{64}$/.test(x);
  const number = (x) => Number.isFinite(x) && Math.abs(x) <= 10000;
  const vector = (x, n = 3) => Array.isArray(x) && x.length === n && x.every(number);
  const list = (x, max, min = 1) => Array.isArray(x) && x.length >= min && x.length <= max;
  const text = (x, n = 160) => typeof x === 'string' && x.trim() && x.length <= n;
  const keys = (o, max) => {
    ok(obj(o));
    const a = Object.keys(o);
    ok(list(a, max) && a.every(id));
    return a;
  };
  ok(data?.schema === 'engineering-assembly/1' && text(project, 80) && data.project === project);
  const { history, parts, sources, slots, poses, system, samples, groups, offsets, names, relations } = data;
  ok([data.title, data.component, data.subtitle].every((t) => text(t, 80)));
  const versions = keys(history, 64),
    builds = keys(sources, 32),
    codes = keys(parts, 256);
  ok(list(slots, 100) && slots.every(id) && new Set(slots).size === slots.length);
  ok(builds.includes(data.default?.version) && slots.includes(data.default?.slot));
  ok(obj(groups) && Object.keys(groups).length <= 32 && obj(names) && obj(poses) && obj(offsets) && obj(relations));
  const rows = new Map(),
    attempts = new Set();
  for (const v of versions) {
    const h = history[v];
    ok(text(h.label, 80) && text(h.note, 600) && digest(h.geom) && digest(h.step));
    for (const code of keys(h.items, 128))
      ok(codes.includes(code) && parts[code].v === v && digest(h.items[code]) && parts[code].hash === h.items[code]);
    if (h.attempt) {
      ok(text(h.attempt, 64) && text(h.outcome, 64) && !attempts.has(h.attempt));
      attempts.add(h.attempt);
      ok(/^[0-9a-f]{40}$/.test(h.commit) && /^\d{4}-\d{2}-\d{2}$/.test(h.date));
    }
    const seen = new Set([v]);
    let at = h.parent;
    while (at != null) {
      ok(versions.includes(at) && history[at].attempt && h.attempt && !seen.has(at));
      seen.add(at);
      at = history[at].parent;
    }
  }
  for (const code of codes) {
    const p = parts[code];
    ok(
      versions.includes(p.v) &&
        p.hash === history[p.v].items[code] &&
        digest(p.hash) &&
        text(p.role, 64) &&
        text(p.stl, 120),
    );
  }
  for (const [name, ids] of Object.entries(groups))
    ok(
      text(name, 60) &&
        !Object.hasOwn(Object.prototype, name) &&
        list(ids, 100) &&
        ids.every((k) => slots.includes(k)) &&
        new Set(ids).size === ids.length,
    );
  for (const name of keys(samples, 32)) {
    const sample = samples[name];
    ok(
      text(sample.label, 64) &&
        text(sample.text, 600) &&
        list(sample.pair, 2, 2) &&
        sample.pair.every((k) => slots.includes(k)) &&
        new Set(sample.pair).size === 2 &&
        (sample.onlyPair == null || typeof sample.onlyPair === 'boolean'),
    );
  }
  const meshes = new Set();
  for (const v of builds) {
    ok(versions.includes(v) && history[v].attempt && keys(sources[v], 100).length === slots.length);
    const bySource = new Map(),
      counts = new Map();
    rows.set(v, bySource);
    for (const k of slots) {
      const code = sources[v][k];
      ok(codes.includes(code));
      meshes.add(code);
      const src = parts[code].v;
      ok(history[src].attempt && builds.includes(src));
      const row = bySource.get(src) ?? new Map();
      bySource.set(src, row);
      const entries = row.get(code) ?? [];
      entries.push(k);
      row.set(code, entries);
      counts.set(code, (counts.get(code) || 0) + 1);
    }
    for (const [code, n] of counts) ok(history[parts[code].v].counts?.[code] === n);
    for (const code of Object.keys(history[v].items)) ok(counts.has(code));
    const stages = keys(poses[v], 32);
    ok(!samples[stages[0]]?.onlyPair);
    for (const name of stages) {
      const pose = poses[v][name];
      ok(
        Object.hasOwn(samples, name) &&
          obj(pose.pairs) &&
          keys(pose.at, 100).length === slots.length &&
          slots.every((k) => vector(pose.at[k])),
      );
      const seen = new Set();
      for (const [pair, m] of Object.entries(pose.pairs)) {
        const ab = pair.split(':');
        ok(ab.length === 2 && ab[0] !== ab[1] && ab.every((k) => slots.includes(k)));
        const key = ab.sort().join(':');
        ok(!seen.has(key));
        seen.add(key);
        ok(
          list(m, 3, 3) &&
            number(m[0]) &&
            m[0] >= 0 &&
            Number.isFinite(m[1]) &&
            m[1] >= 0 &&
            (m[1] === 0 || m[0] === 0) &&
            vector(m[2]),
        );
      }
      ok(seen.has([...samples[name].pair].sort().join(':')) && (!samples[name].onlyPair || seen.size === 1));
    }
  }
  // A trial parent and a source of parts are different edges. Check both graphs independently.
  const visiting = new Set(),
    resolved = new Set();
  function resolve(v) {
    if (resolved.has(v)) return;
    ok(!visiting.has(v));
    visiting.add(v);
    for (const src of rows.get(v).keys()) if (src !== v) resolve(src);
    visiting.delete(v);
    resolved.add(v);
  }
  for (const v of builds) resolve(v);
  const sys = system;
  ok(list(sys.items, 80) && digest(sys.step) && vector(sys.origin) && text(sys.link, 500) && text(sys.limit, 500));
  ok(
    list(sys.positions, 9) &&
      sys.positions.every((t) => text(t, 48)) &&
      Number.isInteger(sys.home) &&
      sys.positions[sys.home],
  );
  const ids = new Set(),
    targets = new Set(),
    modelKeys = new Set();
  let total = 0;
  for (const it of sys.items) {
    ok(id(it.id) && !ids.has(it.id) && text(it.label) && text(it.role, 400) && /^#[0-9a-f]{6}$/i.test(it.color));
    ids.add(it.id);
    if (!it.contents) targets.add(it.id);
    ok(
      id(it.group) && text(sys.groups[it.group], 64) && vector(it.explode) && vector(it.parks, sys.positions.length),
    );
    ok(list(it.boxes, 100, 0) && list(it.wheels, 32, 0) && list(it.models, 64, 0));
    for (const a of it.boxes) ok(vector(a, 6) && a.slice(0, 3).every((x, i) => x < a[i + 3]));
    for (const c of it.wheels)
      ok(
        c.kind === 'cylinder' &&
          c.axis === 'y' &&
          vector(c.center) &&
          number(c.height) &&
          number(c.radius) &&
          c.height > 0 &&
          c.radius > 0,
      );
    for (const m of it.models) {
      ok(id(m) && !modelKeys.has(m));
      modelKeys.add(m);
    }
    ok(
      (it.contents == null || typeof it.contents === 'boolean') &&
        it.models.length > 0 !== it.boxes.length + it.wheels.length > 0,
    );
    total += it.boxes.length + it.wheels.length * 16;
  }
  ok(total <= 2200 && keys(sys.groups, 80).every((g) => sys.items.some((it) => it.group === g && !it.contents)));
  for (const k of slots)
    ok(
      text(names[k], 80) &&
        vector(offsets[k]) &&
        list(relations[k], 8) &&
        new Set(relations[k]).size === relations[k].length &&
        relations[k].every((id) => targets.has(id)),
    );
  let bytes = 0;
  function checkMeshes(pool, required) {
    ok(obj(pool) && Object.keys(pool).length === required.size);
    for (const name of required) {
      const m = pool[name];
      ok(m && text(m.v, 3000000) && text(m.f, 3000000));
      bytes += m.v.length + m.f.length;
      ok(bytes <= 5000000);
      const v = atob(m.v),
        f = atob(m.f);
      ok(v.length % 6 === 0 && v.length > 0 && v.length / 6 <= 65535 && f.length % 6 === 0 && f.length > 0);
      for (let i = 0; i < f.length; i += 2) ok(f.charCodeAt(i) + 256 * f.charCodeAt(i + 1) < v.length / 6);
    }
  }
  checkMeshes(data.meshes, meshes);
  checkMeshes(sys.meshes, modelKeys);
  return { data, versions, builds, rows };
}
