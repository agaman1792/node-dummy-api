import type { JsonValue } from './json.ts';

/**
 * The kinds their name describes in full. A `default` branch that handles them
 * says so with `satisfies`, so the compiler points at it when a kind is added.
 */
export type PlainKind = 'string' | 'number' | 'boolean' | 'null' | 'unknown';

/** The structure of a JSON value: what a model generates, as a type. */
export type Shape =
    | { readonly kind: PlainKind }
    | { readonly kind: 'literal'; readonly value: string | number | boolean }
    | { readonly kind: 'list'; readonly items: Shape }
    | { readonly kind: 'object'; readonly fields: Readonly<Record<string, Shape>> }
    | { readonly kind: 'union'; readonly options: readonly Shape[] }
    /** The `id` of a record of another route. */
    | { readonly kind: 'ref'; readonly to: string };

export type ObjectShape = Extract<Shape, { kind: 'object' }>;

/** A field that holds the id of another route's record. */
export interface Reference {
    /** Dotted path of the field in the record, such as `userId` or `author.id`. */
    readonly field: string;
    /** Path of the route it points at. */
    readonly to: string;
}

export function shapeOf(value: JsonValue): Shape {
    if (value === null) return { kind: 'null' };
    if (Array.isArray(value)) {
        return { kind: 'list', items: union(value.map(shapeOf)) };
    }
    if (typeof value === 'object') {
        const fields = Object.entries(value).map(([key, field]) => [key, shapeOf(field)] as const);
        return { kind: 'object', fields: Object.fromEntries(fields) };
    }
    if (typeof value === 'string') return { kind: 'string' };
    if (typeof value === 'number') return { kind: 'number' };
    return { kind: 'boolean' };
}

/** The shape that admits exactly this value, when it is a scalar. */
export function literalOf(value: JsonValue): Shape {
    return typeof value === 'object' ? shapeOf(value) : { kind: 'literal', value };
}

/** One shape for several: equal shapes merge, and none at all is `unknown`. */
export function union(shapes: readonly Shape[]): Shape {
    const distinct = new Map(
        shapes.flatMap((shape) => (shape.kind === 'union' ? shape.options : [shape])).map((shape) => [JSON.stringify(shape), shape]),
    );
    const [first, ...rest] = distinct.values();
    if (!first) return { kind: 'unknown' };
    return rest.length === 0 ? first : { kind: 'union', options: [first, ...rest] };
}

/** Every reference a shape holds. A list and its items are the same field. */
export function referencesIn(shape: Shape, field = ''): Reference[] {
    switch (shape.kind) {
        case 'ref':
            return [{ field, to: shape.to }];
        case 'list':
            return referencesIn(shape.items, field);
        case 'union':
            return shape.options.flatMap((option) => referencesIn(option, field));
        case 'object':
            return Object.entries(shape.fields).flatMap(([key, inner]) => referencesIn(inner, field ? `${field}.${key}` : key));
        default:
            return [];
    }
}
