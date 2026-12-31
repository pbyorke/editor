// A chapter paragraph by paragraph for correcting, each with its comments under it.
import { maskHidden, noteRanges } from '../lib/text.js';
import { wordDiff } from '../lib/diff.js';
import { buildThreads } from '../lib/threads.js';
import { excerpt } from '../lib/excerpt.js';
import { renderChapter } from './chapter-view.js';
import { renderComments } from './comments-view.js';
import { h } from './dom.js';

const button = (label, action, fill = false) => h('button', { type: 'button', class: fill ? 'button fill' : 'button', onclick: action }, label);

/** Why something could not be saved, in plain words. */
export const failure = error => (error.code === 'unavailable' || /offline/i.test(error.message)
  ? 'Could not save. Check your connection; your text is still here.'
  : error.message);

/**
 * data is what loadCorrections gave; its draft is kept up to date here.
 * onSave(index, typed) and onDone(commentId, done) resolve to the new draft or reject.
 * Returns unsaved(), which says whether a box holds text not yet saved.
 */
export function renderCorrections(el, data, { onSave, onDone }) {
  const { chapter, parts } = data;
  const boxes = new Map(); // the open edit boxes, by paragraph
  const threads = buildThreads(data.comments);
  const byPart = parts.map(() => []);
  for (const t of threads) byPart[Math.max(0, parts.findLastIndex(p => p.from <= t.position))]?.push(t);

  el.replaceChildren(...parts.map((part, index) => {
    const section = h('section', { class: 'para' });
    const view = h('div');
    const comments = h('div', { class: 'comments-panel', hidden: !byPart[index].length });

    function done(thread) {
      const tick = h('input', {
        type: 'checkbox', checked: data.draft.done.includes(thread.root.id),
        onchange: async () => {
          tick.disabled = true;
          problem.textContent = '';
          try {
            data.draft = await onDone(thread.root.id, tick.checked);
          } catch (error) {
            console.error(error);
            tick.checked = !tick.checked;
            problem.textContent = failure(error);
          }
          tick.disabled = false;
        },
      });
      const problem = h('p', { class: 'warning', role: 'status' });
      return h('div', {}, h('label', { class: 'done' }, tick, ' Done'), problem);
    }
    if (byPart[index].length) {
      renderComments(comments, {
        threads: byPart[index], editorId: null, open: false, footer: done,
        context: t => {
          const words = excerpt(chapter.text, t.position);
          return words ? `After “${words}”` : '';
        },
      });
    }

    function draw() {
      const edit = data.draft.edits[index];
      const changed = edit !== undefined;
      const stored = changed ? edit : part.text;
      const shown = changed ? maskHidden(edit) : chapter.text.slice(part.from, part.from + part.text.length);
      const body = h('div', { class: 'body-text' });
      if (stored === '') body.replaceChildren(h('p', { class: 'quiet' }, 'Deleted'));
      else if (shown.trim() === '') body.replaceChildren(h('p', { class: 'quiet note' }, stored));
      else {
        const marks = changed ? [] : byPart[index].map(t => ({ ...t, position: t.position - part.from }));
        renderChapter(body, shown, marks);
      }
      const problem = h('p', { class: 'warning', role: 'status' });
      const undo = async () => {
        undoButton.disabled = true;
        try {
          data.draft = await onSave(index, null);
          draw();
        } catch (error) {
          console.error(error);
          problem.textContent = failure(error);
          undoButton.disabled = false;
        }
      };
      const undoButton = changed ? button('Undo this paragraph', undo) : null;
      view.replaceChildren(
        changed ? h('span', { class: 'badge' }, 'Changed') : '',
        shown.trim() !== '' && noteRanges(stored).length ? h('span', { class: 'quiet' }, ' Holds a hidden note.') : '',
        body,
        h('div', { class: 'actions' }, button('Edit this paragraph', () => startEdit()), undoButton),
        problem,
      );
    }

    function startEdit() {
      const start = data.draft.edits[index] ?? part.text;
      const rows = Math.min(18, Math.max(4, start.split('\n').reduce((n, line) => n + Math.ceil((line.length + 1) / 45), 0) + 1));
      const field = h('textarea', { value: start, rows, autocapitalize: 'none', 'aria-label': 'Paragraph text' });
      const problem = h('p', { class: 'warning', role: 'status' });
      const close = () => { boxes.delete(index); draw(); };
      const save = button('Save', async () => {
        // Nothing typed during the save would be kept, so the box is held still.
        save.disabled = cancel.disabled = field.readOnly = true;
        problem.textContent = '';
        try {
          data.draft = await onSave(index, field.value);
          close();
        } catch (error) {
          console.error(error);
          problem.textContent = failure(error);
          save.disabled = cancel.disabled = field.readOnly = false;
        }
      }, true);
      const cancel = button('Cancel', () => {
        if (field.value === initial || confirm('Discard what you typed in this paragraph?')) close();
      });
      view.replaceChildren(field, h('div', { class: 'actions' }, save, cancel), problem);
      // Read back from the box, which turns every line break into one kind.
      const initial = field.value;
      boxes.set(index, () => field.value !== initial);
      field.focus();
    }

    draw();
    section.append(view, comments);
    return section;
  }));
  return { unsaved: () => [...boxes.values()].some(changed => changed()) };
}

/** Each changed paragraph, old beside new, with the words that differ marked. */
export function renderChanges(el, changes) {
  if (!changes.length) return el.replaceChildren(h('p', { class: 'quiet' }, 'Nothing has changed.'));
  const side = (label, runs) => h('div', {}, h('div', { class: 'quiet' }, label),
    h('div', { class: 'stored' }, runs.length ? runs.map(r => (r.changed ? h('mark', {}, r.text) : r.text)) : h('span', { class: 'quiet' }, '(deleted)')));
  el.replaceChildren(...changes.map(({ before, after }) => {
    const words = wordDiff(before, after);
    return h('div', { class: 'para change' }, side('Old', words.before), side('New', words.after));
  }));
}
