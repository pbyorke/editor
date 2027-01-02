// Every read and write of the database. The Firestore functions are passed in,
// so the browser and the tests share this file.
export function createStore(db, fs) {
  const at = (...path) => fs.doc(db, ...path);
  const all = (...path) => fs.collection(db, ...path);
  const chapterAt = (b, c) => at('books', b, 'chapters', c);
  const drawingAt = (bookId, chId) => at('books', bookId, 'chapters', chId, 'art', 'heading');
  // Texts only a manager may read: 'source' for the round that is out, 'round-1' and so on for the ones it replaced.
  const textsOf = (b, c) => all('books', b, 'chapters', c, 'private');
  const textAt = (b, c, id) => at('books', b, 'chapters', c, 'private', id);
  const commentsOf = (b, c) => all('books', b, 'chapters', c, 'comments');
  const commentAt = (b, c, id) => at('books', b, 'chapters', c, 'comments', id);
  const roundQuery = (b, c, round) => fs.query(commentsOf(b, c), fs.where('round', '==', round));
  // Corrections made in the app, for one round; those of another round count for nothing.
  const draftAt = (b, c) => textAt(b, c, 'draft');
  const draftFrom = (snap, round) => (snap.data()?.round === round ? snap.data() : { round, version: 0, edits: {}, done: [] });
  // Without a connection getDocs answers from the cache, perhaps with nothing. fresh fails instead.
  const reader = fresh => (fresh ? fs.getDocsFromServer : fs.getDocs);
  const denied = error => error?.code === 'permission-denied';

  const date = value => value?.toDate?.() ?? value;
  const toChapter = snap => ({ id: snap.id, ...snap.data(), closesAt: date(snap.data().closesAt) });
  // 'estimate' gives a comment a time before the server has confirmed it.
  const toComment = snap => {
    const data = snap.data({ serverTimestamps: 'estimate' });
    return { id: snap.id, ...data, created: date(data.created), updated: date(data.updated) };
  };

  const badLink = () => Object.assign(new Error('This link no longer works.'), { code: 'bad-link' });

  return {
    // Editors
    async join(uid, code) {
      const invite = await fs.getDoc(at('invites', code));
      if (!invite.exists() || invite.data().cancelled) throw badLink();
      const { editorId, displayName } = invite.data();
      try {
        await fs.setDoc(at('members', uid), { code, editorId, displayName });
      } catch (error) {
        throw denied(error) ? badLink() : error;
      }
      return { editorId, displayName };
    },
    async listBooks({ fresh = false } = {}) {
      const snap = await reader(fresh)(all('books'));
      return snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.title.localeCompare(b.title));
    },
    async listSeries() {
      const snap = await fs.getDocs(all('series'));
      return snap.docs.map(d => ({ id: d.id, ...d.data() }));
    },
    async listChapters(bookId, { all: everything = false, fresh = false } = {}) {
      const chapters = all('books', bookId, 'chapters');
      const snap = await reader(fresh)(everything ? chapters : fs.query(chapters, fs.where('withdrawn', '==', false)));
      return snap.docs.map(toChapter).sort((a, b) => a.number - b.number);
    },
    watchChapter(bookId, chId, onChange, onError) {
      return fs.onSnapshot(chapterAt(bookId, chId), snap => onChange(snap.exists() ? toChapter(snap) : null), onError);
    },
    watchComments(bookId, chId, round, onChange, onError) {
      return fs.onSnapshot(roundQuery(bookId, chId, round), snap => onChange(snap.docs.map(toComment)), onError);
    },
    newCommentId: (bookId, chId) => fs.doc(commentsOf(bookId, chId)).id,
    async addComment(bookId, chId, id, { round, editorId, name, parent, position, body }) {
      const ref = commentAt(bookId, chId, id);
      try {
        await fs.setDoc(ref, {
          round, editorId, name, parent, position, body,
          created: fs.serverTimestamp(), updated: fs.serverTimestamp(), deleted: false,
        });
      } catch (error) {
        // A second save of a comment that already arrived is refused; that is success.
        if (!denied(error)) throw error;
        const existing = await fs.getDoc(ref).catch(() => null);
        if (existing?.data()?.body !== body || existing.data().editorId !== editorId) throw error;
      }
    },
    editComment: (bookId, chId, id, body) =>
      fs.updateDoc(commentAt(bookId, chId, id), { body, updated: fs.serverTimestamp() }),
    deleteComment: (bookId, chId, id) =>
      fs.updateDoc(commentAt(bookId, chId, id), { body: '', deleted: true, updated: fs.serverTimestamp() }),

    // Shared
    /** Comments a reader can see: deleted ones are not counted. */
    async countShown(bookId, chId, round) {
      const shown = fs.query(roundQuery(bookId, chId, round), fs.where('deleted', '==', false));
      return (await fs.getCountFromServer(shown)).data().count;
    },
    async countAll(bookId, chId, round) {
      return (await fs.getCountFromServer(roundQuery(bookId, chId, round))).data().count;
    },

    // Manager
    async isManager() {
      try {
        await fs.getDocs(all('invites'));
        return true;
      } catch (error) {
        if (denied(error)) return false;
        throw error;
      }
    },
    // These feed take backs, so they never come from the cache: a stale copy
    // could leave comments behind.
    async getChapter(bookId, chId) {
      const snap = await fs.getDocFromServer(chapterAt(bookId, chId));
      return snap.exists() ? toChapter(snap) : null;
    },
    async getSource(bookId, chId) {
      const snap = await fs.getDocFromServer(textAt(bookId, chId, 'source'));
      if (!snap.exists()) throw new Error('The text of this chapter is missing.');
      return snap.data().text;
    },
    /** The text that is out, and those of the replaced rounds, lowest first. */
    async getTexts(bookId, chId) {
      const { docs } = await fs.getDocsFromServer(textsOf(bookId, chId));
      return {
        source: docs.find(d => d.id === 'source')?.data().text ?? null,
        rounds: docs.filter(d => d.id.startsWith('round-'))
          .map(d => d.data())
          .map(({ round, fileName, text }) => ({ round, fileName, text }))
          .sort((a, b) => a.round - b.round),
      };
    },
    async getDraft(bookId, chId, round) {
      return draftFrom(await fs.getDocFromServer(draftAt(bookId, chId)), round);
    },
    /** Reads, changes and writes in one step, so two people do not undo each other's work. */
    changeDraft: (bookId, chId, round, change) => fs.runTransaction(db, async step => {
      const chapter = await step.get(chapterAt(bookId, chId));
      if (chapter.data()?.round !== round) throw new Error('This chapter has been put out since you opened it. Reload the page.');
      const draft = draftFrom(await step.get(draftAt(bookId, chId)), round);
      const next = { ...change(draft), round, version: draft.version + 1 };
      step.set(draftAt(bookId, chId), next);
      return next;
    }),
    async getComments(bookId, chId, round) {
      return (await fs.getDocsFromServer(roundQuery(bookId, chId, round))).docs.map(toComment);
    },
    async getDrawing(bookId, chId) {
      const snap = await fs.getDoc(drawingAt(bookId, chId));
      return snap.exists() ? snap.data() : null;
    },
    putDrawing: (bookId, chId, { image, width, height }) =>
      fs.setDoc(drawingAt(bookId, chId), { image, width, height, updated: fs.serverTimestamp() }),
    removeDrawing: (bookId, chId) => fs.deleteDoc(drawingAt(bookId, chId)),
    renameBook: (bookId, title) => fs.updateDoc(at('books', bookId), { title }),
    newSeriesId: () => fs.doc(all('series')).id,
    putSeries: (id, { title, author, order }) => fs.setDoc(at('series', id), { title, author, order }),
    removeSeries: id => fs.deleteDoc(at('series', id)),
    setBookSeries: (bookId, { seriesId, place }) => fs.updateDoc(at('books', bookId), { seriesId, place }),
    /** Keeps the text it replaces, all in one step: no text is lost if two managers
        put the same chapter out at once.
        shelf: the series and place of a new book; without it the book keeps what it has.
        draftVersion: the corrections being put out, which must not have changed. */
    putChapter: (bookId, bookTitle, chId, { id, ...chapter }, source, shelf = null, { draftVersion } = {}) => fs.runTransaction(db, async step => {
      const old = await step.get(chapterAt(bookId, chId));
      const oldText = await step.get(textAt(bookId, chId, 'source'));
      const { round = 0, fileName } = old.data() ?? {};
      if (round !== chapter.round - 1) throw new Error('This chapter has just been put out by someone else. Reload the page.');
      if (draftVersion !== undefined && draftFrom(await step.get(draftAt(bookId, chId)), round).version !== draftVersion) {
        throw new Error('The corrections changed since you looked. Look at What changed again.');
      }
      if (oldText.exists()) {
        step.set(textAt(bookId, chId, `round-${round}`), { round, fileName, text: oldText.data().text, replaced: fs.serverTimestamp() });
      }
      step.set(at('books', bookId), { title: bookTitle, ...shelf }, { merge: true });
      step.set(chapterAt(bookId, chId), chapter);
      step.set(textAt(bookId, chId, 'source'), { text: source });
    }),
    // A time that is not in the future means "now", by the server's clock, so a
    // computer running fast or slow cannot let a late comment in.
    setClosing: (bookId, chId, closesAt, reopen) => fs.updateDoc(chapterAt(bookId, chId), {
      closesAt: closesAt > new Date() ? closesAt : fs.serverTimestamp(),
      ...(reopen ? { takenBack: false } : {}),
    }),
    markTakenBack: (bookId, chId) => fs.updateDoc(chapterAt(bookId, chId), { takenBack: true }),
    withdraw: (bookId, chId) => fs.updateDoc(chapterAt(bookId, chId), { withdrawn: true }),
    /** Erases a withdrawn chapter and every round of it: comments first, the chapter last,
        so an interrupted removal can simply be run again. */
    async removeChapter(bookId, chId) {
      const found = (await fs.getDocsFromServer(commentsOf(bookId, chId))).docs;
      for (let from = 0; from < found.length; from += 400) {
        const batch = fs.writeBatch(db);
        found.slice(from, from + 400).forEach(comment => batch.delete(comment.ref));
        await batch.commit();
      }
      const texts = (await fs.getDocsFromServer(textsOf(bookId, chId))).docs;
      const last = fs.writeBatch(db);
      texts.forEach(text => last.delete(text.ref));
      last.delete(drawingAt(bookId, chId));
      last.delete(chapterAt(bookId, chId));
      await last.commit();
    },
    async removeBookIfEmpty(bookId) {
      const chapters = await fs.getDocsFromServer(all('books', bookId, 'chapters'));
      if (chapters.docs.length === 0) await fs.deleteDoc(at('books', bookId));
    },
    async listInvites() {
      const snap = await fs.getDocs(all('invites'));
      return snap.docs.map(d => ({ code: d.id, ...d.data() })).sort((a, b) => a.displayName.localeCompare(b.displayName));
    },
    createInvite: ({ code, editorId, displayName }) =>
      fs.setDoc(at('invites', code), { editorId, displayName, createdAt: fs.serverTimestamp(), cancelled: false }),
    cancelInvite: code => fs.updateDoc(at('invites', code), { cancelled: true }),
    /** Refused by the rules unless the link is already cancelled. Comments are kept. */
    removeInvite: code => fs.deleteDoc(at('invites', code)),

    // Idea box. Lists come from the server, so that no connection is said, not shown as an empty box.
    async listIdeaHeadings() {
      return (await fs.getDocsFromServer(all('ideaHeadings'))).docs.map(d => ({ id: d.id, ...d.data() }));
    },
    async listIdeas() {
      return (await fs.getDocsFromServer(all('ideas'))).docs.map(d => ({ id: d.id, ...d.data(), created: date(d.data().created) }));
    },
    async addIdeaHeading({ series, book }) {
      const ref = fs.doc(all('ideaHeadings'));
      await fs.setDoc(ref, { series, book, createdAt: fs.serverTimestamp() });
      return ref.id;
    },
    renameIdeaHeading: (id, { series, book }) => fs.updateDoc(at('ideaHeadings', id), { series, book }),
    removeIdeaHeading: id => fs.deleteDoc(at('ideaHeadings', id)),
    newIdeaId: () => fs.doc(all('ideas')).id,
    async addIdea(id, { heading, text, by }) {
      const ref = at('ideas', id);
      try {
        await fs.setDoc(ref, { heading, text, by, created: fs.serverTimestamp(), done: false });
      } catch (error) {
        // As with comments: a second save of an idea that already arrived is refused; that is success.
        if (!denied(error)) throw error;
        const existing = (await fs.getDoc(ref).catch(() => null))?.data();
        if (existing?.text !== text || existing.heading !== heading) throw error;
      }
    },
    editIdea: (id, text) => fs.updateDoc(at('ideas', id), { text }),
    setIdeaDone: (id, done) => fs.updateDoc(at('ideas', id), { done }),
    deleteIdea: id => fs.deleteDoc(at('ideas', id)),
    // Only one key is live at a time.
    async makeIdeaKey(code) {
      const live = (await fs.getDocsFromServer(all('ideaKeys'))).docs.filter(d => !d.data().cancelled);
      const batch = fs.writeBatch(db);
      live.forEach(d => batch.update(d.ref, { cancelled: true }));
      batch.set(at('ideaKeys', code), { createdAt: fs.serverTimestamp(), cancelled: false });
      await batch.commit();
    },
    async cancelIdeaKeys() {
      const live = (await fs.getDocsFromServer(all('ideaKeys'))).docs.filter(d => !d.data().cancelled);
      const batch = fs.writeBatch(db);
      live.forEach(d => batch.update(d.ref, { cancelled: true }));
      await batch.commit();
    },
    async hasIdeaKey() {
      return (await fs.getDocsFromServer(all('ideaKeys'))).docs.some(d => !d.data().cancelled);
    },
  };
}
