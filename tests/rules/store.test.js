// The store against the emulator, with the real rules.
import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createStore } from '../../js/store.js';
import { putOut, takeBack, changeDate, withdrawChapter, removeChapter, renameBook, addDrawing, removeDrawing, saveSeries, placeBook } from '../../js/lib/flows.js';
import { everything, cleanBook } from '../../js/lib/archive.js';

const require = createRequire(`${process.env.HOME}/code-tools/editor/package.json`);
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const fs = require('firebase/firestore');

let env, manager, ann, annDb;
const code = 'A'.repeat(22), dead = 'X'.repeat(22);
const tomorrow = () => new Date(Date.now() + 86400000);
const where = { bookId: 'my-book', chId: 'ch-01', bookTitle: 'My Book' };
const deps = () => ({ store: manager, now: () => new Date() });
const source = '# One\n\n%% secret %%\nSome words here.\n';
const publish = () => putOut(deps(), { bookTitle: 'My Book', fileName: '01-one.md', source, closesAt: tomorrow() });
const say = (extra = {}) => ({ round: 1, editorId: 'ea', name: 'Ann', parent: null, position: source.indexOf('words') + 5, body: 'hm', ...extra });
const comments = () => manager.getComments('my-book', 'ch-01', 1);

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-editor', firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') } });
});
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await fs.setDoc(fs.doc(db, 'config/manager'), { uid: 'mgr' });
  });
  const mdb = env.authenticatedContext('mgr').firestore();
  manager = createStore(mdb, fs);
  annDb = env.authenticatedContext('ann').firestore();
  ann = createStore(annDb, fs);
  await manager.createInvite({ code, editorId: 'ea', displayName: 'Ann' });
  await manager.createInvite({ code: dead, editorId: 'ex', displayName: 'Cy' });
  await manager.cancelInvite(dead);
});

test('only the manager is the manager', async () => {
  assert.equal(await manager.isManager(), true);
  assert.equal(await ann.isManager(), false);
});
test('invites are listed with their state', async () => {
  const list = await manager.listInvites();
  assert.deepEqual(list.map(i => [i.displayName, i.cancelled]), [['Ann', false], ['Cy', true]]);
});
test('a cancelled editor can be removed from the list; a live one cannot', async () => {
  await assert.rejects(manager.removeInvite(code));
  await manager.removeInvite(dead);
  assert.deepEqual((await manager.listInvites()).map(i => i.displayName), ['Ann']);
  await assert.rejects(ann.join('ann', dead), { code: 'bad-link' });
});
test('joining with a live link, and with dead ones', async () => {
  assert.deepEqual(await ann.join('ann', code), { editorId: 'ea', displayName: 'Ann' });
  await assert.rejects(ann.join('ann', dead), { code: 'bad-link' });
  await assert.rejects(ann.join('ann', 'Z'.repeat(22)), { code: 'bad-link' });
});
test('a chapter that does not exist is null for the manager', async () => {
  assert.equal(await manager.getChapter('my-book', 'ch-09'), null);
});
test('putting out writes book, chapter and source; editors see the shown text', async () => {
  await publish();
  await ann.join('ann', code);
  assert.deepEqual(await ann.listBooks(), [{ id: 'my-book', title: 'My Book' }]);
  const [chapter] = await ann.listChapters('my-book');
  assert.equal(chapter.id, 'ch-01');
  assert.ok(chapter.closesAt instanceof Date);
  assert.ok(!chapter.text.includes('secret'));
  assert.equal(await manager.getSource('my-book', 'ch-01'), source);
});
test('withdrawn chapters vanish for editors only', async () => {
  await publish(); await ann.join('ann', code);
  await manager.withdraw('my-book', 'ch-01');
  assert.deepEqual(await ann.listChapters('my-book'), []);
  assert.equal((await manager.listChapters('my-book', { all: true })).length, 1);
});
test("the manager's reads for a take back never come from a stale cache", async () => {
  await publish(); await ann.join('ann', code);
  await ann.addComment('my-book', 'ch-01', 'one', say());
  const cached = () => { throw new Error('read from the cache'); };
  const mdb = env.authenticatedContext('mgr').firestore();
  const strict = createStore(mdb, { ...fs, getDoc: cached, getDocs: cached });
  assert.equal((await strict.getChapter('my-book', 'ch-01')).round, 1);
  assert.equal(await strict.getSource('my-book', 'ch-01'), source);
  assert.equal((await strict.getComments('my-book', 'ch-01', 1)).length, 1);
});
test('removing a withdrawn chapter erases every round, and the empty book', async () => {
  await publish(); await ann.join('ann', code);
  await ann.addComment('my-book', 'ch-01', 'one', say());
  await changeDate(deps(), { ...where, closesAt: new Date() });
  await takeBack(deps(), where);
  await publish();
  await assert.rejects(removeChapter(deps(), where), /withdrawn/);
  await withdrawChapter(deps(), where);
  await removeChapter(deps(), where);
  assert.equal(await manager.getChapter('my-book', 'ch-01'), null);
  assert.deepEqual(await manager.getComments('my-book', 'ch-01', 1), []);
  await assert.rejects(manager.getSource('my-book', 'ch-01'), /missing/);
  assert.deepEqual(await manager.listBooks(), []);
  assert.deepEqual(await publish(), { status: 'done', round: 1 });
  assert.equal(await manager.countAll('my-book', 'ch-01', 1), 0);
});
test('a book keeps its other chapters; hundreds of comments can be erased', async () => {
  await publish();
  await putOut(deps(), { bookTitle: 'My Book', fileName: '02-two.md', source: '# Two\n\nMore.\n', closesAt: tomorrow() });
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    for (let i = 0; i < 450; i++) await fs.setDoc(fs.doc(db, `books/my-book/chapters/ch-01/comments/c${i}`), { round: 0 });
  });
  await manager.withdraw('my-book', 'ch-01');
  await removeChapter(deps(), where);
  assert.deepEqual((await manager.listChapters('my-book', { all: true })).map(c => c.id), ['ch-02']);
  assert.equal((await manager.listBooks()).length, 1);
  assert.deepEqual(await manager.getComments('my-book', 'ch-01', 0), []);
});
test('saving the same comment twice leaves one', async () => {
  await publish(); await ann.join('ann', code);
  const id = ann.newCommentId('my-book', 'ch-01');
  await ann.addComment('my-book', 'ch-01', id, say());
  await ann.addComment('my-book', 'ch-01', id, say());
  const all = await comments();
  assert.equal(all.length, 1);
  assert.ok(all[0].created instanceof Date);
  await assert.rejects(ann.addComment('my-book', 'ch-01', id, say({ body: 'different' })));
});
test('editing, deleting and counting', async () => {
  await publish(); await ann.join('ann', code);
  await ann.addComment('my-book', 'ch-01', 'one', say());
  await ann.editComment('my-book', 'ch-01', 'one', 'better');
  assert.equal((await comments())[0].body, 'better');
  await ann.deleteComment('my-book', 'ch-01', 'one');
  assert.deepEqual([(await comments())[0].deleted, (await comments())[0].body], [true, '']);
  assert.equal(await ann.countAll('my-book', 'ch-01', 1), 1);
  assert.equal(await ann.countShown('my-book', 'ch-01', 1), 0);
  await ann.addComment('my-book', 'ch-01', 'two', say());
  assert.equal(await ann.countShown('my-book', 'ch-01', 1), 1);
});
test('watching shows new comments with a time at once', async () => {
  await publish(); await ann.join('ann', code);
  let stop;
  const seen = new Promise((resolve, reject) => {
    stop = ann.watchComments('my-book', 'ch-01', 1, list => { if (list.length) resolve(list); }, reject);
  });
  await ann.addComment('my-book', 'ch-01', 'one', say());
  const list = await seen; stop();
  assert.ok(list[0].created instanceof Date);
});
test('watching a chapter reports its closing', async () => {
  await publish(); await ann.join('ann', code);
  let stop;
  const first = new Promise((resolve, reject) => { stop = ann.watchChapter('my-book', 'ch-01', resolve, reject); });
  assert.equal((await first).round, 1);
  stop();
});
test('a full round: comment, close now, no late comment, take back', async () => {
  await publish(); await ann.join('ann', code);
  await ann.addComment('my-book', 'ch-01', 'one', say({ body: 'lovely' }));
  await changeDate(deps(), { ...where, closesAt: new Date() });
  await assert.rejects(ann.addComment('my-book', 'ch-01', 'two', say()));
  const got = await takeBack(deps(), where);
  assert.match(got.text, /\[!comment\] 1 · Ann/);
  assert.ok(got.text.includes('%% secret %%'));
  assert.equal((await manager.getChapter('my-book', 'ch-01')).takenBack, true);
  await changeDate(deps(), { ...where, closesAt: tomorrow() });
  assert.equal((await manager.getChapter('my-book', 'ch-01')).takenBack, false);
});
test('renaming a book keeps its chapters and comments; editors see the new title and cannot change it', async () => {
  await publish(); await ann.join('ann', code);
  await ann.addComment('my-book', 'ch-01', 'one', say());
  await renameBook(deps(), { bookId: 'my-book', title: 'New Name' });
  assert.deepEqual(await ann.listBooks(), [{ id: 'my-book', title: 'New Name' }]);
  assert.equal((await ann.listChapters('my-book')).length, 1);
  assert.equal((await comments()).length, 1);
  await assert.rejects(ann.renameBook('my-book', 'Hijacked'));
  assert.deepEqual(await manager.listBooks(), [{ id: 'my-book', title: 'New Name' }]);
});

const picture = (over = {}) => ({ image: 'data:image/png;base64,iVBORw0KGgo=', width: 8, height: 4, ...over });
const drawing = () => ({ store: manager, now: () => new Date() });

test('the manager adds a drawing; editors see it and cannot change it', async () => {
  await publish(); await ann.join('ann', code);
  assert.equal(await ann.getDrawing('my-book', 'ch-01'), null);
  await addDrawing(drawing(), { ...where, drawing: picture() });
  const seen = await ann.getDrawing('my-book', 'ch-01');
  assert.deepEqual([seen.image, seen.width, seen.height], [picture().image, 8, 4]);
  await assert.rejects(ann.putDrawing('my-book', 'ch-01', picture({ width: 9 })));
  await assert.rejects(ann.removeDrawing('my-book', 'ch-01'));
});
test('a stranger sees no drawing', async () => {
  await publish(); await addDrawing(drawing(), { ...where, drawing: picture() });
  const stranger = createStore(env.authenticatedContext('stranger').firestore(), fs);
  await assert.rejects(stranger.getDrawing('my-book', 'ch-01'));
});
test('only a small PNG or JPEG is stored', async () => {
  await publish();
  const put = over => manager.putDrawing('my-book', 'ch-01', picture(over));
  await put({ image: `data:image/jpeg;base64,${'A'.repeat(716800 - 23)}` });
  await assert.rejects(put({ image: `data:image/jpeg;base64,${'A'.repeat(716800 - 22)}` }));
  await assert.rejects(put({ image: 'https://example.com/x.png' }));
  await assert.rejects(put({ image: 'data:image/svg+xml;base64,AAAA' }));
  await assert.rejects(put({ width: 'wide' }));
});
test('a drawing stays through a new round', async () => {
  await publish(); await addDrawing(drawing(), { ...where, drawing: picture() });
  await changeDate(deps(), { ...where, closesAt: new Date() });
  assert.deepEqual(await publish(), { status: 'done', round: 2 });
  assert.equal((await manager.getDrawing('my-book', 'ch-01')).width, 8);
});
test('a removed drawing is gone; a withdrawn chapter hides it and removal erases it', async () => {
  await publish(); await ann.join('ann', code);
  await addDrawing(drawing(), { ...where, drawing: picture() });
  await removeDrawing(drawing(), where);
  assert.equal(await manager.getDrawing('my-book', 'ch-01'), null);
  await addDrawing(drawing(), { ...where, drawing: picture() });
  await withdrawChapter(deps(), where);
  await assert.rejects(ann.getDrawing('my-book', 'ch-01'));
  await removeChapter(deps(), where);
  assert.equal(await manager.getDrawing('my-book', 'ch-01'), null);
});
test('a series is made and a book placed in it; a new round and a rename keep it', async () => {
  await saveSeries(deps(), { title: 'Series One', author: 'Author A', order: 1 });
  await ann.join('ann', code);
  const [{ id, ...series }] = await ann.listSeries();
  assert.deepEqual(series, { title: 'Series One', author: 'Author A', order: 1 });
  await publish();
  await placeBook(deps(), { bookId: 'my-book', seriesId: id, place: 2 });
  await changeDate(deps(), { ...where, closesAt: new Date() });
  await takeBack(deps(), where);
  await publish();
  await renameBook(deps(), { bookId: 'my-book', title: 'New Name' });
  assert.deepEqual(await ann.listBooks(), [{ id: 'my-book', title: 'New Name', seriesId: id, place: 2 }]);
});

const again = text => putOut(deps(), { bookTitle: 'My Book', fileName: '01-new.md', source: text, closesAt: tomorrow() });
const close = () => manager.setClosing('my-book', 'ch-01', new Date(), false);

test('the text of every replaced round is kept', async () => {
  await publish(); await close();
  await again('# One\n\nSecond.\n'); await close();
  await again('# One\n\nThird.\n');
  assert.deepEqual(await manager.getTexts('my-book', 'ch-01'), {
    source: '# One\n\nThird.\n',
    rounds: [{ round: 1, fileName: '01-one.md', text: source }, { round: 2, fileName: '01-new.md', text: '# One\n\nSecond.\n' }],
  });
});
test('two managers putting out one chapter at once: one is refused and no text is lost', async () => {
  await publish(); await close();
  // Both have seen round 1 closed before either goes on.
  const chapter = await manager.getChapter('my-book', 'ch-01');
  const store = { ...manager, getChapter: async () => chapter };
  const put = text => putOut({ ...deps(), store }, { bookTitle: 'My Book', fileName: '01-new.md', source: text, closesAt: tomorrow() });
  const results = await Promise.allSettled([put('# One\n\nA.\n'), put('# One\n\nB.\n')]);
  assert.deepEqual(results.map(r => r.status).sort(), ['fulfilled', 'rejected']);
  assert.match(results.find(r => r.status === 'rejected').reason.message, /just been put out/);
  const { source: now, rounds } = await manager.getTexts('my-book', 'ch-01');
  assert.equal(now, results[0].status === 'fulfilled' ? '# One\n\nA.\n' : '# One\n\nB.\n');
  assert.deepEqual(rounds.map(r => [r.round, r.text]), [[1, source]]);
});
test('a reviewer cannot read the kept rounds', async () => {
  await publish(); await close(); await again('# One\n\nSecond.\n');
  await ann.join('ann', code);
  await assert.rejects(ann.getTexts('my-book', 'ch-01'), { code: 'permission-denied' });
});
test('removing a chapter erases its kept rounds too', async () => {
  await publish(); await close(); await again('# One\n\nSecond.\n');
  await withdrawChapter(deps(), where);
  await removeChapter(deps(), where);
  assert.deepEqual(await manager.getTexts('my-book', 'ch-01'), { source: null, rounds: [] });
});
test('a connection lost part way fails the whole download, never a part of it', async () => {
  await publish();
  await putOut(deps(), { bookTitle: 'Other Book', fileName: '01-one.md', source, closesAt: tomorrow() });
  const db = env.authenticatedContext('mgr').firestore();
  const store = createStore(db, fs);
  const cut = { ...store, async getComments(...a) { const got = await store.getComments(...a); await fs.disableNetwork(db); return got; } };
  await assert.rejects(everything({ store: cut }), { code: 'unavailable' });
});
test('downloads without a connection fail; they never say there is nothing', async () => {
  await publish();
  const db = env.authenticatedContext('mgr').firestore();
  await fs.disableNetwork(db);
  const store = createStore(db, fs);
  await assert.rejects(everything({ store }), { code: 'unavailable' });
  await assert.rejects(cleanBook({ store }, { bookId: 'my-book' }), { code: 'unavailable' });
});

const edit = (i, t) => d => ({ ...d, edits: { ...d.edits, [i]: t } });

test('two saves to different paragraphs are both kept', async () => {
  await publish();
  const second = createStore(env.authenticatedContext('mgr').firestore(), fs);
  await Promise.all([manager.changeDraft('my-book', 'ch-01', 1, edit(0, 'a')), second.changeDraft('my-book', 'ch-01', 1, edit(1, 'b'))]);
  const draft = await manager.getDraft('my-book', 'ch-01', 1);
  assert.deepEqual(draft.edits, { 0: 'a', 1: 'b' });
  assert.equal(draft.version, 2);
});
test('a draft is not mistaken for a round, and dies with its round', async () => {
  await publish();
  await manager.changeDraft('my-book', 'ch-01', 1, edit(0, 'a'));
  assert.deepEqual((await manager.getTexts('my-book', 'ch-01')).rounds, []);
  await assert.rejects(manager.changeDraft('my-book', 'ch-01', 2, edit(0, 'z')), /put out since/);
  assert.deepEqual((await manager.getDraft('my-book', 'ch-01', 2)).edits, {});
});
test('a reviewer cannot read or write a draft', async () => {
  await publish();
  await ann.join('ann', code);
  await assert.rejects(ann.getDraft('my-book', 'ch-01', 1));
  await assert.rejects(ann.changeDraft('my-book', 'ch-01', 1, edit(0, 'a')));
});
test('corrections that changed since they were seen are not put out', async () => {
  await publish();
  await manager.changeDraft('my-book', 'ch-01', 1, edit(1, 'a'));
  const chapter = { id: 'ch-01', number: 1, title: 'One', fileName: '01-one.md', text: 'x', round: 2, closesAt: tomorrow(), takenBack: false, withdrawn: false };
  await assert.rejects(manager.putChapter('my-book', 'My Book', 'ch-01', chapter, 'x', null, { draftVersion: 0 }), /changed since/);
  assert.equal(await manager.getSource('my-book', 'ch-01'), source);
  await manager.putChapter('my-book', 'My Book', 'ch-01', chapter, 'x', null, { draftVersion: 1 });
  assert.equal(await manager.getSource('my-book', 'ch-01'), 'x');
});

const someIdea = (over = {}) => ({ heading: 'app', text: 'A dog', by: 'Pat', ...over });

test('an idea is added, listed, changed, ticked and deleted, and so is a heading', async () => {
  const heading = await manager.addIdeaHeading({ series: 'S', book: '' });
  await manager.renameIdeaHeading(heading, { series: 'S', book: 'Renamed' });
  assert.deepEqual((await manager.listIdeaHeadings()).map(h => [h.id, h.series, h.book]), [[heading, 'S', 'Renamed']]);
  const id = manager.newIdeaId();
  await manager.addIdea(id, someIdea({ heading }));
  await manager.editIdea(id, 'A cat');
  await manager.setIdeaDone(id, true);
  const [idea] = await manager.listIdeas();
  assert.deepEqual([idea.id, idea.heading, idea.text, idea.by, idea.done], [id, heading, 'A cat', 'Pat', true]);
  assert.ok(idea.created instanceof Date);
  await manager.deleteIdea(id);
  await manager.removeIdeaHeading(heading);
  assert.deepEqual([await manager.listIdeas(), await manager.listIdeaHeadings()], [[], []]);
});
test('adding the same idea twice makes one', async () => {
  const id = manager.newIdeaId();
  await manager.addIdea(id, someIdea());
  await manager.addIdea(id, someIdea());
  assert.equal((await manager.listIdeas()).length, 1);
});
test('a different idea under a used id is refused', async () => {
  const id = manager.newIdeaId();
  await manager.addIdea(id, someIdea());
  await assert.rejects(manager.addIdea(id, someIdea({ text: 'Another' })));
});
test('making a key cancels the one before, and it can be cancelled', async () => {
  const [one, two] = ['K', 'L'].map(c => c.repeat(22));
  const live = async () => (await manager.hasIdeaKey());
  assert.equal(await live(), false);
  await manager.makeIdeaKey(one);
  await manager.makeIdeaKey(two);
  await env.withSecurityRulesDisabled(async context => {
    const read = async c => (await fs.getDoc(fs.doc(context.firestore(), 'ideaKeys', c))).data().cancelled;
    assert.deepEqual([await read(one), await read(two)], [true, false]);
  });
  assert.equal(await live(), true);
  await manager.cancelIdeaKeys();
  assert.equal(await live(), false);
});
