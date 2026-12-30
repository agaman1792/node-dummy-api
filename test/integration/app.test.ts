import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from '../../src/app.ts';
import type { Entity } from '../../src/json.ts';
import type { Store } from '../../src/store.ts';

const QUERY = { page: '_page', limit: '_limit', sort: '_sort' };
const NOT_FOUND = { error: 'Not found' };

/** An application over a small store of its own, so a test may change it. */
function setup(server: { prefix?: string; token?: string } = {}) {
    const store: Store = {
        records: new Map<string, Entity[]>([
            [
                '/users',
                [
                    { id: 'u1', name: 'Bo' },
                    { id: 'u2', name: 'Al' },
                    { id: 3, name: 'Cy' },
                ],
            ],
            [
                '/posts',
                [
                    { id: 'p1', authorId: 'u1', editorId: 'u2' },
                    { id: 'p2', authorId: 'u2', editorId: 'u2' },
                    { id: 'p3', authorId: 'u2', editorId: 'u1' },
                ],
            ],
        ]),
        relations: [{ from: '/posts', to: '/users', fields: ['authorId', 'editorId'] }],
    };
    const authentication = { enabled: server.token !== undefined, token: server.token ?? '' };
    const app = createApp({ server: { prefix: server.prefix ?? '/api', authentication }, query: QUERY }, store);

    const send = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
        const response = await app.request(path, {
            method,
            headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
            ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
        });
        const json = response.headers.get('content-type')?.includes('json');
        return { status: response.status, headers: response.headers, body: json ? await response.json() : await response.text() };
    };
    return { send, users: () => store.records.get('/users') ?? [] };
}

test('a list returns the records of its route, with their number in a header', async () => {
    const { status, headers, body } = await setup().send('GET', '/api/users');
    assert.equal(status, 200);
    assert.equal(headers.get('X-Total-Count'), '3');
    assert.deepEqual(body, [
        { id: 'u1', name: 'Bo' },
        { id: 'u2', name: 'Al' },
        { id: 3, name: 'Cy' },
    ]);
});

test('a list follows its query, and answers 400 to one it cannot follow', async () => {
    const { send } = setup();
    const page = await send('GET', '/api/users?_sort=name&_limit=1');
    assert.deepEqual([page.body, page.headers.get('X-Total-Count')], [[{ id: 'u2', name: 'Al' }], '3']);

    const bad = await send('GET', '/api/users?_page=0');
    assert.deepEqual([bad.status, bad.body], [400, { error: '_page must be a whole number, 1 or more' }]);
});

test('a record is read by its id, text or number, and an unknown id is 404', async () => {
    const { send } = setup();
    assert.deepEqual((await send('GET', '/api/users/u2')).body, { id: 'u2', name: 'Al' });
    assert.deepEqual((await send('GET', '/api/users/3')).body, { id: 3, name: 'Cy' });

    const missing = await send('GET', '/api/users/nope');
    assert.deepEqual([missing.status, missing.body], [404, NOT_FOUND]);
});

test('POST stores the body, with a new id unless it brings one', async () => {
    const { send, users } = setup();
    const created = await send('POST', '/api/users', { name: 'Di' });
    assert.equal(created.status, 201);
    assert.match(created.body.id, /^[0-9a-f-]{36}$/);
    assert.deepEqual(users().at(-1), { name: 'Di', id: created.body.id });

    const own = await send('POST', '/api/users', { id: 'u9', name: 'Ed' });
    assert.deepEqual([own.status, own.body], [201, { id: 'u9', name: 'Ed' }]);
});

test('POST refuses an id that is taken, and a body that is not a JSON object', async () => {
    const { send, users } = setup();
    for (const id of ['u1', 3, '3']) {
        const taken = await send('POST', '/api/users', { id });
        assert.deepEqual([taken.status, taken.body], [409, { error: `The id ${id} is already in use` }]);
    }
    for (const body of ['[1]', '"text"', '{not json']) {
        const invalid = await send('POST', '/api/users', body);
        assert.deepEqual([invalid.status, invalid.body], [400, { error: 'The request body must be a JSON object' }]);
    }
    assert.equal(users().length, 3);
});

test('PUT replaces the record and keeps its id', async () => {
    const { send, users } = setup();
    const replaced = await send('PUT', '/api/users/u1', { id: 'other', age: 4 });
    assert.deepEqual([replaced.status, replaced.body], [200, { id: 'u1', age: 4 }]);
    assert.deepEqual(users()[0], { id: 'u1', age: 4 });

    assert.equal((await send('PUT', '/api/users/nope', {})).status, 404);
    assert.equal((await send('PUT', '/api/users/u1', '[1]')).status, 400);
});

test('DELETE removes the record and returns it', async () => {
    const { send, users } = setup();
    const removed = await send('DELETE', '/api/users/u1');
    assert.deepEqual([removed.status, removed.body], [200, { id: 'u1', name: 'Bo' }]);
    assert.deepEqual(
        users().map(({ id }) => id),
        ['u2', 3],
    );
    assert.equal((await send('DELETE', '/api/users/u1')).status, 404);
});

test('the records that reference a record, by any of their fields, are listed under it', async () => {
    const { send } = setup();
    const posts = await send('GET', '/api/users/u1/posts');
    assert.deepEqual(
        posts.body.map(({ id }: Entity) => id),
        ['p1', 'p3'],
    );

    const paged = await send('GET', '/api/users/u2/posts?_limit=1');
    assert.deepEqual([paged.body.length, paged.headers.get('X-Total-Count')], [1, '3']);

    assert.equal((await send('GET', '/api/users/nope/posts')).status, 404);
});

test('routes are served under the prefix only, and anything else is a JSON 404', async () => {
    const prefixed = await setup().send('GET', '/users');
    assert.deepEqual([prefixed.status, prefixed.body], [404, NOT_FOUND]);
    assert.equal((await setup({ prefix: '' }).send('GET', '/users')).status, 200);
    assert.equal((await setup({ prefix: '/v1/mock' }).send('GET', '/v1/mock/users/u1')).status, 200);
});

test('every origin may call the API and read the total', async () => {
    const { headers } = await setup().send('GET', '/api/users', undefined, { origin: 'http://localhost:5173' });
    assert.equal(headers.get('Access-Control-Allow-Origin'), '*');
    assert.equal(headers.get('Access-Control-Expose-Headers'), 'X-Total-Count');
});

test('with authentication, only a request with the token gets through', async () => {
    const { send } = setup({ token: 'secret-token' });
    assert.equal((await send('GET', '/api/users')).status, 401);
    assert.equal((await send('GET', '/api/users', undefined, { authorization: 'Bearer wrong' })).status, 401);
    assert.equal((await send('GET', '/api/users', undefined, { authorization: 'Bearer secret-token' })).status, 200);
});

test('a preflight request passes without the token, as browsers send none with it', async () => {
    const { send } = setup({ token: 'secret-token' });
    const preflight = await send('OPTIONS', '/api/users', undefined, {
        origin: 'http://localhost:5173',
        'access-control-request-method': 'POST',
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), '*');
});
