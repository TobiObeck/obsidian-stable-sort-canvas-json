import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate as delay } from 'node:timers/promises';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import { sortCanvas } from '../dist/generated/sortCanvas.mjs';

function createHarness() {
	class TFile {
		constructor(path) {
			this.path = path;
			this.extension = path.split('.').pop();
		}
	}
	const notices = [];
	class Notice {
		constructor(message) { notices.push(message); }
	}
	class Plugin {
		constructor(app) { this.app = app; }
		registerEvent(event) { this.event = event; }
		addCommand(command) { this.command = command; }
	}
	const exports = {};
	const module = { exports };
	const code = readFileSync(new URL('../main.js', import.meta.url), 'utf8');
	runInNewContext(code, {
		module,
		exports,
		require: (name) => {
			assert.equal(name, 'obsidian');
			return { TFile, Notice, Plugin };
		},
		console,
	});
	let listener;
	let contents = '';
	let active = null;
	let processCount = 0;
	let gate;
	let beforeProcess;
	const app = {
		workspace: { getActiveFile: () => active },
		vault: {
			on: (name, callback) => {
				assert.equal(name, 'modify');
				listener = callback;
				return callback;
			},
			read: async () => contents,
			process: async (file, callback) => {
				processCount++;
				if (beforeProcess) beforeProcess();
				contents = callback(contents);
				listener(file);
				if (gate) await gate;
				return contents;
			},
		},
	};
	const plugin = new module.exports.default(app);
	plugin.onload();
	return {
		TFile, notices, plugin,
		modify: (file, text) => { contents = text; listener(file); },
		activate: (file) => { active = file; },
		get contents() { return contents; },
		get processCount() { return processCount; },
		block: (promise) => { gate = promise; },
		beforeProcess: (callback) => { beforeProcess = callback; },
	};
}

async function waitFor(predicate) {
	for (let i = 0; i < 100; i++) {
		if (predicate()) return;
		await delay();
	}
	assert.fail('Timed out waiting for plugin');
}

test('sorts canvas modifications, ignores other files and exposes the command only for canvases', async () => {
	const h = createHarness();
	const canvas = new h.TFile('test.canvas');
	const note = new h.TFile('note.md');
	const raw = '{"nodes":[{"id":"b"},{"id":"a"}]}';
	h.modify(note, raw);
	await delay();
	assert.equal(h.processCount, 0);
	assert.equal(h.plugin.command.checkCallback(true), false);
	h.activate(canvas);
	assert.equal(h.plugin.command.checkCallback(true), true);
	assert.equal(h.processCount, 0);
	h.modify(canvas, raw);
	await waitFor(() => h.processCount === 1 && h.contents === sortCanvas(raw));
	await delay();
	assert.equal(h.processCount, 1);
	assert.equal(h.plugin.command.checkCallback(false), true);
	await delay();
	assert.equal(h.processCount, 1);
});

test('rechecks changes arriving while a sort is in flight', async () => {
	const h = createHarness();
	const canvas = new h.TFile('test.canvas');
	let release;
	h.block(new Promise((resolve) => { release = resolve; }));
	h.modify(canvas, '{"nodes":[{"id":"b"},{"id":"a"}]}');
	await waitFor(() => h.processCount === 1);
	const later = '{"nodes":[{"id":"d"},{"id":"c"}]}';
	h.modify(canvas, later);
	h.block(undefined);
	release();
	await waitFor(() => h.contents === sortCanvas(later));
	assert.equal(h.processCount, 2);
});

test('sorts the latest content if the file changes between reading and processing', async () => {
	const h = createHarness();
	const canvas = new h.TFile('test.canvas');
	const latest = '{"nodes":[{"id":"d","text":"new edit"},{"id":"c"}]}';
	h.beforeProcess(() => {
		h.beforeProcess(undefined);
		h.modify(canvas, latest);
	});
	h.modify(canvas, '{"nodes":[{"id":"b"},{"id":"a"}]}');
	await waitFor(() => h.contents === sortCanvas(latest));
	await delay();
	assert.equal(h.processCount, 1);
});

test('leaves invalid JSON untouched and throttles repeated notices', async () => {
	const h = createHarness();
	const canvas = new h.TFile('bad.canvas');
	h.modify(canvas, '{');
	await waitFor(() => h.notices.length === 1);
	h.modify(canvas, '{');
	await delay();
	assert.equal(h.contents, '{');
	assert.equal(h.processCount, 0);
	assert.equal(h.notices.length, 1);
});
