import assert from 'node:assert/strict';
import { test } from 'node:test';
import { issuesOf } from '../test/support/issues.ts';
import type { CompiledRoute } from './routes.ts';
import type { Shape } from './shape.ts';
import { renderTypes } from './typescript.ts';

const STRING: Shape = { kind: 'string' };
const literals = (...values: (string | number)[]): Shape => ({
    kind: 'union',
    options: values.map((value) => ({ kind: 'literal', value })),
});

function route(path: string, fields: Record<string, Shape> = {}, type?: string): CompiledRoute {
    return { path, count: 1, generate: () => ({ id: '' }), shape: { kind: 'object', fields }, ...(type ? { type } : {}) };
}

const names = (routes: CompiledRoute[], singular = false) =>
    [...renderTypes(routes, { singular }).matchAll(/interface (\S+)/g)].map(([, name]) => name);

test('each route becomes an interface that spells out the shape of its records', () => {
    const routes = [
        route('/users', {
            id: STRING,
            age: { kind: 'number' },
            admin: { kind: 'boolean' },
            nothing: { kind: 'null' },
            anything: { kind: 'unknown' },
            size: literals('s', 'm'),
            managerId: { kind: 'union', options: [{ kind: 'ref', to: '/users' }, { kind: 'null' }] },
            tags: { kind: 'list', items: STRING },
            picks: { kind: 'list', items: literals('a', 1) },
            address: { kind: 'object', fields: { city: STRING, 'zip-code': STRING } },
            empty: { kind: 'object', fields: {} },
        }),
        route('/posts', { id: { kind: 'number' }, userId: { kind: 'ref', to: '/users' } }),
    ];

    assert.equal(
        renderTypes(routes, { singular: false }),
        `/** A record of \`/users\`. */
export interface Users {
  id: string;
  age: number;
  admin: boolean;
  nothing: null;
  anything: unknown;
  size: "s" | "m";
  managerId: Users['id'] | null;
  tags: string[];
  picks: ("a" | 1)[];
  address: {
    city: string;
    "zip-code": string;
  };
  empty: {};
}

/** A record of \`/posts\`. */
export interface Posts {
  id: number;
  userId: Users['id'];
}
`,
    );
});

test('a type is named after its path, in the singular when asked', () => {
    const routes = ['/users', '/shop/order-items', '/categories', '/boxes', '/addresses', '/status', '/2fa_codes'].map((path) =>
        route(path),
    );
    assert.deepEqual(names(routes), ['Users', 'ShopOrderItems', 'Categories', 'Boxes', 'Addresses', 'Status', '_2faCodes']);
    assert.deepEqual(names(routes, true), ['User', 'ShopOrderItem', 'Category', 'Box', 'Address', 'Status', '_2faCode']);
});

test("a route's own type wins over the name from its path", () => {
    const routes = [route('/movies', {}, 'Movie'), route('/reviews', { movieId: { kind: 'ref', to: '/movies' } })];
    const types = renderTypes(routes, { singular: true });
    assert.deepEqual(names(routes, true), ['Movie', 'Review']);
    assert.match(types, /movieId: Movie\['id'\];/);
});

test('two routes that would share a type name are refused, with the way out', () => {
    assert.deepEqual(
        issuesOf(() => renderTypes([route('/users'), route('/user')], { singular: true })),
        [{ path: 'api.routes[1].type', message: '"/user" and "/users" would both be named User; give one a "type"' }],
    );
});
