// Finding words in a chapter's text as the reader sees it.
import { maskHidden, parseBlocks } from './text.js';

const CONTEXT = 40;

// One character in, one out, so that positions still line up.
const fold = char => (/[‘’]/.test(char) ? "'" : /[“”]/.test(char) ? '"' : char.toLowerCase()[0]);
const folded = text => Array.from({ length: text.length }, (_, i) => fold(text[i])).join('');

/** A block's words as shown, and where each character of them sits in the chapter. */
function shownBlock(block) {
  let shown = '';
  const at = [];
  for (const span of block.spans) {
    for (let i = 0; i < span.text.length; i++) {
      const space = /\s/.test(span.text[i]);
      if (space && (shown === '' || shown.endsWith(' '))) continue;
      shown += space ? ' ' : span.text[i];
      at.push(span.start + i);
    }
  }
  return { shown: shown.trimEnd(), at };
}

function before(shown, from) {
  if (from <= CONTEXT) return shown.slice(0, from);
  const cut = shown.slice(from - CONTEXT, from);
  const whole = shown[from - CONTEXT - 1] === ' ' ? cut : cut.slice(cut.indexOf(' ') + 1);
  return `…${whole}`;
}

function after(shown, to) {
  if (shown.length - to <= CONTEXT) return shown.slice(to);
  const cut = shown.slice(to, to + CONTEXT);
  const space = cut.lastIndexOf(' ');
  const whole = shown[to + CONTEXT] === ' ' || space < 0 ? cut : cut.slice(0, space);
  return `${whole}…`;
}

/** What is looked for, tidied; empty when it is too short to look for. */
export function wanted(query) {
  const tidy = folded(query.replace(/\s+/g, ' ').trim());
  return tidy.length < 2 ? '' : tidy;
}

/** Every match in a chapter, in order: its place in the text, and its surroundings. */
export function findIn(text, query) {
  const sought = wanted(query);
  if (!sought) return [];
  const hits = [];
  for (const block of parseBlocks(maskHidden(text))) {
    const { shown, at } = shownBlock(block);
    const search = folded(shown);
    for (let from = search.indexOf(sought); from >= 0; from = search.indexOf(sought, from + sought.length)) {
      const to = from + sought.length;
      hits.push({ start: at[from], end: at[to - 1] + 1, before: before(shown, from), match: shown.slice(from, to), after: after(shown, to) });
    }
  }
  return hits;
}
