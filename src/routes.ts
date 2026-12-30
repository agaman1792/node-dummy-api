import type { Route } from './config.ts';
import type { Generators } from './expression.ts';
import { ConfigError, failOn, type Issue } from './issues.ts';
import type { Entity } from './json.ts';
import { type CompiledModel, compileModel } from './model.ts';
import { referencesIn } from './shape.ts';

export type CompiledRoute = Omit<Route, 'model'> & CompiledModel;

/**
 * Compile every route's model, keeping the order of the configuration.
 *
 * `records` is where each route's records will be: a `ref` draws from it once
 * the routes generate.
 *
 * @throws ConfigError listing the issues of all models, when any is invalid,
 * or naming the cycle, when references form one.
 */
export function compileRoutes(
    routes: readonly Route[],
    faker: Generators,
    records: ReadonlyMap<string, readonly Entity[]> = new Map(routes.map(({ path }) => [path, []])),
): CompiledRoute[] {
    const issues: Issue[] = [];
    const compiled = routes.flatMap(({ model, ...route }, index) => {
        try {
            const scope = { faker, routes: records, route: route.path };
            const label = `api.routes[${index}].model`;
            return [{ ...route, ...compileModel(model, scope, label) }];
        } catch (error) {
            if (!(error instanceof ConfigError)) throw error;
            issues.push(...error.issues);
            return [];
        }
    });
    failOn(issues);
    // A cycle is invalid for every command, not only for the one that generates.
    generationOrder(compiled);
    return compiled;
}

/**
 * The routes ordered so that each comes after the routes it references. A
 * route may reference itself.
 *
 * @throws ConfigError when references form a longer cycle: it has no order.
 */
export function generationOrder(routes: readonly CompiledRoute[]): CompiledRoute[] {
    const order: CompiledRoute[] = [];
    const state = new Map<string, 'visiting' | 'done'>();

    const visit = (path: string, trail: readonly string[]): void => {
        const route = routes.find((candidate) => candidate.path === path);
        if (!route || state.get(path) === 'done') return;
        if (state.get(path) === 'visiting') {
            const cycle = [...trail.slice(trail.indexOf(path)), path].join(' -> ');
            throw new ConfigError([{ path: 'api.routes', message: `references form a cycle: ${cycle}` }]);
        }
        state.set(path, 'visiting');
        for (const { to } of referencesIn(route.shape)) {
            if (to !== path) visit(to, [...trail, path]);
        }
        state.set(path, 'done');
        order.push(route);
    };

    for (const { path } of routes) visit(path, []);
    return order;
}
