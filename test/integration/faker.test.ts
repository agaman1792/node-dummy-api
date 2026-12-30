import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { faker } from '@faker-js/faker/locale/en';
import { loadConfig } from '../../src/config.ts';
import { compileModel } from '../../src/model.ts';
import { createStore } from '../../src/store.ts';
import { issuesOf } from '../support/issues.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

test('faker receives the arguments of an expression, and its values keep their types as JSON', () => {
    const { generate, shape } = compileModel(
        {
            exact: '{{number.int(min: 5, max: 5)}}',
            price: '{{number.float(min: 1, max: 2, fractionDigits: 2)}}',
            ok: '{{datatype.boolean}}',
            at: "{{date.past(refDate: '2026-01-01T00:00:00Z')}}",
            size: "{{helpers.arrayElement(['s', 'm'])}}",
            picks: "{{helpers.arrayElements(['a', 'b', 'c'], 2)}}",
        },
        { faker },
    );
    const { id, exact, price, ok, at, size, picks } = generate();

    assert.match(String(id), UUID);
    assert.equal(exact, 5);
    assert.ok(typeof price === 'number' && price >= 1 && price <= 2 && Number(price.toFixed(2)) === price);
    assert.equal(typeof ok, 'boolean');
    assert.ok(typeof at === 'string' && new Date(at).toISOString() === at && at < '2026-01-01');
    assert.ok(size === 's' || size === 'm');
    assert.ok(Array.isArray(picks) && picks.length === 2 && picks.every((pick) => ['a', 'b', 'c'].includes(String(pick))));
    assert.deepEqual(shape.kind === 'object' && [shape.fields.exact, shape.fields.ok, shape.fields.at], [
        { kind: 'number' },
        { kind: 'boolean' },
        { kind: 'string' },
    ]);
});

test('a key or arguments that faker does not accept are refused when the model compiles', () => {
    const issues = issuesOf(() => compileModel({ old: '{{name.firstName}}', range: '{{number.int(min: 5, max: 1)}}' }, { faker }));
    assert.deepEqual(
        issues.map(({ path }) => path),
        ['model.old', 'model.range'],
    );
    assert.match(issues[0]?.message ?? '', /^unknown key "name\.firstName"/);
    assert.match(issues[1]?.message ?? '', /^"number\.int" failed: /);
});

test('the same seed generates the same records, and another seed other records', () => {
    const routes = [
        { path: '/users', count: 5, model: { name: '{{person.fullName}}', born: "{{date.past(refDate: '2026-01-01T00:00:00Z')}}" } },
        { path: '/posts', count: 20, model: { userId: "{{ref('/users')}}", title: '{{lorem.sentence}}' } },
    ];
    const generated = (seed: number) => [...createStore({ routes, seed }, faker).records];

    assert.deepEqual(generated(7), generated(7));
    assert.notDeepEqual(generated(7), generated(8));
});

test('references spread over the records of the route they point at', () => {
    const store = createStore(
        {
            seed: 1,
            routes: [
                { path: '/posts', count: 30, model: { userId: "{{ref('/users')}}" } },
                { path: '/users', count: 3, model: {} },
            ],
        },
        faker,
    );
    const users = new Set(store.records.get('/users')?.map(({ id }) => id));
    const referenced = new Set(store.records.get('/posts')?.map(({ userId }) => userId));

    assert.ok(referenced.size > 1, 'more than one user is referenced');
    assert.ok(referenced.isSubsetOf(users));
});

test('the default configuration generates its sample route with this faker', (t) => {
    const empty = mkdtempSync(join(tmpdir(), 'node-dummy-api-'));
    t.after(() => rmSync(empty, { recursive: true }));

    const { records } = createStore(loadConfig(empty, {}), faker);
    assert.deepEqual(
        [...records].map(([path, generated]) => [path, generated.length]),
        [['/users', 100]],
    );
});
