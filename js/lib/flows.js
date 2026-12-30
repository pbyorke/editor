// Pete's actions. The order is fixed: check, save to history, then change the store,
// so a failure part way leaves something that can safely be tried again.
import { readChapterFile, bookIdFor, chapterIdFor } from './chapter-file.js';
import { buildDownload, stripComments, countCommentBoxes, hasReservedMarks } from './comment-file.js';
import { planPutOut, canTakeBack, canWithdraw } from './rounds.js';
import { maskHidden } from './text.js';
import { pathFor } from './history.js';
import { formatStamp, isOpen } from './dates.js';

const isPlace = n => Number.isInteger(n) && n >= 1;
const refused = reason => ({ status: 'refused', reason });
// A chapter closed this recently may still be open by the server's clock.
const JUST_CLOSED = 10 * 60 * 1000;

async function mustFind(store, bookId, chId) {
  const chapter = await store.getChapter(bookId, chId);
  if (!chapter) throw new Error('That chapter was not found.');
  if (chapter.withdrawn) throw new Error('That chapter was withdrawn.');
  return chapter;
}

export async function putOut({ store, history, now }, { bookTitle, fileName, source, closesAt, number, title, confirmStrip, shelf = null }) {
  const found = readChapterFile(fileName, source);
  const chapterNumber = number ?? found.number;
  const chapterTitle = title?.trim() || found.title;
  const book = bookTitle.trim();
  if (!book) return refused('no-book');
  if (!Number.isInteger(chapterNumber) || chapterNumber < 0) return refused('no-number');
  if (!chapterTitle) return refused('no-title');
  const clean = stripComments(source);
  if (clean !== source && !confirmStrip) return { status: 'confirm-strip', boxes: countCommentBoxes(source) };
  if (hasReservedMarks(clean)) return refused('reserved-marks');
  if (!isOpen(closesAt, now())) return refused('past-date');

  // A book keeps the ID made from its first title, so a renamed one is found by its title.
  const books = await store.listBooks();
  const known = books.find(b => b.title === book);
  const bookId = known?.id ?? bookIdFor(book);
  // Otherwise this title would take over a book that now has another one.
  if (!known && books.some(b => b.id === bookId)) return refused('name-in-use');
  const newShelf = known ? null : shelf;
  if (newShelf && !isPlace(newShelf.place)) return refused('no-place');
  const chId = chapterIdFor(chapterNumber);
  const existing = await store.getChapter(bookId, chId);
  const count = existing ? await store.countAll(bookId, chId, existing.round) : 0;
  const plan = planPutOut(existing, count, now());
  if (!plan.ok) return refused(plan.reason);

  await history.save(pathFor(bookId, chapterNumber), clean, `${book}, chapter ${chapterNumber}: round ${plan.round} put out`);
  await store.putChapter(bookId, book, chId, {
    number: chapterNumber, title: chapterTitle, fileName, text: maskHidden(clean),
    round: plan.round, closesAt, takenBack: false, withdrawn: false,
  }, clean, newShelf);
  return { status: 'done', round: plan.round };
}

export async function takeBack({ store, history, now }, { bookId, chId, bookTitle }) {
  const chapter = await mustFind(store, bookId, chId);
  if (!canTakeBack(chapter, now())) throw new Error('This chapter is still open.');
  // Close it by the server's clock first, so no comment can arrive after the reading.
  if (now() - chapter.closesAt < JUST_CLOSED) await store.setClosing(bookId, chId, now(), false);
  const source = await store.getSource(bookId, chId);
  const comments = await store.getComments(bookId, chId, chapter.round);
  const text = buildDownload(source, comments, formatStamp);
  if (stripComments(text) !== source) {
    throw new Error('The comments could not be added without changing your text, so nothing was saved.');
  }
  await history.save(pathFor(bookId, chapter.number), text, `${bookTitle}, chapter ${chapter.number}: round ${chapter.round} commented`);
  await store.markTakenBack(bookId, chId);
  return { fileName: chapter.fileName, text };
}

/** Changes only the title shown. The ID, chapters, comments and history stay where they are. */
export async function renameBook({ store }, { bookId, title }) {
  const next = title.trim();
  if (!next) throw new Error('Type a book title.');
  const books = await store.listBooks();
  const book = books.find(b => b.id === bookId);
  if (!book) throw new Error('That book was not found.');
  if (books.some(b => b.id !== bookId && b.title.toLowerCase() === next.toLowerCase())) {
    throw new Error('Another book already has that title.');
  }
  if (next !== book.title) await store.renameBook(bookId, next);
}

/** Adds a series, or changes the one with this id. */
export async function saveSeries({ store }, { id, title, author, order }) {
  const next = { title: title.trim(), author: author.trim(), order };
  if (!next.title) throw new Error('Type a series title.');
  if (!isPlace(order)) throw new Error('Type a whole number, 1 or more.');
  const series = await store.listSeries();
  if (id && !series.some(s => s.id === id)) throw new Error('That series was not found.');
  if (series.some(s => s.id !== id && s.title.toLowerCase() === next.title.toLowerCase())) {
    throw new Error('Another series already has that title.');
  }
  await store.putSeries(id ?? store.newSeriesId(), next);
}

export async function removeSeries({ store }, { id }) {
  if ((await store.listBooks()).some(b => b.seriesId === id)) throw new Error('This series still has books, so it cannot be removed.');
  await store.removeSeries(id);
}

/** Puts a book in a series, or in none. Nothing else about the book changes. */
export async function placeBook({ store }, { bookId, seriesId, place }) {
  if (!(await store.listBooks()).some(b => b.id === bookId)) throw new Error('That book was not found.');
  if (!seriesId) return store.setBookSeries(bookId, { seriesId: null, place: null });
  if (!(await store.listSeries()).some(s => s.id === seriesId)) throw new Error('That series was not found.');
  if (!isPlace(place)) throw new Error('Type a whole number, 1 or more.');
  await store.setBookSeries(bookId, { seriesId, place });
}

/** The drawing is kept apart from the text, so rounds and comments are untouched. */
export async function addDrawing({ store }, { bookId, chId, drawing }) {
  await mustFind(store, bookId, chId);
  await store.putDrawing(bookId, chId, drawing);
}

export async function removeDrawing({ store }, { bookId, chId }) {
  await mustFind(store, bookId, chId);
  await store.removeDrawing(bookId, chId);
}

export async function changeDate({ store, now }, { bookId, chId, closesAt }) {
  const chapter = await mustFind(store, bookId, chId);
  const reopen = !isOpen(chapter.closesAt, now()) && isOpen(closesAt, now());
  await store.setClosing(bookId, chId, closesAt, reopen);
}

export async function withdrawChapter({ store, now }, { bookId, chId }) {
  const chapter = await mustFind(store, bookId, chId);
  const mustBeEmpty = async () => {
    if (!canWithdraw(await store.countAll(bookId, chId, chapter.round))) {
      throw new Error('This chapter has comments, so it cannot be withdrawn.');
    }
  };
  await mustBeEmpty();
  // Close it before the last look, so a comment cannot slip in between.
  if (isOpen(chapter.closesAt, now())) await store.setClosing(bookId, chId, now(), false);
  await mustBeEmpty();
  await store.withdraw(bookId, chId);
}

/** For good: the chapter and its comments leave the app. Git keeps what was saved. */
export async function removeChapter({ store }, { bookId, chId }) {
  const chapter = await store.getChapter(bookId, chId);
  if (!chapter) throw new Error('That chapter was not found.');
  if (!chapter.withdrawn) throw new Error('Only a withdrawn chapter can be removed.');
  await store.removeChapter(bookId, chId);
  await store.removeBookIfEmpty(bookId);
}
