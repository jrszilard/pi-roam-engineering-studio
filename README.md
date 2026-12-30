# Engineering Studio

I built Engineering Studio to help me design my own 3D components. Getting an LLM to generate a first model was the easy part. The challenge was turning a rough idea into a working part without losing track of what we’d learned along the way.

**Why did we move that stop? Did it fix the binding? What should we try next?**

Engineering Studio puts a shared design review beside your [Pi Roam](https://www.npmjs.com/package/@earendil-works/pi-roam) chat. Start with a sketch, inspect an STL, or ask your agent to build a moving model. Compare revisions, record why a change was made, and trace each test report back to the version you tried.

## Try one revision

1. In **Design → Tools → + New from chat**, choose **Try sample moving latch**. Play the motion and pause where the catch passes the guide.
2. Use **Mark** to pin the face you’re concerned about, or **Draw → Draw on part** to sketch and save a change.
3. Ask your agent: “Read my callout or saved drawing. Publish a revision of the same view with more clearance at the catch. Explain the tradeoff and leave the fit unverified.”
4. Compare the two versions in **Design**. Record what actually happened in **Bench**. Reopen **History** to see what led to the next revision.

## Install

Plugins run as trusted code. Review the source, then install `main` with Pi Roam running (tested on 1.12.0). The v0.1.0 release predates revision history.

```sh
pi-roam plugin install git:github.com/jrszilard/pi-roam-engineering-studio@main
```

In a session, choose **+ → Open Engineering Studio**. Create or select a Review. Sessions in a project can share its Review; outside a project, the Review belongs to the session.

**Before sharing:** authorized readers, including agents, can access saved work. Motion previews aren’t physical tests. The standalone plugin includes example handoffs only and cannot control a printer.

[Review guide & offline demo](docs/reviews.md) · [Scene format & revision history](docs/scenes.md) · [Full motion cycles](docs/cycles.md) · [Privacy & security](SECURITY.md) · [AGPL-3.0-only](LICENSE)
