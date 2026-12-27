// Native, per-reader exercise. Only a completed, explicitly shared review enters the journal.
import { createScene3D } from './view3d.js';
import { visualChoices, visualThreads, visualQueue, visualOpen } from './visual-log.js';

function node(tag, cls = '', text = '') {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  n.textContent = text;
  return n;
}
function row(...children) {
  const d = node('div', 'vr-row');
  d.append(...children);
  return d;
}
function btn(key, label, fn, active) {
  const b = node('button', 'vr-button', label);
  b.type = 'button';
  b.dataset.vr = key;
  if (active !== undefined) b.setAttribute('aria-pressed', String(active));
  b.onclick = fn;
  return b;
}
function primary(...args) {
  const b = btn(...args);
  b.classList.add('vr-primary');
  return b;
}
function hint(text) {
  return node('p', 'vr-note', text);
}
function title(text) {
  return node('h3', 'vr-title', text);
}
function field(labelText, value, placeholder, fn) {
  const label = node('label', 'vr-field', labelText),
    t = node('textarea');
  t.placeholder = placeholder;
  t.rows = 2;
  t.maxLength = 290;
  t.value = value;
  t.oninput = () => fn(t.value);
  label.append(t);
  return label;
}
function labelOf(item) {
  return [item.scene.title, item.version, item.scene.revision].filter(Boolean).join(' · ');
}
function callout(lead, body) {
  const d = node('div', 'vr-callout');
  d.append(node('strong', '', lead), hint(body));
  return d;
}
function pickList(key, names, pick, fn) {
  const d = row(...names.map((name, i) => btn(key + i, name, () => fn(i), i === pick)));
  d.classList.add('vr-options');
  return d;
}
function dropdown(label, items, value, fn) {
  const d = node('label', 'vr-select', label),
    s = node('select');
  for (const [v, title] of items) s.add(new document.defaultView.Option(title, v));
  s.value = value;
  s.onchange = () => fn(s.value);
  d.append(s);
  return d;
}
const colors = [
  ['Amber', '#e79038'],
  ['Deep teal', '#11655e'],
  ['Ivory', '#ede4cc'],
  ['Graphite', '#364454'],
];
function blank() {
  return {
    step: 0,
    first: '',
    finish: '',
    assembly: '',
    change: '',
    choice: '',
    part: '',
    intent: false,
    shown: 0,
    favorite: -1,
    tone: 0,
    target: '',
    earlier: false,
    pose: null,
    viewMode: 0,
  };
}

export function visualBrowser({ root, design, history, go, open, fail, pose }) {
  let ctx,
    screen,
    share,
    active = null,
    run = 0,
    viewer = null,
    current = null,
    prior = null,
    disposed = false,
    mode = '',
    saved = '',
    sending = '',
    message = '';
  const drafts = new Map(),
    sent = new Set();
  for (const section of [root, design, history]) section.classList.add('es-visual');
  function clearView() {
    viewer?.destroy();
    viewer = null;
    root.replaceChildren();
  }
  function stop() {
    run++;
    clearView();
    current = null;
    active = null;
    prior = null;
    mode = '';
    saved = '';
    message = '';
  }
  function remember() {
    if (viewer && current) current.pose = viewer.pose();
  }
  function access(discuss) {
    share = discuss;
  }
  function isLatest(i) {
    return i && !i.archived && ctx.book.latest.get(i.scene.id)?.key === i.key;
  }
  function switchStep(step) {
    remember();
    current.step = step;
    render();
    if (root.getBoundingClientRect().top < 0) root.scrollIntoView?.({ block: 'start' });
  }
  function refresh() {
    remember();
    render();
  }
  function start(item, base = null) {
    if (!isLatest(item) || busy) return;
    remember();
    stop();
    active = item;
    prior = base;
    mode = JSON.stringify([item.key, item.project, item.version, base?.id]);
    current = drafts.get(mode) ?? blank();
    if (!current.pose && ctx.active?.key === item.key) current.pose = pose();
    if (prior && !drafts.has(mode)) current.step = 3;
    drafts.set(mode, current);
    go('visual');
    render();
  }
  function openReview(item) {
    return btn('review', 'Visual review', () => start(item));
  }
  function reopen(r) {
    return btn('recheck', `Compare ${r.id} → ${r.candidate}`, () =>
      start(
        ctx.book.byKey.get(r.candidate),
        ctx.book.visuals.find((v) => v.id === r.id),
      ),
    );
  }
  function links() {
    const { book, active: item } = ctx;
    const queue = visualQueue(book),
      pending = queue.filter((r) => r.candidate),
      local = pending.filter((r) => r.candidate === item?.key);
    design.hidden = screen !== 'review' || !isLatest(item);
    history.hidden = screen !== 'evolution';
    if (!design.hidden) {
      const strip = row(
        openReview(item),
        hint(
          local.length
            ? 'Revisit the last visual concern on this revision.'
            : 'First look · Finish · Assembly',
        ),
      );
      strip.classList.add('vr-strip');
      for (const r of local) strip.append(reopen(r));
      const waiting = queue.filter((r) => r.snapshot === item.key);
      if (waiting.length) strip.append(hint(`${waiting.length} awaiting a new revision`));
      design.replaceChildren(strip);
    }
    if (history.hidden) return;
    const was = history.querySelector('details')?.open;
    const sheet = node('section', 'vr-strip'),
      header = row(
        title('Visual reviews'),
        hint(`${queue.length} open · ${pending.length} ready to compare`),
      );
    if (isLatest(item)) header.append(openReview(item));
    sheet.append(header);
    if (!book.visuals.length)
      sheet.append(
        hint('Open a saved design to review it. A new revision will bring back its open visual questions.'),
      );
    for (const task of pending) {
      const target = book.byKey.get(task.candidate),
        v = book.visuals.find((n) => n.id === task.id);
      sheet.append(row(reopen(task), hint(`${labelOf(target)} · ${v.change}`)));
    }
    if (book.visuals.length) {
      const list = node('details');
      list.open = !!was;
      list.append(node('summary', '', `Review history · ${book.visuals.length}`));
      for (const n of [...book.visuals].reverse()) {
        const target = book.byKey.get(n.snapshot),
          card = recordCard(n);
        const actions = row(btn('source', 'Open ' + n.snapshot, () => open(n.snapshot)));
        if (share && !book.latest.get(target.scene.id).archived) actions.append(discuss(n.id));
        card.append(actions);
        list.append(card);
      }
      sheet.append(
        list,
        hint(
          share
            ? 'Advisory only. Discuss sends the selected saved text and reference to this session, without images.'
            : 'These visual impressions are not physical tests.',
        ),
      );
    }
    history.replaceChildren(sheet);
  }
  function recordCard(v) {
    const target = ctx.book.byKey.get(v.snapshot);
    const card = node('article', 'vr-card');
    card.append(
      node('small', 'vr-kicker', `${v.prior ? v.prior + ' → ' : ''}${v.id} · ${visualChoices[v.choice]}`),
      title(labelOf(target)),
      hint(`${v.snapshot} · ${v.study ? 'Picture study ' + v.study.slice(0, 10) : 'Scene review'}`),
    );
    for (const [name, text] of [
      ['First look', v.first],
      ['Part', v.part],
      ['Finish', v.finish],
      ['Assembly', v.assembly],
      ['Next', v.change],
    ])
      if (text) card.append(node('p', 'vr-line', `${name} · ${text}`));
    return card;
  }
  function discuss(id) {
    const b = btn(
      'discuss',
      sent.has(id) ? 'Sent to chat' : sending === id ? 'Sending…' : 'Discuss in Pi',
      async () => {
        if (!share || sending || sent.has(id)) return;
        sending = id;
        b.disabled = true;
        b.textContent = 'Sending…';
        try {
          await share(id);
          sent.add(id);
        } catch (e) {
          if (!disposed) fail(e);
        } finally {
          sending = '';
          if (!disposed) {
            links();
            if (saved === id) render();
          }
        }
      },
    );
    b.disabled = !!sending || sent.has(id);
    return b;
  }
  function sceneCard(parent, s, sceneMode = 'normal', reference = null) {
    const host = node('div', 'es-3d-stage vr-stage' + (sceneMode === 'blind' ? ' vr-blind' : ''));
    parent.append(host);
    let scene = active.scene;
    if (sceneMode === 'finish' && s.shown) {
      scene = {
        ...scene,
        parts: scene.parts.map((p) => (p.id === s.target ? { ...p, color: colors[s.tone][1] } : p)),
      };
    }
    viewer = createScene3D(host, {
      onSelectPart(id) {
        if (sceneMode === 'finish' || reference) {
          // A selection highlight must not substitute a different finish during an A/B comparison.
          viewer.setScene(scene, { labels: false, selectedPart: null });
          return;
        }
        if (sceneMode === 'blind' && !s.part && !s.intent && id) {
          s.part = id;
          refresh();
        }
      },
    });
    viewer.setScene(scene, { labels: false, selectedPart: null });
    if (s.pose)
      viewer.restorePose(sceneMode === 'assembly' ? s.pose : { ...s.pose, explode: 0, explodeTarget: 0 });
    if (sceneMode === 'assembly' && s.viewMode) {
      const p = viewer.pose();
      viewer.restorePose({
        ...p,
        explode: s.viewMode === 1 ? 1 : 0,
        explodeTarget: s.viewMode === 1 ? 1 : 0,
      });
    }
    if (reference && s.earlier) viewer.compare('previous', reference.scene, null);
    if (sceneMode === 'blind' || sceneMode === 'finish' || reference) {
      host.querySelector('[data-3d=parts]').hidden = true;
      host.querySelector('[data-3d=motionBar]').hidden = true;
    }
    viewer.resize();
  }
  function first(parent, s) {
    parent.append(
      title('What would you touch first?'),
      hint('Without labels, which part would you reach for first? What would you expect it to do?'),
    );
    sceneCard(parent, s, 'blind');
    parent.append(
      hint(
        s.part
          ? 'First choice held for this round.'
          : s.intent
            ? 'No part chosen.'
            : 'Tap a part or choose “Not sure”.',
      ),
      field('What do you expect to happen?', s.first, 'Your first move…', (v) => (s.first = v)),
    );
    if (!s.intent) {
      parent.append(
        row(
          btn('reveal', s.part ? 'Reveal the design' : 'Not sure · reveal', () => {
            s.intent = true;
            refresh();
          }),
        ),
      );
    } else {
      const p = active.scene.parts.find((p) => p.id === s.part);
      parent.append(
        callout(
          p ? p.label : 'Design intent',
          [p?.role, active.scene.question].filter(Boolean).join(' ') ||
            'The designer has not supplied an intended action.',
        ),
      );
    }
  }
  function finish(parent, s) {
    parent.append(
      title('Which finish belongs here?'),
      hint('Switch one treatment at a time. Looking at an option does not select it.'),
    );
    const parts = active.scene.parts;
    s.target ||= s.part || parts[0].id;
    parent.append(
      row(
        dropdown(
          'Compare part',
          parts.map((p) => [p.id, p.label]),
          s.target,
          (v) => {
            s.target = v;
            s.favorite = -1;
            refresh();
          },
        ),
        dropdown(
          'Alternate finish',
          colors.map(([n], i) => [String(i), n]),
          String(s.tone),
          (v) => {
            s.tone = Number(v);
            s.shown = 1;
            s.favorite = -1;
            refresh();
          },
        ),
      ),
      pickList('look', ['A · Original', 'B · Alternate'], s.shown, (v) => {
        s.shown = v;
        refresh();
      }),
    );
    sceneCard(parent, s, 'finish');
    parent.append(
      title('Preferred treatment'),
      pickList('prefer', ['Original', colors[s.tone][0], 'Neither', 'No preference'], s.favorite, (i) => {
        s.favorite = i;
        refresh();
      }),
    );
    parent.append(
      field(
        'What would you keep or change?',
        s.finish,
        'Contrast, visual weight, corners, what fits your room…',
        (v) => (s.finish = v),
      ),
    );
  }
  function assembly(parent, s) {
    parent.append(title('How would you put it together?'));
    parent.append(
      hint(
        'Before revealing the parts, describe what you would hold, what enters first and from which side. Then check whether another hand or tool would be needed.',
      ),
    );
    if (active.scene.parts.some((p) => p.explode?.some((n) => n !== 0)))
      parent.append(
        pickList('stage', ['Together', 'Separated'], s.viewMode === 1 ? 1 : 0, (i) => {
          s.viewMode = i === 1 ? 1 : 2;
          refresh();
        }),
      );
    sceneCard(parent, s, 'assembly');
    parent.append(
      hint(
        'An exploded view is not an insertion path. A picture cannot establish force, reach or pinch clearance.',
      ),
      field(
        'Where could someone get stuck?',
        s.assembly,
        'Orientation, tool access, order, handling or removal…',
        (v) => (s.assembly = v),
      ),
    );
  }
  function payload(s) {
    const favorite = ['Original', colors[s.tone][0]];
    const join = (...items) => items.filter((t) => t?.trim()).join(' · ');
    return {
      action: 'visual',
      snapshot: active.key,
      prior: prior?.id || '',
      choice: s.choice,
      part: s.part,
      first: join(!s.part && s.intent ? 'Not sure' : '', s.first),
      finish: join(
        s.favorite < 0 ? '' : `${s.target}: ${[...favorite, 'Neither', 'No preference'][s.favorite]}`,
        s.finish,
      ),
      assembly: s.assembly.trim(),
      change: s.change.trim(),
    };
  }
  let busy = false;
  async function save() {
    if (!ctx.save || busy || !current || !isLatest(active)) return;
    const req = payload(current),
      token = run,
      copy = mode;
    if (!req.choice || (!req.change && visualOpen(req))) {
      message = 'Choose a direction and name one change to try if this stays open.';
      refresh();
      return;
    }
    if (!req.first && !req.finish && !req.assembly && !req.part && !req.change) {
      message = 'Add an impression or choice before saving.';
      refresh();
      return;
    }
    busy = true;
    message = '';
    refresh();
    try {
      const id = await ctx.save(req);
      drafts.delete(copy);
      if (token === run) saved = id;
    } catch (e) {
      if (token === run) message = e.message || 'Unable to save. Check the current revision.';
    } finally {
      busy = false;
      if (!disposed && screen === 'visual') render();
    }
  }
  function findings(parent, s) {
    const req = payload(s);
    if (prior) {
      const ref = ctx.book.byKey.get(prior.snapshot);
      parent.append(
        callout(`${prior.id} · What to check again`, prior.change),
        recordCard(prior),
        title('Compare the same view'),
        pickList(
          'compare',
          ['Earlier · ' + ref.scene.revision, 'Now · ' + active.scene.revision],
          s.earlier ? 0 : 1,
          (i) => {
            s.earlier = !i;
            refresh();
          },
        ),
      );
      sceneCard(parent, s, 'match', ref);
      parent.append(
        hint('Same camera and normalized motion phase. Check that the task and configuration still match.'),
      );
    } else parent.append(title('What should the next iteration try?'));
    for (const [label, text] of [
      ['First look', [req.part, req.first].filter(Boolean).join(' · ')],
      ['Finish', req.finish],
      ['Assembly', req.assembly],
    ])
      if (text) parent.append(node('p', 'vr-line', label + ' · ' + text));
    if (!prior && !req.first && !req.finish && !req.assembly && !req.part)
      parent.append(hint('Choose a task above, or add a suggestion below.'));
    if (!prior) {
      const old = ctx.book.visuals.findLast(
        (v) => v.finish && ctx.book.byKey.get(v.snapshot)?.scene.id === active.scene.id,
      );
      if (old) parent.append(callout(`${old.id} · Earlier finish note on this view`, old.finish));
      const idea = s.assembly.trim()
        ? 'Compare the entry view with the completed assembly. Is the order obvious without the instructions?'
        : 'Change only one visible cue, then ask a fresh viewer what they would touch and which motion they expect.';
      parent.append(callout('Suggested next comparison', idea));
    }
    const choices = prior ? ['better', 'same', 'worse', 'unclear'] : ['revisit', 'keep'];
    parent.append(
      pickList(
        'result',
        choices.map((k) => visualChoices[k]),
        choices.indexOf(s.choice),
        (i) => {
          s.choice = choices[i];
          message = '';
          refresh();
        },
      ),
      field(
        'One change to try or a reason to keep it',
        s.change,
        'For example: try an alignment mark, then repeat the same task.',
        (x) => (s.change = x),
      ),
    );
    if (message) parent.append(callout('Review not saved', message));
    parent.append(
      hint(
        ctx.native
          ? 'Saving shares these answers with Review readers and Pi. Open suggestions return on the next revision of this view. This is not a physical test.'
          : 'Preview only. These answers stay in this page until it reloads. This is not a physical test.',
      ),
    );
    const submit = primary('save', busy ? 'Saving…' : 'Save to Evolution', save);
    submit.disabled = !ctx.save || busy;
    parent.append(submit);
  }
  function render() {
    if (disposed || screen !== 'visual' || !active) return;
    clearView();
    const sheet = node('section', 'es-panel vr-sheet');
    root.append(sheet);
    const heading = row(
      node('small', 'vr-kicker', 'Design / Visual review'),
      btn('back', 'Back to Design', () => (ctx.active?.key === active.key ? go('review') : open(active.key))),
    );
    heading.classList.add('vr-head');
    sheet.append(
      heading,
      title(labelOf(active)),
      hint(active.key + (prior ? ' · Follow-up to ' + prior.id : '')),
    );
    if (saved) {
      const v = ctx.book.visuals.find((n) => n.id === saved);
      sheet.append(
        callout(
          `${saved} · Saved to Evolution`,
          v && visualOpen(v)
            ? 'The next revision of this view will offer a comparison.'
            : 'This is a visual impression, not a physical result.',
        ),
      );
      if (v) sheet.append(recordCard(v));
      const actions = row(btn('history', 'Open Evolution', () => go('evolution')));
      if (share) actions.append(discuss(saved));
      sheet.append(
        actions,
        hint(
          share
            ? 'Discuss sends only the saved review and reference to the active chat, not images.'
            : ctx.native
              ? 'Open Evolution to see previous reviews.'
              : 'Preview only. No message was sent.',
        ),
      );
      return;
    }
    if (!isLatest(active) || (prior && !visualThreads(ctx.book).some((v) => v.id === prior.id))) {
      sheet.append(
        callout(
          'The review changed',
          'Return to Evolution and open the current revision. Nothing else was saved.',
        ),
        btn('history', 'Open Evolution', () => go('evolution')),
      );
      return;
    }
    const s = current;
    const steps = pickList(
      'step',
      ['First look', 'Finish', 'Assembly', prior ? 'Compare' : 'Findings'],
      s.step,
      (i) => switchStep(i),
    );
    steps.classList.add('vr-steps');
    sheet.append(steps);
    sheet.append(hint('Scene study · local color experiments do not change the model.'));
    const content = node('div', 'vr-content');
    sheet.append(content);
    [first, finish, assembly, findings][s.step](content, s);
    if (s.step < 3)
      content.append(
        row(
          primary(
            'next',
            ['Compare finishes →', 'Try assembly →', prior ? 'Compare revisions →' : 'Review findings →'][
              s.step
            ],
            () => switchStep(s.step + 1),
          ),
        ),
      );
    sheet.inert = busy;
  }
  function sync(state, screenName) {
    if (disposed) return;
    const old = ctx,
      changed = old?.book !== state.book || !!old?.save !== !!state.save;
    ctx = state;
    screen = screenName;
    links();
    if (screen !== 'visual') {
      if (active) {
        remember();
        stop();
      }
      return;
    }
    if (!active) return;
    const now = state.book.byKey.get(active.key);
    if (
      !now ||
      state.book.latest.get(active.scene.id)?.archived ||
      now.project !== active.project ||
      now.version !== active.version ||
      JSON.stringify(now.scene) !== JSON.stringify(active.scene)
    ) {
      drafts.clear();
      stop();
      go('evolution');
      return;
    }
    if (changed) {
      remember();
      render();
    }
  }
  return {
    sync,
    access,
    destroy() {
      disposed = true;
      stop();
      drafts.clear();
      history.replaceChildren();
      design.replaceChildren();
    },
  };
}
