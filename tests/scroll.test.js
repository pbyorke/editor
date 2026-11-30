import { test } from 'node:test';
import assert from 'node:assert/strict';
import { thumbFor, scrollAt } from '../js/lib/scroll.js';

// A page 4000 high seen through a window 800 high, with a bar 600 long.
const page = { view: 800, page: 4000, track: 600 };

test('a page that fits on the screen needs no handle', () => {
  assert.equal(thumbFor({ ...page, page: 800, scroll: 0 }), null);
  assert.equal(thumbFor({ ...page, page: 500, scroll: 0 }), null);
});
test('the handle shows how much is on screen and how far down it is', () => {
  assert.deepEqual(thumbFor({ ...page, scroll: 0 }), { height: 120, top: 0 });
  assert.deepEqual(thumbFor({ ...page, scroll: 1600 }), { height: 120, top: 240 });
  assert.deepEqual(thumbFor({ ...page, scroll: 3200 }), { height: 120, top: 480 });
});
test('the handle stays on the bar when the page bounces past an end', () => {
  assert.equal(thumbFor({ ...page, scroll: -50 }).top, 0);
  assert.equal(thumbFor({ ...page, scroll: 3300 }).top, 480);
});
test('on a very long page the handle stays big enough for a finger', () => {
  assert.deepEqual(thumbFor({ view: 800, page: 80000, track: 600, scroll: 79200 }), { height: 44, top: 556 });
});
test('a bar shorter than the smallest handle is filled by it', () => {
  assert.deepEqual(thumbFor({ view: 800, page: 4000, track: 30, scroll: 3200 }), { height: 30, top: 0 });
});
test('dragging the handle scrolls to the matching place', () => {
  const drag = top => scrollAt({ ...page, height: 120, top });
  assert.equal(drag(0), 0);
  assert.equal(drag(240), 1600);
  assert.equal(drag(480), 3200);
});
test('dragging past an end stops there', () => {
  assert.equal(scrollAt({ ...page, height: 120, top: -90 }), 0);
  assert.equal(scrollAt({ ...page, height: 120, top: 900 }), 3200);
  assert.equal(scrollAt({ ...page, height: 600, top: 10 }), 0);
});
