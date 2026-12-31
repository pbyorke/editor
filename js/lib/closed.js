// Which books and series a reviewer has closed on the chapter list, remembered in this browser.
import { foldMemory } from './folds.js';

const books = storage => foldMemory(storage, 'editor.closedBooks');
const series = storage => foldMemory(storage, 'editor.closedSeries');

export const loadClosedBooks = storage => books(storage).load();
export const setBookClosed = (storage, bookId, closed) => books(storage).set(bookId, closed);
export const loadClosedSeries = storage => series(storage).load();
export const setSeriesClosed = (storage, seriesId, closed) => series(storage).set(seriesId, closed);
