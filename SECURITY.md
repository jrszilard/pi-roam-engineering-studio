# What leaves the viewer?

Installing this repository does not install anyone else's review history or model configuration. Publishing a plugin and sharing a **review created with it** are separate actions.

- **Pi Roam reviews:** people and agents with read access can see stored content. Pins and comparison notes are append-only. Contributors can save scenes, markups and bench drafts. Participants with publishing rights, including agents, can append snapshots, organize labels and record advisory feedback. Original scenes and history, including quoted reports, are retained. Archive is not deletion. Do not record secrets.
- **Project scope:** sessions in a project can open the same project Review through their session permissions. The scoped tab does not move or copy older session items. The device may store the selected Review ID for each project or standalone session. A saved choice grants no access.
- **Chat:** the plugin supplies readable review IDs and record counts to the agent's context. It does not automatically include scene names, notes or files in that summary. Permitted tools can retrieve pins, comparison notes, scene summaries, full snapshot geometry, testing reports and evidence labels, source references, part names, check values, exact markup coordinates and bench drafts, including file names. The active provider may receive that data during a conversation even if you never press **Send markups to chat**. Other tools and the provider's retention policy are controlled separately by the host. Use the offline demo or a suitably isolated workspace for sensitive projects.
- **Handoffs:** the installed plugin serves only the bundled synthetic plate to the Pi owner. The last plate identifier is remembered separately from the design on this device. Picking a point does not send anything. **Ask in chat** shares the question, identifiers, selected part, coordinates, camera and layer reference with the session and its selected provider. Do not enter sensitive details. Copying a question puts that reference on the clipboard.
- **STL and JSON:** STL bytes are parsed in the browser, not uploaded to the Review store. Mesh labels and IDs are derived from file names. Saved markups may disclose identifiers and dimensions. Importing a scene JSON into a connected review saves the scene, including its geometry and any source reference. Archiving a scene does not retract previous callouts, exports or chat messages.
- **Testing:** the file picker records names and optional SHA-256 fingerprints, not photo or video bytes. Names, hashes, measurements and notes can identify a project. Leave attachments out if that matters.
- **Exports and clipboard:** inspect text, source references, names and geometry before sharing. Treat other people's notes and Markdown as untrusted input. A downloaded JSON or Markdown file is not anonymized.
- **Standalone demo:** uses embedded assets, no network requests or persistent Review store. The browser may retain downloads and clipboard contents.

The UI's routing simulator never dispatches a worker. There are no server-side folder scans, repository commands, printer operations or private knowledge-base connections in this edition. Pi Roam itself and other plugins can have broader access. Only install source you trust.

## Reporting an issue

Use GitHub's private vulnerability reporting option if available, or contact the maintainer privately before sending sensitive details. Never post credentials, private designs, transcripts or raw logs to a public issue. Use a minimal synthetic example instead.
