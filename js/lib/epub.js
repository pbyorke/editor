// Turns a book's chapters and pictures into the files of an EPUB. makeZip packs them.
import { parseBlocks, maskHidden } from './text.js';

const PICTURE = '\\.(png|jpe?g|webp)$';
const COVER = new RegExp(`^cover.*${PICTURE}`, 'i');
const EXACT_COVER = new RegExp(`^cover${PICTURE}`, 'i');
const DRAWING = new RegExp(`^ch(?:apter)?[ _-]*0*(\\d+)${PICTURE}`, 'i');

/** Which chosen file is the cover, and which goes above which chapter. */
export function matchPictures(files) {
  let cover = null;
  const art = new Map(), unmatched = [];
  // A file named just "cover" comes first, so a copy or an old draft cannot take its place.
  const rank = file => (EXACT_COVER.test(file.name) ? 0 : 1);
  for (const file of [...files].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'en'))) {
    const number = DRAWING.exec(file.name)?.[1];
    if (COVER.test(file.name) && !cover) cover = file;
    else if (number !== undefined && !art.has(Number(number))) art.set(Number(number), file);
    else unmatched.push(file.name);
  }
  return { cover, art, unmatched };
}

/** The names of drawings whose chapter is not among those given. */
export const unusedArt = (art, numbers) => [...art].filter(([n]) => !numbers.includes(n)).map(([, file]) => file.name);

/** Straight quotes turned curly, one character for one. Asterisks are looked past. */
export function smartQuotes(text) {
  let out = '', previous = '';
  for (let i = 0; i < text.length; i++) {
    let c = text[i];
    if (c === '"') {
      let next = i + 1;
      while (text[next] === '*') next++;
      const after = text[next] ?? '';
      if (previous === '—' && (after === '' || /[\s.,;:!?)]/.test(after))) c = '”';
      else c = previous === '' || /[\s([{—‘“-]/.test(previous) ? '“' : '”';
    } else if (c === "'") {
      c = previous === '' || /[\s([{—“"-]/.test(previous) ? '‘' : '’';
    }
    out += c;
    if (c !== '*') previous = c;
  }
  return out;
}

export function dataUrlPicture(url) {
  const found = /^data:(image\/(?:png|jpeg));base64,(.*)$/.exec(url ?? '');
  return found ? { type: found[1], data: Uint8Array.from(atob(found[2]), c => c.charCodeAt(0)) } : null;
}

export const epubName = title => `${title.replace(/[/\\:*?"<>|]/g, '-').replace(/^\.+/, '') || 'book'}.epub`;

// Control characters and lone halves of a pair are not allowed in XML at all.
const FORBIDDEN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uD800-\uDFFF\uFFFE\uFFFF]/gu;
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escape = text => String(text).replace(FORBIDDEN, '').replace(/[&<>"]/g, c => ENTITIES[c]);

const NUMBERS = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen',
  'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen', 'Twenty'];

/** The spans of a block, with quotes turned and line breaks made spaces. */
function turned(spans) {
  // Quotes are turned over the whole block, so one beside italics still faces the right way.
  const joined = smartQuotes(spans.map(s => s.text).join('').replace(/[\r\n]/g, ' '));
  let at = 0;
  return spans.map(span => ({ ...span, text: joined.slice(at, at += span.text.length) }));
}

const markup = spans => spans.map(({ text, italic, bold }) => {
  let out = escape(text);
  if (italic) out = `<em>${out}</em>`;
  if (bold) out = `<strong>${out}</strong>`;
  return out;
}).join('').replace(/<\/em><em>|<\/strong><strong>/g, '').trim();

const plain = spans => spans.map(s => s.text).join('').trim();

/** A narrator's name opens a chapter or section: short, all italic, no punctuation. */
const isNarrator = spans => spans.every(s => s.italic || !s.text.trim())
  && plain(spans).length <= 30 && !/[.,;:?!]/.test(plain(spans));

function readChapter(source, number, title) {
  let heading = null, first = true;
  const body = [];
  for (const block of parseBlocks(maskHidden(source))) {
    if (block.type === 'break') {
      body.push('<p class="scenebreak">* * *</p>');
      first = true;
      continue;
    }
    const spans = turned(block.spans);
    if (!plain(spans)) continue;
    if (block.type === 'heading') {
      if (block.level === 1 && !heading) heading = plain(spans);
      else body.push(`<h2>${markup(spans)}</h2>`);
    } else if (first && isNarrator(spans)) {
      body.push(`<p class="narrator">${markup(spans)}</p>`);
    } else {
      body.push(`<p${first ? ' class="first"' : ''}>${markup(spans)}</p>`);
      first = false;
    }
  }
  heading ??= title || `Chapter ${number}`;
  const split = /^(Chapter \d+): (.*)$/.exec(heading);
  return {
    label: heading,
    h1: split ? `<span class="chnum">${split[1]}</span><br/>${escape(split[2])}` : escape(heading),
    body,
  };
}

const XML = '<?xml version="1.0" encoding="utf-8"?>\n';

const page = (title, content, head = '<link rel="stylesheet" type="text/css" href="styles.css"/>') => `${XML}<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en-US" xml:lang="en-US">
<head><meta charset="utf-8"/><title>${escape(title)}</title>
${head}</head>
<body>
${content}
</body></html>`;

const CSS = `body { font-family: serif; line-height: 1.45; margin: 0 4%; }
h1 { text-align: center; font-size: 1.5em; margin: 3em 0 1.2em 0; line-height: 1.25; page-break-before: always; }
h2 { text-align: center; font-size: 1.15em; margin: 1.4em 0; }
.art { text-align: center; page-break-before: always; margin: 2em 0 0 0; }
.art img { max-width: 100%; max-height: 15em; width: auto; height: auto; }
.art + h1 { page-break-before: avoid; margin-top: 1em; }
.chnum { font-size: 0.6em; letter-spacing: 0.15em; text-transform: uppercase; font-weight: normal; }
p { margin: 0; text-indent: 1.4em; text-align: left; }
p.first { text-indent: 0; }
p.narrator { text-indent: 0; text-align: center; font-style: italic; margin: 0 0 1.4em 0; }
p.scenebreak { text-indent: 0; text-align: center; margin: 1.4em 0; letter-spacing: 0.4em; }
.title { text-align: center; margin-top: 18%; }
.title .series { font-size: 0.9em; letter-spacing: 0.2em; text-transform: uppercase; }
.title .book { font-size: 0.8em; letter-spacing: 0.3em; text-transform: uppercase; margin: 0.6em 0 2.4em 0; }
.title h2 { font-size: 2em; line-height: 1.2; margin: 0 0 2.4em 0; }
.title .by { font-size: 1.05em; letter-spacing: 0.1em; text-transform: uppercase; }
nav ol { list-style: none; padding-left: 0; }
nav li { margin: 0.5em 0; }
`;

const extension = picture => (picture.type === 'image/png' ? 'png' : 'jpg');
const two = n => String(n).padStart(2, '0');

export function buildEpub({ title, seriesName, place, author, extra, chapters, cover, art, id, now }) {
  const manifest = [], spine = [], pictures = [], pages = [];
  const add = (name, text, { spined = true, properties = '' } = {}) => {
    const key = name.replace(/\.xhtml$/, '');
    pages.push({ name: `OEBPS/${name}`, text });
    manifest.push(`<item id="${key}" href="${name}" media-type="application/xhtml+xml"${properties && ` properties="${properties}"`}/>`);
    if (spined) spine.push(`<itemref idref="${key}"/>`);
  };
  const addPicture = (key, picture, properties = '') => {
    const name = `images/${key}.${extension(picture)}`;
    pictures.push({ name: `OEBPS/${name}`, data: picture.data });
    manifest.push(`<item id="img-${key}" href="${name}" media-type="${picture.type}"${properties && ` properties="${properties}"`}/>`);
    return name;
  };

  if (cover) {
    const name = addPicture('cover', cover, 'cover-image');
    add('cover.xhtml', page('Cover', `<section epub:type="cover"><img src="${name}" alt="Cover"/></section>`,
      '<style>body{margin:0;padding:0;text-align:center;} img{max-width:100%;max-height:100vh;}</style>'));
  }
  const line = (cls, value) => (value ? `<p class="${cls}">${escape(value)}</p>\n` : '');
  add('title.xhtml', page('Title Page', `<section epub:type="titlepage" class="title">
${line('series', seriesName)}${line('book', seriesName && place ? `Book ${NUMBERS[place - 1] ?? place}` : '')}<h2>${escape(title)}</h2>
${line('by', author)}${line('by', extra)}</section>`));

  const read = chapters.map(({ number, source, title: named }, i) => ({ ...readChapter(source, number, named), number, key: `ch${two(i + 1)}` }));
  const entries = [{ href: 'title.xhtml', label: 'Title Page' }, ...read.map(c => ({ href: `${c.key}.xhtml`, label: c.label }))];
  add('nav.xhtml', page('Contents', `<nav epub:type="toc" id="toc"><h1>Contents</h1>
<ol>
${entries.map(e => `<li><a href="${e.href}">${escape(e.label)}</a></li>`).join('\n')}
</ol></nav>`), { properties: 'nav' });

  for (const chapter of read) {
    const picture = art.get(chapter.number);
    const figure = picture
      ? `<div class="art"><img src="${addPicture(chapter.key, picture)}" alt="Drawing for ${escape(chapter.label)}"/></div>\n` : '';
    add(`${chapter.key}.xhtml`, page(chapter.label, `<section epub:type="chapter">
${figure}<h1>${chapter.h1}</h1>
${chapter.body.join('\n')}
</section>`));
  }

  const ncx = `${XML}<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
<head><meta name="dtb:uid" content="${id}"/></head>
<docTitle><text>${escape(title)}</text></docTitle>
<navMap>
${entries.map((e, i) => `<navPoint id="np${i}" playOrder="${i + 1}"><navLabel><text>${escape(e.label)}</text></navLabel><content src="${e.href}"/></navPoint>`).join('\n')}
</navMap></ncx>`;

  const opf = `${XML}<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="en-US">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="bookid">${id}</dc:identifier>
<dc:title>${escape(title)}</dc:title>
${author ? `<dc:creator>${escape(author)}</dc:creator>\n` : ''}<dc:language>en-US</dc:language>
<meta property="dcterms:modified">${now.toISOString().replace(/\.\d+Z$/, 'Z')}</meta>
${seriesName ? `<meta property="belongs-to-collection" id="series">${escape(seriesName)}</meta>
<meta refines="#series" property="collection-type">series</meta>
${place ? `<meta refines="#series" property="group-position">${place}</meta>\n` : ''}` : ''}${cover ? '<meta name="cover" content="img-cover"/>\n' : ''}</metadata>
<manifest>
${manifest.join('\n')}
<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
<item id="css" href="styles.css" media-type="text/css"/>
</manifest>
<spine toc="ncx">
${spine.join('\n')}
</spine>
</package>`;

  const container = `${XML}<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`;

  // mimetype must come first, unpacked, so a reader can tell what the file is.
  return [
    { name: 'mimetype', text: 'application/epub+zip' },
    { name: 'META-INF/container.xml', text: container },
    { name: 'OEBPS/content.opf', text: opf },
    { name: 'OEBPS/toc.ncx', text: ncx },
    { name: 'OEBPS/styles.css', text: CSS },
    ...pictures,
    ...pages,
  ];
}
