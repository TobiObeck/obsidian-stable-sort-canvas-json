"use strict";

/** @type {readonly string[]} */
const KEY_PRIORITY = ["id", "type", "x", "y", "width", "height", "color"];

/**
 * Rebuild objects with keys in KEY_PRIORITY order, remaining keys alphabetical.
 * Array order is preserved (nodes/edges are sorted by id beforehand).
 * @param {unknown} value
 * @returns {unknown}
 */
function sortKeys(value) {
	if (Array.isArray(value)) return value.map(sortKeys);
	if (value !== null && typeof value === "object") {
		const keys = Object.keys(/** @type {object} */ (value));
		const ordered = [
			...KEY_PRIORITY.filter((k) => keys.includes(k)),
			...keys.filter((k) => !KEY_PRIORITY.includes(k)).sort(),
		];
		/** @type {Record<string, unknown>} */
		const out = {};
		for (const k of ordered) {
			out[k] = sortKeys(/** @type {Record<string, unknown>} */ (value)[k]);
		}
		return out;
	}
	return value;
}

/**
 * @param {unknown} a
 * @param {unknown} b
 */
function byId(a, b) {
	/** @param {any} v */
	const id = (v) => String(v?.id ?? "");
	return id(a).localeCompare(id(b), "en");
}

/**
 * Serialize in Obsidian's native canvas format: LF, tab indent, one compact
 * line per node/edge, no trailing newline. Top level keeps nodes, edges order;
 * any other top-level keys follow alphabetically, compact on one line.
 * @param {Record<string, unknown>} data
 * @returns {string}
 */
function serialize(data) {
	const arrayKeys = ["nodes", "edges"].filter((k) => Array.isArray(data[k]));
	const otherKeys = Object.keys(data)
		.filter((k) => !arrayKeys.includes(k))
		.sort();

	const entries = [];
	for (const k of arrayKeys) {
		const items = /** @type {unknown[]} */ (data[k]).map(sortKeys);
		if (items.length === 0) {
			entries.push(`\t${JSON.stringify(k)}:[]`);
		} else {
			const lines = items.map(
				(item, i) => `\t\t${JSON.stringify(item)}${i < items.length - 1 ? "," : ""}`,
			);
			entries.push(`\t${JSON.stringify(k)}:[\n${lines.join("\n")}\n\t]`);
		}
	}
	for (const k of otherKeys) {
		entries.push(`\t${JSON.stringify(k)}:${JSON.stringify(sortKeys(data[k]))}`);
	}

	if (entries.length === 0) return "{}";
	return `{\n${entries.join(",\n")}\n}`;
}

/**
 * Parse raw canvas JSON, sort nodes/edges by id and all keys deterministically,
 * and re-serialize in Obsidian's native format. Throws on invalid input.
 * Idempotent: sortCanvas(sortCanvas(x)) === sortCanvas(x).
 * @param {string} raw
 * @returns {string}
 */
function sortCanvas(raw) {
	const data = JSON.parse(raw);
	if (data === null || typeof data !== "object" || Array.isArray(data)) {
		throw new Error("canvas root must be an object");
	}
	if (Array.isArray(data.nodes)) data.nodes.sort(byId);
	if (Array.isArray(data.edges)) data.edges.sort(byId);
	return serialize(data);
}

module.exports = { sortCanvas, sortKeys, byId };
