// The list of comments beside (or, on a phone, below) the chapter.
import { formatStamp } from '../lib/dates.js';
import { h } from './dom.js';

/**
 * context, if given, says which words each comment follows.
 * onShow, if given, makes each comment's number a button that shows its spot in the text.
 * empty, if given, is what to say when there are no comments to list.
 * footer, if given, adds something under each comment's box.
 */
export function renderComments(el, { threads, editorId, open, active, onReply, onEdit, onDelete, onShow, context, empty, footer }) {
  if (!threads.length) {
    el.replaceChildren(h('p', { class: 'quiet' }, empty ?? (open ? 'No comments yet.' : 'No comments.')));
    return;
  }
  const link = (label, action) => h('button', { type: 'button', class: 'link', onclick: action }, label);
  const badge = number => onShow
    ? h('button', { type: 'button', class: 'num', 'aria-label': `Show comment ${number} in the text`, onclick: () => onShow(number) }, String(number))
    : h('span', { class: 'num' }, String(number));
  const entry = (c, number) => [
    h('div', { class: 'who' }, number ? badge(number) : null, `${c.name} · ${formatStamp(c.created)}`),
    h('div', { class: c.deleted ? 'body quiet' : 'body' }, c.deleted ? '(deleted)' : c.body),
    open && c.editorId === editorId && !c.deleted
      ? h('div', {}, link('Change', () => onEdit(c)), link('Delete', () => onDelete(c)))
      : null,
  ];
  el.replaceChildren(...threads.map(t => h('div', { class: t.number === active ? 'card active' : 'card', id: context ? undefined : `thread-${t.number}` },
    context ? h('div', { class: 'context' }, context(t)) : null,
    h('div', { 'data-id': t.root.id }, entry(t.root, t.number)),
    t.replies.map(r => h('div', { class: 'reply', 'data-id': r.id }, entry(r))),
    open ? link('Reply', () => onReply(t)) : null,
    footer?.(t),
  )));
}
