import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stripVTControlCharacters } from 'node:util';
import { banner } from './banner.ts';
import type { Config } from './config.ts';
import type { Store } from './store.ts';

const CONFIG: Config = {
    source: 'default configuration',
    server: {
        host: 'localhost',
        port: 8080,
        prefix: '/api',
        authentication: { enabled: false, token: '' },
        security: { enabled: false, cert: '', key: '' },
    },
    routes: [],
    query: { page: '_page', limit: '_limit', sort: '_sort' },
};

const STORE: Store = {
    records: new Map([
        ['/users', [{ id: 'u1' }, { id: 'u2' }]],
        ['/posts', []],
    ]),
    relations: [{ from: '/posts', to: '/users', fields: ['authorId', 'editorId'] }],
};

const PACKAGE = { version: '1.2.3', bugs: { url: 'https://issues.test' } };

/** The banner as plain text, whatever colours the terminal gets. */
const text = (config: Config) => stripVTControlCharacters(banner(config, STORE, PACKAGE));

test('the banner gives a URL to try for each route, and one line for each route nested under it', () => {
    assert.equal(
        text(CONFIG),
        `node-dummy-api 1.2.3
Using the default configuration
Base URL:       http://localhost:8080/api
Authentication: off

Endpoints (GET, POST, PUT, DELETE)
  /users (2 records)
    list: http://localhost:8080/api/users
    one:  http://localhost:8080/api/users/u1
    has:  http://localhost:8080/api/users/<id>/posts
  /posts (0 records)
    list: http://localhost:8080/api/posts

Report issues at https://issues.test
Press Ctrl+C to stop`,
    );
});

test('the banner follows the scheme and says how to authenticate, without the token', () => {
    const secured = text({
        ...CONFIG,
        server: {
            ...CONFIG.server,
            prefix: '',
            authentication: { enabled: true, token: 'secret-token' },
            security: { enabled: true, cert: 'cert.pem', key: 'key.pem' },
        },
    });
    assert.match(secured, /Base URL: {7}https:\/\/localhost:8080\n/);
    assert.match(secured, /Authentication: on, send "Authorization: Bearer <token>"\n/);
    assert.ok(!secured.includes('secret-token'));
});
