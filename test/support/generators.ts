/**
 * A stand-in for the generator library: fixed values and no randomness, so a
 * unit test reads its expected values off this file and imports no library.
 */
export function fakeGenerators() {
    let ids = 0;
    const seeds: number[] = [];
    return {
        /** Every seed it was given, in order. */
        seeds,
        seed: (seed: number) => seeds.push(seed),
        string: { uuid: () => `id-${++ids}` },
        helpers: {
            /** Always the last value: for a `ref`, the most recent record. */
            arrayElement: <T>(values: readonly T[]): T => values.at(-1) as T,
            arrayElements: <T>(values: readonly T[], count: number): T[] => values.slice(0, count),
        },
        person: { firstName: () => 'Ann', lastName: () => 'Lee' },
        number: {
            /** The number it is given, or the `max` of its options. */
            int: (options: number | { max: number }) => (typeof options === 'number' ? options : options.max),
        },
        datatype: { boolean: () => true },
        date: { past: () => new Date('2020-01-02T03:04:05.000Z') },
        /** Values a generator may return that are not JSON. */
        odd: {
            big: () => 10n,
            nothing: () => undefined,
            infinite: () => Number.POSITIVE_INFINITY,
            nested: () => ({ at: new Date(0), list: [1n] }),
            callback: () => () => 1,
            fails: () => {
                throw new Error('boom');
            },
        },
    };
}
