// Correcting a closed chapter in the app. Corrections wait in a draft until the chapter is put out.
import { splitParagraphs, cleanEdit, applyEdits, changesFront } from './paragraphs.js';
import { readChapterFile } from './chapter-file.js';
import { maskHidden } from './text.js';
import { isOpen } from './dates.js';

const REFUSED = {
  note: 'That would open or close a hidden note (%%). Keep the %% marks in pairs.',
  reserved: 'The text cannot contain ⟦ or ⟧.',
  shown: 'That would show a hidden note to reviewers.',
  front: 'That would hide the top of the chapter: a line of --- cannot begin it.',
};
// A chapter closed this recently may still be open by the server's clock.
const JUST_CLOSED = 10 * 60 * 1000;

async function mustFind(store, bookId, chId) {
  const chapter = await store.getChapter(bookId, chId);
  if (!chapter) throw new Error('That chapter was not found.');
  if (chapter.withdrawn) throw new Error('That chapter was withdrawn.');
  return chapter;
}

async function mustBeClosed({ store, now }, { bookId, chId, round }) {
  const chapter = await mustFind(store, bookId, chId);
  if (isOpen(chapter.closesAt, now())) throw new Error('This chapter is open. Close it first.');
  if (chapter.round !== round) throw new Error('This chapter has been put out since you opened it. Reload the page.');
  return chapter;
}

export async function loadCorrections({ store }, { bookId, chId }) {
  // The chapter is read first: should it be put out meanwhile, saving is refused.
  const chapter = await mustFind(store, bookId, chId);
  const [source, draft, comments] = await Promise.all([
    store.getSource(bookId, chId), store.getDraft(bookId, chId, chapter.round), store.getComments(bookId, chId, chapter.round),
  ]);
  return { chapter, source, ...splitParagraphs(source), draft, comments };
}

/** Saves one paragraph. A typed of null restores the text as it was put out. */
export async function saveParagraph(deps, { bookId, chId, round, index, typed }) {
  await mustBeClosed(deps, { bookId, chId, round });
  const source = await deps.store.getSource(bookId, chId);
  const original = splitParagraphs(source).parts[index]?.text;
  if (original === undefined) throw new Error('That paragraph was not found.');
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  let text = null;
  if (typed !== null) {
    const clean = cleanEdit(original, typed, eol, source);
    if (!clean.ok) throw new Error(REFUSED[clean.reason]);
    if (clean.text !== cleanEdit(original, original, eol, source).text) text = clean.text;
  }
  return deps.store.changeDraft(bookId, chId, round, draft => {
    const edits = { ...draft.edits };
    if (text === null) delete edits[index];
    else edits[index] = text;
    if (changesFront(source, edits)) throw new Error(REFUSED.front);
    return { ...draft, edits };
  });
}

/** A reminder that a comment has been dealt with. */
export async function setDone(deps, { bookId, chId, round, commentId, done }) {
  await mustBeClosed(deps, { bookId, chId, round });
  return deps.store.changeDraft(bookId, chId, round, draft => {
    const others = draft.done.filter(id => id !== commentId);
    return { ...draft, done: done ? [...others, commentId] : others };
  });
}

/** Puts a chapter on the list of those waiting to be checked, or takes it off. */
export async function setSent(deps, { bookId, chId, round, sent }) {
  await mustBeClosed(deps, { bookId, chId, round });
  return deps.store.changeDraft(bookId, chId, round, draft => ({ ...draft, sent }));
}

export function listChanges(source, edits) {
  const { parts } = splitParagraphs(source);
  return Object.keys(edits).map(Number).sort((a, b) => a - b)
    .map(index => ({ index, before: parts[index].text, after: edits[index] }));
}

/** version is that of the draft whose changes were looked at. */
export async function putOutCorrections(deps, { bookId, chId, round, version, closesAt }) {
  const { store, now } = deps;
  const chapter = await mustBeClosed(deps, { bookId, chId, round });
  if (!isOpen(closesAt, now())) throw new Error('Choose a closing date that has not passed.');
  // Close it by the server's clock first, so no comment can arrive late.
  if (now() - chapter.closesAt < JUST_CLOSED) await store.setClosing(bookId, chId, now(), false);
  const source = await store.getSource(bookId, chId);
  const draft = await store.getDraft(bookId, chId, round);
  if (draft.version !== version) throw new Error('The corrections changed since you looked. Look at What changed again.');
  if (changesFront(source, draft.edits)) throw new Error(REFUSED.front);
  const next = applyEdits(source, draft.edits);
  const { number, fileName } = chapter;
  const heading = readChapterFile(fileName, next).title;
  const title = heading && heading !== readChapterFile(fileName, source).title ? heading : chapter.title;
  const book = (await store.listBooks()).find(b => b.id === bookId);
  await store.putChapter(bookId, book.title, chId, {
    id: chId, number, title, fileName, text: maskHidden(next), round: round + 1, closesAt, takenBack: false, withdrawn: false,
  }, next, null, { draftVersion: version });
  return { round: round + 1 };
}
