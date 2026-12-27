// The standalone edition has only a synthetic projection. No printer, file system,
// external command, network service or user-supplied library is consulted.
import { createHash } from 'node:crypto';
import { example } from './handoff-example.js';

const digest = /^[0-9a-f]{64}$/;
const stamp = createHash('sha256').update(JSON.stringify(example)).digest('hex');
const key = createHash('sha256')
  .update('sample:' + stamp)
  .digest('hex');
const { sha, project, manifest, receipt } = example;
const identity = { key, stamp, sha, project, manifest, receipt, example: true };

export async function inspectHandoff(op: 'list' | 'open' | 'check', id: string): Promise<string> {
  if (op === 'list' && id === '') {
    const row = {
      key,
      sha,
      receipt,
      example: true,
      held: false,
      folder: example.folder,
      ids: example.parts.map((part) => part.id),
      pieces: example.parts.length,
    };
    return JSON.stringify({ rows: [row], skipped: 0 });
  }
  if (id !== key || (op !== 'check' && op !== 'open')) {
    return JSON.stringify({ error: 'Select an exact handoff from the library.' });
  }
  return JSON.stringify(op === 'open' ? { ...example, ...identity } : identity);
}

// Only explicitly submitted text and a bounded visual reference go to the existing chat route.
// The current identifiers are re-derived on the server, not accepted from the browser.
export function handoffQuestion(snapshot: string, raw: string) {
  const packet = JSON.parse(snapshot),
    point = JSON.parse(raw);
  const numbers = (x: unknown, n: number) =>
    Array.isArray(x) && x.length === n && x.every((y) => Number.isFinite(y) && Math.abs(y) < 1e6);
  const text = (x: unknown, n: number) =>
    typeof x === 'string' && x.trim() && x.length <= n && !/[\u0000-\u0008]/.test(x);
  if (
    packet.error ||
    !digest.test(packet.key) ||
    !digest.test(packet.project) ||
    !digest.test(packet.stamp) ||
    !digest.test(packet.manifest) ||
    !digest.test(packet.sha) ||
    packet.sha !== point.gcode_sha256 ||
    packet.project !== point.project_sha256 ||
    packet.stamp !== point.stamp ||
    !text(point.question, 1200) ||
    !text(point.part, 120) ||
    !text(point.feature, 40) ||
    !['Plate', 'Supports', 'Layers', 'Infill'].includes(point.view) ||
    !numbers(point.bed_mm, 3) ||
    !(point.layer === null || (Number.isInteger(point.layer) && point.layer >= 1 && point.layer <= 6000)) ||
    !(
      point.xy_move_in_layer === null ||
      (Number.isInteger(point.xy_move_in_layer) &&
        point.xy_move_in_layer > 0 &&
        point.xy_move_in_layer <= 160000)
    ) ||
    !numbers([point.camera?.yaw, point.camera?.pitch, point.camera?.zoom], 3) ||
    !numbers(point.camera.panPx, 2) ||
    !numbers(point.camera.viewport, 2)
  )
    throw Error('Invalid plate reference');
  const { question, part, feature, view, bed_mm, layer, xy_move_in_layer, camera } = point;
  return {
    question,
    handoff: packet.key,
    gcode_sha256: packet.sha,
    project_sha256: packet.project,
    manifest_sha256: packet.manifest,
    receipt: packet.receipt,
    picked: {
      part,
      feature,
      view,
      bed_mm,
      layer,
      xy_move_in_layer,
      camera: {
        yaw: camera.yaw,
        pitch: camera.pitch,
        zoom: camera.zoom,
        panPx: camera.panPx,
        viewport: camera.viewport,
      },
    },
  };
}
