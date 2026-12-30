import { test } from 'node:test';
import assert from 'node:assert/strict';
import { putOut, takeBack, changeDate, withdrawChapter, removeChapter, renameBook, addDrawing, removeDrawing, saveSeries, removeSeries, placeBook } from '../js/lib/flows.js';

// In-memory stand-ins that behave like the real store and history.
function world() {
  const chapters = new Map(), sources = new Map(), comments = [], writes = [], saved = new Map(), commits = [];
  const key = (b, c) => `${b}/${c}`;
  const books = new Map(), shelves = new Map(), series = new Map();
  const store = {
    fail: false,
    async listBooks() { return [...books].map(([id, title]) => ({ id, title, ...shelves.get(id) })); },
    async listSeries() { return [...series].map(([id, data]) => ({ id, ...data })); },
    newSeriesId: () => `s-${series.size + 1}`,
    async putSeries(id, data) { series.set(id, data); },
    async removeSeries(id) { series.delete(id); },
    async setBookSeries(b, shelf) { shelves.set(b, shelf); },
    async renameBook(b, title) { writes.push('rename'); books.set(b, title); },
    async putDrawing(b, c, drawing) { writes.push(['drawing', key(b, c), drawing.image]); },
    async removeDrawing(b, c) { writes.push(['no drawing', key(b, c)]); },
    async getChapter(b, c) { return chapters.get(key(b, c)) ?? null; },
    async getSource(b, c) { return sources.get(key(b, c)); },
    async getComments(b, c, round) { return comments.filter(x => x.key === key(b, c) && x.round === round); },
    async countAll(b, c, round) { return (await this.getComments(b, c, round)).length; },
    async putChapter(b, title, c, chapter, source, shelf) {
      if (this.fail) throw new Error('store down');
      writes.push('put'); books.set(b, title); if (shelf) shelves.set(b, shelf); chapters.set(key(b, c), { id: c, ...chapter }); sources.set(key(b, c), source);
    },
    async setClosing(b, c, closesAt, reopen) { writes.push(['closing', reopen]); Object.assign(chapters.get(key(b, c)), { closesAt }, reopen ? { takenBack: false } : {}); },
    async markTakenBack(b, c) { writes.push('taken'); chapters.get(key(b, c)).takenBack = true; },
    async withdraw(b, c) { writes.push('withdraw'); chapters.get(key(b, c)).withdrawn = true; },
  };
  const history = {
    fail: false,
    async save(path, content, message) {
      if (this.fail) throw new Error('GitHub down');
      if (saved.get(path) === content) return { committed: false };
      saved.set(path, content); commits.push(message); return { committed: true };
    },
  };
  let time = new Date(2026, 11, 1);
  const deps = { store, history, now: () => time };
  const addComment = (round = 1) => comments.push({ key: 'my-book/ch-01', round, id: `c${comments.length}`, parent: null, position: 10, editorId: 'e', name: 'Ann', body: 'hm', created: time, deleted: false });
  return { deps, store, history, books, chapters, sources, writes, saved, commits, addComment, later: d => { time = d; } };
}
const closes = new Date(2026, 11, 11, 23, 59), after = new Date(2026, 11, 12);
const source = '# One\n\n%% secret %%\nSome words here.\n';
const input = (extra = {}) => ({ bookTitle: 'My Book', fileName: '01-one.md', source, closesAt: closes, ...extra });
const where = { bookId: 'my-book', chId: 'ch-01', bookTitle: 'My Book' };

test('putting out saves to history first, then stores the chapter', async () => {
  const w = world();
  assert.deepEqual(await putOut(w.deps, input()), { status: 'done', round: 1 });
  assert.equal(w.saved.get('my-book/chapter-01.md'), source);
  assert.deepEqual(w.commits, ['My Book, chapter 1: round 1 put out']);
  assert.deepEqual(w.chapters.get('my-book/ch-01'), { id: 'ch-01', number: 1, title: 'One', fileName: '01-one.md', text: w.chapters.get('my-book/ch-01').text, round: 1, closesAt: closes, takenBack: false, withdrawn: false });
});
test('hidden notes are kept from editors and kept in the download', async () => {
  const w = world();
  await putOut(w.deps, input());
  const shown = w.chapters.get('my-book/ch-01').text;
  assert.ok(!shown.includes('secret'));
  assert.equal(shown.length, source.length);
  assert.equal(w.sources.get('my-book/ch-01'), source);
  w.later(after);
  assert.ok((await takeBack(w.deps, where)).text.includes('%% secret %%'));
});
test('if history fails, nothing is stored', async () => {
  const w = world(); w.history.fail = true;
  await assert.rejects(putOut(w.deps, input()), /GitHub down/);
  assert.deepEqual(w.writes, []);
});
test('if storing fails, trying again finishes the same round', async () => {
  const w = world(); w.store.fail = true;
  await assert.rejects(putOut(w.deps, input()), /store down/);
  w.store.fail = false;
  assert.deepEqual(await putOut(w.deps, input()), { status: 'done', round: 1 });
});
test('a file with comment boxes asks first, then stores none', async () => {
  const w = world();
  const boxed = '# One\n\nWords.⟦1⟧\n\n> [!comment] 1 · Ann · 2026-12-03 14:10\n> hm\n';
  assert.deepEqual(await putOut(w.deps, input({ source: boxed })), { status: 'confirm-strip', boxes: 1 });
  assert.deepEqual(w.writes, []);
  assert.equal(w.saved.size, 0);
  assert.equal((await putOut(w.deps, input({ source: boxed, confirmStrip: true }))).status, 'done');
  assert.equal(w.sources.get('my-book/ch-01'), '# One\n\nWords.\n');
});
test('a stray mark also asks first', async () => {
  assert.deepEqual(await putOut(world().deps, input({ source: '# One\n\nWords.⟦4⟧\n' })), { status: 'confirm-strip', boxes: 0 });
});
test('each refusal', async () => {
  const reason = async (w, extra) => (await putOut(w.deps, input(extra))).reason;
  assert.equal(await reason(world(), { fileName: 'one.md' }), 'no-number');
  assert.equal(await reason(world(), { source: 'no heading' }), 'no-title');
  assert.equal(await reason(world(), { bookTitle: ' ' }), 'no-book');
  assert.equal(await reason(world(), { source: '# One\n\nodd ⟦ here' }), 'reserved-marks');
  assert.equal(await reason(world(), { closesAt: new Date(2026, 10, 1) }), 'past-date');
  const w = world(); await putOut(w.deps, input());
  assert.equal(await reason(w, {}), 'open');
  w.addComment(); w.later(after);
  assert.equal(await reason(w, { closesAt: new Date(2027, 0, 1) }), 'not-taken-back');
});
test('a typed number and title win over the file', async () => {
  const w = world();
  await putOut(w.deps, input({ fileName: 'x.md', source: 'plain', number: 3, title: 'Three' }));
  assert.equal(w.chapters.get('my-book/ch-03').title, 'Three');
});
test('taking back an open chapter writes nothing', async () => {
  const w = world(); await putOut(w.deps, input()); w.writes.length = 0;
  await assert.rejects(takeBack(w.deps, where), /still open/);
  assert.deepEqual(w.writes, []);
});
test('take back builds the file, commits it and allows the next round', async () => {
  const w = world(); await putOut(w.deps, input()); w.addComment(); w.later(after);
  const got = await takeBack(w.deps, where);
  assert.equal(got.fileName, '01-one.md');
  assert.match(got.text, /\[!comment\] 1 · Ann/);
  assert.equal(w.saved.get('my-book/chapter-01.md'), got.text);
  assert.equal(w.commits.at(-1), 'My Book, chapter 1: round 1 commented');
  await takeBack(w.deps, where);
  assert.equal(w.commits.length, 2);
  assert.equal((await putOut(w.deps, input({ closesAt: new Date(2027, 0, 1) }))).round, 2);
});
test('if history fails, the chapter is not marked taken back', async () => {
  const w = world(); await putOut(w.deps, input()); w.later(after); w.history.fail = true;
  await assert.rejects(takeBack(w.deps, where));
  assert.equal(w.chapters.get('my-book/ch-01').takenBack, false);
});
test('a later date reopens a closed chapter; closing early does not', async () => {
  const w = world(); await putOut(w.deps, input()); w.writes.length = 0;
  await changeDate(w.deps, { ...where, closesAt: new Date(2026, 11, 20) });
  await changeDate(w.deps, { ...where, closesAt: w.deps.now() });
  w.later(after);
  await changeDate(w.deps, { ...where, closesAt: new Date(2027, 0, 1) });
  assert.deepEqual(w.writes, [['closing', false], ['closing', false], ['closing', true]]);
});
test('a file that would not survive removal is never saved', async () => {
  const w = world(); await putOut(w.deps, input()); w.later(after); w.commits.length = 0;
  w.sources.set('my-book/ch-01', '# One\n\nWords.⟦9⟧\n');
  await assert.rejects(takeBack(w.deps, where), /nothing was saved/);
  assert.equal(w.commits.length, 0);
  assert.equal(w.chapters.get('my-book/ch-01').takenBack, false);
});
test("a chapter that has only just closed is sealed by the server's clock before reading", async () => {
  const w = world(); await putOut(w.deps, input()); w.writes.length = 0;
  const read = w.store.getComments.bind(w.store);
  w.store.getComments = async (...a) => { w.writes.push('read'); return read(...a); };
  w.later(after);
  await takeBack(w.deps, where);
  assert.deepEqual(w.writes, [['closing', false], 'read', 'taken']);
  w.writes.length = 0; w.later(new Date(2026, 11, 20));
  await takeBack(w.deps, where);
  assert.deepEqual(w.writes, ['read', 'taken']);
});
test('a comment arriving while a chapter is being withdrawn stops the withdrawal', async () => {
  const w = world(); await putOut(w.deps, input()); w.writes.length = 0;
  const close = w.store.setClosing.bind(w.store);
  w.store.setClosing = async (...a) => { w.addComment(); return close(...a); };
  await assert.rejects(withdrawChapter(w.deps, where), /has comments/);
  assert.equal(w.chapters.get('my-book/ch-01').withdrawn, false);
  assert.equal(w.chapters.get('my-book/ch-01').closesAt.getTime(), w.deps.now().getTime());
});
test('only a withdrawn chapter can be removed, and an emptied book goes with it', async () => {
  const w = world(); await putOut(w.deps, input()); w.writes.length = 0;
  w.store.removeChapter = async () => { w.writes.push('remove chapter'); };
  w.store.removeBookIfEmpty = async () => { w.writes.push('remove book if empty'); };
  await assert.rejects(removeChapter(w.deps, where), /withdrawn/);
  await assert.rejects(removeChapter(w.deps, { ...where, chId: 'ch-09' }), /not found/);
  assert.deepEqual(w.writes, []);
  await withdrawChapter(w.deps, where); w.writes.length = 0;
  await removeChapter(w.deps, where);
  assert.deepEqual(w.writes, ['remove chapter', 'remove book if empty']);
});
test('withdraw only without comments', async () => {
  const w = world(); await putOut(w.deps, input()); w.addComment();
  await assert.rejects(withdrawChapter(w.deps, where), /has comments/);
  const clean = world(); await putOut(clean.deps, input()); await withdrawChapter(clean.deps, where);
  assert.equal(clean.chapters.get('my-book/ch-01').withdrawn, true);
});

const renamed = async () => {
  const w = world(); await putOut(w.deps, input());
  await renameBook(w.deps, { bookId: 'my-book', title: '  New Name ' });
  w.later(after);
  return w;
};
const nextRound = extra => input({ closesAt: new Date(2027, 0, 1), ...extra });

test('renaming changes only the title of the book', async () => {
  const w = await renamed();
  assert.deepEqual([...w.books], [['my-book', 'New Name']]);
  assert.deepEqual([...w.chapters.keys()], ['my-book/ch-01']);
});
test('a renamed book is put out under its new title and stays the same book', async () => {
  const w = await renamed();
  assert.deepEqual(await putOut(w.deps, nextRound({ bookTitle: 'New Name', source: `${source}Revised.\n` })), { status: 'done', round: 2 });
  assert.deepEqual([...w.books], [['my-book', 'New Name']]);
  assert.deepEqual([...w.saved.keys()], ['my-book/chapter-01.md']);
  assert.equal(w.commits.at(-1), 'New Name, chapter 1: round 2 put out');
});
test('comments left behind still block a renamed book', async () => {
  const w = await renamed(); w.addComment();
  assert.equal((await putOut(w.deps, nextRound({ bookTitle: 'New Name' }))).reason, 'not-taken-back');
});
test('an old title cannot take a renamed book back to its old name', async () => {
  const w = await renamed(); w.writes.length = 0; w.commits.length = 0;
  assert.deepEqual(await putOut(w.deps, nextRound()), { status: 'refused', reason: 'name-in-use' });
  assert.deepEqual(w.writes, []);
  assert.deepEqual(w.commits, []);
  assert.deepEqual([...w.books], [['my-book', 'New Name']]);
});
test('renaming needs a title that no other book has', async () => {
  const w = world(); await putOut(w.deps, input()); await putOut(w.deps, input({ bookTitle: 'Other' }));
  w.writes.length = 0;
  await assert.rejects(renameBook(w.deps, { bookId: 'my-book', title: '  ' }), /Type a book title/);
  await assert.rejects(renameBook(w.deps, { bookId: 'my-book', title: 'OTHER' }), /already has that title/);
  await assert.rejects(renameBook(w.deps, { bookId: 'gone', title: 'Fine' }), /not found/);
  await renameBook(w.deps, { bookId: 'my-book', title: 'My Book' });
  assert.deepEqual(w.writes, []);
  await renameBook(w.deps, { bookId: 'my-book', title: 'MY BOOK' });
  assert.deepEqual(w.writes, ['rename']);
});

test('a drawing can be added to and removed from an open or a closed chapter', async () => {
  const w = world(); await putOut(w.deps, input()); w.writes.length = 0; w.commits.length = 0;
  await addDrawing(w.deps, { ...where, drawing: { image: 'one' } });
  w.later(after);
  await removeDrawing(w.deps, where);
  assert.deepEqual(w.writes, [['drawing', 'my-book/ch-01', 'one'], ['no drawing', 'my-book/ch-01']]);
  assert.deepEqual(w.commits, []);
  assert.equal(w.chapters.get('my-book/ch-01').round, 1);
});
test('no drawing goes to a chapter that is missing or withdrawn', async () => {
  const w = world(); await putOut(w.deps, input()); await withdrawChapter(w.deps, where); w.writes.length = 0;
  await assert.rejects(addDrawing(w.deps, { ...where, drawing: { image: 'one' } }), /withdrawn/);
  await assert.rejects(addDrawing(w.deps, { ...where, chId: 'ch-09', drawing: { image: 'one' } }), /not found/);
  assert.deepEqual(w.writes, []);
});
test('a series is added, tidied and changed', async () => {
  const w = world();
  await saveSeries(w.deps, { title: ' Series One ', author: ' Author A ', order: 1 });
  const [made] = await w.store.listSeries();
  assert.deepEqual(made, { id: made.id, title: 'Series One', author: 'Author A', order: 1 });
  await saveSeries(w.deps, { id: made.id, title: 'series one', author: '', order: 2 });
  assert.deepEqual(await w.store.listSeries(), [{ id: made.id, title: 'series one', author: '', order: 2 }]);
});
test('a series needs a title of its own and a whole number', async () => {
  const w = world();
  await saveSeries(w.deps, { title: 'Series One', author: '', order: 1 });
  await assert.rejects(saveSeries(w.deps, { title: ' ', author: '', order: 1 }), /Type a series title/);
  await assert.rejects(saveSeries(w.deps, { title: ' SERIES one ', author: '', order: 2 }), /already has that title/);
  for (const order of [0, -1, 1.5, NaN]) await assert.rejects(saveSeries(w.deps, { title: 'Two', author: '', order }), /whole number/);
  assert.equal((await w.store.listSeries()).length, 1);
});
test('a series is removed only once it has no books', async () => {
  const w = world();
  await saveSeries(w.deps, { title: 'Series One', author: '', order: 1 });
  const [{ id }] = await w.store.listSeries();
  await putOut(w.deps, input({ shelf: { seriesId: id, place: 1 } }));
  await assert.rejects(removeSeries(w.deps, { id }), /still has books/);
  await placeBook(w.deps, { bookId: 'my-book', seriesId: null, place: NaN });
  await removeSeries(w.deps, { id });
  assert.deepEqual(await w.store.listSeries(), []);
});
test('placing a book checks the book, the series and the number', async () => {
  const w = world();
  await putOut(w.deps, input());
  await saveSeries(w.deps, { title: 'Series One', author: '', order: 1 });
  const [{ id }] = await w.store.listSeries();
  await assert.rejects(placeBook(w.deps, { bookId: 'none', seriesId: id, place: 1 }), /book was not found/);
  await assert.rejects(placeBook(w.deps, { bookId: 'my-book', seriesId: 'gone', place: 1 }), /series was not found/);
  await assert.rejects(placeBook(w.deps, { bookId: 'my-book', seriesId: id, place: 0 }), /whole number/);
  await placeBook(w.deps, { bookId: 'my-book', seriesId: id, place: 3 });
  assert.deepEqual(await w.store.listBooks(), [{ id: 'my-book', title: 'My Book', seriesId: id, place: 3 }]);
});
test('a new book takes its series; later chapters never change it', async () => {
  const w = world();
  await putOut(w.deps, input({ shelf: { seriesId: 's1', place: 1 } }));
  await putOut(w.deps, input({ fileName: '02-two.md', shelf: { seriesId: 's2', place: 7 } }));
  assert.deepEqual(await w.store.listBooks(), [{ id: 'my-book', title: 'My Book', seriesId: 's1', place: 1 }]);
});
test('a new book in a series needs a number, checked before anything is saved', async () => {
  const w = world();
  assert.deepEqual(await putOut(w.deps, input({ shelf: { seriesId: 's1', place: 0 } })), { status: 'refused', reason: 'no-place' });
  assert.deepEqual([w.writes, w.commits], [[], []]);
});
