import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseArguments } from './arguments.ts';

/** Parse `text` as the inside of a call, its `(` already consumed. */
const parse = (text: string) => parseArguments(text, 0)[0];

test('positional arguments are JSON values, with either kind of quote', () => {
    assert.deepEqual(parse(`50, -1.5e2, 'a', "b", true, false, null)`), [50, -150, 'a', 'b', true, false, null]);
});

test('name: value pairs are one options object', () => {
    assert.deepEqual(parse('min: 18, max: 80)'), [{ min: 18, max: 80 }]);
});

test('lists and objects nest, and a name may be quoted', () => {
    assert.deepEqual(parse(`['s', ['m'], []], { a: 1, 'b c': [true], d: {} })`), [['s', ['m'], []], { a: 1, 'b c': [true], d: {} }]);
});

test('a string keeps the other kind of quote, and its escapes', () => {
    assert.deepEqual(parse(String.raw`'say "hi"', 'it\'s', "tab\there")`), ['say "hi"', "it's", 'tab\there']);
});

test('parsing starts at the given index and returns the one after ")"', () => {
    assert.deepEqual(parseArguments('x( ) rest', 2), [[], 4]);
});

test('what cannot be parsed is refused, saying what was expected and where', () => {
    const refused: [text: string, expected: RegExp][] = [
        ['abc)', /expected a value \(text needs quotes\) at "abc\)"/],
        ["'abc)", /expected a closing ' at "the end"/],
        ['1, 2', /expected "," or "\)" at "the end"/],
        ['[1, 2)', /expected "," or "\]" at "\)"/],
        ['min: 1, 2)', /expected a name and ":" at "2\)"/],
        [String.raw`'\x')`, /expected a valid string before/],
    ];
    for (const [text, expected] of refused) {
        assert.throws(
            () => parse(text),
            (error) => error instanceof SyntaxError && expected.test(error.message),
            text,
        );
    }
});
