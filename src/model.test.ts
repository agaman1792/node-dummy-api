import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fakeGenerators } from '../test/support/generators.ts';
import { issuePaths, issuesOf } from '../test/support/issues.ts';
import { compileModel } from './model.ts';

const compile = (model: unknown) => compileModel(model, { faker: fakeGenerators() });

test('a model generates records shaped like itself', () => {
    const { generate, shape } = compile({
        name: '{{person.firstName}}',
        full: '{{person.firstName}} {{person.lastName}}, {{number.int(30)}}',
        age: '{{number.int(30)}}',
        unit: 'pcs',
        nested: { n: 5, ok: true, none: null, empty: [] },
        tags: ['{{person.lastName}}', 2],
    });

    assert.deepEqual(generate(), {
        id: 'id-1',
        name: 'Ann',
        full: 'Ann Lee, 30',
        age: 30,
        unit: 'pcs',
        nested: { n: 5, ok: true, none: null, empty: [] },
        tags: ['Lee', 'Lee'],
    });
    assert.deepEqual(shape, {
        kind: 'object',
        fields: {
            id: { kind: 'string' },
            name: { kind: 'string' },
            full: { kind: 'string' },
            age: { kind: 'number' },
            unit: { kind: 'string' },
            nested: {
                kind: 'object',
                fields: {
                    n: { kind: 'number' },
                    ok: { kind: 'boolean' },
                    none: { kind: 'null' },
                    empty: { kind: 'list', items: { kind: 'unknown' } },
                },
            },
            tags: { kind: 'list', items: { kind: 'string' } },
        },
    });
});

test('each record gets its own id, unless the model defines id', () => {
    const { generate } = compile({});
    assert.deepEqual([generate(), generate()], [{ id: 'id-1' }, { id: 'id-2' }]);

    const own = compile({ id: '{{number.int(9)}}' });
    assert.deepEqual(own.generate(), { id: 9 });
    assert.deepEqual(own.shape, { kind: 'object', fields: { id: { kind: 'number' } } });
});

test('a list without a count has 10 items, and a count may reach 10,000', () => {
    const { generate } = compile({ ten: ['x'], none: ['x', 0], most: ['x', 10_000] });
    const { ten, none, most } = generate();
    assert.deepEqual(ten, Array(10).fill('x'));
    assert.deepEqual(none, []);
    assert.ok(Array.isArray(most) && most.length === 10_000);
});

test('a model that is not an object is refused', () => {
    for (const model of [[], 'text', null]) {
        assert.deepEqual(
            issuesOf(() => compile(model)),
            [{ path: 'model', message: 'a model must be an object' }],
        );
    }
});

test('a list that is not [model] or [model, count] is refused, with the way to pick a value', () => {
    for (const list of [
        [1, 2, 3],
        ['x', -1],
        ['x', 1.5],
        ['x', '2'],
        ['x', 10_001],
        ['x', 1e300],
    ]) {
        const [issue, ...rest] = issuesOf(() => compile({ sizes: list }));
        assert.deepEqual(rest, []);
        assert.equal(issue?.path, 'model.sizes');
        assert.match(issue.message, /an array must be \[model\] or \[model, count\], with a count from 0 to 10000/);
        assert.ok(issue.message.includes(`use "{{helpers.arrayElement(${JSON.stringify(list)})}}"`));
    }
});

test('every invalid field is reported at once, each with its path', () => {
    const model = {
        id: '{{nope.id}}',
        a: '{{nope.method}}',
        b: { c: ['{{person.nope}}', 2] },
        d: 'Hi {{person.firstName',
        ok: '{{person.firstName}}',
    };
    assert.deepEqual(
        issuePaths(() => compile(model)),
        ['model.id', 'model.a', 'model.b.c[0]', 'model.d'],
    );
});

test('issues are reported under the path the model is given', () => {
    assert.deepEqual(
        issuePaths(() => compileModel({ a: '{{nope.x}}' }, { faker: fakeGenerators() }, 'api.routes[2].model')),
        ['api.routes[2].model.a'],
    );
});
