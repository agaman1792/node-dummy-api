import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { createApp } from '../../src/app.ts';
import type { ServerConfig } from '../../src/schema.ts';
import { startServer } from '../../src/server.ts';
import type { Store } from '../../src/store.ts';

const SERVER: ServerConfig = {
    host: 'localhost',
    port: 0, // any free port
    prefix: '/api',
    authentication: { enabled: false, token: '' },
    security: { enabled: false, cert: '', key: '' },
};
const QUERY = { page: '_page', limit: '_limit', sort: '_sort' };
const STORE: Store = { records: new Map([['/users', [{ id: 'a1' }]]]), relations: [] };

const app = () => createApp({ server: SERVER, query: QUERY }, STORE);

/** Start a server over one known record; it is closed after the test. */
async function start(t: TestContext, server: ServerConfig): Promise<number> {
    const running = await startServer(app(), server);
    t.after(() => running.close());
    return (running.address() as AddressInfo).port;
}

/** GET over a connection of its own, so closing the server never waits on it. */
function get(url: string, options: https.RequestOptions = {}): Promise<{ status: number | undefined; body: string }> {
    const client = url.startsWith('https') ? https : http;
    return new Promise((resolve, reject) => {
        client
            .get(url, { agent: false, ...options }, (response) => {
                let body = '';
                response.on('data', (chunk) => {
                    body += chunk;
                });
                response.on('end', () => resolve({ status: response.statusCode, body }));
            })
            .on('error', reject);
    });
}

function hasOpenssl(): boolean {
    try {
        execFileSync('openssl', ['version'], { stdio: 'ignore' });
        return true;
    } catch {
        return false;
    }
}

test('the server answers over HTTP on the configured host and port', async (t) => {
    const port = await start(t, SERVER);
    assert.deepEqual(await get(`http://localhost:${port}/api/users/a1`), { status: 200, body: '{"id":"a1"}' });
});

test('a port that is taken rejects the start with the system error', async (t) => {
    const port = await start(t, SERVER);
    await assert.rejects(startServer(app(), { ...SERVER, port }), { code: 'EADDRINUSE' });
});

test('the server answers over HTTPS with the configured certificate and key', {
    skip: hasOpenssl() ? false : 'openssl is needed to make a certificate',
}, async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'node-dummy-api-'));
    t.after(() => rmSync(dir, { recursive: true }));
    const [cert, key] = [join(dir, 'cert.pem'), join(dir, 'key.pem')];
    execFileSync(
        'openssl',
        [
            ...['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1'],
            ...['-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost'],
            ...['-keyout', key, '-out', cert],
        ],
        { stdio: 'ignore' },
    );

    const port = await start(t, { ...SERVER, security: { enabled: true, cert, key } });
    const response = await get(`https://localhost:${port}/api/users/a1`, { ca: readFileSync(cert) });
    assert.deepEqual(response, { status: 200, body: '{"id":"a1"}' });
});
