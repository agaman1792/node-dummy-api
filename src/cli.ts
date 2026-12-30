#!/usr/bin/env node
import { type ParseArgsOptionsConfig, parseArgs } from 'node:util';
import { faker } from '@faker-js/faker/locale/en';
import packageInfo from '../package.json' with { type: 'json' };
import { createApp } from './app.ts';
import { banner } from './banner.ts';
import { checkRoutes, hasDrift, renderReports } from './check.ts';
import { CONFIG_FILE, CONFIG_VARIABLE, type Config, loadConfig } from './config.ts';
import { ConfigError, messageOf } from './issues.ts';
import { compileRoutes } from './routes.ts';
import { startServer } from './server.ts';
import { createStore } from './store.ts';
import { renderTypes } from './typescript.ts';

const USAGE = `Usage: node-dummy-api [command] [options]

Commands:
  serve               Start the server (the default)
  validate            Check the configuration, and start nothing
  types               Print a TypeScript type for each route
    --singular        Name it after one record: /users gives User
  check <url>         Compare the real API at <url> with the models
    --header <h>      Send a header with each request, as "Name: value";
                      repeat it for several
    --strict          Fail on fields the models do not have, too

Options:
  -c, --config <file> Read the configuration from <file>, with any command
  -h, --help          Show this text
  -v, --version       Show the version

Without --config, the configuration is the ${CONFIG_FILE} file in the current
directory, or the ${CONFIG_VARIABLE} environment variable. Without any of
them, a sample /users route is served. schemas/dummyapi.schema.json describes
every option.`;

const CONFIG_OPTION = { config: { type: 'string', short: 'c' } } as const;

class UsageError extends Error {}

/** Runs with what follows its name on the command line. */
type Command = (args: string[]) => void | Promise<void>;

const commands: Record<string, Command> = {
    async serve(args) {
        const config = read(args, {}).readConfig();
        const store = createStore(config, faker);
        const server = await startServer(createApp(config, store), config.server).catch((error: unknown) => {
            // A system error such as EADDRINUSE: its message says what and where.
            if (!(Error.isError(error) && 'code' in error)) throw error;
            fail(`Cannot start the server: ${error.message}`);
        });
        if (!server) return;
        console.log(banner(config, store, packageInfo));
        // Stop listening on Ctrl+C or a termination signal, so the process ends on its own.
        for (const signal of ['SIGINT', 'SIGTERM'] as const) {
            process.once(signal, () => server.close());
        }
    },

    validate(args) {
        const config = read(args, {}).readConfig();
        const { records } = createStore(config, faker);
        const routes = [...records].map(([path, generated]) => `  ${path} (${generated.length} records)`);
        console.log(`The ${config.source} is valid:\n${routes.join('\n')}`);
    },

    types(args) {
        const { values, readConfig } = read(args, { singular: { type: 'boolean' } });
        const routes = compileRoutes(readConfig().routes, faker);
        process.stdout.write(renderTypes(routes, { singular: values.singular ?? false }));
    },

    async check(args) {
        const { values, positionals, readConfig } = read(
            args,
            { header: { type: 'string', multiple: true }, strict: { type: 'boolean' } },
            1,
        );
        const [url] = positionals;
        if (!url || !URL.canParse(url)) {
            throw new UsageError('check takes the URL of the real API');
        }
        const headers = Object.fromEntries((values.header ?? []).map(parseHeader));
        const strict = values.strict ?? false;

        const routes = compileRoutes(readConfig().routes, faker);
        const reports = await checkRoutes(routes, { baseUrl: url, headers });
        console.log(renderReports(reports, strict));
        if (reports.some((report) => hasDrift(report, strict))) {
            process.exitCode = 1;
        }
    },
};

/**
 * Read a command's own flags and arguments. Every command takes `--config`,
 * so the configuration is read through what this returns.
 *
 * @throws UsageError for a flag the command does not have, or more arguments
 * than it takes.
 */
function read<const T extends ParseArgsOptionsConfig>(args: string[], options: T, maxArguments = 0) {
    const parsed = (() => {
        try {
            return parseArgs({ args, options: { ...options, ...CONFIG_OPTION }, allowPositionals: true });
        } catch (error) {
            throw new UsageError(messageOf(error));
        }
    })();
    const extra = parsed.positionals[maxArguments];
    if (extra !== undefined) {
        throw new UsageError(`Unexpected argument "${extra}"`);
    }
    // The types of `parseArgs` do not follow an option added to a generic set.
    const { config } = parsed.values as { config?: string };
    return { ...parsed, readConfig: (): Config => loadConfig(process.cwd(), process.env, config) };
}

/** Split `Name: value`. The value may hold a secret, so no message shows it. */
function parseHeader(header: string): [name: string, value: string] {
    const colon = header.indexOf(':');
    const name = header.slice(0, colon).trim();
    if (colon < 1 || name === '') {
        throw new UsageError('--header takes "Name: value"');
    }
    return [name, header.slice(colon + 1).trim()];
}

function fail(message: string): void {
    console.error(message);
    process.exitCode = 1;
}

/** The command is the first argument; without one, the server starts. */
async function main(args: string[]): Promise<void> {
    if (args.includes('-h') || args.includes('--help')) {
        return console.log(USAGE);
    }
    if (args.includes('-v') || args.includes('--version')) {
        return console.log(packageInfo.version);
    }
    const [first, ...rest] = args;
    const named = first !== undefined && !first.startsWith('-');
    const name = named ? first : 'serve';
    const command = Object.hasOwn(commands, name) ? commands[name] : undefined;
    if (!command) throw new UsageError(`Unknown command "${name}"`);
    await command(named ? rest : args);
}

try {
    await main(process.argv.slice(2));
} catch (error) {
    if (error instanceof UsageError) {
        fail(`${error.message}\n\n${USAGE}`);
    } else if (error instanceof ConfigError) {
        fail(`Invalid configuration:\n${error.message}`);
    } else {
        throw error;
    }
}
