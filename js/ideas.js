// The idea box: managers jot ideas for a series, a book or the app, and tick them off.
import { startFirebase } from './firebase.js';
import { createStore } from './store.js';
import { APP, splitPasted, leftOut, headingLabel, findHeading, groupIdeas, seriesChoices, bookChoices } from './lib/ideas.js';
import { writeThenReload, oneAtATime, addName } from './lib/idea-box.js';
import { newCode } from './lib/links.js';
import { formatStamp } from './lib/dates.js';
import { safeStorage } from './lib/safe-storage.js';
import { foldMemory } from './lib/folds.js';
import { folding } from './ui/folding.js';
import { pageBusy } from './ui/busy-view.js';
import { h } from './ui/dom.js';

const TYPED = 'editor.ideas.typed', CHOSEN = 'editor.ideas.heading';
const NEW = '+'; // a drop-down's "New series…" or "New book…"

const main = document.getElementById('main');
const who = document.getElementById('who');
const storage = safeStorage();
const busy = pageBusy();
const closedSections = foldMemory(storage, 'editor.ideas.closed');
let store, auth, authFns;

const button = (label, action, fill = false) => h('button', { type: 'button', class: fill ? 'button fill' : 'button', onclick: action }, label);
const link = (label, action) => h('button', { type: 'button', class: 'link', onclick: action }, label);
const notice = (...content) => main.replaceChildren(h('div', { class: 'notice' }, ...content));

start().catch(fail);

function fail(error) {
  console.error(error);
  notice(h('p', {}, error.code === 'unavailable' ? 'Could not load. Check your connection.' : error.message),
    button('Try again', () => location.reload()));
}

async function start() {
  notice(h('p', {}, 'Loading…'));
  const firebase = await busy.track(startFirebase('manager'));
  ({ auth, authFns } = firebase);
  store = busy.wrap(createStore(firebase.db, firebase.fs));
  busy.track(auth.authStateReady());
  authFns.onAuthStateChanged(auth, user => {
    who.replaceChildren(user ? button('Sign out', () => authFns.signOut(auth)) : '');
    (user ? enter(user) : showSignIn()).catch(fail);
  });
}

async function showSignIn() {
  const problem = h('p', { class: 'warning' });
  notice(
    h('p', {}, 'Sign in to open the idea box.'),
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
  await showBox((user.displayName || user.email || 'A manager').slice(0, 200));
}

const load = () => Promise.all([store.listIdeaHeadings(), store.listIdeas()]);

/** What was typed and not yet saved, with the IDs it was being saved under. */
function kept() {
  try { return JSON.parse(storage.get(TYPED)) ?? {}; } catch { return {}; }
}

/** The series and book last chosen on this device. */
function chosenBefore() {
  try {
    const { series = '', book = '' } = JSON.parse(storage.get(CHOSEN)) ?? {};
    return { series, book };
  } catch {
    return { series: '', book: '' };
  }
}

async function showBox(by) {
  let [headings, ideas] = await load();
  // The desk's own series and books fill the drop-downs; without them the box still works.
  let desk = { series: [], books: [] };
  try {
    const [series, books] = await Promise.all([store.listSeries(), store.listBooks()]);
    desk = { series, books };
  } catch (error) {
    console.error(error);
  }
  let showDone = false, editing = null, naming = null, saving = false;
  let where = chosenBefore(); // { series, book }; book '' is the series as a whole

  const seriesSelect = h('select', { onchange: () => (seriesSelect.value === NEW ? openAdder(false) : choose(seriesSelect.value, '')) });
  const bookSelect = h('select', { onchange: () => (bookSelect.value === NEW ? openAdder(true) : choose(where.series, bookSelect.value)) });
  const namer = h('div', { class: 'stack', hidden: true });
  const field = h('textarea', {
    rows: 4, 'aria-label': 'Your idea', placeholder: 'Type your idea…', autocapitalize: 'none', value: kept().text ?? '',
    oninput: () => storage.set(TYPED, JSON.stringify({ text: field.value })),
  });
  const note = h('p', { class: 'warning', role: 'status' });
  const addButton = button('Add book idea', () => save(where), true);
  const appButton = button('Suggest for app', () => save(APP));
  const renameLink = link('Rename or remove this name', () => openRenamer(current()));
  const list = h('div');
  const keyBox = h('div', { class: 'panel stack' });
  const doneLink = link('Show done', () => { showDone = !showDone; draw(); });

  main.replaceChildren(h('div', { class: 'ideas stack' },
    h('div', {}, h('a', { href: 'manager.html' }, '‹ Manager')),
    h('div', { class: 'panel stack' }, h('label', {}, 'Series', seriesSelect), h('label', {}, 'Book', bookSelect), h('div', {}, renameLink), namer, field, note,
      h('div', { class: 'actions between' }, addButton, appButton)),
    list,
    h('div', {}, doneLink),
    keyBox,
  ));

  /** The box's own heading for what is chosen, if it has one yet. */
  const current = () => (where.series ? findHeading(headings, where.series, where.book) : null);

  function drawSelects() {
    const named = (list, name) => list.find(x => x.toLowerCase() === name.toLowerCase()) ?? '';
    const options = names => names.map(x => h('option', { value: x }, x));
    const series = seriesChoices(desk, headings);
    seriesSelect.replaceChildren(h('option', { value: '' }, 'Choose a series…'), ...options(series), h('option', { value: NEW }, 'New series…'));
    seriesSelect.value = named(series, where.series);
    const books = where.series ? bookChoices(desk, headings, where.series) : [];
    bookSelect.replaceChildren(h('option', { value: '' }, '(the series as a whole)'), ...options(books), h('option', { value: NEW }, 'New book…'));
    bookSelect.value = named(books, where.book);
    bookSelect.disabled = !where.series;
    where = { series: seriesSelect.value, book: bookSelect.value };
  }

  function choose(series, book) {
    where = { series, book };
    storage.set(CHOSEN, JSON.stringify(where));
    namer.hidden = true;
    note.textContent = '';
    drawSelects();
    draw();
  }

  function showNamer(fields, keep, ...more) {
    namer.replaceChildren(...fields, h('div', { class: 'actions' },
      button('Keep name', oneAtATime(keep), true),
      button('Cancel', () => { namer.hidden = true; drawSelects(); draw(); }),
      ...more,
    ));
    namer.hidden = false;
    note.textContent = '';
    fields[0].focus();
  }

  const nameField = (label, value = '') => h('input', { maxLength: 200, value, 'aria-label': label, placeholder: label, autocapitalize: 'words' });

  /** One field, for a series or a book that is not listed yet. */
  function openAdder(isBook) {
    const input = nameField(isBook ? 'Book name' : 'Series name');
    naming = null;
    showNamer([input], () => {
      const name = input.value.trim();
      if (!name) return void (note.textContent = 'A name is needed.');
      return keepName(isBook ? where.series : name, isBook ? name : '');
    });
  }

  /** Both fields, to rename or remove a name the box holds. */
  function openRenamer(heading) {
    naming = heading.id;
    const series = nameField('Series name', heading.series);
    const book = nameField('Book name (empty for the series as a whole)', heading.book);
    showNamer([series, book], () => keepName(series.value.trim(), book.value.trim()), button('Remove', () => removeName(heading)));
  }

  async function keepName(series, book) {
    if (!series) return void (note.textContent = 'A series name is needed.');
    const found = findHeading(headings, series, book);
    if (naming && found && found.id !== naming) return void (note.textContent = 'That name is already in the list.');
    await change(async () => {
      if (naming) await store.renameIdeaHeading(naming, { series, book });
      else await addName(store, series, book);
      where = { series, book };
      storage.set(CHOSEN, JSON.stringify(where));
      namer.hidden = true;
    });
  }

  async function removeName(heading) {
    if (ideas.some(i => i.heading === heading.id)) return void (note.textContent = 'Delete its ideas first. Done ones count too.');
    if (!confirm(`Remove the name ${headingLabel(heading)}?`)) return;
    await change(async () => {
      await store.removeIdeaHeading(heading.id);
      namer.hidden = true;
    });
  }

  const reload = async () => { [headings, ideas] = await load(); };

  /** Makes a change to the box, then shows the box as it now is. */
  async function change(action) {
    note.textContent = '';
    const outcome = await writeThenReload(action, reload);
    if (outcome === 'failed') note.textContent = 'That did not work. Check your connection and try again.';
    if (outcome === 'stale') note.textContent = 'Saved, but the list could not be refreshed. Reload the page.';
    drawSelects();
    draw();
  }

  /** target: APP, or the { series, book } chosen. */
  async function save(target) {
    if (saving) return;
    const text = field.value;
    const parts = splitPasted(text);
    note.textContent = '';
    if (!parts.length) return void (note.textContent = 'There is nothing to add.');
    if (parts.some(p => p.length > 2000)) return void (note.textContent = 'One idea can be 2000 characters at most. Your text is kept.');
    // Trying the same text again uses the same IDs, so an idea that did arrive is not added twice.
    const before = kept();
    const key = JSON.stringify(target);
    const ids = before.text === text && before.where === key ? before.ids : parts.map(() => store.newIdeaId());
    storage.set(TYPED, JSON.stringify({ text, where: key, ids }));
    let heading = APP;
    saving = true;
    draw();
    const slow = setTimeout(() => { note.textContent = 'Still trying. Your text is kept.'; }, 8000);
    const skipped = leftOut(text);
    const added = parts.length === 1 ? 'Added.' : `Added ${parts.length} ideas.`;
    const outcome = await writeThenReload(
      async () => {
        // A series or book gets its heading in the box when its first idea is saved.
        if (target !== APP) heading = await addName(store, target.series, target.book);
        await Promise.all(parts.map((part, i) => store.addIdea(ids[i], { heading, text: part, by })));
      },
      reload,
      console.error,
      () => {
        clearTimeout(slow);
        storage.remove(TYPED);
        closedSections.set(heading, false); // so that what was added is in sight
        field.value = '';
        note.textContent = skipped ? `${added} ${skipped} ticked, empty or heading ${skipped === 1 ? 'line was' : 'lines were'} left out.` : added;
      },
    );
    clearTimeout(slow);
    if (outcome === 'failed') note.textContent = 'Could not save. Your text is kept.';
    if (outcome === 'stale') note.textContent += ' The list could not be refreshed. Reload the page.';
    saving = false;
    drawSelects();
    draw();
  }

  function row(idea) {
    const box = h('input', { type: 'checkbox', checked: idea.done, 'aria-label': 'Done', onchange: () => change(() => store.setIdeaDone(idea.id, box.checked)) });
    let what;
    if (editing === idea.id) {
      const edit = h('textarea', { rows: 4, maxLength: 2000, value: idea.text, 'aria-label': 'Change this idea', autocapitalize: 'none' });
      what = [edit, h('div', { class: 'actions' },
        button('Save', () => {
          const text = edit.value.trim();
          // Another Change box may have been opened while this one was saving.
          if (text) change(async () => { await store.editIdea(idea.id, text); if (editing === idea.id) editing = null; });
        }, true),
        button('Cancel', () => { editing = null; draw(); }),
      )];
    } else {
      what = [h('div', { class: 'body' }, idea.text), h('div', { class: 'quiet' }, `${idea.by} · ${formatStamp(idea.created)}`),
        h('div', {},
          link('Change', () => {
            const other = list.querySelector('li[data-editing] textarea');
            if (other && other.value !== ideas.find(i => i.id === editing)?.text && !confirm('Discard the change you are making?')) return;
            editing = idea.id;
            draw();
          }),
          link('Delete', () => confirm('Delete this idea?') && change(() => store.deleteIdea(idea.id))),
        )];
    }
    return h('li', { class: idea.done ? 'idea done-idea' : 'idea' }, box, h('div', { class: 'what' }, what));
  }

  function draw() {
    field.readOnly = saving;
    addButton.disabled = saving || !where.series;
    addButton.title = where.series ? '' : 'Choose a series first.';
    appButton.disabled = saving;
    renameLink.hidden = !current();
    // An open Change box keeps what is typed in it: the list is not redrawn under it.
    if (!(editing && list.querySelector(`[data-editing="${editing}"]`))) {
      const groups = groupIdeas(headings, ideas, { showDone });
      list.replaceChildren(...(groups.length ? groups.map(g => folding(
        h('ul', { class: 'rows' }, g.ideas.map(idea => {
          const li = row(idea);
          if (idea.id === editing) li.dataset.editing = idea.id;
          return li;
        })),
        {
          level: 'h2', name: [g.label], count: ` · ${g.ideas.length} ${g.ideas.length === 1 ? 'idea' : 'ideas'}`,
          closed: closedSections.load().has(g.id), remember: closed => closedSections.set(g.id, closed),
        },
      )) : [h('p', { class: 'quiet' }, ideas.length ? 'Every idea is done.' : 'No ideas yet.')]));
    }
    doneLink.textContent = showDone ? 'Hide done' : 'Show done';
  }

  /** Ilo's key: made here, kept on the Mac, cancelled here. */
  async function drawKey(code = null) {
    const has = await store.hasIdeaKey();
    const make = async () => {
      if (has && !confirm('This ends the key Ilo has now. Make a new one?')) return;
      const next = newCode();
      await store.makeIdeaKey(next);
      await drawKey(next);
    };
    const cancel = async () => {
      if (!confirm('Cancel the key? Ilo can no longer read the box.')) return;
      await store.cancelIdeaKeys();
      await drawKey();
    };
    const run = action => () => action().catch(error => { console.error(error); keyBox.append(h('p', { class: 'warning' }, 'That did not work. Try again.')); });
    const copy = h('button', {
      type: 'button', class: 'button',
      onclick: () => navigator.clipboard.writeText(code).then(() => { copy.textContent = 'Copied'; }, () => { copy.textContent = 'Select the key and copy it'; }),
    }, 'Copy');
    keyBox.replaceChildren(
      h('strong', {}, 'Ilo’s key'),
      h('p', { class: 'quiet' }, has ? 'Ilo can read the box and tick ideas off.' : 'Ilo cannot read the box yet.'),
      ...(code ? [
        h('p', { class: 'key' }, code),
        h('div', {}, copy),
        h('p', { class: 'quiet' }, 'This is the only time it is shown. Press Copy, then tell Ilo “the key is copied” without copying anything else.'),
      ] : []),
      h('div', { class: 'actions' }, button(has ? 'Make a new key' : 'Make Ilo’s key', run(make)), has ? button('Cancel the key', run(cancel)) : null),
    );
  }

  drawSelects();
  draw();
  // Without this the box still works.
  await drawKey().catch(error => console.error(error));
}
