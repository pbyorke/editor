// Pete's page: put chapters out, take them back, clean files, manage editors' links.
import { startFirebase } from './firebase.js';
import { createStore } from './store.js';
import { putOut, takeBack, changeDate, withdrawChapter, removeChapter, renameBook, addDrawing, removeDrawing, saveSeries, removeSeries, placeBook } from './lib/flows.js';
import { offerFiles, shownName, markdownFiles } from './lib/chapter-file.js';
import { stripComments } from './lib/comment-file.js';
import { listRounds, roundFiles, cleanBook, everything } from './lib/archive.js';
import { closingInstant, formatClosing, formatStamp, isOpen } from './lib/dates.js';
import { newCode, newEditorId, linkFor, cleanName } from './lib/links.js';
import { safeStorage } from './lib/safe-storage.js';
import { NEW_BOOK, nextChoice, chosenTitle } from './lib/book-choice.js';
import { groupBooks, nextPlace } from './lib/series.js';
import { foldMemory } from './lib/folds.js';
import { folding } from './ui/folding.js';
import { buildThreads } from './lib/threads.js';
import { excerpt } from './lib/excerpt.js';
import { h } from './ui/dom.js';
import { popup } from './ui/popup.js';
import { pageBusy } from './ui/busy-view.js';
import { renderComments } from './ui/comments-view.js';
import { download, readText } from './ui/download.js';
import { readDrawing, drawingImage } from './ui/drawing-view.js';
import { drawingAlt } from './lib/drawing.js';
import { epubPanel } from './ui/epub-panel.js';

const KEY = 'editor.githubKey';
const REASONS = {
  'open': 'This chapter is still open. Close it first.',
  'not-taken-back': 'Take back the last round’s comments first.',
  'no-number': 'It needs a chapter number.',
  'no-title': 'It needs a title.',
  'no-book': 'Type a book title.',
  'reserved-marks': 'The text itself contains ⟦ or ⟧.',
  'name-in-use': 'A book with a different title already uses that name inside the app (it may have been renamed). Choose it in the Book box.',
  'no-place': 'Type the book’s number in its series: a whole number, 1 or more.',
  'past-date': 'Choose a closing date that has not passed.',
};

const main = document.getElementById('main');
const who = document.getElementById('who');
const storage = safeStorage();
const busy = pageBusy();
// What is folded away here is remembered apart from the reviewers' page.
const closedBooks = foldMemory(storage, 'editor.manager.closedBooks');
const closedSeries = foldMemory(storage, 'editor.manager.closedSeries');
const counted = (n, one, many) => ` · ${n} ${n === 1 ? one : many}`;
let store, auth, authFns;

const button = (label, action, fill = false) => h('button', { type: 'button', class: fill ? 'button fill' : 'button', onclick: action }, label);
const notice = (...content) => main.replaceChildren(h('div', { class: 'notice' }, ...content));
const day = date => formatStamp(date).slice(0, 10);
const leftOut = names => (names.length ? ` Corrections not yet put out are not in it: ${names.join(', ')}.` : '');
const comments = n => (n === 0 ? 'no comments' : `${n} comment${n === 1 ? '' : 's'}`);

start().catch(error => {
  console.error(error);
  notice(h('p', {}, error.message === 'The app is not set up yet.' ? error.message : 'Could not load. Check your connection.'), button('Try again', () => location.reload()));
});

async function start() {
  notice(h('p', {}, 'Loading…'));
  const firebase = await busy.track(startFirebase('manager'));
  ({ auth, authFns } = firebase);
  store = busy.wrap(createStore(firebase.db, firebase.fs));
  busy.track(auth.authStateReady());
  authFns.onAuthStateChanged(auth, user => {
    who.replaceChildren(user ? button('Sign out', () => authFns.signOut(auth)) : '');
    (user ? showManager(user) : showSignIn()).catch(error => {
      console.error(error);
      notice(h('p', {}, 'Could not load. Check your connection.'), button('Try again', () => location.reload()));
    });
  });
}

async function showSignIn() {
  const problem = h('p', { class: 'warning' });
  notice(
    h('p', {}, 'Sign in to manage your books.'),
    button('Sign in with Google', () => authFns.signInWithPopup(auth, new authFns.GoogleAuthProvider())
      .catch(error => { problem.textContent = `Could not sign in (${error.code ?? error.message}).`; }), true),
    problem,
  );
}

async function showManager(user) {
  notice(h('p', {}, 'Loading…'));
  if (!(await store.isManager())) {
    return notice(
      h('h2', {}, 'Not allowed'),
      h('p', {}, 'This account is not a manager. To be added, send this user ID to the person who runs the desk:'),
      h('input', { readOnly: true, value: user.uid, onfocus: event => event.target.select() }),
    );
  }

  storage.remove(KEY); // left by versions that saved to GitHub
  const deps = () => ({ store, now: () => new Date() });
  const log = h('ul', { class: 'log', role: 'status' });
  /** Adds to the list at the top and shows a popup where Pete is looking. */
  const report = (text, bad = false, short = text) => {
    log.prepend(h('li', { class: bad ? 'warning' : '' }, text));
    popup(short, { bad });
  };
  /** Runs an action, shows any failure in plain words, then redraws the lists. */
  const act = action => async event => {
    const pressed = event?.currentTarget;
    if (pressed) pressed.disabled = true;
    try { await action(); } catch (error) { console.error(error); report(error.message, true); }
    if (pressed) pressed.disabled = false;
    await Promise.all([drawChapters(), drawEditors()]).catch(error => report(error.message, true));
  };

  const putBox = h('section');
  const seriesBox = h('section');
  const chapterBox = h('section');
  const backupBox = h('section');
  const cleanBox = h('section');
  const editorBox = h('section');
  main.replaceChildren(log, h('p', {}, h('a', { href: 'ideas.html' }, 'Idea box')), putBox, seriesBox, chapterBox, backupBox, cleanBox, editorBox);

  // As last fetched, for the choices of series.
  let series = [], books = [];
  const whole = field => (field.value === '' ? NaN : Number(field.value));
  const placeField = (value, label) => h('input', { type: 'number', min: 1, step: 1, class: 'short', value: String(value), 'aria-label': label });

  /** The choice of a series, and the book's number in it. now: where the book is already. */
  function shelfFields(now = {}) {
    const place = placeField('', 'Number in the series');
    const select = h('select', { 'aria-label': 'Series', onchange: () => fill() });
    const others = () => books.filter(b => b.id !== now.id);
    function fill() {
      place.hidden = !select.value;
      if (select.value) place.value = String(select.value === now.seriesId ? now.place : nextPlace(others(), select.value));
    }
    function draw(chosen = select.value) {
      select.replaceChildren(h('option', { value: '' }, 'No series'),
        ...groupBooks(series, []).map(g => h('option', { value: g.series.id }, g.series.title)));
      select.value = series.some(s => s.id === chosen) ? chosen : '';
      place.hidden = !select.value;
    }
    draw(now.seriesId ?? '');
    fill();
    return { select, place, draw, fill, value: () => ({ seriesId: select.value || null, place: whole(place) }) };
  }

  // Putting out.
  let chosen = [];
  const bookSelect = h('select', { 'aria-label': 'Book', onchange: () => { newShelf.fill(); showNewBook(); } });
  const newBook = h('input', { placeholder: 'New book title', 'aria-label': 'New book title', hidden: true });
  const newShelf = shelfFields();
  const newShelfLine = h('label', { hidden: true }, 'Series, and the book’s number in it', h('span', { class: 'actions shelf' }, newShelf.select, newShelf.place));
  const showNewBook = () => {
    newBook.hidden = bookSelect.value !== NEW_BOOK;
    newShelfLine.hidden = newBook.hidden || !series.length;
  };
  const closes = h('input', { type: 'date', value: day(new Date(Date.now() + 7 * 86400000)), 'aria-label': 'Close on' });
  const offered = h('ul', { class: 'rows', hidden: true });
  const choose = async event => {
    const files = await Promise.all([...event.target.files].map(async f => ({ name: f.name, path: f.webkitRelativePath, text: await readText(f) })));
    const found = offerFiles(files);
    chosen = found.map(file => ({
      file,
      tick: h('input', { type: 'checkbox', checked: file.ticked, 'aria-label': `Put out ${shownName(file)}` }),
      number: h('input', { type: 'number', min: 0, step: 1, value: String(file.number), class: 'short', 'aria-label': 'Chapter number' }),
      title: h('input', { value: file.title, 'aria-label': 'Chapter title' }),
    }));
    offered.hidden = !chosen.length;
    offered.replaceChildren(...chosen.map(c => h('li', {}, c.tick, h('span', { class: 'name' }, shownName(c.file)), c.number, c.title)));
    const left = files.length - found.length;
    if (left) report(`${left} file${left === 1 ? ' was' : 's were'} left out: only markdown files with a number in the name and a title are chapters.`);
  };
  putBox.replaceChildren(
    h('h2', {}, 'Put chapters out'),
    h('div', { class: 'panel stack' },
      h('label', {}, 'Choose files', h('input', { type: 'file', multiple: true, onchange: choose })),
      h('label', {}, 'or a folder', h('input', { type: 'file', webkitdirectory: true, onchange: choose })),
      offered,
      h('label', {}, 'Book', bookSelect), newBook, newShelfLine,
      h('label', {}, 'Close on', closes),
      h('div', {}, button('Put out', act(async () => {
        const picked = chosen.filter(c => c.tick.checked);
        if (!picked.length) throw new Error('Tick at least one file.');
        const numbers = picked.map(c => Number(c.number.value));
        if (new Set(numbers).size !== numbers.length) throw new Error('Two ticked files have the same chapter number.');
        const bookTitle = chosenTitle(bookSelect.value, newBook.value);
        const closesAt = closingInstant(closes.value);
        const { seriesId, place } = newShelf.value();
        const shelf = bookSelect.value === NEW_BOOK && seriesId ? { seriesId, place } : null;
        for (const c of picked) {
          const input = { bookTitle, closesAt, shelf, fileName: c.file.name, source: c.file.text, title: c.title.value, number: c.number.value === '' ? NaN : Number(c.number.value) };
          const named = shownName(c.file);
          try {
            let result = await putOut(deps(), input);
            const agreed = {};
            while (result.status.startsWith('confirm-')) {
              let question;
              if (result.status === 'confirm-strip') {
                const what = result.boxes ? `${result.boxes} comment box${result.boxes === 1 ? '' : 'es'}` : 'comment marks';
                question = `${named} still has ${what}. Remove and put it out?`;
                agreed.confirmStrip = true;
              } else {
                question = `${named} has ${result.count} correction${result.count === 1 ? '' : 's'} made in the app. Uploading replaces them. Continue?`;
                agreed.confirmCorrections = true;
              }
              if (!confirm(question)) break;
              result = await putOut(deps(), { ...input, ...agreed });
            }
            if (result.status.startsWith('confirm-')) report(`${named}: not put out.`);
            else if (result.status === 'done') {
              c.tick.checked = false;
              report(`${named}: put out (round ${result.round}).`);
            } else report(`${named}: ${REASONS[result.reason]}`, true);
          } catch (error) {
            console.error(error);
            report(`${named}: ${error.message}`, true);
          }
        }
      }), true)),
    ),
  );

  // Drawings are large, so each is fetched once and kept until it is changed here.
  const drawings = new Map();
  const drawingKey = where => `${where.bookId}/${where.chId}`;
  async function drawingLine(where, chapter) {
    const key = drawingKey(where);
    let failed = false;
    if (!drawings.has(key)) {
      try {
        drawings.set(key, await store.getDrawing(where.bookId, where.chId));
      } catch (error) {
        console.error(error);
        failed = true;
      }
    }
    const drawing = drawings.get(key);
    const picker = h('input', {
      type: 'file', hidden: true, 'aria-label': `Drawing for ${chapter.title}`, onchange: act(async () => {
        const file = picker.files[0];
        if (!file) return;
        await addDrawing(deps(), { ...where, drawing: await readDrawing(file) });
        drawings.delete(key);
        report(`Drawing saved for ${chapter.title}.`);
      }),
    });
    const image = drawingImage(drawing, drawingAlt(chapter.number));
    image?.classList.add('preview');
    return h('div', { class: 'actions art' },
      image,
      failed ? h('span', { class: 'quiet' }, 'Its drawing could not be loaded.') : null,
      button(drawing ? 'Replace drawing' : 'Add drawing', () => picker.click()),
      drawing ? button('Remove drawing', act(async () => {
        if (!confirm(`Remove the drawing from ${chapter.title}?`)) return;
        await removeDrawing(deps(), where);
        drawings.delete(key);
        report(`Drawing removed from ${chapter.title}.`);
      })) : null,
      picker,
    );
  }

  // What is typed for a new series stays while the lists are redrawn.
  const addTitle = h('input', { placeholder: 'New series title', maxLength: 120, 'aria-label': 'New series title' });
  const addAuthor = h('input', { placeholder: 'Author', maxLength: 60, 'aria-label': 'Author of the new series' });
  const addOrder = placeField(1, 'Order of the new series');
  const addSeries = h('div', { class: 'panel actions' }, addTitle, addAuthor, addOrder, button('Add series', act(async () => {
    await saveSeries(deps(), { title: addTitle.value, author: addAuthor.value, order: whole(addOrder) });
    report(`Added the series ${addTitle.value.trim()}.`);
    addTitle.value = addAuthor.value = '';
  }), true));

  const typed = new Map(); // changes to a series not saved yet, kept while the lists are redrawn
  function drawSeries() {
    if (!addTitle.value.trim()) addOrder.value = String(Math.max(0, ...series.map(s => s.order)) + 1);
    const rows = groupBooks(series, books).filter(g => g.series).map(({ series: one, books: inside }) => {
      const now = typed.get(one.id) ?? one;
      const keep = () => typed.set(one.id, { title: title.value, author: author.value, order: order.value });
      const title = h('input', { value: now.title, oninput: () => keep(), maxLength: 120, 'aria-label': `Title of ${one.title}` });
      const author = h('input', { value: now.author, oninput: () => keep(), placeholder: 'Author', maxLength: 60, 'aria-label': `Author of ${one.title}` });
      const order = placeField(now.order, `Order of ${one.title}`);
      order.addEventListener('input', keep);
      return h('li', {}, title, author, order,
        button('Save', act(async () => {
          await saveSeries(deps(), { id: one.id, title: title.value, author: author.value, order: whole(order) });
          typed.delete(one.id);
          report(`Saved the series ${title.value.trim()}.`);
        })),
        inside.length ? null : button('Remove', act(async () => {
          if (!confirm(`Remove the series ${one.title}? It has no books.`)) return;
          await removeSeries(deps(), { id: one.id });
          report(`Removed the series ${one.title}.`);
        })));
    });
    seriesBox.replaceChildren(
      h('h2', {}, 'Series'),
      h('p', { class: 'quiet' }, 'The number sets the order on the reviewers’ page. A series appears there once one of its books is out.'),
      rows.length ? h('ul', { class: 'rows' }, rows) : '', addSeries);
  }

  /** Hands files over and says so. */
  const deliver = (files, kind) => {
    download(files, kind);
    report(files.length === 1
      ? `Downloaded ${files[0].name}. Look in your Downloads folder.`
      : `Downloaded ${files.length} files in one .zip file. Look in your Downloads folder.`);
  };

  /** Every round of a chapter, to download. Nothing here changes the chapter. */
  function roundLines(where, rounds) {
    return h('ul', { class: 'rows' }, rounds.map((one, i) => {
      const name = `Round ${one.round}`;
      return h('li', {},
        h('span', { class: 'name' }, i === 0 ? `${name} (now)` : name),
        one.text === null ? h('span', { class: 'quiet' }, 'its text is only in the GitHub history') : null,
        h('span', { class: 'actions' },
          one.text === null ? null : button('Download text', () => deliver(roundFiles(one, []), 'rounds')),
          button('Download with comments', async event => {
            const pressed = event.currentTarget;
            pressed.disabled = true;
            try {
              const all = await store.getComments(where.bookId, where.chId, one.round);
              if (all.length) deliver(roundFiles(one, all), 'rounds');
              else report(`${name} has no comments.`);
            } catch (error) {
              console.error(error);
              report(`Could not read the comments: ${error.message}`, true);
            }
            pressed.disabled = false;
          })));
    }));
  }

  async function drawChapters() {
    [books, series] = await Promise.all([store.listBooks(), store.listSeries()]);
    drawSeries();
    const groups = groupBooks(series, books);
    const option = b => h('option', { value: b.title }, b.title);
    const current = bookSelect.value;
    bookSelect.replaceChildren(
      h('option', { value: '' }, 'Choose a book…'),
      ...(series.length ? groups.filter(g => g.books.length).map(g => h('optgroup', { label: g.series?.title ?? 'Other books' }, g.books.map(option))) : books.map(option)),
      h('option', { value: NEW_BOOK }, 'New book…'),
    );
    bookSelect.value = nextChoice(current, newBook.value, books.map(b => b.title));
    newShelf.draw();
    showNewBook();

    const sections = new Map();
    await Promise.all(books.map(async book => {
      const chapters = await store.listChapters(book.id, { all: true });
      const selected = new Map();
      const rows = await Promise.all(chapters.map(async chapter => {
        if (chapter.withdrawn) {
          return h('li', {},
            h('span', { class: 'name' }, chapter.title),
            h('span', { class: 'quiet' }, 'Withdrawn'),
            button('Remove', act(async () => {
              if (!confirm(`Remove ${chapter.title} for good? Its text, all its rounds and its comments are erased, and nothing else keeps them. Use Download everything first if you may want them.`)) return;
              await removeChapter(deps(), { bookId: book.id, chId: chapter.id });
              drawings.delete(`${book.id}/${chapter.id}`);
              report(`Removed ${chapter.title}.`);
            })),
          );
        }
        // Withdrawing needs no records at all; the figure shown leaves out deleted ones.
        const [records, count, draft] = await Promise.all([
          store.countAll(book.id, chapter.id, chapter.round), store.countShown(book.id, chapter.id, chapter.round),
          store.getDraft(book.id, chapter.id, chapter.round),
        ]);
        const pending = Object.keys(draft.edits).length;
        const open = isOpen(chapter.closesAt, new Date());
        const where = { bookId: book.id, chId: chapter.id };
        const date = h('input', { type: 'date', class: 'date', value: day(open ? chapter.closesAt : new Date(Date.now() + 7 * 86400000)), 'aria-label': 'New closing date' });
        const tick = open ? null : h('input', { type: 'checkbox', 'aria-label': `Select ${chapter.title}` });
        if (tick) selected.set(tick, where);
        const art = await drawingLine(where, chapter);
        // The comments, read only, under the chapter's line.
        const panel = h('div', { class: 'comments-panel', hidden: true });
        const read = count === 0 ? null : button(`Read comments (${count})`, async () => {
          if (!panel.hidden) {
            panel.hidden = true;
            read.textContent = `Read comments (${count})`;
            return;
          }
          read.disabled = true;
          try {
            const all = await store.getComments(book.id, chapter.id, chapter.round);
            renderComments(panel, {
              threads: buildThreads(all), editorId: null, open: false,
              context: t => {
                const words = excerpt(chapter.text, t.position);
                return words ? `After “${words}”` : '';
              },
            });
            panel.hidden = false;
            read.textContent = 'Hide comments';
          } catch (error) {
            console.error(error);
            report(`Could not read the comments: ${error.message}`, true);
          }
          read.disabled = false;
        });
        const past = h('div', { class: 'comments-panel', hidden: true });
        const roundsButton = button('Rounds…', async () => {
          if (!past.hidden) {
            past.hidden = true;
            roundsButton.textContent = 'Rounds…';
            return;
          }
          roundsButton.disabled = true;
          try {
            past.replaceChildren(roundLines(where, await listRounds(deps(), where)));
            past.hidden = false;
            roundsButton.textContent = 'Hide rounds';
          } catch (error) {
            console.error(error);
            report(`Could not read the rounds: ${error.message}`, true);
          }
          roundsButton.disabled = false;
        });
        return h('li', {},
          tick,
          h('span', { class: 'name' }, chapter.title),
          h('span', { class: open ? 'open' : 'quiet' },
            `${open ? 'Open until' : 'Closed'} ${formatClosing(chapter.closesAt)} · ${comments(count)}${pending ? ` · ${pending} not put out` : ''}`),
          !open && chapter.takenBack ? h('span', { class: 'badge' }, '✓ Taken back') : null,
          h('span', { class: 'actions' },
            read,
            open ? button('Close now', act(() => changeDate(deps(), { ...where, closesAt: new Date() })))
              : button('Take back (download)', act(async () => {
                const file = toFile(await takeBack(deps(), where));
                download([file], 'comments');
                report(`Downloaded ${file.name}. Look in your Downloads folder.`);
              }), true),
            date,
            button(open ? 'Change date' : 'Reopen', act(async () => {
              const closesAt = closingInstant(date.value);
              if (closesAt <= new Date()) throw new Error(REASONS['past-date']);
              await changeDate(deps(), { ...where, closesAt });
            })),
            button('Download clean copy', act(async () => {
              download([{ name: chapter.fileName, text: await store.getSource(book.id, chapter.id) }], 'clean');
              report(`Downloaded a clean copy of ${chapter.fileName}. Look in your Downloads folder.${leftOut(pending ? [chapter.title] : [])}`);
            })),
            roundsButton,
            records === 0 ? button('Withdraw', act(async () => {
              if (confirm(`Withdraw ${chapter.title}? Reviewers will no longer see it.`)) await withdrawChapter(deps(), where);
            })) : null,
          ),
          art,
          panel,
          past,
        );
      }));
      const newTitle = h('input', { value: book.title, 'aria-label': `New title for ${book.title}` });
      const renaming = h('div', { class: 'panel actions', hidden: true }, newTitle,
        button('Save title', act(async () => {
          await renameBook(deps(), { bookId: book.id, title: newTitle.value });
          report(`The book is now called ${newTitle.value.trim()}.`);
        }), true),
        button('Cancel', () => { renaming.hidden = true; newTitle.value = book.title; }));
      const shelf = shelfFields(book);
      const placing = h('div', { class: 'panel actions shelf', hidden: true }, shelf.select, shelf.place,
        button('Save series', act(async () => {
          await placeBook(deps(), { bookId: book.id, ...shelf.value() });
          report(`Saved the series of ${book.title}.`);
        }), true),
        button('Cancel', () => { placing.hidden = true; shelf.draw(book.seriesId ?? ''); shelf.fill(); }));
      const epub = epubPanel({ book, series: series.find(s => s.id === book.seriesId), deps, report, storage });
      const inside = h('div', {},
        h('p', { class: 'actions' },
          button('Rename book', () => { renaming.hidden = false; newTitle.select(); }),
          series.length ? button('Series…', () => { placing.hidden = false; shelf.select.focus(); }) : null,
          button('Download clean book', act(async () => {
            const files = await cleanBook(deps(), { bookId: book.id });
            if (!files.length) return report('This book has no chapters out.');
            deliver(files, 'clean');
            const behind = files.filter(f => f.pending).map(f => f.name);
            if (behind.length) report(leftOut(behind).trim(), true);
          })),
          epub.button),
        renaming, placing, epub.panel, h('ul', { class: 'rows' }, rows),
        selected.size > 1 ? h('p', {}, button('Take back the selected chapters', act(async () => {
          const files = [];
          for (const [tick, where] of selected) {
            if (!tick.checked) continue;
            try { files.push(toFile(await takeBack(deps(), where))); } catch (error) { report(`${where.chId}: ${error.message}`, true); }
          }
          if (!files.length) throw new Error('Nothing was taken back. Tick the chapters first.');
          download(files, 'comments');
          report(files.length === 1
            ? `Downloaded ${files[0].name}. Look in your Downloads folder.`
            : `Downloaded ${files.length} chapters in one .zip file. Look in your Downloads folder.`);
        }))) : null);
      sections.set(book.id, folding(inside, {
        level: series.length ? 'h4' : 'h3', name: [book.title], count: counted(chapters.length, 'chapter', 'chapters'),
        closed: closedBooks.load().has(book.id), remember: closed => closedBooks.set(book.id, closed),
      }));
    }));
    const shown = groups.flatMap(g => {
      const inside = g.books.length ? g.books.map(b => sections.get(b.id)) : [h('p', { class: 'quiet' }, 'No books yet.')];
      if (!series.length) return inside;
      const list = h('div', { class: 'series-books' }, inside);
      if (!g.series) return [h('section', {}, h('h3', { class: 'series-title' }, 'Other books'), list)];
      const { id, title, author } = g.series;
      return [folding(list, {
        level: 'h3', className: 'series-title', name: [title, author ? h('span', { class: 'quiet' }, ` · ${author}`) : null],
        count: counted(g.books.length, 'book', 'books'),
        closed: closedSeries.load().has(id), remember: closed => closedSeries.set(id, closed),
      })];
    });
    chapterBox.replaceChildren(
      h('h2', {}, 'Chapters'),
      h('p', { class: 'quiet' }, 'A clean copy is only a download without comments. Earlier rounds, with their comments, are under Rounds…'),
      h('p', {}, h('a', { href: 'author.html' }, 'Correct a closed chapter')),
      ...(books.length ? shown : [h('p', { class: 'quiet' }, 'Nothing has been put out yet.')]),
    );
  }

  backupBox.replaceChildren(
    h('h2', {}, 'Backup'),
    h('div', { class: 'panel stack' },
      h('p', {}, 'One .zip file with every book, every round, every comment and the idea box. Nothing else keeps a copy, so download it now and then, and before removing anything. Drawings and reviewers’ links are not in it.'),
      h('div', {}, button('Download everything', act(async () => {
        const files = await everything(deps());
        if (!files.length) return report('There is nothing to download yet.');
        download(files, 'ReviewDesk', { zip: true });
        report(`Downloaded everything: ${files.length} file${files.length === 1 ? '' : 's'} in one .zip file. Look in your Downloads folder.`);
      })))),
  );

  cleanBox.replaceChildren(
    h('h2', {}, 'Clean files'),
    h('div', { class: 'panel stack' },
      h('label', {}, 'Choose files to remove comments from. Your originals are not changed.',
        h('input', {
          type: 'file', multiple: true, onchange: async event => {
            const picker = event.target;
            const all = [...picker.files];
            const files = await Promise.all(markdownFiles(all).map(async f => ({ name: f.name, text: stripComments(await readText(f)) })));
            const left = all.length - files.length;
            if (left) report(`${left} file${left === 1 ? ' was' : 's were'} left out: only markdown files can be cleaned.`, true);
            if (files.length) {
              download(files, 'clean');
              report(`${files.length} clean file${files.length === 1 ? '' : 's'} downloaded.`);
            }
            picker.value = '';
          },
        })),
    ),
  );

  const nameField = h('input', { placeholder: 'Add New Reviewer', maxLength: 60, 'aria-label': 'Add New Reviewer' });
  const editorList = h('ul', { class: 'rows' });
  editorBox.replaceChildren(
    h('h2', {}, 'Reviewers'), editorList,
    h('div', { class: 'panel actions' }, nameField, button('Make a link', act(async () => {
      const displayName = cleanName(nameField.value);
      if (!displayName) throw new Error('Type a display name.');
      const taken = (await store.listInvites()).some(i => !i.cancelled && i.displayName === displayName);
      if (taken && !confirm(`${displayName} already has a link. Make another?`)) return;
      await store.createInvite({ code: newCode(), editorId: newEditorId(), displayName });
      nameField.value = '';
    }), true)),
  );

  async function drawEditors() {
    const invites = await store.listInvites();
    const base = new URL('./', location.href).href;
    editorList.replaceChildren(...invites.map(invite => {
      if (invite.cancelled) {
        return h('li', {},
          h('span', { class: 'name' }, invite.displayName),
          h('span', { class: 'quiet' }, 'Cancelled'),
          button('Remove', act(async () => {
            if (!confirm(`Remove ${invite.displayName} from this list? Their comments stay.`)) return;
            await store.removeInvite(invite.code);
            report(`Removed ${invite.displayName} from the list.`);
          })),
        );
      }
      const link = h('input', { readOnly: true, value: linkFor(base, invite.code), 'aria-label': `Link for ${invite.displayName}`, onfocus: event => event.target.select() });
      return h('li', {},
        h('span', { class: 'name' }, invite.displayName), link,
        h('span', { class: 'actions' },
          button('Copy link', async () => {
            try {
              await navigator.clipboard.writeText(link.value);
              report(`Link for ${invite.displayName} copied.`, false, 'Copied');
            } catch {
              link.focus();
              report('Could not copy. Select the link and copy it yourself.', true);
            }
          }),
          button('Cancel link', act(async () => {
            if (confirm(`Cancel the link for ${invite.displayName}? It stops working at once.`)) await store.cancelInvite(invite.code);
          })),
        ),
      );
    }));
  }

  await Promise.all([drawChapters(), drawEditors()]);
}

const toFile = ({ fileName, text }) => ({ name: fileName, text });
