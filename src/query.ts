import type { Entity, JsonValue } from './json.ts';
import type { QueryNames } from './schema.ts';

export interface QueryResult {
    readonly items: Entity[];
    /** How many records matched, before paging. */
    readonly total: number;
}

/** A query parameter the client must correct. */
export class QueryError extends Error {
    override name = 'QueryError';
}

const DEFAULT_LIMIT = 10;

/**
 * Filter, sort and page a list of records as the query asks. A parameter that
 * is not one of `names` filters by the field it names.
 *
 * @throws QueryError when the page or the limit is not a usable number.
 */
export function queryRecords(records: readonly Entity[], params: URLSearchParams, names: QueryNames): QueryResult {
    const reserved = new Set(Object.values(names));
    const filters = [...new Set(params.keys())]
        .filter((field) => !reserved.has(field))
        .map((field) => [field, params.getAll(field)] as const);

    const matched = records.filter((record) => filters.every(([field, wanted]) => hasValue(record, field, wanted)));

    const sort = params.get(names.sort);
    if (sort) matched.sort(comparator(sort.split(',')));

    const page = wholeNumber(params, names.page, 1);
    const limit = wholeNumber(params, names.limit, 0);
    if (page === undefined && limit === undefined) {
        return { items: matched, total: matched.length };
    }
    const size = limit ?? DEFAULT_LIMIT;
    const start = ((page ?? 1) - 1) * size;
    return { items: matched.slice(start, start + size), total: matched.length };
}

export function hasValue(record: Entity, field: string, wanted: readonly string[]): boolean {
    return valuesAt(record, field.split('.')).some((value) => wanted.includes(String(value)));
}

/** The scalar values a dotted path reaches; a list contributes each item. */
function valuesAt(value: JsonValue, path: readonly string[]): JsonValue[] {
    if (Array.isArray(value)) {
        return value.flatMap((item) => valuesAt(item, path));
    }
    const [key, ...rest] = path;
    if (key === undefined) return typeof value === 'object' ? [] : [value];
    if (value === null || typeof value !== 'object') return [];
    const next = Object.hasOwn(value, key) ? value[key] : undefined;
    return next === undefined ? [] : valuesAt(next, rest);
}

function comparator(fields: readonly string[]) {
    const keys = fields.map((field) => {
        const descending = field.startsWith('-');
        const path = (descending ? field.slice(1) : field).split('.');
        return { path, direction: descending ? -1 : 1 };
    });
    return (a: Entity, b: Entity): number => {
        for (const { path, direction } of keys) {
            const [x = null, y = null] = [valuesAt(a, path)[0], valuesAt(b, path)[0]];
            // A missing or null value comes last, in either direction.
            if (x === null || y === null) {
                if (x !== y) return x === null ? 1 : -1;
                continue;
            }
            const order = compare(x, y);
            if (order !== 0) return order * direction;
        }
        return 0;
    };
}

function compare(a: JsonValue, b: JsonValue): number {
    if (typeof a === 'number' && typeof b === 'number') return a - b;
    const [aText, bText] = [String(a), String(b)];
    return aText < bText ? -1 : aText > bText ? 1 : 0;
}

function wholeNumber(params: URLSearchParams, name: string, min: number): number | undefined {
    const text = params.get(name);
    if (text === null) return undefined;
    const value = Number(text);
    if (text.trim() === '' || !Number.isSafeInteger(value) || value < min) {
        throw new QueryError(`${name} must be a whole number, ${min} or more`);
    }
    return value;
}
