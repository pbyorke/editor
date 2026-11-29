import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draftKey, saveDraft, loadDraft, clearDraft } from '../js/lib/drafts.js';
import { safeStorage } from '../js/lib/safe-storage.js';

const draft = { round: 2, id: 'abc', parent: null, position: 4, body: 'half a thought', edit: false };

test('one draft per chapter', () => {
  assert.equal(draftKey('my-book', 'ch-01'), 'editor.draft.my-book.ch-01');
});
test('a draft comes back as saved and can be cleared', () => {
  const s = safeStorage(null);
  saveDraft(s, 'k', draft);
  assert.deepEqual(loadDraft(s, 'k'), draft);
  clearDraft(s, 'k');
  assert.equal(loadDraft(s, 'k'), null);
});
test('an unreadable or empty stored value gives no draft', () => {
  const s = safeStorage(null);
  for (const bad of ['not json', 'null', '{}', '{"body":""}', '{"body":5,"id":"a"}']) {
    s.set('k', bad);
    assert.equal(loadDraft(s, 'k'), null, bad);
  }
});
