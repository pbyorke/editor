import { test } from 'node:test';
import assert from 'node:assert/strict';
import { neighbors, arrowStep, chapterLabel, splitLabel } from '../js/lib/navigation.js';

test('the "Chapter x:" at the start of a label is set apart', () => {
  assert.deepEqual(splitLabel('Chapter 7: The Long Pier'), { lead: 'Chapter 7:', rest: ' The Long Pier' });
  assert.deepEqual(splitLabel('Chapter Seven: Piers: Two'), { lead: 'Chapter Seven:', rest: ' Piers: Two' });
  assert.deepEqual(splitLabel('Chapter 7 The Long Pier'), { lead: 'Chapter 7', rest: ' The Long Pier' });
  assert.deepEqual(splitLabel('7. The Long Pier'), { lead: '7.', rest: ' The Long Pier' });
});
test('a label with no number at the start is taken whole', () => {
  assert.deepEqual(splitLabel('Prologue'), { lead: 'Prologue', rest: '' });
  assert.deepEqual(splitLabel('Chapters of My Life'), { lead: 'Chapters of My Life', rest: '' });
});

test('a title that already gives the chapter number is shown as it is', () => {
  assert.equal(chapterLabel({ number: 7, title: 'Chapter 7: The Long Pier' }), 'Chapter 7: The Long Pier');
  assert.equal(chapterLabel({ number: 7, title: 'CHAPTER Seven' }), 'CHAPTER Seven');
  assert.equal(chapterLabel({ number: 7, title: '7. The Long Pier' }), '7. The Long Pier');
});
test('a title without a number is given one', () => {
  assert.equal(chapterLabel({ number: 7, title: 'The Long Pier' }), 'Chapter 7: The Long Pier');
  assert.equal(chapterLabel({ number: 2, title: '1984 and After' }), 'Chapter 2: 1984 and After');
  assert.equal(chapterLabel({ number: 0, title: 'Prologue' }), 'Prologue');
});

const book = [{ id: 'ch-01' }, { id: 'ch-02' }, { id: 'ch-04' }];

test('a middle chapter has one on each side, and a place in the book', () => {
  assert.deepEqual(neighbors(book, 'ch-02'), { previous: book[0], next: book[2], place: '2 of 3' });
});
test('the first and last chapters stop at the ends', () => {
  assert.deepEqual(neighbors(book, 'ch-01'), { previous: null, next: book[1], place: '1 of 3' });
  assert.deepEqual(neighbors(book, 'ch-04'), { previous: book[1], next: null, place: '3 of 3' });
});
test('a chapter that is not in the list has nowhere to go', () => {
  assert.deepEqual(neighbors(book, 'ch-03'), { previous: null, next: null, place: '' });
  assert.deepEqual(neighbors([], 'ch-01'), { previous: null, next: null, place: '' });
});

const press = (key, extra = {}) => ({ key, target: { tagName: 'BODY' }, ...extra });

test('the left and right arrow keys step back and forward', () => {
  assert.equal(arrowStep(press('ArrowLeft')), -1);
  assert.equal(arrowStep(press('ArrowRight')), 1);
  assert.equal(arrowStep(press('ArrowDown')), 0);
});
test('arrows used with another key keep their usual meaning', () => {
  for (const held of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey', 'defaultPrevented', 'repeat']) {
    assert.equal(arrowStep(press('ArrowLeft', { [held]: true })), 0, held);
  }
});
test('arrows inside a box being typed in do not leave the chapter', () => {
  for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT']) {
    assert.equal(arrowStep(press('ArrowRight', { target: { tagName } })), 0, tagName);
  }
});
