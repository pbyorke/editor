import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeThenReload, oneAtATime, addName } from '../js/lib/idea-box.js';
import { leftOut, looksLikeKey } from '../js/lib/ideas.js';

const broken = async () => { throw new Error('offline'); };
const fine = async () => {};
const quiet = () => {};

test('a change that saved is not called failed because the list could not be fetched again', async () => {
  assert.equal(await writeThenReload(fine, fine, quiet), 'done');
  assert.equal(await writeThenReload(fine, broken, quiet), 'stale');
});
test('a change that did not save is failed, and the list is still fetched', async () => {
  let reloads = 0;
  assert.equal(await writeThenReload(broken, async () => { reloads++; }, quiet), 'failed');
  assert.equal(reloads, 1);
});
test('the note of success is given before the list is fetched again', async () => {
  const order = [];
  await writeThenReload(fine, async () => order.push('reload'), quiet, () => order.push('saved'));
  assert.deepEqual(order, ['saved', 'reload']);
});
test('a second tap while the first is still working does nothing', async () => {
  let runs = 0, release;
  const tap = oneAtATime(() => { runs++; return new Promise(r => { release = r; }); });
  const first = tap(), second = tap();
  release();
  await Promise.all([first, second]);
  assert.equal(runs, 1);
  const third = tap();
  release();
  await third;
  assert.equal(runs, 2);
});
test('a name added elsewhere since the page was opened is not added again', async () => {
  const added = [];
  const store = { listIdeaHeadings: async () => [{ id: 'h', series: 'Alpha', book: 'One' }], addIdeaHeading: async x => { added.push(x); return 'new'; } };
  assert.equal(await addName(store, 'alpha', 'one'), 'h');
  assert.equal(await addName(store, 'Alpha', 'Two'), 'new');
  assert.deepEqual(added, [{ series: 'Alpha', book: 'Two' }]);
});
test('lines a paste leaves out are counted', () => {
  assert.equal(leftOut('## Book1\n- [ ] One\n- [x] Two\n- [ ] '), 3); // the heading, the ticked box and the empty one
  assert.equal(leftOut('- [ ] One'), 0);
  assert.equal(leftOut('Just an idea\n- [x] quoted'), 0);
});
test('only a key looks like a key', () => {
  assert.equal(looksLikeKey('NzajVBlmfKJdDzKQqHb9uA'), true);
  assert.equal(looksLikeKey('pbpaste > ~/code-tools/editor/idea-key.txt'), false);
  assert.equal(looksLikeKey(''), false);
});
