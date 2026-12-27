// Two independent orthographic views. The dashed line is semantic, never a mating transform.
// Raster positions are display-only: interface facts come from the supplied CAD samples.
function vertices(v, f) {
  const points = Float32Array.from(v);
  return { points, index: Uint16Array.from(f), cache: new Float32Array(points.length) };
}
function decode(source) {
  function raw(txt, T) {
    const bin = atob(txt);
    const a = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new T(a.buffer);
  }
  return vertices(
    Float32Array.from(raw(source.v, Int16Array), (n) => n / 100),
    raw(source.f, Uint16Array),
  );
}
function primitives(boxes, wheels) {
  const v = [],
    f = [];
  for (const [x, y, z, X, Y, Z] of boxes) {
    const n = v.length / 3;
    v.push(x, y, z, X, y, z, X, Y, z, x, Y, z, x, y, Z, X, y, Z, X, Y, Z, x, Y, Z);
    for (const [a, b, c, d] of [
      [0, 1, 2, 3],
      [4, 5, 6, 7],
      [0, 4, 5, 1],
      [1, 5, 6, 2],
      [2, 6, 7, 3],
      [3, 7, 4, 0],
    ])
      f.push(n + a, n + b, n + c, n + a, n + c, n + d);
  }
  for (const {
    center: [x, y, z],
    height,
    radius,
  } of wheels) {
    const b = v.length / 3;
    for (let j = 0; j < 16; j++) {
      const r = (j * Math.PI) / 8,
        X = x + radius * Math.cos(r),
        Z = z + radius * Math.sin(r);
      v.push(X, y - height / 2, Z, X, y + height / 2, Z);
      const i = b + j * 2,
        k = b + ((j + 1) % 16) * 2;
      f.push(i, k, k + 1, i, k + 1, i + 1);
      if (j > 0 && j < 15) f.push(b, i, k, b + 1, i + 1, k + 1);
    }
  }
  return vertices(v, f);
}
function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}
function raster(buf, obj, matrix, trans, n, front) {
  const { w, h } = buf,
    { points: p, index: f, cache: v } = obj,
    depth = front ? buf.focusZ : buf.baseZ,
    ids = front ? buf.focusId : buf.baseId,
    lit = front ? buf.focusL : buf.baseL;
  const [a, b, c, d, e, g, h1, h2, h3, tx, ty, tz] = matrix;
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i] + trans[0],
      y = p[i + 1] + trans[1],
      z = p[i + 2] + trans[2];
    v[i] = x * a + y * b + z * c + tx;
    v[i + 1] = x * d + y * e + z * g + ty;
    v[i + 2] = x * h1 + y * h2 + z * h3 + tz;
  }
  for (let j = 0; j < f.length; j += 3) {
    const i = f[j] * 3,
      k = f[j + 1] * 3,
      t = f[j + 2] * 3,
      x = v[i],
      y = v[i + 1],
      z = v[i + 2],
      x1 = v[k],
      y1 = v[k + 1],
      x2 = v[t],
      y2 = v[t + 1];
    const l = Math.max(0, Math.ceil(Math.min(x, x1, x2))),
      r = Math.min(w - 1, Math.floor(Math.max(x, x1, x2))),
      top = Math.max(0, Math.ceil(Math.min(y, y1, y2))),
      bot = Math.min(h - 1, Math.floor(Math.max(y, y1, y2)));
    if (l > r || top > bot) continue;
    const ax = x1 - x,
      ay = y1 - y,
      az = v[k + 2] - z,
      bx = x2 - x,
      by = y2 - y,
      bz = v[t + 2] - z;
    const nx = ay * bz - az * by,
      ny = az * bx - ax * bz,
      nz = ax * by - ay * bx;
    if (Math.abs(nz) < 0.00001) continue;
    const norm = Math.sqrt(nx * nx + ny * ny + nz * nz),
      light = 0.7 + 0.39 * Math.max(0, ((nz * 0.71 - ny * 0.61 - nx * 0.38) * Math.sign(nz)) / norm);
    const byD = by / nz,
      ayD = ay / nz,
      axD = ax / nz,
      bxD = bx / nz;
    for (let iy = top; iy <= bot; iy++) {
      let u = (l - x) * byD - (iy - y) * bxD,
        vv = (iy - y) * axD - (l - x) * ayD;
      for (let ix = l, off = iy * w + l; ix <= r; ix++, off++, u += byD, vv -= ayD) {
        if (u < -1e-6 || vv < -1e-6 || u + vv > 1.000001) continue;
        const zz = z + u * az + vv * bz;
        if (zz > depth[off]) {
          depth[off] = zz;
          lit[off] = light;
          ids[off] = n;
        }
      }
    }
  }
}
function buffer(w, h, ctx) {
  const size = w * h;
  return {
    w,
    h,
    img: ctx.createImageData(w, h),
    baseZ: new Float32Array(size),
    focusZ: new Float32Array(size),
    baseId: new Uint8Array(size),
    focusId: new Uint8Array(size),
    baseL: new Float32Array(size),
    focusL: new Float32Array(size),
    id: new Uint8Array(size),
  };
}
function renderLayer(ctx, buffer, bodies, camera, offset, scale, anchor) {
  const { w, h, baseZ, focusZ, baseId, focusId, baseL, focusL, img, id } = buffer;
  baseZ.fill(-Infinity);
  focusZ.fill(-Infinity);
  baseId.fill(0);
  focusId.fill(0);
  img.data.fill(0);
  const { az, el, zoom } = camera,
    sa = Math.sin(az),
    ca = Math.cos(az),
    se = Math.sin(el),
    ce = Math.cos(el);
  const proj = ([x, y, z]) => [x * ca + y * sa, x * sa * se - y * ca * se - z * ce];
  const shade = [null],
    bounds = [];
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity;
  for (const b of bodies) {
    const d = b.at;
    let l = Infinity,
      r = -Infinity,
      t = Infinity,
      m = -Infinity;
    let lead;
    for (const o of b.geometry) {
      const p = o.points;
      for (let i = 0; i < p.length; i += 3) {
        const x = p[i] + d[0],
          y = p[i + 1] + d[1],
          z = p[i + 2] + d[2],
          u = x * ca + y * sa,
          v = x * sa * se - y * ca * se - z * ce;
        l = Math.min(l, u);
        r = Math.max(r, u);
        t = Math.min(t, v);
        m = Math.max(m, v);
      }
      // The first model is the named feature. Its rods and keys should not shift the leader.
      lead ??= [(l + r) / 2, (t + m) / 2];
    }
    bounds.push(lead);
    shade.push(rgb(b.color));
    if (!camera.close || b.target || b.pair) {
      x0 = Math.min(x0, l);
      x1 = Math.max(x1, r);
      y0 = Math.min(y0, t);
      y1 = Math.max(y1, m);
    }
  }
  let cx = (x1 + x0) / 2,
    cy = (y1 + y0) / 2,
    dx = x1 - x0,
    dy = y1 - y0;
  if (camera.close && anchor) {
    [cx, cy] = proj(anchor);
    dx = Math.min(dx, 50);
    dy = Math.min(dy, 36);
  }
  const f = Math.min((w - 28 * scale) / Math.max(dx, 4), (h - 42 * scale) / Math.max(dy, 4)) * zoom;
  const px = (x) => w * 0.5 + (x - cx) * f,
    py = (y) => h * 0.51 + (y - cy) * f;
  const mat = [
    ca * f,
    sa * f,
    0,
    sa * se * f,
    -ca * se * f,
    -ce * f,
    sa * ce * f,
    -ca * ce * f,
    se * f,
    px(0),
    py(0),
    0,
  ];
  for (const [i, b] of bodies.entries()) for (const g of b.geometry) raster(buffer, g, mat, b.at, i + 1, b.front);
  const pixels = img.data;
  for (let i = 0; i < id.length; i++) id[i] = focusId[i] || baseId[i];
  for (let i = 0; i < id.length; i++) {
    const k = id[i];
    if (!k) continue;
    const hi = focusId[i],
      mask = hi && baseZ[i] > focusZ[i] + 0.08,
      levels = hi ? focusL : baseL,
      Z = hi ? focusZ : baseZ;
    const edge = id[i - 1] !== k || id[i + 1] !== k || id[i - w] !== k || id[i + w] !== k;
    const crease =
      Math.abs(levels[i] - levels[i - 1]) > 0.1 ||
      Math.abs(levels[i] - levels[i - w]) > 0.1 ||
      Math.abs(Z[i] - Z[i - w]) > 4 * scale ||
      Math.abs(Z[i] - Z[i - 1]) > 4 * scale;
    const bright = levels[i] * (edge ? 0.67 : crease ? 0.83 : 1),
      s = shade[k],
      a = 4 * i;
    for (let c = 0; c < 3; c++)
      pixels[a + c] = mask ? bright * s[c] * 0.82 + 0.18 * baseL[i] * shade[baseId[i]][c] : bright * s[c];
    pixels[a + 3] = 255;
  }
  ctx.putImageData(img, 0, offset);
  const focus = bodies.findIndex((b) => b.target);
  if (focus < 0) return null;
  const [u, v] = anchor ? proj(anchor) : bounds[focus];
  let x = px(u),
    y = py(v);
  if (!anchor) {
    let best = Infinity;
    const a = x,
      b = y;
    for (let i = 0; i < id.length; i++)
      if (id[i] === focus + 1) {
        const xx = i % w,
          yy = (i / w) | 0,
          d = (xx - a) ** 2 + (yy - b) ** 2;
        if (d < best) {
          x = xx;
          y = yy;
          best = d;
        }
      }
  }
  return x >= 0 && y >= 0 && x < w && y < h ? [x / scale, (offset + y) / scale] : null;
}
function assemblyCamera(system) {
  return { az: system ? 0.39 : 1.08, el: system ? 0.39 : 0.65, zoom: 1, close: false };
}
export function assemblyProjection(canvas, data, select) {
  const ctx = canvas.getContext('2d'),
    sys = data.system;
  const geom = new Map(Object.entries(data.meshes).map(([k, v]) => [k, decode(v)]));
  const system = sys.items.map((it) => ({
    ...it,
    geometry: it.models.length ? it.models.map((k) => decode(sys.meshes[k])) : [primitives(it.boxes, it.wheels)],
  }));
  const cam = [assemblyCamera(true), assemblyCamera(false)];
  let drag = null,
    model,
    scheduled = 0,
    fallback,
    buffers = [],
    layers = [],
    done = false;
  function systemBodies(s) {
    return system
      .filter((x) => s.contents || !x.contents)
      .map((it) => {
        const target = it.id === s.target;
        const at = it.explode.map(
          (d, i) => d * s.spread + (it.models.length ? sys.origin[i] : 0) + (i ? 0 : it.parks[s.position]),
        );
        return {
          id: it.id,
          at,
          geometry: it.geometry,
          color: target ? '#ff8b28' : it.color,
          front: target && !it.contents,
          target,
        };
      });
  }
  function detailBodies(s, detail) {
    const pose = data.poses[s.v][s.pose],
      codes = data.sources[s.v];
    return data.slots
      .filter((k) => !detail || !s.isolate || s.active.includes(k) || s.other === k)
      .map((k) => {
        const target = s.active.includes(k),
          pair = s.other === k,
          source = s.source && detail;
        const at = pose.at[k].map((n, i) => n + (detail ? s.separation : s.spread * 0.53) * data.offsets[k][i]);
        const color = source
          ? s.colors[data.parts[codes[k]].v]
          : target
            ? '#ff8b28'
            : pair
              ? '#348bc4'
              : s.pinned.includes(k)
                ? '#27a99c'
                : '#afc4d1';
        return { id: k, geometry: [geom.get(codes[k])], at, color, target, pair, front: !source && (target || pair) };
      });
  }
  function draw() {
    if (scheduled) cancelAnimationFrame(scheduled);
    clearTimeout(fallback);
    scheduled = 0;
    if (done || !model) return;
    const W = canvas.clientWidth,
      H = canvas.clientHeight;
    if (W < 90 || H < 80) return;
    const s = model,
      whole = s.page === 'system';
    const scale = Math.max(0.3, Math.min(drag ? 1 : 1.75, devicePixelRatio || 1, Math.sqrt(1500000 / W / H)));
    const w = Math.round(W * scale),
      h = Math.round(H * scale),
      split = whole ? Math.round(h * 0.685) : 0;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    layers = [];
    function layer(j, width, height, offset, bodies, anchor) {
      let b = buffers[j];
      if (!b || b.w !== width || b.h !== height) b = buffers[j] = buffer(width, height, ctx);
      layers.push({ b, bodies, offset, j, scale });
      return renderLayer(ctx, b, bodies, cam[j], offset, scale, anchor);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const A = whole ? layer(0, w, split, 0, systemBodies(s), null) : null;
    const B = layer(
      1,
      whole ? Math.round(w * 0.57) : w,
      h - split,
      split,
      detailBodies(s, !whole),
      !whole && s.separation === 0 ? s.witness : null,
    );
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    const line = (p, q, dash = false) => {
      ctx.setLineDash(dash ? [4, 4] : []);
      ctx.beginPath();
      ctx.moveTo(...p);
      ctx.lineTo(...q);
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255,255,255,.85)';
      ctx.stroke();
      ctx.lineWidth = 1.45;
      ctx.strokeStyle = '#994414';
      ctx.stroke();
      ctx.setLineDash([]);
    };
    const mark = (p) => {
      if (!p) return;
      ctx.beginPath();
      ctx.arc(...p, 4.5, 0, 2 * Math.PI);
      ctx.fillStyle = '#a93f08';
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = '#fff';
      ctx.stroke();
    };
    if (whole && A && B && s.related) {
      const bend = [B[0], split / scale];
      line(A, bend, true);
      line(bend, B, true);
    }
    const tip = whole ? A : B;
    if (tip) {
      const title = whole ? sys.items.find((i) => i.id === s.target)?.label : s.label;
      ctx.font = '600 12px system-ui, sans-serif';
      const len = Math.min(W - 28, ctx.measureText(title).width + 22);
      const x = Math.max(10, Math.min(W - len - 10, tip[0] + (tip[0] < W * 0.53 ? 28 : -len - 28))),
        y = tip[1] < (whole ? split / scale : H) * 0.52 ? (whole ? split / scale : H) - 32 : 8;
      line(tip, [Math.min(x + len - 12, Math.max(x + 12, tip[0])), y + 12]);
      ctx.fillStyle = '#173747';
      ctx.beginPath();
      ctx.roundRect(x, y, len, 24, 6);
      ctx.fill();
      ctx.fillStyle = 'white';
      ctx.fillText(title, x + 11, y + 16, len - 22);
    }
    mark(A);
    mark(B);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  function request() {
    if (scheduled || done) return;
    scheduled = requestAnimationFrame(draw);
    // Background panes may have layout but no rAF. One timer per change, no animation loop.
    fallback = setTimeout(draw, 180);
  }
  function hit(e) {
    const r = canvas.getBoundingClientRect();
    for (const row of layers) {
      const { scale, b, bodies, offset, j } = row;
      const x = Math.floor((e.clientX - r.left) * scale),
        y = Math.floor((e.clientY - r.top) * scale) - offset;
      if (x >= 0 && y >= 0 && x < b.w && y < b.h) return { j, id: bodies[b.id[y * b.w + x] - 1]?.id };
    }
  }
  canvas.onpointerdown = (e) => {
    if (e.isPrimary === false) return;
    const pt = hit(e);
    if (!pt) return;
    canvas.setPointerCapture?.(e.pointerId);
    drag = { ...pt, x: e.clientX, y: e.clientY, moved: false };
  };
  canvas.onpointermove = (e) => {
    if (!drag) {
      const p = hit(e);
      canvas.dataset.pickable = p?.id ? 'yes' : 'no';
      canvas.title = p?.id
        ? p.j
          ? data.names[p.id]
          : sys.items.find((it) => it.id === p.id).label
        : 'Drag to rotate';
      return;
    }
    const x = e.clientX - drag.x,
      y = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(x, y) < 4) return;
    drag.moved = true;
    drag.x = e.clientX;
    drag.y = e.clientY;
    const c = cam[drag.j];
    c.az -= x * 0.009;
    c.el = Math.min(1.571, Math.max(-1.571, c.el + y * 0.009));
    request();
  };
  canvas.onpointerup = (e) => {
    const old = drag;
    drag = null;
    if (old && !old.moved && old.id && old.id === hit(e)?.id) select(old.j, old.id);
    request();
  };
  canvas.onpointercancel = () => {
    drag = null;
    request();
  };
  canvas.onkeydown = (e) => {
    const delta = { ArrowLeft: [0.14, 0], ArrowRight: [-0.14, 0], ArrowUp: [0, 0.14], ArrowDown: [0, -0.14] }[e.key];
    if (!delta || !model) return;
    e.preventDefault();
    const c = cam[model.page === 'system' && !e.shiftKey ? 0 : 1];
    c.az += delta[0];
    c.el = Math.min(Math.PI / 2, Math.max(-Math.PI / 2, c.el + delta[1]));
    request();
  };
  const ro = new ResizeObserver(request);
  ro.observe(canvas);
  return {
    set(s) {
      const first = !model;
      model = s;
      if (first && canvas.clientWidth >= 90 && canvas.clientHeight >= 80) draw();
      else request();
    },
    camera(cmd, j = model.page === 'system' ? 0 : 1) {
      const c = cam[j];
      if (cmd === 'in' || cmd === 'out')
        c.zoom = Math.max(0.45, Math.min(5, c.zoom * (cmd === 'in' ? 1.23 : 1 / 1.23)));
      else if (cmd === 'near') {
        c.close = !c.close;
        c.zoom = 1;
      } else {
        Object.assign(c, assemblyCamera(!j));
        if (cmd === 'front') Object.assign(c, { az: 0, el: 0.03 });
        if (cmd === 'top') Object.assign(c, { az: j ? 1.57 : 0, el: 1.57 });
        if (cmd === 'side') Object.assign(c, { az: 1.57, el: 0 });
      }
      request();
    },
    destroy() {
      done = true;
      ro.disconnect();
      cancelAnimationFrame(scheduled);
      clearTimeout(fallback);
      buffers = [];
      layers = [];
      canvas.onkeydown = null;
      canvas.onpointerdown = canvas.onpointermove = canvas.onpointerup = canvas.onpointercancel = null;
    },
  };
}
