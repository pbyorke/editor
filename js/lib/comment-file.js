// Writes comments into a chapter as Obsidian boxes, and takes them out again.
// Rule that must always hold: stripComments(buildDownload(source, ...)) === source.
import { maskHidden, noteRanges, parseBlocks, snapPosition } from './text.js';
import { buildThreads } from './threads.js';

const HEADER = String.raw`> \[!comment\] \d+ · [^\r\n]* · \d{4}-\d{2}-\d{2} \d{2}:\d{2}[ \t]*`;
// A box, with the line break before it and the blank line before that, if any.
const BOX = new RegExp(String.raw`(?:^|(?:\r?\n){1,2})${HEADER}(?=\r?\n|$)(?:\r?\n>[^\r\n]*)*`, 'g');
const MARK = /⟦\d+⟧/g;

export const stripComments = text => text.replace(BOX, '').replace(MARK, '');

export const countCommentBoxes = text => [...text.matchAll(new RegExp(`^${HEADER}\r?$`, 'gm'))].length;

export const hasReservedMarks = text => /[⟦⟧]/.test(stripComments(text));

export function buildDownload(source, comments, formatStamp) {
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const shown = maskHidden(source);
  const blocks = parseBlocks(shown);
  const notes = noteRanges(source);
  const inserts = [];
  for (const thread of buildThreads(comments)) {
    const at = markPlace(shown, blocks, thread.position);
    inserts.push({ at, kind: 0, number: thread.number, text: `⟦${thread.number}⟧` });
    inserts.push({ at: boxPlace(source, blocks, notes, at), kind: 1, number: thread.number, text: box(thread, eol, formatStamp) });
  }
  inserts.sort((a, b) => a.at - b.at || a.kind - b.kind || a.number - b.number);
  let out = '';
  let done = 0;
  for (const insert of inserts) {
    out += source.slice(done, insert.at) + insert.text;
    done = insert.at;
  }
  return out + source.slice(done);
}

/**
 * The database accepts any number as a position, so it is checked again here:
 * a mark always goes at the end of a visible word, never in a note or front matter.
 */
function markPlace(shown, blocks, position) {
  const asked = snapPosition(shown, position);
  if (asked !== null) return asked;
  const words = blocks.filter(b => b.type !== 'break' && snapPosition(shown, b.end) !== null);
  const before = words.findLast(b => b.end <= position);
  if (before) return snapPosition(shown, before.end);
  return words.length ? snapPosition(shown, words[0].start) : shown.length;
}

/**
 * A box goes at the end of a line that is followed by a blank line (or by nothing)
 * and is outside any hidden note. So removing it can never take a line of the text
 * with it, and Obsidian never draws a line of the text inside it.
 */
function boxPlace(source, blocks, notes, position) {
  const lineEnd = from => {
    const next = source.indexOf('\n', from);
    if (next < 0) return source.length;
    return source[next - 1] === '\r' ? next - 1 : next;
  };
  const block = blocks.find(b => position <= b.end) ?? blocks.at(-1);
  let end = lineEnd(Math.max(block ? block.end : source.length, position));
  while (end < source.length) {
    const nextStart = source.indexOf('\n', end) + 1;
    if (nextStart === 0) return source.length;
    const nextEnd = lineEnd(nextStart);
    const inNote = notes.some(([from, to]) => from < end && end < to);
    if (!inNote && source.slice(nextStart, nextEnd).trim() === '') return end;
    end = nextEnd;
  }
  return end;
}

// In a comment, these would hide the rest of the file in Obsidian.
const harmless = text => text.replace(/%(?=%)/g, '% ').replace(/<!--/g, '< !--');

function box({ number, root, replies }, eol, formatStamp) {
  const heading = (kind, c) => `[!${kind}] ${kind === 'comment' ? `${number} · ` : ''}${harmless(c.name.replace(/\s+/g, ' '))} · ${formatStamp(c.created)}`;
  const quote = (prefix, line) => (line ? `${prefix} ${line}` : prefix);
  const lines = body => harmless(body).split(/\r\n|\r|\n/);
  const out = [`> ${heading('comment', root)}`, ...lines(root.deleted ? '(deleted)' : root.body).map(l => quote('>', l))];
  for (const reply of replies) {
    out.push('>', `> > ${heading('reply', reply)}`, ...lines(reply.body).map(l => quote('> >', l)));
  }
  return eol + eol + out.join(eol);
}
