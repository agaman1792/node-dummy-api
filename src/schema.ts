import { validator } from '@exodus/schemasafe';
import schema from '../schemas/dummyapi.schema.json' with { type: 'json' };
import { type Issue, isObject } from './issues.ts';
import type { JsonValue } from './json.ts';

type Schema = { readonly [keyword: string]: unknown };

/** The type of a group of options, read from the defaults the schema gives them. */
type OptionsOf<S> = S extends { properties: infer P }
    ? { readonly [K in keyof P]: OptionsOf<P[K]> }
    : S extends { default: infer D }
      ? D
      : never;

export type ServerConfig = OptionsOf<typeof schema.properties.server>;
export type QueryNames = OptionsOf<typeof schema.properties.api.properties.query>;

/**
 * The JSON Schema of the configuration file. It is the one description of the
 * options, their limits and their defaults: this module only reads it.
 */
const SCHEMA: Schema = schema;

const check = validator(SCHEMA, { includeErrors: true, allErrors: true });

const TYPES: Readonly<Record<string, string>> = {
    object: 'an object',
    array: 'a list',
    string: 'a string',
    integer: 'a whole number',
    number: 'a number',
    boolean: 'true or false',
};

/**
 * List where a configuration breaks the schema, in the words of a user:
 * `server.port: must be a whole number`.
 *
 * `root` names the configuration itself, for an issue with the whole of it.
 */
export function findIssues(config: unknown, root: string): Issue[] {
    if (check(config as JsonValue)) return [];
    return (check.errors ?? []).map(({ keywordLocation, instanceLocation }) => {
        const [keyword = '', ...parents] = pointer(keywordLocation).reverse();
        const rule = parents.reduceRight<unknown>((schema, key) => (isObject(schema) ? schema[key] : undefined), SCHEMA);
        return { path: pathOf(instanceLocation) || root, message: wordingOf(keyword, isObject(rule) ? rule : {}) };
    });
}

/** `config` with every default the schema declares filled in, at any depth. */
export function withDefaults(config: unknown, schema: Schema = SCHEMA): unknown {
    const value = config === undefined ? structuredClone(schema.default) : config;
    const { properties, items } = schema;
    // An object that is left out still gets the defaults of its options.
    const object = isObject(value) ? value : value === undefined && schema.type === 'object' ? {} : undefined;
    if (isObject(properties) && object) {
        const filled = Object.entries(properties)
            .map(([key, property]) => [key, withDefaults(object[key], property as Schema)] as const)
            .filter(([, property]) => property !== undefined);
        return { ...object, ...Object.fromEntries(filled) };
    }
    if (Array.isArray(value) && isObject(items)) {
        return value.map((item) => withDefaults(item, items));
    }
    return value;
}

/** The segments of a JSON pointer such as `#/api/routes/0`. */
function pointer(location: string): string[] {
    return location
        .split('/')
        .slice(1)
        .map((segment) => segment.replaceAll('~1', '/').replaceAll('~0', '~'));
}

/** `#/api/routes/0/path` as a user writes it: `api.routes[0].path`. */
function pathOf(location: string): string {
    return pointer(location)
        .map((segment) => (/^\d+$/.test(segment) ? `[${segment}]` : `.${segment}`))
        .join('')
        .replace(/^\./, '');
}

export function wordingOf(keyword: string, rule: Schema): string {
    switch (keyword) {
        case 'additionalProperties':
            return 'unknown option';
        case 'required':
            return 'is required';
        case 'type':
            return `must be ${TYPES[String(rule.type)] ?? rule.type}`;
        case 'const':
            return `must be ${JSON.stringify(rule.const)}`;
        case 'minimum':
        case 'maximum': {
            const { minimum, maximum } = rule;
            if (maximum === undefined) return `must be ${minimum} or more`;
            return minimum === undefined ? `must be ${maximum} or less` : `must be from ${minimum} to ${maximum}`;
        }
        case 'minLength':
        case 'minItems':
            return rule[keyword] === 1 ? 'must not be empty' : `must hold at least ${rule[keyword]}`;
        case 'pattern': {
            const examples = Array.isArray(rule.examples) ? rule.examples : [];
            return `must look like ${examples.map((example) => JSON.stringify(example)).join(' or ')}`;
        }
        default:
            return `breaks the rule "${keyword}"`;
    }
}
