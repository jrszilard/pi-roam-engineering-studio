# A first moving assembly

Import [slider.scene.json](../examples/slider.scene.json) from **+ New from chat → Import scene JSON**. Drag to orbit, scroll to zoom, and use **Explode** to separate parts. Play the motion or drag the motion slider. With **Markup 3D** on, click a surface or drag a region. A saved callout records the part, motion phase, camera and coordinates, so it can follow a moving component.

## Authoring a scene

`workshop-scene/1` is plain JSON, not executable CAD. Coordinates are millimetres. Use a stable `id` and a human-readable `revision`. Use the same ID for later snapshots of a view and separate IDs for different operating states. Keep part IDs stable. Existing callouts stay on the original snapshot.

```json
{
  "schema": "workshop-scene/1",
  "id": "demo",
  "title": "Sliding block",
  "revision": "r1",
  "units": "mm",
  "parts": [
    { "id": "base", "boxes": [[0, 0, 0, 60, 24, 4]] },
    { "id": "slider", "boxes": [[4, 2, 4, 20, 22, 12]],
      "motion": { "kind": "translate", "axis": [1, 0, 0], "min": 0, "max": 32 } }
  ],
  "motion": { "label": "Travel", "unit": "mm", "min": 0, "max": 32, "default": 0, "cycle_s": 3 }
}
```

- IDs use 1–40 letters, numbers, underscores or hyphens. Limit: 96 view IDs per Review, 48 KiB per canonical scene, 40 parts per scene, 48 shapes per part.
- `boxes` use `[xmin, ymin, zmin, xmax, ymax, zmax]`. `shapes` can also describe cylinders and extruded polygons. STL meshes are viewer-only and are not interchangeable with this format.
- A part can translate or rotate about an axis and pivot. Set `parent` to another part's ID to inherit its motion. Parts share the same motion phase, from 0 to 1.
- Set `checks[].status` to `unknown` or `warn` for unverified claims. Studio displays the supplied values. It does not run a solver.

A chat agent with permission can call `publish-scene` with the JSON string in `sceneJson`. For example: “Read my 3D markups, move the stop 2 mm, and publish a revision of the same view. Leave clearance checks unknown.”

For all fields and limits, see `makeScene` and `sceneRow` in [scene.js](../scene.js).

## Iteration workspace

One design version may have several **views**, such as slide and release. Each view has a stable scene ID. Each update creates a **snapshot**; the scene's `revision` is a label, not its identity.

- **Design** remembers the view. Compare earlier snapshots of that view with **Previous** or **Overlay** without moving the camera. The reference is read-only. Choose **Current** to annotate the selected snapshot. Open an earlier snapshot in Evolution to mark it directly. Check labels refer to the selected model, not the reference.
- **Evolution** reopens snapshots and shows changes, reasons and reports. **Organize views** labels older scenes explicitly. Archive hides a view without erasing it. Pinned comparisons remain available.
- **Testing** takes reports through the agent or an optional form. Say which version and view you tested. The agent should ask if unclear. No transcript scan; the agent calls a write tool. Reports and quoted words are visible to readers. Only an explicit retest changes issue status, never physical qualification. **Detailed measurements** retains separate bench drafts.
- **Knowledge** searches the selected project’s reports, constraints and changes separately from general lessons. Ungrouped views do not share issues.

### Visual review and follow-up

- Select a current saved scene in Design. **First look** captures the part you would reach for and what you expect. **Finish** compares a temporary color on one part at a time. **Assembly** lets you inspect the pieces together and separated; an explosion is not an insertion path. You can skip tasks that do not apply.
- In **Findings**, record the direction to keep or one change to try. Only saving writes a visual event. Review readers and agents can see it. **Discuss in Pi** is a separate action. An offline preview holds the answers only until reload.
- Before a revision, read `list-evolution`. When present, `visualReviews` holds the original answers and `visualQueue` lists open prompts. Publish a successor of the same scene with the exact previous key. Design and Evolution offer a comparison with the earlier snapshot. An unrelated view, new version label or camera change is not a successor.
- Recheck the same task at a matched angle and normalized travel. **Looks improved** ends the visual thread. If it still needs work or the result is uncertain, name the next experiment. Neither action closes a physical issue or certifies fit, safety or usability.
- The agent tool `render-visual` takes `review` and `snapshot`, plus optional `reference` (an earlier key of that view), `camera` (`iso`, `front`, `end`, `top`), `phase` (0–100) and `explode`. In Code Mode, use `image(result.image)` to inspect its PNG. Comparisons put the earlier snapshot on the left. This drawing uses the shared shapes at a common scale, not the live viewport or a photograph. Transparent geometry is drawn opaque.

**Before downgrading:** builds without visual reviews cannot replay journals containing `visual` events. Preserve the full store, freeze writes and use a compatible reader. Do not replace new history with an older backup.

### Publishing and reporting

For a first publication use `evolution: {project: "Slide fixture", version: "v1"}` inside the scene. For a different operating state use a different ID with the same project and version. For an update, read `list-evolution`, keep view and part IDs, bump the revision label and include the following as the **value of `evolution`**, not a complete scene:

```json
{"project":"Slide fixture","version":"v2","previous":"travel","change":"Narrowed the carriage 2 mm","why":"Reduce rubbing on return"}
```

The first key is `travel`, then `travel:2`, `travel:3`, etc. `previous` is the latest exact key, not a version label. Stale updates are refused. `list-evolution` with `review` and `snapshot` returns the model. `organize-views` needs the selected keys, project, version and `expected` equal to the last read `storage.events`. Do not infer design versions from scene order. A JSON download is one model, not the journal.

Use `record-feedback` with `review`, `snapshot`, `kind` (`test`, `idea`, `decision`, `constraint`) and relevant original `words`. Optional fields: `observed`, `issue`, `hypothesis`, `proposed`, `evidence` (short supplied reference, not file contents). For an explicit retest add `retestOf` (e.g. `F1`), `observed` and `outcome` (`persists` or `reported-fixed`). Clearly label guesses. No automatic file collection.

**Limits:** 96 distinct view IDs, 192 snapshots, 768 total events including original views or 3 MiB of journal data per Review, whichever comes first. Near capacity, start another Review. Geometry lost to pre-upgrade replacement cannot be recovered. History is append-only, not a backup. The v1 reader sees only pre-upgrade scenes; freeze writes and preserve the full store before rollback. Never interleave editors running both versions.

**Comparison limits:** parts are matched by ID. Green shows new or changed parts and coral their earlier geometry or removed parts. Motion is phase-matched, not time-aligned. Overlay requires a common fixed datum and compatible transforms. Keep the same coordinate frame; the check cannot guarantee alignment. Deltas cover simple box sizes, cylinder diameter/height and linear travel. This is not a solid subtraction, clearance check or physical test.
