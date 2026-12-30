// Books grouped under their series, for both pages.
const byTitle = (a, b) => a.title.localeCompare(b.title);

/** Every series in order, each with its books in order; then the books with no known series. */
export function groupBooks(series, books) {
  const known = new Set(series.map(s => s.id));
  const groups = [...series]
    .sort((a, b) => a.order - b.order || byTitle(a, b))
    .map(s => ({ series: s, books: books.filter(b => b.seriesId === s.id).sort((a, b) => a.place - b.place || byTitle(a, b)) }));
  const rest = books.filter(b => !known.has(b.seriesId)).sort(byTitle);
  return rest.length ? [...groups, { series: null, books: rest }] : groups;
}

/** The books a reviewer has left open, leaving out those inside a closed series. */
export function booksToSearch(groups, closedSeries, closedBooks) {
  return groups
    .filter(g => !closedSeries.has(g.series?.id))
    .flatMap(g => g.books.filter(b => !closedBooks.has(b.id)));
}

/** The number a book added to a series would take. */
export function nextPlace(books, seriesId) {
  return Math.max(0, ...books.filter(b => b.seriesId === seriesId).map(b => b.place)) + 1;
}

/** For reviewers: without the series, the books are still worth listing. */
export async function seriesOrNone(store) {
  try {
    return await store.listSeries();
  } catch (error) {
    console.error(error);
    return [];
  }
}
