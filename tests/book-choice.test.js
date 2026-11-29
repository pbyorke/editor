import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NEW_BOOK, nextChoice, chosenTitle } from '../js/lib/book-choice.js';

test('nothing is chosen to begin with', () => {
  assert.equal(nextChoice('', '', ['A Book', 'Rehearsal']), '');
  assert.equal(nextChoice('', '', []), '');
});
test('a chosen book stays chosen; one that has gone is dropped', () => {
  assert.equal(nextChoice('Rehearsal', '', ['A Book', 'Rehearsal']), 'Rehearsal');
  assert.equal(nextChoice('Gone', '', ['A Book']), '');
});
test('a new book stays "new" until it exists, then is chosen', () => {
  assert.equal(nextChoice(NEW_BOOK, '  Fresh Title ', ['A Book']), NEW_BOOK);
  assert.equal(nextChoice(NEW_BOOK, '  Fresh Title ', ['A Book', 'Fresh Title']), 'Fresh Title');
});
test('the title comes from the choice, and no choice is refused', () => {
  assert.equal(chosenTitle('A Book', 'ignored'), 'A Book');
  assert.equal(chosenTitle(NEW_BOOK, ' Fresh '), 'Fresh');
  assert.throws(() => chosenTitle('', 'typed'), /Choose a book/);
  assert.throws(() => chosenTitle(NEW_BOOK, '  '), /Type a book title/);
});
