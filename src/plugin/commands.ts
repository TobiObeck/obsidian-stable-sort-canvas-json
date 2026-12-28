import type { Plugin } from 'obsidian';
import { type CanvasSorter, isCanvasFile } from './sortOnSave';

export function registerCommands(plugin: Plugin, sorter: CanvasSorter): void {
	plugin.addCommand({
		id: 'sort-current-canvas',
		name: 'Sort current canvas file',
		checkCallback: (checking) => {
			const file = plugin.app.workspace.getActiveFile();
			if (!isCanvasFile(file)) return false;
			if (!checking) sorter.request(file);
			return true;
		},
	});
}
