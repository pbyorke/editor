// Draws a chapter with its comment marks, and turns a click or tap into a position.
import { parseBlocks, snapPosition } from '../lib/text.js';
import { h } from './dom.js';

export function renderChapter(el, text, threads, { pending = null, active = null, onMark = () => {}, drawing = null, found = null } = {}) {
  const marks = threads.map(t => ({
    position: t.position,
    node: () => h('button', {
      class: t.number === active ? 'mark active' : 'mark', type: 'button', 'aria-label': `Comment ${t.number}`,
      onclick: event => { event.stopPropagation(); onMark(t.number); },
    }, String(t.number)),
  }));
  if (pending !== null) marks.push({ position: pending, node: () => h('span', { class: 'caret' }) });
  marks.sort((a, b) => a.position - b.position);

  const blocks = parseBlocks(text).map(block => {
    if (block.type === 'break') return h('hr');
    const tag = block.type === 'heading' ? `h${Math.min(block.level + 1, 6)}` : 'p';
    const box = h(tag);
    const here = marks.filter(m => m.position >= block.start && m.position <= block.end);
    const flush = upTo => { while (here.length && here[0].position <= upTo) box.append(here.shift().node()); };
    for (const span of block.spans) {
      let from = span.start;
      const end = span.start + span.text.length;
      flush(from);
      while (here.length && here[0].position < end) {
        const cut = here[0].position;
        box.append(...pieces(span, from, cut, found));
        flush(cut);
        from = cut;
      }
      box.append(...pieces(span, from, end, found));
    }
    flush(block.end);
    return box;
  });
  // The drawing, when there is one, heads the chapter.
  el.replaceChildren(...(drawing ? [drawing] : []), ...blocks);
}

/** A run of text, with any part of it that was found marked out. */
function pieces(span, from, to, found) {
  const cuts = [from, found?.start, found?.end, to].filter(c => c >= from && c <= to);
  return cuts.slice(1).map((end, i) => {
    const node = piece(span, cuts[i], end);
    return found && cuts[i] >= found.start && end <= found.end && end > cuts[i] ? h('mark', { class: 'found' }, node) : node;
  });
}

function piece(span, from, to) {
  let node = h('span', { 'data-start': String(from) }, span.text.slice(from - span.start, to - span.start));
  if (span.italic) node = h('em', {}, node);
  if (span.bold) node = h('strong', {}, node);
  return node;
}

/** The comment position for a point on the screen, or null if it is not on the text. */
export function positionFromPoint(el, x, y, text) {
  let node, offset;
  if (document.caretPositionFromPoint) {
    const caret = document.caretPositionFromPoint(x, y);
    [node, offset] = [caret?.offsetNode, caret?.offset];
  } else {
    const range = document.caretRangeFromPoint?.(x, y);
    [node, offset] = [range?.startContainer, range?.startOffset];
  }
  const span = node?.nodeType === Node.TEXT_NODE ? node.parentElement.closest('[data-start]') : null;
  if (!span || !el.contains(span)) return null;
  return snapPosition(text, Number(span.dataset.start) + offset);
}
