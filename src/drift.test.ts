import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findDrift } from './drift.ts';
import type { JsonValue } from './json.ts';
import type { ObjectShape, Shape } from './shape.ts';

const STRING: Shape = { kind: 'string' };
const NUMBER: Shape = { kind: 'number' };
const object = (fields: Record<string, Shape>): ObjectShape => ({ kind: 'object', fields });

/** `/users` has numeric ids, which is what a `ref` to it stands for. */
const ROUTES = [{ path: '/users', shape: object({ id: NUMBER }) }];

const POST = object({
    id: STRING,
    title: STRING,
    likes: NUMBER,
    draft: { kind: 'boolean' },
    removed: { kind: 'null' },
    status: { kind: 'union', options: ['open', 'done'].map((value) => ({ kind: 'literal', value })) },
    userId: { kind: 'ref', to: '/users' },
    author: object({ name: STRING }),
    tags: { kind: 'list', items: object({ label: STRING }) },
    anything: { kind: 'unknown' },
});

const MATCHING = {
    id: 'p1',
    title: 'Hi',
    likes: 3,
    draft: false,
    removed: null,
    status: 'done',
    userId: 7,
    author: { name: 'Ann' },
    tags: [{ label: 'a' }],
    anything: [1, 'x'],
};

/** The differences of a record that matches, except for the given fields. */
const drift = (fields: Record<string, JsonValue>, shape = POST) =>
    findDrift(shape, { ...MATCHING, ...fields }, ROUTES).map(
        ({ field, message, extra }) => `${field}: ${message}${extra ? ' (extra)' : ''}`,
    );

test('a record that fits the shape has no difference', () => {
    assert.deepEqual(drift({}), []);
});

test('a value of another type is reported with what was expected and what came', () => {
    assert.deepEqual(drift({ title: 5, likes: '3', draft: null, removed: 0 }), [
        'title: expected string, got number',
        'likes: expected number, got string',
        'draft: expected boolean, got null',
        'removed: expected null, got number',
    ]);
    assert.deepEqual(drift({ author: 'Ann', tags: {} }), [
        'author: expected an object, got string',
        'tags: expected a list, got an object',
    ]);
});

test('a nested field is named by its path, and the items of a list by []', () => {
    assert.deepEqual(drift({ author: { name: 1 }, tags: [{ label: 'a' }, { label: 2 }] }), [
        'author.name: expected string, got number',
        'tags[].label: expected string, got number',
    ]);
});

test('a missing field is a difference, and a field the model lacks is an extra', () => {
    const { title: _, ...withoutTitle } = MATCHING;
    assert.deepEqual(findDrift(POST, { ...withoutTitle, likes: 3, born: '2020', author: { name: 'Ann', age: 4 } }, ROUTES), [
        { field: 'title', message: 'missing', extra: false },
        { field: 'author.age', message: 'not in the model', extra: true },
        { field: 'born', message: 'not in the model', extra: true },
    ]);
});

test('a choice accepts any of its values, and reports all of them otherwise', () => {
    assert.deepEqual(drift({ status: 'open' }), []);
    assert.deepEqual(drift({ status: 'closed' }), ['status: expected "open" | "done", got string']);
});

test('a reference is compared with the id of the route it points at', () => {
    assert.deepEqual(drift({ userId: 'u1' }), ['userId: expected number, got string']);
    // A route that is not known has ids of any kind.
    assert.deepEqual(findDrift({ kind: 'ref', to: '/nope' }, 'u1', ROUTES), []);
});

test('a value fits a union when it fits one option, extras aside', () => {
    const shape: Shape = { kind: 'union', options: [object({ a: STRING }), { kind: 'null' }] };
    assert.deepEqual(findDrift(shape, null, ROUTES), []);
    assert.deepEqual(findDrift(shape, { a: 'x', b: 1 }, ROUTES), [{ field: 'b', message: 'not in the model', extra: true }]);
    assert.deepEqual(findDrift(shape, 5, ROUTES), [{ field: '', message: 'expected an object | null, got number', extra: false }]);
});
