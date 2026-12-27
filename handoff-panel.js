import { mountHandoffView } from './handoff-view.js';

const pageSize = 10;
const readable = (text) =>
  text
    .replace(/[-_]+/g, ' ')
    .replace(/\b(stl|pla|petg|asa|led|usb)\b|\bv\d+[a-z]?\b/gi, (token) => token.toUpperCase())
    .replace(/^./, (c) => c.toUpperCase());
const project = (row) => row.folder.split('/').slice(0, -1).join('/');
function plateName(row) {
  const name = row.folder.split('/').at(-1);
  return name
    .split(/-(?=[vp]\d+[a-z]?(?:-|$))/i)
    .map((chunk) =>
      readable(chunk)
        .replace(/^([VP]\d+[A-Z]?) (.+)$/, (_, version, title) => `${version} · ${readable(title)}`)
        .replace(/^p(\d+)$/i, 'P$1'),
    )
    .join(' · ');
}
const date = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
function node(tag, cls, text) {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = text;
  return el;
}

// Only a content key lives in the per-reader device slot. No packet or question in Review state.
export function handoffPanel(host, access) {
  host.innerHTML = `<div class="es-plates es-r2-wrap">
    <header class="es-r2-head" data-heading>
      <div><h2>Print handoffs</h2><p class="es-help">Explore the sample plate and its paths. No local print library is connected.</p></div>
      <div class="es-r2-pills es-ev-actions"><button type="button" data-return hidden>Back to plate</button><button type="button" data-refresh><svg class="es-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7"/></svg>Refresh</button></div>
    </header>
    <p role="status" data-status hidden></p>
    <section data-library>
      <nav aria-label="Recently opened plates" data-recent hidden></nav>
      <div class="es-panel eh-library">
        <div class="eh-filter"><label><svg class="es-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/></svg><input type="search" class="es-ev-search" placeholder="Search plates, part IDs or G-code hash" aria-label="Search plates, part IDs or G-code hash"></label>
          <select data-project class="es-ev-select" aria-label="Project"><option value="">All projects</option></select>
        </div>
        <div class="eh-record eh-labels" aria-hidden="true"><span>Plate</span><span>Pieces</span><span>Transfer</span><span>Handoff date</span><span></span></div>
        <div data-results></div>
        <div class="eh-pages"><span data-summary aria-live="polite"></span><div class="es-r2-pills"><button type="button" data-prev>Previous</button><button type="button" data-next>Next</button></div></div>
      </div>
      <p class="eh-caption" data-footnote></p>
    </section>
    <div data-preview hidden></div>
  </div>`;
  const q = (key) => host.querySelector(`[data-${key}]`);
  const search = host.querySelector('input');
  let rows = [],
    skipped = 0,
    recent = [],
    view = null,
    key = null,
    stamp = null,
    page = 0,
    browsing = true;
  let epoch = 0,
    active = false,
    dead = false,
    timer = 0,
    checking = -1;
  function status(text, warning = false) {
    q('status').textContent = text;
    q('status').hidden = !text;
    q('status').className = warning ? 'es-ev-issues' : 'es-ev-intro';
  }
  function release() {
    clearTimeout(timer);
    view?.destroy();
    view = key = stamp = null;
    q('preview').replaceChildren();
    q('preview').hidden = true;
    q('return').hidden = true;
  }
  function showLibrary(open) {
    browsing = open;
    q('heading').hidden = !open && !!view;
    q('library').hidden = !open;
    q('return').hidden = !view || !open;
    q('preview').hidden = open || !view;
    if (open) view?.pause();
  }
  function remember() {
    q('recent').hidden = !recent.length;
    q('recent').replaceChildren(
      ...recent.map((item) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.key = item.key;
        b.setAttribute('aria-pressed', String(key === item.key));
        const img = document.createElement('img');
        img.alt = '';
        img.src = item.thumb;
        const info = document.createElement('span');
        info.append(node('b', '', item.name), node('small', '', item.tag));
        b.title = `${item.name} · ${item.tag} · ${item.sha.slice(0, 10)}`;
        b.append(img, info);
        return b;
      }),
    );
  }
  function record(row) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'eh-record';
    b.dataset.key = row.key;
    b.disabled = row.held;
    b.setAttribute('aria-pressed', String(key === row.key));
    const label = plateName(row),
      group = readable(project(row).split('/').at(-1) || '');
    const ids = row.ids.slice(0, 4).join(', ') + (row.ids.length > 4 ? ` +${row.ids.length - 4}` : '');
    const state = row.held ? 'On hold' : row.example ? 'Example' : row.receipt ? 'Recorded' : 'No receipt';
    const qty = `${row.pieces} ${row.pieces === 1 ? 'piece' : 'pieces'}`;
    b.title = `${row.folder}\n${row.ids.join(', ')}\nG-code: ${row.sha}`;
    const info = node('span', 'eh-record-title', '');
    info.append(node('b', '', label), node('small', '', [group, ids].filter(Boolean).join(' · ')));
    const amount = node('span', 'eh-count', row.pieces);
    amount.append(node('span', 'eh-unit', qty.slice(String(row.pieces).length)));
    const badge = node('span', 'eh-state', state);
    badge.dataset.state = row.held ? 'hold' : row.receipt ? 'recorded' : 'unknown';
    const when = node('span', 'eh-when', row.example ? 'Sample' : date.format(row.modified * 1000));
    when.append(node('small', 'es-ev-meta', row.sha.slice(0, 10)));
    const open = node('span', 'eh-chevron', '');
    open.setAttribute('aria-hidden', 'true');
    b.append(info, amount, badge, when, open);
    return b;
  }
  function results() {
    const words = search.value.toLowerCase().trim().split(/\s+/);
    const group = q('project').value;
    const filtered = rows.filter((row) => {
      if (group && project(row) !== group) return false;
      const haystack = [row.folder, row.sha, ...row.ids].join(' ').toLowerCase();
      return words.every((word) => haystack.includes(word));
    });
    const total = filtered.length;
    page = Math.max(0, Math.min(page, Math.ceil(total / pageSize) - 1));
    const start = page * pageSize,
      end = Math.min(start + pageSize, total);
    q('results').replaceChildren(...filtered.slice(start, end).map(record));
    if (!total && rows.length)
      q('results').append(node('p', 'eh-empty', 'No plates match. Try another name, ID or project.'));
    q('summary').textContent =
      `${total ? `${start + 1}–${end} of ` : ''}${total} ${total === 1 ? 'plate' : 'plates'}`;
    q('prev').disabled = page === 0;
    q('next').disabled = end === total;
    q('prev').parentElement.hidden = total <= pageSize;
    q('footnote').textContent =
      rows.length && rows.every((row) => row.example)
        ? 'Synthetic data for visual inspection only. This is not a printable job.'
        : rows.length
          ? `Files are checked when you open a plate. A transfer record does not confirm a print.${skipped ? ` ${skipped} records omitted.` : ''}`
          : '';
  }
  function updateProjects() {
    const sel = q('project'),
      was = sel.value;
    const groups = [...new Set(rows.map(project).filter(Boolean))].sort();
    sel.replaceChildren(
      sel.firstElementChild,
      ...groups.map((group) => {
        const opt = node('option', '', readable(group.split('/').at(-1)));
        opt.value = group;
        return opt;
      }),
    );
    sel.value = groups.includes(was) ? was : '';
    sel.hidden = groups.length < 2;
  }
  function refused(reason) {
    epoch++;
    release();
    recent = [];
    remember();
    results();
    showLibrary(true);
    status(reason || 'Could not verify the selected packet. No plate is displayed.', true);
  }
  async function request(op, id = '') {
    const reply = await access.read(op, id);
    if (!reply || reply.error) throw Error(reply?.error || 'No plate data returned.');
    if (op !== 'list' && reply.key !== id) throw Error('Plate identity changed.');
    return reply;
  }
  // A late response is never allowed to select or replace another plate.
  async function load(id) {
    const current = ++epoch;
    release();
    remember();
    showLibrary(false);
    q('return').textContent = 'Back to list';
    q('return').hidden = false;
    const selected = rows.find((r) => r.key === id);
    status(`Checking ${selected ? plateName(selected) : 'plate'}…`);
    try {
      const row = rows.find((r) => r.key === id);
      if (!row || row.held)
        throw Error('This exact handoff is missing or on hold. Choose another record explicitly.');
      const data = await request('open', id);
      if (current !== epoch || dead) return;
      if (data.sha !== row.sha || data.receipt !== row.receipt)
        throw Error('Packet changed. Refresh the library.');
      const mount = document.createElement('div');
      const next = await mountHandoffView(
        mount,
        data,
        access.ask
          ? async (point) => {
              if (!active || id !== key || !access.ask) throw Error('Plate is no longer active.');
              try {
                await access.ask(id, point);
              } catch (err) {
                if (active && key === id) await check(false);
                throw err;
              }
            }
          : null,
      );
      if (current !== epoch || dead) {
        next.destroy();
        return;
      }
      key = id;
      stamp = data.stamp;
      view = next;
      recent = [
        { key, thumb: view.thumb, name: data.title, tag: data.tag, sha: data.sha },
        ...recent.filter((r) => r.key !== key),
      ].slice(0, 3);
      remember();
      results();
      q('preview').replaceChildren(mount);
      q('return').textContent = 'Back to plate';
      showLibrary(false);
      host.closest('.es-studio')?.scrollTo?.({ top: 0 });
      if (access.slot.read() !== id) access.slot.set(id);
      status('');
      if (active) {
        view.resize();
        schedule();
      }
    } catch (e) {
      if (current === epoch && !dead) refused(e.message);
    }
  }
  async function refresh(restore) {
    const current = ++epoch,
      last = restore ? key || access.slot.read() : null;
    release();
    rows = [];
    recent = [];
    remember();
    results();
    showLibrary(true);
    status('Reading the local handoff index…');
    try {
      const reply = await request('list');
      if (current !== epoch || dead) return;
      rows = reply.rows;
      skipped = reply.skipped;
      updateProjects();
      results();
      if (last && rows.some((r) => r.key === last && !r.held)) return load(last);
      if (last)
        return refused('The previous plate changed, moved or is on hold. No newer plate was substituted.');
      status(rows.length ? '' : 'No inventory-backed handoff records found.');
    } catch (e) {
      if (current === epoch && !dead) refused(e.message);
    }
  }
  function schedule() {
    clearTimeout(timer);
    if (active && !dead && view) timer = setTimeout(() => check(false), 60000);
  }
  async function check(reveal) {
    if (!active || dead || !view) return;
    const current = epoch;
    if (reveal && !browsing) {
      q('preview').hidden = true;
      status('Rechecking plate identity…');
    }
    if (checking === current) return;
    if (document.hidden || !host.getClientRects().length) return schedule();
    checking = current;
    try {
      const result = await request('check', key);
      if (dead || current !== epoch) return;
      if (result.stamp !== stamp || result.sha !== recent[0].sha)
        throw Error('A linked file changed. Refresh the library.');
      q('preview').hidden = browsing || !active || document.hidden || !host.getClientRects().length;
      status('');
      view.resize();
    } catch (e) {
      if (!dead && current === epoch) refused(e.message);
    } finally {
      if (checking === current) checking = -1;
      if (epoch === current) schedule();
    }
  }
  const controller = new AbortController(),
    options = { signal: controller.signal };
  const filter = () => {
    page = 0;
    results();
  };
  search.addEventListener('input', filter, options);
  q('project').addEventListener('change', filter, options);
  host.addEventListener(
    'click',
    (event) => {
      const button = event.target.closest('button');
      if (!button || button.disabled) return;
      if (button === q('refresh')) return refresh(false);
      if (button === q('prev') || button === q('next')) {
        page += button === q('next') ? 1 : -1;
        results();
        host.closest('.es-studio')?.scrollTo?.({ top: 0 });
        q('results').querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
        return;
      }
      if (button === q('return') || (key && button.dataset.key === key)) {
        if (!view) {
          epoch++;
          showLibrary(true);
          status('');
          return;
        }
        showLibrary(false);
        check(true);
        return;
      }
      if (button.dataset.key) return load(button.dataset.key);
      if (button.hasAttribute('data-browse')) {
        showLibrary(true);
        results();
        search.focus({ preventScroll: true });
        host.closest('.es-studio')?.scrollTo?.({ top: 0 });
      }
    },
    options,
  );
  document.addEventListener(
    'visibilitychange',
    () => {
      if (!active || !view) return;
      if (document.hidden) q('preview').hidden = true;
      else check(true);
    },
    options,
  );
  const observer = new ResizeObserver(() => {
    if (!active || !view) return;
    if (!host.getClientRects().length) q('preview').hidden = true;
    else if (!browsing && q('preview').hidden) check(true);
  });
  observer.observe(host);
  return {
    show() {
      active = true;
      if (view) check(true);
      else refresh(true);
    },
    hide() {
      active = false;
      clearTimeout(timer);
      q('preview').hidden = true;
      view?.pause();
    },
    destroy() {
      dead = true;
      epoch++;
      controller.abort();
      observer.disconnect();
      release();
      host.replaceChildren();
    },
  };
}
