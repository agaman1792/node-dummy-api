import { type Drift, findDrift, kindOf } from './drift.ts';
import { isObject } from './issues.ts';
import type { JsonValue } from './json.ts';
import type { CompiledRoute } from './routes.ts';

export interface CheckOptions {
    /** Where the real API serves the routes, prefix included. */
    readonly baseUrl: string;
    readonly headers: Readonly<Record<string, string>>;
}

/** One difference, with the number of records that show it. */
export interface DriftCount extends Drift {
    readonly records: number;
}

export interface RouteReport {
    readonly path: string;
    readonly url: string;
    /** Why the route could not be compared; no records were checked. */
    readonly problem?: string;
    /** How many records the real API returned. */
    readonly records: number;
    readonly drifts: readonly DriftCount[];
}

const TIMEOUT_MS = 10_000;

/**
 * Fetch each route's list from the real API and compare every record with the
 * shape the route's model generates. Only `GET` requests are sent.
 */
export function checkRoutes(
    routes: readonly CompiledRoute[],
    options: CheckOptions,
    request: typeof fetch = fetch,
): Promise<RouteReport[]> {
    const base = options.baseUrl.replace(/\/+$/, '');
    return Promise.all(
        routes.map(async (route): Promise<RouteReport> => {
            const { path } = route;
            const url = `${base}${path}`;
            try {
                const records = listOf(await fetchJson(url, options.headers, request));
                return { path, url, records: records.length, drifts: countDrift(records, route, routes) };
            } catch (error) {
                return { path, url, problem: reason(error), records: 0, drifts: [] };
            }
        }),
    );
}

/** Whether a report shows the real API and the model disagree, or leaves that unknown. */
export function hasDrift(report: RouteReport, strict: boolean): boolean {
    return report.problem !== undefined || report.drifts.some(({ extra }) => strict || !extra);
}

export function renderReports(reports: readonly RouteReport[], strict: boolean): string {
    const blocks = reports.map((report) => {
        const { path, url, problem, records, drifts } = report;
        if (problem !== undefined) {
            return `${path}  ${url}\n  cannot compare: ${problem}`;
        }
        const lines = drifts.map(
            ({ field, message, extra, records: affected }) =>
                `  ${extra && !strict ? 'note: ' : ''}${field}: ${message} (${affected} of ${records} records)`,
        );
        const verdict = hasDrift(report, strict) ? '' : '  matches the model';
        return [`${path}  ${url}  ${records} records`, ...lines, verdict].filter(Boolean).join('\n');
    });
    const drifted = reports.filter((report) => hasDrift(report, strict)).length;
    const verdict =
        drifted === 0
            ? `All ${reports.length} routes match the model.`
            : `${drifted} of ${reports.length} routes differ from the model or could not be compared.`;
    return `${blocks.join('\n\n')}\n\n${verdict}`;
}

async function fetchJson(url: string, headers: Readonly<Record<string, string>>, request: typeof fetch): Promise<JsonValue> {
    const response = await request(url, { headers: { accept: 'application/json', ...headers }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw new Error(`the answer was ${response.status}`);
    try {
        return (await response.json()) as JsonValue;
    } catch {
        throw new Error('the answer is not JSON');
    }
}

/** @throws Error saying why the body cannot be compared record by record. */
function listOf(body: JsonValue): JsonValue[] {
    if (!Array.isArray(body)) {
        const keys = isObject(body) ? ` with the keys ${Object.keys(body).join(', ')}` : '';
        throw new Error(`expected a list of records, got ${kindOf(body)}${keys}`);
    }
    if (body.length === 0) throw new Error('the list is empty');
    return body;
}

function countDrift(records: readonly JsonValue[], { shape }: CompiledRoute, routes: readonly CompiledRoute[]): DriftCount[] {
    const counts = new Map<string, DriftCount>();
    for (const record of records) {
        const distinct = new Map(findDrift(shape, record, routes).map((drift) => [`${drift.field}: ${drift.message}`, drift]));
        for (const [key, drift] of distinct) {
            const records = (counts.get(key)?.records ?? 0) + 1;
            counts.set(key, { ...drift, records });
        }
    }
    return [...counts.values()];
}

function reason(error: unknown): string {
    if (!Error.isError(error)) return String(error);
    if (error.name === 'TimeoutError') {
        return `no answer within ${TIMEOUT_MS / 1000} seconds`;
    }
    const cause = Error.isError(error.cause) ? `: ${error.cause.message}` : '';
    return `${error.message}${cause}`;
}
