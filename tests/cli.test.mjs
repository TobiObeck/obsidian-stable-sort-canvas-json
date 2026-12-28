import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { sortCanvas } from '../dist/generated/sortCanvas.mjs';

const cli = fileURLToPath(new URL('../dist/cli.mjs', import.meta.url));

test('CLI processes a folder, skips output files and continues after invalid JSON', async (t) => {
	const dir = await mkdtemp(join(tmpdir(), 'canvas-sort-test-'));
	t.after(() => rm(dir, { recursive: true, force: true }));
	const raw = '{"nodes":[{"id":"b"},{"id":"a"}],"edges":[]}';
	await writeFile(join(dir, 'good.canvas'), raw);
	await writeFile(join(dir, 'bad.canvas'), '{');
	await writeFile(join(dir, 'output_keep.canvas'), 'untouched');
	await mkdir(join(dir, 'nested'));
	await writeFile(join(dir, 'nested', 'nested.canvas'), raw);

	const run = spawnSync(process.execPath, [cli, dir], { encoding: 'utf8' });
	assert.equal(run.status, 1);
	assert.match(run.stderr, /\[skip\].*bad\.canvas/);
	assert.equal(await readFile(join(dir, 'output_good.canvas'), 'utf8'), sortCanvas(raw));
	assert.equal(await readFile(join(dir, 'output_keep.canvas'), 'utf8'), 'untouched');
	await assert.rejects(readFile(join(dir, 'nested', 'output_nested.canvas')));

	const single = spawnSync(process.execPath, [cli, join(dir, 'output_good.canvas')], { encoding: 'utf8' });
	assert.equal(single.status, 0);
	await assert.rejects(readFile(join(dir, 'output_output_good.canvas')));
});

test('CLI accepts an individual file and defaults to the current directory', async (t) => {
	const dir = await mkdtemp(join(tmpdir(), 'canvas-sort-test-'));
	t.after(() => rm(dir, { recursive: true, force: true }));
	const file = join(dir, 'file.canvas');
	const raw = '{"nodes":[{"id":"b"},{"id":"a"}]}';
	await writeFile(file, raw);
	let run = spawnSync(process.execPath, [cli, file], { encoding: 'utf8' });
	assert.equal(run.status, 0, run.stderr);
	assert.equal(await readFile(join(dir, 'output_file.canvas'), 'utf8'), sortCanvas(raw));
	run = spawnSync(process.execPath, [cli], { cwd: dir, encoding: 'utf8' });
	assert.equal(run.status, 0, run.stderr);
	assert.equal(await readFile(join(dir, 'output_file.canvas'), 'utf8'), sortCanvas(raw));
});
