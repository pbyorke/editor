// What the manager page learns from a chosen file.
import { maskHidden } from './text.js';

export function readChapterFile(fileName, text) {
  const number = /\d+/.exec(fileName);
  const heading = /^# +(.+?)[ \t]*\r?$/m.exec(maskHidden(text));
  const front = /^---\r?\n([\s\S]*?)\r?\n---(?=\r?\n|$)/.exec(text);
  const named = front && /^title:[ \t]*(.+?)[ \t]*\r?$/m.exec(front[1]);
  return {
    number: number ? Number(number[0]) : null,
    title: heading?.[1] ?? (named ? named[1].replace(/^(["'])(.*)\1$/, '$2') : null),
  };
}

/** With its folder, when it came from one, so same-named copies can be told apart. */
export const shownName = file => file.path || file.name;

/** The choosers offer every file, so the name is checked here. */
export const markdownFiles = files => files.filter(f => /\.(md|markdown)$/i.test(f.name));

/** The files worth offering, folder by folder, in name order. Files sharing a number start unticked. */
export function offerFiles(files) {
  const found = files
    .filter(f => f.name.endsWith('.md'))
    .map(f => ({ ...f, ...readChapterFile(f.name, f.text) }))
    .filter(f => f.number !== null && f.title !== null)
    .sort((a, b) => shownName(a).localeCompare(shownName(b), 'en', { numeric: true }));
  return found.map(f => ({ ...f, ticked: found.filter(o => o.number === f.number).length === 1 }));
}

export function bookIdFor(title) {
  const id = title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
  if (!id) throw new Error('Type a book title.');
  return id;
}

export const chapterIdFor = number => `ch-${String(number).padStart(2, '0')}`;
