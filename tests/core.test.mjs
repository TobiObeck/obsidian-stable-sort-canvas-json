import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { sortCanvas } from '../dist/generated/sortCanvas.mjs';

test('sorts nodes and edges with code-unit ordering and stable duplicate IDs', () => {
	const input = {
		nodes: [
			{ id: 'a', text: 'first' },
			{ id: 'B' },
			{ id: 'a', text: 'second' },
			{ id: '!' },
			{ id: 'A' },
		],
		edges: [{ id: 'b' }, { id: 'a' }],
	};
	const result = JSON.parse(sortCanvas(JSON.stringify(input)));
	assert.deepEqual(result.nodes.map((node) => node.id), ['!', 'A', 'B', 'a', 'a']);
	assert.deepEqual(result.nodes.slice(-2).map((node) => node.text), ['first', 'second']);
	assert.deepEqual(result.edges.map((edge) => edge.id), ['a', 'b']);
});

test('preserves arbitrary nested properties and arrays including __proto__', () => {
	const raw = '{"extra":{"__proto__":{"b":2,"a":1},"arr":[3,1]},"nodes":[{"id":"a","__proto__":{"z":1},"unknown":{"b":2,"a":1}}],"edges":[]}';
	const result = JSON.parse(sortCanvas(raw));
	assert.deepEqual(result, JSON.parse(raw));
	assert.equal(Object.hasOwn(result.nodes[0], '__proto__'), true);
	assert.equal(Object.hasOwn(result.extra, '__proto__'), true);
});

test('uses native layout and property priorities across node types and edges', () => {
	const raw = JSON.stringify({
		nodes: [
			{ url: 'https://example.test', color: '1', height: 2, width: 3, y: 4, x: 5, type: 'link', id: 'c' },
			{ text: 'text', type: 'text', id: 'a' },
			{ file: 'note.md', type: 'file', id: 'b' },
			{ label: 'group', type: 'group', id: 'd' },
		],
		edges: [{ toNode: 'b', fromNode: 'a', id: 'e' }],
	});
	assert.equal(sortCanvas(raw), [
		'{',
		'\t"nodes":[',
		'\t\t{"id":"a","type":"text","text":"text"},',
		'\t\t{"id":"b","type":"file","file":"note.md"},',
		'\t\t{"id":"c","type":"link","x":5,"y":4,"width":3,"height":2,"color":"1","url":"https://example.test"},',
		'\t\t{"id":"d","type":"group","label":"group"}',
		'\t],',
		'\t"edges":[',
		'\t\t{"id":"e","fromNode":"a","toNode":"b"}',
		'\t]',
		'}',
	].join('\n'));
	assert.equal(sortCanvas('{"edges":[],"nodes":[]}'), '{\n\t"nodes":[],\n\t"edges":[]\n}');
	assert.equal(sortCanvas('{}'), '{}');
});

test('sorts an Obsidian-written fixture into the expected exact bytes', () => {
	const raw = readFileSync(new URL('./fixtures/native.canvas', import.meta.url), 'utf8');
	assert.equal(sortCanvas(raw), [
		'{',
		'\t"nodes":[',
		'\t\t{"id":"965686bdf78290e3","type":"text","x":-191,"y":-165,"width":250,"height":60,"text":"node 1"},',
		'\t\t{"id":"b1c9410b83c829db","type":"text","x":-125,"y":-30,"width":250,"height":60,"text":"node 2"}',
		'\t],',
		'\t"edges":[]',
		'}',
	].join('\n'));
});

test('is idempotent and produces equal output for shuffled unique IDs', () => {
	const nodes = [{ id: 'c', nested: { z: 1, a: 2 } }, { id: 'a' }, { id: 'b' }];
	const first = sortCanvas(JSON.stringify({ nodes, edges: [{ id: 'z' }, { id: 'x' }] }));
	const shuffled = sortCanvas(JSON.stringify({ edges: [{ id: 'x' }, { id: 'z' }], nodes: [...nodes].reverse() }));
	assert.equal(first, shuffled);
	assert.equal(sortCanvas(first), first);
});

test('rejects invalid JSON and non-object roots', () => {
	assert.throws(() => sortCanvas('{'), SyntaxError);
	for (const value of ['null', '[]', '"text"', '1', 'true']) {
		assert.throws(() => sortCanvas(value), /Canvas root must be an object/);
	}
});
