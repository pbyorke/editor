// Which books a reviewer has closed on the chapter list, remembered in this browser.
const KEY = 'editor.closedBooks';

export function loadClosedBooks(storage) {
  try {
    const ids = JSON.parse(storage.get(KEY));
    return new Set(Array.isArray(ids) ? ids : []);
  } catch {
    return new Set();
  }
}

export function setBookClosed(storage, bookId, closed) {
  const ids = loadClosedBooks(storage);
  if (closed) ids.add(bookId);
  else ids.delete(bookId);
  storage.set(KEY, JSON.stringify([...ids]));
}
