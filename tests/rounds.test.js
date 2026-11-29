import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readChapterFile, offerFiles, bookIdFor, chapterIdFor } from '../js/lib/chapter-file.js';
import { planPutOut, canTakeBack, canWithdraw } from '../js/lib/rounds.js';

test("reads both of Pete's layouts", () => {
  assert.deepEqual(readChapterFile('08-proof-proofed.md', '# Chapter 8: The Pier\n'), { number: 8, title: 'Chapter 8: The Pier' });
  assert.deepEqual(readChapterFile('Ch01 - Tide.md', '---\ntitle: Tide\n---\nText'), { number: 1, title: 'Tide' });
});
test('a heading beats the front matter, hidden headings do not count, quotes are removed', () => {
  assert.equal(readChapterFile('1.md', '---\ntitle: A\n---\n# B\n').title, 'B');
  assert.equal(readChapterFile('1.md', '%%\n# Hidden\n%%\n# Shown\r\n').title, 'Shown');
  assert.equal(readChapterFile('1.md', '---\ntitle: "Quoted"\n---\n').title, 'Quoted');
});
test('missing number or title is reported', () => {
  assert.deepEqual(readChapterFile('Index.md', 'text'), { number: null, title: null });
});
test('notes are left out and duplicates are not ticked', () => {
  const o = offerFiles([
    { name: 'CHANGES.md', text: '# C' }, { name: '02-x.md', text: '# B' }, { name: '01-edited.md', text: '# A' },
    { name: '01-draft.md', text: '# A' }, { name: '03.txt', text: '# T' },
  ]);
  assert.deepEqual(o.map(x => [x.name, x.ticked]), [['01-draft.md', false], ['01-edited.md', false], ['02-x.md', true]]);
});
test('ids come from the title and number', () => {
  assert.equal(bookIdFor('A Cargo That Belongs to No One'), 'a-cargo-that-belongs-to-no-one');
  assert.equal(bookIdFor("  Pete's Book! "), 'pete-s-book');
  assert.equal(chapterIdFor(7), 'ch-07');
  assert.throws(() => bookIdFor('!!!'));
});
test('round decisions', () => {
  const open = { round: 1, closesAt: new Date(2000), takenBack: false, withdrawn: false }, now = new Date(1000), later = new Date(3000);
  assert.deepEqual(planPutOut(null, 0, now), { ok: true, round: 1 });
  assert.deepEqual(planPutOut(open, 0, now), { ok: false, reason: 'open' });
  assert.deepEqual(planPutOut(open, 2, later), { ok: false, reason: 'not-taken-back' });
  assert.deepEqual(planPutOut(open, 0, later), { ok: true, round: 2 });
  assert.deepEqual(planPutOut({ ...open, takenBack: true }, 2, later), { ok: true, round: 2 });
  assert.deepEqual(planPutOut({ ...open, withdrawn: true }, 0, now), { ok: true, round: 2 });
});
test('take back only when closed and not withdrawn; withdraw only without comments', () => {
  const ch = { closesAt: new Date(2000), withdrawn: false };
  assert.equal(canTakeBack(ch, new Date(1000)), false);
  assert.equal(canTakeBack(ch, new Date(2000)), true);
  assert.equal(canTakeBack({ ...ch, withdrawn: true }, new Date(3000)), false);
  assert.equal(canWithdraw(0), true);
  assert.equal(canWithdraw(1), false);
});
