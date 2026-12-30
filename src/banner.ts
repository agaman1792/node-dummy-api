import { styleText } from 'node:util';
import type { Config } from './config.ts';
import type { Store } from './store.ts';

export interface PackageInfo {
    readonly version: string;
    readonly bugs: { readonly url: string };
}

export function banner({ source, server }: Config, store: Store, { version, bugs }: PackageInfo): string {
    const scheme = server.security.enabled ? 'https' : 'http';
    const baseUrl = `${scheme}://${server.host}:${server.port}${server.prefix}`;
    const authentication = server.authentication.enabled ? 'on, send "Authorization: Bearer <token>"' : 'off';

    const endpoints = [...store.records].flatMap(([path, records]) => [
        `  ${path} (${records.length} records)`,
        `    list: ${baseUrl}${path}`,
        ...(records[0] ? [`    one:  ${baseUrl}${path}/${records[0].id}`] : []),
        ...store.relations.filter(({ to }) => to === path).map(({ from }) => `    has:  ${baseUrl}${path}/<id>${from}`),
    ]);

    return [
        heading(`node-dummy-api ${version}`),
        `Using the ${source}`,
        `Base URL:       ${baseUrl}`,
        `Authentication: ${authentication}`,
        '',
        heading('Endpoints (GET, POST, PUT, DELETE)'),
        ...endpoints,
        '',
        `Report issues at ${bugs.url}`,
        'Press Ctrl+C to stop',
    ].join('\n');
}

function heading(text: string): string {
    return styleText('cyan', text);
}
