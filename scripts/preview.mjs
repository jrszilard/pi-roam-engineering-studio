// Build a self-contained demo from the same frontend as the Roam plugin.
import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const assembly = process.argv.includes('--assembly');
const iteration = process.argv.includes('--iteration');
const { outputFiles } = await build({
  stdin: {
    contents: assembly ? `import { mount } from './studio.js'; import { assemblyScene } from './assembly-example.js';
      import { appendIteration } from './evolution.js';
      const {raw} = appendIteration([], {action:'publish', scene:assemblyScene()}, 'preview', Date.UTC(2026,0,9));
      mount(document.querySelector('#studio'), {previewRows:[raw]});`
      : iteration ? `import { mount } from './studio.js'; import { iterationExample } from './examples/iteration.js';
      mount(document.querySelector('#studio'), { previewRows:iterationExample() });`
      : `import { mount } from './studio.js'; mount(document.querySelector('#studio'));`,
    resolveDir: process.cwd(),
  },
  bundle: true, platform: 'browser', format: 'iife', write: false, target: 'es2022',
});
const js = outputFiles[0].text;
const css = (await Promise.all(['studio.css', 'assembly.css', 'visual.css'].map(file=>readFile(file, 'utf8')))).join('\n');
if (/<\/script/i.test(js) || /<\/style/i.test(css)) throw Error('Unexpected HTML delimiter');
const hash = createHash('sha256').update(js).digest('base64');
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Engineering Studio · Offline review</title>
<style>body{margin:0}${css}</style></head>
<body><div id="studio" class="es-studio"></div><script>${js}</script></body></html>\n`;
await mkdir('dist', { recursive: true });
const out = assembly ? 'dist/assembly-preview.html' : iteration ? 'dist/iteration-preview.html' : 'dist/engineering-studio.html';
await writeFile(out, html);
console.log('Open '+out);
