// Turns the rounds kept in the database into files to download.
import { ideasFile } from './ideas.js';
import { buildDownload, stripComments } from './comment-file.js';
import { formatStamp } from './dates.js';

/** Stands in for a text replaced before the app kept them. */
export const NOT_KEPT = 'The text of this round is not in the app. It is in the editor-books history on GitHub.\n';
const BESIDE = 'The text of this round is in the file beside this one.\n';

/** Every round of a chapter, newest first. The text is null where it was not kept. */
export async function listRounds({ store }, { bookId, chId }) {
  let chapter = await store.getChapter(bookId, chId), texts, before;
  // Read again if the chapter was put out meanwhile, or a text could get the wrong round's number.
  do {
    before = chapter;
    texts = await store.getTexts(bookId, chId);
    chapter = await store.getChapter(bookId, chId);
    if (!chapter) throw new Error('That chapter was not found.');
  } while (chapter.round !== before?.round);
  const { source, rounds } = texts;
  const kept = new Map(rounds.map(r => [r.round, r]));
  kept.set(chapter.round, { round: chapter.round, fileName: chapter.fileName, text: source });
  return Array.from({ length: chapter.round }, (_, i) => chapter.round - i)
    .map(round => kept.get(round) ?? { round, fileName: chapter.fileName, text: null });
}

/** One round as files: usually one, with its comments in it if it has any. */
export function roundFiles({ round, fileName, text }, comments) {
  const base = `${fileName.replace(/\.(md|markdown)$/i, '')}-round-${round}`;
  const plain = { name: `${base}.md`, text };
  const commented = source => ({ name: `${base}-comments.md`, text: buildDownload(source, comments, formatStamp) });
  if (!comments.length) return text === null ? [] : [plain];
  if (text === null) return [commented(NOT_KEPT)];
  const file = commented(text);
  return stripComments(file.text) === text ? [file] : [plain, commented(BESIDE)];
}

/** The current text of every chapter that is out, under its own file name. pending counts
    corrections made in the app and not yet put out, which are not in the text. */
export async function cleanBook({ store }, { bookId }) {
  const chapters = await store.listChapters(bookId, { fresh: true });
  return Promise.all(chapters.map(async ({ id, fileName }) => {
    // The listing may be old, so the round is asked for afresh.
    const { round } = await store.getChapter(bookId, id);
    const [text, draft] = await Promise.all([store.getSource(bookId, id), store.getDraft(bookId, id, round)]);
    return { name: fileName, text, pending: Object.keys(draft.edits).length };
  }));
}

/** The chapters a book is made of, in number order. A drawing that cannot be read is left out. */
export async function epubChapters({ store }, { bookId }) {
  const chapters = await store.listChapters(bookId, { fresh: true });
  const found = await Promise.all(chapters.map(async ({ id }) => {
    const { round, number, title } = await store.getChapter(bookId, id);
    const [source, draft, drawing] = await Promise.all([
      store.getSource(bookId, id), store.getDraft(bookId, id, round), store.getDrawing(bookId, id).catch(() => null),
    ]);
    return { number, title, source, pending: Object.keys(draft.edits).length, drawing };
  }));
  return found.sort((a, b) => a.number - b.number);
}

const folderFor = ({ id, title }) => title.replace(/[/\\:*?"<>|]/g, '-').replace(/^\.+/, '') || id;

/** Every round of every chapter, withdrawn ones too. One failure fails it all: a partial copy could pass for a whole one. */
export async function everything({ store }) {
  const files = [];
  for (const book of await store.listBooks({ fresh: true })) {
    const chapters = await store.listChapters(book.id, { all: true, fresh: true });
    const found = await Promise.all(chapters.map(async ({ id }) => {
      const rounds = await listRounds({ store }, { bookId: book.id, chId: id });
      return Promise.all(rounds.map(async r => roundFiles(r, await store.getComments(book.id, id, r.round))));
    }));
    files.push(...found.flat(2).map(f => ({ ...f, name: `${folderFor(book)}/${f.name}` })));
  }
  const [headings, ideas] = await Promise.all([store.listIdeaHeadings(), store.listIdeas()]);
  if (ideas.length) files.push({ name: 'Ideas.md', text: ideasFile(headings, ideas) });
  return files;
}
