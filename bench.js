// Canonical bench draft validation and export (bench-draft/1 + KB Markdown cards).
// Advisory captures only — physical qualification always requires human review.
export const MAX_BENCH = 32;
const BENCH_PRODUCTS = new Set(['caddy', 'guide', 'compartments', 'custom']);
const BENCH_UNITS = new Set(['mm', 'N', 'N·mm']);
const BENCH_CONDITIONS = new Set(['pass', 'tight', 'loose', 'fail', 'unknown']);
const BENCH_ID = /^[a-z0-9_-]{2,32}$/;
const BENCH_HEX64 = /^[0-9a-f]{64}$/;
const benchUtf8 = new TextEncoder();

function benchText(value, maxBytes, label, { allowEmpty = false } = {}) {
  if (typeof value !== 'string') throw Error(`${label} must be text.`);
  const trimmed = value.trim();
  if (!allowEmpty && !trimmed) throw Error(`Enter ${label}.`);
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(trimmed)) throw Error(`${label} contains unsupported control characters.`);
  if (benchUtf8.encode(trimmed).length > maxBytes) throw Error(`${label} exceeds ${maxBytes} bytes.`);
  return trimmed;
}

function benchNum(value, label) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > 1e6) {
    throw Error(`${label} must be a finite number.`);
  }
  return Math.round(value * 1000) / 1000;
}

export function makeBenchDraft(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Bench draft must be an object.');
  const id = typeof input.id === 'string' && BENCH_ID.test(input.id) ? input.id : '';
  if (!id) throw Error('Invalid bench draft id.');
  if (!BENCH_PRODUCTS.has(input.product)) throw Error('Unsupported product.');
  const revision = benchText(input.revision, 40, 'revision');
  const card_sha256 = input.card_sha256 === null || input.card_sha256 === ''
    ? null
    : (typeof input.card_sha256 === 'string' && BENCH_HEX64.test(input.card_sha256) ? input.card_sha256 : (() => { throw Error('Invalid card SHA-256.'); })());
  const feature = benchText(input.feature, 80, 'feature');
  const unit = BENCH_UNITS.has(input.unit) ? input.unit : (() => { throw Error('Unsupported unit.'); })();
  const predicted = benchNum(input.predicted, 'predicted');
  const measured = benchNum(input.measured, 'measured');
  const condition = BENCH_CONDITIONS.has(input.condition) ? input.condition : (() => { throw Error('Unsupported condition.'); })();
  const words = benchText(input.words, 600, 'bench note');
  const recorded_at = benchText(input.recorded_at || new Date().toISOString().slice(0, 19) + 'Z', 40, 'timestamp');
  const mediaIn = Array.isArray(input.media) ? input.media : [];
  if (mediaIn.length > 8) throw Error('At most 8 media files per bench draft.');
  const media = mediaIn.map(item => {
    if (!item || typeof item !== 'object') throw Error('Invalid media entry.');
    const name = benchText(item.name, 120, 'media filename');
    const sha256 = item.sha256 === null || item.sha256 === '' || item.sha256 === undefined
      ? null
      : (typeof item.sha256 === 'string' && BENCH_HEX64.test(item.sha256) ? item.sha256 : (() => { throw Error('Invalid media SHA-256.'); })());
    return { name, sha256 };
  });
  return { schema: 1, id, product: input.product, revision, card_sha256, feature, unit, predicted, measured, condition, media, words, recorded_at };
}

export function benchRow(input) {
  return JSON.stringify(makeBenchDraft(input));
}

export function inspectBench(raw) {
  if (typeof raw !== 'string' || !raw || benchUtf8.encode(raw).length > 2400) throw Error('Invalid bench record.');
  let parsed;
  try { parsed = JSON.parse(raw); } catch { throw Error('Invalid bench JSON.'); }
  const entry = makeBenchDraft(parsed);
  if (JSON.stringify(entry) !== raw) throw Error('Non-canonical bench record.');
  const delta = entry.predicted !== null && entry.measured !== null
    ? Math.round((entry.measured - entry.predicted) * 1000) / 1000
    : null;
  return { entry, delta };
}

export function benchIntact(rows) {
  if (!Array.isArray(rows) || rows.length > MAX_BENCH) return false;
  const seen = new Set();
  for (const raw of rows) {
    try {
      const { entry } = inspectBench(raw);
      if (seen.has(entry.id)) return false;
      seen.add(entry.id);
    } catch {
      return false;
    }
  }
  return true;
}

export function toBenchDraftJson(entry) {
  return JSON.stringify({
    kind: 'bench-draft/1',
    origin: 'engineering-studio',
    draft_id: entry.id,
    card_sha256: entry.card_sha256,
    product: entry.product,
    revision: entry.revision,
    feature: entry.feature,
    condition: entry.condition,
    words: entry.words,
    reading: entry.measured === null ? null : { value: entry.measured, predicted: entry.predicted, unit: entry.unit },
    media_sha256: entry.media.map(m => m.sha256).filter(Boolean),
    media_names: entry.media.map(m => m.name),
    recorded_at: entry.recorded_at,
    advisory_only: true,
    physical_qualification: 'requires independent human review',
  }, null, 2) + '\n';
}

export function toKbMarkdown({ title = 'Engineering Studio Review', pins = [], markups = [], bench = [], notes = [] } = {}) {
  const date = new Date().toISOString().slice(0, 10);
  const lines = [
    `# ${title} (${date})`,
    '',
    '> Exported from Engineering Studio. Advisory review capture; physical qualification requires independent human review.',
    '',
  ];
  if (pins.length) {
    lines.push('## Pinned Questions');
    for (const p of pins) {
      lines.push(`- **Q${p.number} (${p.pin.option} / ${p.pin.part} · ${p.force_n} N · ${p.verdict}):** ${p.pin.question} _(case \`${p.pin.case_sha256.slice(0, 12)}\`)_`);
    }
    lines.push('');
  }
  if (markups.length) {
    lines.push('## Drawing Callouts');
    for (const m of markups) {
      const loc = m.markup.kind === 'box' ? `area ${Math.round(m.markup.w)}×${Math.round(m.markup.h)}` : `point (${Math.round(m.markup.x)}, ${Math.round(m.markup.y)})`;
      lines.push(`- **#${m.number} (${m.markup.option} · ${m.markup.part} · ${loc}):** ${m.markup.note}`);
    }
    lines.push('');
  }
  if (bench.length) {
    lines.push('## Bench Measurements (Draft)');
    for (const b of bench) {
      const e = b.entry;
      const numStr = e.measured !== null
        ? `measured ${e.measured} ${e.unit}` + (e.predicted !== null ? ` vs predicted ${e.predicted} ${e.unit} (Δ ${b.delta >= 0 ? '+' : ''}${b.delta} ${e.unit})` : '')
        : 'no numeric reading';
      const photos = e.media.length ? ` · media: ${e.media.map(m => m.name).join(', ')}` : '';
      lines.push(`- **${e.product} ${e.revision} · ${e.feature} [${e.condition}]:** ${numStr}${photos} — "${e.words}"`);
    }
    lines.push('');
  }
  if (notes.length) {
    lines.push('## Comparison Notes');
    for (const n of notes) {
      lines.push(`- **Q${(n.left ?? 0) + 1} vs Q${(n.right ?? 0) + 1} (${n.choice}):** ${n.note}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}
