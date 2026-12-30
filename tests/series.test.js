import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupBooks, booksToSearch, nextPlace, seriesOrNone } from '../js/lib/series.js';

const two = { id: 's2', title: 'Series Two', author: '', order: 2 };
const one = { id: 's1', title: 'Series One', author: 'Author A', order: 1 };
const book = (id, seriesId, place) => ({ id, title: id, seriesId, place });
const shape = groups => groups.map(g => [g.series?.id ?? null, g.books.map(b => b.id)]);

test('series go by order, and books by place then title', () => {
  const books = [book('c', 's1', 2), book('b', 's1', 1), book('a', 's1', 2), book('d', 's2', 1)];
  assert.deepEqual(shape(groupBooks([two, one], books)), [['s1', ['b', 'a', 'c']], ['s2', ['d']]]);
});
test('series with equal orders go by title', () => {
  assert.deepEqual(shape(groupBooks([{ ...two, order: 1 }, one], [])), [['s1', []], ['s2', []]]);
});
test('books with no series, or a missing one, come last in title order', () => {
  const books = [book('z', 'gone', 1), book('y', null, null), { id: 'x', title: 'x' }];
  assert.deepEqual(shape(groupBooks([one], books)), [['s1', []], [null, ['x', 'y', 'z']]]);
});
test('with no series there is one group; with nothing there is none', () => {
  assert.deepEqual(shape(groupBooks([], [book('a')])), [[null, ['a']]]);
  assert.deepEqual(groupBooks([], []), []);
});
test('only open books in open series are searched', () => {
  const groups = groupBooks([one, two], [book('a', 's1', 1), book('b', 's1', 2), book('c', 's2', 1), book('d')]);
  assert.deepEqual(booksToSearch(groups, new Set(['s2']), new Set(['a'])).map(b => b.id), ['b', 'd']);
});
test('the next place follows the highest in that series', () => {
  const books = [book('a', 's1', 4), book('b', 's1', 1), book('c', 's2', 9), book('d')];
  assert.equal(nextPlace(books, 's1'), 5);
  assert.equal(nextPlace(books, 'empty'), 1);
});
test('when the series cannot be read the books are still listed, as with no series', async t => {
  t.mock.method(console, 'error', () => {});
  assert.deepEqual(await seriesOrNone({ listSeries: async () => { throw new Error('refused'); } }), []);
  assert.deepEqual(await seriesOrNone({}), []); // an older copy of the store, still in the browser
  assert.deepEqual(await seriesOrNone({ listSeries: async () => [one] }), [one]);
});
