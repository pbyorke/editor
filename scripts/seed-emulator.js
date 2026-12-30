// Fills the running emulators with made-up text for trying the pages.
//   firebase emulators:start --project demo-editor
//   node scripts/seed-emulator.js [manager-user-id] [no-series]
import { createRequire } from 'node:module';
import { createStore } from '../js/store.js';
import { putOut, saveSeries, placeBook } from '../js/lib/flows.js';
import { newCode, newEditorId, linkFor } from '../js/lib/links.js';

const require = createRequire(`${process.env.HOME}/code-tools/editor/package.json`);
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const fs = require('firebase/firestore');

const env = await initializeTestEnvironment({ projectId: 'demo-editor', firestore: { host: '127.0.0.1', port: 8080 } });
await env.withSecurityRulesDisabled(async context => {
  const db = context.firestore();
  const store = createStore(db, fs);
  await fs.setDoc(fs.doc(db, 'config/manager'), { uid: process.argv[2] ?? 'not-set' });
  for (const displayName of ['Editor A', 'Editor B']) {
    const code = newCode();
    await store.createInvite({ code, editorId: newEditorId(), displayName });
    console.log(`${displayName}: ${linkFor('http://localhost:5005/', code)}`);
  }
  const history = { save: async () => ({ committed: true }) };
  const deps = { store, history, now: () => new Date() };
  const chapter = (n, title) => `# Chapter ${n}: ${title}\n\n%% a hidden note %%\n\nThe harbor lights came on *one by one*. She counted them twice before she answered him.\n\n"We could wait for morning," he said. Nobody on the dock seemed to think much of the idea, and the tide was already turning.\n\n---\n\nBy [[Old Pier|the old pier]] a bell rang <b>twice</b>.\n`;
  const inDays = d => new Date(Date.now() + d * 86400000);
  await putOut(deps, { bookTitle: 'A Made-up Book', fileName: '01-harbor.md', source: chapter(1, 'The Harbor'), closesAt: inDays(7) });
  await putOut(deps, { bookTitle: 'A Made-up Book', fileName: '02-tide.md', source: chapter(2, 'The Tide'), closesAt: inDays(7) });
  await fs.updateDoc(fs.doc(db, 'books/a-made-up-book/chapters/ch-02'), { closesAt: inDays(-1) });
  await putOut(deps, { bookTitle: 'Another Made-up Book', fileName: '01-harbor.md', source: chapter(1, 'The Return'), closesAt: inDays(7) });
  if (process.argv[3] !== 'no-series') {
    await saveSeries(deps, { title: 'Series Two', author: '', order: 2 });
    await saveSeries(deps, { title: 'Series One', author: 'Author A', order: 1 });
    const one = (await store.listSeries()).find(s => s.title === 'Series One');
    await placeBook(deps, { bookId: 'another-made-up-book', seriesId: one.id, place: 1 });
  }
});
await env.cleanup();
