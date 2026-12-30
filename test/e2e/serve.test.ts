import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { test } from 'node:test';
import { run, SAMPLE, serve } from '../support/cli.ts';

const json = async (url: string, init?: RequestInit) => {
    const response = await fetch(url, init);
    return { status: response.status, total: response.headers.get('X-Total-Count'), body: await response.json() };
};
const body = (record: unknown) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(record) });

test('a configuration becomes a running API: generated, related, queried, changed and stopped', async (t) => {
    const { url, banner, stop } = await serve(t, SAMPLE);
    assert.ok(banner.includes(`list: ${url}/users`) && banner.includes(`has:  ${url}/users/<id>/posts`));

    const users = await json(`${url}/users`);
    assert.deepEqual([users.status, users.total, users.body.length], [200, '3', 3]);

    // Every post belongs to a generated user, and is listed under that user.
    const posts = await json(`${url}/posts?_sort=-likes&_page=1&_limit=100`);
    const userIds = users.body.map(({ id }: { id: string }) => id);
    assert.equal(posts.body.length, 12);
    assert.ok(posts.body.every(({ userId }: { userId: string }) => userIds.includes(userId)));
    assert.deepEqual(
        posts.body.map(({ likes }: { likes: number }) => likes),
        posts.body.map(({ likes }: { likes: number }) => likes).sort((a: number, b: number) => b - a),
    );
    const [first] = userIds;
    const nested = await json(`${url}/users/${first}/posts`);
    assert.deepEqual(
        nested.body.map(({ id }: { id: string }) => id).sort(),
        posts.body
            .filter(({ userId }: { userId: string }) => userId === first)
            .map(({ id }: { id: string }) => id)
            .sort(),
    );

    const created = await json(`${url}/users`, body({ name: 'Di' }));
    assert.equal(created.status, 201);
    const own = `${url}/users/${created.body.id}`;
    assert.deepEqual((await json(own)).body, { name: 'Di', id: created.body.id });
    assert.deepEqual((await json(own, { ...body({ name: 'Ed' }), method: 'PUT' })).body, { name: 'Ed', id: created.body.id });
    assert.equal((await json(own, { method: 'DELETE' })).status, 200);
    assert.deepEqual(await json(own), { status: 404, total: null, body: { error: 'Not found' } });

    assert.equal(await stop(), 0, 'a termination signal ends the server cleanly');
});

test('serve reports a port that is taken, and exits 1', async (t) => {
    const taken = createServer();
    t.after(() => taken.close());
    await new Promise<void>((resolve) => taken.listen(0, 'localhost', resolve));
    const { port } = taken.address() as { port: number };

    const { status, stderr } = run(t, [], { format_version: 1, server: { port } });
    assert.equal(status, 1);
    assert.match(stderr, /^Cannot start the server: .*EADDRINUSE/);
});

test('check passes against an API that answers like the models, and fails with what differs', async (t) => {
    const { url } = await serve(t, SAMPLE);

    const same = run(t, ['check', url], SAMPLE);
    assert.equal(same.status, 0, same.stderr);
    assert.match(same.stdout, /\/users {2}\S+\/api\/users {2}3 records\n {2}matches the model\n.*\nAll 2 routes match the model\.\n$/s);

    const [users, posts] = SAMPLE.api.routes;
    const other = {
        format_version: 1,
        api: { routes: [users, { ...posts, model: { userId: "{{ref('/users')}}", likes: '{{lorem.word}}', summary: '{{lorem.word}}' } }] },
    };
    const drifted = run(t, ['check', url], other);
    assert.equal(drifted.status, 1);
    for (const line of [
        'likes: expected string, got number (12 of 12 records)',
        'summary: missing (12 of 12 records)',
        'note: title: not in the model',
    ]) {
        assert.ok(drifted.stdout.includes(`\n  ${line}`), line);
    }
    assert.match(drifted.stdout, /\n1 of 2 routes differ from the model or could not be compared\.\n$/);

    const strict = run(t, ['check', url, '--strict'], {
        format_version: 1,
        api: { routes: [{ ...users, model: { name: '{{person.fullName}}' } }, posts] },
    });
    assert.equal(strict.status, 1, 'with --strict, a field the model lacks fails the check');
});

test('check sends the given headers, and reports an API it cannot reach', async (t) => {
    const { url } = await serve(t, { ...SAMPLE, server: { authentication: { enabled: true, token: 'secret-token' } } });

    assert.match(run(t, ['check', url], SAMPLE).stdout, /cannot compare: the answer was 401/);
    assert.equal(run(t, ['check', url, '--header', 'Authorization: Bearer secret-token'], SAMPLE).status, 0);
});
