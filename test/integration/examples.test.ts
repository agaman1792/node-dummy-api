import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { faker } from '@faker-js/faker/locale/en';
import { createApp } from '../../src/app.ts';
import { loadConfig } from '../../src/config.ts';
import { createStore } from '../../src/store.ts';

const EXAMPLES = join(import.meta.dirname, '../../examples');
const files = readdirSync(EXAMPLES).filter((name) => name.endsWith('.json'));

/** The sections of the guide: the example each one is headed by, and its text. */
const sections = readFileSync(join(EXAMPLES, 'README.md'), 'utf8')
    .split(/^## /m)
    .slice(1)
    .map((text) => ({ file: text.match(/^\[(.+)\]\(\1\)\n/)?.[1], text }));

test('the guide has a section for every example, and for nothing else', () => {
    assert.ok(files.length > 0, 'there are examples');
    assert.deepEqual(sections.map(({ file }) => file).sort(), files.sort());
});

for (const file of files) {
    test(`${file} is valid, and answers the request the guide shows for it`, async () => {
        const config = loadConfig(EXAMPLES, {}, file);
        const app = createApp(config, createStore(config, faker));

        const { text = '' } = sections.find((section) => section.file === file) ?? {};
        const [, header, url = ''] = text.match(/^curl (?:-H "(.+?)" )?"(.+)"$/m) ?? [];
        const { host, port, prefix } = config.server;
        assert.ok(url.startsWith(`http://${host}:${port}${prefix}/`), `the request goes where the example serves: ${url}`);

        const [name, value] = header?.split(': ') ?? [];
        const response = await app.request(url, { headers: name && value ? { [name]: value } : {} });
        assert.equal(response.status, 200, url);
        const records = await response.json();
        assert.ok(Array.isArray(records) && records.length > 0, `the request finds records: ${url}`);
    });
}
