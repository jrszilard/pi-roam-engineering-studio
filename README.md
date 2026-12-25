# Engineering Studio

Inspect a mechanism beside your Pi Roam conversation. Move a slider, pin the face that rubs, and ask the chat agent to revise the assembly. Or use the 3D viewer, comparisons and bench notes without a model.

**Try it first:** open **+ New from chat → Try sample moving latch**, play the motion, then turn on **Markup 3D**. Click a face or drag a box and add a note. The callout follows the moving part. Use **Download JSON** to take the assembly with you.

## Install

Use a running [Pi Roam](https://www.npmjs.com/package/@earendil-works/pi-roam) instance. Tested with Pi Roam 1.12.0 and Node 26.15.1. Review plugin source before installing: plugins run as trusted code on your Pi.

```sh
pi-roam plugin install git:github.com/jrszilard/pi-roam-engineering-studio@v0.1.0
```

Alternatively, download the **[v0.1.0 ZIP](https://github.com/jrszilard/pi-roam-engineering-studio/releases/tag/v0.1.0)**, extract it to a folder you intend to keep, then run:

```sh
pi-roam plugin install ./pi-roam-engineering-studio-0.1.0
```

For a named Pi, add `--pi YOUR_PI` to the command. Pick **one** installation method. If `pi-roam plugin list` already shows `lakeshore.engineering`, use a separate Pi to try this edition rather than overwriting an existing installation. Git installation requires repository access; the extracted folder does not. No build step, API key, slicer or printer is required.

Open a session and add an **Engineering Studio** review beside chat. Pi Roam remembers the last saved design you viewed per review, person and device.

## Bring your own design

| Task | Where to start |
| --- | --- |
| Inspect a mesh | **Import STL** or drop up to eight STL files on a 3D view. Meshes are temporary; keep the originals. |
| Review a moving assembly | **+ New from chat → Import scene JSON**. Try [the example](examples/slider.scene.json) or follow [the scene guide](docs/scenes.md). |
| Ask a model to iterate | Select a provider in Pi Roam. Ask it to read your markups and publish a new `workshop-scene/1` revision. Reusing an ID replaces that scene. |
| Compare alternatives | Open **Reference studies** for caddy stability, guide clearances and drawer layouts. Pin two caddy questions, then compare them in **Decisions**. The numbered [examples](examples/) are read-only comparisons. |
| Record results | **Bench** compares predicted and measured values. **Memory** searches the embedded lessons and exports a Markdown summary. **Checks** shows supplied results, not an independent validation. |

The examples are synthetic. A motion view or a “pass” label is **not** a collision test, a verified fit or permission to manufacture.

## Privacy

This distribution has no workstation database, media inbox, repository runner, model credentials, telemetry or printer connection. It uses Pi Roam's session permissions and model selection. Reviews can be shared with other people and agents; a provider may receive review content through chat and tools. Review exports can include file names, geometry and notes. See [data handling](SECURITY.md) before importing confidential work.

## Development and offline demo

```sh
npm ci --ignore-scripts
npm run check
npm test
npm run preview
```

Open `dist/engineering-studio.html` for a self-contained browser demo. The demo has no chat or shared store; download anything you want to keep before reloading. Automated tests use synthetic data and a simulated provider. The optional real-browser test is off by default. No live model is required.

## Origin and license

Standalone edition of the Engineering Studio integration from [model-agnostic-3d-printing-workflow](https://github.com/jrszilard/model-agnostic-3d-printing-workflow), with portable examples and no workstation connectors. Distributed under [GNU AGPL v3.0](LICENSE). The software license does not license your designs to other people.
