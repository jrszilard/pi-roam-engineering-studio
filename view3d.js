// Universal interactive 3D CAD & Kinematics viewer (pure Canvas 2D projection, zero external deps).
// Renders ANY workshop-scene/1 assembly: boxes, cylinders, extruded prisms, animated translate/rotate joints,
// explode view, per-part visibility, live ray-picked 3D click & drag-box markup, and motion-tracked badges.
import { sceneLocalToWorld, sceneWorldToLocal, caddyToScene } from './scene.js';

const V3D_PRESETS = {
  iso: { yaw: -0.62, pitch: 0.42, zoom: 1.0 },
  side: { yaw: 0.0, pitch: 0.04, zoom: 1.06 },
  top: { yaw: 0.0, pitch: 1.48, zoom: 0.96 },
  front: { yaw: -1.55, pitch: 0.16, zoom: 1.06 },
};
const V3D_LIGHT = [-0.36, -0.48, 0.80];

function v3dParseHex(hex) {
  const clean = String(hex || '#51697c').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean.slice(0, 6);
  const n = parseInt(full, 16);
  if (!Number.isFinite(n)) return [81, 105, 124];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function v3dShade(hex, factor, alpha = 1) {
  const [r, g, b] = v3dParseHex(hex);
  const clamp = v => Math.max(0, Math.min(255, Math.round(v * factor)));
  if (alpha < 0.99) return `rgba(${clamp(r)},${clamp(g)},${clamp(b)},${alpha.toFixed(2)})`;
  return `rgb(${clamp(r)},${clamp(g)},${clamp(b)})`;
}

function v3dNormal(pts) {
  if (pts.length < 3) return [0, 0, 1];
  const a = pts[0], b = pts[1], c = pts[2];
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

function v3dShapePolygons(shape) {
  if (shape.kind === 'box') {
    const [x0, y0, z0] = shape.min;
    const [x1, y1, z1] = shape.max;
    const v = [
      [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0],
      [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1],
    ];
    return [
      [v[4], v[5], v[6], v[7]], // +z top
      [v[0], v[1], v[5], v[4]], // -y front
      [v[1], v[2], v[6], v[5]], // +x right
      [v[2], v[3], v[7], v[6]], // +y back
      [v[3], v[0], v[4], v[7]], // -x left
      [v[0], v[3], v[2], v[1]], // -z bottom
    ];
  }
  if (shape.kind === 'cylinder') {
    const [cx, cy, cz] = shape.center;
    const r = shape.radius, h2 = shape.height * 0.5, segs = shape.segments || 14;
    const ax = shape.axis || 'z';
    const ring = (d) => {
      const pts = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const u = Math.cos(a) * r, v = Math.sin(a) * r;
        if (ax === 'z') pts.push([cx + u, cy + v, cz + d]);
        else if (ax === 'y') pts.push([cx + u, cy + d, cz + v]);
        else pts.push([cx + d, cy + u, cz + v]);
      }
      return pts;
    };
    const r0 = ring(-h2), r1 = ring(h2);
    const polys = [r1, [...r0].reverse()];
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      polys.push([r0[i], r0[j], r1[j], r1[i]]);
    }
    return polys;
  }
  if (shape.kind === 'prism') {
    const ax = shape.axis || 'z';
    const mapPt = (u, v, d) => ax === 'z' ? [u, v, d] : ax === 'y' ? [u, d, v] : [d, u, v];
    const r0 = shape.points.map(([u, v]) => mapPt(u, v, shape.z0));
    const r1 = shape.points.map(([u, v]) => mapPt(u, v, shape.z1));
    const polys = [r1, [...r0].reverse()];
    for (let i = 0; i < r0.length; i++) {
      const j = (i + 1) % r0.length;
      polys.push([r0[i], r0[j], r1[j], r1[i]]);
    }
    return polys;
  }
  return [];
}

// Fit the swept envelope, not just the (often identical) start and reset poses.
// Propagate a local box through each joint, independent of the number of keys.
function v3dTrackBounds(scene, part, grow) {
  function extent(points) {
    const limits = [0,1,2].map(i => {
      const values = points.map(p => p[i]);
      return [Math.min(...values), Math.max(...values)];
    });
    return limits[0].flatMap(x => limits[1].flatMap(y => limits[2].map(z => [x,y,z])));
  }
  let box = extent(part.shapes.flatMap(s => s.bbox || v3dShapePolygons(s).flat()));
  for (let p = part; p; p = scene.parts.find(a => a.id === p.parent)) {
    const m = p.motion;
    if (!m) continue;
    if (m.kind === 'translate') {
      box = extent(box.flatMap(v => [m.min, m.max].map(d => v.map((x,i) => x + d * m.axis[i]))));
    } else {
      // Intermediate extrema can lie between two angle keys. For each coordinate
      // evaluate the endpoints and stationary angles of A*cos(t) + B*sin(t).
      const [lo, hi] = [m.minDeg, m.maxDeg].sort((a,b)=>a-b).map(a => a*Math.PI/180);
      const xyz = [0,1,2].map(i => box.flatMap(v => {
        const w = v.map((x,j) => x - m.pivot[j]);
        const dot = w.reduce((sum,x,j) => sum + x * m.axis[j],0);
        const j = (i+1)%3, k = (i+2)%3;
        const a = w[i] - dot*m.axis[i], b = m.axis[j]*w[k] - m.axis[k]*w[j];
        const center = m.pivot[i] + dot*m.axis[i];
        const angles = [lo,hi];
        const root = Math.atan2(b,a);
        const first = root + Math.ceil((lo-root)/Math.PI)*Math.PI;
        if (first <= hi) angles.push(first);
        if (first+Math.PI <= hi) angles.push(first+Math.PI);
        return angles.map(t => center + a*Math.cos(t) + b*Math.sin(t));
      }));
      box = extent([xyz.map(a=>Math.min(...a)), xyz.map(a=>Math.max(...a))]);
    }
  }
  box.forEach(grow);
}

// These are read-only cutaways. Reuse the actual world polygons from this frame;
// never re-time an inset or steal pick coordinates from the main canvas.
function v3dDetail(canvas, d, faces, dpr) {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (!width || !height) return;
  const ctx = canvas.getContext('2d');
  if (canvas.width !== Math.round(width*dpr)) canvas.width = Math.round(width*dpr);
  if (canvas.height !== Math.round(height*dpr)) canvas.height = Math.round(height*dpr);
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.clearRect(0,0,width,height);
  const [u,v,w,sign] = d.view === 'top' ? [0,1,2,1] : d.view === 'side' ? [0,2,1,-1] : [1,2,0,-1];
  const scale = Math.min(width, 2*height)/d.span;
  const parts = new Set(d.parts), list = [];
  for (const f of faces) {
    if (f.ghost || !parts.has(f.partId)) continue;
    const depth = sign*f.worldPts.reduce((sum,p) => sum+p[w],0)/f.worldPts.length;
    list.push({depth, f});
  }
  for (const {f} of list.sort((a,b) => a.depth-b.depth)) {
    ctx.beginPath();
    for (const p of f.worldPts) ctx.lineTo(width/2+(p[u]-d.center[u])*scale, height/2-(p[v]-d.center[v])*scale);
    ctx.closePath();
    ctx.fillStyle = f.fill; ctx.fill();
    ctx.lineWidth = 0.6; ctx.strokeStyle = 'rgba(25,52,70,0.23)'; ctx.stroke();
  }
}

function v3dSceneBounds(scene) {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  const grow = p => {
    if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
    if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1];
    if (p[2] < minZ) minZ = p[2]; if (p[2] > maxZ) maxZ = p[2];
  };
  if (scene.motion?.stages) {
    for (const part of scene.parts) v3dTrackBounds(scene, part, grow);
  } else for (const phase of [0, 1]) {
    for (const part of scene.parts) {
      for (const sh of part.shapes) {
        if (sh.kind === 'mesh' && Array.isArray(sh.bbox)) {
          const [mn, mx] = sh.bbox;
          for (const x of [mn[0], mx[0]]) for (const y of [mn[1], mx[1]]) for (const z of [mn[2], mx[2]]) {
            grow(sceneLocalToWorld(scene, part.id, [x, y, z], phase, 0));
          }
          continue;
        }
        for (const poly of v3dShapePolygons(sh)) {
          for (const pt of poly) grow(sceneLocalToWorld(scene, part.id, pt, phase, 0));
        }
      }
    }
  }
  if (!Number.isFinite(minX)) return { center: [0, 0, 0], radius: 120 };
  const cx = (minX + maxX) * 0.5, cy = (minY + maxY) * 0.5, cz = (minZ + maxZ) * 0.5;
  const diag = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ);
  return { center: [cx, cy, cz], radius: Math.max(40, diag * 0.5) };
}

function v3dPointInPoly2D(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].x, yi = pts[i].y, xj = pts[j].x, yj = pts[j].y;
    const hit = ((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-9) + xi);
    if (hit) inside = !inside;
  }
  return inside;
}

function v3dBarycentric(px, py, a, b, c) {
  const denom = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
  if (Math.abs(denom) < 1e-6) return null;
  const w1 = ((b.y - c.y) * (px - c.x) + (c.x - b.x) * (py - c.y)) / denom;
  const w2 = ((c.y - a.y) * (px - c.x) + (a.x - c.x) * (py - c.y)) / denom;
  const w3 = 1 - w1 - w2;
  if (w1 >= -0.02 && w2 >= -0.02 && w3 >= -0.02) return [w1, w2, w3];
  return null;
}

function v3dInterpolateWorld(px, py, screenPts, worldPts) {
  for (let i = 1; i + 1 < screenPts.length; i++) {
    const w = v3dBarycentric(px, py, screenPts[0], screenPts[i], screenPts[i + 1]);
    if (w) {
      const p0 = worldPts[0], p1 = worldPts[i], p2 = worldPts[i + 1];
      return [
        w[0] * p0[0] + w[1] * p1[0] + w[2] * p2[0],
        w[0] * p0[1] + w[1] * p1[1] + w[2] * p2[1],
        w[0] * p0[2] + w[1] * p1[2] + w[2] * p2[2],
      ];
    }
  }
  const n = worldPts.length;
  return [
    worldPts.reduce((s, p) => s + p[0], 0) / n,
    worldPts.reduce((s, p) => s + p[1], 0) / n,
    worldPts.reduce((s, p) => s + p[2], 0) / n,
  ];
}

export function createScene3D(container, callbacks = {}) {
  container.innerHTML = `<div class="es-3d-wrap">
    <canvas class="es-3d-canvas" title="Left-drag: orbit · Right, Middle, or Ctrl+drag: pan · Scroll: zoom" aria-label="Interactive 3D assembly. Left-drag to orbit; right-drag, middle-drag, or Ctrl-drag to pan; scroll to zoom; turn on Markup to click or drag-box areas."></canvas>
    <div class="es-3d-cam" role="group" aria-label="3D camera views">
      ${callbacks.compactCamera ? `<select class="es-camera-select" aria-label="Camera">
        <option value="iso">Iso</option><option value="side">Side</option><option value="top">Top</option>
        <option value="front">Front</option><option value="" disabled>Orbit</option>
      </select>` : `<button type="button" data-cam="iso" aria-pressed="true">Iso</button>
      <button type="button" data-cam="side">Side</button>
      <button type="button" data-cam="top">Top</button>
      <button type="button" data-cam="front">Front</button>`}
      <button type="button" data-cam="center" title="Re-center pan and reset zoom">Center</button>
      <button type="button" data-cam="in" aria-label="Zoom in" title="Zoom in">+</button>
      <button type="button" data-cam="out" aria-label="Zoom out" title="Zoom out">−</button>
      <button type="button" data-cam="expand" aria-pressed="false" aria-label="Expand 3D viewport" title="Toggle large 3D viewport">⤢</button>
    </div>
    <div class="es-3d-hud" data-3d="hud" hidden></div>
    <div class="es-cycle-details" data-3d="details" hidden></div>
    <div class="es-cycle" data-3d="cycle" hidden>
      <div class="es-cycle-row">
        <button type="button" data-3d="prev" aria-label="Previous stage" title="Previous stage">◀</button>
        <select data-3d="stage" aria-label="Motion stage"></select>
        <button type="button" data-3d="next" aria-label="Next stage" title="Next stage">▶</button>
        <select data-3d="speed" aria-label="Playback speed"><option value="0.25">¼×</option><option value="0.5">½×</option><option value="1" selected>1×</option><option value="2">2×</option></select>
        <label><input type="checkbox" data-3d="loop"> Loop</label>
      </div>
      <div class="es-cycle-note" data-3d="note"></div>
    </div>
    <div class="es-3d-motion" data-3d="motionBar">
      <button type="button" class="es-3d-play" data-3d="play" aria-pressed="false" title="Play or pause assembly motion">▶ Play motion</button>
      <label class="es-3d-scrub"><span data-3d="motionLabel">Stroke</span>
        <input type="range" min="0" max="100" step="1" value="100" data-3d="phase" aria-label="Assembly motion position">
        <output data-3d="motionVal">100%</output>
      </label>
      <button type="button" class="es-3d-explode" data-3d="explode" aria-pressed="false" title="Separate parts to inspect mating faces">Explode</button>
    </div>
    <div class="es-3d-parts" data-3d="parts" role="group" aria-label="3D assembly parts"></div>
  </div>`;

  const canvas = container.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const hud = container.querySelector('[data-3d=hud]');
  const motionBar = container.querySelector('[data-3d=motionBar]');
  const playBtn = container.querySelector('[data-3d=play]');
  const phaseInput = container.querySelector('[data-3d=phase]');
  const motionLabel = container.querySelector('[data-3d=motionLabel]');
  const motionVal = container.querySelector('[data-3d=motionVal]');
  const explodeBtn = container.querySelector('[data-3d=explode]');
  const partsBar = container.querySelector('[data-3d=parts]');

  let cam = { ...V3D_PRESETS.iso, panX: 0, panY: 0 };
  let activePreset = 'iso';
  let scene = null;
  let lastSceneId = null;
  // Never replace the primary scene, recenter, or seek the camera to draw a comparison.
  let comparison = 'current', reference = null, revised = new Set(), earlier = new Set();
  const displayed = () => comparison === 'previous' ? reference : scene;
  let bounds = { center: [110, 0, 52], radius: 145 };
  let selectedPart = null;
  let selectedMarkupId = null;
  let showLabels = true;
  let markups = [];
  let markupMode = false;
  let hiddenParts = new Set();
  let hoveredHit = null;

  // Motion & explode animation state
  let phase = 1;
  let playing = false;
  let explode = 0;
  let explodeTarget = 0;
  let rafId = null;
  let lastTick = 0;
  let animClock = 0;

  // Pointer / hit-test state
  let orbitDrag = null;
  let panDrag = null;
  let boxDrag = null;
  let lastProjectedFaces = []; // sorted back-to-front
  let lastProjectedBadges = [];
  let dynamicBuilder = null; // optional (phase) => scene override (e.g. caddy COM updates live!)

  const control = key => container.querySelector(`[data-3d="${key}"]`);
  const cycle = control('cycle'), details = control('details'), stage = control('stage');
  const speed = control('speed'), loop = control('loop'), note = control('note');
  let timeline = null, detailPanels = [];

  function bindTimeline(shown) {
    const m = shown.motion;
    const next = m?.stages ? m : null;
    if (timeline === next) return;
    timeline = next;
    stage.replaceChildren(); details.replaceChildren(); detailPanels = [];
    container.classList.toggle('has-cycle', !!timeline);
    cycle.hidden = !timeline;
    phaseInput.step = timeline ? '0.1' : '1';
    loop.checked = false;
    if (!timeline) { details.hidden = true; return; }
    // A failure demonstration must not jump from a jam to the initial pose.
    loop.disabled = shown.parts.some(p => {
      const j = p.motion;
      if (!j) return false;
      if (j.keyframes) return j.keyframes[0][1] !== j.keyframes.at(-1)[1];
      return j.kind === 'rotate' ? j.minDeg !== j.maxDeg : j.min !== j.max;
    });
    loop.title = loop.disabled ? 'Loop requires identical start and end positions.' : 'Repeat forward from reset';
    m.stages.forEach((s,i) => {
      const option = document.createElement('option');
      option.value = String(i); option.textContent = `${i+1}/${m.stages.length} · ${s.label}`;
      stage.append(option);
    });
    for (const d of m.details) {
      const btn = document.createElement('button');
      btn.type = 'button'; btn.title = `${d.view} · Enlarge or restore detail`;
      btn.setAttribute('aria-pressed','false');
      const label = document.createElement('span'); label.textContent = d.label;
      const panel = document.createElement('canvas');
      btn.append(label,panel);
      btn.onclick = () => {
        const expand = btn.getAttribute('aria-pressed') !== 'true';
        for (const child of details.children) {
          child.hidden = expand && child !== btn;
          child.setAttribute('aria-pressed',String(expand && child === btn));
        }
        render();
      };
      details.append(btn); detailPanels.push({panel,d});
    }
  }

  function stageIndex() {
    return timeline.stages.findLastIndex(s => s.at <= phase * 100 + 1e-8);
  }

  function seekStage(index) {
    if (!timeline) return;
    playing = false;
    phase = (timeline.stages[Math.max(0,index)]?.at ?? 100) / 100;
    updateMotionUI(); render();
  }
  stage.addEventListener('change', () => seekStage(Number(stage.value)));
  control('prev').onclick = () => {
    const i = stageIndex();
    seekStage(phase * 100 > timeline.stages[i].at + 1e-8 ? i : i - 1);
  };
  control('next').onclick = () => seekStage(stageIndex() + 1);

  function updateMotionUI() {
    if (!scene) return;
    const shown = displayed();
    const m = shown.motion;
    const hasMotion = Boolean(m && shown.parts.some(p => p.motion));
    bindTimeline(shown);
    details.hidden = !detailPanels.length || comparison === 'overlay';
    if (timeline) {
      const index = stageIndex();
      stage.value = String(index);
      const current = timeline.stages[index];
      if (note.textContent !== current.note) note.textContent = current.note;
      control('prev').disabled = phase <= 0;
      control('next').disabled = phase >= 1;
    }
    playBtn.hidden = !hasMotion;
    phaseInput.parentElement.hidden = !hasMotion;
    const hasExplode = shown.parts.some(p => p.explode && (p.explode[0] || p.explode[1] || p.explode[2]));
    explodeBtn.hidden = !hasExplode;
    motionBar.hidden = !hasMotion && !hasExplode;
    if (m) {
      motionLabel.textContent = m.label;
      const val = m.min + (m.max - m.min) * phase;
      const fmt = Math.abs(m.max - m.min) <= 10 ? val.toFixed(1) : Math.round(val);
      motionVal.textContent = m.unit === '%' ? `${Math.round(phase * 100)}%` : `${fmt} / ${m.max} ${m.unit}`;
      if (timeline) motionVal.textContent = `${Number((phase*100).toFixed(1))}%`;
      phaseInput.value = timeline ? (phase * 100).toFixed(1) : String(Math.round(phase * 100));
    }
    playBtn.textContent = playing ? '⏸ Pause' : timeline ? (phase >= 1 ? '↻ Replay' : '▶ Play') : '▶ Play motion';
    playBtn.setAttribute('aria-pressed', String(playing));
    explodeBtn.setAttribute('aria-pressed', String(explodeTarget > 0.5));
    explodeBtn.textContent = explodeTarget > 0.5 ? 'Assemble' : 'Explode';
  }

  function renderPartsBar() {
    if (!scene) return;
    partsBar.replaceChildren();
    for (const part of displayed().parts) {
      const chip = document.createElement('div');
      chip.className = 'es-3d-chip' + (part.id === selectedPart ? ' is-selected' : '') + (hiddenParts.has(part.id) ? ' is-hidden' : '');
      const selBtn = document.createElement('button');
      selBtn.type = 'button';
      selBtn.className = 'es-3d-chip-sel';
      selBtn.disabled = comparison === 'previous';
      selBtn.title = part.role || part.label;
      const dot = document.createElement('i');
      dot.style.background = part.color;
      selBtn.append(dot, document.createTextNode(part.label));
      if (part.motion) {
        const tag = document.createElement('small');
        tag.textContent = part.motion.kind === 'rotate' ? '↻' : '↔';
        selBtn.append(tag);
      }
      selBtn.addEventListener('click', () => {
        selectedPart = part.id;
        renderPartsBar();
        render();
        callbacks.onSelectPart?.(part.id, part);
      });
      const eyeBtn = document.createElement('button');
      eyeBtn.type = 'button';
      eyeBtn.className = 'es-3d-chip-eye';
      eyeBtn.title = hiddenParts.has(part.id) ? `Show ${part.label}` : `Hide ${part.label}`;
      eyeBtn.setAttribute('aria-label', eyeBtn.title);
      eyeBtn.textContent = hiddenParts.has(part.id) ? '○' : '●';
      eyeBtn.addEventListener('click', () => {
        if (hiddenParts.has(part.id)) hiddenParts.delete(part.id);
        else hiddenParts.add(part.id);
        renderPartsBar();
        render();
      });
      chip.append(selBtn, eyeBtn);
      partsBar.append(chip);
    }
  }

  function project(pt, w, h) {
    const dx = pt[0] - bounds.center[0];
    const dy = pt[1] - bounds.center[1];
    const dz = pt[2] - bounds.center[2];
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const rx = dx * cy - dy * sy;
    const ry = dx * sy + dy * cy;
    const rz = dz;
    const py = ry * cp - rz * sp;
    const pz = ry * sp + rz * cp;
    const fov = Math.max(460, bounds.radius * 5.2);
    const depth = fov + py;
    const base = Math.min(w, h);
    const scale = (base / (bounds.radius * 2.18)) * cam.zoom * (fov / Math.max(120, depth));
    const ox = w * 0.50 + (cam.panX || 0) * base;
    const oy = h * 0.49 + (cam.panY || 0) * base;
    return { x: ox + rx * scale, y: oy - pz * scale, depth: py, scale };
  }

  function unprojectAtDepth(sx, sy, depthPy, w, h) {
    const fov = Math.max(460, bounds.radius * 5.2);
    const depth = fov + depthPy;
    const base = Math.min(w, h);
    const scale = (base / (bounds.radius * 2.18)) * cam.zoom * (fov / Math.max(120, depth));
    const ox = w * 0.50 + (cam.panX || 0) * base;
    const oy = h * 0.49 + (cam.panY || 0) * base;
    const rx = (sx - ox) / scale;
    const pz = (oy - sy) / scale;
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const ry = depthPy * cp + pz * sp;
    const rz = -depthPy * sp + pz * cp;
    const cy = Math.cos(cam.yaw), sy_ = Math.sin(cam.yaw);
    const dx = rx * cy + ry * sy_;
    const dy = -rx * sy_ + ry * cy;
    return [bounds.center[0] + dx, bounds.center[1] + dy, bounds.center[2] + rz];
  }

  function pickAt(sx, sy) {
    // Check front-most badge first (unless dragging a new box)
    for (let i = lastProjectedBadges.length - 1; i >= 0; i--) {
      const b = lastProjectedBadges[i];
      if (Math.hypot(sx - b.x, sy - b.y) <= 13) return { kind: 'badge', item: b.item };
    }
    // Ray-pick front-to-back across visible faces
    for (let i = lastProjectedFaces.length - 1; i >= 0; i--) {
      const f = lastProjectedFaces[i];
      if (v3dPointInPoly2D(sx, sy, f.p)) {
        const world = v3dInterpolateWorld(sx, sy, f.p, f.worldPts);
        const local = sceneWorldToLocal(scene, f.partId, world, phase, explode);
        return { kind: 'face', partId: f.partId, partLabel: f.partLabel, world, local, depth: f.depth };
      }
    }
    return null;
  }

  function drawWireBox(centerLocal, dims, partId, w, h, selected) {
    const hx = Math.max(1.5, dims[0] * 0.5), hy = Math.max(1.5, dims[1] * 0.5), hz = Math.max(1.5, dims[2] * 0.5);
    const [cx, cy, cz] = centerLocal;
    const corners = [
      [cx - hx, cy - hy, cz - hz], [cx + hx, cy - hy, cz - hz], [cx + hx, cy + hy, cz - hz], [cx - hx, cy + hy, cz - hz],
      [cx - hx, cy - hy, cz + hz], [cx + hx, cy - hy, cz + hz], [cx + hx, cy + hy, cz + hz], [cx - hx, cy + hy, cz + hz],
    ].map(pt => project(partId ? sceneLocalToWorld(scene, partId, pt, phase, explode) : pt, w, h));
    const edges = [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
    ctx.save();
    ctx.strokeStyle = selected ? '#006e66' : '#d9480f';
    ctx.fillStyle = selected ? 'rgba(0,110,102,0.14)' : 'rgba(217,72,15,0.13)';
    ctx.lineWidth = selected ? 2.2 : 1.7;
    ctx.setLineDash([5, 3]);
    // Fill front-facing hull approximation via screen bbox of corners
    const xs = corners.map(c => c.x), ys = corners.map(c => c.y);
    ctx.fillRect(Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    ctx.beginPath();
    for (const [a, b] of edges) {
      ctx.moveTo(corners[a].x, corners[a].y);
      ctx.lineTo(corners[b].x, corners[b].y);
    }
    ctx.stroke();
    ctx.restore();
    return { x: Math.min(...xs) + 12, y: Math.min(...ys) - 10 };
  }

  function render() {
    if (!scene || !canvas.clientWidth || !canvas.clientHeight) return;
    if (dynamicBuilder) scene = dynamicBuilder(phase);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Subtle workbench floor grid
    ctx.save();
    const gridZ = bounds.center[2] - bounds.radius * 0.42;
    ctx.strokeStyle = 'rgba(22,44,59,0.06)';
    ctx.lineWidth = 1;
    const step = Math.max(20, Math.round(bounds.radius / 3 / 10) * 10);
    for (let g = -3; g <= 3; g++) {
      const a = project([bounds.center[0] + g * step, bounds.center[1] - 3 * step, gridZ], w, h);
      const b = project([bounds.center[0] + g * step, bounds.center[1] + 3 * step, gridZ], w, h);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      const c = project([bounds.center[0] - 3 * step, bounds.center[1] + g * step, gridZ], w, h);
      const d = project([bounds.center[0] + 3 * step, bounds.center[1] + g * step, gridZ], w, h);
      ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.stroke();
    }
    ctx.restore();

    const projected = [];
    const isInteracting = Boolean(orbitDrag);
    function collect(model, ghost) {
      for (const part of model.parts) {
        if (ghost && !earlier.has(part.id)) continue;
        if (hiddenParts.has(part.id)) continue;
        const isSelected = comparison === 'current' && part.id === selectedPart;
        const isHovered = markupMode && hoveredHit?.partId === part.id;
        const overlay = comparison === 'overlay';
        const baseColor = ghost ? '#e85337' : overlay ? (revised.has(part.id) ? '#009e68' : '#8797a6') : isSelected ? '#0f8a7e' : part.color;
        const opacity = ghost ? 0.115 : overlay ? 0.76 : part.opacity ?? 1;
        for (const sh of part.shapes) {
          if (sh.kind === 'mesh' && Array.isArray(sh.tris)) {
            const tris = sh.tris;
            const stride = isInteracting && tris.length > 1800 ? 2 : 1;
            for (let ti = 0; ti < tris.length; ti += stride) {
              const tri = tris[ti];
              const worldPts = tri.pts.map(pt => sceneLocalToWorld(model, part.id, pt, phase, explode));
              const p = worldPts.map(pt => project(pt, w, h));
              const n = tri.n || v3dNormal(worldPts);
              const dot = Math.abs(n[0] * V3D_LIGHT[0] + n[1] * V3D_LIGHT[1] + n[2] * V3D_LIGHT[2]);
              const shade = (0.64 + 0.48 * dot) * (isHovered ? 1.12 : 1.0);
              const avgDepth = (p[0].depth + p[1].depth + p[2].depth) / 3;
              projected.push({
                p, worldPts, partId: part.id, partLabel: part.label,
                ghost, fill: v3dShade(baseColor, shade, opacity),
                stroke: ghost ? 'rgba(210,63,32,0.68)' : isHovered ? 'rgba(217,72,15,0.45)' : 'rgba(22,44,59,0.08)',
                lineWidth: 0.45,
                depth: avgDepth,
              });
            }
            continue;
          }
          for (const poly of v3dShapePolygons(sh)) {
            const worldPts = poly.map(pt => sceneLocalToWorld(model, part.id, pt, phase, explode));
            const p = worldPts.map(pt => project(pt, w, h));
            const n = v3dNormal(worldPts);
            const dot = Math.abs(n[0] * V3D_LIGHT[0] + n[1] * V3D_LIGHT[1] + n[2] * V3D_LIGHT[2]);
            const shade = (0.72 + 0.40 * dot) * (isHovered ? 1.12 : 1.0);
            const avgDepth = p.reduce((acc, q) => acc + q.depth, 0) / p.length;
            projected.push({
              p, worldPts, partId: part.id, partLabel: part.label,
              ghost, fill: v3dShade(baseColor, shade, opacity),
              stroke: ghost ? 'rgba(210,63,32,0.68)' : isHovered ? 'rgba(217,72,15,0.85)' : isSelected ? 'rgba(0,110,102,0.75)' : 'rgba(22,44,59,0.22)',
              lineWidth: isHovered || isSelected ? 1.35 : 0.85,
              depth: avgDepth,
            });
          }
        }
      }
    }
    const shown = displayed();
    collect(shown,false);
    if (comparison === 'overlay') collect(reference,true);
    // Draw the translucent old silhouette last, including removed surfaces behind the new part.
    projected.sort((a, b) => Number(a.ghost)-Number(b.ghost) || b.depth-a.depth);
    lastProjectedFaces = comparison === 'current' ? projected : [];

    for (const f of projected) {
      ctx.beginPath();
      ctx.moveTo(f.p[0].x, f.p[0].y);
      for (let i = 1; i < f.p.length; i++) ctx.lineTo(f.p[i].x, f.p[i].y);
      ctx.closePath();
      ctx.fillStyle = f.fill;
      ctx.fill();
      ctx.strokeStyle = f.stroke;
      ctx.lineWidth = f.lineWidth;
      ctx.stroke();
    }

    if (!details.hidden) {
      for (const {panel,d} of detailPanels) v3dDetail(panel,d,projected,dpr);
    }

    // Markers (e.g., COM plumb line, pivot points)
    ctx.save();
    for (const mk of shown.markers || []) {
      const worldPos = mk.attachTo ? sceneLocalToWorld(shown, mk.attachTo, mk.pos, phase, explode) : mk.pos;
      const top = project(worldPos, w, h);
      if (mk.plumbToZ !== null && mk.plumbToZ !== undefined) {
        const foot = project([worldPos[0], worldPos[1], mk.plumbToZ], w, h);
        ctx.strokeStyle = mk.color || '#006e66';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(foot.x, foot.y); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = mk.color || '#006e66';
        ctx.beginPath(); ctx.arc(foot.x, foot.y, 3.8, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = mk.color || '#006e66';
      ctx.beginPath(); ctx.arc(top.x, top.y, 4.5, 0, Math.PI * 2); ctx.fill();
      if (showLabels && mk.label) {
        ctx.font = '600 11px Inter, Arial, sans-serif';
        ctx.fillStyle = mk.color || '#162c3b';
        ctx.fillText(mk.label, top.x + 8, top.y - 2);
      }
    }

    // Force vectors
    for (const fc of shown.forces || []) {
      const startW = fc.attachTo ? sceneLocalToWorld(shown, fc.attachTo, fc.origin, phase, explode) : fc.origin;
      const endLocal = [fc.origin[0] + fc.vector[0], fc.origin[1] + fc.vector[1], fc.origin[2] + fc.vector[2]];
      const endW = fc.attachTo ? sceneLocalToWorld(shown, fc.attachTo, endLocal, phase, explode) : endLocal;
      const pStart = project(startW, w, h);
      const pEnd = project(endW, w, h);
      ctx.strokeStyle = fc.color || '#d95d16';
      ctx.fillStyle = fc.color || '#d95d16';
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(pStart.x, pStart.y); ctx.lineTo(pEnd.x, pEnd.y); ctx.stroke();
      const ang = Math.atan2(pEnd.y - pStart.y, pEnd.x - pStart.x);
      ctx.beginPath();
      ctx.moveTo(pEnd.x, pEnd.y);
      ctx.lineTo(pEnd.x - 9 * Math.cos(ang - 0.42), pEnd.y - 9 * Math.sin(ang - 0.42));
      ctx.lineTo(pEnd.x - 9 * Math.cos(ang + 0.42), pEnd.y - 9 * Math.sin(ang + 0.42));
      ctx.closePath();
      ctx.fill();
      if (showLabels && fc.label) {
        ctx.font = '600 11px Inter, Arial, sans-serif';
        ctx.fillText(fc.label, pEnd.x + 7, pEnd.y + 4);
      }
    }

    // Saved 3D & 2D markups projected onto this scene (moving WITH their attached parts!)
    lastProjectedBadges = [];
    for (const item of comparison === 'current' ? markups : []) {
      const m = item.markup;
      let badgePt = null;
      const isSel = m.id === selectedMarkupId;
      if (m.space === '3d') {
        if (m.scene !== scene.id) continue;
        const hasPart = scene.parts.some(p => p.id === m.part);
        const worldPt = hasPart ? sceneLocalToWorld(scene, m.part, m.local3d, phase, explode) : m.p3d;
        const proj = project(worldPt, w, h);
        if (m.kind === 'box') {
          badgePt = drawWireBox(hasPart ? m.local3d : m.p3d, m.b3d, hasPart ? m.part : null, w, h, isSel);
        } else {
          // Draw pinpoint anchor + short stem
          ctx.fillStyle = isSel ? '#006e66' : '#d9480f';
          ctx.beginPath(); ctx.arc(proj.x, proj.y, 4, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = isSel ? '#006e66' : '#d9480f';
          ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.moveTo(proj.x, proj.y); ctx.lineTo(proj.x + 12, proj.y - 16); ctx.stroke();
          badgePt = { x: proj.x + 14, y: proj.y - 18 };
        }
      } else if (scene.id === `caddy:${m.option}`) {
        // Legacy 2D markup approximated onto side face of caddy
        const mx = ((m.x + m.w * 0.5) - 220) * 0.85;
        const mz = Math.max(4, Math.min(125, (310 - (m.y + m.h * 0.5)) * 0.58));
        badgePt = project([mx, -52, mz], w, h);
      } else {
        continue;
      }
      if (!badgePt) continue;
      ctx.fillStyle = isSel ? '#006e66' : '#d9480f';
      ctx.beginPath(); ctx.arc(badgePt.x, badgePt.y, 10, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 10px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(item.number), badgePt.x, badgePt.y + 0.5);
      ctx.textAlign = 'start';
      ctx.textBaseline = 'alphabetic';
      lastProjectedBadges.push({ x: badgePt.x, y: badgePt.y, item });
    }

    // Live drag-to-box 3D markup rubberband marquee
    if (boxDrag && boxDrag.moved) {
      const rx = Math.min(boxDrag.x0, boxDrag.x1), ry = Math.min(boxDrag.y0, boxDrag.y1);
      const rw = Math.abs(boxDrag.x1 - boxDrag.x0), rh = Math.abs(boxDrag.y1 - boxDrag.y0);
      ctx.fillStyle = 'rgba(217,72,15,0.14)';
      ctx.strokeStyle = '#d9480f';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  function stepAnimation(ts) {
    if (!playing && Math.abs(explode - explodeTarget) < 0.005) {
      rafId = null;
      return;
    }
    const dt = lastTick ? Math.min(0.08, (ts - lastTick) / 1000) : 0.016;
    lastTick = ts;
    if (playing && displayed()?.motion) {
      if (timeline) {
        phase += dt * Number(speed.value) / timeline.cycle_s;
        if (phase >= 1) {
          if (loop.checked && !loop.disabled) phase %= 1;
          else { phase = 1; playing = false; }
        }
      } else {
        const period = Math.max(1.2, displayed().motion.cycle_s || 3.2);
        animClock = (animClock + dt) % (period * 2);
        // Smooth ping-pong with short dwell at endpoints
        const half = animClock <= period ? animClock / period : 2 - animClock / period;
        const clamped = Math.max(0, Math.min(1, (half - 0.12) / 0.76));
        phase = 0.5 - 0.5 * Math.cos(clamped * Math.PI);
      }
      updateMotionUI();
    }
    if (Math.abs(explode - explodeTarget) >= 0.005) {
      explode += (explodeTarget - explode) * Math.min(1, dt * 11);
      if (Math.abs(explode - explodeTarget) < 0.005) explode = explodeTarget;
    }
    render();
    rafId = requestAnimationFrame(stepAnimation);
  }

  function ensureAnim() {
    if (!rafId) {
      lastTick = 0;
      rafId = requestAnimationFrame(stepAnimation);
    }
  }

  function stopAnim() {
    playing = false;
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    updateMotionUI();
  }

  const cameraSelect = container.querySelector('.es-camera-select');
  function syncCamera() {
    if (cameraSelect) cameraSelect.value = activePreset;
    else for (const b of container.querySelectorAll('[data-cam]')) {
      if (V3D_PRESETS[b.dataset.cam]) b.setAttribute('aria-pressed', String(b.dataset.cam === activePreset));
    }
  }
  function preset(k) {
    if (!Object.hasOwn(V3D_PRESETS,k)) return;
    cam = { ...V3D_PRESETS[k], panX: 0, panY: 0 };
    activePreset = k;
    syncCamera();
  }
  cameraSelect?.addEventListener('change', () => { preset(cameraSelect.value); render(); });

  // Camera buttons
  for (const btn of container.querySelectorAll('[data-cam]')) {
    btn.addEventListener('click', () => {
      const k = btn.dataset.cam;
      if (k === 'in') cam.zoom = Math.min(6.0, cam.zoom * 1.2);
      else if (k === 'out') cam.zoom = Math.max(0.35, cam.zoom / 1.2);
      else if (k === 'center') {
        cam.panX = 0;
        cam.panY = 0;
        cam.zoom = 1.0;
        if (scene) bounds = v3dSceneBounds(scene);
      } else if (k === 'expand') {
        const next = btn.getAttribute('aria-pressed') !== 'true';
        btn.setAttribute('aria-pressed', String(next));
        btn.textContent = next ? '⤡' : '⤢';
        container.classList.toggle('is-expanded', next);
        const grid = container.closest('.es-scene-grid');
        if (grid) grid.classList.toggle('is-expanded', next);
      } else preset(k);
      render();
    });
  }

  playBtn.addEventListener('click', () => {
    playing = !playing;
    if (playing) {
      const period = Math.max(1.2, displayed()?.motion?.cycle_s || 3.2);
      if (timeline && phase >= 1) { phase = 0; render(); }
      animClock = phase * period;
      ensureAnim();
    }
    updateMotionUI();
  });

  phaseInput.addEventListener('input', () => {
    playing = false;
    phase = Number(phaseInput.value) / 100;
    updateMotionUI();
    render();
  });

  explodeBtn.addEventListener('click', () => {
    explodeTarget = explodeTarget > 0.5 ? 0 : 1;
    updateMotionUI();
    ensureAnim();
  });

  function canvasPoint(e) {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
  }

  canvas.addEventListener('contextmenu', e => { e.preventDefault(); });

  canvas.addEventListener('pointerdown', e => {
    if (!e.isPrimary) return;
    const pt = canvasPoint(e);
    // Pan center of view: Right-click, Middle-click, or Ctrl/Cmd+Left-click (works in both Orbit & Markup modes)
    const wantsPan = e.button === 2 || e.button === 1 || (e.button === 0 && (e.ctrlKey || e.metaKey));
    if (wantsPan) {
      panDrag = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, panX: cam.panX || 0, panY: cam.panY || 0, base: Math.max(120, Math.min(pt.w, pt.h)) };
      canvas.dataset.panning = 'true';
      try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic or unsupported pointer */ }
      e.preventDefault();
      return;
    }
    // Markup mode: Left-click / drag marks up; Shift+Left-drag orbits
    const wantsOrbit = !markupMode || e.shiftKey;
    if (!wantsOrbit && e.button === 0) {
      const hit = pickAt(pt.x, pt.y);
      if (hit?.kind === 'badge') {
        callbacks.onSelectMarkup?.(hit.item.markup.id);
        return;
      }
      boxDrag = { pointerId: e.pointerId, x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y, moved: false, startHit: hit };
      try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic or unsupported pointer */ }
      e.preventDefault();
      return;
    }
    if (e.button === 0) {
      const hit = !markupMode ? pickAt(pt.x, pt.y) : null;
      orbitDrag = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, yaw: cam.yaw, pitch: cam.pitch, moved: false, hit };
      try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic or unsupported pointer */ }
      e.preventDefault();
    }
  });

  canvas.addEventListener('pointermove', e => {
    const pt = canvasPoint(e);
    if (panDrag && panDrag.pointerId === e.pointerId) {
      const dx = (e.clientX - panDrag.x) / panDrag.base;
      const dy = (e.clientY - panDrag.y) / panDrag.base;
      cam.panX = Math.max(-2.5, Math.min(2.5, panDrag.panX + dx));
      cam.panY = Math.max(-2.5, Math.min(2.5, panDrag.panY + dy));
      render();
      return;
    }
    if (boxDrag && boxDrag.pointerId === e.pointerId) {
      boxDrag.x1 = pt.x;
      boxDrag.y1 = pt.y;
      if (Math.hypot(pt.x - boxDrag.x0, pt.y - boxDrag.y0) >= 7) boxDrag.moved = true;
      render();
      return;
    }
    if (orbitDrag && orbitDrag.pointerId === e.pointerId) {
      if (Math.hypot(e.clientX - orbitDrag.x, e.clientY - orbitDrag.y) >= 4) orbitDrag.moved = true;
      cam.yaw = orbitDrag.yaw + (e.clientX - orbitDrag.x) * 0.01;
      cam.pitch = Math.max(-0.35, Math.min(1.52, orbitDrag.pitch + (e.clientY - orbitDrag.y) * 0.01));
      activePreset = '';
      syncCamera();
      render();
      return;
    }
    if (markupMode && scene) {
      const hit = pickAt(pt.x, pt.y);
      hoveredHit = hit?.kind === 'face' ? hit : null;
      if (hoveredHit) {
        const p = hoveredHit.world.map(n => n.toFixed(1));
        hud.textContent = `${hoveredHit.partLabel} · (${p[0]}, ${p[1]}, ${p[2]}) mm`;
        hud.hidden = false;
      } else {
        hud.hidden = true;
      }
      render();
    }
  });

  canvas.addEventListener('pointerup', e => {
    if (panDrag && panDrag.pointerId === e.pointerId) {
      panDrag = null;
      delete canvas.dataset.panning;
      try { if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
      return;
    }
    if (boxDrag && boxDrag.pointerId === e.pointerId) {
      const drag = boxDrag;
      boxDrag = null;
      try { if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
      const pt = canvasPoint(e);
      if (!scene) return;
      const defaultPart = selectedPart && scene.parts.some(p => p.id === selectedPart)
        ? selectedPart : scene.parts[0].id;
      if (!drag.moved) {
        // Point 3D pin
        const hit = drag.startHit?.kind === 'face' ? drag.startHit : pickAt(pt.x, pt.y);
        const world = hit?.kind === 'face' ? hit.world : unprojectAtDepth(pt.x, pt.y, 0, pt.w, pt.h);
        const partId = hit?.kind === 'face' ? hit.partId : defaultPart;
        const local = sceneWorldToLocal(scene, partId, world, phase, explode);
        callbacks.onCreateMarkup?.({
          kind: 'pin', space: '3d', scene: scene.id, part: partId,
          p3d: world.map(n => Math.round(n * 10) / 10),
          local3d: local.map(n => Math.round(n * 10) / 10),
          b3d: [0, 0, 0],
          phase: Math.round(phase * 1000) / 1000,
          cam: [Math.round(cam.yaw * 1000) / 1000, Math.round(cam.pitch * 1000) / 1000, Math.round(cam.zoom * 1000) / 1000],
        });
      } else {
        // Area 3D box markup: sample inside dragged rectangle to find dominant part + 3D extent
        const rx0 = Math.min(drag.x0, drag.x1), rx1 = Math.max(drag.x0, drag.x1);
        const ry0 = Math.min(drag.y0, drag.y1), ry1 = Math.max(drag.y0, drag.y1);
        const cx = (rx0 + rx1) * 0.5, cy = (ry0 + ry1) * 0.5;
        const hits = [];
        for (const fx of [0.25, 0.5, 0.75]) {
          for (const fy of [0.25, 0.5, 0.75]) {
            const h = pickAt(rx0 + (rx1 - rx0) * fx, ry0 + (ry1 - ry0) * fy);
            if (h?.kind === 'face') hits.push(h);
          }
        }
        const centerHit = pickAt(cx, cy);
        const primary = centerHit?.kind === 'face' ? centerHit : hits[0] || null;
        const partId = primary ? primary.partId : defaultPart;
        const depthRef = primary ? primary.depth : 0;
        const worldCenter = primary ? primary.world : unprojectAtDepth(cx, cy, depthRef, pt.w, pt.h);
        const c0 = unprojectAtDepth(rx0, ry0, depthRef, pt.w, pt.h);
        const c1 = unprojectAtDepth(rx1, ry1, depthRef, pt.w, pt.h);
        const c2 = unprojectAtDepth(rx0, ry1, depthRef, pt.w, pt.h);
        const c3 = unprojectAtDepth(rx1, ry0, depthRef, pt.w, pt.h);
        const pts = [c0, c1, c2, c3, ...hits.filter(h => h.partId === partId).map(h => h.world)];
        const span = axis => Math.max(4, Math.min(240, Math.max(...pts.map(p => p[axis])) - Math.min(...pts.map(p => p[axis]))));
        const local = sceneWorldToLocal(scene, partId, worldCenter, phase, explode);
        callbacks.onCreateMarkup?.({
          kind: 'box', space: '3d', scene: scene.id, part: partId,
          p3d: worldCenter.map(n => Math.round(n * 10) / 10),
          local3d: local.map(n => Math.round(n * 10) / 10),
          b3d: [Math.round(span(0) * 10) / 10, Math.round(span(1) * 10) / 10, Math.round(span(2) * 10) / 10],
          phase: Math.round(phase * 1000) / 1000,
          cam: [Math.round(cam.yaw * 1000) / 1000, Math.round(cam.pitch * 1000) / 1000, Math.round(cam.zoom * 1000) / 1000],
        });
      }
      render();
      return;
    }
    if (orbitDrag && orbitDrag.pointerId === e.pointerId) {
      const drag = orbitDrag;
      orbitDrag = null;
      try { if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
      if (!drag.moved && drag.hit) {
        if (drag.hit.kind === 'badge') callbacks.onSelectMarkup?.(drag.hit.item.markup.id);
        else if (drag.hit.kind === 'face') {
          selectedPart = drag.hit.partId;
          renderPartsBar();
          render();
          const pObj = scene?.parts.find(p => p.id === selectedPart);
          callbacks.onSelectPart?.(selectedPart, pObj);
        }
      }
    }
  });

  canvas.addEventListener('lostpointercapture', () => { orbitDrag = null; panDrag = null; boxDrag = null; delete canvas.dataset.panning; });
  canvas.addEventListener('pointerleave', () => { hoveredHit = null; hud.hidden = true; if (markupMode) render(); });
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    cam.zoom = Math.max(0.35, Math.min(6.0, cam.zoom * (e.deltaY > 0 ? 0.90 : 1.11)));
    render();
  }, { passive: false });

  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => render()) : null;
  ro?.observe(canvas);

  function setScene(nextScene, opts = {}) {
    dynamicBuilder = opts.dynamicBuilder || null;
    scene = nextScene;
    if (lastSceneId !== scene?.id) { comparison = 'current'; reference = null; }
    if (opts.selectedPart !== undefined) selectedPart = opts.selectedPart;
    if (opts.selectedMarkupId !== undefined) selectedMarkupId = opts.selectedMarkupId;
    if (opts.labels !== undefined) showLabels = opts.labels;
    if (opts.markups !== undefined) markups = opts.markups;
    if (opts.markupMode !== undefined) {
      markupMode = Boolean(opts.markupMode);
      canvas.dataset.markup = String(markupMode);
      if (!markupMode) { hoveredHit = null; hud.hidden = true; }
    }
    if (scene && scene.id !== lastSceneId) {
      lastSceneId = scene.id;
      hiddenParts.clear();
      bounds = v3dSceneBounds(scene);
      cam.panX = 0;
      cam.panY = 0;
      if (scene.motion && scene.motion.max !== scene.motion.min) {
        phase = (scene.motion.default - scene.motion.min) / (scene.motion.max - scene.motion.min);
      } else {
        phase = 1;
      }
      explode = 0;
      explodeTarget = 0;
      stopAnim();
    }
    updateMotionUI();
    renderPartsBar();
    render();
  }

  return {
    setScene,
    freeze() {
      if (comparison !== 'current') throw Error('Choose Current or open the earlier snapshot before drawing.');
      if (!scene || !canvas.clientWidth || !canvas.clientHeight) throw Error('Open a visible 3D model first.');
      stopAnim(); render();
      const copy = document.createElement('canvas');
      const scale = Math.min(1440 / Math.max(canvas.width,canvas.height), Math.sqrt(1200000 / (canvas.width*canvas.height)));
      copy.width = Math.round(canvas.width * scale); copy.height = Math.round(canvas.height * scale);
      copy.getContext('2d').drawImage(canvas,0,0,copy.width,copy.height);
      return { canvas:copy, id:scene.id, pose:[phase,explode,cam.yaw,cam.pitch,cam.zoom,cam.panX,cam.panY],
        camera:activePreset || 'Orbit', part:selectedPart || '' };
    },
    pose: () => ({cam:{...cam}, bounds, phase, explode, explodeTarget, activePreset}),
    restorePose(pose) {
      if (!pose) return;
      stopAnim();
      ({bounds, phase, explode, explodeTarget, activePreset} = pose);
      cam = {...pose.cam};
      syncCamera();
      updateMotionUI(); render();
      if (explode !== explodeTarget) ensureAnim();
    },
    compare(mode, prior, delta) {
      const previousMotion = displayed()?.motion;
      comparison = prior ? mode : 'current';
      reference = prior;
      canvas.dataset.comparison = comparison;
      revised = new Set(delta ? [...delta.changed,...delta.added] : []);
      earlier = new Set(delta ? [...delta.changed,...delta.removed] : []);
      // A gesture that began on one snapshot cannot finish on another.
      boxDrag = orbitDrag = panDrag = hoveredHit = null;
      hud.hidden = true;
      if (comparison !== 'current') { markupMode = false; canvas.dataset.markup = 'false'; }
      if (!displayed()?.motion || previousMotion !== displayed().motion) stopAnim();
      updateMotionUI(); renderPartsBar(); render();
    },
    /** Backward-compatible adapter for sliding caddy packet updates */
    update(data) {
      const builder = t => caddyToScene(data.packet, data.selection, data.facts, t);
      setScene(builder(phase), {
        dynamicBuilder: builder,
        selectedPart: data.selection.part,
        selectedMarkupId: data.selectedMarkupId,
        labels: data.selection.labels,
        markups: data.markups || [],
        markupMode: data.markupMode,
      });
    },
    focusMarkup(m) {
      if (!m || m.space !== '3d') return;
      stopAnim();
      selectedMarkupId = m.id;
      if (typeof m.phase === 'number') phase = Math.max(0, Math.min(1, m.phase));
      if (Array.isArray(m.cam) && m.cam.length === 3) {
        cam = { yaw: m.cam[0], pitch: m.cam[1], zoom: m.cam[2], panX: 0, panY: 0 };
        activePreset = '';
        syncCamera();
      }
      if (m.part) selectedPart = m.part;
      updateMotionUI();
      renderPartsBar();
      render();
    },
    setMarkupMode(on) {
      markupMode = Boolean(on);
      canvas.dataset.markup = String(markupMode);
      if (!markupMode) { hoveredHit = null; hud.hidden = true; }
      render();
    },
    getPhase: () => phase,
    pause: () => stopAnim(),
    resize: () => render(),
    destroy() {
      stopAnim();
      ro?.disconnect();
      container.replaceChildren();
    },
  };
}

export const createCaddy3D = createScene3D;

// Worker drawings use the same polygon decomposition and base colors, never local files.
export { v3dShapePolygons, v3dParseHex, v3dNormal };
