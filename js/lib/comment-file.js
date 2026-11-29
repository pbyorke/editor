// Writes comments into a chapter as Obsidian boxes, and takes them out again.
// Rule that must always hold: stripComments(buildDownload(source, ...)) === source.
import { maskHidden, noteRanges, parseBlocks } from './text.js';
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
  const blocks = parseBlocks(maskHidden(source));
  const notes = noteRanges(source);
  const inserts = [];
  for (const thread of buildThreads(comments)) {
    let at = Math.min(Math.max(thread.position, 0), source.length);
    // A position inside a hidden note moves to its end, so the mark can be seen.
    at = notes.find(([from, to]) => from < at && at < to)?.[1] ?? at;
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

/** The end of the paragraph holding the position, moved past any hidden note open there. */
function boxPlace(source, blocks, notes, position) {
  const block = blocks.find(b => position <= b.end) ?? blocks.at(-1);
  let end = Math.max(block ? block.end : source.length, position);
  for (const [from, to] of notes) {
    if (from < end && end < to) {
      const next = source.indexOf('\n', to);
      end = next < 0 ? source.length : next - (source[next - 1] === '\r' ? 1 : 0);
    }
  }
  return end;
}

function box({ number, root, replies }, eol, formatStamp) {
  const heading = (kind, c) => `[!${kind}] ${kind === 'comment' ? `${number} · ` : ''}${c.name.replace(/\s+/g, ' ')} · ${formatStamp(c.created)}`;
  const quote = (prefix, line) => (line ? `${prefix} ${line}` : prefix);
  const lines = body => body.split(/\r\n|\r|\n/);
  const out = [`> ${heading('comment', root)}`, ...lines(root.deleted ? '(deleted)' : root.body).map(l => quote('>', l))];
  for (const reply of replies) {
    out.push('>', `> > ${heading('reply', reply)}`, ...lines(reply.body).map(l => quote('> >', l)));
  }
  return eol + eol + out.join(eol);
}
