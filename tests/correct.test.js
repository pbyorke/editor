import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCorrections, saveParagraph, setDone, setSent, listChanges, putOutCorrections } from '../js/lib/correct.js';

const now = new Date(2026, 11, 20), later = new Date(2026, 11, 30);
const where = { bookId: 'my-book', chId: 'ch-01' };
const plain = '# One\n\nSome words here.\n';

/** A store in memory holding one chapter. */
function world(source = plain, chapter = {}) {
  const w = {
    chapter: { id: 'ch-01', number: 1, title: 'One', fileName: '01-one.md', text: source, round: 1, closesAt: new Date(2026, 11, 10), takenBack: false, withdrawn: false, ...chapter },
    source, draft: null, puts: [],
  };
  const store = {
    async getChapter() { return { ...w.chapter }; },
    async getSource() { return w.source; },
    async getComments() { return [{ id: 'c1' }]; },
    async listBooks() { return [{ id: 'my-book', title: 'My Book' }]; },
    async setClosing(b, c, closesAt) { w.chapter.closesAt = closesAt; },
    async getDraft(b, c, round) { return w.draft?.round === round ? structuredClone(w.draft) : { round, version: 0, edits: {}, done: [] }; },
    async changeDraft(b, c, round, change) {
      const draft = await this.getDraft(b, c, round);
      return w.draft = { ...change(draft), round, version: draft.version + 1 };
    },
    async putChapter(b, title, c, next, text, shelf, guard) {
      w.puts.push({ title, shelf, guard });
      w.chapter = { ...next }; w.source = text;
    },
  };
  w.deps = { store, now: () => now };
  w.save = (index, typed) => saveParagraph(w.deps, { ...where, round: w.chapter.round, index, typed });
  w.put = (version, closesAt = later) => putOutCorrections(w.deps, { ...where, round: w.chapter.round, version, closesAt });
  return w;
}

test('loading gives the text, its paragraphs, the draft and the comments', async () => {
  const got = await loadCorrections(world().deps, where);
  assert.equal(got.source, plain);
  assert.deepEqual(got.parts.map(p => p.text), ['# One', 'Some words here.']);
  assert.deepEqual(got.draft, { round: 1, version: 0, edits: {}, done: [] });
  assert.equal(got.comments.length, 1);
});
test('an edit is kept, undone, and dropped when typed back to the original', async () => {
  const w = world();
  assert.deepEqual((await w.save(1, 'Better words.')).edits, { 1: 'Better words.' });
  assert.deepEqual((await w.save(1, null)).edits, {});
  await w.save(1, 'Better words.');
  assert.deepEqual((await w.save(1, 'Some words here.\n')).edits, {});
});
test('saving an unchanged paragraph that ends in spaces is no change', async () => {
  const w = world('Line.  \n\nMore.\n');
  assert.deepEqual((await w.save(0, 'Line.  ')).edits, {});
});
test('a harmful edit is refused in words', async () => {
  const w = world();
  await assert.rejects(w.save(1, 'a %%'), /hidden note \(%%\)/);
  await assert.rejects(w.save(1, 'a ⟦1⟧'), /cannot contain ⟦ or ⟧/);
  await assert.rejects(w.save(9, 'x'), /paragraph was not found/);
  assert.equal(w.draft, null);
});
test('an open chapter, or one since put out, cannot be corrected', async () => {
  await assert.rejects(world(plain, { closesAt: later }).save(1, 'x'), /open\. Close it first/);
  await assert.rejects(saveParagraph(world(plain, { round: 2 }).deps, { ...where, round: 1, index: 1, typed: 'x' }), /put out since/);
  await assert.rejects(world(plain, { withdrawn: true }).save(1, 'x'), /withdrawn/);
});
test('corrections survive reopening and closing', async () => {
  const w = world();
  await w.save(1, 'Better.');
  w.chapter.closesAt = later;
  w.chapter.closesAt = new Date(2026, 11, 11);
  assert.deepEqual((await loadCorrections(w.deps, where)).draft.edits, { 1: 'Better.' });
});
test('a comment is marked done, and not done', async () => {
  const w = world();
  const done = on => setDone(w.deps, { ...where, round: 1, commentId: 'c1', done: on });
  await done(true);
  assert.deepEqual((await done(true)).done, ['c1']);
  assert.deepEqual((await done(false)).done, []);
});
test('the changes are listed in the order of the text', () => {
  assert.deepEqual(listChanges(plain, { 1: '', 0: '# Two' }), [
    { index: 0, before: '# One', after: '# Two' }, { index: 1, before: 'Some words here.', after: '' },
  ]);
});
test('putting out applies the corrections, with no take back first', async () => {
  const w = world('%% secret %%\n\n' + plain);
  const draft = await w.save(2, 'Better words.');
  assert.deepEqual(await w.put(draft.version), { round: 2 });
  assert.equal(w.source, '%% secret %%\n\n# One\n\nBetter words.\n');
  assert.ok(!w.chapter.text.includes('secret'));
  assert.equal(w.chapter.text.length, w.source.length);
  assert.deepEqual([w.chapter.round, w.chapter.takenBack, w.chapter.closesAt], [2, false, later]);
  assert.deepEqual(w.puts, [{ title: 'My Book', shelf: null, guard: { draftVersion: 1 } }]);
});
test('a changed heading renames the chapter; an unchanged one keeps the typed title', async () => {
  const typed = world(plain, { title: 'Typed at upload' });
  await typed.put((await typed.save(1, 'x')).version);
  assert.equal(typed.chapter.title, 'Typed at upload');
  const renamed = world();
  await renamed.put((await renamed.save(0, '# Two')).version);
  assert.equal(renamed.chapter.title, 'Two');
});
test('with no corrections the same text goes out as the next round', async () => {
  const w = world();
  await w.put(0);
  assert.deepEqual([w.source, w.chapter.round], [plain, 2]);
});
test('a past date, or corrections not the ones seen, are refused', async () => {
  const w = world();
  await w.save(1, 'x');
  await assert.rejects(w.put(1, new Date(2026, 11, 1)), /not passed/);
  await assert.rejects(w.put(0), /changed since you looked/);
  assert.equal(w.puts.length, 0);
});
test('an edit cannot turn the top of a chapter into front matter', async () => {
  const w = world('# One\n\n---\n\nFirst.\n\n---\n\nSecond.\n');
  await assert.rejects(w.save(0, ''), /hide the top of the chapter/);
  assert.equal(w.draft, null);
  w.draft = { round: 1, version: 1, edits: { 0: '' }, done: [] };
  await assert.rejects(w.put(1), /hide the top of the chapter/);
  assert.equal(w.puts.length, 0);
});
test('a chapter is sent for checking, with or without changes, and taken off the list', async () => {
  const w = world();
  const send = sent => setSent(w.deps, { ...where, round: 1, sent });
  assert.equal((await send(true)).sent, true);
  assert.equal((await w.save(1, 'x')).sent, true);
  assert.equal((await send(false)).sent, false);
  assert.deepEqual(w.draft.edits, { 1: 'x' });
});
test('an open chapter cannot be sent', async () => {
  await assert.rejects(setSent(world(plain, { closesAt: later }).deps, { ...where, round: 1, sent: true }), /open\. Close it first/);
});
