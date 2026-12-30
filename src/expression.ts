import { parseArguments } from './arguments.ts';
import { messageOf } from './issues.ts';
import type { Entity, JsonValue } from './json.ts';
import { literalOf, type Shape, shapeOf, union } from './shape.ts';

/** One `{{key}}` or `{{key(arguments)}}` reference inside a template string. */
export interface Expression {
    /** A faker `module.method`, or a built-in such as `ref`. */
    readonly key: string;
    readonly args: readonly JsonValue[];
}

export type Segment = string | Expression;

/**
 * The generator library, as far as the core knows it. `@faker-js/faker` fits,
 * and so does a stand-in: only the edge of the program imports the library.
 *
 * Every other own property is a module of generator methods, found by key.
 */
export interface Generators {
    seed(seed: number): unknown;
    readonly string: { uuid(): string };
    readonly helpers: { arrayElement<T>(values: readonly T[]): T };
}

export interface Scope {
    readonly faker: Generators;
    /** The records of each route, for `ref`. They fill in as routes generate. */
    readonly routes?: ReadonlyMap<string, readonly Entity[]>;
    /** Path of the route whose model is being compiled. */
    readonly route?: string;
}

export interface Compiled<T extends JsonValue = JsonValue, S extends Shape = Shape> {
    readonly generate: () => T;
    readonly shape: S;
}

export class TemplateError extends Error {
    override name = 'TemplateError';
}

const DOCS = 'https://fakerjs.dev/api/';
const KEY = /\s*([\w.]+)\s*/y;
const KEY_SHAPE = /^[A-Za-z_]\w*(\.[A-Za-z_]\w*)?$/;
const CLOSE = /\s*\}\}/y;

export function parseTemplate(text: string): Segment[] {
    const segments: Segment[] = [];
    let pos = 0;
    while (pos < text.length) {
        const open = text.indexOf('{{', pos);
        if (open === -1) {
            segments.push(text.slice(pos));
            break;
        }
        if (open > pos) segments.push(text.slice(pos, open));
        const [expression, end] = parseExpression(text, open + 2);
        segments.push(expression);
        pos = end;
    }
    return segments;
}

/** Parse the expression that starts after a `{{`; returns it with the index after its `}}`. */
function parseExpression(text: string, start: number): [Expression, number] {
    KEY.lastIndex = start;
    const key = KEY.exec(text)?.[1];
    if (!key) throw new TemplateError('expected a key after "{{"');
    if (!KEY_SHAPE.test(key)) {
        throw new TemplateError(`"${key}" is not a key such as "module.method"`);
    }

    let pos = KEY.lastIndex;
    let args: JsonValue[] = [];
    if (text[pos] === '(') {
        try {
            [args, pos] = parseArguments(text, pos + 1);
        } catch (error) {
            if (!(error instanceof SyntaxError)) throw error;
            throw new TemplateError(`the arguments of "${key}" are not valid: ${error.message}`);
        }
    }

    CLOSE.lastIndex = pos;
    if (!CLOSE.test(text)) {
        throw new TemplateError(`"{{${key}" is not closed with "}}"`);
    }
    return [{ key, args }, CLOSE.lastIndex];
}

/**
 * Turn an expression into a generator of JSON values.
 *
 * A faker generator runs once here, so a key that does not exist or arguments
 * faker rejects fail at startup instead of on the first request. That one
 * value also tells the shape of the rest.
 *
 * @throws TemplateError when the expression cannot generate a value.
 */
export function resolveExpression(expression: Expression, scope: Scope): Compiled {
    const { key, args } = expression;
    if (key === 'ref') return resolveReference(args, scope);

    const call = lookup(scope.faker, key);
    if (!call) {
        throw new TemplateError(`unknown key "${key}"; see ${DOCS} for the available keys`);
    }
    const generate = () => toJson(call(...args));
    try {
        const sample = generate();
        return { generate, shape: choiceShape(key, args) ?? shapeOf(sample) };
    } catch (error) {
        throw new TemplateError(`"${key}" failed: ${messageOf(error)}`);
    }
}

/** Faker's pickers return the values they are given, so their shape is exact. */
function choiceShape(key: string, [choices]: readonly JsonValue[]): Shape | undefined {
    if (!Array.isArray(choices)) return undefined;
    const choice = union(choices.map(literalOf));
    if (key === 'helpers.arrayElement') return choice;
    if (key === 'helpers.arrayElements') return { kind: 'list', items: choice };
    return undefined;
}

/** `ref('/route')`: the id of a random record of that route, or null when it has none. */
function resolveReference(args: readonly JsonValue[], { faker, routes, route }: Scope): Compiled {
    const [target, ...rest] = args;
    if (typeof target !== 'string' || rest.length > 0) {
        throw new TemplateError(`"ref" takes one route path, as in "{{ref('/users')}}"`);
    }
    const records = routes?.get(target);
    if (!records) {
        const known = [...(routes?.keys() ?? [])].join(', ') || 'none';
        throw new TemplateError(`"ref" points at "${target}", which is not a route; the routes are: ${known}`);
    }
    return {
        // The first record of a route that references itself has none to point at.
        shape: union([{ kind: 'ref', to: target }, ...(target === route ? [{ kind: 'null' } as const] : [])]),
        generate: () => (records.length > 0 ? faker.helpers.arrayElement(records).id : null),
    };
}

type Method = (...args: readonly JsonValue[]) => unknown;

/**
 * Find the generator method a `module.method` key names, and nothing else:
 * modules are own properties of the instance, and inherited Object members are
 * not generators.
 */
function lookup(faker: Generators, key: string): Method | undefined {
    const [module, method] = key.split('.');
    if (!module || !method || !Object.hasOwn(faker, module)) return undefined;
    const target: unknown = (faker as unknown as Record<string, unknown>)[module];
    if (typeof target !== 'object' || target === null) return undefined;
    if (method in Object.prototype) return undefined;
    const fn: unknown = (target as Record<string, unknown>)[method];
    if (typeof fn !== 'function') return undefined;
    return (...args) => fn.apply(target, args);
}

/** Convert what faker returns into a value `JSON.stringify` keeps intact. */
function toJson(value: unknown): JsonValue {
    switch (typeof value) {
        case 'string':
        case 'boolean':
            return value;
        case 'number':
            return Number.isFinite(value) ? value : null;
        case 'bigint':
            return value.toString();
        case 'undefined':
            return null;
        case 'object':
            if (value === null) return null;
            if (value instanceof Date) return value.toISOString();
            if (Array.isArray(value)) return value.map(toJson);
            return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, toJson(entry)]));
        default:
            throw new TypeError(`it returned a ${typeof value}, which is not data`);
    }
}
