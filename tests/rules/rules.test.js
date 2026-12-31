// Run with the emulator:
//   firebase emulators:exec --only firestore --project demo-editor "node --test --test-concurrency=1 'tests/rules/*.test.js'"
import { test, before, beforeEach, after } from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(`${process.env.HOME}/code-tools/editor/package.json`);
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { doc, collection, query, where, getDoc, getDocs, setDoc, updateDoc, deleteDoc, serverTimestamp } = require('firebase/firestore');

let env;
const [codeA, codeB, codeX] = ['A', 'B', 'X'].map(c => c.repeat(22));
const day = 86400000;
const open = 'books/b/chapters/ch-01', closed = 'books/b/chapters/ch-02', gone = 'books/b/chapters/ch-03';
const comment = (over = {}) => ({ round: 2, editorId: 'ea', name: 'Ann', parent: null, position: 5, body: 'hi', created: serverTimestamp(), updated: serverTimestamp(), deleted: false, ...over });
const member = (code, editorId, displayName) => ({ code, editorId, displayName });

const as = uid => env.authenticatedContext(uid).firestore();
const manager = () => as('mgr'), ann = () => as('ann'), bo = () => as('bo'), cy = () => as('cy'), stranger = () => as('stranger');
const nobody = () => env.unauthenticatedContext().firestore();
const read = (db, path) => getDoc(doc(db, path));
const write = (db, path, data) => setDoc(doc(db, path), data);
const change = (db, path, data) => updateDoc(doc(db, path), data);

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-editor', firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') } });
});
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const put = (path, data) => write(db, path, data);
    await put('config/manager', { uid: 'mgr' });
    await put(`invites/${codeA}`, { editorId: 'ea', displayName: 'Ann', cancelled: false });
    await put(`invites/${codeB}`, { editorId: 'eb', displayName: 'Bo', cancelled: false });
    await put(`invites/${codeX}`, { editorId: 'ex', displayName: 'Cy', cancelled: true });
    await put('members/ann', member(codeA, 'ea', 'Ann'));
    await put('members/bo', member(codeB, 'eb', 'Bo'));
    await put('members/cy', member(codeX, 'ex', 'Cy'));
    await put('books/b', { title: 'Book' });
    await put('series/s', { title: 'S', author: '', order: 1 });
    await put(open, { round: 2, closesAt: new Date(Date.now() + day), withdrawn: false, text: 'x' });
    await put(closed, { round: 2, closesAt: new Date(Date.now() - day), withdrawn: false, text: 'x' });
    await put(gone, { round: 2, closesAt: new Date(Date.now() + day), withdrawn: true, text: 'x' });
    await put(`${open}/private/source`, { text: 'secret' });
    const old = { created: new Date(), updated: new Date() };
    await put(`${open}/comments/by-bo`, comment({ ...old, editorId: 'eb', name: 'Bo' }));
    await put(`${open}/comments/by-ann`, comment(old));
    await put(`${open}/comments/a-reply`, comment({ ...old, parent: 'by-bo' }));
    await put(`${open}/comments/last-round`, comment({ ...old, round: 1 }));
    await put(`${closed}/comments/by-ann`, comment(old));
    await put(`${gone}/comments/by-ann`, comment(old));
  });
});

test('the manager record cannot be read or written by anyone', async () => {
  for (const db of [manager(), ann(), stranger()]) {
    await assertFails(read(db, 'config/manager'));
    await assertFails(write(db, 'config/manager', { uid: 'stranger' }));
  }
});
test('strangers and signed-out visitors read nothing', async () => {
  for (const db of [stranger(), nobody()]) {
    for (const path of ['books/b', open, `${open}/comments/by-bo`, `${open}/private/source`]) await assertFails(read(db, path));
    await assertFails(getDocs(collection(db, 'books')));
  }
});
test('an editor with a cancelled link reads and writes nothing', async () => {
  await assertFails(read(cy(), 'books/b'));
  await assertFails(read(cy(), open));
  await assertFails(write(cy(), `${open}/comments/n`, comment({ editorId: 'ex', name: 'Cy' })));
});
test('invites: fetched by code, listed and changed only by the manager', async () => {
  await assertSucceeds(read(stranger(), `invites/${codeA}`));
  await assertFails(read(nobody(), `invites/${codeA}`));
  await assertFails(getDocs(collection(ann(), 'invites')));
  await assertFails(change(ann(), `invites/${codeA}`, { displayName: 'Boss' }));
  await assertFails(write(ann(), `invites/${'N'.repeat(22)}`, { editorId: 'n', displayName: 'N', cancelled: false }));
  await assertSucceeds(getDocs(collection(manager(), 'invites')));
  await assertSucceeds(change(manager(), `invites/${codeA}`, { cancelled: true }));
  await assertSucceeds(write(manager(), `invites/${'N'.repeat(22)}`, { editorId: 'n', displayName: 'N', cancelled: false }));
});
test('cancelling a link locks its devices out at once', async () => {
  await assertSucceeds(read(ann(), open));
  await assertSucceeds(change(manager(), `invites/${codeA}`, { cancelled: true }));
  await assertFails(read(ann(), open));
});
test('a device joins only itself, only with a live code and its true name', async () => {
  const good = member(codeA, 'ea', 'Ann');
  await assertSucceeds(write(stranger(), 'members/stranger', good));
  await assertSucceeds(read(stranger(), open));
  await assertFails(write(stranger(), 'members/other', good));
  await assertFails(write(as('s2'), 'members/s2', member(codeA, 'ea', 'Bo')));
  await assertFails(write(as('s2'), 'members/s2', member(codeA, 'eb', 'Ann')));
  await assertFails(write(as('s2'), 'members/s2', member(codeX, 'ex', 'Cy')));
  await assertFails(write(as('s2'), 'members/s2', member('Z'.repeat(22), 'ea', 'Ann')));
  await assertFails(write(as('s2'), 'members/s2', { ...good, extra: 1 }));
  await assertFails(write(as('s2'), 'members/s2', { code: codeA }));
});
test('member records are private', async () => {
  await assertSucceeds(read(ann(), 'members/ann'));
  await assertFails(read(ann(), 'members/bo'));
  await assertFails(getDocs(collection(ann(), 'members')));
  await assertSucceeds(read(manager(), 'members/bo'));
});
test('editors read books, live chapters and their comments', async () => {
  await assertSucceeds(getDocs(collection(ann(), 'books')));
  await assertSucceeds(getDocs(query(collection(ann(), 'books/b/chapters'), where('withdrawn', '==', false))));
  await assertSucceeds(read(ann(), closed));
  await assertSucceeds(getDocs(query(collection(ann(), `${open}/comments`), where('round', '==', 2))));
});
test('withdrawn chapters and the full source are hidden from editors', async () => {
  await assertFails(read(ann(), gone));
  await assertFails(read(ann(), `${gone}/comments/by-ann`));
  await assertFails(getDocs(collection(ann(), 'books/b/chapters')));
  await assertFails(read(ann(), `${open}/private/source`));
  await assertSucceeds(read(manager(), gone));
  await assertSucceeds(read(manager(), `${open}/private/source`));
});
test('only the manager writes books, chapters and sources', async () => {
  for (const path of ['books/n', 'books/b/chapters/ch-09', `${open}/private/source`]) {
    await assertFails(write(ann(), path, { title: 't', text: 't' }));
    await assertSucceeds(write(manager(), path, { title: 't', text: 't' }));
  }
  await assertFails(change(ann(), open, { closesAt: new Date(Date.now() + 9 * day) }));
});
test('an editor comments and replies on an open chapter', async () => {
  await assertSucceeds(write(ann(), `${open}/comments/n1`, comment()));
  await assertSucceeds(write(ann(), `${open}/comments/n2`, comment({ parent: 'by-bo', body: 'x'.repeat(2000) })));
});
test('bad new comments are refused', async () => {
  const bad = [
    comment({ editorId: 'eb' }), comment({ name: 'Bo' }), comment({ round: 1 }), comment({ body: '' }),
    comment({ body: 'x'.repeat(2001) }), comment({ body: 5 }), comment({ position: -1 }), comment({ position: 1.5 }),
    comment({ deleted: true }), comment({ created: new Date(0) }), comment({ updated: new Date(0) }),
    comment({ extra: 1 }), comment({ parent: 'a-reply' }), comment({ parent: 'missing' }), comment({ parent: 'last-round' }),
  ];
  for (const [i, data] of bad.entries()) await assertFails(write(ann(), `${open}/comments/bad${i}`, data), `case ${i}`);
  const { position, ...short } = comment();
  await assertFails(write(ann(), `${open}/comments/short`, short));
});
test('nothing is written after closing, or on a withdrawn chapter', async () => {
  for (const path of [closed, gone]) {
    await assertFails(write(ann(), `${path}/comments/n`, comment()));
    await assertFails(change(ann(), `${path}/comments/by-ann`, { body: 'late', updated: serverTimestamp() }));
  }
});
test('authors change and delete only their own comments', async () => {
  const mine = `${open}/comments/by-ann`;
  await assertSucceeds(change(ann(), mine, { body: 'better', updated: serverTimestamp() }));
  await assertSucceeds(change(ann(), mine, { body: '', deleted: true, updated: serverTimestamp() }));
  await assertFails(change(bo(), mine, { body: 'mine now', updated: serverTimestamp() }));
});
test('an edit may touch only body, time and the deleted flag', async () => {
  const mine = `${open}/comments/by-ann`, now = serverTimestamp();
  for (const patch of [{ position: 9 }, { name: 'Bo' }, { editorId: 'eb' }, { parent: 'by-bo' }, { round: 1 }, { body: '' }, { body: 'x'.repeat(2001) }, { deleted: 'yes' }]) {
    await assertFails(change(ann(), mine, { ...patch, updated: now }), JSON.stringify(patch).slice(0, 40));
  }
  await assertFails(change(ann(), mine, { body: 'no time' }));
  await assertFails(change(ann(), `${open}/comments/last-round`, { body: 'old', updated: now }));
});
test('the manager may remove an invite only once it is cancelled', async () => {
  await assertFails(deleteDoc(doc(manager(), `invites/${codeA}`)));
  await assertFails(deleteDoc(doc(ann(), `invites/${codeX}`)));
  await assertFails(deleteDoc(doc(cy(), `invites/${codeX}`)));
  await assertSucceeds(deleteDoc(doc(manager(), `invites/${codeX}`)));
});
test('a removed link stays dead', async () => {
  await assertSucceeds(deleteDoc(doc(manager(), `invites/${codeX}`)));
  await assertFails(read(cy(), open));
  await assertFails(write(cy(), `${open}/comments/n`, comment({ editorId: 'ex', name: 'Cy' })));
  await assertFails(write(as('s2'), 'members/s2', member(codeX, 'ex', 'Cy')));
});
test('the manager may erase a withdrawn chapter, its comments and its text', async () => {
  await assertSucceeds(write(manager(), `${gone}/private/source`, { text: 's' }));
  for (const path of [`${gone}/comments/by-ann`, `${gone}/private/source`, gone]) {
    await assertFails(deleteDoc(doc(ann(), path)));
    await assertFails(deleteDoc(doc(stranger(), path)));
  }
  for (const path of [`${gone}/comments/by-ann`, `${gone}/private/source`, gone]) await assertSucceeds(deleteDoc(doc(manager(), path)));
});
test('nothing belonging to a chapter that is not withdrawn is ever removed', async () => {
  for (const db of [ann(), manager()]) {
    for (const path of [`${open}/comments/by-ann`, `${closed}/comments/by-ann`, open, closed, 'members/ann', `invites/${codeA}`, `${open}/private/source`]) {
      await assertFails(deleteDoc(doc(db, path)), path);
    }
  }
});
test('only the manager may remove a book record', async () => {
  await assertFails(deleteDoc(doc(ann(), 'books/b')));
  await assertSucceeds(deleteDoc(doc(manager(), 'books/b')));
});
test('series: read by reviewers, changed only by the manager', async () => {
  for (const db of [ann(), manager()]) {
    await assertSucceeds(read(db, 'series/s'));
    await assertSucceeds(getDocs(collection(db, 'series')));
  }
  for (const db of [cy(), stranger(), nobody()]) await assertFails(read(db, 'series/s'));
  for (const db of [ann(), cy(), stranger(), nobody()]) {
    await assertFails(write(db, 'series/n', { title: 'N', author: '', order: 2 }));
    await assertFails(change(db, 'series/s', { title: 'N' }));
    await assertFails(deleteDoc(doc(db, 'series/s')));
  }
  await assertSucceeds(write(manager(), 'series/n', { title: 'N', author: '', order: 2 }));
  await assertSucceeds(change(manager(), 'series/s', { title: 'N' }));
  await assertSucceeds(deleteDoc(doc(manager(), 'series/s')));
});

const setManagers = data => env.withSecurityRulesDisabled(c => write(c.firestore(), 'config/manager', data));

test('a second manager has the same rights as the first', async () => {
  await setManagers({ uid: 'mgr', uids: ['mgr2'] });
  for (const uid of ['mgr', 'mgr2']) {
    await assertSucceeds(getDocs(collection(as(uid), 'invites')));
    await assertSucceeds(write(as(uid), `${closed}/private/source`, { text: 'x' }));
    await assertSucceeds(change(as(uid), open, { closesAt: new Date() }));
  }
  await assertFails(getDocs(collection(stranger(), 'invites')));
});
test('a mistyped list of managers does not lock the first one out', async () => {
  await setManagers({ uid: 'mgr', uids: 'mgr2' });
  await assertSucceeds(getDocs(collection(manager(), 'invites')));
  await assertFails(getDocs(collection(as('mgr2'), 'invites')));
});
test('no manager can change the list of managers from the app', async () => {
  await setManagers({ uid: 'mgr', uids: ['mgr2'] });
  for (const uid of ['mgr', 'mgr2']) await assertFails(write(as(uid), 'config/manager', { uid, uids: [] }));
});
