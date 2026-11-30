import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { offerFiles, shownName, markdownFiles } from '../js/lib/chapter-file.js';

const file = (name, path) => ({ name, path, text: '# T' });

test('a file from a folder is shown with its folder; a single file by its name', () => {
  assert.equal(shownName(file('08-x.md', 'Book/review-copy/08-x.md')), 'Book/review-copy/08-x.md');
  assert.equal(shownName(file('08-x.md', '')), '08-x.md');
  assert.equal(shownName({ name: '08-x.md' }), '08-x.md');
});
test('files from folders are listed folder by folder, so same-named copies are told apart', () => {
  const offered = offerFiles([
    file('09-x.md', 'Book/review-copy/09-x.md'), file('08-x.md', 'Book/review-copy/08-x.md'),
    file('09-x.md', 'Book/old/09-x.md'), file('08-x.md', 'Book/old/08-x.md'),
  ]);
  assert.deepEqual(offered.map(shownName), [
    'Book/old/08-x.md', 'Book/old/09-x.md', 'Book/review-copy/08-x.md', 'Book/review-copy/09-x.md',
  ]);
});
test('only markdown files are kept for cleaning', () => {
  const kept = markdownFiles([{ name: 'a.md' }, { name: 'B.MD' }, { name: 'c.markdown' }, { name: 'd.png' }, { name: 'md' }]);
  assert.deepEqual(kept.map(f => f.name), ['a.md', 'B.MD', 'c.markdown']);
});
// A chapter once showed greyed out in a chooser (gap 19), so nothing filters by type.
test('no file chooser on the manager page filters by file type', () => {
  assert.doesNotMatch(readFileSync(new URL('../js/manager.js', import.meta.url), 'utf8'), /\baccept:/);
});
