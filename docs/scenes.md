# A first moving assembly

Import [slider.scene.json](../examples/slider.scene.json) from **+ New from chat → Import scene JSON**. Drag to orbit, scroll to zoom, and use **Explode** to separate parts. Play the motion or drag the motion slider. With **Markup 3D** on, click a surface or drag a region. A saved callout records the part, motion phase, camera and coordinates, so it can follow a moving component.

## Authoring a scene

`workshop-scene/1` is plain JSON, not executable CAD. Coordinates are millimetres. Use a stable `id` and a human-readable `revision`. Replacing a scene with the same ID does not keep a revision history. Use another ID to compare versions. Keep part IDs stable to preserve markup associations.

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

- IDs use 1–40 letters, numbers, underscores or hyphens. Limit: 16 custom scenes per Review, 48 KiB per canonical scene, 40 parts per scene, 48 shapes per part.
- `boxes` use `[xmin, ymin, zmin, xmax, ymax, zmax]`. `shapes` can also describe cylinders and extruded polygons. STL meshes are viewer-only and are not interchangeable with this format.
- A part can translate or rotate about an axis and pivot. Set `parent` to another part's ID to inherit its motion. Parts share the same motion phase, from 0 to 1.
- Set `checks[].status` to `unknown` or `warn` for unverified claims. Studio displays the supplied values. It does not run a solver.

A chat agent with permission can call `publish-scene` with the JSON string in `sceneJson`. For example: “Read my 3D markups, move the stop 2 mm, and publish a second scene with a new ID. Leave clearance checks unknown.” Agent tools return summaries, not the full source geometry; provide a non-sensitive scene file if exact reconstruction matters.

For all fields and limits, see `makeScene` and `sceneRow` in [scene.js](../scene.js).
