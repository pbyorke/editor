// The "Please wait" sign. It sits above everything and never blocks a click.
import { createBusy } from '../lib/busy.js';
import { h } from './dom.js';

export function pageBusy() {
  let sign = null;
  return createBusy({
    show: () => {
      sign ??= h('div', { class: 'busy', role: 'status' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), 'Please wait…');
      document.body.append(sign);
    },
    hide: () => sign.remove(),
  });
}
