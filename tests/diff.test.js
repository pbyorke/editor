import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wordDiff } from '../js/lib/diff.js';

test('only the words that differ are marked', () => {
  assert.deepEqual(wordDiff('He held her stiffly.', 'He held her gently.'), {
    before: [{ text: 'He held her ', changed: false }, { text: 'stiffly.', changed: true }],
    after: [{ text: 'He held her ', changed: false }, { text: 'gently.', changed: true }],
  });
});
test('a deleted or new paragraph is changed throughout', () => {
  assert.deepEqual(wordDiff('a b', ''), { before: [{ text: 'a b', changed: true }], after: [] });
  assert.deepEqual(wordDiff('', 'a b'), { before: [], after: [{ text: 'a b', changed: true }] });
});
test('each side still reads as it was', () => {
  const [a, b] = ['one two  three\nfour', 'one too three\nfour five'];
  const d = wordDiff(a, b);
  assert.equal(d.before.map(r => r.text).join(''), a);
  assert.equal(d.after.map(r => r.text).join(''), b);
});
