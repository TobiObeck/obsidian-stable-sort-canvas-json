import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { InvalidCanvasError, sortCanvas } from '../core/sortCanvas';

async function main(): Promise<void> {
	if (process.argv.length > 3) {
		throw new Error('Usage: node dist/cli.mjs [file-or-folder]');
	}
	const input = resolve(process.argv[2] ?? '.');
	const inputStat = await stat(input);
	const files = inputStat.isDirectory()
		? (await readdir(input, { withFileTypes: true }))
			.filter((entry) => entry.isFile() && entry.name.endsWith('.canvas'))
			.map((entry) => join(input, entry.name))
			.sort()
		: [input];
	let failed = false;

	for (const file of files) {
		if (basename(file).startsWith('output_')) continue;
		if (!file.endsWith('.canvas')) {
			console.error(`[skip] ${file}: expected a .canvas file`);
			failed = true;
			continue;
		}
		try {
			const raw = await readFile(file, 'utf8');
			const sorted = sortCanvas(raw);
			const output = join(dirname(file), `output_${basename(file)}`);
			await writeFile(output, sorted, 'utf8');
			process.stdout.write(`[sorted] ${file} -> ${output}\n`);
		} catch (error) {
			const prefix = error instanceof SyntaxError || error instanceof InvalidCanvasError
				? '[skip]'
				: '[error]';
			console.error(`${prefix} ${file}:`, error);
			failed = true;
		}
	}
	if (failed) process.exitCode = 1;
}

main().catch((error: unknown) => {
	console.error('[error]', error);
	process.exitCode = 1;
});
