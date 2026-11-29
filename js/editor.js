// The editors' page: a list of chapters, and one chapter with its comments.
import { startFirebase } from './firebase.js';
import { createStore } from './store.js';
import { codeFromHash } from './lib/links.js';
import { safeStorage } from './lib/safe-storage.js';
import { joinAsEditor } from './lib/session.js';
import { formatClosing, isOpen } from './lib/dates.js';
import { buildThreads, threadsBy } from './lib/threads.js';
import { draftKey, saveDraft, loadDraft, clearDraft } from './lib/drafts.js';
import { h } from './ui/dom.js';
import { renderChapter, positionFromPoint } from './ui/chapter-view.js';
import { renderComments } from './ui/comments-view.js';

const NO_LINK = 'Please open the link you were sent.';
const DEAD_LINK = 'This link no longer works.';
const CLOSED = 'This chapter has closed. Your text is still here to copy.';

const main = document.getElementById('main');
const who = document.getElementById('who');
const storage = safeStorage();
let store, me, leave = () => {};
let mineOnly = false; // which comments are listed; kept from chapter to chapter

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
  const { auth, db, fs, authFns } = await startFirebase('editor');
  store = createStore(db, fs);
  await auth.authStateReady();
  const joined = await joinAsEditor({
    auth,
    signInAnonymously: () => authFns.signInAnonymously(auth),
    signOut: () => authFns.signOut(auth),
    join: uid => store.join(uid, code),
  });
  me = { ...joined, uid: auth.currentUser.uid, code };
  storage.set('editor.code', code);
  who.textContent = me.displayName;
  addEventListener('popstate', route);
  await route();
}

function go(search) {
  history.pushState(null, '', `${location.pathname}${search}${location.hash}`);
  route().catch(fail);
}

async function route() {
  leave();
  leave = () => {};
  const params = new URLSearchParams(location.search);
  const [bookId, chId] = [params.get('book'), params.get('chapter')];
  if (bookId && chId) return showChapter(bookId, chId);
  return showList();
}

async function showList() {
  message('Loading…');
  const books = await store.listBooks();
  const sections = await Promise.all(books.map(async book => {
    const chapters = await store.listChapters(book.id);
    const rows = await Promise.all(chapters.map(async chapter => {
      const count = await store.countShown(book.id, chapter.id, chapter.round);
      const open = isOpen(chapter.closesAt, new Date());
      return h('li', {},
        h('span', { class: 'name' }, chapter.title),
        h('span', { class: open ? 'open' : 'quiet' },
          `${open ? `Open until ${formatClosing(chapter.closesAt)}` : 'Closed, reading only'} · ${count === 0 ? 'no comments yet' : `${count} comment${count === 1 ? '' : 's'}`}`),
        h('button', { type: 'button', class: open ? 'button fill' : 'button', onclick: () => go(`?book=${encodeURIComponent(book.id)}&chapter=${chapter.id}`) }, 'Read'),
      );
    }));
    return rows.length ? h('section', {}, h('h2', {}, book.title), h('ul', { class: 'chapters' }, rows)) : null;
  }));
  const found = sections.filter(Boolean);
  main.replaceChildren(...(found.length ? found : [h('div', { class: 'notice' }, h('p', {}, 'Nothing is out for comment just now.'))]));
}

function showChapter(bookId, chId) {
  const key = draftKey(bookId, chId);
  let chapter = null, comments = [], loaded = false;
  let pending = null, active = null, draft = null, saving = false, restored = false;
  let stopComments = () => {}, watchedRound = null;

  const status = h('span', { class: 'quiet' });
  const text = h('article', { class: 'text' });
  const hint = h('p', { class: 'hint', hidden: true }, 'To comment, click or tap a spot in the text, then choose “+ Comment”.');
  const list = h('div', { id: 'comments' });
  const field = h('textarea', { maxLength: 2000, rows: 4, 'aria-label': 'Your comment', oninput: () => { draft.body = field.value; saveDraft(storage, key, draft); } });
  const fieldTitle = h('strong');
  const note = h('p', { class: 'warning', role: 'status' });
  const saveButton = h('button', { type: 'button', class: 'button fill', onclick: () => save() }, 'Save');
  const cancelButton = h('button', { type: 'button', class: 'button', onclick: () => cancel() }, 'Cancel');
  const composer = h('div', { class: 'composer', hidden: true }, fieldTitle, field, note, h('div', { class: 'actions' }, saveButton, cancelButton));
  const old = h('div', { class: 'composer', hidden: true });
  const spotButton = h('button', { type: 'button', class: 'button fill', onclick: () => compose({ parent: null, position: pending }) }, '+ Comment');
  const spotCancel = h('button', { type: 'button', class: 'button', onclick: () => { pending = null; draw(); } }, 'Cancel');
  const spotBar = h('div', { class: 'spotbar', hidden: true }, h('span', {}, 'Spot chosen'), spotButton, spotCancel);
  const showAll = h('button', { type: 'button', class: 'button show-comments', onclick: () => side.classList.toggle('shown') }, 'Comments');
  const choice = (label, value) => h('button', { type: 'button', onclick: () => { mineOnly = value; draw(); } }, label);
  const allChoice = choice('All comments', false), mineChoice = choice('My comments', true);
  const filter = h('div', { class: 'choice', role: 'group', 'aria-label': 'Which comments to list' }, allChoice, mineChoice);
  const side = h('aside', {}, h('button', { type: 'button', class: 'link close-side', onclick: () => side.classList.remove('shown') }, 'Close'), old, composer, filter, list);

  main.replaceChildren(
    h('div', { class: 'chapter-head' }, h('button', { type: 'button', class: 'link', onclick: () => go('') }, '‹ Chapters'), status, showAll),
    hint,
    h('div', { class: 'split' }, text, side),
    spotBar,
  );

  text.addEventListener('click', event => {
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
  leave = () => { stopChapter(); stopComments(); clearInterval(timer); };

  function draw() {
    if (!chapter) return;
    const open = isOpen(chapter.closesAt, new Date());
    const threads = buildThreads(comments);
    status.textContent = open ? `Open until ${formatClosing(chapter.closesAt)}` : 'Closed, reading only';
    if (!open) pending = null;
    renderChapter(text, chapter.text, threads, {
      pending: composer.hidden ? pending : draft?.parent === null ? draft.position : null,
      active,
      onMark: number => {
        active = number;
        // A mark whose comment is filtered out brings the whole list back.
        if (mineOnly && !threadsBy(threads, me.editorId).some(t => t.number === number)) mineOnly = false;
        side.classList.add('shown');
        draw();
        document.getElementById(`thread-${number}`)?.scrollIntoView({ block: 'nearest' });
      },
    });
    text.classList.toggle('commentable', open);
    hint.hidden = !open;
    renderComments(list, {
      threads: mineOnly ? threadsBy(threads, me.editorId) : threads, editorId: me.editorId, open, active,
      empty: mineOnly ? 'You have no comments in this chapter yet.' : undefined,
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
      saveButton.textContent = saving ? 'Saving…' : 'Save';
      if (!open) note.textContent = CLOSED;
    }
  }

  function openComposer() {
    fieldTitle.textContent = draft.edit ? 'Change your comment' : draft.parent ? 'Reply' : 'New comment';
    field.value = draft.body;
    note.textContent = '';
    composer.hidden = false;
    side.classList.add('shown');
    draw();
  }

  function compose({ parent, position, id, body = '', edit = false }) {
    if (saving) return;
    if (!composer.hidden && field.value.trim() && !confirm('Discard the comment you are writing?')) return;
    draft = { round: chapter.round, id: id ?? store.newCommentId(bookId, chId), parent, position, body, edit };
    openComposer();
    field.focus();
  }

  function finish() {
    clearDraft(storage, key);
    draft = null;
    pending = null;
    composer.hidden = true;
    side.classList.remove('shown');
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
    const slow = setTimeout(() => { note.textContent = 'Still trying. Your text is kept.'; }, 8000);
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
      finish();
    } catch (error) {
      console.error(error);
      saving = false;
      note.textContent = isOpen(chapter.closesAt, new Date()) && error.code !== 'permission-denied'
        ? 'Could not save. Check your connection and try again.'
        : isOpen(chapter.closesAt, new Date()) ? 'Could not save. Reload the page and try again.' : CLOSED;
      draw();
    } finally {
      clearTimeout(slow);
    }
  }
}
