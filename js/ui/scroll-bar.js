// A scroll bar that is always in sight beside the text: drag its handle, or press
// anywhere on it, to move quickly through a chapter. It repeats the browser's own
// scrolling, so screen readers are not told about it.
import { thumbFor, scrollAt } from '../lib/scroll.js';
import { h } from './dom.js';

export function createScrollBar(text, banner) {
  const handle = h('span', { class: 'handle' });
  const el = h('div', { class: 'scrollbar', 'aria-hidden': 'true', hidden: true }, handle);
  let grab = null; // while dragging: how far down the handle it is held

  const sizes = () => ({ view: document.documentElement.clientHeight, page: document.documentElement.scrollHeight });

  /** From the top of the text, or just under the bar that stays put, to the foot of the window. */
  function place() {
    const words = text.getBoundingClientRect();
    el.style.top = `${Math.max(words.top, banner.getBoundingClientRect().bottom + 6)}px`;
    el.style.setProperty('--text-right', `${words.right}px`);
  }

  function update() {
    // While it is held the bar stays where it is, so the handle stays under the pointer.
    if (grab === null) place();
    const { view, page } = sizes();
    const track = view - parseFloat(el.style.top) - 10;
    const thumb = track > 0 ? thumbFor({ scroll: scrollY, view, page, track }) : null;
    el.hidden = !thumb;
    if (!thumb) return;
    el.style.height = `${track}px`;
    handle.style.height = `${thumb.height}px`;
    handle.style.transform = `translateY(${thumb.top}px)`;
  }

  function drag(event) {
    const box = el.getBoundingClientRect();
    const top = event.clientY - box.top - grab;
    scrollTo({ top: scrollAt({ top, height: handle.offsetHeight, track: box.height, ...sizes() }), behavior: 'instant' });
  }

  el.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    event.preventDefault();
    const held = handle.getBoundingClientRect();
    const onHandle = event.clientY >= held.top && event.clientY <= held.bottom;
    // Pressing the bar itself brings the handle's middle to that spot.
    grab = onHandle ? event.clientY - held.top : held.height / 2;
    el.setPointerCapture(event.pointerId);
    el.classList.add('held');
    drag(event);
  });
  el.addEventListener('pointermove', event => { if (grab !== null) drag(event); });
  const release = () => { grab = null; el.classList.remove('held'); update(); };
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);

  addEventListener('scroll', update, { passive: true });
  addEventListener('resize', update);
  const sizing = new ResizeObserver(update);
  sizing.observe(document.body);
  sizing.observe(text);

  const remove = () => {
    removeEventListener('scroll', update);
    removeEventListener('resize', update);
    sizing.disconnect();
  };
  return { el, remove };
}
