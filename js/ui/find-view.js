// The gear's panel. Find is its first section; later functions go beside it.
import { findIn, wanted } from '../lib/find.js';
import { h } from './dom.js';

const MOST = 200;

/**
 * scope() says where to look now: { heading, from, named, nothing, chapters() }.
 * The last search is kept for the visit, so the next match can be tried.
 */
export function createFinder({ scope, onSearch, onPick }) {
  const heading = h('h2');
  const field = h('input', { type: 'search', enterKeyHint: 'search', 'aria-label': 'Find' });
  const results = h('div', { role: 'status' });
  const form = h('form', { onsubmit: event => { event.preventDefault(); search(); } },
    field, h('button', { type: 'submit', class: 'button fill' }, 'Find'));
  const el = h('dialog', { class: 'finder', 'aria-label': 'Find' },
    h('section', {},
      h('div', { class: 'finder-head' }, heading, h('button', { type: 'button', class: 'link', onclick: () => el.close() }, 'Close')),
      form, results));
  let last = null; // { from, named, hits, note }

  function search() {
    const here = scope();
    if (!here) return;
    onSearch();
    const chapters = here.chapters();
    let note = '';
    if (!wanted(field.value)) note = 'Type at least 2 characters.';
    else if (!chapters.length) note = here.nothing;
    const hits = note ? [] : chapters.flatMap(({ text, ...where }) => findIn(text, field.value).map(hit => ({ ...where, ...hit })));
    if (!note) note = !hits.length ? 'Not found' : hits.length > MOST ? `Showing the first ${MOST} of ${hits.length}` : `${hits.length} found`;
    last = { from: here.from, named: here.named, hits: hits.slice(0, MOST), note };
    draw();
  }

  function draw() {
    const here = scope();
    if (!last) return results.replaceChildren();
    const parts = [h('p', { class: 'quiet' }, last.from === here?.from ? last.note : `${last.note} in ${last.from}`)];
    let book = null, chapter = null;
    for (const hit of last.hits) {
      if (last.named && hit.bookId !== book) parts.push(h('h3', {}, hit.bookTitle));
      if (last.named && (hit.bookId !== book || hit.chId !== chapter)) parts.push(h('p', { class: 'finder-chapter' }, hit.label));
      [book, chapter] = [hit.bookId, hit.chId];
      parts.push(h('button', { type: 'button', class: 'hit', onclick: () => { el.close(); onPick(hit); } },
        hit.before, h('mark', {}, hit.match), hit.after));
    }
    results.replaceChildren(...parts);
  }

  function open() {
    const here = scope();
    if (!here || el.open) return;
    heading.textContent = here.heading;
    draw();
    el.showModal();
    // With results to go through, a phone's keyboard stays out of the way.
    if (!last?.hits.length) field.focus();
    else el.focus();
  }

  return { el, open, close: () => el.close() };
}
