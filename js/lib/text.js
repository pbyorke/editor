// Reading the markdown the books use. Every position is an index into the text.

const blank = s => s.replace(/[^\r\n]/g, ' ');

export const FRONT_MATTER = /^---\r?\n(?:[\s\S]*?\r?\n)?---(?=\r?\n|$)/;

/** The [from, to) ranges of %% hidden notes %%. An unclosed note runs to the end. */
export function noteRanges(source) {
  const text = source.replace(FRONT_MATTER, blank);
  const ranges = [];
  let from = 0;
  for (;;) {
    const open = text.indexOf('%%', from);
    if (open < 0) return ranges;
    const close = text.indexOf('%%', open + 2);
    from = close < 0 ? text.length : close + 2;
    ranges.push([open, from]);
  }
}

/** Front matter and %% hidden notes %% become spaces, so nothing moves. */
export function maskHidden(source) {
  return noteRanges(source).reduce(
    (text, [from, to]) => text.slice(0, from) + blank(text.slice(from, to)) + text.slice(to),
    source.replace(FRONT_MATTER, blank),
  );
}

const HEADING = /^ {0,3}(#{1,6})[ \t]+/;
const BREAK = /^ {0,3}(-{3,}|\*{3,}|_{3,})[ \t]*$/;

/** Blocks are runs of lines; headings and rule lines stand alone. */
export function parseBlocks(text) {
  const blocks = [];
  let current = null;
  let start = 0;
  for (const raw of text.split('\n')) {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    const end = start + line.length;
    const heading = HEADING.exec(line);
    if (line.trim() === '') current = null;
    else if (current && line.startsWith('>')) current.end = end;
    else if (heading) blocks.push(current = { type: 'heading', level: heading[1].length, start, end, body: start + heading[0].length });
    else if (BREAK.test(line)) blocks.push(current = { type: 'break', start, end, body: end });
    else if (current?.type === 'paragraph') current.end = end;
    else blocks.push(current = { type: 'paragraph', start, end, body: start });
    start += raw.length + 1;
  }
  return blocks.map(({ body, ...block }) => ({ ...block, spans: block.type === 'break' ? [] : spansIn(text, body, block.end) }));
}

const LINK = /\[\[([^[\]\n|]*)(\|[^[\]\n]*)?\]\]/g;

/** Visible pieces of text between from and to, with their style. */
function spansIn(text, from, to) {
  const slice = text.slice(from, to);
  const hidden = [];
  const styles = [];
  let plain = slice;
  for (const m of slice.matchAll(LINK)) {
    const shownFrom = m.index + 2 + (m[2] ? m[1].length + 1 : 0);
    const end = m.index + m[0].length;
    hidden.push([m.index, shownFrom], [end - 2, end]);
    plain = plain.slice(0, m.index) + 'x'.repeat(m[0].length) + plain.slice(end);
  }
  const openers = [];
  for (const m of plain.matchAll(/\*+/g)) {
    const length = m[0].length;
    if (length > 3) continue;
    const canClose = m.index > 0 && !/\s/.test(plain[m.index - 1]);
    const canOpen = m.index + length < plain.length && !/\s/.test(plain[m.index + length]);
    const match = canClose ? openers.findLastIndex(o => o.length === length) : -1;
    if (match >= 0) {
      const open = openers[match];
      openers.length = match;
      hidden.push([open.index, open.index + length], [m.index, m.index + length]);
      styles.push({ from: open.index + length, to: m.index, italic: length !== 2, bold: length !== 1 });
    } else if (canOpen) openers.push({ index: m.index, length });
  }
  const cuts = [...new Set([0, slice.length, ...hidden.flat(), ...styles.flatMap(s => [s.from, s.to])])].sort((a, b) => a - b);
  const spans = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const [a, b] = [cuts[i], cuts[i + 1]];
    if (hidden.some(([x, y]) => a >= x && b <= y)) continue;
    const inside = styles.filter(s => a >= s.from && b <= s.to);
    spans.push({ text: slice.slice(a, b), start: from + a, italic: inside.some(s => s.italic), bold: inside.some(s => s.bold) });
  }
  return spans;
}

/** Where a comment goes for a tap at offset: the end of that word. */
export function snapPosition(text, offset) {
  const block = parseBlocks(text).find(b => offset >= b.start && offset <= b.end);
  if (!block || block.type === 'break') return null;
  const body = block.type === 'heading' ? block.start + HEADING.exec(text.slice(block.start, block.end))[0].length : block.start;
  // Spaces inside a [[link]] do not separate words.
  const words = text.slice(body, block.end).replace(LINK, m => 'x'.repeat(m.length));
  let best = null;
  for (const m of words.matchAll(/\S+/g)) {
    const [from, to] = [body + m.index, body + m.index + m[0].length];
    if (best !== null && offset < from) break;
    best = to;
    if (offset < to) break;
  }
  return best;
}
