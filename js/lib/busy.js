// Knows when the page is waiting on the network, and says when to show that.
// A short wait shows nothing, and calls that follow one another count as one wait.
export function createBusy({
  show, hide, delay = 400, settle = 100,
  setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = id => clearTimeout(id),
}) {
  let waiting = 0, shown = false, due = false, opening = null, closing = null;

  function reveal() {
    shown = true;
    show();
  }
  function rest() {
    clearTimer(opening);
    opening = closing = null;
    due = false;
    if (shown) {
      shown = false;
      hide();
    }
  }
  /** Starts a wait. Call the function it returns when the wait is over. */
  function begin() {
    waiting++;
    clearTimer(closing);
    closing = null;
    if (!shown) {
      if (due) reveal();
      else {
        opening ??= setTimer(() => {
          opening = null;
          due = true;
          if (waiting) reveal();
        }, delay);
      }
    }
    let over = false;
    return () => {
      if (over) return;
      over = true;
      if (--waiting === 0) closing = setTimer(rest, settle);
    };
  }
  const track = promise => Promise.resolve(promise).finally(begin());

  /** A live watch (its last two arguments are onChange and onError) is waited for until its first answer. */
  const watched = start => (...args) => {
    const [onChange, onError] = args.splice(-2);
    const done = begin();
    const answering = fn => value => { done(); fn?.(value); };
    const stop = start(...args, answering(onChange), answering(onError));
    return () => { done(); stop(); };
  };
  /** A copy of source whose requests are all tracked. watches names its live watches. */
  const wrap = (source, watches = []) => Object.fromEntries(Object.entries(source).map(([name, fn]) => [
    name,
    watches.includes(name) ? watched(fn) : (...args) => {
      const result = fn(...args);
      return typeof result?.then === 'function' ? track(result) : result;
    },
  ]));

  return { begin, track, wrap };
}
