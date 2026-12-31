import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkText } from '../js/lib/check.js';
import { maskHidden } from '../js/lib/text.js';

const source = '---\ntitle: T\n---\n\n# One\n\nSome words here.\n\nMore words.\n';
const at = words => source.indexOf(words) + words.length;
const say = (id, editorId, name, body, over = {}) => ({ id, editorId, name, body, parent: null, position: at('Some words'), created: new Date(2026, 0, Number(id.slice(1))), deleted: false, ...over });
const build = (over = {}) => checkText({ bookTitle: 'My Book', chapter: { title: 'One', text: maskHidden(source) }, source,
  draft: { edits: { 1: 'Better words here.' }, done: ['c1'] },
  comments: [say('c1', 'ea', 'Ann Lee', 'Weak?'), say('c2', 'eb', 'Bo', 'ann lee is right. Ann agrees. Annual?', { parent: 'c1' })], ...over });

test('the text holds the changes, the comments and the corrected chapter', () => {
  const text = build();
  assert.match(text, /^You are checking corrections/);
  assert.match(text, /Book: My Book\nTitle: One\n/);
  assert.match(text, /=== CHANGES \(1\) ===\nChange 1\nOld: Some words here\.\nNew: Better words here\./);
  assert.match(text, /Comment 1, on change 1, after "Some words"\nReviewer 1: Weak\?\n  Reply from Reviewer 2: .*\nMarked done: yes/);
  assert.ok(text.endsWith('# One\n\nBetter words here.\n\nMore words.\n'));
  assert.ok(!text.includes('title: T'));
});
test('no reviewer is named, even inside another comment', () => {
  const text = build();
  assert.doesNotMatch(text, /Ann Lee|\bAnn\b|\bBo\b/i);
  assert.match(text, /Reviewer 1 is right\. Reviewer 1 agrees\. Annual\?/);
});
test('nothing changed, no comments, a deleted paragraph and a comment elsewhere', () => {
  assert.match(build({ draft: { edits: {}, done: [] }, comments: [] }), /Nothing has been changed\.[^]*=== COMMENTS \(0\) ===\nNone\./);
  assert.match(build({ draft: { edits: { 1: '' }, done: [] } }), /New: \(deleted\)/);
  assert.match(build({ draft: { edits: { 2: 'x' }, done: [] } }), /Comment 1, on an unchanged paragraph/);
});
test('a first name that is also a word is replaced only when written as a name', () => {
  const text = build({ comments: [say('c1', 'ea', 'Will Stone', 'Weak?'), say('c2', 'eb', 'Bo', 'He will go, Will is right, says will stone.', { parent: 'c1' })] });
  assert.match(text, /He will go, Reviewer 1 is right, says Reviewer 1\./);
});
