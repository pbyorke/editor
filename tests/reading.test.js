import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasSelectionIn, textKey } from '../js/lib/reading.js';

const inside = { name: 'inside' }, outside = { name: 'outside' };
const article = { contains: node => node === inside };

test('a highlight in the text is a selection, not a tap', () => {
  assert.equal(hasSelectionIn({ isCollapsed: false, anchorNode: inside, focusNode: inside }, article), true);
  assert.equal(hasSelectionIn({ isCollapsed: false, anchorNode: outside, focusNode: inside }, article), true);
  assert.equal(hasSelectionIn({ isCollapsed: false, anchorNode: inside, focusNode: outside }, article), true);
});

test('a plain click, or a highlight elsewhere, is not', () => {
  assert.equal(hasSelectionIn({ isCollapsed: true, anchorNode: inside, focusNode: inside }, article), false);
  assert.equal(hasSelectionIn({ isCollapsed: false, anchorNode: outside, focusNode: outside }, article), false);
  assert.equal(hasSelectionIn(null, article), false);
});

const shown = { text: 'He held her.', threads: [{ position: 3, number: 1 }], pending: null, active: null, found: null, drawing: false };

test('the text is the same while nothing drawn in it has changed', () => {
  const later = { ...shown, threads: [{ position: 3, number: 1, root: { body: 'edited' }, replies: [{}] }] };
  assert.equal(textKey(later), textKey(shown));
});

test('the text is drawn again when something in it changes', () => {
  for (const change of [
    { text: 'He held them.' }, { threads: [] }, { threads: [{ position: 4, number: 1 }] },
    { pending: 2 }, { active: 1 }, { found: { start: 0, end: 2 } }, { drawing: true },
  ]) assert.notEqual(textKey({ ...shown, ...change }), textKey(shown), JSON.stringify(change));
});
