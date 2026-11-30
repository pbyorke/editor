import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildThreads, threadsBy, threadWith } from '../js/lib/threads.js';

let tick = 0;
const c = (id, position, editorId, extra = {}) =>
  ({ id, parent: null, position, editorId, name: editorId, body: id, created: new Date(++tick * 1000), deleted: false, ...extra });

test('the thread holding a comment is found by the comment or by one of its replies', () => {
  const threads = buildThreads([c('first', 1, 'bo'), c('second', 2, 'bo'), c('answer', 2, 'me', { parent: 'second' })]);
  assert.equal(threadWith(threads, 'first').number, 1);
  assert.equal(threadWith(threads, 'answer').number, 2);
  assert.equal(threadWith(threads, 'missing'), undefined);
  assert.equal(threadWith(threads, null), undefined);
});

test('my comments: those I wrote or replied to, whole, with their numbers unchanged', () => {
  const threads = buildThreads([
    c('theirs', 1, 'bo'),
    c('mine', 2, 'me'),
    c('answered', 3, 'bo'),
    c('my-reply', 3, 'me', { parent: 'answered' }),
  ]);
  const own = threadsBy(threads, 'me');
  assert.deepEqual(own.map(t => [t.number, t.root.id]), [[2, 'mine'], [3, 'answered']]);
  assert.deepEqual(own[1].replies.map(r => r.id), ['my-reply']);
});

test('my comments: a deleted comment or reply of mine does not count', () => {
  const threads = buildThreads([
    c('gone', 1, 'me', { deleted: true }),
    c('their-reply', 1, 'bo', { parent: 'gone' }),
    c('theirs', 2, 'bo'),
    c('gone-reply', 2, 'me', { parent: 'theirs', deleted: true }),
  ]);
  assert.deepEqual(threadsBy(threads, 'me'), []);
});
