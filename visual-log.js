// A visual review refers to one frozen view, never to a plate, a physical issue, or just a version label.
export const visualChoices = Object.freeze({
  revisit: 'Try a change',
  keep: 'Keep this direction',
  better: 'Looks improved',
  same: 'Still a concern',
  worse: 'Looks worse',
  unclear: 'Not sure yet',
});
const byteCount = new TextEncoder();
function line(value, max = 600) {
  if (value == null) return '';
  if (
    typeof value !== 'string' ||
    /[\x00-\x08\x0b-\x1f\x7f\ud800-\udfff]/u.test(value) ||
    byteCount.encode(value).length > max
  )
    throw Error(`Check the visual review text (up to ${max} bytes per answer).`);
  return value.trim();
}
export function visualOpen(row) {
  return row.choice !== 'better' && row.choice !== 'keep';
}
export function visualThreads(book, sceneId = '') {
  const tails = new Set(book.visuals.map((v) => v.prior));
  return book.visuals.filter(
    (v) => !tails.has(v.id) && (!sceneId || book.byKey.get(v.snapshot)?.scene.id === sceneId),
  );
}
export function visualQueue(book) {
  return visualThreads(book)
    .filter(visualOpen)
    .map((v) => {
      const start = book.byKey.get(v.snapshot),
        head = book.latest.get(start.scene.id);
      return {
        id: v.id,
        snapshot: v.snapshot,
        candidate: !head.archived && head.seq > start.seq ? head.key : null,
      };
    });
}
export function visualStep(book, head, item, input) {
  if (!['person', 'preview'].includes(head.by)) throw Error('Only a person can save a visual review.');
  if (
    Object.keys(input).some(
      (k) =>
        ![
          'action',
          'at',
          'by',
          'snapshot',
          'prior',
          'choice',
          'first',
          'finish',
          'assembly',
          'change',
          'study',
          'point',
          'part',
        ].includes(k),
    )
  )
    throw Error('Unexpected visual review field.');
  const { key: snapshot } = item,
    prior = line(input.prior, 12),
    choice = line(input.choice, 16);
  if (
    !Object.hasOwn(visualChoices, choice) ||
    !(prior ? ['better', 'same', 'worse', 'unclear'] : ['revisit', 'keep']).includes(choice)
  )
    throw Error('Choose a visual direction or a follow-up result.');
  const study = line(input.study, 64),
    part = line(input.part, 48);
  if (study && !/^[a-f0-9]{64}$/.test(study)) throw Error('Invalid visual study.');
  if (part && !item.scene.parts.some((p) => p.id === part)) throw Error('Unknown part in this view.');
  const point = input.point ?? null;
  if (
    point !== null &&
    (!study ||
      part ||
      !Array.isArray(point) ||
      point.length !== 2 ||
      !point.every((n) => Number.isInteger(n) && n >= 0 && n <= 10000))
  )
    throw Error('Invalid screen point.');
  if (study && part) throw Error('A rendered screen point is not a CAD pick.');
  const first = line(input.first),
    finish = line(input.finish),
    assembly = line(input.assembly),
    change = line(input.change);
  if (!first && !finish && !assembly && !change && !part && !point)
    throw Error('Add a choice, impression or suggestion before saving.');
  if (visualOpen({ choice }) && !change) throw Error('What should the next revision try?');
  const event = { ...head, snapshot, prior, choice, study, point, part, first, finish, assembly, change };
  const id = `VR${book.visuals.length + 1}`;
  // Idempotence is checked by the writer before replaying a follow-up against an already extended chain.
  if (book.latest.get(item.scene.id) !== item || item.archived)
    throw Error('This view changed. Reopen the current revision before saving.');
  if (prior) {
    const earlier = book.visuals.find((v) => v.id === prior),
      ref = book.byKey.get(earlier?.snapshot);
    if (
      !earlier ||
      !visualOpen(earlier) ||
      !ref ||
      ref.scene.id !== item.scene.id ||
      ref.seq >= item.seq ||
      book.visuals.some((v) => v.prior === prior)
    )
      throw Error('Compare the next revision with an open visual review of the same view.');
  }
  book.visuals.push({ ...event, id });
  return event;
}
export function visualDuplicate(book, input) {
  // A retried identical request may arrive after its successor. Never branch or overwrite it.
  const i = book.visuals.findIndex(
    (v) =>
      v.snapshot === input.snapshot &&
      v.prior === (input.prior ?? '') &&
      v.choice === input.choice &&
      ['study', 'part', 'first', 'finish', 'assembly', 'change'].every(
        (k) => v[k] === (typeof input[k] === 'string' ? input[k].trim() : (input[k] ?? '')),
      ) &&
      JSON.stringify(v.point) === JSON.stringify(input.point ?? null),
  );
  return i < 0 ? null : book.visuals[i].id;
}
