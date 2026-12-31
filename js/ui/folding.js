// A heading that shows and hides what is under it; the count shows only while it is closed.
import { h } from './dom.js';

export function folding(list, { level, name, count, closed, remember, className = '' }) {
  const arrow = h('span', { class: 'arrow', 'aria-hidden': 'true' });
  const total = h('span', { class: 'quiet' }, count);
  const toggle = h('button', { type: 'button', class: 'fold', onclick: () => { show(!list.hidden); remember(list.hidden); } }, arrow, name, total);
  function show(close) {
    list.hidden = close;
    total.hidden = !close;
    arrow.textContent = close ? '▸' : '▾';
    toggle.setAttribute('aria-expanded', String(!close));
  }
  show(closed);
  return h('section', {}, h(level, { class: className }, toggle), list);
}
