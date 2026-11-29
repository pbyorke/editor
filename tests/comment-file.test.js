import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maskHidden, snapPosition } from '../js/lib/text.js';
import { buildThreads } from '../js/lib/threads.js';
import { buildDownload, stripComments, countCommentBoxes, hasReservedMarks } from '../js/lib/comment-file.js';

let tick = 0;
const c = (id, position, body, extra = {}) =>
  ({ id, parent: null, position, editorId: 'e1', name: 'Ann', body, created: new Date(++tick * 1000), deleted: false, ...extra });
const f = () => '2026-12-03 14:10';

test('threads are numbered in text order, replies in time order', () => {
  const t = buildThreads([c('late', 20, 'b'), c('early', 5, 'a'), c('r1', 20, 'one', { parent: 'late' }), c('r2', 20, 'two', { parent: 'late' })]);
  assert.deepEqual(t.map(x => [x.number, x.root.id]), [[1, 'early'], [2, 'late']]);
  assert.deepEqual(t[1].replies.map(r => r.id), ['r1', 'r2']);
});
test('a reply whose comment is missing is still kept', () => {
  assert.equal(buildThreads([c('r', 3, 'lost?', { parent: 'gone' })]).length, 1);
});
test('box follows the paragraph, mark sits at the spot', () => {
  const s = 'He held her stiffly.\n\nNext.\n';
  const out = buildDownload(s, [c('a', 20, 'Too cold?')], f);
  assert.equal(out, 'He held her stiffly.⟦1⟧\n\n> [!comment] 1 · Ann · 2026-12-03 14:10\n> Too cold?\n\nNext.\n');
  assert.equal(stripComments(out), s);
});
test('replies nest inside the box and blank lines stay inside', () => {
  const out = buildDownload('One.\n', [c('a', 4, 'x\n\ny'), c('r', 4, 'z', { parent: 'a', name: 'Bo' })], f);
  assert.equal(out, 'One.⟦1⟧\n\n> [!comment] 1 · Ann · 2026-12-03 14:10\n> x\n>\n> y\n>\n> > [!reply] Bo · 2026-12-03 14:10\n> > z\n');
});
const sources = [
  'One two.\n\nThree four.\n', 'One two.', 'One two.\r\n\r\nThree four.\r\n', '# H\n> quoted\n\nText *it*.\n',
  '---\ntitle: T\n---\n%% note %%\n\nBody [[Link]].\n', 'Para one.\n---\nPara two.\n', 'Quote:\n\n> kept\n\nEnd.\n\n\n',
];
const nasty = '> [!comment] 9 · x · 2026-01-01 00:00\n⟦3⟧\n\n> deeper — “quotes” 😀';
test('round trip is exact for every shape', () => {
  for (const s of sources) {
    for (const word of [0, s.lastIndexOf(' ') + 1]) {
      const at = snapPosition(maskHidden(s), maskHidden(s).search(/\S/) + word) ?? 0;
      const cs = [c('a', at, nasty), c('b', at, 'second'), c('r', at, 'reply\r\nline', { parent: 'a' })];
      const out = buildDownload(s, cs, f);
      assert.notEqual(out, s);
      assert.equal(stripComments(out), s, JSON.stringify(s));
    }
  }
});
test('windows files get windows line ends', () => {
  const out = buildDownload('A.\r\n', [c('a', 2, 'x\ny')], f);
  assert.ok(!/[^\r]\n/.test(out));
});
test('a box is not put inside a hidden note that opens on the paragraph', () => {
  const s = 'Text here. %% start\nmore %%\n\nNext.\n';
  const out = buildDownload(s, [c('a', 10, 'x')], f);
  assert.ok(out.indexOf('> [!comment]') > out.indexOf('more %%'));
  assert.equal(stripComments(out), s);
});
test('same spot gives two marks', () => {
  assert.match(buildDownload('One two.\n', [c('a', 8, 'x'), c('b', 8, 'y')], f), /two\.⟦1⟧⟦2⟧/);
});
test('deleted comments are left out unless answered', () => {
  const s = 'One two.\n';
  assert.equal(buildDownload(s, [c('a', 8, '', { deleted: true })], f), s);
  assert.match(buildDownload(s, [c('a', 8, '', { deleted: true }), c('r', 8, 'still', { parent: 'a' })], f), /> \(deleted\)/);
});
test('removal copes with an edited file', () => {
  assert.equal(stripComments('A.⟦1⟧ B ⟦7⟧\n> [!comment] 1 · A · 2026-12-03 14:10\n> x\n'), 'A. B \n');
});
test('boxes are counted', () => {
  assert.equal(countCommentBoxes(buildDownload('A.\n\nB.\n', [c('a', 2, 'x'), c('b', 6, nasty)], f)), 2);
});
test("Pete's own boxes are left alone", () => {
  const s = '> [!note] mine\n> keep\n';
  assert.equal(stripComments(s), s);
});
test('reserved marks in the text itself are detected', () => {
  assert.equal(hasReservedMarks('odd ⟦ here'), true);
  assert.equal(hasReservedMarks(buildDownload('A.\n', [c('a', 2, '⟦')], f)), false);
});
test('a mark is never put inside a hidden note', () => {
  const s = '%% secret %%\nWords.\n';
  const out = buildDownload(s, [c('a', 5, 'x')], f);
  assert.ok(out.includes('%% secret %%⟦1⟧'));
  assert.equal(stripComments(out), s);
});
