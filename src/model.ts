import { type Compiled, parseTemplate, resolveExpression, type Scope, TemplateError } from './expression.ts';
import { ConfigError, failOn, type Issue, isCount, isObject, MAX_COUNT } from './issues.ts';
import type { Entity, JsonRecord, JsonValue } from './json.ts';
import { type ObjectShape, type Shape, shapeOf } from './shape.ts';

export type CompiledModel = Compiled<Entity, ObjectShape>;

interface Context {
    readonly scope: Scope;
    readonly issues: Issue[];
}

const DEFAULT_ARRAY_COUNT = 10;
const STRING: Shape = { kind: 'string' };
const NOTHING: Compiled = { generate: () => null, shape: { kind: 'unknown' } };

/**
 * Validate a model and compile it into a generator of records. The README
 * lists what each kind of value becomes.
 *
 * @throws ConfigError listing every issue, when the model is invalid.
 */
export function compileModel(model: unknown, scope: Scope, path = 'model'): CompiledModel {
    if (!isObject(model)) {
        throw new ConfigError([{ path, message: 'a model must be an object' }]);
    }
    const context: Context = { scope, issues: [] };
    const { id: idModel, ...rest } = model;
    const id: Compiled =
        idModel === undefined ? { generate: () => scope.faker.string.uuid(), shape: STRING } : compileNode(idModel, `${path}.id`, context);
    const fields = compileObject(rest, path, context);
    failOn(context.issues);

    return {
        generate: () => ({ id: id.generate(), ...fields.generate() }),
        shape: { kind: 'object', fields: { id: id.shape, ...fields.shape.fields } },
    };
}

function compileNode(value: unknown, path: string, context: Context): Compiled {
    if (typeof value === 'string') return compileString(value, path, context);
    if (Array.isArray(value)) return compileArray(value, path, context);
    if (isObject(value)) return compileObject(value, path, context);
    if (value === null || typeof value === 'number' || typeof value === 'boolean') {
        return { generate: () => value, shape: shapeOf(value) };
    }
    context.issues.push({ path, message: `a ${typeof value} is not JSON` });
    return NOTHING;
}

function compileObject(model: Record<string, unknown>, path: string, context: Context): Compiled<JsonRecord, ObjectShape> {
    const compiled = Object.entries(model).map(([key, value]) => [key, compileNode(value, `${path}.${key}`, context)] as const);
    const fields = Object.fromEntries(compiled.map(([key, { shape }]) => [key, shape]));
    return {
        generate: () => Object.fromEntries(compiled.map(([key, { generate }]) => [key, generate()])),
        shape: { kind: 'object', fields },
    };
}

function compileArray(items: readonly unknown[], path: string, context: Context): Compiled {
    if (items.length === 0) return { generate: () => [], shape: shapeOf([]) };
    const [model, count = DEFAULT_ARRAY_COUNT] = items;
    if (items.length > 2 || !isCount(count)) {
        const pick = `{{helpers.arrayElement(${JSON.stringify(items)})}}`;
        context.issues.push({
            path,
            message: `an array must be [model] or [model, count], with a count from 0 to ${MAX_COUNT}; to pick one of several values use "${pick}"`,
        });
        return NOTHING;
    }
    const item = compileNode(model, `${path}[0]`, context);
    return { generate: () => Array.from({ length: count }, item.generate), shape: { kind: 'list', items: item.shape } };
}

function compileString(text: string, path: string, context: Context): Compiled {
    try {
        const parts = parseTemplate(text).map((segment) =>
            typeof segment === 'string' ? segment : resolveExpression(segment, context.scope),
        );
        const [only] = parts;
        // A lone expression keeps its typed value, and a lone `ref` its shape.
        if (parts.length === 1 && typeof only === 'object') return only;
        if (parts.every((part) => typeof part === 'string')) {
            return { generate: () => text, shape: STRING };
        }
        return { generate: () => parts.map((part) => (typeof part === 'string' ? part : toText(part.generate()))).join(''), shape: STRING };
    } catch (error) {
        if (!(error instanceof TemplateError)) throw error;
        context.issues.push({ path, message: error.message });
        return NOTHING;
    }
}

function toText(value: JsonValue): string {
    return typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value);
}
