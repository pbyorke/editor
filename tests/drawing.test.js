import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_WIDTH, MAX_CHARS, sizeFor, makeDrawing, isDrawing, drawingAlt } from '../js/lib/drawing.js';

// A stand-in for the browser: the result is as long as `chars` says.
function encoder(chars) {
  const tried = [];
  const encode = (size, type) => { tried.push([size.width, type]); return 'x'.repeat(chars(size, type)); };
  return { encode, tried };
}

test('a wide picture is narrowed to the limit, keeping its shape', () => {
  assert.deepEqual(sizeFor(3000, 1000, 1200), { width: 1200, height: 400 });
});
test('a small picture is never enlarged', () => {
  assert.deepEqual(sizeFor(600, 200, 1200), { width: 600, height: 200 });
});
test('a very flat picture keeps at least one line', () => {
  assert.deepEqual(sizeFor(5000, 1, 1200), { width: 1200, height: 1 });
});
test('a picture that fits stays a PNG at screen size', () => {
  const e = encoder(() => 100);
  assert.deepEqual(makeDrawing({ width: 2400, height: 800 }, e.encode), { image: 'x'.repeat(100), width: MAX_WIDTH, height: 400 });
  assert.deepEqual(e.tried, [[1200, 'image/png']]);
});
test('one too large as a PNG becomes a JPEG', () => {
  const e = encoder((size, type) => (type === 'image/png' ? MAX_CHARS + 1 : MAX_CHARS));
  assert.equal(makeDrawing({ width: 1200, height: 400 }, e.encode).width, 1200);
  assert.deepEqual(e.tried, [[1200, 'image/png'], [1200, 'image/jpeg']]);
});
test('then it is narrowed until it fits', () => {
  const e = encoder(size => (size.width > 800 ? MAX_CHARS + 1 : 10));
  assert.deepEqual(makeDrawing({ width: 1200, height: 600 }, e.encode), { image: 'x'.repeat(10), width: 768, height: 384 });
  assert.deepEqual(e.tried.map(t => t[0]), [1200, 1200, 960, 768]);
});
test('one that never fits is refused, after trying the narrowest size', () => {
  const e = encoder(() => MAX_CHARS + 1);
  assert.throws(() => makeDrawing({ width: 1200, height: 600 }, e.encode), /too large/);
  assert.deepEqual(e.tried.at(-1), [300, 'image/jpeg']);
});
test('only a stored PNG or JPEG counts as a drawing', () => {
  assert.equal(isDrawing({ image: 'data:image/png;base64,AAAA' }), true);
  assert.equal(isDrawing({ image: 'data:image/jpeg;base64,AAAA' }), true);
  assert.equal(isDrawing({ image: 'https://example.com/x.png' }), false);
  assert.equal(isDrawing({ image: 'data:image/svg+xml;base64,AAAA' }), false);
  assert.equal(isDrawing(null), false);
});
test('the description names the chapter', () => {
  assert.equal(drawingAlt(7), 'Drawing for Chapter 7');
});
