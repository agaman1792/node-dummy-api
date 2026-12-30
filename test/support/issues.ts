import assert from 'node:assert/strict';
import { ConfigError, type Issue } from '../../src/issues.ts';

/** The issues of the ConfigError `run` must throw. */
export function issuesOf(run: () => unknown): Issue[] {
    try {
        run();
    } catch (error) {
        if (error instanceof ConfigError) return [...error.issues];
        throw error;
    }
    return assert.fail('expected a ConfigError');
}

/** The paths of those issues, to hold where a problem is reported. */
export function issuePaths(run: () => unknown): string[] {
    return issuesOf(run).map(({ path }) => path);
}
