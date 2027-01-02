// Ilo's reader against the Auth and Firestore emulators, with the real rules.
import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createReader, PRACTICE } from '../../scripts/idea-reader.js';

const require = createRequire(`${process.env.HOME}/code-tools/editor/package.json`);
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const fs = require('firebase/firestore');

let env;
const code = 'K'.repeat(22);
const reader = (over = {}) => createReader({ ...PRACTICE, code, session: null, fetch, ...over });
const asAdmin = async work => { let result; await env.withSecurityRulesDisabled(async c => { result = await work(c.firestore()); }); return result; };

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-editor', firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') } });
});
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await asAdmin(async db => {
    const put = (path, data) => fs.setDoc(fs.doc(db, path), data);
    await put(`ideaKeys/${code}`, { createdAt: new Date(), cancelled: false });
    await put('ideaHeadings/h1', { series: 'S', book: 'B', createdAt: new Date() });
    for (const id of ['one', 'two']) await put(`ideas/${id}`, { heading: 'h1', text: `idea ${id}\nsecond line`, by: 'Pat', created: new Date(2027, 0, 2), done: false });
  });
});

test('the reader lists the headings and ideas', async () => {
  const r = reader();
  assert.deepEqual((await r.headings()).map(h => [h.id, h.series, h.book]), [['h1', 'S', 'B']]);
  const ideas = await r.ideas();
  assert.deepEqual(ideas.map(i => [i.id, i.heading, i.text, i.done]), [['one', 'h1', 'idea one\nsecond line', false], ['two', 'h1', 'idea two\nsecond line', false]]);
  assert.ok(ideas[0].created instanceof Date);
});
test('done ticks one idea and only that one', async () => {
  await reader().done('one');
  assert.deepEqual((await reader().ideas()).map(i => [i.id, i.done]), [['one', true], ['two', false]]);
});
test('a second run reuses the sign-in', async () => {
  const first = reader();
  await first.ideas();
  const second = reader({ session: first.session() });
  await second.ideas();
  assert.equal(second.session().uid, first.session().uid);
});
test('a sign-in Firebase has forgotten is replaced', async () => {
  const r = reader({ session: { uid: 'gone', refreshToken: 'nonsense' } });
  assert.equal((await r.ideas()).length, 2);
});
test('a cancelled key is reported plainly', async () => {
  const first = reader();
  await first.ideas();
  await asAdmin(db => fs.updateDoc(fs.doc(db, `ideaKeys/${code}`), { cancelled: true }));
  const message = /Ilo's key no longer works\. Make a new one on the Idea box page\./;
  await assert.rejects(reader({ session: first.session() }).ideas(), message);
  await assert.rejects(reader().ideas(), message);
});
test('an unknown ID is reported, and nothing is made', async () => {
  await assert.rejects(reader().done('nope'), /No idea has that ID\./);
  assert.equal((await reader().ideas()).length, 2);
});
test('two reads at once make one account', async () => {
  let made = 0;
  const r = reader({ fetch: (url, options) => { if (url.includes('signUp')) made++; return fetch(url, options); } });
  await Promise.all([r.headings(), r.ideas()]);
  assert.equal(made, 1);
});
