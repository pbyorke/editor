import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closingInstant, formatStamp, formatClosing, isOpen } from '../js/lib/dates.js';
import { newCode, newEditorId, linkFor, codeFromHash, cleanName } from '../js/lib/links.js';
import { safeStorage } from '../js/lib/safe-storage.js';

test('closes at 23:59 local on the chosen day', () => {
  assert.equal(formatStamp(closingInstant('2026-12-11')), '2026-12-11 23:59');
});
test('a closing time reads as weekday, date and 24-hour time', () => {
  assert.equal(formatClosing(closingInstant('2026-12-11')), 'Fri, Dec 11, 23:59');
});
test('a day that does not exist is refused', () => {
  for (const d of ['', '2026-02-30', 'Dec 11']) assert.throws(() => closingInstant(d));
});
test('open strictly before the closing instant', () => {
  const c = closingInstant('2026-12-11');
  assert.equal(isOpen(c, new Date(c - 1)), true);
  assert.equal(isOpen(c, c), false);
});
test('codes are long, random and round-trip through a link', () => {
  const a = newCode();
  assert.match(a, /^[A-Za-z0-9_-]{22}$/);
  assert.notEqual(a, newCode());
  assert.equal(codeFromHash(new URL(linkFor('https://x.test/editor/', a)).hash), a);
});
test('editor ids are short and random', () => {
  assert.match(newEditorId(), /^[A-Za-z0-9_-]{11}$/);
  assert.notEqual(newEditorId(), newEditorId());
});
test('rejects missing or malformed codes', () => {
  for (const h of ['', '#', '#k=', '#k=short', '#k=' + '!'.repeat(22)]) assert.equal(codeFromHash(h), null);
});
test('names are cleaned', () => {
  assert.equal(cleanName('  Ann\nLee ⟦x⟧ '), 'Ann Lee x');
  assert.equal(cleanName('   '), null);
  assert.equal(cleanName('a'.repeat(90)).length, 60);
});
test('working storage is used', () => {
  const m = new Map();
  const s = safeStorage({ getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) });
  s.set('a', '1'); assert.equal(m.get('a'), '1'); assert.equal(s.get('a'), '1');
  s.remove('a'); assert.equal(s.get('a'), null);
});
test('blocked storage still stores for this visit', () => {
  const fail = () => { throw new Error('blocked'); };
  const s = safeStorage({ getItem: fail, setItem: fail, removeItem: fail });
  s.set('a', '1'); assert.equal(s.get('a'), '1');
  s.remove('a'); assert.equal(s.get('a'), null);
});
test('missing storage still stores for this visit', () => {
  const s = safeStorage(null); s.set('a', '1'); assert.equal(s.get('a'), '1');
});
