// Short messages that can be seen wherever the page is scrolled.
// Good news fades; failures stay until closed.
import { h } from './dom.js';

let stack = null;

export function popup(text, { bad = false } = {}) {
  if (!stack) {
    stack = h('div', { class: 'popups' });
    document.body.append(stack);
  }
  const item = h('div', { class: bad ? 'popup bad' : 'popup', role: bad ? 'alert' : 'status' },
    h('span', {}, text),
    h('button', { type: 'button', 'aria-label': 'Close message', onclick: () => item.remove() }, '×'),
  );
  stack.append(item);
  if (!bad) setTimeout(() => item.remove(), 3500);
}
