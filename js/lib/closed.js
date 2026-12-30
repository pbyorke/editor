// Which books and series a reviewer has closed on the chapter list, remembered in this browser.
const BOOKS = 'editor.closedBooks';
const SERIES = 'editor.closedSeries';

function load(storage, key) {
  try {
    const ids = JSON.parse(storage.get(key));
    return new Set(Array.isArray(ids) ? ids : []);
  } catch {
    return new Set();
  }
}

function set(storage, key, id, closed) {
  const ids = load(storage, key);
  if (closed) ids.add(id);
  else ids.delete(id);
  storage.set(key, JSON.stringify([...ids]));
}

export const loadClosedBooks = storage => load(storage, BOOKS);
export const setBookClosed = (storage, bookId, closed) => set(storage, BOOKS, bookId, closed);
export const loadClosedSeries = storage => load(storage, SERIES);
export const setSeriesClosed = (storage, seriesId, closed) => set(storage, SERIES, seriesId, closed);
