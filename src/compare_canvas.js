"use strict";

/**
 * Compare sync-conflict canvas files against the main canvas file.
 *
 * - Normalizes every file with sort-canvas-json/sort.js (stable key/entry order)
 * - Diffs nodes & edges by id
 * - Writes DIFF_REPORT.md
 * - Writes edited_<conflictfile>.canvas: a minimal canvas containing ONLY the
 *   items unique to / different from the main file (new = green "4",
 *   modified = yellow "3", edges kept only if both endpoints are included)
 *
 * Usage: node compare_canvas.js
 */

const fs = require("fs");
const path = require("path");
const { sortKeys } = require("../sort-canvas-json/sort.js");

const DIR = __dirname;
const MAIN = path.join(DIR, "!!goals_2026_Q4.canvas");

const COLOR_NEW = "4"; // green
const COLOR_MODIFIED = "3"; // yellow

const POSITION_KEYS = new Set(["x", "y", "width", "height"]);

/** @returns {string[]} conflict file paths, sorted oldest -> newest */
function findConflictFiles() {
	return fs
		.readdirSync(DIR)
		.filter((f) => f.includes(".sync-conflict-") && f.endsWith(".canvas"))
		.sort()
		.map((f) => path.join(DIR, f));
}

function loadCanvas(file) {
	const data = JSON.parse(fs.readFileSync(file, "utf8"));
	return {
		nodes: Array.isArray(data.nodes) ? data.nodes : [],
		edges: Array.isArray(data.edges) ? data.edges : [],
	};
}

function byId(items) {
	const map = new Map();
	for (const it of items) map.set(String(it.id), it);
	return map;
}

/** Canonical JSON of a value with sorted keys, for equality checks. */
function canon(value) {
	return JSON.stringify(sortKeys(value));
}

/** Field-level diff between two objects. */
function fieldDiff(a, b) {
	const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
	const diffs = [];
	for (const k of keys) {
		if (k === "id") continue;
		const av = canon(a[k]);
		const bv = canon(b[k]);
		if (av !== bv) diffs.push({ key: k, main: a[k], conflict: b[k] });
	}
	return diffs;
}

function shortText(node, max = 60) {
	const t = node.text ?? node.label ?? node.file ?? node.url ?? "";
	const s = String(t).replace(/\s+/g, " ").trim();
	return s.length > max ? s.slice(0, max) + "…" : s;
}

function nodeLabel(node) {
	return `[${node.type}] ${shortText(node)}`;
}

function mdValue(v) {
	if (v === undefined) return "_(absent)_";
	const s = typeof v === "string" ? v : JSON.stringify(sortKeys(v));
	const escaped = s.replace(/\|/g, "\\|");
	if (escaped.includes("\n")) {
		return "<pre>" + escaped.replace(/&/g, "&amp;").replace(/</g, "&lt;") + "</pre>";
	}
	return "`" + escaped.replace(/`/g, "\\`") + "`";
}

function serializeCanvas(nodes, edges) {
	// Obsidian-native-ish: sorted keys, one compact line per item, tab indent, LF
	const items = (arr) =>
		arr
			.map((it) => "\t\t" + JSON.stringify(sortKeys(it)))
			.join(",\n");
	const parts = [];
	parts.push(`\t"nodes":[\n${items(nodes)}\n\t]`);
	parts.push(edges.length ? `\t"edges":[\n${items(edges)}\n\t]` : `\t"edges":[]`);
	return "{\n" + parts.join(",\n") + "\n}";
}

function compare(conflictPath) {
	const main = loadCanvas(MAIN);
	const conf = loadCanvas(conflictPath);

	const mainNodes = byId(main.nodes);
	const confNodes = byId(conf.nodes);
	const mainEdges = byId(main.edges);
	const confEdges = byId(conf.edges);

	const result = {
		file: path.basename(conflictPath),
		newNodes: [], // only in conflict
		removedNodes: [], // only in main (deleted in conflict OR added to main later)
		modifiedNodes: [], // in both, different
		movedOnlyNodes: [], // in both, only x/y/width/height differ
		newEdges: [],
		removedEdges: [],
		modifiedEdges: [],
		counts: {
			mainNodes: main.nodes.length,
			mainEdges: main.edges.length,
			confNodes: conf.nodes.length,
			confEdges: conf.edges.length,
		},
	};

	for (const [id, node] of confNodes) {
		if (!mainNodes.has(id)) {
			result.newNodes.push(node);
			continue;
		}
		const m = mainNodes.get(id);
		if (canon(m) === canon(node)) continue;
		const diffs = fieldDiff(m, node);
		const movedOnly = diffs.every((d) => POSITION_KEYS.has(d.key));
		if (movedOnly) {
			result.movedOnlyNodes.push({ main: m, conflict: node, diffs });
		} else {
			result.modifiedNodes.push({ main: m, conflict: node, diffs });
		}
	}

	for (const [id, node] of mainNodes) {
		if (!confNodes.has(id)) result.removedNodes.push(node);
	}

	for (const [id, edge] of confEdges) {
		if (!mainEdges.has(id)) {
			result.newEdges.push(edge);
			continue;
		}
		const m = mainEdges.get(id);
		if (canon(m) !== canon(edge)) {
			result.modifiedEdges.push({ main: m, conflict: edge, diffs: fieldDiff(m, edge) });
		}
	}
	for (const [id, edge] of mainEdges) {
		if (!confEdges.has(id)) result.removedEdges.push(edge);
	}

	return result;
}

/** Build minimal canvas: only new/modified nodes (+ edges fully inside that set). */
function buildMinimalCanvas(r, confPath) {
	const conf = loadCanvas(confPath);
	const includeIds = new Set([
		...r.newNodes.map((n) => String(n.id)),
		...r.modifiedNodes.map((n) => String(n.conflict.id)),
	]);

	const nodes = conf.nodes
		.filter((n) => includeIds.has(String(n.id)))
		.map((n) => {
			const isNew = r.newNodes.some((x) => String(x.id) === String(n.id));
			return { ...n, color: isNew ? COLOR_NEW : COLOR_MODIFIED };
		});

	const edges = conf.edges.filter(
		(e) => includeIds.has(String(e.fromNode)) && includeIds.has(String(e.toNode)),
	);

	// Annotate modified nodes' new content is kept as-is; add nothing else so it
	// renders cleanly in Obsidian.
	const outPath = path.join(DIR, "edited_" + path.basename(confPath));
	fs.writeFileSync(outPath, serializeCanvas(nodes, edges), "utf8");
	return { outPath, nodeCount: nodes.length, edgeCount: edges.length };
}

function reportSection(r, minimal) {
	const L = [];
	L.push(`## ${r.file}`);
	L.push("");
	L.push(
		`Counts — main: ${r.counts.mainNodes} nodes / ${r.counts.mainEdges} edges · conflict: ${r.counts.confNodes} nodes / ${r.counts.confEdges} edges`,
	);
	L.push("");
	L.push(
		`**Summary:** ${r.newNodes.length} new nodes, ${r.modifiedNodes.length} modified nodes, ` +
			`${r.movedOnlyNodes.length} moved/resized-only nodes, ${r.removedNodes.length} nodes missing (present only in main), ` +
			`${r.newEdges.length} new edges, ${r.modifiedEdges.length} modified edges, ${r.removedEdges.length} edges missing.`,
	);
	L.push("");
	L.push(
		`Minimal diff canvas: \`${path.basename(minimal.outPath)}\` (${minimal.nodeCount} nodes, ${minimal.edgeCount} edges — green = new, yellow = modified).`,
	);
	L.push("");

	if (r.newNodes.length) {
		L.push(`### 🟢 New nodes (only in conflict file)`);
		L.push("");
		L.push("| id | node |");
		L.push("|----|------|");
		for (const n of r.newNodes) L.push(`| \`${n.id}\` | ${nodeLabel(n)} |`);
		L.push("");
	}

	if (r.modifiedNodes.length) {
		L.push(`### 🟡 Modified nodes (content differs)`);
		for (const { main, conflict, diffs } of r.modifiedNodes) {
			L.push("");
			L.push(`#### \`${main.id}\` — ${nodeLabel(main)}`);
			L.push("");
			L.push("| field | main | conflict |");
			L.push("|-------|------|----------|");
			for (const d of diffs) {
				L.push(`| ${d.key} | ${mdValue(d.main)} | ${mdValue(d.conflict)} |`);
			}
		}
		L.push("");
	}

	if (r.movedOnlyNodes.length) {
		L.push(`### ↔️ Moved/resized only (probably layout noise)`);
		L.push("");
		L.push("| id | node | main pos | conflict pos |");
		L.push("|----|------|----------|--------------|");
		for (const { main, conflict } of r.movedOnlyNodes) {
			L.push(
				`| \`${main.id}\` | ${shortText(main, 40)} | ${main.x},${main.y} ${main.width}×${main.height} | ${conflict.x},${conflict.y} ${conflict.width}×${conflict.height} |`,
			);
		}
		L.push("");
	}

	if (r.removedNodes.length) {
		L.push(`### ⚪ Nodes only in main (deleted in conflict, or added to main afterwards)`);
		L.push("");
		L.push("| id | node |");
		L.push("|----|------|");
		for (const n of r.removedNodes) L.push(`| \`${n.id}\` | ${nodeLabel(n)} |`);
		L.push("");
	}

	if (r.newEdges.length || r.modifiedEdges.length || r.removedEdges.length) {
		L.push(`### Edges`);
		L.push("");
		for (const e of r.newEdges)
			L.push(`- 🟢 new edge \`${e.id}\`: \`${e.fromNode}\` → \`${e.toNode}\`${e.label ? ` ("${e.label}")` : ""}`);
		for (const { main, conflict, diffs } of r.modifiedEdges)
			L.push(
				`- 🟡 modified edge \`${main.id}\`: ` + diffs.map((d) => `${d.key}: ${JSON.stringify(d.main)} → ${JSON.stringify(d.conflict)}`).join(", "),
			);
		for (const e of r.removedEdges)
			L.push(`- ⚪ edge only in main \`${e.id}\`: \`${e.fromNode}\` → \`${e.toNode}\``);
		L.push("");
	}

	return L.join("\n");
}

function main() {
	const conflicts = findConflictFiles();
	if (!conflicts.length) {
		console.log("No sync-conflict files found.");
		return;
	}
	console.log(`Main: ${path.basename(MAIN)}`);
	console.log(`Conflict files: ${conflicts.length}`);

	const sections = [];
	for (const c of conflicts) {
		const r = compare(c);
		const minimal = buildMinimalCanvas(r, c);
		sections.push(reportSection(r, minimal));
		console.log(
			`${r.file}: +${r.newNodes.length} new, ~${r.modifiedNodes.length} modified, ` +
				`↔${r.movedOnlyNodes.length} moved-only, -${r.removedNodes.length} only-in-main nodes | ` +
				`edges +${r.newEdges.length}/~${r.modifiedEdges.length}/-${r.removedEdges.length} ` +
				`-> ${path.basename(minimal.outPath)}`,
		);
	}

	const header = [
		"# Canvas sync-conflict diff report",
		"",
		`Main file: \`!!goals_2026_Q4.canvas\` (assumed latest).`,
		`Compared ${conflicts.length} sync-conflict files (oldest first).`,
		"",
		"Legend: 🟢 new (only in conflict) · 🟡 modified content · ↔️ position/size-only change · ⚪ only in main.",
		"",
		"For each conflict file an `edited_*.canvas` was generated containing ONLY the new/modified nodes",
		"(green = new, yellow = modified) at their original positions — open it in Obsidian next to the main canvas.",
		"",
		"---",
		"",
	].join("\n");

	fs.writeFileSync(path.join(DIR, "DIFF_REPORT.md"), header + sections.join("\n---\n\n"), "utf8");
	console.log("Wrote DIFF_REPORT.md");
}

main();
