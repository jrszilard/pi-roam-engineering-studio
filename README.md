# Engineering Studio

**Design** puts motion and marking first. Select a part to inspect it. **Details** contains checks, drawing objects and source; **Tools** contains imports, pinned questions, checks and references. Use **Assembly** for linked builds, **Bench** for reports, **Handoffs** for read-only plates and **History** for versions, issues and notes. A plate is not a build.

**Find** (or `/` with focus inside Studio) searches this Review. Search for a part, snapshot or issue ID and press Enter to open the first matching view. Open **Engineering knowledge & exports** separately for lessons and review exports. Camera and motion are kept while navigating within the open pane, not written to shared history.

Inspect a mechanism beside your Pi Roam conversation. Move a slider, pin the face that rubs, and ask the chat agent to revise the assembly. Or use the 3D viewer, comparisons and bench notes without a model.

**Try it first:** open **Tools → + New from chat → Try sample moving latch**, play the motion, then turn on **Mark**. Click a face or drag a box and add a note. The callout follows the moving part. Use **Details → Download JSON** to take the assembly with you.

**Visual review on `main`:** open a current saved scene in **Design → Visual review**. Pick a first action before revealing labels, compare alternative finishes on a part, and inspect how the pieces go together. **Findings → Try a change → Save to History** records one next experiment. When a new revision of that same view appears, **Compare** lets you revisit the suggestion without losing the camera angle. A visual improvement never closes a physical test issue.

To try the loop without saving a real Review, use `npm run preview -- --iteration` and open `dist/iteration-preview.html`. The synthetic slide fixture includes an open visual question about its stop. Select **Compare VR1** to judge the revision, or **Visual review** to start a fresh round.

**Version tree & assembly on `main`:** use **Tools → + New from chat → Add exploded assembly example** to save the synthetic inspection station to your Review. Open **Assembly** or use **Version tree & assembly** from Design or History. To explore without saving anything, run `npm run preview -- --assembly` after installing development dependencies and open `dist/assembly-preview.html`.

- **Whole assembly:** drag the station or its separate guide study to rotate. Use **Assemble / Explode** to separate the parts, and **Left / Centre / Right** to change the working position. The dashed line shows a matching function, not a mounting point.
- **Component:** pick the slide, compare V1 with V2, or click either of the two guides. **By version** colours the pieces by origin. **Set focus** pins a part or group for you on this device in this Review; the **Working on** button returns there. The offline demo forgets your pin when closed.
- **History:** arrows count reused pieces, not tests. The example retains four pieces while replacing the slide. Its trials, source labels and clearances are illustrations only. This standalone edition includes just the bundled assembly study; it does not search for attachments or infer lineage for other designs.

**Handoffs on `main`:** in a connected Pi Roam review, the Pi owner can open **Handoffs → Spacer pair**. Inspect each part, try a spare footprint in **Layout**, scrub the 15 **Layers**, and compare **Supports** with **Infill**. **Ask here** marks a point to copy or explicitly share with chat. **All plates** returns to the library without changing your Design selection.

This standalone edition includes a **synthetic example only**. It has no print library connector, folder scanner, raw 3MF/G-code importer, or printer control. The sample paths illustrate the viewer, not a ready-to-print job. Layout uses bounding boxes, not a collision test. The Handoffs tab requires Pi Roam and isn't part of the offline HTML demos.

**Iteration workspace (0.2.0):** compare revisions without losing your camera angle, reopen earlier designs and track reports through retests. See [iteration and storage details](docs/scenes.md#iteration-workspace). To try two versions of a synthetic slide fixture, run `npm run preview -- --iteration` after installing development dependencies and open `dist/iteration-preview.html`.

## Install

Use a running [Pi Roam](https://www.npmjs.com/package/@earendil-works/pi-roam) instance. Tested with Pi Roam 1.12.0 and Node 26.15.1. Review plugin source before installing: plugins run as trusted code on your Pi.

For Visual review, the assembly inspector, Handoffs and the iteration workspace, install the current development branch. The [v0.1.0 release](https://github.com/jrszilard/pi-roam-engineering-studio/releases/tag/v0.1.0) predates these features.

```sh
pi-roam plugin install git:github.com/jrszilard/pi-roam-engineering-studio@main
```

Alternatively, download the [source ZIP for main](https://github.com/jrszilard/pi-roam-engineering-studio/archive/refs/heads/main.zip), extract it to a folder you intend to keep, then run:

```sh
pi-roam plugin install ./pi-roam-engineering-studio-main
```

For a named Pi, add `--pi YOUR_PI` to the command. Pick **one** installation method. If `pi-roam plugin list` already shows `lakeshore.engineering`, use a separate Pi to try this edition rather than overwriting an existing installation. Git installation requires repository access; the extracted folder does not. No build step, API key, slicer or printer is required.

### Open the right Studio

In a session, use the tab bar’s **+ → Open Engineering Studio**, or find **Open Engineering Studio** in the command menu. Repeating the command focuses the same tab. The tab shows its scope.

- **Inside a project:** the tab opens the nearest Pi Roam project’s Review. Sessions there share its designs, markups and history. A different project has its own Studio, even if the projects have the same name or use the same disk folder.
- **Outside a project:** the Review belongs to this session, not to Global. Another standalone session can have its own.
- **First use:** choose **Create project Studio** or **Create session Studio** if offered. Project creation can make work visible to other people with project access. Opening a tab alone never creates or copies data.
- **Several Reviews in one place:** choose one in the dropdown. The device remembers your choice for that place, subject to current access. Individual Reviews still open directly. **New…** makes a separate item; it is not the shortcut for opening Studio. Older session-only Reviews stay separate and offer **Open project Studio** when viewed in a project session.

Pi Roam remembers the last saved design you viewed per Review, person and device.

### Upgrading a standalone Review

Pause edits and back up the Pi data and plugin before updating. Keep one installation source. For a folder install, update that folder and follow Pi Roam’s **Plugins** instructions. A changed `package.json` may require installing dependencies and restarting the Pi rather than just applying the edits. A Git install pinned to `v0.1.0` does not follow `main`. After upgrading, reload open pages and check old views and callouts before publishing new snapshots. The older release cannot display the new history; never edit the same Review with both versions.

## Bring your own design

| Task | Where to start |
| --- | --- |
| Inspect a mesh | **Tools → Import STL** or drop up to eight STL files on a 3D view. Meshes are temporary; keep the originals. |
| Review a moving assembly | **Tools → + New from chat → Import scene JSON**. Try [the example](examples/slider.scene.json) or follow [the scene guide](docs/scenes.md). |
| Ask a model to iterate | Select a provider in Pi Roam. Ask it to read your markups and publish a new `workshop-scene/1` revision. Reusing the view ID with its previous key preserves both snapshots. |
| Compare alternatives | Open **Tools → Reference studies** for caddy stability, guide clearances and drawer layouts. Pin two caddy questions, then compare them in **History → Compare pinned questions**. The numbered [examples](examples/) are read-only comparisons. |
| Record results | **Bench** shows reports and detailed measurements. **Find** searches the Review; expand **Engineering knowledge & exports** for lessons. **Tools → Checks** shows supplied results, not an independent validation. |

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
