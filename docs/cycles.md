# Inspect a full motion cycle

In **Design → Tools → + New from chat**, choose **Try sample moving latch**. Press **Play**. Check that the gate lifts before the shuttle passes and stays up until it returns. Use the stage menu or arrows to jump, drag the slider to pause, or slow playback to ¼×. Click a detail to enlarge it. Draw and mark on the main model, not the read-only cutaways. They share the same motion, but the cutaways omit some parts. **Overlay** hides them.

An existing single stroke still plays back and forth. Studio cannot infer missing motion from endpoints. To extend a saved design, request a **new revision** with independent joint tracks. Ask for separate failure views ending at the first obstruction. A closed trajectory can repeat forwards with **Loop**; unequal endpoints disable Loop. These are authored positions, not a simulation of friction, contact, force or reliable operation.

## Writing a staged `workshop-scene/1`

This example uses the slider from [the scene guide](scenes.md). Replace the scene’s `motion` with:

```json
{
  "label":"Cycle", "cycle_s":8,
  "stages":[
    {"at":0, "label":"Advance"},
    {"at":40, "label":"Hold", "note":"Check the end face."},
    {"at":60, "label":"Return"}
  ],
  "details":[{"label":"End face", "view":"side", "center":[52,12,10], "span":34, "parts":["base","slider"]}]
}
```

Replace the moving part’s `motion` with:

```json
{"kind":"translate", "axis":[1,0,0], "keyframes":[[0,0],[40,32],[60,32],[100,0]]}
```

- Stages are chapter starts, not commands. Use 2–24 increasing times starting at 0. The timeline is 0–100%, starts at 0 by default, and runs forwards in 0.5–30 seconds. Labels and optional notes are plain text (64 and 180 UTF-8 bytes).
- Each track has 2–128 `[percent, value]` pairs from 0 through 100. Time increases in increments of 0.1% or more, to one decimal place. Values are mm for `translate`, degrees for `rotate` (include `pivot`); magnitude ≤10,000, rounded to hundredths. The range is derived from the track. Values interpolate linearly, including between chapters. Repeat values to hold. Joints without keys still use their linear ranges. Check intermediate poses, not just chapter boundaries.
- Up to three optional fixed cutaways: `top` (XY), `side` (XZ), `end` (YZ). `center` is a world point; `span` is the target width in mm (0.1–20,000), showing at least half that height. `parts` defaults to all parts. Hidden parts remain hidden. Details are not independent models or stored drawings.
- All consumers of a Review must support staged motion before you write it. Earlier builds do not understand the new tracks and may reject them or show only a linear range. Preserve original history. Never downgrade a shared Review to work around this.
