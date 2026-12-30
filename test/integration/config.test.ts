import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import schema from '../../schemas/dummyapi.schema.json' with { type: 'json' };
import { CONFIG_FILE, CONFIG_VARIABLE, loadConfig } from '../../src/config.ts';
import { MAX_COUNT } from '../../src/issues.ts';
import { wordingOf } from '../../src/schema.ts';
import { issuePaths, issuesOf } from '../support/issues.ts';

/** A scratch directory holding the given files, as JSON unless they are text. It is removed after the test. */
function directory(t: TestContext, files: Record<string, unknown> = {}): string {
    const dir = mkdtempSync(join(tmpdir(), 'node-dummy-api-'));
    t.after(() => rmSync(dir, { recursive: true }));
    for (const [name, content] of Object.entries(files)) {
        writeFileSync(join(dir, name), typeof content === 'string' ? content : JSON.stringify(content));
    }
    return dir;
}

/** Load `config`, exactly as given, from the configuration file of a scratch directory. */
const loadFile = (t: TestContext, config: unknown, files: Record<string, unknown> = {}) =>
    loadConfig(directory(t, { [CONFIG_FILE]: config, ...files }), {});

/** Load the options of a configuration in the current format. */
const load = (t: TestContext, options: object, files: Record<string, unknown> = {}) =>
    loadFile(t, { format_version: 1, ...options }, files);

const ROUTES = [{ path: '/users', model: {} }];

test('without a file or a variable, the defaults of the schema apply', (t) => {
    const { source, seed, server, routes, query } = loadConfig(directory(t), {});
    assert.equal(source, 'default configuration');
    assert.equal(seed, undefined);
    assert.deepEqual(server, {
        host: 'localhost',
        port: 8080,
        prefix: '/api',
        authentication: { enabled: false, token: '' },
        security: { enabled: false, cert: '', key: '' },
    });
    assert.deepEqual(query, { page: '_page', limit: '_limit', sort: '_sort' });
    assert.deepEqual(
        routes.map(({ path, count }) => [path, count]),
        [['/users', 100]],
    );
});

test('the file in the directory wins over the variable, which is read when there is no file', (t) => {
    const env = { [CONFIG_VARIABLE]: JSON.stringify({ format_version: 1, seed: 2 }) };

    const fromFile = loadConfig(directory(t, { [CONFIG_FILE]: { format_version: 1, seed: 1 } }), env);
    assert.equal(fromFile.seed, 1);
    assert.ok(fromFile.source.includes(CONFIG_FILE));

    const fromVariable = loadConfig(directory(t), env);
    assert.equal(fromVariable.seed, 2);
    assert.ok(fromVariable.source.includes(CONFIG_VARIABLE));
});

test('a named file wins over the file in the directory and the variable', (t) => {
    const dir = directory(t, { [CONFIG_FILE]: { format_version: 1, seed: 1 }, 'other.json': { format_version: 1, seed: 3 } });
    const env = { [CONFIG_VARIABLE]: JSON.stringify({ format_version: 1, seed: 2 }) };

    const { seed, source } = loadConfig(dir, env, 'other.json');
    assert.equal(seed, 3);
    assert.ok(source.includes(join(dir, 'other.json')));
});

test('the paths in a named file start from its directory, not from the current one', (t) => {
    const dir = directory(t, {
        'api.json': {
            format_version: 1,
            server: { security: { enabled: true, cert: 'cert.pem', key: 'key.pem' } },
            api: { routes_path: 'routes.json' },
        },
        'routes.json': ROUTES,
        'cert.pem': 'certificate',
        'key.pem': 'key',
    });

    const { routes, server } = loadConfig(directory(t), {}, join(dir, 'api.json'));
    assert.deepEqual(
        routes.map(({ path }) => path),
        ['/users'],
    );
    assert.deepEqual(server.security, { enabled: true, cert: join(dir, 'cert.pem'), key: join(dir, 'key.pem') });
});

test('a named file that does not exist is refused, even next to a file that would be read', (t) => {
    const dir = directory(t, { [CONFIG_FILE]: { format_version: 1 } });
    assert.deepEqual(
        issuesOf(() => loadConfig(dir, {}, 'missing.json')),
        [{ path: join(dir, 'missing.json'), message: 'does not exist' }],
    );
});

test('an option that is left out keeps its default, next to the ones that are set', (t) => {
    const { server, query, routes } = load(t, {
        $schema: './node_modules/node-dummy-api/schemas/dummyapi.schema.json',
        server: { port: 3000, authentication: { enabled: true, token: 't0ken' } },
        api: {
            query: { limit: 'size' },
            routes: [
                { path: '/a', model: { n: 1 } },
                { path: '/shop/b-2', model: {}, count: 0, type: 'Item' },
            ],
        },
    });
    assert.deepEqual([server.host, server.port, server.prefix], ['localhost', 3000, '/api']);
    assert.deepEqual(server.authentication, { enabled: true, token: 't0ken' });
    assert.deepEqual(query, { page: '_page', limit: 'size', sort: '_sort' });
    assert.deepEqual(routes, [
        { path: '/a', model: { n: 1 }, count: 100 },
        { path: '/shop/b-2', model: {}, count: 0, type: 'Item' },
    ]);
});

test('routes may live in a file of their own, found from the directory', (t) => {
    const { routes, query } = load(
        t,
        { api: { routes_path: 'routes.json', query: { sort: 'order' } } },
        {
            'routes.json': [
                { path: '/tags', model: {}, count: MAX_COUNT },
                { path: '/users', model: {} },
            ],
        },
    );
    assert.deepEqual(routes, [
        { path: '/tags', model: {}, count: MAX_COUNT },
        { path: '/users', model: {}, count: 100 },
    ]);
    assert.equal(query.sort, 'order');
});

test('the certificate and key of HTTPS are found from the directory', (t) => {
    const dir = directory(t, {
        [CONFIG_FILE]: { format_version: 1, server: { security: { enabled: true, cert: 'cert.pem', key: 'key.pem' } } },
        'cert.pem': 'certificate',
        'key.pem': 'key',
    });
    assert.deepEqual(loadConfig(dir, {}).server.security, { enabled: true, cert: join(dir, 'cert.pem'), key: join(dir, 'key.pem') });
});

test('a configuration says which format it is written in, and only a known one is read', (t) => {
    assert.deepEqual(
        issuesOf(() => loadFile(t, { seed: 1 })),
        [{ path: 'format_version', message: 'is required' }],
    );
    for (const version of [2, '1', 0]) {
        assert.deepEqual(
            issuesOf(() => loadFile(t, { format_version: version })),
            [{ path: 'format_version', message: 'must be 1' }],
        );
    }
});

const BAD_ROUTES = [
    'text',
    { path: 'users', model: {} },
    { path: '/users/:id', model: {} },
    { path: '/a' },
    { path: '/b', model: {}, count: MAX_COUNT + 1 },
    { path: '/c', model: {}, type: '1x' },
];
const BAD_ROUTE_PATHS = [
    'api.routes[0]',
    'api.routes[1].path',
    'api.routes[2].path',
    'api.routes[3].model',
    'api.routes[4].count',
    'api.routes[5].type',
];

const refused: [name: string, options: object, paths: string[], files?: Record<string, unknown>][] = [
    [
        'an option that does not exist',
        { nope: 1, server: { prt: 1 }, api: { extra: 1, routes: [{ ...ROUTES[0], nope: 1 }] } },
        ['nope', 'server.prt', 'api.extra', 'api.routes[0].nope'],
    ],
    [
        'a value of the wrong type',
        { seed: -1, server: { port: '80', host: 1, authentication: 'on' }, api: { query: { sort: 1, page: '' } } },
        ['seed', 'server.port', 'server.host', 'server.authentication', 'api.query.sort', 'api.query.page'],
    ],
    [
        'a port, a prefix or a token that cannot be used',
        { server: { port: 70_000, prefix: 'api', authentication: { token: 'a b' } } },
        ['server.port', 'server.prefix', 'server.authentication.token'],
    ],
    ['authentication without a token', { server: { authentication: { enabled: true } } }, ['server.authentication.token']],
    [
        'HTTPS without its certificate and key files',
        { server: { security: { enabled: true, cert: 'missing.pem' } } },
        ['server.security.cert', 'server.security.key'],
    ],
    ['query parameters that share a name', { api: { query: { page: 'x', limit: 'x' } } }, ['api.query']],
    ['both routes and a routes file', { api: { routes: ROUTES, routes_path: 'routes.json' } }, ['api']],
    ['a routes file that cannot be read', { api: { routes_path: 'missing.json' } }, ['api.routes_path']],
    ['no routes at all', { api: { routes: [] } }, ['api.routes']],
    ['a route without a usable path, model, count or type', { api: { routes: BAD_ROUTES } }, BAD_ROUTE_PATHS],
    ['a route in a routes file that is no better', { api: { routes_path: 'routes.json' } }, BAD_ROUTE_PATHS, { 'routes.json': BAD_ROUTES }],
    [
        'a path that another route has taken',
        { api: { routes: [...ROUTES, { path: '/tags', model: {} }, ...ROUTES] } },
        ['api.routes[2].path'],
    ],
];

for (const [name, options, paths, files] of refused) {
    test(`${name} is refused, at its place in the configuration`, (t) => {
        assert.deepEqual(issuePaths(() => load(t, options, files)).sort(), [...paths].sort());
    });
}

test('a source that is not a JSON object is refused, whether file or variable', (t) => {
    const fromVariable = (text: string) => issuesOf(() => loadConfig(directory(t), { [CONFIG_VARIABLE]: text }));
    for (const issues of [issuesOf(() => loadFile(t, '{ not json')), fromVariable('{ not json')]) {
        assert.match(issues[0]?.message ?? '', /^is not valid JSON/);
    }
    for (const issues of [issuesOf(() => loadFile(t, [1])), fromVariable('"text"')]) {
        assert.deepEqual(
            issues.map(({ message }) => message),
            ['must be an object'],
        );
    }
});

test('a number out of range is told the bounds its rule has', (t) => {
    assert.deepEqual(
        issuesOf(() => load(t, { seed: -1, server: { port: 70_000 } })),
        [
            { path: 'seed', message: 'must be 0 or more' },
            { path: 'server.port', message: 'must be from 0 to 65535' },
        ],
    );
    // No option has only an upper bound, so the wording is held on its own.
    assert.equal(wordingOf('maximum', { maximum: 5 }), 'must be 5 or less');
});

test('the schema allows a route as many records as a list in a model', () => {
    assert.equal(schema.properties.api.properties.routes.items.properties.count.maximum, MAX_COUNT);
});
