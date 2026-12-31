// The correcting page: choose a closed chapter, correct it beside its comments.
import { startFirebase, isLocal } from './firebase.js';
import { createStore } from './store.js';
import { changeDate } from './lib/flows.js';
import { loadCorrections, saveParagraph, setDone, listChanges, putOutCorrections } from './lib/correct.js';
import { formatClosing, formatStamp, closingInstant, isOpen } from './lib/dates.js';
import { groupBooks } from './lib/series.js';
import { safeStorage } from './lib/safe-storage.js';
import { foldMemory } from './lib/folds.js';
import { folding } from './ui/folding.js';
import { renderCorrections, renderChanges, failure } from './ui/correct-view.js';
import { popup } from './ui/popup.js';
import { pageBusy } from './ui/busy-view.js';
import { h } from './ui/dom.js';

const main = document.getElementById('main');
const who = document.getElementById('who');
const storage = safeStorage();
const busy = pageBusy();
const closedBooks = foldMemory(storage, 'editor.author.closedBooks');
const closedSeries = foldMemory(storage, 'editor.author.closedSeries');
let store, auth, authFns;
let unsaved = () => false; // whether the page now shown holds text not yet saved
let shownSearch = location.search;
let turn = 0; // counts pages drawn, so one that loads late does not replace a newer one

const button = (label, action, fill = false) => h('button', { type: 'button', class: fill ? 'button fill' : 'button', onclick: action }, label);
const notice = (...content) => main.replaceChildren(h('div', { class: 'notice' }, ...content));
const deps = () => ({ store, now: () => new Date() });
const counted = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const mayLeave = () => !unsaved() || confirm('What you typed has not been saved. Leave anyway?');

addEventListener('beforeunload', event => { if (unsaved()) event.preventDefault(); });
addEventListener('popstate', () => {
  if (!mayLeave()) return history.pushState(null, '', `${location.pathname}${shownSearch}`);
  route().catch(fail);
});

start().catch(fail);

function fail(error) {
  console.error(error);
  unsaved = () => false;
  notice(h('p', {}, error.code === 'unavailable' ? 'Could not load. Check your connection.' : error.message),
    button('Try again', () => location.reload()), h('a', { href: location.pathname }, 'All chapters'));
}

async function start() {
  notice(h('p', {}, 'Loading…'));
  const firebase = await busy.track(startFirebase('manager'));
  ({ auth, authFns } = firebase);
  store = busy.wrap(createStore(firebase.db, firebase.fs));
  busy.track(auth.authStateReady());
  authFns.onAuthStateChanged(auth, user => {
    unsaved = () => false;
    turn++;
    who.replaceChildren(user ? button('Sign out', () => mayLeave() && authFns.signOut(auth)) : '');
    (user ? enter(user) : showSignIn()).catch(fail);
  });
}

async function showSignIn() {
  const problem = h('p', { class: 'warning' });
  notice(
    h('p', {}, 'Sign in to correct your books.'),
    button('Sign in with Google', () => authFns.signInWithPopup(auth, new authFns.GoogleAuthProvider())
      .catch(error => { problem.textContent = `Could not sign in (${error.code ?? error.message}).`; }), true),
    problem,
  );
}

async function enter(user) {
  notice(h('p', {}, 'Loading…'));
  if (!(await store.isManager())) {
    return notice(
      h('h2', {}, 'Not allowed'),
      h('p', {}, 'This account is not a manager. To be added, send this user ID to the person who runs the desk:'),
      h('input', { readOnly: true, value: user.uid, onfocus: event => event.target.select() }),
    );
  }
  await route();
}

function go(search) {
  if (!mayLeave()) return;
  history.pushState(null, '', `${location.pathname}${search}`);
  scrollTo(0, 0);
  route().catch(fail);
}

async function route() {
  unsaved = () => false;
  shownSearch = location.search;
  const params = new URLSearchParams(location.search);
  const [bookId, chId] = [params.get('book'), params.get('chapter')];
  const mine = ++turn;
  notice(h('p', {}, 'Loading…'));
  if (bookId && chId) return showChapter(mine, { bookId, chId }, params.get('view') === 'changes');
  return showList(mine);
}

const chapterSearch = ({ bookId, chId }) => `?book=${encodeURIComponent(bookId)}&chapter=${chId}`;

async function showList(mine) {
  const [books, series] = await Promise.all([store.listBooks(), store.listSeries()]);
  const sections = new Map();
  await Promise.all(books.map(async book => {
    const chapters = await store.listChapters(book.id);
    const rows = await Promise.all(chapters.map(async chapter => {
      const where = { bookId: book.id, chId: chapter.id };
      const [count, draft] = await Promise.all([
        store.countShown(book.id, chapter.id, chapter.round), store.getDraft(book.id, chapter.id, chapter.round),
      ]);
      const open = isOpen(chapter.closesAt, new Date());
      const pending = Object.keys(draft.edits).length;
      return h('li', {},
        h('span', { class: 'name' }, chapter.title),
        h('span', { class: open ? 'open' : 'quiet' }, [
          `${open ? 'Open until' : 'Closed'} ${formatClosing(chapter.closesAt)}`,
          counted(count, 'comment', 'comments'),
          pending ? `${pending} not put out` : null,
        ].filter(Boolean).join(' · ')),
        open
          ? button('Close now', async event => {
            const pressed = event.currentTarget;
            pressed.disabled = true;
            try {
              await changeDate(deps(), { ...where, closesAt: new Date() });
              // Not if another page has been opened meanwhile.
              if (mine === turn) await route();
            } catch (error) {
              console.error(error);
              popup(error.message, { bad: true });
              pressed.disabled = false;
            }
          })
          : button('Correct', () => go(chapterSearch(where)), true),
      );
    }));
    if (rows.length) {
      sections.set(book.id, folding(h('ul', { class: 'rows' }, rows), {
        level: 'h3', name: [book.title], count: ` · ${counted(rows.length, 'chapter', 'chapters')}`,
        closed: closedBooks.load().has(book.id), remember: closed => closedBooks.set(book.id, closed),
      }));
    }
  }));
  const groups = groupBooks(series, books.filter(b => sections.has(b.id))).filter(g => g.books.length);
  const shown = groups.map(g => {
    const list = h('div', { class: 'series-books' }, g.books.map(b => sections.get(b.id)));
    if (!g.series) return h('section', {}, series.length ? h('h2', { class: 'series-title' }, 'Other books') : '', list);
    const { id, title, author } = g.series;
    return folding(list, {
      level: 'h2', className: 'series-title', name: [title, author ? h('span', { class: 'quiet' }, ` · ${author}`) : null],
      count: ` · ${counted(g.books.length, 'book', 'books')}`,
      closed: closedSeries.load().has(id), remember: closed => closedSeries.set(id, closed),
    });
  });
  if (mine !== turn) return;
  main.replaceChildren(
    h('p', {}, h('a', { href: isLocal() ? 'manager.html' : '/editor/manager.html' }, 'Manager page')),
    ...(shown.length ? shown : [h('p', { class: 'quiet' }, 'Nothing has been put out yet.')]),
  );
}

async function showChapter(mine, where, changes) {
  const data = await loadCorrections(deps(), where);
  if (mine !== turn) return;
  const { chapter } = data;
  const back = button('‹ Chapters', () => go(''));
  if (isOpen(chapter.closesAt, new Date())) {
    return main.replaceChildren(h('div', { class: 'notice' }, h('p', {}, `${chapter.title} is open. Close it first.`), back));
  }
  const at = { ...where, round: chapter.round };
  if (changes) return showChanges(data, at);
  const list = h('div', { class: 'correcting' });
  const look = [0, 1].map(() => button('', () => go(`${chapterSearch(where)}&view=changes`), true));
  const count = edits => look.forEach(b => { b.textContent = `What changed (${Object.keys(edits).length})`; });
  count(data.draft.edits);
  const view = renderCorrections(list, data, {
    onSave: async (index, typed) => {
      const draft = await saveParagraph(deps(), { ...at, index, typed });
      count(draft.edits);
      return draft;
    },
    onDone: (commentId, done) => setDone(deps(), { ...at, commentId, done }),
  });
  unsaved = view.unsaved;
  main.replaceChildren(h('div', { class: 'chapter-head correcting' }, back, look[0]), h('h2', {}, chapter.title), list,
    h('div', { class: 'chapter-foot correcting' }, look[1]));
}

/** What changed, and below it the means to put the chapter out again. */
function showChanges({ chapter, source, draft }, at) {
  const list = h('div', { class: 'correcting' });
  renderChanges(list, listChanges(source, draft.edits));
  const inAWeek = formatStamp(new Date(Date.now() + 7 * 86400000)).slice(0, 10);
  const closes = h('input', { type: 'date', class: 'date', value: inAWeek, 'aria-label': 'Close on' });
  const problem = h('p', { class: 'warning', role: 'status' });
  const put = button('Put out again', async () => {
    problem.textContent = '';
    try {
      const closesAt = closingInstant(closes.value);
      if (!confirm('Put this chapter out again? Reviewers will see the new text without the old comments.')) return;
      put.disabled = true;
      const { round } = await putOutCorrections(deps(), { ...at, version: draft.version, closesAt });
      popup(`${chapter.title} is out again (round ${round}).`);
    } catch (error) {
      console.error(error);
      problem.textContent = failure(error);
      put.disabled = false;
      return;
    }
    // The chapter is out whatever happens next, so a list that will not load is its own failure.
    history.pushState(null, '', location.pathname);
    scrollTo(0, 0);
    route().catch(fail);
  }, true);
  main.replaceChildren(
    h('div', { class: 'chapter-head correcting' }, button('‹ Back to correcting', () => go(chapterSearch(at)))),
    h('h2', {}, `What changed in ${chapter.title}`), list,
    h('div', { class: 'panel stack correcting' }, h('label', {}, 'Close on', closes), h('div', {}, put), problem),
  );
}
