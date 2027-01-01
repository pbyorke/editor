import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { matchPictures, smartQuotes, dataUrlPicture, buildEpub, epubName, unusedArt } from '../js/lib/epub.js';
import { makeZip } from '../js/lib/zip.js';

// A one-pixel white PNG.
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==';
const book = (over = {}) => ({
  title: 'A Made-up Book', seriesName: 'Made-up Series', place: 2, author: 'Author A', extra: '',
  chapters: [{ number: 1, source: '# Chapter 1: The Harbor\n\nLights came on.\n' }],
  cover: null, art: new Map(), id: 'urn:uuid:00000000-0000-4000-8000-000000000000', now: new Date('2026-12-31T12:00:00Z'), ...over,
});
const textOf = (files, name) => files.find(f => f.name === `OEBPS/${name}`)?.text;
const chapterOf = source => textOf(buildEpub(book({ chapters: [{ number: 1, source }] })), 'ch01.xhtml');

test('pictures are matched by name, and the rest named', () => {
  const found = matchPictures(['notes.txt', 'ch01.png', 'Cover.PNG', 'Chapter-2.jpg', 'ch01 2.png'].map(name => ({ name })));
  assert.equal(found.cover.name, 'Cover.PNG');
  assert.deepEqual([...found.art].map(([n, f]) => [n, f.name]).sort(), [[1, 'ch01.png'], [2, 'Chapter-2.jpg']]);
  assert.deepEqual(found.unmatched.sort(), ['ch01 2.png', 'notes.txt']);
});
test('of two pictures for one chapter, one is used and the other named', () => {
  const found = matchPictures([{ name: 'ch1.png' }, { name: 'ch01.png' }]);
  assert.equal(found.art.get(1).name, 'ch01.png');
  assert.deepEqual(found.unmatched, ['ch1.png']);
});
test('the file named just "cover" wins over copies and drafts', () => {
  const found = matchPictures(['Cover 2.png', 'cover_back.jpg', 'Cover.png', 'Cover-old.png'].map(name => ({ name })));
  assert.equal(found.cover.name, 'Cover.png');
  assert.equal(found.unmatched.length, 3);
  assert.equal(matchPictures([{ name: 'cover-book1.png' }]).cover.name, 'cover-book1.png');
});
test('a title kept only in front matter is used', () => {
  const files = buildEpub(book({ chapters: [{ number: 0, title: 'Prologue', source: '---\ntitle: Prologue\n---\nLong ago.\n' }] }));
  assert.match(textOf(files, 'ch01.xhtml'), /<h1>Prologue<\/h1>/);
  assert.match(textOf(files, 'nav.xhtml'), />Prologue</);
});
test('pictures for chapters that are not there are named', () => {
  const { art } = matchPictures(['ch01.png', 'ch21.png'].map(name => ({ name })));
  assert.deepEqual(unusedArt(art, [1, 2]), ['ch21.png']);
});
test('straight quotes turn curly', () => {
  assert.equal(smartQuotes('"Don\'t," he said.'), '“Don’t,” he said.');
  assert.equal(smartQuotes('"Wait—"'), '“Wait—”');
  assert.equal(smartQuotes('a "*word*" here'), 'a “*word*” here');
});
test('quotes turn the right way across italics', () => {
  assert.match(chapterOf('# One\n\nShe said "*no*" twice.\n'), /said “<em>no<\/em>” twice/);
});
test('hidden notes, front matter and line breaks', () => {
  const page = chapterOf('---\ntitle: secret\n---\n# One\n\n%% a hidden note %%\n\nFirst line\nsecond %%hush%% line.\n');
  assert.doesNotMatch(page, /secret|hidden note|hush|%%/);
  assert.match(page, /First line second +line\./);
  assert.equal(page.match(/<p[ >]/g).length, 1);
});
test('narrator, scene break and first paragraph are laid out', () => {
  const page = chapterOf('# Chapter 1: The Harbor\n\n*Marigold*\n\nOne.\n\nTwo **bold**.\n\n---\n\nThree.\n\n*A whole thought, in italics.*\n');
  assert.match(page, /<p class="narrator"><em>Marigold<\/em><\/p>\n<p class="first">One\.<\/p>\n<p>Two <strong>bold<\/strong>\.<\/p>\n<p class="scenebreak">\* \* \*<\/p>\n<p class="first">Three\.<\/p>\n<p><em>A whole thought, in italics\.<\/em><\/p>/);
  assert.match(page, /<h1><span class="chnum">Chapter 1<\/span><br\/>The Harbor<\/h1>/);
});
test('a prologue keeps its own heading, in the contents too', () => {
  const files = buildEpub(book({ chapters: [{ number: 0, source: '# Prologue\n\nLong ago.\n' }] }));
  assert.match(textOf(files, 'ch01.xhtml'), /<h1>Prologue<\/h1>/);
  assert.match(textOf(files, 'nav.xhtml'), />Prologue</);
  assert.match(textOf(files, 'toc.ncx'), />Prologue</);
});
test('the title page has the series, the book number and the extra line', () => {
  const page = textOf(buildEpub(book({ extra: 'Illustrated by B' })), 'title.xhtml');
  assert.match(page, /Made-up Series[^]*Book Two[^]*A Made-up Book[^]*Author A[^]*Illustrated by B/);
  assert.match(textOf(buildEpub(book({ place: 23 })), 'title.xhtml'), /Book 23/);
});
test('a book in no series has no series lines', () => {
  const page = textOf(buildEpub(book({ seriesName: '', author: '', place: 3 })), 'title.xhtml');
  assert.doesNotMatch(page, /class="series"|class="book"|class="by"/);
});
test('a picked drawing sits above its chapter, and a chapter without one has none', () => {
  const chapters = [1, 2].map(n => ({ number: n, source: `# Chapter ${n}: C\n\nText.\n` }));
  const files = buildEpub(book({ chapters, art: new Map([[2, dataUrlPicture(PNG)]]) }));
  assert.doesNotMatch(textOf(files, 'ch01.xhtml'), /<img/);
  assert.match(textOf(files, 'ch02.xhtml'), /<img src="images\/ch02\.png"[^]*<h1>/);
  assert.ok(files.find(f => f.name === 'OEBPS/images/ch02.png').data.length > 0);
});
test('only a picture is read from a data address', () => {
  assert.equal(dataUrlPicture(undefined), null);
  assert.equal(dataUrlPicture('https://example.com/a.png'), null);
  assert.equal(dataUrlPicture(PNG).type, 'image/png');
});
test('text with < & and a control character is safe', () => {
  const page = chapterOf('# A & B\n\nHe wrote <b>x</b> &\u0007 left.\n');
  assert.match(page, /A &amp; B/);
  assert.match(page, /&lt;b&gt;x&lt;\/b&gt; &amp; left\./);
});
test('the file is named for the book', () => {
  assert.equal(epubName('What? A/B: "C"'), 'What- A-B- -C-.epub');
});
const checker = spawnSync('epubcheck', ['--version']).status === 0;
test('epubcheck accepts the whole book', { skip: !checker && 'epubcheck is not installed' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'epub-'));
  const path = join(dir, 'a.epub');
  const picture = dataUrlPicture(PNG);
  writeFileSync(path, makeZip(buildEpub(book({
    title: 'Tom & "Jerry" <2>', extra: 'x & y', cover: picture, art: new Map([[1, picture]]),
    chapters: [{ number: 1, source: '# Chapter 1: A & B\n\n*Ann*\n\n"Hi," she said.\n\n---\n\n## Later\n\nBy [[Old Pier|the pier]].\n' }, { number: 2, source: 'No heading here.\n' }],
  }))));
  execFileSync('epubcheck', ['--failonwarnings', path], { stdio: 'pipe' });
  rmSync(dir, { recursive: true });
});
