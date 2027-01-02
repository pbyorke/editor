// The editors' page: a list of chapters, and one chapter with its comments.
import { startFirebase } from './firebase.js';
import { createStore } from './store.js';
import { codeFromHash } from './lib/links.js';
import { safeStorage } from './lib/safe-storage.js';
import { joinAsEditor } from './lib/session.js';
import { formatClosing, isOpen } from './lib/dates.js';
import { buildThreads, threadsBy, threadWith } from './lib/threads.js';
import { draftKey, saveDraft, loadDraft, clearDraft } from './lib/drafts.js';
import { insertMark } from './lib/insert.js';
import { hasSelectionIn, textKey } from './lib/reading.js';
import { loadClosedBooks, setBookClosed, loadClosedSeries, setSeriesClosed } from './lib/closed.js';
import { groupBooks, booksToSearch, seriesOrNone } from './lib/series.js';
import { neighbors, arrowStep, chapterLabel, splitLabel } from './lib/navigation.js';
import { h } from './ui/dom.js';
import { pageBusy } from './ui/busy-view.js';
import { renderChapter, positionFromPoint } from './ui/chapter-view.js';
import { renderComments } from './ui/comments-view.js';
import { createScrollBar } from './ui/scroll-bar.js';
import { createFinder } from './ui/find-view.js';
import { drawingImage } from './ui/drawing-view.js';
import { folding } from './ui/folding.js';
import { drawingAlt } from './lib/drawing.js';

const NO_LINK = 'Please open the link you were sent.';
const DEAD_LINK = 'This link no longer works.';
const CLOSED = 'This chapter has closed. Your text is still here to copy.';

const main = document.getElementById('main');
const who = document.getElementById('who');
const storage = safeStorage();
const busy = pageBusy();
let store, me, leave = () => {};
let mineOnly = false; // which comments are listed; kept from chapter to chapter
const chapterLists = new Map(); // each book's chapters, as last fetched, for previous and next
const bookTitles = new Map(); // each book's title, as last fetched, for the bar on a chapter

const gear = document.getElementById('gear');
let findHere = null; // where Find looks on the page now shown
let openChapter = null; // the chapter now shown, so Find can move about in it
let target = null; // a match to go to once its chapter is up
const finder = createFinder({
  scope: () => findHere,
  onSearch: () => openChapter?.clearFound(),
  onPick: hit => {
    if (openChapter?.bookId === hit.bookId && openChapter.chId === hit.chId) return openChapter.goTo(hit);
    target = hit;
    toChapter(hit.bookId, hit.chId);
  },
});
document.body.append(finder.el);
gear.addEventListener('click', () => finder.open());

function setFind(scope) {
  findHere = scope;
  gear.hidden = false;
  gear.disabled = !scope;
}

const message = (text, ...extra) => main.replaceChildren(h('div', { class: 'notice' }, h('p', {}, text), ...extra));
const retry = () => h('button', { type: 'button', class: 'button', onclick: () => location.reload() }, 'Try again');

// A link pasted into a tab that is already open changes only the part after #.
addEventListener('hashchange', () => location.reload());
start().catch(fail);

function fail(error) {
  if (error?.code === 'bad-link') {
    storage.remove('editor.code');
    leave();
    message(DEAD_LINK);
  } else {
    console.error(error);
    message(error?.message === 'The app is not set up yet.' ? error.message : 'Could not load. Check your connection.', retry());
  }
}

async function start() {
  const fromLink = codeFromHash(location.hash);
  if (!fromLink && location.hash.startsWith('#k=')) return message(DEAD_LINK);
  const code = fromLink ?? storage.get('editor.code');
  if (!code) return message(NO_LINK);
  message('Loading…');
  const { auth, db, fs, authFns } = await busy.track(startFirebase('editor'));
  store = busy.wrap(createStore(db, fs), ['watchChapter', 'watchComments']);
  await busy.track(auth.authStateReady());
  const joined = await busy.track(joinAsEditor({
    auth,
    signInAnonymously: () => authFns.signInAnonymously(auth),
    signOut: () => authFns.signOut(auth),
    join: uid => store.join(uid, code),
  }));
  me = { ...joined, uid: auth.currentUser.uid, code };
  storage.set('editor.code', code);
  who.textContent = me.displayName;
  addEventListener('popstate', route);
  await route();
}

function go(search) {
  history.pushState(null, '', `${location.pathname}${search}${location.hash}`);
  scrollTo(0, 0);
  route().catch(fail);
}

const chapterSearch = (bookId, chId) => `?book=${encodeURIComponent(bookId)}&chapter=${chId}`;
const toChapter = (bookId, chId) => go(chapterSearch(bookId, chId));

/** A chapter's name in the list, its "Chapter x:" a link to the same place as Read. */
function chapterLink(bookId, chapter) {
  const { lead, rest } = splitLabel(chapterLabel(chapter));
  const link = h('a', {
    href: `${location.pathname}${chapterSearch(bookId, chapter.id)}${location.hash}`,
    onclick: event => {
      // Held keys keep their usual meaning, such as opening a new tab.
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      toChapter(bookId, chapter.id);
    },
  }, lead);
  return [link, rest];
}

async function route() {
  leave();
  leave = () => {};
  finder.close();
  openChapter = null;
  setFind(null);
  const params = new URLSearchParams(location.search);
  const [bookId, chId] = [params.get('book'), params.get('chapter')];
  if (bookId && chId) return showChapter(bookId, chId);
  return showList();
}

async function showList() {
  message('Loading…');
  const [books, series] = await Promise.all([store.listBooks(), seriesOrNone(store)]);
  for (const book of books) bookTitles.set(book.id, book.title);
  const bookRows = new Map(); // only the books with chapters to show
  await Promise.all(books.map(async book => {
    const chapters = await store.listChapters(book.id);
    chapterLists.set(book.id, chapters);
    const rows = await Promise.all(chapters.map(async chapter => {
      const count = await store.countShown(book.id, chapter.id, chapter.round);
      const open = isOpen(chapter.closesAt, new Date());
      return h('li', {},
        h('span', { class: 'name' }, chapterLink(book.id, chapter)),
        h('span', { class: open ? 'open' : 'quiet' },
          `${open ? `Open until ${formatClosing(chapter.closesAt)}` : 'Closed, reading only'} · ${count === 0 ? 'no comments yet' : `${count} comment${count === 1 ? '' : 's'}`}`),
        h('button', { type: 'button', class: open ? 'button fill' : 'button', onclick: () => toChapter(book.id, chapter.id) }, 'Read'),
      );
    }));
    if (rows.length) bookRows.set(book.id, rows);
  }));
  const groups = groupBooks(series, books.filter(book => bookRows.has(book.id))).filter(g => g.books.length);
  if (!groups.length) return main.replaceChildren(h('div', { class: 'notice' }, h('p', {}, 'Nothing is out for comment just now.')));
  const inSeries = groups.some(g => g.series);
  setFind({
    heading: 'Find in your open books', from: 'your open books', named: true,
    nothing: inSeries ? 'Open a series and a book to search it.' : 'Open a book to search it.',
    chapters: () => booksToSearch(groups, loadClosedSeries(storage), loadClosedBooks(storage))
      .flatMap(book => chapterLists.get(book.id).map(c => (
        { bookId: book.id, bookTitle: book.title, chId: c.id, label: chapterLabel(c), text: c.text }))),
  });
  main.replaceChildren(...groups.flatMap(group => {
    const sections = group.books.map(book => bookSection(book, bookRows.get(book.id), inSeries ? 'h3' : 'h2'));
    if (group.series) return [seriesSection(group.series, sections)];
    return inSeries ? [h('section', {}, h('h2', { class: 'series-title' }, 'Other books'), h('div', { class: 'series-books' }, sections))] : sections;
  }));
}

const counted = (n, one, many) => ` · ${n} ${n === 1 ? one : many}`;

/** One book on the list; its title opens and closes it. */
function bookSection(book, rows, level) {
  return folding(h('ul', { class: 'chapters' }, rows), {
    level, name: [book.title], count: counted(rows.length, 'chapter', 'chapters'),
    closed: loadClosedBooks(storage).has(book.id), remember: closed => setBookClosed(storage, book.id, closed),
  });
}

/** One series on the list, with its books inside it. */
function seriesSection({ id, title, author }, sections) {
  return folding(h('div', { class: 'series-books' }, sections), {
    level: 'h2', className: 'series-title', name: [title, author ? h('span', { class: 'quiet' }, ` · ${author}`) : null], count: counted(sections.length, 'book', 'books'),
    closed: loadClosedSeries(storage).has(id), remember: closed => setSeriesClosed(storage, id, closed),
  });
}

function showChapter(bookId, chId) {
  const key = draftKey(bookId, chId);
  let chapter = null, comments = [], loaded = false;
  let pending = null, active = null, draft = null, saving = false, restored = false;
  let stopComments = () => {}, watchedRound = null;
  let reveal = null; // a comment just saved, still to be brought into view
  let art = null, figure = null; // the chapter's drawing, and its place in the page
  let drawnText = null; // what the text showed when it was last drawn

  const status = h('span', { class: 'quiet' });
  // A match from Find: marked in the text until the next tap there or the next search.
  let found = target?.bookId === bookId && target.chId === chId ? target : null;
  let seek = found !== null; // still to be brought into view
  target = null;
  const text = h('article', { class: 'text' });
  const hint = h('span', { class: 'hint', hidden: true }, 'To comment, click or tap a spot in the text, then choose “+ Comment”.');
  const label = h('strong');
  // The bar that stays at the top while the text scrolls.
  const bookName = h('span', { class: 'book' }, bookTitles.get(bookId) ?? '');
  const banner = h('div', { class: 'banner', hidden: true }, bookName, label, hint,
    h('button', { type: 'button', class: 'gear', title: 'Find', 'aria-label': 'Find', onclick: () => finder.open() }, '⚙\uFE0E'));
  // Opened straight from an address, the list of books has not been fetched yet.
  if (!bookTitles.has(bookId)) {
    store.listBooks().then(books => {
      for (const book of books) bookTitles.set(book.id, book.title);
      bookName.textContent = bookTitles.get(bookId) ?? '';
    }).catch(error => console.error(error));
  }
  const list = h('div', { id: 'comments' });
  const field = h('textarea', { maxLength: 2000, rows: 4, 'aria-label': 'Your comment', autocapitalize: 'none', oninput: () => { draft.body = field.value; saveDraft(storage, key, draft); } });
  const fieldTitle = h('strong');
  const note = h('p', { class: 'warning', role: 'status' });
  const saveButton = h('button', { type: 'button', class: 'button fill', onclick: () => save() }, 'Save');
  const cancelButton = h('button', { type: 'button', class: 'button', onclick: () => cancel() }, 'Cancel');
  // Puts a ¶ into the comment at the cursor. It does not save, so it can be used as often as needed.
  const markButton = h('button', {
    type: 'button', class: 'button pilcrow', title: 'Put a ¶ in the comment', 'aria-label': 'Put a ¶ in the comment',
    // Pressing must not take the cursor out of the box, or a phone's keyboard would drop away.
    onmousedown: event => event.preventDefault(), onclick: () => markParagraph(),
  }, '¶');
  const composer = h('div', { class: 'composer', hidden: true }, fieldTitle, field, note, h('div', { class: 'actions' }, saveButton, markButton, cancelButton));
  const old = h('div', { class: 'composer', hidden: true });
  const spotButton = h('button', { type: 'button', class: 'button fill', onclick: () => compose({ parent: null, position: pending }) }, '+ Comment');
  const spotParagraph = h('button', { type: 'button', class: 'button pilcrow', title: 'Add a ¶ comment here', 'aria-label': 'Add a ¶ comment here', onclick: () => paragraph() }, '¶');
  const spotCancel = h('button', { type: 'button', class: 'button', onclick: () => { pending = null; draw(); } }, 'Cancel');
  const spotBar = h('div', { class: 'spotbar', hidden: true }, h('span', {}, 'Spot chosen'), spotButton, spotParagraph, spotCancel);
  const showAll = h('button', { type: 'button', class: 'button show-comments', onclick: () => side.classList.toggle('shown') }, 'Comments');
  const choice = (label, value) => h('button', { type: 'button', onclick: () => { mineOnly = value; draw(); } }, label);
  const allChoice = choice('All comments', false), mineChoice = choice('My comments', true);
  const filter = h('div', { class: 'choice', role: 'group', 'aria-label': 'Which comments to list' }, allChoice, mineChoice);
  const side = h('aside', {}, h('button', { type: 'button', class: 'link close-side', onclick: () => side.classList.remove('shown') }, 'Close'), old, composer, filter, list);

  // Previous and next, shown above the text and again below it.
  let around = neighbors([], chId);
  const pagers = [0, 1].map(() => {
    const arrow = (label, way) => h('button', { type: 'button', class: 'button', disabled: true, onclick: () => step(way) }, label);
    const previous = arrow('← Previous', 'previous'), next = arrow('Next →', 'next');
    const place = h('span', { class: 'quiet' });
    return { previous, next, place, el: h('nav', { class: 'pager', 'aria-label': 'Chapters' }, previous, place, next) };
  });
  const step = way => around[way] && toChapter(bookId, around[way].id);
  const showNeighbors = chapters => {
    around = neighbors(chapters, chId);
    for (const pager of pagers) {
      pager.place.textContent = around.place;
      for (const way of ['previous', 'next']) {
        pager[way].disabled = !around[way];
        pager[way].title = around[way]?.title ?? '';
      }
    }
  };
  const toList = () => h('button', { type: 'button', class: 'link', onclick: () => go('') }, '‹ Chapters');
  const toTop = h('button', { type: 'button', class: 'link', onclick: () => scrollTo({ top: 0, behavior: 'smooth' }) }, '↑ Top');

  const scrollBar = createScrollBar(text, banner);

  main.replaceChildren(
    h('div', { class: 'chapter-head' }, toList(), pagers[0].el, status, showAll),
    banner,
    h('div', { class: 'split' }, text, side),
    h('div', { class: 'chapter-foot' }, toList(), pagers[1].el, toTop),
    spotBar,
    scrollBar.el,
  );

  // The comments column stays below the bar, however tall the bar is.
  const sizing = new ResizeObserver(() => main.style.setProperty('--banner', `${banner.offsetHeight}px`));
  sizing.observe(banner);

  // The arrow keys do the same, unless a comment is being written.
  const onKey = event => {
    const way = composer.hidden && !finder.el.open ? arrowStep(event) : 0;
    if (way) step(way < 0 ? 'previous' : 'next');
  };
  addEventListener('keydown', onKey);
  let left = false;
  const known = chapterLists.get(bookId);
  if (known?.some(c => c.id === chId)) showNeighbors(known);
  else {
    // Without the list the chapter can still be read; the arrows just stay off.
    store.listChapters(bookId).then(chapters => {
      chapterLists.set(bookId, chapters);
      if (!left) showNeighbors(chapters);
    }).catch(error => console.error(error));
  }

  // Without its drawing the chapter can still be read.
  store.getDrawing(bookId, chId).then(found => {
    art = found;
    if (!left && art) {
      draw();
      if (found) showFound();
    }
  }).catch(error => console.error(error));

  text.addEventListener('click', event => {
    if (event.target.closest('figure')) return;
    // Letting go after dragging across words also clicks. It must not redraw the text.
    if (hasSelectionIn(getSelection(), text)) return;
    if (found) {
      found = null;
      draw();
    }
    if (!chapter || !isOpen(chapter.closesAt, new Date()) || !composer.hidden) return;
    const position = positionFromPoint(text, event.clientX, event.clientY, chapter.text);
    if (position === null) return;
    pending = position;
    draw();
  });

  const lost = error => {
    // Either the link was cancelled or the chapter was withdrawn.
    store.join(me.uid, me.code).then(
      () => { leave(); message('This chapter is no longer available.', h('button', { type: 'button', class: 'button', onclick: () => go('') }, 'Back to chapters')); },
      joinError => fail(joinError.code === 'bad-link' ? joinError : error),
    );
  };

  const stopChapter = store.watchChapter(bookId, chId, next => {
    if (!next || next.withdrawn) return lost(new Error('gone'));
    chapter = next;
    if (watchedRound !== next.round) {
      watchedRound = next.round;
      stopComments();
      comments = [];
      loaded = false;
      stopComments = store.watchComments(bookId, chId, next.round, all => {
        comments = all;
        loaded = true;
        restore();
        draw();
      }, lost);
    }
    draw();
  }, lost);

  const timer = setInterval(() => chapter && draw(), 15000);
  leave = () => { left = true; scrollBar.remove(); sizing.disconnect(); removeEventListener('keydown', onKey); stopChapter(); stopComments(); clearInterval(timer); };

  const showFound = () => text.querySelector('.found')?.scrollIntoView({ block: 'center' });
  openChapter = {
    bookId, chId,
    goTo(hit) {
      found = hit;
      side.classList.remove('shown'); // on a phone the list covers the text
      draw();
      showFound();
    },
    clearFound() {
      found = null;
      draw();
    },
  };

  function draw() {
    if (!chapter) return;
    const open = isOpen(chapter.closesAt, new Date());
    const threads = buildThreads(comments);
    status.textContent = open ? `Open until ${formatClosing(chapter.closesAt)}` : 'Closed, reading only';
    if (!open) pending = null;
    const saved = threadWith(threads, reveal);
    if (saved) active = saved.number;
    if (art && !figure) {
      const image = drawingImage(art, drawingAlt(chapter.number));
      if (image) figure = h('figure', { class: 'drawing' }, image);
    }
    const view = {
      found,
      pending: composer.hidden ? pending : draft?.parent === null ? draft.position : null,
      active,
    };
    // Drawing the text again drops any highlight in it, so it is left alone while nothing in it has changed.
    const key = textKey({ text: chapter.text, threads, drawing: figure !== null, ...view });
    if (key !== drawnText) {
      drawnText = key;
      renderChapter(text, chapter.text, threads, {
        ...view,
        drawing: figure,
        onMark: number => {
          active = number;
          // A mark whose comment is filtered out brings the whole list back.
          if (mineOnly && !threadsBy(buildThreads(comments), me.editorId).some(t => t.number === number)) mineOnly = false;
          side.classList.add('shown');
          draw();
          document.getElementById(`thread-${number}`)?.scrollIntoView({ block: 'nearest' });
        },
      });
    }
    text.classList.toggle('commentable', open);
    hint.hidden = !open;
    label.textContent = chapterLabel(chapter);
    banner.hidden = false;
    const name = chapterLabel(chapter);
    setFind({ heading: 'Find in this chapter', from: name, named: false, chapters: () => [{ bookId, chId, label: name, text: chapter.text }] });
    if (seek) {
      seek = false;
      showFound();
    }
    renderComments(list, {
      threads: mineOnly ? threadsBy(threads, me.editorId) : threads, editorId: me.editorId, open, active,
      empty: !loaded ? 'Loading comments…' : mineOnly ? 'You have no comments in this chapter yet.' : undefined,
      // On a phone the list covers the text, so it is put away first.
      onShow: number => { active = number; side.classList.remove('shown'); draw(); text.querySelector('.mark.active')?.scrollIntoView({ block: 'center' }); },
      onReply: thread => compose({ parent: thread.root.id, position: thread.position }),
      onEdit: c => compose({ parent: c.parent, position: c.position, id: c.id, body: c.body, edit: true }),
      onDelete: c => {
        if (confirm('Delete this comment?')) store.deleteComment(bookId, chId, c.id).catch(() => alert('Could not delete it.'));
      },
    });
    allChoice.setAttribute('aria-pressed', String(!mineOnly));
    mineChoice.setAttribute('aria-pressed', String(mineOnly));
    showAll.textContent = `Comments (${comments.filter(c => !c.deleted).length})`;
    spotBar.hidden = pending === null || !composer.hidden;
    // Nothing may be typed over, or replaced, while a comment is on its way.
    field.readOnly = saving;
    cancelButton.disabled = saving;
    if (!composer.hidden) {
      saveButton.disabled = saving || !open;
      markButton.disabled = saving || !open;
      saveButton.textContent = saving ? 'Saving…' : 'Save';
      if (!open) note.textContent = CLOSED;
    }
    if (saved) showSaved();
  }

  /** Scrolls the list to the comment just saved, once it is there. */
  function showSaved() {
    const entry = [...list.querySelectorAll('[data-id]')].find(el => el.dataset.id === reveal);
    if (!entry) return;
    reveal = null;
    // A comment is shown with its whole box, if that fits; a reply by itself.
    const card = entry.closest('.card');
    const whole = !entry.classList.contains('reply') && card.offsetHeight <= side.clientHeight;
    (whole ? card : entry).scrollIntoView({ block: 'nearest' });
  }

  // show: whether a phone brings up the comments list (a computer always shows it).
  function openComposer({ show = true } = {}) {
    fieldTitle.textContent = draft.edit ? 'Change your comment' : draft.parent ? 'Reply' : 'New comment';
    field.value = draft.body;
    note.textContent = '';
    composer.hidden = false;
    if (show) side.classList.add('shown');
    draw();
  }

  function compose({ parent, position, id, body = '', edit = false }) {
    if (saving) return;
    if (!composer.hidden && field.value.trim() && !confirm('Discard the comment you are writing?')) return;
    draft = { round: chapter.round, id: id ?? store.newCommentId(bookId, chId), parent, position, body, edit };
    openComposer();
    field.focus();
  }

  /** Puts a paragraph mark into the comment being typed, where the cursor is. */
  function markParagraph() {
    if (saving || field.readOnly) return;
    const put = insertMark(field.value, field.selectionStart, field.selectionEnd, '¶', field.maxLength);
    if (!put) return;
    field.value = put.value;
    field.setSelectionRange(put.cursor, put.cursor);
    field.dispatchEvent(new Event('input')); // keeps the saved draft up to date
    field.focus();
  }

  /** One tap: a comment that is only a paragraph mark, saved as a typed one is. */
  function paragraph() {
    if (saving) return;
    draft = { round: chapter.round, id: store.newCommentId(bookId, chId), parent: null, position: pending, body: '¶', edit: false };
    // Filled in but not focused or brought up, so a phone stays on the text.
    openComposer({ show: false });
    save();
  }

  /** Closes the comment box. After a save the list stays open, showing what was saved. */
  function finish(savedId = null) {
    clearDraft(storage, key);
    draft = null;
    pending = null;
    composer.hidden = true;
    reveal = savedId;
    if (savedId === null) side.classList.remove('shown');
    draw();
  }

  function cancel() {
    if (field.value.trim() && !confirm('Discard what you wrote?')) return;
    finish();
  }

  /** After a reload: bring back an unsaved comment, once the comments are known. */
  function restore() {
    if (restored || !loaded) return;
    restored = true;
    const kept = loadDraft(storage, key);
    if (!kept) return;
    if (comments.some(c => c.id === kept.id && c.body === kept.body)) return clearDraft(storage, key);
    if (kept.round === chapter.round && isOpen(chapter.closesAt, new Date())) {
      draft = kept;
      return openComposer();
    }
    old.replaceChildren(
      h('strong', {}, 'A comment you did not save'),
      h('textarea', { readOnly: true, rows: 4, value: kept.body }),
      h('button', { type: 'button', class: 'button', onclick: () => { clearDraft(storage, key); old.hidden = true; } }, 'Discard'),
    );
    old.hidden = false;
    side.classList.add('shown');
  }

  async function save() {
    const body = field.value.trim();
    if (!body || saving) return;
    const sending = { ...draft, body: field.value };
    saveDraft(storage, key, sending);
    saving = true;
    note.textContent = '';
    // A save that is slow or fails brings the list up, so that it is not missed on a phone.
    const slow = setTimeout(() => { note.textContent = 'Still trying. Your text is kept.'; side.classList.add('shown'); }, 8000);
    draw();
    try {
      // An id already in the list means an earlier save arrived: change that comment.
      const arrived = comments.some(c => c.id === sending.id);
      if (sending.edit || arrived) await store.editComment(bookId, chId, sending.id, body);
      else {
        await store.addComment(bookId, chId, sending.id, {
          round: sending.round, editorId: me.editorId, name: me.displayName, parent: sending.parent, position: sending.position, body,
        });
      }
      saving = false;
      finish(sending.id);
    } catch (error) {
      console.error(error);
      saving = false;
      note.textContent = isOpen(chapter.closesAt, new Date()) && error.code !== 'permission-denied'
        ? 'Could not save. Check your connection and try again.'
        : isOpen(chapter.closesAt, new Date()) ? 'Could not save. Reload the page and try again.' : CLOSED;
      side.classList.add('shown');
      draw();
    } finally {
      clearTimeout(slow);
    }
  }
}
