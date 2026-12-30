import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import packageInfo from '../../package.json' with { type: 'json' };
import { run, SAMPLE, serve } from '../support/cli.ts';

// These tests need `npm run build` first: they hold what the package ships, not the sources.
const ROOT = join(import.meta.dirname, '../..');
const BUILT_CLI = join(ROOT, packageInfo.bin['node-dummy-api']);

test('the package ships the built program and its documents, and nothing of the sources or tests', () => {
    const packed = spawnSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd: ROOT, encoding: 'utf8' });
    assert.equal(packed.status, 0, packed.stderr);
    const files: string[] = JSON.parse(packed.stdout)[0].files.map(({ path }: { path: string }) => path);

    for (const needed of ['package.json', 'README.md', 'LICENSE', 'dist/cli.js', 'schemas/dummyapi.schema.json']) {
        assert.ok(files.includes(needed), `${needed} is missing from the package`);
    }
    assert.deepEqual(
        files.filter((file) => /\.test\.|\.ts$|^(src|test)\//.test(file)),
        [],
    );
});

test('the command of the package is the built program, and runs as an executable', (t) => {
    assert.match(readFileSync(BUILT_CLI, 'utf8'), /^#!\/usr\/bin\/env node\n/);
    assert.deepEqual(run(t, ['--version'], undefined, BUILT_CLI), { status: 0, stdout: `${packageInfo.version}\n`, stderr: '' });
});

test('the built program validates a configuration and serves it', async (t) => {
    assert.equal(run(t, ['validate'], SAMPLE, BUILT_CLI).status, 0);

    const { url, stop } = await serve(t, SAMPLE, BUILT_CLI);
    const response = await fetch(`${url}/users`);
    assert.deepEqual([response.status, (await response.json()).length], [200, 3]);
    assert.equal(await stop(), 0);
});
