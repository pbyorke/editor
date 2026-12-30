import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findIn } from '../js/lib/find.js';

const shown = hit => `${hit.before}[${hit.match}]${hit.after}`;

test('finds every match, ignoring capitals, and part of a word counts', () => {
  const text = 'The tide turned.\n\nTIDES come and go.';
  const hits = findIn(text, 'tide');
  assert.deepEqual(hits.map(shown), ['The [tide] turned.', '[TIDE]S come and go.']);
  assert.deepEqual(hits.map(h => text.slice(h.start, h.end)), ['tide', 'TIDE']);
});
test('none found, and fewer than 2 characters finds nothing', () => {
  assert.deepEqual(findIn('The tide turned.', 'harbor'), []);
  assert.deepEqual(findIn('aaaa', 'a'), []);
  assert.deepEqual(findIn('a  a', '   '), []);
});
test('straight and curly quotes and apostrophes are the same', () => {
  assert.equal(findIn('“Don’t go,” he said.', '"don\'t go,"').length, 1);
  assert.equal(findIn('"Don\'t go," he said.', '“don’t').length, 1);
});
test('italics do not split a word and a link matches the words it shows', () => {
  const text = 'It was un*believ*able at [[Old Pier|the old pier]].';
  const [word] = findIn(text, 'unbelievable');
  assert.equal(text.slice(word.start, word.end), 'un*believ*able');
  assert.equal(findIn(text, 'the old pier').length, 1);
  assert.equal(findIn(text, 'Old Pier|').length, 0);
});
test('a line break inside a paragraph is a space; a match does not cross paragraphs', () => {
  assert.equal(findIn('one\r\ntwo', 'one two').length, 1);
  assert.equal(findIn('one\n\ntwo', 'one two').length, 0);
});
test('hidden notes and front matter are never searched; headings are', () => {
  const text = '---\nsecret: yes\n---\n# The secret door\n\nHe waited %% secret note %% there.';
  assert.deepEqual(findIn(text, 'secret').map(shown), ['The [secret] door']);
  assert.equal(findIn(text, 'waited there').length, 1);
});
test('context is about 40 characters each side, cut between words', () => {
  const words = 'alpha bravo charlie delta echo foxtrot golf hotel india juliet';
  const [hit] = findIn(`${words} NEEDLE ${words}`, 'needle');
  assert.equal(hit.before, '…echo foxtrot golf hotel india juliet ');
  assert.equal(hit.after, ' alpha bravo charlie delta echo foxtrot…');
});
