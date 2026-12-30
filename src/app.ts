import { randomUUID } from 'node:crypto';
import { type Context, Hono } from 'hono';
import { bearerAuth } from 'hono/bearer-auth';
import { cors } from 'hono/cors';
import type { Config } from './config.ts';
import { isObject } from './issues.ts';
import type { Entity, JsonRecord, JsonValue } from './json.ts';
import { hasValue, QueryError, queryRecords } from './query.ts';
import type { ServerConfig } from './schema.ts';
import type { Store } from './store.ts';

export interface AppOptions {
    readonly server: Pick<ServerConfig, 'prefix' | 'authentication'>;
    readonly query: Config['query'];
}

const TOTAL_HEADER = 'X-Total-Count';

/** Requests change the store in place. */
export function createApp({ server, query }: AppOptions, store: Store): Hono {
    const app = new Hono().basePath(server.prefix);
    // CORS first: a preflight request carries no credentials.
    app.use(cors({ exposeHeaders: [TOTAL_HEADER] }));
    if (server.authentication.enabled) {
        app.use(bearerAuth({ token: server.authentication.token }));
    }
    app.notFound((c) => c.json({ error: 'Not found' }, 404));

    const list = (c: Context, records: readonly Entity[]) => {
        try {
            const params = new URL(c.req.url).searchParams;
            const { items, total } = queryRecords(records, params, query);
            c.header(TOTAL_HEADER, String(total));
            return c.json(items);
        } catch (error) {
            if (!(error instanceof QueryError)) throw error;
            return c.json({ error: error.message }, 400);
        }
    };

    for (const [path, records] of store.records) {
        // Ids can be numbers when the model defines them; URLs carry strings.
        const indexOf = (id: string) => records.findIndex((record) => String(record.id) === id);

        app.get(path, (c) => list(c, records));

        app.get(`${path}/:id`, (c) => {
            const record = records[indexOf(c.req.param('id'))];
            return record ? c.json(record) : c.notFound();
        });

        app.post(path, async (c) => {
            const body = await readRecord(c);
            if (!body) return invalidBody(c);
            const record = { ...body, id: body.id ?? randomUUID() };
            if (indexOf(String(record.id)) !== -1) {
                return c.json({ error: `The id ${record.id} is already in use` }, 409);
            }
            records.push(record);
            return c.json(record, 201);
        });

        app.put(`${path}/:id`, async (c) => {
            const index = indexOf(c.req.param('id'));
            const current = records[index];
            if (!current) return c.notFound();
            const body = await readRecord(c);
            if (!body) return invalidBody(c);
            const record = { ...body, id: current.id };
            records[index] = record;
            return c.json(record);
        });

        app.delete(`${path}/:id`, (c) => {
            const index = indexOf(c.req.param('id'));
            const [removed] = index === -1 ? [] : records.splice(index, 1);
            return removed ? c.json(removed) : c.notFound();
        });

        // The records of other routes that reference a record of this one, as in `/users/:id/posts`.
        for (const { from, to, fields } of store.relations) {
            if (to !== path) continue;
            const children = store.records.get(from) ?? [];
            app.get(`${path}/:id${from}`, (c) => {
                const id = c.req.param('id');
                if (indexOf(id) === -1) return c.notFound();
                const related = children.filter((child) => fields.some((field) => hasValue(child, field, [id])));
                return list(c, related);
            });
        }
    }
    return app;
}

async function readRecord(c: Context): Promise<JsonRecord | undefined> {
    const body = await c.req.json<JsonValue>().catch(() => undefined);
    return isObject(body) ? body : undefined;
}

function invalidBody(c: Context) {
    return c.json({ error: 'The request body must be a JSON object' }, 400);
}
