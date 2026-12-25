// Roam will not nest a plugin above its own built-ins. Stage only the source
// files in a disposable directory, not the development node_modules tree.
import { after } from 'node:test';
import { copyFileSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const source = new URL('../', import.meta.url);
export const root = mkdtempSync(join(tmpdir(), 'studio-test-'));
after(() => rmSync(root, { recursive: true, force: true }));
for (const item of readdirSync(source, { withFileTypes: true })) {
  if (item.isFile() && /^(?:[a-z][a-z0-9-]*\.(?:js|tsx?|css)|(?:plugin|package)\.json)$/.test(item.name)) {
    copyFileSync(new URL(item.name, source), join(root, item.name));
  }
}
