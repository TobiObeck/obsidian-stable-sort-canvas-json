# Plan: Stable Sort Canvas JSON

Implementation note: the installed folder is `stable-sort-canvas-json`, matching
the existing manifest and community plugin IDs. Those IDs are retained. The
current Node runtime is 22, so tests use JavaScript with the existing esbuild
tool instead of relying on Node 24 type stripping. Milestone 1 intentionally
does not preserve the stacking order of overlapping nodes.

Goal: a deterministic canvas serializer so a tiny canvas change produces a tiny git diff and easier merge conflicts. Shipped as a shared core, a standalone Node CLI, and an Obsidian plugin.

## Findings from the existing material

- `src/compare_canvas.js` has **no sorting logic of its own**. It `require`s `sort.js` (only its `sortKeys`). Everything in it is one-off conflict reporting (`DIFF_REPORT.md`, `edited_*.canvas`, hardcoded `!!goals_2026_Q4.canvas`). Nothing in it is worth keeping, so Step 0 deletes it.
- The foundation is now in `src/` (identical copies of `E:\git_backup\cleanup\sort-canvas-json\`):
  - `src/sort.js` is the pure core: key priority `id,type,x,y,width,height,color`, the rest alphabetical, `nodes`/`edges` sorted by id, and a serializer for Obsidian's native layout (tab indent, one compact line per node/edge, LF, no trailing newline). It is idempotent. Exports `sortCanvas`, `sortKeys`, `byId`.
  - `src/main.js` is a prototype plugin: `vault.on('modify')`, an in-flight guard, `vault.process`, and a "sort current file" command.
  - Both get ported to TypeScript and the `.js` originals removed once the ports are verified against them.
- `E:\git_backup\sort_canvas.mjs` is the original CLI. It processes a file or folder and writes `output_<name>`. It uses plain alphabetical keys and `JSON.stringify(…, 2)`, so the core's serializer replaces it.
- The repo scaffold is the Obsidian sample plugin (esbuild, `tsc`, eslint with `eslint-plugin-obsidianmd`, `src/main.ts` and `src/settings.ts` still sample code, `package.json` still named `obsidian-sample-plugin`). Node is v24.3.0.
- The installed folder, `manifest.json`, and `.obsidian/community-plugins.json` all use `stable-sort-canvas-json`.

## Target layout

```
src/
  core/                    # pure TS, NO obsidian / node imports (mobile + CLI safe)
    sortCanvas.ts          # sortCanvas(raw: string): string  (parse → sort → serialize)
    sortKeys.ts            # key priority + recursive key ordering
    serialize.ts           # Obsidian native byte format
    types.ts               # loose JSON Canvas types (unknown extra props preserved)
  cli/
    cli.ts                 # node entry: args, fs, output naming
  plugin/
    main.ts                # lifecycle only
    sortOnSave.ts          # modify hook + in-flight guard + vault.process
    commands.ts            # "Sort current canvas file"
tests/
  core/*.test.ts
  fixtures/                # small hand-made canvases
```

Boundary rule: `core/` imports nothing platform-specific. `cli/` and `plugin/` import only `core/`.

## Decisions (answered)

- Keep the existing folder and plugin ID `stable-sort-canvas-json`.
- Node order in Milestone 1: plain sort by id (z-order is not preserved). Overlap-aware ordering is Milestone 2.
- Plugin hook: `modify` event + `vault.process`.
- Tests: `node:test` (no new dependency).
- CLI: file/folder argument, `output_` prefix output as before. No extra flags.
- Edges sorted by id; key priority `id,type,x,y,width,height,color`, rest alphabetical.
- Id comparison: plain code-unit comparison (`a < b`), not `localeCompare`/`Intl.Collator`. It is defined by the JS spec, so every runtime (Electron, Node, mobile WebViews) produces the same order, and it is about 4× faster (8 ms vs 32 ms for 20,000 ids). For Obsidian's hex ids the order is identical to the old `localeCompare("en")` result.
- Manifest id `stable-sort-canvas-json` (matches the installed folder), display name `Stable Sort Canvas JSON` (no "Obsidian"). Notices and command names don't repeat the plugin name.

## Milestone 1 — Core + CLI + plugin (plain id sort)

Steps 0–2 below. Known interim trade-off: nodes are sorted purely by id, so the stacking (z-order) of overlapping nodes is not preserved until Milestone 2.

### Step 0: cleanup

Delete `src/compare_canvas.js`. Remove the sample code (`SampleModal`, ribbon icon, settings tab, sample `settings.ts`). Make `package.json` (name, description) and `manifest.json` consistent. Retain the matching manifest and community-plugin IDs.

### Step 1: TypeScript core
- Port `sort.js` to `src/core/*.ts` in strict mode. Replace JSDoc `any` with a `JsonValue` type. Don't assume a closed set of canvas properties: unknown keys and unknown top-level keys are preserved and sorted, so unknown properties are never dropped.
- Replace `localeCompare(…, "en")` in `byId` with a code-unit comparison (`a < b ? -1 : a > b ? 1 : 0`), see Decisions. Add a test with mixed-case/punctuation ids to pin the code-unit order.
- Handle duplicate ids with a stable tie-break (keep the original relative order, since `Array.prototype.sort` is stable). Throw a clear error on non-object root.
- Tests with `node:test`, run via `node --test` (Node 24 strips TS types natively; fall back to `tsx` only if imports need it). Cases:
  - idempotency: `sort(sort(x)) === sort(x)`
  - content preserved: deep-equal modulo ordering
  - native format byte checks (tab, LF, no trailing newline, empty `nodes`/`edges`)
  - key priority for node types text/file/link/group and edges
  - unknown properties preserved
  - invalid JSON throws
  - input order shuffled gives identical output
  - byte-compare against one real native Obsidian-written canvas, sanitized
- `npm run lint` and `tsc --noEmit` must pass.

### Step 2a: CLI

`src/cli/cli.ts`, bundled with the existing esbuild setup to `dist/cli.mjs` (`npm run build:cli`). Behavior carried over unchanged from `sort_canvas.mjs`:
- arg: a file, a folder, or nothing (cwd). A folder means its `*.canvas` files, non-recursive.
- output is written to `<dir>/output_<name>`; files already starting with `output_` are skipped.
- invalid JSON: `[skip]` message, other files continue, non-zero exit at the end.
- no reporting/diff logic.

Acceptance: running the CLI on real canvases gives byte-identical output to the old `src/sort.js`. The code-unit sort only deviates for non-hex ids. Running it on its own output changes nothing.

### Step 2b: Obsidian plugin

On top of `core/`. `main.ts` stays lifecycle-only.

- Hook: `registerEvent(vault.on('modify', …))`, filter `TFile` with `extension === 'canvas'`, then `vault.process(file, current => sortCanvas(current))`. Return `current` unchanged if the content is already sorted, so no extra write happens. A per-path in-flight `Set` stops re-entrancy. Because sorting is idempotent, the loop terminates after one extra pass.
- Invalid JSON: leave the file untouched and show a transient `Notice` (throttled per file so it doesn't spam while the user edits).
- Command: "Sort current canvas file" via `checkCallback`, only offered when the active file is a canvas.
- No settings tab in this milestone (least complexity). A toggle is possible later.
- Build with the existing esbuild (`src/main.ts`, CJS, `obsidian` external). Mobile-safe: no Node imports in the plugin bundle.
- `README.md`: purpose, install, the one-time first-save diff, the CLI usage.

Known limits to verify manually (can't be unit-tested):
1. `modify` fires **after** Obsidian writes, so a sync tool could momentarily see the unsorted file before the sorted rewrite (two writes per save).
2. An open canvas view keeps its own in-memory state. Verify that the view neither reverts our rewrite nor ends up in a save/modify ping-pong. Also verify that externally dropped files (Syncthing) and conflict files get sorted on arrival (desktop only).
3. Verify that the sorted, rewritten file reloads correctly in the open canvas.

## Milestone 2 — Overlap-aware node order (preserve z-order where it matters)

Canvas array order is z-order, so sorting purely by id can change which of two overlapping nodes is drawn on top. Goal: nodes are sorted by id in general, but the relative order of nodes that **actually overlap** is preserved.

Approach (out of scope for Milestone 1):
- Overlap = the rectangles (`x`, `y`, `width`, `height`) of two nodes intersect with a non-zero area. Group containment counts as overlap, so groups stay below their children.
- Build a constraint graph: for every overlapping pair, an edge from the earlier to the later node in the **input** order.
- Emit nodes by a topological sort (Kahn's algorithm) that always picks the lowest id among the available nodes. Non-overlapping nodes are therefore ordered by id; overlapping ones keep their input order.
- Idempotent: the output order satisfies the same constraints, so re-sorting gives the same result. Pairwise checks are O(n²), which is fine for a few thousand nodes; use a sweep/grid if it becomes slow.
- Tests: overlapping pair keeps order regardless of ids, group-before-children, transitive chains, non-overlapping shuffle gives identical output, idempotency.
- Open detail to decide then: whether touching edges count as overlap, and whether edges' order is affected (no, edges are drawn below nodes and are still sorted by id).
