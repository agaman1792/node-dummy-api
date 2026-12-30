import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fakeGenerators } from '../test/support/generators.ts';
import { issuesOf } from '../test/support/issues.ts';
import { compileRoutes, generationOrder } from './routes.ts';

const route = (path: string, model: Record<string, unknown>) => ({ path, count: 2, model });
const paths = (routes: readonly { path: string }[]) => routes.map(({ path }) => path);

test('routes compile in the order of the configuration, keeping their options', () => {
    const [posts, users] = compileRoutes(
        [{ ...route('/posts', { userId: "{{ref('/users')}}" }), type: 'Post' }, route('/users', {})],
        fakeGenerators(),
    );
    assert.deepEqual([posts?.path, posts?.count, posts?.type], ['/posts', 2, 'Post']);
    assert.equal(users?.path, '/users');
    assert.deepEqual(posts?.shape, { kind: 'object', fields: { id: { kind: 'string' }, userId: { kind: 'ref', to: '/users' } } });
});

test('the issues of every model are reported together, under their route', () => {
    const routes = [route('/a', { x: '{{nope.x}}' }), route('/b', {}), route('/c', { y: "{{ref('/nope')}}" })];
    assert.deepEqual(
        issuesOf(() => compileRoutes(routes, fakeGenerators())).map(({ path }) => path),
        ['api.routes[0].model.x', 'api.routes[2].model.y'],
    );
});

test('a route generates after the routes it references', () => {
    const compiled = compileRoutes(
        [route('/comments', { postId: "{{ref('/posts')}}" }), route('/posts', { userId: "{{ref('/users')}}" }), route('/users', {})],
        fakeGenerators(),
    );
    assert.deepEqual(paths(generationOrder(compiled)), ['/users', '/posts', '/comments']);
});

test('a route may reference itself', () => {
    const compiled = compileRoutes([route('/users', { managerId: "{{ref('/users')}}" })], fakeGenerators());
    assert.deepEqual(paths(generationOrder(compiled)), ['/users']);
});

test('routes that reference each other in a circle are refused, naming the circle', () => {
    const routes = [route('/a', { b: "{{ref('/b')}}" }), route('/b', { c: "{{ref('/c')}}" }), route('/c', { a: "{{ref('/a')}}" })];
    assert.deepEqual(
        issuesOf(() => compileRoutes(routes, fakeGenerators())),
        [{ path: 'api.routes', message: 'references form a cycle: /a -> /b -> /c -> /a' }],
    );
});
