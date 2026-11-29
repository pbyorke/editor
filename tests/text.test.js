import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maskHidden, parseBlocks, snapPosition } from '../js/lib/text.js';

const src = '---\ntitle: T\n---\n%% private plan %%\n# One\n\nShe held *two oars* now. See [[Old Pier|the pier]].\n\n---\n';

test('hidden parts are blanked without moving anything', () => {
  const m = maskHidden(src);
  assert.equal(m.length, src.length);
  assert.equal(m.split('\n').length, src.split('\n').length);
  assert.ok(!m.includes('private') && !m.includes('title:'));
});
test('a note across lines and an unclosed note are hidden', () => {
  assert.equal(maskHidden('a %% one\ntwo %% b'), 'a       \n       b');
  assert.equal(maskHidden('a %% open\nrest'), 'a        \n    ');
});
test('a rule line later in the text is not front matter', () => {
  const t = 'Text\n\n---\ntitle: no\n---\n';
  assert.equal(maskHidden(t), t);
});
test('windows line ends survive hiding', () => {
  const t = '---\r\ntitle: T\r\n---\r\nBody\r\n';
  const m = maskHidden(t);
  assert.equal(m.length, t.length);
  assert.ok(m.endsWith('\r\nBody\r\n') && !m.includes('title'));
});
test('blocks and spans point back into the text', () => {
  const m = maskHidden(src), b = parseBlocks(m);
  assert.deepEqual(b.map(x => x.type), ['heading', 'paragraph', 'break']);
  for (const s of b.flatMap(x => x.spans)) assert.equal(m.slice(s.start, s.start + s.text.length), s.text);
  assert.equal(b[0].level, 1);
  assert.equal(b[1].spans.find(s => s.italic).text, 'two oars');
  assert.equal(b[1].spans.map(s => s.text).join(''), 'She held two oars now. See the pier.');
});
test('bold, bold italic and a lone asterisk', () => {
  const spans = parseBlocks('A **big** and ***both*** and 2 * 3')[0].spans;
  assert.equal(spans.find(s => s.bold && !s.italic).text, 'big');
  assert.equal(spans.find(s => s.bold && s.italic).text, 'both');
  assert.equal(spans.map(s => s.text).join(''), 'A big and both and 2 * 3');
});
test('lines run together until a blank line; a quote line stays with a heading', () => {
  assert.equal(parseBlocks('one\ntwo\n\nthree').length, 2);
  assert.deepEqual(parseBlocks('# H\n> quoted\n\nText').map(b => [b.type, b.end]), [['heading', 12], ['paragraph', 18]]);
  assert.deepEqual(parseBlocks('# H\nText').map(b => b.type), ['heading', 'paragraph']);
});
test('block ends leave out the line break', () => {
  assert.equal(parseBlocks('One.\r\n\r\nTwo.\r\n')[0].end, 4);
});
test('positions go to the end of the word', () => {
  const t = 'He held her *stiffly*. Then';
  assert.equal(snapPosition(t, t.indexOf('stiffly') + 2), t.indexOf(' Then'));
  assert.equal(snapPosition(t, 2), 2);
  assert.equal(snapPosition(t, 0), 2);
  assert.equal(snapPosition(t, t.length), t.length);
});
test('a gap at the start of a paragraph goes to the first word', () => {
  assert.equal(snapPosition('  Word here', 0), 6);
});
test('never inside a link, never on a break line', () => {
  const t = 'See [[Old Pier]] today';
  assert.equal(snapPosition(t, 8), t.indexOf(' today'));
  assert.equal(snapPosition('---', 1), null);
  assert.equal(snapPosition('a\n\n\n\nb', 3), null);
});
test('a mark never lands inside the heading sign', () => {
  assert.equal(snapPosition('# One two', 0), 5);
  assert.equal(snapPosition('## One', 1), 6);
});
