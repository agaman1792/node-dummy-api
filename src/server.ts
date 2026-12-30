import { readFileSync } from 'node:fs';
import { createServer } from 'node:https';
import { type ServerType, serve } from '@hono/node-server';
import type { Hono } from 'hono';
import type { ServerConfig } from './schema.ts';

/** Resolves once the server accepts requests. */
export function startServer(app: Hono, { host, port, security }: ServerConfig): Promise<ServerType> {
    const tls = security.enabled
        ? { createServer, serverOptions: { cert: readFileSync(security.cert), key: readFileSync(security.key) } }
        : {};
    return new Promise((resolve, reject) => {
        const server = serve({ fetch: app.fetch, hostname: host, port, ...tls }, () => resolve(server));
        server.once('error', reject);
    });
}
