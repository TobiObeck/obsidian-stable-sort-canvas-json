import { Plugin } from 'obsidian';
import { registerCommands } from './plugin/commands';
import { CanvasSorter, isCanvasFile } from './plugin/sortOnSave';

export default class StableSortCanvasPlugin extends Plugin {
	onload(): void {
		const sorter = new CanvasSorter(this.app);
		this.registerEvent(this.app.vault.on('modify', (file) => {
			if (isCanvasFile(file)) sorter.request(file);
		}));
		registerCommands(this, sorter);
	}
}
