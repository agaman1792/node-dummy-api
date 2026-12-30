import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { ConfigError, failOn, type Issue, isObject, messageOf } from './issues.ts';
import { findIssues, type QueryNames, type ServerConfig, withDefaults } from './schema.ts';

export interface Route {
    readonly path: string;
    /** Checked when the store compiles it. */
    readonly model: unknown;
    readonly count: number;
    readonly type?: string;
}

export interface Config {
    /** Where the configuration came from, for the banner. */
    readonly source: string;
    readonly seed?: number;
    readonly server: ServerConfig;
    readonly routes: readonly Route[];
    readonly query: QueryNames;
}

/** A configuration that fits the schema, with its defaults filled in. */
interface Settings {
    readonly seed?: number;
    readonly server: ServerConfig;
    readonly api: { readonly routes: readonly Route[]; readonly query: QueryNames };
}

export const CONFIG_FILE = 'dummyapi.json';
export const CONFIG_VARIABLE = 'DUMMY_API_CONFIG';

/**
 * Load the configuration: the file named `file`, else the `dummyapi.json`
 * file in `cwd`, else the `DUMMY_API_CONFIG` variable, else the defaults.
 * The schema in `schemas/` says what it may hold, and what an option left out
 * defaults to. A relative path in a file starts from the directory of that
 * file, and one in the variable from `cwd`.
 *
 * @throws ConfigError listing the issues, when the configuration is invalid.
 */
export function loadConfig(cwd: string, env: NodeJS.ProcessEnv, file?: string): Config {
    const { source, raw, base } = readSource(cwd, env, file);
    // Without a source there is nothing to check: the defaults are the schema's own.
    if (raw !== undefined) failOn(findIssues(raw, source));

    const whole = raw === undefined ? undefined : withRoutesFile(raw, base);
    if (whole !== raw) failOn(findIssues(whole, source));

    const { seed, server, api } = withDefaults(whole) as Settings;
    const issues: Issue[] = [];
    const config: Config = {
        source,
        ...(seed !== undefined && { seed }),
        server: checkServer(server, base, issues),
        routes: checkRoutes(api.routes, issues),
        query: checkQuery(api.query, issues),
    };
    failOn(issues);
    return config;
}

/**
 * The configuration as written, a name for where it was found, and the
 * directory its relative paths start from. `raw` is undefined when there is none.
 *
 * @throws ConfigError when the file named `named` does not exist.
 */
function readSource(cwd: string, env: NodeJS.ProcessEnv, named?: string): { source: string; raw: unknown; base: string } {
    const file = resolve(cwd, named ?? CONFIG_FILE);
    if (existsSync(file)) {
        return { source: `${basename(file)} file at ${file}`, raw: parseJson(() => readFileSync(file, 'utf8'), file), base: dirname(file) };
    }
    if (named !== undefined) {
        throw new ConfigError([{ path: file, message: 'does not exist' }]);
    }
    const variable = env[CONFIG_VARIABLE];
    if (variable !== undefined) {
        const source = `${CONFIG_VARIABLE} environment variable`;
        return { source, raw: parseJson(variable, source), base: cwd };
    }
    return { source: 'default configuration', raw: undefined, base: cwd };
}

/** The configuration with the routes of its `routes_path` file in place of the path. */
function withRoutesFile(raw: unknown, cwd: string): unknown {
    if (!isObject(raw) || !isObject(raw.api) || raw.api.routes_path === undefined) return raw;
    if (raw.api.routes !== undefined) {
        throw new ConfigError([{ path: 'api', message: 'set either routes or routes_path, not both' }]);
    }
    const { routes_path, ...rest } = raw.api;
    const routes = parseJson(() => readFileSync(resolve(cwd, String(routes_path)), 'utf8'), 'api.routes_path');
    return { ...raw, api: { ...rest, routes } };
}

/** The rules between options, and with the files they name. HTTPS file paths become absolute. */
function checkServer(server: ServerConfig, cwd: string, issues: Issue[]): ServerConfig {
    const { authentication, security } = server;
    if (authentication.enabled && authentication.token === '') {
        issues.push({ path: 'server.authentication.token', message: 'must be set when authentication is enabled' });
    }
    if (!security.enabled) return server;

    const files = { cert: resolve(cwd, security.cert), key: resolve(cwd, security.key) };
    for (const name of ['cert', 'key'] as const) {
        if (security[name] === '' || !existsSync(files[name])) {
            issues.push({
                path: `server.security.${name}`,
                message: `must be the path of an existing file when security is enabled, got "${security[name]}"`,
            });
        }
    }
    return { ...server, security: { ...security, ...files } };
}

function checkRoutes(routes: readonly Route[], issues: Issue[]): readonly Route[] {
    const seen = new Set<string>();
    routes.forEach(({ path }, index) => {
        if (seen.has(path)) {
            issues.push({ path: `api.routes[${index}].path`, message: `"${path}" is already used by another route` });
        }
        seen.add(path);
    });
    return routes;
}

/** A list cannot tell two parameters apart when they share a name. */
function checkQuery(query: QueryNames, issues: Issue[]): QueryNames {
    const names = Object.values(query);
    if (new Set(names).size < names.length) {
        issues.push({ path: 'api.query', message: 'page, limit and sort must be three different names' });
    }
    return query;
}

/** @throws ConfigError at `path`, when the text cannot be read or is not JSON. */
function parseJson(text: string | (() => string), path: string): unknown {
    try {
        return JSON.parse(typeof text === 'string' ? text : text());
    } catch (error) {
        const problem = error instanceof SyntaxError ? 'is not valid JSON' : 'cannot be read';
        throw new ConfigError([{ path, message: `${problem}: ${messageOf(error)}` }]);
    }
}
