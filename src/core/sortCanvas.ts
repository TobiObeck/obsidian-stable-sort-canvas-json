import { serialize } from './serialize';
import { byId } from './sortKeys';
import { isJsonObject, type JsonValue } from './types';

export class InvalidCanvasError extends Error {}

export function sortCanvas(raw: string): string {
	const data: JsonValue = JSON.parse(raw) as JsonValue;
	if (!isJsonObject(data)) {
		throw new InvalidCanvasError('Canvas root must be an object');
	}
	if (Array.isArray(data.nodes)) data.nodes.sort(byId);
	if (Array.isArray(data.edges)) data.edges.sort(byId);
	return serialize(data);
}
