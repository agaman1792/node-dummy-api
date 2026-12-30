import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestContext } from 'node:test';

/** The program as contributors run it, from the sources. */
export const SOURCE_CLI = join(import.meta.dirname, '../../src/cli.ts');

/** The name a user gives the configuration file. It is spelled out here, so the tests hold it. */
const CONFIG_FILE = 'dummyapi.json';

/** Two related routes, seeded: enough to exercise every command. */
export const SAMPLE = {
    format_version: 1,
    seed: 7,
    api: {
        routes: [
            { path: '/users', count: 3, model: { name: '{{person.fullName}}', size: "{{helpers.arrayElement(['s', 'm', 'l'])}}" } },
            { path: '/posts', count: 12, model: { userId: "{{ref('/users')}}", title: '{{lorem.sentence}}', likes: '{{number.int(50)}}' } },
        ],
    },
};

const READY = 'Press Ctrl+C to stop';
const START_TIMEOUT_MS = 15_000;

/** A scratch directory to run the program in, holding `config` when given. It is removed after the test. */
export function project(t: TestContext, config?: unknown): string {
    const dir = mkdtempSync(join(tmpdir(), 'node-dummy-api-'));
    t.after(() => rmSync(dir, { recursive: true }));
    if (config !== undefined) writeFileSync(join(dir, CONFIG_FILE), JSON.stringify(config));
    return dir;
}

export function run(t: TestContext, args: string[], config?: unknown, cli = SOURCE_CLI) {
    const { status, stdout, stderr } = spawnSync(process.execPath, [cli, ...args], {
        cwd: project(t, config),
        encoding: 'utf8',
        timeout: 20_000,
    });
    return { status, stdout, stderr };
}

/** A port nothing listens on, at least for now. */
export async function freePort(): Promise<number> {
    const probe = createServer().listen(0, 'localhost');
    await once(probe, 'listening');
    const { port } = probe.address() as { port: number };
    probe.close();
    await once(probe, 'close');
    return port;
}

/**
 * Start the server with `config` on a free port, and wait until it is ready.
 * It is killed after the test, unless `stop` ended it first.
 */
export async function serve(t: TestContext, config: Record<string, unknown>, cli = SOURCE_CLI) {
    const port = await freePort();
    const server: ChildProcess = spawn(process.execPath, [cli], {
        cwd: project(t, { ...config, server: { ...(config.server as object), port } }),
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    t.after(() => server.kill('SIGKILL'));

    let output = '';
    server.stdout?.setEncoding('utf8').on('data', (chunk) => {
        output += chunk;
    });
    server.stderr?.setEncoding('utf8').on('data', (chunk) => {
        output += chunk;
    });
    const ended = once(server, 'exit').then(([code]) => code as number | null);

    const deadline = Date.now() + START_TIMEOUT_MS;
    while (!output.includes(READY)) {
        if (server.exitCode !== null || Date.now() > deadline) {
            throw new Error(`the server did not start:\n${output}`);
        }
        await new Promise((resolve) => setTimeout(resolve, 20));
    }

    return {
        url: `http://localhost:${port}/api`,
        banner: output,
        /** Ask the server to stop, as Ctrl+C or a process manager does; resolves to its exit code. */
        stop: (): Promise<number | null> => {
            server.kill('SIGTERM');
            return ended;
        },
    };
}
