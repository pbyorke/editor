import { test } from 'node:test';
import assert from 'node:assert/strict';
import { foldMemory } from '../js/lib/folds.js';

const memory = () => {
  const held = new Map();
  return { get: key => held.get(key) ?? null, set: (key, value) => held.set(key, value) };
};

test('what is closed is remembered, and reopening forgets it', () => {
  const storage = memory();
  const books = foldMemory(storage, 'a');
  books.set('one', true);
  books.set('two', true);
  books.set('one', false);
  assert.deepEqual([...foldMemory(storage, 'a').load()], ['two']);
});

test('two keys are kept apart', () => {
  const storage = memory();
  foldMemory(storage, 'a').set('one', true);
  assert.equal(foldMemory(storage, 'b').load().size, 0);
});

test('a damaged record counts as nothing closed', () => {
  const storage = memory();
  storage.set('a', '{not json');
  assert.equal(foldMemory(storage, 'a').load().size, 0);
});
