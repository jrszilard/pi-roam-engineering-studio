# Working in a Review

## Try the offline demo

From a source checkout with Node 26.15.1 or later:

```sh
npm ci --ignore-scripts
npm run preview -- --iteration
```

Open `dist/iteration-preview.html` and choose **Compare VR1**. Did the revised stop address the original concern? The demo uses a synthetic slide fixture. It needs no chat, API key or running Pi. Edits last until reload.

- `npm run preview -- --assembly` builds `dist/assembly-preview.html` for the version tree and exploded views.
- `npm run preview` builds `dist/engineering-studio.html` for the reference studies.
- `npm run check` and `npm test` check the plugin and exercise synthetic Reviews with a simulated provider. The optional full browser test is off by default.

## Install or upgrade

Use the [Git install](../README.md#install) **or** extract the [main source ZIP](https://github.com/jrszilard/pi-roam-engineering-studio/archive/refs/heads/main.zip) to a folder you will keep and run `pi-roam plugin install ./pi-roam-engineering-studio-main`. Add `--pi YOUR_PI` for a named Pi. No build step is required. If `pi-roam plugin list` already shows `lakeshore.engineering`, use a separate Pi to try this edition.

The [v0.1.0 release](https://github.com/jrszilard/pi-roam-engineering-studio/releases/tag/v0.1.0) does not follow `main`. Before upgrading, pause edits and back up the plugin and Pi data. Update the same installation source and follow the **Plugins** page instructions. Reload open pages and check earlier views and callouts before editing. Old readers cannot replay the new history. Never mix versions on one Review.

## Choose who shares the work

**Open Engineering Studio** opens the nearest project’s Review, or a session-only Review outside projects. If there are several, select one by name. Your device remembers the choice, subject to current permissions. Older session-only Reviews stay separate. **New…** creates a different item.

## From sketch to retest

- **Design → Draw:** start with **Sketch an idea**, or pause a single 3D view with **Draw on part**. **Save drawing** adds an immutable sheet to the Review. **Send to chat** saves first, then shares its reference and note. Reopen **History → Saved drawings** and **Draw on a copy** to continue. Download a PNG before closing if you don’t want to save. See [who can read drawings](../SECURITY.md).
- **Design → Tools:** import up to eight temporary STLs for inspection, or import a [moving scene](scenes.md) to keep revising it. Keep your original files. Use **Mark** for a 3D point or region; pen strokes on an image aren’t measurements.
- **Visual review:** record a proposed change in **Findings**. When the same view gets a new revision, compare at the same camera angle and travel. A visual preference does not resolve a fit issue.
- **Bench:** record the test on the version you actually tried. Keep observations separate from explanations. Only a reported retest changes the issue status. Nothing here qualifies a part for manufacture.
- **History** reopens earlier snapshots. Use **Find** or `/` to locate a part, report or decision. See [revision and storage limits](scenes.md#iteration-workspace).

## Two more examples

**Assembly:** choose **Tools → + New from chat → Add exploded assembly example**, then open **Assembly**. Explode the inspection station, compare the V1 and V2 slides and choose **By version**. The version tree tracks four reused pieces, not four tests. **Set focus** remembers the part or group for you on this device. The standalone edition includes only this example for the assembly inspector; it doesn’t infer ancestry from your files.

**Handoffs** (Pi owner only): open **Spacer pair** to inspect parts, try a footprint in **Layout**, scrub 15 layers or compare supports with infill. **Ask here** marks a point; sharing it with chat is separate. This is a read-only example, not a printer job. Layout uses bounding boxes, not collision detection. There’s no print library connection, 3MF or G-code importer, slicing, approval or printer control.

## Origin

This is the standalone edition of Engineering Studio from [model-agnostic-3d-printing-workflow](https://github.com/jrszilard/model-agnostic-3d-printing-workflow). The [software license](../LICENSE) does not grant others a license to your designs.
