// A pad belongs to one mounted Review. Nothing is persisted until Save or Send.
// Both display and export use one fixed pixel coordinate system, even across resizes.
const inkTools = {
  Pen: 'M4 20l4-1L21 6l-3-3L5 16z M15 6l3 3',
  Line: 'M4 20L20 4',
  Arrow: 'M4 20L20 4M8 4h12v12',
  Box: 'M3 5h18v14H3z',
  Oval: 'M22 12a10 8 0 1 1-20 0 10 8 0 1 1 20 0',
  Text: 'M4 8V4h16v4M12 4v16m-5 0h10',
  Eraser: 'M3 14L14 3l7 7-10 10H9zM7 10l7 7m-4 3h11',
};
const inkPalette = {
  Red: '#dc352b',
  Navy: '#102c44',
  Blue: '#1562d2',
  Green: '#00855a',
  Gold: '#f2ab13',
  White: '#ffffff',
};

function inkCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}
function inkPaint(ctx, stroke) {
  const { tool, colour, size, points, text } = stroke;
  const [x, y] = points[0],
    [u, v] = points.at(-1);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = size;
  ctx.strokeStyle = ctx.fillStyle = inkPalette[colour];
  ctx.beginPath();
  if (tool === 'Text') {
    const font = 17 + size * 2;
    ctx.font = `600 ${font}px system-ui, sans-serif`;
    ctx.textBaseline = 'middle';
    const width = ctx.canvas.width,
      height = ctx.canvas.height;
    const left = Math.max(4, Math.min(x, width - ctx.measureText(text).width - 5));
    const mid = Math.max(font * 0.6, Math.min(y, height - font * 0.6));
    ctx.strokeStyle = colour === 'White' ? '#163042' : '#ffffff';
    ctx.lineWidth = 4;
    ctx.strokeText(text, left, mid, width - 10);
    ctx.fillText(text, left, mid, width - 10);
  } else if (tool === 'Box') ctx.rect(x, y, u - x, v - y);
  else if (tool === 'Oval')
    ctx.ellipse((x + u) / 2, (y + v) / 2, Math.abs(u - x) / 2, Math.abs(v - y) / 2, 0, 0, Math.PI * 2);
  else if (tool === 'Line' || tool === 'Arrow') {
    ctx.moveTo(x, y);
    ctx.lineTo(u, v);
    if (tool === 'Arrow') {
      const angle = Math.atan2(v - y, u - x),
        length = Math.min(11 + size * 2, Math.hypot(u - x, v - y) * 0.55);
      for (const d of [-0.48, 0.48]) {
        ctx.moveTo(u, v);
        ctx.lineTo(u - length * Math.cos(angle + d), v - length * Math.sin(angle + d));
      }
    }
  } else {
    // Erase only this draft's ink, never the model or the original saved sheet.
    if (tool === 'Eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineWidth = 14 + size * 3;
    }
    ctx.moveTo(x, y);
    ctx.lineTo(x + 0.01, y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i]);
  }
  ctx.stroke();
  ctx.restore();
}
async function inkPixels(sheet) {
  const { width: w, height: h } = sheet;
  const rgba = sheet.getContext('2d').getImageData(0, 0, w, h).data;
  const rgb = new Uint8Array(w * h * 3);
  for (let i = 0, j = 0; i < rgba.length; i += 4) {
    rgb[j++] = rgba[i];
    rgb[j++] = rgba[i + 1];
    rgb[j++] = rgba[i + 2];
  }
  const stream = new Blob([rgb]).stream().pipeThrough(new CompressionStream('deflate'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  if (bytes.length > 590000) throw Error('Drawing too detailed to save. Download the PNG to keep your work.');
  let data = '';
  for (let i = 0; i < bytes.length; i += 8192) data += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(data);
}
function inkCaption(source) {
  if (source.kind === 'idea') return 'Idea sketch';
  const name =
    source.kind === 'stl' ? 'STL · ' + source.files.map((f) => f.slice(0, 8)).join(' + ') : source.label;
  return [
    name,
    source.revision,
    source.snapshot,
    source.part,
    source.camera || 'Orbit',
    `${Math.round(source.pose[0] * 100)}%`,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function drawingPad({ root, shell, menu, history, native, freeze, pause, restore, openModel, fail }) {
  const pad = document.createElement('section');
  pad.className = 'es-ink';
  pad.hidden = true;
  pad.setAttribute('aria-label', 'Drawing pad');
  root.append(pad);
  let entries = [],
    read = null,
    save = null,
    send = null,
    damaged = false,
    generation = 0,
    scroll = 0;
  let refresh = () => {};
  const open = () => !pad.hidden;
  function enter() {
    if (!open()) {
      scroll = root.scrollTop;
      pause();
    }
    shell.hidden = true;
    pad.hidden = false;
    root.scrollTop = 0;
    pad.replaceChildren();
    pad.onkeydown = null;
    refresh = () => {};
    return ++generation;
  }
  function leave() {
    generation++;
    refresh = () => {};
    pad.onkeydown = null;
    pad.replaceChildren();
    pad.hidden = true;
    shell.hidden = false;
    restore();
    root.scrollTop = scroll;
    menu.querySelector('summary').focus({ preventScroll: true });
  }
  function library() {
    const token = enter();
    pad.innerHTML = `<div class="ink-row"><button type="button" data-back>← Back</button><h2>Saved drawings</h2></div>
      <input type="search" aria-label="Find drawing" placeholder="Find by drawing, part or note">
      <div role="status"></div><div class="ink-list"></div>`;
    const status = pad.querySelector('[role=status]'),
      list = pad.querySelector('.ink-list'),
      filter = pad.querySelector('input');
    pad.querySelector('[data-back]').onclick = leave;
    pad.onkeydown = (e) => {
      if (e.key === 'Escape') leave();
    };
    let loading = false;
    refresh = () => {
      if (loading) return;
      list.replaceChildren();
      status.textContent = damaged
        ? 'Drawing history cannot be read.'
        : entries.length
          ? ''
          : 'No drawings saved yet.';
      for (const item of [...entries].reverse()) {
        const label = [
          item.id,
          item.title,
          inkCaption(item.source),
          item.note,
          item.parent && `Copy of ${item.parent}`,
        ].filter(Boolean);
        if (!label.join(' ').toLowerCase().includes(filter.value.trim().toLowerCase())) continue;
        const b = document.createElement('button'),
          sub = document.createElement('small');
        b.type = 'button';
        b.dataset.drawing = item.id;
        b.textContent = `${item.id} · ${item.title || (item.source.kind === 'idea' ? 'Sketch' : 'Part markup')}`;
        sub.textContent = [new Date(item.at).toLocaleString(), ...label.slice(item.title ? 2 : 1)].join(' · ');
        b.append(sub);
        list.append(b);
        b.onclick = async () => {
          if (loading || !read) return;
          loading = true;
          status.textContent = 'Opening drawing…';
          try {
            const result = await read(item.id);
            if (!read || generation !== token) return;
            if (result.meta.hash !== item.hash || result.meta.id !== item.id)
              throw Error('Drawing identity changed. Reopen this Review.');
            const image = new Image();
            image.src = 'data:image/png;base64,' + result.image;
            await image.decode();
            if (!read || generation !== token) return;
            editor(item.source, image, item);
          } catch (error) {
            status.textContent = error.message;
          } finally {
            loading = false;
          }
        };
      }
      if (entries.length && !list.children.length) status.textContent = 'No matching drawing.';
    };
    filter.oninput = refresh;
    refresh();
    filter.focus();
  }
  function editor(source, backdrop = null, saved = null, parent = null) {
    const token = enter();
    const here = () => token === generation;
    pad.innerHTML = `<div class="ink-row ink-top">
        <button type="button" data-ink="back">← Back</button><h2></h2>
        <button type="button" data-ink="download" title="Download PNG">PNG ↓</button>
      </div>
      <div class="ink-caption"></div>
      <div class="ink-row ink-tools" role="group" aria-label="Drawing tools">
        ${Object.entries(inkTools)
          .map(
            ([tool, path]) =>
              `<button type="button" aria-label="${tool}" title="${tool}" data-brush="${tool}"><svg viewBox="0 0 24 24" class="es-icon" aria-hidden="true"><path d="${path}"/></svg></button>`,
          )
          .join('')}
        <select aria-label="Line width"><option value="3">Fine</option><option value="5" selected>Medium</option><option value="9">Bold</option></select>
        <div class="ink-row ink-swatches">${Object.keys(inkPalette)
          .map(
            (c) => `<button type="button" title="${c}" aria-label="${c}" data-colour="${c}"><i></i></button>`,
          )
          .join('')}</div>
        <div class="ink-row ink-adjust"><button type="button" data-ink="undo" title="Undo (Ctrl Z)">Undo</button><button type="button" data-ink="redo">Redo</button><button type="button" data-ink="clear">Clear</button></div>
      </div>
      <input data-ink="label" hidden aria-label="Text to place" maxlength="72" placeholder="Type a label, then tap the sheet to place it">
      <div class="ink-paper"><canvas aria-label="Drawing sheet" tabindex="0"></canvas></div>
      <div class="ink-row ink-notes"><input data-ink="title" aria-label="Drawing title" placeholder="Title (optional)" maxlength="90"><textarea rows="2" maxlength="480" aria-label="Drawing note" data-ink="note" placeholder="What should we try or change?"></textarea></div>
      <div class="ink-message" role="status" aria-live="polite"></div>
      <div class="ink-row ink-actions">
        <button type="button" data-ink="discard" hidden>Discard draft</button><button type="button" data-ink="stay" hidden>Keep drawing</button>
        <button type="button" data-ink="model">Open model</button><button type="button" data-ink="copy">Draw on a copy</button>
        <button type="button" data-ink="save">Save drawing</button><button type="button" data-ink="send">Send to chat</button>
      </div>`;
    const get = (k) => pad.querySelector(`[data-ink="${k}"]`),
      status = pad.querySelector('[role=status]');
    const sheet = pad.querySelector('canvas'),
      title = get('title'),
      note = get('note'),
      label = get('label');
    // Prefer portrait paper on narrow/tall panes. Once started it never stretches on resize.
    const portrait = root.clientWidth > 0 && root.clientHeight - 250 > root.clientWidth * 1.12;
    const w = (sheet.width = backdrop?.width || (portrait ? 920 : 1280)),
      h = (sheet.height = backdrop?.height || (portrait ? 1240 : 860));
    const base = inkCanvas(w, h),
      layer = inkCanvas(w, h),
      baseCtx = base.getContext('2d');
    baseCtx.fillStyle = '#fff';
    baseCtx.fillRect(0, 0, w, h);
    if (backdrop) baseCtx.drawImage(backdrop, 0, 0, w, h);
    const ctx = sheet.getContext('2d'),
      ink = layer.getContext('2d');
    const preview = inkCanvas(w, h),
      transient = preview.getContext('2d');
    let tool = 'Pen',
      colour = source.kind === 'idea' ? 'Navy' : 'Red',
      stroke = null,
      held = null;
    let strokes = [],
      past = [],
      future = [],
      busy = false,
      sent = false,
      closing = false,
      message = '';
    title.value = (saved || parent)?.title || '';
    note.value = saved?.note || '';
    const dirty = () =>
      !saved &&
      (label.value.trim() ||
        strokes.length ||
        past.length ||
        note.value.trim() ||
        title.value.trim() !== (parent?.title || ''));
    const ready = () => !saved && !busy && !closing;
    // Replay the history only for undo/redo. Moving the pointer paints one pending stroke.
    const repaint = () => {
      ctx.drawImage(base, 0, 0);
      if (stroke?.tool === 'Eraser') {
        transient.clearRect(0, 0, w, h);
        transient.drawImage(layer, 0, 0);
        inkPaint(transient, stroke);
        ctx.drawImage(preview, 0, 0);
      } else {
        ctx.drawImage(layer, 0, 0);
        if (stroke) inkPaint(ctx, stroke);
      }
    };
    function change(next) {
      if (next.length) inkPaint(ink, next.at(-1));
      else ink.clearRect(0, 0, w, h);
      past.push(strokes);
      strokes = next;
      future = [];
      message = '';
      repaint();
      refresh();
    }
    function undo(from, to) {
      if (!ready() || stroke || !from.length) return;
      to.push(strokes);
      strokes = from.pop();
      message = '';
      ink.clearRect(0, 0, w, h);
      for (const op of strokes) inkPaint(ink, op);
      repaint();
      refresh();
    }
    function select() {
      for (const b of pad.querySelectorAll('[data-brush]'))
        b.setAttribute('aria-pressed', String(b.dataset.brush === tool));
      for (const b of pad.querySelectorAll('[data-colour]'))
        b.setAttribute('aria-pressed', String(b.dataset.colour === colour));
      label.hidden = tool !== 'Text' || Boolean(saved);
      sheet.dataset.tool = saved ? 'View' : tool;
    }
    for (const b of pad.querySelectorAll('[data-brush]'))
      b.onclick = () => {
        if (!ready()) return;
        tool = b.dataset.brush;
        select();
        if (!label.hidden) label.focus();
      };
    for (const b of pad.querySelectorAll('[data-colour]'))
      b.onclick = () => {
        colour = b.dataset.colour;
        select();
      };
    refresh = () => {
      const editing = !saved,
        canWrite = !damaged && !!save;
      pad.querySelector('h2').textContent = saved
        ? `Saved · ${saved.id}`
        : parent
          ? `Copy of ${parent.id}`
          : source.kind === 'idea'
            ? 'Sketch an idea'
            : 'Draw on part';
      pad.querySelector('.ink-caption').textContent =
        inkCaption(source) + (saved?.parent ? ` · Copy of ${saved.parent}` : '');
      pad.querySelector('.ink-tools').hidden = !editing;
      title.readOnly = note.readOnly = !editing || busy;
      title.hidden = !editing && !title.value;
      note.hidden = !editing && !note.value;
      get('back').disabled = get('download').disabled = busy;
      get('undo').disabled = !past.length || !ready();
      get('redo').disabled = !future.length || !ready();
      get('clear').disabled = !strokes.length || !ready();
      get('copy').hidden = editing || !canWrite;
      get('model').hidden = editing || source.kind !== 'scene';
      get('save').hidden = !editing || closing || !canWrite;
      get('send').hidden = closing || !send || (editing && !canWrite);
      get('send').textContent = sent ? 'Sent to chat' : 'Send to chat';
      get('discard').hidden = get('stay').hidden = !closing;
      get('copy').disabled = get('model').disabled = busy;
      get('save').disabled = busy || !strokes.length;
      get('send').disabled = busy || sent || (editing && !strokes.length);
      status.textContent = closing
        ? 'Discard this unsaved drawing?'
        : message ||
          (!editing
            ? 'Saved in this Review.'
            : !native
              ? 'Offline · download a PNG to keep your sketch.'
              : !canWrite
                ? 'Saving unavailable. Download the PNG to keep your work.'
                : `Save shares this sheet with Review readers.${send ? ' Send also saves and posts to this chat.' : ' Open Studio beside chat to send.'}`);
      select();
    };
    function point(e) {
      const r = sheet.getBoundingClientRect();
      return [
        Math.max(0, Math.min(w, ((e.clientX - r.left) * w) / r.width)),
        Math.max(0, Math.min(h, ((e.clientY - r.top) * h) / r.height)),
      ];
    }
    sheet.onpointerdown = (e) => {
      if (!ready() || held !== null || e.button !== 0 || e.isPrimary === false) return;
      e.preventDefault();
      if (tool === 'Eraser' && !strokes.length) {
        message = 'The eraser affects new ink only.';
        refresh();
        return;
      }
      if (tool === 'Text' && !label.value.trim()) {
        label.focus();
        message = 'Type a label first, then tap to place it.';
        refresh();
        return;
      }
      if (strokes.length >= 800) {
        message = 'Save, then draw on a copy to continue.';
        refresh();
        return;
      }
      sheet.setPointerCapture(e.pointerId);
      held = e.pointerId;
      stroke = {
        tool,
        colour,
        size: Number(pad.querySelector('select').value),
        points: [point(e)],
        text: label.value.trim(),
      };
      repaint();
    };
    function move(e) {
      if (held !== e.pointerId || !stroke) return;
      const p = point(e);
      if (stroke.tool === 'Text') stroke.points = [p];
      else if (['Pen', 'Eraser'].includes(stroke.tool)) {
        const prev = stroke.points.at(-1);
        if (Math.hypot(p[0] - prev[0], p[1] - prev[1]) >= 0.65 && stroke.points.length < 12000)
          stroke.points.push(p);
      } else stroke.points[1] = p;
      repaint();
    }
    sheet.onpointermove = move;
    sheet.onpointerup = (e) => {
      if (held !== e.pointerId || !stroke) return;
      move(e);
      const op = stroke;
      held = stroke = null;
      if (op.tool === 'Text') {
        label.value = '';
        tool = 'Pen';
      }
      change([...strokes, op]);
    };
    sheet.onpointercancel = sheet.onlostpointercapture = (e) => {
      if (e.pointerId === held) {
        held = stroke = null;
        repaint();
      }
    };
    get('undo').onclick = () => undo(past, future);
    get('redo').onclick = () => undo(future, past);
    get('clear').onclick = () => {
      if (ready() && !stroke) change([]);
    };
    const close = () => {
      if (!busy && !stroke) {
        if (dirty()) {
          closing = !closing;
          refresh();
        } else leave();
      }
    };
    get('back').onclick = close;
    get('discard').onclick = leave;
    get('stay').onclick = close;
    pad.onkeydown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
        return;
      }
      if (!e.target.closest('input,textarea') && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        get(e.shiftKey ? 'redo' : 'undo').click();
      }
    };
    get('download').onclick = () => {
      const a = document.createElement('a');
      a.href = sheet.toDataURL('image/png');
      a.download = `drawing-${saved?.id || 'draft'}.png`;
      a.click();
    };
    get('model').onclick = () => {
      if (openModel(source.snapshot, leave) === false) {
        message = 'The original model is unavailable.';
        refresh();
      }
    };
    get('copy').onclick = () => editor(source, sheet, null, saved);
    async function commit(share) {
      if (busy || stroke || closing || (!saved && !save)) return;
      if (!saved && !label.hidden && label.value.trim()) {
        message = 'Tap the sheet to place your label, or clear the text first.';
        refresh();
        return;
      }
      busy = true;
      message = saved ? 'Sending…' : 'Saving…';
      refresh();
      try {
        if (!saved) {
          const pixels = await inkPixels(sheet);
          if (!here()) return;
          if (!save || damaged) throw Error('Drawing access changed.');
          const meta = await save(
            JSON.stringify({
              source,
              width: w,
              height: h,
              pixels,
              title: title.value,
              note: note.value,
              parent: parent?.id,
            }),
          );
          if (!here()) return;
          saved = meta;
          source = meta.source;
          message = `${meta.id} saved to History. `;
          if (!share) message += 'Not sent to chat.';
        }
        if (share) {
          if (!send) throw Error('Open Studio beside chat to send.');
          await send(saved.id, saved.hash);
          sent = true;
          message = `${saved.id} sent to chat.`;
        }
      } catch (error) {
        message = (saved ? `${saved.id} saved. Send not confirmed. ` : 'Save not confirmed. ') + error.message;
      } finally {
        busy = false;
        if (here()) refresh();
      }
    }
    get('save').onclick = () => commit(false);
    get('send').onclick = () => commit(true);
    refresh();
    repaint();
  }
  function buttons() {
    const list = menu.querySelector('[data-pad=list]');
    list.textContent = damaged ? 'Drawing history unavailable' : `Saved drawings (${entries.length})`;
    list.disabled = !entries.length;
    list.hidden = !native;
    history.textContent = list.textContent;
    history.disabled = damaged;
    history.hidden = !entries.length && !damaged;
  }
  history.onclick = library;
  for (const b of menu.querySelectorAll('[data-pad]'))
    b.onclick = () => {
      menu.open = false;
      try {
        if (b.dataset.pad === 'list') library();
        else if (b.dataset.pad === 'idea') editor({ kind: 'idea' });
        else {
          const { source, canvas } = freeze();
          editor(source, canvas);
        }
      } catch (error) {
        fail(error);
      }
    };
  buttons();
  return {
    open,
    sync(rows, onRead, onSave, onSend) {
      try {
        entries = rows.map((raw) => JSON.parse(raw));
        if (entries.some((s) => s.v !== 1 || !s.id || !s.source)) throw Error('Drawing history unavailable.');
        damaged = false;
      } catch {
        entries = [];
        damaged = true;
      }
      read = onRead;
      save = onSave;
      send = onSend;
      buttons();
      if (open()) refresh();
    },
    destroy() {
      generation++;
      read = save = send = null;
      refresh = () => {};
      pad.remove();
    },
  };
}
