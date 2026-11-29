// The words a comment mark follows, so a comment can be read away from its chapter.
import { parseBlocks } from './text.js';

export function excerpt(text, position, max = 60) {
  const block = parseBlocks(text).find(b => position >= b.start && position <= b.end);
  if (!block) return '';
  const words = block.spans
    .filter(span => span.start < position)
    .map(span => span.text.slice(0, position - span.start))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
  if (words.length <= max) return words;
  const tail = words.slice(-max - 1);
  return `…${tail.slice(tail.indexOf(' ') + 1)}`;
}
