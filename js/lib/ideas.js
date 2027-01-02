// The idea box: how ideas are read from a paste, grouped, and written out.
import { formatStamp } from './dates.js';

/** The heading of suggestions for the app itself; it has no record of its own. */
export const APP = 'app';

const BOX = /^\s*- \[([ xX])\]\s*(.*)$/;
const HEADING = /^#{1,6} /;

/** Lines copied from an Offline.md file become one idea each. Anything else is one idea, kept whole. */
export function splitPasted(text) {
  const lines = text.split('\n').filter(line => line.trim());
  const pasted = lines.some(line => BOX.test(line)) && lines.every(line => BOX.test(line) || HEADING.test(line));
  if (!pasted) return text.trim() ? [text.trim()] : [];
  return lines.map(line => BOX.exec(line)).filter(m => m && m[1] === ' ' && m[2].trim()).map(m => m[2].trim());
}

/** How many lines of a paste splitPasted does not add: headings, ticked and empty boxes. */
export function leftOut(text) {
  const lines = text.split('\n').filter(line => line.trim()).length;
  const parts = splitPasted(text);
  return parts.length === 1 && parts[0] === text.trim() ? 0 : lines - parts.length;
}

export const looksLikeKey = code => /^[A-Za-z0-9_-]{22}$/.test(code);

export const headingLabel = ({ series, book }) => (book ? `${series} · ${book}` : series);

const plain = name => name.trim().replace(/\s+/g, ' ').toLowerCase();
const same = (a, b) => plain(a) === plain(b);
/** Names in the order given, each once; the first spelling wins. */
const once = names => names.filter((name, i) => name && names.findIndex(other => same(other, name)) === i);

/** What the Series drop-down offers. desk: { series, books } as the review desk holds them. */
export const seriesChoices = (desk, headings) => once([
  ...[...desk.series].sort((a, b) => a.order - b.order).map(s => s.title),
  ...headings.map(h => h.series).sort((a, b) => a.localeCompare(b)),
]);

/** What the Book drop-down offers for one series. */
export function bookChoices(desk, headings, series) {
  const ids = new Set(desk.series.filter(s => same(s.title, series)).map(s => s.id));
  return once([
    ...desk.books.filter(b => ids.has(b.seriesId)).sort((a, b) => a.place - b.place || a.title.localeCompare(b.title)).map(b => b.title),
    ...headings.filter(h => same(h.series, series)).map(h => h.book).sort((a, b) => a.localeCompare(b)),
  ]);
}
export const findHeading = (headings, series, book) => headings.find(h => same(h.series, series) && same(h.book, book)) ?? null;

/** What is listed: by series then book, then the app, then any idea whose heading is gone. */
export function groupIdeas(headings, ideas, { showDone }) {
  const known = [...headings].sort((a, b) => a.series.localeCompare(b.series) || a.book.localeCompare(b.book))
    .map(h => ({ id: h.id, label: headingLabel(h) }));
  known.push({ id: APP, label: 'The app' });
  const ids = new Set(known.map(g => g.id));
  const oldest = ideas.filter(i => showDone || !i.done).sort((a, b) => a.created - b.created);
  return [
    ...known.map(g => ({ ...g, ideas: oldest.filter(i => i.heading === g.id) })),
    { id: '', label: 'Unfiled', ideas: oldest.filter(i => !ids.has(i.heading)) },
  ].filter(g => g.ideas.length);
}

const entry = i => `- [${i.done ? 'x' : ' '}] ${i.text.replace(/\n/g, '\n  ')} (${i.by}, ${formatStamp(i.created)})`;

/** The whole box as a file, for Download everything. */
export const ideasFile = (headings, ideas) =>
  groupIdeas(headings, ideas, { showDone: true }).map(g => `## ${g.label}\n\n${g.ideas.map(entry).join('\n')}\n`).join('\n');
