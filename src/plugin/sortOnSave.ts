import { Notice, TFile, type App } from 'obsidian';
import { InvalidCanvasError, sortCanvas } from '../core/sortCanvas';

const NOTICE_INTERVAL_MS = 30_000;

export class CanvasSorter {
	private readonly pending = new Map<string, boolean>();
	private readonly lastNotice = new Map<string, number>();

	constructor(private readonly app: App) {}

	request(file: TFile): void {
		if (this.pending.has(file.path)) {
			this.pending.set(file.path, true);
			return;
		}
		this.pending.set(file.path, false);
		void this.run(file);
	}

	private async run(file: TFile): Promise<void> {
		const path = file.path;
		try {
			do {
				this.pending.set(path, false);
				const current = await this.app.vault.read(file);
				if (sortCanvas(current) !== current) {
					await this.app.vault.process(file, (latest) => sortCanvas(latest));
				}
				this.lastNotice.delete(path);
			} while (this.pending.get(path));
		} catch (error) {
			if (error instanceof SyntaxError || error instanceof InvalidCanvasError) {
				const now = Date.now();
				const last = this.lastNotice.get(path);
				if (last === undefined || now - last >= NOTICE_INTERVAL_MS) {
					new Notice(`Could not sort ${path}: invalid canvas JSON.`);
					this.lastNotice.set(path, now);
				}
			} else {
				console.error(`Could not sort canvas ${path}:`, error);
				new Notice(`Could not sort ${path}. See the console for details.`);
			}
		} finally {
			const retry = this.pending.get(path);
			this.pending.delete(path);
			if (retry) this.request(file);
		}
	}
}

export function isCanvasFile(file: unknown): file is TFile {
	return file instanceof TFile && file.extension === 'canvas';
}
