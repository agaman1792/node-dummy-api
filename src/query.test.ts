import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Entity } from './json.ts';
import { QueryError, queryRecords } from './query.ts';
import type { QueryNames } from './schema.ts';

const NAMES: QueryNames = { page: '_page', limit: '_limit', sort: '_sort' };

const RECORDS: Entity[] = [
    { id: 1, name: 'Bo', age: 30, status: 'open', address: { city: 'Rome' }, tags: [{ label: 'a' }, { label: 'b' }] },
    { id: 2, name: 'Al', age: 4, status: 'new', address: { city: 'Oslo' }, tags: [] },
    { id: 3, name: 'Cy', age: 30, status: 'done', address: { city: 'Rome' }, tags: [{ label: 'b' }] },
    { id: 4, name: 'Di', status: 'open' },
];

const query = (text: string, names = NAMES) => queryRecords(RECORDS, new URLSearchParams(text), names);
const ids = (text: string, names = NAMES) => query(text, names).items.map(({ id }) => id);

test('without a query, every record is returned', () => {
    assert.deepEqual(query(''), { items: RECORDS, total: 4 });
});

test('a field filters by its value: every field must match, with any of its values', () => {
    assert.deepEqual(ids('status=open'), [1, 4]);
    assert.deepEqual(ids('status=open&status=new'), [1, 2, 4]);
    assert.deepEqual(ids('status=open&age=30'), [1]);
    assert.deepEqual(ids('nope=1'), []);
});

test('a dotted field reaches into an object, and into each item of a list', () => {
    assert.deepEqual(ids('address.city=Rome'), [1, 3]);
    assert.deepEqual(ids('tags.label=b'), [1, 3]);
});

test('sorting takes several fields, numbers by value, and puts a missing value last either way', () => {
    assert.deepEqual(ids('_sort=name'), [2, 1, 3, 4]);
    assert.deepEqual(ids('_sort=age'), [2, 1, 3, 4]);
    assert.deepEqual(ids('_sort=-age,-name'), [3, 1, 2, 4]);
    assert.deepEqual(ids('_sort=address.city,name'), [2, 1, 3, 4]);
});

test('a page counts from 1 and holds 10 records unless a limit says otherwise', () => {
    const many = Array.from({ length: 12 }, (_, id) => ({ id }));
    const page = (text: string) => queryRecords(many, new URLSearchParams(text), NAMES).items.map(({ id }) => id);
    assert.deepEqual(page('_page=2'), [10, 11]);
    assert.deepEqual(page('_page=2&_limit=5'), [5, 6, 7, 8, 9]);
    assert.deepEqual(page('_limit=2'), [0, 1]);
    assert.deepEqual(page('_page=4&_limit=5'), []);
});

test('the total counts the matching records, before paging', () => {
    assert.deepEqual(query('status=open&_sort=-name&_limit=1'), { items: [RECORDS[3]], total: 2 });
});

test('the page, limit and sort parameters answer to the configured names only', () => {
    const names = { page: 'p', limit: 'size', sort: 'order' };
    assert.deepEqual(ids('order=name&p=2&size=1', names), [1]);
    // Under other names, the defaults are fields like any other.
    assert.deepEqual(ids('_page=2', names), []);
});

test('a page or a limit that is not a whole number in range is refused', () => {
    for (const text of ['_page=0', '_page=x', '_page=1.5', '_page=', '_limit=-1']) {
        assert.throws(
            () => query(text),
            (error) => error instanceof QueryError && /must be a whole number/.test(error.message),
            text,
        );
    }
});
