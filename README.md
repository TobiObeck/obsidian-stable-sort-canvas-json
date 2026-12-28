# Stable Sort Canvas JSON

Sort canvas nodes, edges, and object keys deterministically to make Git and
sync diffs easier to read. The first sort of a canvas may produce a large
one-time diff.

**Back up your canvases before enabling the plugin.** This version sorts nodes
by ID, which can change the stacking order of overlapping nodes and groups.
Preserving stacking order is planned for a later milestone.

## Install

Requires Obsidian 1.1.0 or later. Run `npm install` and `npm run build`, then
place `main.js` and `manifest.json` in
`<vault>/.obsidian/plugins/stable-sort-canvas-json/`. Reload Obsidian and enable
the plugin in **Settings → Community plugins**.

The plugin sorts a canvas after a modify event. You can also use **Sort current
canvas file** from the command palette. Invalid canvas JSON is left unchanged;
a notice reports the error.

Obsidian writes the original file before the plugin can rewrite it, so sync
tools may briefly see the unsorted version. External file arrival and the
interaction with an open canvas view depend on Obsidian and sync behavior:
verify them in a test vault before relying on them.

## CLI

Run `npm run build:cli`, then use Node.js:

```text
node dist/cli.mjs path/to/file.canvas
node dist/cli.mjs path/to/folder
node dist/cli.mjs
```

The last command processes the current directory. Folder processing is
non-recursive. Each canvas is written beside the original with an `output_`
prefix; existing files with that prefix are skipped as inputs. An existing
output file for a non-prefixed input is overwritten. Invalid files are skipped
and cause a non-zero exit status.

## Development and testing

Run `npm test` for core, CLI, and mocked plugin integration tests, and
`npm run lint` for linting. For manual testing, use a separate vault with
copies of your canvases:

1. Enable the plugin, create and save a canvas with nodes and edges, then check
   its JSON and reopen it in Obsidian.
2. Save again and confirm that the sorted JSON does not change. Check the sort
   command and verify how overlapping nodes appear.
3. Test invalid JSON, concurrent edits, an open canvas, and externally synced
   files. Check Obsidian's developer console for errors or repeated writes.

The automated tests use mocks and do not replace testing inside Obsidian,
especially for open-view, sync, and mobile behavior.
