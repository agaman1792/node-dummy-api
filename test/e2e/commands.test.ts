import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import packageInfo from '../../package.json' with { type: 'json' };
import { project, run, SAMPLE } from '../support/cli.ts';

const TYPES = `/** A record of \`/users\`. */
export interface User {
  id: string;
  name: string;
  size: "s" | "m" | "l";
}

/** A record of \`/posts\`. */
export interface Post {
  id: string;
  userId: User['id'];
  title: string;
  likes: number;
}
`;

test('validate lists the routes of a valid configuration, and starts nothing', (t) => {
    const { status, stdout } = run(t, ['validate'], SAMPLE);
    assert.equal(status, 0);
    assert.match(stdout, /is valid:\n {2}\/users \(3 records\)\n {2}\/posts \(12 records\)\n$/);
});

test('an invalid configuration exits 1 with every issue, whichever command reads it', (t) => {
    const options = { format_version: 1, server: { prt: 1, port: 'x' } };
    const model = {
        format_version: 1,
        api: { routes: [{ path: '/users', model: { name: '{{name.firstName}}', boss: "{{ref('/bosses')}}" } }] },
    };
    const cycle = {
        format_version: 1,
        api: {
            routes: [
                { path: '/a', model: { b: "{{ref('/b')}}" } },
                { path: '/b', model: { a: "{{ref('/a')}}" } },
            ],
        },
    };
    const everyCommand = [['validate'], ['types'], ['check', 'http://localhost:9']];
    // A cycle once passed `types` and `check`, so it is held for every command.
    const expected: [config: unknown, lines: string[], commands: string[][]][] = [
        [options, ['server.prt: ', 'server.port: '], [['validate']]],
        [
            model,
            ['api.routes[0].model.name: unknown key "name.firstName"', 'api.routes[0].model.boss: "ref" points at "/bosses"'],
            [['validate']],
        ],
        [cycle, ['api.routes: references form a cycle: /a -> /b -> /a'], everyCommand],
    ];
    for (const [config, lines, commands] of expected) {
        for (const command of commands) {
            const { status, stdout, stderr } = run(t, command, config);
            assert.deepEqual([status, stdout], [1, ''], command.join(' '));
            assert.match(stderr, /^Invalid configuration:\n/);
            for (const line of lines) assert.ok(stderr.includes(`\n${line}`), `${command.join(' ')}: ${line}`);
        }
    }
});

test('types prints an interface for each route, which a strict compiler accepts', (t) => {
    const { status, stdout } = run(t, ['types', '--singular'], SAMPLE);
    assert.deepEqual([status, stdout], [0, TYPES]);
    assert.match(run(t, ['types'], SAMPLE).stdout, /export interface Users \{.*export interface Posts \{/s);

    const dir = project(t);
    writeFileSync(join(dir, 'api.ts'), `${stdout}\nexport const post: Post = { id: 'p', userId: 'u', title: 't', likes: 1 };\n`);
    const tsc = join(import.meta.dirname, '../../node_modules/typescript/bin/tsc');
    const compiled = spawnSync(process.execPath, [tsc, '--noEmit', '--strict', '--ignoreConfig', 'api.ts'], { cwd: dir, encoding: 'utf8' });
    assert.equal(compiled.status, 0, compiled.stdout);
});

test('--config names the configuration file, for any command', (t) => {
    const file = join(project(t), 'api.json');
    writeFileSync(file, JSON.stringify(SAMPLE));

    const validated = run(t, ['validate', '--config', file]);
    assert.deepEqual([validated.status, validated.stderr], [0, '']);
    assert.ok(validated.stdout.startsWith(`The api.json file at ${file} is valid:\n  /users (3 records)\n`), validated.stdout);
    assert.match(run(t, ['types', '-c', file]).stdout, /^export interface Posts \{/m);

    // Without a command the server would start: a file that is missing ends it instead.
    const missing = run(t, ['--config', 'missing.json']);
    assert.deepEqual([missing.status, missing.stdout], [1, '']);
    assert.match(missing.stderr, /^Invalid configuration:\n.*missing\.json: does not exist\n$/);
});

const misuses: [name: string, args: string[], message: RegExp][] = [
    ['an unknown command', ['serv'], /^Unknown command "serv"\n\nUsage:/],
    ['an option of another command', ['validate', '--singular'], /^Unknown option '--singular'/],
    ['a surplus argument', ['validate', 'now'], /^Unexpected argument "now"/],
    ['check without a URL', ['check'], /^check takes the URL of the real API/],
    ['a header without a name', ['check', 'http://localhost:9', '--header', 'nope'], /^--header takes "Name: value"/],
];

for (const [name, args, message] of misuses) {
    test(`${name} exits 1 with the reason and the usage`, (t) => {
        const { status, stderr } = run(t, args);
        assert.equal(status, 1);
        assert.match(stderr, message);
        assert.match(stderr, /\n\nUsage: node-dummy-api \[command\] \[options\]\n/);
    });
}

test('--help prints the usage and --version the version of the package', (t) => {
    assert.match(run(t, ['--help']).stdout, /^Usage: node-dummy-api \[command\] \[options\]\n/);
    assert.deepEqual(run(t, ['types', '--version']), { status: 0, stdout: `${packageInfo.version}\n`, stderr: '' });
});
