import type { JsonRecord, JsonValue } from './json.ts';

const SPACE = /\s*/y;
const NAME = /[A-Za-z_$][\w$]*/y;
const NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;

/**
 * Parse the argument list of an expression, starting after its `(`.
 *
 * Arguments are JSON written the way a call is: strings take single or double
 * quotes and object keys need none. A list made of `name: value` pairs is one
 * options object, so `min: 1, max: 5` means `{"min": 1, "max": 5}`.
 *
 * @returns the arguments and the index after the closing `)`.
 * @throws SyntaxError saying what was expected, and where.
 */
export function parseArguments(text: string, start: number): [JsonValue[], number] {
    let pos = start;

    const fail = (expected: string): never => {
        const found = text.slice(pos, pos + 16) || 'the end';
        throw new SyntaxError(`expected ${expected} at "${found}"`);
    };

    const match = (pattern: RegExp): string | undefined => {
        pattern.lastIndex = pos;
        const found = pattern.exec(text)?.[0];
        if (found !== undefined) pos = pattern.lastIndex;
        return found;
    };

    const take = (char: string): boolean => {
        match(SPACE);
        if (text[pos] !== char) return false;
        pos++;
        return true;
    };

    /** A quoted string, rewritten as JSON so its escapes mean the same. */
    const string = (): string => {
        const quote = text[pos];
        let json = '';
        for (pos++; pos < text.length; pos++) {
            const char = text[pos];
            if (char === quote) {
                pos++;
                try {
                    return JSON.parse(`"${json}"`);
                } catch {
                    return fail('a valid string before');
                }
            }
            if (char === '\\') {
                const next = text[++pos] ?? '';
                json += next === "'" ? next : `\\${next}`;
            } else {
                json += char === '"' ? '\\"' : char;
            }
        }
        return fail(`a closing ${quote}`);
    };

    /** The name before a `:`; without one, nothing is consumed. */
    const name = (): string | undefined => {
        match(SPACE);
        const from = pos;
        const quoted = text[pos] === '"' || text[pos] === "'";
        const found = quoted ? string() : match(NAME);
        if (found !== undefined && take(':')) return found;
        pos = from;
        return undefined;
    };

    const value = (): JsonValue => {
        match(SPACE);
        const char = text[pos];
        if (char === '"' || char === "'") return string();
        if (char === '[') {
            pos++;
            return list(']');
        }
        if (char === '{') {
            pos++;
            return object('}');
        }
        const number = match(NUMBER);
        if (number !== undefined) return Number(number);
        const from = pos;
        const word = match(NAME);
        if (word === 'true') return true;
        if (word === 'false') return false;
        if (word === 'null') return null;
        pos = from;
        return fail('a value (text needs quotes)');
    };

    /** Comma-separated values up to `close`, whose opener is consumed. */
    const list = (close: string): JsonValue[] => {
        const items: JsonValue[] = [];
        if (take(close)) return items;
        do items.push(value());
        while (take(','));
        if (!take(close)) fail(`"," or "${close}"`);
        return items;
    };

    const object = (close: string): JsonRecord => {
        const entries: [string, JsonValue][] = [];
        if (take(close)) return {};
        do entries.push([name() ?? fail('a name and ":"'), value()]);
        while (take(','));
        if (!take(close)) fail(`"," or "${close}"`);
        return Object.fromEntries(entries);
    };

    const from = pos;
    const named = name() !== undefined;
    pos = from;
    const args = named ? [object(')')] : list(')');
    return [args, pos];
}
