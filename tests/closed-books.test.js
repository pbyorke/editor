import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadClosedBooks, setBookClosed, loadClosedSeries, setSeriesClosed } from '../js/lib/closed-books.js';
import { safeStorage } from '../js/lib/safe-storage.js';

test('every book starts open', () => {
  assert.deepEqual([...loadClosedBooks(safeStorage(null))], []);
});
test('closed books are remembered until opened again', () => {
  const s = safeStorage(null);
  setBookClosed(s, 'first', true);
  setBookClosed(s, 'second', true);
  setBookClosed(s, 'second', true);
  assert.deepEqual([...loadClosedBooks(s)], ['first', 'second']);
  setBookClosed(s, 'first', false);
  assert.deepEqual([...loadClosedBooks(s)], ['second']);
});
test('an unreadable or wrongly shaped stored value leaves every book open', () => {
  const s = safeStorage(null);
  for (const bad of ['not json', 'null', '{}', '"first"', '5']) {
    s.set('editor.closedBooks', bad);
    assert.deepEqual([...loadClosedBooks(s)], [], bad);
  }
});
test('blocked browser storage still works for the visit', () => {
  const blocked = () => { throw new Error('blocked'); };
  const s = safeStorage({ getItem: blocked, setItem: blocked, removeItem: blocked });
  setBookClosed(s, 'first', true);
  assert.deepEqual([...loadClosedBooks(s)], ['first']);
});
test('closed series are remembered apart from closed books', () => {
  const s = safeStorage(null);
  setBookClosed(s, 'same', true);
  assert.deepEqual([...loadClosedSeries(s)], []);
  setSeriesClosed(s, 'one', true);
  assert.deepEqual([...loadClosedSeries(s)], ['one']);
  assert.deepEqual([...loadClosedBooks(s)], ['same']);
});
