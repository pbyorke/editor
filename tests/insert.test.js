import { test } from 'node:test';
import assert from 'node:assert/strict';
import { insertMark } from '../js/lib/insert.js';

test('the mark goes in at the cursor', () => {
  assert.deepEqual(insertMark('abcd', 2, 2, '¶', 2000), { value: 'ab¶cd', cursor: 3 });
});
test('it goes at the start and at the end', () => {
  assert.deepEqual(insertMark('abcd', 0, 0, '¶', 2000), { value: '¶abcd', cursor: 1 });
  assert.deepEqual(insertMark('abcd', 4, 4, '¶', 2000), { value: 'abcd¶', cursor: 5 });
});
test('selected text is replaced, as typing would', () => {
  assert.deepEqual(insertMark('abcd', 1, 3, '¶', 2000), { value: 'a¶d', cursor: 2 });
});
test('it can be used again and again', () => {
  let state = { value: '', cursor: 0 };
  for (let i = 0; i < 3; i++) state = insertMark(state.value, state.cursor, state.cursor, '¶', 2000);
  assert.deepEqual(state, { value: '¶¶¶', cursor: 3 });
});
test('with no cursor to go by, the mark goes at the end', () => {
  assert.deepEqual(insertMark('abcd', undefined, undefined, '¶', 2000), { value: 'abcd¶', cursor: 5 });
});
test('a mark that would pass the limit is refused', () => {
  assert.equal(insertMark('abcd', 4, 4, '¶', 4), null);
  assert.deepEqual(insertMark('abc', 3, 3, '¶', 4), { value: 'abc¶', cursor: 4 });
});
