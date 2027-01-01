// "Make EPUB": choose the pictures, and download the book as one file.
// Nothing chosen here is uploaded or stored.
import { epubChapters } from '../lib/archive.js';
import { matchPictures, buildEpub, dataUrlPicture, epubName, unusedArt } from '../lib/epub.js';
import { makeZip } from '../lib/zip.js';
import { saveFile } from './download.js';
import { h } from './dom.js';

const COVER_HEIGHT = 2560;
const DRAWING_WIDTH = 1200;

/** A JPEG no larger than it needs to be, so the book is small enough to send. */
async function shrink(file, { width = Infinity, height = Infinity }) {
  const unreadable = () => new Error(`${file.name} is not a picture this browser can read.`);
  let picture;
  try { picture = await createImageBitmap(file); } catch { throw unreadable(); }
  const scale = Math.min(1, width / picture.width, height / picture.height);
  const canvas = h('canvas', {
    width: Math.max(1, Math.round(picture.width * scale)), height: Math.max(1, Math.round(picture.height * scale)),
  });
  const pen = canvas.getContext('2d');
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  const blob = await new Promise(done => canvas.toBlob(done, 'image/jpeg', 0.85));
  if (!blob) throw unreadable();
  return { type: 'image/jpeg', data: new Uint8Array(await blob.arrayBuffer()) };
}

const matched = ({ cover, art, unmatched }) => {
  const parts = [cover && 'cover', art.size && `${art.size} chapter drawing${art.size === 1 ? '' : 's'}`].filter(Boolean);
  return `${parts.join(' + ') || 'No pictures matched'}${unmatched.length ? `. Not placed: ${unmatched.join(', ')}` : ''}`;
};

/** The button and its panel for one book. series is the book's series record, if it has one. */
export function epubPanel({ book, series, deps, report, storage }) {
  const key = `editor.manager.epub:${book.id}`;
  let saved = {};
  try { saved = JSON.parse(storage.get(key)) ?? {}; } catch { /* start afresh */ }

  let found = matchPictures([]);
  const line = h('span', { class: 'quiet' }, 'None chosen. Name them Cover, ch01, ch02…');
  const picker = h('input', {
    type: 'file', multiple: true, hidden: true, 'aria-label': `Pictures for ${book.title}`,
    onchange: () => {
      found = matchPictures([...picker.files]);
      line.textContent = matched(found);
    },
  });
  const author = h('input', { value: saved.author ?? series?.author ?? '', maxLength: 120 });
  const extra = h('input', { value: saved.extra ?? '', maxLength: 120, placeholder: 'e.g. Illustrated by …' });

  async function make() {
    const chapters = await epubChapters(deps(), { bookId: book.id });
    if (!chapters.length) return report('This book has no chapters out.');
    const cover = found.cover ? await shrink(found.cover, { height: COVER_HEIGHT }) : null;
    const art = new Map();
    for (const { number, drawing } of chapters) {
      const picked = found.art.get(number);
      const picture = picked ? await shrink(picked, { width: DRAWING_WIDTH }) : dataUrlPicture(drawing?.image);
      if (picture) art.set(number, picture);
    }
    const files = buildEpub({
      title: book.title, seriesName: series?.title ?? '', place: series ? book.place : null,
      author: author.value.trim(), extra: extra.value.trim(), chapters, cover, art,
      id: `urn:uuid:${crypto.randomUUID()}`, now: new Date(),
    });
    const name = epubName(book.title);
    saveFile(new Blob([makeZip(files)], { type: 'application/epub+zip' }), name);
    report(`Made ${name} with ${chapters.length} chapter${chapters.length === 1 ? '' : 's'}. Look in your Downloads folder.`);
    const unused = unusedArt(found.art, chapters.map(c => c.number));
    if (unused.length) report(`Not used, as no such chapter is out: ${unused.join(', ')}.`, true);
    const behind = chapters.filter(c => c.pending).map(c => c.title);
    if (behind.length) report(`Corrections not yet put out are not in it: ${behind.join(', ')}.`, true);
  }

  // Not run through the page's redrawing, which would drop the pictures chosen.
  const go = h('button', {
    type: 'button', class: 'button fill',
    onclick: async () => {
      go.disabled = true;
      storage.set(key, JSON.stringify({ author: author.value, extra: extra.value }));
      try { await make(); } catch (error) { console.error(error); report(error.message, true); }
      go.disabled = false;
    },
  }, 'Make EPUB');

  const panel = h('div', { class: 'panel stack', hidden: true },
    h('div', { class: 'actions' }, 'Pictures (optional)',
      h('button', { type: 'button', class: 'button', onclick: () => picker.click() }, 'Choose pictures…'), line),
    picker,
    h('label', {}, 'Author', author),
    h('label', {}, 'Extra line', extra),
    h('div', { class: 'actions' }, go,
      h('button', { type: 'button', class: 'button', onclick: () => { panel.hidden = true; } }, 'Cancel')));
  const button = h('button', { type: 'button', class: 'button', onclick: () => { panel.hidden = false; } }, 'Make EPUB');
  return { button, panel };
}
