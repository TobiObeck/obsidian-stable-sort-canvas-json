import { isJsonObject, type JsonObject, type JsonValue } from './types';

const KEY_PRIORITY = ['id', 'type', 'x', 'y', 'width', 'height', 'color'];

export function sortKeys(value: JsonValue): JsonValue {
	if (Array.isArray(value)) return value.map(sortKeys);
	if (!isJsonObject(value)) return value;

	const keys = Object.keys(value);
	const ordered = [
		...KEY_PRIORITY.filter((key) => keys.includes(key)),
		...keys.filter((key) => !KEY_PRIORITY.includes(key)).sort(),
	];
	const result: JsonObject = Object.create(null) as JsonObject;
	for (const key of ordered) {
		const item = value[key];
		if (item !== undefined) result[key] = sortKeys(item);
	}
	return result;
}

export function byId(a: JsonValue, b: JsonValue): number {
	const id = (value: JsonValue): string => {
		const item = isJsonObject(value) ? value.id : undefined;
		if (item === null || item === undefined) return '';
		return typeof item === 'object' ? JSON.stringify(item) : String(item);
	};
	const left = id(a);
	const right = id(b);
	return left < right ? -1 : left > right ? 1 : 0;
}
