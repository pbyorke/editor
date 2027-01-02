import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listRounds, roundFiles, cleanBook, epubChapters, everything, NOT_KEPT } from '../js/lib/archive.js';
import { stripComments } from '../js/lib/comment-file.js';
import { ideasFile } from '../js/lib/ideas.js';

const text = '# One\n\nSome words here.\n';
const say = (over = {}) => ({ id: 'c1', round: 1, parent: null, position: 11, editorId: 'e', name: 'Ann', body: 'Too short?', created: new Date(2026, 11, 3, 14, 10), deleted: false, ...over });

/** books: { id, title, chapters: [{ id, number, fileName, round, withdrawn, source, rounds, comments }] } */
function shop(books, box = { headings: [], ideas: [] }) {
  const book = id => books.find(b => b.id === id);
  const chapter = (b, c) => book(b).chapters.find(x => x.id === c);
  return {
    async listIdeaHeadings() { return box.headings; },
    async listIdeas() { return box.ideas; },
    async listBooks() { return books.map(({ id, title }) => ({ id, title })); },
    // As if from the browser's cache: only the IDs, numbers and state can be relied on.
    async listChapters(b, { all = false } = {}) {
      return book(b).chapters.filter(c => all || !c.withdrawn).map(({ id, number, fileName, withdrawn = false }) => ({ id, number, fileName, withdrawn, round: 1 }));
    },
    async getChapter(b, c) { return chapter(b, c); },
    async getSource(b, c) { return chapter(b, c).source; },
    async getTexts(b, c) { const { source, rounds = [] } = chapter(b, c); return { source, rounds }; },
    async getDraft(b, c, round) { return { round, edits: chapter(b, c).edits ?? {} }; },
    async getComments(b, c, round) { return (chapter(b, c).comments ?? []).filter(x => x.round === round); },
  };
}
const one = over => ({ id: 'ch-01', number: 1, fileName: '01-one.md', round: 1, source: text, ...over });
const two = over => ({ id: 'ch-02', number: 2, fileName: '02-two.md', round: 1, source: '# Two\n', ...over });
const names = files => files.map(f => f.name);

test('rounds are listed newest first, with gaps shown', async () => {
  const store = shop([{ id: 'b', title: 'My Book', chapters: [one({ round: 3, source: 'three', rounds: [{ round: 2, fileName: '01-old.md', text: 'two' }] })] }]);
  assert.deepEqual(await listRounds({ store }, { bookId: 'b', chId: 'ch-01' }), [
    { round: 3, fileName: '01-one.md', text: 'three' },
    { round: 2, fileName: '01-old.md', text: 'two' },
    { round: 1, fileName: '01-one.md', text: null },
  ]);
});
test('a round without comments is one file, exactly its text', () => {
  assert.deepEqual(roundFiles({ round: 2, fileName: '01-one.md', text }, []), [{ name: '01-one-round-2.md', text }]);
});
test('a round with comments is one file, and removing them gives back its text', () => {
  const [file, ...more] = roundFiles({ round: 2, fileName: '01-one.md', text }, [say()]);
  assert.deepEqual(more, []);
  assert.equal(file.name, '01-one-round-2-comments.md');
  assert.match(file.text, /Ann[^]*Too short\?/);
  assert.equal(stripComments(file.text), text);
});
test('comments are not lost when the text of their round was never kept', () => {
  const comments = [say({ position: 900 }), say({ id: 'c2', name: 'Bo', body: 'I agree.', position: 12 })];
  const files = roundFiles({ round: 1, fileName: '01-one.md', text: null }, comments);
  assert.deepEqual(names(files), ['01-one-round-1-comments.md']);
  assert.match(files[0].text, /Ann[^]*Too short\?/);
  assert.match(files[0].text, /Bo[^]*I agree\./);
  assert.equal(stripComments(files[0].text), NOT_KEPT);
});
test('a round with neither text nor comments has no file', () => {
  assert.deepEqual(roundFiles({ round: 1, fileName: '01-one.md', text: null }, []), []);
});
test('comments that cannot be put into the text without changing it go in a file of their own', () => {
  const odd = '# One\n\nWords.⟦9⟧\n';
  const files = roundFiles({ round: 2, fileName: '01-one.md', text: odd }, [say()]);
  assert.deepEqual(names(files), ['01-one-round-2.md', '01-one-round-2-comments.md']);
  assert.equal(files[0].text, odd);
  assert.match(files[1].text, /Too short\?/);
  assert.equal(stripComments(files[1].text), 'The text of this round is in the file beside this one.\n');
});
test('a clean book is the text of each chapter that is out, in order', async () => {
  const store = shop([{ id: 'b', title: 'My Book', chapters: [one(), two(), { ...two(), id: 'ch-03', number: 3, fileName: '03-gone.md', withdrawn: true }] }]);
  assert.deepEqual(await cleanBook({ store }, { bookId: 'b' }), [{ name: '01-one.md', text, pending: 0 }, { name: '02-two.md', text: '# Two\n', pending: 0 }]);
});
test('a clean book says which chapters have corrections not put out', async () => {
  const store = shop([{ id: 'b', title: 'My Book', chapters: [one({ edits: { 1: 'x', 0: 'y' } }), two()] }]);
  assert.deepEqual((await cleanBook({ store }, { bookId: 'b' })).map(f => f.pending), [2, 0]);
});
const full = () => shop([
  { id: 'my-book', title: 'My Book', chapters: [one({ round: 2, comments: [say()], rounds: [{ round: 1, fileName: '01-one.md', text }] }), two({ withdrawn: true })] },
  { id: 'other-book', title: 'Other: Book', chapters: [one()] },
]);
test('everything holds every book, every round and withdrawn chapters', async () => {
  assert.deepEqual(names(await everything({ store: full() })), [
    'My Book/01-one-round-2.md', 'My Book/01-one-round-1-comments.md', 'My Book/02-two-round-1.md', 'Other- Book/01-one-round-1.md',
  ]);
});
test('if any part cannot be read, there is no file at all', async () => {
  const store = full();
  store.getComments = async () => { throw new Error('offline'); };
  await assert.rejects(everything({ store }), /offline/);
});
test('a book title cannot make a stray folder', async () => {
  const titled = title => ({ id: 'the-id', title, chapters: [one()] });
  assert.deepEqual(names(await everything({ store: shop([titled('../Up')]) })), ['-Up/01-one-round-1.md']);
  assert.deepEqual(names(await everything({ store: shop([titled('A/B: C')]) })), ['A-B- C/01-one-round-1.md']);
  assert.deepEqual(names(await everything({ store: shop([titled('...')]) })), ['the-id/01-one-round-1.md']);
});
test('a chapter put out while its rounds are being read is read again', async () => {
  const chapter = one();
  const store = shop([{ id: 'b', title: 'My Book', chapters: [chapter] }]);
  store.getChapter = async () => ({ ...chapter });
  const read = store.getTexts;
  let first = true;
  store.getTexts = async (...where) => {
    if (first) Object.assign(chapter, { round: 2, source: 'new', rounds: [{ round: 1, fileName: '01-one.md', text }] });
    first = false;
    return read(...where);
  };
  assert.deepEqual((await listRounds({ store }, { bookId: 'b', chId: 'ch-01' })).map(r => [r.round, r.text]), [[2, 'new'], [1, text]]);
});
test('an EPUB takes each chapter out, in number order, with its drawing', async () => {
  const drawing = { image: 'data:image/png;base64,AA==' };
  const store = shop([{ id: 'b', title: 'My Book', chapters: [two({ title: 'Two' }), one({ title: 'One', edits: { 1: 'x' } }), { ...two(), id: 'ch-03', number: 3, withdrawn: true }] }]);
  store.getDrawing = async (bookId, chId) => { if (chId === 'ch-02') throw new Error('offline'); return drawing; };
  assert.deepEqual(await epubChapters({ store }, { bookId: 'b' }), [
    { number: 1, title: 'One', source: text, pending: 1, drawing },
    { number: 2, title: 'Two', source: '# Two\n', pending: 0, drawing: null },
  ]);
});

test('Download everything includes the idea box', async () => {
  const headings = [{ id: 'h', series: 'S', book: '' }];
  const ideas = [{ id: 'i', heading: 'h', text: 'A dog', by: 'Pat', created: new Date(2027, 0, 2), done: true }];
  assert.deepEqual(await everything({ store: shop([], { headings, ideas }) }), [{ name: 'Ideas.md', text: ideasFile(headings, ideas) }]);
  assert.deepEqual(await everything({ store: shop([]) }), []);
});
test('Download everything fails whole when the idea box cannot be read', async () => {
  const store = { ...shop([]), listIdeas: async () => { throw new Error('offline'); } };
  await assert.rejects(everything({ store }), /offline/);
});
