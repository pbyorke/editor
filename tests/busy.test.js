import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBusy } from '../js/lib/busy.js';

// A clock moved by hand, and a record of when the sign was shown and hidden.
function rig() {
  let now = 0, next = 0;
  const timers = new Map(), log = [];
  const busy = createBusy({
    show: () => log.push(`show ${now}`),
    hide: () => log.push(`hide ${now}`),
    delay: 400,
    settle: 100,
    setTimer: (fn, ms) => { timers.set(++next, { at: now + ms, fn }); return next; },
    clearTimer: id => timers.delete(id),
  });
  const pass = ms => {
    const end = now + ms;
    for (;;) {
      const due = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      timers.delete(due[0]);
      now = due[1].at;
      due[1].fn();
    }
    now = end;
  };
  return { busy, log, pass };
}

// A request the test answers by hand.
function request() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

test('a short wait shows nothing', () => {
  const { busy, log, pass } = rig();
  const done = busy.begin();
  pass(399);
  done();
  pass(1000);
  assert.deepEqual(log, []);
});
test('a long wait shows the sign until it is over', () => {
  const { busy, log, pass } = rig();
  const done = busy.begin();
  pass(2000);
  done();
  pass(100);
  assert.deepEqual(log, ['show 400', 'hide 2100']);
});
test('the sign stays until the last of several waits ends', () => {
  const { busy, log, pass } = rig();
  const first = busy.begin(), second = busy.begin();
  pass(500);
  first();
  first();
  pass(500);
  assert.deepEqual(log, ['show 400']);
  second();
  pass(100);
  assert.deepEqual(log, ['show 400', 'hide 1100']);
});
test('short waits that follow one another count as one', () => {
  const { busy, log, pass } = rig();
  for (let i = 0; i < 4; i++) {
    const done = busy.begin();
    pass(250);
    done();
    pass(20);
  }
  pass(100);
  assert.deepEqual(log, ['show 400', 'hide 1160']);
});
test('the sign does not flash up after the work has ended', () => {
  const { busy, log, pass } = rig();
  const done = busy.begin();
  pass(350);
  done();
  pass(1000);
  assert.deepEqual(log, []);
});
test('work resuming just after the delay ran out shows the sign at once', () => {
  const { busy, log, pass } = rig();
  const first = busy.begin();
  pass(350);
  first();
  pass(60);
  busy.begin();
  assert.deepEqual(log, ['show 410']);
});
test('a separate wait starts the delay again', () => {
  const { busy, log, pass } = rig();
  const first = busy.begin();
  pass(350);
  first();
  pass(500);
  busy.begin();
  pass(399);
  assert.deepEqual(log, []);
});
test('a tracked promise ends the wait and keeps its answer or failure', async () => {
  const { busy, log, pass } = rig();
  const good = request(), bad = request();
  const answered = busy.track(good.promise), failed = busy.track(bad.promise);
  pass(500);
  good.resolve('yes');
  bad.reject(new Error('no'));
  assert.equal(await answered, 'yes');
  await assert.rejects(failed, /no/);
  pass(100);
  assert.deepEqual(log, ['show 400', 'hide 600']);
});
test('a wrapped source is tracked, and plain answers are left alone', async () => {
  const { busy, log, pass } = rig();
  const slow = request();
  const store = busy.wrap({ list: name => slow.promise.then(() => name), newId: () => 'id-1' });
  assert.equal(store.newId(), 'id-1');
  pass(1000);
  assert.deepEqual(log, []);
  const answer = store.list('books');
  pass(500);
  assert.deepEqual(log, ['show 1400']);
  slow.resolve();
  assert.equal(await answer, 'books');
  pass(100);
  assert.deepEqual(log, ['show 1400', 'hide 1600']);
});
test('a watch is waited for only until its first answer', () => {
  const { busy, log, pass } = rig();
  let send, stopped = 0;
  const seen = [];
  const store = busy.wrap({ watch: (id, onChange) => { send = onChange; return () => stopped++; } }, ['watch']);
  const stop = store.watch('ch-01', value => seen.push(value), () => {});
  pass(500);
  send('first');
  pass(100);
  send('second');
  pass(1000);
  assert.deepEqual(seen, ['first', 'second']);
  assert.deepEqual(log, ['show 400', 'hide 600']);
  stop();
  assert.equal(stopped, 1);
});
test('a watch that fails, or is stopped before any answer, ends the wait', () => {
  const { busy, log, pass } = rig();
  let failWith;
  const errors = [];
  const store = busy.wrap({ watch: (onChange, onError) => { failWith = onError; return () => {}; } }, ['watch']);
  store.watch(() => {}, error => errors.push(error));
  pass(500);
  failWith('denied');
  pass(100);
  const stop = store.watch(() => {}, () => {});
  pass(500);
  stop();
  pass(100);
  assert.deepEqual(errors, ['denied']);
  assert.deepEqual(log, ['show 400', 'hide 600', 'show 1000', 'hide 1200']);
});
