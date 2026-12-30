import assert from 'node:assert/strict';
import { test } from 'node:test';
import { literalOf, referencesIn, type Shape, shapeOf, union } from './shape.ts';

const STRING: Shape = { kind: 'string' };
const NUMBER: Shape = { kind: 'number' };

test('the shape of a value follows its structure', () => {
    assert.deepEqual(shapeOf({ name: 'Ann', age: 3, ok: true, none: null, tags: ['a', 'b'], mixed: ['a', 1], empty: [] }), {
        kind: 'object',
        fields: {
            name: STRING,
            age: NUMBER,
            ok: { kind: 'boolean' },
            none: { kind: 'null' },
            tags: { kind: 'list', items: STRING },
            mixed: { kind: 'list', items: { kind: 'union', options: [STRING, NUMBER] } },
            empty: { kind: 'list', items: { kind: 'unknown' } },
        },
    });
});

test('a union merges equal shapes and flattens the unions inside it', () => {
    assert.deepEqual(union([STRING, STRING]), STRING);
    assert.deepEqual(union([STRING, { kind: 'union', options: [NUMBER, STRING] }]), { kind: 'union', options: [STRING, NUMBER] });
    assert.deepEqual(union([]), { kind: 'unknown' });
});

test('a scalar has a literal shape, and anything else its structure', () => {
    assert.deepEqual(literalOf('s'), { kind: 'literal', value: 's' });
    assert.deepEqual(literalOf(['s']), { kind: 'list', items: STRING });
});

test('references are found at any depth, with the dotted path of their field', () => {
    const shape: Shape = {
        kind: 'object',
        fields: {
            name: STRING,
            userId: { kind: 'ref', to: '/users' },
            tagIds: { kind: 'list', items: { kind: 'ref', to: '/tags' } },
            author: { kind: 'object', fields: { id: { kind: 'union', options: [{ kind: 'ref', to: '/users' }, { kind: 'null' }] } } },
        },
    };
    assert.deepEqual(referencesIn(shape), [
        { field: 'userId', to: '/users' },
        { field: 'tagIds', to: '/tags' },
        { field: 'author.id', to: '/users' },
    ]);
});
