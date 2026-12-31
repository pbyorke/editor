// A chapter as paragraphs, for correcting it. Joining them unchanged gives the source back exactly.
import { FRONT_MATTER, noteRanges, maskHidden } from './text.js';
import { hasReservedMarks, stripComments } from './comment-file.js';

/**
 * head is the front matter and any blank lines before the first paragraph; from is
 * where a paragraph starts; gap is every line break and blank line after it.
 */
export function splitParagraphs(source) {
  const notes = noteRanges(source);
  const front = FRONT_MATTER.exec(source)?.[0].length ?? 0;
  const found = [];
  let current = null;
  let start = 0;
  for (const raw of source.split('\n')) {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    if (start >= front) {
      // A blank line inside a hidden note does not end the paragraph, or an edit could break the note.
      if (line.trim() === '' && !notes.some(([from, to]) => from < start && start < to)) current = null;
      else if (current) current.end = start + line.length;
      else found.push(current = { from: start, end: start + line.length });
    }
    start += raw.length + 1;
  }
  return {
    head: source.slice(0, found[0]?.from ?? source.length),
    parts: found.map(({ from, end }, i) => ({
      text: source.slice(from, end), gap: source.slice(end, found[i + 1]?.from ?? source.length), from,
    })),
  };
}

const count = (text, mark) => text.split(mark).length - 1;

/** Whether something a note in before hid can be read in after. */
function shows(before, after) {
  const visible = [maskHidden(before), maskHidden(after)];
  return noteRanges(before)
    .map(([from, to]) => before.slice(from, to).replaceAll('%%', '').trim())
    .some(note => note !== '' && count(visible[1], note) > count(visible[0], note));
}

/** What was typed, made to fit the book, or why it cannot be saved. chapter is the whole text. */
export function cleanEdit(original, typed, eol, chapter = original) {
  let text = typed.replace(/\r\n?/g, '\n').replace(/^(?:[ \t]*\n)+/, '').trimEnd();
  // A phone turns straight quotes into curly ones; keep to what a straight-quoted chapter uses.
  if (chapter.includes('"') && !/[“”]/.test(chapter)) text = text.replace(/[“”]/g, '"');
  if (chapter.includes("'") && !/[‘’]/.test(chapter)) text = text.replace(/[‘’]/g, "'");
  if (hasReservedMarks(text) || stripComments(text) !== text) return { ok: false, reason: 'reserved' };
  if (count(text, '%%') % 2 !== count(original, '%%') % 2) return { ok: false, reason: 'note' };
  if (shows(original, text)) return { ok: false, reason: 'shown' };
  return { ok: true, text: text.replaceAll('\n', eol) };
}

/** edits holds new text by paragraph number; an empty one deletes the paragraph. */
export function applyEdits(source, edits) {
  const { head, parts } = splitParagraphs(source);
  const kept = parts.map((p, i) => ({ text: edits[i] ?? p.text, gap: p.gap })).filter(p => p.text !== '');
  return head + kept.map((p, i) => p.text + (i === kept.length - 1 ? parts.at(-1).gap : p.gap)).join('');
}

const frontOf = text => FRONT_MATTER.exec(text)?.[0] ?? '';

/** Lines of --- at the top would be read as front matter, and everything between them hidden. */
export const changesFront = (source, edits) => frontOf(applyEdits(source, edits)) !== frontOf(source);
