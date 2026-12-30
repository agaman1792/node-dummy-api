import type { Config } from './config.ts';
import type { Generators } from './expression.ts';
import type { Entity } from './json.ts';
import { type CompiledRoute, compileRoutes, generationOrder } from './routes.ts';
import { referencesIn } from './shape.ts';

/** The records of one route that reference records of another. */
export interface Relation {
    /** Path of the route whose records hold the fields. */
    readonly from: string;
    /** Path of the route the fields point at. */
    readonly to: string;
    /** Dotted paths of the fields that hold an id of `to`. */
    readonly fields: readonly string[];
}

export interface Store {
    readonly records: ReadonlyMap<string, Entity[]>;
    readonly relations: readonly Relation[];
}

/**
 * Compile every route's model and generate its records. A route generates
 * after the routes it references, so every reference finds its records. With a
 * seed, the same configuration generates the same records.
 *
 * @throws ConfigError listing the issues of all models, when any is invalid.
 */
export function createStore({ routes, seed }: Pick<Config, 'routes' | 'seed'>, faker: Generators): Store {
    if (seed !== undefined) faker.seed(seed);
    const records = new Map<string, Entity[]>(routes.map(({ path }) => [path, []]));
    const compiled = compileRoutes(routes, faker, records);

    for (const { path, count, generate } of generationOrder(compiled)) {
        const generated = records.get(path) ?? [];
        // One at a time: a route that references itself sees its earlier records.
        while (generated.length < count) generated.push(generate());
    }

    return { records, relations: compiled.flatMap(relationsOf) };
}

function relationsOf({ path: from, shape }: CompiledRoute): Relation[] {
    const byRoute = Map.groupBy(referencesIn(shape), ({ to }) => to);
    return [...byRoute].map(([to, references]) => ({ from, to, fields: references.map(({ field }) => field) }));
}
