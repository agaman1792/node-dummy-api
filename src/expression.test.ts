import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fakeGenerators } from '../test/support/generators.ts';
import { parseTemplate, resolveExpression, type Scope, TemplateError } from './expression.ts';
import type { JsonValue } from './json.ts';

const resolve = (key: string, args: JsonValue[] = [], scope: Partial<Scope> = {}) =>
    resolveExpression({ key, args }, { faker: fakeGenerators(), ...scope });

const refuses = (run: () => unknown, message: RegExp) =>
    assert.throws(run, (error) => error instanceof TemplateError && message.test(error.message));

test('a template splits into its text and its expressions', () => {
    assert.deepEqual(parseTemplate('Hi {{ person.firstName }}, {{number.int(min: 1, max: 5)}}!'), [
        'Hi ',
        { key: 'person.firstName', args: [] },
        ', ',
        { key: 'number.int', args: [{ min: 1, max: 5 }] },
        '!',
    ]);
    assert.deepEqual(parseTemplate('plain text'), ['plain text']);
});

test('a malformed template is refused with what is wrong', () => {
    refuses(() => parseTemplate('{{}}'), /expected a key after "\{\{"/);
    refuses(() => parseTemplate('{{a.b.c}}'), /"a\.b\.c" is not a key such as "module\.method"/);
    refuses(() => parseTemplate('{{person.firstName'), /"\{\{person\.firstName" is not closed with "\}\}"/);
    refuses(() => parseTemplate('{{number.int(abc)}}'), /the arguments of "number\.int" are not valid: expected a value/);
});

test('an expression calls its generator with the arguments, and tells the shape of the value', () => {
    const { generate, shape } = resolve('number.int', [50]);
    assert.equal(generate(), 50);
    assert.deepEqual(shape, { kind: 'number' });
    assert.deepEqual(resolve('person.firstName').shape, { kind: 'string' });
    assert.deepEqual(resolve('datatype.boolean').shape, { kind: 'boolean' });
});

test('a value that is not JSON is converted to one that is', () => {
    assert.equal(resolve('date.past').generate(), '2020-01-02T03:04:05.000Z');
    assert.equal(resolve('odd.big').generate(), '10');
    assert.equal(resolve('odd.nothing').generate(), null);
    assert.equal(resolve('odd.infinite').generate(), null);
    assert.deepEqual(resolve('odd.nested').generate(), { at: '1970-01-01T00:00:00.000Z', list: ['1'] });
});

test('a key that names no generator is refused, pointing at the documentation', () => {
    // Inherited members and the library's own methods are not generators.
    for (const key of ['nope.method', 'person.nope', 'person.toString', 'constructor.name', 'seed']) {
        refuses(() => resolve(key), new RegExp(`unknown key "${key}"; see https://fakerjs.dev/api/`));
    }
});

test('a generator that fails, or returns no data, is refused with the reason', () => {
    refuses(() => resolve('odd.fails'), /"odd\.fails" failed: boom/);
    refuses(() => resolve('odd.callback'), /"odd\.callback" failed: it returned a function/);
});

test('a choice among given values has exactly those values as its shape', () => {
    const choice = { kind: 'union', options: ['s', 'm'].map((value) => ({ kind: 'literal', value })) };
    assert.deepEqual(resolve('helpers.arrayElement', [['s', 'm']]).shape, choice);
    assert.deepEqual(resolve('helpers.arrayElements', [['s', 'm'], 1]).shape, { kind: 'list', items: choice });
});

test('ref gives the id of a record of the route, or null when it has none', () => {
    const routes = new Map([
        ['/users', [{ id: 'u1' }, { id: 'u2' }]],
        ['/empty', []],
    ]);
    const { generate, shape } = resolve('ref', ['/users'], { routes });
    assert.equal(generate(), 'u2');
    assert.deepEqual(shape, { kind: 'ref', to: '/users' });
    assert.equal(resolve('ref', ['/empty'], { routes }).generate(), null);
});

test('a ref to its own route may be null: the first record has none to point at', () => {
    const routes = new Map([['/users', []]]);
    assert.deepEqual(resolve('ref', ['/users'], { routes, route: '/users' }).shape, {
        kind: 'union',
        options: [{ kind: 'ref', to: '/users' }, { kind: 'null' }],
    });
});

test('a ref without exactly one known route is refused', () => {
    const routes = new Map([['/users', []]]);
    for (const args of [[], [5], ['/users', '/users']]) {
        refuses(() => resolve('ref', args, { routes }), /"ref" takes one route path/);
    }
    refuses(() => resolve('ref', ['/nope'], { routes }), /points at "\/nope", which is not a route; the routes are: \/users/);
    refuses(() => resolve('ref', ['/nope']), /the routes are: none/);
});
