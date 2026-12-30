import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkRoutes, hasDrift, type RouteReport, renderReports } from './check.ts';
import type { CompiledRoute } from './routes.ts';
import type { Shape } from './shape.ts';

const STRING: Shape = { kind: 'string' };

function route(path: string, fields: Record<string, Shape>): CompiledRoute {
    return { path, count: 1, generate: () => ({ id: '' }), shape: { kind: 'object', fields: { id: STRING, ...fields } } };
}

const USERS = route('/users', { name: STRING, tags: { kind: 'list', items: STRING } });
const POSTS = route('/posts', { title: STRING });
const OPTIONS = { baseUrl: 'https://real.test/v1', headers: {} };

/** A stand-in for the real API: answers by path, and keeps what it was asked. */
function realApi(answers: Record<string, () => Response>) {
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    const request: typeof fetch = async (url, init) => {
        calls.push({ url: String(url), init });
        const answer = answers[new URL(String(url)).pathname];
        return answer ? answer() : new Response('Not found', { status: 404 });
    };
    return { request, calls };
}

const problemOf = async (request: typeof fetch) => (await checkRoutes([USERS], OPTIONS, request))[0]?.problem;

test('each route is read once, from the base URL, with the given headers', async () => {
    const { request, calls } = realApi({});
    await checkRoutes([USERS, POSTS], { baseUrl: 'https://real.test/v1/', headers: { authorization: 'Bearer t' } }, request);

    assert.deepEqual(
        calls.map(({ url }) => url),
        ['https://real.test/v1/users', 'https://real.test/v1/posts'],
    );
    for (const { init } of calls) {
        assert.equal(init?.method, undefined, 'only GET requests are sent');
        assert.deepEqual(init?.headers, { accept: 'application/json', authorization: 'Bearer t' });
    }
});

test('each difference is reported once, with the number of records that show it', async () => {
    const { request } = realApi({
        '/v1/users': () =>
            Response.json([
                { id: 'a', name: 'Ann', tags: ['x'] },
                { id: 'b', name: 5, tags: [1, 2], age: 3 },
                { id: 'c', name: 6, tags: [] },
            ]),
    });

    assert.deepEqual(await checkRoutes([USERS], OPTIONS, request), [
        {
            path: '/users',
            url: 'https://real.test/v1/users',
            records: 3,
            drifts: [
                { field: 'name', message: 'expected string, got number', extra: false, records: 2 },
                { field: 'tags[]', message: 'expected string, got number', extra: false, records: 1 },
                { field: 'age', message: 'not in the model', extra: true, records: 1 },
            ],
        },
    ]);
});

test('a route that cannot be compared says why', async () => {
    const answers: [answer: () => Response, problem: string][] = [
        [() => new Response('', { status: 404 }), 'the answer was 404'],
        [() => new Response('<html>'), 'the answer is not JSON'],
        [() => Response.json([]), 'the list is empty'],
        [() => Response.json({ data: [], total: 0 }), 'expected a list of records, got an object with the keys data, total'],
        [() => Response.json('text'), 'expected a list of records, got string'],
    ];
    for (const [answer, problem] of answers) {
        assert.equal(await problemOf(realApi({ '/v1/users': answer }).request), problem);
    }
});

test('a request that fails says how, and one that times out says after how long', async () => {
    const refused = new TypeError('fetch failed', { cause: new Error('connect ECONNREFUSED 127.0.0.1:80') });
    assert.equal(await problemOf(() => Promise.reject(refused)), 'fetch failed: connect ECONNREFUSED 127.0.0.1:80');

    const timeout = new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    assert.equal(await problemOf(() => Promise.reject(timeout)), 'no answer within 10 seconds');
});

const MATCHES: RouteReport = { path: '/tags', url: 'https://real.test/tags', records: 2, drifts: [] };
const EXTRA: RouteReport = {
    path: '/users',
    url: 'https://real.test/users',
    records: 5,
    drifts: [{ field: 'age', message: 'not in the model', extra: true, records: 5 }],
};
const DIFFERS: RouteReport = {
    path: '/posts',
    url: 'https://real.test/posts',
    records: 20,
    drifts: [{ field: 'title', message: 'missing', extra: false, records: 7 }],
};
const UNREADABLE: RouteReport = { path: '/logs', url: 'https://real.test/logs', problem: 'the answer was 500', records: 0, drifts: [] };

test('a route drifts when it differs or cannot be compared, and for an extra field only when strict', () => {
    assert.deepEqual(
        [MATCHES, EXTRA, DIFFERS, UNREADABLE].map((report) => [hasDrift(report, false), hasDrift(report, true)]),
        [
            [false, false],
            [false, true],
            [true, true],
            [true, true],
        ],
    );
});

test('the report lists each route with its differences, and ends with a verdict', () => {
    assert.equal(
        renderReports([MATCHES, EXTRA, DIFFERS, UNREADABLE], false),
        `/tags  https://real.test/tags  2 records
  matches the model

/users  https://real.test/users  5 records
  note: age: not in the model (5 of 5 records)
  matches the model

/posts  https://real.test/posts  20 records
  title: missing (7 of 20 records)

/logs  https://real.test/logs
  cannot compare: the answer was 500

2 of 4 routes differ from the model or could not be compared.`,
    );
    assert.equal(
        renderReports([MATCHES], false),
        '/tags  https://real.test/tags  2 records\n  matches the model\n\nAll 1 routes match the model.',
    );
});

test('a strict report counts an extra field as a difference', () => {
    assert.equal(
        renderReports([EXTRA], true),
        '/users  https://real.test/users  5 records\n  age: not in the model (5 of 5 records)\n\n1 of 1 routes differ from the model or could not be compared.',
    );
});
