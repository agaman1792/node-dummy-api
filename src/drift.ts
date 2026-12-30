import { isObject } from './issues.ts';
import type { JsonValue } from './json.ts';
import type { CompiledRoute } from './routes.ts';
import type { PlainKind, Shape } from './shape.ts';

type RouteShapes = readonly Pick<CompiledRoute, 'path' | 'shape'>[];

/** One way a value differs from the shape a model generates. */
export interface Drift {
    /** Dotted path of the field in the record; `[]` marks the items of a list. */
    readonly field: string;
    readonly message: string;
    /** The value has a field the model lacks: a difference, but no breakage. */
    readonly extra: boolean;
}

/**
 * List how a value differs from a shape: fields that are missing, of another
 * type, or absent from the model.
 *
 * `routes` holds the record shape of each route, to follow a `ref` to the id
 * it stands for.
 */
export function findDrift(shape: Shape, value: JsonValue, routes: RouteShapes, field = ''): Drift[] {
    const mismatch = (): Drift[] => [{ field, message: `expected ${describe(shape, routes)}, got ${kindOf(value)}`, extra: false }];

    switch (shape.kind) {
        case 'unknown':
            return [];
        case 'ref':
            return findDrift(idShape(shape.to, routes), value, routes, field);
        case 'literal':
            return value === shape.value ? [] : mismatch();
        case 'null':
            return value === null ? [] : mismatch();
        case 'union': {
            // The value fits when it fits one option; extra fields do not unfit it.
            const fits = shape.options
                .map((option) => findDrift(option, value, routes, field))
                .find((drifts) => drifts.every(({ extra }) => extra));
            return fits ?? mismatch();
        }
        case 'list':
            if (!Array.isArray(value)) return mismatch();
            return value.flatMap((item) => findDrift(shape.items, item, routes, `${field}[]`));
        case 'object': {
            if (!isObject(value)) return mismatch();
            const at = (key: string) => (field ? `${field}.${key}` : key);
            const expected = Object.entries(shape.fields).flatMap(([key, inner]) => {
                const present = Object.hasOwn(value, key) ? value[key] : undefined;
                return present === undefined
                    ? [{ field: at(key), message: 'missing', extra: false }]
                    : findDrift(inner, present, routes, at(key));
            });
            const extras = Object.keys(value)
                .filter((key) => !Object.hasOwn(shape.fields, key))
                .map((key) => ({ field: at(key), message: 'not in the model', extra: true }));
            return [...expected, ...extras];
        }
        default: {
            const kind: 'string' | 'number' | 'boolean' = shape.kind;
            return typeof value === kind ? [] : mismatch();
        }
    }
}

function idShape(route: string, routes: RouteShapes): Shape {
    return routes.find(({ path }) => path === route)?.shape.fields.id ?? { kind: 'unknown' };
}

function describe(shape: Shape, routes: RouteShapes): string {
    switch (shape.kind) {
        case 'literal':
            return JSON.stringify(shape.value);
        case 'union':
            return shape.options.map((option) => describe(option, routes)).join(' | ');
        case 'ref':
            return describe(idShape(shape.to, routes), routes);
        case 'list':
            return 'a list';
        case 'object':
            return 'an object';
        case 'unknown':
            return 'anything';
        default:
            return shape.kind satisfies PlainKind;
    }
}

export function kindOf(value: JsonValue): string {
    if (value === null) return 'null';
    if (Array.isArray(value)) return 'a list';
    return typeof value === 'object' ? 'an object' : typeof value;
}
