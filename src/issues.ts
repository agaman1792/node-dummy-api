export interface Issue {
    /** Where in the configuration, for example `api.routes[0].model.name`. */
    readonly path: string;
    readonly message: string;
}

/** Every problem found in one pass, so a configuration is fixed in one edit. */
export class ConfigError extends Error {
    override name = 'ConfigError';
    readonly issues: readonly Issue[];

    constructor(issues: readonly Issue[]) {
        super(issues.map(({ path, message }) => `${path}: ${message}`).join('\n'));
        this.issues = issues;
    }
}

export function failOn(issues: readonly Issue[]): void {
    if (issues.length > 0) throw new ConfigError(issues);
}

export function isObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The most records a route, or items a list in a model, can ask for. A larger
 * count is a mistake more often than a wish, and can exhaust the memory.
 */
export const MAX_COUNT = 10_000;

export function isCount(value: unknown): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= MAX_COUNT;
}

export function messageOf(error: unknown): string {
    return Error.isError(error) ? error.message : String(error);
}
