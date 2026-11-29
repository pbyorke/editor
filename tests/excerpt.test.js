import { test } from 'node:test';
import assert from 'node:assert/strict';
import { excerpt } from '../js/lib/excerpt.js';

const text = '# One\n\nShe counted them *twice* before she answered him.\n\nA second paragraph that is rather long and keeps on going well past the limit before it ends.\n';
const after = word => text.indexOf(word) + word.length;

test('shows the words the mark follows, without markdown signs', () => {
  assert.equal(excerpt(text, after('*twice*')), 'She counted them twice');
});
test('a long run is cut at a word, with an ellipsis', () => {
  const got = excerpt(text, after('it ends.'), 30);
  assert.ok(got.startsWith('…') && got.endsWith('before it ends.') && got.length <= 31, got);
  assert.ok(!/^…\s/.test(got) && text.includes(got.slice(1)));
});
test('stays inside the paragraph', () => {
  assert.equal(excerpt(text, after('A second')), 'A second');
});
test('a position outside any paragraph gives nothing', () => {
  assert.equal(excerpt(text, 6), '');
  assert.equal(excerpt('', 0), '');
});
