import { sortKeys } from './sortKeys';
import type { JsonObject, JsonValue } from './types';

export function serialize(data: JsonObject): string {
	const arrayKeys = ['nodes', 'edges'].filter((key) => Array.isArray(data[key]));
	const otherKeys = Object.keys(data)
		.filter((key) => !arrayKeys.includes(key))
		.sort();
	const entries: string[] = [];

	for (const key of arrayKeys) {
		const items = data[key];
		if (!Array.isArray(items)) continue;
		const lines = items.map((item: JsonValue) => `\t\t${JSON.stringify(sortKeys(item))}`);
		entries.push(lines.length
			? `\t${JSON.stringify(key)}:[\n${lines.join(',\n')}\n\t]`
			: `\t${JSON.stringify(key)}:[]`);
	}
	for (const key of otherKeys) {
		const value = data[key];
		if (value !== undefined) {
			entries.push(`\t${JSON.stringify(key)}:${JSON.stringify(sortKeys(value))}`);
		}
	}
	return entries.length ? `{\n${entries.join(',\n')}\n}` : '{}';
}
