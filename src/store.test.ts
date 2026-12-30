import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fakeGenerators } from '../test/support/generators.ts';
import { createStore } from './store.ts';

const route = (path: string, count: number, model: Record<string, unknown>) => ({ path, count, model });
const records = (store: { records: ReadonlyMap<string, unknown[]> }, path: string) => store.records.get(path) ?? [];

test('each route gets as many records as its count, in the order of the configuration', () => {
    const store = createStore({ routes: [route('/users', 3, { name: '{{person.firstName}}' }), route('/empty', 0, {})] }, fakeGenerators());
    assert.deepEqual([...store.records.keys()], ['/users', '/empty']);
    assert.deepEqual(records(store, '/users'), [
        { id: 'id-1', name: 'Ann' },
        { id: 'id-2', name: 'Ann' },
        { id: 'id-3', name: 'Ann' },
    ]);
    assert.deepEqual(records(store, '/empty'), []);
});

test('a reference holds the id of a record, even when its route comes later in the configuration', () => {
    const store = createStore(
        { routes: [route('/posts', 2, { userId: "{{ref('/users')}}" }), route('/users', 2, { id: '{{number.int(7)}}' })] },
        fakeGenerators(),
    );
    assert.deepEqual(
        records(store, '/posts').map((post) => (post as { userId: unknown }).userId),
        [7, 7],
    );
});

test('a route that references itself points each record at an earlier one, and the first at none', () => {
    const store = createStore({ routes: [route('/users', 3, { managerId: "{{ref('/users')}}" })] }, fakeGenerators());
    assert.deepEqual(records(store, '/users'), [
        { id: 'id-1', managerId: null },
        { id: 'id-2', managerId: 'id-1' },
        { id: 'id-3', managerId: 'id-2' },
    ]);
});

test('a reference to a route without records is null', () => {
    const store = createStore({ routes: [route('/posts', 1, { userId: "{{ref('/users')}}" }), route('/users', 0, {})] }, fakeGenerators());
    assert.deepEqual(records(store, '/posts'), [{ id: 'id-1', userId: null }]);
});

test('relations name every field that references a route, once for each pair of routes', () => {
    const store = createStore(
        {
            routes: [
                route('/users', 1, { managerId: "{{ref('/users')}}" }),
                route('/posts', 1, {
                    authorId: "{{ref('/users')}}",
                    meta: { editorIds: ["{{ref('/users')}}", 2] },
                    tagId: "{{ref('/tags')}}",
                }),
                route('/tags', 1, {}),
            ],
        },
        fakeGenerators(),
    );
    assert.deepEqual(store.relations, [
        { from: '/users', to: '/users', fields: ['managerId'] },
        { from: '/posts', to: '/users', fields: ['authorId', 'meta.editorIds'] },
        { from: '/posts', to: '/tags', fields: ['tagId'] },
    ]);
});

test('a seed is handed to the generators before anything is generated, and only when set', () => {
    const seeded = fakeGenerators();
    createStore({ routes: [route('/users', 1, {})], seed: 7 }, seeded);
    assert.deepEqual(seeded.seeds, [7]);

    const unseeded = fakeGenerators();
    createStore({ routes: [route('/users', 1, {})] }, unseeded);
    assert.deepEqual(unseeded.seeds, []);
});
