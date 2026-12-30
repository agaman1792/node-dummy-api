import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { serve } from '../support/cli.ts';

const README = readFileSync(new URL('../../README.md', import.meta.url), 'utf8');

test('the quickstart in the README gets the answer the README shows', async (t) => {
    const [config, answer] = README.matchAll(/```json\n(.*?)\n```/gs).map(([, block]) => JSON.parse(block as string));
    const [, request] = README.match(/curl "http:\/\/localhost:8080\/api(\/\S+)"/) ?? [];
    assert.ok(config && answer && request, 'the README holds a configuration, a curl request and its answer');

    const { url } = await serve(t, config);
    const response = await fetch(`${url}${request}`);
    assert.deepEqual(await response.json(), answer, 'the sample in the README is out of date');
});
