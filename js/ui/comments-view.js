// The list of comments beside (or, on a phone, below) the chapter.
import { formatStamp } from '../lib/dates.js';
import { h } from './dom.js';

/** context, if given, says which words each comment follows. */
export function renderComments(el, { threads, editorId, open, active, onReply, onEdit, onDelete, context }) {
  if (!threads.length) {
    el.replaceChildren(h('p', { class: 'quiet' }, open ? 'No comments yet. Choose a spot in the text to add one.' : 'No comments.'));
    return;
  }
  const link = (label, action) => h('button', { type: 'button', class: 'link', onclick: action }, label);
  const entry = (c, number) => [
    h('div', { class: 'who' }, `${number ? `${number} · ` : ''}${c.name} · ${formatStamp(c.created)}`),
    h('div', { class: c.deleted ? 'body quiet' : 'body' }, c.deleted ? '(deleted)' : c.body),
    open && c.editorId === editorId && !c.deleted
      ? h('div', {}, link('Change', () => onEdit(c)), link('Delete', () => onDelete(c)))
      : null,
  ];
  el.replaceChildren(...threads.map(t => h('div', { class: t.number === active ? 'card active' : 'card', id: context ? undefined : `thread-${t.number}` },
    context ? h('div', { class: 'context' }, context(t)) : null,
    entry(t.root, t.number),
    t.replies.map(r => h('div', { class: 'reply' }, entry(r))),
    open ? link('Reply', () => onReply(t)) : null,
  )));
}
