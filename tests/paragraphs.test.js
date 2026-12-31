import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitParagraphs, cleanEdit, applyEdits } from '../js/lib/paragraphs.js';

const join = ({ head, parts }) => head + parts.map(p => p.text + p.gap).join('');
const src = '---\ntitle: T\n---\n\n# One\n\nFirst.\n\n%% a\n\nnote %%\n\nLast.\n';

test('splitting and joining gives the source back', () => {
  for (const s of [src, src.replaceAll('\n', '\r\n'), '', '\n\n', 'no newline', 'a\n \n\nb\n\n\n']) {
    assert.equal(join(splitParagraphs(s)), s);
    for (const p of splitParagraphs(s).parts) assert.equal(s.slice(p.from, p.from + p.text.length), p.text);
  }
});
test('front matter is apart, and a note with a blank line in it stays whole', () => {
  assert.deepEqual(splitParagraphs(src).parts.map(p => p.text), ['# One', 'First.', '%% a\n\nnote %%', 'Last.']);
  assert.equal(splitParagraphs(src).head, '---\ntitle: T\n---\n\n');
});
test('edits replace, delete and add paragraphs, and nothing else moves', () => {
  assert.equal(applyEdits(src, {}), src);
  assert.equal(applyEdits(src, { 1: 'New.\n\nTwo.' }), src.replace('First.', 'New.\n\nTwo.'));
  assert.equal(applyEdits(src, { 1: '' }), src.replace('First.\n\n', ''));
  assert.equal(applyEdits(src, { 3: '' }), '---\ntitle: T\n---\n\n# One\n\nFirst.\n\n%% a\n\nnote %%\n');
});
test('an edit is tidied to fit the book', () => {
  assert.equal(cleanEdit('a "b" it\'s', '\n\n“c” ’d\nnext  \n\n', '\r\n').text, '"c" \'d\r\nnext');
  assert.equal(cleanEdit('a “b”', '“c”', '\n').text, '“c”');
  assert.equal(cleanEdit('a', '   \n ', '\n').text, '');
});
test('an edit cannot open or close a hidden note, or add comment marks', () => {
  assert.equal(cleanEdit('a %% n %%', 'a %% n', '\n').reason, 'note');
  assert.equal(cleanEdit('a', 'a %%', '\n').reason, 'note');
  assert.equal(cleanEdit('a', 'a ⟦1⟧', '\n').reason, 'reserved');
});
test('quotes follow the whole chapter, not only the paragraph', () => {
  const curly = 'He sat.\n\n“Go,” she said. It’s late.\n';
  assert.equal(cleanEdit('He sat.', 'He sat. “Well?” Don’t.', '\n', curly).text, 'He sat. “Well?” Don’t.');
  assert.equal(cleanEdit('He sat.', 'He sat. “Well?”', '\n', 'He sat.\n\n"Go."\n').text, 'He sat. "Well?"');
  assert.equal(cleanEdit('He sat.', 'He sat. “Well?”', '\n', 'He sat.\n').text, 'He sat. “Well?”');
});
test('an edit cannot show what a hidden note says, even with the marks in pairs', () => {
  const held = 'He left. %% Ann dies %% Rain.';
  assert.equal(cleanEdit(held, `%% ${held} %%`, '\n').reason, 'shown');
  assert.equal(cleanEdit('%% secret %%', 'secret', '\n').reason, 'shown');
  assert.equal(cleanEdit(held, 'He went. %% Ann dies %% Rain.', '\n').ok, true);
  assert.equal(cleanEdit(held, 'He left. Rain.', '\n').ok, true);
});
